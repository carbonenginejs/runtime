import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
import { ITr2LightOwner } from "../lights/ITr2LightOwner.js";
import { IShaderConfigurer } from "../../shader/IShaderConfigurer.js";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
import { ITr2DebugRenderer2 } from "../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugObjectReference } from "../../../blue/interfaces/Tr2DebugObjectReference.js";
import { Tr2DebugColor } from "../../../blue/interfaces/Tr2DebugColor.js";
import { TriDebugFont } from "../../core/TriDebugTextRenderer.js";
import { BoundingSphereQuery } from "../../generated/eve/enums.js";
// Source: trinity/trinity/Eve/SpaceObject/EveSpaceObject2.h
// Source: trinity/trinity/Eve/SpaceObject/EveSpaceObject2.cpp
// Source: trinity/trinity/Eve/SpaceObject/EveSpaceObject2_Blue.cpp
import { IsMatch, BlueList, IBlueAsyncResNotifyTarget, CcpTime } from "#blue";
import { FLOAT_MAX } from "../../core/view/TriFrustum.js";
import { IEveShadowCaster } from "../IEveShadowCaster.js";
import { EveAudioOccluder } from "../EveAudioOccluder.js";
import { TriGeometryRes } from "../../resources/geometry/TriGeometryRes.js";
import { IListNotify } from "#exposure/interfaces/IListNotify";
import { ITr2ControllerOwner } from "../../controllers/ITr2ControllerOwner.js";
import { UnlinkReason } from "../../controllers/enums.js";
import { ITr2SoundEmitterOwner } from "../ITr2SoundEmitterOwner.js";
import { ITr2CurveSetOwner } from "../../curves/ITr2CurveSetOwner.js";
import { ITr2ImpostorSource } from "../../core/mesh/ITr2ImpostorSource/ITr2ImpostorSource.js";
import "#consts/graphics/trinityEnums";
import "#consts/trinity";
import { meta, type, SettingCategory } from "#schema";
import { BeClasses, getRegisteredConstructor } from "#exposure/registry";
import { blue, BlueClasses } from "#blue";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { INotify } from "#exposure/interfaces/INotify";
import { IEveInheritPropertiesOwner } from "../IEveInheritPropertiesOwner.js";
import { IEveSpaceObject2 } from "../IEveSpaceObject2.js";
import { ITr2BoundingBox } from "../../core/ITr2BoundingBox.js";
import { IWorldPosition } from "../../core/IWorldPosition.js";
import { ITriTargetable } from "../../core/ITriTargetable.js";
import { ITr2SecondaryLightSource } from "../../core/lighting/ITr2SecondaryLightSource.js";
import { ITr2ShLightingReceiver } from "../../core/lighting/ITr2ShLightingReceiver.js";
import { EveEntity } from "../EveEntity.js";
import { EveChildUpdateParams } from "../EveChildUpdateParams.js";
import { EveChildInheritProperties } from "../child/EveChildInheritProperties.js";
import { color } from "#math/color";
import { box3 } from "#math/box3";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { sph3 } from "#math/sph3";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { ccpHashFnv1 } from "#utils";
import { BLUELISTEVENT } from "#consts/blue";
import { EveComponentType, EntityComponents } from "../EntityComponents.js";
import { ImpactConfiguration } from "../../generated/include/enums.js";
import { EveLODHelper, Tr2Lod } from "../EveLODHelper.js";
import { EveDamageOverlay } from "../overlays/EveDamageOverlay.js";
import { EveMeshOverlayEffect } from "../overlays/EveMeshOverlayEffect.js";
import { ReflectionMode, TriBatchType } from "#consts/graphics";
import { MatrixCopyFrom3x4 } from "../lights/lightConversion.js";
import { Tr2GrannyAnimation, getBoneList } from "../../core/animation/Tr2GrannyAnimation.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../core/context/Tr2RenderContext.js";
import { Tr2RingBuffer, Tr2RingBufferOffsets } from "../../core/device/Tr2RingBuffer/index.js";
import { Tr2PerObjectData } from "../../core/rawData/perObjectData/Tr2PerObjectData.js";
import { Tr2PerObjectDataStandard } from "../../core/rawData/perObjectData/Tr2PerObjectDataStandard.js";
import { ITr2Pickable } from "../../core/ITr2Pickable.js";
import { Tr2RenderBatch } from "../../core/batch/TriRenderBatch/index.js";
import { RealizeBatchGeometry } from "../../core/mesh/TriGeometryResAllocations.js";
import { RawData } from "../../core/rawData/RawData.js";
import { TR2_PICK_TYPE_DEFAULT, Tr2PickType } from "#consts/graphics/tr2PickType";
import { IEveSpaceObject2ParentData } from "./IEveSpaceObject2ParentData.js";
import { EveCustomMask } from "../EveCustomMask.js";
import { EveCollectAreas } from "../child/EveSpaceObjectChild.js";
import { EveGetLocatorPose, EveLocatorSets } from "../locator/EveLocatorSets.js";
import { Locator } from "../locator/Locator.js";
import { Copier } from "#exposure/Copier";
import { BlueStructureList } from "#exposure/BlueStructureList";
import { ITr2Renderable } from "../../core/ITr2Renderable.js";
import { Tr2RenderReason } from "../../generated/trinityCore/enums.js";
import { IEveEffectChildrenOwner } from "../child/IEveEffectChildrenOwner.js";
import { ITr2GrannyAnimationOwner } from "../../core/animation/ITr2GrannyAnimationOwner.js";
import { IEveSpaceObjectDecalOwner } from "../attachment/decal/IEveSpaceObjectDecalOwner.js";
import { IEveSpaceObjectAttachmentOwner } from "../attachment/IEveSpaceObjectAttachmentOwner.js";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { ITr2Controller } from "../../controllers/ITr2Controller/ITr2Controller.js";
import { Tr2Light } from "../lights/Tr2Light.js";
import { IEveSpaceObjectChild } from "../child/IEveSpaceObjectChild.js";
import { EveSpaceObjectDecal } from "../attachment/decal/EveSpaceObjectDecal.js";
import { IEveSpaceObjectAttachment } from "../attachment/IEveSpaceObjectAttachment.js";
import { EveLocator2 } from "../locator/EveLocator2.js";
import { IEveTransform } from "../IEveTransform.js";
import { Tr2ExternalParameter } from "../../core/binding/Tr2ExternalParameter.js";
import { TriCurveSet } from "../../curves/TriCurveSet.js";
import { TriObserverLocal } from "../../core/variable/TriObserverLocal.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";
import { CcpStaticStatisticsEntry } from "../../../global/statistics/CcpStaticStatisticsEntry.js";
import { CcpStatisticsType_t } from "../../../global/consts/ccpStatistics.js";

/** Carbon: eveLowDetailObjects, eveHighDetailObjects (trinity/trinity/Eve/SpaceObject/EveSpaceObject2.cpp:50-51). */
const eveLowDetailObjects = new CcpStaticStatisticsEntry("Trinity/EveSpaceObject2/lowDetailObjects", true, CcpStatisticsType_t.CST_COUNTER_LOW, "Number of objects rendered in low detail per frame.");
const eveHighDetailObjects = new CcpStaticStatisticsEntry("Trinity/EveSpaceObject2/highDetailObjects", true, CcpStatisticsType_t.CST_COUNTER_LOW, "Number of objects rendered in high detail per frame.");

// Static scratch for the sorted-transparent area pass (allocation rules: hot
// per-frame path, copy-into, never allocate per call).
const TRANSPARENT_AABB_MIN = vec3.create();
const TRANSPARENT_AABB_MAX = vec3.create();
const TRANSPARENT_CENTER = vec3.create();
/** UpdateSyncronous's bounding-box corners for the secondary lighting radius (cpp:615). */
const SECONDARY_AABB_MIN = vec3.create();
const SECONDARY_AABB_MAX = vec3.create();
const BOUNDING_CENTER_SCRATCH = vec3.create();
/** EnsureChildLocatorMerged's scratch: the identity handed to the children, and one locator's transforms. */
const LOCATOR_IDENTITY_SCRATCH = mat4.create();
const LOCATOR_TRANSFORM_SCRATCH = mat4.create();
const LOCATOR_TRANSFORMED_SCRATCH = mat4.create();

// The record fields the per-frame steps write and read, at their offsets, as Carbon assigns m_vsData / m_psData fields.
const VS_WORLD = RawData.FieldOffset("EveSpaceObjectVSData", "worldTransform");
const VS_WORLD_LAST = RawData.FieldOffset("EveSpaceObjectVSData", "worldTransformLast");
const VS_INV_WORLD = RawData.FieldOffset("EveSpaceObjectVSData", "invWorldTransform");
const VS_SHIP_DATA = RawData.FieldOffset("EveSpaceObjectVSData", "shipData");
const VS_CLIP_DATA = RawData.FieldOffset("EveSpaceObjectVSData", "clipData");
const VS_ELLPSOID_RADII = RawData.FieldOffset("EveSpaceObjectVSData", "ellpsoidRadii");
const VS_ELLPSOID_CENTER = RawData.FieldOffset("EveSpaceObjectVSData", "ellpsoidCenter");
const VS_BONE_OFFSETS = RawData.FieldOffset("EveSpaceObjectVSData", "boneOffsets");
const VS_CUSTOM_DATA = RawData.FieldOffset("EveSpaceObjectVSData", "customData");
const PS_WORLD = RawData.FieldOffset("EveSpaceObjectPSData", "worldTransform");
const PS_WORLD_LAST = RawData.FieldOffset("EveSpaceObjectPSData", "worldTransformLast");
const PS_INV_WORLD = RawData.FieldOffset("EveSpaceObjectPSData", "invWorldTransform");
const PS_SHIP_DATA = RawData.FieldOffset("EveSpaceObjectPSData", "shipData");
const PS_CLIP_SPHERE_CENTER = RawData.FieldOffset("EveSpaceObjectPSData", "clipSphereCenter");
const PS_CLIP_RADIUS_SQ = RawData.FieldOffset("EveSpaceObjectPSData", "clipRadiusSq");
const PS_CLIP_RADIUS2_SQ = RawData.FieldOffset("EveSpaceObjectPSData", "clipRadius2Sq");
const PS_IMPACT_DATA_OFFSET = RawData.FieldOffset("EveSpaceObjectPSData", "impactDataOffset");
const PS_CLIP_SPHERE_FACTOR2 = RawData.FieldOffset("EveSpaceObjectPSData", "clipSphereFactor2");
const PS_CLIP_SPHERE_FACTOR = RawData.FieldOffset("EveSpaceObjectPSData", "clipSphereFactor");
const PS_CUSTOM_DATA = RawData.FieldOffset("EveSpaceObjectPSData", "customData");

/**
 * The hull of an EVE space object - its mesh, locators, locator sets, decals,
 * attachments, lights, effect children, overlay effects, impact overlay and
 * controllers - together with the curve-driven world transform, visibility, LOD
 * and batch submission that drive them each frame.
 *
 * @abstract
 */
