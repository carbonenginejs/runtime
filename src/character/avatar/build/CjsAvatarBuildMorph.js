import { meta } from "#schema";
import { normalizeResPath } from "#utils/path";
import { CjsAvatarDollSlot } from "../CjsAvatarDollSlot.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../../trinity/core/context/Tr2RenderContext.js";
import { CreateLodAllocations } from "../../../trinity/core/mesh/TriGeometryResAllocations.js";

/**
 * @typedef {import("../CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 * @typedef {import("../CjsAvatarFactory.js").CjsAvatarBuildData} CjsAvatarBuildData
 * @typedef {import("../data/CjsAvatarDataBuildStep.js").CjsAvatarDataBuildStep} CjsAvatarDataBuildStep
 * @typedef {import("../../../trinity/core/mesh/Tr2Mesh.js").Tr2Mesh} Tr2Mesh
 * @typedef {import("../../../trinity/resources/geometry/TriGeometryRes.js").TriGeometryRes} TriGeometryRes
 * @typedef {import("../../../trinity/resources/geometry/granny/TriGrannyRes.js").TriGrannyRes} TriGrannyRes
 */

/**
 * The weights a doll's morphs bake with, shared by all its sources: the morph target the archetype drives, in lower
 * case (`CjsAvatarDataMgr.GetArchetypeMorphName`), and its strength; every other target's weight by its lower-case name without the generic's `morphNameSuffix` (the sex's
 * default morphs, the fitting over them, the archetype's sculpt over both); the generic's `archetypeMorphPattern`, its
 * `{name}` the archetype's morph target, and `morphNameSuffix`, compiled once; and each morph correction with its
 * `morph` pattern compiled; and the skin weight corrections by name (`CjsAvatarDataMgr.GetWeightCorrectionData`).
 * @typedef {{ archetype: string, strength: number, named: Map<string, number>, archetypePattern: RegExp,
 *   nameSuffix: RegExp, corrections: CjsAvatarMorphCorrectionRule[], weightCorrections: Object<string, object> }} CjsAvatarMorphWeights
 */

/**
 * One morph correction (`CjsAvatarDataMgr.GetMorphCorrectionData`) with its `morph` pattern compiled.
 * @typedef {{ correction: object, morph: RegExp }} CjsAvatarMorphCorrectionRule
 */

/**
 * A mesh's targets as the weights find them (`CjsAvatarBuildMorph.getTargetIndices`): the archetype's target
 * (`archetypeIndex`), each named target (`namedIndices`) and each target's key in source order (`targetKeys`).
 * @typedef {{ archetype: number, named: Map<string, number>, keys: string[] }} CjsAvatarMorphTargetIndices
 */

/**
 * What one correction found once for every mesh it covers (`CjsAvatarBuildMorph.offsetsFor`): each mesh's mirror
 * partners by mesh index, which its base positions alone decide; and each skin a riding mesh carries from, its shipped
 * data and corrected position offsets, by skin mesh and morph index.
 * @typedef {{ partners: Map<number, Int32Array>,
 *   skins: Map<string, { skin: {base: Float32Array, position: Float32Array, normal: ?Float32Array}, position: Float32Array }> }} CjsAvatarMorphFound
 */

/**
 * One correction a mesh's bake applies (`CjsAvatarBuildMorph.correctionFor`): the morph target it corrects and that
 * target's corrected offsets.
 * @typedef {{ index: number, position: Float32Array, normal: ?Float32Array }} CjsAvatarMorphCorrection
 */

/**
 * A mesh's corrected skin influences (`CjsAvatarBuildMorph.skinWeightsFor`), whole channels as the bake packs them.
 * @typedef {{ blendIndice: Float32Array, blendWeight: Float32Array }} CjsAvatarSkinWeights
 */

/**
 * What a doll bakes from one source (`CjsAvatarDoll.SetMorphBake`): the source's slot, whose `built` holds the geometry
 * baked for this doll; the doll's meshes that draw the source; the doll's weights; each mesh's correction by mesh
 * index, found at its first bake with corrections on (null for none); what each correction found once for the meshes
 * it covers (`CjsAvatarMorphFound`), by correction; each mesh's target indices by mesh index, found at their first
 * use, as a weight edit does not change the targets; and each mesh's corrected skin influences by mesh index, found
 * at its first bake with corrections on (null for none).
 * @typedef {{ slot: CjsAvatarDollSlot, meshes: Tr2Mesh[], weights: CjsAvatarMorphWeights,
 *   corrections: Map<number, ?CjsAvatarMorphCorrection>, found: Map<object, CjsAvatarMorphFound>,
 *   indices: Map<number, CjsAvatarMorphTargetIndices>, skinWeights: Map<number, ?CjsAvatarSkinWeights> }} CjsAvatarMorphBake
 */


/**
 * Build code for morphs: the doll's morph step. Each Granny file the doll's meshes draw is a morph source, requested
 * raw through resMan as Carbon loads a file "when final geometry is constructed from blendshapes" (`TriGrannyRes.h:57-59`,
 * `BeResMan->GetResource(path, "raw", ...)` at `Tr2GrannyAnimation.cpp:333`). Once a source is good the doll bakes it
 * (`bake`) into geometry of its own, `CreateGeometryRes` then `BakeBlendshape` as Carbon exposes them for that use
 * (`TriGrannyRes_Blue.cpp:36-48`), so one character's bake never deforms another's through the shared path. It builds
 * its own kind only, writing into the handed doll; no part type uses it: its build order step has none.
 *
 * The morph corrections are this class's helper statics.
 *
 * Modelled on: EveSOF (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:524-4326)
 * One `Setup*` section, split into its own class. No Carbon class selects paper doll morph
 * weights; the client's is Python.
 */
