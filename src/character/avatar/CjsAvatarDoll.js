import { meta, type } from "#schema";
import { blue, IRoot, BlueList, IBlueAsyncResNotifyTarget } from "#blue";
import { PixelFormat } from "#consts/render-context";
import { TriBatchType } from "#consts/graphics";
import { normalizeResPath } from "#utils/path";
import { BeClasses } from "#exposure/registry";
import { TriRenderJob } from "../../trinity/renderJob/TriRenderJob.js";
import { Tr2Mesh } from "../../trinity/core/mesh/Tr2Mesh.js";
import { Tr2MeshArea } from "../../trinity/core/mesh/Tr2MeshArea.js";
import { ColorPrefix } from "../../trinity/resources/procedural/solidColorTexture.js";
import { TriTextureParameter } from "../../trinity/shader/parameter/TriTextureParameter.js";
import * as CcpLog from "#logging";
import "./CjsAvatarDollSlot.js";
import { CjsAvatarDollLayer } from "./CjsAvatarDollLayer.js";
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
 * What the debug draw keeps for a parameter it binds (`CjsAvatarDoll._debugSaved`, at the parameter's index in
 * `CjsAvatarDoll._debugParameters`): what the parameter held before,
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
 * It is asked once a frame (`IsGood`), and records its answer. A slot's meshes stay in the model whether or not the slot
 * is good: each resource is gated where it is used, as Carbon's collection passes over a mesh whose geometry is not
 * good (`Tr2IntSkinnedObject.cpp:230-264`). A drawn slot stays drawn while an edit builds its replacement beside it.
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
 * `RemoveCachedData` and filled again by `RebuildCachedData`.
 *
 * On WebGL2 its composed outputs' sRGB copies are its publisher's (`_publisher`, `CjsAvatarDollPublisher`), which it
 * calls where its own work reaches them. Each copy is the doll's own linked resource, as a flat debug texture is.
 *
 * Modelled on: Tr2SkinnedObjectLod (trinity/trinity/Tr2SkinnedObjectLOD.h:15-77)
 * Several `Tr2SkinnedModel`s on one skinned object, one shown as `visualModel`. Ours.
 * The doll uses IRoot for registered identity and graph lifetime; the native LOD helper itself is not an IRoot.
 */
@meta.define({
    name: "CjsAvatarDoll",
    inherit: [ IRoot, IBlueAsyncResNotifyTarget ],
    interfaces: [ IRoot ],
    notOwned: [
        "model"
    ],
})
export class CjsAvatarDoll extends IRoot
{

    /**
     * The model this doll builds. The avatar that shows it owns it as `visualModel`, as Carbon's skinned object owns
     * its model (`Tr2SkinnedModelPtr m_visualModel`, `Tr2SkinnedObject.h:172`); the doll does not.
     * @type {Tr2SkinnedModel|null}
     */
    @type.object.ref("Tr2SkinnedModel")
    model = null;

    /**
     * @type {TriTextureRes[]} The composed outputs, each named by its output (`GetTarget`): a generic output row's, or
     *   a full-colour copy's res path (`CjsAvatarCompositor.expand`). Each is a pathless texture over its render target,
     *   whose `KeepAlive` renews the target. Kept across compositions. A plain list, as the doll's slots are.
     */
    @type.list("TriTextureRes")
    targets = [];

    /**
     * @type {CjsAvatarDataGeneric|null} The generic the composition was composed with, handed down by the compositor
     *   (`SetComposition`). The doll holds it for the compositor and applies nothing from it.
     */
    _compositionGeneric = null;

    /**
     * @type {Map<string, CjsAvatarDataOutput>} Each composed output's row by name, in composing order (an output after
     *   the outputs it reads), handed down by the compositor (`SetComposition`, `AddComposedOutput`). The doll holds
     *   them for the compositor, which builds an output's job from its row when it schedules it.
     */
    _composedOutputs = new Map();

    /**
     * @type {TriRenderJob[]} The composition's jobs handed to the device's one-off render jobs. The device lets go of a
     *   job once it has run (`Tr2RenderJobs.cpp:47-69`), which leaves the doll its last holder: the doll ends its jobs when
     *   none of them is still to run (`_EndJobs`).
     */
    _runningJobs = [];

    /**
     * @type {CjsAvatarDollLayer[]} The composition's layers (`CjsAvatarCompositor`), each with the output it draws into,
     *   its effect and its tattoo bake, by output in the generic's order, then the full-colour copies'.
     */
    @type.list("CjsAvatarDollLayer")
    layers = new BlueList();

    /** @type {Array<{ name: string, reads: string }>} The outputs whose base is another output, and that output. */
    readers = [];

    /** @type {Set<string>} The outputs to compose: the next update builds their jobs for the render jobs. */
    marked = new Set();

    /** @type {Map<string, { doll: CjsAvatarDoll, name: string, Changed: function(): void }>} Each output target's change listener, kept here because the event holds its listeners weakly. */
    _listeners = new Map();

    /**
     * @type {Set<BlueAsyncRes|string>} The resources this doll found failed (`_IsEntryGood`, `IsGood`), or the paths
     *   resMan had none for, each logged once (`_NoteFailure`): a failed resource does not hold the doll back, and what
     *   reads it is not drawn.
     */
    _failed = new Set();

    /**
     * @type {BlueAsyncRes[]} What the doll's members reach (`GetResources(this)`), gathered when they last changed
     *   (`_ResourcesChanged`), so `KeepAlive` does not walk the doll each frame.
     */
    _gathered = [];

    /** @type {boolean} Whether a member has changed what it holds since `_gathered` was gathered. */
    _gatherStale = true;

    /**
     * @type {CjsAvatarDollSlot[]} The drawn slots, each named (`CjsAvatarDollSlot.name`, `GetSlot`). A plain list, as the
     *   slot's own are: the slot is ours, not a Carbon class, so its list is not a BlueList.
     */
    @type.list("CjsAvatarDollSlot")
    _slots = [];

    /**
     * @type {CjsAvatarDollSlot[]} The slots an update has built and not yet put in (`StartUpdate`, `CommitUpdate`),
     *   each named: their meshes are not in the model, and the doll keeps them alive (`Update`).
     */
    @type.list("CjsAvatarDollSlot")
    _pending = [];

    /** @type {Set<string>} The slots an update takes out when it is put in (`CommitUpdate`). */
    _removing = new Set();

    /**
     * @type {boolean} The doll's answer at its last ask (`IsGood`, once a frame from `CjsAvatar.PrePhysicsUpdate`):
     *   whether everything it holds was good. False until first asked.
     */
    good = false;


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

