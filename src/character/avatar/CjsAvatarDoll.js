import { meta, type } from "#schema";
import { blue, GetResources } from "#blue";
import { PixelFormat } from "#consts/render-context";
import { TriBatchType } from "#consts/graphics";
import { normalizeResPath } from "#utils/path";
import { CjsGraph } from "../../global/graph/CjsGraph.js";
import { trinity } from "../../trinity/CjsTrinity.js";
import { Tr2Mesh } from "../../trinity/core/mesh/Tr2Mesh.js";
import { Tr2MeshArea } from "../../trinity/core/mesh/Tr2MeshArea.js";
import { TriGeometryRes } from "../../trinity/resources/geometry/TriGeometryRes.js";
import { ColorPrefix } from "../../trinity/resources/procedural/solidColorTexture.js";
import { TriTextureParameter } from "../../trinity/shader/parameter/TriTextureParameter.js";
import * as CcpLog from "../../global/logging/ccpLog.js";
import "./CjsAvatarDollSlot.js";
import "./CjsAvatarDollLayer.js";
import { CjsAvatarDollSlotResource } from "./CjsAvatarDollSlotResource.js";
import { CjsAvatarDollPublisher } from "./CjsAvatarDollPublisher.js";
import { CjsAvatarCompositor } from "./compose/CjsAvatarCompositor.js";
import { CjsAvatarStepComposeInputs } from "./compose/CjsAvatarStepComposeInputs.js";
import { CjsAvatar } from "./CjsAvatar.js";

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
 * @typedef {import("../../trinity/core/mesh/Tr2Mesh.js").Tr2Mesh} Tr2Mesh
 * @typedef {import("../../trinity/core/ITr2TextureProvider.js").ITr2TextureProvider} ITr2TextureProvider
 * @typedef {import("./data/CjsAvatarDataGeneric.js").CjsAvatarDataGeneric} CjsAvatarDataGeneric
 * @typedef {import("./CjsAvatarRules.js").CjsAvatarRulesResult} CjsAvatarRulesResult
 * @typedef {import("./data/CjsAvatarDataMgr.js").CjsAvatarOptionFolder} CjsAvatarOptionFolder
 * @typedef {import("./CjsAvatarFactory.js").CjsAvatarBuildFailure} CjsAvatarBuildFailure
 */

/**
 * What the avatar factory last built or updated a doll from (`CjsAvatarDoll.build`): the paper doll rules' result, the
 * parts left out because they failed, where each part's option was (`CjsAvatarFactory._GetOptionFolders`), the
 * archetype's `res:` path, and the read record the build steps' `reads` name (`CjsAvatarFactory._GetReads`). The factory
 * compares a definition against it to update the doll in place (`CjsAvatarFactory.UpdateSlots`); the doll never reads it.
 * @typedef {{ rules: CjsAvatarRulesResult, failures: CjsAvatarBuildFailure[], options: Map<string, ?CjsAvatarOptionFolder>,
 *   archetype: string, reads: Object<string, *> }} CjsAvatarDollBuild
 */

/**
 * What runs once an update's slots are in the doll (`CjsAvatarDoll.CommitUpdate`): the avatar factory's commit, handed
 * the doll and what the factory read for the update.
 * @callback CjsAvatarDollCommit
 * @param {CjsAvatarDoll} doll The doll.
 * @param {*} data What the factory read for the update.
 * @returns {void}
 */

/**
 * A texture the doll's built areas sample as full colour (`CjsAvatarDoll.SetMaterialExpansion`): the parameters that
 * sample it, and the generic its full-colour copy is composed with (the operation table, `materialOperation`, the
 * encodings).
 * @typedef {{ parameters: TriTextureParameter[], generic: CjsAvatarDataGeneric }} CjsAvatarDollMaterialExpansion
 */

/**
 * One texture parameter of a drawn area's effect that the debug draw binds (`CjsAvatarDoll.SetDebugMode`), and the
 * doll's entry of the flat texture it binds (`CjsAvatarDoll._debugTextures`).
 * @typedef {{ parameter: TriTextureParameter, entry: CjsAvatarDollSlotResource }} CjsAvatarDollDebugBind
 */

