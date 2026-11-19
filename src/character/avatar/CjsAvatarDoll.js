import { meta, type } from "#schema";
import { blue, GetResources } from "#blue";
import { PixelFormat } from "#consts/render-context";
import { CjsGraph } from "../../global/graph/CjsGraph.js";
import "./CjsAvatarDollSlot.js";
import { CjsAvatarCompositor } from "./compose/CjsAvatarCompositor.js";

/**
 * @typedef {import("../trinity/trinityCore/Tr2SkinnedModel.js").Tr2SkinnedModel} Tr2SkinnedModel
 * @typedef {import("../../trinity/resources/texture/TriTextureRes.js").TriTextureRes} TriTextureRes
 * @typedef {import("../../trinity/shader/Tr2Effect.js").Tr2Effect} Tr2Effect
 * @typedef {import("../../trinity/renderJob/TriRenderJob.js").TriRenderJob} TriRenderJob
 * @typedef {import("./compose/CjsAvatarTattooBake.js").CjsAvatarTattooBake} CjsAvatarTattooBake
 * @typedef {import("./compose/CjsAvatarSources.js").CjsAvatarLayer} CjsAvatarLayer
 * @typedef {import("../../blue/resman/BlueAsyncRes.js").BlueAsyncRes} BlueAsyncRes
 * @typedef {import("./CjsAvatarDollSlot.js").CjsAvatarDollSlot} CjsAvatarDollSlot
 * @typedef {import("./CjsAvatarDollSlotResource.js").CjsAvatarDollSlotResource} CjsAvatarDollSlotResource
 * @typedef {import("../../trinity/core/mesh/Tr2Mesh.js").Tr2Mesh} Tr2Mesh
 * @typedef {import("../../trinity/shader/parameter/TriTextureParameter.js").TriTextureParameter} TriTextureParameter
 * @typedef {import("./data/CjsAvatarDataGeneric.js").CjsAvatarDataGeneric} CjsAvatarDataGeneric
 */

/**
 * A texture the doll's built areas sample as full colour (`CjsAvatarDoll.SetMaterialExpansion`): the parameters that
 * sample it, and the generic its full-colour copy is composed with (the operation table, `materialOperation`, the
 * encodings).
 * @typedef {{ parameters: TriTextureParameter[], generic: CjsAvatarDataGeneric }} CjsAvatarDollMaterialExpansion
 */

/**
 * The morph step the avatar factory hands a doll: bakes one source's morphs into geometry this doll owns, from what
 * the factory set for the source's path.
 * @callback CjsAvatarDollMorphBake
 * @param {CjsAvatarDoll} doll The doll.
 * @param {BlueAsyncRes} source The good source, requested on the route variant its key names.
 * @param {*} morphs What the factory set for the source's path: which meshes, which weights.
 * @returns {void}
 */


/**
 * One built look of a character: a `Tr2SkinnedModel`, its composed targets, and each part type's built state in a
 * named slot. An avatar has one outside edit mode and two while editing.
 *
 * Its per-frame work composes a pass, or runs the morph bake, once that work's inputs are good or have failed. It
 * holds no part rules: the avatar factory fills its slots and it never reads the catalogue.
 *
 * Each slot keeps the res path of every texture and geometry it holds, so a slot emptied by `RemoveCachedData` is
 * requested again at use. The doll is the notify target for what it owns itself: the inputs it composes from and the
 * sources it bakes morphs from. A morph bake is keyed by its source's path: the source is requested raw, the baked
 * geometry is the doll's own (pathless, in the source slot's `built`), so one character's bake never deforms another's,
 * and `RebuildCachedData` bakes again each time the source is good again.
 *
 * Every member that holds a resource is typed, so `GetResources(doll)` reaches each resource it holds, its model's
 * included.
 *
 * Modelled on: Tr2SkinnedObjectLod (trinity/trinity/Tr2SkinnedObjectLOD.h:15-77)
 * Several `Tr2SkinnedModel`s on one skinned object, one shown as `visualModel`. Ours (extensions register).
 */
@meta.define({
    name: "CjsAvatarDoll",
    capabilities: [ "destruct" ]
})
export class CjsAvatarDoll
{