@meta.define("CjsAvatarBuildMorph")
export class CjsAvatarBuildMorph
{

    /** The route variant a morph source is requested on: Carbon's raw Granny route (`Tr2GrannyAnimation.cpp:333`). */
    static sourceEx = "raw";

    /**
     * Sets the doll's morph step: every Granny file its model's meshes draw becomes a source slot, named by its path,
     * requested raw, with what the doll bakes from it (`CjsAvatarMorphBake`) keyed by that path; and the doll's
     * `morphBake` is `bake`, which runs once each source is good and each time it is good again. The weights are the
     * doll's one record (`getWeights`). A doll with no model (its body failed) has nothing to bake.
     * @param {CjsAvatarBuildData} data What the factory read for the build.
     * @param {CjsAvatarDataBuildStep} step The morph step.
     * @param {CjsAvatarDoll} doll The doll to write into.
     * @returns {void}
     */
    static setup(data, step, doll)
    {
        if (doll.model === null) return;
        const weights = CjsAvatarBuildMorph.getWeights(data);

        // The hook and the keys first: a source already good bakes as soon as its slot is set.
        doll.morphBake = CjsAvatarBuildMorph.bake;
        for (const [ path, meshes ] of CjsAvatarBuildMorph.getSources(doll.model.GetMeshes())) CjsAvatarBuildMorph.setupSource(doll, path, meshes, weights);
    }

    /**
     * Updates the doll's morph step while an edit builds (`CjsAvatarFactory.UpdateSlots`): each Granny file the model's
     * meshes draw once the update is in (`CjsAvatarDoll.GetUpdatedMeshes`) that the doll has no source slot for gets one,
     * pending, requested raw, so the update waits for it (`CjsAvatarDoll.IsUpdateGood`) and a new mesh is baked the frame
     * it is first drawn. Everything else waits for the update to be put in (`commit`): until then the drawn meshes keep
     * their baked geometry and weights.
     * @param {CjsAvatarBuildData} data What the factory read for the update.
     * @param {CjsAvatarDataBuildStep} step The morph step.
     * @param {CjsAvatarDoll} doll The doll to update.
     * @returns {void}
     */
    static update(data, step, doll)
    {
        if (doll.model === null) return;
        for (const path of CjsAvatarBuildMorph.getSources(doll.GetUpdatedMeshes()).keys())
        {
            if (doll.GetMorphBake(path) !== null || doll.GetUpdateSlot(path) !== null) continue;
            const slot = new CjsAvatarDollSlot();
            slot.SetGeometry(path, CjsAvatarBuildMorph.sourceEx);
            doll.SetSlot(path, slot);
        }
    }

    /**
     * Applies an update to the doll's morph step once its slots are in (`CjsAvatarDoll.CommitUpdate`), before the first
     * frame that draws them, as `SetLOD` poses a model it swaps at once (`Tr2SkinnedObject.cpp:795-805`). The doll's
     * shared weights take the ones a build of the definition reads (`updateWeights`, compared by value: the rules'
     * fitting, the archetype's morph target, its strength and sculpt), the latest update's, which holds every earlier
     * one's. A source no mesh draws any more was taken out already (`slotNames`); a new
     * source takes the slot the update set for it (`update`) and what the doll bakes from it, and bakes now if it is good
     * (`setupSource`); a source whose meshes changed keeps its slot and its baked geometry, takes the meshes and bakes
     * again into it, which writes what it held for the meshes kept (a garment or head built again for another reason
     * bakes the same vertices). A source whose meshes stayed bakes again where a weight that changed reaches it
     * (`carriesChange`), as hearing it is good again does (`CjsAvatarDoll.RebuildCachedData`), which marks the output of
     * each tattoo bake that draws it.
     *
     * Ours: a source no changed weight reaches would bake the same vertices.
     * @param {CjsAvatarBuildData} data What the factory read for the update, the archetype's part among its parts.
     * @param {CjsAvatarDataBuildStep} step The morph step.
     * @param {CjsAvatarDoll} doll The doll, its update in.
     * @returns {void}
     */
    static commit(data, step, doll)
    {
        if (doll.model === null) return;
        // The slots' meshes once the update is in, the pending slots' included (`GetUpdatedMeshes`).
        const sources = CjsAvatarBuildMorph.getSources(doll.GetUpdatedMeshes()), paths = doll.GetMorphBakePaths();
        const next = CjsAvatarBuildMorph.getWeights(data);
        const weights = paths.length > 0 ? doll.GetMorphBake(paths[0]).weights : next;
        const changed = CjsAvatarBuildMorph.updateWeights(weights, next);

        // A new archetype target re-keys every mesh: each source that carried the old one bakes again too.
        const carried = new Set();
        if (changed !== null && changed.archetype)
        {
            for (const path of paths)
            {
                const morphs = doll.GetMorphBake(path);
                for (const indices of morphs.indices.values()) if (indices.archetype !== -1) carried.add(path);
                morphs.indices.clear();
            }
        }

        // Sources new or drawn by other meshes.
        const fresh = new Set();
        for (const [ path, meshes ] of sources)
        {
            const bake = doll.GetMorphBake(path);
            if (bake !== null && bake.meshes.length === meshes.length && meshes.every(mesh => bake.meshes.includes(mesh))) continue;
            fresh.add(path);
            if (bake === null)
            {
                CjsAvatarBuildMorph.setupSource(doll, path, meshes, weights);
                continue;
            }
            bake.meshes = meshes;
            const source = bake.slot.GetGeometryByPath(path).resource;
            if (source !== null && source.IsGood()) doll.RebuildCachedData(source);
        }

        // The sources kept bake again where a changed weight reaches them.
        if (changed === null) return;
        for (const path of doll.GetMorphBakePaths())
        {
            if (fresh.has(path)) continue;
            const morphs = doll.GetMorphBake(path), source = morphs.slot.GetGeometryByPath(path).resource;
            if (source === null || !source.IsGood()) continue;
            if (!carried.has(path) && !CjsAvatarBuildMorph.carriesChange(morphs, changed.named, changed.strength)) continue;
            doll.RebuildCachedData(source);
        }
    }

