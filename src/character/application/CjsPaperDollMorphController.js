import { blue } from "#blue";
import { TriGrannyRes } from "../../trinity/resources/geometry/granny/TriGrannyRes.js";
import { CreateLodAllocations } from "../../trinity/core/mesh/TriGeometryResAllocations.js";

/**
 * Prepares and CPU-bakes the character's supplied morph selections through the native geometry APIs.
 * The instance's model registry is the sole live-consumer list; source geometry and catalogue history are cached.
 * Ours: Carbon supplies TriGrannyRes baking, not this paper-doll selection and application controller.
 */
export class CjsPaperDollMorphController
{
    static className = "CjsPaperDollMorphController";

    /** Native render context used for geometry allocation. */
    _context = null;
    /** Existing owner of model-scoped morph registrations. */
    _instance = null;
    /** Explicit archetype identities and their supplied target names. */
    _morphNames = null;
    /** Lowercase archetype targets excluded from the named-morph catalogue. */
    _archetypeTargets = new Set();
    /** Resource-path cache of raw sources and their producer-owned geometry. */
    _resources = new Map();
    /** Historical canonical morph names and their carrying roles; not an active mesh list. */
    _catalogue = new Map();
    /** Caller lifetime check, shared with initial and later attachment preparation. */
    _checkActive = null;
    /** Whether library-provided corrections are applied. */
    _corrected = true;
    /** Current captured inputs, with the existing precedence applied at bake time. */
    _state = { strength: 0, archetype: null, sculpt: {}, defaults: {}, fitting: {} };
    /** Last successfully baked input key. */
    _previous = null;
    /** Preparation and bake facts; host wording and catalogue grouping remain outside. */
    _report = { meshes: [], updates: 0 };

    /**
     * @adapted Application morph state composes existing native baking and model-lifetime operations.
     * @param {object} context Native allocation context.
     * @param {object} instance Owner exposing RegisterMorphEntry and GetMorphEntries.
     * @param {Map<string, string>} morphNames Explicit archetype target associations.
     * @param {{checkActive: function(): void}} options Caller cancellation check.
     */
    constructor(context, instance, morphNames, { checkActive })
    {
        this._context = context;
        this._instance = instance;
        this._morphNames = morphNames;
        this._archetypeTargets = new Set([ ...morphNames.values() ].map(name => name.toLowerCase()));
        this._checkActive = checkActive;
    }

    /**
     * Prepares initial models in order; its promise includes every native preparation operation.
     * @adapted Application preparation preserves the host's ordered initial morph setup.
     * @param {Array<{role: string, model: object, archetype?: string}>} models Initial native models.
     * @returns {Promise<void>} Completion of all initial model registrations.
     */
    async Prepare(models)
    {
        for (const value of models) await this._PrepareModel(value);
    }

