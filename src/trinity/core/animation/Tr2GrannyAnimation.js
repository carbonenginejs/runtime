import { BeClasses } from "#exposure/registry";
import { blue } from "#blue";

import { exposure as be } from "#be";
import { ITr2AnimationUpdater } from "./ITr2AnimationUpdater.js";
// Source: trinity/trinity/Tr2GrannyAnimation.h
// Source: trinity/trinity/Tr2GrannyAnimation.cpp
import { IInitialize } from "#exposure/interfaces/IInitialize";
//
// Hand-maintained (promoted from src/trinity/generated/trinityCore; the generator skips
// it while this file exists). Promoted to give GetMeshBoneMatrixList Carbon's
// storage: one contiguous Float4x3 palette rather than an array of mat4.
import { box3 } from "#math/box3";
import { mat3 } from "#math/mat3";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { type } from "#schema";
import { TriGeometryRes } from "../../resources/geometry/TriGeometryRes.js";
import { TriGrannyRes } from "../../resources/geometry/granny/TriGrannyRes.js";
import { CjsGrannyCurves } from "../../curves/track/CjsGrannyCurves.js";
import { CjsCmfFormat } from "#resource/formats/cmf";
import * as CcpLog from "#logging";
import { GrannyBoneOffset } from "./GrannyBoneOffset.js";
import { Tr2GrannyAnimationLayer } from "./Tr2GrannyAnimationLayer.js";
import { Tr2Renderer } from "../Tr2Renderer.js";
import { IBlueAsyncResNotifyTarget } from "../../../blue/interfaces/IBlueAsyncResNotifyTarget.js";


/** Carbon's Tr2GrannyAnimationLayer( defaultBoneWeight, layerWeight ) constructor (Tr2GrannyAnimationLayer.cpp:54-75). */
function createLayer(name, layerWeight, defaultBoneWeight)
{
  const layer = new Tr2GrannyAnimationLayer();
  layer.name = name;
  layer.weight = layerWeight;
  layer.defaultBoneWeight = defaultBoneWeight;
  return layer;
}


function getName(value)
{
  return String(value.name ?? value.Name ?? "");
}


/**
 * The record `getBoneList` fills and returns: Carbon's two output references (`bones`, `boneCount`). One shared record,
 * overwritten by the next call, so a caller reads it at once and never keeps it.
 */
const BONE_LIST = { bones: null, boneCount: 0 };

/**
 * Renews one animation resource's use through `KeepAlive`, which keeps it from
 * expiring under BlueResMan's automatic purge; anything that is not a
 * geometry or Granny resource (decoded data, null) is passed over.
 *
 * @param {*} resource The resource a controller samples, or its decoded data.
 * @param {Tr2GrannyAnimation} target Animation owner whose registered links renew.
 */
function RenewAnimationResource(resource, target)
{
  const owner = BeClasses.DynamicCast(resource, TriGeometryRes) ?? BeClasses.DynamicCast(resource, TriGrannyRes);
  if (owner) owner.IsGood(target);
}


/**
 * The mesh bone palette of an animation updater, or nulls when it has none.
 *
 * Carbon `Tr2GrannyAnimationUtils::GetBoneList` (Tr2GrannyAnimation.cpp:24-45),
 * which every bone consumer calls before threading `(bones, boneCount)` down.
 * An uninitialised updater or a zero bone count yields the same shape as no
 * updater at all, so callers need one branch rather than three.
 *
 * The palette is BORROWED - it is the updater's live buffer, rewritten in place
 * each frame. Do not retain it across frames or mutate it.
 *
 * @adapted Carbon writes two output references and returns whether there are bones; ours fills and returns one shared
 *   record, read at once by every caller.
 * @param {?Tr2GrannyAnimation} animationUpdater The updater, or null.
 * @returns {{bones: ?Float32Array, boneCount: number}} The shared record, valid until the next call.
 */
export function getBoneList(animationUpdater)
{
  BONE_LIST.bones = null;
  BONE_LIST.boneCount = 0;
  if (animationUpdater && animationUpdater.IsInitialized())
  {
    BONE_LIST.boneCount = animationUpdater.GetMeshBoneCount();
    if (BONE_LIST.boneCount)
    {
      BONE_LIST.bones = animationUpdater.GetMeshBoneMatrixList();
    }
  }
  return BONE_LIST;
}


/** Carbon MAX_JOINT_COUNT (Tr2GrannyAnimation.cpp:66): the most mesh bones a palette holds. */
const MAX_JOINT_COUNT = 254;

/** Ours: the still-pose key while the base layer has no active request, so its sample writes nothing (_StillPoseRequest). */
const NO_ACTIVE_REQUEST = { animation: null };

/**
 * Ours: whether a play request has morph tracks for the sample to write.
 *
 * @param {object} request A layer's play request.
 * @returns {boolean} Whether it has any.
 */
function hasMorphTracks(request)
{
  return request.morphTracks !== null && request.morphTracks.length > 0;
}

/**
 * Ours: whether a compiled curve gives one value at every time: none, or a constant (CjsGrannyCurves.compileTrack).
 *
 * @param {?object} curve A compiled curve, or null.
 * @returns {boolean} Whether it is constant.
 */
function isConstantCurve(curve)
{
  return curve === null || curve.constant !== null;
}

/** CMF bone channel target types, by the runtime bone slot each one writes. */
const CMF_CHANNEL_SLOTS = Object.freeze({
  BonePosition: "position",
  BoneRotation: "orientation",
  BoneScale: "scaleShear"
});

/** Scratch for a sampled CMF scale, written into a scaleShear diagonal. */
const cmfScale = vec3.create();

/**
 * Carbon IsPrepared on one resource slot (blue/include/BlueAsyncRes.h:87-90). Decoded data given in place of a
 * resource stands prepared; a slot expiry emptied (null) is not, as it waits for its reload.
 *
 * @param {*} value A primary or secondary slot.
 * @returns {boolean} Whether the slot is prepared.
 */
function isSlotPrepared(value)
{
  if (value === null) return false;
  const resource = BeClasses.DynamicCast(value, TriGeometryRes) ?? BeClasses.DynamicCast(value, TriGrannyRes);
  return resource ? resource.IsPrepared() : true;
}

/**
 * Whether a resource slot loaded, as PlayLayerAnimationByName asks IsGood of each (Tr2GrannyAnimation.cpp:1497-1508);
 * anything that is not a geometry or Granny resource counts as loaded.
 *
 * @param {*} value A primary or secondary slot.
 * @param {Tr2GrannyAnimation} target The animation whose link the ask renews.
 * @returns {boolean} Whether the slot is good.
 */
function isSlotGood(value, target)
{
  if (value === null) return false;
  const resource = BeClasses.DynamicCast(value, TriGeometryRes) ?? BeClasses.DynamicCast(value, TriGrannyRes);
  return resource ? resource.IsGood(target) : true;
}

/**
 * Carbon: GetSecondaryFileInfo (Tr2GrannyAnimation.cpp:155-170), file-local there: a secondary's granny file once it
 * is prepared, logging a prepared one that holds no file; null while it is not prepared.
 *
 * @adapted JavaScript has no Granny SDK: a TriGrannyRes answers its decoded gr2 read for GrannyGetFileInfo, and a
 *   slot may also hold decoded data handed in, which is its own file, or a TriGeometryRes, which answers its shared
 *   projection as GetFileInfo does
 * @param {string} grannyResPath The secondary's path, for the log.
 * @param {*} grannyPtr The secondary slot.
 * @returns {object|null} The secondary's gr2 read, or null.
 */
function GetSecondaryFileInfo(grannyResPath, grannyPtr)
{
  if (!isSlotPrepared(grannyPtr))
  {
    return null;
  }

  const granny = BeClasses.DynamicCast(grannyPtr, TriGrannyRes);
  const geometry = BeClasses.DynamicCast(grannyPtr, TriGeometryRes);
  const fi = granny ? granny.GetGrannyFile() : geometry ? geometry.GetGrannySharedInfo() : grannyPtr;
  if (!fi)
  {
    CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "'%s' is not a valid Granny file", grannyResPath);
  }
  return fi;
}


/** Tr2GrannyAnimation (trinityCore) - promoted from generated; shapeHash 056bad2a. */
@be.define({
  name: "Tr2GrannyAnimation",
  // Tr2GrannyAnimation.h:38-41: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, ITr2AnimationUpdater, IBlueAsyncResNotifyTarget ],
  // Tr2GrannyAnimation_Blue.cpp:16-223, in Carbon's order.
  interfaces: [ IInitialize, ITr2AnimationUpdater ],
  // A counted pointer to the listener its events go to (IBlueEventListenerPtr m_eventListener, Tr2GrannyAnimation.h:249),
  // set by the application and not persisted: ending the animation leaves it alive.
  notOwned: [
    "eventListener"
  ],
  members: [
    [ be.PROP, "resPath" ],
    [ be.ATTR, "resPath_", be.PERSISTONLY ],
    [ be.ATTR, "grannyRes", be.READ ],
    [ be.PROP, "model" ],
    [ be.ATTR, "model_", be.PERSISTONLY ],
    [ be.ATTR, "debugRenderSkeleton", be.READWRITE ],
    [ be.ATTR, "debugRenderJointNames", be.READWRITE ],
    [ be.ATTR, "animationEnabled", be.READWRITE ],
    [ be.METHOD, "PlayAnimation", be.WRAP, "PlayAnimationOnce" ],
    [ be.METHOD, "PlayAnimationEx", be.WRAP_OPTIONAL_ARGS, 1 ],
    [ be.METHOD, "ChainAnimation", be.WRAP ],
    [ be.METHOD, "ChainAnimationEx", be.WRAP ],
    [ be.METHOD, "TogglePauseAnimations", be.WRAP ],
    [ be.METHOD, "EndAnimation", be.WRAP ],
    [ be.METHOD, "ClearAnimations", be.WRAP ],
    [ be.METHOD, "StopAnimations", be.WRAP ],
    [ be.METHOD, "PlayLayerAnimation", be.WRAP, "PlayLayerAnimationByName" ],
    [ be.METHOD, "AddAnimationLayer", be.WRAP ],
    [ be.METHOD, "AddAnimationLayerBone", be.WRAP ],
    [ be.METHOD, "AddAnimationLayerAllBones", be.WRAP ],
    [ be.METHOD, "GetLayerWeight", be.WRAP ],
    [ be.METHOD, "SetLayerWeight", be.WRAP ],
    [ be.METHOD, "SetLayerControlParam", be.WRAP ],
    [ be.METHOD, "SetLayerControlParamSkewRate", be.WRAP ],
    [ be.METHOD, "AimBone", be.WRAP ],
    [ be.METHOD, "DisableAimBone", be.WRAP ],
    [ be.METHOD, "SetAdditiveBlendMode", be.WRAP ],
    [ be.METHOD, "GetAdditiveBlendMode", be.WRAP ],
    [ be.METHOD, "RemoveAnimationLayerBone", be.WRAP ],
    [ be.METHOD, "ClearAnimationLayers", be.WRAP ],
    [ be.ATTR, "boneOffset", be.READ ],
    [ be.ATTR, "eventListener", be.READWRITE ],
    [ be.METHOD, "AddSecondaryResPath", be.WRAP ],
    [ be.METHOD, "GetSecondaryAnimationName", be.WRAP ],
    [ be.METHOD, "GetAnimationNames", be.WRAP ]
  ]
})
export class Tr2GrannyAnimation extends IInitialize
{

  /** Last path resolved by Initialize; empty for explicitly attached resources. */
  _resolvedPath = "";

  /** @carbon */
  _additiveMode = false;

  /** @carbon */
  _aimAxis = vec3.fromValues(0, 0, 1);

  /** @carbon */
  _aimBone = "";

  /** @carbon */
  _aimBoneOrientation = vec3.fromValues(0, 0, 1);

  /** @carbon */
  _aimingBone = false;

  /**
   * m_baseLayer( 1.f ) (cpp:85): every bone at weight 1.
   *
   * @carbon
   */
  _baseLayer = createLayer("", 1, 1);

  _curveCache = new WeakMap();

  _initialized = false;

  _layers = new Map();

  /**
   * The named layers in name order, as Carbon's std::map m_animationLayers iterates them (Tr2GrannyAnimation.h:206).
   * Rebuilt by _sortLayers when a layer is added or the layers are cleared, so sampling allocates nothing.
   */
  _orderedLayers = [];

  _meshBoneIndices = [];

  /**
   * Carbon's `Float4x3* m_meshBoneMatrixList` (Tr2GrannyAnimation.h:208) - one
   * contiguous palette, stride 12, sized when the rig is built and rewritten at the end of every sample
   * (_UpdateMeshBonePalette); empty without a rig.
   */
  _meshBonePalette = new Float32Array(0);

  /**
   * Ours: what the last full sample held still for (_StillPoseRequest): the base layer's active request,
   * NO_ACTIVE_REQUEST, or null when the pose could move. While an update's request, its clip and the rig are the
   * same, the composed pose and the palette are already that update's, and _Sample keeps them.
   */
  _stillRequest = null;

  /** Ours: the clip of _stillRequest. */
  _stillAnimation = null;

  /** Ours: the rig of _stillRequest. */
  _stillModel = null;

  /** Ours: per gr2 clip on this rig, whether every compiled curve it writes is constant (_getGrannyChannels). */
  _stillClips = new WeakMap();

  /**
   * Carbon m_useMeshBinding (Tr2GrannyAnimation.cpp:81) - defaults false.
   *
   * @carbon
   */
  _useMeshBinding = false;

  /**
   * m_geometryRes (TriGeometryResPtr): the geometry borrowed from the mesh this controller animates
   * (Tr2GrannyAnimation.h:181), set by SetSharedGeometryRes. Carbon does not expose it.
   * @carbon
   */
  _geometryRes = null;

  /** Prevents a destroyed controller from reacquiring an expired resource. */
  _destroyed = false;

  /**
   * Path of a resource given to SetGrannyResource, so it can reload after expiry. Not resPath_: an attachment does not change the object's values.
   */
  _attachedPath = "";

  /** Factory suffix of the attached resource, so its reload is the same handle. */
  _attachedExt = "";

  /** Factory suffix of each secondary, kept with its path across expiry. */
  _secondaryExts = new Map();


  /** @carbon */
  _morphAnimations = new Map();

  _morphCurveCache = new WeakMap();

  /**
   * Carbon m_paused (Tr2GrannyAnimation.h:238).
   *
   * @carbon
   */
  _paused = false;

  /**
   * Carbon m_pauseTime (h:239): the animation time pausing held, in seconds.
   *
   * @carbon
   */
  _pauseTime = 0;

  /**
   * Carbon m_totalPauseOffset (h:240): the seconds of renderer animation time spent paused.
   *
   * @carbon
   */
  _totalPauseOffset = 0;

  /**
   * The animation time PrePhysicsAnimation last sampled at, in seconds, or null before its first sample. Our layers
   * advance by the change in it (see PrePhysicsAnimation); Carbon's cmf players hold start times instead.
   */
  _lastSampleTime = null;

  /**
   * The renderer's animation clock (Tr2Renderer.GetAnimationTime) at the last sample, or null before the first: a
   * reading below it marks the device clock's hourly recentre since (see _AnimationTimeSince). Ours, beside
   * `_lastSampleTime`.
   */
  _lastSampleDeviceTime = null;