    /** @type {Tr2SkinnedModel|null} The model this doll builds; an avatar shows it as `visualModel`. */
    @type.object.ref("Tr2SkinnedModel")
    model = null;

    /**
     * @type {Map<string, TriTextureRes>} The composed outputs, by output name from the generic's output rows: each a
     *   pathless texture over its render target, whose `KeepAlive` renews the target. Kept across compositions.
     */
    @type.map("TriTextureRes")
    targets = new Map();

    /** @type {Tr2Effect[]} The compositing effects of the composition, one per layer (`CjsAvatarCompositor`). */
    @type.list("Tr2Effect")
    effects = [];

    /** @type {CjsAvatarTattooBake[]} The composition's tattoo bakes, one per projected layer, in layer order. */
    @type.list("CjsAvatarTattooBake")
    bakes = [];

    /** @type {TriTextureRes[]} The composition's bake targets, one per bake. */
    @type.list("TriTextureRes")
    bakeTargets = [];

    /** @type {Map<string, TriRenderJob>} The composition's render job of each output, by output name. */
    @type.map("TriRenderJob")
    jobs = new Map();

    /** @type {Array<{ output: string, layer: CjsAvatarLayer }>} The composition's layers and the output each draws into. */
    layers = [];

    /** @type {Array<{ name: string, reads: string }>} The outputs whose base is another output, and that output. */
    readers = [];

    /** @type {Set<string>} The outputs to compose: their jobs are handed to the render jobs on the next update. */
    marked = new Set();

    /** @type {Map<string, { doll: CjsAvatarDoll, name: string, Changed: function(): void }>} Each output target's change listener, kept here because the event holds its listeners weakly. */
    _listeners = new Map();

    /** @type {Map<string, CjsAvatarDollSlot>} Each part type's slot, by part type name. */
    @type.map("CjsAvatarDollSlot")
    _slots = new Map();

    /** @type {CjsAvatarDollMorphBake|null} The morph step, set by the avatar factory. */
    morphBake = null;

    /**
     * @type {Map<string, { ex: string, morphs: * }>} What the morph step bakes from each source, keyed by the source's
     *   path, with the route variant the source is requested on.
     */
    _morphBakes = new Map();

    /**
     * Whether this doll's morph bake applies the catalogue's morph corrections. Per doll, so one character's switch never
     * reaches another's bake or the shared source. On by default, as today's `CjsPaperDollMorphController._corrected`.
     */
    morphCorrection = true;

    /**
     * @type {Map<string, CjsAvatarDollMaterialExpansion>} Each texture the built areas sample as full colour, by its res
     *   path: once it is good, a single- or two-channel one is composed into a full-colour output of its own, which its
     *   parameters bind (`_ExpandMaterial`).
     */
    _materialExpansions = new Map();

    /** Reused by `KeepAlive`, which runs each frame on a held doll. */
    static scratch = { resources: [], owned: new Set() };

    /**
     * One part type's slot.
     * @param {string} partType The part type's name.
     * @returns {CjsAvatarDollSlot|null} The slot, or null when empty.
     */
    GetSlot(partType)
    {
        return this._slots.get(partType) ?? null;
    }

    /**
     * Puts a slot in for one part type, releasing what was there: the old slot's links go, except for a resource
     * another slot still holds. Each texture and geometry of the new slot is requested from its path through resMan,
     * where it holds none, and linked to this doll.
     * @param {string} partType The part type's name.
     * @param {CjsAvatarDollSlot} slot The slot, its textures and geometry named by path.
     * @returns {void}
     */
    SetSlot(partType, slot)
    {
        const old = this._slots.get(partType);
        this._slots.set(partType, slot);
        for (const entry of slot.textures.values()) this._RequestResource(entry);
        for (const entry of slot.geometry.values()) this._RequestResource(entry);

        if (old !== undefined && old !== slot)
        {
            this._UnlinkEntries(old.textures);
            this._UnlinkEntries(old.geometry);
        }
    }