/**
 * What the debug draw keeps for a parameter it binds (`CjsAvatarDoll._debugSaved`): what the parameter held before,
 * which it puts back, and the flat texture it last gave the parameter; either is null once resMan let go of it
 * (`CjsAvatarDoll.RemoveCachedData`).
 * @typedef {{ original: ITr2TextureProvider|null, flat: TriTextureRes|null }} CjsAvatarDollDebugSaved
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
 * named slot. An avatar shows one, and an edit updates it in place (`CjsAvatarFactory.UpdateSlots`): between
 * `StartUpdate` and `EndUpdate` the slots an edit sets or takes out are held pending, built beside the shown ones and
 * not drawn, and `CommitUpdate` puts them in at once when they are good (`CjsAvatar.SetLOD`), so the old slots draw
 * until then.
 *
 * Its per-frame work composes a pass, or runs the morph bake, once that work's inputs are good or have failed. It
 * holds no part rules: the avatar factory fills its slots and it never reads the catalogue.
 *
 * It is asked once a frame (`IsGood`), and records its answer and each slot's; a drawn slot whose answer is not good has
 * its meshes held out of the model until it is (`UpdateDrawnSlots`, from `CjsAvatar.SetLOD`), so a part loading, on a
 * new character or one shown again after its resources expired, is not collected, drawn or shadowed. A slot good once
 * stays drawn while an edit builds its replacement beside it.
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
 * Its debug draw (`SetDebugMode`) binds its drawn areas' own effects to flat textures and puts back what each bound
 * when it ends; it builds nothing. The flat textures are the doll's own entries while the mode lasts, linked to it as a
 * slot's are, and what each parameter held is kept as a slot entry is: renewed by `IsGood`, let go of by
 * `RemoveCachedData` and filled again by `RebuildCachedData` (resource-lifecycle.md § resMan owns resource-owner links).
 *
 * On WebGL2 its composed outputs' sRGB copies are its publisher's (`_publisher`, `CjsAvatarDollPublisher`), which it
 * calls where its own work reaches them. Each copy is the doll's own linked resource, as a flat debug texture is.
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

    /**
     * @type {Map<string, CjsAvatarDollSlot>} The slots an update has built and not yet put in (`StartUpdate`,
     *   `CommitUpdate`), by name: their meshes are not in the model, and the doll keeps them alive (`Update`).
     */
    @type.map("CjsAvatarDollSlot")
    _pending = new Map();

    /** @type {Set<string>} The slots an update takes out when it is put in (`CommitUpdate`). */
    _removing = new Set();

    /**
     * @type {boolean} The doll's answer at its last ask (`IsGood`, once a frame from `CjsAvatar.PrePhysicsUpdate`):
     *   whether everything it holds was good. False until first asked.
     */
    good = false;

    /**
     * @type {string[]|null} The slots' names in the order their meshes draw, as last ordered (`OrderMeshes`); null
     *   before, when the slots' own order is the order a build joined them in.
     */
    _order = null;

    /**
     * @type {boolean} Whether the doll is between `StartUpdate` and `EndUpdate`, where a slot set or taken out is held
     *   pending.
     */
    _updating = false;

    /** @type {CjsAvatarDollCommit|null} What runs once the pending slots are in (`EndUpdate`, `CommitUpdate`). */
    _commit = null;

    /** @type {*} What the factory read for the update `_commit` is handed. */
    _commitData = null;

    /**
     * @type {CjsAvatarDollBuild|null} What the update not yet put in was built from (`EndUpdate`), which becomes `build`
     *   when it is (`CommitUpdate`); null with none pending.
     */
    _updateBuild = null;

    /** @type {CjsAvatarDollMorphBake|null} The morph step, set by the avatar factory. */
    morphBake = null;

    /**
     * @type {Map<string, { ex: string, morphs: * }>} What the morph step bakes from each source, keyed by the source's
     *   path, with the route variant the source is requested on.
     */
    _morphBakes = new Map();

    /**
     * Whether this doll's morph bake applies the catalogue's morph corrections. Per doll, so one character's switch never
     * reaches another's bake or the shared source. On by default.
     */
    morphCorrection = true;

    /**
     * @type {Map<string, CjsAvatarDollMaterialExpansion>} Each texture the built areas sample as full colour, by its res
     *   path: once it is good, a single- or two-channel one is composed into a full-colour output of its own, which its
     *   parameters bind (`_ExpandMaterial`).
     */
    _materialExpansions = new Map();

    /**
     * @type {CjsAvatarDollBuild|null} What the doll draws was built from: the avatar factory's build, or its last update
     *   put in (`CommitUpdate`); null before it builds. An update in flight compares with `GetUpdateBuild`.
     */
    build = null;

    /**
     * @type {Map<string, Tr2Effect[]>} Each consumer group's effects (`CjsAvatarDataBinding.consumer`): the built areas'
     *   effects the binding table binds composed outputs to, by group name, as the build classes named them. The avatar
     *   factory adds each build's and update's groups (`AddConsumers`); an effect whose slot ends leaves its group
     *   (`_EndSlot`). Not a decorated member: the effects are the model's, which `GetResources` already reaches.
     */
    consumers = new Map();

    /** @type {number} The debug mode the doll draws in (`SetDebugMode`, `CjsAvatar.DebugMode`). */
    _debugMode = CjsAvatar.DebugMode.DEBUG_NONE;

    /**
     * @type {CjsAvatarDataGeneric|null} The generic the debug draw reads its rows from (`SetDebugData`), which the avatar
     *   factory hands the doll as it builds it; null before.
     */
    _debugGeneric = null;

    /**
     * @type {CjsAvatarDollDebugBind[]|null} Each drawn area's parameter the debug draw binds, and the entry of the flat
     *   texture it binds (`_GetDebugBinds`), found again after the drawn slots change; null until then.
     */
    _debugBinds = null;

    /**
     * @type {Map<string, CjsAvatarDollSlotResource>} The flat textures the debug draw binds, by res path, while the mode
     *   lasts: the doll's own entries, requested and linked as a slot's are (`_RequestResource`), so `IsGood` renews
     *   them, `RemoveCachedData` empties them, the next ask requests them again and `RebuildCachedData` binds them.
     */
    @type.map("CjsAvatarDollSlotResource")
    _debugTextures = new Map();

    /**
     * @type {Map<TriTextureParameter, CjsAvatarDollDebugSaved>} Each parameter the debug draw binds: what it held before,
     *   which `_EndDebugMode` puts back, and the flat texture it was last given. Not a decorated member: it is keyed by
     *   parameter. `IsGood` renews each original, `RemoveCachedData` lets go of one as of a slot entry, and
     *   `RebuildCachedData` fills it again.
     */
    _debugSaved = new Map();

    /**
     * @type {Map<string, ArrayLike<number>>} Each slot's colour in the debug draw (`debugColors`), by slot name, kept
     *   while the mode lasts.
     */
    _debugColors = new Map();

    /**
     * @type {CjsAvatarDollPublisher} The sRGB copies of its composed outputs, with their revisions and links. Typed, so
     *   `GetResources(doll)` reaches each copy.
     */
    @type.object.embed("CjsAvatarDollPublisher")
    _publisher = new CjsAvatarDollPublisher(this);

    /** Reused by `KeepAlive`, which runs each frame on a held doll. */
    static scratch = { resources: [], owned: new Set(), parameters: [] };

    /**
     * One part type's slot, as the doll draws it.
     * @param {string} partType The part type's name.
     * @returns {CjsAvatarDollSlot|null} The slot, or null when empty.
     */
    GetSlot(partType)
    {
        return this._slots.get(partType) ?? null;
    }

    /**
     * One part type's slot as the update in flight leaves it, for the build classes while they update the doll: the one
     * an update holds pending for it, if any, else the one drawn; null where it has none, or an update takes it out. With
     * no update pending, the drawn one (`GetSlot`).
     * @param {string} partType The part type's name.
     * @returns {CjsAvatarDollSlot|null} The slot, or null when empty.
     */
    GetUpdateSlot(partType)
    {
        const pending = this._pending.get(partType);
        if (pending !== undefined) return pending;
        if (this._removing.has(partType)) return null;
        return this.GetSlot(partType);
    }

    /**
     * The names of the slots the doll holds once the update in flight is in: the drawn ones it does not take out, then
     * the pending ones (`GetUpdateSlot`).
     * @returns {string[]} A new list.
     */
    GetUpdateSlotNames()
    {
        const names = [];
        for (const name of this._slots.keys()) if (!this._removing.has(name) && !this._pending.has(name)) names.push(name);
        for (const name of this._pending.keys()) names.push(name);
        return names;
    }

    /**
     * What the update in flight was built from, which a later update compares with: the pending update's (`EndUpdate`),
     * else what the doll draws was (`build`).
     * @returns {CjsAvatarDollBuild|null}
     */
    GetUpdateBuild()
    {
        return this._updateBuild ?? this.build;
    }

    /**
     * Puts a slot in for one part type, ending what was there: the old slot's links go, except for a resource another
     * slot still holds, and what it built ends (`_EndSlot`). Each texture and geometry of the new slot is requested from
     * its path through resMan, where it holds none, and linked to this doll. Setting the slot it holds again requests
     * what that slot names since.
     *
     * During an update (`StartUpdate`) the slot is held pending instead, built beside the one drawn: its resources are
     * requested and linked now, and it replaces the drawn one when the update is put in (`CommitUpdate`). A slot already
     * pending for the part type ends, never drawn. A slot drawn at once has the debug draw find its areas again
     * (`_GetDebugBinds`).
     * @param {string} partType The part type's name.
     * @param {CjsAvatarDollSlot} slot The slot, its textures and geometry named by path.
     * @returns {void}
     */
    SetSlot(partType, slot)
    {
        // The slot is in before its resources are requested: one already prepared is heard at once
        // (`RebuildCachedData`), which finds it there.
        const slots = this._updating ? this._pending : this._slots, old = slots.get(partType);
        slots.set(partType, slot);
        if (this._updating) this._removing.delete(partType);
        else this._debugBinds = null;
        for (const entry of slot.textures.values()) this._RequestResource(entry);
        for (const entry of slot.geometry.values()) this._RequestResource(entry);
        if (old !== undefined && old !== slot) this._DropSlot(old);
    }

    /**
     * Takes one part type's slot out: its links go, except for a resource another slot still holds, and what it built
     * ends (`_EndSlot`); what the morph step bakes from a source of its name goes with it (`SetMorphBake`). During an
     * update the drawn slot stays until the update is put in (`CommitUpdate`); a slot pending for the part type ends at
     * once, never drawn.
     * @param {string} partType The part type's name.
     * @returns {void}
     */
    RemoveSlot(partType)
    {
        if (this._updating)
        {
            const pending = this._pending.get(partType);
            this._pending.delete(partType);
            if (pending !== undefined) this._DropSlot(pending);
            if (this._slots.has(partType)) this._removing.add(partType);
            return;
        }

        const old = this._slots.get(partType);
        this._slots.delete(partType);
        this._morphBakes.delete(partType);
        this._DropSlot(old);
    }

    /**
     * Drops a slot that left the doll: its links go, except for a resource another slot still holds, and what it built
     * ends (`_EndSlot`).
     * @param {CjsAvatarDollSlot} slot The slot, no longer in `_slots` or `_pending`.
     * @returns {void}
     */
    _DropSlot(slot)
    {
        this._UnlinkEntries(slot.textures.values());
        this._UnlinkEntries(slot.geometry.values());
        this._EndSlot(slot);
    }

    /**
     * Puts new bake layers in a slot (`GetUpdateSlot`: the pending one, if any), keeping what it built
     * (`CjsAvatarDollSlot.ReplaceLayers`): each texture the new layers read is requested from its path, where the slot
     * holds none, and linked to this doll; the link to each texture only the old layers read goes, unless another slot
     * holds it. Layers are not drawn, so a drawn slot takes them in place: the compositor composes them when it is
     * handed the doll's layers again (`CjsAvatarBuildLayer.compose`).
     * @param {string} partType The slot's name.
     * @param {CjsAvatarLayer[]} layers The new layers, in drawing order.
     * @returns {void}
     */
    SetSlotLayers(partType, layers)
    {
        const slot = this.GetUpdateSlot(partType);
        const removed = slot.ReplaceLayers(layers);
        for (const entry of slot.textures.values()) this._RequestResource(entry);
        this._UnlinkEntries(removed);
    }

    /**
     * Starts an update (Carbon's batch of edits between `StartUpdate` and `EndUpdate`, as `Tr2Effect` takes them): until
     * `EndUpdate`, a slot set or taken out is held pending (`SetSlot`, `RemoveSlot`), and the meshes a slot builds are
     * not joined to the model (`AddMeshes`).
     *
     * Ours (extensions register: in-place edits): Carbon's modular object modifier edits a built object per part tag
     * (`EveModularObjectModifier.cpp:94-176`), with the part built at once; here a part is built beside the drawn one
     * and put in once its resources are good.
     * @returns {void}
     */
    StartUpdate()
    {
        this._updating = true;
    }

    /**
     * Ends an update: what runs once its slots are in (`commit`, with `data`) and what the update was built from
     * (`build`, which a later update compares with, `GetUpdateBuild`) are kept, and the update is put in at once when it
     * holds no slot pending (`CommitUpdate`); otherwise the doll keeps its pending slots alive and holds its
     * compositions back each frame until they are good (`Update`), and the avatar puts it in (`CjsAvatar.SetLOD`). A
     * later update before then replaces what it set again, and its commit runs in place of this one's.
     * @param {CjsAvatarDollCommit} commit What runs once the slots are in.
     * @param {*} data What it is handed.
     * @param {CjsAvatarDollBuild} build What the update was built from.
     * @returns {void}
     */
    EndUpdate(commit, data, build)
    {
        this._updating = false;
        this._commit = commit;
        this._commitData = data;
        this._updateBuild = build;
        if (!this.IsUpdatePending()) this.CommitUpdate();
    }

    /**
     * Whether an update holds slots not yet put in (`EndUpdate`).
     * @returns {boolean}
     */
    IsUpdatePending()
    {
        return this._pending.size > 0 || this._removing.size > 0;
    }

    /**
     * Whether every pending slot is good, as `IsGood` asks of a drawn one (`_IsSlotGood`): its textures and geometry,
     * its bake layers' included, and the geometry and materials of the meshes it built; each slot's answer for what it
     * draws is recorded (`CjsAvatarDollSlot.good`). Every slot is asked, so each renews. A resource that failed does not
     * hold it back (`_IsEntryGood`).
     * @returns {boolean}
     */
    IsUpdateGood()
    {
        let good = true;
        for (const [ name, slot ] of this._pending) if (!this._IsSlotGood(name, slot)) good = false;
        return good;
    }

    /**
     * Puts an update in, in one step: each slot it takes out, and each drawn slot a pending one replaces, ends
     * (`_EndSlot`); each pending slot becomes drawn, its meshes joining the model (`Tr2Model::AddMesh`,
     * `Tr2Model.cpp:200-203`; it is good, `IsUpdateGood`, so it is joined); what it was built from becomes `build`; then what the update said runs (`EndUpdate`: the
     * factory's commit, which takes out the slots it no longer names, bakes the morphs and orders the meshes). The caller resets the rig bindings of a model whose meshes changed
     * (`Tr2SkinnedObject::ResetAnimationBindings`, `Tr2SkinnedObject.cpp:475-481`), as `SetLOD` does for a model it
     * swaps (cpp:795-805). In a debug mode the drawn areas are found again and bound to their flat textures at once
     * (`_ApplyDebugMode`), so the frame that first draws the update draws it in debug colours. The update's areas that
     * sample a composed output as sRGB take its copy (`CjsAvatarDollPublisher.CommitUpdate`), which is of the output's
     * current revision: the update waits for it (`IsComposed`).
     * @returns {boolean} Whether the model gained or lost a mesh.
     */
    CommitUpdate()
    {
        let changed = false;
        for (const name of this._removing)
        {
            const old = this._slots.get(name);
            this._slots.delete(name);
            this._morphBakes.delete(name);
            if (old.joined && CjsAvatarDoll._HasMeshes(old)) changed = true;
            this._DropSlot(old);
        }
        this._removing.clear();

        // Each pending slot in first, so a resource it shares with the slot it replaces keeps its link.
        const replaced = [];
        for (const [ name, slot ] of this._pending)
        {
            const old = this._slots.get(name);
            this._slots.set(name, slot);
            slot.joined = true;
            for (const item of slot.built)
            {
                const mesh = CjsGraph.cast(item, Tr2Mesh);
                if (mesh === null) continue;
                this.model.AddMesh(mesh);
                changed = true;
            }
            if (old !== undefined && old !== slot) replaced.push(old);
        }
        this._pending.clear();
        for (const old of replaced)
        {
            if (old.joined && CjsAvatarDoll._HasMeshes(old)) changed = true;
            this._DropSlot(old);
        }

        if (this._updateBuild !== null) this.build = this._updateBuild;
        const commit = this._commit, data = this._commitData;
        this._commit = null;
        this._commitData = null;
        this._updateBuild = null;
        if (commit !== null) commit(this, data);

        this._publisher.CommitUpdate();

        this._debugBinds = null;
        if (this._debugMode !== CjsAvatar.DebugMode.DEBUG_NONE) this._ApplyDebugMode();
        return changed;
    }

    /**
     * Orders the model's meshes as a build of the doll would join them: the meshes of the named slots that are joined
     * (`CjsAvatarDollSlot.joined`), in the names' order and each slot's own, then any other mesh, as it was. Called once
     * an update is in (`CommitUpdate`), so a part built again draws where a new build would draw it, and after a slot
     * is put back (`UpdateDrawnSlots`), which orders by the names kept from the last call (`_order`).
     * @param {string[]} names The slots' names, in build order.
     * @returns {void}
     */
    OrderMeshes(names)
    {
        this._order = names;
        const model = this.model, meshes = [];
        for (const name of names)
        {
            const slot = this._slots.get(name);
            if (slot === undefined || !slot.joined) continue;
            for (const item of slot.built)
            {
                const mesh = CjsGraph.cast(item, Tr2Mesh);
                if (mesh !== null) meshes.push(mesh);
            }
        }
        const current = Array.from(model.meshes);
        for (const mesh of current) if (!meshes.includes(mesh)) meshes.push(mesh);

        let same = meshes.length === current.length;
        for (let i = 0; same && i < meshes.length; i++) same = meshes[i] === current[i];
        if (same) return;

        // `Remove(-1)` empties the list (`BlueList.Remove`); the model's own door then joins each in order.
        model.meshes.Remove(-1);
        for (const mesh of meshes) model.AddMesh(mesh);
    }

    /**
     * The meshes the doll's slots hold once the pending update is in (`CommitUpdate`), joined or held out
     * (`UpdateDrawnSlots`): the drawn slots' meshes but those of the slots the update replaces or takes out, then the
     * pending slots' meshes; with no update pending, every drawn slot's. The morph step reads its sources from them
     * (`CjsAvatarBuildMorph.update`, `commit`), so a slot held out keeps what it bakes.
     * @returns {Tr2Mesh[]} A new list.
     */
    GetUpdatedMeshes()
    {
        const meshes = [];
        for (const [ name, slot ] of this._slots)
        {
            if (this._removing.has(name) || this._pending.has(name)) continue;
            CjsAvatarDoll._AddMeshesOf(slot, meshes);
        }
        for (const slot of this._pending.values()) CjsAvatarDoll._AddMeshesOf(slot, meshes);
        return meshes;
    }

    /**
     * Adds the meshes a slot built.
     * @param {CjsAvatarDollSlot} slot The slot.
     * @param {Tr2Mesh[]} out The meshes, added to.
     * @returns {void}
     */
    static _AddMeshesOf(slot, out)
    {
        for (const item of slot.built)
        {
            const mesh = CjsGraph.cast(item, Tr2Mesh);
            if (mesh !== null) out.push(mesh);
        }
    }

    /**
     * Holds out of the model the meshes of each drawn slot whose last answer is not good (`CjsAvatarDollSlot.good`,
     * recorded by `IsGood` once a frame), and puts back those of each slot good again, in their draw order
     * (`OrderMeshes`, by the names it last ordered by, else the slots' own order). A slot put back marks the output of
     * each tattoo bake that draws one of its meshes (`_MarkBakesDrawing`), since a bake draws the model's meshes and
     * left it out while it was held. Nothing is asked here: the avatar calls it where it chooses what draws
     * (`CjsAvatar.SetLOD`), before the scene collects, so collection only meets good parts' meshes.
     *
     * Ours (extensions register: in-place edits): a part not good is not drawn, collected or shadowed until it is, as
     * an edit's pending slot is not (`StartUpdate`); Carbon's collection leaves out only a mesh whose geometry is not
     * good (`Tr2IntSkinnedObject.cpp:242-246`). The mesh list is Carbon's door for what a model draws; a mesh's and an
     * area's `display` stay the paper doll rules' choice.
     * @returns {boolean} Whether the model gained or lost a mesh: the caller resets the rig bindings
     *   (`Tr2SkinnedObject::ResetAnimationBindings`, `Tr2SkinnedObject.cpp:475-481`), as for an update put in.
     */
    UpdateDrawnSlots()
    {
        const model = this.model;
        if (model === null) return false;

        let changed = false, back = null;
        for (const slot of this._slots.values())
        {
            if (slot.good === slot.joined) continue;
            slot.joined = slot.good;
            if (!CjsAvatarDoll._HasMeshes(slot)) continue;
            changed = true;
            if (slot.joined)
            {
                (back ??= []).push(slot);
                continue;
            }
            for (const item of slot.built)
            {
                const mesh = CjsGraph.cast(item, Tr2Mesh);
                if (mesh === null) continue;
                const index = model.meshes.FindKey(mesh);
                // `Remove(-1)` empties the list (`BlueList.Remove`), so a missing mesh would take every other with it.
                if (index === -1) throw new Error("Avatar doll: the slot's mesh " + mesh.name + " is not in the doll's model");
                model.meshes.Remove(index);
            }
        }
        if (!changed) return false;

        // The names last ordered by, then any slot they do not name, in the slots' own order.
        const names = this._order === null ? [] : this._order.slice();
        for (const name of this._slots.keys()) if (!names.includes(name)) names.push(name);
        this.OrderMeshes(names);
        if (back === null) return true;
        for (const slot of back)
        {
            for (const item of slot.built)
            {
                const mesh = CjsGraph.cast(item, Tr2Mesh), geometry = mesh === null ? null : mesh.GetGeometryResource();
                if (geometry) this._MarkBakesDrawing(geometry);
            }
        }
        return true;
    }

    /**
     * Whether a slot built a mesh.
     * @param {CjsAvatarDollSlot} slot The slot.
     * @returns {boolean}
     */
    static _HasMeshes(slot)
    {
        for (const item of slot.built) if (CjsGraph.cast(item, Tr2Mesh) !== null) return true;
        return false;
    }

    /**
     * Ends what a slot that left this doll built, as Carbon's last reference to each dropping would
     * (`RootRefLock::FinalDelete`, `BlueClass.h:157-161`): a mesh leaves the model's mesh list through the list's own
     * remove (Carbon's `Tr2Model` has `AddMesh` and no `RemoveMesh`, `Tr2Model.h:35-49`) and ends with its areas' effects, whose
     * parameters no full-colour copy binds any more; an area leaves each mesh it is in, for every batch type, as
     * Carbon's loops over `TRIBATCHTYPE_COUNT_OF_BATCH_TYPES`; and every other object it built (an effect, the geometry a
     * morph bake made) ends, and each ended effect leaves its consumer group (`consumers`). Nothing else holds them: the
     * doll's slots hold what the build classes made. A full-colour copy no parameter samples any more is released
     * (`_ReleaseExpansion`). The debug draw lets go of what it kept for the ended effects' parameters
     * (`_debugSaved`), and finds the drawn areas again.
     *
     * A mesh that leaves a model this doll's avatar shows needs its rig bindings reset, which is the caller's
     * (`Tr2SkinnedObject::ResetAnimationBindings`, `Tr2SkinnedObject.cpp:475-481`). A pending slot's meshes were never
     * joined (`AddMeshes` during an update), nor are a slot's held out while it is not good (`UpdateDrawnSlots`), so
     * they only end (`CjsAvatarDollSlot.joined`).
     * @param {CjsAvatarDollSlot} slot The slot.
     * @returns {void}
     * @throws {Error} For a mesh a joined slot built that is not in the doll's model.
     */
    _EndSlot(slot)
    {
        const parameters = new Set(), effects = new Set();
        for (const item of slot.built)
        {
            const mesh = CjsGraph.cast(item, Tr2Mesh);
            if (mesh !== null)
            {
                if (slot.joined)
                {
                    const index = this.model.meshes.FindKey(mesh);
                    // `Remove(-1)` empties the list (`BlueList.Remove`), so a missing mesh would take every other with it.
                    if (index === -1) throw new Error("Avatar doll: the slot's mesh " + mesh.name + " is not in the doll's model");
                    this.model.meshes.Remove(index);
                }
                for (const area of mesh.GetAllAreas())
                {
                    if (area.effect === null) continue;
                    effects.add(area.effect);
                    for (const parameter of area.effect.resources)
                    {
                        parameters.add(parameter);
                        this._debugSaved.delete(parameter);
                    }
                    area.effect.Destruct();
                }
            }

            const area = CjsGraph.cast(item, Tr2MeshArea);
            if (area !== null)
            {
                if (area.effect !== null)
                {
                    effects.add(area.effect);
                    for (const parameter of area.effect.resources) this._debugSaved.delete(parameter);
                }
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

        this._debugBinds = null;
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
     * Releases one composed output's target and stops listening to it (`SetTarget`), with its sRGB copy, if it has one,
     * which its parameters leave for the target first (`CjsAvatarDollPublisher.ReleaseTarget`).
     * @param {string} name The output's name.
     * @returns {void}
     */
    _ReleaseTarget(name)
    {
        const texture = this.targets.get(name), listener = this._listeners.get(name);
        this._publisher.ReleaseTarget(name);
        texture.wrappedRenderTarget.OnTextureChange().UnregisterListener(listener, listener.Changed);
        CjsAvatarCompositor.releaseTarget(texture);
        this.targets.delete(name);
        this._listeners.delete(name);
    }

    /**
     * Joins a part's meshes to this doll's model, through Carbon's `Tr2Model::AddMesh` (`Tr2Model.cpp:200-203`), and
     * keeps them in the part's slot with each one's geometry, by its path. Each mesh's geometry is requested now
     * (`Tr2Mesh::InitializeGeometryResource`, `Tr2Mesh.cpp:107-138`): the paper doll's models author
     * `deferGeometryLoad`, and a joined mesh draws.
     * Called while the doll is built, before its
     * model is first bound to a rig, so every mesh binds then: Carbon's model hears of no inserted mesh, since nothing
     * sets its mesh list's notify (`Tr2SkinnedModel::OnListModified`, `Tr2SkinnedModel.cpp:274-281`, is never reached
     * through `m_meshes`). During an update (`StartUpdate`) the meshes are kept in the slot only, requested but not
     * joined: they join the model when the update is put in (`CommitUpdate`), whose caller rebinds the rig. Joined
     * meshes of a slot not yet good are held out before the first frame collects (`UpdateDrawnSlots`), so a new
     * character's parts draw as each is good.
     * @param {CjsAvatarDollSlot} slot The part's slot, not set yet.
     * @param {Tr2Mesh[]} meshes The meshes.
     * @returns {void}
     */
    AddMeshes(slot, meshes)
    {
        if (!this._updating) slot.joined = true;
        for (const mesh of meshes)
        {
            if (!this._updating) this.model.AddMesh(mesh);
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
     * Adds a build's or an update's consumer groups to the doll's (`consumers`), each effect once. An output settled with
     * nothing sampling it as sRGB is looked at again, as the new effects may (`CjsAvatarDollPublisher.AddConsumers`): an
     * update waits for that (`IsComposed`).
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
        this._publisher.AddConsumers();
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

        for (const slots of [ this._slots, this._pending ])
        {
            for (const slot of slots.values())
            {
                const entry = slot.textures.get(path);
                if (entry !== undefined && entry.resource !== null && entry.resource.IsGood())
                {
                    this._ExpandMaterial(entry.resource, expansion);
                    return;
                }
            }
        }
    }

    /**
     * Hands the doll the generic its debug draw reads its rows from (`debugColors`, `debugColorMap`,
     * `debugColorScales`, `debugTextures`), as the avatar factory builds it (`CjsAvatarFactory.BuildFromDefinition`).
     * @param {CjsAvatarDataGeneric} generic The generic.
     * @returns {void}
     */
    SetDebugData(generic)
    {
        this._debugGeneric = generic;
    }

    /**
     * The avatar's debug mode (`CjsAvatar.debugMode`), handed each frame (`CjsAvatar.PrePhysicsUpdate`). In the flat
     * mode every drawn area keeps its own effect, and that effect's texture parameters the generic names are bound to
     * flat textures (`_ApplyDebugMode`): its `debugColorMap` to its slot's colour, scaled where `debugColorScales` names
     * the effect's file, and each of `debugTextures` to its path. Back at `DEBUG_NONE`, each parameter takes back what it
     * held (`_EndDebugMode`). Nothing is built in either direction.
     *
     * Ours (extensions register: the avatar's debug draw), fed by data. Carbon's debug draws replace every
     * batch's pixel shader at draw with one override, which reads each batch's own material
     * (`Tr2RenderContextBase::RenderBatchesWithOverride`, `Tr2RenderContext.cpp:805-880`; `Tr2Shader::ApplyShaderOverride`,
     * `Tr2Shader.cpp:173-181`; called by `Tr2InteriorScene::RenderGeometry`, `Tr2InteriorScene.cpp:835-849`, and
     * `TriStepRenderObject::Execute`, `TriStepRenderObject.cpp:43-71`): a colour per slot would still have to be in each
     * area's material, and the area's own shader, with its alpha and clipping, would not draw. So the area's material is
     * what changes, through Carbon's own door (`TriTextureParameter::SetResource`, `TriTextureParameter.cpp:247-269`).
     * @param {number} mode The mode (`CjsAvatar.DebugMode`).
     * @returns {void}
     */
    SetDebugMode(mode)
    {
        if (mode === CjsAvatar.DebugMode.DEBUG_NONE)
        {
            if (this._debugMode !== mode) this._EndDebugMode();
            return;
        }

        this._debugMode = mode;
        this._ApplyDebugMode();
    }

    /**
     * Binds each drawn area's debug parameters to their flat textures (`SetDebugMode`, `CommitUpdate`,
     * `RebuildCachedData`). The binds are found again after the drawn slots change (`_GetDebugBinds`). A parameter met
     * the first time, or holding anything but the flat texture it was last given (an update, a full-colour copy or a
     * rebuild bound it since), has what it holds kept to put back. Then it takes its flat texture, where the doll's
     * entry holds one; an entry expiry emptied waits for the next ask (`IsGood`), and `RebuildCachedData` binds it.
     * @returns {void}
     */
    _ApplyDebugMode()
    {
        if (this._debugBinds === null) this._debugBinds = this._GetDebugBinds();

        const binds = this._debugBinds, saved = this._debugSaved;
        for (let i = 0; i < binds.length; i++)
        {
            const { parameter, entry } = binds[i], bound = parameter.resource;
            let kept = saved.get(parameter);
            if (kept === undefined) saved.set(parameter, kept = { original: bound, flat: null });
            else if (bound !== kept.flat) kept.original = bound;

            const flat = entry.resource;
            if (flat === null) continue;
            if (bound !== flat) parameter.SetResource(flat);
            kept.flat = flat;
        }
    }

    /**
     * Each drawn area's debug parameter and the doll's entry of the flat texture it binds (`_ApplyDebugMode`): the areas
     * of each mesh a drawn slot built, then each area a slot built into another slot's mesh, which takes its own slot's
     * colour. For each area's effect, once: its `debugColorMap` binds its slot's colour as a solid colour texture
     * (`ColorPrefix`, RGBA), the RGB scaled by the `debugColorScales` row that names the effect's file; each of
     * `debugTextures` binds its path. A parameter the effect does not have is left alone. The doll keeps one entry per
     * path (`_debugTextures`): a path met the first time is requested and linked, and an entry no bind uses any more is
     * let go of.
     * @returns {CjsAvatarDollDebugBind[]}
     */
    _GetDebugBinds()
    {
        const slots = new Map();
        for (const [ name, slot ] of this._slots)
        {
            for (const item of slot.built)
            {
                const mesh = CjsGraph.cast(item, Tr2Mesh);
                if (mesh !== null) for (const area of mesh.GetAllAreas()) if (area.effect !== null) slots.set(area.effect, name);
            }
        }
        for (const [ name, slot ] of this._slots)
        {
            for (const item of slot.built)
            {
                const area = CjsGraph.cast(item, Tr2MeshArea);
                if (area !== null && area.effect !== null) slots.set(area.effect, name);
            }
        }

        const generic = this._debugGeneric, binds = [], entries = new Map();
        for (const [ effect, name ] of slots)
        {
            const color = this._GetDebugColor(name), file = normalizeResPath(effect.effectFilePath);
            const row = generic.debugColorScales.find(entry => entry.name === file), scale = row === undefined ? 1 : row.value;
            const path = ColorPrefix + [ color[0] * scale, color[1] * scale, color[2] * scale, color[3] ].join(",");

            this._AddDebugBind(binds, entries, effect, generic.debugColorMap, path);
            for (const texture of generic.debugTextures) this._AddDebugBind(binds, entries, effect, texture.name, texture.value);
        }

        const unused = [];
        for (const [ path, entry ] of this._debugTextures) if (!entries.has(path)) unused.push(entry);
        this._debugTextures = entries;
        this._UnlinkEntries(unused);
        return binds;
    }

    /**
     * A slot's colour in the debug draw: the next of the generic's `debugColors` the first time it is asked, in turn,
     * then the same while the mode lasts (`_debugColors`).
     * @param {string} name The slot's name.
     * @returns {ArrayLike<number>}
     */
    _GetDebugColor(name)
    {
        let color = this._debugColors.get(name);
        if (color === undefined)
        {
            const colors = this._debugGeneric.debugColors;
            color = colors[this._debugColors.size % colors.length];
            this._debugColors.set(name, color);
        }
        return color;
    }

    /**
     * Adds a debug bind for an effect's texture parameter, where the effect has one of the name, with the doll's entry
     * of its flat texture: the one these binds already use for the path, else the doll's from before, else a new one,
     * requested and linked (`_RequestResource`).
     * @param {CjsAvatarDollDebugBind[]} binds The binds, added to.
     * @param {Map<string, CjsAvatarDollSlotResource>} entries The entries these binds use, by path, added to.
     * @param {Tr2Effect} effect The area's effect.
     * @param {string} name The parameter's name.
     * @param {string} path The flat texture's `res:` path.
     * @returns {void}
     */
    _AddDebugBind(binds, entries, effect, name, path)
    {
        const parameter = CjsGraph.cast(effect.GetResourceByName(name), TriTextureParameter);
        if (parameter === null) return;

        let entry = entries.get(path) ?? this._debugTextures.get(path);
        if (entry === undefined)
        {
            entry = new CjsAvatarDollSlotResource();
            entry.path = path;
            this._RequestResource(entry);
        }
        entries.set(path, entry);
        binds.push({ parameter, entry });
    }

    /**
     * Ends the debug draw (`SetDebugMode`, `OnDestruct`): each parameter it bound takes back what it held before
     * (`TriTextureParameter::SetResource`). One resMan let go of meanwhile, and no rebuild filled again, is null, and is
     * bound again when its path is good again (`RebuildCachedData`), as any parameter `RemoveCachedData` emptied. The
     * binds go with what was kept and the slots' colours, and the doll lets go of its flat textures and their links
     * (`_UnlinkEntries`), so nothing holds them any more.
     * @returns {void}
     */
    _EndDebugMode()
    {
        for (const [ parameter, kept ] of this._debugSaved) parameter.SetResource(kept.original);
        this._debugSaved.clear();
        this._debugBinds = null;

        const entries = Array.from(this._debugTextures.values());
        this._debugTextures.clear();
        this._UnlinkEntries(entries);
        this._debugColors.clear();
        this._debugMode = CjsAvatar.DebugMode.DEBUG_NONE;
    }

    /**
     * Hands the render jobs of the outputs marked to compose to the device's one-off render jobs, which compose them in
     * the render phase once their inputs are good (`CjsAvatarCompositor.schedule`). Called from the avatar's update.
     * While an update holds slots pending (`EndUpdate`), the doll keeps itself alive (`KeepAlive`, which reaches the
     * pending slots nothing draws), and composes nothing until they are good: the outputs then compose in this frame's
     * render jobs, after the scene has drawn the old slots, and the avatar puts the update in once they have run
     * (`CjsAvatar.SetLOD`), so no frame draws a composed target ahead of its meshes. A tattoo bake that draws a geometry
     * the commit bakes again composes once more in the frame after (`RebuildCachedData`).
     *
     * First it applies or drops the sRGB copies that have settled, and starts one for each output composed since its
     * last (`CjsAvatarDollPublisher.Update`).
     * @param {number} time Scene time.
     * @returns {void}
     */
    Update(time)
    {
        this._publisher.Update();
        if (this.IsUpdatePending())
        {
            this.KeepAlive();
            if (!this.IsUpdateGood()) return;
        }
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
     * Marks an output to compose, and every output whose base reads it. Each mark is a new composition revision of the
     * output (`CjsAvatarDollPublisher.MarkOutput`), so an sRGB copy started before it is dropped when it settles.
     * @param {string} name The output's name.
     * @returns {void}
     */
    MarkOutput(name)
    {
        this.marked.add(name);
        this._publisher.MarkOutput(name);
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
     * Whether everything the doll holds is good: every slot's textures and geometry and the geometry and materials of the
     * meshes it built (`_IsSlotGood`), every composed target, each composed layer's effects and textures (a failed one
     * does not hold the doll back; the compositor leaves its layer out), and its model's geometry. Each is asked, never
     * stopping at the first that is not good, so every one renews; an emptied slot or model geometry is requested again
     * from its path. The avatar asks it once a frame in its update, before and whether or not it is shown
     * (`CjsAvatar.PrePhysicsUpdate`), so the doll keeps what it holds, and its notify links, alive; a doll nothing
     * updates lets them expire (`RemoveCachedData`), and the next ask brings them back. Nothing asks it where batches
     * are collected. The answer is recorded (`good`), and so is each slot's for what it draws (`CjsAvatarDollSlot.good`),
     * a slot whose mesh draws a morph source not good while the source's slot is not; the avatar holds out of the model
     * the meshes of each slot whose answer is not good (`UpdateDrawnSlots`). A slot resource or mesh geometry that failed (its load
     * settled and it is not good, or resMan has none for its path) does not hold the doll back: it is logged once, with
     * its part type, and what reads it is not drawn (the compositor leaves out a layer whose texture failed; a mesh with
     * no geometry draws nothing), so the rest of the character shows (character plan, Rules: Failure).
     *
     * A model's geometry is requested again as `Tr2SkinnedModel.GetBatches` does. An update's pending slots are asked
     * too (`IsUpdateGood`).
     *
     * In a debug mode its flat textures are asked as its slots' are, and each original the debug draw keeps to put back
     * is asked too, as drawing would ask it (`TriTextureParameter.KeepAlive`), since its parameter draws a flat texture
     * instead. Neither holds the doll back: a parameter keeps what it holds until its flat texture is good.
     *
     * Each sRGB copy is asked too (`CjsAvatarDollPublisher.RenewPublished`), which renews it and this doll's link to it;
     * a copy is good once made.
     * @returns {boolean}
     */
    IsGood()
    {
        let good = this.IsUpdateGood();
        for (const [ name, slot ] of this._slots) if (!this._IsSlotGood(name, slot)) good = false;

        // The meshes after every slot's resources: a resource requested again (a morph source) bakes the geometry a
        // mesh of another slot draws (`RebuildCachedData`), so asking that mesh first would find it not yet good.
        for (const slot of this._slots.values()) if (!this._AreSlotMeshesGood(slot)) good = false;

        // A mesh that draws a morph source draws the geometry baked from it (`RebuildCachedData`), so its slot is not
        // good while the source's slot is not: a part never draws unbaked before its source loads.
        for (const slot of this._slots.values())
        {
            if (!slot.good) continue;
            for (const item of slot.built)
            {
                const mesh = CjsGraph.cast(item, Tr2Mesh);
                if (mesh === null || !this._morphBakes.has(mesh.geometryResPath)) continue;
                const source = this._slots.get(mesh.geometryResPath);
                if (source === undefined || source.good) continue;
                slot.good = false;
                break;
            }
        }

        for (const texture of this.targets.values()) if (!texture.wrappedRenderTarget.IsValid()) good = false;

        // Each composed layer, as its job asks it (`CjsAvatarStepComposeInputs.getFailed`): its effect and its bake's,
        // whose IsGood renews the textures their parameters bind, and each of those textures, so a texture no slot holds
        // (the operation table's) that resMan let go of is requested again too.
        for (const entry of this.layers) if (CjsAvatarStepComposeInputs.getFailed(entry) === null) good = false;

        const model = this.model;
        if (model !== null)
        {
            if (model.geometryRes === null && model.geometryResPath !== "") model.Initialize();
            if (model.geometryResPath !== "" && (model.geometryRes === null || !model.geometryRes.IsGood(model))) good = false;
        }

        for (const entry of this._debugTextures.values()) this._UseResource(entry);
        for (const kept of this._debugSaved.values()) if (kept.original !== null) kept.original.IsGood();
        this._publisher.RenewPublished();
        this.good = good;
        return good;
    }

    /**
     * Whether a slot's resources are good: each of its textures and geometry good or failed (`_IsEntryGood`). Each is
     * asked, so each renews. Records the slot's answer for what it draws (`CjsAvatarDollSlot.good`): all but its bake
     * layers' textures, which only the composition reads and the compositor waits for; its meshes are asked after
     * (`_AreSlotMeshesGood`).
     * @param {string} name The slot's name, for the log.
     * @param {CjsAvatarDollSlot} slot The slot.
     * @returns {boolean} Whether every resource it holds is good, its bake layers' textures included.
     */
    _IsSlotGood(name, slot)
    {
        let good = true, drawn = true;
        for (const [ path, entry ] of slot.textures)
        {
            if (this._IsEntryGood(entry, name)) continue;
            good = false;
            if (slot.SamplesTexture(path)) drawn = false;
        }
        for (const entry of slot.geometry.values()) if (!this._IsEntryGood(entry, name)) good = drawn = false;
        slot.good = drawn;
        return good;
    }

    /**
     * Whether each mesh a slot built is good (`_IsMeshGood`, which asks its geometry and its areas' materials, those
     * another slot built into it included). Each is asked, so each renews; a mesh not good marks the slot not good for
     * what it draws (`CjsAvatarDollSlot.good`).
     * @param {CjsAvatarDollSlot} slot The slot, its resources asked (`_IsSlotGood`).
     * @returns {boolean}
     */
    _AreSlotMeshesGood(slot)
    {
        let good = true;
        for (const item of slot.built)
        {
            const mesh = CjsGraph.cast(item, Tr2Mesh);
            if (mesh !== null && !this._IsMeshGood(mesh)) good = false;
        }
        if (!good) slot.good = false;
        return good;
    }

    /**
     * Whether a mesh's geometry is good or failed (logged once), and its areas' materials good.
     * @param {Tr2Mesh} mesh The mesh.
     * @returns {boolean}
     */
    _IsMeshGood(mesh)
    {
        let good = true;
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
        return good;
    }

    /**
     * Whether every composed output is drawn: no output is marked to compose, and no output's render job waits in the
     * device's one-off render jobs, which keep a job until it has run (`Tr2RenderJobs.cpp:47-69`). `IsGood` answers only
     * that the targets exist; a doll shown before this answers true would draw a target its job has not drawn yet.
     *
     * A doll that makes sRGB copies also waits for each output's copy to settle at the output's current revision
     * (`CjsAvatarDollPublisher.IsComposed`). So an update never goes in drawing the previous revision's copy
     * (`CjsAvatar.SetLOD`).
     * @returns {boolean}
     */
    IsComposed()
    {
        if (this.marked.size > 0) return false;
        const once = trinity.device.GetRenderJobs().once;
        for (const job of this.jobs.values()) if (once.includes(job)) return false;
        return this._publisher.IsComposed();
    }

    /**
     * What a texture parameter binds for the doll: during the debug draw, what is kept to put back for a parameter that
     * holds its flat texture, or holds nothing where resMan let go of that flat texture (`_debugSaved`); otherwise its
     * resource.
     * @param {TriTextureParameter} parameter The parameter.
     * @returns {ITr2TextureProvider|null}
     */
    GetBound(parameter)
    {
        const kept = this._debugSaved.get(parameter);
        return kept !== undefined && parameter.resource === kept.flat ? kept.original : parameter.resource;
    }

    /**
     * Binds a texture to a parameter for the doll (`TriTextureParameter::SetResource`, `TriTextureParameter.cpp:247-269`):
     * during the debug draw, a parameter that holds its flat texture (or nothing, where resMan let go of it) keeps what
     * it holds, and the texture is kept to put back instead (`GetBound`).
     * @param {TriTextureParameter} parameter The parameter.
     * @param {ITr2TextureProvider} texture The texture.
     * @returns {void}
     */
    BindParameter(parameter, texture)
    {
        const kept = this._debugSaved.get(parameter);
        if (kept !== undefined && parameter.resource === kept.flat) kept.original = texture;
        else parameter.SetResource(texture);
    }

    /**
     * Keeps everything this doll holds alive while nothing draws it. What the doll owns itself (its slots' textures and
     * geometry) it renews with `IsGood(this)`, which keeps its own notify links too, so a hidden doll's slots are not
     * emptied by expiry. Everything else its members reach (`GetResources(this)`: the model's meshes and effects, the
     * composed targets) gets `KeepAlive()`: `Tr2Effect.KeepAlive` renews only the effect, so calling each child's
     * `KeepAlive` would let a hidden doll's effect textures expire. Its pending slots are kept the same way, and so are
     * the debug draw's flat textures and its sRGB copies (`CjsAvatarDollPublisher.RenewOwned`); each original the debug
     * draw keeps to put back gets `KeepAlive()`. The doll calls it on itself each frame while an update is pending
     * (`Update`), as nothing draws those slots.
     *
     * Transient until the graph's keep-alive walk exists (graph plan § 5 item 13); that walk will call this where a
     * class has one.
     * @returns {void}
     */
    KeepAlive()
    {
        const { owned, resources } = CjsAvatarDoll.scratch;
        this._RenewSlots(this._slots, owned);
        this._RenewSlots(this._pending, owned);
        for (const entry of this._debugTextures.values())
        {
            if (!entry.resource) continue;
            entry.resource.IsGood(this);
            owned.add(entry.resource);
        }
        for (const kept of this._debugSaved.values()) if (kept.original !== null) kept.original.KeepAlive();
        this._publisher.RenewOwned(owned);

        // IsGood already renewed what the slots own; the rest of what the members reach is renewed once each.
        GetResources(this, resources);
        for (let i = 0; i < resources.length; i++) if (!owned.has(resources[i])) resources[i].KeepAlive();
        resources.length = 0;
        owned.clear();
    }

    /**
     * Renews each resource some slots hold with `IsGood(this)`, which keeps this doll's link (`KeepAlive`), and notes it.
     * @param {Map<string, CjsAvatarDollSlot>} slots The slots.
     * @param {Set<BlueAsyncRes>} owned The resources renewed, added to.
     * @returns {void}
     */
    _RenewSlots(slots, owned)
    {
        for (const slot of slots.values())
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
    }

    /**
     * Carbon's IBlueAsyncResNotifyTarget (`BlueAsyncRes.h:24-28`): a resource this doll owns is good again. An sRGB copy
     * of a composed output is its publisher's to bind (`CjsAvatarDollPublisher.RebuildPublished`), and nothing else is
     * done for it. A geometry
     * with a morph bake keyed by its source path is baked again, and the output of each tattoo bake that draws a mesh of
     * the geometry baked from it is marked to compose. A texture the built areas sample as full colour is expanded
     * (`_ExpandMaterial`). Then the composition's layers are scanned: each output a layer of which reads the resource's
     * path is marked to compose, and so is the output of each tattoo bake that draws a mesh of this geometry.
     *
     * The tattoo outputs follow the head geometry's rebuild (layer 7 decision 12): a morphed mesh draws the doll's baked
     * geometry, not its source, so the bake is the rebuild that changes what a tattoo bake draws.
     *
     * Each texture parameter of the effects the doll holds that `RemoveCachedData` let go of this resource's path is
     * bound again first (`TriTextureParameter::Initialize`, `TriTextureParameter.cpp:198-240`), so the outputs it
     * marks compose with it. In a debug mode, an original the debug draw keeps for such a parameter takes the resource
     * in the same way, since its parameter draws a flat texture instead: the resource is what `Initialize` binds, resMan
     * handing one per path. Then the debug draw binds again (`_ApplyDebugMode`): a flat texture good again, and any
     * parameter this rebuild bound.
     * @param {BlueAsyncRes} resource The resource.
     * @returns {void}
     */
    RebuildCachedData(resource)
    {
        if (!resource.IsGood()) return;
        if (this._publisher.RebuildPublished(resource)) return;

        const path = resource.GetPath(), { parameters } = CjsAvatarDoll.scratch;
        this._GetTextureParameters(parameters);
        for (const parameter of parameters) if (parameter.resource === null && parameter.resourcePath === path) parameter.Initialize();
        parameters.length = 0;
        for (const [ parameter, kept ] of this._debugSaved) if (kept.original === null && parameter.resourcePath === path) kept.original = resource;

        const baked = this._MorphBake(resource);
        if (baked !== null) this._MarkBakesDrawing(baked);

        const expansion = this._materialExpansions.get(path);
        if (expansion !== undefined) this._ExpandMaterial(resource, expansion);
        if (this._debugBinds !== null) this._ApplyDebugMode();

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
     * every parameter that samples it, through the doll (`BindParameter`). Where the copy already has an sRGB copy, the
     * parameters that sample it as sRGB bind that instead (`CjsAvatarDollPublisher.BindPublished`), so a current sRGB
     * copy is never put back to the linear target. A full-colour texture stays bound. A copy whose job a composition
     * dropped is composed again.
     *
     * Ours: run when the texture is good, not awaited.
     * @param {TriTextureRes} texture The good texture.
     * @param {CjsAvatarDollMaterialExpansion} expansion Its parameters and generic.
     * @returns {void}
     */
    _ExpandMaterial(texture, expansion)
    {
        if (!expansion.generic.textureEncodings.some(entry => texture.format === PixelFormat[entry.value])) return;
        const path = texture.GetPath();
        const copy = this.jobs.has(path) ? this.targets.get(path) : CjsAvatarCompositor.expand(this, expansion.generic, texture);
        for (const parameter of expansion.parameters) this.BindParameter(parameter, copy);
        if (this._publisher.publishedTargets.has(path)) this._publisher.BindPublished(path);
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
     * What graph `Destruct` does for the doll: ends its debug draw (`_EndDebugMode`), drops its composition and its
     * composed outputs' targets, drops its notify link to every resource its slots hold, as a Carbon owner removes
     * itself as a notify target when it ends, ends what its slots built and its model, so their own links go too, then
     * empties the slots. The doll is ours, so its teardown is `OnDestruct`, not a ported `_Destructor` (source-style.md
     * § Teardown hooks).
     * @param {object} [options] The graph's destruct options; unused.
     * @returns {boolean} True: nothing here refuses.
     */
    OnDestruct(options)
    {
        this._EndDebugMode();
        this._debugGeneric = null;
        this.ReleaseComposition();
        for (const name of Array.from(this.targets.keys())) this._ReleaseTarget(name);
        this._materialExpansions.clear();
        this.consumers.clear();

        // What each slot built ends with it (`_EndSlot`): the meshes and their effects, the areas, the geometry a morph
        // bake made. Nothing else holds them, so they end here, as Carbon's last reference dropping would
        // (`RootRefLock::FinalDelete`), and so does the model they were joined to, which only this doll holds.
        // A pending slot's meshes were never joined to the model.
        for (const slots of [ this._slots, this._pending ])
        {
            for (const slot of slots.values())
            {
                for (const entry of slot.textures.values()) if (entry.resource) blue.resMan.notify.Remove(this, entry.resource);
                for (const entry of slot.geometry.values()) if (entry.resource) blue.resMan.notify.Remove(this, entry.resource);
                this._EndSlot(slot);
            }
        }
        if (this.model !== null) this.model.Destruct();
        this.model = null;
        this._slots.clear();
        this._pending.clear();
        this._removing.clear();
        this._updateBuild = null;
        this._commit = null;
        this._commitData = null;
        this._morphBakes.clear();
        return true;
    }

    /**
     * resMan expired this doll's link to a resource: release what was derived from it, empty every slot entry holding
     * it, the debug draw's flat texture entries included, keeping the paths, and let go of it in every texture parameter
     * of the effects the doll holds (`TriTextureParameter::SetResource`, `TriTextureParameter.cpp:247-269`), keeping
     * theirs, and in what the debug draw keeps for each parameter it binds, so nothing in the doll still holds it. Use
     * requests it again (`IsGood`), and `RebuildCachedData` binds it again and composes what reads it. An sRGB copy of a
     * composed output is released instead, and each parameter that bound it takes the output's own target again
     * (`CjsAvatarDollPublisher.RemovePublished`); the next update makes a new copy of the output. The owner's half of the
     * link contract:
     * resource-lifecycle.md § resMan owns resource-owner links.
     *
     * Carbon never expires a resource, so it has no such callback.
     * @param {BlueAsyncRes} resource The resource.
     * @returns {void}
     */
    RemoveCachedData(resource)
    {
        this.ReleaseCachedData(resource);
        if (this._publisher.RemovePublished(resource)) return;

        for (const slots of [ this._slots, this._pending ])
        {
            for (const slot of slots.values())
            {
                for (const entry of slot.textures.values()) if (entry.resource === resource) entry.resource = null;
                for (const entry of slot.geometry.values()) if (entry.resource === resource) entry.resource = null;
            }
        }
        for (const entry of this._debugTextures.values()) if (entry.resource === resource) entry.resource = null;
        for (const kept of this._debugSaved.values())
        {
            if (kept.original === resource) kept.original = null;
            if (kept.flat === resource) kept.flat = null;
        }

        const { parameters } = CjsAvatarDoll.scratch;
        this._GetTextureParameters(parameters);
        for (const parameter of parameters) if (parameter.resource === resource) parameter.SetResource(null);
        parameters.length = 0;
        blue.resMan.notify.Remove(this, resource);
    }

    /**
     * Gathers the texture parameters of every effect the doll holds: its slots' built meshes' and areas' (a pending
     * slot's included), and its composition's layers' and their bakes'.
     * @param {TriTextureParameter[]} out The parameters, added to.
     * @returns {void}
     */
    _GetTextureParameters(out)
    {
        for (const slots of [ this._slots, this._pending ])
        {
            for (const slot of slots.values())
            {
                for (const item of slot.built)
                {
                    const mesh = CjsGraph.cast(item, Tr2Mesh);
                    if (mesh !== null) for (const area of mesh.GetAllAreas()) CjsAvatarDoll._AddTextureParameters(area.effect, out);
                    const area = CjsGraph.cast(item, Tr2MeshArea);
                    if (area !== null) CjsAvatarDoll._AddTextureParameters(area.effect, out);
                }
            }
        }
        for (const entry of this.layers)
        {
            CjsAvatarDoll._AddTextureParameters(entry.effect, out);
            if (entry.bake !== null) CjsAvatarDoll._AddTextureParameters(entry.bake.effectOverride, out);
        }
    }

    /**
     * Adds an effect's texture parameters.
     * @param {Tr2Effect|null} effect The effect, or null for an area with none.
     * @param {TriTextureParameter[]} out The parameters, added to.
     * @returns {void}
     */
    static _AddTextureParameters(effect, out)
    {
        if (effect === null) return;
        for (const resource of effect.resources)
        {
            const parameter = CjsGraph.cast(resource, TriTextureParameter);
            if (parameter !== null) out.push(parameter);
        }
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
     * Drops this doll's link to each resource released entries held (a slot's, or the debug draw's), unless an entry the
     * doll still has holds it (`_Holds`): a link is one per owner and resource.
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
     * Whether any slot in this doll holds a resource, a pending one included, or a flat texture entry of its debug draw.
     * @param {BlueAsyncRes} resource The resource.
     * @returns {boolean}
     */
    _Holds(resource)
    {
        for (const entry of this._debugTextures.values()) if (entry.resource === resource) return true;
        for (const slots of [ this._slots, this._pending ])
        {
            for (const slot of slots.values())
            {
                for (const entry of slot.textures.values()) if (entry.resource === resource) return true;
                for (const entry of slot.geometry.values()) if (entry.resource === resource) return true;
            }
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