    /**
     * The morph step's slots once an update is in: one per Granny file the model's meshes then draw
     * (`CjsAvatarDoll.GetUpdatedMeshes`). A source no mesh draws any more, or one an earlier update set up that a later
     * one replaced before it was in, is named no more and goes, with what the doll bakes from it
     * (`CjsAvatarFactory._TakeOutUnnamed`, `CjsAvatarDoll.RemoveSlot`). They hold no meshes to order.
     * @param {CjsAvatarBuildData} data What the factory read.
     * @param {CjsAvatarDataBuildStep} step The morph step.
     * @param {CjsAvatarDoll} doll The doll.
     * @returns {string[]}
     */
    static slotNames(data, step, doll)
    {
        return doll.model === null ? [] : Array.from(CjsAvatarBuildMorph.getSources(doll.GetUpdatedMeshes()).keys());
    }

    /**
     * The weights a doll's sources bake with (`CjsAvatarMorphWeights`): the archetype's strength on its morph target,
     * and the sex's default morphs with the rules' fitting over them and the archetype's sculpt over both.
     * @param {CjsAvatarBuildData} data What the factory read, the archetype's part among its parts.
     * @returns {CjsAvatarMorphWeights}
     */
    static getWeights(data)
    {
        const { generic } = data, archetype = data.parts.get(data.archetype).part, corrections = [];
        for (const correction of Object.values(data.morphCorrections)) corrections.push({ correction, morph: new RegExp(correction.morph, "iu") });
        return {
            archetype: data.morphTarget,
            strength: archetype.strength,
            named: CjsAvatarBuildMorph.namedWeights(data.defaultMorphs, data.rules.fitting.weights, archetype.sculpt),
            archetypePattern: new RegExp(generic.archetypeMorphPattern.replace("{name}", data.morphTarget), "iu"),
            nameSuffix: new RegExp(generic.morphNameSuffix, "u"),
            corrections,
            weightCorrections: data.weightCorrections
        };
    }

    /**
     * Lays a build's weights (`getWeights`) over the doll's shared record, which every source's bake reads, so a source
     * not good yet bakes with them when it is: the named weights, the strength, and the archetype's morph target with its
     * pattern (another foundation of the sex drives another target).
     * @param {CjsAvatarMorphWeights} weights The doll's shared weights, written.
     * @param {CjsAvatarMorphWeights} next The weights a build of the definition reads.
     * @returns {?{ named: Set<string>, strength: boolean, archetype: boolean }} The names whose weight changed, as the
     *   weights key them, whether the strength changed (true too for another archetype target), and whether the
     *   archetype's target did; null when nothing did.
     */
    static updateWeights(weights, next)
    {
        if (weights === next) return null;
        const named = new Set();
        for (const name of new Set([ ...weights.named.keys(), ...next.named.keys() ])) if (weights.named.get(name) !== next.named.get(name)) named.add(name);
        const archetype = weights.archetype !== next.archetype, strength = archetype || weights.strength !== next.strength;
        weights.strength = next.strength;
        weights.named = next.named;
        weights.archetype = next.archetype;
        weights.archetypePattern = next.archetypePattern;
        return named.size === 0 && !strength ? null : { named, strength, archetype };
    }

    /**
     * Whether a source's bake reaches a changed weight: a mesh of it carries a target a changed name weights, or the
     * archetype's target when the strength changed. A source the doll has not baked yet bakes whole.
     * @param {CjsAvatarMorphBake} morphs What the doll bakes from the source.
     * @param {Set<string>} changed The changed weights' names, as the weights key them.
     * @param {boolean} strength Whether the strength changed.
     * @returns {boolean}
     */
    static carriesChange(morphs, changed, strength)
    {
        if (morphs.slot.built.length === 0) return true;
        const geometry = morphs.slot.built[0];
        for (const mesh of morphs.meshes)
        {
            if (geometry.GetMeshData(mesh.meshIndex) === null) continue;
            const targets = geometry.GetCMFData().meshes[mesh.meshIndex].morphTargets.targets;
            if (targets.length === 0) continue;
            const indices = CjsAvatarBuildMorph.getTargetIndices(morphs, targets, mesh);
            if (strength && indices.archetype !== -1) return true;
            for (const name of indices.named.keys()) if (changed.has(name)) return true;
        }
        return false;
    }