    /**
     * Joins a part's meshes to this doll's model, through Carbon's `Tr2Model::AddMesh` (`Tr2Model.cpp:200-203`), and
     * keeps them in the part's slot with each one's geometry by its path. Each mesh's geometry is requested now
     * (`Tr2Mesh::InitializeGeometryResource`, `Tr2Mesh.cpp:107-138`): the paper doll's models author
     * `deferGeometryLoad`, and a joined mesh draws, as today's builder requests it (`CjsPaperDollInstance.js:2089-2094`).
     * Called while the doll is built, before its
     * model is first bound to a rig, so every mesh binds then: Carbon's model hears of no inserted mesh, since nothing
     * sets its mesh list's notify (`Tr2SkinnedModel::OnListModified`, `Tr2SkinnedModel.cpp:274-281`, is never reached
     * through `m_meshes`).
     * @param {CjsAvatarDollSlot} slot The part's slot, not set yet.
     * @param {Tr2Mesh[]} meshes The meshes.
     * @returns {void}
     */
    AddMeshes(slot, meshes)
    {
        for (const mesh of meshes)
        {
            this.model.AddMesh(mesh);
            mesh.InitializeGeometryResource();
            slot.built.push(mesh);
            slot.SetGeometry(mesh.geometryResPath, mesh.geometryResPath);
        }
    }

    /**
     * A texture a slot holds, requested again from its path when `RemoveCachedData` emptied it. Renews this doll's
     * link.
     * @param {string} partType The part type's name.
     * @param {string} name The texture's name.
     * @returns {BlueAsyncRes|null} The texture, or null when resMan has no resource for its path.
     */
    GetTexture(partType, name)
    {
        return this._UseResource(this._slots.get(partType).textures.get(name));
    }

    /**
     * A geometry a slot holds, requested again from its path when `RemoveCachedData` emptied it. Renews this doll's
     * link.
     * @param {string} partType The part type's name.
     * @param {string} name The geometry's name.
     * @returns {BlueAsyncRes|null} The geometry, or null when resMan has no resource for its path.
     */
    GetGeometry(partType, name)
    {
        return this._UseResource(this._slots.get(partType).geometry.get(name));
    }

    /**
     * Sets what the morph step bakes from a source, keyed by its path and the route variant a slot requests it on.
     * `RebuildCachedData` bakes it each time that source is good again. Another slot's entry for the same path on
     * another route (a mesh's own geometry) is not the source.
     * @param {string} path The source's res path, as its slot keeps it.
     * @param {*} morphs What the morph step bakes; null removes the key.
     * @param {string} [ex=""] The route variant the source's slot entry is requested on (`CjsAvatarDollSlotResource.ex`).
     * @returns {void}
     */
    SetMorphBake(path, morphs, ex = "")
    {
        if (morphs === null) this._morphBakes.delete(path);
        else this._morphBakes.set(path, { ex, morphs });
    }

    /**
     * Switches this doll's morph corrections (`morphCorrection`) and bakes every good source again with the switch.
     * @param {boolean} on Whether the corrections apply.
     * @returns {void}
     */
    SetMorphCorrection(on)
    {
        this.morphCorrection = on;
        for (const slot of this._slots.values())
        {
            for (const entry of slot.geometry.values())
            {
                if (entry.resource === null || !entry.resource.IsGood() || !this._IsMorphSource(entry)) continue;
                this.morphBake(this, entry.resource, this._morphBakes.get(entry.path).morphs);
                this._MarkBakesDrawing(slot.built[0]);
            }
        }
    }

    /**
     * Has a texture its built areas sample through `parameter` composed as full colour when it is single- or two-channel
     * (`_ExpandMaterial`): now, when a slot already holds it good, else when it is good (`RebuildCachedData`). The
     * texture must be one a slot holds, so the doll hears when it is good.
     * @param {string} path The texture's res path.
     * @param {TriTextureParameter} parameter A parameter that samples it.
     * @param {CjsAvatarDataGeneric} generic The generic its copy is composed with.
     * @returns {void}
     */
    SetMaterialExpansion(path, parameter, generic)
    {
        if (!this._materialExpansions.has(path)) this._materialExpansions.set(path, { parameters: [], generic });
        const expansion = this._materialExpansions.get(path);
        expansion.parameters.push(parameter);

        for (const slot of this._slots.values())
        {
            const entry = slot.textures.get(path);
            if (entry !== undefined && entry.resource !== null && entry.resource.IsGood())
            {
                this._ExpandMaterial(entry.resource, expansion);
                return;
            }
        }
    }