    /**
     * Registers one model's morph-carrying meshes using native sources and allocations.
     * @adapted Explicit supplied target associations and library corrections replace host-owned preparation.
     * @param {{role: string, model: object, archetype?: string}} value The native model and its associations.
     * @returns {Promise<void>} Completion of preparation and registration for the model.
     */
    async _PrepareModel({ role, model, archetype: carrierArchetype })
    {
        this._checkActive();
        for (const mesh of model.meshes)
        {
            const path = mesh.geometryResPath;
            if (!this._resources.has(path))
            {
                const source = new TriGrannyRes();
                if (!(await source.Load(path))) throw new Error("Cannot load morph source " + path);
                this._checkActive();
                this._resources.set(path, { source, geometry: source.CreateGeometryRes() });
            }
            const { source, geometry } = this._resources.get(path), data = geometry.GetMeshData(mesh.meshIndex);
            if (!data) continue;
            const lod = geometry.GetMeshLod__LodIndex(mesh.meshIndex, 0);
            const targets = geometry.IsUsingCMF()
                ? geometry.GetCMFData().meshes[mesh.meshIndex].morphTargets.targets
                : (geometry.GetGrannyInfo().Meshes[lod.grannyMeshIndex].MorphTargets ?? []).map(target => ({ name: target.ScalarName ?? "" }));
            if (!targets.length) continue;
            const indices = new Map([ ...this._morphNames ].map(([ id, name ]) => [ id,
                targets.map((target, index) => new RegExp("^" + name + "\\d*$", "i").test(target.name) ? index : -1).filter(index => index >= 0) ]));
            const evidence = { role, name: mesh.name, path, meshIndex: mesh.meshIndex,
                targets: targets.map(target => target.name), selected: null };
            this._report.meshes.push(evidence);
            const carriesArchetypes = [ ...indices.values() ].some(value => value.length);
            if ([ ...indices.values() ].some(value => value.length > 1)) throw new Error("Ambiguous prepared archetype morph " + role);
            evidence.absentArchetypes = [ ...indices ].filter(([, value ]) => !value.length).map(([ id ]) => id);
            if (!CreateLodAllocations(geometry, mesh.meshIndex, lod, this._context)) throw new Error("Cannot allocate morph geometry");
            mesh.SetGeometryRes(geometry);
            mesh.InitializeMorphTargets();
            const named = new Map();
            for (const [ index, target ] of targets.entries())
            {
                const name = target.name.replace(/\d+$/u, ""), key = name.toLowerCase();
                if (this._archetypeTargets.has(key)) continue;
                named.set(key, index);
                if (!this._catalogue.has(key)) this._catalogue.set(key, { name, roles: new Set() });
                this._catalogue.get(key).roles.add(role);
            }
            const entry = this._instance.RegisterMorphEntry(model, {
                mesh, source, geometry, indices: carriesArchetypes ? indices : null, named, carrierArchetype,
                weights: new Float32Array(targets.length), evidence,
                correction: this._CreateCorrection(source, path, mesh.meshIndex, targets)
            });
            this._ApplyCorrection(entry);
        }
        model.RebuildCachedData();
    }

    /**
     * Resolves the first library-provided correction for this mesh, as in the existing character bake.
     * @adapted Correction rules stay in the library; this controller only applies its resolved offsets.
     * @param {object} source Native raw geometry source.
     * @param {string} path Model resource path.
     * @param {number} meshIndex Mesh index.
     * @param {object[]} targets Authored targets in source order.
     * @returns {?object} Correction facts, or null.
     */
    _CreateCorrection(source, path, meshIndex, targets)
    {
        for (let index = 0; index < targets.length; index++)
        {
            const offsets = blue.characterLibrary.GetCorrectedMorphOffsets(source, path, meshIndex, index);
            if (offsets) return { source, meshIndex, index, ...offsets };
        }
        return null;
    }

    /**
     * Sets or clears a registered mesh's library-provided offset correction.
     * @adapted Applies the existing correction switch without changing source content or correction policy.
     * @param {{correction: ?object}} entry Current registered morph consumer.
     * @returns {void}
     */
    _ApplyCorrection({ correction })
    {
        if (!correction) return;
        const { source, meshIndex, index, position, normal } = correction;
        if (this._corrected) source.SetMorphTargetOffsets(meshIndex, index, position, normal);
        else source.ClearMorphTargetOffsets(meshIndex, index);
    }

    /**
     * Bakes current registered meshes in order, preserving defaults, fitting and sculpt precedence.
     * @adapted Application selection supplies native weight arrays; inactive or retired consumers are excluded.
     * @param {boolean} [force=false] Bake even when the captured values are unchanged.
     * @returns {void}
     */
    _Bake(force = false)
    {
        const state = this._state;
        if (state.archetype === null) return;
        const named = new Map(Object.entries(state.defaults).map(([ name, weight ]) => [ name.toLowerCase(), weight ]));
        for (const [ name, weight ] of Object.entries(state.fitting)) named.set(name, weight);
        for (const [ name, weight ] of Object.entries(state.sculpt)) named.set(name.toLowerCase(), weight);
        const key = JSON.stringify([ state.strength, state.archetype, [ ...named ] ]);
        if (!force && this._previous === key) return;
        const started = performance.now();
        let applied = 0;
        for (const entry of this._instance.GetMorphEntries())
        {
            if (entry.carrierArchetype && entry.carrierArchetype !== state.archetype) continue;
            const names = entry.mesh.GetMorphTargetNames();
            for (const name of names) entry.mesh.SetMorphTargetWeight(name, 0);
            entry.weights.fill(0);
            const baked = [];
            entry.evidence.selected = null;
            entry.evidence.appliedWeight = 0;
            if (entry.indices?.get(state.archetype)?.length)
            {
                const index = entry.indices.get(state.archetype)[0];
                entry.weights[index] = state.strength;
                baked.push(index);
                entry.evidence.selected = names[index];
                entry.evidence.appliedWeight = state.strength;
            }
            for (const [ name, weight ] of named)
            {
                const index = entry.named.get(name);
                if (index === undefined) continue;
                entry.weights[index] = weight;
                baked.push(index);
            }
            entry.source.BakeBlendshapeFromScript(entry.mesh.meshIndex, entry.weights, entry.geometry);
            for (const index of baked)
            {
                entry.mesh.SetMorphTargetWeight(names[index], entry.weights[index]);
                entry.mesh.SetBakedMorphTarget(names[index], true);
            }
            applied++;
        }
        Object.assign(this._report, { lastBakeMs: performance.now() - started,
            archetype: state.archetype, strength: state.strength, named: named.size, applied });
        this._report.updates++;
        this._previous = key;
    }