    /** @type {string[]} The slots' names in mesh order, by which the update's meshes join the model (`EndUpdate`). */
    _updateOrder = [];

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

    /** How far the worn shoes lift the body, in metres (`CjsAvatarBuildSole`); 0 stands it flat. */
    soleLift = 0;

    /** How far the worn shoes' heel tips the foot toe down, in degrees (`CjsAvatarBuildSole`). */
    solePitch = 0;

    /** The part type the sole came from, or "" for none (`CjsAvatarBuildSole.commit`). */
    soleType = "";

    /**
     * The bones the sole moves, the generic's `soleBones` rows (`CjsAvatarBuildSole`): each its name and
     * [x, y, z, role]; empty until a build.
     * @type {Array<{ name: string, value: Float32Array }>}
     */
    soleBones = [];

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

    /** @type {boolean} Its avatar's editor mode, handed each frame (`SetEditorMode`, `CjsAvatar.editorMode`). */
    _editorMode = false;

    /** @type {Set<string>} The outputs marked again after their composition was released, each logged once (`MarkOutput`). */
    _lostOutputs = new Set();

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
     * @type {CjsAvatarDollSlotResource[]} The flat textures the debug draw binds, one per res path, while the mode
     *   lasts: the doll's own entries, requested and linked as a slot's are (`_RequestResource`), so `IsGood` renews
     *   them, `RemoveCachedData` empties them, the next ask requests them again and `RebuildCachedData` binds them.
     */
    @type.list("CjsAvatarDollSlotResource")
    _debugTextures = [];

    /**
     * @type {TriTextureParameter[]} Each parameter the debug draw binds; what is kept for it is at the same index in
     *   `_debugSaved`. Not a decorated member: the two are plain lists, so the per-frame asks walk them by index.
     */
    _debugParameters = [];

    /**
     * @type {CjsAvatarDollDebugSaved[]} What the debug draw keeps for each parameter in `_debugParameters`, at the same
     *   index: what it held before, which `_EndDebugMode` puts back, and the flat texture it was last given. `IsGood`
     *   renews each original, `RemoveCachedData` lets go of one as of a slot entry, and `RebuildCachedData` fills it
     *   again.
     */
    _debugSaved = [];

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
    static scratch = { set_0: new Set(), array_0: [] };

    /**
     * One part type's slot, as the doll draws it.
     * @param {string} partType The part type's name.
     * @returns {CjsAvatarDollSlot|null} The slot, or null when empty.
     */
    GetSlot(partType)
    {
        return CjsAvatarDoll.findNamed(this._slots, partType);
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
        const pending = CjsAvatarDoll.findNamed(this._pending, partType);
        if (pending !== null) return pending;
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
        for (const { name } of this._slots)
        {
            if (!this._removing.has(name) && CjsAvatarDoll.findNamed(this._pending, name) === null) names.push(name);
        }
        for (const { name } of this._pending) names.push(name);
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
        this._ResourcesChanged();
        // The slot is in before its resources are requested: one already prepared is heard at once
        // (`RebuildCachedData`), which finds it there.
        slot.name = partType;
        const old = CjsAvatarDoll.putNamed(this._updating ? this._pending : this._slots, slot);
        if (this._updating) this._removing.delete(partType);
        else this._debugBinds = null;
        for (const entry of slot.textures) this._RequestResource(entry);
        for (const entry of slot.geometry) this._RequestResource(entry);
        if (old !== null && old !== slot) this._DropSlot(old);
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
        this._ResourcesChanged();
        if (this._updating)
        {
            const pending = CjsAvatarDoll.takeNamed(this._pending, partType);
            if (pending !== null) this._DropSlot(pending);
            if (CjsAvatarDoll.findNamed(this._slots, partType) !== null) this._removing.add(partType);
            return;
        }

        const old = CjsAvatarDoll.takeNamed(this._slots, partType);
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
        this._UnlinkEntries(slot.textures);
        this._UnlinkEntries(slot.geometry);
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
        this._ResourcesChanged();
        const slot = this.GetUpdateSlot(partType);
        const removed = slot.ReplaceLayers(layers);
        for (const entry of slot.textures) this._RequestResource(entry);
        this._UnlinkEntries(removed);
    }

    /**
     * Starts an update (Carbon's batch of edits between `StartUpdate` and `EndUpdate`, as `Tr2Effect` takes them): until
     * `EndUpdate`, a slot set or taken out is held pending (`SetSlot`, `RemoveSlot`), and the meshes a slot builds are
     * not joined to the model (`AddMeshes`).
     *
     * Ours (in-place edits): Carbon's modular object modifier edits a built object per part tag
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
     * @param {string[]} order The slots' names in mesh order (`CjsAvatarFactory.meshOrder`), by which the update's meshes join
     *   the model.
     * @returns {void}
     */
    EndUpdate(commit, data, build, order)
    {
        this._updating = false;
        this._commit = commit;
        this._commitData = data;
        this._updateBuild = build;
        this._updateOrder = order;
        if (!this.IsUpdatePending()) this.CommitUpdate();
    }

    /**
     * Whether an update holds slots not yet put in (`EndUpdate`).
     * @returns {boolean}
     */
    IsUpdatePending()
    {
        return this._pending.length > 0 || this._removing.size > 0;
    }

    /**
     * Whether every pending slot is good, as `IsGood` asks of a drawn one (`_IsSlotGood`): its textures and geometry,
     * its bake layers' included, and the geometry and materials of the meshes it built. Every slot is asked, so each
     * renews. A resource that failed does not hold it back (`_IsEntryGood`).
     * @returns {boolean}
     */
    IsUpdateGood()
    {
        let good = true;
        const pending = this._pending;
        for (let i = 0; i < pending.length; i++) if (!this._IsSlotGood(pending[i].name, pending[i])) good = false;
        return good;
    }