    /**
     * Hands the render jobs of the outputs marked to compose to the device's one-off render jobs, which compose them in
     * the render phase once their inputs are good (`CjsAvatarCompositor.schedule`). Called from the avatar's update.
     * @param {number} time Scene time.
     * @returns {void}
     */
    Update(time)
    {
        CjsAvatarCompositor.schedule(this);
    }

    /**
     * Puts in a composed output, and listens to its render target: a target the idle sweep released, or the device
     * recreated blank, marks the output to compose again (Carbon's `OnTextureChange`, `Tr2RenderTarget.cpp:488-508`).
     * @param {string} name The output's name.
     * @param {TriTextureRes} texture A pathless texture over its render target.
     * @returns {void}
     */
    SetTarget(name, texture)
    {
        const listener = { doll: this, name, Changed() { this.doll.MarkOutput(this.name); } };
        texture.wrappedRenderTarget.OnTextureChange().RegisterListener(listener, listener.Changed);
        this._listeners.set(name, listener);
        this.targets.set(name, texture);
    }

    /**
     * A composed output, by name.
     * @param {string} name The output's name.
     * @returns {TriTextureRes|null} Its texture, or null when the doll has none.
     */
    GetTarget(name)
    {
        return this.targets.get(name) ?? null;
    }

    /**
     * Marks an output to compose, and every output whose base reads it.
     * @param {string} name The output's name.
     * @returns {void}
     */
    MarkOutput(name)
    {
        this.marked.add(name);
        for (const reader of this.readers) if (reader.reads === name) this.MarkOutput(reader.name);
    }

    /**
     * Drops what a composition built: its jobs (a job still queued is disabled, so it runs no step), its effects, its
     * bakes and their targets, and its layers. The composed outputs and their targets stay.
     * @returns {void}
     */
    ReleaseComposition()
    {
        for (const job of this.jobs.values()) job.enabled = false;
        for (const effect of this.effects) effect.Destruct();
        for (const texture of this.bakeTargets) CjsAvatarDoll.releaseTarget(texture);
        this.jobs.clear();
        this.effects.length = 0;
        this.bakes.length = 0;
        this.bakeTargets.length = 0;
        this.layers.length = 0;
        this.readers.length = 0;
        this.marked.clear();
    }

    /**
     * Whether everything the doll holds is good: every slot's textures and geometry, every composed target, and its
     * model's geometry, meshes and materials. Each is asked, so every one renews; an emptied slot or model geometry is
     * requested again from its path.
     *
     * The model's part is moved from `CjsPaperDoll.IsGood` (`CjsPaperDoll.js:244-256`); its geometry is requested
     * again as `Tr2SkinnedModel.GetBatches` does.
     * @returns {boolean}
     */
    IsGood()
    {
        let good = true;
        for (const slot of this._slots.values())
        {
            for (const entry of slot.textures.values()) if (!this._IsEntryGood(entry)) good = false;
            for (const entry of slot.geometry.values()) if (!this._IsEntryGood(entry)) good = false;
        }

        for (const texture of this.targets.values()) if (!texture.wrappedRenderTarget.IsValid()) good = false;

        const model = this.model;
        if (model !== null)
        {
            if (model.geometryRes === null && model.geometryResPath !== "") model.Initialize();
            if (model.geometryResPath !== "" && (model.geometryRes === null || !model.geometryRes.IsGood(model))) good = false;
            for (const mesh of model.GetMeshes())
            {
                const geometry = mesh.GetGeometryResource();
                if (!geometry || !geometry.IsGood()) good = false;
                for (const area of mesh.GetAllAreas())
                {
                    const material = area.GetMaterialInterface();
                    if (material && !material.IsGood()) good = false;
                }
            }
        }
        return good;
    }

