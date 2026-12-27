import { BeClasses } from "#exposure/registry";
import { EveSpaceObject2 } from "../spaceObject/EveSpaceObject2.js";
import { exposure as be } from "#be";
import { Tr2PerObjectDataStandard } from "../../core/rawData/perObjectData/Tr2PerObjectDataStandard.js";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildMesh.h
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildMesh.cpp
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildMesh_Blue.cpp
import { INotify } from "#exposure/interfaces/INotify";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
import "#consts/graphics/trinityEnums";
import "#consts/trinity";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { sph3 } from "#math/sph3";
import { vec3 } from "#math/vec3";
import { ITr2LightOwner } from "../lights/ITr2LightOwner.js";
import { ITr2Pickable } from "../../core/ITr2Pickable.js";
import { IEveShadowCaster } from "../IEveShadowCaster.js";
import { EveAudioOccluder } from "../EveAudioOccluder.js";
import { TriGeometryRes } from "../../resources/geometry/TriGeometryRes.js";
import { ITr2GrannyAnimationOwner } from "../../core/animation/ITr2GrannyAnimationOwner.js";
import { IEveSpaceObjectDecalOwner } from "../attachment/decal/IEveSpaceObjectDecalOwner.js";
import { IEveSpaceObjectAttachmentOwner } from "../attachment/IEveSpaceObjectAttachmentOwner.js";
import { getBoneList } from "../../core/animation/Tr2GrannyAnimation.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../core/context/Tr2RenderContext.js";
import { Tr2RingBuffer, Tr2RingBufferOffsets } from "../../core/device/Tr2RingBuffer/index.js";
import { vec4 } from "#math/vec4";
import { meta, type } from "#schema";
import { Tr2InstancedMesh } from "../../core/mesh/Tr2InstancedMesh.js";
import { BLUELISTEVENT } from "#consts/blue";
import { BeObjectMetadata, IsMatch, IListNotify, BlueList, BlueClasses, CcpTime, Tr2DebugObjectReference } from "#blue";
import { EveEntity } from "../EveEntity.js";
import { ReflectionMode, TriBatchType } from "#consts/graphics";
import { EveSpaceObjectDecal } from "../attachment/decal/EveSpaceObjectDecal.js";
import { Tr2Light } from "../lights/Tr2Light.js";
import { IEveSpaceObjectAttachment } from "../attachment/IEveSpaceObjectAttachment.js";
import { EveChildTransform, applyTransformModifiers } from "./EveChildTransform.js";
import { Origin } from "#consts/trinity";
import { EveComponentType, EntityComponents } from "../EntityComponents.js";
import { Tr2RenderReason } from "../../generated/trinityCore/enums.js";
import { EveLODHelper, Tr2Lod } from "../EveLODHelper.js";
import { Tr2PerObjectData } from "../../core/rawData/perObjectData/Tr2PerObjectData.js";
import { RawData } from "../../core/rawData/RawData.js";
import { IEveSpaceObject2ParentData } from "../spaceObject/IEveSpaceObject2ParentData.js";
import { TR2_PICK_TYPE_DEFAULT, Tr2PickType } from "#consts/graphics/tr2PickType";
import {
  createChildPerObjectRecords,
  inheritParentPerObjectData,
  stampChildTransforms
} from "../perObjectData/childPerObjectRecords.js";
import { Float4x3 } from "../../utilities/Float4x3.js";
import { EveCollectAreas } from "./EveSpaceObjectChild.js";
import { EveGetLocatorPose } from "../locator/EveLocatorSets.js";
import { EveDamageOverlay } from "../overlays/EveDamageOverlay.js";
import { EveDamageOverlayOwnerInfo } from "../overlays/EveDamageOverlayOwnerInfo.js";
import { EveMeshOverlayEffect } from "../overlays/EveMeshOverlayEffect.js";
import { ITr2Renderable } from "../../core/ITr2Renderable.js";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
import { Tr2DeviceResource } from "../../core/device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../../core/device/deviceResourceState.js";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { IEveChildTransformModifier } from "./modifiers/IEveChildTransformModifier.js";
import "./EveChildContainer.js";

// Module scratch for the hot per-frame visibility/shadow paths (allocation
// rules: copy-into, never allocate per call; child updates run sequentially so
// the scratch is non-reentrant by construction).
const INVERSE_WORLD_SCRATCH = mat4.create();
const LOCAL_VIEW_SCRATCH = vec3.create();
const INSTANCE_SPHERE_SCRATCH = vec4.create();
const SHADOW_SPHERE_SCRATCH = vec4.create();
const BOX_CORNER_SCRATCH = vec3.create();
const MESH_BOUNDS_SCRATCH = { min: vec3.create(), max: vec3.create() };

// The record fields the per-frame steps write, at their offsets, as Carbon assigns m_vsData / m_psData fields.
const VS_CLIP_DATA = RawData.FieldOffset("EveSpaceObjectVSData", "clipData");
const VS_BONE_OFFSETS = RawData.FieldOffset("EveSpaceObjectVSData", "boneOffsets");
const VS_ACTIVE_MORPH_TARGETS_COUNT = RawData.FieldOffset("EveSpaceObjectVSData", "activeMorphTargetsCount");
const VS_BAKED_MORPH_TARGET_VERTEX_DATA_OFFSET = RawData.FieldOffset("EveSpaceObjectVSData", "bakedMorphTargetVertexDataOffset");
const PS_SHIP_DATA = RawData.FieldOffset("EveSpaceObjectPSData", "shipData");
const PS_CLIP_RADIUS_SQ = RawData.FieldOffset("EveSpaceObjectPSData", "clipRadiusSq");
const PS_CLIP_RADIUS2_SQ = RawData.FieldOffset("EveSpaceObjectPSData", "clipRadius2Sq");
const PS_IMPACT_DATA_OFFSET = RawData.FieldOffset("EveSpaceObjectPSData", "impactDataOffset");
const PS_CLIP_SPHERE_FACTOR2 = RawData.FieldOffset("EveSpaceObjectPSData", "clipSphereFactor2");
const PS_CLIP_SPHERE_FACTOR = RawData.FieldOffset("EveSpaceObjectPSData", "clipSphereFactor");

// Carbon's (nullptr, 0) bone result - frozen so callers cannot mutate it.
const NO_BONE_TRANSFORMS = { bones: null, boneCount: 0 };

/** The record GetRestPoseBoneTransforms fills and returns, as getBoneList returns one record (Carbon returns a pair). */
const REST_POSE_BONE_TRANSFORMS = { bones: null, boneCount: 0 };


/**
 * Space-object child that draws one mesh under its own transform, owning its
 * decals, lights, attachments, morph weights, world bounds and screen-size LOD
 * state.
 */
@be.define({
  notOwned: [
    "armorDamageShader"
  ],
  name: "EveChildMesh",
  // EveChildMesh.h:58-74: the C++ base list, in Carbon's order, less ITr2MeshMorph (h:73, ITr2MeshMorph.h:8-12), which is
  // not ported.
  inherit: [ EveSpaceObjectChild, EveChildTransform, ITr2Renderable, IInitialize, ITr2DebugRenderable, IListNotify, ITr2GrannyAnimationOwner, EveEntity, INotify, IEveSpaceObjectDecalOwner, IEveSpaceObjectAttachmentOwner, ITr2LightOwner, IEveShadowCaster, Tr2DeviceResource, ITr2Pickable ],
  // EveChildMesh_Blue.cpp:11-98, in Carbon's order.
  interfaces: [ EveEntity, IEveSpaceObjectDecalOwner, EveSpaceObjectChild, IEveSpaceObjectChild, ITr2Renderable, IInitialize, INotify, ITr2GrannyAnimationOwner, IEveSpaceObjectAttachmentOwner, ITr2LightOwner, ITr2Pickable, IEveShadowCaster ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "inheritOverlayEffects", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "overlayEffects", be.READ | be.PERSIST ],
    [ be.ATTR, "damageOverlay", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "castShadow", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "updateAnimation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "mesh", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "animationUpdater", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "lowestLodVisible", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minScreenSize", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "currentScreenSize", be.READ ],
    [ be.ATTR, "currentInstanceScreenSize", be.READ ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "translation", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "localTransform", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "worldTransform", be.READ ],
    [ be.ATTR, "useSRT", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "staticTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sortValueScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sortValueOffset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "transformModifiers", be.READ | be.PERSIST ],
    [ be.ATTR, "origin", be.READ ],
    [ be.ATTR, "decals", be.READ | be.PERSIST ],
    [ be.ATTR, "attachments", be.READ | be.PERSIST ],
    [ be.ATTR, "lights", be.READ | be.PERSIST ],
    [ be.METHOD, "RebuildLocalTransform", be.WRAP ],
    [ be.ATTR_CHOOSER, "reflectionMode", be.READWRITE | be.PERSIST | be.NOTIFY | be.ENUM, "trinity.EntityComponents.ReflectionMode" ],
    [ be.METHOD, "GetSofSourceLocator", be.WRAP ],
    [ be.METHOD, "GetMorphTargetNames", be.WRAP ],
    [ be.METHOD, "SetMorphTargetWeight", be.WRAP ],
    [ be.METHOD, "GetMorphTargetWeight", be.WRAP ],
    [ be.PROP_RO, "partTag" ],
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ],
    [ meta.ATTR, "ownedLocatorSets", meta.PERSIST ],
    [ meta.ATTR, "armorDamageShader", meta.PERSIST ],
    [ meta.ATTR, "origin", meta.PERSIST ],
    [ meta.ATTR, "instanceTransforms", meta.PERSIST ]
  ]
})
export class EveChildMesh extends EveSpaceObjectChild
{
  /**
   * m_audioGeometry (ITr2AudGeometryPtr, h:300): carbon-audio's geometry object, created on the first audio update
   * that needs it.
   *
   * @carbon
   */
  _audioGeometry = null;

  /**
   * m_audioOccluder (EveAudioOccluder, h:301): the mesh's audio geometry in carbon-audio, held by value.
   *
   * @carbon
   */
  @type.object.embed("EveAudioOccluder")
  _audioOccluder = new EveAudioOccluder();

  /**
   * m_bvhVisualizationGeometry (TriGeometryResPtr, h:329): the geometry whose ray caster the "BVH" debug option holds
   * open while it draws.
   *
   * @carbon
   */
  _bvhVisualizationGeometry = null;

  /**
   * Releases the BVH visualization and the audio geometry.
   * Carbon: ~EveChildMesh (trinity/trinity/Eve/SpaceObject/Children/EveChildMesh.cpp:72-76).
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    this._ReleaseBvhVisualization();
    this._UnregisterAudioGeometry();
  }

  // Inherited from EveChildTransform (trinity/trinity/Eve/SpaceObject/Children/EveChildTransform.h:20-33)
  /** @carbon */
  translation = vec3.create();

  /** @carbon */
  scaling = vec3.fromValues(1, 1, 1);

  /** @carbon */
  rotation = quat.create();

  /** @carbon */
  localTransform = mat4.create();

  /** @carbon */
  worldTransform = mat4.create();

  /** @carbon */
  staticTransform = false;

  /** @carbon */
  useSRT = true;

  /** @carbon */
  useStaticRotation = false;

  /** @carbon */
  useStaticScale = false;

  // Inherited from EveEntity (EveEntity.h:58-61); its constructor body is empty (EveEntity.cpp:36-41).

  /** m_registry (EveComponentRegistry*) - runtime-only. */
  registry = null;

  /** m_componentIndexLookup (std::vector<std::pair<uint32_t, uint32_t>>) - runtime-only. */
  _componentIndexLookup = new Map();

  /** m_indexInRegistry (size_t) - runtime-only. */
  indexInRegistry = -1;

  /** @carbon */
  _isMorphsBaked = false;

  /** @carbon */
  _morphAnimationBuffer = [];

  /** One { index, weight, baked } record per morph target, kept and refilled; the buffer orders them. */
  _morphRecords = [];

  /** @carbon */
  _morphAnimationOffsets = {
    runtimeEvaluatedOffset: 0,
    runtimeEvaluatedCount: 0,
    bakedOffset: 0,
    bakedCount: 0,
    allCount: 0
  };

  // Carbon m_isVisible/m_instancesVisible/m_hasUpdated/m_activationStrength:
  // runtime-only frame state (never persisted; Carbon keeps them out of the
  // Blue surface too).
  /** @carbon */
  _isVisible = false;

  /** m_reverseWinding (EveChildMesh.h:288): the world transform mirrors, so triangle winding flips. @carbon */
  _reverseWinding = false;

  /** @carbon */
  _instancesVisible = false;

  /** @carbon */
  _hasUpdated = false;

  /** @carbon */
  _activationStrength = 1;

  /** m_vsData / m_psData - this child's PERSISTENT per-object record pair. */
  _perObjectData = createChildPerObjectRecords();

  /** Carbon's local `lastWorldTransform` (cpp:983), kept across frames here. */
  _lastWorldTransform = mat4.create();

  /** m_worldBoundingBox (AxisAlignedBox, h:275) minimum, refreshed by UpdateAsyncronous. @carbon */
  _worldBoundsMin = vec3.create();

  /** m_worldBoundingBox maximum. @carbon */
  _worldBoundsMax = vec3.create();