    /**
     * Puts an update in, in one step: each slot it takes out, and each drawn slot a pending one replaces, ends
     * (`_EndSlot`); each pending slot becomes drawn, its meshes joining the model where a build joins them
     * (`_JoinMeshes`; it is good, `IsUpdateGood`, so it is joined); what it was built from becomes `build`; then
     * what the update said runs (`EndUpdate`: the factory's commit, which takes out the slots it no longer names and
     * bakes the morphs). No drawn mesh leaves the model's list but one its slot's end takes out. The caller resets the
     * rig bindings of a model whose meshes changed (`Tr2SkinnedObject::ResetAnimationBindings`,
     * `Tr2SkinnedObject.cpp:475-481`), as `SetLOD` does for a model it swaps (cpp:795-805). In a debug mode the drawn
     * areas are found again and bound to their flat textures at once (`_ApplyDebugMode`), so the frame that first draws
     * the update draws it in debug colours. The update's areas that
     * sample a composed output as sRGB take its copy (`CjsAvatarDollPublisher.CommitUpdate`), which is of the output's
     * current revision: the update waits for it (`IsComposed`).
     * @returns {boolean} Whether the model gained or lost a mesh.
     */
    CommitUpdate()
    {
        this._ResourcesChanged();
        let changed = false;
        for (const name of this._removing)
        {
            const old = CjsAvatarDoll.takeNamed(this._slots, name);
            this._morphBakes.delete(name);
            if (old.joined && CjsAvatarDoll._HasMeshes(old)) changed = true;
            this._DropSlot(old);
        }
        this._removing.clear();

        // Each pending slot in first, so a resource it shares with the slot it replaces keeps its link.
        const replaced = [];
        for (const slot of this._pending)
        {
            const old = CjsAvatarDoll.putNamed(this._slots, slot);
            slot.joined = true;
            if (this._JoinMeshes(slot)) changed = true;
            if (old !== null && old !== slot) replaced.push(old);
        }
        this._pending.length = 0;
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
        this._updateOrder = [];
        if (commit !== null) commit(this, data);

        this._publisher.CommitUpdate();

        this._debugBinds = null;
        if (this._debugMode !== CjsAvatar.DebugMode.DEBUG_NONE) this._ApplyDebugMode();
        return changed;
    }

    /**
     * Joins a pending slot's meshes to the model where a build joins them: each one inserted, in the slot's own
     * order, after the meshes of every drawn slot before it in mesh order (`EndUpdate`'s order); a slot the order
     * does not name joins at the end. A mesh of a slot the update replaces stays until that slot ends (`_EndSlot`),
     * and no other drawn mesh moves.
     *
     * Ours: an in-place edit keeps the model, so it must keep mesh order, as Carbon's model only appends
     * (`Tr2Model.cpp:200-203`) and draws a character's transparent areas in reverse commit order: the skinned object
     * commits one batch per area in mesh order, all at its own depth (`Tr2IntSkinnedObject.cpp:204-217`, `:230-309`);
     * the interior scene sorts them stably by depth (`Tr2InteriorRenderBatch.h:38-65`) and reverses each run of one
     * depth (`Tr2InteriorScene.cpp:610-631`).
     * @param {CjsAvatarDollSlot} slot The slot, now drawn.
     * @returns {boolean} Whether it joined a mesh.
     */
    _JoinMeshes(slot)
    {
        const order = this._updateOrder, rank = order.indexOf(slot.name), owner = new Map();
        for (const drawn of this._slots)
        {
            if (drawn === slot || !drawn.joined) continue;
            const place = order.indexOf(drawn.name);
            for (const item of drawn.built) owner.set(item, place);
        }

        // After the last mesh of a slot before this one in mesh order.
        const meshes = this.model.meshes;
        let index = rank === -1 ? meshes.length : 0;
        for (let i = 0; rank !== -1 && i < meshes.length; i++)
        {
            const place = owner.get(meshes[i]);
            if (place !== undefined && place !== -1 && place < rank) index = i + 1;
        }

        let joined = false;
        for (const item of slot.built)
        {
            const mesh = BeClasses.DynamicCast(item, Tr2Mesh);
            if (mesh === null) continue;
            meshes.Insert(index++, mesh);
            joined = true;
        }
        return joined;
    }

    /**
     * Moves the named slots' meshes to the front of the model, in the names' order and each slot's own, the other meshes
     * keeping their order after them: a build's mesh order (`CjsAvatarFactory.meshOrder`). Called once a build's steps
     * have run, before the model is first bound to a rig.
     * Ours: Carbon ships no paper doll; this is Carbon known defect CE-501's fix (`CjsAvatarDataBuildStep.meshesFirst`).
     * @param {string[]} names The slots' names.
     * @returns {void}
     */
    MoveMeshesFirst(names)
    {
        const meshes = this.model.meshes;
        let index = 0;
        for (const name of names)
        {
            const slot = CjsAvatarDoll.findNamed(this._slots, name);
            if (slot === null) continue;
            for (const item of slot.built)
            {
                const mesh = BeClasses.DynamicCast(item, Tr2Mesh);
                if (mesh === null) continue;
                meshes.Move(meshes.FindKey(mesh), index++);
            }
        }
    }