    /**
     * Keeps everything this doll holds alive while nothing draws it. What the doll owns itself (its slots' textures and
     * geometry) it renews with `IsGood(this)`, which keeps its own notify links too, so a hidden doll's slots are not
     * emptied by expiry. Everything else its members reach (`GetResources(this)`: the model's meshes and effects, the
     * composed targets) gets `KeepAlive()`: `Tr2Effect.KeepAlive` renews only the effect, so calling each child's
     * `KeepAlive` would let a hidden doll's effect textures expire. The avatar calls it each frame on a doll it holds
     * but doesn't show.
     *
     * Transient until the graph's keep-alive walk exists (graph plan § 5 item 13); that walk will call this where a
     * class has one.
     * @returns {void}
     */
    KeepAlive()
    {
        const { owned, resources } = CjsAvatarDoll.scratch;
        for (const slot of this._slots.values())
        {
            for (const entry of slot.textures.values()) if (entry.resource) { entry.resource.IsGood(this); owned.add(entry.resource); }
            for (const entry of slot.geometry.values()) if (entry.resource) { entry.resource.IsGood(this); owned.add(entry.resource); }
        }
        // IsGood already renewed what the slots own; the rest of what the members reach is renewed once each.
        GetResources(this, resources);
        for (let i = 0; i < resources.length; i++) if (!owned.has(resources[i])) resources[i].KeepAlive();
        resources.length = 0;
        owned.clear();
    }

    /**
     * Carbon's IBlueAsyncResNotifyTarget (`BlueAsyncRes.h:24-28`): a resource this doll owns is good again. A geometry
     * with a morph bake keyed by its source path is baked again, and the output of each tattoo bake that draws a mesh of
     * the geometry baked from it is marked to compose. A texture the built areas sample as full colour is expanded
     * (`_ExpandMaterial`). Then the composition's layers are scanned: each output a layer of which reads the resource's
     * path is marked to compose, and so is the output of each tattoo bake that draws a mesh of this geometry.
     *
     * The tattoo outputs follow the head geometry's rebuild (layer 7 decision 12): a morphed mesh draws the doll's baked
     * geometry, not its source, so the bake is the rebuild that changes what a tattoo bake draws.
     * @param {BlueAsyncRes} resource The resource.
     * @returns {void}
     */
    RebuildCachedData(resource)
    {
        if (!resource.IsGood()) return;
        const baked = this._MorphBake(resource);
        if (baked !== null) this._MarkBakesDrawing(baked);

        const path = resource.GetPath();
        const expansion = this._materialExpansions.get(path);
        if (expansion !== undefined) this._ExpandMaterial(resource, expansion);

        let bake = 0;
        for (const { output, layer } of this.layers)
        {
            if (CjsAvatarDoll.readsPath(layer, path)) this.MarkOutput(output);
            if (layer.bake === null) continue;
            if (CjsAvatarDoll.drawsGeometry(this.bakes[bake], resource)) this.MarkOutput(output);
            bake++;
        }
    }

    /**
     * Bakes a source's morphs again, when a slot holds it as a morph source (`_IsMorphSource`).
     * @param {BlueAsyncRes} resource The good resource.
     * @returns {BlueAsyncRes|null} The geometry baked from it (the source slot's `built`), or null when it is no morph
     *   source.
     */
    _MorphBake(resource)
    {
        for (const slot of this._slots.values())
        {
            for (const entry of slot.geometry.values())
            {
                if (entry.resource !== resource || !this._IsMorphSource(entry)) continue;
                this.morphBake(this, resource, this._morphBakes.get(entry.path).morphs);
                return slot.built[0];
            }
        }
        return null;
    }

    /**
     * Marks the output of each tattoo bake that draws a mesh of a geometry.
     * @param {BlueAsyncRes} geometry The geometry.
     * @returns {void}
     */
    _MarkBakesDrawing(geometry)
    {
        let bake = 0;
        for (const { output, layer } of this.layers)
        {
            if (layer.bake === null) continue;
            if (CjsAvatarDoll.drawsGeometry(this.bakes[bake], geometry)) this.MarkOutput(output);
            bake++;
        }
    }