  /**
   * Carbon m_poseModifier (Tr2GrannyAnimation.h:230): a NON-OWNING
   * ITr2PoseModifier registration - the modifier must outlive it or be
   * cleared with SetPoseModifier(null) before it goes away.
   *
   * @carbon
   */
  _poseModifier = null;

  /** The cached skeleton/pose ducks handed to the pose modifier. */
  _poseModifierView = null;

  /**
   * Carbon m_sampledPose (Tr2GrannyAnimation.h:202): the pose before ModifyPose.
   *
   * @carbon
   */
  _sampledPose = null;

  /**
   * Carbon m_tmpPose (Tr2GrannyAnimation.h:201): the one composite pose every named layer samples into (see
   * Tr2GrannyAnimationLayer.SampleAnimation__CompositePose). Rest-posed when the rig is built with layers, or when
   * the first layer is added to a built rig; emptied by Cleanup.
   *
   * @carbon
   */
  _tmpPose = [];

  _runtimeModel = null;

  /**
   * m_boneList: the model's bone names in bone order, filled when the model is built and cleared with it.
   *
   * @carbon
   */
  _boneList = [];

  /**
   * Carbon m_boneBounds: mesh binding corners retained until the rig changes.
   *
   * @carbon
   */
  _boneBounds = [];

  /** Retained TransformCoord result for dynamic bounds. */
  _boundsPoint = vec3.create();

  _secondaryResources = new Map();

  /**
   * Carbon m_notifyTargets (Tr2GrannyAnimation.h:250): the objects told when the rig is built (RebuildCachedData)
   * and cleaned up (ReleaseCachedData). Not owned; each removes itself (RemoveNotifyTarget).
   *
   * @carbon
   */
  _notifyTargets = [];

  /** m_resPath (std::string) [PERSISTONLY] */
  @type.string
  resPath_ = "";

  /** m_model (std::string) [PERSISTONLY] */
  @type.string
  model_ = "";

  /**
   * Blue property alias for the persisted resPath_ backing field. It is not a
   * separate schema field: exporting both names would create conflicting keys
   * when sparse model values author only the canonical persisted name.
   *
   * @returns {string} The `resPath_` value.
   */
  @type.string
  get resPath()
  {
    return this.resPath_;
  }

  /**
   * Sets the Blue resource-path alias and rebuilds cached animation data.
   *
   * @param {string} value The resource path; null or undefined stores "".
   */
  set resPath(value)
  {
    this.resPath_ = String(value ?? "");
    this.Initialize();
  }

  /**
   * Blue property alias for the persisted model_ backing field.
   *
   * @returns {string} The `model_` value.
   */
  @type.string
  get model()
  {
    return this.model_;
  }

  /**
   * Sets the Blue model alias and rebuilds cached animation data.
   *
   * @param {string} value The model name; null or undefined stores "".
   */
  set model(value)
  {
    this.model_ = String(value ?? "");
    this.Initialize();
  }

  /**
   * m_grannyRes (TriGrannyResPtr) [READ]
   * Carbon: MAP_ATTRIBUTE (trinity/trinity/Tr2GrannyAnimation_Blue.cpp:23).
   *
   * Also holds decoded data given directly, which has no lifetime and is never linked.
   */
  @type.object.ref("TriGrannyRes")
  grannyRes = null;

  /** m_eventListener (IBlueEventListenerPtr) [READWRITE] */
  @type.object.ref("IBlueEventListener")
  eventListener = null;

  /** m_animationEnabled (bool) [READWRITE] */
  @type.boolean
  animationEnabled = true;

  /** m_debugRenderJointNames (bool) [READWRITE] */
  @type.boolean
  debugRenderJointNames = false;

  /** m_debugRenderSkeleton (bool) [READWRITE] */
  @type.boolean
  debugRenderSkeleton = false;

  /** m_boneOffset (PGrannyBoneOffset) [READ] */
  /** Carbon: m_boneOffset (trinity/trinity/Tr2GrannyAnimation.h:194).
   * P-prefixed TYPEDEF_BLUECLASS storage is embedded (BlueClass.h:250-254), not a pointer.
   */
  @type.object.embed("GrannyBoneOffset")
  boneOffset = new GrannyBoneOffset();

  /**
   * Refreshes an owned resource from its authored path and rebuilds cached bones.
   *
   * Carbon: Tr2GrannyAnimation::Initialize (Tr2GrannyAnimation.cpp:321-343). Cleanup
   * runs first, always. The resource comes from resMan's "raw" route; a resource
   * still loading builds the rig through RebuildCachedData when its notification arrives.
   *
   * @adapted Explicit SetGrannyResource attachments survive a pathless Initialize
   *   without borrowed geometry; with it, grannyRes goes, as Carbon's always does (cpp:325-329).
   * @returns {boolean} What `RebuildCachedData` returns: whether the rig is initialized.
   * @carbon
   */
  Initialize()
  {
    // cpp:323.
    this.Cleanup();
    if (this._geometryRes) this._ReplaceGrannyRes(null);
    else if (this.resPath_ || this._resolvedPath)
    {
      this._ReplaceGrannyRes(this.resPath_ ? blue.resMan.GetResource(this.resPath_, { ex: "raw" }) : null);
      this._resolvedPath = this.resPath_;
    }
    return this.RebuildCachedData();
  }

  /**
   * Attaches an already decoded TriGrannyRes-compatible resource.
   *
   * @adapted
   * @param {TriGrannyRes|null} resource Clip resource to subscribe to, or null to detach.
   * @returns {boolean} What `RebuildCachedData` returns: whether the rig is initialized.
   */
  SetGrannyResource(resource)
  {
    this._resolvedPath = "";
    if ((resource ?? null) !== this.grannyRes || this._geometryRes) this.Cleanup();
    // An attached primary replaces borrowed geometry.
    if (this._geometryRes)
    {
      if (!this._HeldBySecondary(this._geometryRes)) this._geometryRes.RemoveNotifyTarget(this);
      this._geometryRes = null;
    }
    this._ReplaceGrannyRes(resource ?? null);
    const attached = BeClasses.DynamicCast(resource, TriGrannyRes);
    this._attachedPath = attached ? attached.GetPath() : "";
    this._attachedExt = attached ? attached.GetExt() : "";
    return this.RebuildCachedData();
  }

  /**
   * Binds a geometry resource BORROWED from the mesh this controller animates,
   * rather than one resolved from its own resPath.
   *
   * Carbon `SetSharedGeometryRes` (Tr2GrannyAnimation.h), driven by
   * `EveChildMesh::InitializeAnimation` when the updater has no authored path
   * of its own. A null resource clears the binding, which is Carbon's fallback
   * when the mesh has no geometry yet. The rig is built through the notify link: a prepared geometry rebuilds when
   * the link is added, and one still loading when it arrives.
   *
   * @adapted the paths this port keeps beside m_resPath (the resolved and attached ones) are cleared with it.
   * @param {TriGeometryRes|null} resource The geometry, or null to clear the binding.
   * @returns {void}
   * @carbon
   */
  SetSharedGeometryRes(resource)
  {
    // cpp:283-286: rebinding the same geometry (or null to null) is a no-op - no Cleanup, and m_resPath is kept.
    if ((resource ?? null) === this._geometryRes) return;
    // cpp:287-290; the pair's one link stays while a secondary slot holds the geometry.
    if (this._geometryRes && !this._HeldBySecondary(this._geometryRes)) this._geometryRes.RemoveNotifyTarget(this);
    // cpp:291.
    this.Cleanup();
    // cpp:292-296. Limit of the one link per resource: a geometry a secondary slot already links is not rebuilt here.
    this._geometryRes = resource ?? null;
    if (this._geometryRes) this._geometryRes.AddNotifyTarget(this);
    // cpp:297.
    this.resPath_ = "";
    this._resolvedPath = "";
    this._attachedPath = "";
    this._attachedExt = "";
  }

  /**
   * Carbon ReleaseCachedData (Tr2GrannyAnimation.cpp:362-365) runs Cleanup.
   *
   * @implemented
   * @param {object} _resource Resource that released its payload; ignored.
   * @carbon
   */
  ReleaseCachedData(_resource)
  {
    this.Cleanup();
  }

  /**
   * Lets go of an expired resource: the rig built from it, then every slot that holds it.
   *
   * Carbon never expires a resource, so it has no such callback. resMan calls this when the link expires. A secondary keeps its path with a null value, as Carbon's m_secondaryGrannyRes can (cpp:1274), and Update reloads both kinds.
   *
   * @param {TriGrannyRes|TriGeometryRes} resource The expired resource.
   * @returns {void}
   */
  RemoveCachedData(resource)
  {
    this.ReleaseCachedData(resource);
    if (this.grannyRes === resource) this.grannyRes = null;
    if (this._geometryRes === resource) this._geometryRes = null;
    for (const [ path, held ] of this._secondaryResources)
    {
      if (held === resource) this._secondaryResources.set(path, null);
    }
    // The link goes with the data, so a holder releases a resource in one place (Destruct and expiry alike).
    resource.RemoveNotifyTarget(this);
  }

  /**
   * Releases animation sampling state before removing primary and secondary resource links.
   * Carbon: ~Tr2GrannyAnimation (trinity/trinity/Tr2GrannyAnimation.cpp:99-120).
   * @adapted Manager-owned links replace native targets. Decoded data has no notification link.
   * @adapted Native binding notifications remain absent: Tr2AnimationMeshBinding
   *   (cpp:2387-2413) is unported, as recorded by EveChildMesh.GetBoneTransforms.
   * @returns {void}
   * @adapted Preserves existing explicit Destruct fences and owned-slot clearing after native cleanup.
   */
  _Destructor()
  {
    this.Cleanup();
    if (this._geometryRes) this._geometryRes.RemoveNotifyTarget(this);
    const primary = BeClasses.DynamicCast(this.grannyRes, TriGrannyRes);
    if (primary) primary.RemoveNotifyTarget(this);
    for (const value of this._secondaryResources.values())
    {
      const resource = BeClasses.DynamicCast(value, TriGeometryRes) ?? BeClasses.DynamicCast(value, TriGrannyRes);
      if (resource) resource.RemoveNotifyTarget(this);
    }
    this._secondaryResources.clear();
    this._secondaryExts.clear();
    this._destroyed = true;
    this.grannyRes = null;
    this._geometryRes = null;
    this._attachedPath = "";
    this._attachedExt = "";
  }

  /**
   * Replaces the primary resource: stops listening to the old one, holds the new
   * one and listens to it. Carbon does this inline at Initialize
   * (Tr2GrannyAnimation.cpp:323-339), SetSharedGeometryRes (cpp:283-293) and the
   * destructor (cpp:99-117). The caller runs Cleanup first, as Carbon's do:
   * Initialize always (cpp:323), the other doors when the resource changes, so
   * the notify targets hear one ReleaseCachedData.
   *
   * @adapted The links live on resMan, one per resource however many slots hold it, so the old resource is unlinked
   *   only when no secondary slot holds it. Decoded data is held without a link.
   * @param {TriGrannyRes|object|null} resource The new primary.
   * @returns {void}
   */
  _ReplaceGrannyRes(resource)
  {
    if (resource === this.grannyRes) return;
    const previous = BeClasses.DynamicCast(this.grannyRes, TriGrannyRes);
    if (previous && !this._HeldBySecondary(previous)) previous.RemoveNotifyTarget(this);
    this.grannyRes = resource;
    const current = BeClasses.DynamicCast(resource, TriGrannyRes);
    if (current) current.AddNotifyTarget(this);
  }

  /**
   * Whether a secondary slot holds the resource. A resource has one manager link however many slots hold it, so a
   * slot that lets it go unlinks it only when no other slot holds it.
   *
   * @param {object} resource The resource.
   * @returns {boolean} Whether a secondary slot holds it.
   */
  _HeldBySecondary(resource)
  {
    for (const held of this._secondaryResources.values())
    {
      if (held === resource) return true;
    }
    return false;
  }

  /**
   * Whether the primary slot is empty while a path for it stands, as expiry leaves it.
   *
   * Borrowed geometry comes back from its mesh, so it never reloads here.
   *
   * @returns {boolean} Whether Update should reload the primary.
   */
  _NeedsGrannyReload()
  {
    return !this._destroyed && !this.grannyRes && !this._geometryRes && !!(this.resPath_ || this._attachedPath);
  }

  /**
   * Releases layers, poses, bounds and rig-derived state, retaining resources.
   * Carbon: Tr2GrannyAnimation::Cleanup (Tr2GrannyAnimation.cpp:1881-1943), its notify targets told first.
   * @adapted JS matrices and decoded references replace Granny allocations.
   * @carbon
   */
  Cleanup()
  {
    // cpp:1883-1889.
    if (this.grannyRes || this._geometryRes)
    {
      for (const notify of this._notifyTargets) notify.ReleaseCachedData(this.grannyRes ?? this._geometryRes);
    }

    this._baseLayer.Cleanup();
    for (const layer of this._layers.values()) layer.Cleanup();
    this._runtimeModel = null;
    this._boneList = [];
    this._initialized = false;
    this._meshBoneIndices.length = 0;
    this._meshBonePalette = new Float32Array(0);
    this._boneBounds.length = 0;
    this._sampledPose = null;
    // cpp:1899-1900.
    this._tmpPose.length = 0;
    this._poseModifierView = null;
    this._curveCache = new WeakMap();
    this._stillClips = new WeakMap();
    this._morphCurveCache = new WeakMap();
    this._morphAnimations.clear();
    this.boneOffset.ClearRigBindings();
  }

  /**
   * Whether the palette is built from the MESH's bone binding.
   *
   * Carbon gates palette construction on this (`m_useMeshBinding`,
   * Tr2GrannyAnimation.cpp:588, :633) and `EveChildMesh::GetBoneTransforms`
   * branches on it to choose between this controller's palette and a separate
   * Tr2AnimationMeshBinding. Defaults false, matching cpp:81.
   *
   * @returns {boolean} The mesh-binding flag.
   * @implemented
   * @carbon
   */
  HasMeshBinding()
  {
    return this._useMeshBinding;
  }

  /**
   * Carbon `SetUseMeshBinding` (Tr2GrannyAnimation.h:60).
   *
   * @param {boolean} enable Whether to build the palette from the mesh's bone binding.
   * @implemented
   * @carbon
   */
  SetUseMeshBinding(enable)
  {
    this._useMeshBinding = !!enable;
  }

  /**
   * Whether the bound geometry was borrowed from the mesh.
   *
   * @returns {boolean} True when a borrowed geometry resource is held.
   * @adapted
   */
  HasSharedGeometryRes()
  {
    return this._geometryRes !== null;
  }

  /**
   * The geometry borrowed from the mesh, or null (Carbon cpp:299-302,
   * m_geometryRes).
   *
   * @implemented
   * @returns {object|null} The TriGeometryRes.
   * @carbon
   */
  GetSharedGeometryRes()
  {
    return this._geometryRes;
  }

  /**
   * The granny file the gr2 branch animates, or null.
   *
   * Carbon `GetFileInfo` (cpp:367-391): a standalone resource answers its own file and logs one that holds none;
   * geometry borrowed from the mesh answers its granny file silently.
   *
   * @adapted JavaScript has no Granny SDK: a TriGrannyRes answers its decoded gr2 read for GrannyGetFileInfo, decoded
   *   data handed in as the primary is its own file, and borrowed geometry answers its shared projection
   *   (GetGrannySharedInfo), which the sampler reads, where Carbon answers GetGrannyInfo
   * @returns {object|null} The gr2 read.
   * @carbon
   */
  GetFileInfo()
  {
    if (this.grannyRes)
    {
      // A standalone file is supposed to have an animation track, so a missing one is reported (cpp:372-379), under
      // the path it was loaded or attached from: Carbon's m_resPath, the only source of its m_grannyRes (cpp:331-333).
      const granny = BeClasses.DynamicCast(this.grannyRes, TriGrannyRes);
      const fi = granny ? granny.GetGrannyFile() : this.grannyRes;
      if (!fi)
      {
        CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "'%s' is not a valid Granny file", this.resPath_ || this._attachedPath);
      }
      return fi;
    }

