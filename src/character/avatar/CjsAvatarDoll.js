import { meta, type } from "#schema";
import { blue, GetResources } from "#blue";
import { PixelFormat } from "#consts/render-context";
import { TriBatchType } from "#consts/graphics";
import { CjsGraph } from "../../global/graph/CjsGraph.js";
import { trinity } from "../../trinity/CjsTrinity.js";
import { Tr2Mesh } from "../../trinity/core/mesh/Tr2Mesh.js";
import { Tr2MeshArea } from "../../trinity/core/mesh/Tr2MeshArea.js";
import { TriGeometryRes } from "../../trinity/resources/geometry/TriGeometryRes.js";
import * as CcpLog from "../../global/logging/ccpLog.js";
import "./CjsAvatarDollSlot.js";
import "./CjsAvatarDollLayer.js";
import { CjsAvatarCompositor } from "./compose/CjsAvatarCompositor.js";

/**
 * @typedef {import("../trinity/trinityCore/Tr2SkinnedModel.js").Tr2SkinnedModel} Tr2SkinnedModel
 * @typedef {import("../../trinity/resources/texture/TriTextureRes.js").TriTextureRes} TriTextureRes
 * @typedef {import("../../trinity/shader/Tr2Effect.js").Tr2Effect} Tr2Effect
 * @typedef {import("../../trinity/renderJob/TriRenderJob.js").TriRenderJob} TriRenderJob
 * @typedef {import("./compose/CjsAvatarTattooBake.js").CjsAvatarTattooBake} CjsAvatarTattooBake
 * @typedef {import("./CjsAvatarDollLayer.js").CjsAvatarDollLayer} CjsAvatarDollLayer
 * @typedef {import("./compose/CjsAvatarSources.js").CjsAvatarLayer} CjsAvatarLayer
 * @typedef {import("../../blue/resman/BlueAsyncRes.js").BlueAsyncRes} BlueAsyncRes
 * @typedef {import("./CjsAvatarDollSlot.js").CjsAvatarDollSlot} CjsAvatarDollSlot
 * @typedef {import("./CjsAvatarDollSlotResource.js").CjsAvatarDollSlotResource} CjsAvatarDollSlotResource
 * @typedef {import("../../trinity/core/mesh/Tr2Mesh.js").Tr2Mesh} Tr2Mesh
 * @typedef {import("../../trinity/shader/parameter/TriTextureParameter.js").TriTextureParameter} TriTextureParameter
 * @typedef {import("./data/CjsAvatarDataGeneric.js").CjsAvatarDataGeneric} CjsAvatarDataGeneric
 * @typedef {import("./CjsAvatarRules.js").CjsAvatarRulesResult} CjsAvatarRulesResult
 * @typedef {import("./data/CjsAvatarDataMgr.js").CjsAvatarOptionFolder} CjsAvatarOptionFolder
 * @typedef {import("./CjsAvatarFactory.js").CjsAvatarBuildFailure} CjsAvatarBuildFailure
 */

