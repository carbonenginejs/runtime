import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
import { IShaderConfigurer } from "../../../shader/IShaderConfigurer.js";
import { ITr2DebugRenderable } from "../../../../blue/interfaces/ITr2DebugRenderable.js";
import { ITr2DebugRenderer2 } from "../../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../../blue/interfaces/Tr2DebugObjectReference.js";
// Source: trinity/trinity/Eve/Turret/EveTurretSet.h
// Source: trinity/trinity/Eve/Turret/EveTurretSet.cpp

// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { IEveShadowCaster } from "../../IEveShadowCaster.js";
import { type } from "#schema";
import { BeClasses, getRegisteredConstructor } from "#exposure/registry";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { INotify } from "#exposure/interfaces/INotify";
import { ITr2ControllerOwner } from "../../../controllers/ITr2ControllerOwner.js";
import { EveChildInstanceContainer } from "../../child/EveChildInstanceContainer.js";
import { Tr2Lod } from "../../EveLODHelper.js";
import { EveEntity } from "../../EveEntity.js";
import { EveComponentType } from "../../EntityComponents.js";
import { IEveSpaceObject2ParentData } from "../../spaceObject/IEveSpaceObject2ParentData.js";
import { EveChildUpdateParams } from "../../EveChildUpdateParams.js";
import { EveTurretFiringFX } from "./EveTurretFiringFX.js";
import { EveTurretSetAnimationRequest } from "./EveTurretSetAnimationRequest.js";
import { EveTurretSetSingleTurretData } from "./EveTurretSetSingleTurretData.js";
import { EveTurretAiming } from "./EveTurretAiming.js";
import { EVE_TURRET_RANDOM_DELAY_MAX, EveTurretTarget } from "./EveTurretTarget.js";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { TriBatchType, TriStorageFlags } from "#consts/graphics";
import { Tr2RenderReason } from "../../../generated/trinityCore/enums.js";
import { Tr2PerObjectData } from "../../../core/rawData/perObjectData/Tr2PerObjectData.js";
import { Tr2RenderBatch } from "../../../core/batch/TriRenderBatch/index.js";
import { Tr2RingBuffer, Tr2RingBufferOffsets } from "../../../core/device/Tr2RingBuffer/index.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../../core/context/Tr2RenderContext.js";
import { Tr2DeviceResource } from "../../../core/device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../../../core/device/deviceResourceState.js";
import { Tr2QuadRenderer } from "../../../core/Tr2QuadRenderer/index.js";
import { Tr2SuballocatedBufferAllocation } from "../../../core/device/Tr2SuballocatedBuffer/index.js";
import { SharedGeometryBuffer, CreateLodAllocations } from "../../../core/mesh/TriGeometryResAllocations.js";
import { Tr2EffectStateManager } from "../../../shader/Tr2EffectStateManager.js";
import { CarbonVertexElements } from "../../../core/vertex/vertexUsage.js";
import { Tr2VertexUsageCode } from "../../../core/vertex/usageCode.js";
import { TriGeometryRes } from "#trinity/resources/geometry/TriGeometryRes";
import { Tr2GrannyAnimation } from "../../../core/animation/Tr2GrannyAnimation.js";
import { Tr2Vector4Parameter } from "../../../shader/parameter/Tr2Vector4Parameter.js";
import { ITr2Renderable } from "../../../core/ITr2Renderable.js";
import { IsMatch, blue, EnumRegistrationType, BlueClasses } from "#blue";
import { TriGeometryResSkeletonData } from "#trinity/resources/geometry/TriGeometryResSkeletonData";
import { trinity } from "../../../CjsTrinity.js";
import { IBlueAsyncResNotifyTarget } from "../../../../blue/interfaces/IBlueAsyncResNotifyTarget.js";

/** Carbon BoundingSphereTransform (Utilities/BoundingSphere.cpp:70-81):
 * center = TransformCoord(center, tf); radius *= max of the basis row lengths
 * (|GetX/Y/Z| = gl flat [0..2]/[4..6]/[8..10]). Single-matrix application -
 * NO composition, NO operand swap. Mutates the packed (x, y, z, radius)
 * sphere in place. */
function BoundingSphereTransform(transform, sphere)
{
  vec3.transformMat4(sphere, sphere, transform);
  sphere[3] *= Math.max(
    Math.sqrt(transform[0] * transform[0] + transform[1] * transform[1] + transform[2] * transform[2]),
    Math.sqrt(transform[4] * transform[4] + transform[5] * transform[5] + transform[6] * transform[6]),
    Math.sqrt(transform[8] * transform[8] + transform[9] * transform[9] + transform[10] * transform[10])
  );
  return sphere;
}

// RenderDebugInfo scratch (debug drawing is single-threaded).
const DEBUG_CENTER = vec3.create();