    // Shared geometry may have no animation, or its file may not be loaded yet: no log (cpp:382-387).
    if (this._geometryRes)
    {
      return this._geometryRes.GetGrannySharedInfo();
    }

    return null;
  }

  /**
   * Whether the bound file is CMF.
   *
   * Carbon `IsUsingCMF` (cpp:393-403) asks the granny resource, then the
   * borrowed geometry, each of which knows by the reader that loaded it.
   *
   * @adapted a standalone resource here is a decoded gr2 payload
   *   (CjsGrannyCurves), so only borrowed geometry can be CMF until a .cmf
   *   animation-file route exists.
   * @returns {boolean} True when animating a CMF file.
   * @carbon
   */
  IsUsingCMF()
  {
    return !this.grannyRes && this._geometryRes ? this._geometryRes.IsUsingCMF() : false;
  }

  /**
   * The CMF data this updater animates, or null (Carbon `GetCMFData`,
   * cpp:405-429; adapted as IsUsingCMF is).
   *
   * @adapted a standalone resource here is a decoded gr2 payload, so only borrowed geometry answers CMF data
   * @returns {object|null} The CMF payload.
   * @carbon
   */
  GetCMFData()
  {
    return !this.grannyRes && this._geometryRes ? this._geometryRes.GetCMFData() : null;
  }

  /**
   * The file whose animations this updater plays: the CMF data or the granny file.
   *
   * @returns {*} `GetCMFData()` when using CMF, otherwise `GetFileInfo()`.
   */
  _GetAnimationSource()
  {
    return this.IsUsingCMF() ? this.GetCMFData() : this.GetFileInfo();
  }

  /**
   * Rebuilds CPU bone state from the decoded format payload. Adapted: JS owns
   * the pose instead of the Granny SDK; this also performs Cleanup's bounds
   * cache invalidation (Tr2GrannyAnimation.cpp:1889) when the rig changes.
   *
   * @param {object} [resource] The resource that changed, on the notify-target path; omitted on a direct call.
   * @returns {boolean} Whether the rig is initialized.
   * @adapted JavaScript has no Granny SDK: the pose is built from the decoded payload, and the bounds cache is
   *   invalidated here with the rest of the rig state Carbon's Cleanup clears; resource is optional, and whether the
   *   rig is initialized is returned where Carbon returns nothing; a secondary's "not found or not a valid" data test
   *   applies to a TriGrannyRes, and the data source's IsGood test counts decoded data handed in as good; model and
   *   bone-binding names, and the meshBindings, meshes and boneBindings the mesh bone mapping reads, are read under
   *   either casing; the CMF branch does not consume the layer queues; the pose is pumped with Update( 0 ) whether or
   *   not there is a geometry resource, and not at all for a CMF file with no skeleton; fixes Carbon known defect
   *   CE-412: a secondary's arrival plays the queued requests once the rig is built and every secondary is prepared
   * @carbon
   */
  RebuildCachedData(resource)
  {
    // Notify-target path (Tr2GrannyAnimation.cpp:513-548): the borrowed geometry rebuilds nothing once the rig is
    // built, and a secondary's arrival does not rebuild the rig.
    if (resource !== undefined)
    {
      if (resource === this._geometryRes && this._initialized) return this._initialized;
      if (resource !== this.grannyRes && resource !== this._geometryRes)
      {
        for (const [ path, secondary ] of this._secondaryResources)
        {
          if (resource !== secondary) continue;

          // cpp:526-543: a secondary that arrives without its data is reported.
          const granny = BeClasses.DynamicCast(secondary, TriGrannyRes);
          if (granny && !(granny.IsUsingCMF() ? granny.GetCMFData() : granny.GetGrannyFile()))
          {
            CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), granny.IsUsingCMF()
              ? "'%s' not found or not a valid CMF file" : "'%s' not found or not a valid Granny file", path);
          }

          // Fix (Tr2GrannyAnimation.cpp:520-548, :683-687; Carbon known defect CE-412): Carbon's secondary arrival drains
          // no layer queue, so a play queued while only a secondary was unprepared waits until the primary rebuilds;
          // the port drains the base layer's and each layer's queue when a secondary arrives, the rig is built and every
          // secondary is prepared, as the primary's rebuild does.
          let prepared = this._initialized;
          for (const held of this._secondaryResources.values()) prepared = prepared && isSlotPrepared(held);
          if (prepared)
          {
            this._baseLayer.ConsumeAnimationQueue(this);
            for (const layer of this._orderedLayers) layer.ConsumeAnimationQueue(this);
          }
          return this._initialized;
        }
      }
    }

    // cpp:550-553.
    if (!this.grannyRes && !this._geometryRes) return this._initialized;

    // cpp:555-575: a primary that arrives without its data is reported under the path it was loaded or attached from,
    // and nothing is rebuilt. Only a TriGrannyRes primary notifies, so this runs only for one.
    if (resource === this.grannyRes)
    {
      if (this.grannyRes.IsUsingCMF())
      {
        if (!this.grannyRes.GetCMFData())
        {
          CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "'%s' not found or not a valid CMF file", this.resPath_ || this._attachedPath);
          return this._initialized;
        }
      }
      else if (!this.grannyRes.GetGrannyFile())
      {
        CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "'%s' not found or not a valid Granny file", this.resPath_ || this._attachedPath);
        return this._initialized;
      }
    }

    // cpp:577-582: the data source's DoPrepare may have returned early, so a source that is not good rebuilds nothing.
    if (!isSlotGood(this.grannyRes ?? this._geometryRes, this)) return this._initialized;
    // The notify targets hear of the resource that changed (cpp:697, :840); called directly, of the one rebuilt from.
    const changed = resource ?? this.grannyRes ?? this._geometryRes;
    this._runtimeModel = null;
    this._boneList = [];
    this._boneBounds.length = 0;
    this._meshBoneIndices.length = 0;
    this._curveCache = new WeakMap();
    this._stillClips = new WeakMap();
    this._morphCurveCache = new WeakMap();
    this._morphAnimations.clear();
    this.boneOffset.ClearRigBindings();
    if (this.IsUsingCMF())
    {
      return this._RebuildFromCMF(changed);
    }

    const source = this.GetFileInfo();
    if (source === null)
    {
      this._initialized = false;
      return false;
    }

    // cpp:800-819: a file with no models cleans up every layer. Carbon's "No animations" after it cannot be reached.
    const models = source.models;
    if (models.length === 0)
    {
      this._baseLayer.Cleanup();
      for (const layer of this._layers.values()) layer.Cleanup();
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "No model to animate in '%s'", this.resPath_);
      this._initialized = false;
      return false;
    }

    // cpp:710-752: the model that binds the first mesh with a mesh binding, else the one named by `model`, else the first.
    let modelIndex = 0;
    if (this._useMeshBinding)
    {
      modelIndex = models.findIndex(item => item.meshBindings.includes(0));
    }
    else if (this.model_)
    {
      modelIndex = models.findIndex(item => getName(item) === this.model_);
    }
    if (modelIndex === -1)
    {
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "Model '%s' not found in '%s'", this.model_, this.resPath_);
      this._initialized = false;
      return false;
    }

    const model = models[modelIndex];
    const skeleton = model.skeleton;
    const sourceBones = skeleton.bones;

    const bones = sourceBones.map((sourceBone, index) => this._createBone(sourceBone, index));
    const boneByName = new Map(bones.map((bone, index) => [bone.name, index]));
    const worldTransforms = bones.map(bone => bone.worldTransform);
    this._runtimeModel = { source, model, skeleton, bones, boneByName, worldTransforms };
    this._boneList = bones.map(bone => bone.name);
    this._InitializeAnimationLayers();
    this._rebuildRestTransforms();
    this._rebuildMeshBoneIndices();
    // Carbon cmf::RestPose(m_pose, skeleton) at setup (Tr2GrannyAnimation.cpp:631):
    // the ONLY unconditional rest pose; Update never resets it again.
    this._resetPose();
    this._restTmpPose();
    this._initialized = true;
    // cpp:683-686: the requests made before the resources were prepared play now.
    this._baseLayer.ConsumeAnimationQueue(this);
    for (const layer of this._orderedLayers) layer.ConsumeAnimationQueue(this);
    // Carbon allocates m_meshBoneMatrixList with the mapping (cpp:783-790).
    this._UpdateMeshBonePalette();
    this.Update(0);

    // cpp:838-841.
    for (const notify of this._notifyTargets) notify.RebuildCachedData(changed);
    return true;
  }

  /**
   * Carbon's CMF setup (Tr2GrannyAnimation.cpp:577-660), into the same runtime
   * bone model the gr2 branch builds, so posing, layers and the palette are
   * shared.
   *
   * The skeleton is the mesh's (`meshes[0].skeleton`, 0xff for none) with a
   * mesh binding, else the one named by `model`, else the first. Each bone's
   * inverse rest transform is the skeleton's STORED invBindTransforms, which
   * Carbon's palette multiplies by (cpp:1753), not an inverse computed here.
   * The mesh bone mapping is Carbon's CreateMapping (cpp:48-63): by name,
   * clamped to MAX_JOINT_COUNT, an unmapped bone -1.
   *
   * Verified equal to the gr2 branch on a gr2 hull's CMF projection
   * (skinned-hull-animation.test.js). No natively authored animated .cmf has
   * been checked yet: Serenity ships gr2, including its animated skins.
   *
   * @param {object} changed The resource the notify targets hear of (cpp:697).
   * @returns {boolean} Whether a skeleton was found.
   */
  _RebuildFromCMF(changed)
  {
    // cpp:586-590: no CMF data, nothing to tell.
    const data = this.GetCMFData();
    if (!data)
    {
      this._initialized = false;
      return false;
    }

    // cpp:664-681: a file with no skeleton empties the poses and cleans up every layer, then tells its targets
    // (cpp:695-698). The pose itself went with the runtime model in RebuildCachedData.
    if (data.skeletons.length === 0)
    {
      this._tmpPose.length = 0;
      this._sampledPose = null;
      this._meshBoneIndices.length = 0;
      this._baseLayer.Cleanup();
      for (const layer of this._layers.values()) layer.Cleanup();
      this._initialized = false;
      for (const notify of this._notifyTargets) notify.RebuildCachedData(changed);
      return false;
    }

    let modelIndex = 0;
    if (this._useMeshBinding)
    {
      modelIndex = data.meshes.length > 0 && data.meshes[0].skeleton !== 0xff ? data.meshes[0].skeleton : -1;
    }
    else if (this.model_)
    {
      modelIndex = data.skeletons.findIndex(skeleton => skeleton.name === this.model_);
    }
    if (modelIndex === -1)
    {
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "Model '%s' not found in '%s'", this.model_, this.resPath_);
      this._initialized = false;
      return false;
    }

    const skeleton = data.skeletons[modelIndex];
    const bones = Array.from(skeleton.bones, (name, index) =>
    {
      const rest = skeleton.restTransforms[index];
      const parent = skeleton.parents[index];
      const bone = this._createBone({
        name,
        parentIndex: parent === 0xffffffff ? -1 : parent,
        position: rest.position,
        orientation: rest.rotation,
        scaleShear: [ rest.scale[0], 0, 0, 0, rest.scale[1], 0, 0, 0, rest.scale[2] ]
      }, index);
      mat4.copy(bone.inverseRestTransform, skeleton.invBindTransforms[index]);
      return bone;
    });
    const boneByName = new Map(bones.map((bone, index) => [ bone.name, index ]));
    const worldTransforms = bones.map(bone => bone.worldTransform);
    this._runtimeModel = { source: data, model: skeleton, skeleton, bones, boneByName, cmf: true, worldTransforms };
    this._boneList = bones.map(bone => bone.name);

    if (this._useMeshBinding)
    {
      const bindings = data.meshes[0].boneBindings;
      const count = Math.min(bindings.length, MAX_JOINT_COUNT);
      this._meshBoneIndices = Array.from({ length: count }, (_, index) => boneByName.get(bindings[index].name) ?? -1);
    }

    this._InitializeAnimationLayers();

    this._resetPose();
    this._restTmpPose();
    this._initialized = true;
    // Carbon allocates m_meshBoneMatrixList with the mapping (cpp:644-655).
    this._UpdateMeshBonePalette();
    // cpp:668-672: pump once so there is a valid pose before the next update.
    this.Update(0);

    // cpp:695-698.
    for (const notify of this._notifyTargets) notify.RebuildCachedData(changed);
    return true;
  }

  /**
   * Caches bone-local binding corners (Tr2GrannyAnimation.cpp:846-951).
   *
   * @adapted the GR2 projection stores mesh references as indices and names
   *   OBBMin/OBBMax minBounds/maxBounds; the CPU rig owns the name lookup.
   *   CMF visits the first mesh in skeleton order; GR2 visits every model's
   *   mesh bindings in file order. That order also controls sphere expansion.
   * @returns {boolean} Whether binding information is available.
   * @carbon
   */
  InitializeBoundingInfo()
  {
    const cmf = this.IsUsingCMF();
    const data = cmf ? this.GetCMFData() : this.GetFileInfo();
    if (!data) return false;
    if (cmf)
    {
      if (!data.skeletons.length || !data.meshes.length || !this._useMeshBinding || !this._runtimeModel) return false;
    }
    else if (!data.models.length || !this._useMeshBinding) return false;

    this._boneBounds.length = 0;
    const append = (boneIndex, min, max) =>
    {
      // GrannyBoneBindingBounds (h:24-28); these eight vectors belong to the
      // retained binding record, allocated only when the rig is rebuilt.
      this._boneBounds.push({ boneIndex, corners: [
        vec3.clone(min), vec3.clone(max), // alloc: retained bone-binding corner, rebuilt only when the rig changes.
        vec3.fromValues(min[0], min[1], max[2]), // alloc: retained bone-binding corner, rebuilt only when the rig changes.
        vec3.fromValues(min[0], max[1], min[2]), // alloc: retained bone-binding corner, rebuilt only when the rig changes.
        vec3.fromValues(min[0], max[1], max[2]), // alloc: retained bone-binding corner, rebuilt only when the rig changes.
        vec3.fromValues(max[0], min[1], min[2]), // alloc: retained bone-binding corner, rebuilt only when the rig changes.
        vec3.fromValues(max[0], min[1], max[2]), // alloc: retained bone-binding corner, rebuilt only when the rig changes.
        vec3.fromValues(max[0], max[1], min[2]) // alloc: retained bone-binding corner, rebuilt only when the rig changes.
      ] });
    };
    if (cmf)
    {
      const names = this._runtimeModel.skeleton.bones;
      const bindings = data.meshes[0].boneBindings;
      for (let boneIndex = 0; boneIndex < names.length; boneIndex++)
      {
        const binding = bindings.find(item => item.name === names[boneIndex]);
        if (binding) append(boneIndex, binding.bounds.min, binding.bounds.max);
      }
    }
    else
    {
      for (const model of data.models)
      {
        for (const meshIndex of model.meshBindings)
        {
          for (const binding of data.meshes[meshIndex].boneBindings)
          {
            append(this._runtimeModel.boneByName.get(binding.name), binding.minBounds, binding.maxBounds);
          }
        }
      }
    }
    return true;
  }

  /**
   * Expands the bounds over binding corners transformed by the current WORLD
   * pose (Tr2GrannyAnimation.cpp:962-1022), not the skinning-offset palette.
   *
   * @adapted the CPU rig supplies Granny/CMF world matrices; the GR2 reader's
   *   initialPlacement carries the model translation (absent means identity).
   *   Carbon's BoundingSphereUpdate starts at the origin and uses its 1e-4
   *   squared-distance tolerance, so an AABB-derived sphere is not equivalent.
   * @param {vec4} boundingSphere Destination center and radius.
   * @param {vec3} aabbMin Destination minimum.
   * @param {vec3} aabbMax Destination maximum.
   * @returns {boolean} False without changing outputs when no binding exists.
   * @carbon
   */
  GetDynamicBounds(boundingSphere, aabbMin, aabbMax)
  {
    if (!this._boneBounds.length && !this.InitializeBoundingInfo()) return false;
    boundingSphere.fill(0);
    box3.bounds.empty(aabbMin, aabbMax);
    const point = this._boundsPoint;
    for (const binding of this._boneBounds)
    {
      const world = this._runtimeModel.bones[binding.boneIndex].worldTransform;
      for (const corner of binding.corners)
      {
        vec3.transformMat4(point, corner, world);
        vec3.min(aabbMin, aabbMin, point);
        vec3.max(aabbMax, aabbMax, point);
        const dx = point[0] - boundingSphere[0];
        const dy = point[1] - boundingSphere[1];
        const dz = point[2] - boundingSphere[2];
        const distanceSquared = dx * dx + dy * dy + dz * dz;
        const radius = boundingSphere[3];
        // Utilities/BoundingSphere.cpp: BoundingSphereIsInside/Update.
        if (distanceSquared > radius * radius + 1e-4)
        {
          const distance = Math.sqrt(distanceSquared);
          const shift = 0.5 * (1 - radius / distance);
          boundingSphere[0] += shift * dx;
          boundingSphere[1] += shift * dy;
          boundingSphere[2] += shift * dz;
          boundingSphere[3] = 0.5 * (radius + distance);
        }
      }
    }
    if (!this.IsUsingCMF() && this.GetFileInfo() && this._runtimeModel)
    {
      const placement = this._runtimeModel.model.initialPlacement;
      const position = placement ? placement.position : null;
      if (position)
      {
        vec3.add(aabbMin, aabbMin, position);
        vec3.add(aabbMax, aabbMax, position);
        vec3.add(boundingSphere, boundingSphere, position);
      }
    }
    return true;
  }

  /**
   * Carbon PrePhysicsAnimation (ITr2AnimationUpdater.h, Tr2GrannyAnimation.cpp:1702-1826): samples every layer at
   * the animation time (GetAnimationTime: the renderer's animation clock less the time spent paused), then the
   * aiming bone, the pose modifier, the bone offsets and the world transforms.
   *
   * @adapted Our layers hold each request's elapsed time where Carbon's cmf players hold start times, so the layers
   *   advance by the change in GetAnimationTime() since this controller last sampled, which samples them at the
   *   same absolute time. The change is taken across the device clock's hourly recentre, where Carbon rebases its
   *   players (TriDevice.cpp:823-826): see _AnimationTimeSince. Carbon passes
   *   modelTransform only to UpdateDebugRenderer, which is not ported. Gr2 data also runs this CMF body, because
   *   Carbon's Granny branch (cpp:1774-1824) is closed Granny SDK; so the pose modifier runs for gr2 data, which
   *   Carbon's Granny branch never calls.
   * @param {number} _time Blue time in ticks; Carbon's body reads the animation clock instead.
   * @param {mat4} _modelTransform The owner's world transform.
   * @returns {void}
   * @carbon
   */
  PrePhysicsAnimation(_time, _modelTransform)
  {
    const animationTime = this._GetAnimationTime();
    const deltaTime = this._lastSampleTime === null ? 0 : this._AnimationTimeSince(this._lastSampleTime);
    if (this._Sample(deltaTime))
    {
      this._lastSampleTime = animationTime;
      this._lastSampleDeviceTime = Tr2Renderer.GetAnimationTime();
    }
  }

  /**
   * Seconds of this controller's animation time since its last sample: the difference of the two readings. When the
   * device clock has gone back since that sample (`_lastSampleDeviceTime`), it recentred (TriDevice.cpp:823-830), and a
   * negative difference is crossed through the device's own wrap (Tr2Renderer.GetAnimationTimeElapsed), as Carbon's
   * rebase of its players keeps their time running. Any other negative difference is taken as 0.
   *
   * Our layers advance by differences of the clock; Carbon's players hold start times and are rebased at the recentre.
   * Unpausing derives the clock again as `now - (now - pauseTime)` (TogglePauseAnimations), which can round one step
   * below the time the paused samples held: that difference is no recentre, so it is not wrapped by the hour.
   *
   * @adapted a negative difference outside a recentre is 0, as Carbon's tick clamps a negative delta to 0 (TriDevice.cpp:812-816)
   * @param {number} earlier The last sample's _GetAnimationTime() reading (`_lastSampleTime`).
   * @returns {number} Seconds, never negative.
   */
  _AnimationTimeSince(earlier)
  {
    const elapsed = this._GetAnimationTime() - earlier;
    if (elapsed >= 0) return elapsed;

    if (Tr2Renderer.GetAnimationTime() < this._lastSampleDeviceTime) return Tr2Renderer.GetAnimationTimeElapsed(Tr2Renderer.GetAnimationTime() - elapsed);
    return 0;
  }

  /**
   * Carbon PostPhysicsAnimation (Tr2GrannyAnimation.cpp:1831-1834): empty.
   *
   * @implemented
   * @param {number} _time Blue time in ticks.
   * @param {mat4} _modelTransform The owner's world transform.
   * @returns {void}
   * @carbon
   */
  PostPhysicsAnimation(_time, _modelTransform)
  {
  }

  /**
   * Carbon GetAnimationTime (Tr2GrannyAnimation.h:237, cpp:2004-2011): while paused, the time pausing held; else
   * the renderer's animation clock less the time spent paused.
   *
   * @implemented
   * @returns {number} Seconds.
   * @carbon
   */
  _GetAnimationTime()
  {
    if (this._paused) return this._pauseTime;
    return Tr2Renderer.GetAnimationTime() - this._totalPauseOffset;
  }

  /**
   * Advances CPU animation controls by an explicit delta and rebuilds browser bone matrices.
   *
   * @adapted The space objects' animation updaters still call this with their frame delta (EveSpaceObject2,
   *   EveChildMesh), where Carbon calls PrePhysicsAnimation on the animation clock; it samples as
   *   PrePhysicsAnimation does. A controller is driven by one or the other, never both.
   * @param {number} [dt=0] Seconds to advance; none while paused.
   * @returns {boolean} Whether the controller sampled.
   */
  Update(dt = 0)
  {
    return this._Sample(this._paused ? 0 : Math.max(0, Number(dt) || 0));
  }

  /**
   * The body of Carbon's CMF PrePhysicsAnimation (Tr2GrannyAnimation.cpp:1702-1773), advancing the layers by
   * deltaTime first. The base layer samples into the pose, then each named layer in name order samples into the
   * shared m_tmpPose and blends into the pose (Tr2GrannyAnimationLayer.SampleAnimation__CompositePose).
   *
   * The pose is PERSISTENT, as in Carbon: it is rest-posed once at setup (cpp:631) and sampling
   * writes only bones of active animations (cmf AnimationSequencer::Sample, mesh/src/cmf/animation.cpp:810-819), so
   * a bone nothing animates keeps its last value - an aimed bone keeps its aim after DisableAimBone.
   *
   * Shared by PrePhysicsAnimation and Update.
   *
   * Ours: a pose that holds still (_StillPoseRequest) is sampled and composed once. While the request it holds still
   * for, that request's clip and the rig stay the same, a sample would write the values the bones already hold, so
   * the composed pose and the palette are kept; the layers still advance, so the clip's time, loops and retirement run on.
   *
   * @param {number} deltaTime Seconds the layers advance.
   * @returns {boolean} Whether the controller sampled: false until initialized, or while animation is disabled.
   */
  _Sample(deltaTime)
  {
    if (this._RenewResources() || this._NeedsGrannyReload()) this._ReloadResources();
    if (!this._initialized || !this.animationEnabled)
    {
      return false;
    }
    this._advanceLayer(this._baseLayer, deltaTime);
    for (let index = 0; index < this._orderedLayers.length; index++)
    {
      this._advanceLayer(this._orderedLayers[index], deltaTime);
    }
    const still = this._StillPoseRequest();
    if (still !== null && still === this._stillRequest && still.animation === this._stillAnimation && this._runtimeModel === this._stillModel)
    {
      return true;
    }
    this._morphAnimations.clear();
    // Carbon cpp:1704-1709: sampling only writes bones referenced by active
    // animations, so the pre-modifier pose is restored first or the modifier
    // compounds onto its own output.
    if (this._poseModifier && this._sampledPose && this._sampledPose.model === this._runtimeModel)
    {
      this._restorePose(this._sampledPose);
    }
    // Carbon cpp:1723-1727.
    const pose = this._runtimeModel.bones;
    this._baseLayer.SampleAnimation(this, pose);
    for (let index = 0; index < this._orderedLayers.length; index++)
    {
      this._orderedLayers[index].SampleAnimation__CompositePose(this, this._tmpPose, pose, this._additiveMode);
    }
    this._UpdateAimingBone(this._GetPoseModifierView().skeleton);
    if (this._poseModifier)
    {
      // Carbon cpp:1719-1723: snapshot the sampled pose, then modify in place.
      this._sampledPose = this._snapshotPose(this._sampledPose);
      const view = this._GetPoseModifierView();
      this._poseModifier.ModifyPose(view.skeleton, view.pose);
    }
    // Carbon quirk (cpp:1727-1742 with GrannyBoneOffset.cpp:195-196): offsets
    // are applied onto the persistent pose, so with no pose modifier to
    // restore it they compound every frame on bones no animation rewrites.
    this._ApplyBoneOffsets();
    this._composePose();
    this._UpdateMeshBonePalette();
    this._stillRequest = still;
    this._stillAnimation = still === null ? null : still.animation;
    this._stillModel = this._runtimeModel;
    return true;
  }

  /**
   * Ours: the request whose pose this update's sample would write again unchanged, or null when it could write
   * something else.
   *
   * Only the base layer may sample, with no control parameter, and nothing may reshape its output: no named layer,
   * pose modifier, aimed bone or bone offset transforms, and no morph track or stopped request for the sample to
   * write or clear. The base layer then writes its active request's clip, or nothing at all (NO_ACTIVE_REQUEST). A
   * gr2 clip whose every compiled curve is constant (_stillClips) writes the same values at every time, so its
   * request is returned. A CMF clip is not compiled, so it never holds still.
   *
   * @returns {?object} The base layer's active request, NO_ACTIVE_REQUEST, or null.
   */
  _StillPoseRequest()
  {
    const layer = this._baseLayer;
    if (this._orderedLayers.length > 0 || this._poseModifier || this._aimingBone || this.boneOffset.HaveTransforms()
      || layer.controlParamEnabled || layer._stoppedRequest !== null)
    {
      return null;
    }
    for (let index = 0; index < layer._finishedAnimations.length; index++)
    {
      if (hasMorphTracks(layer._finishedAnimations[index])) return null;
    }
    for (let index = 0; index < layer.queue.length; index++)
    {
      if (hasMorphTracks(layer.queue[index])) return null;
    }

    const head = layer.queue[0];
    if (head === undefined || !Tr2GrannyAnimationLayer._IsActive(head, this.IsUsingCMF())) return NO_ACTIVE_REQUEST;
    if (this._runtimeModel.cmf) return null;

    this._getGrannyChannels(head.animation);
    return this._stillClips.get(head.animation) ? head : null;
  }

  /**
   * Marks the resources this controller samples as in use, once an update:
   * the Granny or geometry resource it animates from and every secondary
   * animation resource. Each is asked, none skipped by an earlier answer.
   * A secondary given as decoded data rather than a resource carries no
   * lifetime and is passed over.
   *
   * Carbon's `m_grannyRes`, `m_geometryRes` and `m_secondaryGrannyRes` are BluePtrs, so their reference counts keep the resources alive, and Carbon asks `IsGood` only when an animation starts (Tr2GrannyAnimation.cpp:1487-1500). Our MotherLode expires a resource no use renews (BlueResMan's automatic purge), so a controller renews what it reads: without it a character's skeleton was purged 30 s in and dropped to its bind pose.
   *
   * @returns {boolean} Whether a secondary slot holds a path with no resource.
   */
  _RenewResources()
  {
    RenewAnimationResource(this.grannyRes, this);
    RenewAnimationResource(this._geometryRes, this);

    let missing = false;
    for (const resource of this._secondaryResources.values())
    {
      if (resource === null) missing = true;
      else RenewAnimationResource(resource, this);
    }

    return missing;
  }

  /**
   * Reloads the slots expiry emptied, from the paths it kept.
   *
   * @adapted Ours: native references never expire, so Carbon reloads nothing at
   *   use. Manager links can drop a resource while updates are stopped. A released
   *   secondary runs Cleanup as Carbon does (cpp:362-365), which drops
   *   the primary's rig, and Carbon's rebuild ignores secondaries (cpp:520-543),
   *   so the rig is rebuilt once a slot returns.
   * @returns {void}
   */
  _ReloadResources()
  {
    if (this._NeedsGrannyReload())
    {
      const path = this.resPath_ || this._attachedPath;
      this._ReplaceGrannyRes(blue.resMan.GetResource(path, { ex: this.resPath_ ? "raw" : this._attachedExt }));
      this._resolvedPath = this.resPath_;
      if (!this._initialized) this.RebuildCachedData();
    }

    let reloaded = false;
    for (const [ path, resource ] of this._secondaryResources)
    {
      if (resource !== null) continue;

      this._LoadSecondaryResPath(path);
      if (this._secondaryResources.get(path) !== null) reloaded = true;
    }

    if (reloaded && !this._initialized && (this.grannyRes || this._geometryRes)) this.RebuildCachedData();
  }

  /**
   * Fills a secondary slot from its path.
   *
   * Carbon: Tr2GrannyAnimation::LoadSecondaryResPath (Tr2GrannyAnimation.cpp:346-360).
   *
   * @adapted Notification links go through SetSecondaryGrannyResource. A path
   *   first attached as an ordinary geometry reloads as one; any other takes
   *   Carbon's "raw" route (cpp:354). GetSecondaryFileInfo reads a TriGrannyRes
   *   and an ordinary geometry alike.
   * @param {string} path Secondary clip path.
   * @returns {boolean} Whether the slot was set.
   * @carbon
   */
  _LoadSecondaryResPath(path)
  {
    return this.SetSecondaryGrannyResource(path, blue.resMan.GetResource(path, { ex: this._secondaryExts.get(path) ?? "raw" }));
  }

  /**
   * Copies the current local pose into `target` (allocated on first use or on
   * a skeleton change) - Carbon's `m_sampledPose = m_pose` (cpp:1721).
   *
   * @param {object|null} target A previous snapshot to reuse, or null.
   * @returns {object} The snapshot: the runtime model and each bone's position, orientation and scale/shear.
   */
  _snapshotPose(target)
  {
    const bones = this._runtimeModel.bones;
    let snapshot = target;
    if (!snapshot || snapshot.model !== this._runtimeModel)
    {
      snapshot = {
        model: this._runtimeModel,
        bones: bones.map(() => ({ position: vec3.create(), orientation: quat.create(), scaleShear: mat3.create() }))
      };
    }
    for (let index = 0; index < bones.length; index++)
    {
      vec3.copy(snapshot.bones[index].position, bones[index].position);
      quat.copy(snapshot.bones[index].orientation, bones[index].orientation);
      mat3.copy(snapshot.bones[index].scaleShear, bones[index].scaleShear);
    }
    return snapshot;
  }

  /**
   * Writes a pose snapshot back into the live bones - Carbon's `m_pose = m_sampledPose` (cpp:1708).
   *
   * @param {object} snapshot A snapshot from `_snapshotPose`.
   */
  _restorePose(snapshot)
  {
    const bones = this._runtimeModel.bones;
    for (let index = 0; index < bones.length; index++)
    {
      vec3.copy(bones[index].position, snapshot.bones[index].position);
      quat.copy(bones[index].orientation, snapshot.bones[index].orientation);
      mat3.copy(bones[index].scaleShear, snapshot.bones[index].scaleShear);
    }
  }

  /**
   * The registered pose modifier, or null (Carbon Tr2GrannyAnimation.cpp:2170-2173).
   *
   * @returns {object|null} The pose modifier, or null.
   * @implemented
   * @carbon
   */
  GetPoseModifier()
  {
    return this._poseModifier;
  }

  /**
   * Registers the non-owning modify-the-sampled-pose hook (Carbon
   * Tr2GrannyAnimation.cpp:2175-2178); pass null to clear it.
   *
   * @param {object|null} poseModifier The pose modifier, or null.
   * @implemented
   * @carbon
   */
  SetPoseModifier(poseModifier)
  {
    this._poseModifier = poseModifier ?? null;
  }

  /**
   * Carbon AddNotifyTarget (Tr2GrannyAnimation.cpp:2389-2395): an object to tell when the rig is built and cleaned
   * up, added once.
   *
   * @implemented
   * @param {import("../../../blue/interfaces/IBlueAsyncResNotifyTarget.js").IBlueAsyncResNotifyTarget} p The target.
   * @returns {void}
   * @carbon
   */
  AddNotifyTarget(p)
  {
    if (!this._notifyTargets.includes(p)) this._notifyTargets.push(p);
  }

  /**
   * Carbon RemoveNotifyTarget (Tr2GrannyAnimation.cpp:2397-2400).
   *
   * @implemented
   * @param {import("../../../blue/interfaces/IBlueAsyncResNotifyTarget.js").IBlueAsyncResNotifyTarget} p The target.
   * @returns {void}
   * @carbon
   */
  RemoveNotifyTarget(p)
  {
    const index = this._notifyTargets.indexOf(p);
    if (index >= 0) this._notifyTargets.splice(index, 1);
  }

  /**
   * The skeleton/pose ducks the modifier receives: bone names plus
   * boneTransforms entries whose position/rotation/scaleShear ALIAS the live
   * runtime bone arrays, so in-place modification lands in the composed
   * pose exactly as Carbon's cmf::SkeletonPose& does. Rebuilt only when the
   * runtime model changes.
   *
   * The skeleton holds `cmf::Skeleton`'s `bones`, `parents` and
   * `restTransforms` (`mesh/include/cmf/v1.h:329-336`): each rest transform is
   * a `cmf::Transform` (`v1.h:285-290`), `position`, `rotation` and `scale`,
   * copied from the bone's rest once per rig, so writing one leaves the rig's
   * rest alone, as Carbon's `const cmf::Skeleton&` does. A gr2 bone's rest
   * holds a scale/shear matrix where `cmf::Transform` holds a scale: `scale`
   * is that matrix's diagonal, and a CMF bone's matrix is built from its
   * scale (`_RebuildFromCMF`), so its diagonal is that scale.
   *
   * @returns {object} The view: `model`, `skeleton` (bones, parents, restTransforms) and `pose` (boneTransforms).
   */
  _GetPoseModifierView()
  {
    const model = this._runtimeModel;
    if (!this._poseModifierView || this._poseModifierView.model !== model)
    {
      const bones = model ? model.bones : [];
      this._poseModifierView = {
        model,
        skeleton: {
          bones: bones.map(bone => bone.name),
          parents: bones.map(bone => bone.parentIndex),
          restTransforms: bones.map(bone => ({
            position: vec3.clone(bone.restPosition),
            rotation: quat.clone(bone.restOrientation),
            scale: vec3.fromValues(bone.restScaleShear[0], bone.restScaleShear[4], bone.restScaleShear[8])
          }))
        },
        pose: {
          boneTransforms: bones.map(bone => ({
            position: bone.position,
            rotation: bone.orientation,
            scaleShear: bone.scaleShear
          }))
        }
      };
    }
    return this._poseModifierView;
  }

  /**
   * Carbon method PlayAnimationEx (MAP_METHOD_AND_WRAP_OPTIONAL_ARGS).
   *
   * Plays the animation on the base layer, replacing what was playing.
   *
   * @param {string} animName The animation name.
   * @param {number} loopCount How many times to loop; 0 loops forever.
   * @param {number} delay Seconds from now before the animation starts.
   * @param {number} speed Playback speed; negative plays backwards.
   * @param {boolean} [clearWhenDone=true] True clears the animation when done, false keeps it playing.
   * @returns {boolean} What `PlayAnimation` returns.
   * @adapted
   */
  PlayAnimationEx(animName, loopCount, delay, speed, clearWhenDone = true)
  {
    return this.PlayAnimation(animName, true, loopCount, delay, speed, clearWhenDone);
  }

  /**
   * Carbon AddAnimationLayer (cpp:2051-2087): a layer whose bones all start
   * at weight 0, initialized at once when the rig is already built.
   *
   * @implemented
   * @param {string} layerName Layer name.
   * @param {number} [layerWeight=1] Layer weight.
   * @returns {void}
   */
  AddAnimationLayer(layerName, layerWeight = 1)
  {
    // cpp:2068-2071: null finds the base layer, so it adds nothing; "" is a name.
    if (this.GetAnimationLayer(layerName)) return;
    const name = String(layerName);
    const layer = createLayer(name, Number(layerWeight) || 0, 0);
    this._layers.set(name, layer);
    this._sortLayers();
    if (!this.IsInitialized()) return;
    // cpp:2083-2091: the composite pose is rest-posed with the first layer.
    if (this._tmpPose.length === 0) CjsCmfFormat.restPose(this._tmpPose, this._runtimeModel.bones);
    layer.InitializeAnimationLayer(this);
  }

  /**
   * Carbon's setup of m_tmpPose (Tr2GrannyAnimation.cpp:632-635): rest-posed when the rig is built with layers
   * and the pose has no skeleton yet.
   *
   * @adapted Carbon tests `!m_tmpPose.skeleton`, so a pose made for an earlier skeleton is kept as it is; this
   *   port also rest-poses one sized for a different bone count, which a JS index past its end could not survive.
   * @returns {void}
   */
  _restTmpPose()
  {
    const bones = this._runtimeModel.bones;
    if (this._layers.size > 0 && this._tmpPose.length !== bones.length) CjsCmfFormat.restPose(this._tmpPose, bones);
  }

  /**
   * Carbon's rig-setup pass (cpp:615-620 CMF, :744-756 Granny): the base layer
   * and every added layer build their bone masks for the new skeleton.
   */
  _InitializeAnimationLayers()
  {
    this._baseLayer.InitializeAnimationLayer(this);
    for (const layer of this._layers.values())
    {
      layer.InitializeAnimationLayer(this);
    }
  }

  /**
   * Carbon FindBoneByName (cpp:1929-1963): the first skeleton bone with the
   * name.
   *
   * @adapted returns the index, or -1, for Carbon's bool and out parameter.
   * @param {string} name Bone name.
   * @returns {number} The bone index, or -1.
   * @carbon
   */
  FindBoneByName(name)
  {
    const bones = this._runtimeModel ? this._runtimeModel.bones : [];
    for (let index = 0; index < bones.length; index++)
    {
      if (bones[index].name === name) return index;
    }
    return -1;
  }

  /**
   * Adds, or updates, a layer masked by a named skeleton bone mask
   * (Tr2GrannyAnimation.cpp:2190-2229). An existing layer only extracts the
   * mask; a new one (default constructor: bone weight 0, layer weight 1) is
   * initialized at once when the rig is already built. Controller actions
   * call it for their `mask` before playing on the layer
   * (Tr2ActionPlayMeshAnimation.cpp:56-59).
   *
   * @adapted Carbon's Granny-branch composite-pose allocation (m_compositePose) has no counterpart: gr2 clips
   *   take the CMF body and its m_tmpPose.
   * @param {string} layerName Layer name.
   * @param {string} trackMask Bone mask name.
   * @returns {void}
   * @carbon
   */
  AddAnimationLayerWithTrackMask(layerName, trackMask)
  {
    const name = String(layerName ?? "");
    const existing = this._layers.get(name);
    if (existing)
    {
      existing.ExtractTrackMask(this, trackMask);
      return;
    }
    const layer = createLayer(name, 1, 0);
    layer.ExtractTrackMask(this, trackMask);
    this._layers.set(name, layer);
    this._sortLayers();
    if (!this.IsInitialized()) return;
    // cpp:2226-2234.
    if (this._tmpPose.length === 0) CjsCmfFormat.restPose(this._tmpPose, this._runtimeModel.bones);
    layer.InitializeAnimationLayer(this);
  }

  /**
   * A named track mask's bone weights for the built rig, by bone index, or
   * null before a rig is built. CMF skeletons hold masks as `boneMasks`
   * (cmf::ExtractBoneWeights, animation.cpp:467-482); Granny skeletons as a
   * numeric extended-data member of the mask's name on each bone, which
   * GrannyExtractTrackMask reads with 0 for bones without it
   * (Tr2GrannyAnimationLayer.cpp:1007-1022).
   *
   * @param {string} name Track mask name.
   * @returns {Float32Array|null} Weight per bone.
   */
  _ExtractTrackMaskWeights(name)
  {
    const model = this._runtimeModel;
    if (!model) return null;
    const weights = new Float32Array(model.bones.length); // alloc: retained per-layer bone weights, rebuilt only when the rig or mask changes.
    if (model.cmf)
    {
      const mask = (model.skeleton.boneMasks ?? []).find(item => item.name === name);
      for (const { index, weight } of mask ? mask.weights : [])
      {
        if (index < weights.length) weights[index] = weight;
      }
      return weights;
    }
    const bones = model.skeleton.bones ?? [];
    for (let index = 0; index < bones.length && index < weights.length; index++)
    {
      const value = bones[index].extendedData ? bones[index].extendedData[name] : undefined;
      if (typeof value === "number" && Number.isFinite(value)) weights[index] = value;
    }
    return weights;
  }

  /**
   * Carbon AddAnimationLayerAllBones (cpp:2252-2270): "" is the base layer.
   *
   * @param {string} layerName The layer name.
   * @implemented
   */
  AddAnimationLayerAllBones(layerName)
  {
    const layer = this._getLayer(layerName);
    if (!layer) return;
    layer.AddAllBones(this);
  }

  /**
   * Carbon AddAnimationLayerBone (cpp:2231-2249): "" is the base layer.
   *
   * @param {string} layerName The layer name.
   * @param {string} boneName The bone to add to the layer.
   * @implemented
   */
  AddAnimationLayerBone(layerName, boneName)
  {
    const layer = this._getLayer(layerName);
    if (!layer) return;
    layer.AddBone(this, boneName);
  }

  /**
   * Carbon method AddSecondaryResPath (MAP_METHOD_AND_WRAP).
   *
   * @adapted Resource loading stays resource-layer-owned; registered decoded resources are attached synchronously
   *   when available.
   * @param {string} resPath Path to the secondary resource file.
   * @returns {boolean} False for an empty path or one already loaded, otherwise what `_LoadSecondaryResPath` returns.
   */
  AddSecondaryResPath(resPath)
  {
    const path = String(resPath ?? "");
    if (!path || this._secondaryResources.get(path))
    {
      return false;
    }
    return this._LoadSecondaryResPath(path);
  }

  /**
   * Attaches a decoded secondary animation resource after async loading.
   *
   * @param {string} resPath Path the secondary resource is stored under.
   * @param {object|null} resource The decoded resource, or null.
   * @returns {boolean} False for an empty path, otherwise true.
   * @adapted
   */
  SetSecondaryGrannyResource(resPath, resource)
  {
    const path = String(resPath ?? "");
    if (!path)
    {
      return false;
    }
    const previous = this._secondaryResources.get(path);
    const oldResource = BeClasses.DynamicCast(previous, TriGeometryRes) ?? BeClasses.DynamicCast(previous, TriGrannyRes);
    // Carbon LoadSecondaryResPath (Tr2GrannyAnimation.cpp:345-359) only drops the old resource's notify target;
    // releasing cached data here cleaned up the whole rig, so re-setting a clip left the palette empty.
    this._secondaryResources.set(path, resource ?? null);
    // The pair has one link, so it goes only when no slot holds the resource any more.
    if (oldResource && this.grannyRes !== oldResource && this._geometryRes !== oldResource && !this._HeldBySecondary(oldResource))
    {
      oldResource.RemoveNotifyTarget(this);
    }
    const current = BeClasses.DynamicCast(resource, TriGeometryRes) ?? BeClasses.DynamicCast(resource, TriGrannyRes);
    if (current)
    {
      this._secondaryExts.set(path, current.GetExt());
      current.AddNotifyTarget(this);
    }
    return true;
  }

  /**
   * Aims a named bone axis toward a target in skeleton coordinates on each update.
   *
   * @adapted Stores the native vectors in gl-matrix arrays. The correction is
   *   applied after sampling and before pose modifiers and bone offsets.
   * @param {string} boneName The bone to aim.
   * @param {number} targetX The target's x coordinate.
   * @param {number} targetY The target's y coordinate.
   * @param {number} targetZ The target's z coordinate.
   * @param {number} axisX The bone axis to align, x.
   * @param {number} axisY The bone axis to align, y.
   * @param {number} axisZ The bone axis to align, z.
   */
  AimBone(boneName, targetX, targetY, targetZ, axisX, axisY, axisZ)
  {
    this._aimingBone = true;
    this._aimBone = String(boneName ?? "");
    vec3.set(this._aimBoneOrientation, targetX, targetY, targetZ);
    vec3.set(this._aimAxis, axisX, axisY, axisZ);
  }

  /**
   * Carbon Tr2GrannyAnimation::UpdateAimingBone (Tr2GrannyAnimation.h:175,
   * cpp:1611-1651, private): replaces the first matching bone's local rotation
   * with the aiming correction.
   *
   * @adapted uses the decoded runtime skeleton and gl-matrix world transforms.
   *   Native quirk (Tr2GrannyAnimation.cpp:1639): parent transpose is used even
   *   under non-uniform scale. Do not substitute a true inverse.
   * @param {object} skeleton Skeleton view containing ordered bone names.
   * @returns {void}
   * @carbon
   */
  _UpdateAimingBone(skeleton)
  {
    if (!this._aimingBone || !this._runtimeModel)
    {
      return;
    }
    const name = this._aimBone.toLowerCase();
    const index = skeleton.bones.findIndex(boneName => boneName.toLowerCase() === name);
    if (index < 0)
    {
      return;
    }
    this._composePose();
    const bone = this._runtimeModel.bones[index];
    const world = bone.worldTransform;
    const direction = vec3.fromValues(
      this._aimBoneOrientation[0] - world[12],
      this._aimBoneOrientation[1] - world[13],
      this._aimBoneOrientation[2] - world[14]
    );
    vec3.normalize(direction, direction);
    if (bone.parentIndex >= 0)
    {
      const parent = this._runtimeModel.bones[bone.parentIndex].worldTransform;
      const x = direction[0], y = direction[1], z = direction[2];
      // TransformNormal(direction, Transpose(parentWorld)); no translation.
      vec3.set(direction,
        parent[0] * x + parent[1] * y + parent[2] * z,
        parent[4] * x + parent[5] * y + parent[6] * z,
        parent[8] * x + parent[9] * y + parent[10] * z);
      vec3.normalize(direction, direction);
    }
    quat.rotationArcCarbon(bone.orientation, this._aimAxis, direction);
  }

  /**
   * Carbon method ChainAnimation (MAP_METHOD_AND_WRAP).
   *
   * Plays the animation once, starting when the current one finishes.
   *
   * @param {string} animName The animation name.
   * @returns {boolean} What `PlayAnimation` returns.
   * @implemented
   */
  ChainAnimation(animName)
  {
    return this.PlayAnimation(animName, false, 1, 0, 1, true);
  }

  /**
   * Carbon method ChainAnimationEx (MAP_METHOD_AND_WRAP).
   *
   * Plays the animation, starting when the current one finishes.
   *
   * @param {string} animName The animation name.
   * @param {number} loopCount How many times to loop; 0 loops forever.
   * @param {number} delay Seconds from now before the animation starts.
   * @param {number} speed Playback speed; negative plays backwards.
   * @returns {boolean} What `PlayAnimation` returns.
   * @implemented
   */
  ChainAnimationEx(animName, loopCount, delay, speed)
  {
    return this.PlayAnimation(animName, false, loopCount, delay, speed, true);
  }

  /**
   * Carbon method ClearAnimations (Tr2GrannyAnimation.cpp:1515-1518): the base layer's.
   *
   * @implemented
   */
  ClearAnimations()
  {
    this._baseLayer.ClearAnimations();
  }

  /**
   * Stops all base-layer animations, current and queued, `delay` seconds from
   * now (Carbon Tr2GrannyAnimation.cpp:1510-1513 delegating to
   * Tr2GrannyAnimationLayer::StopAnimations). Distinct from EndAnimation
   * (finish the current loop) and ClearAnimations (drop everything with no
   * delay bookkeeping).
   *
   * @param {number} [delay=0] Seconds from now until the animations stop.
   * @implemented
   */
  StopAnimations(delay = 0)
  {
    this._baseLayer.StopAnimations(delay);
  }

  /**
   * The named animation layer, the base layer for a null name, or null when no
   * layer has that name (Carbon Tr2GrannyAnimation.cpp:305-319). An empty
   * string is a name, not the base layer, as in Carbon's map lookup.
   *
   * @implemented
   * @param {?string} name
   * @returns {?Tr2GrannyAnimationLayer}
   * @carbon
   */
  GetAnimationLayer(name = null)
  {
    if (name === null || name === undefined)
    {
      return this._baseLayer;
    }
    return this._layers.get(String(name)) ?? null;
  }

  /**
   * Carbon method ClearAnimationLayers (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  ClearAnimationLayers()
  {
    this._layers.clear();
    this._sortLayers();
  }

  /**
   * Carbon method DisableAimBone (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  DisableAimBone()
  {
    this._aimingBone = false;
  }

  /**
   * Carbon method EndAnimation (Tr2GrannyAnimation.cpp:1505-1508): the base layer's.
   *
   * @implemented
   */
  EndAnimation()
  {
    this._baseLayer.EndAnimation();
  }

  /**
   * Carbon method GetAdditiveBlendMode (MAP_METHOD_AND_WRAP).
   *
   * @returns {boolean} Whether additive blending is on.
   * @implemented
   */
  GetAdditiveBlendMode()
  {
    return this._additiveMode;
  }

  /**
   * Carbon method GetLayerWeight (MAP_METHOD_AND_WRAP, Tr2GrannyAnimation.cpp:2107-2114): 0 when no layer has the
   * name; "" names a layer, not the base layer.
   *
   * @param {string} layerName The layer name.
   * @returns {number} The layer's weight, or 0.
   * @implemented
   */
  GetLayerWeight(layerName)
  {
    const layer = this.GetAnimationLayer(layerName);
    return layer ? layer.GetLayerWeight() : 0;
  }

  /**
   * Carbon method GetSecondaryAnimationName (MAP_METHOD_AND_WRAP; Tr2GrannyAnimation.cpp:1288-1297): the secondary
   * resource's TriGrannyRes::GetAnimationName( index ), or "" for a path with no secondary.
   *
   * @param {string} resPath Path to the secondary resource file.
   * @param {number} index Index of the animation in that file.
   * @returns {string} The animation's name, or "".
   * @adapted a slot emptied by expiry (null, waiting to reload) or holding anything but a TriGrannyRes answers "", where
   *   Carbon's slot always holds its resource
   */
  GetSecondaryAnimationName(resPath, index)
  {
    const granny = BeClasses.DynamicCast(this._secondaryResources.get(resPath), TriGrannyRes);
    return granny ? granny.GetAnimationName(index) : "";
  }

  /**
   * Carbon method PlayAnimation -> PlayAnimationOnce (MAP_METHOD_AND_WRAP).
   *
   * @param {string} animName The animation name.
   * @param {boolean} [replace=true] True clears the base layer first; false queues after the current animation.
   * @param {number} [loopCount=1] How many times to loop; 0 loops forever.
   * @param {number} [delay=0] Seconds from now before the animation starts.
   * @param {number} [speed=1] Playback speed; negative plays backwards.
   * @param {boolean} [clearWhenDone=true] True clears the animation when done, false keeps it playing.
   * @returns {boolean} What `_playLayer` returns for the base layer.
   * @adapted one JavaScript name serves Carbon's C++ PlayAnimation and its script PlayAnimation (PlayAnimationOnce), so the arguments default to the latter's
   * @carbon
   */
  PlayAnimation(animName, replace = true, loopCount = 1, delay = 0, speed = 1, clearWhenDone = true)
  {
    // cpp:1469-1472: the base layer is GetAnimationLayer( nullptr ).
    return this._playLayer(null, animName, replace, loopCount, delay, speed, clearWhenDone);
  }

  /**
   * Native-name alias retained for controller integrations.
   *
   * @param {string} animName The animation name, played once and replacing the current one.
   * @returns {boolean} What `PlayAnimation` returns.
   * @adapted
   */
  PlayAnimationOnce(animName)
  {
    return this.PlayAnimation(animName, true, 1, 0, 1, true);
  }

  /**
   * Carbon method PlayLayerAnimation -> PlayLayerAnimationByName (MAP_METHOD_AND_WRAP).
   *
   * @param {string} layerName The layer name.
   * @param {string} animName The animation name.
   * @param {boolean} [replace=true] True clears the layer first; false queues after the current animation.
   * @param {number} [loopCount=1] How many times to loop; 0 loops forever.
   * @param {number} [delay=0] Seconds from now before the animation starts.
   * @param {number} [speed=1] Playback speed; negative plays backwards.
   * @param {boolean} [clearWhenDone=true] True clears the animation when done, false keeps it playing.
   * @returns {boolean} What `_playLayer` returns.
   * @adapted
   */
  PlayLayerAnimation(layerName, animName, replace = true, loopCount = 1, delay = 0, speed = 1, clearWhenDone = true)
  {
    return this._playLayer(layerName, animName, replace, loopCount, delay, speed, clearWhenDone);
  }

  /**
   * Alias used by Carbon controller actions.
   *
   * @param {...*} args The `PlayLayerAnimation` arguments.
   * @returns {boolean} What `PlayLayerAnimation` returns.
   * @adapted
   */
  PlayLayerAnimationByName(...args)
  {
    return this.PlayLayerAnimation(...args);
  }

  /**
   * Carbon RemoveAnimationLayerBone (cpp:2273-2291): "" is the base layer.
   *
   * @param {string} layerName The layer name.
   * @param {string} boneName The bone to remove from the layer.
   * @implemented
   */
  RemoveAnimationLayerBone(layerName, boneName)
  {
    const layer = this._getLayer(layerName);
    if (!layer) return;
    layer.RemoveBone(this, boneName);
  }

  /**
   * Carbon method GetAnimationNames (MAP_METHOD_AND_WRAP).
   *
   * Carbon: Tr2GrannyAnimation::GetAnimationNames (Tr2GrannyAnimation.cpp:2313-2387).
   *
   * @returns {string[]} The names of the primary file's animations, then each prepared secondary file's.
   * @adapted JavaScript has no Granny SDK: names are read from each decoded payload. One path serves Carbon's CMF and
   *   Granny branches because the port's geometry reads a gr2 projection as CMF (TriGeometryRes.ReadGrannyFile), so a
   *   CMF primary can have gr2 secondaries; the primary is read through _GetAnimationSource and each secondary through
   *   GetSecondaryFileInfo
   */
  GetAnimationNames()
  {
    const names = [];
    const copyNames = fi =>
    {
      for (const animation of CjsGrannyCurves.getAnimations(fi))
      {
        names.push(getName(animation));
      }
    };

    const fi = this._GetAnimationSource();
    if (fi)
    {
      copyNames(fi);
    }

    // cpp:2364-2377: a slot that is null is skipped; GetSecondaryFileInfo answers null while one is not prepared.
    for (const [ path, resource ] of this._secondaryResources)
    {
      if (resource === null)
      {
        continue;
      }
      const secondary = GetSecondaryFileInfo(path, resource);
      if (secondary)
      {
        copyNames(secondary);
      }
    }
    return names;
  }

  /**
   * Carbon method SetAdditiveBlendMode (MAP_METHOD_AND_WRAP).
   *
   * @param {boolean} additive Whether additive blending is on.
   * @implemented
   */
  SetAdditiveBlendMode(additive)
  {
    this._additiveMode = !!additive;
  }

  /**
   * Carbon method SetLayerControlParam (MAP_METHOD_AND_WRAP).
   *
   * Once set, the layer is driven by its control parameter instead of time.
   *
   * @param {string} layerName The layer name.
   * @param {number} controlParam The control parameter target; 0 is the first frame and 1 the last.
   * @returns {boolean} False when the layer is not found.
   * @implemented
   */
  SetLayerControlParam(layerName, controlParam)
  {
    const layer = this._getLayer(layerName);
    if (!layer)
    {
      return false;
    }
    layer.controlParamTarget = Number(controlParam) || 0;
    layer.controlParamEnabled = true;
    return true;
  }

  /**
   * Gives a layer an additive base clip, sampled at `baseControlParam` of its loop, in place of Carbon's base, the
   * playing clip's first frame (Tr2GrannyAnimationLayer.SampleAnimation__CompositePose). The layer is found as
   * SetLayerControlParam finds it. The clip is kept by name and found when the layer first samples its base, as a
   * queued play finds its clip, so it may be set while its resource loads; "" sets Carbon's base again.
   *
   * Static additive clips need a separate reference clip. Using their own first frame as the base would yield no
   * additive motion.
   * @param {?string} layerName The layer's name; "" or null for the base layer.
   * @param {string} animName The base clip's animation name; "" for the playing clip's first frame.
   * @param {number} [baseControlParam=0] Where the base clip is sampled, as a fraction of its loop.
   * @returns {boolean} False when no layer has the name.
   */
  SetLayerBaseAnimation(layerName, animName, baseControlParam = 0)
  {
    const layer = this._getLayer(layerName);
    if (!layer) return false;

    layer.baseAnimationName = animName;
    layer.baseAnimation = null;
    layer.baseControlParam = baseControlParam;
    return true;
  }

  /**
   * Carbon method SetLayerControlParamSkewRate (MAP_METHOD_AND_WRAP).
   *
   * @param {string} layerName The layer name.
   * @param {number} skewRate The control parameter's maximum rate of change, for smoothing.
   * @returns {boolean} False when the layer is not found.
   * @implemented
   */
  SetLayerControlParamSkewRate(layerName, skewRate)
  {
    const layer = this._getLayer(layerName);
    if (!layer)
    {
      return false;
    }
    layer.controlParamSkewRate = Number(skewRate) || 0;
    return true;
  }

  /**
   * Carbon method SetLayerWeight (MAP_METHOD_AND_WRAP, Tr2GrannyAnimation.cpp:2116-2122): "" names a layer, not the
   * base layer.
   *
   * @adapted answers whether a layer took the weight, where Carbon returns nothing.
   * @param {string} layerName The layer name.
   * @param {number} layerWeight The layer weight.
   * @returns {boolean} False when no layer has the name.
   */
  SetLayerWeight(layerName, layerWeight)
  {
    const layer = this.GetAnimationLayer(layerName);
    if (!layer)
    {
      return false;
    }
    layer.weight = Number(layerWeight) || 0;
    return true;
  }

  /**
   * Carbon TogglePauseAnimations (MAP_METHOD_AND_WRAP, Tr2GrannyAnimation.cpp:2013-2031): pausing holds the
   * animation time; resuming adds the time spent paused to the offset GetAnimationTime subtracts.
   *
   * Each named layer toggles its own pause too (cpp:2027-2030); the base layer runs on the owner's.
   *
   * @implemented
   * @param {boolean} pause Whether to pause.
   * @returns {void}
   */
  TogglePauseAnimations(pause)
  {
    if (this._paused && !pause)
    {
      this._paused = false;
      this._totalPauseOffset = Tr2Renderer.GetAnimationTime() - this._pauseTime;
      this._pauseTime = 0;
    }
    else if (!this._paused && pause)
    {
      this._paused = true;
      this._pauseTime = Tr2Renderer.GetAnimationTime() - this._totalPauseOffset;
    }
    for (const layer of this._orderedLayers) layer.TogglePauseAnimation(pause);
  }

  /**
   * Returns whether a model-bearing decoded Granny payload is ready.
   *
   * @returns {boolean} Whether the rig is initialized.
   * @implemented
   * @carbon
   */
  IsInitialized()
  {
    return this._initialized;
  }

  /**
   * The mesh-order bone palette, in Carbon's storage: ONE contiguous buffer of
   * Float4x3 entries, stride 12, not an array of matrices.
   *
   * Carbon holds `Float4x3* m_meshBoneMatrixList` (Tr2GrannyAnimation.h:208)
   * and every CPU consumer unpacks it with `TriMatrixCopyFrom3x4`. The JS
   * consumers already expect that shape - `MatrixCopyFrom3x4` indexes
   * `boneIndex * 12` for the light sets, bounds and decals - so the palette is
   * built here rather than converted at each of nine call sites. It is also
   * what an uploader wants: one block, handed over whole.
   *
   * Float4x3 drops the constant fourth column and stores the first three
   * columns of the 4x4 (Utilities/MatrixUtils.cpp:6-20). It is written at the end of every sample
   * (_UpdateMeshBonePalette), as Carbon writes its list (cpp:1758-1768).
   *
   * Carbon: Tr2GrannyAnimation::GetMeshBoneMatrixList (Tr2GrannyAnimation.cpp:1995-1998).
   *
   * @returns {Float32Array} The palette, 12 floats per mesh bone; empty without a rig.
   * @implemented
   * @carbon
   */
  GetMeshBoneMatrixList()
  {
    return this._meshBonePalette;
  }

  /**
   * Writes the mesh-order palette from the composed pose: each mesh bone's offset transform, the skin matrix
   * (inverse bind times world), as a Float4x3. Carbon writes it at the end of the sample (cpp:1758-1768) into the
   * list it allocated with the mapping (cpp:644-655, :783-790).
   *
   * @adapted writes every mesh bone whether or not mesh binding is on, as the gr2 branch's consumers read it either
   *   way, and an unmapped bone is identity where Carbon leaves the entry as it was
   * @returns {void}
   */
  _UpdateMeshBonePalette()
  {
    const bones = this._runtimeModel ? this._runtimeModel.bones : [];
    const count = this._meshBoneIndices.length;

    if (this._meshBonePalette.length !== count * 12)
    {
      this._meshBonePalette = new Float32Array(count * 12);
    }

    const palette = this._meshBonePalette;

    for (let index = 0; index < count; index++)
    {
      const bone = bones[this._meshBoneIndices[index]];
      const source = bone ? bone.offsetTransform : null;
      const base = index * 12;

      if (!source)
      {
        // Carbon leaves an unmapped bone at whatever the palette held; identity
        // is the reproducible stand-in and keeps a missing bone from collapsing
        // its geometry to the origin.
        palette[base] = palette[base + 5] = palette[base + 10] = 1;
        palette[base + 1] = palette[base + 2] = palette[base + 3] = 0;
        palette[base + 4] = palette[base + 6] = palette[base + 7] = 0;
        palette[base + 8] = palette[base + 9] = palette[base + 11] = 0;
        continue;
      }

      // Columns of the 4x4, which is rows of its transpose. gl-matrix is
      // column-major, so column c is source[c * 4 + r].
      palette[base] = source[0];
      palette[base + 1] = source[4];
      palette[base + 2] = source[8];
      palette[base + 3] = source[12];
      palette[base + 4] = source[1];
      palette[base + 5] = source[5];
      palette[base + 6] = source[9];
      palette[base + 7] = source[13];
      palette[base + 8] = source[2];
      palette[base + 9] = source[6];
      palette[base + 10] = source[10];
      palette[base + 11] = source[14];
    }
  }

  /**
   * Carbon GetSkeletonBoneIndices (Tr2GrannyAnimation.cpp:431-436): the CMF mesh's
   * skeleton bone indices.
   *
   * @adapted one list serves Carbon's m_skeletonBoneIndices (CMF) and the Granny
   *   binding-to-bone indices, as the palette builders fill it.
   * @returns {number[]} The bound bone indices.
   * @carbon
   */
  GetSkeletonBoneIndices()
  {
    return this._meshBoneIndices;
  }

  /**
   * Returns the number of mesh bones in the current palette.
   *
   * @returns {number} The mesh bone count.
   * @implemented
   * @carbon
   */
  GetMeshBoneCount()
  {
    return this._meshBoneIndices.length;
  }

  /**
   * Copies a named bone's world transform into an output matrix.
   *
   * @param {string} boneName The bone name.
   * @param {mat4} out Receives the bone's world transform.
   * @returns {mat4|false} `out`, or false when the bone is not found.
   * @adapted JavaScript has no Granny SDK: the bone is found in the runtime model's name map and its matrix copied out,
   *   one path for the CMF and Granny branches; returns the output matrix where Carbon returns true, and coerces
   *   boneName to a string
   * @carbon
   */
  GetBoneWorldTransform(boneName, out)
  {
    const index = this._runtimeModel ? this._runtimeModel.boneByName.get(String(boneName ?? "")) : undefined;
    if (index === undefined)
    {
      return false;
    }
    mat4.copy(out, this._runtimeModel.bones[index].worldTransform);
    return out;
  }

  /**
   * Copies an indexed bone's world transform into an output matrix.
   *
   * @param {number} index The bone index.
   * @param {mat4} out Receives the bone's world transform.
   * @returns {mat4|false} `out`, or false when the bone is not found.
   * @adapted
   */
  GetBoneTransform(index, out)
  {
    const bone = this._runtimeModel ? this._runtimeModel.bones[Number(index)] : undefined;
    if (!bone)
    {
      return false;
    }
    mat4.copy(out, bone.worldTransform);
    return out;
  }

  /**
   * Resolves a bone name or index to its current world matrix.
   *
   * @param {string|number} bone The bone name, or its index.
   * @returns {mat4|false} A new matrix holding the world transform, or false when the bone is not found.
   * @adapted
   */
  GetBoneMatrix(bone)
  {
    if (typeof bone === "number")
    {
      return this.GetBoneTransform(bone, mat4.create());
    }
    return this.GetBoneWorldTransform(bone, mat4.create());
  }

  /**
   * Returns the current world transforms for every animation bone: the list the runtime model keeps, Carbon's
   * m_worldTransforms (cpp:1859-1867), whose matrices each sample writes in place.
   *
   * @returns {mat4[]} The bones' live world transforms, in bone order.
   * @implemented
   * @carbon
   */
  GetAnimationTransforms()
  {
    return this._runtimeModel ? this._runtimeModel.worldTransforms : [];
  }

  /**
   * The local pose the last sample gave before the pose modifier ran: Carbon's m_sampledPose
   * (Tr2GrannyAnimation.h:202, kept at Tr2GrannyAnimation.cpp:1733) once a pose modifier has run on this rig, else
   * the live pose, which holds the bone offsets applied after sampling (`_ApplyBoneOffsets`) as well. A view, not a
   * copy: the next sample rewrites it, and a reader never writes it.
   *
   * Ours: Carbon has no getter for m_sampledPose, and the avatar's movement cross-fade needs the pose before the pose
   * modifiers.
   * @returns {Array<{ position: Float32Array, orientation: Float32Array, scaleShear: Float32Array }>} Each bone's
   *   local transform, in bone order; empty before the rig is built.
   */
  GetSampledPose()
  {
    const model = this._runtimeModel;
    if (!model) return [];
    return this._poseModifier && this._sampledPose && this._sampledPose.model === model ? this._sampledPose.bones : model.bones;
  }

  /**
   * Returns the ordered names of the current animation bones.
   *
   * @returns {string[]} The bone names, in bone order.
   * @implemented
   * @carbon
   */
  GetAnimationBoneList()
  {
    return this._boneList;
  }

  /**
   * The morph values sampled during the last update, as Carbon returns its map by const reference
   * (Tr2GrannyAnimation.h:157).
   *
   * @returns {Map<string, number>} The live morph value map; callers read it.
   * @implemented
   * @carbon
   */
  GetMorphAnimations()
  {
    return this._morphAnimations;
  }

  /**
   * Exposes retained aim state to an engine-side IK adapter.
   *
   * @returns {{enabled: boolean, boneName: string, target: vec3, axis: vec3}} A copy of the aim state.
   * @adapted
   */
  GetAimBoneState()
  {
    return {
      enabled: this._aimingBone,
      boneName: this._aimBone,
      target: vec3.clone(this._aimBoneOrientation),
      axis: vec3.clone(this._aimAxis)
    };
  }

  /**
   * Advances one animation layer and retires completed requests.
   *
   * @param {Tr2GrannyAnimationLayer} layer The layer to advance.
   * @param {number} dt Seconds since the last update.
   */
  _advanceLayer(layer, dt)
  {
    // The animation clock moves on for the layer's control update (Tr2GrannyAnimationLayer.cpp:1099-1104).
    layer._timeSinceControlUpdate += dt;
    const request = layer.queue[0];
    if (!request)
    {
      return;
    }
    request.elapsed += dt;
    // Past its pinned stop a Carbon player samples no bones (cmf AnimationPlayer::Sample, animation.cpp:734-746),
    // so the request retires.
    if (request.stopAt !== undefined && request.elapsed >= request.stopAt)
    {
      layer.queue.shift();
      this._retireRequest(layer, request);
      return;
    }
    const duration = this._getAnimationDuration(request.animation);
    const speed = request.speed;
    if (duration <= 0 || request.elapsed < 0 || request.loopCount <= 0)
    {
      return;
    }
    // A clear-when-done play pinned at play time is removed by its pinned stop
    // above, not at the end of its last loop: Carbon's player lives until then.
    if (request.clearWhenDone && request.stopAt !== undefined)
    {
      return;
    }
    if (request.elapsed * speed < duration * request.loopCount)
    {
      return;
    }
    if (layer.queue.length > 1 || request.clearWhenDone)
    {
      layer.queue.shift();
      this._retireRequest(layer, request);
    }
    else
    {
      // Played out and kept, as Carbon's sequencer keeps the player. On CMF it is inactive past its natural stop
      // (Tr2GrannyAnimationLayer._IsActive), so its bones keep their last sample; on Granny it holds its end. Its
      // elapsed time runs on, as Carbon's clock does, so a stop StopAnimations pins after the end is still reached
      // (animation.cpp:734-746); _GetLocalTime and _GetLoopIndex clamp a played-out clip.
      request.held = true;
    }
  }

  /**
   * Ours: hands a request _advanceLayer took off the queue to what still holds Carbon's player. CMF: the sequencer keeps
   * a player past its stop (only StopAnimations' RemoveFinishedAnimations, Tr2GrannyAnimationLayer.cpp:474, or
   * ClearAnimations, :495-510, removes one), so it joins the layer's _finishedAnimations. Granny: its control is
   * complete and FreeCompletedControls frees it (cpp:814-825), so only its morph tracks are kept, for one sample.
   *
   * Quirk (Tr2GrannyAnimationLayer.cpp:604-661 with :801-828): either way its morph tracks are sampled once more,
   * at this advance's sample, before FreeCompletedControls drops them.
   *
   * @param {import("./Tr2GrannyAnimationLayer.js").Tr2GrannyAnimationLayer} layer The layer advanced.
   * @param {object} request The request taken off its queue.
   * @returns {void}
   */
  _retireRequest(layer, request)
  {
    if (this.IsUsingCMF()) layer._finishedAnimations.push(request);
    else if (request.morphTracks) layer._stoppedRequest = request;
  }

  /**
   * Applies configured bone offsets to the sampled local pose.
   *
   * @carbon
   */
  _ApplyBoneOffsets()
  {
    // Carbon cpp:1727-1742: rebind when the rig changed, then apply per bone.
    const bones = this._runtimeModel ? this._runtimeModel.bones : [];
    const offsets = this.boneOffset;
    if (offsets.NeedRebind(bones.length) && bones.length)
    {
      offsets.BindToRig(bones.map(bone => bone.name), bones.length);
    }

    if (offsets.HaveTransforms())
    {
      for (const bone of bones)
      {
        offsets.ApplyToLocal(bone.index, bone.orientation, bone.position);
      }
    }
  }

  /**
   * Composes local bone state into world and offset transforms.
   *
   * Writes each bone's local, world and offset transforms from its position, orientation and scale/shear.
   */
  _composePose()
  {
    const rotationMatrix = mat4.create();
    for (const bone of this._runtimeModel.bones)
    {
      // Granny composite applies ScaleShear FIRST, then Orientation, then
      // Position (row-vector SS*R*T - authority: the validated gr2->CMF
      // converter, runtime resource formats/cmf/core/gr2Anim.js composeTrs).
      // In gl-matrix that is local = R . SS with the translation stamped in.
      // Order-insensitive for identity scaleShear (all EVE skeletons).
      mat4.fromMat3(bone.localTransform, bone.scaleShear);
      mat4.multiply(bone.localTransform, mat4.fromQuat(rotationMatrix, bone.orientation), bone.localTransform);
      bone.localTransform[12] = bone.position[0];
      bone.localTransform[13] = bone.position[1];
      bone.localTransform[14] = bone.position[2];
      if (bone.parentIndex >= 0 && this._runtimeModel.bones[bone.parentIndex])
      {
        mat4.multiply(bone.worldTransform, this._runtimeModel.bones[bone.parentIndex].worldTransform, bone.localTransform);
      }
      else
      {
        mat4.copy(bone.worldTransform, bone.localTransform);
      }
      mat4.multiply(bone.offsetTransform, bone.worldTransform, bone.inverseRestTransform);
    }
  }

  /**
   * Creates one detached runtime bone record from a decoded source bone.
   *
   * @param {object} source The decoded bone; lower- and upper-case field names are read.
   * @param {number} index The bone's index in the skeleton.
   * @returns {object} The bone record: name, parent index, rest transform parts and live transform storage.
   */
  _createBone(source, index)
  {
    const sourcePosition = source.position ?? source.Position ?? [0, 0, 0];
    const sourceOrientation = source.orientation ?? source.Orientation ?? [0, 0, 0, 1];
    const sourceScaleShear = source.scaleShear ?? source.ScaleShear ?? [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const parent = Number(source.parentIndex ?? source.ParentIndex ?? -1);
    return {
      index,
      name: getName(source) || String(source.bone ?? source.Bone ?? ""),
      parentIndex: parent === 255 ? -1 : parent,
      restPosition: vec3.fromValues(sourcePosition[0] ?? 0, sourcePosition[1] ?? 0, sourcePosition[2] ?? 0),
      restOrientation: quat.fromValues(sourceOrientation[0] ?? 0, sourceOrientation[1] ?? 0, sourceOrientation[2] ?? 0, sourceOrientation[3] ?? 1),
      restScaleShear: mat3.fromValues(...sourceScaleShear),
      position: vec3.create(),
      orientation: quat.create(),
      scaleShear: mat3.create(),
      localTransform: mat4.create(),
      worldTransform: mat4.create(),
      inverseRestTransform: mat4.create(),
      offsetTransform: mat4.create()
    };
  }

  /**
   * One animation track's compiled transform curves, shared by every player of its resource (`CjsGrannyCurves.compileTrack`).
   *
   * @param {object} track The decoded animation track.
   * @param {number} tolerance The curve tolerance of the track's resource (_GetCurveTolerance).
   * @returns {*} What `CjsGrannyCurves.compileTrack` returns.
   */
  _decodeTrack(track, tolerance)
  {
    return CjsGrannyCurves.compileTrack(track, tolerance);
  }

  /**
   * Ours: the curve tolerance a gr2 clip compiles with: that of the TriGrannyRes holding it, the primary then each
   * secondary (TriGrannyRes.GetCurveTolerance, from its `?tolerance=N`), else 0, as for decoded data handed in.
   *
   * @param {object} animation A decoded gr2 animation.
   * @returns {number} The tolerance, in millimetres at 1 m.
   */
  _GetCurveTolerance(animation)
  {
    const holds = resource =>
    {
      const granny = BeClasses.DynamicCast(resource, TriGrannyRes);
      const source = granny ? granny.GetGrannyFile() : null;
      return source !== null && CjsGrannyCurves.getAnimations(source).includes(animation) ? granny : null;
    };
    let granny = holds(this.grannyRes);
    for (const resource of this._secondaryResources.values())
    {
      if (granny !== null) break;
      granny = holds(resource);
    }
    return granny === null ? 0 : granny.GetCurveTolerance();
  }

  /**
   * Carbon FindAnimationDurationByName (Tr2GrannyAnimation.cpp:252-276): the named
   * animation's duration, searching the primary then the secondary resources; 0 when
   * there is no such animation. EveChildTurret.PlayAnimation reads it for every action.
   *
   * @adapted Carbon branches on IsUsingCMF between FindCMFAnimationByName and
   *   FindGrannyAnimationByName; _findAnimation serves both through CjsGrannyCurves.
   * @param {string} name The animation name.
   * @returns {number} Its duration in seconds, or 0.
   * @carbon
   */
  FindAnimationDurationByName(name)
  {
    const animation = this._findAnimation(name);
    return animation ? CjsGrannyCurves.getAnimationDuration(animation) : 0;
  }

  /**
   * Finds a named animation across primary and secondary resources.
   *
   * @param {string} name The animation name.
   * @returns {object|null} The first animation with that name, or null.
   */
  _findAnimation(name)
  {
    const target = String(name ?? "");
    const find = fi => CjsGrannyCurves.getAnimations(fi).find(animation => getName(animation) === target);

    // FindGrannyAnimationByName (cpp:215-219) and FindCMFAnimationByName (cpp:174-178): without a primary file there is
    // no animation, and the secondaries are not searched. That is not an error: a play request waits in its layer's
    // queue until the file arrives, and the rebuild's ConsumeAnimationQueue plays it (cpp:683-687, :826-830).
    const fi = this._GetAnimationSource();
    if (!fi)
    {
      return null;
    }

    let animation = find(fi);
    if (animation)
    {
      return animation;
    }

    // cpp:228-247 (CMF :188-208): a null slot is skipped, and each other secondary is read through
    // GetSecondaryFileInfo, which answers null while it is not prepared.
    for (const [ path, resource ] of this._secondaryResources)
    {
      if (resource === null)
      {
        continue;
      }
      const secondary = GetSecondaryFileInfo(path, resource);
      if (!secondary)
      {
        continue;
      }
      animation = find(secondary);
      if (animation)
      {
        return animation;
      }
    }
    return null;
  }

  /**
   * Returns a nonnegative duration for one animation.
   *
   * @param {object} animation The decoded animation.
   * @returns {number} The duration in seconds, at least 0.
   */
  _getAnimationDuration(animation)
  {
    return Math.max(0, CjsGrannyCurves.getAnimationDuration(animation));
  }

  /**
   * Reads a lower- or upper-case array property from decoded Granny data.
   *
   * @param {object|null} value The decoded object to read.
   * @param {string} lowerName The property's lower-case name, tried first.
   * @param {string} upperName The property's upper-case name.
   * @returns {Array} The array found, or a new empty array.
   */
  _getArray(value, lowerName, upperName)
  {
    if (!value) return [];
    return Array.isArray(value[lowerName]) ? value[lowerName] : Array.isArray(value[upperName]) ? value[upperName] : [];
  }

  /**
   * The layer a bone or control-parameter door acts on: "" is the base layer, as those doors write it inline
   * (AddAnimationLayerBone cpp:2254, AddAnimationLayerAllBones :2275, RemoveAnimationLayerBone :2296,
   * SetLayerControlParam :2128, SetLayerControlParamSkewRate :2149); any other name is GetAnimationLayer's.
   * The play and weight doors call GetAnimationLayer directly (:1476, :2109, :2118), so for them "" names a layer.
   *
   * @param {?string} layerName The layer's name; "" or null for the base layer.
   * @returns {?Tr2GrannyAnimationLayer}
   */
  _getLayer(layerName)
  {
    return layerName === "" ? this._baseLayer : this.GetAnimationLayer(layerName);
  }

  /**
   * Rebuilds _orderedLayers: the named layers by name, as std::map orders its string keys.
   *
   * Sorts the layer names and refills `_orderedLayers` in that order.
   */
  _sortLayers()
  {
    const names = Array.from(this._layers.keys()).sort(); // alloc: only when a layer is added or the layers are cleared.
    this._orderedLayers.length = 0;
    for (const name of names) this._orderedLayers.push(this._layers.get(name));
  }

  /**
   * Carbon PlayLayerAnimationByName (Tr2GrannyAnimation.cpp:1474-1512): null for the base layer; "" names a layer, as
   * Carbon looks it up with GetAnimationLayer. While the primary or any secondary resource is not prepared the request
   * waits on the layer (QueueAnimation) and the play succeeds; the primary's RebuildCachedData plays it
   * (ConsumeAnimationQueue, cpp:683-687), and so does a secondary's arrival once the rig is built and every secondary
   * is prepared, where Carbon's does not (the fix of Carbon known defect CE-412). A resource that failed to load fails
   * the play; otherwise the layer plays it.
   *
   * @param {string|null} layerName The layer name, or null for the base layer.
   * @param {string} animName The animation name.
   * @param {boolean} replace True clears the layer first; false queues after the current animation.
   * @param {number} loopCount How many times to loop; 0 loops forever.
   * @param {number} delay Seconds from now before the animation starts.
   * @param {number} speed Playback speed; negative plays backwards.
   * @param {boolean} clearWhenDone True clears the animation when done, false keeps it playing.
   * @returns {boolean} False when the layer is missing, a resource failed, or the layer cannot play the name.
   */
  _playLayer(layerName, animName, replace, loopCount, delay, speed, clearWhenDone)
  {
    const layer = this.GetAnimationLayer(layerName);
    if (!layer)
    {
      return false;
    }

    let prepared = true;
    for (const resource of this._secondaryResources.values()) prepared = prepared && isSlotPrepared(resource);
    if ((this.grannyRes === null && this._geometryRes === null)
      || (this.grannyRes !== null && !isSlotPrepared(this.grannyRes))
      || (this._geometryRes !== null && !isSlotPrepared(this._geometryRes))
      || !prepared)
    {
      layer.QueueAnimation(animName, replace, loopCount, delay, speed, clearWhenDone);
      return true;
    }

    let good = true;
    for (const resource of this._secondaryResources.values()) good = good && isSlotGood(resource, this);
    if ((this.grannyRes !== null && !isSlotGood(this.grannyRes, this))
      || (this._geometryRes !== null && !isSlotGood(this._geometryRes, this))
      || !good)
    {
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "Animation resource failed to load!");
      return false;
    }

    return layer.PlayAnimation(this, animName, replace, loopCount, delay, speed, clearWhenDone);
  }

  /**
   * Rebuilds the mesh-to-skeleton bone index map.
   *
   * Maps the bound mesh's bone bindings to skeleton indices by name; with none, every skeleton bone is used.
   */
  _rebuildMeshBoneIndices()
  {
    const { source, model, bones, boneByName } = this._runtimeModel;
    const meshBindings = this._getArray(model, "meshBindings", "MeshBindings");
    const meshes = this._getArray(source, "meshes", "Meshes");
    // The model was picked for binding the file's first mesh (cpp:717-736, :774-777).
    const mesh = meshes[this._useMeshBinding ? 0 : Number(meshBindings[0]) || 0];
    const bindings = this._getArray(mesh, "boneBindings", "BoneBindings");
    this._meshBoneIndices = bindings
      .map(binding => boneByName.get(getName(binding)))
      .filter(index => index !== undefined);
    if (this._meshBoneIndices.length === 0)
    {
      this._meshBoneIndices = bones.map((_, index) => index);
    }
  }

  /**
   * Rebuilds rest-world and inverse-rest transforms for every bone.
   *
   * A rest transform that cannot be inverted gets an identity inverse.
   */
  _rebuildRestTransforms()
  {
    const rotationMatrix = mat4.create();
    for (const bone of this._runtimeModel.bones)
    {
      // Granny composite: ScaleShear first, then Orientation (see _composePose).
      mat4.fromMat3(bone.localTransform, bone.restScaleShear);
      mat4.multiply(bone.localTransform, mat4.fromQuat(rotationMatrix, bone.restOrientation), bone.localTransform);
      bone.localTransform[12] = bone.restPosition[0];
      bone.localTransform[13] = bone.restPosition[1];
      bone.localTransform[14] = bone.restPosition[2];
      if (bone.parentIndex >= 0 && this._runtimeModel.bones[bone.parentIndex])
      {
        mat4.multiply(bone.worldTransform, this._runtimeModel.bones[bone.parentIndex].worldTransform, bone.localTransform);
      }
      else
      {
        mat4.copy(bone.worldTransform, bone.localTransform);
      }
      if (!mat4.invert(bone.inverseRestTransform, bone.worldTransform))
      {
        mat4.identity(bone.inverseRestTransform);
      }
    }
  }

  /**
   * Restores every runtime bone to its authored rest pose.
   *
   * Copies each bone's rest position, orientation and scale/shear into its live values.
   */
  _resetPose()
  {
    for (const bone of this._runtimeModel.bones)
    {
      vec3.copy(bone.position, bone.restPosition);
      quat.copy(bone.orientation, bone.restOrientation);
      mat3.copy(bone.scaleShear, bone.restScaleShear);
    }
  }

  /**
   * Decodes one morph track's curve once, for Tr2GrannyAnimationLayer._RegisterMorphTracks: a CMF animation curve
   * through the cmf curve decoder, a Granny value curve through the Granny one (null when it does not decode).
   *
   * @param {object} curve A CMF AnimationCurve or a Granny vector track's value curve.
   * @param {boolean} cmf Whether the curve is a CMF one.
   * @returns {?object} The decoded curve.
   */
  _decodeMorphCurve(curve, cmf)
  {
    let decoded = this._morphCurveCache.get(curve);
    if (decoded === undefined)
    {
      decoded = cmf ? CjsCmfFormat.decodeAnimationCurve(curve) : CjsGrannyCurves.decodeGrannyCurve(curve, 1);
      this._morphCurveCache.set(curve, decoded);
    }
    return decoded;
  }

  /**
   * Carbon: cmf::AnimationPlayer::SampleAtLocalTime (mesh/src/cmf/animation.cpp:750-767)
   *
   * Writes the clip's position, rotation and scale curves at a local time into the pose, by bone index. Only the
   * curves the clip has are written; every other bone and channel keeps the pose's value.
   *
   * @adapted our layers' requests stand in for cmf::AnimationPlayer and hold no decoded curves, so the owner
   *   samples for them: CMF channels through the cmf curve sampler, a CMF scale onto the scale/shear diagonal;
   *   gr2 tracks of the model's track group (else every group) through the Granny curve sampler. A gr2 orientation
   *   is renormalized because Granny's spline curves sample off unit length (measured on build 3720952: up to
   *   2.0e-2 on the T3 destroyer clips, 4.8e-3 on airh1, 1.6e-5 on character clips), and the CMF a gr2 converts to
   *   carries unit keys.
   *   A gr2 curve is decoded and compiled once per resource and shared by its players, where Carbon's Granny
   *   evaluates the packed curve per sample: a constant curve copies its stored float32 value (a constant
   *   orientation stored already normalized), and a keyed curve resumes its knot search from the player's last
   *   knot. The pose written is the same as sampling each curve afresh.
   * @param {Array<object>} pose The pose written into.
   * @param {object} animation A decoded CMF or gr2 animation.
   * @param {number} localTime Seconds into the clip.
   * @returns {void}
   */
  _sampleAtLocalTime(pose, animation, localTime)
  {
    if (this._runtimeModel.cmf)
    {
      const channels = this._getCmfChannels(animation);
      for (let index = 0; index < channels.length; index++)
      {
        const curves = channels[index];
        const bone = pose[curves.boneIndex];
        if (curves.position) CjsCmfFormat.sampleAnimationCurve(bone.position, curves.position, localTime);
        if (curves.orientation) CjsCmfFormat.sampleQuaternionCurve(bone.orientation, curves.orientation, localTime);
        if (curves.scaleShear)
        {
          CjsCmfFormat.sampleAnimationCurve(cmfScale, curves.scaleShear, localTime);
          mat3.set(bone.scaleShear, cmfScale[0], 0, 0, 0, cmfScale[1], 0, 0, 0, cmfScale[2]);
        }
      }
      return;
    }

    const duration = this._getAnimationDuration(animation);
    const channels = this._getGrannyChannels(animation);
    for (let index = 0; index < channels.length; index++)
    {
      const curves = channels[index];
      const bone = pose[curves.boneIndex];
      if (curves.position) CjsGrannyCurves.sampleCompiledCurve(bone.position, curves.position, localTime, duration, curves.cursors, 0);
      if (curves.orientation)
      {
        CjsGrannyCurves.sampleCompiledCurve(bone.orientation, curves.orientation, localTime, duration, curves.cursors, 1);
        if (curves.orientation.constant === null) quat.normalize(bone.orientation, bone.orientation);
      }
      if (curves.scaleShear) CjsGrannyCurves.sampleCompiledCurve(bone.scaleShear, curves.scaleShear, localTime, duration, curves.cursors, 2);
    }
  }

  /**
   * Resolves a gr2 animation's transform tracks to the rig once: one record per track of the model's track group
   * (else of every group), in track order, `{ boneIndex, position, orientation, scaleShear, cursors }` with each
   * compiled curve (`CjsGrannyCurves.compileTrack`, shared by the resource's players) or null, and this player's
   * three knot cursors; a track naming no bone is left out. Cached per clip until the rig is rebuilt, as Carbon's player
   * resolves its curves to bone indices when it is made (mesh/src/cmf/animation.cpp:545-583).
   *
   * Ours: the tracks compile with their resource's curve tolerance (_GetCurveTolerance), and whether every curve the
   * clip writes is constant is kept in _stillClips.
   *
   * @param {object} animation A decoded gr2 animation.
   * @returns {Array<object>} The clip's bone channels.
   */
  _getGrannyChannels(animation)
  {
    let channels = this._curveCache.get(animation);
    if (!channels)
    {
      channels = []; // alloc: once per clip and rig.
      const tolerance = this._GetCurveTolerance(animation);
      let still = true;
      const trackGroups = CjsGrannyCurves.getTrackGroups(animation);
      const modelName = getName(this._runtimeModel.model);
      const matching = trackGroups.some(group => getName(group) === modelName);
      for (const group of trackGroups)
      {
        if (matching && getName(group) !== modelName) continue;
        for (const track of this._getArray(group, "transformTracks", "TransformTracks"))
        {
          const boneIndex = this._runtimeModel.boneByName.get(getName(track));
          if (boneIndex === undefined) continue;

          const curves = this._decodeTrack(track, tolerance);
          still = still && isConstantCurve(curves.position) && isConstantCurve(curves.orientation) && isConstantCurve(curves.scaleShear);
          channels.push({ boneIndex, position: curves.position, orientation: curves.orientation, scaleShear: curves.scaleShear, cursors: new Int32Array(3) });
        }
      }
      this._curveCache.set(animation, channels);
      this._stillClips.set(animation, still);
    }
    return channels;
  }

  /**
   * Decodes and caches a CMF animation's bone curves: one record per animated bone,
   * `{ boneIndex, position?, orientation?, scaleShear? }`, in first-channel order.
   *
   * @param {object} animation The CMF animation.
   * @returns {Array<object>} The per-bone curve records, cached per animation.
   */
  _getCmfChannels(animation)
  {
    let channels = this._curveCache.get(animation);
    if (!channels)
    {
      const byBone = new Map();
      for (const channel of animation.channels)
      {
        const slot = CMF_CHANNEL_SLOTS[channel.targetType];
        const boneIndex = this._runtimeModel.boneByName.get(channel.target);
        if (!slot || boneIndex === undefined)
        {
          continue;
        }
        if (!byBone.has(boneIndex)) byBone.set(boneIndex, { boneIndex });
        byBone.get(boneIndex)[slot] = CjsCmfFormat.decodeAnimationCurve(animation.curves[channel.curveIndex]);
      }
      channels = Array.from(byBone.values());
      this._curveCache.set(animation, channels);
    }
    return channels;
  }

}