    /**
     * A mesh's target indices (`CjsAvatarMorphTargetIndices`), found at their first use and kept by mesh index in what
     * the doll bakes from its source.
     * @param {CjsAvatarMorphBake} morphs What the doll bakes from the source.
     * @param {Array<{ name: string }>} targets The mesh's targets, in source order.
     * @param {Tr2Mesh} mesh The mesh.
     * @returns {CjsAvatarMorphTargetIndices}
     * @throws {Error} As `archetypeIndex` does.
     */
    static getTargetIndices(morphs, targets, mesh)
    {
        let indices = morphs.indices.get(mesh.meshIndex);
        if (indices === undefined)
        {
            const archetype = CjsAvatarBuildMorph.archetypeIndex(targets, morphs.weights, mesh), keys = CjsAvatarBuildMorph.targetKeys(targets, morphs.weights);
            indices = { archetype, named: CjsAvatarBuildMorph.namedIndices(keys, morphs.weights), keys };
            morphs.indices.set(mesh.meshIndex, indices);
        }
        return indices;
    }

    /**
     * Meshes by the Granny file each draws, their sources' paths.
     * @param {Iterable<Tr2Mesh>} meshes The model's meshes (`GetMeshes`), or those the doll's slots hold once an update
     *   is in (`CjsAvatarDoll.GetUpdatedMeshes`).
     * @returns {Map<string, Tr2Mesh[]>}
     */
    static getSources(meshes)
    {
        const sources = new Map();
        for (const mesh of meshes)
        {
            if (!sources.has(mesh.geometryResPath)) sources.set(mesh.geometryResPath, []);
            sources.get(mesh.geometryResPath).push(mesh);
        }
        return sources;
    }

    /**
     * Sets one source up: a slot named by its path holding it raw, and what the doll bakes from it, keyed by that path.
     * The key is set first, so a source already good bakes as soon as a new slot is set (the doll hears it is good). A
     * slot an update set for the path (`update`), now in, is taken as the source's: the doll already holds its link and
     * hears nothing new, so a good source is baked into it at once, as hearing it is good again would
     * (`CjsAvatarDoll.RebuildCachedData`).
     * @param {CjsAvatarDoll} doll The doll.
     * @param {string} path The source's path.
     * @param {Tr2Mesh[]} meshes The model's meshes that draw it.
     * @param {CjsAvatarMorphWeights} weights The doll's shared weights.
     * @returns {void}
     */
    static setupSource(doll, path, meshes, weights)
    {
        const held = doll.GetSlot(path), slot = held ?? new CjsAvatarDollSlot();
        if (held === null) slot.SetGeometry(path, CjsAvatarBuildMorph.sourceEx);
        doll.SetMorphBake(path, { slot, meshes, weights, corrections: new Map(), found: new Map(), indices: new Map(), skinWeights: new Map() }, CjsAvatarBuildMorph.sourceEx);
        if (held === null)
        {
            doll.SetSlot(path, slot);
            return;
        }

        const source = slot.GetGeometryByPath(path).resource;
        if (source !== null && source.IsGood()) doll.RebuildCachedData(source);
    }

    /**
     * The doll's morph step (`CjsAvatarDoll.morphBake`): bakes a good source into the doll's geometry for it, made on
     * first use (`TriGrannyRes::CreateGeometryRes`, `TriGrannyRes.cpp:1737-1752`) and kept in the source slot's `built`,
     * then bakes each mesh that draws the source (`bakeMesh`).
     * @param {CjsAvatarDoll} doll The doll.
     * @param {TriGrannyRes} source The good source.
     * @param {CjsAvatarMorphBake} morphs What the doll bakes from it.
     * @returns {void}
     */
    static bake(doll, source, morphs)
    {
        const { slot } = morphs;
        if (slot.built.length === 0) slot.built.push(source.CreateGeometryRes());
        const geometry = slot.built[0], context = Tr2RenderContext_GetMainThreadRenderContext();
        for (const mesh of morphs.meshes) CjsAvatarBuildMorph.bakeMesh(doll, source, geometry, mesh, morphs, context);
    }