@be.define({
  name: "EveSpaceObject2",
  boundaries: [
    "effectChildren",
    "controllers"
  ],
  abstract: true,
  // Carbon's native bases, in declaration order (EveSpaceObject2.h:221-246).
  inherit: [ IInitialize, ITr2Renderable, IEveSpaceObject2, IEveShadowCaster, IBlueAsyncResNotifyTarget, ITr2Pickable, ITr2BoundingBox, ITriTargetable, IWorldPosition, ITr2ShLightingReceiver, INotify, ITr2SecondaryLightSource, ITr2ImpostorSource, ITr2DebugRenderable, IListNotify, ITr2CurveSetOwner, IEveEffectChildrenOwner, IShaderConfigurer, ITr2SoundEmitterOwner, ITr2ControllerOwner, ITr2GrannyAnimationOwner, IEveInheritPropertiesOwner, IEveSpaceObjectDecalOwner, IEveSpaceObjectAttachmentOwner, ITr2LightOwner, EveEntity ],
  interfaces: [ EveEntity, IEveShadowCaster, IInitialize, ITr2Pickable, ITr2BoundingBox, ITriTargetable, IWorldPosition, ITr2ShLightingReceiver, INotify, ITr2SecondaryLightSource, ITr2ImpostorSource, ITr2CurveSetOwner, IEveEffectChildrenOwner, IShaderConfigurer, ITr2SoundEmitterOwner, ITr2ControllerOwner, ITr2GrannyAnimationOwner, IEveInheritPropertiesOwner, IEveSpaceObjectDecalOwner, ITr2LightOwner, IEveSpaceObjectAttachmentOwner ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "dna", be.READ | be.PERSIST ],
    [ be.ATTR, "activationStrength", be.READWRITE ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "mute", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "update", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "castShadow", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "isAnimated", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isPickable", be.READWRITE ],
    [ be.ATTR, "mesh", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "meshLod", be.READWRITE | be.PERSIST, "mesh" ],
    [ be.ATTR, "locatorSets", be.READ | be.PERSIST ],
    [ be.ATTR, "translationCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotationCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "modelRotationCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "modelTranslationCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "worldPosition", be.READ ],
    [ be.ATTR, "worldRotation", be.READ ],
    [ be.ATTR, "modelScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "attachments", be.READ | be.PERSIST ],
    [ be.ATTR, "locators", be.READ | be.PERSIST ],
    [ be.ATTR, "observers", be.READ | be.PERSIST ],
    [ be.PROP, "audioGeometry" ],
    [ be.ATTR, "impactOverlay", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "decals", be.READ | be.PERSIST ],
    [ be.ATTR, "estimatedPixelDiameter", be.READ ],
    [ be.ATTR, "estimatedPixelDiameterWithChildren", be.READ ],
    [ be.ATTR, "clipSphereFactor", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "clipSphereFactor2", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "clipSphereCenter", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "boundingSphereCenter", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "boundingSphereRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lodLevel", be.READ ],
    [ be.ATTR, "customMasks", be.READ | be.PERSIST ],
    [ be.ATTR, "dirtLevel", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "shapeEllipsoidCenter", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "shapeEllipsoidRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "generatedShapeEllipsoidCenter", be.READ ],
    [ be.ATTR, "generatedShapeEllipsoidRadius", be.READ ],
    [ be.ATTR, "effectChildren", be.READ | be.PERSIST ],
    [ be.ATTR, "children", be.READ | be.PERSIST ],
    [ be.ATTR, "curveSets", be.READ | be.PERSIST ],
    [ be.ATTR, "inheritProperties", be.READWRITE ],
    [ be.ATTR, "dynamicBoundingSphereEnabled", be.READ | be.PERSIST ],
    [ be.METHOD, "GetBoneCount", be.WRAP ],
    [ be.METHOD, "GetBoundingSphereRadius", be.WRAP ],
    [ be.METHOD, "GetBoundingSphereCenter", be.WRAP ],
    [ be.METHOD, "CalculateSkinnedBoundingSphere", be.WRAP ],
    [ be.METHOD, "CalculateSkinnedBoundingBoxFromTransform", be.WRAP ],
    [ be.METHOD, "RebuildBoundingSphereInformation", be.WRAP ],
    [ be.METHOD, "GetLocalBoundingBox", be.WRAP ],
    [ be.METHOD, "PlayAnimation", be.WRAP, "PlayAnimationOnce" ],
    [ be.METHOD, "PlayAnimationEx", be.WRAP_OPTIONAL_ARGS, 1 ],
    [ be.METHOD, "ChainAnimation", be.WRAP ],
    [ be.METHOD, "ChainAnimationEx", be.WRAP ],
    [ be.METHOD, "EndAnimation", be.WRAP ],
    [ be.ATTR, "worldTransform", be.READ ],
    [ be.ATTR, "inverseWorldTransform", be.READ ],
    [ be.ATTR, "lastWorldTransform", be.READ ],
    [ be.METHOD, "ClearAnimations", be.WRAP ],
    [ be.METHOD, "FreezeHighDetailMesh", be.WRAP ],
    [ be.ATTR, "overlayEffects", be.READ | be.PERSIST ],
    [ be.ATTR, "animationUpdater", be.READ ],
    [ be.ATTR, "positionDelta", be.READ ],
    [ be.ATTR, "albedoColor", be.READWRITE ],
    [ be.ATTR, "secondaryLightingSphereRadius", be.READ ],
    [ be.ATTR, "lastDamageLocatorHit", be.READ ],
    [ be.ATTR, "damageLocatorAutoFilterEnabled", be.READWRITE | be.NOTIFY ],
    [ be.METHOD, "GetDamageLocatorCount", be.WRAP ],
    [ be.METHOD, "GetLocatorCount", be.WRAP ],
    [ be.METHOD, "GetDamageLocator", be.WRAP ],
    [ be.METHOD, "GetDamageLocatorDirection", be.WRAP, "GetDamageLocatorDirectionLocal" ],
    [ be.METHOD, "GetTransformedDamageLocator", be.WRAP ],
    [ be.METHOD, "RunDamageLocatorFilter", be.WRAP ],
    [ be.METHOD, "SetImpactDamageState", be.WRAP ],
    [ be.METHOD, "SetImpactAnimation", be.WRAP ],
    [ be.METHOD, "GetGoodLocatorIndex", be.WRAP, "GetCloseLocatorIndex" ],
    [ be.METHOD, "GetCloseLocatorIndex", be.WRAP ],
    [ be.METHOD, "GetLocatorPositionFromSet", be.WRAP ],
    [ be.METHOD, "GetLocatorRotationFromSet", be.WRAP ],
    [ be.METHOD, "ClearImpactDamage", be.WRAP ],
    [ be.METHOD, "CreateImpact", be.WRAP ],
    [ be.METHOD, "CreateImpactFromPosition", be.WRAP ],
    [ be.METHOD, "IsImpostor", be.WRAP ],
    [ be.ATTR, "modelWorldPosition", be.READ ],
    [ be.ATTR_CHOOSER, "reflectionMode", be.READWRITE | be.PERSIST | be.NOTIFY | be.ENUM, "trinity.EntityComponents.ReflectionMode" ],
    [ be.ATTR, "customShaderData", be.READWRITE ],
    [ be.ATTR, "lights", be.READ | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "externalParameters", be.READ | be.PERSIST ],
    [ be.ATTR, "controllers", be.READ | be.PERSIST ],
    [ be.METHOD, "SetControllerVariable", be.WRAP ],
    [ be.METHOD, "HandleControllerEvent", be.WRAP ],
    [ be.METHOD, "StartControllers", be.WRAP ],
    [ be.METHOD, "GetControllerVariables", be.WRAP ],
    [ be.METHOD, "GetLocatorTransform", be.WRAP, "GetEveLocatorTransform" ],
    [ be.METHOD, "GetLastUsedMeshLod", be.WRAP ],
    [ be.METHOD, "SetProceduralContainerVariable", be.WRAP ],
    [ be.METHOD, "TransformLocators" ],
    [ be.METHOD, "GetTransformedLocatorsFromSet" ],
    [ meta.ATTR, "spaceObjectShipData", meta.READ ],
    [ meta.ATTR, "worldVelocity", meta.READ ]
  ],
  ui: {
    meshLod: {
      hidden: true
    }
  }
})
export class EveSpaceObject2 extends IInitialize
{
  /** Scratch: the batch the transparent and shadow areas are built in before Commit copies each; customData copied across; one lane read from the PS record. */
  static scratch = { batch_0: new Tr2RenderBatch(), vec4_0: vec4.create(), lane_0: new Float32Array(1), vec3_0: vec3.create(), vec3_1: vec3.create(), vec3_2: vec3.create() };

  // Inherited from EveEntity (EveEntity.h:58-61)

  /** m_registry (EveComponentRegistry*) - runtime-only. */
  registry = null;

  /** m_componentIndexLookup (std::vector<std::pair<uint32_t, uint32_t>>) - runtime-only. */
  _componentIndexLookup = new Map();

  /** m_indexInRegistry (size_t) - runtime-only. */
  indexInRegistry = -1;

  /** m_reflectionMode (EntityComponents::ReflectionMode - enum ReflectionMode) [READWRITE, PERSIST, NOTIFY, ENUM]
   * Reflection participation mode used when registering render components.
   * @type {number}
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/EveSpaceObject2_Blue.cpp:590); chooser ReflectionModeChooser (trinity/trinity/Eve/EveEntity_Blue.cpp:10).
   */
  @type.int32
  @type.enum("trinity.EntityComponents.ReflectionMode")
  reflectionMode = 3;

  /** m_effectChildren (PEveSpaceObjectChildVector) [READ, PERSIST]
   * Effect children updated and rendered with the hull.
   * @type {Array<EveSpaceObjectChild>}
   */
  @type.list("EveSpaceObjectChild")
  effectChildren = new BlueList();

  /** m_children (PIEveTransformVector) [READ, PERSIST]
   * Transform children whose visibility and transforms follow the hull.
   * @type {Array<IEveTransform>}
   */
  @type.list("IEveTransform")
  children = new BlueList();

  /** m_name (std::string) [READWRITE, NOTIFY, PERSIST]
   * Name identifying the space object.
   * @type {string}
   */


  @type.string
  name = "";

  /** m_mute (bool) [READWRITE, NOTIFY]
   * Whether child effects and local audio observers are muted.
   * @type {boolean}
   */
  @type.boolean
  mute = false;

  /** m_inheritProperties (EveChildInheritPropertiesPtr) [READWRITE]
   * Shared inherited properties supplied to child effects.
   * @type {EveChildInheritProperties|null}
   */
  @type.object.ref("EveChildInheritProperties")
  inheritProperties = null;

  /** m_customMasks (PEveCustomMaskVector) [READ, PERSIST]
   * Authored custom-material masks copied into per-object shader data.
   * @type {Array<EveCustomMask>}
   */
  @type.list("EveCustomMask")
  customMasks = new BlueList();

  /** m_overlayEffects (PEveMeshOverlayEffectVector) [READ, PERSIST]
   * Mesh overlay effects applied to this hull.
   * @type {Array<EveMeshOverlayEffect>}
   */
  @type.list("EveMeshOverlayEffect")
  overlayEffects = new BlueList();

  /** m_positionDelta (Tr2BindingVector3Ptr) [READ]
   * Binding target for the object's position delta.
   * @type {Tr2BindingVector3|null}
   */
  @type.object.ref("Tr2BindingVector3")
  positionDelta = null;

  /** m_lodLevel (Tr2Lod - enum Tr2Lod) [READ]
   * Current detail level selected for the hull mesh.
   * @type {number}
   */
  @type.int32
  @type.enum("trinity.Tr2Lod")
  lodLevel = -1;

  /** m_curveSets (PTriCurveSetVector) [READ, PERSIST]
   * Curve sets advanced by the object's update schedule.
   * @type {Array<TriCurveSet>}
   */
  @type.list("TriCurveSet")
  curveSets = new BlueList();

  /** m_isPickable (bool) [READWRITE]
   * Whether the object participates in picking.
   * @type {boolean}
   */
  @type.boolean
  isPickable = true;

  /** m_estimatedPixelDiameter (float) [READ]
   * Estimated screen diameter of the hull's own bounds.
   * @type {number}
   */
  @type.float32
  estimatedPixelDiameter = 0;

  /** m_estimatedPixelDiameterWithChildren (float) [READ]
   * Screen diameter of the combined hull and child bounds.
   * @type {number}
   */
  @type.float32
  estimatedPixelDiameterWithChildren = 0;

  /** m_generatedShapeEllipsoidCenter (Vector3) [READ]
   * Center returned by the latest authored-or-derived shape ellipsoid query.
   * @type {Float32Array}
   */
  @type.vec3
  generatedShapeEllipsoidCenter = vec3.create();

  /** m_generatedShapeEllipsoidRadius (Vector3) [READ]
   * Radii returned by the latest authored-or-derived shape ellipsoid query.
   * @type {Float32Array}
   */
  @type.vec3
  generatedShapeEllipsoidRadius = vec3.fromValues(-1, -1, -1);

  /** m_animationUpdater (Tr2GrannyAnimationPtr) [READ] - Carbon's constructor creates it (cpp:212).
   * Owned animation updater providing the hull's bone transforms.
   * @type {Tr2GrannyAnimation}
   */
  @type.object.ref("Tr2GrannyAnimation")
  animationUpdater = new Tr2GrannyAnimation();

  /** m_dna (std::string) [READ, PERSIST]
   * SOF DNA string describing the authored hull configuration.
   * @type {string}
   */
  @type.string
  dna = "";

  /** m_castShadow (bool) [READWRITE, NOTIFY, PERSIST]
   * Whether the hull registers as a shadow caster.
   * @type {boolean}
   */


  @type.boolean
  castShadow = false;

  /** m_isAnimated (bool) [READWRITE, PERSIST]
   * Whether the hull uses animated mesh data.
   * @type {boolean}
   */
  @type.boolean
  isAnimated = false;

  /** m_dynamicBoundingSphereEnabled (bool) [READ, PERSIST]
   * Whether dynamic bounds contribute to the object's bounding sphere.
   * @type {boolean}
   */
  @type.boolean
  dynamicBoundingSphereEnabled = false;

  /** m_attachments (PIEveSpaceObjectAttachmentVector) [READ, PERSIST]
   * Attachments that contribute updates, bounds and render batches.
   * @type {Array<IEveSpaceObjectAttachment>}
   */
  @type.list("IEveSpaceObjectAttachment")
  attachments = new BlueList();

  /** m_decals (PEveSpaceObjectDecalVector) [READ, PERSIST]
   * Decals rendered against the hull's mesh and parent data.
   * @type {Array<EveSpaceObjectDecal>}
   */
  @type.list("EveSpaceObjectDecal")
  decals = new BlueList();

  /** m_lights (PTr2LightVector) [READ, PERSIST, NOTIFY]
   * Local lights whose transforms and brightness follow the object.
   * @type {Array<Tr2Light>}
   */


  @type.list("Tr2Light")
  lights = new BlueList();

  /** m_externalParameters (PTr2ExternalParameterVector) [READ, PERSIST]
   * External parameter bindings attached to this object's graph.
   * @type {Array<Tr2ExternalParameter>}
   */
  @type.list("Tr2ExternalParameter")
  externalParameters = new BlueList();

  /** m_controllers (PITr2ControllerVector) [READ, PERSIST]
   * Controllers linked to this object and supplied with its variables.
   * @type {Array<ITr2Controller>}
   */
  @type.list("ITr2Controller")
  controllers = new BlueList();

  /** m_locators (PEveLocator2Vector) [READ, PERSIST]
   * Named locators authored directly on the hull.
   * @type {Array<EveLocator2>}
   */
  @type.list("EveLocator2")
  locators = new BlueList();

  /** m_mesh (Tr2MeshBasePtr) [READWRITE, PERSIST]
   * Hull mesh supplying geometry, areas and shader options.
   * "meshLod" is its second name (EveSpaceObject2_Blue.cpp:250, 256).
   * @type {Tr2MeshBase|null}
   */
  @type.object.ref("Tr2MeshBase")
  mesh = null;

  /** m_impactOverlay (EveImpactOverlayPtr) [READWRITE, PERSIST]
   * Overlay receiving hull impact effects and shader-data offsets.
   * @type {EveImpactOverlay|null}
   */
  @type.object.ref("EveImpactOverlay")
  impactOverlay = null;

  /** m_clipSphereCenter (Vector3) [READWRITE, PERSIST]
   * Authored center of the hull clipping sphere.
   * @type {Float32Array}
   */
  @type.vec3
  clipSphereCenter = vec3.create();

  /** m_clipSphereFactor2 (float) [READWRITE, NOTIFY]
   * Secondary dissolve factor used to compute the second clipping radius.
   * @type {number}
   */
  @type.float32
  clipSphereFactor2 = 0;

  /** m_clipSphereFactor (float) [READWRITE, NOTIFY]
   * Primary dissolve factor used to compute the clipping radius.
   * @type {number}
   */
  @type.float32
  clipSphereFactor = 0;

  /** m_observers (PTriObserverLocalVector) [READ, PERSIST]
   * Local observers updated with the hull and its visibility.
   * @type {Array<TriObserverLocal>}
   */
  @type.list("TriObserverLocal")
  observers = new BlueList();

  /** m_worldPosition (Vector3) [READ]
   * Current world position sampled from the translation curve.
   * @type {Float32Array}
   */
  @type.vec3
  worldPosition = vec3.create();

  /** m_ballRotation (ITriQuaternionFunctionPtr) [READWRITE, PERSIST]
   * Curve supplying the object's world rotation.
   * @type {ITriQuaternionFunction|null}
   */
  @type.object.ref("ITriQuaternionFunction")
  rotationCurve = null;

  /** m_worldRotation (Quaternion) [READ]
   * Current world rotation sampled from the rotation curve.
   * @type {Float32Array}
   */
  @type.quat
  worldRotation = quat.create();

  /** m_modelScale (float) [READWRITE, PERSIST]
   * Uniform scale applied when constructing the model transform.
   * @type {number}
   */
  @type.float32
  modelScale = 1;

  /** m_locatorSets (PEveLocatorSetsVector) [READ, PERSIST]
   * Authored locator groups merged with child locator sets.
   * @type {Array<EveLocatorSets>}
   */
  @type.list("EveLocatorSets")
  locatorSets = new BlueList();

  /** m_activationStrength (float) [READWRITE]
   * Activation value forwarded to children, lights and shader data.
   * @type {number}
   */
  @type.float32
  activationStrength = 1;

  /** m_maxSpeed (float), declared here (EveSpaceObject2.h:582, 0 at cpp:164); EveShip2 exposes it [READWRITE].
   * Handed to the effect children as ownerMaxSpeed.
   * @type {number}
   * @carbon
   */
  @type.float32
  maxSpeed = 0;

  /** m_albedoColor (Color) [READWRITE]
   * Hull albedo used when registering secondary lighting.
   * @type {Float32Array}
   */
  @type.color
  albedoColor = color.createLinear();

  /** m_display (bool) [READWRITE, PERSIST, NOTIFY]
   * Whether the hull and its render components are displayed.
   * @type {boolean}
   */


  @type.boolean
  display = true;

  /** m_update (bool) [READWRITE, PERSIST]
   * Whether the object's update work is enabled.
   * @type {boolean}
   */
  @type.boolean
  update = true;

  /** m_secondaryLightingSphereRadius (float) [READ]
   * Radius supplied to the secondary-lighting manager; UpdateSyncronous computes it from the mesh's bounding box
   * while it is 0 (cpp:612-622).
   * @type {number}
   */
  @type.float32
  secondaryLightingSphereRadius = 0;

  /** m_boundingSphereCenter (Vector3) [READWRITE, PERSIST]
   * Authored local-space center of the hull's bounding sphere.
   * @type {Float32Array}
   */
  @type.vec3
  boundingSphereCenter = vec3.create();

  /** m_dirtLevel (float) [READWRITE, NOTIFY]
   * Dirt amount forwarded to controllers and packed shader ship data.
   * @type {number}
   */
  @type.float32
  dirtLevel = 0;

  /** m_psData.customData (Vector4) [READWRITE] - script/SOF-driven custom shader data.
   * Four script-controlled values copied into per-object shader constants.
   * @type {Float32Array}
   */
  @type.vec4
  customShaderData = vec4.create();

  /**
   * m_spaceObjectShipData (Vector4) [READ] - the packed shader ship data:
   * .y activation strength, .z dirt level, .w bounding-sphere radius
   * (PrepareShaderData, cpp:761-771). .x is authored elsewhere and left alone.
   * Packed ship values supplied to the vertex and pixel shader records.
   *
   * @adapted Carbon declares m_spaceObjectShipData (trinity/trinity/Eve/SpaceObject/EveSpaceObject2.h:625) but does not expose it; exposed here for the values interface.
   * @type {Float32Array}
   * @carbon
   */
  @type.vec4
  spaceObjectShipData = vec4.create();

  /** m_lastDamageLocatorHit (int) [READ]
   * Index of the last selected damage locator; negative before a hit.
   * @type {number}
   */
  @type.int32
  lastDamageLocatorHit = -1;

  /**
   * Whether damage locators request automatic occlusion filtering.
   * @type {boolean}
   */
  @type.boolean
  damageLocatorAutoFilterEnabled = false;

  /** m_boundingSphereRadius (float) [READWRITE, PERSIST]
   * Local bounding radius; a negative value marks unavailable bounds.
   * @type {number}
   */
  @type.float32
  boundingSphereRadius = -1;

  /** m_boundingSphereWorldCenter (Vector3) [READ]
   * World-space center of the transformed hull bounding sphere.
   * @type {Float32Array}
   */
  @type.vec3
  modelWorldPosition = vec3.create();

  /** m_modelTranslation (ITriVectorFunctionPtr) [READWRITE, PERSIST]
   * Curve supplying the model's local translation offset.
   * @type {ITriVectorFunction|null}
   */
  @type.object.ref("ITriVectorFunction")
  modelTranslationCurve = null;

  /** m_modelRotation (ITriQuaternionFunctionPtr) [READWRITE, PERSIST]
   * Curve supplying the model's local rotation offset.
   * @type {ITriQuaternionFunction|null}
   */
  @type.object.ref("ITriQuaternionFunction")
  modelRotationCurve = null;

  /** m_shapeEllipsoidCenter (Vector3) [READWRITE, PERSIST]
   * Authored local center used by the shape ellipsoid query.
   * @type {Float32Array}
   */
  @type.vec3
  shapeEllipsoidCenter = vec3.create();

  /** m_shapeEllipsoidRadius (Vector3) [READWRITE, PERSIST]
   * Authored local radii; unavailable radii cause bounds-derived ellipsoid queries.
   * @type {Float32Array}
   */
  @type.vec3
  shapeEllipsoidRadius = vec3.fromValues(-1, -1, -1);

  /** m_ballPosition (ITriVectorFunctionPtr) [READWRITE, PERSIST]
   * Curve supplying the object's world position and velocity.
   * @type {ITriVectorFunction|null}
   */
  @type.object.ref("ITriVectorFunction")
  translationCurve = null;

  /**
   * Current model-to-world transform, including model offsets and scale.
   * @type {Float32Array}
   */
  @type.mat4
  worldTransform = mat4.create();

  /** The translation view registered with the SH lighting manager (_GetWorldTranslation).
   * Cached translation view into the world transform for lighting registration.
   * @type {Float32Array|null}
   */
  _worldTranslation = null;

  /**
   * Inverse of the current model-to-world transform.
   * @type {Float32Array}
   */
  @type.mat4
  inverseWorldTransform = mat4.create();

  /**
   * Previous world transform retained for motion and shader data.
   * @type {Float32Array}
   */
  @type.mat4
  lastWorldTransform = mat4.create();

  /**
   * Current world velocity obtained from the translation curve derivative.
   *
   * @adapted Carbon declares m_worldVelocity (trinity/trinity/Eve/SpaceObject/EveSpaceObject2.h:615) but does not expose it; exposed here for the values interface.
   * @type {Float32Array}
   * @carbon
   */
  @type.vec3
  worldVelocity = vec3.create();

  /**
   * m_audioGeometry (ITr2AudGeometryPtr, protected, h:777): audio geometry
   * associated with the object's transform and mute state.
   * @type {ITr2AudGeometry|null}
   * @carbon
   */
  _audioGeometry = null;

  /**
   * m_isAudioOccluder (bool, protected, h:779): whether the object occludes audio, read by IsAudioOccluder. True by
   * default; EveShip2's constructor clears it (EveShip2.cpp:33).
   *
   * @carbon
   */
  _isAudioOccluder = true;

  /**
   * m_audioOccluder (EveAudioOccluder, protected, h:778): the mesh's audio geometry in carbon-audio, held by value.
   *
   * @carbon
   */
  @type.object.embed("EveAudioOccluder")
  _audioOccluder = new EveAudioOccluder();

  /**
   * Carbon EveSpaceObject2 constructor (cpp:217-222).
   *
   * @implemented
   */
  constructor()
  {
    super();
    this.controllers.SetNotify(this);
    this.lights.SetNotify(this);
    this.effectChildren.SetNotify(this);
    this.overlayEffects.SetNotify(this);
    this.decals.SetNotify(this);
    this.attachments.SetNotify(this);
  }

  /**
   * Carbon MAP_PROPERTY "audioGeometry" over the protected
   * GetAudioGeometry/SetAudioGeometry (EveSpaceObject2_Blue.cpp:327): the
   * Wwise spatial-audio geometry interface.
   *
   * @implemented
   * @returns {ITr2AudGeometry|null} The audio geometry interface.
   */
  @type.rootRef("ITr2AudGeometry")
  get audioGeometry()
  {
    return this._GetAudioGeometry();
  }

  /**
   * Replaces the audio geometry interface.
   *
   * @implemented
   * @param {ITr2AudGeometry|null} value The new audio geometry interface.
   */
  set audioGeometry(value)
  {
    this._SetAudioGeometry(value);
  }

  /**
   * Visibility result used to gate rendering and update frequency.
   * @type {boolean}
   * @carbon
   */
  @type.boolean
  isVisible = false;

  /**
   * Controller values retained for replay to newly attached controllers and children.
   * @type {Map<string, number>}
   * @carbon
   */
  _controllerVariables = new Map([
    ["DirtLevel", 0],
    ["ActivationStrength", 1],
    ["ShieldDamage", 1],
    ["ArmorDamage", 1],
    ["HullDamage", 1],
    ["ClipSphereFactor", 0],
    ["ClipSphereFactor2", 0]
  ]);

  /**
   * Last frame time used to build the world transform; null before the first update.
   * @type {number|null}
   * @carbon
   */
  _lastUpdateTransformTime = null;

  // Carbon m_lastCurveUpdateTime: stamped by the sync-side LOD gate; the async
  // side updates curve sets only when it matches the frame time.
  /**
   * Frame time authorized by the synchronous LOD gate for curve updates.
   * @type {number}
   * @carbon
   */
  _lastCurveUpdateTime = 0;

  /** Carbon m_geometryResFromMesh: the mesh geometry the updater last borrowed.
   * Geometry resource last borrowed from the mesh by the animation updater.
   * @type {import("../../resources/geometry/TriGeometryRes.js").TriGeometryRes|null}
   * @carbon
   */
  @type.object.ref("TriGeometryRes")
  _geometryResFromMesh = null;

  /**
   * Releases damage-filter sessions, geometry notifications and owner back pointers.
   * Carbon: ~EveSpaceObject2 (trinity/trinity/Eve/SpaceObject/EveSpaceObject2.cpp:233-255).
   * @adapted Detaches owned list observers as BlueList member destruction does (blueexposure/include/BlueListUtil.h:198-204), retaining content.
   * @returns {void}
   */
  _Destructor()
  {
    this._ReleaseDamageFilterSessions();
    if (this._geometryResFromMesh) this._geometryResFromMesh.RemoveNotifyTarget(this);
    this._UnregisterAudioGeometry();
    for (const controller of this.controllers) controller.Unlink(UnlinkReason.DELETING);
    // Quirk (EveSpaceObject2.cpp:242, 249; Carbon known defect CE-393): the audio geometry is released a second time,
    // after the controllers unlink; the first release left the occluder empty, so this one does nothing.
    this._UnregisterAudioGeometry();
    for (const child of this.effectChildren) child.SetOwner(null);
    this.controllers.SetNotify(null);
    this.lights.SetNotify(null);
    this.effectChildren.SetNotify(null);
    this.overlayEffects.SetNotify(null);
    this.decals.SetNotify(null);
    this.attachments.SetNotify(null);
  }

  /** Carbon m_boneOffsets: where this ship's palette landed in the bone ring, this frame and last.
   * Current and previous frame offsets of this hull's palette in the bone ring.
   * @type {Tr2RingBufferOffsets}
   * @carbon
   */
  _boneOffsets = new Tr2RingBufferOffsets();

  /**
   * The per-object data GetPerObjectData hands out over the two persistent records, made once and filled per call.
   *
   * @type {Tr2PerObjectDataStandard}
   */
  _perObjectData = new Tr2PerObjectDataStandard();

  // Carbon m_dynamicBoundingSphere: disabled while w is -1; a future animation
  // updater port publishes skinned bounds here.
  /**
   * Dynamic local sphere; a negative radius marks it unavailable.
   * @type {Float32Array}
   * @carbon
   */
  _dynamicBoundingSphere = sph3.set(sph3.create(), 0, 0, 0, -1);

  // Carbon keeps the realized world sphere separate from the authored local
  // sphere. UpdateWorldBounds refreshes it from PrepareShaderData, which is
  // Carbon's only refresh point - so a reader sees one value for a whole frame.
  /**
   * Realized world bounding radius retained for the current frame.
   * @type {number}
   * @carbon
   */
  _boundingSphereWorldRadius = -1;

  // Carbon visibility and mesh LOD state are runtime-only renderer results.
  /**
   * Whether the combined object bounds intersect the current view frustum.
   * @type {boolean}
   * @carbon
   */
  _isInFrustum = false;

  /**
   * Whether the hull mesh or an attachment passed visibility testing.
   * @type {boolean}
   * @carbon
   */
  _isMeshVisible = false;

  /** Carbon UpdateSyncronous's observerTransform local (cpp:574), held for reuse. */
  _observerTransform = mat4.create();

  /**
   * Detail level selected from the combined hull and child bounds.
   * @type {number}
   * @carbon
   */
  _lodLevelWithChildren = Tr2Lod.TR2_LOD_UNSPECIFIED;

  /**
   * Cached mesh screen-size value used by render batches.
   * @type {number}
   * @carbon
   */
  _meshScreenSize = 0;

  /**
   * Cached area blocks for opaque-only overlays and overlays covering all supported areas.
   * @type {Array<Array<TriRenderBatchAreaBlock>>}
   * @carbon
   */
  _overlayMeshAreaBlocks = [ [], [] ];

  /**
   * Cached opaque area groups sharing a material for shadow rendering.
   * @type {Array<TriRenderBatchAreaBlocksWithSharedMaterial>}
   * @carbon
   */
  _shadowMeshOpaqueAreas = [];

  /**
   * Whether overlay and shadow area caches have been built for the current mesh.
   * @type {boolean}
   */
  _cachedAreaBlocksBuilt = false;

  /**
   * Locator sets combining the hull's authored groups with child-owned groups.
   * @type {Array<EveLocatorSets>}
   * @carbon
   */
  _mergedLocatorSets = [];

  /**
   * EnsureChildLocatorMerged's list of the children's locator sets, Carbon's local childrenLocatorSets
   * (EveSpaceObject2.cpp:1893): one array kept, emptied after each rebuild.
   *
   * @type {Array<object>}
   */
  _childLocatorSources = [];

  /**
   * Child ownership and transform ranges for merged damage locators.
   * @type {Array<{owner: IEveSpaceObjectChild, partTag: number, start: number, count: number, childToObject: Float32Array}>}
   * @carbon
   */
  _mergedDamageLocatorSources = [];

  /**
   * Occlusion-filter results indexed by merged damage locator.
   * @type {Array<boolean>}
   * @carbon
   */
  _damageLocatorEnabled = [];

  /**
   * Whether child or authored locator changes require rebuilding the merged sets.
   * @type {boolean}
   * @carbon
   */
  _mergedLocatorSetsDirty = true;

  /**
   * Whether a damage-locator filtering pass has been requested.
   * @type {boolean}
   * @carbon
   */
  _damageLocatorFilterRequested = false;

  /**
   * Prepared geometry and object-to-geometry transforms used by damage-locator raycasts.
   * @type {Array<{geometry: import("../../resources/geometry/TriGeometryRes.js").TriGeometryRes, fromObject: Float32Array, areaStart: number, areaCount: number}>}
   * @carbon
   */
  _damageFilterOccluders = [];

  // Carbon m_damageFilterAreas (EveSpaceObject2.h:827): the shared area pool
  // the occluders' areaStart/areaCount ranges index into.
  /**
   * Shared geometry-area ranges referenced by the damage-filter occluders.
   * @type {Array<{index: number, count: number, alphaCutout: boolean, reversed: boolean}>}
   * @carbon
   */
  _damageFilterAreas = [];

  // 0 idle, 1 pending, 2 active raycast session. Carbon initializes Idle
  // (EveSpaceObject2.cpp:208); SOF's eager RunDamageLocatorFilter was removed
  // upstream (ae5680b3), so filtering runs only when requested or auto-enabled.
  /**
   * Damage-filter lifecycle state: idle, pending or active raycast session.
   * @type {number}
   * @carbon
   */
  _damageFilterState = 0;

  // Carbon m_oldClipSphereFactor/2: the last notified clip factors, so
  // OnModified switches SPACE_OBJECT_CLIPPING only on crossing zero.
  /**
   * Last notified primary clipping factor used to detect clipping-state transitions.
   * @type {number}
   * @carbon
   */
  _oldClipSphereFactor = 0;
  /**
   * Last notified secondary clipping factor used to detect clipping-state transitions.
   * @type {number}
   * @carbon
   */
  _oldClipSphereFactor2 = 0;

  // Carbon m_localAabbMin/Max: cached so GetLocalBoundingBox can answer before
  // LOD selection assigns a mesh (at worst it lags one frame).
  /**
   * Cached minimum corner of the local bounding box.
   * @type {Float32Array}
   * @carbon
   */
  _localAabbMin = vec3.create();

  /**
   * Cached maximum corner of the local bounding box.
   * @type {Float32Array}
   * @carbon
   */
  _localAabbMax = vec3.create();

  // Carbon m_allowLodSelection: cleared by FreezeHighDetailMesh.
  /**
   * Whether mesh LOD selection is allowed; cleared when high detail is frozen.
   * @type {boolean}
   * @carbon
   */
  _allowLodSelection = true;

  // Carbon m_impostorMode: the impostor system that raises it is unported.
  /**
   * Whether rendering is delegated to impostor mode.
   * @type {boolean}
   * @carbon
   */
  _impostorMode = false;

  /** EVE_SPACEOBJECT_CUSTOWMASK_MAX (EveSpaceObject2.h:50) - custom-mask slots.
   * Maximum number of custom-material mask slots.
   * @type {number}
   */
  static CUSTOM_MASK_MAX = EveCustomMask.CUSTOM_MASK_COUNT;

  /**
   * Carbon g_secondaryLightingRadiusCutoffFactor (cpp:53), a registered engine
   * setting defaulting to 0.3. It scales this hull's bounding radius into the
   * cutoff below which a secondary light source is too small to matter.
   * Scale factor converting hull radius into the secondary-lighting cutoff.
   * @type {number}
   */
  @be.setting({
    name: "secondaryLightingRadiusCutoffFactor",
    category: SettingCategory.LIGHTING
  })
  static secondaryLightingRadiusCutoffFactor = 0.3;

  /** Scratch for the per-frame shader-data fill; never allocate in it.
   * Shared vector scratch for filling clipping shader constants.
   * @type {Float32Array}
   */
  static _clipSphereCenterScratch = vec3.create();

  /**
   * Shared vector scratch for the shape ellipsoid center.
   * @type {Float32Array}
   */
  static _shapeCenterScratch = vec3.create();

  /**
   * Shared vector scratch for the shape ellipsoid radii.
   * @type {Float32Array}
   */
  static _shapeRadiusScratch = vec3.create();

  /**
   * A never-written EveChildUpdateParams: the fresh construction each pass's scratch is reset to.
   * @type {EveChildUpdateParams}
   */
  static _freshParams = new EveChildUpdateParams();

  // Carbon m_vsData / m_psData: the PERSISTENT per-object records. They are
  // owner-held members across frames rather than pool leases, because the
  // object fills them during update and reads them back afterwards
  // (cpp:4258 takes the world translation out of the STORED transposed matrix).
  // Carbon's paired m_perObjectDataVs/m_perObjectDataPs GPU buffers are the
  // engine's business; Invalidate on these records carries the same signal.
  /** The ParentData Carbon builds on the stack for the decal pass
   * (EveSpaceObject2.cpp:1701), held here so the pass does not allocate.
   * Reusable parent-data record supplied to decal rendering.
   * @type {IEveSpaceObject2ParentData}
   */
  _decalParentData = new IEveSpaceObject2ParentData();

  /**
   * Persistent vertex-shader constants owned by this hull across frames.
   * @type {RawData}
   * @carbon
   */
  _vsData = RawData.create("EveSpaceObjectVSData");

  /**
   * Persistent pixel-shader constants owned by this hull across frames.
   * @type {RawData}
   * @carbon
   */
  _psData = RawData.create("EveSpaceObjectPSData");

  /**
   * The SH lighting lanes of _psData, the pointer Carbon's parent data borrows (cpp:1869): one view held for the
   * object's life rather than one made per GetParentData.
   *
   * @type {Float32Array}
   */
  _psShLighting = this._psData.Get("shLightingCoefficients");

  /**
   * Scratch for Carbon's local `params` in UpdateSyncronous (EveSpaceObject2.cpp:586), reset each pass to
   * _freshParams. Per instance, as Carbon's local is per call.
   * @type {EveChildUpdateParams}
   */
  _syncParams = new EveChildUpdateParams();

  /**
   * Scratch for Carbon's local `params` in UpdateAsyncronous (EveSpaceObject2.cpp:710), reset each pass to
   * _freshParams.
   * @type {EveChildUpdateParams}
   */
  _asyncParams = new EveChildUpdateParams();

  /**
   * Carbon EveSpaceObject2::Initialize (EveSpaceObject2.cpp:257-284): allows LOD selection, prepares the mesh for
   * animation, owns the effect children, links the authored controllers and numbers the decals' priorities.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  Initialize()
  {
    // Carbon cpp:257-284.
    this._allowLodSelection = true;
    if (this.mesh) this.PrepareForAnimation();

    for (const child of this.effectChildren) child.SetOwner(this);

    for (const controller of this.controllers)
    {
      if (!controller.IsLinked())
      {
        controller.Link(this);
      }
    }

    for (let i = 0; i < this.decals.length; i++)
    {
      this.decals[i].SetPriority(i);
    }
    return true;
  }

  /**
   * Returns the hull mesh, or null when none is attached.
   *
   * @implemented
   * @carbon
   * @returns {Tr2MeshBase|null} The hull mesh.
   */
  GetMesh()
  {
    return this.mesh;
  }

  /**
   * Replaces the hull mesh, releasing the audio geometry when it changes; the
   * cached area blocks are only rebuilt on the next batch call.
   *
   * @adapted A missing mesh is stored as null.
   * @carbon
   * @param {Tr2MeshBase|null} mesh The new mesh; missing means null.
   */
  SetMesh(mesh)
  {
    // Carbon cpp:2293-2305.
    if (mesh !== this.mesh) this._UnregisterAudioGeometry();
    this.mesh = mesh ?? null;
    if (this.mesh) this.PrepareForAnimation();
  }

  /**
   * Hands the updater the mesh's geometry the first time it is seen, so a
   * skinned hull animates from the granny file that geometry keeps.
   *
   * Carbon PrepareForAnimation (EveSpaceObject2.cpp:3166-3191) moves this object's
   * geometry notification link after binding the animation updater.
   *
   * @adapted Timed owner links renew through IsGood; a detached updater may need
   *   the same cached geometry rebound.
   * @carbon
   */
  PrepareForAnimation()
  {
    const geometryRes = this.mesh.GetGeometryResource();
    if (geometryRes && (geometryRes !== this._geometryResFromMesh
      || geometryRes !== this.animationUpdater.GetSharedGeometryRes()))
    {
      this._UnregisterAudioGeometry();
      if (this._geometryResFromMesh) this._geometryResFromMesh.RemoveNotifyTarget(this);
      this._geometryResFromMesh = geometryRes;
      this.animationUpdater.SetUseMeshBinding(true);
      this.animationUpdater.SetSharedGeometryRes(geometryRes);
      geometryRes.AddNotifyTarget(this);
    }
    if (geometryRes) geometryRes.IsGood(this);
  }

  /**
   * Borrowed overlay vector used by child mesh inheritance.
   *
   * @implemented
   * @carbon
   * @returns {BlueList} The overlay effect list.
   */
  GetOverlayEffects()
  {
    return this.overlayEffects;
  }

  /**
   * Appends an overlay effect (Carbon EveSpaceObject2.cpp:3301-3304); the
   * list's INSERTED arm replays the controller variables onto it (cpp:369-382).
   *
   * @implemented
   * @carbon
   * @param {EveMeshOverlayEffect} overlayEffect The overlay effect to append.
   */
  AddOverlayEffect(overlayEffect)
  {
    this.overlayEffects.Append(overlayEffect);
  }

  /**
   * Removes an overlay effect when present (Carbon EveSpaceObject2.cpp:3310-3317).
   *
   * @implemented
   * @carbon
   * @param {EveMeshOverlayEffect} overlayEffect The overlay effect to remove.
   */
  RemoveOverlayEffect(overlayEffect)
  {
    const index = this.overlayEffects.FindKey(overlayEffect);
    if (index >= 0) this.overlayEffects.Remove(index);
  }

  /**
   * The first overlay effect whose name matches, or null; null for no name
   * (Carbon EveSpaceObject2.cpp:3323-3338).
   *
   * @implemented
   * @carbon
   * @param {string|null} name The overlay name.
   * @returns {EveMeshOverlayEffect|null} The first match, or null.
   */
  GetOverlayEffectByName(name)
  {
    if (name == null) return null;
    return this.overlayEffects.find(overlay => overlay.name === name) ?? null;
  }

  /**
   * Whether the hull is animated, as the SOF sets it (Carbon EveSpaceObject2.cpp:2526-2529).
   *
   * @implemented
   * @carbon
   * @returns {boolean} The isAnimated flag.
   */
  IsAnimated()
  {
    return this.isAnimated;
  }

  /**
   * Carbon EveSpaceObject2.cpp:2531-2534.
   *
   * @implemented
   * @carbon
   * @param {boolean} isAnimated Whether the hull is animated.
   */
  SetIsAnimated(isAnimated)
  {
    this.isAnimated = !!isAnimated;
  }

  /**
   * Whether the object casts a shadow, as the SOF sets it (Carbon EveSpaceObject2.cpp:2536-2539).
   *
   * @implemented
   * @param {boolean} castShadow Casts a shadow.
   * @carbon
   */
  SetCastsShadow(castShadow)
  {
    this.castShadow = castShadow;
  }

  /**
   * The SOF DNA the object was built from (Carbon EveSpaceObject2.cpp:3455-3458).
   *
   * @implemented
   * @param {string} dna DNA string.
   * @carbon
   */
  SetDnaString(dna)
  {
    this.dna = dna;
  }

  /**
   * Whether the bounding sphere follows the animated bones (Carbon EveSpaceObject2.cpp:3225-3228).
   *
   * @implemented
   * @param {boolean} enable Enable.
   * @carbon
   */
  EnableDynamicBoundingSphere(enable)
  {
    this.dynamicBoundingSphereEnabled = enable;
  }

  /**
   * The shield ellipsoid (Carbon EveSpaceObject2.cpp:3841-3845).
   *
   * @implemented
   * @param {{center: vec3, radius: vec3}} ellipsoid Center and radii, as `EveSOFDNA.GetHullShapeEllipsoid` gives them.
   * @carbon
   */
  SetShapeEllipsoid(ellipsoid)
  {
    vec3.copy(this.shapeEllipsoidCenter, ellipsoid.center);
    vec3.copy(this.shapeEllipsoidRadius, ellipsoid.radius);
  }

  /**
   * The reflection mode (Carbon EveSpaceObject2.cpp:4414-4417).
   *
   * @implemented
   * @param {number} mode EntityComponents::ReflectionMode.
   * @carbon
   */
  SetReflectionMode(mode)
  {
    this.reflectionMode = mode;
  }

  /**
   * Appends a curve set (Carbon EveSpaceObject2.cpp:3283-3286).
   *
   * @implemented
   * @param {TriCurveSet} newCurveSet Curve set.
   * @carbon
   */
  AddCurveSet(newCurveSet)
  {
    this.curveSets.Append(newCurveSet);
  }

  /**
   * The effect children list itself (Carbon EveSpaceObject2.h:416-419).
   *
   * @implemented
   * @returns {BlueList} effectChildren.
   * @carbon
   */
  GetEffectChildren()
  {
    return this.effectChildren;
  }

  /**
   * Appends a custom mask (Carbon EveSpaceObject2.cpp:2912-2915).
   *
   * @implemented
   * @param {EveCustomMask} newCustomMask Custom mask.
   * @carbon
   */
  AddCustomMask(newCustomMask)
  {
    this.customMasks.Append(newCustomMask);
  }

  /**
   * Appends an external parameter (Carbon EveSpaceObject2.cpp:4046-4049).
   *
   * @implemented
   * @param {Tr2ExternalParameter} externalParameter External parameter.
   * @carbon
   */
  AddExternalParameter(externalParameter)
  {
    this.externalParameters.Append(externalParameter);
  }

  /**
   * Appends a locator (Carbon EveSpaceObject2.cpp:3292-3295).
   *
   * @implemented
   * @param {EveLocator2} newLocator Locator.
   * @carbon
   */
  AddLocator(newLocator)
  {
    this.locators.Append(newLocator);
  }

  /**
   * Appends a transform child (Carbon EveSpaceObject2.cpp:3368-3371).
   *
   * @implemented
   * @param {EveTransform} transform Child.
   * @carbon
   */
  AddToChildrenList(transform)
  {
    this.children.Append(transform);
  }

  /**
   * Appends a controller, links it to this object when it is not already linked,
   * and replays the current controller variables onto it.
   *
   * @adapted
   * @carbon
   * @param {ITr2Controller} controller The controller to append.
   * @returns {ITr2Controller} The controller.
   */
  AddController(controller)
  {
    // The link and the variable replay are the INSERTED arm's (cpp:292-301).
    this.controllers.Append(controller);
    return controller;
  }

  /**
   * Appends a placement observer, which is repositioned from the observer
   * transform on every synchronous update; the observer is returned for
   * chaining.
   *
   * @implemented
   * @carbon
   * @param {TriObserverLocal} observer The observer to append.
   * @returns {TriObserverLocal} The observer.
   */
  AddObserver(observer)
  {
    this.observers.push(observer);
    return observer;
  }

  /**
   * Sets the colour set that effect children and lights inherit, creating the
   * inherit-properties holder on first use, and pushes it to the existing
   * children and lights.
   *
   * @implemented
   * @carbon
   * @param {Array<vec4>|null} colorSet The colours in SOF property order.
   */
  SetInheritProperties(colorSet)
  {
    if (!this.inheritProperties)
    {
      this.inheritProperties = new EveChildInheritProperties();
    }
    this.inheritProperties.SetProperties(colorSet);
    this._PropagateInheritProperties();
  }

  /**
   * Pushes the current inherited properties to every effect child and light.
   */
  _PropagateInheritProperties()
  {
    const properties = this.inheritProperties.GetProperties();
    for (const child of this.effectChildren)
    {
      if (BeClasses.DynamicCast(child, IEveInheritPropertiesOwner)) child.SetInheritProperties(properties);
    }
    for (const light of this.lights)
    {
      if (BeClasses.DynamicCast(light, IEveInheritPropertiesOwner)) light.SetInheritProperties(properties);
    }
  }

  /**
   * Returns the first effect child with the given name, or null when none
   * matches.
   *
   * @implemented
   * @carbon
   * @param {string} name The child name.
   * @returns {EveSpaceObjectChild|null} The first child with that name, or null.
   */
  GetEffectChildByName(name)
  {
    const target = String(name ?? "");
    for (const child of this.effectChildren)
    {
      if (child.GetName() === target)
      {
        return child;
      }
    }
    return null;
  }

  /**
   * Carbon OnListModified (EveSpaceObject2.cpp:286-501), the owner reacting to
   * its own lists. Carbon installs itself on six of them at cpp:217-222 and the
   * lists notify it.
   *
   * Controllers link and replay the recorded variables on insert, unlink on
   * remove, and unlink every one on unload. Effect children take ownership,
   * replay variables and register with the component registry; removal
   * unregisters and clears ownership. Overlay effects replay variables only.
   * Inherited properties reach a newly inserted child or light. The LightOwner
   * component follows the list edges: registered on the first light, dropped on
   * the last removal or an unload. Decals renumber their priorities, which is
   * the one arm needing SWAPPED and MOVED. Attachments register with the
   * component registry on insert while this object is registered, and leave it
   * on remove and on unload.
   *
   * @implemented
   * @carbon
   * @param {number} event The list event flags.
   * @param {number} key The changed index.
   * @param {number} key2 The secondary index, for swaps and moves.
   * @param {*} value The inserted or removed item.
   * @param {BlueList} list The list that changed.
   */
  OnListModified(event, key = 0, key2 = 0, value = null, list = null)
  {
    const masked = event & BLUELISTEVENT.BELIST_EVENTMASK;
    const loading = (event & BLUELISTEVENT.BELIST_LOADING) !== 0;

    if (list === this.controllers && !loading)
    {
      if (masked === BLUELISTEVENT.BELIST_INSERTED && value)
      {
        value.Link(this);
        EveSpaceObject2._ApplyControllerVariables(value, this._controllerVariables, "SetVariable");
      }
      else if (masked === BLUELISTEVENT.BELIST_REMOVED && value) value.Unlink();
      else if (masked === BLUELISTEVENT.BELIST_UNLOADSTART)
      {
        for (const controller of this.controllers) controller.Unlink();
      }
    }
    else if (list === this.effectChildren && !loading)
    {
      const registry = this.IsInRegistry() ? this.GetComponentRegistry() : null;
      if (masked === BLUELISTEVENT.BELIST_INSERTED)
      {
        value.SetOwner(this);
        EveSpaceObject2._ApplyControllerVariables(value, this._controllerVariables, "SetControllerVariable");
        // Carbon's BlueCastPtr<EveEntity>, a silent QueryThisInterface (cpp:333, 340, 354).
        const inserted = registry ? BeClasses.QueryThisInterface(value, EveEntity, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
        if (inserted) inserted.Register(registry);
      }
      else if (masked === BLUELISTEVENT.BELIST_REMOVED)
      {
        const removed = registry ? BeClasses.QueryThisInterface(value, EveEntity, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
        if (removed) removed.UnRegister(registry);
        value.SetOwner(null);
      }
      else if (masked === BLUELISTEVENT.BELIST_UNLOADSTART)
      {
        for (const child of this.effectChildren)
        {
          const entity = registry ? BeClasses.QueryThisInterface(child, EveEntity, child.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
          if (entity) entity.UnRegister(registry);
          child.SetOwner(null);
        }
      }
    }
    else if (list === this.overlayEffects && !loading && masked === BLUELISTEVENT.BELIST_INSERTED)
    {
      EveSpaceObject2._ApplyControllerVariables(value, this._controllerVariables, "SetControllerVariable");
    }

    // Independent of the LOADING guard above: inherited properties reach a
    // child or light however it arrived (cpp:387-406).
    if (masked === BLUELISTEVENT.BELIST_INSERTED && this.inheritProperties
      && (list === this.effectChildren || list === this.lights)
      && BeClasses.DynamicCast(value, IEveInheritPropertiesOwner))
    {
      value.SetInheritProperties(this.inheritProperties.GetProperties());
    }

    if (list === this.lights) this._OnLightListModified(masked);
    if (list === this.decals) this._OnDecalListModified(masked, key, key2);

    // Attachments join and leave the registry with the list (cpp:466-500); each cast is Carbon's
    // BlueCastPtr<EveEntity>, a silent QueryThisInterface (cpp:473, 480, 490).
    if (list === this.attachments && !loading)
    {
      if (masked === BLUELISTEVENT.BELIST_INSERTED)
      {
        if (this.IsInRegistry())
        {
          const entity = BeClasses.QueryThisInterface(value, EveEntity, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
          if (entity) entity.Register(this.GetComponentRegistry());
        }
      }
      else if (masked === BLUELISTEVENT.BELIST_REMOVED)
      {
        const entity = BeClasses.QueryThisInterface(value, EveEntity, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
        if (entity) entity.UnRegister(this.GetComponentRegistry());
      }
      else if (masked === BLUELISTEVENT.BELIST_UNLOADSTART)
      {
        if (this.IsInRegistry())
        {
          for (const attachment of this.attachments)
          {
            const entity = BeClasses.QueryThisInterface(attachment, EveEntity, attachment.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
            if (entity) entity.UnRegister(this.GetComponentRegistry());
          }
        }
      }
    }
  }

  /**
   * Carbon cpp:408-427: the LightOwner component follows the list EDGES - the
   * first light registers it, the last removal or an unload drops it. The same
   * size rule RegisterComponents applies at registration time.
   *
   * @param {number} masked The list event, masked to its change bits.
   */
  _OnLightListModified(masked)
  {
    const registry = this.GetComponentRegistry();
    if (!registry) return;
    if (masked === BLUELISTEVENT.BELIST_UNLOADSTART || (masked === BLUELISTEVENT.BELIST_REMOVED && !this.lights.length))
    {
      registry.UnRegisterComponent(EveComponentType.LightOwner, this);
    }
    else if (masked === BLUELISTEVENT.BELIST_INSERTED && this.lights.length === 1)
    {
      registry.RegisterComponent(EveComponentType.LightOwner, this);
    }
  }

  /**
   * Carbon cpp:429-464: a decal's priority IS its index, so every structural
   * change renumbers from the affected position. The append special case is
   * Carbon's own comment - "in case someone calls the append function of
   * bluelist from python" - and it renumbers the last entry alone.
   *
   * @param {number} masked The list event, masked to its change bits.
   * @param {number} key The changed index.
   * @param {number} key2 The secondary index, for swaps and moves.
   */
  _OnDecalListModified(masked, key, key2)
  {
    const decals = this.decals;
    if (masked === BLUELISTEVENT.BELIST_INSERTED && key === decals.length)
    {
      decals[decals.length - 1].SetPriority(decals.length - 1);
      return;
    }
    if (masked === BLUELISTEVENT.BELIST_INSERTED || masked === BLUELISTEVENT.BELIST_REMOVED)
    {
      for (let index = key; index < decals.length; index++) decals[index].SetPriority(index);
      return;
    }
    if (masked === BLUELISTEVENT.BELIST_SWAPPED)
    {
      decals[key].SetPriority(key);
      decals[key2].SetPriority(key2);
      return;
    }
    if (masked === BLUELISTEVENT.BELIST_MOVED)
    {
      const low = Math.min(key, key2);
      const high = Math.max(key, key2);
      for (let index = low; index <= high && index < decals.length; index++) decals[index].SetPriority(index);
    }
  }

  /**
   * Appends an effect child, first giving it the hull's inherited properties and
   * then replaying the current controller variables onto it, so a late addition
   * starts in the same state as the rest.
   *
   * @adapted
   * @carbon
   * @param {EveSpaceObjectChild} child The child to append.
   * @returns {EveSpaceObjectChild} The child.
   */
  AddToEffectChildrenList(child)
  {
    // Carbon cpp:3403-3414 sets the inherited properties here, and the list's
    // INSERTED arm sets them again (cpp:386-396); the ownership and the
    // variable replay are the arm's (cpp:322-342).
    if (this.inheritProperties)
    {
      if (BeClasses.DynamicCast(child, IEveInheritPropertiesOwner)) child.SetInheritProperties(this.inheritProperties.GetProperties());
    }

    this.effectChildren.Append(child);
    this.InvalidateMergedLocators("structure");
    return child;
  }

  /**
   * Appends a light, first giving it the hull's inherited properties.
   *
   * @implemented
   * @carbon
   * @param {Tr2Light} light The light to append.
   */
  AddLight(light)
  {
    // The inherited properties and the LightOwner registration on the FIRST
    // light are the hook's (cpp:397-427).
    this.lights.Append(light);
  }

  /**
   * Drops every light from the hull; component registration is not revisited
   * here.
   *
   * @implemented
   * @carbon
   */
  ClearLights()
  {
    // UNLOADSTART, which is what drops the LightOwner component registration
    // (cpp:408-416). Emptying the array by hand left it registered.
    this.lights.Clear();
  }

  /**
   * Removes an effect child; a child not attached to this hull is left alone.
   *
   * @adapted the unregistration is left to OnListModified's REMOVED arm, where Carbon also unregisters the child here
   *   before the Remove (EveSpaceObject2.cpp:3417-3431); a removal invalidates the merged locators
   * @carbon
   * @param {EveSpaceObjectChild} child The child to remove.
   */
  RemoveFromEffectChildrenList(child)
  {
    // The unregister and the cleared ownership are the REMOVED arm's
    // (cpp:339-348).
    const index = this.effectChildren.FindKey(child);
    if (index < 0) return;
    this.effectChildren.Remove(index);
    this.InvalidateMergedLocators("structure");
  }

  /**
   * Sets the curve that rotates the model within the hull's ball rotation, or
   * clears it when passed nothing.
   *
   * @implemented
   * @carbon
   * @param {ITriQuaternionFunction|null} curve The model rotation curve; missing means null.
   */
  SetModelRotationCurve(curve)
  {
    this.modelRotationCurve = curve ?? null;
  }

  /**
   * Returns the model rotation curve, or null when none is set.
   *
   * @implemented
   * @carbon
   * @returns {ITriQuaternionFunction|null} The model rotation curve.
   */
  GetModelRotationCurve()
  {
    return this.modelRotationCurve;
  }

  /**
   * Sets the curve that offsets the model within the hull's ball position, or
   * clears it when passed nothing.
   *
   * @implemented
   * @carbon
   * @param {ITriVectorFunction|null} curve The model translation curve; missing means null.
   */
  SetModelTranslationCurve(curve)
  {
    this.modelTranslationCurve = curve ?? null;
  }

  /**
   * Returns the model translation curve, or null when none is set.
   *
   * @implemented
   * @carbon
   * @returns {ITriVectorFunction|null} The model translation curve.
   */
  GetModelTranslationCurve()
  {
    return this.modelTranslationCurve;
  }

  /**
   * Rebuilds the hull world transform for a frame from the ball position and rotation curves plus the optional model translation and rotation curves, applies modelScale as a uniform scale, then refreshes the inverse transform and the world bounds; the previous world transform is kept for motion vectors and the world velocity comes from the position curve's derivative.
   *
   * @adapted static scratch replaces Carbon's stack locals, and the curves' Be::Time overloads have their own names;
   *   returns whether the transform was rebuilt where Carbon returns nothing; the outgoing transform is also kept in
   *   lastWorldTransform, a member Carbon lacks.
   * @param {number} time Frame time; repeating the previous call's time is a no-op.
   * @returns {boolean} False when the transform had already been built for this time.
   * @carbon
   */
  UpdateWorldTransform(time)
  {
    if (this._lastUpdateTransformTime === time)
    {
      return false;
    }
    this._lastUpdateTransformTime = time;
    mat4.copy(this.lastWorldTransform, this.worldTransform);
    // Carbon cpp:3056-3057: the OUTGOING transform becomes worldTransformLast,
    // stored transposed in both records, before the new one is built.
    RawData.WriteTransposed(this._vsData.GetData(), VS_WORLD_LAST, this.lastWorldTransform);
    RawData.WriteTransposed(this._psData.GetData(), PS_WORLD_LAST, this.lastWorldTransform);
    this._vsData.Invalidate();
    this._psData.Invalidate();

    if (this.translationCurve)
    {
      this.translationCurve.Update__Ticks(time, this.worldPosition);
      this.translationCurve.GetValueDotAt__Ticks(time, this.worldVelocity);
    }
    else
    {
      vec3.zero(this.worldPosition);
      vec3.zero(this.worldVelocity);
    }

    if (this.rotationCurve) this.rotationCurve.Update__Ticks(time, this.worldRotation);
    else quat.identity(this.worldRotation);
    if (this.modelRotationCurve)
    {
      const _modelRotation = EveSpaceObject2._modelRotation, _rotation = EveSpaceObject2._rotation;
      this.modelRotationCurve.Update__Ticks(time, _modelRotation);
      // Carbon (row-vector): rotation = modelRotation * m_worldRotation - model first.
      quat.multiply(_rotation, this.worldRotation, _modelRotation);
      mat4.fromQuat(this.worldTransform, _rotation);
    }
    else
    {
      mat4.fromQuat(this.worldTransform, this.worldRotation);
    }
    if (this.modelScale !== 1)
    {
      // Carbon (row-vector): m_worldTransform * scaleMatrix - scale LAST
      // (cpp:3092-3097). gl mat4.scale builds W*S = scale FIRST; equivalent
      // ONLY because modelScale is strictly uniform (a uniform scale commutes
      // with the pure rotation here). If modelScale ever becomes a vec3 this
      // must become mat4.multiply(w, S, w) per the swap rule.
      mat4.scale(this.worldTransform, this.worldTransform, [this.modelScale, this.modelScale, this.modelScale]);
    }

    if (this.modelTranslationCurve)
    {
      const modelTranslation = EveSpaceObject2._modelTranslation;
      this.modelTranslationCurve.Update__Ticks(time, modelTranslation);
      vec3.transformMat4(modelTranslation, modelTranslation, this.worldTransform);
      this.worldTransform[12] = this.worldPosition[0] + modelTranslation[0];
      this.worldTransform[13] = this.worldPosition[1] + modelTranslation[1];
      this.worldTransform[14] = this.worldPosition[2] + modelTranslation[2];
    }
    else
    {
      this.worldTransform[12] = this.worldPosition[0];
      this.worldTransform[13] = this.worldPosition[1];
      this.worldTransform[14] = this.worldPosition[2];
    }

    // Inverse( m_worldTransform ), unconditional: a singular matrix comes back as itself.
    mat4.inverseCarbon(this.inverseWorldTransform, this.worldTransform);
    return true;
  }

  /**
   * Refreshes Carbon's realized world-space sphere from the dynamic skinned
   * sphere when available, otherwise from the authored local sphere.
   *
   * @implemented
   * @carbon
   */
  UpdateWorldBounds()
  {
    const updater = this.animationUpdater;
    if (this.dynamicBoundingSphereEnabled && updater && updater.IsInitialized())
    {
      updater.GetDynamicBounds(
        this._dynamicBoundingSphere, this._localAabbMin, this._localAabbMax);
      if (this._dynamicBoundingSphere[3] > 0)
      {
        vec3.transformMat4(this.modelWorldPosition, this._dynamicBoundingSphere, this.worldTransform);
        this._boundingSphereWorldRadius = this.modelScale * this._dynamicBoundingSphere[3];

        return;
      }
    }
    if (this.boundingSphereRadius > 0)
    {
      vec3.transformMat4(this.modelWorldPosition, this.boundingSphereCenter, this.worldTransform);
      this._boundingSphereWorldRadius = this.modelScale * this.boundingSphereRadius;
    }
  }

  /**
   * Carbon EveSpaceObject2::PrepareShaderData (cpp:761-790): refreshes the
   * world bounds, packs the ship data, and derives the clip-sphere dissolve
   * values into the persistent per-object records.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext The frame's update context, handed to the impact overlay.
   */
  PrepareShaderData(updateContext = null)
  {
    this.UpdateWorldBounds();

    // An impact overlay may damp the activation strength; otherwise full on.
    this.spaceObjectShipData[1] = this.impactOverlay
      ? this.impactOverlay.GetActivationStrength(updateContext)
      : 1;
    this.spaceObjectShipData[3] = this.GetBoundingSphereRadius();
    this.spaceObjectShipData[2] = this.dirtLevel;

    // clipSphereFactor runs 0 (fully visible) to 1 (invisible); the shader gets
    // a signed squared radius rather than the factor itself.
    let normalizedBoundingRadius = this.GetBoundingSphereRadius() / (this.modelScale === 0 ? 1 : this.modelScale);
    const clipOffset = vec3.length(this.clipSphereCenter);
    normalizedBoundingRadius += clipOffset;
    const insideSpherePercentage = Math.min(1, clipOffset / normalizedBoundingRadius);
    const dissolveRadius = this.clipSphereFactor * normalizedBoundingRadius * (1 + insideSpherePercentage);

    const center = this.GetBoundingSphereCenter(BOUNDING_CENTER_SCRATCH);
    const clipSphereCenter = EveSpaceObject2._clipSphereCenterScratch;
    vec3.add(clipSphereCenter, this.clipSphereCenter, center);
    const clipRadiusSq = Math.sign(dissolveRadius) * dissolveRadius * dissolveRadius;

    const vs = this._vsData.GetData(), ps = this._psData.GetData();
    ps[PS_CLIP_SPHERE_CENTER] = clipSphereCenter[0];
    ps[PS_CLIP_SPHERE_CENTER + 1] = clipSphereCenter[1];
    ps[PS_CLIP_SPHERE_CENTER + 2] = clipSphereCenter[2];
    ps[PS_CLIP_RADIUS_SQ] = clipRadiusSq;
    vs[VS_CLIP_DATA] = clipSphereCenter[0];
    vs[VS_CLIP_DATA + 1] = clipSphereCenter[1];
    vs[VS_CLIP_DATA + 2] = clipSphereCenter[2];
    vs[VS_CLIP_DATA + 3] = clipRadiusSq;

    const dissolveRadius2 = this.clipSphereFactor2 * normalizedBoundingRadius * (1 + insideSpherePercentage);
    ps[PS_CLIP_RADIUS2_SQ] = Math.sign(dissolveRadius2) * dissolveRadius2 * dissolveRadius2;
    ps[PS_CLIP_SPHERE_FACTOR] = this.clipSphereFactor;
    ps[PS_CLIP_SPHERE_FACTOR2] = this.clipSphereFactor2;
    this._vsData.Invalidate();
    this._psData.Invalidate();
  }

  /**
   * Carbon EveSpaceObject2::UpdateShLighting (cpp:1394-1404): asks the scene's
   * SH lighting manager for this hull's secondary-lighting coefficients, faded
   * in across the low-detail threshold so a hull entering that range does not
   * pop. The coefficients are cleared first, which is also what leaves the
   * unwritten tail zero on the L1 path.
   *
   * @implemented
   * @param {Object} manager - Tr2ShLightingManager
   * @param {Object} [updateContext] - frame context, for the detail thresholds
   * @returns {boolean} False when the hull is below the low-detail threshold; otherwise true.
   * @carbon
   */
  UpdateShLighting(manager, updateContext = null)
  {
    const coefficients = this._psShLighting;

    coefficients.fill(0);

    const lowThreshold = updateContext.GetLowDetailThreshold();

    if (!(this.estimatedPixelDiameterWithChildren > lowThreshold))
    {
      return false;
    }

    const mediumThreshold = updateContext.GetMediumDetailThreshold();
    const intensityFadeRadius = (mediumThreshold - lowThreshold) * 0.25;
    const intensity = Math.min(Math.max((this.estimatedPixelDiameterWithChildren - lowThreshold) / intensityFadeRadius, 0), 1);

    manager.GetLighting(
      this.worldPosition,
      intensity,
      this.boundingSphereRadius * EveSpaceObject2.secondaryLightingRadiusCutoffFactor,
      coefficients
    );

    return true;
  }

  /**
   * Registers this hull as a secondary light source (EveSpaceObject2.cpp:503-507):
   * its world translation, its secondary-lighting sphere radius and albedo, and
   * no emissive colour. The translation is one live view, which unregistering
   * matches by identity.
   *
   * @adapted Carbon passes the radius as a pointer the manager reads live;
   *   a getter supplies the current value at every source refresh.
   * @param {import("../../core/lighting/Tr2ShLightingManager.js").Tr2ShLightingManager} manager The scene's manager.
   * @returns {boolean} Whether the manager registered it.
   * @carbon
   */
  RegisterSecondaryLightSource(manager)
  {
    return manager.RegisterSecondaryLightSource(this._GetWorldTranslation(), () => this.secondaryLightingSphereRadius, this.albedoColor, EveSpaceObject2._noEmissiveColor);
  }

  /**
   * Unregisters this hull as a secondary light source (EveSpaceObject2.cpp:509-512).
   *
   * @adapted no raw pointers: a translation view of the world transform is the registration key; returns the manager's
   *   result where Carbon returns nothing.
   * @param {import("../../core/lighting/Tr2ShLightingManager.js").Tr2ShLightingManager} manager The scene's manager.
   * @returns {boolean} Whether the manager removed it.
   * @carbon
   */
  UnregisterSecondaryLightSource(manager)
  {
    return manager.UnregisterSecondaryLightSource(this._GetWorldTranslation());
  }

  /**
   * The live translation view of the world transform, made once.
   *
   * @returns {Float32Array} Elements 12-14 of the world transform.
   */
  _GetWorldTranslation()
  {
    this._worldTranslation ??= this.worldTransform.subarray(12, 15);
    return this._worldTranslation;
  }

  /** Carbon's `s_noEmissiveColor` (EveSpaceObject2.cpp:505).
   * Zero emissive color supplied when registering secondary lighting.
   * @type {Float32Array}
   */
  static _noEmissiveColor = vec4.create();

  /**
   * Carbon EveSpaceObject2::ClearShLighting (cpp:1406-1409): drops this hull's
   * secondary-lighting contribution back to nothing.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  ClearShLighting()
  {
    this._psShLighting.fill(0);

    return true;
  }

  /**
   * Carbon EveSpaceObject2::GetParentData (cpp:1859-1871): the values an
   * attachment needs from its hull. `shLighting` is a LIVE view into the PS
   * record, exactly as Carbon hands out a raw pointer into m_psData - an
   * attachment reading it sees the hull's current coefficients.
   *
   * @implemented
   * @param {Object} out - caller-owned record, refreshed in place
   * @returns {object} out
   * @carbon
   */
  GetParentData(out)
  {
    mat4.copy(out.transform, this.worldTransform);
    // Carbon memsets the record and never assigns killCount on this path.
    out.killCount = 0;
    vec4.copy(out.shipData, this.spaceObjectShipData);
    const ps = this._psData.GetData();
    out.clipSphereCenter[0] = ps[PS_CLIP_SPHERE_CENTER];
    out.clipSphereCenter[1] = ps[PS_CLIP_SPHERE_CENTER + 1];
    out.clipSphereCenter[2] = ps[PS_CLIP_SPHERE_CENTER + 2];
    out.clipRadiusSq = ps[PS_CLIP_RADIUS_SQ];
    out.clipRadius2Sq = ps[PS_CLIP_RADIUS2_SQ];
    out.clipFactor = ps[PS_CLIP_SPHERE_FACTOR];
    out.clipFactor2 = ps[PS_CLIP_SPHERE_FACTOR2];
    out.shLighting = this._psShLighting;
    out.customData[0] = ps[PS_CUSTOM_DATA];
    out.customData[1] = ps[PS_CUSTOM_DATA + 1];
    out.customData[2] = ps[PS_CUSTOM_DATA + 2];
    out.customData[3] = ps[PS_CUSTOM_DATA + 3];

    return out;
  }

  /**
   * Carbon EveSpaceObject2::GetPerObjectStructs (cpp:1468-1473): copies both
   * records into the caller's, with the VS record's customData taken from the
   * PS record as Carbon does.
   *
   * @implemented
   * @param {RawData} vsData Receives a copy of the vertex-stage record.
   * @param {RawData} psData Receives a copy of the pixel-stage record.
   * @carbon
   */
  GetPerObjectStructs(vsData, psData)
  {
    vsData.CopyFrom(this._vsData);
    psData.CopyFrom(this._psData);

    const vs = vsData.GetData(), ps = this._psData.GetData();
    vs[VS_CUSTOM_DATA] = ps[PS_CUSTOM_DATA];
    vs[VS_CUSTOM_DATA + 1] = ps[PS_CUSTOM_DATA + 1];
    vs[VS_CUSTOM_DATA + 2] = ps[PS_CUSTOM_DATA + 2];
    vs[VS_CUSTOM_DATA + 3] = ps[PS_CUSTOM_DATA + 3];
  }

  /**
   * Refreshes the world transform, then - when the update flag is on - places the observers, stamps the LOD-gated curve clock while advancing the overlay effects, runs the effect children's synchronous pass with the current placement, and updates the impact overlay; the overlay effects receive the context time as both clocks, as Carbon does.
   * Effect children borrow the root bone palette (cpp:594).
   *
   * @adapted the CPU animation updater advances by the context delta instead of the native clock.
   * @param {EveUpdateContext} updateContext The frame's update context; supplies the time.
   * @returns {boolean} False when the update flag is off; the world transform is refreshed either way.
   * @carbon
   */
  UpdateSyncronous(updateContext)
  {
    const time = updateContext.GetTime();
    this.UpdateWorldTransform(time);
    this._UpdateAudioGeometry();
    if (!this.update)
    {
      return false;
    }

    const observerTransform = this.GetObserverTransform(this._observerTransform);
    for (let i = 0; i < this.observers.length; i++)
    {
      const observer = this.observers[i];
      observer.SetParentBall(this.translationCurve); // Carbon: SetParentBall( m_ballPosition ) (cpp:577)
      observer.Update(observerTransform);
    }

    // Carbon cpp:557-560: PrePhysicsAnimation reads Tr2Renderer's animation
    // clock; this port's updater steps by the frame's delta instead.
    // Browser owner links may have expired while updates were suspended.
    // Rebind before sampling; unchanged live bindings retain their pose.
    if (this.mesh) this.PrepareForAnimation();
    this.animationUpdater.Update(updateContext.GetDeltaT());

    // LOD-gated curve/overlay stamp (Carbon EveSpaceObject2::UpdateSyncronous:
    // ShouldUpdate(m_lodLevelWithChildren, time - m_lastCurveUpdateTime)).
    // Overlay effects receive the context time as BOTH clocks, as Carbon does;
    // the async pass updates curve sets only on frames stamped here.
    if (EveLODHelper.ShouldUpdate(this._lodLevelWithChildren, CcpTime.timeAsDouble(time - this._lastCurveUpdateTime)))
    {
      this._lastCurveUpdateTime = time;
      for (let i = 0; i < this.overlayEffects.length; i++)
      {
        const overlay = this.overlayEffects[i];
        overlay.Update(time, time);
      }
    }

    if (this.effectChildren.length)
    {
      const params = this._syncParams.Copy(EveSpaceObject2._freshParams);
      params.spaceObjectParent = this;
      params.ownerMaxSpeed = this.maxSpeed;
      params.activationStrength = this.activationStrength;
      this.GetLocalToWorldTransform(params.localToWorldTransform);
      params.ballPosition = this.translationCurve; // Carbon: params.ballPosition = m_ballPosition (cpp:592)
      // Carbon cpp:594/719 borrows the root mesh-bone palette in both phases.
      const boneList = getBoneList(this.animationUpdater);
      const bones = boneList.bones, boneCount = boneList.boneCount;
      params.bones = bones;
      params.boneCount = boneCount;
      for (let i = 0; i < this.effectChildren.length; i++)
      {
        const child = this.effectChildren[i];
        params.isVisible = this.display && (this.DisplayChildren() || child.IsAlwaysOn());
        child.UpdateSyncronous(updateContext, params);
      }
    }

    this.EnsureChildLocatorMerged();
    this.UpdateDamageLocatorFilter();
    if (this.impactOverlay) this.impactOverlay.UpdateSyncronous(updateContext, this);

    // cpp:612-622: as a secondary light emitter the object is a sphere of its bounding box's volume.
    if (this.secondaryLightingSphereRadius <= 0 && this.mesh)
    {
      const geometry = this.mesh.GetGeometryResource();
      if (geometry && geometry.IsGood() && geometry.GetBoundingBox(this.mesh.GetMeshIndex(), SECONDARY_AABB_MIN, SECONDARY_AABB_MAX))
      {
        const boxVolume = (SECONDARY_AABB_MAX[0] - SECONDARY_AABB_MIN[0]) * (SECONDARY_AABB_MAX[1] - SECONDARY_AABB_MIN[1])
          * (SECONDARY_AABB_MAX[2] - SECONDARY_AABB_MIN[2]);
        this.secondaryLightingSphereRadius = Math.pow(boxVolume / 4 * 3 / Math.PI, 1 / 3);
      }
    }
    return true;
  }

  /**
   * Runs the controllers at a frequency derived from the hull's estimated pixel diameter against the context's high-detail threshold, advances the object curve sets only on frames the synchronous LOD gate stamped, then updates the transform children, the effect children and the impact overlay.
   * Carbon cpp:728-738 updates attachment lights from the prepared ship data
   * before the impact overlay; effect children borrow the root bone palette
   * at cpp:719.
   *
   * @adapted JS runs this phase serially and returns the controller frequency; the native method is void.
   * @param {EveUpdateContext} updateContext The frame's update context; supplies the high-detail threshold.
   * @returns {number} The controller update frequency in 0..1, which is also handed to the effect children; 0 when the hull is not visible or the update flag is off.
   * @carbon
   */
  UpdateAsyncronous(updateContext)
  {
    // Carbon cpp:627: re-arm the once-per-frame palette upload.
    this._boneOffsets.AdvanceFrame();

    if (!this.update)
    {
      return 0;
    }

    const threshold = updateContext.GetHighDetailThreshold();
    const frequency = this.isVisible && threshold > 0
      ? Math.min(1, this.estimatedPixelDiameter / threshold)
      : 0;
    for (let i = 0; i < this.controllers.length; i++)
    {
      const controller = this.controllers[i];
      controller.Update(frequency);
    }

    // Carbon cpp:652-689: the persistent buffers are invalidated once per
    // frame, then the shader data is prepared and copied into both records.
    this._vsData.Invalidate();
    this._psData.Invalidate();

    const previousActivationStrength = this.spaceObjectShipData[1];
    this.PrepareShaderData(updateContext);
    if (previousActivationStrength !== this.spaceObjectShipData[1])
    {
      this.SetControllerVariable("ActivationStrength", this.spaceObjectShipData[1]);
    }

    const vs = this._vsData.GetData(), ps = this._psData.GetData();
    ps.set(this.spaceObjectShipData, PS_SHIP_DATA);
    vs.set(this.spaceObjectShipData, VS_SHIP_DATA);
    // m_psData.customData is script/SOF-driven; the model field is its author.
    ps.set(this.customShaderData, PS_CUSTOM_DATA);
    // Both records carry the same two matrices; each is written from the
    // LOGICAL transform, which produces the bytes Carbon's `m_psData.x =
    // m_vsData.x` copy of the already-transposed value produces.
    RawData.WriteTransposed(vs, VS_WORLD, this.worldTransform);
    RawData.WriteTransposed(vs, VS_INV_WORLD, this.inverseWorldTransform);
    RawData.WriteTransposed(ps, PS_WORLD, this.worldTransform);
    RawData.WriteTransposed(ps, PS_INV_WORLD, this.inverseWorldTransform);

    // Carbon's `Vector4( v, 0.f )` (cpp:669-670).
    const shapeCenter = EveSpaceObject2._shapeCenterScratch;
    const shapeRadius = EveSpaceObject2._shapeRadiusScratch;
    this.GetShapeEllipsoid(shapeCenter, shapeRadius);
    vs[VS_ELLPSOID_RADII] = shapeRadius[0];
    vs[VS_ELLPSOID_RADII + 1] = shapeRadius[1];
    vs[VS_ELLPSOID_RADII + 2] = shapeRadius[2];
    vs[VS_ELLPSOID_RADII + 3] = 0;
    vs[VS_ELLPSOID_CENTER] = shapeCenter[0];
    vs[VS_ELLPSOID_CENTER + 1] = shapeCenter[1];
    vs[VS_ELLPSOID_CENTER + 2] = shapeCenter[2];
    vs[VS_ELLPSOID_CENTER + 3] = 0;

    if (this.impactOverlay)
    {
      ps[PS_IMPACT_DATA_OFFSET] = this.impactOverlay.GetDataTextureOffset();
    }

    for (let slot = 0; slot < EveSpaceObject2.CUSTOM_MASK_MAX; slot++)
    {
      if (this.customMasks.length > slot)
      {
        this.customMasks[slot].FillPerObjectData(slot, this._vsData, this._psData);
      }
      else
      {
        EveCustomMask.ZeroPerObjectData(slot, this._vsData, this._psData);
      }
    }

    // Object-level curve sets update only on frames the sync-side LOD gate
    // stamped, receiving the context time as BOTH realTime and simTime
    // (Carbon EveSpaceObject2::UpdateAsyncronous: if (m_lastCurveUpdateTime ==
    // time) (*it)->Update(time, time)).
    const time = updateContext.GetTime();
    if (this._lastCurveUpdateTime === time)
    {
      for (let i = 0; i < this.curveSets.length; i++)
      {
        const curveSet = this.curveSets[i];
        curveSet.Update__RealTimeSimTime(time, time);
      }
    }

    for (let i = 0; i < this.children.length; i++)
    {
      const child = this.children[i];
      child.Update__UpdateContext(updateContext);
    }

    if (this.effectChildren.length)
    {
      const params = this._asyncParams.Copy(EveSpaceObject2._freshParams);
      params.spaceObjectParent = this;
      params.ownerMaxSpeed = this.maxSpeed;
      params.activationStrength = this.activationStrength;
      params.controllerUpdateFrequency = frequency;
      this.GetLocalToWorldTransform(params.localToWorldTransform);
      params.ballPosition = this.translationCurve; // Carbon: params.ballPosition = m_ballPosition (cpp:717)
      // Carbon cpp:594/719 borrows the root mesh-bone palette in both phases.
      const boneList = getBoneList(this.animationUpdater);
      const bones = boneList.bones, boneCount = boneList.boneCount;
      params.bones = bones;
      params.boneCount = boneCount;
      for (let i = 0; i < this.effectChildren.length; i++)
      {
        const child = this.effectChildren[i];
        params.isVisible = this.display && (this.DisplayChildren() || child.IsAlwaysOn());
        child.UpdateAsyncronous(updateContext, params);
      }
    }

    // Carbon EveSpaceObject2.cpp:728-738: update every attachment's lights
    // before the impact overlay, using the current borrowed bone palette.
    if (this.attachments.length)
    {
      const boneList = getBoneList(this.animationUpdater);
      const bones = boneList.bones, boneCount = boneList.boneCount;
      for (let i = 0; i < this.attachments.length; i++)
      {
        const attachment = this.attachments[i];
        attachment.UpdateLights(this.worldTransform, bones, boneCount, this.spaceObjectShipData[1], this.spaceObjectShipData[0]);
      }
    }

    if (this.impactOverlay) this.impactOverlay.UpdateAsyncronous(updateContext, this);
    return frequency;
  }

  /**
   * Updates Carbon's visibility, pixel-size, and mesh-LOD state, then forwards
   * visibility to the explicitly owned visual branches.
   * Carbon: UpdateVisibility (trinity/trinity/Eve/SpaceObject/EveSpaceObject2.cpp:1588-1726).
   *
   * @adapted raytracing mesh updates are not ported.
   * @carbon
   * @param {EveUpdateContext} updateContext The frame's update context; supplies the frustum and thresholds.
   * @param {mat4} _parentTransform Unused; identity by default.
   * @returns {boolean} Whether the hull is visible.
   */
  UpdateVisibility(updateContext = null, _parentTransform = EveSpaceObject2._identityTransform)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSpaceObject2::UpdateVisibility");
    try
    {
      this.isVisible = false;
      this._isMeshVisible = false;
      this._isInFrustum = false;
      if (!this.display)
      {
        return false;
      }

      this.lodLevel = Tr2Lod.TR2_LOD_LOW;
      this._lodLevelWithChildren = Tr2Lod.TR2_LOD_LOW;
      this._impostorMode = false;

      const frustum = updateContext.GetFrustum();
      const lowThreshold = updateContext.GetLowDetailThreshold();
      const mediumThreshold = updateContext.GetMediumDetailThreshold();
      const visibilityThreshold = updateContext.GetVisibilityThreshold();
      const invLodFactor = updateContext.GetInvLodFactor();

      if (this.boundingSphereRadius > 0 && this._boundingSphereWorldRadius > 0)
      {
        EveSpaceObject2._SetSphere(
          EveSpaceObject2._worldSphere,
          this.modelWorldPosition,
          this._boundingSphereWorldRadius
        );
        if (frustum.IsSphereVisible(EveSpaceObject2._worldSphere))
        {
          this.EstimatePixelDiameter(frustum);
          this._isMeshVisible = true;
        }
      }

      // Bones so a bone-parented attachment's bounds follow its bone, which is
      // what drives the per-bone AABB union (Carbon BoundingBox.cpp:815-833).
      const boneList = getBoneList(this.animationUpdater);
      const bones = boneList.bones, boneCount = boneList.boneCount;

      for (let i = 0; i < this.attachments.length; i++)
      {
        const attachment = this.attachments[i];
        if (!attachment) continue;
        if (attachment.UpdateVisibility(updateContext, this.worldTransform, bones, boneCount))
        {
          this._isMeshVisible = true;
          this.isVisible = true;
        }
      }

      if (this.DisplayChildren())
      {
        for (let i = 0; i < this.children.length; i++)
        {
          const child = this.children[i];
          child.UpdateVisibility(updateContext, this.worldTransform);
        }
      }

      if (this.GetBoundingSphere(EveSpaceObject2._worldSphere, 1))
      {
        this._isInFrustum = frustum.IsSphereVisible(EveSpaceObject2._worldSphere);
        this.estimatedPixelDiameterWithChildren = frustum.GetPixelSizeAccrossEst(EveSpaceObject2._worldSphere);
        if (this._isInFrustum && this.estimatedPixelDiameterWithChildren >= visibilityThreshold)
        {
          this.isVisible = true;
        }
      }

      if (this.isVisible)
      {
        if (this.estimatedPixelDiameter > mediumThreshold) this.lodLevel = Tr2Lod.TR2_LOD_HIGH;
        else if (this.estimatedPixelDiameter > lowThreshold) this.lodLevel = Tr2Lod.TR2_LOD_MEDIUM;

        if (this.estimatedPixelDiameterWithChildren > mediumThreshold) this._lodLevelWithChildren = Tr2Lod.TR2_LOD_HIGH;
        else if (this.estimatedPixelDiameterWithChildren > lowThreshold) this._lodLevelWithChildren = Tr2Lod.TR2_LOD_MEDIUM;
        else if (this.estimatedPixelDiameterWithChildren > lowThreshold * 0.5) this._lodLevelWithChildren = Tr2Lod.TR2_LOD_LOW;
        else
        {
          // The smallest objects become impostors when LOD selection allows it (cpp:1678-1682).
          this._lodLevelWithChildren = Tr2Lod.TR2_LOD_LOW;
          this._impostorMode = this._allowLodSelection;
        }
      }

      const emitterType = getRegisteredConstructor("ITr2AudEmitter");
      for (let i = 0; i < this.observers.length; i++)
      {
        const observer = this.observers[i];
        // Carbon dynamic_cast<ITr2AudEmitter*>( observer->GetObserver() ) (cpp UpdateVisibility); the
        // audio layer registers the interface, so it is resolved by name.
        const emitter = emitterType ? BeClasses.DynamicCast(observer.GetObserver(), emitterType) : null;
        if (emitter) emitter.SetVisibility(this.isVisible);
      }
      for (let i = 0; i < this.effectChildren.length; i++)
      {
        const child = this.effectChildren[i];
        child.UpdateVisibility(updateContext, this.worldTransform, this._lodLevelWithChildren);
      }

      // Carbon cpp:1699-1711: the decals take one ParentData built for the pass,
      // after the mesh bone palette when the updater has one.
      if (this._isMeshVisible)
      {
        const parentData = this.GetParentData(this._decalParentData);
        for (let i = 0; i < this.decals.length; i++)
        {
          const decal = this.decals[i];
          if (boneCount) decal.SetBoneMatrix(bones, boneCount);
          decal.UpdateVisibility(updateContext, parentData);
        }
      }

      // Carbon EveSpaceObject2.cpp:1714-1715 sizes EVERY object, mesh or not: a
      // mesh-less modular object still draws its impacts at this LOD.
      EveSpaceObject2._SetSphere(
        EveSpaceObject2._worldSphere,
        this.modelWorldPosition,
        this._boundingSphereWorldRadius
      );
      this._meshScreenSize = frustum.GetPixelSizeAccrossEst(EveSpaceObject2._worldSphere) * invLodFactor;
      if (!this._allowLodSelection) this._meshScreenSize = FLOAT_MAX;
      if (this.mesh)
      {
        this.mesh.UseWithScreenSize(this._meshScreenSize, this._boundingSphereWorldRadius);
      }
      return this.isVisible;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon RegisterWithQuadRenderer (EveSpaceObject2.cpp:2223-2233): the
   * effect children and the attachments (sprite and spotlight sets) register
   * their quad effects.
   *
   * @implemented
   * @param {object} quadRenderer The scene's Tr2QuadRenderer.
   * @carbon
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    for (const child of this.effectChildren) child.RegisterWithQuadRenderer(quadRenderer);
    for (const attachment of this.attachments) attachment.RegisterWithQuadRenderer(quadRenderer);
  }

  /**
   * Carbon AddQuadsToQuadRenderer (EveSpaceObject2.cpp:2241-2263): each
   * attachment adds its quads in world space, with the ship data's activation
   * (y) and booster gain (x); the effect children follow the child display
   * rule.
   *
   * @implemented
   * @param {object} frustum The frame's frustum.
   * @param {object} quadRenderer The scene's Tr2QuadRenderer.
   * @carbon
   */
  AddQuadsToQuadRenderer(frustum, quadRenderer)
  {
    if (!this.isVisible || !this.display || this._impostorMode) return;

    const boneList = getBoneList(this.animationUpdater);
    const bones = boneList.bones, boneCount = boneList.boneCount;

    for (let i = 0; i < this.attachments.length; i++)
    {
      const attachment = this.attachments[i];
      attachment.AddToQuadRenderer(quadRenderer, this.worldTransform, this.spaceObjectShipData[1], this.spaceObjectShipData[0], bones, boneCount);
    }

    const displayChildren = this.DisplayChildren();
    for (let i = 0; i < this.effectChildren.length; i++)
    {
      const child = this.effectChildren[i];
      if (child && (displayChildren || child.IsAlwaysOn())) child.AddQuadsToQuadRenderer(frustum, quadRenderer);
    }
  }

  /**
   * Carbon EveSpaceObject2::GetRenderables (cpp:1820-1850): an object in impostor
   * mode hands itself to the impostor manager with its view-space forward and up
   * (the impostor's hash) instead of pushing its renderables; it falls back to
   * its renderables when the manager declines.
   *
   * @adapted returns `out`; the decal mesh cache is not ported.
   * @param {ITr2Renderable[]} out The frame's renderables.
   * @param {Tr2ImpostorManager|null} impostors The scene's impostor manager, if any.
   * @returns {ITr2Renderable[]} out
   * @carbon
   */
  GetRenderables__Impostors(out, impostors)
  {
    this._impostorMode = this._impostorMode && impostors !== null;
    if (!this.display || !this.isVisible) return out;
    if (this._allowLodSelection && this._isMeshVisible && this.mesh)
    {
      this.mesh.GetBoundingBox(this._localAabbMin, this._localAabbMax);
    }
    if (this._impostorMode && impostors !== null)
    {
      const view = Tr2Renderer.GetViewTransform();
      const hash = EveSpaceObject2._impostorHash;
      const vec3_0 = EveSpaceObject2._impostorScratch;
      EveSpaceObject2._TransformNormal(vec3_0, EveSpaceObject2._impostorForward, this.worldTransform);
      vec3.normalize(hash.viewDir, EveSpaceObject2._TransformNormal(hash.viewDir, vec3_0, view));
      EveSpaceObject2._TransformNormal(vec3_0, EveSpaceObject2._impostorUp, this.worldTransform);
      vec3.normalize(hash.upDir, EveSpaceObject2._TransformNormal(hash.upDir, vec3_0, view));
      this._impostorMode = impostors.Add(this, hash);
    }
    if (!this._impostorMode) this.PushRenderables(out);
    return out;
  }

  /**
   * ITr2ImpostorSource (cpp:4218-4239): every batch the object's renderables make,
   * opaque, decal, transparent and additive, for the impostor capture.
   *
   * @implemented
   * @param {TriFrustum} _frustum The capture frustum (unused, as in Carbon).
   * @param {Map<number, object>} batches Accumulators by TriBatchType.
   * @carbon
   */
  GetImpostorBatches(_frustum, batches)
  {
    const renderables = [];
    this.PushRenderables(renderables);
    for (const renderable of renderables)
    {
      const objectData = renderable.GetPerObjectData(batches.get(TriBatchType.TRIBATCHTYPE_OPAQUE));
      for (const type of EveSpaceObject2._impostorBatchTypes) renderable.GetBatches(batches.get(type), type, objectData);
    }
  }

  /**
   * ITr2ImpostorSource (cpp:4241-4246): how far the view has turned since the impostor was captured.
   *
   * @implemented
   * @carbon
   * @param {ITr2ImpostorSourceImpostorHash} oldHash The hash the impostor was captured with.
   * @param {ITr2ImpostorSourceImpostorHash} newHash The current hash.
   * @returns {number} The larger of 1 minus the view-direction dot and 1 minus the up-direction dot.
   */
  GetRenderPriority(oldHash, newHash)
  {
    const dotView = vec3.dot(oldHash.viewDir, newHash.viewDir);
    const dotUp = vec3.dot(oldHash.upDir, newHash.upDir);
    return Math.max(1 - dotView, 1 - dotUp);
  }

  /**
   * ITr2ImpostorSource (cpp:4248-4251): the object's bounding sphere.
   *
   * @implemented
   * @carbon
   * @param {vec4} sphere Receives the sphere as (x, y, z, radius).
   * @returns {boolean} What GetBoundingSphere returns.
   */
  GetImpostorBoundingSphere(sphere)
  {
    return this.GetBoundingSphere(sphere);
  }

  /**
   * ITr2ImpostorSource (cpp:4253-4261): the bounding sphere moved to last frame's world position.
   *
   * @implemented
   * @carbon
   * @param {vec4} sphere Receives the sphere as (x, y, z, radius).
   */
  GetLastImpostorBoundingSphere(sphere)
  {
    this.GetImpostorBoundingSphere(sphere);
    sphere[0] += this.lastWorldTransform[12] - this.worldTransform[12];
    sphere[1] += this.lastWorldTransform[13] - this.worldTransform[13];
    sphere[2] += this.lastWorldTransform[14] - this.worldTransform[14];
  }

  static _impostorHash = { viewDir: vec3.create(), upDir: vec3.create() };
  static _impostorScratch = vec3.create();
  static _impostorForward = vec3.fromValues(0, 0, 1);
  static _impostorUp = vec3.fromValues(0, 1, 0);
  static _impostorBatchTypes = [ TriBatchType.TRIBATCHTYPE_OPAQUE, TriBatchType.TRIBATCHTYPE_DECAL,
    TriBatchType.TRIBATCHTYPE_TRANSPARENT, TriBatchType.TRIBATCHTYPE_ADDITIVE ];

  /**
   * Carbon EveSpaceObject2::PushRenderables (cpp:1529-1550): the hull itself while its mesh is visible and loaded,
   * then the children and decals. Virtual in Carbon: EveSwarm replaces it with its per-fighter renderables.
   *
   * @implemented
   * @param {ITr2Renderable[]} out - the frame's renderable list
   * @carbon
   */
  PushRenderables(out)
  {
    if (this.mesh && this._isMeshVisible && this.mesh.IsLoading() !== true)
    {
      out.push(this);
      if (this.lodLevel >= Tr2Lod.TR2_LOD_MEDIUM) eveHighDetailObjects.Inc();
      else eveLowDetailObjects.Inc();
    }
    else if (!this.mesh && this.impactOverlay && this._isMeshVisible)
    {
      // A mesh-less modular object still draws its impacts (Carbon
      // EveSpaceObject2.cpp:1544-1547).
      out.push(this);
    }
    this.PushChildrenAndDecalRenderables(out);
  }

  /**
   * Carbon EveSpaceObject2::PushChildrenAndDecalRenderables (cpp:1552-1585): displayed and always-on children, then
   * the decals against the hull mesh's geometry.
   *
   * @implemented
   * @param {ITr2Renderable[]} out - the frame's renderable list
   * @carbon
   */
  PushChildrenAndDecalRenderables(out)
  {
    if (this.DisplayChildren())
    {
      for (let i = 0; i < this.children.length; i++)
      {
        const child = this.children[i];
        child.GetRenderables(out);
      }
    }
    for (let i = 0; i < this.effectChildren.length; i++)
    {
      const child = this.effectChildren[i];
      if (this.DisplayChildren() || child.IsAlwaysOn()) child.GetRenderables(out);
    }
    if (this.mesh && this._isMeshVisible)
    {
      // Not optional-chained: a mesh HAS a geometry resource accessor and a
      // decal HAS GetRenderables. Guarding them turned a missing method into a
      // decal that drew nothing and reported nothing.
      const geometryResource = this.mesh.GetGeometryResource();
      if (geometryResource)
      {
        for (let i = 0; i < this.decals.length; i++)
        {
          const decal = this.decals[i];
          decal.GetRenderables(out, null, geometryResource, this._meshScreenSize);
        }
      }
    }
  }

  /**
   * Carbon ITr2Renderable contract (EveSpaceObject2.cpp:1120-1168): activated
   * attachments recurse, the impact overlay contributes, the hull mesh delegates
   * per batch type, and TRANSPARENT routes through the distance-sorted area
   * path, then GetBatchesFromOverlayVector adds the overlay batches.
   *
   * @adapted
   * @carbon
   * @param {ITriRenderBatchAccumulator} batches The accumulator that receives the batches.
   * @param {number} batchType A TriBatchType value.
   * @param {Tr2PerObjectData} perObjectData The per-object data set on the batches.
   * @param {number} reason A Tr2RenderReason value.
   * @returns {boolean} Whether any batch was committed.
   */
  GetBatches(batches, batchType, perObjectData, reason)
  {
    if (!this.mesh)
    {
      // Mesh-less objects (modular ships) still render their impact effects
      // (Carbon EveSpaceObject2.cpp:1122-1130).
      if (!this.impactOverlay) return false;
      return this.impactOverlay.GetBatches(batches, batchType, perObjectData, this._meshScreenSize);
    }
    if (!this.mesh.GetDisplay()) return false;

    // Returns whether any batch was committed (JS addition; Carbon returns
    // void). The O(1) accumulator count makes the delta check free.
    const committedBefore = batches.GetBatchCount();

    if (this.activationStrength !== 0)
    {
      for (let index = 0; index < this.attachments.length; index++)
      {
        this.attachments[index].GetBatches(batches, batchType, perObjectData, reason);
      }
    }

    if (this.impactOverlay) this.impactOverlay.GetBatches(batches, batchType, perObjectData, this._meshScreenSize);

    const areas = this.mesh.GetAreas(batchType);
    if (areas)
    {
      if (batchType !== TriBatchType.TRIBATCHTYPE_TRANSPARENT)
      {
        // Carbon EveSpaceObject2.cpp:1158 passes the screen size resolved in
        // UpdateVisibility, so the mesh draws the LOD this object was culled
        // at; reverseWinding is left default on every EveSpaceObject2 path.
        this.mesh.GetBatches(batches, areas, perObjectData, this._meshScreenSize);
      }
      else
      {
        this._GetSortedTransparentBatches(areas, batches, perObjectData);
      }
    }

    // add overlay effect batches (Carbon calls this for every batch type)
    this.GetBatchesFromOverlayVector(batches, perObjectData, batchType, this.mesh);

    return batches.GetBatchCount() > committedBefore;
  }

  // Carbon GetSortedBatchesFromMeshAreaVector (EveSpaceObject2.cpp:60-124):
  // object-space area bounding-box centers -> world space -> squared distance to
  // the view position, sorted back-to-front (descending), committed in that
  // order into the order-preserving TRANSPARENT accumulator. Bounding boxes come
  // from the geometry resource when it exposes them; a failed lookup keeps
  // Carbon's origin-center fallback.

  /**
   * Commits the mesh's transparent areas back-to-front, ordering them by the
   * squared distance from the view position to each area's world-space
   * bounding-box center and falling back to the object origin when the geometry
   * resource cannot supply a box.
   *
   * @param {Array} areas The mesh's transparent areas.
   * @param {ITriRenderBatchAccumulator} batches The accumulator that receives the batches.
   * @param {Tr2PerObjectData} perObjectData The per-object data set on the batches.
   */
  _GetSortedTransparentBatches(areas, batches, perObjectData)
  {
    const geometry = this.mesh.GetGeometryResource() ?? null;
    const viewPosition = Tr2Renderer.GetViewPosition();
    const meshIndex = this.mesh.meshIndex ?? 0;

    // Carbon resolves the LOD once for the whole sorted list (cpp:76) and
    // returns early when there is none. This port keeps collecting so a
    // GPU-free graph still produces batches; the LOD only supplies draw
    // arguments.
    const lod = geometry !== null ? geometry.GetMeshLod__ScreenSize(meshIndex, this._meshScreenSize) : null;

    const sorted = [];
    for (let i = 0; i < areas.length; i++)
    {
      const area = areas[i];
      if (!area || area.GetDisplay() === false) continue;

      vec3.set(TRANSPARENT_CENTER, 0, 0, 0);
      if (geometry !== null && geometry.GetAreaBoundingBox(meshIndex, area.GetIndex(), TRANSPARENT_AABB_MIN, TRANSPARENT_AABB_MAX))
      {
        vec3.add(TRANSPARENT_CENTER, TRANSPARENT_AABB_MIN, TRANSPARENT_AABB_MAX);
        vec3.scale(TRANSPARENT_CENTER, TRANSPARENT_CENTER, 0.5);
      }
      vec3.transformMat4(TRANSPARENT_CENTER, TRANSPARENT_CENTER, this.worldTransform);

      const dx = viewPosition[0] - TRANSPARENT_CENTER[0];
      const dy = viewPosition[1] - TRANSPARENT_CENTER[1];
      const dz = viewPosition[2] - TRANSPARENT_CENTER[2];
      sorted.push({ area, distance: dx * dx + dy * dy + dz * dz });
    }

    sorted.sort((a, b) => b.distance - a.distance);

    const batch_0 = EveSpaceObject2.scratch.batch_0;
    for (let i = 0; i < sorted.length; i++)
    {
      const entry = sorted[i];
      const area = entry.area;
      if (!area.GetMaterialInterface()) continue;
      const batch = this.mesh.CreateGeometryBatch(geometry, area, perObjectData, false, lod, batch_0);
      if (batch) batches.Commit(batch);
    }
  }

  /**
   * Rebuilds overlay/shadow blocks and derives a missing sphere for an uninitialized rig.
   * Carbon: EveSpaceObject2::RebuildCachedData (EveSpaceObject2.cpp:2407-2445).
   *
   * @adapted Existing lazy mesh-edit rebuilding shares this callback; JavaScript clears
   *   its cached vectors before rebuilding. Resource use renews this owner's link.
   * @carbon
   * @param {import("../../../blue/resman/BlueAsyncRes.js").BlueAsyncRes} [_resource] Notifying geometry.
   * @returns {void}
   */
  RebuildCachedData(_resource)
  {
    this.ReleaseCachedData();
    if (!this.mesh) return;

    EveMeshOverlayEffect.collectOverlayAreaBlocks(this.mesh, this._overlayMeshAreaBlocks);

    this.mesh.CollectAreaBlocksWithSharedMaterials(
      this._shadowMeshOpaqueAreas, TriBatchType.TRIBATCHTYPE_OPAQUE);
    for (const collector of this._shadowMeshOpaqueAreas)
    {
      collector.Optimize();
    }
    this._cachedAreaBlocksBuilt = true;

    if (!this.animationUpdater || this.animationUpdater.IsInitialized()) return;
    const geometry = this._geometryResFromMesh;
    if (!geometry || !geometry.IsGood(this)) return;
    if (this.boundingSphereRadius < 0)
    {
      geometry.RecalculateBoundingSphere();
      const sphere = vec4.create();
      geometry.GetBoundingSphere(this.mesh.GetMeshIndex(), sphere);
      vec3.copy(this.boundingSphereCenter, sphere);
      this.boundingSphereRadius = sphere[3];
    }
  }

  /**
   * Drops the cached overlay and shadow area-block lists so the next batch call
   * rebuilds them from the current mesh.
   * Carbon: EveSpaceObject2::ReleaseCachedData (EveSpaceObject2.cpp:2393-2405).
   *
   * @adapted The lazy-rebuild flag is JavaScript cache state.
   * @carbon
   * @param {import("../../../blue/resman/BlueAsyncRes.js").BlueAsyncRes} [_resource] Notifying geometry.
   * @returns {void}
   */
  ReleaseCachedData(_resource)
  {
    this._UnregisterAudioGeometry();
    for (const blocks of this._overlayMeshAreaBlocks)
    {
      blocks.length = 0;
    }
    this._shadowMeshOpaqueAreas.length = 0;
    this._cachedAreaBlocksBuilt = false;
  }

  /**
   * Drops this object's expired geometry link and derived area blocks.
   * The mesh and animation updater own their separate notification links.
   *
   * @param {import("../../../blue/resman/BlueAsyncRes.js").BlueAsyncRes} resource Expired geometry.
   * @returns {void}
   */
  RemoveCachedData(resource)
  {
    this.ReleaseCachedData(resource);
    if (this._geometryResFromMesh === resource) this._geometryResFromMesh = null;
    resource.RemoveNotifyTarget(this);
  }

  /**
   * Rebuilds the cached area blocks on first use when a mesh is attached; Carbon
   * instead rebuilds them from the geometry-resource load callback.
   */
  _EnsureCachedAreaBlocks()
  {
    if (!this._cachedAreaBlocksBuilt && this.mesh) this.RebuildCachedData();
  }

  /**
   * Carbon EveSpaceObject2::GetPickingBatches (cpp:4156-4186): collects the
   * geometry a pick pass should test, by mask. It is ordinary batch collection
   * - the pick itself is an engine pass that renders these and reads IDs back.
   *
   * The OPAQUE bit deliberately pulls in the transparent and additive OVERLAY
   * effects too, so a cloaking hull stays pickable.
   *
   * @implemented
   * @param {Object} batches - the picking accumulator
   * @param {number} pickTypes - a Tr2PickType mask
   * @param {Object} perObjectData - this hull's per-object record
   * @returns {boolean} Always true.
   * @carbon
   */
  GetPickingBatches(batches, pickTypes = TR2_PICK_TYPE_DEFAULT, perObjectData = null)
  {
    if (pickTypes & Tr2PickType.PICK_TYPE_PICKING)
    {
      this.GetBatches(batches, TriBatchType.TRIBATCHTYPE_PICKING, perObjectData);
    }

    if (pickTypes & Tr2PickType.PICK_TYPE_OPAQUE)
    {
      this.GetBatches(batches, TriBatchType.TRIBATCHTYPE_OPAQUE, perObjectData);
      this.GetBatches(batches, TriBatchType.TRIBATCHTYPE_DECAL, perObjectData);
      this.GetBatchesFromOverlayVector(batches, perObjectData, TriBatchType.TRIBATCHTYPE_TRANSPARENT, this.mesh);
      this.GetBatchesFromOverlayVector(batches, perObjectData, TriBatchType.TRIBATCHTYPE_ADDITIVE, this.mesh);
    }

    if (pickTypes & Tr2PickType.PICK_TYPE_TRANSPARENT)
    {
      // Carbon takes the mesh's OWN areas here rather than going through
      // GetBatches, and returns early when the mesh is absent or hidden - so a
      // hidden mesh suppresses the transparent pass only, not the ones above.
      if (!this.mesh || this.mesh.display === false)
      {
        return true;
      }

      for (const batchType of [ TriBatchType.TRIBATCHTYPE_TRANSPARENT, TriBatchType.TRIBATCHTYPE_ADDITIVE ])
      {
        const areas = this.mesh.GetAreas(batchType);

        if (areas)
        {
          this.mesh.GetBatches(batches, areas, perObjectData);
        }
      }
    }

    return true;
  }

  /**
   * Carbon EveSpaceObject2::GetID (cpp:4151-4154): a picked area resolves to
   * the hull itself, so the area index is deliberately ignored.
   *
   * @implemented
   * @param {number} [_areaID] - the picked area, unused by this class
   * @returns {EveSpaceObject2} this
   * @carbon
   */
  GetID(_areaID = 0)
  {
    return this;
  }

  /**
   * Carbon GetShadowBatches (EveSpaceObject2.cpp:1171-1212): one batch per
   * cached shared-material OPAQUE area block, using the area's own material,
   * with the caster LOD's allocations and draw.
   *
   * @adapted the batches draw LOD 0, where Carbon picks the LOD by shadowPixelSize (cpp:1184-1188); the LOD's
   *   allocations are made at its first batch, through the main-thread context, where Carbon makes them at load
   * @carbon
   * @param {ITriRenderBatchAccumulator} batches The accumulator that receives the batches.
   * @param {Tr2PerObjectData} perObjectData The per-object data set on the batches.
   * @param {number} _shadowPixelSize Unused.
   * @returns {boolean} Whether any batch was committed.
   */
  GetShadowBatches(batches, perObjectData, _shadowPixelSize)
  {
    if (!this.mesh || this.mesh.display === false) return false;
    this._EnsureCachedAreaBlocks();

    const geometry = this.mesh.GetGeometryResource() ?? null;
    const meshIndex = this.mesh.meshIndex ?? 0;
    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
    // Carbon builds a local batch per block and Commit copies it (cpp:1198-1208); this one is reused.
    const batch_0 = EveSpaceObject2.scratch.batch_0;

    let committed = false;
    for (let i = 0; i < this._shadowMeshOpaqueAreas.length; i++)
    {
      const collector = this._shadowMeshOpaqueAreas[i];
      const material = collector.shaderMaterial;
      if (!material) continue;
      // Ask before drawing: renews what the effect holds, and skips it while its resource is not good.
      if (!material.IsGood()) continue;
      for (let j = 0; j < collector.areaBlockVector.length; j++)
      {
        const block = collector.areaBlockVector[j];
        const batch = batch_0.Copy(Tr2RenderBatch.DEFAULT);
        batch.SetMaterial(material);
        if (!batch.IsValid()) continue;
        // The caster mesh's declaration, allocations and draw (EveSpaceObject2.cpp:1198-1206).
        batch.SetGeometrySource(geometry, meshIndex, block.startIndex, block.count, false);
        if (!RealizeBatchGeometry(batch, renderContext)) continue;
        batch.SetPerObjectData(perObjectData ?? null);
        committed = batches.Commit(batch) || committed;
      }
    }
    return committed;
  }

  /**
   * Carbon GetBatchesFromOverlayVector (EveSpaceObject2.cpp:1231-1267): the
   * impact overlay's armor-damage shader draws over the TYPE_ALL blocks at
   * maximum priority, then each overlay effect draws over its overlay-type
   * blocks, through EveMeshOverlayEffect.emitDamageOverlayBatches/emitOverlayBatches.
   * The cached blocks are rebuilt lazily (see RebuildCachedData).
   *
   * @adapted Returns whether a batch was committed; cached blocks are rebuilt lazily.
   * @carbon
   * @param {ITriRenderBatchAccumulator} batches The accumulator that receives the batches.
   * @param {Tr2PerObjectData} perObjectData The per-object data set on the batches.
   * @param {number} batchType A TriBatchType value.
   * @param {Tr2MeshBase|null} mesh The mesh whose area blocks are drawn over.
   * @returns {boolean} Whether any batch was committed.
   */
  GetBatchesFromOverlayVector(batches, perObjectData, batchType, mesh)
  {
    const impactEffect = this.impactOverlay !== null ? this.impactOverlay.GetArmorDamageShader(batchType) : null;
    if (!impactEffect && !this.overlayEffects.length) return false;
    if (!mesh) return false;

    this._EnsureCachedAreaBlocks();

    const geometry = mesh.GetGeometryResource();
    if (!geometry || !geometry.IsGood()) return false;

    const meshIndex = mesh.GetMeshIndex();
    const lod = geometry.GetMeshLod__ScreenSize(meshIndex, this._meshScreenSize);
    if (!lod) return false;

    let committed = false;
    if (impactEffect)
    {
      committed = EveMeshOverlayEffect.emitDamageOverlayBatches(
        batches, perObjectData, impactEffect, this._overlayMeshAreaBlocks, geometry, meshIndex, lod) || committed;
    }

    committed = EveMeshOverlayEffect.emitOverlayBatches(
      batches, perObjectData, batchType, this.overlayEffects,
      this._overlayMeshAreaBlocks, geometry, meshIndex, lod) || committed;
    return committed;
  }

  /**
   * Reports whether the hull mesh has transparent areas or any overlay effect
   * does, which tells the renderer to route this object through the sorted
   * transparent pass.
   *
   * @adapted Portable mesh area access replaces Carbon's native mesh-area vectors.
   * @carbon
   * @returns {boolean} True when the mesh or an overlay effect has transparent areas.
   */
  HasTransparentBatches()
  {
    if (!this.mesh) return false;
    if (this.mesh.GetAreas(TriBatchType.TRIBATCHTYPE_TRANSPARENT).length > 0) return true;

    for (let i = 0; i < this.overlayEffects.length; i++)
    {
      const overlay = this.overlayEffects[i];
      if (overlay.HasTransparentArea()) return true;
    }
    return false;
  }

  /**
   * Returns the distance from the renderer's view position to the hull
   * world translation, used to order transparent renderables back-to-front.
   *
   * @implemented
   * @carbon
   * @returns {number} The distance from the view position to the hull.
   */
  GetSortValue()
  {
    const viewPosition = Tr2Renderer.GetViewPosition();
    const x = viewPosition[0] - this.worldTransform[12];
    const y = viewPosition[1] - this.worldTransform[13];
    const z = viewPosition[2] - this.worldTransform[14];
    return Math.sqrt(x * x + y * y + z * z);
  }

  /**
   * Uploads this frame's bone palette to the BoneTransforms ring, stamps where
   * it landed into the per-object record, and returns the record.
   *
   * Carbon `GetPerObjectData` (cpp:1419-1440). The offsets are ring ELEMENT
   * offsets the upload returns - the skinned vertex shader indexes the ring at
   * blend index + boneOffsets[0] - and before any upload they are
   * INVALID_OFFSET, Carbon's no-draw state.
   *
   * @adapted one per-object data record per object over the two persistent records, where Carbon allocates one per call from the accumulator.
   * @carbon
   * @param {ITriRenderBatchAccumulator|null} _accumulator Unused.
   * @returns {Tr2PerObjectDataStandard} The per-object data over the two persistent records.
   */
  GetPerObjectData(_accumulator = null)
  {
    const animated = this.animationUpdater !== null && this.animationUpdater.IsInitialized();
    if (animated)
    {
      const boneCount = this.animationUpdater.GetMeshBoneCount();
      this._vsData.GetUints()[VS_BONE_OFFSETS + 2] = boneCount;
      // Carbon Tr2RingBuffer::GetInstance<Float4x3>(); EveSpaceScene registers
      // the same arena as BoneTransforms.
      const ring = Tr2RingBuffer.GetInstance("Float4x3", 48, Tr2RenderContext_GetMainThreadRenderContext());
      this._boneOffsets.UploadTransforms(ring, this.animationUpdater.GetMeshBoneMatrixList(), boneCount);
    }
    // A bone block is per object, so both palettes read from its start.
    const blockCapacity = Tr2RenderContext_GetMainThreadRenderContext().GetCaps().BONE_BLOCK_CAPACITY;
    const uints = this._vsData.GetUints(), vs = this._vsData.GetData(), ps = this._psData.GetData();
    uints[VS_BONE_OFFSETS] = blockCapacity ? 0 : this._boneOffsets.GetCurrentFrameOffset();
    uints[VS_BONE_OFFSETS + 1] = blockCapacity ? 0 : this._boneOffsets.GetPreviousFrameOffset();
    vs[VS_CUSTOM_DATA] = ps[PS_CUSTOM_DATA];
    vs[VS_CUSTOM_DATA + 1] = ps[PS_CUSTOM_DATA + 1];
    vs[VS_CUSTOM_DATA + 2] = ps[PS_CUSTOM_DATA + 2];
    vs[VS_CUSTOM_DATA + 3] = ps[PS_CUSTOM_DATA + 3];
    this._vsData.Invalidate();

    const data = this._perObjectData;
    data.vs = this._vsData;
    data.ps = this._psData;
    // The record is reused, so a bone block an earlier call set goes unless this call sets it again.
    data.boneBlock = null;
    data.boneBlockCount = 0;
    if (blockCapacity && animated)
    {
      data.SetBoneBlock(this.animationUpdater.GetMeshBoneMatrixList(), this.animationUpdater.GetMeshBoneCount(), blockCapacity, "EveSpaceObject2");
    }
    return data;
  }

  /**
   * Carbon forwards the shadow pass to the same per-object record.
   *
   * @implemented
   * @carbon
   * @param {ITriRenderBatchAccumulator|null} accumulator Handed to GetPerObjectData.
   * @returns {Tr2PerObjectDataStandard} What GetPerObjectData returns.
   */
  GetShadowPerObjectData(accumulator = null)
  {
    return this.GetPerObjectData(accumulator);
  }

  /**
   * Carbon EveSpaceObject2::GetLights (cpp:4051-4070): display gate only
   * (no lights-empty early-out, unlike EveChildMesh), then per light
   * AddLight(manager, worldTransform, 1, bones, boneCount) FOLLOWED by
   * SetBrightnessMultiplier(m_activationStrength) - the order is contract:
   * the submission uses the multiplier stamped on the PREVIOUS pass (first
   * pass uses the Tr2Light default 1) - one frame of activation-strength
   * lag, preserved verbatim. cpp:4069's dead `DisplayChildren()` local is
   * not ported.
   *
   * @implemented
   * @carbon
   * @param {Tr2LightManager} lightManager The light manager that receives the lights.
   */
  GetLights(lightManager)
  {
    if (!this.display)
    {
      return;
    }

    // cpp:4060-4062 - Tr2GrannyAnimationUtils::GetBoneList, so a bone-parented
    // light is placed by its bone rather than by the object transform alone.
    const boneList = getBoneList(this.animationUpdater);
    const bones = boneList.bones, boneCount = boneList.boneCount;

    for (const light of this.lights)
    {
      light.AddLight(lightManager, this.worldTransform, 1, bones, boneCount);
      light.SetBrightnessMultiplier(this.activationStrength);
    }
  }

  /**
   * Carbon EveSpaceObject2::IsCastingShadow (cpp:2270-2292): applies the
   * display, world-sphere and reflection gates, then tests the realized sphere
   * against the supplied shadow frustum. Carbon's float& result is represented
   * by an optional length-one array.
   *
   * @adapted The optional length-one array replaces Carbon's float& sizeInShadow
   *   out-parameter.
   * @carbon
   * @param {TriFrustum} cameraFrustum The camera frustum.
   * @param {IEveShadowFrustum} shadowFrustum The shadow frustum to test against.
   * @param {number} renderReason A Tr2RenderReason value.
   * @param {Array<number>|null} sizeInShadowOut Receives the pixel size in the shadow map.
   * @returns {boolean} True when the size is above 15.
   */
  IsCastingShadow__ShadowFrustum(cameraFrustum, shadowFrustum, renderReason, sizeInShadowOut = null)
  {
    if (!this.display || this._boundingSphereWorldRadius <= 0)
    {
      return false;
    }
    if (renderReason === Tr2RenderReason.TR2RENDERREASON_REFLECTION &&
      !EntityComponents.shouldReflect(this.reflectionMode))
    {
      return false;
    }

    EveSpaceObject2._SetSphere(
      EveSpaceObject2._worldSphere,
      this.modelWorldPosition,
      this._boundingSphereWorldRadius
    );

    let sizeInShadow = 0;
    if (sizeInShadowOut)
    {
      sizeInShadowOut[0] = 0;
    }
    if (shadowFrustum.IsVisible(cameraFrustum, EveSpaceObject2._worldSphere))
    {
      sizeInShadow = shadowFrustum.GetSizeInShadow(EveSpaceObject2._worldSphere);
      if (sizeInShadowOut)
      {
        sizeInShadowOut[0] = sizeInShadow;
      }
    }
    return sizeInShadow > 15;
  }

  /**
   * Carbon EveSpaceObject2::RegisterComponents (cpp:4083-4120): registers its
   * own components and its children with the scene registration container "so
   * we don't have to traverse the tree every frame". Gate m_display. A child
   * or attachment registers through Carbon's BlueCastPtr<EveEntity>
   * (cpp:4106, 4114), a silent QueryThisInterface, so one that is not an
   * EveEntity is skipped.
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry && this.display)
    {
      if (this.lights.length)
      {
        registry.RegisterComponent(EveComponentType.LightOwner, this);
      }

      if (EntityComponents.shouldReflect(this.reflectionMode))
      {
        registry.RegisterComponent(EveComponentType.ReflectionRenderable, this);
      }

      if (this.castShadow)
      {
        registry.RegisterComponent(EveComponentType.ShadowCaster, this);
      }

      for (const child of this.effectChildren)
      {
        const entity = BeClasses.QueryThisInterface(child, EveEntity, child.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
        if (entity) entity.Register(registry);
      }

      for (const attachment of this.attachments)
      {
        const entity = BeClasses.QueryThisInterface(attachment, EveEntity, attachment.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
        if (entity) entity.Register(registry);
      }
    }
  }

  /**
   * Carbon EveSpaceObject2::UnRegisterComponents (cpp:4126-4149): releases
   * the audio geometry, then forwards the un-registration to the children
   * only - EveEntity::UnRegister already called UnRegisterAllComponents(this)
   * first (EveEntity.cpp:90) - and does not re-check display. A child or
   * attachment unregisters through Carbon's BlueCastPtr<EveEntity> (cpp:4135,
   * 4143), a silent QueryThisInterface.
   *
   * @implemented
   * @carbon
   */
  UnRegisterComponents()
  {
    this._UnregisterAudioGeometry();
    const registry = this.GetComponentRegistry();
    if (registry)
    {
      for (const child of this.effectChildren)
      {
        const entity = BeClasses.QueryThisInterface(child, EveEntity, child.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
        if (entity) entity.UnRegister(registry);
      }

      for (const attachment of this.attachments)
      {
        const entity = BeClasses.QueryThisInterface(attachment, EveEntity, attachment.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
        if (entity) entity.UnRegister(registry);
      }
    }
  }

  /**
   * Carbon EveSpaceObject2::GetAudioGeometry (protected, cpp:4551-4554).
   *
   * @implemented
   * @returns {ITr2AudGeometry|null} The audio geometry interface.
   * @carbon
   */
  _GetAudioGeometry()
  {
    return this._audioGeometry;
  }

  /**
   * Carbon EveSpaceObject2::SetAudioGeometry (protected, cpp:4556-4560):
   * releases the mesh's registration with the old geometry and stores the
   * replacement; the next UpdateAudioGeometry registers with it.
   *
   * @implemented
   * @param {ITr2AudGeometry|null} audioGeometry The replacement, or null.
   * @carbon
   */
  _SetAudioGeometry(audioGeometry)
  {
    this._UnregisterAudioGeometry();
    this._audioGeometry = audioGeometry ?? null;
  }

  /**
   * Carbon EveSpaceObject2::UnregisterAudioGeometry (protected, cpp:4562-4565):
   * removes the mesh's audio geometry from carbon-audio.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  _UnregisterAudioGeometry()
  {
    this._audioOccluder.Release();
  }

  /**
   * Carbon EveSpaceObject2::UpdateAudioGeometry (protected, cpp:4567-4580):
   * an audio occluder with a mesh, while the "eveIsAudioOcclusionGeometryEnabled"
   * setting is on, keeps its mesh's audio geometry registered with
   * carbon-audio at its world transform, creating the geometry object on first
   * use; otherwise the registration is released.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  _UpdateAudioGeometry()
  {
    if (!this._isAudioOccluder || !TriGeometryRes.eveIsAudioOcclusionGeometryEnabled || !this.mesh)
    {
      this._audioOccluder.Release();
      return;
    }

    if (!this._audioGeometry)
    {
      this._audioGeometry = EveAudioOccluder.createAudioGeometry();
    }
    this._audioOccluder.Update(this._audioGeometry, this._geometryResFromMesh, this.mesh.GetMeshIndex(), this.worldTransform);
  }

  /**
   * Reports whether children and effect children should be shown; always true on
   * the base hull, subclasses gate it on activation state.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  DisplayChildren()
  {
    return true;
  }

  /**
   * Carbon EveSpaceObject2::GetObserverTransform: the transform audio observers are placed at, the world transform.
   *
   * @adapted Carbon returns the Matrix by value; it is written to the caller-owned out, which is returned.
   * @param {mat4} out - receives the transform
   * @returns {mat4} out
   * @carbon
   */
  GetObserverTransform(out)
  {
    return mat4.copy(out, this.worldTransform);
  }

  /**
   * Carbon GetLocalToWorldTransform( Matrix& ): copies the world transform effect
   * children are placed against into out, and returns out.
   *
   * @implemented
   * @param {mat4} out
   * @returns {mat4} out
   * @carbon
   */
  GetLocalToWorldTransform(out)
  {
    return mat4.copy(out, this.worldTransform);
  }

  /**
   * Carbon EveSpaceObject2::UpdateModelCenterWorldPosition (cpp:2988-3003): brings the world transform up to t
   * first, since a camera is looking at this object, then the model centre in world space, from the skinned
   * dynamic sphere while the animation is initialised.
   *
   * @implemented
   * @param {vec3} position - receives the world-space model centre
   * @param {number} t - the time to update to, in Blue ticks
   * @carbon
   */
  UpdateModelCenterWorldPosition(position, t)
  {
    this.UpdateWorldTransform(t);

    const updater = this.animationUpdater;
    if (this.dynamicBoundingSphereEnabled && updater && updater.IsInitialized())
    {
      // _localSphere is Carbon's local boundingSphere.
      updater.GetDynamicBounds(EveSpaceObject2._localSphere, this._localAabbMin, this._localAabbMax);
      vec3.transformMat4(position, EveSpaceObject2._localSphere, this.worldTransform);
    }
    else
    {
      vec3.transformMat4(position, this.boundingSphereCenter, this.worldTransform);
    }
  }

  /**
   * Carbon's non-updating model-center query.
   *
   * @implemented
   * @carbon
   * @param {vec3} out Receives the model centre in world space.
   */
  GetModelCenterWorldPosition(out)
  {
    vec3.transformMat4(out, this.boundingSphereCenter, this.worldTransform);
  }

  /**
   * Writes the curve-sampled ball position into a caller-owned vector.
   *
   * @implemented
   * @param {Float32Array} out Caller-owned position.
   * @returns {Float32Array} out
   * @carbon
   */
  GetWorldPosition(out)
  {
    return vec3.copy(out, this.worldPosition);
  }

  /**
   * Returns the live curve-sampled ball rotation, which excludes the model
   * rotation curve; the quaternion is the object's own field and is rewritten by
   * the next transform update.
   *
   * @implemented
   * @carbon
   * @returns {quat} The live ball rotation.
   */
  GetWorldRotation()
  {
    return this.worldRotation;
  }

  /**
   * Finds a sound emitter by observer name on this hull and then recursively in
   * the effect children, returning null when no emitter carries the name.
   * Carbon FindSoundEmitter (EveSpaceObject2.cpp:4377-4401).
   *
   * @implemented
   * @carbon
   * @param {string} name The observer name.
   * @returns {*} The emitter, or null.
   */
  FindSoundEmitter(name)
  {
    for (const observer of this.observers)
    {
      if (observer.name === name)
      {
        // Carbon's BlueCastPtr<ITr2AudEmitter>, a silent QueryThisInterface (cpp:4384); the audio layer registers
        // the interface, so it is resolved by name.
        const listener = observer.GetObserver();
        const contract = getRegisteredConstructor("ITr2AudEmitter");
        return listener && contract ? BeClasses.QueryThisInterface(listener, contract, listener.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
      }
    }
    for (const child of this.effectChildren)
    {
      // Carbon dynamic_cast<ITr2SoundEmitterOwner*> (cpp:4391).
      const owner = BeClasses.DynamicCast(child, ITr2SoundEmitterOwner);
      const emitter = owner ? owner.FindSoundEmitter(name) : null;
      if (emitter)
      {
        return emitter;
      }
    }
    return null;
  }

  /**
   * Carbon EveSpaceObject2::SetMute (cpp:4466-4476): pushes the object's mute flag to every effect child and placement
   * observer.
   *
   * Bug (EveSpaceObject2.cpp:4466-4476; Carbon known defect CE-400): the argument is ignored; the children and
   * observers get the flag the object already holds, so only a change of `mute` itself (OnModified) mutes them.
   *
   * @implemented
   * @carbon
   * @param {boolean} _isMute Ignored, as Carbon ignores it.
   */
  SetMute(_isMute)
  {
    for (const child of this.effectChildren)
    {
      child.SetMute(this.mute);
    }
    for (const observer of this.observers)
    {
      observer.SetMute(this.mute);
    }
  }

  /**
   * Plays an animation with explicit loop, start, and speed settings
   * (Carbon PlayAnimationEx, MAP_METHOD_AND_WRAP_OPTIONAL_ARGS).
   *
   * @implemented
   * @param {string} animName The animation name.
   * @param {number} loopCount How many times to loop.
   * @param {number} start The start time.
   * @param {number} speed The playback speed.
   * @param {boolean} clearWhenDone Whether to clear the animation when it ends; true by default.
   */
  PlayAnimationEx(animName, loopCount, start, speed, clearWhenDone = true)
  {
    this.PlayAnimation(animName, true, loopCount, start, speed, clearWhenDone);
  }

  /**
   * Calculates the skinned bounding box under a transform (CMF path: the
   * local box corners transformed with perspective divide). The granny path
   * is unported. Returns an inverted-empty { min, max } box when dynamic
   * bounds are disabled, as Carbon's BoundingBoxInitialize does.
   *
   * @adapted the WITH_GRANNY branch is not ported, so a geometry that is not CMF leaves the box inverted-empty; a {
   *   min, max } object stands in for std::pair.
   * @param {mat4} transform The transform applied to the box corners.
   * @returns {object} The { min, max } box.
   */
  CalculateSkinnedBoundingBoxFromTransform(transform)
  {
    // BoundingBoxInitialize (Utilities/BoundingBox.cpp:118-127).
    const min = vec3.fromValues(FLOAT_MAX, FLOAT_MAX, FLOAT_MAX); // alloc: the returned box's
    const max = vec3.fromValues(-FLOAT_MAX, -FLOAT_MAX, -FLOAT_MAX); // alloc: the returned box's
    if (this.dynamicBoundingSphereEnabled)
    {
      if (this._geometryResFromMesh.IsUsingCMF())
      {
        const scratch = this.constructor.scratch, vec3_0 = scratch.vec3_0, vec3_1 = scratch.vec3_1, vec3_2 = scratch.vec3_2;
        this.GetLocalBoundingBox(vec3_0, vec3_1);
        for (let index = 0; index < 8; index++)
        {
          vec3.set(
            vec3_2,
            index & 1 ? vec3_1[0] : vec3_0[0],
            index & 2 ? vec3_1[1] : vec3_0[1],
            index & 4 ? vec3_1[2] : vec3_0[2]
          );
          vec3.transformMat4(vec3_2, vec3_2, transform);
          vec3.min(min, min, vec3_2);
          vec3.max(max, max, vec3_2);
        }
      }
    }
    return { min, max };
  }

  /**
   * Calculates the skinned bounding sphere (CMF path: the current bounding
   * sphere; granny path unported). Returns (0,0,0,-1) when dynamic bounds
   * are disabled.
   *
   * @adapted the WITH_GRANNY branch is not ported, so a geometry that is not CMF gives (0, 0, 0, -1); fills a
   *   caller-supplied vec4 where Carbon returns Vector4 by value.
   * @param {vec4} out Receives the sphere as (x, y, z, radius).
   * @returns {vec4} out
   */
  CalculateSkinnedBoundingSphere(out)
  {
    if (this.dynamicBoundingSphereEnabled)
    {
      if (this.mesh.GetGeometryResource().IsUsingCMF())
      {
        const center = this.GetBoundingSphereCenter(BOUNDING_CENTER_SCRATCH);
        return vec4.set(out, center[0], center[1], center[2], this.GetBoundingSphereRadius());
      }
    }
    return vec4.set(out, 0, 0, 0, -1);
  }

  /**
   * Marks the derived locator graph stale and restarts any requested filter.
   *
   * @implemented
   * @carbon
   * @param {string} reason The invalidation reason; "structure" by default.
   */
  InvalidateMergedLocators(reason = "structure")
  {
    this._mergedLocatorSetsDirty = true;
    this._ReleaseDamageFilterSessions();
    if (reason === "structure" || this.damageLocatorAutoFilterEnabled || this._damageFilterState !== 0)
    {
      this._damageFilterState = 1;
    }
  }

  /**
   * Rebuilds the locator sets visible on this object from its own authored sets
   * plus the sets owned by child meshes and nested child containers.
   *
   * @adapted no pointer-and-count arrays: sets are copied and locators pushed through the array forms; each locator's
   *   partTag is coerced with Number() >>> 0, which Carbon does not do. The children's source list and the matrices
   *   are kept, not made per rebuild, as a hot path allocates nothing it can keep.
   * @carbon
   */
  EnsureChildLocatorMerged()
  {
    if (!this._mergedLocatorSetsDirty) return;

    const mergedSets = this._mergedLocatorSets;
    mergedSets.length = 0;
    this._mergedDamageLocatorSources.length = 0;
    const childSources = this._childLocatorSources;
    const identity = mat4.identity(LOCATOR_IDENTITY_SCRATCH);
    for (let i = 0; i < this.effectChildren.length; i++) this.effectChildren[i].CollectOwnedLocatorSets(identity, childSources);

    for (let i = 0; i < this.locatorSets.length; i++)
    {
      const authored = this.locatorSets[i];
      const locators = authored.GetLocators();
      if (!locators.length) continue;
      const copy = new EveLocatorSets();
      copy.Set(authored.GetName(), locators);
      mergedSets.push(copy);
    }

    const locatorTransform = LOCATOR_TRANSFORM_SCRATCH;
    const transformed = LOCATOR_TRANSFORMED_SCRATCH;
    for (let i = 0; i < childSources.length; i++)
    {
      const source = childSources[i];
      const sourceSet = source.sets;
      let merged = null;
      for (let j = 0; j < mergedSets.length; j++)
      {
        if (mergedSets[j].HasName(sourceSet.GetName()))
        {
          merged = mergedSets[j];
          break;
        }
      }
      if (!merged)
      {
        merged = new EveLocatorSets();
        merged.SetName(sourceSet.GetName());
        mergedSets.push(merged);
      }

      const start = merged.locators.length;
      const sourceLocators = sourceSet.GetLocators();
      for (let j = 0; j < sourceLocators.length; j++)
      {
        const locator = sourceLocators[j];
        mat4.fromRotationTranslationScale(
          locatorTransform, locator.direction, locator.position, locator.scale);
        // Carbon row-vector locator * childToObject => gl-matrix childToObject * locator.
        mat4.multiply(transformed, source.childToObject, locatorTransform);

        const result = new Locator();
        // Carbon: DecomposeMirrorAware(scale, direction, position, transform), default axis (EveSpaceObject2.cpp:1931).
        mat4.decomposeMirrorAware(transformed, result.direction, result.position, result.scale);
        result.boneIndex = -1;
        result.partTag = Number(locator.partTag) >>> 0;
        merged.locators.push(result);
      }

      if (sourceSet.HasName(EveSpaceObject2._damageLocatorSetName))
      {
        this._mergedDamageLocatorSources.push({
          owner: source.owner,
          // The SOURCE's tag, not the owner's (Carbon EveSpaceObject2.cpp:1940):
          // one shared instanced child owns many parts' sets.
          partTag: source.partTag,
          start,
          count: sourceSet.GetLocators().length,
          // Carbon LocatorSourceRange.childToObject (EveSpaceObject2.cpp:1943):
          // lets GetLocatorInObjectSpace pose merged damage locators against
          // the owning child's skeleton, then lift them into object space.
          childToObject: source.childToObject
        });
      }
    }

    // The sources hold the children's sets until the next rebuild otherwise.
    childSources.length = 0;
    this._mergedLocatorSetsDirty = false;
  }

  /**
   * Releases every active raycast preparation session used by damage filtering.
   *
   * @carbon
   */
  _ReleaseDamageFilterSessions()
  {
    if (this._damageFilterState !== 2) return;
    for (const occluder of this._damageFilterOccluders) occluder.geometry.ResetRayCaster();
    this._damageFilterOccluders.length = 0;
    this._damageFilterAreas.length = 0;
  }

  /**
   * Collects prepared hull and child geometry and opens raycast sessions
   * (Carbon CollectOccluders, EveSpaceObject2.cpp:1965-2033): occluders carry
   * areaStart/areaCount ranges into the shared _damageFilterAreas pool, and
   * records with no matching areas are skipped rather than raycast whole.
   *
   * @returns {boolean} False when a geometry is not prepared yet; otherwise true.
   */
  _CollectDamageFilterOccluders()
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSpaceObject2::CollectOccluders");
    try
    {
      this._damageFilterOccluders.length = 0;
      this._damageFilterAreas.length = 0;
      if (this.mesh)
      {
        const geometry = this.mesh.GetGeometryResource();
        if (geometry)
        {
          if (!geometry.IsPrepared())
          {
            return false;
          }
          if (geometry.IsGood())
          {
            const areaStart = this._damageFilterAreas.length;
            EveCollectAreas(TriBatchType.TRIBATCHTYPE_OPAQUE, this.mesh, this._damageFilterAreas);
            const areaCount = this._damageFilterAreas.length - areaStart;
            if (areaCount !== 0)
            {
              this._damageFilterOccluders.push({
                geometry,
                fromObject: mat4.create(),
                areaStart,
                areaCount
              });
            }
          }
        }
      }

      const childGeometry = [];
      const identity = mat4.create();
      for (const child of this.effectChildren)
      {
        child.CollectOwnedGeometry(
          TriBatchType.TRIBATCHTYPE_OPAQUE, identity, childGeometry, this._damageFilterAreas);
      }

      for (const source of childGeometry)
      {
        if (source.areaCount === 0) continue;
        if (!source.geometry.IsPrepared())
        {
          this._damageFilterOccluders.length = 0;
          this._damageFilterAreas.length = 0;
          return false;
        }
        if (!source.geometry.IsGood()) continue;

        const fromObject = mat4.create();
        if (!mat4.invert(fromObject, source.childToObject)) mat4.identity(fromObject);
        this._damageFilterOccluders.push({
          geometry: source.geometry,
          fromObject,
          areaStart: source.areaStart,
          areaCount: source.areaCount
        });
      }

      for (const occluder of this._damageFilterOccluders) occluder.geometry.PrepareRayCaster();
      return true;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Reports whether all pending raycast sessions are ready or failed.
   *
   * @returns {boolean} False while a session is still preparing; otherwise true.
   */
  _AreDamageFilterOccludersReady()
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSpaceObject2::AreOccludersReadyForRaycasts");
    try
    {
      for (let index = 0; index < this._damageFilterOccluders.length;)
      {
        const occluder = this._damageFilterOccluders[index];
        if (occluder.geometry.HasRayCasterPreparationFailed())
        {
          occluder.geometry.ResetRayCaster();
          this._damageFilterOccluders.splice(index, 1);
          continue;
        }
        if (!occluder.geometry.IsRayCasterReady()) return false;
        index++;
      }
      return true;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Rebuilds the enabled mask by testing each locator ray against occluders.
   *
   * @carbon
   * @param {Array<Locator>} damageLocators The damage locators to test.
   */
  _RefreshDamageLocatorMask(damageLocators)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSpaceObject2::RefreshDamageLocatorMask");
    this._damageLocatorEnabled = damageLocators.map(locator =>
    {
      const direction = vec3.applyQuaternion(vec3.create(), EveSpaceObject2._unitY, locator.direction);
      const origin = vec3.scaleAndAdd(vec3.create(), locator.position, direction, 0.1);
      let occluded = false;
      let backfacing = false;
      let rayLength = Infinity;
      const frontFaceMinDistance = 0.05 * this.boundingSphereRadius;

      for (const occluder of this._damageFilterOccluders)
      {
        if (occluder.areaCount === 0) continue;

        const rayOrigin = vec3.transformMat4(vec3.create(), origin, occluder.fromObject);
        const rayDirection = vec3.fromValues(
          occluder.fromObject[0] * direction[0] + occluder.fromObject[4] * direction[1] + occluder.fromObject[8] * direction[2],
          occluder.fromObject[1] * direction[0] + occluder.fromObject[5] * direction[1] + occluder.fromObject[9] * direction[2],
          occluder.fromObject[2] * direction[0] + occluder.fromObject[6] * direction[1] + occluder.fromObject[10] * direction[2]);

        // Carbon EveSpaceObject2.cpp:2104-2127: the outer loop walks the
        // occluder's pool range, the INNER loop every sub-area
        // (area.index .. index+count) - a single GetIndex() raycast
        // under-tests multi-area geometry.
        for (let poolIndex = occluder.areaStart; poolIndex < occluder.areaStart + occluder.areaCount; poolIndex++)
        {
          const area = this._damageFilterAreas[poolIndex];
          for (let areaIndex = area.index; areaIndex < area.index + area.count; areaIndex++)
          {
            const hit = {};
            if (!occluder.geometry.GetIntersectionPoints(
              rayOrigin, rayDirection, hit, areaIndex, rayLength)) continue;

            rayLength = hit.distance;
            backfacing = !area.alphaCutout &&
              ((vec3.dot(hit.unnormalizedNormal, rayDirection) > 0) !== area.reversed);
            if (rayLength < frontFaceMinDistance)
            {
              occluded = true;
              break;
            }
          }
          if (occluded) break;
        }
        if (occluded) break;
      }
      return !occluded && !backfacing;
    });
    TelemetryZone.end(zone);
  }

  /**
   * Advances the asynchronous damage-locator filtering state machine.
   *
   * @implemented
   * @carbon
   */
  UpdateDamageLocatorFilter()
  {
    if (this._damageFilterState === 0) return;
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSpaceObject2::UpdateDamageLocatorFilter");
    try
    {
      if (!this.damageLocatorAutoFilterEnabled && !this._damageLocatorFilterRequested)
      {
        this._damageLocatorEnabled.length = 0;
        this._ReleaseDamageFilterSessions();
        this._damageFilterState = 0;
        return;
      }

      const damageLocators = this.GetLocatorsForSet(EveSpaceObject2._damageLocatorSetName);
      if (!damageLocators || !damageLocators.length)
      {
        this._damageLocatorEnabled.length = 0;
        this._ReleaseDamageFilterSessions();
        this._damageFilterState = 0;
        this._damageLocatorFilterRequested = false;
        return;
      }
      this._damageLocatorEnabled = Array.from({ length: damageLocators.length }, () => true);

      if (this._damageFilterState === 1)
      {
        if (!this._CollectDamageFilterOccluders()) return;
        this._damageFilterState = 2;
      }
      if (!this._AreDamageFilterOccludersReady()) return;

      this._RefreshDamageLocatorMask(damageLocators);
      this._ReleaseDamageFilterSessions();
      this._damageFilterState = 0;
      this._damageLocatorFilterRequested = false;

      if (this.impactOverlay && this.impactOverlay.GetArmorImpactGoalCount() > 0)
      {
        const last = this.impactOverlay.GetLastDamageState(EveSpaceObject2._lastDamageState);
        this.ClearImpactDamage();
        this.SetImpactDamageState(last[0], last[1], last[2], true);
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Requests a damage-locator filter pass.
   *
   * @implemented
   */
  RunDamageLocatorFilter()
  {
    this._damageLocatorFilterRequested = true;
    if (this._damageFilterState === 0) this._damageFilterState = 1;
  }

  /**
   * Clears all impact and damage effects on the impact overlay.
   *
   * @implemented
   */
  ClearImpactDamage()
  {
    if (this.impactOverlay) this.impactOverlay.Clear();
    this.EnsureChildLocatorMerged();
    for (const range of this._mergedDamageLocatorSources)
    {
      const overlay = range.owner.GetPartDamageOverlay(range.partTag);
      if (overlay) overlay.Clear();
    }
  }

  /**
   * Clears all animations on the animation updater.
   *
   * @implemented
   */
  ClearAnimations()
  {
    if (this.animationUpdater !== null) this.animationUpdater.ClearAnimations();
  }

  /**
   * Creates an impact facing a position on the closest facing damage locator.
   *
   * @implemented
   * @param {vec3} position The world position the impact faces.
   * @param {vec3} direction The impact direction.
   * @param {number} lifeTime The impact lifetime in seconds.
   * @param {number} size The impact size.
   * @returns {number} What CreateImpact returns.
   */
  CreateImpactFromPosition(position, direction, lifeTime, size)
  {
    const closestDamageLocator = this.GetClosestLocatorIndex(position, EveSpaceObject2._damageLocatorSetName);
    return this.CreateImpact(closestDamageLocator, direction, lifeTime, size);
  }

  /**
   * Creates an impact effect on a damage locator through the impact overlay;
   * an armour or hull impact at a locator a part owns goes to that part's own
   * damage overlay.
   *
   * @implemented
   * @param {number} damageLocatorIndex The damage locator that was hit.
   * @param {vec3} direction The impact direction.
   * @param {number} lifeTime The impact lifetime in seconds.
   * @param {number} size The impact size.
   * @returns {number} The impact index, or -1 when no impact was created.
   */
  CreateImpact(damageLocatorIndex, direction, lifeTime, size)
  {
    if (this.impactOverlay)
    {
      const configuration = this.impactOverlay.GetImpactConfiguration();
      if (configuration === ImpactConfiguration.IMPACT_ARMOR ||
        configuration === ImpactConfiguration.IMPACT_HULL)
      {
        this.EnsureChildLocatorMerged();
        for (const range of this._mergedDamageLocatorSources)
        {
          if (range.owner !== null && damageLocatorIndex >= range.start && damageLocatorIndex < range.start + range.count)
          {
            // Carbon EveSpaceObject2.cpp:3633-3643: parts honour the impact
            // switch here, and spawn debris except at low LOD.
            if (!EveDamageOverlay.impactEffectEnabled) return -1;
            const overlay = this.EnsureChildDamageOverlay(range);
            if (overlay !== null)
            {
              return overlay.CreateImpact(
                damageLocatorIndex - range.start, size, this.lodLevel !== Tr2Lod.TR2_LOD_LOW);
            }
          }
        }
      }
      return this.impactOverlay.CreateImpact(
        damageLocatorIndex, direction, lifeTime, size, 1, this.lodLevel, this);
    }
    return -1;
  }

  /**
   * Carbon EveSpaceObject2::SetLastDamageLocatorHit (EveSpaceObject2.cpp:3652-3662):
   * records the hit locator for Tr2ActionResetClipSphereCenter, or -1 when
   * out of range. The argument is unsigned in Carbon, so a negative index
   * wraps high and is rejected. Quirk, reproduced: the test is `>`, so an
   * index equal to the locator count is accepted.
   *
   * @implemented
   * @param {number} locator Damage locator index.
   * @carbon
   */
  SetLastDamageLocatorHit(locator)
  {
    const index = locator >>> 0;
    this.lastDamageLocatorHit = index > this.GetDamageLocatorCount() ? -1 : index;
  }

  /**
   * Ends the current animation on the animation updater.
   *
   * @implemented
   */
  EndAnimation()
  {
    if (this.animationUpdater !== null) this.animationUpdater.EndAnimation();
  }

  /**
   * Freezes LOD selection at the current mesh and marks decal geometry
   * frozen.
   *
   * @implemented
   */
  FreezeHighDetailMesh()
  {
    this._allowLodSelection = false;
    for (const decal of this.decals)
    {
      decal.SetHighDetailDecalState(true);
    }
  }

  /**
   * Gets the number of damage locators on this object.
   *
   * @implemented
   * @returns {number} The number of damage locators.
   */
  GetDamageLocatorCount()
  {
    return this.GetLocatorCount(EveSpaceObject2._damageLocatorSetName);
  }

  /**
   * Carbon EveSpaceObject2::GetLastDamageLocatorHit (EveSpaceObject2.cpp:3721-3724).
   *
   * @implemented
   * @returns {number} The last hit damage locator, or -1.
   * @carbon
   */
  GetLastDamageLocatorHit()
  {
    return this.lastDamageLocatorHit;
  }

  /**
   * Carbon ResetClipSphereCenter (EveSpaceObject2.cpp:4403-4406): the clip
   * sphere centre becomes the negated bounding sphere centre.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  ResetClipSphereCenter()
  {
    vec3.negate(this.clipSphereCenter, this.GetBoundingSphereCenter(this.clipSphereCenter));
  }

  /**
   * Carbon ResetClipSphereCenterToPos (EveSpaceObject2.cpp:4409-4412): copies
   * `center` into the clip sphere centre.
   *
   * @implemented
   * @param {vec3} center
   * @returns {void}
   * @carbon
   */
  ResetClipSphereCenterToPos(center)
  {
    vec3.copy(this.clipSphereCenter, center);
  }

  /**
   * Gets the number of locators in a named locator set.
   *
   * @implemented
   * @param {string} locatorSetName The locator set name.
   * @returns {number} The number of locators; 0 for a missing set.
   */
  GetLocatorCount(locatorSetName)
  {
    const locators = this.GetLocatorsForSet(locatorSetName);
    return locators ? locators.length : 0;
  }

  /**
   * Gets the first locator list whose set has the requested Carbon name.
   * The returned list remains owned by the locator set.
   *
   * @implemented
   * @carbon
   * @param {string} locatorSetName The locator set name.
   * @returns {BlueStructureList|null} The set's locators, or null when no set has that name.
   */
  GetLocatorsForSet(locatorSetName)
  {
    const target = String(locatorSetName ?? "");
    this.EnsureChildLocatorMerged();
    for (let i = 0; i < this._mergedLocatorSets.length; i++)
    {
      const set = this._mergedLocatorSets[i];
      if (set.HasName(target))
      {
        return set.GetLocators();
      }
    }
    return null;
  }

  /**
   * Appends copies of a named locator set, merging with an existing authored set.
   *
   * @implemented
   * @carbon
   * @param {EveLocatorSets} locatorSet The locator set to merge.
   */
  MergeToLocatorSet(locatorSet)
  {
    const locators = locatorSet.GetLocators();
    if (!locators.length) return;

    this.InvalidateMergedLocators("structure");
    const existing = this.locatorSets.find(set => set.HasName(locatorSet.GetName()));
    if (existing)
    {
      existing.Append(locators);
      return;
    }
    this.AddLocatorSet(locatorSet.GetName(), locators);
  }

  /**
   * Adds a new authored locator set without replacing another set of the same name.
   *
   * @implemented
   * @carbon
   * @param {string} name The set name.
   * @param {Iterable<Locator>} locators The locators to add.
   * @returns {EveLocatorSets} The new set.
   */
  AddLocatorSet(name, locators)
  {
    const locatorSet = new EveLocatorSets();
    locatorSet.Set(name, Array.from(locators));
    this.locatorSets.push(locatorSet);
    this.InvalidateMergedLocators("structure");
    return locatorSet;
  }

  /**
   * Removes all authored locator sets and invalidates every derived locator view.
   *
   * @implemented
   * @carbon
   */
  ClearLocatorSets()
  {
    this.locatorSets.Clear();
    this.InvalidateMergedLocators("structure");
  }

  /**
   * Gets the closest locator in a set to a world position, ignoring locator
   * facing. Returns -1 when the set is missing or empty.
   *
   * @implemented
   * @param {vec3} position The world position.
   * @param {string} locatorSetName The locator set name.
   * @returns {number} The closest locator index, or -1.
   */
  GetCloseLocatorIndex(position, locatorSetName)
  {
    const locators = this.GetLocatorsForSet(locatorSetName);
    if (!locators)
    {
      return -1;
    }
    const posInObjectSpace = vec3.transformMat4(vec3.create(), position, this.inverseWorldTransform);
    const locatorPosition = vec3.create();
    const locatorDirection = vec3.create();
    let closestLength = Infinity;
    let closestIndex = -1;
    for (let index = 0; index < locators.length; index++)
    {
      if (locatorSetName === EveSpaceObject2._damageLocatorSetName &&
        index < this._damageLocatorEnabled.length && !this._damageLocatorEnabled[index]) continue;
      this.GetLocatorInObjectSpace(locatorPosition, locatorDirection, locators[index],
        locatorSetName === EveSpaceObject2._damageLocatorSetName ? index : -1);
      const distance = vec3.squaredDistance(locatorPosition, posInObjectSpace);
      if (distance < closestLength)
      {
        closestIndex = index;
        closestLength = distance;
      }
    }
    return closestIndex;
  }

  /**
   * Carbon's script surface maps GetGoodLocatorIndex to GetCloseLocatorIndex
   * (EveSpaceObject2_Blue.cpp); the internal randomized fit heuristic is not
   * script-exposed.
   *
   * @adapted
   * @carbon
   * @param {vec3} position The world position.
   * @param {string} locatorSetName The locator set name.
   * @returns {number} What GetCloseLocatorIndex returns.
   */
  GetGoodLocatorIndex(position, locatorSetName)
  {
    return this.GetCloseLocatorIndex(position, locatorSetName);
  }

  /**
   * Carbon's GetDamageLocatorDirection (EveSpaceObject2.cpp:2951-2954), the ITriTargetable query: the direction of an
   * indexed damage locator, in world space when asked, or (0,1,0) and false for an index out of range.
   *
   * @adapted CarbonEngineJS keeps output parameters last (ITriTargetable).
   * @param {number} index The damage locator index.
   * @param {boolean} inWorldSpace Whether to rotate the direction into world space.
   * @param {vec3} out The direction.
   * @returns {boolean} Whether the index names a damage locator.
   */
  GetDamageLocatorDirection(index, inWorldSpace, out)
  {
    return this.GetLocatorDirection(out, index, inWorldSpace, EveSpaceObject2._damageLocatorSetName);
  }

  /**
   * Carbon's GetDamageLocatorDirectionLocal (EveSpaceObject2.cpp:3741-3752), exposed as "GetDamageLocatorDirection":
   * the object-space direction of an indexed damage locator, (0,0,0) for an index out of range.
   *
   * @adapted it writes into out, where Carbon returns a Vector3 by value.
   * @param {number} index The damage locator index.
   * @param {vec3} out The direction.
   * @returns {vec3} out.
   */
  GetDamageLocatorDirectionLocal(index, out)
  {
    const locators = this.GetLocatorsForSet(EveSpaceObject2._damageLocatorSetName);
    if (!locators || !(index >= 0 && index < locators.length)) return vec3.set(out, 0, 0, 0);
    const position = vec3.create();
    this.GetLocatorInObjectSpace(position, out, locators[index], index);
    return out;
  }

  /**
   * Internal ITriTargetable locator query, using the org-standard out-last convention.
   *
   * @adapted CarbonEngineJS keeps output parameters last and returns a validity flag for
   *   targetable callers.
   * @carbon
   * @param {number} index The damage locator index.
   * @param {boolean} inWorldSpace Whether to write a world position rather than an object-space one.
   * @param {vec3} out Receives the position.
   * @returns {boolean} False for a missing set or an index out of range; otherwise true.
   */
  GetDamageLocatorPosition(index, inWorldSpace, out)
  {
    const locators = this.GetLocatorsForSet(EveSpaceObject2._damageLocatorSetName);
    if (!locators || !(index >= 0 && index < locators.length))
    {
      if (inWorldSpace) vec3.set(out, this.worldTransform[12], this.worldTransform[13], this.worldTransform[14]);
      else vec3.set(out, 0, 0, 0);
      return false;
    }
    this.GetLocatorInObjectSpace(out, EveSpaceObject2._locatorDirection, locators[index], index);
    if (inWorldSpace) vec3.transformMat4(out, out, this.worldTransform);
    return true;
  }

  /**
   * Gets a damage locator's BIND position in object space - the merged set's
   * authored position, no animation (Carbon EveSpaceObject2.cpp:2787-2798).
   * Impact overlays seed decals here so they stay put on animated parts.
   *
   * @implemented
   * @carbon
   * @param {number} index The damage locator index.
   * @param {vec3} out Receives the bind position.
   * @returns {boolean} False for a missing set or an index out of range; otherwise true.
   */
  GetDamageLocatorBindPosition(index, out)
  {
    const locators = this.GetLocatorsForSet(EveSpaceObject2._damageLocatorSetName);
    if (!locators || !(index >= 0 && index < locators.length))
    {
      vec3.set(out, 0, 0, 0);
      return false;
    }
    vec3.copy(out, locators[index].position);
    return true;
  }

  /**
   * Gets the closest facing damage locator for ITriTargetable consumers.
   *
   * @implemented
   * @carbon
   * @param {vec3} position The world position.
   * @returns {number} What GetClosestLocatorIndex returns.
   */
  GetClosestDamageLocatorIndex(position)
  {
    return this.GetClosestLocatorIndex(position, EveSpaceObject2._damageLocatorSetName);
  }

  /**
   * Ports Carbon's randomized distance/direction fit for impact variation.
   *
   * Random draws delegate to the matching generator in global/math/random.js.
   *
   * Fix (EveSpaceObject2.cpp:2672-2687; Carbon known defect CE-423): Carbon's distance fit divides by the spread of the
   * facing locators' distances unguarded, so with every facing locator at one distance (one facing locator, say) each
   * fit is 0/0 = NaN and the closest locator is used instead of the best-facing one. Ours scores an equal distance as
   * a full fit.
   *
   * @adapted fixes CE-423: an equal distance scores a full fit; inlines Carbon's GetGoodLocatorIndex for the damage set, in
   *   double arithmetic
   * @carbon
   * @param {vec3} position The world position.
   * @returns {number} The chosen locator index; 0 without damage locators.
   */
  GetGoodDamageLocatorIndex(position)
  {
    const locators = this.GetLocatorsForSet(EveSpaceObject2._damageLocatorSetName);
    if (!locators) return 0;

    const objectPosition = vec3.transformMat4(EveSpaceObject2._objectPosition, position, this.inverseWorldTransform);
    let minDistance = Infinity;
    let maxDistance = Number.MIN_VALUE;
    let bestDirectionFit = 0;

    for (let index = 0; index < locators.length; index++)
    {
      if (index < this._damageLocatorEnabled.length && !this._damageLocatorEnabled[index]) continue;
      const locator = locators[index];
      this.GetLocatorInObjectSpace(EveSpaceObject2._locatorPosition, EveSpaceObject2._locatorDirection, locator, index);
      if (!EveSpaceObject2._IsLocatorFacingPosition(EveSpaceObject2._locatorDirection, objectPosition)) continue;
      vec3.subtract(EveSpaceObject2._locatorOffset, EveSpaceObject2._locatorPosition, objectPosition);
      const distance = vec3.length(EveSpaceObject2._locatorOffset);
      minDistance = Math.min(minDistance, distance);
      maxDistance = Math.max(maxDistance, distance);
      if (distance) vec3.scale(EveSpaceObject2._locatorOffset, EveSpaceObject2._locatorOffset, 1 / distance);
      bestDirectionFit = Math.max(bestDirectionFit, EveSpaceObject2._GetDirectionFit(EveSpaceObject2._locatorDirection, EveSpaceObject2._locatorOffset));
    }

    const desiredFit = carbonRandom.triRand() * (0.25 - (1 - bestDirectionFit)) + 0.75;
    let bestFit = 1;
    let bestLocator = -1;
    for (let index = 0; index < locators.length; index++)
    {
      if (index < this._damageLocatorEnabled.length && !this._damageLocatorEnabled[index]) continue;
      this.GetLocatorInObjectSpace(EveSpaceObject2._locatorPosition, EveSpaceObject2._locatorDirection, locators[index], index);
      if (!EveSpaceObject2._IsLocatorFacingPosition(EveSpaceObject2._locatorDirection, objectPosition)) continue;
      vec3.subtract(EveSpaceObject2._locatorOffset, EveSpaceObject2._locatorPosition, objectPosition);
      const distance = vec3.length(EveSpaceObject2._locatorOffset);
      // Fix (EveSpaceObject2.cpp:2672-2687; Carbon known defect CE-423): Carbon divides by a zero spread.
      const range = maxDistance - minDistance;
      const scale = range > 0 ? 1 - (distance - minDistance) / range : 1;
      let value = 2 * scale - 1;
      value = value < 0 ? 1 - Math.sqrt(Math.abs(value)) : Math.sqrt(Math.abs(value)) + 1;
      value *= 0.5;
      if (distance) vec3.scale(EveSpaceObject2._locatorOffset, EveSpaceObject2._locatorOffset, 1 / distance);
      value *= EveSpaceObject2._GetDirectionFit(EveSpaceObject2._locatorDirection, EveSpaceObject2._locatorOffset);
      const fit = Math.abs(value - desiredFit);
      if (fit < bestFit)
      {
        bestFit = fit;
        bestLocator = index;
      }
    }
    return bestLocator < 0 ? this.GetClosestLocatorIndex(position, EveSpaceObject2._damageLocatorSetName) : bestLocator;
  }

  /**
   * Gets the model-scaled target radius.
   *
   * @implemented
   * @carbon
   * @returns {number} The bounding-sphere radius.
   */
  GetRadius()
  {
    return this.GetBoundingSphereRadius();
  }

  /**
   * Computes a miss point just outside the model silhouette.
   *
   * @implemented
   * @carbon
   * @param {vec3} hit The hit position.
   * @param {vec3} source The firing position.
   * @param {vec3} out Receives the miss position.
   * @returns {vec3} out
   */
  GetMissPosition(hit, source, out)
  {
    if (this.boundingSphereRadius > 0)
    {
      vec3.copy(out, this.modelWorldPosition);
      if (hit && source)
      {
        vec3.subtract(EveSpaceObject2._missOffset, hit, out);
        vec3.subtract(EveSpaceObject2._missDirection, hit, source);
        const directionLength = vec3.length(EveSpaceObject2._missDirection);
        if (directionLength) vec3.scale(EveSpaceObject2._missDirection, EveSpaceObject2._missDirection, 1 / directionLength);
        vec3.scaleAndAdd(EveSpaceObject2._missOffset, EveSpaceObject2._missOffset, EveSpaceObject2._missDirection, -vec3.dot(EveSpaceObject2._missDirection, EveSpaceObject2._missOffset));
        const offsetLength = vec3.length(EveSpaceObject2._missOffset);
        if (offsetLength) vec3.scale(EveSpaceObject2._missOffset, EveSpaceObject2._missOffset, 1 / offsetLength);
        vec3.scaleAndAdd(out, out, EveSpaceObject2._missOffset, this.GetBoundingSphereRadius() * 1.125);
      }
    }
    else
    {
      this.GetDamageLocatorPosition(-1, true, out);
    }
    return out;
  }

  /**
   * Gets the current target impact material.
   *
   * @implemented
   * @carbon
   * @returns {number} An ImpactConfiguration value.
   */
  GetImpactConfiguration()
  {
    return this.impactOverlay
      ? this.impactOverlay.GetImpactConfiguration()
      : ImpactConfiguration.IMPACT_INVALID;
  }

  /**
   * Replaces the ship impact overlay.
   *
   * @implemented
   * @carbon
   * @param {EveImpactOverlay|null} overlay The new impact overlay.
   */
  SetImpactOverlay(overlay)
  {
    this.impactOverlay = overlay;
  }

  /**
   * Returns the ship impact overlay.
   *
   * @implemented
   * @carbon
   * @returns {EveImpactOverlay|null} The impact overlay.
   */
  GetImpactOverlay()
  {
    return this.impactOverlay;
  }

  /**
   * Reports whether impacts currently use the authored shield ellipsoid.
   *
   * @implemented
   * @carbon
   * @returns {boolean} True when an overlay uses the shield ellipsoid and the configuration is shield.
   */
  HasImpactConfigurationShield()
  {
    return this.impactOverlay !== null && this.impactOverlay.HasShieldEllipsoid()
      && this.GetImpactConfiguration() === ImpactConfiguration.IMPACT_SHIELD;
  }

  /**
   * Resolves a shield-ray or damage-locator collision point.
   *
   * @adapted CarbonEngineJS uses an out-last signature; the ellipsoid intersection is
   *   otherwise source-faithful CPU math.
   * @carbon
   * @param {number} locator The damage locator index.
   * @param {vec3} posPrev The projectile's previous position.
   * @param {vec3} posNow The projectile's current position.
   * @param {number} epsilon The squared distance that counts as a hit on the locator path.
   * @param {vec3} out Receives the impact position.
   * @returns {boolean} True when the projectile hit.
   */
  GetImpactPosition(locator, posPrev, posNow, epsilon, out)
  {
    if (!this.HasImpactConfigurationShield())
    {
      this.GetDamageLocatorPosition(locator, true, out);
      return vec3.squaredDistance(posNow, out) < Number(epsilon);
    }

    vec3.transformMat4(EveSpaceObject2._rayOrigin, posPrev, this.inverseWorldTransform);
    vec3.transformMat4(EveSpaceObject2._rayEnd, posNow, this.inverseWorldTransform);
    vec3.subtract(EveSpaceObject2._rayDirection, EveSpaceObject2._rayEnd, EveSpaceObject2._rayOrigin);
    this.GetShapeEllipsoid(EveSpaceObject2._ellipsoidCenter, EveSpaceObject2._ellipsoidRadii);
    const t = EveSpaceObject2._IntersectEllipsoidRay(out, EveSpaceObject2._ellipsoidCenter, EveSpaceObject2._ellipsoidRadii, EveSpaceObject2._rayOrigin, EveSpaceObject2._rayDirection);
    if (t !== null && t >= -1 && t <= 1)
    {
      vec3.transformMat4(out, out, this.worldTransform);
      return true;
    }
    if (EveSpaceObject2._IsPointInsideEllipsoid(EveSpaceObject2._ellipsoidCenter, EveSpaceObject2._ellipsoidRadii, EveSpaceObject2._rayEnd))
    {
      vec3.copy(out, posNow);
      return true;
    }
    return false;
  }

  /**
   * Updates an existing impact overlay entry.
   *
   * @implemented
   * @carbon
   * @param {vec3} out Receives the impact position.
   * @param {vec3} direction The impact direction.
   * @param {number} impactIndex The impact index.
   * @returns {boolean} True when the impact is live.
   */
  UpdateImpact(out, direction, impactIndex)
  {
    if (!this.impactOverlay) return false;
    if (this.impactOverlay.UpdateImpact(out, direction, impactIndex)) return true;

    this.EnsureChildLocatorMerged();
    for (const range of this._mergedDamageLocatorSources)
    {
      const overlay = range.owner.GetPartDamageOverlay(range.partTag);
      if (overlay && overlay.HasImpact(impactIndex)) return true;
    }
    return false;
  }

  /**
   * Gets the local position of an indexed damage locator, (0,0,0) for
   * indices out of range.
   *
   * @implemented
   * @param {number} index The damage locator index.
   * @param {vec3} out Receives the position.
   * @returns {vec3} out
   */
  GetDamageLocator(index, out)
  {
    const locators = this.GetLocatorsForSet(EveSpaceObject2._damageLocatorSetName);
    if (!locators || !(index >= 0 && index < locators.length))
    {
      return vec3.set(out, 0, 0, 0);
    }
    const direction = vec3.create();
    this.GetLocatorInObjectSpace(out, direction, locators[index], index);
    return out;
  }

  /**
   * Gets the world-space position of an indexed damage locator, (0,0,0) for
   * indices out of range (returned untransformed, as Carbon does).
   *
   * @implemented
   * @param {number} index The damage locator index.
   * @param {vec3} out Receives the position.
   * @returns {vec3} out
   */
  GetTransformedDamageLocator(index, out)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSpaceObject2::GetTransformedDamageLocator");
    try
    {
      const locators = this.GetLocatorsForSet(EveSpaceObject2._damageLocatorSetName);
      if (!locators || !(index >= 0 && index < locators.length))
      {
        return vec3.set(out, 0, 0, 0);
      }
      const direction = vec3.create();
      this.GetLocatorInObjectSpace(out, direction, locators[index], index);
      return vec3.transformMat4(out, out, this.worldTransform);
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Checks whether this object is in impostor mode. The impostor system that
   * raises the flag is unported, so this reports the default until then.
   *
   * @implemented
   * @returns {boolean} The impostor flag.
   */
  IsImpostor()
  {
    return this._impostorMode;
  }

  /**
   * Carbon EveSpaceObject2::GetLocatorPositionFromSet (EveSpaceObject2.cpp:2800-2805, Blue-exposed): the locator's
   * position by value, through GetLocatorPosition.
   *
   * @implemented
   * @param {number} index The locator index.
   * @param {boolean} inWorldSpace Whether to return a world position.
   * @param {string} locatorSetName The locator set name.
   * @returns {vec3} a new vector
   */
  GetLocatorPositionFromSet(index, inWorldSpace, locatorSetName)
  {
    const out = vec3.create(); // alloc: returned by value to the Blue caller
    this.GetLocatorPosition(out, index, inWorldSpace, locatorSetName);
    return out;
  }

  /**
   * Carbon EveSpaceObject2::GetLocatorPosition (EveSpaceObject2.cpp:2814-2842): a locator's position from a named
   * set, in world or object space. An out-of-range index or missing set writes the world translation in world space
   * and (0,0,0) in object space, and answers false.
   *
   * @implemented
   * @param {vec3} out - receives the position
   * @param {number} index
   * @param {boolean} inWorldSpace
   * @param {string} locatorSetName
   * @returns {boolean} whether the locator exists
   * @carbon
   */
  GetLocatorPosition(out, index, inWorldSpace, locatorSetName)
  {
    const locators = index < 0 ? null : this.GetLocatorsForSet(locatorSetName);
    if (!locators || index >= locators.length)
    {
      if (inWorldSpace)
      {
        vec3.set(out, this.worldTransform[12], this.worldTransform[13], this.worldTransform[14]);
      }
      else
      {
        vec3.set(out, 0, 0, 0);
      }
      return false;
    }
    // _locatorDirection is Carbon's local direction, unused here.
    this.GetLocatorInObjectSpace(out, EveSpaceObject2._locatorDirection, locators[index],
      locatorSetName === EveSpaceObject2._damageLocatorSetName ? index : -1);
    if (inWorldSpace)
    {
      vec3.transformMat4(out, out, this.worldTransform);
    }
    return true;
  }

  /**
   * Carbon EveSpaceObject2::GetLocatorRotationFromSet (EveSpaceObject2.cpp:2807-2812, Blue-exposed): the locator's
   * direction by value, through GetLocatorDirection.
   *
   * @implemented
   * @param {number} index The locator index.
   * @param {boolean} inWorldSpace Whether to return a world direction.
   * @param {string} locatorSetName The locator set name.
   * @returns {vec3} a new vector
   */
  GetLocatorRotationFromSet(index, inWorldSpace, locatorSetName)
  {
    const out = vec3.create(); // alloc: returned by value to the Blue caller
    this.GetLocatorDirection(out, index, inWorldSpace, locatorSetName);
    return out;
  }

  /**
   * Carbon EveSpaceObject2::GetLocatorDirection (EveSpaceObject2.cpp:2956-2985): a locator's direction from a named
   * set, in world or object space. An out-of-range index or missing set writes (0,1,0) and answers false.
   *
   * @implemented
   * @param {vec3} out - receives the direction
   * @param {number} index
   * @param {boolean} inWorldSpace
   * @param {string} locatorSetName
   * @returns {boolean} whether the locator exists
   * @carbon
   */
  GetLocatorDirection(out, index, inWorldSpace, locatorSetName)
  {
    const locators = index < 0 ? null : this.GetLocatorsForSet(locatorSetName);
    if (!locators || index >= locators.length)
    {
      vec3.set(out, 0, 1, 0);
      return false;
    }
    // _locatorPosition is Carbon's local position, unused here.
    this.GetLocatorInObjectSpace(EveSpaceObject2._locatorPosition, out, locators[index],
      locatorSetName === EveSpaceObject2._damageLocatorSetName ? index : -1);
    if (inWorldSpace)
    {
      EveSpaceObject2._TransformNormal(out, out, this.worldTransform);
    }
    return true;
  }

  /**
   * The curve-set-owning children and effect children, in Carbon's visiting order (children first).
   *
   * @yields {ITr2CurveSetOwner} Each child or effect child that owns curve sets.
   */
  *_CurveSetOwners()
  {
    for (const list of [ this.children, this.effectChildren ])
    {
      for (const child of list)
      {
        const owner = BeClasses.DynamicCast(child, ITr2CurveSetOwner);
        if (owner) yield owner;
      }
    }
  }

  /**
   * Carbon EveSpaceObject2::UpdateCurveSet (cpp:3892-3915): samples matching own sets at an explicit time on both clocks, then the children.
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name.
   * @param {number} time The time to sample at.
   */
  UpdateCurveSet(name, time)
  {
    for (const curveSet of this.curveSets)
    {
      if (curveSet.GetName() === name) curveSet.Update__RealTimeSimTime(time, time);
    }
    for (const owner of this._CurveSetOwners()) owner.UpdateCurveSet(name, time);
  }

  /**
   * Carbon EveSpaceObject2::PlayCurveSet (cpp:3921-3952): matching own sets play whole or a named range, then the children.
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name.
   * @param {string} rangeName The time range to play; empty plays the whole set.
   */
  PlayCurveSet(name, rangeName = "")
  {
    for (const curveSet of this.curveSets)
    {
      if (curveSet.GetName() !== name) continue;
      if (rangeName)
      {
        curveSet.PlayTimeRange(rangeName);
      }
      else
      {
        curveSet.ResetTimeRange();
        curveSet.Play();
      }
    }
    for (const owner of this._CurveSetOwners()) owner.PlayCurveSet(name, rangeName);
  }

  /**
   * Carbon EveSpaceObject2::StopCurveSet (cpp:3958-3981).
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name.
   */
  StopCurveSet(name)
  {
    for (const curveSet of this.curveSets)
    {
      if (curveSet.GetName() === name) curveSet.Stop();
    }
    for (const owner of this._CurveSetOwners()) owner.StopCurveSet(name);
  }

  /**
   * Carbon EveSpaceObject2::GetCurveSetDuration (cpp:3987-4010): the longest over matching own sets and the children.
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name.
   * @returns {number} The longest duration; 0 when nothing matches.
   */
  GetCurveSetDuration(name)
  {
    let duration = 0;
    for (const curveSet of this.curveSets)
    {
      if (curveSet.GetName() === name) duration = Math.max(duration, curveSet.GetMaxCurveDuration());
    }
    for (const owner of this._CurveSetOwners()) duration = Math.max(duration, owner.GetCurveSetDuration(name));
    return duration;
  }

  /**
   * Carbon EveSpaceObject2::GetRangeDuration (cpp:4015-4038): the longest named range over own sets and the children.
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name.
   * @param {string} rangeName The time range name.
   * @returns {number} The longest range duration; 0 when nothing matches.
   */
  GetRangeDuration(name, rangeName)
  {
    let duration = 0;
    for (const curveSet of this.curveSets)
    {
      if (curveSet.GetName() === name) duration = Math.max(duration, curveSet.GetRangeDuration(rangeName));
    }
    for (const owner of this._CurveSetOwners()) duration = Math.max(duration, owner.GetRangeDuration(name, rangeName));
    return duration;
  }

  /**
   * Raises a named controller event on this hull's controllers and forwards it
   * to the effect children and overlay effects.
   *
   * @implemented
   * @param {string} name The event name.
   */
  HandleControllerEvent(name)
  {
    const eventName = String(name ?? "");
    for (const controller of this.controllers)
    {
      controller.HandleEvent(eventName);
    }
    for (const child of this.effectChildren)
    {
      child.HandleControllerEvent(eventName);
    }
    for (const overlay of this.overlayEffects)
    {
      overlay.HandleControllerEvent(eventName);
    }
  }

  /**
   * Carbon's PlayAnimationOnce (EveSpaceObject2.cpp:2549-2552), exposed as "PlayAnimation": plays an animation once,
   * replacing the current one.
   *
   * @implemented
   * @param {string} animName The animation name.
   */
  PlayAnimationOnce(animName)
  {
    this.PlayAnimation(animName, true, 1, 0, 1, true);
  }

  /**
   * Chains an animation once after the current one (Carbon ChainAnimation).
   *
   * @implemented
   * @param {string} animName The animation name.
   */
  ChainAnimation(animName)
  {
    this.PlayAnimation(animName, false, 1, 0, 1, true);
  }

  /**
   * Chains an animation with explicit loop, start, and speed settings
   * (Carbon ChainAnimationEx).
   *
   * @implemented
   * @param {string} animName The animation name.
   * @param {number} loopCount How many times to loop.
   * @param {number} start The start time.
   * @param {number} speed The playback speed.
   */
  ChainAnimationEx(animName, loopCount, start, speed)
  {
    this.PlayAnimation(animName, false, loopCount, start, speed, true);
  }

  // Carbon EveSpaceObject2::PlayAnimation: every playback wrapper funnels
  // into the animation updater, which owns playback state; a missing updater
  // is a Carbon-faithful no-op.

  /**
   * Carbon EveSpaceObject2::PlayAnimation (EveSpaceObject2.cpp:2541-2547): forwards a playback request to the animation
   * updater, which owns all animation state; a hull without an updater does nothing.
   *
   * @implemented
   * @param {string} animName The animation name.
   * @param {boolean} replace Whether to replace the current animation rather than chain after it.
   * @param {number} loopCount How many times to loop.
   * @param {number} delay The start time, Carbon's start argument.
   * @param {number} speed The playback speed.
   * @param {boolean} [clearWhenDone=true] Whether to clear the animation when it ends.
   * @carbon
   */
  PlayAnimation(animName, replace, loopCount, delay, speed, clearWhenDone = true)
  {
    if (this.animationUpdater !== null) this.animationUpdater.PlayAnimation(animName, replace, loopCount, delay, speed, clearWhenDone);
  }

  /**
   * Recalculates the authored bounding sphere from the mesh geometry
   * resource. Fails when no mesh or ready geometry resource is attached.
   *
   * @implemented
   * @returns {boolean} False without a mesh or a good geometry resource; otherwise true.
   */
  RebuildBoundingSphereInformation()
  {
    const mesh = this.mesh;
    if (!mesh)
    {
      return false;
    }
    const geometryRes = mesh.GetGeometryResource();
    if (!geometryRes || !geometryRes.IsGood())
    {
      return false;
    }
    geometryRes.RecalculateBoundingSphere();
    const sphere = vec4.create();
    geometryRes.GetBoundingSphere(mesh.GetMeshIndex(), sphere);
    vec3.set(this.boundingSphereCenter, sphere[0], sphere[1], sphere[2]);
    this.boundingSphereRadius = sphere[3];
    return true;
  }

  /**
   * Sets Carbon's authored local bounding sphere from a sph3-compatible value.
   *
   * @adapted Carbon's CcpMath::Sphere is represented by core-math sph3; object-shaped
   *   center/radius input is accepted at adapter boundaries.
   * @carbon
   * @param {vec4|object} sphere A sph3, or an object with center and radius.
   * @returns {EveSpaceObject2} This object.
   */
  SetBoundingSphereInformation(sphere)
  {
    if (sphere.center)
    {
      vec3.copy(this.boundingSphereCenter, sphere.center);
      this.boundingSphereRadius = Number(sphere.radius);
    }
    else
    {
      this.boundingSphereRadius = sph3.extract(sphere, this.boundingSphereCenter);
    }
    return this;
  }

  /**
   * Returns a plain-object snapshot of the controller variables currently
   * stamped on this hull.
   *
   * @implemented
   * @returns {object} The variables by name.
   */
  GetControllerVariables()
  {
    return Object.fromEntries(this._controllerVariables);
  }

  /**
   * Gets Carbon's most recently selected geometry LOD.
   *
   * @adapted Geometry resources without multi-LOD support expose their sole browser LOD as
   *   index zero.
   * @returns {number} The LOD index; -1 without geometry, 0 when LOD selection is off.
   */
  GetLastUsedMeshLod()
  {
    const geometryResource = this.mesh !== null ? this.mesh.GetGeometryResource() : null;
    if (!geometryResource) return -1;
    if (!this._allowLodSelection) return 0;
    return geometryResource.GetLodIndexForScreenSize(this.mesh.GetMeshIndex(), this._meshScreenSize);
  }

  /**
   * Counts authored locators whose names start with the case-sensitive prefix.
   * JS null or an omitted prefix represents Carbon's null pointer; an empty
   * prefix also matches every authored locator. Animation bones are not counted.
   *
   * @implemented
   * @param {string|null} [prefix]
   * @returns {number}
   * @carbon
   */
  CountLocatorsByPrefix(prefix)
  {
    if (prefix == null || prefix === "") return this.locators.length;
    let count = 0;
    for (const locator of this.locators)
    {
      if (locator.GetName().startsWith(prefix)) count++;
    }
    return count;
  }

  /**
   * Finds the first authored locator with this exact, case-sensitive name.
   * JS represents Carbon's reference out parameter with caller-owned indexOut;
   * indexOut.index is written only when the method returns true.
   *
   * @adapted JavaScript has no reference parameters: the index is written to indexOut.index.
   * @param {string} name
   * @param {{index: number}} indexOut
   * @returns {boolean}
   * @carbon
   */
  FindLocatorTransformByName(name, indexOut)
  {
    for (let index = 0; index < this.locators.length; index++)
    {
      if (this.locators[index].GetName() === name)
      {
        indexOut.index = index;
        return true;
      }
    }
    return false;
  }

  /**
   * Finds a name in the animation skeleton's bone order, not its mesh palette,
   * through the updater's FindBoneByName. JS writes Carbon's reference out
   * parameter to caller-owned indexOut.index only on success.
   *
   * @adapted JavaScript has no reference parameters: the updater's FindBoneByName returns the index, -1 for a miss, and
   *   a found index is written to indexOut.index.
   * @param {string} name
   * @param {{index: number}} indexOut
   * @returns {boolean}
   * @carbon
   */
  FindLocatorJointByName(name, indexOut)
  {
    if (!this.animationUpdater) return false;
    const index = this.animationUpdater.FindBoneByName(name);
    if (index === -1) return false;
    indexOut.index = index;
    return true;
  }

  /**
   * Selects an animation joint before an authored locator, or ELT_COUNT on miss.
   * JS carries Carbon's reference out parameter in caller-owned indexOut.index;
   * a miss leaves it unchanged.
   *
   * @adapted JavaScript has no reference parameters: the index is carried in indexOut.index.
   * @param {string} name
   * @param {{index: number}} indexOut
   * @returns {number} A member of EveSpaceObject2.LocatorType.
   * @carbon
   */
  DetermineLocatorType(name, indexOut)
  {
    if (this.FindLocatorJointByName(name, indexOut)) return EveSpaceObject2.LocatorType.ELT_JOINT;
    if (this.FindLocatorTransformByName(name, indexOut)) return EveSpaceObject2.LocatorType.ELT_TRANSFORM;
    return EveSpaceObject2.LocatorType.ELT_COUNT;
  }

  /**
   * Carbon's GetLocatorTransform (EveSpaceObject2.cpp:1270-1321): a locator transform by LocatorType and index.
   * It returns null on a miss without changing out. As a JS bounds adaptation, invalid indices and out-of-range
   * authored indices return null; Carbon's authored path indexes unchecked. JS indices are not coerced into Carbon's
   * unsigned index.
   *
   * @adapted it copies into out, or a new matrix, where Carbon returns a borrowed pointer.
   * @param {number} lt An EveSpaceObject2.LocatorType.
   * @param {number} lix The locator index.
   * @param {mat4} [out] The output matrix.
   * @returns {mat4|null} The transform, or null on a miss.
   */
  GetLocatorTransform(lt, lix, out)
  {
    if (!Number.isInteger(lix) || lix < 0) return null;
    switch (lt)
    {
      case EveSpaceObject2.LocatorType.ELT_TRANSFORM:
        if (lix >= this.locators.length) return null;
        return mat4.copy(out ?? mat4.create(), this.locators[lix].GetTransform()); // alloc: With no output supplied, the returned matrix belongs to the caller.
      case EveSpaceObject2.LocatorType.ELT_JOINT:
        if (!this.animationUpdater) return null;
        return this.animationUpdater.GetBoneTransform(lix, out ?? mat4.create()) || null; // alloc: With no output supplied, the returned matrix belongs to the caller.
      default:
        return null;
    }
  }

  /**
   * Carbon's GetEveLocatorTransform (EveSpaceObject2.cpp:1068-1095), exposed as "GetLocatorTransform": a locator
   * transform by name. It needs an authored locator before a matching bone can override it; an unknown name gives the
   * identity.
   *
   * @adapted it copies into out, or a new matrix, where Carbon returns a Matrix by value.
   * @param {string} name The locator name.
   * @param {mat4} [out] The output matrix.
   * @returns {mat4} The transform.
   */
  GetEveLocatorTransform(name, out)
  {
    const result = out ?? mat4.create(); // alloc: With no output supplied, the returned matrix belongs to the caller.
    const target = name;
    let locator = null;
    for (const candidate of this.locators)
    {
      if (candidate.GetName() === target)
      {
        locator = candidate;
        break;
      }
    }
    if (!locator)
    {
      return mat4.identity(result);
    }
    if (this.animationUpdater && this.animationUpdater.GetBoneWorldTransform(target, result))
    {
      return result;
    }
    return mat4.copy(result, locator.GetTransform());
  }

  /**
   * Gets the local axis-aligned bounding box: dynamic skinned bounds when
   * enabled, else the mesh box, else the cached box (at worst it lags one
   * frame). With out arguments it fills them and returns true; without, it
   * returns { min, max }.
   *
   * @adapted
   * @param {vec3} [minBounds] Receives the box minimum.
   * @param {vec3} [maxBounds] Receives the box maximum.
   * @returns {boolean|object} True when both outputs were given; otherwise { min, max }.
   */
  GetLocalBoundingBox(minBounds, maxBounds)
  {
    const min = vec3.create();
    const max = vec3.create();
    const updater = this.animationUpdater;
    if (this.dynamicBoundingSphereEnabled && updater && updater.IsInitialized())
    {
      const sphere = vec4.create();
      updater.GetDynamicBounds(sphere, min, max);
      vec3.copy(this._localAabbMin, min);
      vec3.copy(this._localAabbMax, max);
    }
    else if (this.mesh && this.mesh.GetBoundingBox(min, max))
    {
      vec3.copy(this._localAabbMin, min);
      vec3.copy(this._localAabbMax, max);
    }
    else
    {
      vec3.copy(min, this._localAabbMin);
      vec3.copy(max, this._localAabbMax);
    }
    if (minBounds && maxBounds)
    {
      vec3.copy(minBounds, min);
      vec3.copy(maxBounds, max);
      return true;
    }
    return { min, max };
  }

  /**
   * Gets Carbon's cached local box transformed into a world-axis-aligned box.
   *
   * @adapted
   * @param {vec3} [minBounds] Receives the box minimum.
   * @param {vec3} [maxBounds] Receives the box maximum.
   * @returns {boolean|object} True when both outputs were given; otherwise { min, max }.
   */
  GetWorldBoundingBox(minBounds, maxBounds)
  {
    box3.fromBounds(EveSpaceObject2._localBox, this._localAabbMin, this._localAabbMax);
    box3.transformMat4(EveSpaceObject2._worldBox, EveSpaceObject2._localBox, this.worldTransform);
    const min = minBounds ?? vec3.create();
    const max = maxBounds ?? vec3.create();
    vec3.set(min, EveSpaceObject2._worldBox[0], EveSpaceObject2._worldBox[1], EveSpaceObject2._worldBox[2]);
    vec3.set(max, EveSpaceObject2._worldBox[3], EveSpaceObject2._worldBox[4], EveSpaceObject2._worldBox[5]);
    return minBounds && maxBounds ? true : { min, max };
  }

  /**
   * Reports whether the attached mesh has a ready geometry resource.
   *
   * @implemented
   * @carbon
   * @returns {boolean} True when the mesh's geometry resource is good.
   */
  IsBoundingBoxReady()
  {
    if (!this.mesh) return false;
    const geometryResource = this.mesh.GetGeometryResource();
    return geometryResource ? geometryResource.IsGood() : false;
  }

  /**
   * Gets Carbon's realized world sphere, optionally accumulated with transform
   * and effect children when query is EVE_BOUNDS_WITH_CHILDREN.
   *
   * @implemented
   * @carbon
   * @param {vec4} out Receives the sphere as (x, y, z, radius).
   * @param {number} query The bounding sphere query; non-zero also unions the children.
   * @returns {boolean} False when no radius is set; otherwise true.
   */
  GetBoundingSphere(out, query = 0)
  {
    if (this.boundingSphereRadius <= 0 && this._dynamicBoundingSphere[3] <= 0) return false;
    EveSpaceObject2._SetSphere(out, this.modelWorldPosition, this._boundingSphereWorldRadius);
    if (!query || !this.DisplayChildren()) return true;
    for (let i = 0; i < this.children.length; i++)
    {
      const child = this.children[i];
      if (child.GetBoundingSphere(EveSpaceObject2._childSphere, query))
      {
        sph3.union(out, out, EveSpaceObject2._childSphere);
      }
    }
    for (let i = 0; i < this.effectChildren.length; i++)
    {
      const child = this.effectChildren[i];
      if (child.GetBoundingSphere(EveSpaceObject2._childSphere, query))
      {
        sph3.union(out, out, EveSpaceObject2._childSphere);
      }
    }
    return true;
  }

  /**
   * Carbon EstimatePixelDiameter (EveSpaceObject2.cpp:3862-3877): the mesh's
   * local box as a world sphere through the exact pixel query; a meshless
   * object sizes its bounding sphere through the estimated one.
   *
   * @implemented
   * @carbon
   * @param {TriFrustum} frustum The frame's frustum.
   * @returns {number} The estimated pixel diameter, also stored on the object.
   */
  EstimatePixelDiameter(frustum)
  {
    if (!this.mesh)
    {
      // Meshless objects (modular ships) have no local box; size by the bounding sphere.
      EveSpaceObject2._SetSphere(EveSpaceObject2._worldSphere, this.modelWorldPosition, this._boundingSphereWorldRadius);
      this.estimatedPixelDiameter = frustum.GetPixelSizeAccrossEst(EveSpaceObject2._worldSphere);
      return this.estimatedPixelDiameter;
    }
    if (this.mesh.GetBoundingBox(EveSpaceObject2._boundsMin, EveSpaceObject2._boundsMax))
    {
      vec3.copy(this._localAabbMin, EveSpaceObject2._boundsMin);
      vec3.copy(this._localAabbMax, EveSpaceObject2._boundsMax);
    }
    sph3.fromBounds(EveSpaceObject2._localSphere, this._localAabbMin, this._localAabbMax);
    sph3.transformMat4(EveSpaceObject2._worldSphere, EveSpaceObject2._localSphere, this.worldTransform);
    this.estimatedPixelDiameter = frustum.GetPixelSizeAccross(EveSpaceObject2._worldSphere);
    return this.estimatedPixelDiameter;
  }


  /**
   * Carbon EveSpaceObject2::GetWorldVelocity (cpp:3010-3013): the ball's velocity.
   *
   * @implemented
   * @carbon
   * @param {vec3} velocity Receives the velocity.
   * @returns {vec3} velocity
   */
  GetWorldVelocity(velocity)
  {
    vec3.copy(velocity, this.worldVelocity);
    return velocity;
  }

  /**
   * Carbon: IsPickable (trinity/trinity/Eve/SpaceObject/EveSpaceObject2.cpp:4073-4076). Returns the authored picking flag.
   *
   * @implemented
   * @carbon
   * @returns {boolean} The isPickable flag.
   */
  IsPickable()
  {
    return this.isPickable;
  }

  /**
   * Carbon: IsVisible (trinity/trinity/Eve/SpaceObject/EveSpaceObject2.cpp:1813-1818). Tests the current context, independently of cached display/visibility flags.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext The frame's update context; supplies the frustum and visibility threshold.
   * @returns {boolean} True when the sphere is in the frustum and large enough on screen.
   */
  IsVisible(updateContext)
  {
    const frustum = updateContext.GetFrustum();
    return frustum.IsSphereVisible__CenterRadius(this.modelWorldPosition, this._boundingSphereWorldRadius)
      && frustum.GetPixelSizeAccrossEst__CenterRadius(this.modelWorldPosition, this._boundingSphereWorldRadius)
        >= updateContext.GetVisibilityThreshold();
  }

  /**
   * Reports the result of the latest Carbon visibility update.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Whether the hull was in the frustum at the last visibility update.
   */
  IsInFrustum()
  {
    return this._isInFrustum;
  }

  /**
   * The estimated on-screen pixel diameter, a number even when the object is not in the frustum
   * (EveSpaceObject2.cpp:3847-3855).
   *
   * @implemented
   * @carbon
   * @returns {number} The estimated pixel diameter.
   */
  GetEstimatedPixelDiameter()
  {
    return this.estimatedPixelDiameter;
  }

  /**
   * Gets the bounding sphere center, preferring the dynamic skinned sphere
   * when one is published.
   *
   * @implemented
   * @param {vec3} out Receives the centre.
   * @returns {vec3} out
   */
  GetBoundingSphereCenter(out)
  {
    if (this._dynamicBoundingSphere[3] !== -1)
    {
      return vec3.set(out, this._dynamicBoundingSphere[0], this._dynamicBoundingSphere[1], this._dynamicBoundingSphere[2]);
    }
    return vec3.copy(out, this.boundingSphereCenter);
  }

  /**
   * Gets the model-scaled bounding sphere radius, preferring the dynamic
   * skinned sphere when one is published.
   *
   * @implemented
   * @returns {number} The radius.
   */
  GetBoundingSphereRadius()
  {
    if (this._dynamicBoundingSphere[3] !== -1)
    {
      return this.modelScale * this._dynamicBoundingSphere[3];
    }
    return this.modelScale * this.boundingSphereRadius;
  }

  /**
   * The Tr2GrannyAnimation driving this object, or null
   * (ITr2GrannyAnimationOwner, EveSpaceObject2.h:450-453).
   *
   * @implemented
   * @carbon
   * @returns {Tr2GrannyAnimation|null} The animation updater.
   */
  GetAnimationController()
  {
    return this.animationUpdater;
  }

  /**
   * IEveSpaceObjectAttachmentOwner::AddAttachment (EveSpaceObject2.cpp:3231-3234): appends to m_attachments.
   *
   * @implemented
   * @param {object} attachment The attachment.
   * @carbon
   */
  AddAttachment(attachment)
  {
    this.attachments.Append(attachment);
  }

  /**
   * IEveSpaceObjectAttachmentOwner::ClearAttachments (EveSpaceObject2.cpp:3236-3239): empties m_attachments.
   *
   * @implemented
   * @carbon
   */
  ClearAttachments()
  {
    this.attachments.Clear();
  }

  /**
   * IEveSpaceObjectDecalOwner::AddDecal (EveSpaceObject2.cpp:3245-3254). A decal added while the high detail mesh is frozen
   * is told so; its priority is its index, which the decal list's notification sets on insertion.
   *
   * @implemented
   * @param {object} newDecal The decal.
   * @carbon
   */
  AddDecal(newDecal)
  {
    if (!this._allowLodSelection) newDecal.SetHighDetailDecalState(true);
    this.decals.Append(newDecal);
  }

  /**
   * Gets the number of mesh-bound bones.
   *
   * @adapted there is no Granny SDK in JavaScript: the Granny arm reads the updater's mesh bone count in place of
   *   GrannyGetMeshBindingBoneCount( m_meshBinding ).
   * @returns {number} The bone count; 0 without a mesh binding.
   */
  GetBoneCount()
  {
    const updater = this.animationUpdater;
    if (updater.IsUsingCMF())
    {
      if (!updater.HasMeshBinding())
      {
        return 0;
      }
      return updater.GetSkeletonBoneIndices().length;
    }
    // Granny: GrannyGetMeshBindingBoneCount( m_meshBinding ) is the updater's m_meshBoneCount
    // (Tr2GrannyAnimation.cpp:774), which GetMeshBoneCount returns.
    if (!updater.HasMeshBinding())
    {
      return 0;
    }
    return updater.GetMeshBoneCount();
  }

  /**
   * Pushes shield, armor and hull damage levels to the impact overlay and
   * mirrors them into the ShieldDamage, ArmorDamage and HullDamage controller
   * variables so bound effects follow.
   *
   * @implemented
   * @param {number} shield The shield level, 0 to 1.
   * @param {number} armor The armour level, 0 to 1.
   * @param {number} hull The hull level, 0 to 1.
   * @param {boolean} doCreateArmorImpacts Whether armour impacts may be created.
   */
  SetImpactDamageState(shield, armor, hull, doCreateArmorImpacts)
  {
    if (this.impactOverlay)
    {
      this.impactOverlay.GetDamageOverlay().SetEnabledDamageLocators(this._damageLocatorEnabled);
      this.impactOverlay.SetDamageState(shield, armor, hull, doCreateArmorImpacts);

      this.EnsureChildLocatorMerged();
      for (const range of this._mergedDamageLocatorSources)
      {
        if (range.owner !== null)
        {
          const overlay = this.EnsureChildDamageOverlay(range);
          if (overlay !== null)
          {
            overlay.SetDamageState(shield, armor, hull, doCreateArmorImpacts);
          }
        }
      }
    }
    this.SetControllerVariable("ShieldDamage", shield);
    this.SetControllerVariable("ArmorDamage", armor);
    this.SetControllerVariable("HullDamage", hull);
  }

  /**
   * Toggles a named impact-overlay animation (boosters, hardeners, ...).
   *
   * @implemented
   * @param {string} name The effect name.
   * @param {boolean} enable Whether to fade the effect in.
   * @param {number} duration The fade duration in seconds.
   */
  SetImpactAnimation(name, enable, duration)
  {
    if (!this.impactOverlay) return;
    this.impactOverlay.ToggleEffect(name, enable, duration);
    if (name === "shieldboost" || name === "shieldhardening") return;

    this.EnsureChildLocatorMerged();
    for (const range of this._mergedDamageLocatorSources)
    {
      this.EnsureChildDamageOverlay(range).ToggleEffect(name, enable, duration);
    }
  }

  /**
   * Creates and synchronizes the damage overlay owned by one child-locator range.
   *
   * @carbon
   * @param {object} range The merged damage locator range.
   * @returns {EveDamageOverlay} The range's damage overlay.
   */
  EnsureChildDamageOverlay(range)
  {
    let overlay = range.owner.GetPartDamageOverlay(range.partTag);
    if (!overlay)
    {
      // Carbon EveSpaceObject2.cpp:3520-3546: the child creates the part's
      // overlay, then it is fetched back by the same part tag.
      range.owner.CreatePartDamageOverlay(range.partTag);
      overlay = range.owner.GetPartDamageOverlay(range.partTag);
      const shipDamage = this.impactOverlay.GetDamageOverlay();
      // The part's OWN armour shader (commit 6975d9f1): an animated part
      // needs the skinned variant, which the ship-wide effect is not.
      overlay.SetArmorDamageShaderEffect(range.owner.GetPartArmorDamageShaderEffect(range.partTag));
      const flicker = shipDamage.GetHullDamageFlickerCurve();
      if (flicker) overlay.SetHullDamageFlickerCurve(new Copier().CloneTo(flicker));
      overlay.SetSeed(shipDamage.GetSeed() + range.partTag);
    }

    overlay.SetDamageLocatorCount(range.count);
    overlay.SetEnabledDamageLocators(
      this._damageLocatorEnabled.slice(range.start, range.start + range.count));
    overlay.SetImpactIndexSource(this.impactOverlay.GetDamageOverlay());
    return overlay;
  }

  /**
   * Appends every part's existing damage overlay with its range start in the
   * merged damage locator set, as [overlay, start] pairs (Carbon
   * EveSpaceObject2.cpp:3552-3565).
   *
   * @implemented
   * @carbon
   * @param {Array} out The list the [overlay, start] pairs are appended to.
   * @returns {Array} out
   */
  CollectPartDamageOverlays(out)
  {
    this.EnsureChildLocatorMerged();
    for (const range of this._mergedDamageLocatorSources)
    {
      if (!range.owner) continue;
      const overlay = range.owner.GetPartDamageOverlay(range.partTag);
      if (overlay) out.push([ overlay, range.start ]);
    }
    return out;
  }

  /**
   * Carbon INotify::OnModified (EveSpaceObject2.cpp:2451-2492). Crossing
   * between no clipping and clipping switches every shader's
   * SPACE_OBJECT_CLIPPING option, so the hull only clips (a cloak dissolving
   * it) once a clip factor turns non-zero.
   *
   * @param {string|null} [propertyName] The changed member's exposed name.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(propertyName = null)
  {
    if (IsMatch(propertyName, "dirtLevel")) this.SetControllerVariable("DirtLevel", this.dirtLevel);
    if (IsMatch(propertyName, "clipSphereFactor") || IsMatch(propertyName, "clipSphereFactor2"))
    {
      const clipping = this.clipSphereFactor !== 0 || this.clipSphereFactor2 !== 0;
      const oldClipping = this._oldClipSphereFactor !== 0 || this._oldClipSphereFactor2 !== 0;
      if (clipping !== oldClipping)
      {
        this.SetShaderOption("SPACE_OBJECT_CLIPPING", clipping ? "SOC_ENABLED" : "SOC_DISABLED");
      }
      this._oldClipSphereFactor = this.clipSphereFactor;
      this._oldClipSphereFactor2 = this.clipSphereFactor2;
      this.SetControllerVariable("ClipSphereFactor", this.clipSphereFactor);
      this.SetControllerVariable("ClipSphereFactor2", this.clipSphereFactor2);
    }
    if (IsMatch(propertyName, "reflectionMode") || IsMatch(propertyName, "display") || IsMatch(propertyName, "castShadow")) this.ReRegister();
    if (IsMatch(propertyName, "name") && this.impactOverlay !== null) this.impactOverlay.SetSeed(ccpHashFnv1(this.name));
    if (IsMatch(propertyName, "mute")) this.SetMute(this.mute);
    if (IsMatch(propertyName, "damageLocatorAutoFilterEnabled") && this._damageFilterState === 0) this._damageFilterState = 1;
    return true;
  }

  /**
   * Sets a shader option on the mesh, overlay effects, decals, attachments and
   * effect children (EveSpaceObject2.cpp:4345-4375).
   *
   * @implemented
   * @carbon
   * @param {string} name The shader option name.
   * @param {string} value The shader option value.
   */
  SetShaderOption(name, value)
  {
    if (this.mesh !== null) this.mesh.SetShaderOption(name, value);
    for (const overlay of this.overlayEffects) overlay.SetShaderOption(name, value);
    for (const decal of this.decals) decal.SetShaderOption(name, value);
    for (const attachment of this.attachments) attachment.SetShaderOption(name, value);
    for (const child of this.effectChildren) child.SetShaderOption(name, value);
  }

  /**
   * Stores a controller variable on the hull and pushes it to the controllers,
   * effect children and overlay effects; the stored value is replayed onto
   * controllers and children added later.
   *
   * @implemented
   * @param {string} name The variable name.
   * @param {number} value The variable value.
   */
  SetControllerVariable(name, value)
  {
    const key = String(name ?? "");
    const next = Number(value);
    this._controllerVariables.set(key, next);
    for (const controller of this.controllers)
    {
      controller.SetVariable(key, next);
    }
    for (const child of this.effectChildren)
    {
      child.SetControllerVariable(key, next);
    }
    for (const overlay of this.overlayEffects)
    {
      overlay.SetControllerVariable(key, next);
    }
  }

  /**
   * Forwards a procedural-container variable to every effect child; the hull
   * itself keeps no copy.
   *
   * @implemented
   * @param {string} name The variable name.
   * @param {number} value The variable value.
   */
  SetProceduralContainerVariable(name, value)
  {
    for (const child of this.effectChildren)
    {
      child.SetProceduralContainerVariable(name, value);
    }
  }

  /**
   * Starts this hull's controllers and those of its effect children and overlay
   * effects.
   *
   * @implemented
   */
  StartControllers()
  {
    for (const controller of this.controllers)
    {
      controller.Start();
    }
    for (const child of this.effectChildren)
    {
      child.StartControllers();
    }
    for (const overlay of this.overlayEffects)
    {
      overlay.StartControllers();
    }
  }

  /**
   * Applies bone and model transforms to locators and returns
   * [position, rotation, boneIndex] tuples, as the Carbon script surface
   * does (TransformLocators maps to PyTransformLocators,
   * EveSpaceObject2_Blue.cpp:68-144). Takes a locator structure list
   * (Carbon's LocatorStructureList) or a sequence of the same
   * [position, rotation, boneIndex] tuples it returns; the form is chosen
   * once, for the whole argument.
   *
   * @adapted no Python objects: a BlueStructureList stands for the LocatorStructureList, and plain arrays for the
   *   Python sequence and the tuples it reads and builds; boneIndex is coerced with Number(); a malformed tuple raises
   *   no TypeError of Carbon's.
   * @param {BlueStructureList|Array} locators A Locator structure list, or [position, rotation, boneIndex] tuples.
   * @returns {Array} One [position, rotation, boneIndex] tuple per locator.
   */
  TransformLocators(locators)
  {
    const result = [];
    if (BeClasses.DynamicCast(locators, BlueStructureList))
    {
      for (const locator of locators)
      {
        const position = vec3.clone(locator.position);
        const rotation = quat.clone(locator.direction);
        const boneIndex = Number(locator.boneIndex);
        this._TransformLocator(position, rotation, boneIndex);
        if (this.modelTranslationCurve || this.modelRotationCurve)
        {
          this._ApplyModelTransform(position, rotation);
        }
        result.push([position, rotation, boneIndex]);
      }
      return result;
    }
    for (const item of locators)
    {
      const position = vec3.clone(item[0]);
      const rotation = quat.clone(item[1]);
      const boneIndex = Number(item[2]);
      this._TransformLocator(position, rotation, boneIndex);
      if (this.modelTranslationCurve || this.modelRotationCurve)
      {
        this._ApplyModelTransform(position, rotation);
      }
      result.push([position, rotation, boneIndex]);
    }
    return result;
  }

  /**
   * Returns the named set's locators - including those merged in from parts -
   * posed by the current bones and model curves, as [position, rotation,
   * boneIndex] tuples (Carbon script GetTransformedLocatorsFromSet maps to
   * PyGetTransformedLocatorsFromSet, EveSpaceObject2_Blue.cpp:146-181).
   *
   * @implemented
   * @param {string} locatorSetName The locator set name.
   * @returns {Array} One [position, rotation, boneIndex] tuple per locator.
   */
  GetTransformedLocatorsFromSet(locatorSetName)
  {
    const result = [];
    for (const locator of this.GetLocatorsForSet(locatorSetName) ?? [])
    {
      const position = vec3.clone(locator.position);
      const rotation = quat.clone(locator.direction);
      this._TransformLocator(position, rotation, locator.boneIndex);
      if (this.modelTranslationCurve || this.modelRotationCurve)
      {
        this._ApplyModelTransform(position, rotation);
      }
      result.push([position, rotation, locator.boneIndex]);
    }
    return result;
  }

  // Carbon Blue TransformLocator: bone-attached records pick up the mesh
  // bone matrix; without bone data the authored values pass through.

  /**
   * Applies the mesh bone matrix to a locator position and rotation for
   * bone-attached locators; the authored values pass through unchanged when
   * there is no usable bone data.
   *
   * @param {vec3} position The locator position, transformed in place.
   * @param {quat} rotation The locator rotation, transformed in place.
   * @param {number} boneIndex The bone index; 0 or less leaves the locator alone.
   */
  _TransformLocator(position, rotation, boneIndex)
  {
    const updater = this.animationUpdater;
    if (boneIndex <= 0 || updater === null || !updater.IsInitialized())
    {
      return;
    }
    const bone = EveSpaceObject2._GetBoneMatrix(updater, boneIndex);
    if (!bone)
    {
      return;
    }
    vec3.transformMat4(position, position, bone);
    const boneRotation = mat4.getRotation(quat.create(), bone);
    quat.multiply(rotation, boneRotation, rotation);
  }

  // Carbon Blue ApplyModelTransform samples both curves at the Be::Time()
  // origin (pure GetValueAt, no playback advance): translation adds, model
  // rotation rotates the position and pre-multiplies.

  /**
   * Applies the model translation and rotation curves to a locator position and rotation, sampled through their
   * Be::Time overloads at Be::Time() zero without advancing playback (EveSpaceObject2_Blue.cpp:48-63).
   *
   * @param {vec3} position The locator position, offset in place.
   * @param {quat} rotation The locator rotation, rotated in place.
   */
  _ApplyModelTransform(position, rotation)
  {
    if (this.modelTranslationCurve)
    {
      const translation = vec3.zero(EveSpaceObject2._modelTranslation);
      this.modelTranslationCurve.GetValueAt__Ticks(0, translation);
      vec3.add(position, position, translation);
    }
    if (this.modelRotationCurve)
    {
      const modelRotation = quat.identity(EveSpaceObject2._modelRotation);
      this.modelRotationCurve.GetValueAt__Ticks(0, modelRotation);
      vec3.transformQuat(position, position, modelRotation);
      quat.multiply(rotation, modelRotation, rotation);
    }
  }

  /**
   * Writes a locator's object-space position and direction (Carbon
   * EveSpaceObject2.cpp:3775-3796, rewritten upstream by 3d988b1d).
   *
   * A merged damage locator (mergedDamageIndex >= 0, indexing the merged
   * damage set) delegates to the owning child's animated pose - the locator's
   * boneIndex addresses the CHILD's skeleton, never this object's - then
   * lifts the result through the range's childToObject transform; Carbon
   * normalizes the direction HERE but not in EveGetLocatorPose, and that
   * asymmetry is preserved. Every other locator resolves against this
   * object's own animation updater.
   *
   * Overridable on purpose: Carbon's EveSwarm overrides this.
   *
   * @implemented
   * @carbon
   * @param {vec3} outPosition Receives the object-space position.
   * @param {vec3} outDirection Receives the object-space direction.
   * @param {Locator} locator The locator to resolve.
   * @param {number} mergedDamageIndex The locator's index in the merged damage set; -1 by default.
   */
  GetLocatorInObjectSpace(outPosition, outDirection, locator, mergedDamageIndex = -1)
  {
    if (mergedDamageIndex >= 0)
    {
      this.EnsureChildLocatorMerged();
      for (const range of this._mergedDamageLocatorSources)
      {
        if (range.owner && mergedDamageIndex >= range.start && mergedDamageIndex < range.start + range.count)
        {
          if (range.owner.GetPartDamageLocatorAnimatedLocal(
            range.partTag, mergedDamageIndex - range.start, outPosition, outDirection))
          {
            vec3.transformMat4(outPosition, outPosition, range.childToObject);
            EveSpaceObject2._TransformNormal(outDirection, outDirection, range.childToObject);
            vec3.normalize(outDirection, outDirection);
            return;
          }
          break;
        }
      }
    }

    EveGetLocatorPose(outPosition, outDirection, this.animationUpdater, locator);
  }

  // Carbon GetClosestLocatorIndex: facing-gated closest search; 0 when the
  // set is missing, -1 when no locator faces the position.

  /**
   * Returns the index of the nearest locator in a named set that faces the given
   * world position - 0 when the set is missing, -1 when no locator faces the
   * position.
   *
   * @carbon
   * @param {vec3} position The world position.
   * @param {string} locatorSetName The locator set name.
   * @returns {number} The locator index; 0 for a missing set, -1 when none faces the position.
   */
  GetClosestLocatorIndex(position, locatorSetName)
  {
    const locators = this.GetLocatorsForSet(locatorSetName);
    if (!locators)
    {
      return 0;
    }
    const posInObjectSpace = vec3.transformMat4(vec3.create(), position, this.inverseWorldTransform);
    const locatorPosition = vec3.create();
    const locatorDirection = vec3.create();
    let closestLength = Infinity;
    let closestIndex = -1;
    for (let index = 0; index < locators.length; index++)
    {
      if (locatorSetName === EveSpaceObject2._damageLocatorSetName &&
        index < this._damageLocatorEnabled.length && !this._damageLocatorEnabled[index]) continue;
      this.GetLocatorInObjectSpace(locatorPosition, locatorDirection, locators[index],
        locatorSetName === EveSpaceObject2._damageLocatorSetName ? index : -1);
      if (!EveSpaceObject2._IsLocatorFacingPosition(locatorDirection, posInObjectSpace))
      {
        continue;
      }
      const distance = vec3.squaredDistance(locatorPosition, posInObjectSpace);
      if (distance < closestLength)
      {
        closestIndex = index;
        closestLength = distance;
      }
    }
    return closestIndex;
  }

  /**
   * Reports whether a locator faces a position, by testing that stepping the
   * object-space position back along the locator direction shortens it.
   *
   * @param {vec3} locatorDirection The locator direction.
   * @param {vec3} posInObjectSpace The position in object space.
   * @returns {boolean} True when the locator faces the position.
   */
  static _IsLocatorFacingPosition(locatorDirection, posInObjectSpace)
  {
    const moved = vec3.subtract(vec3.create(), posInObjectSpace, locatorDirection);
    return vec3.squaredLength(moved) < vec3.squaredLength(posInObjectSpace);
  }

  /**
   * Rotates a direction by a matrix's rotation basis, ignoring its translation.
   *
   * @param {vec3} out Receives the result.
   * @param {vec3} direction The direction to rotate.
   * @param {mat4} matrix The matrix.
   * @returns {vec3} out
   */
  static _TransformNormal(out, direction, matrix)
  {
    const x = direction[0];
    const y = direction[1];
    const z = direction[2];
    out[0] = matrix[0] * x + matrix[4] * y + matrix[8] * z;
    out[1] = matrix[1] * x + matrix[5] * y + matrix[9] * z;
    out[2] = matrix[2] * x + matrix[6] * y + matrix[10] * z;
    return out;
  }

  /**
   * Carbon's authored-or-derived local shape ellipsoid query.
   *
   * @implemented
   * @carbon
   * @param {vec3} outCenter Receives the ellipsoid centre.
   * @param {vec3} outRadii Receives the ellipsoid radii.
   */
  GetShapeEllipsoid(outCenter, outRadii)
  {
    if (this.shapeEllipsoidRadius[0] > 0)
    {
      vec3.copy(outCenter, this.shapeEllipsoidCenter);
      vec3.copy(outRadii, this.shapeEllipsoidRadius);
    }
    else
    {
      const bounds = this.GetLocalBoundingBox(EveSpaceObject2._boundsMin, EveSpaceObject2._boundsMax);
      if (bounds === false)
      {
        vec3.set(EveSpaceObject2._boundsMin, -1, -1, -1);
        vec3.set(EveSpaceObject2._boundsMax, 1, 1, 1);
      }
      vec3.subtract(outRadii, EveSpaceObject2._boundsMax, EveSpaceObject2._boundsMin);
      vec3.scale(outRadii, outRadii, Math.sqrt(3) * 0.5);
      vec3.lerp(outCenter, EveSpaceObject2._boundsMin, EveSpaceObject2._boundsMax, 0.5);
    }
    vec3.copy(this.generatedShapeEllipsoidCenter, outCenter);
    vec3.copy(this.generatedShapeEllipsoidRadius, outRadii);
  }

  /**
   * Maps the negated dot product of a locator direction and an offset direction
   * onto Carbon's square-root fit score, the ranking used to pick a varied
   * damage locator.
   *
   * @param {vec3} v0 The locator direction.
   * @param {vec3} v1 The offset direction.
   * @returns {number} The fit score, from 0 to 1.
   */
  static _GetDirectionFit(v0, v1)
  {
    const direction = -vec3.dot(v0, v1);
    return direction < 0
      ? (1 - Math.sqrt(Math.abs(direction))) * 0.5
      : (Math.sqrt(Math.abs(direction)) + 1) * 0.5;
  }

  /**
   * Intersects a ray with an axis-aligned ellipsoid in the ellipsoid's own space and writes the hit point into out.
   *
   * @param {vec3} out Receives the hit point.
   * @param {vec3} center The ellipsoid centre.
   * @param {vec3} radii The ellipsoid radii.
   * @param {vec3} origin The ray origin.
   * @param {vec3} direction The ray direction.
   * @returns {number|null} The ray parameter at the hit, or null when the ray is degenerate or misses.
   */
  static _IntersectEllipsoidRay(out, center, radii, origin, direction)
  {
    const vx = direction[0] / radii[0];
    const vy = direction[1] / radii[1];
    const vz = direction[2] / radii[2];
    const sx = (origin[0] - center[0]) / radii[0];
    const sy = (origin[1] - center[1]) / radii[1];
    const sz = (origin[2] - center[2]) / radii[2];
    const vv = vx * vx + vy * vy + vz * vz;
    if (!(vv > 0)) return null;
    const vs = vx * sx + vy * sy + vz * sz;
    const ss = sx * sx + sy * sy + sz * sz;
    let discriminant = (vs / vv) ** 2 - ss / vv + 1 / vv;
    if (discriminant < 0) return null;
    discriminant = Math.sqrt(discriminant);
    let t = -discriminant - vs / vv;
    if (t < 0) t = discriminant - vs / vv;
    vec3.scaleAndAdd(out, origin, direction, t);
    return t;
  }

  /**
   * Reports whether a point lies inside an axis-aligned ellipsoid.
   *
   * @param {vec3} center The ellipsoid centre.
   * @param {vec3} radii The ellipsoid radii.
   * @param {vec3} point The point to test.
   * @returns {boolean} True when the point is inside or on the ellipsoid.
   */
  static _IsPointInsideEllipsoid(center, radii, point)
  {
    const x = (point[0] - center[0]) / radii[0];
    const y = (point[1] - center[1]) / radii[1];
    const z = (point[2] - center[2]) / radii[2];
    return x * x + y * y + z * z <= 1;
  }

  // Mesh bone matrices come from the animation updater; only mat4-shaped
  // entries are usable.

  /**
   * Unpacks one bone from the updater's palette into a mat4, or null when the
   * index is out of range.
   *
   * The palette is Carbon's storage - one contiguous Float4x3 buffer, stride
   * 12 - so a bone is expanded rather than borrowed. Carbon does the same at
   * every read site with TriMatrixCopyFrom3x4.
   *
   * @param {Tr2GrannyAnimation} updater The animation updater.
   * @param {number} boneIndex The bone index.
   * @returns {mat4|null} A new matrix, or null for an index out of range.
   */
  static _GetBoneMatrix(updater, boneIndex)
  {
    const bones = updater.GetMeshBoneMatrixList();

    if (!bones || boneIndex < 0 || (boneIndex + 1) * 12 > bones.length)
    {
      return null;
    }

    return MatrixCopyFrom3x4(mat4.create(), bones, boneIndex);
  }

  /**
   * Replays every stored controller variable onto a newly added controller or
   * effect child through the named setter, so late additions start with the same
   * state.
   *
   * @param {object} target The controller or effect child that receives the variables.
   * @param {Map<string, number>} variables The stored variables.
   * @param {string} methodName The setter to call on target.
   */
  static _ApplyControllerVariables(target, variables, methodName)
  {
    for (const [name, value] of variables)
    {
      target[methodName](name, value);
    }
  }

  /**
   * Writes a center and radius into a caller-owned sph3.
   *
   * @param {vec4} out Receives the sphere.
   * @param {vec3} center The centre.
   * @param {number} radius The radius.
   * @returns {vec4} out
   */
  static _SetSphere(out, center, radius)
  {
    return sph3.set(out, center[0], center[1], center[2], radius);
  }

  /**
   * Local up axis used to derive locator directions.
   * @type {Array<number>}
   */
  static _unitY = [0, 1, 0];

  /**
   * Shared vector scratch for locator direction queries.
   * @type {Float32Array}
   */
  static _locatorDirection = vec3.create();
  /**
   * Shared vector scratch for locator position queries.
   * @type {Float32Array}
   */
  static _locatorPosition = vec3.create();

  static _lastDamageState = vec3.create();

  /** @carbon */
  static _modelRotation = quat.create();

  static _rotation = quat.create();

  /** @carbon */
  static _modelTranslation = vec3.create();
  /**
   * Shared vector scratch for offsets between locators and query positions.
   * @type {Float32Array}
   */
  static _locatorOffset = vec3.create();
  /**
   * Shared vector scratch for transforming query positions into object space.
   * @type {Float32Array}
   */
  static _objectPosition = vec3.create();
  /**
   * Shared vector scratch for constructing a shot miss offset.
   * @type {Float32Array}
   */
  static _missOffset = vec3.create();
  /**
   * Shared vector scratch for constructing a shot miss direction.
   * @type {Float32Array}
   */
  static _missDirection = vec3.create();
  /**
   * Shared vector scratch for the origin of intersection rays.
   * @type {Float32Array}
   */
  static _rayOrigin = vec3.create();
  /**
   * Shared vector scratch for the endpoint of intersection rays.
   * @type {Float32Array}
   */
  static _rayEnd = vec3.create();
  /**
   * Shared vector scratch for the direction of intersection rays.
   * @type {Float32Array}
   */
  static _rayDirection = vec3.create();
  /**
   * Shared vector scratch for ellipsoid intersection centers.
   * @type {Float32Array}
   */
  static _ellipsoidCenter = vec3.create();
  /**
   * Shared vector scratch for ellipsoid intersection radii.
   * @type {Float32Array}
   */
  static _ellipsoidRadii = vec3.create();
  /**
   * Shared vector scratch for minimum bounding-box corners.
   * @type {Float32Array}
   */
  static _boundsMin = vec3.create();
  /**
   * Shared vector scratch for maximum bounding-box corners.
   * @type {Float32Array}
   */
  static _boundsMax = vec3.create();
  /**
   * Shared sphere scratch for querying child bounds.
   * @type {Float32Array}
   */
  static _childSphere = sph3.create();
  /**
   * Shared sphere scratch for querying local bounds.
   * @type {Float32Array}
   */
  static _localSphere = sph3.create();
  /**
   * Shared sphere scratch for world bounds and visibility queries.
   * @type {Float32Array}
   */
  static _worldSphere = sph3.create();
  /**
   * Shared box scratch for local bounding-box queries.
   * @type {Float32Array}
   */
  static _localBox = box3.create();
  /**
   * Shared box scratch for world bounding-box queries.
   * @type {Float32Array}
   */
  static _worldBox = box3.create();

  /**
   * Identity matrix retained as the default parent-transform argument for visibility updates.
   * @type {Float32Array}
   */
  static _identityTransform = mat4.create();

  /**
   * Name identifying the locator group used for damage and impact queries.
   * @type {string}
   */
  static _damageLocatorSetName = "damage";

  /**
   * Native reflection-mode values exposed for callers.
   * @type {typeof ReflectionMode}
   */
  static ReflectionMode = ReflectionMode;

  /**
   * Native level-of-detail values exposed for callers.
   * @type {typeof Tr2Lod}
   */
  static Tr2Lod = Tr2Lod;

  /**
   * Native impact-configuration values exposed for callers.
   * @type {typeof ImpactConfiguration}
   */
  static ImpactConfiguration = ImpactConfiguration;

  /** Carbon's authored-transform, skeleton-joint and missing-locator tags.
   * Native tags distinguishing authored-transform, joint and missing locators.
   * @type {Readonly<{ELT_TRANSFORM: number, ELT_JOINT: number, ELT_COUNT: number}>}
   * @carbon
   */
  static LocatorType = {
    ELT_TRANSFORM: 0,
    ELT_JOINT: 1,
    ELT_COUNT: 2
  };


  /**
   * Carbon EveSpaceObject2::IsAudioOccluder (h:784-787), overriding IEveSpaceObject2's: whether this object occludes
   * audio, m_isAudioOccluder.
   *
   * @implemented
   * @returns {boolean} True unless the object opted out (a ship does).
   * @carbon
   */
  IsAudioOccluder()
  {
    return this._isAudioOccluder;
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
   * Leaves starting all curve sets to owners that override this native default.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates ITr2CurveSetOwner#PlayAllCurveSets
   */
  PlayAllCurveSets()
  {
    return ITr2CurveSetOwner.prototype.PlayAllCurveSets.call(this);
  }

  /**
   * Leaves stopping all curve sets to owners that override this native default.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates ITr2CurveSetOwner#StopAllCurveSets
   */
  StopAllCurveSets()
  {
    return ITr2CurveSetOwner.prototype.StopAllCurveSets.call(this);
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
   * Returns the first controller value supplied by an effect child.
   *
   * Carbon: EveSpaceObject2::GetControllerValueByName (trinity/trinity/Eve/SpaceObject/EveSpaceObject2.cpp:4329-4343).
   * BlueCastPtr queries the mapped interface with BEQI_SILENT (blueexposure/include/BlueSmartPtr.h:291-300).
   *
   * @adapted The owner returns a value or null instead of Carbon's boolean plus float output.
   * @param {string} name Controller variable name.
   * @returns {number|null} The first supplied value, including zero, or null.
   * @carbon
   */
  GetControllerValueByName(name)
  {
    for (const child of this.effectChildren)
    {
      if (!child) continue;
      const owner = child.QueryInterface(ITr2ControllerOwner, BlueClasses.BLUEQIOPT.BEQI_SILENT);
      if (!owner) continue;
      const value = owner.GetControllerValueByName(name);
      if (value !== null) return value;
    }
    return null;
  }

  /**
   * Collects space-object options, merged locator-set names and attached providers.
   *
   * Carbon: EveSpaceObject2::GetDebugOptions (trinity/trinity/Eve/SpaceObject/EveSpaceObject2.cpp:792-835).
   *
   * @adapted BeClasses.DynamicCast supplies dynamic_cast and options use a JavaScript Set.
   * @param {Set<string>} options Caller-owned options.
   * @returns {void}
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("Projections");
    options.add("Local Bounding Box");
    options.add("Bounding Box");
    options.add("Bounding Sphere");
    options.add("Bounding Sphere Accumulated");
    options.add("Mesh Area Bounding Boxes");
    options.add("Dynamic Bounds");
    options.add("Bones");
    options.add("Names");
    options.add("Children");
    options.add("Decals");
    options.add("Lights");
    options.add("Locators");
    options.add("Shield");
    options.add("ClipSphere");
    for (const observer of this.observers) observer.GetDebugOptions(options);
    this.EnsureChildLocatorMerged();
    for (const locatorSet of this._mergedLocatorSets) options.add("Locators " + locatorSet.GetName());
    for (const attachment of this.attachments) attachment.GetDebugOptions(options);
    for (const child of this.effectChildren)
    {
      const renderable = BeClasses.DynamicCast(child, ITr2DebugRenderable);
      if (renderable) renderable.GetDebugOptions(options);
    }
  }

  /**
   * Declares the unported concrete Carbon override.
   *
   * Carbon: EveSpaceObject2::PushRtGeometry (trinity/trinity/Eve/SpaceObject/EveSpaceObject2.cpp:4497).
   *
   * @notImplemented Native ray-tracing per-object data and geometry submission are not ported.
   * @param {Tr2RaytracingManager} raytracingManager Geometry destination.
   * @returns {void}
   * @throws {Error} Until the concrete override is ported.
   * @carbon
   */
  PushRtGeometry(raytracingManager)
  {
    throw new Error("EveSpaceObject2.PushRtGeometry is not implemented: Native ray-tracing per-object data and geometry submission are not ported.");
  }

  /**
   * Draws each debug option GetDebugOptions offers that is set: custom-mask
   * projections, the local and mesh bounding boxes, the bounding spheres, the
   * clip spheres, the shield ellipsoid, names, children, lights, locators and
   * each merged locator set; the observers, attachments and effect children
   * draw their own. Every option is asked of this object, which is what Carbon's
   * GetRawRoot() and `this` both name.
   *
   * Carbon: EveSpaceObject2::RenderDebugInfo (trinity/trinity/Eve/SpaceObject/EveSpaceObject2.cpp:837-1066).
   *
   * @adapted "Mesh Area Bounding Boxes", "Dynamic Bounds", "Bones" and "Decals" throw when they would draw:
   *   TriGeometryRes.GetAreaCount, Tr2MeshBase.GetAreaBounds, the animation updater's RenderDynamicBounds and
   *   RenderBones, and EveSpaceObjectDecal.RenderDebugInfo are not ported.
   * @param {ITr2DebugRenderer2} renderer Debug renderer.
   * @returns {void}
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    // Carbon asks most options of GetRawRoot() and some of this; both are this object.
    const root = this;
    const owner = Tr2DebugObjectReference.create__Object(this);
    const Wireframe = ITr2DebugRenderer2.Effect.Wireframe, Solid = ITr2DebugRenderer2.Effect.Solid, Lit = ITr2DebugRenderer2.Effect.Lit;
    const scratch = EveSpaceObject2._debugScratch, colors = EveSpaceObject2._debugColors;
    const world = this.worldTransform;

    if (renderer.HasOption(root, "Projections"))
    {
      for (const mask of this.customMasks)
      {
        mask.GetDebugDrawMatrix(scratch.mat4_0, this.GetBoundingSphereRadius());
        renderer.DrawBox__Transform(owner, scratch.mat4_0, EveSpaceObject2._debugUnitMin, EveSpaceObject2._debugUnitMax, Wireframe, colors.cyan);
      }
    }

    for (const observer of this.observers) observer.RenderDebugInfo(renderer);

    if (renderer.HasOption(root, "Local Bounding Box"))
    {
      vec3.set(scratch.min, -0.5, -0.5, -0.5);
      vec3.set(scratch.max, 0.5, 0.5, 0.5);
      if (this.GetLocalBoundingBox(scratch.min, scratch.max)) renderer.DrawBox__Transform(owner, world, scratch.min, scratch.max, Wireframe, colors.blue);
    }

    if (renderer.HasOption(root, "Bounding Box"))
    {
      const bounds = this.mesh ? this.mesh.GetBounds(null, null, 0, null, 0, scratch.box) : null;
      if (bounds) renderer.DrawBox__Transform(owner, world, bounds.min, bounds.max, Wireframe, colors.meshBox);
      else renderer.DrawBox__Transform(owner, world, EveSpaceObject2._debugHalfMin, EveSpaceObject2._debugHalfMax, Wireframe, colors.noMeshBox);
    }

    if (renderer.HasOption(root, "Bounding Sphere"))
    {
      renderer.DrawSphere__CenterRadius(owner, this.modelWorldPosition, this._boundingSphereWorldRadius, 8, Wireframe, colors.magenta);
    }

    if (renderer.HasOption(root, "Bounding Sphere Accumulated"))
    {
      this.GetBoundingSphere(scratch.vec4_0, BoundingSphereQuery.EVE_BOUNDS_WITH_CHILDREN);
      vec3.set(scratch.vec3_0, scratch.vec4_0[0], scratch.vec4_0[1], scratch.vec4_0[2]);
      renderer.DrawSphere__CenterRadius(owner, scratch.vec3_0, scratch.vec4_0[3], 8, Wireframe, colors.cyan);
    }

    if (renderer.HasOption(this, "ClipSphere"))
    {
      this.GetBoundingSphereCenter(scratch.vec3_0);
      vec3.add(scratch.vec3_0, scratch.vec3_0, this.clipSphereCenter);
      vec3.transformMat4(scratch.vec3_0, scratch.vec3_0, world);
      renderer.DrawSphere__CenterRadius(owner, scratch.vec3_0, this.clipSphereFactor * this._boundingSphereWorldRadius, 16, Wireframe, colors.magenta);
      renderer.DrawSphere__CenterRadius(owner, scratch.vec3_0, this.clipSphereFactor2 * this._boundingSphereWorldRadius, 16, Wireframe, colors.magenta);
    }

    if (renderer.HasOption(root, "Shield"))
    {
      this.GetShapeEllipsoid(scratch.vec3_0, scratch.vec3_1);
      // Carbon order (row-vector): scaling * translation * world.
      mat4.fromScaling(scratch.mat4_0, scratch.vec3_1);
      mat4.multiply(scratch.mat4_0, mat4.fromTranslation(scratch.mat4_1, scratch.vec3_0), scratch.mat4_0);
      mat4.multiply(scratch.mat4_0, world, scratch.mat4_0);
      const shield = Tr2DebugObjectReference.create__ObjectArea(this, 200);
      renderer.DrawSphere__Transform(shield, scratch.mat4_0, 20, Wireframe, colors.shield);
      renderer.DrawSphere__Transform(shield, scratch.mat4_0, 20, Solid, colors.shieldSolid);
    }

    if (renderer.HasOption(root, "Mesh Area Bounding Boxes") && this._geometryResFromMesh)
    {
      throw new Error("EveSpaceObject2.RenderDebugInfo \"Mesh Area Bounding Boxes\" is not implemented: TriGeometryRes.GetAreaCount and Tr2MeshBase.GetAreaBounds are not ported.");
    }
    if (this.animationUpdater && this.dynamicBoundingSphereEnabled && renderer.HasOption(root, "Dynamic Bounds"))
    {
      throw new Error("EveSpaceObject2.RenderDebugInfo \"Dynamic Bounds\" is not implemented: Tr2GrannyAnimation.RenderDynamicBounds is not ported.");
    }
    if (this.animationUpdater && renderer.HasOption(root, "Bones"))
    {
      throw new Error("EveSpaceObject2.RenderDebugInfo \"Bones\" is not implemented: Tr2GrannyAnimation.RenderBones is not ported.");
    }

    if (renderer.HasOption(root, "Names"))
    {
      mat4.getTranslation(scratch.vec3_0, world);
      renderer.DrawText(TriDebugFont.TRI_DBG_FONT_SMALL, scratch.vec3_0, EveSpaceObject2._debugWhite, this.name);
    }

    if (renderer.HasOption(root, "Children"))
    {
      for (const child of this.children)
      {
        const renderable = BeClasses.DynamicCast(child, ITr2DebugRenderable);
        if (renderable) renderable.RenderDebugInfo(renderer);
      }
    }

    if (renderer.HasOption(root, "Decals") && this.decals.length)
    {
      throw new Error("EveSpaceObject2.RenderDebugInfo \"Decals\" is not implemented: EveSpaceObjectDecal.RenderDebugInfo is not ported.");
    }

    if (renderer.HasOption(this, "Lights"))
    {
      const boneList = getBoneList(this.animationUpdater);
      const bones = boneList.bones, boneCount = boneList.boneCount;
      for (const light of this.lights) light.RenderDebugInfo(renderer, world, bones, boneCount);
    }

    if (renderer.HasOption(this, "Locators"))
    {
      const prefix = "locator_";
      for (const locator of this.locators)
      {
        const transform = mat4.copy(scratch.mat4_0, locator.GetTransform());
        if (this.animationUpdater) this.animationUpdater.GetBoneWorldTransform(locator.GetName(), transform);

        mat4.decomposeDirectX(transform, scratch.quat_0, scratch.vec3_0, scratch.vec3_1);
        const scale = this.boundingSphereRadius / 50;
        mat4.fromRotationTranslationScale(transform, scratch.quat_0, scratch.vec3_0, vec3.set(scratch.vec3_1, scale, scale, scale));
        renderer.DrawAxis(Tr2DebugObjectReference.create__Object(locator), mat4.multiply(scratch.mat4_1, world, transform), Lit);

        let name = locator.GetName();
        if (name.startsWith(prefix)) name = name.slice(prefix.length);
        mat4.getTranslation(scratch.vec3_0, transform);
        renderer.DrawText(TriDebugFont.TRI_DBG_FONT_SMALL, vec3.transformMat4(scratch.vec3_0, scratch.vec3_0, world), EveSpaceObject2._debugLocatorText, name);
      }
    }

    this.EnsureChildLocatorMerged();
    for (const locatorSet of this._mergedLocatorSets)
    {
      const name = "Locators " + locatorSet.GetName();
      if (!renderer.HasOption(this, name)) continue;

      const isDamageLocatorSet = locatorSet.HasName(EveSpaceObject2._damageLocatorSetName);
      const optionColor = renderer.GetColorForOption(name);
      const c = optionColor === null ? EveSpaceObject2._debugLocatorSetColor : optionColor;
      const boneList = getBoneList(this.animationUpdater);
      const bones = boneList.bones, boneCount = boneList.boneCount;
      const locators = locatorSet.GetLocators();
      for (let i = 0; i < locators.length; ++i)
      {
        const locator = locators[i];
        this.GetLocatorInObjectSpace(scratch.vec3_0, scratch.vec3_1, locator, isDamageLocatorSet ? i : -1);

        let locatorColor = c;
        if (bones !== null && locator.boneIndex >= boneCount) locatorColor = EveSpaceObject2._debugUnboundLocatorColor;
        if (isDamageLocatorSet && i < this._damageLocatorEnabled.length && !this._damageLocatorEnabled[i])
        {
          // Swizzled when the locator is disabled, to tell it apart (cpp:1031-1035).
          locatorColor = color.set(scratch.color_0, c[2], c[1], c[0], c[3]);
        }

        renderer.DrawSphereArrow(
          Tr2DebugObjectReference.create__ObjectArea(locators, i),
          vec3.transformMat4(scratch.vec3_0, scratch.vec3_0, world),
          vec3.transformMat4(scratch.vec3_1, scratch.vec3_1, EveSpaceObject2._debugRotationOf(scratch.mat4_1, world)),
          Math.min(this.boundingSphereRadius * this.modelScale / 50, 100),
          8,
          Lit,
          Tr2DebugColor.create__Color(locatorColor));
      }
    }

    if (this.attachments.length)
    {
      const boneList = getBoneList(this.animationUpdater);
      const bones = boneList.bones, boneCount = boneList.boneCount;
      for (const attachment of this.attachments) attachment.RenderDebugInfo(renderer, world, bones, boneCount);
    }

    for (const child of this.effectChildren)
    {
      const renderable = BeClasses.DynamicCast(child, ITr2DebugRenderable);
      if (renderable) renderable.RenderDebugInfo(renderer);
    }
  }

  /**
   * `world` without its translation, for XMVector3TransformNormal (cpp:1038).
   *
   * Ours: gl-matrix's transformMat4 always adds the translation.
   *
   * @param {mat4} out Receives the matrix.
   * @param {mat4} world The world transform.
   * @returns {mat4} `out`.
   */
  static _debugRotationOf(out, world)
  {
    mat4.copy(out, world);
    out[12] = 0;
    out[13] = 0;
    out[14] = 0;
    return out;
  }

  /** RenderDebugInfo's working vectors and matrices. */
  static _debugScratch = {
    mat4_0: mat4.create(), mat4_1: mat4.create(), vec3_0: vec3.create(), vec3_1: vec3.create(), vec4_0: vec4.create(),
    quat_0: quat.create(), min: vec3.create(), max: vec3.create(), box: { min: vec3.create(), max: vec3.create() },
    color_0: color.create()
  };

  /** The unit box a custom mask's projection is drawn as (cpp:845). */
  static _debugUnitMin = vec3.fromValues(-1, -1, -1);

  /** The unit box a custom mask's projection is drawn as (cpp:845). */
  static _debugUnitMax = vec3.fromValues(1, 1, 1);

  /** The box drawn when the mesh has no bounds (cpp:867). */
  static _debugHalfMin = vec3.fromValues(-0.5, -0.5, -0.5);

  /** The box drawn when the mesh has no bounds (cpp:867). */
  static _debugHalfMax = vec3.fromValues(0.5, 0.5, 0.5);

  /** RenderDebugInfo's colours, literals in Carbon (cpp:845-910). */
  static _debugColors = {
    cyan: Tr2DebugColor.create__Uint32(0xff00ffff),
    blue: Tr2DebugColor.create__Uint32(0xff0000ff),
    magenta: Tr2DebugColor.create__Uint32(0xffff00ff),
    shield: Tr2DebugColor.create__Uint32(0xff4444ff),
    shieldSolid: Tr2DebugColor.create__Uint32ZFail(0x884444ff, 0x444444ff),
    // Tr2DebugColor( color, 0xffff0000, 0xff00ff00, 0x00000000 ): white with a mesh's bounds, blue without (cpp:868-879).
    meshBox: Tr2DebugColor.create__ColorZFailSelected(color.fromARGB(color.create(), 0xffffffff), color.fromARGB(color.create(), 0xffff0000),
      color.fromARGB(color.create(), 0xff00ff00), color.fromARGB(color.create(), 0x00000000)),
    noMeshBox: Tr2DebugColor.create__ColorZFailSelected(color.fromARGB(color.create(), 0xff0000ff), color.fromARGB(color.create(), 0xffff0000),
      color.fromARGB(color.create(), 0xff00ff00), color.fromARGB(color.create(), 0x00000000))
  };

  /** The names' text colour (cpp:936). */
  static _debugWhite = color.fromARGB(color.create(), 0xffffffff);

  /** The locators' text colour (cpp:992). */
  static _debugLocatorText = color.fromARGB(color.create(), 0x88ffffff);

  /** A merged locator set's colour when the renderer has none for its option (cpp:1008). */
  static _debugLocatorSetColor = color.fromARGB(color.create(), 0x990088ff);

  /** A locator whose bone the animation does not have (cpp:1026). */
  static _debugUnboundLocatorColor = color.fromARGB(color.create(), 0x99ff4444);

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

blue.enums.Create("trinity.EveSpaceObject2.LocatorType", EveSpaceObject2.LocatorType);


// Supported native mappings; the concrete self slot enables locator queries.

// EveSpaceObject2_Blue.cpp: native exposure; unported contracts: ITr2Pickable, ITriTargetable, IShaderConfigurer, ITr2GrannyAnimationOwner, IEveSpaceObjectDecalOwner, ITr2LightOwner, IEveSpaceObjectAttachmentOwner.