  /** Whether m_worldBoundingBox holds bounds yet. */
  _worldBoundsValid = false;

  /** @carbon */
  _worldBoundingSphere = vec4.create();

  /**
   * Identity rest-pose palette for skinned shaders without live animation.
   *
   * @carbon
   */
  _restPoseBoneTransforms = null;

  /**
   * Carbon m_boneOffsets: where this child's palette landed in the bone ring, this frame and last.
   *
   * @carbon
   */
  _boneOffsets = new Tr2RingBufferOffsets();

  /** @carbon */
  _parentOverlayEffects = null;

  /** m_overlayUpdateLod (h:247): the parent's LOD from the last UpdateVisibility, which throttles the overlay effect updates. @carbon */
  _overlayUpdateLod = Tr2Lod.TR2_LOD_UNSPECIFIED;

  /** m_lastOverlayUpdateTime (h:246): the time the overlay effects were last updated. @carbon */
  _lastOverlayUpdateTime = 0;

  /** m_parentData (IEveSpaceObject2::ParentData) - refreshed from the space
   *
   * @carbon
   * object parent in UpdateSyncronous and handed to the decals (cpp:999, 442). */
  _parentData = new IEveSpaceObject2ParentData();

  /** m_overlayMeshAreaBlocks (h:248), one list per EveMeshOverlayEffect type. @carbon */
  _overlayAreaBlocks = [ [], [] ];

  /** @carbon */
  _overlayAreaBlocksBuilt = false;

  // Carbon sets these two programmatically from SOF (EveSOF.cpp:4004-4005);
  // CarbonEngineJS delivers built objects as documents, so both persist.
  /** @carbon */
  @type.object.ref.array("EveLocatorSets")
  ownedLocatorSets = [];