    /**
     * Bakes one mesh: a mesh whose geometry carries no morph targets keeps its own, requested again where its link
     * expired and emptied it (`Tr2Mesh.RemoveCachedData`), as the bake runs each time the source is good again.
     * Otherwise its LOD 0 is allocated in the doll's geometry and the mesh draws it (`Tr2Mesh::SetGeometryRes`, `Tr2Mesh.cpp:60-74`, which rebuilds its
     * morph targets); every target's weight is zeroed, then the archetype's target takes the strength and each named
     * target its weight; the source bakes those weights into the doll's geometry (`TriGrannyRes::BakeBlendshape`,
     * `TriGrannyRes.cpp:1754-1798`); and each weighted target is set on the mesh and marked baked
     * (`Tr2Mesh::SetMorphTargetWeight`, `SetBakedMorphTarget`, `Tr2Mesh.cpp:261-312`).
     * @adapted the doll's corrections, where its switch is on, are set on the shared source for this bake only and cleared
     *   after it: the source's offset and weight overrides are the bake's only input for them
     *   (`TriGrannyRes.SetMorphTargetOffsets`, `SetVertexWeightOverrides`).
     * @param {CjsAvatarDoll} doll The doll.
     * @param {TriGrannyRes} source The good source.
     * @param {TriGeometryRes} geometry The doll's geometry for the source.
     * @param {Tr2Mesh} mesh The mesh.
     * @param {CjsAvatarMorphBake} morphs What the doll bakes from the source.
     * @param {object} context The main-thread render context the geometry is allocated through.
     * @returns {void}
     * @throws {Error} For a mesh with more than one target of the archetype, or whose geometry cannot be allocated.
     */
    static bakeMesh(doll, source, geometry, mesh, morphs, context)
    {
        const meshIndex = mesh.meshIndex, weights = morphs.weights;
        // A mesh index the file does not hold has no morphs, and neither
        // has a mesh with no targets: each keeps its own geometry, requested again where expiry emptied it, as the
        // paper doll's meshes defer their load (`Tr2Mesh::InitializeGeometryResource`, `Tr2Mesh.cpp:107-138`).
        const targets = geometry.GetMeshData(meshIndex) === null ? [] : geometry.GetCMFData().meshes[meshIndex].morphTargets.targets;
        if (targets.length === 0)
        {
            if (mesh.geometry === null) mesh.InitializeGeometryResource();
            return;
        }

        const { archetype, named } = CjsAvatarBuildMorph.getTargetIndices(morphs, targets, mesh);
        const lod = geometry.GetMeshLod__LodIndex(meshIndex, 0);
        if (!CreateLodAllocations(geometry, meshIndex, lod, context)) throw new Error("Cannot allocate the morph geometry of " + mesh.geometryResPath + " mesh " + meshIndex);
        if (mesh.geometry !== geometry) mesh.SetGeometryRes(geometry);

        const names = mesh.GetMorphTargetNames(), values = new Float32Array(targets.length), baked = []; // alloc: once per bake, which reads and packs the whole mesh
        for (const name of names) mesh.SetMorphTargetWeight(name, 0);
        if (archetype !== -1)
        {
            values[archetype] = weights.strength;
            baked.push(archetype);
        }
        for (const [ name, weight ] of weights.named)
        {
            const index = named.get(name);
            if (index === undefined) continue;
            values[index] = weight;
            baked.push(index);
        }

        if (doll.morphCorrection && !morphs.corrections.has(meshIndex))
        {
            morphs.corrections.set(meshIndex, CjsAvatarBuildMorph.correctionFor(source, mesh, targets.length, weights.corrections, morphs.found));
        }
        const correction = doll.morphCorrection ? morphs.corrections.get(meshIndex) : null;
        if (doll.morphCorrection && !morphs.skinWeights.has(meshIndex))
        {
            morphs.skinWeights.set(meshIndex, CjsAvatarBuildMorph.skinWeightsFor(source, normalizeResPath(mesh.geometryResPath), meshIndex, weights.weightCorrections));
        }
        const skinWeights = doll.morphCorrection ? morphs.skinWeights.get(meshIndex) : null;
        if (correction !== null) source.SetMorphTargetOffsets(meshIndex, correction.index, correction.position, correction.normal);
        if (skinWeights !== null) source.SetVertexWeightOverrides(meshIndex, skinWeights.blendIndice, skinWeights.blendWeight);
        try
        {
            source.BakeBlendshapeFromScript(meshIndex, values, geometry);
        }
        finally
        {
            if (correction !== null) source.ClearMorphTargetOffsets(meshIndex, correction.index);
            if (skinWeights !== null) source.ClearVertexWeightOverrides(meshIndex);
        }

        for (const index of baked)
        {
            mesh.SetMorphTargetWeight(names[index], values[index]);
            mesh.SetBakedMorphTarget(names[index], true);
        }
    }

    /**
     * Each target's weight by lower-case name: the sex's default morphs, then the rules' fitting over them, then the
     * archetype's sculpt over both. Each comes keyed in lower case: the
     * default morphs and the fitting as the catalogue decodes them (`CjsAvatarDataMgr.GetDefaultMorphData`,
     * `decodeModifier`), the sculpt as `CjsAvatarController.SetSculpt` writes it.
     * @param {Array<{ name: string, value: number }>} defaultMorphs The sex's default morphs.
     * @param {Object<string, number>} fitting The fitting weights, by lower-case name.
     * @param {Iterable<{ name: string, value: number }>} sculpt The archetype's sculpt, each a lower-case morph name and its weight (`CjsAvatarPart.sculpt`).
     * @returns {Map<string, number>}
     */
    static namedWeights(defaultMorphs, fitting, sculpt)
    {
        const named = new Map();
        for (const entry of defaultMorphs) named.set(entry.name, entry.value);
        for (const name in fitting) named.set(name, fitting[name]);
        for (const row of sculpt) named.set(row.name, row.value);
        return named;
    }

    /**
     * The archetype's target among a mesh's: the one whose name the weights' `archetypePattern` matches; -1 for none.
     * @param {Array<{ name: string }>} targets The mesh's targets, in source order.
     * @param {CjsAvatarMorphWeights} weights The doll's weights.
     * @param {Tr2Mesh} mesh The mesh, named when the archetype is ambiguous.
     * @returns {number}
     * @throws {Error} For a mesh with more than one target the pattern matches.
     */
    static archetypeIndex(targets, weights, mesh)
    {
        let found = -1;
        for (let i = 0; i < targets.length; i++)
        {
            if (!weights.archetypePattern.test(targets[i].name)) continue;
            if (found !== -1) throw new Error("Ambiguous archetype morph " + weights.archetype + " in " + mesh.geometryResPath + " mesh " + mesh.name);
            found = i;
        }
        return found;
    }