/** Owns a hull's instanced turrets and drives their aiming, animation, firing, visibility, batches, shadows, and per-object data. */
@be.define({
  name: "EveTurretSet",
  // EveTurretSet.h:100-110: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, INotify, IBlueAsyncResNotifyTarget, Tr2DeviceResource, ITr2Renderable, IShaderConfigurer, ITr2ControllerOwner, EveEntity, ITr2DebugRenderable, IEveShadowCaster ],
  // EveTurretSet_Blue.cpp:50-217, in Carbon's order.
  interfaces: [ EveEntity, IInitialize, EveEntity, INotify, ITr2Renderable ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE ],
    [ be.ATTR, "displayEffects", be.READWRITE ],
    [ be.ATTR, "isOnline", be.READWRITE ],
    [ be.ATTR, "visibleCount", be.READ ],
    [ be.ATTR, "estimatedPixelDiameter", be.READ ],
    [ be.ATTR, "lodLevel", be.READ ],
    [ be.ATTR, "trackingInfluence", be.READ ],
    [ be.ATTR, "maxTrackingTime", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "updatePitchPose", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "state", be.READ | be.PERSIST ],
    [ be.ATTR, "boundingSphere", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bottomClipHeight", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "useDynamicBounds", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "locatorName", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "slotNumber", be.READWRITE ],
    [ be.ATTR, "swarmID", be.READWRITE ],
    [ be.PROP, "targetObject" ],
    [ be.ATTR, "target", be.READ ],
    [ be.ATTR, "turretEffect", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "geometryResource", be.READ ],
    [ be.ATTR, "geometryResPath", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "useRandomFiringDelay", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "randomFiringDelay", be.READ ],
    [ be.ATTR, "maxCyclingFirePos", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "cyclingFireGroupCount", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "currentCyclingFiresPos", be.READ ],
    [ be.ATTR, "sysBoneHeight", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sysBonePitchFactor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sysBonePitchOffset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sysBonePitchMin", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sysBonePitchMax", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sysBonePitch01Factor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sysBonePitch01Offset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sysBonePitch02Factor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sysBonePitch02Offset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sysBonePitch03Factor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sysBonePitch03Offset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "firingEffect", be.HIDDEN, "_firingEffect" ],
    [ be.PROP, "firingEffect" ],
    [ be.ATTR, "firingEffectResPath", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "useLowLodFiringTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lowLodFiringEffectScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lowLodFiringEffectRotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lowLodFiringEffectTranslation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "laserMissBehaviour", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "projectileMissBehaviour", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "impactSize", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "impactBehaviour", be.READWRITE | be.NOTIFY | be.PERSIST | be.ENUM, "trinity.ImpactBehaviour" ],
    [ be.ATTR, "chooseRandomLocator", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "randomizeExplosionRotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "ambientEffect", be.PERSISTONLY, "_ambientEffect" ],
    [ be.PROP, "ambientEffect" ],
    [ be.ATTR, "generatedDistributedAmbientEffect", be.READ ],
    [ be.ATTR, "ambientEffectEditingMode", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "turretMovementObserver", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "playMovementSound", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "idleToTargetingMovementAudioEvent", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "targetingToIdleMovementAudioEvent", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "RebuildBoundingSphere", be.WRAP ],
    [ be.METHOD, "FreezeHighDetailLOD", be.WRAP ],
    [ be.METHOD, "EnterStateDeactive", be.WRAP ],
    [ be.METHOD, "EnterStateIdle", be.WRAP ],
    [ be.METHOD, "EnterStateTargeting", be.WRAP ],
    [ be.METHOD, "EnterStateFiring", be.WRAP ],
    [ be.METHOD, "EnterStateReloading", be.WRAP ],
    [ be.METHOD, "ForceStateDeactive", be.WRAP ],
    [ be.METHOD, "ForceStateTargeting", be.WRAP ],
    [ be.METHOD, "SetShotMissed", be.WRAP ],
    [ be.METHOD, "GetLastShotTime", be.WRAP ],
    [ be.METHOD, "GetShotTimeVariance", be.WRAP ],
    [ be.METHOD, "MissQueueSize", be.WRAP ],
    [ be.METHOD, "GetFiringBoneWorldTransform", be.WRAP ],
    [ be.METHOD, "SetControllerVariable", be.WRAP ],
    [ be.METHOD, "HandleControllerEvent", be.WRAP ],
    [ be.METHOD, "StartControllers", be.WRAP ]
  ]
})
export class EveTurretSet extends IInitialize
{
  // Inherited from EveEntity (EveEntity.h:58-61)

  /** m_registry (EveComponentRegistry*) - runtime-only. */
  registry = null;

  /** m_componentIndexLookup (std::vector<std::pair<uint32_t, uint32_t>>) - runtime-only. */
  _componentIndexLookup = new Map();

  /** m_indexInRegistry (size_t) - runtime-only. */
  indexInRegistry = -1;

  /**
   * m_impactBehaviour (ImpactBehaviour::Type - enum ImpactBehaviour) [READWRITE, NOTIFY, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/Turret/EveTurretSet_Blue.cpp:116); chooser ImpactBehaviourChooser (trinity/trinity/Eve/Turret/EveTurretSet_Blue.cpp:34).
   */
  @type.int32
  @type.enum("trinity.ImpactBehaviour")
  impactBehaviour = 0;

  /** Hidden native backing member; not persisted (EveTurretSet_Blue.cpp:103).
   * Carbon: EveTurretSet::m_firingEffect (trinity/trinity/Eve/Turret/EveTurretSet.h:439); MAP_ATTRIBUTE (trinity/trinity/Eve/Turret/EveTurretSet_Blue.cpp:103).
   */

  /** Carbon: m_firingEffect (trinity/trinity/Eve/Turret/EveTurretSet.h:439).
   */
  @type.object.ref("EveTurretFiringFX")
  _firingEffect = null;

  /**
   * Carbon MAP_PROPERTY "firingEffect" over GetFiringEffect/SetFiringEffect
   * (EveTurretSet_Blue.cpp:104): the setter transfers registration and binds
   * the muzzle joints.
   *
   * @implemented
   * @returns {EveTurretFiringFX|null} The firing effect.
   */
  @type.rootRef("EveTurretFiringFX")
  get firingEffect()
  {
    return this.GetFiringEffect();
  }

  /**
   * Transfers registration and binds the replacement's authored muzzle joints.
   *
   * @implemented
   * @param {EveTurretFiringFX|null} value The new firing effect.
   */
  set firingEffect(value)
  {
    this.SetFiringEffect(value);
  }

  /** Persisted ambient backing member (EveTurretSet_Blue.cpp:121).
   * Carbon: EveTurretSet::m_ambientEffect (trinity/trinity/Eve/Turret/EveTurretSet.h:451); MAP_ATTRIBUTE (trinity/trinity/Eve/Turret/EveTurretSet_Blue.cpp:121).
   */

  /** Carbon: m_ambientEffect (trinity/trinity/Eve/Turret/EveTurretSet.h:451).
   */
  @type.object.ref("EveSpaceObjectChild")
  _ambientEffect = null;

  /**
   * Carbon MAP_PROPERTY "ambientEffect" over GetAmbientEffect/SetAmbientEffect
   * (EveTurretSet_Blue.cpp:122): the setter rebuilds the distributed instances.
   *
   * @implemented
   * @returns {EveSpaceObjectChild|null} The ambient effect.
   */
  @type.rootRef("EveSpaceObjectChild")
  get ambientEffect()
  {
    return this.GetAmbientEffect();
  }

  /**
   * Replaces ambient content through its native owner method.
   *
   * @implemented
   * @param {EveSpaceObjectChild|null} value The new ambient effect.
   */
  set ambientEffect(value)
  {
    this.SetAmbientEffect(value);
  }

  /**
   * Carbon MAP_PROPERTY "targetObject" over GetTargetObject/SetTargetObject
   * (EveTurretSet_Blue.cpp:78); validation stays with EveTurretTarget.
   *
   * @implemented
   * @returns {ITriTargetable|null} The target object.
   */
  @type.rootRef("ITriTargetable")
  get targetObject()
  {
    return this.GetTargetObject();
  }

  /**
   * Offers the replacement to the existing target admission contract.
   *
   * @implemented
   * @param {ITriTargetable|null} value The new target object.
   */
  set targetObject(value)
  {
    this.SetTargetObject(value);
  }

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_firingEffectResPath (std::string) [READWRITE, PERSIST] */
  @type.path("object")
  firingEffectResPath = "";

  /** m_chooseRandomLocator (bool) [READWRITE, PERSIST] */
  @type.boolean
  chooseRandomLocator = true;

  /** m_boundingSphere (Vector4) [READWRITE, PERSIST] */
  @type.vec4
  boundingSphere = vec4.create();

  /** m_randomizeExplosionRotation (bool) [READWRITE, PERSIST] */
  @type.boolean
  randomizeExplosionRotation = true;

  /** m_lodLevel (LOD - enum LOD) [READ] */
  @type.int32
  @type.enum("trinity.EveTurretSet.LOD")
  lodLevel = 0;

  /** m_currentCyclingFiresPos (uint32_t) [READ] */
  @type.uint32
  currentCyclingFiresPos = 0;

  /** m_useRandomFiringDelay (bool) [READWRITE, PERSIST] */
  @type.boolean
  useRandomFiringDelay = true;

  /** m_bottomClipHeight (float) [READWRITE, PERSIST] */
  @type.float32
  bottomClipHeight = 0;

  /**
   * m_geometryResource (TriGeometryResPtr) [READ]
   * Carbon: MAP_ATTRIBUTE (trinity/trinity/Eve/Turret/EveTurretSet_Blue.cpp:82).
   */
  @type.resource("TriGeometryRes")
  geometryResource = null;

  /** m_maxTrackingTime (float) [READWRITE, PERSIST] */
  @type.float32
  maxTrackingTime = 1;

  /** m_visibleCount (unsigned int) [READ] */
  @type.uint32
  visibleCount = 0;

  /** m_trackingInfluence (float) [READ] */
  @type.float32
  trackingInfluence = 0;

  /** m_swarmID (unsigned int) [READWRITE] */
  @type.uint32
  swarmID = 0;

  /** m_maxCyclingFirePos (uint32_t) [READWRITE, PERSIST] */
  @type.uint32
  maxCyclingFirePos = 1;

  /** m_playMovementSound (bool) [READWRITE, PERSIST] */
  @type.boolean
  playMovementSound = true;

  /** m_isOnline (bool) [READWRITE] */
  @type.boolean
  isOnline = true;

  /** m_target (EveTurretTargetPtr) [READ] */
  @type.object.ref("EveTurretTarget")
  target = new EveTurretTarget();

  /** m_locatorName (std::string) [READWRITE, PERSIST] */
  @type.string
  locatorName = "";

  /** m_sysBonePitchFactor (float) [READWRITE, PERSIST] */
  @type.float32
  sysBonePitchFactor = 1;

  /** m_sysBonePitchMax (float) [READWRITE, PERSIST] */
  @type.float32
  sysBonePitchMax = 90;

  /** m_sysBonePitchMin (float) [READWRITE, PERSIST] */
  @type.float32
  sysBonePitchMin = 0;

  /** m_sysBonePitchOffset (float) [READWRITE, PERSIST] */
  @type.float32
  sysBonePitchOffset = 0;

  /** m_sysBonePitch01Factor (float) [READWRITE, PERSIST] */
  @type.float32
  sysBonePitch01Factor = 1;

  /** m_sysBonePitch01Offset (float) [READWRITE, PERSIST] */
  @type.float32
  sysBonePitch01Offset = 0;

  /** m_sysBonePitch02Factor (float) [READWRITE, PERSIST] */
  @type.float32
  sysBonePitch02Factor = 1;

  /** m_sysBonePitch02Offset (float) [READWRITE, PERSIST] */
  @type.float32
  sysBonePitch02Offset = 0;

  /** m_sysBonePitch03Factor (float) [READWRITE, PERSIST] */
  @type.float32
  sysBonePitch03Factor = 1;

  /** m_sysBonePitch03Offset (float) [READWRITE, PERSIST] */
  @type.float32
  sysBonePitch03Offset = 0;

  /** m_updatePitchPose (bool) [READWRITE, PERSIST] */
  @type.boolean
  updatePitchPose = false;

  /** m_geomResPath (std::string) [READWRITE, NOTIFY, PERSIST] */


  @type.path("TriGeometryRes")
  geometryResPath = "";

  /** m_impactSize (float) [READWRITE, PERSIST] */
  @type.float32
  impactSize = 0;

  /** m_state (State - enum State) [READ, PERSIST] */
  @type.int32
  @type.enum("trinity.EveTurretSet.State")
  state = 2;

  /** m_sysBoneHeight (float) [READWRITE, PERSIST] */
  @type.float32
  sysBoneHeight = 1;

  /** m_randomFiringDelay (float) [READ] */
  @type.float32
  randomFiringDelay = 0;

  /** m_turretEffect (Tr2EffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2Effect")
  turretEffect = null;

  /** m_idleToTargetingMovementAudioEvent (std::wstring) [READWRITE, PERSIST] */
  @type.wstring
  idleToTargetingMovementAudioEvent = "";

  /** m_targetingToIdleMovementAudioEvent (std::wstring) [READWRITE, PERSIST] */
  @type.wstring
  targetingToIdleMovementAudioEvent = "";

  /** m_generatedDistributedAmbientEffect (EveChildInstanceContainerPtr) [READ] */
  @type.object.ref("EveChildInstanceContainer")
  generatedDistributedAmbientEffect = null;

  /** m_cyclingFireGroupCount (uint32_t) [READWRITE, PERSIST] */
  @type.uint32
  cyclingFireGroupCount = 1;

  /** m_turretMovementObserver (TriObserverLocalPtr) [READWRITE, PERSIST] */
  @type.object.ref("TriObserverLocal")
  turretMovementObserver = null;

  /** m_slotNumber (int) [READWRITE] */
  @type.int32
  slotNumber = -1;

  /** m_ambientEffectEditingMode (bool) [READWRITE, NOTIFY] */
  @type.boolean
  ambientEffectEditingMode = false;

  /** m_displayEffects (bool) [READWRITE] */
  @type.boolean
  displayEffects = true;

  /** m_display (bool) [READWRITE] */
  @type.boolean
  display = true;

  /** m_useDynamicBounds (bool) [READWRITE, PERSIST, NOTIFY] */


  @type.boolean
  useDynamicBounds = false;

  /** m_estimatedPixelDiameter (float) [READ] */
  @type.float32
  estimatedPixelDiameter = -1;

  /** m_lowLodFiringEffectScale (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  lowLodFiringEffectScale = vec3.fromValues(1, 1, 1);

  /** m_lowLodFiringEffectTranslation (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  lowLodFiringEffectTranslation = vec3.create();

  /** m_lowLodFiringEffectRotation (Quaternion) [READWRITE, PERSIST] */
  @type.quat
  lowLodFiringEffectRotation = quat.create();

  /** m_useLowLodFiringTransform (bool) [READWRITE, PERSIST] */
  @type.boolean
  useLowLodFiringTransform = false;

  /** m_laserMissBehaviour (bool) [READWRITE, PERSIST] */
  @type.boolean
  laserMissBehaviour = false;

  /** m_projectileMissBehaviour (bool) [READWRITE, PERSIST] */
  @type.boolean
  projectileMissBehaviour = false;

  /** Values the OnModified chain compares against; null until first snapshot. */
  _turrets = [];

  /** Explicit destruction prevents later update-time reacquisition. */
  _destroyed = false;

  /**
   * m_shipTransformPrev - last frame's parent transform, for motion vectors.
   *
   * @carbon
   */
  _shipTransformPrev = mat4.create();

  /**
   * m_parentData - the hull values an attachment renders with, refreshed by the
   * parent through IEveSpaceObject2::GetParentData.
   *
   * @carbon
   */
  _parentData = new IEveSpaceObject2ParentData();

  /**
   * m_skeletonBoneIndices - the shader's bone mapping, shared by every turret
   * of the set, resolved from the resource mesh binding during initialization.
   *
   * @carbon
   */
  _skeletonBoneIndices = [];

  /**
   * m_animationQueue: buffered AnimationRequest records, which omit delay (cpp:2483-2490).
   * @type {Array<EveTurretSetAnimationRequest>}
   * @carbon
   */
  _animationQueue = [];

  /** JS delta-driven equivalent of the renderer animation clock. */
  _animationTime = 0;

  /** Native sequencer control timing; the existing updater remains the sampler. */
  _animationControls = new WeakMap();

  /** @carbon */
  _skeleton = null;
  /** @carbon */
  _systemBoneID = new Uint32Array(EveTurretAiming.SystemBones.SYSBONE_MAX).fill(0xffffffff);
  /** @carbon */
  _turretVertexDecl = [];
  /** @carbon */
  _turretVertexDeclElementCount = 0;
  /** @carbon */
  _boneBounds = [];

  /**
   * Native device declaration and shared instance-ID allocation.
   *
   * @carbon
   */
  _vertexDeclHandle = Tr2EffectStateManager.Unknown;
  /** @carbon */
  _instanceBuffer = new Tr2SuballocatedBufferAllocation();
  /** @carbon */
  _parentShLighting = null;

  /** Native bounded instance IDs, reused for each allocation. */
  static _instanceIds = Float32Array.from({ length: 24 }, (_, index) => index);

  /**
   * Native per-consumer cursor into the shared Float4x3 ring.
   *
   * @carbon
   */
  _boneOffsets = new Tr2RingBufferOffsets();

  /** The bone palette packed for the ring, `count` rows, remade only when the count changes. */
  _boneTransforms = null;

  /** Default bones per turret when no skeleton mapping is present (cpp:2334). */
  static DEFAULT_BONES_PER_TURRET = 3;

  /** Tr2ShLightingManager::PACKED_COEFFICIENT_COUNT. */
  static SH_COEFFICIENT_COUNT = 7;

  /** Carbon's placeholder pose for a visible-but-invalid turret (cpp:2335-2336). */
  static _invalidTranslation = vec4.fromValues(0, 0, 0, 1);

  static _invalidRotation = quat.create();

  static _zero4 = vec4.create();

  /** @carbon */
  _activeTurret = EveTurretSet.INVALID_INDEX;

  /**
   * Native editing-mode offset; identity for distributed instances.
   *
   * @carbon
   */
  _ambientOffsetMatrix = mat4.create();

  /**
   * Scratch for Carbon's local ambient-effect `params` in UpdateSyncronous (EveTurretSet.cpp:1271), reset
   * each pass to _freshParams. Per instance, as Carbon's local is per call.
   * @type {EveChildUpdateParams}
   */
  _syncParams = new EveChildUpdateParams();

  /**
   * Scratch for Carbon's local ambient-effect `params` in UpdateAsyncronous (EveTurretSet.cpp:1499), reset
   * each pass to _freshParams.
   * @type {EveChildUpdateParams}
   */
  _asyncParams = new EveChildUpdateParams();

  /** @carbon */
  _trackingInfluenceDelta = 0;

  /** @carbon */
  _delayToFadeOutTracking = 0;

  /** @carbon */
  _delayToFadeInTracking = 0;

  /** @carbon */
  _recheckTimeLeft = -1;

  /**
   * Native first-firing fallback state (EveTurretSet.cpp:90,1481).
   *
   * @carbon
   */
  _firingEffectMuzzlePosSet = false;

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; EveTurretSet.h:100-110).
  // Secondary-base methods are declared explicitly. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:27-63).

  /** Tr2DeviceResource: when set, the idle sweep skips this resource; only shared Trinity infrastructure sets it. */
  _neverPurge = false;

  /** Tr2DeviceResource: `NONE` or `PREPARED` (`Tr2DeviceResourceState`). */
  _state = Tr2DeviceResourceState.NONE;

  /** Tr2DeviceResource: the whole second of Blue frame time of the last use; an integer, so reads never box. */
  _stamp = 0;

  /** Tr2DeviceResource: moves on whenever this resource's registration stops being valid, so the old entry is dropped. */
  _generation = 0;

  /** Tr2DeviceResource: the generation of its entry in the registry, so it is registered once per generation. */
  _registeredGeneration = -1;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) before which a failed prepare is not tried again. */
  _retryAt = 0;


  /**
   * Allocates float IDs0..23 (EveTurretSet.cpp:296-313). JS explicitly frees
   * the previous allocation before replacing the native value-owned handle.
   *
   * @adapted the shared buffer answers a new allocation where Carbon's fills m_instanceBuffer in place, so it is
   *   assigned only when the allocation succeeds. Added: a valid previous allocation is freed first, through its own
   *   parent; Carbon allocates over it without freeing it.
   * @carbon
   */
  InitializeInstanceBuffer()
  {
    if (this._instanceBuffer.IsValid()) this._instanceBuffer._parent.Free(this._instanceBuffer);
    const context = Tr2RenderContext_GetMainThreadRenderContext();
    const allocation = SharedGeometryBuffer(context).Allocate(4, EveTurretSet.MAX_TURRETS_PER_SET, EveTurretSet._instanceIds, context);
    if (allocation) this._instanceBuffer = allocation;
  }

  /**
   * Carbon ReleaseResources (cpp:1092-1096): the declaration and owned
   * instance range.
   *
   * @adapted the allocation's own parent stands in for g_sharedBuffer, since
   *   the shared buffer here is per render context (TriGeometryResAllocations).
   * @carbon
   * @param {number} _storage The storage to release; unused.
   */
  ReleaseResources(_storage)
  {
    this._vertexDeclHandle = Tr2EffectStateManager.Unknown;
    if (this._instanceBuffer.IsValid()) this._instanceBuffer._parent.Free(this._instanceBuffer);
  }

  /**
   * Native declaration and instance preparation (cpp:1103-1120).
   *
   * Carbon's constructor registers with the device and prepares (cpp:122). Here
   * the set registers and prepares on its first use (IsGood at its use site), so a
   * build that fails or is never drawn holds no device objects.
   *
   * @implemented
   * @carbon
   * @returns {boolean} False when the vertex declaration cannot be made; otherwise true.
   */
  _OnPrepareResources()
  {
    if (this._turretVertexDeclElementCount && this._vertexDeclHandle === Tr2EffectStateManager.Unknown)
    {
      this._vertexDeclHandle = Tr2EffectStateManager.getVertexDeclarationHandle(this._turretVertexDecl);
      if (this._vertexDeclHandle === Tr2EffectStateManager.Unknown) return false;
    }
    this.InitializeInstanceBuffer();
    return true;
  }

  /**
   * Rebuilds mesh-zero bounds only when geometry has meshes (cpp:3197-3203).
   *
   * @adapted returns whether the existing resource output operation succeeded.
   * @returns {boolean} False without geometry meshes or when the resource gives no sphere; otherwise true.
   */
  RebuildBoundingSphere()
  {
    const resource = this.geometryResource;
    if (!resource || !resource.GetMeshCount()) return false;
    resource.RecalculateBoundingSphere();
    return resource.GetBoundingSphere(0, this.boundingSphere) !== false;
  }

  /**
   * Returns the native turret state.
   *
   * @implemented
   * @carbon
   * @returns {number} A State value.
   */
  GetState()
  {
    return this.state;
  }

  /**
   * Returns the authored mount prefix.
   *
   * @implemented
   * @carbon
   * @returns {string} The locator name prefix.
   */
  GetLocatorName()
  {
    return this.locatorName;
  }

  /**
   * Returns the application-assigned mount slot.
   *
   * @implemented
   * @carbon
   * @returns {number} The slot number.
   */
  GetSlotNumber()
  {
    return this.slotNumber;
  }

  /**
   * Returns the transform group index.
   *
   * @implemented
   * @carbon
   * @returns {number} The swarm id.
   */
  GetSwarmID()
  {
    return this.swarmID;
  }

  /**
   * Returns the current firing effect.
   *
   * @implemented
   * @carbon
   * @returns {EveTurretFiringFX|null} The firing effect.
   */
  GetFiringEffect()
  {
    return this._firingEffect;
  }

  /**
   * Returns the authored ambient effect.
   *
   * @implemented
   * @carbon
   * @returns {EveSpaceObjectChild|null} The ambient effect.
   */
  GetAmbientEffect()
  {
    return this._ambientEffect;
  }

  /**
   * Forces deactive tracking/playback without changing ambient variables
   * (EveTurretSet.cpp:3118-3134). The existing JS sampler owns animation controls;
   * renderer-clock/rebase parity remains a separate required-update gate.
   *
   * @implemented
   */
  ForceStateDeactive()
  {
    this.trackingInfluence = 0;
    this._delayToFadeOutTracking = 0;
    this._activeTurret = EveTurretSet.INVALID_INDEX;
    this.target.StopFireAtLocator();
    if (this.firingEffect) this.firingEffect.StopFiring();
    this.state = EveTurretSet.State.STATE_DEACTIVE;
    this.ForceIdleAnimation();
  }

  /**
   * Forces the selected mount into targeting without changing ambient variables
   * (cpp:3141-3155). Animation control storage remains the existing JS adaptation.
   *
   * @implemented
   */
  ForceStateTargeting()
  {
    this.trackingInfluence = this.maxTrackingTime;
    this._trackingInfluenceDelta = 0;
    this._activeTurret = this.GetClosestTurret();
    this.state = EveTurretSet.State.STATE_TARGETING;
    this.PlayAnimation(this._activeTurret, "", "Active", 0);
  }

  /**
   * Disables LOD selection and reloads high-detail geometry (cpp:3212).
   *
   * @implemented
   */
  FreezeHighDetailLOD()
  {
    this.lodLevel = EveTurretSet.LOD.LOD_DISABLED;
    this.InitializeGeometryResource();
  }

  /**
   * Forwards shader options to material and selected ambient content (cpp:3739-3750).
   *
   * @implemented
   * @carbon
   * @param {string} name The shader option name.
   * @param {string} value The shader option value.
   */
  SetShaderOption(name, value)
  {
    if (this.turretEffect) this.turretEffect.SetOption(name, value);
    const ambient = this.GetAmbientEffectOrGeneratedEffect();
    if (ambient) ambient.SetShaderOption(name, value);
  }

  /**
   * Returns the turret effect Carbon exposes to SOF material setup.
   *
   * @implemented
   * @carbon
   * @returns {Tr2Effect|null} The turret effect.
   */
  GetShader()
  {
    return this.turretEffect;
  }

  /**
   * The shared sysbone aiming math, synced from this set's flat tuning
   * fields. Carbon embeds EveTurretAiming by value (EveTurretSet.h:423) and
   * re-exposes its members as these flat Blue attributes; pose-owning
   * consumers of the UpdateTrackingPose seam use THIS object so both hosts
   * run identical math.
   *
   * @adapted Carbon's by-value embed becomes an accessor because the pose pipeline (the aiming consumer) lives behind the animation seam.
   * @returns {EveTurretAiming} The shared aiming object, updated from this set's fields.
   */
  GetAiming()
  {
    const aiming = this._aiming;
    aiming.sysBoneHeight = this.sysBoneHeight;
    aiming.sysBonePitchOffset = this.sysBonePitchOffset;
    aiming.sysBonePitchFactor = this.sysBonePitchFactor;
    aiming.sysBonePitchMin = this.sysBonePitchMin;
    aiming.sysBonePitchMax = this.sysBonePitchMax;
    aiming.sysBonePitch01Offset = this.sysBonePitch01Offset;
    aiming.sysBonePitch01Factor = this.sysBonePitch01Factor;
    aiming.sysBonePitch02Offset = this.sysBonePitch02Offset;
    aiming.sysBonePitch02Factor = this.sysBonePitch02Factor;
    aiming.sysBonePitch03Offset = this.sysBonePitch03Offset;
    aiming.sysBonePitch03Factor = this.sysBonePitch03Factor;
    return aiming;
  }

  /** @carbon */
  _aiming = new EveTurretAiming();

  /**
   * Applies resolved SOF vec4 values to the turret effect's constant path, or
   * to its nominal vector-parameter path when no constants are authored.
   *
   * Adapted: The combined runtime keeps SOF independently importable by putting the nominal Tr2Effect application boundary on the owning turret class.
   *
   * @param {Function} resolveParameter Maps a parameter name to a vec4, or null.
   * @returns {boolean} False without a turret effect; otherwise true.
   */
  ApplySofTurretMaterial(resolveParameter)
  {
    const effect = this.GetShader();
    if (!effect)
    {
      return false;
    }
    return EveTurretSet.applyFactionToTurretShader(effect, resolveParameter);
  }

  /**
   * The effect-walking half of Carbon's private EveSOF::ApplyFactionToTurretShader
   * (EveSOF.cpp:4201-4254): overwrites a turret effect's constants, or its
   * vec4 parameters when no constants are authored, with resolved SOF values.
   * Shared by the ship turret set and EveChildTurret; the value resolution
   * stays in SOF, which cannot import this layer.
   * @param {Object} effect - a Tr2Effect
   * @param {Function} resolveParameter - parameter name -> vec4 or null
   * @returns {boolean} true
   */
  static applyFactionToTurretShader(effect, resolveParameter)
  {
    if (effect.constParameters.length)
    {
      effect.StartUpdate();
      try
      {
        for (const parameter of effect.constParameters)
        {
          const value = resolveParameter(parameter.name);
          if (value)
          {
            vec4.copy(parameter.value, value);
          }
        }
      }
      finally
      {
        effect.EndUpdate();
      }
      return true;
    }

    for (const parameter of effect.parameters)
    {
      // Picking the vec4 entries out of a mixed parameter list. This names a
      // LEAF CLASS because the family has no declared contract to ask for:
      // Carbon derives it from ITriEffectParameter and ITriReroutable
      // (Tr2Vector4Parameter.h:13-16); this class does the same, but the
      // interface that selects only the vec4 entries is not declared, so it asks the leaf class.
      if (!BeClasses.DynamicCast(parameter, Tr2Vector4Parameter))
      {
        continue;
      }
      const value = resolveParameter(parameter.GetParameterName());
      if (value)
      {
        parameter.SetValue(value);
      }
    }
    return true;
  }

  /**
   * Carbon method GetShotTimeVariance (EveTurretSet.h:223-226).
   *
   * @implemented
   * @returns {number} EVE_TURRET_RANDOM_DELAY_MAX.
   */
  GetShotTimeVariance()
  {
    return EVE_TURRET_RANDOM_DELAY_MAX;
  }

  /**
   * Carbon method MissQueueSize (EveTurretSet.cpp:3597-3600).
   *
   * @implemented
   * @returns {number} The target's miss queue length.
   */
  MissQueueSize()
  {
    return this.target.MissQueueSize();
  }

  /**
   * Carbon method GetLastShotTime (EveTurretSet.cpp:3606-3609).
   *
   * @implemented
   * @returns {number} The target's last shot time.
   */
  GetLastShotTime()
  {
    return this.target.GetLastShotTime();
  }

  /**
   * Stops or packs only the native predecessor states, then broadcasts deactive
   * including repeated calls (cpp:2728-2774). The per-mount fade reset preserves
   * the native zero-mount behavior; animation controls use the existing sampler.
   *
   * @implemented
   */
  EnterStateDeactive()
  {
    switch (this.state)
    {
      case EveTurretSet.State.STATE_IDLE:
      case EveTurretSet.State.STATE_RELOADING:
        this.trackingInfluence = 0;
        for (let index = 0; index < this._turrets.length; index++)
        {
          this.PlayAnimation(index, "Pack", "Inactive");
          this._delayToFadeOutTracking = 0;
        }
        break;
      case EveTurretSet.State.STATE_FIRING:
        if (this.firingEffect) this.firingEffect.StopFiring();
        // Native falls through to the targeting shutdown.
      case EveTurretSet.State.STATE_TARGETING:
        this._delayToFadeOutTracking = 0.0001;
        this._activeTurret = EveTurretSet.INVALID_INDEX;
        this.target.StopFireAtLocator();
        this._playAll("Pack", "Inactive", 1);
        break;
      default:
        break;
    }
    this.state = EveTurretSet.State.STATE_DEACTIVE;
    this._setAmbientState();
  }

  /**
   * Carbon method EnterStateFiring (MAP_METHOD_AND_WRAP).
   *
   * @adapted Carbon's geometry/animation selection is represented by portable turret records and controller forwarding.
   *   SetupFiringState owns ambient baseline/selected writes; the final state assignment
   *   does not broadcast. JS retains its Boolean success return for the native void method.
   * @returns {boolean|undefined} False when SetupFiringState fails; true when a looping effect keeps firing; otherwise nothing.
   */
  EnterStateFiring()
  {
    if (!this.SetupFiringState()) return false;
    if (this.firingEffect && this.state === EveTurretSet.State.STATE_FIRING)
    {
      if (this.firingEffect.IsLooping())
      {
        this.firingEffect.PrepareFiringEffectMoveObjects();
        return true;
      }
      this.firingEffect.StopFiring();
    }
    if (this.firingEffect)
    {
      if (this.maxCyclingFirePos > 1) this.firingEffect.PrepareFiring(this.randomFiringDelay, this.currentCyclingFiresPos, this.cyclingFireGroupCount);
      else this.firingEffect.PrepareFiring(this.randomFiringDelay);
      if (this.target) this.firingEffect.SetImpactConfiguration(this.target.GetImpactConfiguration());
    }
    this.state = EveTurretSet.State.STATE_FIRING;
    return true;
  }

  /**
   * Transitions online turrets to idle without restarting an already-idle clip
   * (cpp:2782-2839). Movement events follow animation and native sound/name gates.
   * The native dynamic cast resolves through optional Audio type registration;
   * animation controls retain the existing sampler adaptation.
   *
   * @adapted SendEventToAudEmitter's body is written out here, with the emitter interface looked up by its registered
   *   name and skipped when none is registered; the PlayAnimation loops run through _playAll.
   */
  EnterStateIdle()
  {
    if (!this.isOnline) return;
    switch (this.state)
    {
      case EveTurretSet.State.STATE_INVALID:
      case EveTurretSet.State.STATE_RELOADING:
        this._playAll("", "Active", 0);
        break;
      case EveTurretSet.State.STATE_DEACTIVE:
        this._playAll("Deploy", "Active", 0);
        this.trackingInfluence = 0;
        break;
      case EveTurretSet.State.STATE_TARGETING:
      case EveTurretSet.State.STATE_FIRING:
        this._delayToFadeOutTracking = 0.0001;
        this._activeTurret = EveTurretSet.INVALID_INDEX;
        this.target.StopFireAtLocator();
        if (this.firingEffect) this.firingEffect.StopFiring();
        this._playAll("", "Active", 1);
        if (this.playMovementSound && this.targetingToIdleMovementAudioEvent !== "")
        {
          const observer = this.turretMovementObserver ? this.turretMovementObserver.GetObserver() : null;
          const contract = getRegisteredConstructor("ITr2AudEmitter");
          const emitter = contract ? BeClasses.DynamicCast(observer, contract) : null;
          if (emitter) emitter.SendEvent(this.targetingToIdleMovementAudioEvent);
        }
        break;
      default:
        break;
    }
    this.state = EveTurretSet.State.STATE_IDLE;
    this._setAmbientState();
  }

  /**
   * Carbon method EnterStateReloading (MAP_METHOD_AND_WRAP).
   *
   * @adapted Animation calls are forwarded to hydrated turret/controller objects without Carbon's Granny controller.
   */
  EnterStateReloading()
  {
    if (this.state === EveTurretSet.State.STATE_TARGETING || this.state === EveTurretSet.State.STATE_FIRING)
    {
      this._delayToFadeOutTracking = 0.0001;
      this._activeTurret = EveTurretSet.INVALID_INDEX;
      this.target.StopFireAtLocator();
      if (this.firingEffect) this.firingEffect.StopFiring();
      this._playAll("Reload", "Active", 1);
    }
    else if (this.state === EveTurretSet.State.STATE_INVALID || this.state === EveTurretSet.State.STATE_IDLE || this.state === EveTurretSet.State.STATE_RELOADING) this._playAll("Reload", "Active", 0);
    this.state = EveTurretSet.State.STATE_RELOADING;
    this._setAmbientState();
  }

  /**
   * Transitions online turrets to targeting, using the last mount's Deploy
   * duration for tracking fade-in (cpp:2846-2902). Native sends no movement
   * audio here. Animation controls retain the existing sampler adaptation.
   *
   * @implemented
   */
  EnterStateTargeting()
  {
    if (!this.isOnline) return;
    if (this.state === EveTurretSet.State.STATE_DEACTIVE)
    {
      let animationLength = 0;
      for (let index = 0; index < this._turrets.length; index++)
      {
        animationLength = this.PlayAnimation(index, "Deploy", "Active", 1);
      }
      this._delayToFadeInTracking = animationLength + 0.0001;
    }
    else if (this.state === EveTurretSet.State.STATE_IDLE || this.state === EveTurretSet.State.STATE_RELOADING)
    {
      this._delayToFadeInTracking = 0.0001;
      this._playAll("", "Active", 1);
    }
    else if (this.state === EveTurretSet.State.STATE_FIRING)
    {
      this._activeTurret = EveTurretSet.INVALID_INDEX;
      this.target.StopFireAtLocator();
      if (this.firingEffect) this.firingEffect.StopFiring();
      this._playAll("", "Active", 0);
    }
    this.state = EveTurretSet.State.STATE_TARGETING;
    this._setAmbientState();
  }

  /**
   * Carbon method HandleControllerEvent (MAP_METHOD_AND_WRAP).
   *
   * @adapted Controller ownership is represented by direct firing/ambient child forwarding.
   * @param {string} name The event name.
   */
  HandleControllerEvent(name)
  {
    if (this.firingEffect) this.firingEffect.HandleControllerEvent(name);
    const ambientEffect = this.GetAmbientEffectOrGeneratedEffect();
    if (ambientEffect) ambientEffect.HandleControllerEvent(name);
  }

  /**
   * Resolves the firing mount, temporarily choosing the closest when none is
   * active, then its current muzzle joint (EveTurretSet.cpp:1535-1561).
   * The optional JS output array avoids a native matrix return allocation.
   *
   * @adapted JavaScript has no value types, so the matrix is written into a caller-owned out. GetClosestTurret stands
   *   for the turret output of GetClosestTurretAndLocator.
   * @param {number} muzzle The muzzle index; 0 by default.
   * @param {mat4} out Receives the transform.
   * @returns {mat4} out
   */
  GetFiringBoneWorldTransform(muzzle = 0, out)
  {
    let turretIndex = this._activeTurret;
    if (turretIndex === EveTurretSet.INVALID_INDEX) turretIndex = this.GetClosestTurret();
    if (turretIndex === EveTurretSet.INVALID_INDEX) return mat4.copy(out, this._parentData.transform);
    if (!this.firingEffect) return mat4.copy(out, this._turrets[turretIndex].worldMatrix);
    return this.GetTurretBoneTransform(turretIndex, this.firingEffect.GetPerMuzzleBoneID(muzzle), out);
  }

  /**
   * Places the full animated joint in world space, never the inverse-bind skin
   * palette (EveTurretSet.cpp:1565-1684). The existing JS sampler supplies the
   * native full world-of-pose matrices for both decoded resource formats.
   * Invalid joint, unloaded pose and low-LOD launcher fallbacks retain Carbon's
   * branch order; rotationArc is the native math helper, including its quirks.
   * Without an output array, the returned matrix belongs to the caller.
   *
   * @adapted no Granny or CMF SDK here: the JS sampler supplies the joint's world matrix; written into out.
   * @carbon
   * @param {number} turretIndex The turret index.
   * @param {number} boneID The bone id, or INVALID_INDEX.
   * @param {mat4} out Receives the transform.
   * @returns {mat4} out
   */
  GetTurretBoneTransform(turretIndex, boneID, out) // alloc: returned native matrix value belongs to the caller; hot-path callers provide out
  {
    const turret = this._turrets[turretIndex];
    mat4.copy(out, turret.worldMatrix);
    mat4.identity(EveTurretSet._lowLodTransform);
    if (this.useLowLodFiringTransform)
      mat4.fromRotationTranslationScale(EveTurretSet._lowLodTransform, this.lowLodFiringEffectRotation, this.lowLodFiringEffectTranslation, this.lowLodFiringEffectScale);
    // Carbon row-vector: lowLod * turretWorld; local offset applies first.
    if (boneID === EveTurretSet.INVALID_INDEX)
      return mat4.multiply(out, out, EveTurretSet._lowLodTransform);
    if (turret.pose)
    {
      // Carbon row-vector: boneWorld * turretWorld. No inverse bind here.
      return mat4.multiply(out, out, turret.worldTransforms[boneID]);
    }
    if (this.useLowLodFiringTransform)
      return mat4.multiply(out, out, EveTurretSet._lowLodTransform);
    if (this.sysBonePitchMin < 45)
    {
      vec3.set(EveTurretSet._turretPosition, out[12], out[13], out[14]);
      vec3.subtract(EveTurretSet._targetDirection, this.target.GetTrackingPosition(), EveTurretSet._turretPosition);
      quat.rotationArcCarbon(EveTurretSet._directRotation, EveTurretSet._unitZ, EveTurretSet._targetDirection);
      mat4.fromRotationTranslation(out, EveTurretSet._directRotation, EveTurretSet._turretPosition);
    }
    else
    {
      mat4.fromXRotation(EveTurretSet._launcherRotation, -Math.PI * 0.5);
      mat4.multiply(out, out, EveTurretSet._launcherRotation);
    }
    return out;
  }

  /**
   * Carbon method SetControllerVariable (MAP_METHOD_AND_WRAP).
   *
   * @adapted Controller ownership is represented by direct firing/ambient child forwarding.
   * @param {string} name The variable name.
   * @param {number} value The variable value.
   */
  SetControllerVariable(name, value)
  {
    if (this.firingEffect) this.firingEffect.SetControllerVariable(name, value);
    const ambientEffect = this.GetAmbientEffectOrGeneratedEffect();
    if (ambientEffect) ambientEffect.SetControllerVariable(name, value);
  }

  /**
   * Carbon method SetShotMissed (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   * @param {boolean} missed Whether the shot will miss.
   */
  SetShotMissed(missed)
  {
    this.target.SetShotMissed(missed);
  }

  /**
   * Carbon method StartControllers (MAP_METHOD_AND_WRAP).
   *
   * @adapted Controller ownership is represented by direct firing/ambient child forwarding.
   */
  StartControllers()
  {
    if (this.firingEffect) this.firingEffect.StartControllers();
    const ambientEffect = this.GetAmbientEffectOrGeneratedEffect();
    if (ambientEffect) ambientEffect.StartControllers();
  }

  /**
   * Configures the constructor-owned target and initializes geometry
   * (EveTurretSet.cpp:152-159). Child initialization belongs to graph construction,
   * not this parent or its live firing-effect setter.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  Initialize()
  {
    this.target.SetBehaviour(this.laserMissBehaviour, this.projectileMissBehaviour, this.impactSize, this.impactBehaviour);
    this.InitializeGeometryResource();
    return true;
  }

  /**
   * Carbon OnModified (EveTurretSet.cpp:167-201). Each member consequence
   * runs independently when an edit reports several names together.
   *
   * JS notifications identify the exposed property name in place of Carbon's
   * Be::Var address; each arm retains the donor's single-member semantics.
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {*} propertyName The changed member, matched by name with IsMatch.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "display") || IsMatch(propertyName, "geometryResPath"))
    {
      this.ReRegister();
    }
    if (IsMatch(propertyName, "geometryResPath"))
    {
      this.InitializeGeometryResource();
    }
    if (IsMatch(propertyName, "ambientEffectEditingMode"))
    {
      this.SetAmbientEffect(this.ambientEffect);
    }
    if (IsMatch(propertyName, "laserMissBehaviour") || IsMatch(propertyName, "projectileMissBehaviour")
      || IsMatch(propertyName, "impactSize") || IsMatch(propertyName, "impactBehaviour"))
    {
      this.target.SetBehaviour(this.laserMissBehaviour, this.projectileMissBehaviour, this.impactSize, this.impactBehaviour);
    }
    if (IsMatch(propertyName, "useDynamicBounds"))
    {
      if (!this.geometryResource || !this.geometryResource.IsGood() || this.geometryResource.IsUsingCMF())
        this.InitializeDynamicBounds();
      else this.InitializeGrannyDynamicBounds();
    }
    return true;
  }

  /**
   * Reloads the native LOD-selected geometry (EveTurretSet.cpp:252-290). Carbon
   * registers as its notify target, which rebuilds at once when the resource has
   * already finished; manager registration preserves that immediate callback.
   *
   * @adapted Manager-owned links replace native resource notify targets.
   * @carbon
   */
  InitializeGeometryResource()
  {
    if (this.geometryResource)
    {
      this.geometryResource.RemoveNotifyTarget(this);
      this.geometryResource = null;
    }
    this.Cleanup();
    if (this._destroyed) return;
    if (this.lodLevel !== EveTurretSet.LOD.LOD_DISABLED && this.lodLevel !== EveTurretSet.LOD.LOD_HIGHEST) return;
    if (!this.geometryResPath) return;
    this.geometryResource = blue.resMan.GetResource(this.geometryResPath);
    if (this.geometryResource) this.geometryResource.AddNotifyTarget(this);
  }

  /**
   * Replaces and redistributes the authored ambient effect (cpp:3554).
   *
   * @implemented
   * @carbon
   * @param {EveSpaceObjectChild|null} ambientEffect The new ambient effect.
   */
  SetAmbientEffect(ambientEffect)
  {
    const previous = this._ambientEffect;
    if (previous && blue.classes.QueryThisInterface(previous, EveEntity, previous.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) !== null) previous.UnRegister(this.GetComponentRegistry());
    this._ambientEffect = ambientEffect;
    this.InitializeAmbientEffect();
  }

  /**
   * Creates one Blue-copied ambient instance per current mount (cpp:364-425).
   *
   * @implemented
   * @carbon
   */
  InitializeAmbientEffect()
  {
    const registry = this.GetComponentRegistry();
    const previous = this.generatedDistributedAmbientEffect;
    if (previous && blue.classes.QueryThisInterface(previous, EveEntity, previous.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) !== null) previous.UnRegister(registry);
    this.generatedDistributedAmbientEffect = null;
    if (!this.ambientEffect) return;
    mat4.identity(this._ambientOffsetMatrix);
    if (this.ambientEffectEditingMode && this._turrets.length)
      mat4.copy(this._ambientOffsetMatrix, this._turrets[0].localMatrix);
    const generated = this.generatedDistributedAmbientEffect = new EveChildInstanceContainer();
    generated.SetSourceEffect(this.ambientEffect);
    for (const turret of this._turrets)
      generated.AddInstanceTransform(EveTurretSet._unitScale, turret.localQuaternion, turret.localPosition);
    const ambient = this.GetAmbientEffectOrGeneratedEffect();
    if (ambient && blue.classes.QueryThisInterface(ambient, EveEntity, ambient.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) !== null) ambient.Register(registry);
    if (this.state === EveTurretSet.State.STATE_FIRING)
    {
      ambient.SetControllerVariable("TurretState", EveTurretSet.State.STATE_TARGETING);
      this.SetAmbientEffectControllerVariableOnInstance(this._activeTurret, "TurretState", this.state);
    }
    else ambient.SetControllerVariable("TurretState", this.state);
    ambient.StartControllers();
  }

  /**
   * Routes per-mount variables to the source in editing mode or the generated instance (cpp:443).
   *
   * @implemented
   * @carbon
   * @param {number} index The turret index.
   * @param {string} name The variable name.
   * @param {number} value The variable value.
   */
  SetAmbientEffectControllerVariableOnInstance(index, name, value)
  {
    if (this.ambientEffectEditingMode) this.ambientEffect.SetControllerVariable(name, value);
    else this.generatedDistributedAmbientEffect.SetControllerVariableForInstance(index, name, value);
  }

  /**
   * Caches every mesh on skeleton zero in skeleton-bone order (cpp:524-592).
   * The decoder's plain CMF data replaces native cmf records; corners retain native order.
   *
   * @adapted no CMF SDK here: reads the decoder's plain CMF records, and the bone names from the resource's skeleton
   *   record. The CCP_ASSERT that the resource uses CMF is left out.
   * @carbon
   * @param {object|null} cmfData The decoded CMF data; read from the geometry resource when null.
   * @param {object|null} skeleton The skeleton; this set's skeleton when null.
   */
  InitializeDynamicBounds(cmfData = null, skeleton = null)
  {
    this._boneBounds.length = 0;
    if (!this.useDynamicBounds) return;
    if (!cmfData)
    {
      if (!this.geometryResource) return;
      cmfData = this.geometryResource.GetCMFData();
      if (!cmfData) return;
    }
    if (!skeleton)
    {
      if (!this._turrets.length || !this._turrets[0].sequencer) return;
      skeleton = this._skeleton;
    }
    if (!cmfData.skeletons.length) return;
    for (const mesh of cmfData.meshes)
    {
      if (mesh.skeleton !== 0) continue;
      for (let boneIndex = 0; boneIndex < skeleton.joints.length; boneIndex++)
      {
        const binding = mesh.boneBindings.find(item => item.name === skeleton.joints[boneIndex].name);
        if (binding)
        {
          const min = binding.bounds.min, max = binding.bounds.max;
          this._boneBounds.push({ boneIndex, corners: [
              vec3.clone(min), vec3.clone(max), // alloc: retained binding corners, rebuilt only with geometry/bounds changes.
              vec3.fromValues(min[0], min[1], max[2]), // alloc: retained binding corner.
              vec3.fromValues(min[0], max[1], min[2]), // alloc: retained binding corner.
              vec3.fromValues(min[0], max[1], max[2]), // alloc: retained binding corner.
              vec3.fromValues(max[0], min[1], min[2]), // alloc: retained binding corner.
              vec3.fromValues(max[0], min[1], max[2]), // alloc: retained binding corner.
              vec3.fromValues(max[0], max[1], min[2]) // alloc: retained binding corner.
            ] });
        }
      }
    }
  }

  /**
   * Caches model zero's bindings in file order (cpp:595-652).
   * The GR2 decoder exposes mesh indices, minBounds/maxBounds and plain joint names;
   * the existing CPU sequencer supplies the native model-instance readiness gate.
   *
   * @adapted no Granny SDK here: reads the decoder's plain Granny records. The first turret's sequencer stands for its
   *   grnModelInstance as the readiness test, the set's skeleton record for its grnSkeleton, and FindJoint for
   *   GrannyFindBoneByName. The CCP_ASSERT that the resource does not use CMF is left out.
   * @carbon
   * @param {object|null} fi The Granny shared info; read from the geometry resource when null.
   * @param {object|null} skeleton The skeleton; this set's skeleton when null.
   */
  InitializeGrannyDynamicBounds(fi = null, skeleton = null)
  {
    this._boneBounds.length = 0;
    if (!this.useDynamicBounds) return;
    if (!fi)
    {
      if (!this.geometryResource) return;
      fi = this.geometryResource.GetGrannySharedInfo();
      if (!fi) return;
    }
    if (!skeleton)
    {
      if (!this._turrets.length || !this._turrets[0].sequencer) return;
      skeleton = this._skeleton;
    }
    if (!fi.models.length) return;
    for (const meshIndex of fi.models[0].meshBindings)
    {
      for (const binding of fi.meshes[meshIndex].boneBindings)
      {
        const boneIndex = TriGeometryResSkeletonData.prototype.FindJoint.call(skeleton, binding.name);
        const min = binding.minBounds, max = binding.maxBounds;
        this._boneBounds.push({ boneIndex, corners: [
              vec3.clone(min), vec3.clone(max), // alloc: retained binding corners, rebuilt only with geometry/bounds changes.
              vec3.fromValues(min[0], min[1], max[2]), // alloc: retained binding corner.
              vec3.fromValues(min[0], max[1], min[2]), // alloc: retained binding corner.
              vec3.fromValues(min[0], max[1], max[2]), // alloc: retained binding corner.
              vec3.fromValues(max[0], min[1], min[2]), // alloc: retained binding corner.
              vec3.fromValues(max[0], min[1], max[2]), // alloc: retained binding corner.
              vec3.fromValues(max[0], max[1], min[2]) // alloc: retained binding corner.
            ] });
      }
    }
  }

  /**
   * Expands optional outputs from current world-pose corners (cpp:656-759).
   * The existing JS sequencer supplies both GR2 and CMF world matrices; GR2 retains
   * model-zero initial-placement translation. No inverse-bind palette or mount transform is applied.
   *
   * @adapted no Granny or CMF SDK here: the JS sampler supplies the world matrices of both formats, so one loop and one
   *   sequencer test stand for Carbon's two branches. The box starts at +/-Infinity where Carbon uses +/-FLT_MAX;
   *   BoundingSphereUpdate is written out; the CCP_ASSERT on the world transforms is left out. The Granny placement is
   *   added when model 0 has one, where Carbon tests ModelCount.
   * @carbon
   * @param {object} turret The turret record.
   * @param {vec4|null} boundingSphere Receives the bounding sphere when given.
   * @param {vec3|null} aabbMin Receives the box minimum when given with aabbMax.
   * @param {vec3|null} aabbMax Receives the box maximum when given with aabbMin.
   * @returns {boolean} False without bone bounds, geometry or a sequencer; otherwise true.
   */
  GetDynamicBounds(turret, boundingSphere = null, aabbMin = null, aabbMax = null)
  {
    if (!this._boneBounds.length || !this.geometryResource || !turret.sequencer) return false;
    if (boundingSphere) boundingSphere.fill(0);
    if (aabbMin && aabbMax) { aabbMin.fill(Infinity); aabbMax.fill(-Infinity); }
    const point = EveTurretSet._boundsPoint;
    for (const binding of this._boneBounds)
    {
      const world = turret.worldTransforms[binding.boneIndex];
      for (const corner of binding.corners)
      {
        vec3.transformMat4(point, corner, world);
        if (aabbMin && aabbMax) { vec3.min(aabbMin, aabbMin, point); vec3.max(aabbMax, aabbMax, point); }
        if (boundingSphere)
        {
          const dx = point[0] - boundingSphere[0], dy = point[1] - boundingSphere[1], dz = point[2] - boundingSphere[2];
          const distanceSquared = dx * dx + dy * dy + dz * dz;
          const radius = boundingSphere[3];
          if (distanceSquared > radius * radius + 1e-4)
          {
            const distance = Math.sqrt(distanceSquared), shift = 0.5 * (1 - radius / distance);
            boundingSphere[0] += shift * dx; boundingSphere[1] += shift * dy; boundingSphere[2] += shift * dz;
            boundingSphere[3] = 0.5 * (radius + distance);
          }
        }
      }
    }
    if (!this.geometryResource.IsUsingCMF())
    {
      const fi = this.geometryResource.GetGrannySharedInfo();
      const placement = fi ? fi.models[0].initialPlacement : null;
      if (placement)
      {
        if (aabbMin && aabbMax) { vec3.add(aabbMin, aabbMin, placement.position); vec3.add(aabbMax, aabbMax, placement.position); }
        if (boundingSphere) vec3.add(boundingSphere, boundingSphere, placement.position);
      }
    }
    return true;
  }

  /**
   * Unions valid mounts' pose bounds without applying their mount matrices (cpp:1814-1838).
   *
   * @implemented
   * @carbon
   * @param {vec3} aabbMin Receives the box minimum.
   * @param {vec3} aabbMax Receives the box maximum.
   * @returns {boolean} True when any turret gave bounds.
   */
  GetLocalBoundingBox(aabbMin, aabbMax)
  {
    if (!this.useDynamicBounds) return false;
    aabbMin.fill(Infinity); aabbMax.fill(-Infinity);
    let valid = false;
    for (const turret of this._turrets)
    {
      if (turret.valid && this.GetDynamicBounds(turret, null, EveTurretSet._boundsMin, EveTurretSet._boundsMax))
      {
        vec3.min(aabbMin, aabbMin, EveTurretSet._boundsMin);
        vec3.max(aabbMax, aabbMax, EveTurretSet._boundsMax);
        valid = true;
      }
    }
    return valid;
  }

  /**
   * Carbon EveTurretSet::RenderDebugInfo (cpp:1845-1878).
   *
   * "TurretBounds" draws the set's bounding sphere, moved through each valid
   * turret's world matrix, as a wireframe sphere owned by the set. The
   * ambient (or generated) effect and the firing effect then draw their own,
   * and the movement observer draws while movement sound plays.
   *
   * @adapted Carbon's "TurretBounds" branch also calls RenderDynamicBounds
   *   (cpp:763-900), which draws every turret's per-bone boxes, bounding
   *   sphere and box through the immediate-mode statics Tr2Renderer::DrawLine,
   *   Tr2Renderer::DrawSphere and Tr2Renderer::DrawBox. JavaScript has neither
   *   RenderDynamicBounds nor those statics, so that call is left out.
   * @param {ITr2DebugRenderer2} renderer
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    if (renderer.HasOption(this, "TurretBounds"))
    {
      // draw bounding sphere for every turret in this set
      for (const turret of this._turrets)
      {
        if (turret.valid)
        {
          // TransformCoord( m_boundingSphere.GetXYZ(), turret.worldMatrix ): vec3.transformMat4 reads only xyz.
          const center = vec3.transformMat4(DEBUG_CENTER, this.boundingSphere, turret.worldMatrix);
          renderer.DrawSphere__CenterRadius(
            Tr2DebugObjectReference.create__Object(this),
            center,
            this.boundingSphere[3],
            10,
            ITr2DebugRenderer2.Effect.Wireframe,
            Tr2DebugColor.create__Uint32(0xffffff00));
        }
      }
    }

    const ambientEffect = this.GetAmbientEffectOrGeneratedEffect();
    if (ambientEffect)
    {
      const debuggable = BeClasses.DynamicCast(ambientEffect, ITr2DebugRenderable);
      if (debuggable)
      {
        debuggable.RenderDebugInfo(renderer);
      }
    }
    if (this._firingEffect)
    {
      this._firingEffect.RenderDebugInfo(renderer);
    }

    if (this.turretMovementObserver && this.playMovementSound)
    {
      this.turretMovementObserver.RenderDebugInfo(renderer);
    }
  }

  /**
   * Carbon EveTurretSet::GetDebugOptions (cpp:1880-1902): "TurretBounds",
   * then the options of the ambient (or generated) effect, the firing effect
   * and the movement observer. Unlike RenderDebugInfo, the observer is not
   * gated on movement sound.
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("TurretBounds");

    const ambientEffect = this.GetAmbientEffectOrGeneratedEffect();
    if (ambientEffect)
    {
      const debuggable = BeClasses.DynamicCast(ambientEffect, ITr2DebugRenderable);
      if (debuggable)
      {
        debuggable.GetDebugOptions(options);
      }
    }

    if (this._firingEffect)
    {
      this._firingEffect.GetDebugOptions(options);
    }

    if (this.turretMovementObserver)
    {
      this.turretMovementObserver.GetDebugOptions(options);
    }
  }

  /**
   * Selects EMPTY or HIGHEST at twice the visibility threshold (cpp:1130-1167).
   * The obsolete native macOS Nvidia driver workaround has no JS backend equivalent.
   *
   * @adapted the macOS Nvidia driver workaround is left out: a browser backend exposes no such driver.
   * @carbon
   * @param {EveUpdateContext} context The frame's update context; supplies the visibility threshold.
   * @returns {boolean} True when the LOD level changed.
   */
  UpdateLOD(context)
  {
    if (this.lodLevel === EveTurretSet.LOD.LOD_DISABLED || this.estimatedPixelDiameter < 0) return false;
    const old = this.lodLevel;
    this.lodLevel = this.estimatedPixelDiameter < 2 * context.GetVisibilityThreshold()
      ? EveTurretSet.LOD.LOD_EMPTY : EveTurretSet.LOD.LOD_HIGHEST;
    this.estimatedPixelDiameter = -1;
    return old !== this.lodLevel;
  }

  /**
   * Drops resource-derived pose/cache state, retaining native mount records
   * (EveTurretSet.cpp:459-521). The JS sampler owns the decoded pose storage
   * in place of native CMF/Granny allocations.
   *
   * @adapted no Granny or CMF SDK here: drops the JS sampler's pose in place of the native allocations, after stopping
   *   the sampler's animations and unbinding its geometry, and drops the turret's control entries. Added: the vertex
   *   declaration handle and the element list are reset, which Carbon's Cleanup leaves.
   * @carbon
   */
  Cleanup()
  {
    this._vertexDeclHandle = Tr2EffectStateManager.Unknown;
    this._turretVertexDeclElementCount = 0;
    this._turretVertexDecl = [];
    this._systemBoneID.fill(EveTurretSet.INVALID_INDEX);
    this._skeleton = null;
    this._skeletonBoneIndices.length = 0;
    this._boneBounds.length = 0;
    for (const turret of this._turrets)
    {
      if (turret.sequencer)
      {
        turret.sequencer.StopAnimations(0);
        turret.sequencer.SetSharedGeometryRes(null);
      }
      this._animationControls.delete(turret);
      turret.sequencer = null;
      turret.pose = null;
      turret.worldTransforms = [];
    }
  }

  /**
   * Caches mesh0 bounds/declaration and native system-bone IDs after completion
   * (EveTurretSet.cpp:1005-1073). The original skeleton record's name lookup is
   * applied to the decoder's plain CMF record rather than duplicating it.
   * The shared JS sampler replaces native CMF/Granny allocations. The existing
   * CarbonVertexElements bridge translates decoded CMF usage names for the AL.
   *
   * @adapted no Granny or CMF SDK here: the JS sampler and decoded records replace the native allocations. The
   *   declaration is built from the mesh's decoded elements where Carbon reads the mesh's declaration handle, and the
   *   skeleton record is kept here where Carbon's InitializeAnimation takes it. Added: returns while the resource is
   *   not prepared, calls Cleanup first, and calls InitializeFiringEffect whether or not a skeleton was found.
   * @carbon
   * @param {TriGeometryRes} resource The geometry that finished loading.
   */
  RebuildCachedData(resource)
  {
    if (resource !== this.geometryResource || !resource.IsPrepared()) return;
    this.Cleanup();
    if (resource.GetMeshCount())
    {
      this._turretVertexDecl = CarbonVertexElements(resource.GetMeshVertexElements(0)).map(element => ({ ...element }));
      this._turretVertexDecl.push({ type: "FLOAT32_1", usage: Tr2VertexUsageCode.TEXCOORD, usageIndex: 2, stream: 1, instanceStepRate: 1, offset: 0 });
      this._vertexDeclHandle = Tr2EffectStateManager.getVertexDeclarationHandle(this._turretVertexDecl);
      this._turretVertexDeclElementCount = this._turretVertexDecl.length;
      if (this.boundingSphere[3] === 0)
      {
        resource.RecalculateBoundingSphere();
        resource.GetBoundingSphere(0, this.boundingSphere);
      }
    }
    this._skeleton = resource.GetSkeletonData(0);
    if (this._skeleton)
    {
      for (let index = 0; index < this._systemBoneID.length; index++)
        this._systemBoneID[index] = TriGeometryResSkeletonData.prototype.FindJoint.call(this._skeleton, EveTurretAiming.getSystemBoneName(index));
    }
    this.InitializeFiringEffect();
    this.InitializeAnimation();
    if (this._animationQueue.length)
    {
      const queue = this._animationQueue.slice();
      for (const request of queue) this.PlayAnimation(request.turretIndex, request.animName, request.animNameIdle);
      this._animationQueue.length = 0;
    }
    else this.ForceIdleAnimation();
    this.InitializeAmbientEffect();
  }

  /**
   * Allocates an independent pose on each native SingleTurretData record
   * (EveTurretSet.cpp:902-983). The existing Tr2GrannyAnimation decodes and
   * samples both resource representations, replacing native SDK allocations.
   * Mesh-binding indices remain separate from skeleton-joint indices. The
   * updater's existing modifier phase runs native aiming after sampling and
   * before world composition; current-pitch queries reuse its hierarchy solver.
   *
   * @adapted no Granny or CMF SDK here: Tr2GrannyAnimation samples both formats; aiming runs as its pose modifier,
   *   which returns when the turret's world matrix has no inverse. It runs on every call, giving a sampler to each
   *   record without one and rebuilding the bone mapping and dynamic bounds, where Carbon runs once, while the mapping
   *   is empty; the skeleton comes from RebuildCachedData. Added: returns while the resource is not prepared.
   * @carbon
   */
  InitializeAnimation()
  {
    if (!this._skeleton || !this.geometryResource || !this.geometryResource.IsPrepared()) return;
    let bindings = null;
    if (this.geometryResource.IsUsingCMF())
    {
      // The skeleton index is the CMF mesh's; the mesh record has no such field.
      for (let index = 0; index < this.geometryResource.GetMeshCount(); index++)
      {
        const candidate = this.geometryResource.GetCMFData().meshes[index];
        if (candidate.skeleton === 0) { bindings = candidate.boneBindings; break; }
      }
    }
    else
    {
      // A Granny file binds its skinned mesh through model 0, whose skeleton is skeleton 0.
      const shared = this.geometryResource.GetGrannySharedInfo();
      const model = shared !== null && shared.models.length ? shared.models[0] : null;
      const meshIndex = model !== null && model.meshBindings ? model.meshBindings[0] ?? -1 : -1;
      bindings = meshIndex >= 0 ? shared.meshes[meshIndex].boneBindings : null;
    }
    if (!bindings || !bindings.length) return;
    this._skeletonBoneIndices = bindings.map(binding =>
      TriGeometryResSkeletonData.prototype.FindJoint.call(this._skeleton, binding.name));
    for (const turret of this._turrets)
    {
      if (turret.sequencer) continue;
      const updater = new Tr2GrannyAnimation();
      updater.SetUseMeshBinding(true);
      updater.SetSharedGeometryRes(this.geometryResource);
      turret.sequencer = updater;
      turret.pose = updater._GetPoseModifierView().pose;
      turret.worldTransforms = updater.GetAnimationTransforms();
      updater.SetPoseModifier({ ModifyPose: (_skeleton, pose) => {
        if (!turret.valid || this.trackingInfluence === 0) return;
        if (!mat4.invert(EveTurretSet._inverseTurret, turret.worldMatrix)) return;
        // Carbon: TransformCoord(target, Inverse(local * parent)); gl composition
        // is parent * local, and the full inverse retains scale and shear.
        vec3.transformMat4(EveTurretSet._localTarget, this.target.GetTrackingPosition(), EveTurretSet._inverseTurret);
        const bones = EveTurretAiming.SystemBones;
        for (let bone = 0; bone < bones.SYSBONE_MAX; bone++)
        {
          const joint = this._systemBoneID[bone];
          if (joint === EveTurretSet.INVALID_INDEX || joint >= pose.boneTransforms.length) continue;
          let localTransform = null;
          if (this.updatePitchPose && bone >= bones.SYSBONE_PITCH && bone <= bones.SYSBONE_PITCH2)
          {
            // cpp:1313: compose this frame's already modified ancestors BEFORE
            // pitch and before the later height bone; never use last frame.
            updater._composePose();
            localTransform = turret.worldTransforms[joint];
          }
          const transform = pose.boneTransforms[joint];
          this._aiming.ModifySystemBoneTransform(bone, EveTurretSet._localTarget, localTransform,
            this.trackingInfluence, transform.position, transform.rotation);
        }
      } });
      this._animationControls.set(turret, []);
    }
    if (this.geometryResource.IsUsingCMF()) this.InitializeDynamicBounds();
    else this.InitializeGrannyDynamicBounds();
  }

  /**
   * Starts a one-shot followed by a looping idle (EveTurretSet.cpp:2470-2656).
   * Native start/stop controls are retained privately because the shared JS
   * updater chains queue entries, while CMF samples the first eligible player
   * on an absolute clock. Both names are resolved before stopping old playback.
   * This models the inspected CMF scheduler, not Granny SDK blend parity.
   *
   * @adapted no Granny or CMF SDK here: JS control entries stand in for the native animation controls, timed on the
   *   set's own _animationTime where Carbon reads Tr2Renderer::GetAnimationTime. The names are looked up through the
   *   turret's sampler, so an index out of range or a turret without a sampler returns before StopAnimation, where
   *   Carbon calls StopAnimation first, which clears the animation queue.
   * @carbon
   * @param {number} turretIndex The turret index.
   * @param {string} animName The one-shot animation; empty for none.
   * @param {string} animNameIdle The looping idle animation that follows; empty for none.
   * @param {number} delay The delay before playback starts.
   * @returns {number} The one-shot's duration, or 0 when nothing was played.
   */
  PlayAnimation(turretIndex, animName, animNameIdle = "", delay = 0)
  {
    if (!this.geometryResource || !this.turretEffect) return 0;
    if (!this.geometryResource.IsPrepared())
    {
      const request = new EveTurretSetAnimationRequest();
      request.turretIndex = turretIndex;
      request.animName = animName;
      request.animNameIdle = animNameIdle;
      this._animationQueue.push(request);
      return 0;
    }
    if (!this.geometryResource.IsGood()) return 0;
    if (turretIndex >= this._turrets.length) return 0;
    const turret = this._turrets[turretIndex];
    if (!turret.sequencer) return 0;
    const updater = turret.sequencer;
    const first = animName ? updater._findAnimation(animName) : null;
    const idle = animNameIdle ? updater._findAnimation(animNameIdle) : null;
    if ((animName && !first) || (animNameIdle && !idle)) return 0;
    this.StopAnimation(turretIndex, delay);
    const controls = this._animationControls.get(turret);
    const duration = first ? updater._getAnimationDuration(first) : 0;
    const startTime = this._animationTime + delay;
    if (first) controls.push({ name: animName, animation: first, startTime, stopTime: startTime + duration, loopCount: 1 });
    if (idle) controls.push({ name: animNameIdle, animation: idle, startTime: startTime + duration, stopTime: Infinity, loopCount: 0 });
    return duration;
  }

  /**
   * Pins every control's stop time, including future players, and clears
   * buffered requests (EveTurretSet.cpp:2657-2700). JS control metadata replaces
   * CMF player handles; a positive delay preserves playback until that time.
   *
   * @adapted no Granny or CMF SDK here: JS control entries stand in for the native player handles, timed on the set's
   *   own _animationTime where Carbon reads Tr2Renderer::GetAnimationTime.
   * @carbon
   * @param {number} turretIndex The turret index.
   * @param {number} delay The delay before playback stops.
   */
  StopAnimation(turretIndex, delay = 0)
  {
    if (!this.geometryResource || !this.turretEffect) return;
    this._animationQueue.length = 0;
    if (turretIndex >= this._turrets.length) return;
    const turret = this._turrets[turretIndex];
    if (!turret.sequencer) return;
    const controls = this._animationControls.get(turret);
    for (const control of controls) control.stopTime = this._animationTime + delay;
    this._animationControls.set(turret, controls.filter(control => control.stopTime > this._animationTime));
  }

  /**
   * Selects the state's native idle clip (EveTurretSet.cpp:3161-3188).
   *
   * @implemented
   * @carbon
   */
  ForceIdleAnimation()
  {
    let name = "";
    if (this.state === EveTurretSet.State.STATE_DEACTIVE) name = "Inactive";
    else if (this.state === EveTurretSet.State.STATE_IDLE || this.state === EveTurretSet.State.STATE_TARGETING || this.state === EveTurretSet.State.STATE_FIRING) name = "Active";
    if (name) for (let index = 0; index < this._turrets.length; index++) this.PlayAnimation(index, "", name);
  }

  /**
   * Samples each turret's independently owned pose (EveTurretSet.cpp:1285).
   * CMF animation.cpp:810 selects the first eligible player. Its local time
   * is assigned before Update(0), retaining overshoot across an idle boundary
   * and holding a one-shot's terminal sample when a delayed stop extends it.
   * The clock advances from JS update deltas, including empty-pose intervals.
   * System-bone aiming runs in the existing modifier phase, then the updater
   * composes full joint transforms. Its sampled-pose snapshot prevents aiming
   * from accumulating when a stationary frame is repeated.
   *
   * @adapted no Granny or CMF SDK here: the JS sampler is given the first eligible control and sampled, timed on the
   *   set's own _animationTime where Carbon reads Tr2Renderer::GetAnimationTime; the system-bone aiming runs in the
   *   sampler's pose modifier (InitializeAnimation), and GetAiming copies the tuning fields to the aiming object first.
   * @carbon
   */
  UpdateSingleTurrets()
  {
    this.GetAiming();
    for (const turret of this._turrets)
    {
      if (!turret.sequencer) continue;
      const controls = this._animationControls.get(turret).filter(control => control.stopTime > this._animationTime);
      this._animationControls.set(turret, controls);
      const selected = controls.find(control => control.startTime <= this._animationTime);
      const queue = turret.sequencer.GetAnimationLayer(null).queue;
      queue.length = 0;
      if (selected) queue.push({
        name: selected.name, animation: selected.animation, loopCount: selected.loopCount,
        elapsed: this._animationTime - selected.startTime, stopAt: selected.stopTime - selected.startTime,
        speed: 1, clearWhenDone: false, held: false
      });
      turret.sequencer.Update(0);
    }
  }

  /**
   * Clears derived state when Blue releases geometry (EveTurretSet.cpp:1081).
   *
   * @implemented
   * @carbon
   * @param {TriGeometryRes} _resource Unused.
   */
  ReleaseCachedData(_resource)
  {
    this.Cleanup();
  }

  /**
   * Lets go of an expired geometry: the turret data built from it, then the reference.
   *
   * Carbon never expires a resource, so it has no such callback. resMan calls this when the link expires, and UpdateSyncronous reacquires from geometryResPath.
   *
   * @param {TriGeometryRes} resource The expired geometry.
   * @returns {void}
   */
  RemoveCachedData(resource)
  {
    this.ReleaseCachedData(resource);
    if (this.geometryResource === resource) this.geometryResource = null;
    // The link goes with the data, so a holder releases a resource in one place (Destruct and expiry alike).
    resource.RemoveNotifyTarget(this);
  }

  /**
   * Stops firing, releases cached turret state and detaches resource ownership.
   * Shared geometry and firing effects remain caller-owned; only this owner
   * leaves the component registry and releases its instance allocation.
   * Carbon: ~EveTurretSet (trinity/trinity/Eve/Turret/EveTurretSet.cpp:130-145).
   * @adapted Manager-owned links replace Carbon's per-resource notify targets.
   * @adapted Retains existing explicit component unregister because the JS registry holds strong references.
   * @returns {void}
   * @adapted Preserves the prior explicit Destruct fences and cached-slot clearing; graph dispatch owns base cleanup.
   */
  _Destructor()
  {
    this._destroyed = true;
    this.UnRegister(this.GetComponentRegistry());

    if (this.firingEffect) this.firingEffect.CleanUp();
    // Carbon ~EveTurretSet (Eve/Turret/EveTurretSet.cpp:130-145): RemoveNotifyTarget on the geometry.
    if (this.geometryResource) this.RemoveCachedData(this.geometryResource);
    else this.Cleanup();
    this.ReleaseResources(TriStorageFlags.TRISTORAGE_ALL);

  }

  /**
   * Resolves the authored muzzle prefix plus two-digit joint index, capped at
   * the native twelve slots (EveTurretSet.cpp:320-355). Resource lookup uses
   * the canonical skeleton owner on decoded records; effect quad registration
   * precedes the geometry/skeleton gates, as in the donor.
   *
   * @adapted not yet ported: the CCP_LOGERR past the muzzle cap; the cap is a Math.min.
   * @carbon
   */
  InitializeFiringEffect()
  {
    if (!this.firingEffect) return;
    this.firingEffect.RegisterWithQuadRenderer(Tr2QuadRenderer.Instance());
    if (!this.geometryResource) return;
    const skeleton = this.geometryResource.GetSkeletonData(0);
    if (!skeleton) return;
    const count = Math.min(this.firingEffect.GetPerMuzzleEffectCount(), EveTurretFiringFX.MaxMuzzleCount.MUZZLECOUNT_MAX);
    for (let index = 0; index < count; index++)
    {
      const name = this.firingEffect.GetFiringBoneName() + String(index + 1).padStart(2, "0");
      this.firingEffect.SetMuzzleBoneID(index, TriGeometryResSkeletonData.prototype.FindJoint.call(skeleton, name));
    }
  }

  /**
   * Transfers mapped entity registration and rebinds muzzle joints (cpp:3534-3546).
   *
   * @implemented
   * @carbon
   * @param {EveTurretFiringFX|null} effect The new firing effect.
   */
  SetFiringEffect(effect)
  {
    const registry = this.GetComponentRegistry();
    const previous = this._firingEffect;
    if (previous && blue.classes.QueryThisInterface(previous, EveEntity, previous.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) !== null) previous.UnRegister(registry);
    this._firingEffect = effect;
    if (effect && blue.classes.QueryThisInterface(effect, EveEntity, effect.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) !== null) effect.Register(registry);
    this.InitializeFiringEffect();
  }

  /**
   * Attempts non-null target attachment, applies movement sound gates against
   * the stored target, then refreshes scale regardless of acceptance (cpp:3628-3649).
   * Null preserves the current target and returns immediately. JS retains its
   * Boolean acceptance return; target admission remains owned by EveTurretTarget.
   * Audio dispatch resolves the native nominal cast through optional registration.
   *
   * @adapted SendEventToAudEmitter's body is written out here, with the emitter interface looked up by its registered
   *   name and skipped when none is registered. Returns what SetTargetable returns, or false for null, where Carbon
   *   returns void.
   * @carbon
   * @param {ITriTargetable|null} object The object to target; null keeps the current target.
   * @returns {boolean} Whether the target accepted the object; false for null.
   */
  SetTargetObject(object)
  {
    if (!object) return false;
    const previous = this.target.GetTargetable();
    const accepted = this.target.SetTargetable(object);
    if (this.playMovementSound && this.idleToTargetingMovementAudioEvent !== "" &&
      (this.state === EveTurretSet.State.STATE_IDLE || previous !== this.target.GetTargetable()))
    {
      const observer = this.turretMovementObserver ? this.turretMovementObserver.GetObserver() : null;
      const contract = getRegisteredConstructor("ITr2AudEmitter");
      const emitter = contract ? BeClasses.DynamicCast(observer, contract) : null;
      if (emitter) emitter.SendEvent(this.idleToTargetingMovementAudioEvent);
    }
    this.SetTargetScale();
    return accepted;
  }

  /**
   * The object currently being targeted, or null.
   *
   * @implemented
   * @carbon
   * @returns {ITriTargetable|null} The target object.
   */
  GetTargetObject()
  {
    return this.target.GetTargetable();
  }

  /**
   * Rescales the firing effect from the target's radius, passing -1 when there
   * is no target.
   *
   * @implemented
   * @carbon
   */
  SetTargetScale()
  {
    if (this.firingEffect) this.firingEffect.SetScaleByRadius(this.target.GetRadius());
  }

  /**
   * The live turret record list; the records are mutated in place by
   * UpdateTurretTransforms, so this is not a snapshot.
   *
   * @returns {Array<EveTurretSetSingleTurretData>} The turret records.
   */
  GetTurrets()
  {
    return this._turrets;
  }

  /**
   * Stores a scale-free locator matrix without orthogonalizing its axes
   * (EveTurretSet.cpp:1784; TriMath.cpp:683). New SingleTurretData records
   * get their sequencer from InitializeAnimation rather than Carbon's per-branch
   * CMF/Granny allocation; no second transform convention is used.
   *
   * @adapted no Granny or CMF SDK here: a new turret record gets its sampler from InitializeAnimation, called for each
   *   record added. The index is coerced with Number(turretIndex) >>> 0; returns false for an index at or above
   *   MAX_TURRETS_PER_SET and true otherwise, where Carbon returns void. Added: visibleCount is set to the record count
   * @carbon
   * @param {number} turretIndex The turret index, read as an unsigned 32-bit integer.
   * @param {mat4} localMatrix The locator matrix.
   * @returns {boolean} False when the index is at or above MAX_TURRETS_PER_SET; otherwise true.
   */
  SetLocalTransform(turretIndex, localMatrix)
  {
    const index = Number(turretIndex) >>> 0;
    if (index >= EveTurretSet.MAX_TURRETS_PER_SET) return false;
    while (this._turrets.length <= index)
    {
      this._turrets.push(EveTurretSet._CreateTurretData());
      this.InitializeAnimation();
      this.PlayAnimation(this._turrets.length - 1, "", "Active");
    }
    const turret = this._turrets[index];
    mat4.copy(turret.localMatrix, localMatrix);
    for (let column = 0; column < 3; column++)
    {
      const at = column * 4;
      const length = Math.sqrt(localMatrix[at] * localMatrix[at] + localMatrix[at + 1] * localMatrix[at + 1] + localMatrix[at + 2] * localMatrix[at + 2]);
      if (length > 0) for (let axis = 0; axis < 3; axis++) turret.localMatrix[at + axis] /= length;
    }
    // Carbon Decompose (Matrix.cpp:225-268) preserves the nonunit quaternion
    // from a sheared basis; getRotation would normalize it.
    mat4.decomposeCarbon(turret.localMatrix, EveTurretSet._localRotation,
      EveTurretSet._localTranslation, EveTurretSet.scratch.vec3_0);
    quat.copy(turret.localQuaternion, EveTurretSet._localRotation);
    vec4.set(turret.localPosition, EveTurretSet._localTranslation[0], EveTurretSet._localTranslation[1], EveTurretSet._localTranslation[2], 1);
    turret.valid = false;
    if (this.generatedDistributedAmbientEffect) this.generatedDistributedAmbientEffect.UpdateInstance(index, EveTurretSet._unitScale, turret.localQuaternion, EveTurretSet._localTranslation);
    this.visibleCount = this._turrets.length;
    return true;
  }

  /**
   * Stores the hull transform and immediately recomputes every turret's world
   * matrix from it.
   *
   * @param {mat4} transform The hull's world transform.
   */
  SetParentTransform(transform)
  {
    mat4.copy(this._parentData.transform, transform);
    this.UpdateTurretTransforms(transform);
  }

  /**
   * Recomputes each turret's world matrix as the parent transform applied to its
   * local matrix and marks the record valid.
   *
   * @implemented
   * @carbon
   * @param {mat4} parentTransform The hull's world transform.
   */
  UpdateTurretTransforms(parentTransform)
  {
    for (const turret of this._turrets)
    {
      mat4.multiply(turret.worldMatrix, parentTransform, turret.localMatrix);
      turret.valid = true;
    }
  }

  /**
   * The index of the turret whose world up axis points most directly at its
   * nearest damage locator, or 0 when no valid turret is found. This JS
   * convenience wraps native GetClosestTurretAndLocator (cpp:3252).
   *
   * @adapted The closest portable turret is selected from its world up-axis and the target tracking position.
   * @returns {number} The turret index.
   */
  GetClosestTurret()
  {
    return this._GetClosestTurretAndLocator().turret;
  }

  /**
   * Convenience update that runs the synchronous then asynchronous phase against
   * the stored parent transform.
   *
   * Adapted: This combined browser convenience update runs Carbon's explicit synchronous and asynchronous phases in order.
   *
   * @param {EveUpdateContext} context The frame's update context.
   * @returns {boolean} Always true.
   */
  Update(context)
  {
    this.UpdateSyncronous(context);
    this.UpdateAsyncronous(context, this._parentData);
    return true;
  }

  /**
   * Runs the synchronous phase: while a looping effect fires it re-picks the
   * turret and locator every two seconds, then updates firing, ambient content, the target and movement observer in
   * native order. The existing sampler is driven by JS update deltas;
   * same-frame retarget scheduling remains an open required-update clock gate.
   *
   * @adapted The existing sampler and explicit phase calls replace native renderer-clock task dispatch.
   * @param {object} context Owner update context.
   * @param {ArrayLike<number>} _parentMatrix Unused parent transform in this resource notification path.
   * @returns {boolean|undefined} True after a full update; nothing when destroyed or without turrets.
   * @carbon
   */
  UpdateSyncronous(context, _parentMatrix)
  {
    if (this._destroyed) return;
    // Renew before any cached-bound or empty-turret early return. Expiry may
    // have cleared the geometry while its authored path remains available.
    if (!this.geometryResource && this.geometryResPath) this.InitializeGeometryResource();
    if (this.geometryResource) this.geometryResource.IsGood(this);
    if (!this._turrets.length) return;
    if (this.UpdateLOD(context))
    {
      this.InitializeGeometryResource();
      if (this.firingEffect) this.firingEffect.SetDisplaySourceObject(this.lodLevel === EveTurretSet.LOD.LOD_DISABLED || this.lodLevel === EveTurretSet.LOD.LOD_HIGHEST);
    }
    const deltaTime = context.GetDeltaT();
    if (this.firingEffect)
    {
      if (this._activeTurret !== EveTurretSet.INVALID_INDEX && this.firingEffect.IsLooping() && this.state === EveTurretSet.State.STATE_FIRING)
      {
        this._recheckTimeLeft -= deltaTime;
        if (this._recheckTimeLeft < 0)
        {
          const pair = this._GetClosestTurretAndLocator();
          if (pair.turret !== this._activeTurret || pair.locator !== this.target.GetLocator()) this.SetupFiringState();
          this._recheckTimeLeft = 2;
        }
      }
      this.firingEffect.UpdateSynchronous(context);
    }
    vec3.set(EveTurretSet._sourcePosition, this._parentData.transform[12], this._parentData.transform[13], this._parentData.transform[14]);
    if (this.firingEffect) this.firingEffect.GetStartPosition(EveTurretSet._sourcePosition);
    const ambientEffect = this.GetAmbientEffectOrGeneratedEffect();
    if (ambientEffect)
    {
      // Carbon EveTurretSet.cpp:1271-1274: a fresh EveChildUpdateParams.
      const params = this._syncParams.Copy(EveTurretSet._freshParams);
      params.isVisible = this.IsAmbientVisible();
      mat4.multiply(params.localToWorldTransform, this._parentData.transform, this._ambientOffsetMatrix);
      ambientEffect.UpdateSyncronous(context, params);
    }
    this.target.Update(deltaTime, EveTurretSet._sourcePosition);
    if (this.turretMovementObserver && this._turrets.length) this.turretMovementObserver.Update(this._turrets[0].worldMatrix);
    return true;
  }

  /**
   * Runs the asynchronous phase: recomputes the turret world matrices, ramps the
   * tracking influence through its fade-in and fade-out delays, pushes the
   * target position into each valid turret's tracking pose in that turret's
   * local space, then hands the firing effect its end position and per-muzzle
   * world transforms.
   *
   * @adapted JS update deltas replace the renderer animation clock; the sampler modifier phase owns pose aiming.
   * @carbon
   * @param {EveUpdateContext} context The frame's update context; supplies the delta time.
   * @param {IEveSpaceObject2ParentData} parentData The parent's data, copied.
   * @returns {boolean} Always true.
   */
  UpdateAsyncronous(context, parentData)
  {
    this._boneOffsets.AdvanceFrame();
    const deltaTime = context.GetDeltaT();
    this._animationTime += Math.max(0, deltaTime);
    // The outgoing parent transform becomes m_shipTransformPrev, then the record is copied by value (cpp:1405-1408).
    mat4.copy(this._shipTransformPrev, this._parentData.transform);
    IEveSpaceObject2ParentData.Copy(this._parentData, parentData);
    if (!this._turrets.length) return true;
    this.UpdateTurretTransforms(parentData.transform);
    if (this._trackingInfluenceDelta !== 0)
    {
      this.trackingInfluence += this._trackingInfluenceDelta * deltaTime;
      if (this.trackingInfluence > this.maxTrackingTime)
      {
        this.trackingInfluence = this.maxTrackingTime;
        this._trackingInfluenceDelta = 0;
      }
      else if (this.trackingInfluence < 0)
      {
        this.trackingInfluence = 0;
        this._trackingInfluenceDelta = 0;
      }
    }
    if (this._delayToFadeOutTracking > 0)
    {
      this._delayToFadeOutTracking -= deltaTime;
      if (this._delayToFadeOutTracking <= 0)
      {
        this._delayToFadeOutTracking = 0;
        this._trackingInfluenceDelta = -1;
      }
    }
    if (this._delayToFadeInTracking > 0)
    {
      this._delayToFadeInTracking -= deltaTime;
      if (this._delayToFadeInTracking <= 0)
      {
        this._delayToFadeInTracking = 0;
        this._trackingInfluenceDelta = 1;
      }
    }
    this.UpdateSingleTurrets();
    if (this.firingEffect)
    {
      if (this._activeTurret !== EveTurretSet.INVALID_INDEX)
      {
        for (let muzzle = 0; muzzle < this.firingEffect.GetPerMuzzleEffectCount(); muzzle++)
          this.firingEffect.SetMuzzleTransform(muzzle, this.GetFiringBoneWorldTransform(muzzle, EveTurretSet._muzzleTransform));
        this._firingEffectMuzzlePosSet = true;
      }
      this.firingEffect.SetEndPosition(this.target.GetTargetPosition());
      if (this.firingEffect.UpdateAsynchronous(context))
      {
        // cpp:1481-1493: first actual fire without an active mount uses the
        // parent only once, after the firing module reports it has started.
        if (!this._firingEffectMuzzlePosSet)
        {
          for (let muzzle = 0; muzzle < this.firingEffect.GetPerMuzzleEffectCount(); muzzle++)
            this.firingEffect.SetMuzzleTransform(muzzle, this._parentData.transform);
          this._firingEffectMuzzlePosSet = true;
        }
        this.firingEffect.SetDisplayDestObject(this.target.ShowDestObject());
      }
    }
    const ambientEffect = this.GetAmbientEffectOrGeneratedEffect();
    if (ambientEffect)
    {
      // Carbon EveTurretSet.cpp:1499-1502: a fresh EveChildUpdateParams.
      const params = this._asyncParams.Copy(EveTurretSet._freshParams);
      params.isVisible = this.display;
      mat4.multiply(params.localToWorldTransform, this._parentData.transform, this._ambientOffsetMatrix);
      ambientEffect.UpdateAsyncronous(context, params);
    }
    return true;
  }

  /**
   * Registers firing and ambient quad content (cpp:3662-3673).
   *
   * @implemented
   * @carbon
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    if (this.firingEffect) this.firingEffect.RegisterWithQuadRenderer(quadRenderer);
    const ambientEffect = this.GetAmbientEffectOrGeneratedEffect();
    if (ambientEffect) ambientEffect.RegisterWithQuadRenderer(quadRenderer);
  }

  /**
   * Forwards visible turret quad content, applying the ambient clip gate (cpp:3677-3694).
   *
   * @implemented
   * @carbon
   * @param {TriFrustum} frustum The frame's frustum.
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   */
  AddQuadsToQuadRenderer(frustum, quadRenderer)
  {
    if (!this.display) return;
    if (this.firingEffect) this.firingEffect.AddQuadsToQuadRenderer(frustum, quadRenderer);
    const ambientEffect = this.GetAmbientEffectOrGeneratedEffect();
    if (this.IsAmbientVisible() && ambientEffect) ambientEffect.AddQuadsToQuadRenderer(frustum, quadRenderer);
  }

  /**
   * Collects this visible turret and its effects (cpp:2022-2049). JS returns
   * the supplied array; the borrowed hull SH coefficients retain native lifetime.
   *
   * @adapted
   * @carbon
   * @param {Array} out The list the renderables are appended to.
   * @param {Float32Array|null} shLighting The hull's SH coefficients, kept for GetPerObjectData.
   * @returns {Array} out
   */
  GetRenderables(out, shLighting)
  {
    this._parentShLighting = null;
    if (!this.display) return out;
    if (this.geometryResource && this.visibleCount && this.turretEffect)
    {
      this._parentShLighting = shLighting;
      out.push(this);
    }
    if (this.displayEffects && this.firingEffect) this.firingEffect.GetRenderables(out);
    const ambientEffect = this.GetAmbientEffectOrGeneratedEffect();
    if (this.IsAmbientVisible() && ambientEffect) ambientEffect.GetRenderables(out);
    return out;
  }

  /**
   * Native ambient visibility (cpp:428): clipping suppresses the effect.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Whether the ambient effect is drawn.
   */
  IsAmbientVisible()
  {
    return this.display && this.displayEffects && Math.abs(this._parentData.clipRadiusSq) < 0.05;
  }

  /**
   * Culls each turret's world sphere and preserves maximum pixel diameter over
   * views (EveTurretSet.cpp:1945-2010). JS forwards effect visibility through
   * existing scene contracts. Raytracing mesh/skeleton updates remain unsupported.
   *
   * @adapted Ours: asks IsGood, which renews the device resource. No raytracing update: the browser GPU APIs have none.
   * @carbon
   * @param {EveUpdateContext} context The frame's update context; supplies the frustum.
   */
  UpdateVisibility(context)
  {
    this._parentShLighting = null;
    this.visibleCount = 0;
    if (!this.display) return;
    // Registers with trinity on first use and renews it (Tr2DeviceResource.IsGood). GetBatches draws from the instance buffer preparing builds.
    this.IsGood();
    const frustum = context.GetFrustum();
    for (const turret of this._turrets)
    {
      vec4.copy(EveTurretSet._visibilitySphere, this.boundingSphere);
      this.GetDynamicBounds(turret, EveTurretSet._visibilitySphere, null, null);
      BoundingSphereTransform(turret.worldMatrix, EveTurretSet._visibilitySphere);
      turret.visible = frustum.IsSphereVisible(EveTurretSet._visibilitySphere);
      if (turret.visible)
      {
        this.visibleCount++;
        this.estimatedPixelDiameter = Math.max(this.estimatedPixelDiameter, frustum.GetPixelSizeAccross(EveTurretSet._visibilitySphere));
      }
    }
    if (this.displayEffects && this.firingEffect) this.firingEffect.UpdateVisibility(context);
    const lod = this.lodLevel === EveTurretSet.LOD.LOD_EMPTY ? Tr2Lod.TR2_LOD_LOW
      : this.lodLevel === EveTurretSet.LOD.LOD_INVALID ? Tr2Lod.TR2_LOD_UNSPECIFIED : Tr2Lod.TR2_LOD_HIGH;
    const ambientEffect = this.GetAmbientEffectOrGeneratedEffect();
    if (ambientEffect) ambientEffect.UpdateVisibility(context, this._parentData.transform, lod);
  }

  /**
   * Registers the shadow component, then mapped firing/ambient entities while
   * displayed (EveTurretSet.cpp:208-224).
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry && this.display)
    {
      registry.RegisterComponent(EveComponentType.ShadowCaster, this);
      const firing = this.firingEffect;
      if (firing && blue.classes.QueryThisInterface(firing, EveEntity, firing.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) !== null) firing.Register(registry);
      const ambient = this.GetAmbientEffectOrGeneratedEffect();
      if (ambient && blue.classes.QueryThisInterface(ambient, EveEntity, ambient.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) !== null) ambient.Register(registry);
    }
  }

  /**
   * Unregisters mapped firing/ambient entities without a display check.
   * EveEntity removes this owner's own components first (cpp:227-243).
   *
   * @implemented
   * @carbon
   */
  UnRegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry)
    {
      const firing = this.firingEffect;
      if (firing && blue.classes.QueryThisInterface(firing, EveEntity, firing.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) !== null) firing.UnRegister(registry);
      const ambient = this.GetAmbientEffectOrGeneratedEffect();
      if (ambient && blue.classes.QueryThisInterface(ambient, EveEntity, ambient.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) !== null) ambient.UnRegister(registry);
    }
  }

  /**
   * Carbon EveTurretSet::HasTransparentBatches: instanced turrets are opaque.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always false.
   */
  HasTransparentBatches()
  {
    return false;
  }

  /**
   * Emits the native opaque instanced draw (cpp:2065-2110). JS realizes cold
   * LOD allocations through the existing Trinity allocator because resource
   * decoding cannot reach the AL. The explicit two-stream batch prevents
   * generic realization from overwriting its instance data. Returns commit status.
   *
   * @adapted Ours: asks the effect IsGood too and creates the LOD's allocations at first draw. Returns false when
   *   nothing is drawn and otherwise what Commit returns, where Carbon returns void.
   * @carbon
   * @param {ITriRenderBatchAccumulator} batches The accumulator that receives the batch.
   * @param {number} batchType A TriBatchType value; only opaque draws.
   * @param {Tr2PerObjectData} perObjectData The per-object data set on the batch.
   * @param {number} _reason A Tr2RenderReason value; unused.
   * @returns {boolean} False when nothing is drawn; otherwise what Commit returns.
   */
  GetBatches(batches, batchType, perObjectData, _reason)
  {
    if (batchType !== TriBatchType.TRIBATCHTYPE_OPAQUE || !this.display || !this.visibleCount || !this._instanceBuffer.IsValid()) return false;
    const geometry = this.geometryResource;
    // Ask both before drawing, so neither is left unrenewed while the other loads.
    let good = true;
    if (!geometry || !geometry.IsGood()) good = false;
    if (!this.turretEffect || !this.turretEffect.IsGood()) good = false;
    if (!good) return false;
    const lod = geometry.GetMeshLod__LodIndex(0, 0);
    if (!lod || !CreateLodAllocations(geometry, 0, lod, Tr2RenderContext_GetMainThreadRenderContext())) return false;
    const batch = new Tr2RenderBatch();
    batch.SetMaterial(this.turretEffect);
    batch.SetGeometry__AllocationSecondStream(this._vertexDeclHandle, lod.vertexAllocation, this._instanceBuffer, lod.indexAllocation);
    batch.SetPerObjectData(perObjectData);
    batch.SetDrawIndexedInstanced(TriGeometryRes.getLodPrimitiveCount(lod) * 3, this.visibleCount,
      lod.indexAllocation.GetStartIndex(), lod.vertexAllocation.GetOffset() / lod.vertexAllocation.GetStride(),
      this._instanceBuffer.GetOffset() / this._instanceBuffer.GetStride());
    return batch.IsValid() ? batches.Commit(batch) : false;
  }

  /**
   * Carbon EveTurretSet::GetSortValue: opaque turret instances use key one.
   *
   * @implemented
   * @carbon
   * @returns {number} Always 1.
   */
  GetSortValue()
  {
    return 1;
  }

  /**
   * Carbon EveTurretSet::IsCastingShadow (cpp:2022-2051): after the
   * display/geometry (cpp:2024) and reflection-reason (cpp:2029) early-outs -
   * which do NOT write the out-param, so a stale previous-caster value
   * survives at the scene call sites (EveSpaceScene.cpp:2391/2517) - the
   * SET-level bounding sphere is transformed by EVERY turret's world matrix
   * (including invisible ones - no per-turret visibility gate, unlike
   * UpdateVisibility cpp:2070-2088), gated on transformed radius > 0, culled
   * with shadowFrustum.IsVisible, and the MAX GetSizeInShadow accumulates.
   * Returns sizeInShadow > 5 (the swarm uses 15). Carbon's float& out-param
   * becomes the optional trailing length-1 array (out-params last).
   *
   * @adapted The length-1 out array replaces the float& out-param; the shadow math is ported, including exactly which paths write the out value.
   * @carbon
   * @param {TriFrustum} cameraFrustum The camera frustum.
   * @param {IEveShadowFrustum} shadowFrustum The shadow frustum to test against.
   * @param {number} renderReason A Tr2RenderReason value; a reflection casts nothing.
   * @param {Array<number>|null} sizeInShadowOut Receives the largest pixel size in the shadow map.
   * @returns {boolean} True when the largest size is above 5.
   */
  IsCastingShadow__ShadowFrustum(cameraFrustum, shadowFrustum, renderReason, sizeInShadowOut = null)
  {
    if (!this.display || !this.geometryResource)
    {
      return false;
    }
    if (renderReason === Tr2RenderReason.TR2RENDERREASON_REFLECTION)
    {
      return false;
    }

    let sizeInShadow = 0;
    if (sizeInShadowOut)
    {
      sizeInShadowOut[0] = 0;
    }
    for (const turret of this.GetTurrets())
    {
      const sphere = EveTurretSet._shadowSphereScratch;
      vec4.copy(sphere, this.boundingSphere);
      BoundingSphereTransform(turret.worldMatrix, sphere);
      if (sphere[3] > 0 && shadowFrustum.IsVisible(cameraFrustum, sphere))
      {
        sizeInShadow = Math.max(sizeInShadow, shadowFrustum.GetSizeInShadow(sphere));
        if (sizeInShadowOut)
        {
          sizeInShadowOut[0] = sizeInShadow;
        }
      }
    }
    return sizeInShadow > 5;
  }

  /**
   * Native shadow draw (cpp:2113-2147), always mesh0/LOD0 regardless of pixel
   * size. JS realizes cold geometry through the shared Trinity allocator and
   * returns commit status; native commits without the opaque validity check.
   *
   * @adapted Ours: asks the effect IsGood too and creates the LOD's allocations at first draw. Returns false when
   *   nothing is drawn and otherwise what Commit returns, where Carbon returns void.
   * @carbon
   * @param {ITriRenderBatchAccumulator} batches The accumulator that receives the batch.
   * @param {Tr2PerObjectData|null} perObjectData The per-object data set on the batch.
   * @param {number} _shadowPixelSize Unused.
   * @returns {boolean} False when nothing is drawn; otherwise what Commit returns.
   */
  GetShadowBatches(batches, perObjectData, _shadowPixelSize)
  {
    if (!this.display || !this.visibleCount || !this._instanceBuffer.IsValid()) return false;
    const geometry = this.geometryResource;
    // Ask both before drawing, so neither is left unrenewed while the other loads.
    let good = true;
    if (!geometry || !geometry.IsGood()) good = false;
    if (!this.turretEffect || !this.turretEffect.IsGood()) good = false;
    if (!good) return false;
    const lod = geometry.GetMeshLod__LodIndex(0, 0);
    if (!lod || !CreateLodAllocations(geometry, 0, lod, Tr2RenderContext_GetMainThreadRenderContext())) return false;
    const batch = new Tr2RenderBatch();
    batch.SetMaterial(this.turretEffect);
    batch.SetGeometry__AllocationSecondStream(this._vertexDeclHandle, lod.vertexAllocation, this._instanceBuffer, lod.indexAllocation);
    batch.SetPerObjectData(perObjectData);
    batch.SetDrawIndexedInstanced(TriGeometryRes.getLodPrimitiveCount(lod) * 3, this.visibleCount,
      lod.indexAllocation.GetStartIndex(), lod.vertexAllocation.GetOffset() / lod.vertexAllocation.GetStride(),
      this._instanceBuffer.GetOffset() / this._instanceBuffer.GetStride());
    return batches.Commit(batch);
  }

  /**
   * Carbon EveTurretSet::GetPerObjectData (cpp:2275-2518): early-outs on a
   * missing/bad geometry resource RETURN NULL - and the cascade path stores
   * that null and still calls GetShadowBatches with it (EveSpaceScene.cpp:
   * 717/727), so a null per-object record on a batch is legal. The
   * EveTurretSetPerObjectData fill includes the ship matrices, compacted
   * per-visible turret SRT arrays, and the SH/clip PS block (cpp:2300-2511).
   * JS uses canonical RawData records and concatenates the existing sampler
   * palettes into the shared Float4x3 ring, with one upload per frame.
   *
   * @adapted JavaScript has no structs, so the constants are set by name on RawData records. The palette is a retained
   *   Float32Array sized for the visible turrets, filled from the sampler's mesh-bone matrices, where Carbon allocates
   *   from the accumulator for every turret and multiplies inverse bind by world per bone. Ours: where the backend has
   *   bone blocks the record carries the palette as one and both bone offsets are 0.
   * @carbon
   * @param {ITriRenderBatchAccumulator} accumulator The accumulator the constant data is allocated from.
   * @returns {object|null} The { vs, ps } record, with the bone block when one is used; null without good geometry.
   */
  GetPerObjectData(accumulator)
  {
    if (!this.geometryResource || !this.geometryResource.IsGood() || this.geometryResource.GetMeshCount() < 1)
    {
      return null;
    }

    const vs = accumulator.Alloc("EveTurretSetVSData");
    const ps = accumulator.Alloc("EveTurretSetPSData");
    const parent = this._parentData;
    let blockPalette = null, blockCount = 0;

    // Carbon cpp:2305-2309.
    vs.SetAndTranspose("shipMatrix", parent.transform);
    vs.SetAndTranspose("prevShipMatrix", this._shipTransformPrev);
    vs.Set("baseCutoffData", [ this.bottomClipHeight, 0, 0, 0 ]);

    if (this._turrets.length)
    {
      // The shader's bone-index mapping is shared by every turret of the set;
      // three bones is Carbon's default when no skeleton mapping is present.
      const boneCount = this._skeletonBoneIndices.length || EveTurretSet.DEFAULT_BONES_PER_TURRET;

      // Only VISIBLE turrets consume a slot, and the array is filled densely -
      // the unwritten tail deliberately keeps whatever the arena held
      // (cpp:2322-2341).
      let turretIndex = 0;
      for (const turret of this._turrets)
      {
        if (turret.visible === false)
        {
          continue;
        }
        if (turret.valid)
        {
          vs.SetIndex("turretRotation", turretIndex, turret.localQuaternion);
          vs.SetIndex("turretTranslation", turretIndex, turret.localPosition);
        }
        else
        {
          vs.SetIndex("turretTranslation", turretIndex, EveTurretSet._invalidTranslation);
          vs.SetIndex("turretRotation", turretIndex, EveTurretSet._invalidRotation);
        }
        turretIndex++;
      }

      if (this._boneOffsets.GetCurrentFrameOffset() === Tr2RingBufferOffsets.INVALID_OFFSET && turretIndex)
      {
        const count = turretIndex * boneCount;
        if (!this._boneTransforms || this._boneTransforms.length !== count * 12)
          this._boneTransforms = new Float32Array(count * 12); // alloc: the palette, reused while the bone count is unchanged
        let offset = 0;
        for (const turret of this._turrets)
        {
          if (!turret.visible) continue;
          if (turret.valid && turret.sequencer && this._skeletonBoneIndices.length)
            this._boneTransforms.set(turret.sequencer.GetMeshBoneMatrixList(), offset);
          else
          {
            this._boneTransforms.fill(0, offset, offset + boneCount * 12);
            for (let bone = 0; bone < boneCount; bone++)
            {
              const at = offset + bone * 12;
              this._boneTransforms[at] = this._boneTransforms[at + 5] = this._boneTransforms[at + 10] = 1;
            }
          }
          offset += boneCount * 12;
        }
        const ring = Tr2RingBuffer.GetInstance("Float4x3", 48, Tr2RenderContext_GetMainThreadRenderContext());
        this._boneOffsets.UploadTransforms(ring, this._boneTransforms, count);
      }
      // A bone block is per object, so both palettes read from its start.
      const blockCapacity = Tr2RenderContext_GetMainThreadRenderContext().GetCaps().BONE_BLOCK_CAPACITY;
      vs.Set("currentBoneOffset", [ blockCapacity ? 0 : this._boneOffsets.GetCurrentFrameOffset() ]);
      vs.Set("prevBoneOffset", [ blockCapacity ? 0 : this._boneOffsets.GetPreviousFrameOffset() ]);
      if (blockCapacity && turretIndex && Tr2PerObjectData.fitsBoneBlock(turretIndex * boneCount, blockCapacity, "EveTurretSet"))
      {
        blockPalette = this._boneTransforms;
        blockCount = turretIndex * boneCount;
      }
      vs.Set("turretSetData", [ boneCount, 0, 0, 0 ]);

      // ps data (cpp:2394-2404)
      ps.Set("shipData", parent.shipData);
      const clipCenter = parent.clipSphereCenter;
      ps.Set("clipData1", [ clipCenter[0], clipCenter[1], clipCenter[2], parent.clipRadiusSq ]);
      ps.Set("clipRadius2Sq", [ parent.clipRadius2Sq ]);

      // The hull's coefficients when it published any, zeroes otherwise.
      for (let index = 0; index < EveTurretSet.SH_COEFFICIENT_COUNT; index++)
      {
        const source = this._parentShLighting
          ? this._parentShLighting.subarray(index * 4, index * 4 + 4)
          : EveTurretSet._zero4;
        ps.SetIndex("shLightingCoefficients", index, source);
      }
    }

    return blockPalette ? { vs, ps, boneBlock: blockPalette, boneBlockCount: blockCount } : { vs, ps };
  }

  /**
   * Carbon EveTurretSet::GetShadowPerObjectData (cpp:2520-2523): pure
   * forward to GetPerObjectData.
   *
   * @implemented
   * @carbon
   * @param {ITriRenderBatchAccumulator|null} accumulator The accumulator the constant data is allocated from.
   * @returns {object|null} What GetPerObjectData returns.
   */
  GetShadowPerObjectData(accumulator = null)
  {
    return this.GetPerObjectData(accumulator);
  }

  /**
   * Carbon EveTurretSet::PushRtGeometry (EveTurretSet.h:166).
   *
   * @notImplemented no ray-tracing manager: Tr2RaytracingManager is generated only
   * @param {object} rtManager The Tr2RaytracingManager.
   * @carbon
   */
  PushRtGeometry(rtManager)
  {
    throw new Error("EveTurretSet.PushRtGeometry is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon SetupFiringState (EveTurretSet.cpp:2959): JS sampler controls replace
   * Granny animation controls. Renderer-clock and hourly-rebase ownership
   * remain an open required-update gate.
   * Establishes everything one shot needs: the firing turret and locator, the
   * advanced cycling fire position, the random firing delay, the fire animation
   * on the chosen turret, the target's impact timing derived from the effect's
   * duration and peak time, and the ambient controller's turret state. Returns
   * false when deactivated. INVALID/default retain the previous active mount;
   * valid predecessor states preserve native target-call/active-assignment order.
   *
   * @adapted not yet ported: the CCP_LOGERR when asked to fire while deactive.
   * @carbon
   * @returns {boolean} False when deactivated; otherwise true.
   */
  SetupFiringState()
  {
    if (this.state === EveTurretSet.State.STATE_DEACTIVE) return false;
    const pair = this._GetClosestTurretAndLocator();
    if (this.maxCyclingFirePos > 1)
    {
      this.currentCyclingFiresPos += this.cyclingFireGroupCount;
      if (this.currentCyclingFiresPos >= this.maxCyclingFirePos * this.cyclingFireGroupCount) this.currentCyclingFiresPos = 0;
    }
    this._CalcRandomDelay();
    const effectTotalTime = this.firingEffect ? this.firingEffect.GetFiringDuration() : 0;
    const effectPeakTime = this.firingEffect ? this.firingEffect.GetFiringPeakTime() : 0;
    const transform = this._parentData.transform;
    const source = vec3.set(EveTurretSet._fireSource, transform[12], transform[13], transform[14]);
    const locator = pair.locator;
    const activeTurret = pair.turret;
    if (this.state === EveTurretSet.State.STATE_IDLE || this.state === EveTurretSet.State.STATE_RELOADING)
    {
      this.randomFiringDelay += this.maxTrackingTime;
      this._delayToFadeInTracking = 0.0001;
    }
    if (this.state === EveTurretSet.State.STATE_IDLE || this.state === EveTurretSet.State.STATE_RELOADING ||
      this.state === EveTurretSet.State.STATE_TARGETING || this.state === EveTurretSet.State.STATE_FIRING)
    {
      const fireName = this._GetFireAnimationName();
      this._turrets.forEach((_turret, index) => this.PlayAnimation(index, index === activeTurret ? fireName : "", "Active", this.randomFiringDelay));
      if (this.state === EveTurretSet.State.STATE_TARGETING || this.state === EveTurretSet.State.STATE_FIRING)
      {
        this._activeTurret = activeTurret;
        this.target.StartFireAtLocator(locator, this.randomFiringDelay + effectPeakTime, effectTotalTime - effectPeakTime, source);
      }
      else
      {
        this.target.StartFireAtLocator(locator, this.randomFiringDelay + effectPeakTime, effectTotalTime - effectPeakTime, source);
        this._activeTurret = activeTurret;
      }
    }
    const ambient = this.GetAmbientEffectOrGeneratedEffect();
    if (ambient)
    {
      ambient.SetControllerVariable("TurretState", this.state === EveTurretSet.State.STATE_FIRING ? EveTurretSet.State.STATE_TARGETING : this.state);
      this.SetAmbientEffectControllerVariableOnInstance(this._activeTurret, "TurretState", EveTurretSet.State.STATE_FIRING);
      this.SetAmbientEffectControllerVariableOnInstance(this._activeTurret, "FiringDelay", this.randomFiringDelay);
    }
    return true;
  }

  /**
   * Carbon GetFireAnimationName (EveTurretSet.cpp:2710-2721): "Fire", or past
   * the first cycle position "Fire0" followed by the character '0' + the cycle
   * index. Carbon appends a char, so an index of 10 or more gives ':' and on,
   * not a second digit.
   *
   * @implemented
   * @returns {string} The fire animation name.
   * @carbon
   */
  _GetFireAnimationName()
  {
    let name = "Fire";
    if (this.currentCyclingFiresPos > 0)
    {
      name += "0";
      name += String.fromCharCode(48 + Math.trunc(this.currentCyclingFiresPos / this.cyclingFireGroupCount));
    }
    return name;
  }

  /**
   * Carbon CalcRandomDelay (EveTurretSet.cpp:3226-3237): a random share of the
   * shot time variance when useRandomFiringDelay is set, otherwise zero.
   * Random draws delegate to the matching generator in global/math/random.js.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  _CalcRandomDelay()
  {
    this.randomFiringDelay = this.useRandomFiringDelay ? this.GetShotTimeVariance() * carbonRandom.triFloatRandom01() : 0;
  }

  /**
   * Carbon GetClosestTurretAndLocator (EveTurretSet.cpp:3252-3324). Picks the
   * turret whose up axis best aligns with its nearest damage locator and, when
   * chooseRandomLocator is set, re-picks the turret against a random valid
   * locator instead; falls back to turret 0.
   *
   * The up axis is TransformNormal((0,1,0), worldMatrix), the matrix's second
   * row, unnormalised as in Carbon, so a scaled mount weighs its dot product by
   * that scale. The locator position starts at the turret position (cpp:3270),
   * so a target without a locator gives a zero direction.
   *
   * @adapted Carbon's two reference outputs are returned as one shared pair
   *   record, valid until the next call; an empty set returns INVALID_INDEX / -1
   *   where Carbon returns false.
   * @returns {{turret: number, locator: number}} The shared pair record.
   * @carbon
   */
  _GetClosestTurretAndLocator()
  {
    const pair = EveTurretSet._closestPair;
    pair.turret = EveTurretSet.INVALID_INDEX;
    pair.locator = -1;
    if (!this._turrets.length) return pair;
    let closestAngle = -1;
    for (let index = 0; index < this._turrets.length; index++)
    {
      const turret = this._turrets[index];
      if (!turret.valid) continue;
      const transform = turret.worldMatrix;
      vec3.set(EveTurretSet._turretPosition, transform[12], transform[13], transform[14]);
      vec3.copy(EveTurretSet._locatorPosition, EveTurretSet._turretPosition);
      const locator = this.target.FindClosestLocator(EveTurretSet._turretPosition, EveTurretSet._locatorPosition);
      vec3.subtract(EveTurretSet._targetDirection, EveTurretSet._locatorPosition, EveTurretSet._turretPosition);
      if (vec3.squaredLength(EveTurretSet._targetDirection)) vec3.normalize(EveTurretSet._targetDirection, EveTurretSet._targetDirection);
      vec3.set(EveTurretSet._turretUp, transform[4], transform[5], transform[6]);
      const angle = vec3.dot(EveTurretSet._turretUp, EveTurretSet._targetDirection);
      if (angle > closestAngle)
      {
        closestAngle = angle;
        pair.turret = index;
        pair.locator = locator;
      }
    }
    if (pair.turret !== EveTurretSet.INVALID_INDEX && this.chooseRandomLocator)
    {
      const transform = this._turrets[pair.turret].worldMatrix;
      vec3.set(EveTurretSet._turretPosition, transform[12], transform[13], transform[14]);
      const randomLocator = this.target.FindRandomValidLocator(EveTurretSet._turretPosition, EveTurretSet._locatorPosition);
      if (randomLocator !== pair.locator && randomLocator !== -1)
      {
        pair.locator = randomLocator;
        closestAngle = -1;
        for (let index = 0; index < this._turrets.length; index++)
        {
          const turret = this._turrets[index];
          if (!turret.valid) continue;
          const turretTransform = turret.worldMatrix;
          vec3.set(EveTurretSet._turretPosition, turretTransform[12], turretTransform[13], turretTransform[14]);
          vec3.subtract(EveTurretSet._targetDirection, EveTurretSet._locatorPosition, EveTurretSet._turretPosition);
          if (vec3.squaredLength(EveTurretSet._targetDirection)) vec3.normalize(EveTurretSet._targetDirection, EveTurretSet._targetDirection);
          vec3.set(EveTurretSet._turretUp, turretTransform[4], turretTransform[5], turretTransform[6]);
          const angle = vec3.dot(EveTurretSet._turretUp, EveTurretSet._targetDirection);
          if (angle > closestAngle)
          {
            closestAngle = angle;
            pair.turret = index;
          }
        }
      }
    }
    if (pair.turret === EveTurretSet.INVALID_INDEX) pair.turret = 0;
    return pair;
  }

  /**
   * Plays an animation on every turret and returns the longest duration
   * reported.
   *
   * @param {string} animation The one-shot animation; empty for none.
   * @param {string} loop The idle animation that follows, passed as PlayAnimation's animNameIdle.
   * @param {number} delay The delay before playback starts.
   * @returns {number} The longest duration.
   */
  _playAll(animation, loop, delay)
  {
    let duration = 0;
    for (let index = 0; index < this._turrets.length; index++) duration = Math.max(duration, this._playTurret(index, animation, loop, delay));
    return duration;
  }

  /**
   * Routes the existing internal call sites to native PlayAnimation.
   *
   * @param {number} index The turret index.
   * @param {string} animation The one-shot animation; empty for none.
   * @param {string} loop The idle animation that follows, passed as PlayAnimation's animNameIdle.
   * @param {number} delay The delay before playback starts.
   * @returns {number} What PlayAnimation returns.
   */
  _playTurret(index, animation, loop, delay)
  {
    return this.PlayAnimation(index, animation, loop, delay);
  }

  /**
   * The ambient effect in force: the authored one while in ambient-effect
   * editing mode, otherwise the generated distributed instance container when
   * one exists (cpp:434); no authored fallback outside editing mode.
   *
   * @implemented
   * @carbon
   * @returns {EveSpaceObjectChild|EveChildInstanceContainer|null} The ambient effect in force.
   */
  GetAmbientEffectOrGeneratedEffect()
  {
    return this.ambientEffectEditingMode ? this.ambientEffect : this.generatedDistributedAmbientEffect;
  }

  /**
   * Pushes the current state onto the ambient effect's TurretState controller
   * variable.
   */
  _setAmbientState()
  {
    const ambientEffect = this.GetAmbientEffectOrGeneratedEffect();
    if (ambientEffect) ambientEffect.SetControllerVariable("TurretState", this.state);
  }

  /**
   * A new SingleTurretData record (EveTurretSet.h:323-347), invalid and hidden until SetLocalTransform places it.
   * The CMF sequencer and pose are attached by InitializeAnimation.
   * @returns {EveTurretSetSingleTurretData} The record.
   */
  static _CreateTurretData()
  {
    // SetLocalTransform's fill (cpp:1713-1729) before the sequencer exists.
    const data = new EveTurretSetSingleTurretData();
    mat4.identity(data.worldMatrix);
    data.valid = false;
    data.visible = false;
    return data;
  }

  /** ImpactBehaviour::Type (EveTurretTarget.h:13-22), shared with EveTurretTarget. */
  static ImpactBehaviour = EveTurretTarget.ImpactBehaviour;

  /** @carbon */
  static LOD = {
    LOD_INVALID: 0,
    LOD_EMPTY: 1,
    LOD_HIGHEST: 2,
    LOD_DISABLED: 3,
  };

  /** EveTurretAiming::SystemBones (EveTurretAiming.h:13-31), shared with the aiming math. */
  static SystemBones = EveTurretAiming.SystemBones;

  /** @carbon */
  static State = {
    STATE_INVALID: 0,
    STATE_DEACTIVE: 1,
    STATE_IDLE: 2,
    STATE_TARGETING: 3,
    STATE_FIRING: 4,
    STATE_RELOADING: 5
  };

  static INVALID_INDEX = 0xffffffff;

  static MAX_TURRETS_PER_SET = 24;

  static _visibilitySphere = vec4.create();
  static _boundsPoint = vec3.create();
  static _boundsMin = vec3.create();
  static _boundsMax = vec3.create();

  static _boneTransform = mat4.create();
  static _lowLodTransform = mat4.create();
  static _muzzleTransform = mat4.create();
  static _turretPosition = vec3.create();
  static _targetDirection = vec3.create();
  static _turretUp = vec3.create();
  static _locatorPosition = vec3.create();
  static _zero = vec3.create();
  static _sourcePosition = vec3.create();
  static _fireSource = vec3.create();
  static _localTranslation = vec3.create();
  static scratch = { vec3_0: vec3.create() };

  static _localRotation = quat.create();
  static _unitScale = vec3.fromValues(1, 1, 1);
  static _inverseTurret = mat4.create();
  static _shadowSphereScratch = vec4.create();
  static _localTarget = vec3.create();
  static _directRotation = quat.create();
  static _launcherRotation = mat4.create();
  static _unitZ = vec3.fromValues(0, 0, 1);
  static _closestPair = { turret: EveTurretSet.INVALID_INDEX, locator: -1 };
  /** A never-written EveChildUpdateParams: the fresh construction each pass's scratch is reset to. */
  static _freshParams = new EveChildUpdateParams();

  /**
   * Carbon EveTurretSet::SingleTurretData (private, EveTurretSet.h:323-347).
   *
   * @carbon
   */
  static SingleTurretData = EveTurretSetSingleTurretData;

  /**
   * Carbon EveTurretSet::AnimationRequest (private, EveTurretSet.h:399-404).
   *
   * @carbon
   */
  static AnimationRequest = EveTurretSetAnimationRequest;


  /**
   * Carbon GetDescription (Tr2DeviceResource.h:33-38, TRINITYDEV): the resource's description
   * for device diagnostics.
   *
   * @adapted returned rather than written to an output string, as the other
   *   resource descriptions are (TriDebugResourceHelper.GetDescription).
   * @returns {string} "<Unknown>" unless a resource says otherwise.
   * @delegates Tr2DeviceResource#GetDescription
   */
  GetDescription()
  {
    return Tr2DeviceResource.prototype.GetDescription.call(this);
  }

  /**
   * Carbon PrepareResources (Tr2DeviceResource.cpp:21-33): creates the resource's device
   * objects through OnPrepareResources, but only while resource creation is
   * allowed - nothing is created in the middle of an attempted reset, and
   * that counts as success.
   *
   * @implemented
   * @returns {boolean} False when OnPrepareResources fails.
   * @delegates Tr2DeviceResource#PrepareResources
   */
  PrepareResources()
  {
    return Tr2DeviceResource.prototype.PrepareResources.call(this);
  }

  /**
   * Renews use and answers readiness, without preparing device objects.
   *
   * Use-driven device residency; Carbon retains resources until destruction.
   * @returns {boolean} Whether device resources are prepared.
   * @delegates Tr2DeviceResource#IsGood
   */
  IsGood()
  {
    return Tr2DeviceResource.prototype.IsGood.call(this);
  }

  /**
   * Stamps use and registers for device-tick preparation; destroyed resources stay dead.
   *
   * Use-driven device residency; Carbon retains resources until destruction.
   * @returns {void}
   * @delegates Tr2DeviceResource#KeepAlive
   */
  KeepAlive()
  {
    return Tr2DeviceResource.prototype.KeepAlive.call(this);
  }

  /**
   * Carbon's default visibility answer for a renderable.
   *
   * @carbon
   * @implemented
   * @param {EveUpdateContext} _updateContext Frame update context.
   * @returns {boolean} True for the base implementation.
   * @delegates ITr2Renderable#IsVisible
   */
  IsVisible(_updateContext)
  {
    return ITr2Renderable.prototype.IsVisible.call(this, _updateContext);
  }

  /**
   * Reads one named controller variable.
   *
   * @adapted Returns a value or null in place of Carbon's boolean plus float output.
   * @param {string} _name The variable's name.
   * @returns {number|null} Its value, or null when no controller exposes it.
   * @carbon
   * @delegates ITr2ControllerOwner#GetControllerValueByName
   */
  GetControllerValueByName(_name)
  {
    return ITr2ControllerOwner.prototype.GetControllerValueByName.call(this, _name);
  }

  /**
   * Names the roots a dynamic binding path may start from.
   *
   * Carbon's default contributes the owner itself, and so does this one: an
   * object with no other roots to offer is still a binding root.
   *
   * @adapted Writes the receiver into a JavaScript object map and returns that map.
   * @param {object} out Caller-owned map, mutated in place.
   * @returns {object} The same map.
   * @carbon
   * @delegates ITr2ControllerOwner#GetBindingRoots
   */
  GetBindingRoots(out)
  {
    return ITr2ControllerOwner.prototype.GetBindingRoots.call(this, out);
  }

  /**
   * Adopts a controller, however it arrived - SOF, a resource, or code.
   *
   * @implemented
   * @param {object} _controller An `ITr2Controller`.
   * @carbon
   * @returns {void}
   * @delegates ITr2ControllerOwner#AddController
   */
  AddController(_controller)
  {
    return ITr2ControllerOwner.prototype.AddController.call(this, _controller);
  }

  /**
   * Carbon's bare IsCastingShadow, for literal ports: routes on the second
   * argument, a Vector3 position selecting IsCastingShadow__PositionRadius and
   * anything else the shadow-frustum form IsCastingShadow__ShadowFrustum
   * (IEveShadowCaster.h:144-145). Engine code calls the specific names; this inspects its
   * argument only because JavaScript cannot overload.
   *
   * @adapted JavaScript overload dispatch selects the existing named shadow-frustum or position/radius implementation.
   * @returns {boolean}
   * @carbon
   * @param {TriFrustum} cameraFrustum Camera frustum.
   * @param {vec3|IEveShadowFrustum} second Position or shadow frustum selecting the overload.
   * @param {number} third Radius or render reason for the selected overload.
   * @param {number|Array<number>|null} fourth Render reason or shadow-size output for the selected overload.
   * @delegates IEveShadowCaster#IsCastingShadow
   */
  IsCastingShadow(cameraFrustum, second, third, fourth)
  {
    return IEveShadowCaster.prototype.IsCastingShadow.call(this, cameraFrustum, second, third, fourth);
  }

  /**
   * Carbon's IsCastingShadow( cameraFrustum, position, radius, renderReason )
   * (IEveShadowCaster.h:145): false unless a caster overrides it.
   *
   * @implemented
   * @returns {boolean}
   * @carbon
   * @param {TriFrustum} _cameraFrustum Camera frustum.
   * @param {vec3} _position Light position.
   * @param {number} _radius Light radius.
   * @param {number} _renderReason Tr2RenderReason.
   * @delegates IEveShadowCaster#IsCastingShadow__PositionRadius
   */
  IsCastingShadow__PositionRadius(_cameraFrustum, _position, _radius, _renderReason)
  {
    return IEveShadowCaster.prototype.IsCastingShadow__PositionRadius.call(this, _cameraFrustum, _position, _radius, _renderReason);
  }

  /**
   * Carbon's MarkRtDirty (IEveShadowCaster.h:155): empty by default.
   *
   * @implemented
   * @carbon
   * @returns {void}
   * @delegates IEveShadowCaster#MarkRtDirty
   */
  MarkRtDirty()
  {
    return IEveShadowCaster.prototype.MarkRtDirty.call(this);
  }

  /**
   * Carbon's IsShadowCastingDirty (IEveShadowCaster.h:158): false by default.
   *
   * @implemented
   * @carbon
   * @returns {boolean} False for the base implementation.
   * @delegates IEveShadowCaster#IsShadowCastingDirty
   */
  IsShadowCastingDirty()
  {
    return IEveShadowCaster.prototype.IsShadowCastingDirty.call(this);
  }

  /**
   * Whether this entity currently belongs to a component registry.
   *
   * @implemented
   * @returns {boolean} True while registered.
   * @carbon
   * @delegates EveEntity#IsInRegistry
   */
  IsInRegistry()
  {
    return EveEntity.prototype.IsInRegistry.call(this);
  }

  /**
   * Joins a component registry, leaving the previous one first.
   *
   * @implemented
   * @param {EveComponentRegistry|null} registry The registry to join.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#Register
   */
  Register(registry)
  {
    return EveEntity.prototype.Register.call(this, registry);
  }

  /**
   * Leaves the given registry when it is the one this entity is in.
   *
   * @implemented
   * @param {EveComponentRegistry|null} registry The registry to leave.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#UnRegister
   */
  UnRegister(registry)
  {
    return EveEntity.prototype.UnRegister.call(this, registry);
  }

  /**
   * Asks the current registry to re-evaluate this entity's components.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates EveEntity#ReRegister
   */
  ReRegister()
  {
    return EveEntity.prototype.ReRegister.call(this);
  }

  /**
   * The registry this entity belongs to, or null.
   *
   * @implemented
   * @returns {EveComponentRegistry|null} The registry.
   * @carbon
   * @delegates EveEntity#GetComponentRegistry
   */
  GetComponentRegistry()
  {
    return EveEntity.prototype.GetComponentRegistry.call(this);
  }

  /**
   * The registry slot index recorded for a component bit.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @returns {number|undefined} The slot index, or undefined.
   * @carbon
   * @delegates EveEntity#GetComponentIndex
   */
  GetComponentIndex(componentBit)
  {
    return EveEntity.prototype.GetComponentIndex.call(this, componentBit);
  }

  /**
   * Records the slot index a registry assigned for a component bit.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @param {number} index The slot index.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#SetComponentState
   */
  SetComponentState(componentBit, index)
  {
    return EveEntity.prototype.SetComponentState.call(this, componentBit, index);
  }

  /**
   * Drops the recorded slot index for a component bit.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#RemoveComponentState
   */
  RemoveComponentState(componentBit)
  {
    return EveEntity.prototype.RemoveComponentState.call(this, componentBit);
  }
}

// Registered as Carbon registers it (trinity/trinity/Eve/Turret/EveTurretSet_Blue.cpp:27).
blue.enums.Create("trinity.EveTurretSet.LOD", EveTurretSet.LOD, {
  exposedName: "EveTurretSetLOD", exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
  chooser: [
    { name: "LOD_INVALID", value: EveTurretSet.LOD.LOD_INVALID, description: "" },
    { name: "LOD_EMPTY", value: EveTurretSet.LOD.LOD_EMPTY, description: "" },
    { name: "LOD_HIGHEST", value: EveTurretSet.LOD.LOD_HIGHEST, description: "" },
    { name: "LOD_DISABLED", value: EveTurretSet.LOD.LOD_DISABLED, description: "" }
  ]
});

// Carbon neither registers this nor gives it a chooser.
blue.enums.Create("trinity.EveTurretSet.State", EveTurretSet.State);

// Native Blue explicitly maps its concrete identity.

// EveTurretSet_Blue.cpp: native exposure.