/**
 * What the avatar factory last built a doll from (`CjsAvatarDoll.build`): the paper doll rules' result, the parts left
 * out because they failed, where each part's option was (`CjsAvatarFactory._GetOptionFolders`), and the archetype's
 * `res:` path. The factory compares a definition against it to update the doll in place (`CjsAvatarFactory.UpdateSlots`);
 * the doll never reads it.
 * @typedef {{ rules: CjsAvatarRulesResult, failures: CjsAvatarBuildFailure[], options: Map<string, ?CjsAvatarOptionFolder>,
 *   archetype: string }} CjsAvatarDollBuild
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
 * named slot. An avatar shows one, and holds a second while a part edit builds it (`CjsAvatar.SetBackDoll`).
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

    /** @type {Map<string, TriRenderJob>} The composition's render job of each output, by output name. */
    @type.map("TriRenderJob")
    jobs = new Map();

    /**
     * @type {CjsAvatarDollLayer[]} The composition's layers (`CjsAvatarCompositor`), each with the output it draws into,
     *   its effect and its tattoo bake, by output in the generic's order, then the full-colour copies'.
     */
    @type.list("CjsAvatarDollLayer")
    layers = [];

    /** @type {Array<{ name: string, reads: string }>} The outputs whose base is another output, and that output. */
    readers = [];

    /** @type {Set<string>} The outputs to compose: their jobs are handed to the render jobs on the next update. */
    marked = new Set();

    /** @type {Map<string, { doll: CjsAvatarDoll, name: string, Changed: function(): void }>} Each output target's change listener, kept here because the event holds its listeners weakly. */
    _listeners = new Map();

    /**
     * @type {Set<BlueAsyncRes|string>} The resources this doll found failed (`_IsEntryGood`, `IsGood`), or the paths
     *   resMan had none for, each logged once (`_NoteFailure`): a failed resource does not hold the doll back, and what
     *   reads it is not drawn.
     */
    _failed = new Set();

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

    /** @type {CjsAvatarDollBuild|null} What the avatar factory last built this doll from; null before it builds. */
    build = null;

    /**
     * @type {Map<string, Tr2Effect[]>} Each consumer group's effects (`CjsAvatarDataBinding.consumer`): the built areas'
     *   effects the binding table binds composed outputs to, by group name, as the build classes named them. The avatar
     *   factory adds each build's and update's groups (`AddConsumers`); an effect whose slot ends leaves its group
     *   (`_EndSlot`). Not a decorated member: the effects are the model's, which `GetResources` already reaches.
     */
    consumers = new Map();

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
     * Puts a slot in for one part type, ending what was there: the old slot's links go, except for a resource another
     * slot still holds, and what it built ends (`_EndSlot`). Each texture and geometry of the new slot is requested from
     * its path through resMan, where it holds none, and linked to this doll. Setting the slot it holds again requests
     * what that slot names since.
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
            this._UnlinkEntries(old.textures.values());
            this._UnlinkEntries(old.geometry.values());
            this._EndSlot(old);
        }
    }

    /**
     * Takes one part type's slot out: its links go, except for a resource another slot still holds, and what it built
     * ends (`_EndSlot`).
     * @param {string} partType The part type's name.
     * @returns {void}
     */
    RemoveSlot(partType)
    {
        const old = this._slots.get(partType);
        this._slots.delete(partType);
        this._UnlinkEntries(old.textures.values());
        this._UnlinkEntries(old.geometry.values());
        this._EndSlot(old);
    }

    /**
     * Puts new bake layers in a slot, keeping what it built (`CjsAvatarDollSlot.ReplaceLayers`): each texture the new
     * layers read is requested from its path, where the slot holds none, and linked to this doll; the link to each
     * texture only the old layers read goes, unless another slot holds it. The compositor composes them when it is
     * handed the doll's layers again (`CjsAvatarBuildLayer.compose`).
     * @param {string} partType The slot's name.
     * @param {CjsAvatarLayer[]} layers The new layers, in drawing order.
     * @returns {void}
     */
    SetSlotLayers(partType, layers)
    {
        const slot = this._slots.get(partType);
        const removed = slot.ReplaceLayers(layers);
        for (const entry of slot.textures.values()) this._RequestResource(entry);
        this._UnlinkEntries(removed);
    }

    /**
     * Ends what a slot that left this doll built, as Carbon's last reference to each dropping would
     * (`RootRefLock::FinalDelete`, `BlueClass.h:157-161`): a mesh leaves the model's mesh list through the list's own
     * remove (Carbon's `Tr2Model` has `AddMesh` and no `RemoveMesh`, `Tr2Model.h:35-49`) and ends with its areas' effects, whose
     * parameters no full-colour copy binds any more; an area leaves each mesh it is in, for every batch type, as
     * Carbon's loops over `TRIBATCHTYPE_COUNT_OF_BATCH_TYPES`; and every other object it built (an effect, the geometry a
     * morph bake made) ends, and each ended effect leaves its consumer group (`consumers`). Nothing else holds them: the
     * doll's slots hold what the build classes made. A full-colour copy no parameter samples any more is released
     * (`_ReleaseExpansion`).
     *
     * A mesh that leaves a model this doll's avatar shows needs its rig bindings reset, which is the caller's
     * (`Tr2SkinnedObject::ResetAnimationBindings`, `Tr2SkinnedObject.cpp:475-481`).
     * @param {CjsAvatarDollSlot} slot The slot.
     * @returns {void}
     * @throws {Error} For a mesh the slot built that is not in the doll's model.
     */
    _EndSlot(slot)
    {
        const parameters = new Set(), effects = new Set();
        for (const item of slot.built)
        {
            const mesh = CjsGraph.cast(item, Tr2Mesh);
            if (mesh !== null)
            {
                const index = this.model.meshes.FindKey(mesh);
                // `Remove(-1)` empties the list (`BlueList.Remove`), so a missing mesh would take every other with it.
                if (index === -1) throw new Error("Avatar doll: the slot's mesh " + mesh.name + " is not in the doll's model");
                this.model.meshes.Remove(index);
                for (const area of mesh.GetAllAreas())
                {
                    if (area.effect === null) continue;
                    effects.add(area.effect);
                    for (const parameter of area.effect.resources) parameters.add(parameter);
                    area.effect.Destruct();
                }
            }

            const area = CjsGraph.cast(item, Tr2MeshArea);
            if (area !== null)
            {
                if (area.effect !== null) effects.add(area.effect);
                for (const owner of Array.from(area.GetOwnerMeshes()))
                {
                    for (let type = 0; type < TriBatchType.TRIBATCHTYPE_COUNT_OF_BATCH_TYPES; type++) owner.RemoveArea(type, area);
                }
            }

            // A resource refuses graph Destruct (`BlueAsyncRes.OnDestruct`: resMan ends a shared one); the geometry a
            // morph bake made is pathless and the doll's alone, so its destructor runs as the last reference dropping.
            if (CjsGraph.cast(item, TriGeometryRes) !== null) CjsGraph.finalDelete(item);
            else item.Destruct();
        }

        if (effects.size === 0) return;
        for (const [ name, group ] of this.consumers) this.consumers.set(name, group.filter(effect => !effects.has(effect)));
        for (const [ path, expansion ] of this._materialExpansions)
        {
            expansion.parameters = expansion.parameters.filter(parameter => !parameters.has(parameter));
            if (expansion.parameters.length === 0) this._ReleaseExpansion(path);
        }
    }

    /**
     * Releases a full-colour copy no parameter samples any more (`_ExpandMaterial`, `ReleaseOutput`); the texture is no
     * longer expanded. A texture that was not composed yet (not good, or full colour) has only its entry.
     * @param {string} path The texture's res path.
     * @returns {void}
     */
    _ReleaseExpansion(path)
    {
        this._materialExpansions.delete(path);
        if (this.jobs.has(path)) this.ReleaseOutput(path);
    }

    /**
     * Releases a composed output nothing samples any more: its job, if it has one, is disabled and dropped, its layers'
     * effects end and they leave the composition (`CjsAvatarCompositor.releaseOutput`), it is no longer marked, and its
     * target is released and stops being listened to (`_ReleaseTarget`). Composing it again builds a new target.
     * @param {string} name The output's name.
     * @returns {void}
     */
    ReleaseOutput(name)
    {
        const layers = this.layers.filter(entry => entry.output === name);
        CjsAvatarCompositor.releaseOutput(this, name, layers);
        for (let i = this.layers.length - 1; i >= 0; i--) if (this.layers[i].output === name) this.layers.splice(i, 1);
        this.jobs.delete(name);
        this.marked.delete(name);
        this._ReleaseTarget(name);
    }

    /**
     * Releases one composed output's target and stops listening to it (`SetTarget`).
     * @param {string} name The output's name.
     * @returns {void}
     */
    _ReleaseTarget(name)
    {
        const texture = this.targets.get(name), listener = this._listeners.get(name);
        texture.wrappedRenderTarget.OnTextureChange().UnregisterListener(listener, listener.Changed);
        CjsAvatarCompositor.releaseTarget(texture);
        this.targets.delete(name);
        this._listeners.delete(name);
    }

    /**
     * Joins a part's meshes to this doll's model, through Carbon's `Tr2Model::AddMesh` (`Tr2Model.cpp:200-203`), and
     * keeps them in the part's slot with each one's geometry, by its path. Each mesh's geometry is requested now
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
            slot.SetGeometry(mesh.geometryResPath);
        }
    }

    /**
     * A texture a slot holds, requested again from its path when `RemoveCachedData` emptied it. Renews this doll's
     * link.
     * @param {string} partType The part type's name.
     * @param {string} path The texture's res path.
     * @returns {BlueAsyncRes|null} The texture, or null when resMan has no resource for its path.
     */
    GetTexture(partType, path)
    {
        return this._UseResource(this._slots.get(partType).textures.get(path));
    }

    /**
     * A geometry a slot holds, requested again from its path when `RemoveCachedData` emptied it. Renews this doll's
     * link.
     * @param {string} partType The part type's name.
     * @param {string} path The geometry's res path.
     * @returns {BlueAsyncRes|null} The geometry, or null when resMan has no resource for its path.
     */
    GetGeometry(partType, path)
    {
        return this._UseResource(this._slots.get(partType).geometry.get(path));
    }

    /**
     * Sets what the morph step bakes from a source, keyed by its path and the route variant a slot requests it on.
     * `RebuildCachedData` bakes it each time that source is good again. Another slot's entry for the same path on
     * another route (a mesh's own geometry) is not the source.
     * @param {string} path The source's res path, as its slot keeps it.
     * @param {*} morphs What the morph step bakes.
     * @param {string} [ex=""] The route variant the source's slot entry is requested on (`CjsAvatarDollSlotResource.ex`).
     * @returns {void}
     */
    SetMorphBake(path, morphs, ex = "")
    {
        this._morphBakes.set(path, { ex, morphs });
    }

    /**
     * Takes out what the morph step bakes from a source (`SetMorphBake`): the source is no longer baked.
     * @param {string} path The source's res path.
     * @returns {void}
     */
    RemoveMorphBake(path)
    {
        this._morphBakes.delete(path);
    }

    /**
     * Adds a build's or an update's consumer groups to the doll's (`consumers`), each effect once.
     * @param {Map<string, Tr2Effect[]>} consumers The groups' effects, by group name.
     * @returns {void}
     */
    AddConsumers(consumers)
    {
        for (const [ name, effects ] of consumers)
        {
            if (!this.consumers.has(name)) this.consumers.set(name, []);
            const group = this.consumers.get(name);
            for (const effect of effects) if (!group.includes(effect)) group.push(effect);
        }
    }

    /**
     * What the morph step bakes from a source (`SetMorphBake`).
     * @param {string} path The source's res path.
     * @returns {*} What was set for it, or null for a path with none.
     */
    GetMorphBake(path)
    {
        const bake = this._morphBakes.get(path);
        return bake === undefined ? null : bake.morphs;
    }

    /**
     * The paths of the sources the morph step bakes from (`SetMorphBake`).
     * @returns {string[]}
     */
    GetMorphBakePaths()
    {
        return Array.from(this._morphBakes.keys());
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
     *
     * A parameter samples one texture, so one named another path since (an eyebrow swap re-points the brow carrier's
     * maps on the same effects) leaves the expansion of the texture it sampled, and a copy no parameter samples any more
     * is released (`_ReleaseExpansion`). A parameter already listed for the path is listed once.
     * @param {string} path The texture's res path.
     * @param {TriTextureParameter} parameter A parameter that samples it.
     * @param {CjsAvatarDataGeneric} generic The generic its copy is composed with.
     * @returns {void}
     */
    SetMaterialExpansion(path, parameter, generic)
    {
        for (const [ other, expansion ] of this._materialExpansions)
        {
            const index = expansion.parameters.indexOf(parameter);
            if (other === path || index === -1) continue;
            expansion.parameters.splice(index, 1);
            if (expansion.parameters.length === 0) this._ReleaseExpansion(other);
        }

        if (!this._materialExpansions.has(path)) this._materialExpansions.set(path, { parameters: [], generic });
        const expansion = this._materialExpansions.get(path);
        if (!expansion.parameters.includes(parameter)) expansion.parameters.push(parameter);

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
     * Drops what a composition built, output by output as the compositor drops one it composes again
     * (`CjsAvatarCompositor.releaseOutput`): its jobs (a job still queued is disabled, so it runs no step), its layers'
     * effects, their bakes and the bakes' targets; then its layers, the full-colour copies' among them. The composed
     * outputs and their targets stay.
     * @returns {void}
     */
    ReleaseComposition()
    {
        for (const name of this.jobs.keys()) CjsAvatarCompositor.releaseOutput(this, name, this.layers.filter(entry => entry.output === name));
        this.jobs.clear();
        this.layers.length = 0;
        this.readers.length = 0;
        this.marked.clear();
    }

    /**
     * Whether everything the doll holds is good: every slot's textures and geometry, every composed target, and its
     * model's geometry, meshes and materials. Each is asked, so every one renews; an emptied slot or model geometry is
     * requested again from its path. A slot resource or mesh geometry that failed (its load settled and it is not good,
     * or resMan has none for its path) does not hold the doll back: it is logged once, with its part type, and what
     * reads it is not drawn (the compositor leaves out a layer whose texture failed; a mesh with no geometry draws
     * nothing), so the rest of the character shows (character plan, Rules: Failure).
     *
     * The model's part is moved from `CjsPaperDoll.IsGood` (`CjsPaperDoll.js:244-256`); its geometry is requested
     * again as `Tr2SkinnedModel.GetBatches` does.
     * @returns {boolean}
     */
    IsGood()
    {
        let good = true;
        for (const [ name, slot ] of this._slots)
        {
            for (const entry of slot.textures.values()) if (!this._IsEntryGood(entry, name)) good = false;
            for (const entry of slot.geometry.values()) if (!this._IsEntryGood(entry, name)) good = false;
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
                if (!geometry) good = false;
                else if (!geometry.IsGood())
                {
                    if (CjsAvatarDoll._IsFailed(geometry)) this._NoteFailure(geometry, "mesh " + mesh.name, mesh.geometryResPath);
                    else good = false;
                }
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
     * Whether every composed output is drawn: no output is marked to compose, and no output's render job waits in the
     * device's one-off render jobs, which keep a job until it has run (`Tr2RenderJobs.cpp:47-69`). `IsGood` answers only
     * that the targets exist; a doll shown before this answers true would draw a target its job has not drawn yet.
     * @returns {boolean}
     */
    IsComposed()
    {
        if (this.marked.size > 0) return false;
        const once = trinity.device.GetRenderJobs().once;
        for (const job of this.jobs.values()) if (once.includes(job)) return false;
        return true;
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
            for (const entry of slot.textures.values())
            {
                if (!entry.resource) continue;
                entry.resource.IsGood(this);
                owned.add(entry.resource);
            }
            for (const entry of slot.geometry.values())
            {
                if (!entry.resource) continue;
                entry.resource.IsGood(this);
                owned.add(entry.resource);
            }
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

        for (const { output, layer, bake } of this.layers)
        {
            if (CjsAvatarDoll.readsPath(layer, path)) this.MarkOutput(output);
            if (bake !== null && CjsAvatarDoll.drawsGeometry(bake, resource)) this.MarkOutput(output);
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
        for (const { output, bake } of this.layers) if (bake !== null && CjsAvatarDoll.drawsGeometry(bake, geometry)) this.MarkOutput(output);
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
     * link to every resource its slots hold, as a Carbon owner removes itself as a notify target when it ends, ends what
     * its slots built and its model, so their own links go too, then empties the slots. The doll is ours, so its teardown
     * is `OnDestruct`, not a ported `_Destructor` (source-style.md § Teardown hooks).
     * @param {object} [options] The graph's destruct options; unused.
     * @returns {boolean} True: nothing here refuses.
     */
    OnDestruct(options)
    {
        this.ReleaseComposition();
        for (const name of Array.from(this.targets.keys())) this._ReleaseTarget(name);
        this._materialExpansions.clear();
        this.consumers.clear();

        // What each slot built ends with it (`_EndSlot`): the meshes and their effects, the areas, the geometry a morph
        // bake made. Nothing else holds them, so they end here, as Carbon's last reference dropping would
        // (`RootRefLock::FinalDelete`), and so does the model they were joined to, which only this doll holds.
        for (const slot of this._slots.values())
        {
            for (const entry of slot.textures.values()) if (entry.resource) blue.resMan.notify.Remove(this, entry.resource);
            for (const entry of slot.geometry.values()) if (entry.resource) blue.resMan.notify.Remove(this, entry.resource);
            this._EndSlot(slot);
        }
        if (this.model !== null) this.model.Destruct();
        this.model = null;
        this._slots.clear();
        this._morphBakes.clear();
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
     * The use of a slot entry, answering whether its resource is good, or failed (`_IsFailed`, logged), so it holds the doll
     * back only while it loads: requests it again when emptied, then renews the resource and this doll's link.
     * @param {CjsAvatarDollSlotResource} entry The entry.
     * @param {string} partType The slot's part type (or output) name, for the log.
     * @returns {boolean}
     */
    _IsEntryGood(entry, partType)
    {
        if (entry.resource === null) this._RequestResource(entry);
        if (entry.resource !== null && entry.resource.IsGood(this)) return true;
        if (!CjsAvatarDoll._IsFailed(entry.resource)) return false;

        this._NoteFailure(entry.resource === null ? entry.path : entry.resource, "part type " + partType, entry.path);
        return true;
    }

    /**
     * Whether a resource that is not good has failed, rather than still loading: resMan has none for its path (null),
     * or its load settled without it (`BlueAsyncRes`: not loading and not good).
     * @param {?BlueAsyncRes} resource The resource, or null where resMan has none.
     * @returns {boolean}
     */
    static _IsFailed(resource)
    {
        return resource === null || !resource.IsLoading();
    }

    /**
     * Logs a failed resource the doll no longer waits for, once per resource (`CcpLog`), with what holds it.
     * @param {BlueAsyncRes|string} key The resource, or its path where resMan has none.
     * @param {string} holder What holds it (`part type hair`, `mesh hair_01`).
     * @param {string} path Its `res:` path.
     * @returns {void}
     */
    _NoteFailure(key, holder, path)
    {
        if (this._failed.has(key)) return;
        this._failed.add(key);
        CcpLog.CCP_LOGERR("Avatar doll: the %s's %s did not load; what reads it is not drawn", holder, path);
    }

    /**
     * Drops this doll's link to each resource a released slot's entries held, unless another slot still holds it: a
     * link is one per owner and resource.
     * @param {Iterable<CjsAvatarDollSlotResource>} entries The released entries.
     * @returns {void}
     */
    _UnlinkEntries(entries)
    {
        for (const entry of entries)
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
     * Whether a tattoo bake draws a mesh of a geometry: one of its named meshes of its model (`model`).
     * @param {CjsAvatarTattooBake} bake The bake.
     * @param {BlueAsyncRes} geometry The geometry.
     * @returns {boolean}
     */
    static drawsGeometry(bake, geometry)
    {
        if (bake.model === null) return false;
        for (const mesh of bake.model.GetMeshes()) if (bake.meshNames.includes(mesh.name) && mesh.GetGeometryResource() === geometry) return true;
        return false;
    }

}