    /**
     * Each target's key, in source order: its name without the generic's `morphNameSuffix`, in lower case, the
     * spelling the weights key by (`fatShape2` is `fatshape`). The geometry's
     * names are read in lower case here, once per mesh (`getTargetIndices`).
     * @param {Array<{ name: string }>} targets The mesh's targets, in source order.
     * @param {CjsAvatarMorphWeights} weights The doll's weights.
     * @returns {string[]}
     */
    static targetKeys(targets, weights)
    {
        const keys = new Array(targets.length);
        for (let i = 0; i < targets.length; i++) keys[i] = targets[i].name.replace(weights.nameSuffix, "").toLowerCase();
        return keys;
    }

    /**
     * Each target a name weights, by its key (`targetKeys`; a later target of the same key wins); the archetype's
     * targets, keyed as its morph target (`CjsAvatarMorphWeights.archetype`), are not named.
     * @param {string[]} keys The mesh's target keys, in source order (`targetKeys`).
     * @param {CjsAvatarMorphWeights} weights The doll's weights.
     * @returns {Map<string, number>} Target index by name.
     */
    static namedIndices(keys, weights)
    {
        const named = new Map();
        for (let i = 0; i < keys.length; i++) if (keys[i] !== weights.archetype) named.set(keys[i], i);
        return named;
    }

    /**
     * A mesh's correction: the first of its targets a correction covers, with that target's corrected offsets
     * (`offsetsFor`), or null when none does.
     * @param {TriGrannyRes} source The source.
     * @param {Tr2Mesh} mesh The mesh.
     * @param {number} count Its target count.
     * @param {CjsAvatarMorphCorrectionRule[]} corrections The morph corrections (`CjsAvatarMorphWeights`).
     * @param {Map<object, CjsAvatarMorphFound>} found What the bake's corrections found (`CjsAvatarMorphBake`).
     * @returns {?CjsAvatarMorphCorrection}
     */
    static correctionFor(source, mesh, count, corrections, found)
    {
        const path = normalizeResPath(mesh.geometryResPath);
        for (let index = 0; index < count; index++)
        {
            const offsets = CjsAvatarBuildMorph.offsetsFor(source, path, mesh.meshIndex, index, corrections, found);
            if (offsets !== null) return { index, position: offsets.position, normal: offsets.normal };
        }
        return null;
    }

    /**
     * One mesh's corrected morph offsets, when a correction covers it. A correction names a model (resource path,
     * normalised as Carbon normalises a res path, `normalizeResPath`, by the catalogue and by `correctionFor`), a morph
     * target (a name pattern), and per mesh either `mirror` (regions in which a
     * vertex's offset blends towards its mirror partner's, mirrored across x; a region is a sphere
     * `center`/`inner`/`outer`, or `right`: `inner`/`outer` from the midline, the character's right being -x) or `carry`
     * (the mirrored mesh whose smoothed change a riding mesh takes). The shipped data is never changed.
     *
     * Ours: Carbon bakes shipped morph data as it is.
     * @param {TriGrannyRes} source The source (mesh and morph names, `GetMorphTargetOffsets`).
     * @param {string} path The model's resource path, normalised (`normalizeResPath`).
     * @param {number} meshIndex The mesh.
     * @param {number} morphIndex The morph target.
     * @param {CjsAvatarMorphCorrectionRule[]} corrections The morph corrections (`CjsAvatarMorphWeights`).
     * @param {Map<object, CjsAvatarMorphFound>} found What the bake's corrections found, by correction: each mesh's
     *   mirror partners and each carried skin, worked out once for every mesh and morph that needs them.
     * @returns {?{ position: Float32Array, normal: ?Float32Array, changed: number }} New offsets, or null when none applies.
     * @throws {Error} For a carry from a mesh or morph the source does not hold.
     */
    static offsetsFor(source, path, meshIndex, morphIndex, corrections, found)
    {
        const name = source.GetMeshName(meshIndex), morphName = source.GetMeshMorphName(meshIndex, morphIndex);
        for (const { correction, morph } of corrections)
        {
            if (path !== correction.model) continue;
            const rule = correction.meshes[name];
            if (!rule || !morph.test(morphName)) continue;
            const own = source.GetMorphTargetOffsets(meshIndex, morphIndex);
            const { parameters } = correction;
            let once = found.get(correction);
            if (once === undefined) found.set(correction, once = { partners: new Map(), skins: new Map() });
            const partnersOf = (mesh, base) =>
            {
                let partners = once.partners.get(mesh);
                if (partners === undefined) once.partners.set(mesh, partners = CjsAvatarBuildMorph.findMirrorPartners(base, parameters));
                return partners;
            };
            if (rule.mirror) return CjsAvatarBuildMorph.correctOffsets(own, rule.mirror, parameters, partnersOf(meshIndex, own.base));
            const skinIndex = Array.from({ length: source.GetMeshCount() }, (_, mesh) => source.GetMeshName(mesh)).indexOf(rule.carry);
            const skinMorph = Array.from({ length: source.GetMeshMorphCount(skinIndex) }, (_, morph) => source.GetMeshMorphName(skinIndex, morph))
                .findIndex(other => morph.test(other));
            if (skinIndex === -1 || skinMorph === -1) throw new Error("Morph correction carries from a missing mesh or morph: " + rule.carry);
            const key = skinIndex + ":" + skinMorph;
            let carried = once.skins.get(key);
            if (carried === undefined)
            {
                const skin = source.GetMorphTargetOffsets(skinIndex, skinMorph);
                const position = CjsAvatarBuildMorph.correctOffsets(skin, correction.meshes[rule.carry].mirror, parameters, partnersOf(skinIndex, skin.base)).position;
                once.skins.set(key, carried = { skin, position });
            }
            return CjsAvatarBuildMorph.carryOffsets(carried.skin, carried.position, own, parameters);
        }
        return null;
    }