    /**
     * The meshes the doll's slots hold once the pending update is in (`CommitUpdate`): the drawn slots' meshes but
     * those of the slots the update replaces or takes out, then the pending slots' meshes; with no update pending,
     * every drawn slot's. The morph step reads its sources from them (`CjsAvatarBuildMorph.update`, `commit`).
     * @returns {Tr2Mesh[]} A new list.
     */
    GetUpdatedMeshes()
    {
        const meshes = [];
        for (const slot of this._slots)
        {
            if (this._removing.has(slot.name) || CjsAvatarDoll.findNamed(this._pending, slot.name) !== null) continue;
            CjsAvatarDoll._AddMeshesOf(slot, meshes);
        }
        for (const slot of this._pending) CjsAvatarDoll._AddMeshesOf(slot, meshes);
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
            const mesh = BeClasses.DynamicCast(item, Tr2Mesh);
            if (mesh !== null) out.push(mesh);
        }
    }

    /**
     * Whether a slot built a mesh.
     * @param {CjsAvatarDollSlot} slot The slot.
     * @returns {boolean}
     */
    static _HasMeshes(slot)
    {
        for (const item of slot.built) if (BeClasses.DynamicCast(item, Tr2Mesh) !== null) return true;
        return false;
    }

    /**
     * The item of a name in one of the doll's named lists: its slots (`_slots`, `_pending`), composed outputs
     * (`targets`) or render jobs (`jobs`), or its publisher's sRGB copies (`publishedTargets`). Asked each frame
     * (`IsGood`).
     * @template {{ name: string }} T
     * @param {T[]} items The list.
     * @param {string} name The item's name.
     * @returns {T|null} The item, or null when the list holds none of that name.
     */
    static findNamed(items, name)
    {
        for (let i = 0; i < items.length; i++) if (items[i].name === name) return items[i];
        return null;
    }

    /**
     * Whether a job the doll handed to the device's one-off render jobs is still to run: enabled, and not run to its
     * end (`TriRenderJob.status`, Carbon's `m_status`, `TriRenderJob.cpp:9, 104-116`). A disabled job runs no step
     * and keeps its status, so it is not running.
     * @param {TriRenderJob} job The job.
     * @returns {boolean}
     */
    static isRunning(job)
    {
        const status = job.status;
        return job.enabled && (status === TriRenderJob.Status.RJ_INIT || status === TriRenderJob.Status.RJ_IN_PROGRESS);
    }

    /**
     * Puts an item in one of the doll's named lists, or its publisher's, in place of the one of its name, or at the end
     * when there is none.
     * @template {{ name: string }} T
     * @param {T[]} items The list.
     * @param {T} item The item, named.
     * @returns {T|null} The item it replaced, or null.
     */
    static putNamed(items, item)
    {
        for (let i = 0; i < items.length; i++)
        {
            if (items[i].name !== item.name) continue;
            const old = items[i];
            items[i] = item;
            return old;
        }

        items.push(item);
        return null;
    }

    /**
     * Takes the item of a name out of one of the doll's named lists, or its publisher's.
     * @template {{ name: string }} T
     * @param {T[]} items The list.
     * @param {string} name The item's name.
     * @returns {T|null} The item taken out, or null when the list held none of that name.
     */
    static takeNamed(items, name)
    {
        for (let i = 0; i < items.length; i++) if (items[i].name === name) return items.splice(i, 1)[0];
        return null;
    }

    /**
     * Lets go of what a slot that left this doll built, as Carbon's last reference to each dropping would
     * (`RootRefLock::FinalDelete`, `BlueClass.h:157-161`): a joined mesh leaves the model's mesh list through the list's
     * own `DestructItem` (Carbon's `Tr2Model` has `AddMesh` and no `RemoveMesh`, `Tr2Model.h:35-49`), which hands it to the
     * desMan, as the model owns its meshes; an area leaves each mesh it is in, for every batch type, as Carbon's loops
     * over `TRIBATCHTYPE_COUNT_OF_BATCH_TYPES`, and then ends; an effect ends with its areas
     * (`Tr2MeshArea.effect`); the geometry a morph bake made is resMan's and is only dropped. A pending slot's meshes
     * were never joined (`AddMeshes` during an update, `CjsAvatarDollSlot.joined`) and nothing else holds them, so they
     * end here. Each of the slot's effects leaves its consumer group (`consumers`), and a full-colour copy no parameter
     * samples any more is released (`_ReleaseExpansion`). The debug draw lets go of what it kept for the effects'
     * parameters (`_debugSaved`), and finds the drawn areas again.
     *
     * `CjsAvatarDollSlot.built` is an owned list, as a pending slot's meshes are its alone; once joined, a mesh is owned by
     * `model.meshes` too, whose `DestructItem` ends it.
     *
     * A mesh that leaves a model this doll's avatar shows needs its rig bindings reset, which is the caller's
     * (`Tr2SkinnedObject::ResetAnimationBindings`, `Tr2SkinnedObject.cpp:475-481`).
     * @param {CjsAvatarDollSlot} slot The slot.
     * @returns {void}
     * @throws {Error} For a mesh a joined slot built that is not in the doll's model.
     */
    _EndSlot(slot)
    {
        const parameters = new Set(), effects = new Set();
        for (const item of slot.built)
        {
            const mesh = BeClasses.DynamicCast(item, Tr2Mesh);
            if (mesh !== null)
            {
                for (const area of mesh.GetAllAreas())
                {
                    if (area.effect === null) continue;
                    effects.add(area.effect);
                    // An effect that ended with areas released before has let go of its members.
                    if (area.effect.IsDestructed()) continue;
                    for (const parameter of area.effect.resources)
                    {
                        parameters.add(parameter);
                        this._DeleteDebugSaved(parameter);
                    }
                }

                if (slot.joined)
                {
                    if (!this.model.meshes.DestructItem(mesh))
                        throw new Error("Avatar doll: the slot's mesh " + mesh.name + " is not in the doll's model");
                }
                else mesh.Destruct();
            }

            const area = BeClasses.DynamicCast(item, Tr2MeshArea);
            if (area !== null)
            {
                if (area.effect !== null)
                {
                    effects.add(area.effect);
                    if (!area.effect.IsDestructed()) for (const parameter of area.effect.resources) this._DeleteDebugSaved(parameter);
                }
                for (const owner of Array.from(area.GetOwnerMeshes()))
                {
                    for (let type = 0; type < TriBatchType.TRIBATCHTYPE_COUNT_OF_BATCH_TYPES; type++) owner.RemoveArea(type, area);
                }
                area.Destruct();
            }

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
     * Lets go of what the debug draw keeps for a parameter (`_debugSaved`), when it keeps anything (`_EndSlot`).
     * @param {TriTextureParameter} parameter The parameter.
     * @returns {void}
     */
    _DeleteDebugSaved(parameter)
    {
        const index = this._debugParameters.indexOf(parameter);
        if (index === -1) return;
        this._debugParameters.splice(index, 1);
        this._debugSaved.splice(index, 1);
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
        if (this.GetComposedOutput(path) !== null) this.ReleaseOutput(path);
    }

    /**
     * Releases a composed output nothing samples any more: its job, if one has not run yet, is disabled, its layers'
     * effects end and they leave the composition (`CjsAvatarCompositor.releaseOutput`), it is no longer marked, and its
     * target is released and stops being listened to (`_ReleaseTarget`). Composing it again builds a new target.
     * @param {string} name The output's name.
     * @returns {void}
     */
    ReleaseOutput(name)
    {
        this._ResourcesChanged();
        const layers = this.layers.filter(entry => entry.output === name);
        CjsAvatarCompositor.releaseOutput(this, name, layers);
        for (let i = this.layers.length - 1; i >= 0; i--) if (this.layers[i].output === name) this.layers.Remove(i);
        this._composedOutputs.delete(name);
        this.marked.delete(name);
        this._ReleaseTarget(name);
    }

    /**
     * Releases one composed output's target, with its sRGB copy, if it has one, which its parameters leave for the target
     * first, and its compressed texture, if it has one (`CjsAvatarDollPublisher.ReleaseTarget`). An output compressed in
     * its target's place has no target left (`ReleaseComposedTarget`).
     * @param {string} name The output's name.
     * @returns {void}
     */
    _ReleaseTarget(name)
    {
        this._ResourcesChanged();
        this._publisher.ReleaseTarget(name);
        if (this.GetTarget(name) !== null) this.ReleaseComposedTarget(name);
    }

    /**
     * Releases one composed output's target and stops listening to it (`SetTarget`). The publisher calls it once the
     * output's compressed texture is bound in the target's place (`CjsAvatarDollPublisher._ApplyCompressed`).
     * @param {string} name The output's name.
     * @returns {void}
     */
    ReleaseComposedTarget(name)
    {
        this._ResourcesChanged();
        const texture = this.GetTarget(name), listener = this._listeners.get(name);
        texture.wrappedRenderTarget.OnTextureChange().UnregisterListener(listener, listener.Changed);
        CjsAvatarCompositor.releaseTarget(texture);
        CjsAvatarDoll.takeNamed(this.targets, name);
        this._listeners.delete(name);
    }

    /**
     * A composed output's compressed texture (`CjsAvatarDollPublisher.GetCompressedTarget`).
     * @param {string} name The output's name.
     * @returns {TriTextureRes|null} The texture, or null when the output has none.
     */
    GetCompressedTarget(name)
    {
        return this._publisher.GetCompressedTarget(name);
    }

    /**
     * Joins a part's meshes to this doll's model, through Carbon's `Tr2Model::AddMesh` (`Tr2Model.cpp:200-203`), and
     * keeps them in the part's slot with each one's geometry, by its path. A mesh keeps its authored `deferGeometryLoad`
     * (`Tr2Mesh::Initialize`, `Tr2Mesh.cpp:28-33`), so it holds no geometry until the morph step gives it the doll's
     * baked geometry, or requests its own when its file holds no targets for it (`CjsAvatarBuildMorph.bakeMesh`); until
     * then collection passes over it (`Tr2IntSkinnedObject.cpp:242-246`).
     * Called while the doll is built, before its
     * model is first bound to a rig, so every mesh binds then: Carbon's model hears of no inserted mesh, since nothing
     * sets its mesh list's notify (`Tr2SkinnedModel::OnListModified`, `Tr2SkinnedModel.cpp:274-281`, is never reached
     * through `m_meshes`). During an update (`StartUpdate`) the meshes are kept in the slot only, not
     * joined: they join the model when the update is put in (`CommitUpdate`), whose caller rebinds the rig.
     * @param {CjsAvatarDollSlot} slot The part's slot, not set yet.
     * @param {Tr2Mesh[]} meshes The meshes.
     * @returns {void}
     */
    AddMeshes(slot, meshes)
    {
        this._ResourcesChanged();
        if (!this._updating) slot.joined = true;
        for (const mesh of meshes)
        {
            if (!this._updating) this.model.AddMesh(mesh);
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
        return this._UseResource(CjsAvatarDoll.findNamed(this._slots, partType).GetTextureByPath(path));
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
        return this._UseResource(CjsAvatarDoll.findNamed(this._slots, partType).GetGeometryByPath(path));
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
        for (const slot of this._slots)
        {
            for (const entry of slot.geometry)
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
        this._ResourcesChanged();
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
            for (const slot of slots)
            {
                const entry = slot.GetTextureByPath(path);
                if (entry !== null && entry.resource !== null && entry.resource.IsGood())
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
     * Ours (the avatar's debug draw), fed by data. Carbon's debug draws replace every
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

        const binds = this._debugBinds, parameters = this._debugParameters, saved = this._debugSaved;
        for (let i = 0; i < binds.length; i++)
        {
            const parameter = binds[i].parameter, entry = binds[i].entry, bound = parameter.resource;
            const index = parameters.indexOf(parameter);
            let kept;
            if (index === -1)
            {
                kept = { original: bound, flat: null };
                parameters.push(parameter);
                saved.push(kept);
            }
            else
            {
                kept = saved[index];
                if (bound !== kept.flat) kept.original = bound;
            }

            const flat = entry.resource;
            if (flat === null) continue;
            if (bound !== flat)
            {
                parameter.SetResource(flat);
                this._ResourcesChanged();
            }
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
        for (const slot of this._slots)
        {
            for (const item of slot.built)
            {
                const mesh = BeClasses.DynamicCast(item, Tr2Mesh);
                if (mesh !== null) for (const area of mesh.GetAllAreas()) if (area.effect !== null) slots.set(area.effect, slot.name);
            }
        }
        for (const slot of this._slots)
        {
            for (const item of slot.built)
            {
                const area = BeClasses.DynamicCast(item, Tr2MeshArea);
                if (area !== null && area.effect !== null) slots.set(area.effect, slot.name);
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
        for (const entry of this._debugTextures) if (!entries.has(entry.path)) unused.push(entry);
        this._debugTextures.length = 0;
        for (const entry of entries.values()) this._debugTextures.push(entry);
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
        const parameter = BeClasses.DynamicCast(effect.GetResourceByName(name), TriTextureParameter);
        if (parameter === null) return;

        let entry = entries.get(path) ?? this._debugTextures.find(held => held.path === path) ?? null;
        if (entry === null)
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
        this._ResourcesChanged();
        const parameters = this._debugParameters, saved = this._debugSaved;
        for (let i = 0; i < parameters.length; i++) parameters[i].SetResource(saved[i].original);
        parameters.length = 0;
        saved.length = 0;
        this._debugBinds = null;

        this._UnlinkEntries(this._debugTextures.splice(0));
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
     * last (`CjsAvatarDollPublisher.Update`). Last, outside editor mode (`SetEditorMode`), once no update is pending and
     * the composition is drawn (`IsComposed`), it starts compressing the composed outputs
     * (`CjsAvatarDollPublisher.Compress`), each bound in its target's place once it is made, and drops what composes it
     * again (`ReleaseComposition`): only the bound outputs stay, and the parts' source textures are no longer reached.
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
        if (!this._editorMode && this._compositionGeneric !== null && !this.IsUpdatePending() && this.IsComposed())
        {
            this._publisher.Compress();
            this.ReleaseComposition();
        }
    }

    /**
     * Sets the editor mode the doll composes in, handed by its avatar each frame (`CjsAvatar.editorMode`). In editor
     * mode the doll keeps what composes it again (its layers, their effects and bakes, and what it was composed with), as
     * the model will change; otherwise `Update` drops them once the composition is drawn.
     *
     * Ours (the avatar's editor mode).
     * @param {boolean} editorMode Whether the avatar is being edited.
     * @returns {void}
     */
    SetEditorMode(editorMode)
    {
        this._editorMode = editorMode;
    }

    /**
     * Puts in a composed output, named after it (`TriTextureRes.SetName`, which `GetTarget` finds), and listens to its
     * render target: a target the idle sweep released, or the device recreated blank, marks the output to compose again
     * (Carbon's `OnTextureChange`, `Tr2RenderTarget.cpp:488-508`).
     * @param {string} name The output's name.
     * @param {TriTextureRes} texture A pathless texture over its render target.
     * @returns {void}
     */
    SetTarget(name, texture)
    {
        this._ResourcesChanged();
        const listener = { doll: this, name, Changed() { this.doll.MarkOutput(this.name); } };
        texture.wrappedRenderTarget.OnTextureChange().RegisterListener(listener, listener.Changed);
        this._listeners.set(name, listener);
        texture.SetName(name);
        CjsAvatarDoll.putNamed(this.targets, texture);
    }

    /**
     * A composed output, by name.
     * @param {string} name The output's name.
     * @returns {TriTextureRes|null} Its texture, or null when the doll has none.
     */
    GetTarget(name)
    {
        return CjsAvatarDoll.findNamed(this.targets, name);
    }

    /**
     * Holds what the compositor composed with (`CjsAvatarCompositor.compose`): the generic and each composed output's
     * row, in composing order. The doll stores them for the compositor (`CjsAvatarCompositor.schedule`) and applies
     * nothing from them.
     * @param {CjsAvatarDataGeneric} generic The generic.
     * @param {Map<string, CjsAvatarDataOutput>} outputs The composed outputs' rows by name.
     * @returns {void}
     */
    SetComposition(generic, outputs)
    {
        this._compositionGeneric = generic;
        this._composedOutputs = outputs;
    }

    /**
     * Adds one composed output's row after the others (`CjsAvatarCompositor.expand`).
     * @param {CjsAvatarDataGeneric} generic The generic it was composed with.
     * @param {CjsAvatarDataOutput} output Its row.
     * @returns {void}
     */
    AddComposedOutput(generic, output)
    {
        this._compositionGeneric = generic;
        this._composedOutputs.set(output.name, output);
    }

    /**
     * The generic the composition was composed with.
     * @returns {CjsAvatarDataGeneric|null} The generic, or null before a composition.
     */
    GetCompositionGeneric()
    {
        return this._compositionGeneric;
    }

    /**
     * A composed output's row, by name.
     * @param {string} name The output's name.
     * @returns {CjsAvatarDataOutput|null} Its row, or null when the composition has none.
     */
    GetComposedOutput(name)
    {
        return this._composedOutputs.get(name) ?? null;
    }

    /**
     * The composed outputs' rows by name, in composing order.
     * @returns {Map<string, CjsAvatarDataOutput>}
     */
    GetComposedOutputs()
    {
        return this._composedOutputs;
    }

    /**
     * An output's job that is still to run (`isRunning`).
     * @param {string} name The output's name.
     * @returns {TriRenderJob|null} The job, or null when none waits to run.
     */
    GetRunningJob(name)
    {
        const running = this._runningJobs;
        for (let i = 0; i < running.length; i++) if (running[i].name === name && CjsAvatarDoll.isRunning(running[i])) return running[i];
        return null;
    }

    /**
     * Notes a job handed to the device's one-off render jobs (`CjsAvatarCompositor.schedule`); the doll ends it once
     * none of its jobs is still to run (`_EndJobs`).
     * @param {TriRenderJob} job The job.
     * @returns {void}
     */
    AddRunningJob(job)
    {
        this._runningJobs.push(job);
    }

    /**
     * Ends the composition's jobs, none of which is still to run. The device has let go of each that ran; one that was
     * disabled before it ran (`CjsAvatarCompositor.releaseOutput`) may wait in its one-off render jobs until their next
     * run, which reads only its `enabled` and drops it (TriRenderJob.cpp:22, Tr2RenderJobs.cpp:47-69). Each layer's bake,
     * which a job draws with and the layer keeps for the next composition, is taken out of the job's steps first.
     * @returns {void}
     */
    _EndJobs()
    {
        for (const job of this._runningJobs)
        {
            for (const entry of this.layers)
            {
                if (entry.bake === null) continue;
                const index = job.steps.indexOf(entry.bake);
                if (index !== -1) job.steps.Remove(index);
            }
            job.Destruct();
        }
        this._runningJobs.length = 0;
    }

    /**
     * Marks an output to compose, and every output whose base reads it. Each mark is a new composition revision of the
     * output (`CjsAvatarDollPublisher.MarkOutput`), so an sRGB copy started before it is dropped when it settles. An
     * output out of the composition (released, `ReleaseComposition`) is logged once instead.
     * @param {string} name The output's name.
     * @returns {void}
     */
    MarkOutput(name)
    {
        // A released composition has nothing to compose the output again with: a target the device recreated blank stays
        // blank until the avatar is built again, as a recreated device means a reload. Logged once.
        if (!this._composedOutputs.has(name))
        {
            if (this._lostOutputs.has(name)) return;
            this._lostOutputs.add(name);
            CcpLog.CCP_LOGERR("Avatar doll: the %s output cannot compose again: its composition was released", name);
            return;
        }
        this._ResourcesChanged();
        this.marked.add(name);
        this._publisher.MarkOutput(name);
        for (const reader of this.readers) if (reader.reads === name) this.MarkOutput(reader.name);
    }

    /**
     * Drops what a composition built, output by output as the compositor drops one it composes again
     * (`CjsAvatarCompositor.releaseOutput`): a job that has not run yet (disabled, so it runs no step), its layers'
     * effects, their bakes and the bakes' targets; then its jobs (`_EndJobs`), its layers, the full-colour copies' among
     * them, and what it was composed with (`SetComposition`). The targets the doll's areas bind stay; one nothing binds,
     * an output only other outputs read (the skin under the head's and body's diffuse), is released (`_ReleaseTarget`),
     * as a later composition composes it again. The targets that stay hold the only copy of their pixels, as nothing can
     * compose them again, so our idle sweep must not release them while their avatar is hidden and asks for nothing
     * (`CjsTriDeviceResources.PurgeInactive`): each is exempt (`_neverPurge`, as `Tr2ImpostorManager` exempts the targets
     * it cannot rebuild), as Carbon never evicts a device resource on a timer.
     * @returns {void}
     */
    ReleaseComposition()
    {
        this._ResourcesChanged();
        for (const name of this._composedOutputs.keys())
        {
            CjsAvatarCompositor.releaseOutput(this, name, this.layers.filter(entry => entry.output === name));
            if (!this._publisher.IsBound(this.GetTarget(name))) this._ReleaseTarget(name);
        }
        this._composedOutputs = new Map();
        const targets = this.targets;
        for (let i = 0; i < targets.length; i++) targets[i].wrappedRenderTarget._neverPurge = true;
        this._compositionGeneric = null;
        this._EndJobs();
        this.layers.Remove(-1);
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
     * are collected. The answer is recorded (`good`). A slot resource or mesh geometry that failed (its load
     * settled and it is not good, or resMan has none for its path) does not hold the doll back: it is logged once, with
     * its part type, and what reads it is not drawn (the compositor leaves out a layer whose texture failed; a mesh with
     * no geometry draws nothing), so the rest of the character shows.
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
        const slots = this._slots;
        for (let i = 0; i < slots.length; i++) if (!this._IsSlotGood(slots[i].name, slots[i])) good = false;

        // The meshes after every slot's resources: a resource requested again (a morph source) bakes the geometry a
        // mesh of another slot draws (`RebuildCachedData`), so asking that mesh first would find it not yet good.
        for (let i = 0; i < slots.length; i++) if (!this._AreSlotMeshesGood(slots[i])) good = false;


        const targets = this.targets;
        for (let i = 0; i < targets.length; i++) if (!targets[i].wrappedRenderTarget.IsValid()) good = false;

        // Each composed layer, as its job asks it (`CjsAvatarStepComposeInputs.getFailed`): its effect and its bake's,
        // whose IsGood renews the textures their parameters bind, and each of those textures, so a texture no slot holds
        // (the operation table's) that resMan let go of is requested again too.
        const layers = this.layers;
        for (let i = 0; i < layers.length; i++) if (CjsAvatarStepComposeInputs.getFailed(layers[i]) === null) good = false;

        const model = this.model;
        if (model !== null)
        {
            if (model.geometryRes === null && model.geometryResPath !== "") model.Initialize();
            if (model.geometryResPath !== "" && (model.geometryRes === null || !model.geometryRes.IsGood(model))) good = false;
        }

        const debugTextures = this._debugTextures;
        for (let i = 0; i < debugTextures.length; i++) this._UseResource(debugTextures[i]);
        const saved = this._debugSaved;
        for (let i = 0; i < saved.length; i++) if (saved[i].original !== null) saved[i].original.IsGood();
        this._publisher.RenewPublished();
        this.good = good;
        return good;
    }

    /**
     * Whether a slot's resources are good: each of its textures and geometry good or failed (`_IsEntryGood`). Each is
     * asked, so each renews; its meshes are asked after (`_AreSlotMeshesGood`).
     * @param {string} name The slot's name, for the log.
     * @param {CjsAvatarDollSlot} slot The slot.
     * @returns {boolean} Whether every resource it holds is good, its bake layers' textures included.
     */
    _IsSlotGood(name, slot)
    {
        let good = true;
        const textures = slot.textures, geometry = slot.geometry;
        for (let i = 0; i < textures.length; i++) if (!this._IsEntryGood(textures[i], name)) good = false;
        for (let i = 0; i < geometry.length; i++) if (!this._IsEntryGood(geometry[i], name)) good = false;
        return good;
    }

    /**
     * Whether each mesh a slot built is good (`_IsMeshGood`, which asks its geometry and its areas' materials, those
     * another slot built into it included). Each is asked, so each renews.
     * @param {CjsAvatarDollSlot} slot The slot, its resources asked (`_IsSlotGood`).
     * @returns {boolean}
     */
    _AreSlotMeshesGood(slot)
    {
        let good = true;
        const built = slot.built;
        for (let i = 0; i < built.length; i++)
        {
            const mesh = BeClasses.DynamicCast(built[i], Tr2Mesh);
            if (mesh !== null && !this._IsMeshGood(mesh)) good = false;
        }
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
        // Each area list in batch type order, as GetAllAreas gathers them (Tr2MeshBase.cpp:554-565), without the new
        // array it returns: this runs for every mesh every frame.
        for (let type = 0; type < TriBatchType.TRIBATCHTYPE_COUNT_OF_BATCH_TYPES; type++)
        {
            const areas = mesh.GetAreas(type);
            for (let index = 0; index < areas.length; index++)
            {
                const material = areas[index].GetMaterialInterface();
                if (material && !material.IsGood()) good = false;
            }
        }
        return good;
    }

    /**
     * Whether every composed output is drawn: no output is marked to compose, and no job the doll handed to the
     * device's one-off render jobs is still to run (`isRunning`); the device keeps a job until it has run
     * (`Tr2RenderJobs.cpp:47-69`); when none is, the doll ends them (`_EndJobs`). `IsGood` answers only that the targets
     * exist; a doll shown before this answers true would draw a target its job has not drawn yet.
     *
     * A doll that makes sRGB copies also waits for each output's copy to settle at the output's current revision
     * (`CjsAvatarDollPublisher.IsComposed`). So an update never goes in drawing the previous revision's copy
     * (`CjsAvatar.SetLOD`).
     * @returns {boolean}
     */
    IsComposed()
    {
        if (this.marked.size > 0) return false;
        const running = this._runningJobs;
        for (let i = 0; i < running.length; i++) if (CjsAvatarDoll.isRunning(running[i])) return false;
        this._EndJobs();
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
        const index = this._debugParameters.indexOf(parameter);
        if (index === -1) return parameter.resource;
        const kept = this._debugSaved[index];
        return parameter.resource === kept.flat ? kept.original : parameter.resource;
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
        this._ResourcesChanged();
        const index = this._debugParameters.indexOf(parameter);
        if (index !== -1 && parameter.resource === this._debugSaved[index].flat) this._debugSaved[index].original = texture;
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
     * (`Update`), as nothing draws those slots. What the members reach is the list gathered when they last changed
     * (`_gathered`), so the doll is walked only after a change, never each frame.
     *
     * @returns {void}
     */
    KeepAlive()
    {
        const set_0 = CjsAvatarDoll.scratch.set_0;
        this._RenewSlots(this._slots, set_0);
        this._RenewSlots(this._pending, set_0);
        const debugTextures = this._debugTextures;
        for (let i = 0; i < debugTextures.length; i++)
        {
            const resource = debugTextures[i].resource;
            if (!resource) continue;
            resource.IsGood(this);
            set_0.add(resource);
        }
        const saved = this._debugSaved;
        for (let i = 0; i < saved.length; i++) if (saved[i].original !== null) saved[i].original.KeepAlive();
        this._publisher.RenewOwned(set_0);

        // IsGood already renewed what the slots own; the rest of what the members reach is renewed once each.
        if (this._gatherStale)
        {
            this._gathered.length = 0;
            blue.traversal.GetResources(this, this._gathered);
            this._gatherStale = false;
        }
        const gathered = this._gathered;
        for (let i = 0; i < gathered.length; i++) if (!set_0.has(gathered[i])) gathered[i].KeepAlive();
        set_0.clear();
    }

    /**
     * Notes that a member has changed what it holds, so the next `KeepAlive` gathers again. Each method that changes
     * what a typed member holds calls it: no single notice covers them, as the doll is no `INotify`, its members are
     * plain arrays, and a change inside a member (a slot's entries, an effect parameter's resource) reaches no owner.
     * @returns {void}
     */
    _ResourcesChanged()
    {
        this._gatherStale = true;
    }

    /**
     * Renews each resource some slots hold with `IsGood(this)`, which keeps this doll's link (`KeepAlive`), and notes it.
     * @param {CjsAvatarDollSlot[]} slots The slots.
     * @param {Set<BlueAsyncRes>} owned The resources renewed, added to.
     * @returns {void}
     */
    _RenewSlots(slots, owned)
    {
        for (let i = 0; i < slots.length; i++)
        {
            const textures = slots[i].textures, geometry = slots[i].geometry;
            for (let j = 0; j < textures.length; j++)
            {
                const resource = textures[j].resource;
                if (!resource) continue;
                resource.IsGood(this);
                owned.add(resource);
            }
            for (let j = 0; j < geometry.length; j++)
            {
                const resource = geometry[j].resource;
                if (!resource) continue;
                resource.IsGood(this);
                owned.add(resource);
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
     * The tattoo outputs follow the head geometry's rebuild: a morphed mesh draws the doll's baked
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
        this._ResourcesChanged();
        if (!resource.IsGood()) return;
        if (this._publisher.RebuildPublished(resource)) return;

        const path = resource.GetPath(), array_0 = CjsAvatarDoll.scratch.array_0;
        this._GetTextureParameters(array_0);
        for (const parameter of array_0) if (parameter.resource === null && parameter.resourcePath === path) parameter.Initialize();
        array_0.length = 0;
        const parameters = this._debugParameters, saved = this._debugSaved;
        for (let i = 0; i < parameters.length; i++) if (saved[i].original === null && parameters[i].resourcePath === path) saved[i].original = resource;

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
        for (const slot of this._slots)
        {
            for (const entry of slot.geometry)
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
        const copy = this.GetComposedOutput(path) !== null ? this.GetTarget(path) : CjsAvatarCompositor.expand(this, expansion.generic, texture);
        for (const parameter of expansion.parameters) this.BindParameter(parameter, copy);
        if (this._publisher.GetPublishedTarget(path) !== null) this._publisher.BindPublished(path);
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
     * What graph `Destruct` does for the doll: ends its debug draw (`_EndDebugMode`), drops its composition and its
     * composed outputs' targets, drops its notify link to every resource its slots hold, as a Carbon owner removes
     * itself as a notify target when it ends, lets go of what its slots built (`_EndSlot`), then empties the slots.
     * Its model is the avatar's (`visualModel`), which ends it: the doll only drops its reference.
     * @param {object} [options] The graph's destruct options; unused.
     */
    OnDestruct(options)
    {
        this._EndDebugMode();
        this._debugGeneric = null;
        this.ReleaseComposition();
        for (const { name } of this.targets.slice()) this._ReleaseTarget(name);
        for (const { name } of this._publisher.compressedTargets.slice()) this._ReleaseTarget(name);
        this._materialExpansions.clear();
        this.consumers.clear();

        // Each slot lets go of what it built (`_EndSlot`): a joined mesh leaves the model, which ends it, and a pending
        // slot's meshes, never joined, end.
        for (const slots of [ this._slots, this._pending ])
        {
            for (const slot of slots)
            {
                for (const entry of slot.textures) if (entry.resource) entry.resource.RemoveNotifyTarget(this);
                for (const entry of slot.geometry) if (entry.resource) entry.resource.RemoveNotifyTarget(this);
                this._EndSlot(slot);
            }
        }
        this.model = null;
        this._slots.length = 0;
        this._pending.length = 0;
        this._removing.clear();
        this._updateBuild = null;
        this._commit = null;
        this._commitData = null;
        this._morphBakes.clear();
        this._gathered.length = 0;
    }

    /**
     * resMan expired this doll's link to a resource: release what was derived from it, empty every slot entry holding
     * it, the debug draw's flat texture entries included, keeping the paths, and let go of it in every texture parameter
     * of the effects the doll holds (`TriTextureParameter::SetResource`, `TriTextureParameter.cpp:247-269`), keeping
     * theirs, and in what the debug draw keeps for each parameter it binds, so nothing in the doll still holds it. Use
     * requests it again (`IsGood`), and `RebuildCachedData` binds it again and composes what reads it. An sRGB copy of a
     * composed output is released instead, and each parameter that bound it takes the output's own target again
     * (`CjsAvatarDollPublisher.RemovePublished`); the next update makes a new copy of the output.
     * For a cached source, the doll removes its resource-manager notify link after releasing its references.
     *
     * Carbon never expires a resource, so it has no such callback.
     * @param {BlueAsyncRes} resource The resource.
     * @returns {void}
     */
    RemoveCachedData(resource)
    {
        this._ResourcesChanged();
        this.ReleaseCachedData(resource);
        if (this._publisher.RemovePublished(resource)) return;

        for (const slots of [ this._slots, this._pending ])
        {
            for (const slot of slots)
            {
                for (const entry of slot.textures) if (entry.resource === resource) entry.resource = null;
                for (const entry of slot.geometry) if (entry.resource === resource) entry.resource = null;
            }
        }
        for (const entry of this._debugTextures) if (entry.resource === resource) entry.resource = null;
        const saved = this._debugSaved;
        for (let i = 0; i < saved.length; i++)
        {
            if (saved[i].original === resource) saved[i].original = null;
            if (saved[i].flat === resource) saved[i].flat = null;
        }

        const array_0 = CjsAvatarDoll.scratch.array_0;
        this._GetTextureParameters(array_0);
        for (const parameter of array_0) if (parameter.resource === resource) parameter.SetResource(null);
        array_0.length = 0;
        resource.RemoveNotifyTarget(this);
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
            for (const slot of slots)
            {
                for (const item of slot.built)
                {
                    const mesh = BeClasses.DynamicCast(item, Tr2Mesh);
                    if (mesh !== null) for (const area of mesh.GetAllAreas()) CjsAvatarDoll._AddTextureParameters(area.effect, out);
                    const area = BeClasses.DynamicCast(item, Tr2MeshArea);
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
            const parameter = BeClasses.DynamicCast(resource, TriTextureParameter);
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
        if (entry.resource !== null) entry.resource.AddNotifyTarget(this);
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
            if (entry.resource !== null && !this._Holds(entry.resource)) entry.resource.RemoveNotifyTarget(this);
        }
    }

    /**
     * Whether any slot in this doll holds a resource, a pending one included, or a flat texture entry of its debug draw.
     * @param {BlueAsyncRes} resource The resource.
     * @returns {boolean}
     */
    _Holds(resource)
    {
        for (const entry of this._debugTextures) if (entry.resource === resource) return true;
        for (const slots of [ this._slots, this._pending ])
        {
            for (const slot of slots)
            {
                for (const entry of slot.textures) if (entry.resource === resource) return true;
                for (const entry of slot.geometry) if (entry.resource === resource) return true;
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