    /**
     * Adds a later model and bakes it with the captured values before its attachment may join.
     * @adapted The returned promise retains all later-model work for the attachment's existing retirement fence.
     * @param {string} role Caller role retained for catalogue presentation.
     * @param {object} model The native skinned model.
     * @param {?string} [archetype=null] Optional owning foundation identity.
     * @returns {Promise<void>} Completion of preparation and the forced current-state bake.
     */
    async Add(role, model, archetype = null)
    {
        await this._PrepareModel(archetype ? { role, model, archetype } : { role, model });
        this._Bake(true);
    }

    /**
     * Captures the selected foundation and sculpt, then bakes changed inputs.
     * @adapted Preserves the existing application weight precedence without clamping authored values.
     * @param {number} strength Archetype weight.
     * @param {string} archetype Explicit selected identity.
     * @param {object} [sculpt={}] Named sculpt weights.
     * @param {object} [defaults={}] Named default weights.
     * @returns {void}
     */
    Apply(strength, archetype, sculpt = {}, defaults = {})
    {
        Object.assign(this._state, { strength, archetype, sculpt, defaults });
        this._Bake();
    }

    /**
     * @adapted Accepts already-resolved fitting weights; no garment fitting policy is computed here.
     * @param {object} fitting Weights keyed by lowercase morph name.
     * @returns {void}
     */
    SetFitting(fitting) { this._state.fitting = fitting; this._Bake(); }

    /**
     * @adapted Renews producer-owned geometry only through the instance's current native consumers.
     * @returns {void}
     */
    KeepAlive()
    {
        for (const entry of this._instance.GetMorphEntries()) entry.mesh.GetGeometryResource();
    }

    /**
     * @adapted Applies or clears library corrections on current registrations and forces their rebake.
     * @param {boolean} on Whether to use corrected offsets.
     * @returns {void}
     */
    SetWeightCorrection(on)
    {
        this._corrected = on === true;
        for (const entry of this._instance.GetMorphEntries()) this._ApplyCorrection(entry);
        this._Bake(true);
    }

    /** @adapted Exposes correction availability for the existing editor toggle. @returns {boolean} Any current corrected mesh. */
    HasWeightCorrection() { return this._instance.GetMorphEntries().some(entry => entry.correction); }

    /** @adapted Exposes the existing correction toggle state. @returns {boolean} Whether corrections are enabled. */
    GetWeightCorrection() { return this._corrected; }

    /**
     * @adapted Exposes the supplied fitting value for the existing editor inspection.
     * @param {string} name Morph name, any case.
     * @returns {number} Supplied fitting weight, or zero.
     */
    GetFitting(name) { return this._state.fitting[name.toLowerCase()] ?? 0; }

    /**
     * @adapted Supplies independent catalogue facts; UI grouping and sorting remain with the consumer.
     * @returns {Array<{name: string, roles: string[]}>} Canonical names and historical carrying roles.
     */
    GetCatalogue() { return [ ...this._catalogue.values() ].map(({ name, roles }) => ({ name, roles: [ ...roles ] })); }

    /**
     * @adapted Supplies independent preparation and bake evidence without host wording or live native references.
     * @returns {object} Current facts for the existing character report.
     */
    Describe() { return structuredClone(this._report); }
}