  /** @carbon */
  @type.object.ref("Tr2Effect")
  armorDamageShader = null;

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; EveChildMesh.h:58-74).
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
   * Carbon EveChildMesh constructor (cpp:67-69).
   *
   * @implemented
   */
  constructor()
  {
    super();
    this.decals.SetNotify(this);
    this.lights.SetNotify(this);
    this.attachments.SetNotify(this);
  }

  /**
   * Clears the private visibility state for a derived child whose own Carbon
   * cull rejects it before EveChildMesh::UpdateVisibility runs.
   *
   * EveChildInstanceMeshRenderer owns exactly that two-stage cull. Keeping the
   * mutation here preserves one state owner instead of shadowing the four
   * private values in the subclass.
   */
  _ResetVisibilityState()
  {
    this._isVisible = false;
    this.currentScreenSize = -1;
    this._instancesVisible = false;
    this.currentInstanceScreenSize = -1;
  }

  /**
   * Carbon-derived classes read m_activationStrength after the mesh update.
   *
   * @returns {number} The activation strength from the last update.
   */
  _GetActivationStrength()
  {
    return this._activationStrength;
  }

  /** Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/EveChildMesh_Blue.cpp:67); chooser ReflectionModeChooser (trinity/trinity/Eve/EveEntity_Blue.cpp:10). */
  @type.int32
  @type.enum("trinity.EntityComponents.ReflectionMode")
  reflectionMode = 3;

  /** m_transformModifiers (PIEveChildTransformModifierVector) [READ, PERSIST] */
  @type.list("IEveChildTransformModifier")
  transformModifiers = new BlueList();

  /** m_display (bool) [READWRITE, PERSIST, NOTIFY] */
  @type.boolean
  display = true;

  /** m_inheritOverlayEffects (bool) [READWRITE, PERSIST] */
  @type.boolean
  inheritOverlayEffects = true;

  /** m_overlayEffects (PEveMeshOverlayEffectVector) [READ, PERSIST] */
  @type.list("EveMeshOverlayEffect")
  overlayEffects = new BlueList();

  /** m_damageOverlay (EveDamageOverlayPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveDamageOverlay")
  damageOverlay = null;

  /** The owner record handed to damageOverlay each update (Carbon cpp:1099-1117). */
  _damageOverlayOwnerInfo = new EveDamageOverlayOwnerInfo();

  /** Bind pose, not animated: the overlay seeds decals at the stable authored position (Carbon cpp:1113-1115). */
  _getDamageLocatorPositionOS = (index, out) => this.GetDamageLocatorBindPositionLocal(index, out);


  /** m_castShadow (bool) [READWRITE, PERSIST, NOTIFY] */
  @type.boolean
  castShadow = false;


  /** m_mesh (Tr2MeshBasePtr) [READWRITE, PERSIST, NOTIFY] */
  @type.object.ref("Tr2MeshBase")
  mesh = null;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_decals (PEveSpaceObjectDecalVector) [READ, PERSIST] */
  @type.list("EveSpaceObjectDecal")
  decals = new BlueList();

  /** m_animationUpdater (Tr2GrannyAnimationPtr) [READWRITE, PERSIST, NOTIFY] */
  @type.object.ref("Tr2GrannyAnimation")
  animationUpdater = null;

  /** m_attachments (PIEveSpaceObjectAttachmentVector) [READ, PERSIST] */
  @type.list("IEveSpaceObjectAttachment")
  attachments = new BlueList();

  /** m_lights (PTr2LightVector) [READ, PERSIST] */
  @type.list("Tr2Light")
  lights = new BlueList();

  /** m_lowestLodVisible (Tr2Lod) [READWRITE, PERSIST] */
  @type.int32
  @type.enum("trinity.Tr2Lod")
  @meta.ui({
    group: "LOD"
  })
  lowestLodVisible = 0;

  /** m_minScreenSize (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "LOD"
  })
  minScreenSize = 0;

  /** m_sortValueOffset (float) [READWRITE, PERSIST] */
  @type.float32
  sortValueOffset = 0;

  /** m_sortValueScale (float) [READWRITE, PERSIST] */
  @type.float32
  sortValueScale = 1;

  /** m_currentScreenSize (float) [READ] */
  @type.float32
  @meta.ui({
    group: "LOD"
  })
  currentScreenSize = -1;

  /** m_currentInstanceScreenSize (float) [READ] */
  @type.float32
  @meta.ui({
    group: "LOD"
  })
  currentInstanceScreenSize = -1;

  /** m_updateAnimation (bool) [READWRITE, PERSIST] */
  @type.boolean
  updateAnimation = true;

  // SOF-authored placement/instance values; persisted so the values
  // interchange reproduces Carbon's hidden child placement state.
  /**
   * Origin mode used to place this child mesh.
   * Carbon origin (EveChildMesh.h:292).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {number}
   */
  @type.int32
  @type.enum("trinity.EveSpaceObjectChild.Origin")
  origin = 0;

  /** @carbon */
  @type.mat4.array()
  instanceTransforms = [];

  /**
   * Rebuilds the local transform up front when the child is marked
   * staticTransform, since UpdateTransform will not rebuild it on later frames.
   *
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  Initialize()
  {
    if (this.staticTransform)
    {
      this.RebuildLocalTransform();
    }

    // cpp:85 - bind the updater to this mesh's geometry.
    this.InitializeAnimation();

    for (let index = 0; index < this.decals.length; index++) this.decals[index].SetPriority(index);

    return true;
  }

  /**
   * Carbon owner-list consequences (EveChildMesh.cpp:95-187).
   *
   * @param {number} event BLUELISTEVENT bits describing the change.
   * @param {number} key List index of the change.
   * @param {number} key2 Second list key of the change.
   * @param {*} value The inserted or removed item.
   * @param {BlueList} list The list that changed.
   * @adapted JS arrays use the shared list mutation entry points; component interface IDs use the existing EveComponentType map.
   * @carbon
   */
  OnListModified(event, key, key2, value, list)
  {
    const kind = event & BLUELISTEVENT.BELIST_EVENTMASK;
    if (list === this.decals)
    {
      if (kind === BLUELISTEVENT.BELIST_INSERTED || kind === BLUELISTEVENT.BELIST_REMOVED)
      {
        // Carbon quirk: Blue append may report size rather than size - 1.
        // EveChildMesh.cpp:99-103 retains that off-by-one workaround.
        const first = kind === BLUELISTEVENT.BELIST_INSERTED && key === this.decals.length ? key - 1 : key;
        for (let index = first; index < this.decals.length; index++) this.decals[index].SetPriority(index);
      }
      else if (kind === BLUELISTEVENT.BELIST_SWAPPED)
      {
        this.decals[key].SetPriority(key);
        this.decals[key2].SetPriority(key2);
      }
      else if (kind === BLUELISTEVENT.BELIST_MOVED)
      {
        for (let index = Math.min(key, key2); index <= Math.max(key, key2); index++) this.decals[index].SetPriority(index);
      }
    }
    if (list === this.lights)
    {
      const registry = this.GetComponentRegistry();
      if (registry)
      {
        if (kind === BLUELISTEVENT.BELIST_UNLOADSTART || (kind === BLUELISTEVENT.BELIST_REMOVED && !this.lights.length))
        {
          registry.UnRegisterComponent(EveComponentType.LightOwner, this);
        }
        else if (kind === BLUELISTEVENT.BELIST_INSERTED && this.lights.length === 1)
        {
          registry.RegisterComponent(EveComponentType.LightOwner, this);
        }
      }
    }
    if (list === this.attachments && !(event & BLUELISTEVENT.BELIST_LOADING) && this.IsInRegistry())
    {
      const registry = this.GetComponentRegistry();
      // Carbon's BlueCastPtr<EveEntity>, a silent QueryThisInterface (cpp:162, 168, 176).
      if (kind === BLUELISTEVENT.BELIST_INSERTED || kind === BLUELISTEVENT.BELIST_REMOVED)
      {
        const entity = BeClasses.QueryThisInterface(value, EveEntity, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
        if (entity)
        {
          if (kind === BLUELISTEVENT.BELIST_INSERTED) entity.Register(registry);
          else entity.UnRegister(registry);
        }
      }
      else if (kind === BLUELISTEVENT.BELIST_UNLOADSTART)
      {
        const attachments = this.attachments;
        for (let i = 0; i < attachments.length; i++)
        {
          const attachment = attachments[i];
          const entity = BeClasses.QueryThisInterface(attachment, EveEntity, attachment.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
          if (entity) entity.UnRegister(registry);
        }
      }
    }
  }

  /**
   * Carbon EveChildMesh::Setup (EveChildMesh.cpp:1267-1274): applies the SRT values through EveChildTransform's Setup,
   * qualified, then remembers the lowest LOD it is visible at.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @carbon
   */
  Setup(scale, rotation, translation, lowestLodVisible)
  {
    // call base class's setup
    EveChildTransform.prototype.Setup.call(this, scale, rotation, translation, lowestLodVisible);

    // and remember lodding!
    this.lowestLodVisible = lowestLodVisible;
  }

  /**
   * Replaces the instance placement list with clones of the supplied matrices, so later caller mutations do not reach the child.
   *
   * @implemented
   * @param {Iterable<Float32Array>} instances - 16-value matrices; a wrongly sized entry throws TypeError
   * @returns {Array<Float32Array>} the stored list
   * @carbon
   */
  SetInstanceTransforms(instances)
  {
    const next = [];
    for (const transform of instances ?? [])
    {
      if (!transform || transform.length !== 16)
      {
        throw new TypeError("EveChildMesh instance transforms must contain 16 values");
      }
      next.push(mat4.clone(transform));
    }
    this.instanceTransforms = next;
    return this.instanceTransforms;
  }

  /**
   * Returns the live instance transform list, not a copy - mutating it changes
   * what the child renders.
   *
   * @returns {Array} The instance transform list.
   * @adapted
   */
  GetInstanceTransforms()
  {
    return this.instanceTransforms;
  }

  /**
   * Returns the Tr2MeshBase this child draws, or null (Carbon EveChildMesh.cpp:957-960).
   *
   * @returns {Tr2MeshBase|null} The mesh, or null.
   * @implemented
   * @carbon
   */
  GetMesh()
  {
    return this.mesh;
  }

  /**
   * Assigns the Tr2MeshBase this child draws; a nullish value clears it, which
   * also makes the child permanently invisible (UpdateVisibility requires a
   * mesh).
   *
   * @param {Tr2MeshBase|null} mesh The mesh to draw; undefined stores null.
   * @implemented
   * @carbon
   */
  SetMesh(mesh)
  {
    if (mesh !== this.mesh) this._UnregisterAudioGeometry();
    this.mesh = mesh ?? null;
    this._overlayAreaBlocksBuilt = false;
    this._restPoseBoneTransforms = null;
  }

  /**
   * Appends an overlay owned by this child; inherited hull overlays render after it.
   *
   * @param {object} effect The overlay effect to append; null throws.
   * @implemented
   * @carbon
   */
  AddOverlayEffect(effect)
  {
    if (!effect) throw new TypeError("EveChildMesh overlay effect must not be null");
    this.overlayEffects.push(effect);
  }

  /**
   * Removes the first matching owned overlay.
   *
   * @param {object} effect The overlay effect to remove.
   * @implemented
   * @carbon
   */
  RemoveOverlayEffect(effect)
  {
    const index = this.overlayEffects.indexOf(effect);
    if (index !== -1) this.overlayEffects.splice(index, 1);
  }

  /**
   * Returns the first owned overlay whose authored name matches.
   *
   * @param {string} name The overlay name to find.
   * @returns {object|null} The first owned overlay with that name, or null.
   * @implemented
   * @carbon
   */
  GetOverlayEffectByName(name)
  {
    return this.overlayEffects.find(effect => effect.name === String(name)) ?? null;
  }

  /**
   * Records whether this child's placement was authored in space or by SOF (the
   * Origin enum).
   *
   * @param {number} origin An EveSpaceObjectChild.Origin value, stored as an integer.
   * @implemented
   * @carbon
   */
  SetOrigin(origin)
  {
    this.origin = Number(origin) | 0;
  }

  /**
   * Copies the given scale into the child's SRT scaling; it reaches the world
   * transform on the next local-transform rebuild.
   *
   * @param {vec3} scale The scale, copied into scaling.
   * @implemented
   * @carbon
   */
  SetScale(scale)
  {
    vec3.copy(this.scaling, scale);
  }

  /**
   * Sets the reflection mode, which decides whether the child registers as a
   * ReflectionRenderable and whether it casts shadows during reflection passes.
   *
   * Carbon: EveChildMesh::SetReflectionMode (EveChildMesh.cpp:1857-1864); a mesh already in a registry re-registers.
   *
   * @param {number} mode The reflection mode, stored as an integer.
   * @implemented
   * @carbon
   */
  SetReflectionMode(mode)
  {
    this.reflectionMode = Number(mode) | 0;
    if (this.GetComponentRegistry()) this.ReRegister();
  }

  /**
   * Sets whether the child registers as a shadow caster and contributes opaque
   * shadow batches.
   *
   * @param {boolean} castShadow Whether the child casts shadows.
   * @implemented
   * @carbon
   */
  SetCastShadow(castShadow)
  {
    this.castShadow = !!castShadow;
  }

  /**
   * Sets the minimum screen size, in pixels across, that the child's world
   * bounding sphere must reach - after the frame's inverse LOD factor scaling -
   * before UpdateVisibility marks it visible.
   *
   * @param {number} minScreenSize The minimum screen size in pixels across.
   * @implemented
   * @carbon
   */
  SetMinScreenSize(minScreenSize)
  {
    this.minScreenSize = Number(minScreenSize);
  }

  /**
   * Carbon GetLocalToWorldTransform( Matrix& ) (EveChildMesh.cpp:1180-1183): copies the world transform into out, and returns out.
   *
   * @implemented
   * @param {mat4} out - receives the transform
   * @returns {mat4} out
   * @carbon
   */
  GetLocalToWorldTransform(out)
  {
    return mat4.copy(out, this.worldTransform);
  }

  /**
   * The authored name, persisted with the child and used to identify it in the
   * parent graph.
   *
   * @returns {string} The child name.
   * @implemented
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Sets the authored child name, coercing nullish to the empty string.
   *
   * @param {string} name The new name; null or undefined stores an empty string.
   * @implemented
   */
  SetName(name)
  {
    this.name = String(name ?? "");
  }

  /**
   * Appends a transform modifier; modifiers fold over the child's world
   * transform in insertion order on each async update.
   *
   * @param {object} modifier The transform modifier to append.
   * @implemented
   * @carbon
   */
  AddTransformModifier(modifier)
  {
    this.transformModifiers.push(modifier);
  }

  /**
   * Appends a decal; decals refresh their visibility only while the child itself
   * is visible, and ride along in GetRenderables when the mesh has a geometry
   * resource.
   *
   * @param {EveSpaceObjectDecal} decal The decal to append; its priority is set to its list position.
   * @implemented
   * @carbon
   */
  AddDecal(decal)
  {
    decal.SetPriority(this.decals.length);
    this.decals.Insert(-1, decal);
  }

  /**
   * Appends an attachment; attachments refresh their lights and visibility every
   * frame regardless of the child's own visibility.
   *
   * @param {object} attachment The attachment to append.
   * @implemented
   * @carbon
   */
  AddAttachment(attachment)
  {
    this.attachments.Append(attachment);
  }

  /**
   * Drops every attachment, removing their lights, batches and visibility
   * updates from this child.
   *
   * @implemented
   * @carbon
   */
  ClearAttachments()
  {
    this.attachments.Clear();
  }

  /**
   * Carbon EveChildMesh::RegisterWithQuadRenderer (EveChildMesh.cpp:1439-1445): every attachment registers its quads.
   *
   * @implemented
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   * @returns {void}
   * @carbon
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    const attachments = this.attachments;
    for (let i = 0; i < attachments.length; i++)
    {
      const attachment = attachments[i];
      attachment.RegisterWithQuadRenderer(quadRenderer);
    }
  }

  /**
   * Carbon EveChildMesh::AddQuadsToQuadRenderer (EveChildMesh.cpp:1807-1819): while the mesh is visible, every
   * attachment submits its quads in world space at the mesh's activation, posed by the mesh's bones. The booster gain
   * is 0: the parent holds it, and Carbon does not fetch it.
   *
   * @implemented
   * @param {TriFrustum} _frustum Unused, as in Carbon.
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   * @returns {void}
   * @carbon
   */
  AddQuadsToQuadRenderer(_frustum, quadRenderer)
  {
    if (!this.attachments.length || !this._isVisible || !this.display)
    {
      return;
    }

    // The palette's record is refilled by the next call, so its two values are read once.
    const boneTransforms = this.GetBoneTransforms(), bones = boneTransforms.bones, boneCount = boneTransforms.boneCount;

    for (let i = 0; i < this.attachments.length; i++)
    {
      this.attachments[i].AddToQuadRenderer(quadRenderer, this.worldTransform, this._activationStrength, 0, bones, boneCount);
    }
  }

  /**
   * Appends a light, submitted to the light manager from the child's world
   * transform while the child displays.
   *
   * @param {Tr2Light} light The light to append.
   * @implemented
   * @carbon
   */
  AddLight(light)
  {
    this.lights.Append(light);
  }

  /**
   * Drops every light, which also stops the child registering as a LightOwner on
   * the next component registration.
   *
   * @implemented
   * @carbon
   */
  ClearLights()
  {
    this.lights.Clear();
  }

  /**
   * Returns true unconditionally - a child mesh reports itself as always on.
   *
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  IsAlwaysOn()
  {
    return true;
  }

  /**
   * Forwards a shader option to the mesh, every overlay effect, every decal and every attachment
   * (EveChildMesh.cpp:1281-1303).
   *
   * @param {string} name Shader option name.
   * @param {string} value Shader option value.
   * @implemented
   * @carbon
   */
  SetShaderOption(name, value)
  {
    if (this.mesh !== null) this.mesh.SetShaderOption(name, value);
    const overlayEffects = this.overlayEffects;
    for (let i = 0; i < overlayEffects.length; i++)
    {
      const overlayEffect = overlayEffects[i];
      overlayEffect.SetShaderOption(name, value);
    }
    const decals = this.decals;
    for (let i = 0; i < decals.length; i++)
    {
      const decal = decals[i];
      decal.SetShaderOption(name, value);
    }
    const attachments = this.attachments;
    for (let i = 0; i < attachments.length; i++)
    {
      const attachment = attachments[i];
      attachment.SetShaderOption(name, value);
    }
  }

  /**
   * A copy of the mesh's morph target names in index order, or an empty array when the
   * mesh exposes none; the indices line up with the records GetMorphTargets
   * returns.
   * Carbon: EveChildMesh::GetMorphTargetNames (trinity/trinity/Eve/SpaceObject/Children/EveChildMesh.cpp:1876-1884).
   *
   * @returns {Array<string>} A copy of the mesh's morph target names, or an empty array without a mesh or names.
   * @implemented
   */
  GetMorphTargetNames()
  {
    if (this.mesh === null || !this.mesh.GetMorphTargetNames())
    {
      return [];
    }

    return this.mesh.GetMorphTargetNames().slice();
  }

  /**
   * Writes a named morph weight on the mesh; it only reaches the render path
   * after the next UpdateMorphAnimationBuffer pass re-sorts the indexed buffer.
   *
   * @param {string} name The morph target name.
   * @param {number} weight The weight written on the mesh.
   * @implemented
   */
  SetMorphTargetWeight(name, weight)
  {
    if (this.mesh !== null) this.mesh.SetMorphTargetWeight(name, weight);
  }

  /**
   * Reads a named morph weight straight from the mesh (0 when it has no such
   * target), bypassing any animation-driven value the morph buffer may have
   * applied.
   *
   * @param {string} name The morph target name.
   * @returns {number} The mesh's weight for the target, or 0 without a mesh.
   * @implemented
   */
  GetMorphTargetWeight(name)
  {
    return this.mesh !== null ? this.mesh.GetMorphTargetWeight(name) : 0;
  }

  /**
   * Rebuilds the source-backed indexed morph buffer from manual and animation
   * weights. Runs from UpdateAsyncronous.
   *
   * An animation value with the exact morph-target name overrides the mesh
   * weight. Weights below 0.001 are inactive. The buffer is ordered runtime
   * records, then baked records, then inactive ones, and the offsets record
   * each active partition's start and count.
   *
   * Carbon keeps its buffer, resizing it only when the count changes, and partitions it in place
   * (EveChildMesh.cpp:1520-1580). The port keeps its records and its buffer the same way; its partition is stable.
   *
   * @returns {number} The number of active records (runtime-evaluated and baked), or 0 when nothing was built.
   * @adapted returns the active count where Carbon returns void; the partition keeps index order within each part
   * @carbon
   */
  UpdateMorphAnimationBuffer()
  {
    const offsets = this._morphAnimationOffsets;
    offsets.runtimeEvaluatedOffset = 0;
    offsets.runtimeEvaluatedCount = 0;
    offsets.bakedOffset = 0;
    offsets.bakedCount = 0;
    offsets.allCount = 0;

    const names = this.mesh !== null ? this.mesh.GetMorphTargetNames() : null;
    if (names === null) return 0;

    const count = names.length, records = this._morphRecords, buffer = this._morphAnimationBuffer;
    for (let index = records.length; index < count; index++) records.push({ index, weight: 0, baked: false });
    if (buffer.length !== count) buffer.length = count;

    // Fix (EveChildMesh.cpp:1534; Carbon known defect CE-476): Carbon copies the mesh's morph map on every update
    // (`auto` of the const reference Tr2Mesh::GetMorphAnimations returns); the port reads the map in place.
    // Carbon writes each mesh entry at its stored index; the port looks the entries up by name, so a duplicated name
    // writes its last slot only, as Carbon's map holds it.
    const manual = this.mesh.GetMorphAnimations();
    for (let index = 0; index < count; index++)
    {
      const entry = manual.get(names[index]);
      if (entry !== undefined) records[entry.index].weight = entry.weight;
      records[index].baked = this.mesh.IsBakedMorph(index);
    }

    if (this.animationUpdater !== null && this.animationUpdater.IsInitialized())
    {
      const animated = this.animationUpdater.GetMorphAnimations();
      for (let index = 0; index < count; index++)
      {
        const weight = animated.get(names[index]);
        if (weight !== undefined) records[index].weight = weight;
      }
    }

    // Runtime-evaluated records first, then baked ones, then inactive ones, each in index order.
    let at = 0;
    for (let index = 0; index < count; index++)
    {
      if (records[index].weight >= 0.001 && !records[index].baked) buffer[at++] = records[index];
    }
    const runtimeCount = at;
    for (let index = 0; index < count; index++)
    {
      if (records[index].weight >= 0.001 && records[index].baked) buffer[at++] = records[index];
    }
    const bakedCount = at - runtimeCount;
    for (let index = 0; index < count; index++)
    {
      if (records[index].weight < 0.001) buffer[at++] = records[index];
    }

    offsets.runtimeEvaluatedCount = runtimeCount;
    offsets.bakedOffset = runtimeCount;
    offsets.bakedCount = bakedCount;
    offsets.allCount = runtimeCount + bakedCount;
    return offsets.allCount;
  }

  /**
   * Returns detached active indexed morph records for the native filter.
   * Carbon: EveChildMesh::GetMorphTargets (trinity/trinity/Eve/SpaceObject/Children/EveChildMesh.cpp:1492-1518).
   *
   * @param {number} filter A MorphTargetAnimationFilter value (EveChildMesh.h:51-56): 0 RUNTIME_EVALUATED, 1 BAKED, 2 ALL.
   * @returns {Array<{index: number, weight: number}>} Copies of the active morph records the filter selects.
   * @adapted no raw pointers: the (pointer, count) pair is an array of copied records.
   * @carbon
   */
  GetMorphTargets(filter)
  {
    let offset = 0;
    let count = 0;

    switch (filter)
    {
      case 2:
        count = this._morphAnimationOffsets.allCount;
        break;
      case 0:
        offset = this._isMorphsBaked
          ? this._morphAnimationOffsets.runtimeEvaluatedOffset
          : 0;
        count = this._isMorphsBaked
          ? this._morphAnimationOffsets.runtimeEvaluatedCount
          : this._morphAnimationOffsets.allCount;
        break;
      case 1:
        offset = this._morphAnimationOffsets.bakedOffset;
        count = this._morphAnimationOffsets.bakedCount;
        break;
    }

    return this._morphAnimationBuffer.slice(offset, offset + count)
      .map(value => ({ index: value.index, weight: value.weight }));
  }

  /**
   * Carbon GetSofSourceLocator (EveChildMesh.cpp:1936-1971): the SOF locator
   * a picked area came from, read from the object metadata EveSOF stamps
   * (EveSOF.cpp:4008-4015, 4146-4152). Null unless the metadata holds both
   * SofParentHullName and SofLocatorSetName. An instanced mesh's locator
   * index is the area id; any other takes SofLocatorIndex, parsed as
   * strtoul does, or 0 when absent.
   *
   * EveSOF stamps that metadata in editor mode only, as Carbon's does; other
   * children return null.
   *
   * @adapted Carbon's Python tuple (or None) is an array (or null), as
   *   EveChildInstancedMeshes.GetSofSourceLocator returns.
   * @param {number} areaId The picked area.
   * @returns {Array|null} [hullName, locatorSetName, locatorIndex], or null.
   */
  GetSofSourceLocator(areaId)
  {
    const metadata = BeObjectMetadata.GetMetadata(this);
    if (!metadata) return null;

    if (!Object.hasOwn(metadata, "SofParentHullName")) return null;
    if (!Object.hasOwn(metadata, "SofLocatorSetName")) return null;

    let locatorIndex = 0;
    // Carbon's cached m_instancedMesh = BlueCastPtr( m_mesh ), a silent QueryThisInterface (cpp:197, 1197).
    if (this.mesh ? BeClasses.QueryThisInterface(this.mesh, Tr2InstancedMesh, this.mesh.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null)
    {
      locatorIndex = areaId >>> 0;
    }
    else if (Object.hasOwn(metadata, "SofLocatorIndex"))
    {
      locatorIndex = EveChildMesh._strtoul(metadata.SofLocatorIndex);
    }

    return [metadata.SofParentHullName, metadata.SofLocatorSetName, locatorIndex];
  }

  /**
   * `(uint32_t)strtoul( text, nullptr, 10 )` (cpp:1961): leading whitespace
   * and sign, then decimal digits; 0 when none parse, a negative value wraps,
   * and an out-of-range value saturates at ULONG_MAX, which is 32 bits on
   * Carbon's MSVC targets.
   * @param {string} text The text.
   * @returns {number} The uint32 value.
   */
  static _strtoul(text)
  {
    const value = parseInt(text, 10);
    if (Number.isNaN(value)) return 0;
    if (Math.abs(value) > 0xFFFFFFFF) return 0xFFFFFFFF;
    return value >>> 0;
  }

  /**
   * Sync-side frame update (Carbon EveChildMesh::UpdateSyncronous,
   * cpp:1122-1178): the damage and overlay updates, then the animation -
   * re-bind the updater when the mesh's geometry changed, and step it when
   * `updateAnimation` is on - then the audio geometry.
   *
   * @param {EveUpdateContext} updateContext Scene-wide update context; supplies the time and frame delta.
   * @param {EveChildUpdateParams} params The owner and parent update parameters; the parent says whether the
   *   child may occlude audio.
   * @adapted the step uses the
   *   frame delta where Carbon's PrePhysicsAnimation reads Tr2Renderer's
   *   animation clock; Tr2AnimationMeshBinding (an updater without a mesh
   *   binding) is unported, so GetBoneTransforms falls back to the rest pose
   *   there.
   * @carbon
   */
  UpdateSyncronous(updateContext, params)
  {
    if (this.damageOverlay) this.damageOverlay.UpdateSyncronous(updateContext);

    if (this.overlayEffects.length)
    {
      const time = updateContext.GetTime();
      if (EveLODHelper.ShouldUpdate(this._overlayUpdateLod, CcpTime.timeAsDouble(time - this._lastOverlayUpdateTime)))
      {
        // overlay effect curves need to be updated on the game thread because they may have references
        // to attributes that are not thread safe, particularly the parent's clipSphereFactor
        this._lastOverlayUpdateTime = time;
        const overlayEffects = this.overlayEffects;
        for (let i = 0; i < overlayEffects.length; i++)
        {
          const overlay = overlayEffects[i];
          overlay.Update(time, time);
        }
      }
    }

    const updater = this.animationUpdater;
    if (updater)
    {
      if (this.mesh && !updater.resPath_ && this.mesh.GetGeometryResource() !== updater.GetSharedGeometryRes())
      {
        this.InitializeAnimation();
      }
      if (this.updateAnimation) updater.Update(updateContext.GetDeltaT());
    }

    this._UpdateAudioGeometry(!params.spaceObjectParent || params.spaceObjectParent.IsAudioOccluder());
  }

  /**
   * Carbon EveChildMesh::UpdateAudioGeometry (cpp:1237-1250): with audio
   * geometry allowed, the "eveIsAudioOcclusionGeometryEnabled" setting on and
   * a mesh, keeps the mesh's audio geometry registered with carbon-audio at
   * the child's world transform, creating the geometry object on first use;
   * otherwise the registration is released.
   *
   * @implemented
   * @param {boolean} allowAudioGeometry Whether the parent lets this child occlude audio.
   * @returns {void}
   * @carbon
   */
  _UpdateAudioGeometry(allowAudioGeometry)
  {
    if (!allowAudioGeometry || !TriGeometryRes.eveIsAudioOcclusionGeometryEnabled || !this.mesh)
    {
      this._audioOccluder.Release();
      return;
    }

    if (!this._audioGeometry)
    {
      this._audioGeometry = EveAudioOccluder.createAudioGeometry();
    }
    this._audioOccluder.Update(this._audioGeometry, this.mesh.GetGeometryResource(), this.mesh.GetMeshIndex(), this.worldTransform);
  }

  /**
   * Carbon EveChildMesh::UnregisterAudioGeometry (cpp:1252-1255): removes the
   * mesh's audio geometry from carbon-audio.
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
   * Carbon EveChildMesh::ReleaseBvhVisualization (cpp:1327-1334): closes the ray session the "BVH" debug option
   * opened and lets the geometry go.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  _ReleaseBvhVisualization()
  {
    if (this._bvhVisualizationGeometry !== null)
    {
      this._bvhVisualizationGeometry.ResetRayCaster();
      this._bvhVisualizationGeometry = null;
    }
  }

  /**
   * Per-frame async update (Carbon EveChildMesh::UpdateAsyncronous,
   * cpp:974-1120): rebuild the world transform from the parent, fold the
   * transform modifiers over it, store the activation strength, refresh the
   * attachment lights, the morph buffer, and the world bounds. The bone ring
   * cursor advances first (cpp:976).
   *
   * @adapted the morph ring advance (cpp:977), the screen-size normalisation
   *   (cpp:1056-1060) and the skinned GetBounds overload are not modelled.
   * @param {Object} updateContext - frame context (EveUpdateContext)
   * @param {EveChildUpdateParams} params - localToWorldTransform + boneCount/bones
   * @returns {Float32Array} worldTransform
   * @carbon
   */
  UpdateAsyncronous(updateContext, params)
  {
    this._boneOffsets.AdvanceFrame();

    // Carbon captures the OUTGOING transform before rebuilding (cpp:983-985).
    mat4.copy(this._lastWorldTransform, this.worldTransform);

    this.UpdateTransform(params.localToWorldTransform);

    applyTransformModifiers(this, params.boneCount, params.bones);

    // cpp:990. Carbon IsMirrored (Utilities/MatrixUtils.cpp:28-31): Determinant( m ) < 0; a transpose keeps it.
    this._reverseWinding = mat4.determinant(this.worldTransform) < 0;

    this._audioOccluder.SetTransform(this.worldTransform);

    // Carbon cpp:995-1025: inherit the hull's per-object values, rebase the clip
    // data by this child's translation, then stamp our own transforms.
    const parent = params.spaceObjectParent;
    inheritParentPerObjectData(this._perObjectData, parent, this.translation);
    // Carbon cpp:999: the decals' parent data comes from the space object
    // parent, then is made relevant to this child below.
    if (parent) parent.GetParentData(this._parentData);
    // Carbon cpp:1001-1007: only a parent that casts to EveSpaceObject2 lends its overlay effects;
    // Carbon's BlueCastPtr<EveSpaceObject2>, a silent QueryThisInterface (cpp:1003).
    this._parentOverlayEffects = null;
    if (parent && this.inheritOverlayEffects)
    {
      const spaceObject = BeClasses.QueryThisInterface(parent, EveSpaceObject2, parent.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
      if (spaceObject) this._parentOverlayEffects = spaceObject.GetOverlayEffects();
    }
    if (parent && !this.inheritOverlayEffects)
    {
      // Carbon cpp:1012 clears only w; the inherited xyz was already rebased above (cpp:1023-1025).
      const vs = this._perObjectData.vs.GetData(), ps = this._perObjectData.ps.GetData();
      vs[VS_CLIP_DATA + 3] = 0;
      ps[PS_CLIP_RADIUS_SQ] = 0;
      ps[PS_CLIP_RADIUS2_SQ] = 0;
      ps[PS_CLIP_SPHERE_FACTOR] = 0;
      ps[PS_CLIP_SPHERE_FACTOR2] = 0;
      this._perObjectData.vs.Invalidate();
      this._perObjectData.ps.Invalidate();
      // cpp:1017-1020: the decals lose the inherited clip sphere too.
      this._parentData.clipRadiusSq = 0;
      this._parentData.clipRadius2Sq = 0;
      this._parentData.clipFactor = 0;
      this._parentData.clipFactor2 = 0;
    }
    // cpp:1027-1028: the decals are placed by this child's world transform.
    if (parent) mat4.copy(this._parentData.transform, this.worldTransform);
    stampChildTransforms(this._perObjectData, this.worldTransform, this._lastWorldTransform);

    this._activationStrength = params.activationStrength;
    if (this.damageOverlay)
    {
      const flicker = this.damageOverlay.GetActivationStrength(updateContext);
      this._activationStrength *= flicker;
      const ps = this._perObjectData.ps.GetData();
      ps[PS_SHIP_DATA + 1] = parent ? ps[PS_SHIP_DATA + 1] * flicker : flicker;
      ps[PS_IMPACT_DATA_OFFSET] = this.damageOverlay.GetDataTextureOffset();
      this._perObjectData.ps.Invalidate();
    }

    // Carbon EveChildMesh.cpp:1062-1070: the attachments refresh their lights
    // from the updated world transform and the mesh's bone palette, so a light
    // on a bone follows it. The palette is fetched only when there are attachments.
    if (this.attachments.length)
    {
      const boneList = this.GetBoneTransforms();
      const bones = boneList.bones, boneCount = boneList.boneCount;

      const attachments = this.attachments;
      for (let i = 0; i < attachments.length; i++)
      {
        const attachment = attachments[i];
        if (!attachment) continue;
        attachment.UpdateLights(this.worldTransform, bones, boneCount, this._activationStrength, 0);
      }
    }

    this.UpdateMorphAnimationBuffer();

    // Carbon (cpp:1074-1097): world AABB from the mesh bounds, world sphere
    // enclosing it. The skinned GetBounds overload (animation transforms +
    // morph targets, cpp:1077-1082) is not ported yet; the maintained
    // Tr2MeshBase GetBounds supplies the static/material bounds meanwhile.
    this._worldBoundsValid = false;
    const bounds = this.mesh ? this.mesh.GetBounds(null, null, 0, null, 0, MESH_BOUNDS_SCRATCH) : null;

    if (bounds !== null)
    {
      this._worldBoundsMin[0] = this._worldBoundsMin[1] = this._worldBoundsMin[2] = Infinity;
      this._worldBoundsMax[0] = this._worldBoundsMax[1] = this._worldBoundsMax[2] = -Infinity;
      for (let index = 0; index < 8; index++)
      {
        vec3.set(
          BOX_CORNER_SCRATCH,
          index & 1 ? bounds.max[0] : bounds.min[0],
          index & 2 ? bounds.max[1] : bounds.min[1],
          index & 4 ? bounds.max[2] : bounds.min[2]
        );
        vec3.transformMat4(BOX_CORNER_SCRATCH, BOX_CORNER_SCRATCH, this.worldTransform);
        vec3.min(this._worldBoundsMin, this._worldBoundsMin, BOX_CORNER_SCRATCH);
        vec3.max(this._worldBoundsMax, this._worldBoundsMax, BOX_CORNER_SCRATCH);
      }
      this._worldBoundsValid = true;
      sph3.fromBounds(this._worldBoundingSphere, this._worldBoundsMin, this._worldBoundsMax);
    }
    else
    {
      sph3.set(this._worldBoundingSphere, 0, 0, 0, 0);
    }

    if (this.damageOverlay)
    {
      const info = EveDamageOverlayOwnerInfo.Reset(this._damageOverlayOwnerInfo);
      if (bounds)
      {
        const cx = (bounds.min[0] + bounds.max[0]) * 0.5;
        const cy = (bounds.min[1] + bounds.max[1]) * 0.5;
        const cz = (bounds.min[2] + bounds.max[2]) * 0.5;
        const dx = bounds.max[0] - cx, dy = bounds.max[1] - cy, dz = bounds.max[2] - cz;
        vec4.set(info.boundingSphere, cx, cy, cz, Math.sqrt(dx * dx + dy * dy + dz * dz));
      }
      info.estimatedPixelDiameter = Math.max(this.currentScreenSize, 0);
      info.isInFrustum = this._isVisible;
      info.getDamageLocatorPositionOS = this._getDamageLocatorPositionOS;
      this.damageOverlay.UpdateAsyncronous(updateContext, info, 0, false);
    }

    this._hasUpdated = true;
    return this.worldTransform;
  }

  /**
   * Frame visibility + LOD state (Carbon EveChildMesh::UpdateVisibility,
   * cpp:360-458): screen size via the frustum, invLodFactor scaling, the
   * minScreenSize/lowestLodVisible gates, the per-instance visibility gate,
   * and the attachment/decal visibility fan-out. Carbon recomputes the local
   * mesh bounds here (cpp:377-389) but consumes only the world sphere/box
   * computed in UpdateAsyncronous, so the dead recompute is skipped. The
   * raytracing branch (cpp:445-457) is not ported yet and omitted.
   * @param {EveUpdateContext} updateContext - frame context
   * @param {Float32Array} _parentTransform
   * @param {Number} parentLod - parent Tr2Lod level
   * @returns {Boolean} isVisible
   */
  /**
   * The updater this mesh animates with (ITr2GrannyAnimationOwner, Carbon
   * EveChildMesh.cpp:1412-1415). A placement container whose animation owner
   * is this mesh uploads this updater's palette.
   *
   * @implemented
   * @returns {Tr2GrannyAnimation|null} The updater.
   * @carbon
   */
  GetAnimationController()
  {
    return this.animationUpdater;
  }

  /**
   * Takes the updater this mesh animates with and initializes the animation (Carbon EveChildMesh.cpp:1417-1421).
   *
   * @implemented
   * @param {Tr2GrannyAnimation} animation The updater.
   * @carbon
   */
  SetAnimationController(animation)
  {
    this.animationUpdater = animation;
    this.InitializeAnimation();
  }

  /**
   * The mesh's bone palette, as a borrowed Float4x3 buffer and its bone count.
   *
   * Carbon `EveChildMesh::GetBoneTransforms` (cpp:1447-1469). Carbon branches:
   * the updater's own palette when it has a mesh binding, otherwise a separate
   * `Tr2AnimationMeshBinding` palette. Only the first branch exists here -
   * `Tr2AnimationMeshBinding` is unported - so a mesh relying on the second
   * gets no bones rather than the wrong ones.
   *
   * Carbon also assigns `accumulatedTransforms` and never reads it; that dead
   * local is not reproduced.
   *
   * @returns {{bones: Float32Array|null, boneCount: number}} The bone palette and its bone count.
   * @adapted Tr2AnimationMeshBinding remains unported; Carbon's identity rest-pose fallback is used when neither live palette source is available.
   * @carbon
   */
  GetBoneTransforms()
  {
    const updater = this.animationUpdater;

    if (!updater || !updater.IsInitialized())
    {
      return this.GetRestPoseBoneTransforms();
    }

    // cpp:1458-1462 - the updater's own palette when it binds to the mesh.
    if (updater.HasMeshBinding())
    {
      return getBoneList(updater);
    }

    // A maintained Tr2AnimationMeshBinding would be consulted here. Until that
    // source exists, Carbon's final identity rest-pose path is the safe result.
    return this.GetRestPoseBoneTransforms();
  }

  /**
   * Builds Carbon's identity Float4x3 rest-pose palette. Geometry with no bone
   * bindings still receives one identity because skinned shaders read bone 0.
   *
   * @returns {{bones: Float32Array|null, boneCount: number}} The identity palette and its bone count, in one record
   *   refilled each call; null bones without geometry.
   * @implemented
   * @carbon
   */
  GetRestPoseBoneTransforms()
  {
    const geometry = this.mesh ? this.mesh.GetGeometryResource() : null;
    if (!geometry)
    {
      return NO_BONE_TRANSFORMS;
    }

    const meshIndex = Number(this.mesh.GetMeshIndex()) >>> 0;
    const mesh = geometry.GetMeshData(meshIndex);
    const boneCount = Math.max(mesh ? mesh.jointBindings.length : 0, 1);

    if (!this._restPoseBoneTransforms || this._restPoseBoneTransforms.length !== boneCount * 12)
    {
      const identity = Float4x3.fromMat4(mat4.create(), new Float32Array(12));
      this._restPoseBoneTransforms = new Float32Array(boneCount * 12);
      for (let index = 0; index < boneCount; index++)
      {
        this._restPoseBoneTransforms.set(identity, index * 12);
      }
    }

    REST_POSE_BONE_TRANSFORMS.bones = this._restPoseBoneTransforms;
    REST_POSE_BONE_TRANSFORMS.boneCount = boneCount;
    return REST_POSE_BONE_TRANSFORMS;
  }

  /**
   * Resolves this child's visibility for the frame from its world bounding
   * sphere, the parent LOD, and the authored screen-size thresholds, recording
   * the mesh and per-instance screen sizes the batch path then draws at.
   *
   * @param {EveUpdateContext} updateContext Scene-wide update context; supplies the frustum and LOD thresholds.
   * @param {mat4|null} [_parentTransform] Parent-to-world transform; unused.
   * @param {number} [parentLod] LOD of the owner space object.
   * @returns {boolean} Whether the child is visible.
   * @adapted fixes CE-17 (sizes scaled before the texture-size report); the raytracing refresh is not ported yet.
   * @carbon
   */
  UpdateVisibility(updateContext, _parentTransform = null, parentLod = Tr2Lod.TR2_LOD_HIGH)
  {
    this._isVisible = false;
    this.currentScreenSize = -1;
    this._instancesVisible = false;
    this.currentInstanceScreenSize = -1;
    this._overlayUpdateLod = parentLod;

    if (!this._hasUpdated)
    {
      return false;
    }

    const frustum = updateContext.GetFrustum();
    const invLodFactor = updateContext.GetInvLodFactor();

    if (this.mesh)
    {
      // Fix (EveChildMesh.cpp:390-413; Carbon known defect CE-17): Carbon passes the screen size to
      // UseWithScreenSize before scaling it by the LOD factor, where the hull scales first
      // (EveSpaceObject2.cpp:1714-1719), so under a LOD factor other than 1 a child streams its textures at a
      // different size from its hull. Both sizes are scaled before the texture-size report here.
      this.currentScreenSize = frustum.GetPixelSizeAccross(this._worldBoundingSphere) * invLodFactor;

      // Carbon's cached m_instancedMesh = BlueCastPtr( m_mesh ), a silent QueryThisInterface (cpp:197, 1197).
      const instanced = BeClasses.QueryThisInterface(this.mesh, Tr2InstancedMesh, this.mesh.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) !== null;
      let instanceBounds = null;

      if (instanced)
      {
        // Carbon: TransformCoord(frustum.m_viewPos, Inverse(m_worldTransform))
        // - a single-matrix point transform (no composition; TransformCoord
        // maps to vec3.transformMat4 unchanged per the math conventions).
        if (!mat4.invert(INVERSE_WORLD_SCRATCH, this.worldTransform))
        {
          mat4.identity(INVERSE_WORLD_SCRATCH);
        }
        const viewPos = frustum.viewPos;
        vec3.transformMat4(LOCAL_VIEW_SCRATCH, viewPos, INVERSE_WORLD_SCRATCH);
        instanceBounds = this.mesh.GetInstanceBoundsClosestToPoint(LOCAL_VIEW_SCRATCH, INSTANCE_SPHERE_SCRATCH);
      }

      if (instanceBounds)
      {
        // Carbon: instanceBounds.Transform(m_worldTransform) - single-matrix
        // sphere transform, ported via sph3.transformMat4.
        sph3.transformMat4(INSTANCE_SPHERE_SCRATCH, INSTANCE_SPHERE_SCRATCH, this.worldTransform);
        this.currentInstanceScreenSize = frustum.GetPixelSizeAccross(INSTANCE_SPHERE_SCRATCH) * invLodFactor;
        this.mesh.UseWithScreenSize(this.currentInstanceScreenSize, INSTANCE_SPHERE_SCRATCH[3]);
      }
      else
      {
        // Carbon uses std::numeric_limits<float>::max(); Infinity keeps the
        // instance gate permanently open the same way.
        this.currentInstanceScreenSize = Infinity;
        this.mesh.UseWithScreenSize(this.currentScreenSize, this._worldBoundingSphere[3]);
      }

      const boxVisible = this._worldBoundsValid &&
        frustum.IsBoxVisible__BoundsMinMax(this._worldBoundsMin, this._worldBoundsMax);

      if (boxVisible)
      {
        this._isVisible = parentLod >= this.lowestLodVisible && this.currentScreenSize >= this.minScreenSize;
        this._instancesVisible = this._isVisible &&
          this.currentInstanceScreenSize >= EveChildMesh._instanceScreenSizeThreshold;
      }
    }

    // Carbon (cpp:422-430): attachments refresh visibility, fed the bone palette so a bone-parented attachment is
    // placed by its bone; the palette is fetched only when there are attachments.
    const attachments = this.attachments;
    if (attachments.length !== 0)
    {
      const palette = this.GetBoneTransforms();
      for (let i = 0; i < attachments.length; i++)
      {
        attachments[i].UpdateVisibility(updateContext, this.worldTransform, palette.bones, palette.boneCount);
      }
    }

    if (this._isVisible)
    {
      // Carbon EveChildMesh.cpp:432-443: an initialized animation updater gives
      // each decal the mesh's bone palette before the decal's own visibility, so
      // a decal follows the bone it is parented to. Carbon passes &m_parentData
      // (cpp:442), refreshed in UpdateAsyncronous.
      // Carbon fetches the palette for each decal (cpp:438); it is the same palette, so it is fetched once.
      const updater = this.animationUpdater;
      const decals = this.decals;
      const palette = decals.length !== 0 && updater && updater.IsInitialized() ? this.GetBoneTransforms() : null;
      for (let i = 0; i < decals.length; i++)
      {
        const decal = decals[i];
        if (palette !== null) decal.SetBoneMatrix(palette.bones, palette.boneCount);
        decal.UpdateVisibility(updateContext, this._parentData);
      }
    }

    return this._isVisible;
  }

  /**
   * Collects this child (and its decals) as renderables (Carbon
   * EveChildMesh::GetRenderables, cpp:566-611): instanced meshes contribute
   * only while the per-instance gate passed; decals ride along through their
   * renderable collectors (mesh cache is not ported yet, passed null
   * as in EveSpaceObject2.GetRenderables).
   *
   * @param {Array} out Receives this child and its decals' renderables while visible.
   * @returns {Array} The same out array.
   * @adapted The decal mesh cache is not ported yet (null placeholder); collection structure is ported.
   * @carbon
   */
  GetRenderables(out)
  {
    if (!this._isVisible)
    {
      return out;
    }

    // Carbon's cached m_instancedMesh = BlueCastPtr( m_mesh ), a silent QueryThisInterface (cpp:197, 1197).
    const instanced = (this.mesh ? BeClasses.QueryThisInterface(this.mesh, Tr2InstancedMesh, this.mesh.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null) !== null;

    if (instanced)
    {
      if (this._instancesVisible)
      {
        out.push(this);
        if (this.decals.length && this.mesh.GetGeometryResource())
        {
          const decals = this.decals;
          for (let i = 0; i < decals.length; i++)
          {
            const decal = decals[i];
            decal.GetInstancedRenderables(out, null, this.mesh, this.currentInstanceScreenSize);
          }
        }
      }
    }
    else
    {
      out.push(this);
      const geometryResource = this.mesh.GetGeometryResource();
      if (this.decals.length && geometryResource)
      {
        const decals = this.decals;
        for (let i = 0; i < decals.length; i++)
        {
          const decal = decals[i];
          decal.GetRenderables(out, null, geometryResource, this.currentScreenSize);
        }
      }
    }

    return out;
  }

  /**
   * Carbon EveChildMesh::GetBoundingSphere (cpp:613-622): the realized world
   * sphere, valid only after an update produced bounds (radius > 0).
   *
   * @param {vec4} out Receives the world centre in xyz and radius in w.
   * @param {number} [_query] The bounding-sphere query type; unused.
   * @returns {boolean} True when the sphere has a positive radius.
   * @implemented
   * @carbon
   */
  GetBoundingSphere(out, _query = 0)
  {
    if (this._worldBoundingSphere[3] > 0)
    {
      vec4.copy(out, this._worldBoundingSphere);
      return true;
    }
    return false;
  }

  /**
   * Carbon EveChildMesh::HasTransparentBatches (cpp:624-654).
   *
   * @returns {boolean} True when displayed and the mesh or an overlay has a transparent area.
   * @implemented
   * @carbon
   */
  HasTransparentBatches()
  {
    if (this.display && this.mesh)
    {
      if (this.mesh.GetAreas(TriBatchType.TRIBATCHTYPE_TRANSPARENT).length > 0) return true;
      const overlayEffects = this.overlayEffects;
      for (let i = 0; i < overlayEffects.length; i++)
      {
        const overlay = overlayEffects[i];
        if (overlay.HasTransparentArea()) return true;
      }
      const parentOverlays = this._parentOverlayEffects;
      if (parentOverlays !== null)
      {
        for (let i = 0; i < parentOverlays.length; i++)
        {
          const overlay = parentOverlays[i];
          if (overlay.HasTransparentArea()) return true;
        }
      }
    }
    return false;
  }

  /**
   * Carbon EveChildMesh::IsVisible (cpp:656-667): sphere-in-frustum plus the
   * estimated pixel size against the context visibility threshold.
   *
   * @param {EveUpdateContext} updateContext Scene-wide update context; supplies the frustum and visibility threshold.
   * @returns {boolean} True when the world sphere is in the frustum and at least the visibility threshold in size.
   * @implemented
   * @carbon
   */
  IsVisible(updateContext)
  {
    if (this._worldBoundingSphere[3] > 0)
    {
      const frustum = updateContext.GetFrustum();
      if (frustum.IsSphereVisible(this._worldBoundingSphere))
      {
        const size = frustum.GetPixelSizeAccrossEst(this._worldBoundingSphere);
        const threshold = updateContext.GetVisibilityThreshold();
        return size >= threshold;
      }
    }
    return false;
  }

  /**
   * Carbon EveChildMesh::GetBatches (cpp:669-688): the mesh delegates per
   * batch type and activated attachments recurse, at
   * min(currentInstanceScreenSize, currentScreenSize) and with the winding
   * reversed when the world transform mirrors. Returns whether any batch was
   * committed (JS addition; Carbon returns void).
   *
   * @param {object} batches The batch accumulator that receives the batches.
   * @param {number} batchType The TriBatchType being collected.
   * @param {object} perObjectData Per-object data set on every batch.
   * @param {number} [reason] The Tr2RenderReason.
   * @returns {boolean} Whether any batch was committed.
   * @implemented
   * @carbon
   */
  GetBatches(batches, batchType, perObjectData, reason = Tr2RenderReason.TR2RENDERREASON_NORMAL)
  {
    if (!this.display)
    {
      return false;
    }

    let committed = false;

    if (this.mesh)
    {
      committed = this.mesh.GetBatches(
        batches,
        this.mesh.GetAreas(batchType),
        perObjectData,
        Math.min(this.currentInstanceScreenSize, this.currentScreenSize),
        this._reverseWinding) === true;
    }

    if (this._activationStrength !== 0)
    {
      const attachments = this.attachments;
      for (let i = 0; i < attachments.length; i++)
      {
        const attachment = attachments[i];
        if (!attachment) continue;
        committed = attachment.GetBatches(batches, batchType, perObjectData, reason) === true || committed;
      }
    }

    committed = this.GetBatchesFromOverlayVector(batches, perObjectData, batchType) || committed;

    return committed;
  }

  /**
   * Carbon EveChildMesh::RebuildOverlayAreaBlocks (cpp:690-694): caches the mesh's two overlay block lists.
   *
   * @implemented
   * @carbon
   */
  RebuildOverlayAreaBlocks()
  {
    EveMeshOverlayEffect.collectOverlayAreaBlocks(this.mesh, this._overlayAreaBlocks);
    this._overlayAreaBlocksBuilt = true;
  }

  /**
   * Emits damage, child-owned, then inherited parent overlays over this mesh.
   *
   * @param {object} batches The batch accumulator that receives the overlay batches.
   * @param {object} perObjectData Per-object data set on every batch.
   * @param {number} batchType The TriBatchType being collected.
   * @returns {boolean} Whether any batch was committed.
   * @adapted
   * @carbon
   */
  GetBatchesFromOverlayVector(batches, perObjectData, batchType)
  {
    const damageEffect = this.damageOverlay
      ? this.damageOverlay.GetArmorDamageShader(batchType)
      : null;
    const parentOverlays = this._parentOverlayEffects;
    if (!this.mesh || (!damageEffect && !this.overlayEffects.length && (!parentOverlays || !parentOverlays.length))) return false;

    const geometry = this.mesh.GetGeometryResource();
    if (!geometry || !geometry.IsGood()) return false;

    if (!this._overlayAreaBlocksBuilt) this.RebuildOverlayAreaBlocks();

    const meshIndex = this.mesh.GetMeshIndex();
    const lod = geometry.GetMeshLod__ScreenSize(
      meshIndex, Math.min(this.currentInstanceScreenSize, this.currentScreenSize));
    let committed = false;

    if (damageEffect)
    {
      committed = EveMeshOverlayEffect.emitDamageOverlayBatches(
        batches, perObjectData, damageEffect, this._overlayAreaBlocks, geometry, meshIndex, lod, this._reverseWinding) || committed;
    }
    if (this.overlayEffects.length)
    {
      committed = EveMeshOverlayEffect.emitOverlayBatches(
        batches, perObjectData, batchType, this.overlayEffects,
        this._overlayAreaBlocks, geometry, meshIndex, lod, this._reverseWinding) || committed;
    }
    if (parentOverlays && parentOverlays.length)
    {
      committed = EveMeshOverlayEffect.emitOverlayBatches(
        batches, perObjectData, batchType, parentOverlays,
        this._overlayAreaBlocks, geometry, meshIndex, lod, this._reverseWinding) || committed;
    }
    return committed;
  }

  /**
   * Carbon EveChildMesh::GetShadowBatches (cpp:741-749): the OPAQUE areas
   * only, gated on display/mesh/hasUpdated, at the caller's shadow pixel size
   * rather than the child's own screen size. Returns whether any batch was
   * committed (JS addition; Carbon returns void).
   *
   * @param {object} batches The batch accumulator that receives the shadow batches.
   * @param {object} perObjectData Per-object data set on every batch.
   * @param {number} [shadowPixelSize] The pixel size the batches are drawn at.
   * @returns {boolean} Whether any batch was committed.
   * @implemented
   * @carbon
   */
  GetShadowBatches(batches, perObjectData, shadowPixelSize = Infinity)
  {
    if (this.display && this.mesh && this._hasUpdated)
    {
      return this.mesh.GetBatches(
        batches,
        this.mesh.GetAreas(TriBatchType.TRIBATCHTYPE_OPAQUE),
        perObjectData,
        shadowPixelSize,
        this._reverseWinding) === true;
    }
    return false;
  }

  /**
   * Carbon EveChildMesh::GetSortValue (cpp:855-860): view distance scaled by
   * sortValueScale plus sortValueOffset.
   *
   * @returns {number} View distance times sortValueScale plus sortValueOffset.
   * @implemented
   * @carbon
   */
  GetSortValue()
  {
    const viewPosition = Tr2Renderer.GetViewPosition();
    const x = viewPosition[0] - this.worldTransform[12];
    const y = viewPosition[1] - this.worldTransform[13];
    const z = viewPosition[2] - this.worldTransform[14];
    return Math.sqrt(x * x + y * y + z * z) * this.sortValueScale + this.sortValueOffset;
  }

  /**
   * Carbon EveChildMesh::GetShadowPerObjectData (cpp:862-865) forwards the
   * shadow pass to the same per-object record.
   *
   * @param {ITriRenderBatchAccumulator} accumulator The batch accumulator, passed to GetPerObjectData.
   * @returns {Tr2PerObjectDataStandard} The result of GetPerObjectData.
   * @implemented
   * @carbon
   */
  GetShadowPerObjectData(accumulator)
  {
    return this.GetPerObjectData(accumulator);
  }

  /**
   * Carbon EveChildMesh::PushRtGeometry (EveChildMesh.h:151).
   *
   * @notImplemented no ray-tracing manager: Tr2RaytracingManager is generated only
   * @param {object} rtManager The Tr2RaytracingManager.
   * @carbon
   */
  PushRtGeometry(rtManager)
  {
    throw new Error("EveChildMesh.PushRtGeometry is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon EveChildMesh::MarkRtDirty (EveChildMesh.h:152).
   *
   * @notImplemented no ray-tracing manager: Tr2RaytracingManager is generated only
   * @carbon
   */
  MarkRtDirty()
  {
    throw new Error("EveChildMesh.MarkRtDirty is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon EveChildMesh::IsShadowCastingDirty (EveChildMesh.h:153).
   *
   * @notImplemented no ray-tracing manager: Tr2RaytracingManager is generated only
   * @carbon
   */
  IsShadowCastingDirty()
  {
    throw new Error("EveChildMesh.IsShadowCastingDirty is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon EveChildMesh::GetPerObjectData (cpp:867-910): resets the morph
   * counters, uploads the bone palette to the BoneTransforms ring and stamps
   * [current offset, previous offset, bone count], then hands back this
   * child's two PERSISTENT buffers.
   *
   * The palette is GetBoneTransforms' - the updater's, or the identity rest
   * pose - and is uploaded even at rest, as Carbon does, because skinned
   * shaders read it regardless. Adapted: the morph ring is not ported, so its
   * offsets keep their defaults. The record over the persistent payloads is
   * leased from the accumulator, as Carbon's (cpp:902-908).
   *
   * @param {ITriRenderBatchAccumulator} accumulator The batch accumulator the record is leased from.
   * @returns {Tr2PerObjectDataStandard} A record over this child's vertex and pixel data.
   * @adapted not yet ported: the morph ring. Ours: a bone block carries the palette where the backend has them, and
   *   both bone offsets are then 0; Carbon's null return on a failed allocation is absent.
   * @carbon
   */
  GetPerObjectData(accumulator)
  {
    const uints = this._perObjectData.vs.GetUints();
    uints[VS_ACTIVE_MORPH_TARGETS_COUNT] = 0;
    // Carbon seeds the baked-morph offset with UINT32_MAX, not zero.
    uints[VS_BAKED_MORPH_TARGET_VERTEX_DATA_OFFSET] = 0xffffffff;

    // cpp:896-900: with no bones the upload records the head and copies nothing.
    const boneTransforms = this.GetBoneTransforms();
    const bones = boneTransforms.bones, boneCount = boneTransforms.boneCount;
    uints[VS_BONE_OFFSETS + 2] = boneCount;
    const ring = Tr2RingBuffer.GetInstance("Float4x3", 48, Tr2RenderContext_GetMainThreadRenderContext());
    this._boneOffsets.UploadTransforms(ring, bones, boneCount);
    // A bone block is per object, so both palettes read from its start.
    const blockCapacity = Tr2RenderContext_GetMainThreadRenderContext().GetCaps().BONE_BLOCK_CAPACITY;
    uints[VS_BONE_OFFSETS] = blockCapacity ? 0 : this._boneOffsets.GetCurrentFrameOffset();
    uints[VS_BONE_OFFSETS + 1] = blockCapacity ? 0 : this._boneOffsets.GetPreviousFrameOffset();
    this._perObjectData.vs.Invalidate();

    const data = accumulator.Allocate(Tr2PerObjectDataStandard);
    data.vs = this._perObjectData.vs;
    data.ps = this._perObjectData.ps;
    if (blockCapacity && boneCount) data.SetBoneBlock(bones, boneCount, blockCapacity, "EveChildMesh");
    return data;
  }

  /**
   * Carbon's IsCastingShadow( cameraFrustum, position, radius, renderReason )
   * (cpp:332-358): whether the world bounding sphere overlaps the query sphere.
   *
   * @implemented
   * @param {Object} cameraFrustum
   * @param {vec3} position
   * @param {number} radius
   * @param {number} renderReason
   * @returns {boolean}
   * @carbon
   */
  IsCastingShadow__PositionRadius(cameraFrustum, position, radius, renderReason)
  {
    if (!this.display || !this.castShadow || !this._hasUpdated)
    {
      return false;
    }
    if (renderReason === Tr2RenderReason.TR2RENDERREASON_REFLECTION &&
      !EntityComponents.shouldReflect(this.reflectionMode))
    {
      return false;
    }
    // Carbon (cpp:344-357): squared distance between the world sphere and
    // the query sphere against their combined radius.
    if (!this.GetBoundingSphere(SHADOW_SPHERE_SCRATCH))
    {
      return false;
    }
    const dx = SHADOW_SPHERE_SCRATCH[0] - position[0];
    const dy = SHADOW_SPHERE_SCRATCH[1] - position[1];
    const dz = SHADOW_SPHERE_SCRATCH[2] - position[2];
    const combined = radius + SHADOW_SPHERE_SCRATCH[3];
    return dx * dx + dy * dy + dz * dz - combined * combined < 0;
  }

  /**
   * Carbon's IsCastingShadow( cameraFrustum, shadowFrustum, renderReason,
   * sizeInShadow ) (cpp:289-330). Carbon's float& sizeInShadow out-param becomes
   * the trailing length-1 array.
   *
   * @adapted JavaScript has no overloads or float& out-parameters: named overload, the size through a length-1 array.
   *   The instanced mesh is found by a QueryThisInterface on each call where Carbon reads its cached m_instancedMesh.
   * @param {Object} cameraFrustum
   * @param {Object} shadowFrustum
   * @param {number} renderReason
   * @param {Array} sizeOut
   * @returns {boolean}
   * @carbon
   */
  IsCastingShadow__ShadowFrustum(cameraFrustum, shadowFrustum, renderReason, sizeOut)
  {
    if (!this.display || !this.castShadow || !this._hasUpdated)
    {
      return false;
    }
    if (renderReason === Tr2RenderReason.TR2RENDERREASON_REFLECTION &&
      !EntityComponents.shouldReflect(this.reflectionMode))
    {
      return false;
    }

    // Carbon (cpp:301-329): shadow-frustum visibility, then the size in the
    // shadow map from the instance sphere nearest the shadow eye (falling back
    // to the whole world sphere).
    sizeOut[0] = 0;

    if (this._worldBoundingSphere[3] <= 0)
    {
      return false;
    }

    let sizeInShadow = 0;
    if (shadowFrustum.IsVisible(cameraFrustum, this._worldBoundingSphere))
    {
      let sphere = this._worldBoundingSphere;
      // Carbon's cached m_instancedMesh = BlueCastPtr( m_mesh ), a silent QueryThisInterface (cpp:197, 1197).
      if (this.mesh ? BeClasses.QueryThisInterface(this.mesh, Tr2InstancedMesh, this.mesh.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null)
      {
        // Carbon: TransformCoord(shadowFrustum.GetEyePos(), Inverse(
        // m_worldTransform)) - single-matrix point transform (no composition).
        mat4.inverseCarbon(INVERSE_WORLD_SCRATCH, this.worldTransform);
        const eyePos = shadowFrustum.GetEyePos();
        vec3.transformMat4(LOCAL_VIEW_SCRATCH, eyePos, INVERSE_WORLD_SCRATCH);
        const instanceBounds = this.mesh.GetInstanceBoundsClosestToPoint(LOCAL_VIEW_SCRATCH, INSTANCE_SPHERE_SCRATCH);
        if (instanceBounds)
        {
          // Carbon: instanceBounds.Transform(m_worldTransform) - single-matrix
          // sphere transform.
          sph3.transformMat4(INSTANCE_SPHERE_SCRATCH, INSTANCE_SPHERE_SCRATCH, this.worldTransform);
          sphere = INSTANCE_SPHERE_SCRATCH;
        }
      }
      sizeInShadow = shadowFrustum.GetSizeInShadow(sphere);
    }

    sizeOut[0] = sizeInShadow;
    return sizeInShadow > 5;
  }

  /**
   * Carbon EveChildMesh::ChangeLOD (cpp:1185-1187) is an intentional no-op.
   *
   * @param {number} _lod The owner's new LOD; unused.
   * @implemented
   * @carbon
   */
  ChangeLOD(_lod)
  {
  }

  /**
   * Carbon EveChildMesh::RegisterComponents (cpp:232-262): LightOwner when
   * lights are authored; ReflectionRenderable (ShouldReflect) and ShadowCaster
   * (castShadow) only when a mesh is present; then forwards the attachments.
   * Gate m_display. "MeshMorph" stays OUT-OF-BAND: Carbon registers it at
   * baked-morph need inside BakeMorphs (cpp:1588-1592), not here - the JS
   * BakeMorphs stub is the site that would register it when the GPU morph
   * bake is ported.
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

      if (this.mesh !== null)
      {
        if (EntityComponents.shouldReflect(this.reflectionMode))
        {
          registry.RegisterComponent(EveComponentType.ReflectionRenderable, this);
        }
        if (this.castShadow)
        {
          registry.RegisterComponent(EveComponentType.ShadowCaster, this);
        }
      }

      // Carbon's BlueCastPtr<EveEntity>, a silent QueryThisInterface (cpp:256).
      const attachments = this.attachments;
      for (let i = 0; i < attachments.length; i++)
      {
        const attachment = attachments[i];
        const entity = BeClasses.QueryThisInterface(attachment, EveEntity, attachment.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
        if (entity) entity.Register(registry);
      }
    }
  }

  /**
   * Carbon EveChildMesh::UnRegisterComponents (cpp:268-284): releases the
   * audio geometry and the BVH visualization, then forwards the attachments only (own components were already
   * removed by EveEntity::UnRegister, EveEntity.cpp:90); no display re-check.
   *
   * @implemented
   * @carbon
   */
  UnRegisterComponents()
  {
    this._UnregisterAudioGeometry();
    this._ReleaseBvhVisualization();

    const registry = this.GetComponentRegistry();
    if (registry)
    {
      // Carbon's BlueCastPtr<EveEntity>, a silent QueryThisInterface (cpp:278).
      const attachments = this.attachments;
      for (let i = 0; i < attachments.length; i++)
      {
        const attachment = attachments[i];
        const entity = BeClasses.QueryThisInterface(attachment, EveEntity, attachment.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
        if (entity) entity.UnRegister(registry);
      }
    }
  }

  /**
   * Carbon EveChildMesh::GetLights (cpp:1831-1845): BOTH gates (empty
   * lights and display, cpp:1833 - unlike EveSpaceObject2's display-only),
   * then per light AddLight(manager, worldTransform, 1, bones, boneCount)
   * FOLLOWED by SetBrightnessMultiplier(m_activationStrength) - the
   * one-frame-lag order is contract (the submission uses the multiplier
   * stamped on the previous pass; the first pass uses the Tr2Light default
   * 1).
   *
   * @param {object} lightManager The light manager each light is added to.
   * @implemented
   * @carbon
   */
  GetLights(lightManager)
  {
    if (!this.lights.length || !this.display)
    {
      return;
    }

    // cpp:1838 - bones so a bone-parented light is placed by its bone.
    const boneList = this.GetBoneTransforms();
    const bones = boneList.bones, boneCount = boneList.boneCount;

    const lights = this.lights;
    for (let i = 0; i < lights.length; i++)
    {
      const light = lights[i];
      light.AddLight(lightManager, this.worldTransform, 1, bones, boneCount);
      light.SetBrightnessMultiplier(this._activationStrength);
    }
  }

  /**
   * Carbon EveChildMesh::GetID returns GetRawRoot(), i.e. this object.
   *
   * @param {number} [_area] Area index; unused.
   * @returns {EveChildMesh} This child.
   * @implemented
   * @carbon
   */
  GetID(_area = 0)
  {
    return this;
  }

  /**
   * Carbon OnModified (EveChildMesh.cpp:189-208): three independent tests, not
   * a chain - a mesh change satisfies the first two, and the third only runs
   * for a child that owns locator sets.
   *
   * @param {*} propertyName The changed member, matched with IsMatch.
   * @returns {boolean} Always true.
   * @adapted Carbon caches m_instancedMesh = BlueCastPtr(m_mesh) here
   *   (cpp:197) and in SetMesh (cpp:1197); ours keeps no
   *   cache and casts the mesh where the instanced interface is used.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "reflectionMode") || IsMatch(propertyName, "display")
      || IsMatch(propertyName, "mesh") || IsMatch(propertyName, "castShadow"))
    {
      this.ReRegister();
    }
    if (IsMatch(propertyName, "mesh") || IsMatch(propertyName, "animationUpdater"))
    {
      this.InitializeAnimation();
    }
    if (this.ownedLocatorSets.length && (IsMatch(propertyName, "scaling")
      || IsMatch(propertyName, "rotation") || IsMatch(propertyName, "translation")
      || IsMatch(propertyName, "localTransform")))
    {
      this.InvalidateOwnerMergedLocators("partMoved");
    }
    return true;
  }

  /**
   * Carbon InvalidateOwnerMergedLocators (EveChildMesh.cpp:2017-2023): tell the
   * owner its merged locator sets are stale, and why.
   *
   * @param {string} [reason] Why the merged locators are stale, passed to the owner.
   * @implemented
   * @carbon
   */
  InvalidateOwnerMergedLocators(reason = "structure")
  {
    const owner = this.GetOwner();
    if (owner) owner.InvalidateMergedLocators(reason);
  }

  /**
   * Invalidates merged locators on both the old and new owner.
   *
   * @param {object|null} owner The owner space object.
   * @implemented
   * @carbon
   */
  SetOwner(owner)
  {
    if (this.GetOwner() === owner) return;
    // Carbon EveChildMesh.cpp:1825-1827: the same helper on both sides of the move.
    this.InvalidateOwnerMergedLocators("structure");
    EveSpaceObjectChild.prototype.SetOwner.call(this, owner);
    this.InvalidateOwnerMergedLocators("structure");
  }

  /**
   * Contributes child-owned locator sets with the child-to-object transform (Carbon EveChildMesh.cpp:1973-1991).
   *
   * @param {mat4} parentTransform The parent's transform, composed with this child's local transform.
   * @param {Array} out Receives one record per owned locator set.
   * @adapted Pushes plain records in place of EveChildLocatorSetsSource structs.
   * @carbon
   */
  CollectOwnedLocatorSets(parentTransform, out)
  {
    if (!this.ownedLocatorSets.length) return;
    // Carbon (row-vector): localTransform * parentTransform - local first.
    const childToObject = this.ComputeLocalTransform(mat4.create());
    mat4.multiply(childToObject, parentTransform, childToObject);
    const ownedLocatorSets = this.ownedLocatorSets;
    for (let i = 0; i < ownedLocatorSets.length; i++)
    {
      const sets = ownedLocatorSets[i];
      out.push({ childToObject: mat4.clone(childToObject), owner: this, partTag: this.GetPartTag(), sets });
    }
  }

  /**
   * Contributes this child's geometry to the owner's merged raycast set
   * (Carbon EveChildMesh.cpp:1993-2009): one record per mesh, its areas
   * appended to the shared pool by batch type.
   *
   * @param {number} type The TriBatchType of the areas to collect.
   * @param {mat4} parentTransform The parent's transform, composed with this child's local transform.
   * @param {Array} out Receives the geometry record.
   * @param {Array} areaPool Receives the mesh's areas of that type.
   * @adapted Pushes plain records in place of EveChildGeometry structs.
   * @carbon
   */
  CollectOwnedGeometry(type, parentTransform, out, areaPool)
  {
    const geometry = this.mesh ? this.mesh.GetGeometryResource() : null;
    if (!geometry) return;
    // Carbon (row-vector): localTransform * parentTransform - local first.
    const childToObject = this.ComputeLocalTransform(mat4.create());
    mat4.multiply(childToObject, parentTransform, childToObject);
    const areaStart = areaPool.length;
    EveCollectAreas(type, this.mesh, areaPool);
    out.push({ geometry, childToObject, areaStart, areaCount: areaPool.length - areaStart });
  }

  /**
   * Replaces the locator sets owned by this child and invalidates the owner.
   * Carbon: EveChildMesh::SetOwnedLocatorSets (trinity/trinity/Eve/SpaceObject/Children/EveChildMesh.cpp:2011-2015).
   *
   * @param {Iterable} sets The locator sets this child owns; copied.
   * @implemented
   * @carbon
   */
  SetOwnedLocatorSets(sets)
  {
    this.ownedLocatorSets = Array.from(sets);
    this.InvalidateOwnerMergedLocators("structure");
  }

  /**
   * Returns this child mesh's armour and hull damage overlay; a child mesh is
   * one part, so the tag is ignored (Carbon EveChildMesh.cpp:2025-2028).
   *
   * @param {number} _partTag Part tag; unused.
   * @returns {EveDamageOverlay|null} This child's damage overlay, or null.
   * @implemented
   * @carbon
   */
  GetPartDamageOverlay(_partTag)
  {
    return this.damageOverlay;
  }

  /**
   * Creates this child mesh's damage overlay when it does not yet exist (Carbon cpp:2030-2036).
   *
   * @param {number} _partTag Part tag; unused.
   * @implemented
   * @carbon
   */
  CreatePartDamageOverlay(_partTag)
  {
    this.damageOverlay ??= new EveDamageOverlay();
  }

  /**
   * Sets the per-part armour damage shader stamped by SOF placement creation.
   *
   * @param {object|null} effect The armor damage shader; undefined stores null.
   * @implemented
   * @carbon
   */
  SetArmorDamageShaderEffect(effect)
  {
    this.armorDamageShader = effect ?? null;
  }

  /**
   * Returns the per-part armour damage shader, or null when the part has none (Carbon cpp:2043-2046).
   *
   * @param {number} _partTag Part tag; unused.
   * @returns {object|null} The armor damage shader, or null.
   * @implemented
   * @carbon
   */
  GetPartArmorDamageShaderEffect(_partTag)
  {
    return this.armorDamageShader;
  }

  /**
   * Returns the locator list of this child's own damage set, or null when the
   * child owns no damage locators (Carbon EveChildMesh.cpp:2048-2058).
   *
   * @returns {Array|null} The locators of the owned set named "damage", or null.
   * @implemented
   * @carbon
   */
  GetOwnedDamageLocators()
  {
    const ownedLocatorSets = this.ownedLocatorSets;
    for (let i = 0; i < ownedLocatorSets.length; i++)
    {
      const set = ownedLocatorSets[i];
      if (set.HasName("damage")) return set.GetLocators();
    }
    return null;
  }

  /**
   * Resolves one damage locator's BIND-pose position in the child's local
   * space - no bone transform, the stable overlay seed position (Carbon
   * EveChildMesh.cpp:2060-2070).
   *
   * @param {number} index Index of the damage locator.
   * @param {vec3} out Receives the bind-pose position in child-local space.
   * @returns {boolean} True when the position was written.
   * @implemented
   * @carbon
   */
  GetDamageLocatorBindPositionLocal(index, out)
  {
    const locators = this.GetOwnedDamageLocators();
    const locatorIndex = Number(index) | 0;
    if (!locators || locatorIndex < 0 || locatorIndex >= locators.length) return false;
    vec3.copy(out, locators[locatorIndex].position);
    return true;
  }

  /**
   * Resolves one damage locator's animated position and direction in the
   * child's local space, posed by this child's own animation updater (Carbon
   * EveChildMesh.cpp:2072-2082; the part tag is ignored).
   *
   * @param {number} _partTag Part tag; unused.
   * @param {number} index Index of the damage locator.
   * @param {vec3} outPosition Receives the animated position in child-local space.
   * @param {vec3} outDirection Receives the animated direction in child-local space.
   * @returns {boolean} True when the pose was written.
   * @implemented
   * @carbon
   */
  GetPartDamageLocatorAnimatedLocal(_partTag, index, outPosition, outDirection)
  {
    const locators = this.GetOwnedDamageLocators();
    const locatorIndex = Number(index) | 0;
    if (!locators || locatorIndex < 0 || locatorIndex >= locators.length) return false;
    EveGetLocatorPose(outPosition, outDirection, this.animationUpdater, locators[locatorIndex]);
    return true;
  }

  /**
   * Carbon EveChildMesh::GetPickingBatches (cpp:929-956): collects the geometry
   * a pick pass should test, by mask. Unlike the hull's version this one has no
   * overlay effects to pull in.
   *
   * @implemented
   * @param {Object} batches - the picking accumulator
   * @param {number} pickTypes - a Tr2PickType mask
   * @param {Object} perObjectData - this child's per-object record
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
    }

    if (pickTypes & Tr2PickType.PICK_TYPE_TRANSPARENT)
    {
      // A hidden mesh suppresses the transparent pass only; Carbon returns
      // early here, after the collections above have already run.
      if (!this.mesh || this.mesh.display === false)
      {
        return true;
      }

      const list = [ TriBatchType.TRIBATCHTYPE_TRANSPARENT, TriBatchType.TRIBATCHTYPE_ADDITIVE ];
      for (let i = 0; i < list.length; i++)
      {
        const batchType = list[i];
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
   * Binds the animation updater to this mesh's geometry, so a child with no
   * animation resource of its own animates from the mesh's own bone binding.
   *
   * Carbon `EveChildMesh::InitializeAnimation` (cpp:210-225). Only runs when
   * the updater has no authored resPath - one that does keeps its own
   * resource. When the mesh has no geometry yet the shared binding is cleared
   * rather than left stale, so a later mesh swap rebinds cleanly.
   *
   * @implemented
   * @carbon
   */
  InitializeAnimation()
  {
    const updater = this.animationUpdater;

    if (!updater || updater.resPath_)
    {
      return;
    }

    const geometry = this.mesh ? this.mesh.GetGeometryResource() : null;

    if (geometry)
    {
      updater.SetUseMeshBinding(true);
      updater.SetSharedGeometryRes(geometry);
      return;
    }

    updater.SetSharedGeometryRes(null);
  }

  /**
   * Carbon: EveChildMesh::ReleaseResources (trinity/trinity/Eve/SpaceObject/Children/EveChildMesh.cpp:1767-1775).
   *
   * @notImplemented Carbon frees the baked-morph allocation and, for TRISTORAGE_ALL, the merge-morphs constant buffer. Neither exists here until BakeMorphs is ported, so there is nothing to release.
   * @param {number} _s TriStorageFlags, unused until then.
   * @carbon
   */
  ReleaseResources(_s)
  {
  }

  /**
   * Carbon: EveChildMesh::OnPrepareResources (trinity/trinity/Eve/SpaceObject/Children/EveChildMesh.cpp:1777-1785):
   * bakes the morphs again when they were baked before the release. Nothing sets _isMorphsBaked until
   * BakeMorphs is ported, so this prepares nothing today.
   *
   * @implemented
   * @returns {boolean} Always true, as Carbon's.
   * @carbon
   */
  _OnPrepareResources()
  {
    if (this._isMorphsBaked) this.BakeMorphs();
    return true;
  }

  /**
   * Carbon BakeMorphs creates the merge-morphs effect and asks for the bake.
   *
   * @param {...*} _args Carbon's arguments; unused, the method throws.
   * @notImplemented not yet ported: registers this as an ITr2MeshMorph component when there is a component registry,
   *   creates m_mergeMorphsEffect from res:/Graphics/Effect/Managed/Space/System/MorphBaking.fx between StartUpdate and
   *   EndUpdate when there is none, and sets m_bakeMorphs
   * @carbon
   */
  BakeMorphs(..._args)
  {
    throw new Error("EveChildMesh.BakeMorphs is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon UnbakeMorphs clears the baked flag and marks the runtime mesh dirty.
   *
   * @param {...*} _args Carbon's arguments; unused, the method throws.
   * @notImplemented not yet ported: clears m_isMorphsBaked and, when there is a mesh and it has a ray-tracing mesh (
   *   GetRtMesh ), marks that dirty
   * @carbon
   */
  UnbakeMorphs(..._args)
  {
    throw new Error("EveChildMesh.UnbakeMorphs is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon IsMeshBaked reports whether a bake was asked for.
   *
   * @param {...*} _args Carbon's arguments; unused, the method throws.
   * @notImplemented not yet ported: returns m_bakeMorphs
   * @carbon
   */
  IsMeshBaked(..._args)
  {
    throw new Error("EveChildMesh.IsMeshBaked is not implemented in CarbonEngineJS.");
  }

  // Carbon s_instanceScreenSizeThreshold (EveChildMesh.cpp:24).
  static _instanceScreenSizeThreshold = 1;

  /** EveSpaceObjectChild::Origin (EveSpaceObjectChild.h:66-70). */
  static Origin = Origin;

  /** EntityComponents::ReflectionMode (EveEntity.h:9-15). */
  static ReflectionMode = ReflectionMode;

  /** Tr2Lod (Tr2LodResource.h:7). */
  static Tr2Lod = Tr2Lod;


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
   * Collects mesh, skeletal, decal, light, BVH and attachment debug options.
   *
   * Carbon: EveChildMesh::GetDebugOptions (trinity/trinity/Eve/SpaceObject/Children/EveChildMesh.cpp:1310-1325).
   *
   * @adapted Options use the existing JavaScript Set.
   * @param {Set<string>} options Caller-owned options.
   * @returns {void}
   * @carbon
   */
  GetDebugOptions(options)
  {
    if (this.mesh) this.mesh.GetDebugOptions(options);
    options.add("Bones");
    options.add("Decals");
    options.add("Lights");
    options.add("BVH");
    const attachments = this.attachments;
    for (let i = 0; i < attachments.length; i++)
    {
      const attachment = attachments[i];
      attachment.GetDebugOptions(options);
    }
  }

  /**
   * Draws the mesh's own debug options, then the attachments', and the
   * lights while "Lights" is set on the root object; nothing more while the
   * child is hidden.
   *
   * Carbon: EveChildMesh::RenderDebugInfo (trinity/trinity/Eve/SpaceObject/Children/EveChildMesh.cpp:1336-1405).
   *
   * @adapted The mesh draws with the updater's mesh-bound palette and no binding indices, where Carbon passes its
   *   animation transforms and GetMeshBindingIndices: Tr2GrannyAnimation.GetMeshBindingIndices is not ported, and the
   *   palette already applies the binding. "Bones" and "Decals" throw when they would draw:
   *   Tr2GrannyAnimation.RenderBones and EveSpaceObjectDecal.RenderDebugInfo are not ported.
   * @param {ITr2DebugRenderer2} renderer Debug renderer.
   * @returns {void}
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    // Carbon asks the options of GetRawRoot(), this object.
    const root = this;
    const bvhOptionEnabled = renderer.HasOption(root, "BVH");

    if (!bvhOptionEnabled)
    {
      this._ReleaseBvhVisualization();
    }

    if (!this.display) return;

    const updater = this.animationUpdater;
    if (this.mesh)
    {
      if (updater && updater.IsInitialized())
      {
        const boneList = getBoneList(updater);
        const bones = boneList.bones, boneCount = boneList.boneCount;
        const morphTargets = this.GetMorphTargets(2);
        this.mesh.RenderDebugInfo(this.worldTransform, renderer, bones, null, boneCount, morphTargets, morphTargets.length);
      }
      else
      {
        this.mesh.RenderDebugInfo(this.worldTransform, renderer, null);
      }

      const geometry = this.mesh.GetGeometryResource();
      if (bvhOptionEnabled && this._bvhVisualizationGeometry === null && geometry && geometry.IsGood())
      {
        this._bvhVisualizationGeometry = geometry;
        this._bvhVisualizationGeometry.PrepareRayCaster();
      }
      if (this._bvhVisualizationGeometry !== null && this._bvhVisualizationGeometry.IsRayCasterReady())
      {
        this._bvhVisualizationGeometry.VisualizeBVH(Tr2DebugObjectReference.create__Object(this), this.worldTransform, renderer);
      }
    }

    if (updater && renderer.HasOption(root, "Bones"))
    {
      throw new Error("EveChildMesh.RenderDebugInfo \"Bones\" is not implemented: Tr2GrannyAnimation.RenderBones is not ported.");
    }

    if (renderer.HasOption(root, "Decals") && this.decals.length)
    {
      throw new Error("EveChildMesh.RenderDebugInfo \"Decals\" is not implemented: EveSpaceObjectDecal.RenderDebugInfo is not ported.");
    }

    if (this.attachments.length)
    {
      const boneList = this.GetBoneTransforms();
      const bones = boneList.bones, boneCount = boneList.boneCount;
      const attachments = this.attachments;
      for (let i = 0; i < attachments.length; i++)
      {
        const attachment = attachments[i];
        attachment.RenderDebugInfo(renderer, this.worldTransform, bones, boneCount);
      }
    }

    if (renderer.HasOption(root, "Lights"))
    {
      const boneList = this.GetBoneTransforms();
      const bones = boneList.bones, boneCount = boneList.boneCount;
      const lights = this.lights;
      for (let i = 0; i < lights.length; i++)
      {
        const light = lights[i];
        light.RenderDebugInfo(renderer, this.worldTransform, bones, boneCount);
      }
    }
  }

  /**
   * Carbon EveChildTransform::ComputeLocalTransform (EveChildTransform.cpp:101-104): a static or non-SRT child answers
   * its stored local transform; otherwise the SRT values compose without writing localTransform. EveChildMesh
   * inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array} out Receives the local transform, which Carbon returns by value.
   * @returns {Float32Array} out.
   * @delegates EveChildTransform#ComputeLocalTransform
   * @carbon
   */
  ComputeLocalTransform(out)
  {
    return EveChildTransform.prototype.ComputeLocalTransform.call(this, out);
  }

  /**
   * Carbon EveChildTransform::RebuildLocalTransform (EveChildTransform.cpp:19-25): recomposes the local transform from
   * the SRT values when useSRT is set. EveChildMesh inherits it unchanged.
   *
   * @implemented
   * @returns {void}
   * @delegates EveChildTransform#RebuildLocalTransform
   * @carbon
   */
  RebuildLocalTransform()
  {
    return EveChildTransform.prototype.RebuildLocalTransform.call(this);
  }

  /**
   * Carbon EveChildTransform::SetupWithStaticRotation (EveChildTransform.cpp:47-51): latches useStaticRotation, then
   * sets up. EveChildMesh inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @delegates EveChildTransform#SetupWithStaticRotation
   * @carbon
   */
  SetupWithStaticRotation(scale, rotation, translation, lowestLodVisible)
  {
    return EveChildTransform.prototype.SetupWithStaticRotation.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Carbon EveChildTransform::SetupWithStaticTransform (EveChildTransform.cpp:53-57): latches staticTransform, then
   * sets up. EveChildMesh inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @delegates EveChildTransform#SetupWithStaticTransform
   * @carbon
   */
  SetupWithStaticTransform(scale, rotation, translation, lowestLodVisible)
  {
    return EveChildTransform.prototype.SetupWithStaticTransform.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Carbon EveChildTransform::UpdateTransform (EveChildTransform.cpp:59-99): derives the world transform from the
   * parent's for this frame. EveChildMesh inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array} parentTransform The parent's transform, read only.
   * @returns {void}
   * @delegates EveChildTransform#UpdateTransform
   * @carbon
   */
  UpdateTransform(parentTransform)
  {
    return EveChildTransform.prototype.UpdateTransform.call(this, parentTransform);
  }

  /**
   * Whether this entity currently belongs to a component registry.
   * Carbon: EveEntity::IsInRegistry (EveEntity.cpp:52-55), inherited unchanged.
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
   * Carbon: EveEntity::Register (EveEntity.cpp:59-78), inherited unchanged.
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
   * Carbon: EveEntity::UnRegister (EveEntity.cpp:82-95), inherited unchanged.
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
   * Carbon: EveEntity::ReRegister (EveEntity.cpp:97-103), inherited unchanged.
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
   * Carbon: EveEntity::GetComponentRegistry (EveEntity.cpp:105-108), inherited unchanged.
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
   * Carbon: EveEntity::GetComponentIndex (EveEntity.cpp:110-117), inherited unchanged.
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
   * Carbon: EveEntity::SetComponentState (EveEntity.cpp:119-133), inherited unchanged.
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
   * Carbon: EveEntity::RemoveComponentState (EveEntity.cpp:135-142), inherited unchanged.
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

// EveChildMesh_Blue.cpp: native exposure; unported contracts: IEveSpaceObjectDecalOwner, ITr2GrannyAnimationOwner, IEveSpaceObjectAttachmentOwner, ITr2LightOwner, ITr2Pickable.