    /**
     * One mesh's corrected skin influences, when a weight correction covers it: a correction names a model (resource
     * path, normalised, `normalizeResPath`), a mesh and its vertices, each of which takes its mirror partner's
     * influences (`mirrorWeights`). The shipped data is never changed.
     *
     * Ours: Carbon skins with shipped weights as they are.
     * @param {TriGrannyRes} source The source (mesh names, `GetVertexWeights`).
     * @param {string} path The model's resource path, normalised (`normalizeResPath`).
     * @param {number} meshIndex The mesh.
     * @param {Object<string, object>} corrections The skin weight corrections, by name (`CjsAvatarMorphWeights`).
     * @returns {?CjsAvatarSkinWeights} New channels, or null when none applies.
     */
    static skinWeightsFor(source, path, meshIndex, corrections)
    {
        const name = source.GetMeshName(meshIndex);
        for (const correction of Object.values(corrections))
        {
            if (path !== correction.model || name !== correction.mesh) continue;
            const own = source.GetVertexWeights(meshIndex);
            return CjsAvatarBuildMorph.mirrorWeights(own, correction.vertices, CjsAvatarBuildMorph.findMirrorPartners(own.base, correction.parameters));
        }
        return null;
    }

    /**
     * A mesh's influences with each listed vertex taking its mirror partner's, each bone named Left taking the bone named
     * Right and the reverse (`fj_leftCheek` too, in either case).
     * @param {{blendIndice: Float32Array, blendWeight: Float32Array, bones: string[]}} weights The shipped influences.
     * @param {number[]} vertices The vertices that take their partners'.
     * @param {Int32Array} partners Each vertex's mirror partner (`findMirrorPartners`).
     * @returns {CjsAvatarSkinWeights} New arrays; the input is not written.
     * @throws {Error} For a vertex the mesh does not hold, one with no partner within tolerance, or a mirrored bone the
     *   mesh does not bind.
     */
    static mirrorWeights({ blendIndice, blendWeight, bones }, vertices, partners)
    {
        const width = blendIndice.length / partners.length;
        const indices = blendIndice.slice(), weights = blendWeight.slice();
        const side = { Left: "Right", Right: "Left", left: "right", right: "left" };
        for (const vertex of vertices)
        {
            if (vertex >= partners.length) throw new Error("Weight correction names vertex " + vertex + " of a mesh with " + partners.length);
            const partner = partners[vertex];
            if (partner === -1) throw new Error("Weight correction finds no mirror partner for vertex " + vertex);
            for (let k = 0; k < width; k++)
            {
                const mirrored = bones[blendIndice[partner * width + k]].replace(/Left|Right|left|right/gu, word => side[word]);
                const bone = bones.indexOf(mirrored);
                if (bone === -1) throw new Error("Weight correction mirrors to a bone the mesh does not bind: " + mirrored);
                indices[vertex * width + k] = bone;
                weights[vertex * width + k] = blendWeight[partner * width + k];
            }
        }
        return { blendIndice: indices, blendWeight: weights };
    }

    /**
     * 1 inside `inner`, 0 beyond `outer`, a smooth step between: distances from `center`, or, for a `right` region, how
     * far a vertex lies on the character's right of the midline (-x).
     * @param {object} region The region.
     * @param {number} x Position.
     * @param {number} y Position.
     * @param {number} z Position.
     * @returns {number} The weight.
     */
    static regionWeight(region, x, y, z)
    {
        const bounds = region.right ?? region;
        let distance = -x;
        if (!region.right)
        {
            const dx = x - region.center[0], dy = y - region.center[1], dz = z - region.center[2];
            distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
        }
        const t = region.right
            ? Math.min(1, Math.max(0, (distance - bounds.outer) / (bounds.inner - bounds.outer)))
            : Math.min(1, Math.max(0, (bounds.outer - distance) / (bounds.outer - bounds.inner)));
        return t * t * (3 - 2 * t);
    }