    /**
     * Composes a good texture the built areas sample as full colour into a full-colour copy, when its format is one of
     * the generic's single- or two-channel `textureEncodings` (`CjsAvatarCompositor.expand`), and binds the copy to
     * every parameter that samples it (`TriTextureParameter::SetResource`, `TriTextureParameter.cpp:247-269`). A
     * full-colour texture stays bound. A copy whose job a composition dropped is composed again.
     *
     * Ours: today's `CjsPaperDollCompositor.PrepareMaterialParameters` (`CjsPaperDollCompositor.js:536-547`), run when
     * the texture is good instead of awaited.
     * @param {TriTextureRes} texture The good texture.
     * @param {CjsAvatarDollMaterialExpansion} expansion Its parameters and generic.
     * @returns {void}
     */
    _ExpandMaterial(texture, expansion)
    {
        if (!expansion.generic.textureEncodings.some(entry => texture.format === PixelFormat[entry.value])) return;
        const path = texture.GetPath();
        const copy = this.jobs.has(path) ? this.targets.get(path) : CjsAvatarCompositor.expand(this, expansion.generic, texture);
        for (const parameter of expansion.parameters) parameter.SetResource(copy);
    }

    /**
     * Whether a slot's geometry entry is a morph source: a morph bake is keyed by its path, on its route variant.
     * @param {CjsAvatarDollSlotResource} entry The entry.
     * @returns {boolean}
     */
    _IsMorphSource(entry)
    {
        const bake = this._morphBakes.get(entry.path);
        return bake !== undefined && bake.ex === entry.ex;
    }

    /**
     * Carbon's IBlueAsyncResNotifyTarget (`BlueAsyncRes.h:24-28`): a resource this doll owns is about to reload or has
     * failed. The composed outputs keep what they hold until it is good again: `RebuildCachedData` then composes them.
     * @param {BlueAsyncRes} resource The resource.
     * @returns {void}
     */
    ReleaseCachedData(resource)
    {
    }

    /**
     * Ends this doll, once: its OnDestruct, then its destructors. Thin public entry; the doll does not extend the
     * graph root.
     * @param {*} [options] Handed to OnDestruct unchanged.
     * @returns {boolean} True if it ran; false on a second call.
     */
    Destruct(options)
    {
        return CjsGraph.destruct(this, options);
    }

    /**
     * What graph `Destruct` does for the doll: drops its composition and its composed outputs' targets, drops its notify
     * link to every resource its slots hold, then empties the slots, as a Carbon owner removes itself as a notify target when it ends. The doll is ours, so its teardown
     * is `OnDestruct`, not a ported `_Destructor` (source-style.md § Teardown hooks).
     * @param {object} [options] The graph's destruct options; unused.
     * @returns {boolean} True: nothing here refuses.
     */
    OnDestruct(options)
    {
        this.ReleaseComposition();
        for (const [ name, texture ] of this.targets)
        {
            const listener = this._listeners.get(name);
            texture.wrappedRenderTarget.OnTextureChange().UnregisterListener(listener, listener.Changed);
            CjsAvatarDoll.releaseTarget(texture);
        }
        this.targets.clear();
        this._listeners.clear();

        for (const slot of this._slots.values())
        {
            for (const entry of slot.textures.values()) if (entry.resource) blue.resMan.notify.Remove(this, entry.resource);
            for (const entry of slot.geometry.values())
            {
                if (entry.resource) blue.resMan.notify.Remove(this, entry.resource);
                // A morph source's slot built only the geometry this doll's bake made; nothing else holds it, so it ends
                // here, as Carbon's last reference to it dropping would (`RootRefLock::FinalDelete`).
                if (this._IsMorphSource(entry)) for (const geometry of slot.built) CjsGraph.finalDelete(geometry);
            }
        }
        this._slots.clear();
        this._morphBakes.clear();
        this._materialExpansions.clear();
        return true;
    }

    /**
     * resMan expired this doll's link to a resource: release what was derived from it and empty every slot entry
     * holding it, keeping the paths, so use requests it again.
     *
     * Carbon never expires a resource, so it has no such callback.
     * @param {BlueAsyncRes} resource The resource.
     * @returns {void}
     */
    RemoveCachedData(resource)
    {
        this.ReleaseCachedData(resource);
        for (const slot of this._slots.values())
        {
            for (const entry of slot.textures.values()) if (entry.resource === resource) entry.resource = null;
            for (const entry of slot.geometry.values()) if (entry.resource === resource) entry.resource = null;
        }
        blue.resMan.notify.Remove(this, resource);
    }

    /**
     * Requests a slot entry's resource from its path on its route variant, where it holds none, and links it to this
     * doll.
     * @param {CjsAvatarDollSlotResource} entry The entry.
     * @returns {void}
     */
    _RequestResource(entry)
    {
        if (entry.resource === null) entry.resource = blue.resMan.GetResource(entry.path, { ex: entry.ex });
        // Rebuilds at once when the resource is already prepared.
        if (entry.resource !== null) blue.resMan.notify.Add(this, entry.resource);
    }

    /**
     * The use of a slot entry: requests it again when emptied, then renews the resource and this doll's link.
     * @param {CjsAvatarDollSlotResource} entry The entry.
     * @returns {BlueAsyncRes|null} Its resource, or null when resMan has none for its path.
     */
    _UseResource(entry)
    {
        if (entry.resource === null) this._RequestResource(entry);
        if (entry.resource !== null) entry.resource.IsGood(this);
        return entry.resource;
    }

    /**
     * The use of a slot entry, answering whether its resource is good: requests it again when emptied, then renews
     * the resource and this doll's link.
     * @param {CjsAvatarDollSlotResource} entry The entry.
     * @returns {boolean}
     */
    _IsEntryGood(entry)
    {
        if (entry.resource === null) this._RequestResource(entry);
        return entry.resource !== null && entry.resource.IsGood(this);
    }

    /**
     * Drops this doll's link to each resource a released slot's entries held, unless another slot still holds it: a
     * link is one per owner and resource.
     * @param {Map<string, CjsAvatarDollSlotResource>} entries The released slot's textures or geometry.
     * @returns {void}
     */
    _UnlinkEntries(entries)
    {
        for (const entry of entries.values())
        {
            if (entry.resource !== null && !this._Holds(entry.resource)) blue.resMan.notify.Remove(this, entry.resource);
        }
    }

    /**
     * Whether any slot in this doll holds a resource.
     * @param {BlueAsyncRes} resource The resource.
     * @returns {boolean}
     */
    _Holds(resource)
    {
        for (const slot of this._slots.values())
        {
            for (const entry of slot.textures.values()) if (entry.resource === resource) return true;
            for (const entry of slot.geometry.values()) if (entry.resource === resource) return true;
        }
        return false;
    }

    /**
     * Whether a layer reads a texture path: one of its textures, or one its bake reads.
     * @param {CjsAvatarLayer} layer The layer.
     * @param {string} path The texture's res path.
     * @returns {boolean}
     */
    static readsPath(layer, path)
    {
        for (const role in layer.textures) if (layer.textures[role] === path) return true;
        if (layer.bake !== null) for (const name in layer.bake.textures) if (layer.bake.textures[name] === path) return true;
        return false;
    }

    /**
     * Whether a tattoo bake draws a mesh of a geometry: one of its named meshes of its model.
     * @param {CjsAvatarTattooBake} bake The bake.
     * @param {BlueAsyncRes} geometry The geometry.
     * @returns {boolean}
     */
    static drawsGeometry(bake, geometry)
    {
        if (bake.renderable === null) return false;
        for (const mesh of bake.renderable.GetMeshes()) if (bake.meshNames.includes(mesh.name) && mesh.GetGeometryResource() === geometry) return true;
        return false;
    }

    /**
     * Releases a composed texture and its render target.
     * @param {TriTextureRes} texture The texture.
     * @returns {void}
     */
    static releaseTarget(texture)
    {
        const target = texture.wrappedRenderTarget;
        texture.SetTextureFromRT(null);
        target.Dispose();
    }

}