    /**
     * Finds each vertex's mirror partner.
     * @param {Float32Array} base Base positions.
     * @param {{ mirrorTolerance: number, cell: number }} parameters The correction's parameters.
     * @returns {Int32Array} The partner of each vertex, or -1 when none is within tolerance.
     */
    static findMirrorPartners(base, { mirrorTolerance, cell: size })
    {
        const count = base.length / 3, grid = new Map(), partners = new Int32Array(count).fill(-1); // alloc: the result, once per mesh correction
        const cell = value => Math.round(value / size);
        for (let i = 0; i < count; i++)
        {
            const key = `${cell(base[i * 3])},${cell(base[i * 3 + 1])},${cell(base[i * 3 + 2])}`;
            if (!grid.has(key)) grid.set(key, []);
            grid.get(key).push(i);
        }
        for (let i = 0; i < count; i++)
        {
            const x = -base[i * 3], y = base[i * 3 + 1], z = base[i * 3 + 2];
            let best = mirrorTolerance;
            for (let a = -1; a <= 1; a++)
            {
                for (let b = -1; b <= 1; b++)
                {
                    for (let c = -1; c <= 1; c++)
                    {
                        for (const other of grid.get(`${cell(x) + a},${cell(y) + b},${cell(z) + c}`) ?? [])
                        {
                            const dx = base[other * 3] - x, dy = base[other * 3 + 1] - y, dz = base[other * 3 + 2] - z;
                            const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
                            if (distance < best)
                            {
                                best = distance;
                                partners[i] = other;
                            }
                        }
                    }
                }
            }
        }
        return partners;
    }

    /**
     * A mesh's corrected offsets: inside its regions each vertex takes its mirror partner's offset, mirrored.
     * @param {{base: Float32Array, position: Float32Array, normal: ?Float32Array}} offsets The shipped data.
     * @param {object[]} regions The mesh's regions.
     * @param {{ mirrorTolerance: number, seamPrecision: number, cell: number }} parameters The correction's parameters.
     * @param {Int32Array} partners Each vertex's mirror partner (`findMirrorPartners`).
     * @returns {{position: Float32Array, normal: ?Float32Array, changed: number}} New arrays; the input is not written.
     */
    static correctOffsets({ base, position, normal }, regions, parameters, partners)
    {
        const count = base.length / 3;
        const precision = parameters.seamPrecision;
        const correctedPosition = position.slice(), correctedNormal = normal ? normal.slice() : null;
        const seams = new Map();
        for (let i = 0; i < count; i++)
        {
            const key = `${Math.round(base[i * 3] * precision)},${Math.round(base[i * 3 + 1] * precision)},${Math.round(base[i * 3 + 2] * precision)}`;
            if (!seams.has(key)) seams.set(key, []);
            seams.get(key).push(i);
        }
        let changed = 0;
        for (const copies of seams.values())
        {
            const first = copies[0];
            const weight = Math.max(...regions.map(region => CjsAvatarBuildMorph.regionWeight(region, base[first * 3], base[first * 3 + 1], base[first * 3 + 2])));
            // Every copy of a split vertex takes the same offset, so the seam cannot open.
            const source = copies.find(copy => partners[copy] !== -1);
            if (weight === 0 || source === undefined) continue;
            const partner = partners[source];
            for (const copy of copies)
            {
                for (let axis = 0; axis < 3; axis++)
                {
                    const sign = axis === 0 ? -1 : 1;
                    correctedPosition[copy * 3 + axis] = position[source * 3 + axis] * (1 - weight) + sign * position[partner * 3 + axis] * weight;
                    if (normal) correctedNormal[copy * 3 + axis] = normal[source * 3 + axis] * (1 - weight) + sign * normal[partner * 3 + axis] * weight;
                }
                changed++;
            }
        }
        return { position: correctedPosition, normal: correctedNormal, changed };
    }

    /**
     * Carries a skin's correction onto a mesh that rides it: each vertex takes a distance-weighted average of the skin's
     * change, so neighbouring lash points move together and the mesh keeps its shape.
     * @param {{base: Float32Array, position: Float32Array}} skin The skin's shipped data.
     * @param {Float32Array} corrected The skin's corrected position offsets.
     * @param {{base: Float32Array, position: Float32Array}} attached The mesh's shipped data.
     * @param {{ carrySmoothing: number }} parameters The correction's parameters.
     * @returns {{position: Float32Array, normal: null, changed: number}} New offsets; the shipped normals stay.
     */
    static carryOffsets(skin, corrected, attached, parameters)
    {
        const position = attached.position.slice();
        const skinCount = skin.base.length / 3, smoothing = parameters.carrySmoothing;
        const falloff = 2 * smoothing * smoothing;
        let changed = 0;
        for (let i = 0; i < position.length / 3; i++)
        {
            const x = attached.base[i * 3], y = attached.base[i * 3 + 1], z = attached.base[i * 3 + 2];
            let total = 0, dx = 0, dy = 0, dz = 0;
            for (let j = 0; j < skinCount; j++)
            {
                const ax = skin.base[j * 3] - x, ay = skin.base[j * 3 + 1] - y, az = skin.base[j * 3 + 2] - z;
                const squared = ax * ax + ay * ay + az * az;
                if (squared > falloff * 4) continue;
                const weight = Math.exp(-squared / falloff);
                total += weight;
                dx += weight * (corrected[j * 3] - skin.position[j * 3]);
                dy += weight * (corrected[j * 3 + 1] - skin.position[j * 3 + 1]);
                dz += weight * (corrected[j * 3 + 2] - skin.position[j * 3 + 2]);
            }
            if (total === 0 || (dx === 0 && dy === 0 && dz === 0)) continue;
            position[i * 3] += dx / total;
            position[i * 3 + 1] += dy / total;
            position[i * 3 + 2] += dz / total;
            changed++;
        }
        return { position, normal: null, changed };
    }

}
