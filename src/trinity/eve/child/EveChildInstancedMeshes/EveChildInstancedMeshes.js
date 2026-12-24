// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildInstancedMeshes.h
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildInstancedMeshes.cpp
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildInstancedMeshes_Blue.cpp
import { EveSpaceObject2 } from "../../spaceObject/EveSpaceObject2.js";
import { BeClasses } from "#exposure/registry";
import { exposure as be } from "#be";
import { Tr2DeviceResource } from "../../../core/device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../../../core/device/deviceResourceState.js";
import { EveEntity } from "../../EveEntity.js";
import { IEveShadowCaster } from "../../IEveShadowCaster.js";
import { IEveSpaceObjectChild } from "../IEveSpaceObjectChild.js";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { meta, type } from "#schema";
import { EveComponentType, EntityComponents } from "../../EntityComponents.js";
import { EveSpaceObjectChild } from "../EveSpaceObjectChild.js";
import { RawData } from "../../../core/rawData/RawData.js";
import { CjsPerObjectLayouts } from "../../../core/rawData/CjsPerObjectLayouts.js";
import { Tr2RenderReason } from "../../../generated/trinityCore/enums.js";
import { EveMeshOverlayEffect } from "../../overlays/EveMeshOverlayEffect.js";
import { TriRenderBatchAreaBlock } from "../../../core/batch/TriRenderBatch/index.js";
import { TriBatchType, TriStorageFlags } from "#consts/graphics";
import { EveDamageOverlay } from "../../overlays/EveDamageOverlay.js";
import { EveDamageOverlayOwnerInfo } from "../../overlays/EveDamageOverlayOwnerInfo.js";
import { EveGetLocatorPose } from "../../locator/EveLocatorSets.js";
import { ITr2Renderable } from "../../../core/ITr2Renderable.js";
import { IBlueAsyncResNotifyTarget } from "../../../../blue/interfaces/IBlueAsyncResNotifyTarget.js";
import { ITr2DebugRenderable } from "../../../../blue/interfaces/ITr2DebugRenderable.js";
import { ITr2DebugRenderer2 } from "../../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugObjectReference } from "../../../../blue/interfaces/Tr2DebugObjectReference.js";
import { Tr2DebugColor } from "../../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2EffectStateManager } from "../../../shader/Tr2EffectStateManager.js";
import { EveChildInstancedMeshArea } from "./EveChildInstancedMeshArea.js";
import { EveChildInstancedMeshInstance } from "./EveChildInstancedMeshInstance.js";
import { EveChildInstancedMesh } from "./EveChildInstancedMesh.js";
import { IEveInstanceMeshProvider } from "../../instancedMeshManager/IEveInstanceMeshProvider.js";
import { Tr2VertexDefinition } from "../../../core/vertex/Tr2VertexDefinition/index.js";
import { CarbonVertexElements } from "../../../core/vertex/vertexUsage.js";
import { Tr2Renderer } from "../../../core/Tr2Renderer.js";
import { blue } from "#blue";
import { TriGeometryRes } from "../../../resources/geometry/TriGeometryRes.js";
import { EveAudioOccluder } from "../../EveAudioOccluder.js";
import { EveChildInstancedMeshAudioInstance } from "./EveChildInstancedMeshAudioInstance.js";

/**
 * Resolves, once, the lanes an instance inherits from one of its parent's records (cpp:315-337), as destination
 * offset, source offset and lane count. CopyLanes copies them as words, as Carbon's field assignments copy them.
 *
 * @param {string} source The parent record's struct.
 * @param {Array<Array<string>>} fields Pairs of the instance record's field and the parent record's field.
 * @returns {Uint32Array} The triples.
 */
function InheritedLanes(source, fields)
{
  const to = CjsPerObjectLayouts.ToRawLayout("EveSpacePerObjectData").fields;
  const from = CjsPerObjectLayouts.ToRawLayout(source).fields;
  const lanes = new Uint32Array(fields.length * 3);

  for (let i = 0; i < fields.length; i++)
  {
    const field = from[fields[i][1]];
    lanes[i * 3] = to[fields[i][0]].offset;
    lanes[i * 3 + 1] = field.offset;
    lanes[i * 3 + 2] = field.size * field.elements;
  }

  return lanes;
}

/**
 * Copies the lanes InheritedLanes resolved.
 *
 * @param {Uint32Array} to The instance record's words.
 * @param {Uint32Array} from The parent record's words.
 * @param {Uint32Array} lanes The destination offset, source offset and lane count triples.
 */
function CopyLanes(to, from, lanes)
{
  for (let i = 0; i < lanes.length; i += 3)
  {
    const destination = lanes[i], source = lanes[i + 1], count = lanes[i + 2];

    for (let lane = 0; lane < count; lane++)
    {
      to[destination + lane] = from[source + lane];
    }
  }
}

/** The pixel-stage fields an instance inherits from its space-object parent (EveChildInstancedMeshes.cpp:315-337). */
const PS_INHERITED_LANES = InheritedLanes("EveSpaceObjectPSData", [
  [ "shipData", "shipData" ],
  [ "clipSphereCenter", "clipSphereCenter" ],
  [ "clipRadiusSq", "clipRadiusSq" ],
  [ "clipRadius2Sq", "clipRadius2Sq" ],
  [ "impactDataOffset", "impactDataOffset" ],
  [ "clipSphereFactor2", "clipSphereFactor2" ],
  [ "clipSphereFactor", "clipSphereFactor" ],
  [ "customMaskMaterialIDs", "customMaskMaterialIDs" ],
  [ "customMaskTargets", "customMaskTargets" ],
  [ "customMaskClamps", "customMaskClamps" ],
  [ "shLighting", "shLightingCoefficients" ]
]);

/** The vertex-stage fields an instance inherits from its space-object parent. */
const VS_INHERITED_LANES = InheritedLanes("EveSpaceObjectVSData", [
  [ "ellpsoidRadii", "ellpsoidRadii" ],
  [ "ellpsoidCenter", "ellpsoidCenter" ],
  [ "customMaskMatrix", "customMaskMatrix" ],
  [ "customMaskData", "customMaskData" ],
  [ "boneOffsets", "boneOffsets" ],
  [ "customData", "customData" ]
]);

// The instance record's fields the per-frame steps write. worldTransform is the struct's first field.
const WORLD = RawData.FieldOffset("EveSpacePerObjectData", "worldTransform");
const WORLD_LAST = RawData.FieldOffset("EveSpacePerObjectData", "worldTransformLast");
const INV_WORLD = RawData.FieldOffset("EveSpacePerObjectData", "invWorldTransform");
const CLIP_RADIUS_SQ = RawData.FieldOffset("EveSpacePerObjectData", "clipRadiusSq");
const CLIP_RADIUS2_SQ = RawData.FieldOffset("EveSpacePerObjectData", "clipRadius2Sq");
const CLIP_SPHERE_FACTOR2 = RawData.FieldOffset("EveSpacePerObjectData", "clipSphereFactor2");
const CLIP_SPHERE_FACTOR = RawData.FieldOffset("EveSpacePerObjectData", "clipSphereFactor");

// The overlay pods' fields, in the parent's two records.
const VS_WORLD = RawData.FieldOffset("EveSpaceObjectVSData", "worldTransform");
const VS_WORLD_LAST = RawData.FieldOffset("EveSpaceObjectVSData", "worldTransformLast");
const VS_INV_WORLD = RawData.FieldOffset("EveSpaceObjectVSData", "invWorldTransform");
const VS_CLIP_DATA = RawData.FieldOffset("EveSpaceObjectVSData", "clipData");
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

const PREVIOUS_WORLD_SCRATCH = mat4.create();

const POSITION_SCRATCH = vec3.create();
const OVERLAY_LOCAL_SCRATCH = mat4.create();
const OVERLAY_WORLD_SCRATCH = mat4.create();
const OVERLAY_WORLD_LAST_SCRATCH = mat4.create();
const OVERLAY_INV_WORLD_SCRATCH = mat4.create();
const OVERLAY_INV_LOCAL_SCRATCH = mat4.create();
const OVERLAY_CLIP_SCRATCH = vec3.create();
const AUDIO_WORLD_SCRATCH = mat4.create();

/** Stand-in for an instance sphere the async pass has not built yet: Carbon
 * sizes instanceSpheres at AddMesh (cpp:636), JS fills it lazily. */
const EMPTY_SPHERE = { center: vec3.create(), radius: 0 };

/** The out record the per-frame damage walk hands _FindMeshByPartTag, Carbon's size_t* instance index. */
const INSTANCE_INDEX = { value: 0 };

/**
 * Returns the locator list of a part's own "damage" set, or null (Carbon
 * EveChildInstancedMeshes.cpp:12-22, file-local).
 */
function FindDamageLocators(sets)
{
  for (let i = 0; i < sets.length; i++)
  {
    const entry = sets[i];
    if (entry.HasName("damage")) return entry.GetLocators();
  }
  return null;
}

/**
 * Space-object child that hands batches of instanced meshes to the engine's
 * instanced mesh manager, owning their registration handles, instance flags and
 * world cull bounds.
 * Carbon: EveChildInstancedMeshes (trinity/trinity/Eve/SpaceObject/Children/EveChildInstancedMeshes.h:17-25)
 *
 * It listens for each geometry its meshes draw, once however many share it. The raytracing meshes Carbon builds
 * are not ported.
 */
@be.define({
  name: "EveChildInstancedMeshes",
  // EveChildInstancedMeshes.h:17-25: the C++ base list, in Carbon's order.
  inherit: [ EveSpaceObjectChild, EveEntity, IBlueAsyncResNotifyTarget, IEveShadowCaster, IEveInstanceMeshProvider, ITr2DebugRenderable, ITr2Renderable, Tr2DeviceResource ],
  interfaces: [ EveSpaceObjectChild, IEveSpaceObjectChild, EveEntity, IEveShadowCaster, ITr2Renderable ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "GetSofSourceLocator", be.WRAP ],
    [ be.METHOD, "GetMeshCount", be.WRAP ],
    [ be.METHOD, "GetMeshInfo", be.WRAP ],
    [ be.METHOD, "GetAreaInfo", be.WRAP ],
    [ be.METHOD, "GetInstancesTransforms", be.WRAP ],
    [ be.METHOD, "GetMeshDisplay", be.WRAP ],
    [ be.METHOD, "SetMeshDisplay", be.WRAP ],
    [ be.METHOD, "GetMeshInheritOverlayEffects", be.WRAP ],
    [ be.METHOD, "SetMeshInheritOverlayEffects", be.WRAP ],
    [ be.METHOD, "AddMeshOverlayEffect", be.WRAP ],
    [ be.METHOD, "RemoveMeshOverlayEffect", be.WRAP ],
    [ be.METHOD, "ClearMeshOverlayEffects", be.WRAP ],
    [ be.METHOD, "GetMeshOverlayEffectCount", be.WRAP ],
    [ be.PROP_RO, "partTag" ],
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ],
    [ meta.ATTR, "worldTransform", meta.READ ],
    [ meta.ATTR, "hasUpdated", meta.READ ],
    [ meta.ATTR, "meshes", meta.PERSIST ]
  ]
})
export class EveChildInstancedMeshes extends EveSpaceObjectChild
{
  // Inherited from EveEntity (EveEntity.h:58-61); its constructor body is empty (EveEntity.cpp:36-41).

  /** m_registry (EveComponentRegistry*) - runtime-only. */
  registry = null;

  /** m_componentIndexLookup (std::vector<std::pair<uint32_t, uint32_t>>) - runtime-only. */
  _componentIndexLookup = new Map();

  /** m_indexInRegistry (size_t) - runtime-only. */
  indexInRegistry = -1;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** @carbon */
  @type.mat4
  worldTransform = mat4.create();

  /** @carbon */
  @type.boolean
  hasUpdated = false;

  /** @carbon */
  @type.object.embed.array("EveChildInstancedMeshes::Mesh")
  meshes = [];

  /** Ours: counts structural changes, read through GetRevision. */
  _revision = 0;

  /**
   * Carbon m_perObjectDataHandle (h:231) - manager registration handle.
   *
   * @carbon
   */
  _perObjectDataHandle = null;

  /**
   * Carbon m_perObjectData (EveSpacePerObjectData): the PERSISTENT per-instance
   * record the mesh manager uploads into its structured buffer.
   *
   * @carbon
   */
  _perObjectData = RawData.create("EveSpacePerObjectData");

  /**
   * Base-hull record used by meshes that opt out of the parent's clip.
   *
   * @carbon
   */
  _perObjectDataNoClip = RawData.create("EveSpacePerObjectData");

  /** The space-object parent's vertex-stage record, filled each update through GetPerObjectStructs. */
  _parentVSData = RawData.create("EveSpaceObjectVSData");

  /** The space-object parent's pixel-stage record, filled each update through GetPerObjectStructs. */
  _parentPSData = RawData.create("EveSpaceObjectPSData");

  /** @carbon */
  _perObjectDataNoClipHandle = null;

  /** Engine manager that owns every currently retained opaque handle. */
  _meshManager = null;

  /**
   * m_audioGeometry (ITr2AudGeometryPtr, h:219): carbon-audio's geometry object, created on the
   * first audio update that needs it.
   *
   * @carbon
   */
  _audioGeometry = null;

  /**
   * m_audioInstances (std::vector<AudioInstance>, h:220): one per instance of every mesh, rebuilt when dirty.
   *
   * @carbon
   */
  _audioInstances = [];

  /**
   * m_audioWorldTransform (Matrix, h:221): the world transform the occluders were last updated with.
   *
   * @carbon
   */
  _audioWorldTransform = mat4.create();

  /**
   * m_audioGeometryDirty (bool, h:222): the instances changed, so the audio instances are rebuilt.
   *
   * @carbon
   */
  _audioGeometryDirty = true;

  /**
   * m_audioGeometryPending (bool, h:223-224): a geometry resource is still loading, so its instances are not
   * registered yet.
   *
   * @carbon
   */
  _audioGeometryPending = false;

  /** @carbon */
  _parentOverlayEffects = null;

  /** @carbon */
  _lastCameraFrustum = null;

  /** @carbon */
  _lastInvLodFactor = 1;

  /** Carbon m_partDamageOverlays (h:234): one damage overlay per part tag,
   *
   * @carbon
   * created on first damage through CreatePartDamageOverlay. */
  _partDamageOverlays = new Map();

  /** The part tags of _partDamageOverlays in insertion order, beside the map for the per-frame walks. */
  _partDamageTags = [];

  /** The overlays of _partDamageOverlays, in the order of _partDamageTags. */
  _partDamageOverlayList = [];

  /** The damage locator list the current part's owner record resolves against; set per part during the async update. */
  _partDamageLocators = null;

  /** Carbon cpp:416-423: an absent list or an out-of-range index resolves nothing and leaves out untouched. */
  _getPartDamageLocatorPositionOS = (index, out) =>
  {
    const locators = this._partDamageLocators;
    if (!locators || index < 0 || index >= locators.length) return false;
    vec3.copy(out, locators[index].position);
    return true;
  };

  /** One owner record reused for every part; each overlay reads it during its own update only (Carbon cpp:402). */
  static _partOwnerInfo = new EveDamageOverlayOwnerInfo();

  static _inverseScratch = mat4.create();

  /** The records the overlay instances read without a space-object parent: defaults, never written. */
  static _emptyVSData = RawData.create("EveSpaceObjectVSData");

  /** The records the overlay instances read without a space-object parent: defaults, never written. */
  static _emptyPSData = RawData.create("EveSpaceObjectPSData");



  /** EVE_SPACEOBJECT_CUSTOWMASK_MAX (EveSpaceObject2.h:50). */
  static CUSTOM_MASK_COUNT = 2;

  /** Carbon m_allRegistered (h:238) - the AddMeshesToManager retry latch:
   * set optimistically each pass, cleared by ANY not-ready mesh/area so the
   *
   * @carbon
   * per-frame CollectMeshes retries until geometry streams in. */
  _allRegistered = false;

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; EveChildInstancedMeshes.h:17-25).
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
   * Carbon EveChildInstancedMeshes::UpdateVisibility (cpp:254-258) only caches
   * the frame's camera frustum and inverse LOD factor; GetBatches reads them to
   * cull overlay instances and pick their LOD.
   *
   * @param {object} updateContext Scene-wide EveUpdateContext; its frustum and inverse LOD factor are cached.
   * @implemented
   * @carbon
   */
  UpdateVisibility(updateContext)
  {
    this._lastCameraFrustum = updateContext.GetFrustum();
    this._lastInvLodFactor = updateContext.GetInvLodFactor();
  }

  /**
   * Carbon EveChildInstancedMeshes::GetRenderables (cpp:265-272): the base
   * hull draws through the instanced mesh manager, so this child is a
   * renderable only for overlay draws - inherited, own, or part damage.
   *
   * @param {Array} renderables Receives this child when it has overlay draws.
   * @returns {Array} The same renderables array.
   * @implemented
   * @carbon
   */
  GetRenderables(renderables)
  {
    if (this.hasUpdated &&
      ((this._parentOverlayEffects !== null && this._AnyMeshInheritsOverlayEffects()) ||
        this._HasAnyOwnOverlayEffects() || this._partDamageOverlays.size !== 0))
    {
      renderables.push(this);
    }
    return renderables;
  }

  /**
   * Carbon EveChildInstancedMeshes::GetBoundingSphere (cpp:274-277) always
   * returns false - the child publishes no bounds of its own, because each mesh
   * registers its own sphere group with the manager.
   *
   * @returns {boolean} Always false.
   * @implemented
   * @carbon
   */
  GetBoundingSphere()
  {
    return false;
  }

  /**
   * Carbon EveChildInstancedMeshes::UpdateAsyncronous (cpp:301-337): the
   * per-instance record is this child's own transforms plus the hull values it
   * inherits, flattened into ONE struct - EveSpacePerObjectData carries both
   * the VS and PS halves because the manager uploads it as a single instance.
   * @param {Object} parent - the space-object parent, when there is one
   * @returns {boolean} Whether there was a parent: its records are then in _parentVSData and _parentPSData, and
   *   without one the overlay instances read the empty records.
   */
  _UpdatePerObjectData(parent)
  {
    const record = this._perObjectData;

    // Carbon UpdateAsyncronous copies the previous packed transform unchanged.
    const data = record.GetData();
    data.copyWithin(WORLD_LAST, WORLD, WORLD + 16);
    RawData.WriteTransposed(data, WORLD, this.worldTransform);

    // cpp:313 inverts the transposed matrix; by carbon-math-conventions F2 that
    // equals the transpose of the logical inverse, which is what this produces.
    const inverse = EveChildInstancedMeshes._inverseScratch;
    if (!mat4.invert(inverse, this.worldTransform))
    {
      mat4.identity(inverse);
    }
    RawData.WriteTransposed(data, INV_WORLD, inverse);
    record.Invalidate();

    if (!parent)
    {
      this._perObjectDataNoClip.CopyFrom(record);
      return false;
    }

    const vs = this._parentVSData, ps = this._parentPSData;
    parent.GetPerObjectStructs(vs, ps);

    // cpp:316-337, the PS record's coefficients landing in the record's shLighting.
    const words = record.GetUints();
    CopyLanes(words, ps.GetUints(), PS_INHERITED_LANES);
    CopyLanes(words, vs.GetUints(), VS_INHERITED_LANES);

    const noClip = this._perObjectDataNoClip;
    noClip.CopyFrom(record);
    const noClipData = noClip.GetData();
    noClipData[CLIP_RADIUS_SQ] = 0;
    noClipData[CLIP_RADIUS2_SQ] = 0;
    noClipData[CLIP_SPHERE_FACTOR] = 0;
    noClipData[CLIP_SPHERE_FACTOR2] = 0;
    return true;
  }

  /**
   * Stamps the child's world transform from the parent's localToWorldTransform,
   * then updates the audio geometry, allowed unless the space-object parent is
   * not an audio occluder (Carbon cpp:279-299); every
   * per-instance cull sphere the async pass builds is derived from the world
   * transform.
   *
   * @param {object} updateContext Scene-wide EveUpdateContext; supplies the time for the overlay effects.
   * @param {object} params EveChildUpdateParams; supplies localToWorldTransform and the space-object parent.
   * @implemented
   * @carbon
   */
  UpdateSyncronous(updateContext, params)
  {
    mat4.copy(this.worldTransform, params.localToWorldTransform);

    this._UpdateAudioGeometry(!params.spaceObjectParent || params.spaceObjectParent.IsAudioOccluder());

    const time = updateContext.GetTime();
    for (let i = 0; i < this.meshes.length; i++)
    {
      const ownOverlayEffects = this.meshes[i].ownOverlayEffects;
      for (let j = 0; j < ownOverlayEffects.length; j++) ownOverlayEffects[j].Update(time, time);
    }

    // Carbon cpp:295-298: every part's damage overlay publishes its block.
    const damageOverlays = this._partDamageOverlayList;
    for (let i = 0; i < damageOverlays.length; i++) damageOverlays[i].UpdateSyncronous(updateContext);
  }

  /**
   * Carbon EveChildInstancedMeshes::UpdateAsyncronous (cpp:301-480), the CPU
   * half: per-mesh RENDER_IN_REFLECTION refresh (cpp:356), the mesh-local
   * bounds sphere radius = |center| + radius (cpp:359-360), per-instance
   * world cull spheres - position from the instance translation (Carbon reads
   * the packed rows' w = _41.._43, i.e. the transform translation) moved
   * through the child world transform, radius scaled by the instance's max
   * basis length times the child worldScale (cpp:364-375; NOTE Carbon's two
   * scale extractions deliberately differ - worldScale uses the world
   * transform's basis ROWS while the instance scale uses the packed rows'
   * xyz = the transpose's rows; equal under rotation + uniform scale,
   * ported exactly) - the world bounding sphere over all instance spheres
   * (cpp:362-376), a live SetSphereGroupBounds refresh on registered handles
   * (cpp:378-384), and the hasUpdated stamp (cpp:433).
   *
   * @param {object} updateContext Scene-wide EveUpdateContext.
   * @param {object} params EveChildUpdateParams; supplies the space-object parent.
   * @adapted Trinity fills the CPU per-object data; the raytracing mesh build is not ported.
   *   Bounds are read through GetMeshData, and entries without minBounds or maxBounds are
   *   skipped.
   * @carbon
   */
  UpdateAsyncronous(updateContext, params)
  {
    // worldTransform is the record's first field, so its lanes open the record.
    const previousWorldTransform = mat4.transpose(PREVIOUS_WORLD_SCRATCH, this._perObjectData.GetData());
    const hasParent = this._UpdatePerObjectData(params.spaceObjectParent);
    const parentVS = hasParent ? this._parentVSData : EveChildInstancedMeshes._emptyVSData;
    const parentPS = hasParent ? this._parentPSData : EveChildInstancedMeshes._emptyPSData;
    const w = this.worldTransform;
    // cpp:345-347 - worldScale from the world transform's basis rows.
    const worldScale = Math.max(
      Math.sqrt(w[0] * w[0] + w[1] * w[1] + w[2] * w[2]),
      Math.sqrt(w[4] * w[4] + w[5] * w[5] + w[6] * w[6]),
      Math.sqrt(w[8] * w[8] + w[9] * w[9] + w[10] * w[10])
    );

    for (let i = 0; i < this.meshes.length; i++)
    {
      const mesh = this.meshes[i];
      // Ours: a geometry let go of after its link expired (RemoveCachedData) is loaded again here.
      if (mesh.GetGeometryResource() === null && mesh.geometryPath)
      {
        this._LoadGeometry(mesh);
      }
      const geometry = mesh.GetGeometryResource();
      if (!geometry || !geometry.IsGood(this))
      {
        continue;
      }

      // cpp:356 - refreshed every pass (set OR cleared).
      mesh.flags.SetRenderInReflections(EntityComponents.shouldReflect(mesh.reflectionMode));

      const meshData = geometry.GetMeshData(mesh.meshIndex);
      const minBounds = meshData.minBounds;
      const maxBounds = meshData.maxBounds;
      if (!minBounds || !maxBounds)
      {
        continue;
      }
      // cpp:359-360 - Sphere(AABB): center (min+max)/2, radius |max-min|/2;
      // then radius = sphere.radius + |sphere.center| (origin-inclusive).
      const centerX = (minBounds[0] + maxBounds[0]) * 0.5;
      const centerY = (minBounds[1] + maxBounds[1]) * 0.5;
      const centerZ = (minBounds[2] + maxBounds[2]) * 0.5;
      const sizeX = maxBounds[0] - minBounds[0], sizeY = maxBounds[1] - minBounds[1], sizeZ = maxBounds[2] - minBounds[2];
      const localRadius =
        Math.sqrt(sizeX * sizeX + sizeY * sizeY + sizeZ * sizeZ) * 0.5 +
        Math.sqrt(centerX * centerX + centerY * centerY + centerZ * centerZ);

      mesh.instanceSpheres.length = mesh.instances.length;
      let boundsMinX = Infinity, boundsMinY = Infinity, boundsMinZ = Infinity;
      let boundsMaxX = -Infinity, boundsMaxY = -Infinity, boundsMaxZ = -Infinity;
      for (let index = 0; index < mesh.instances.length; index++)
      {
        const transform = mesh.instances[index].transform;
        // cpp:367 - packed rows' w = the transform translation (gl [12..14]).
        POSITION_SCRATCH[0] = transform[12];
        POSITION_SCRATCH[1] = transform[13];
        POSITION_SCRATCH[2] = transform[14];
        // cpp:368-370 - instance scale from the packed rows' xyz (the
        // transpose's rows: gl (t[0],t[4],t[8]) / (t[1],t[5],t[9]) /
        // (t[2],t[6],t[10])) - deliberately NOT the same extraction as
        // worldScale above.
        const scale = Math.max(
          Math.sqrt(transform[0] * transform[0] + transform[4] * transform[4] + transform[8] * transform[8]),
          Math.sqrt(transform[1] * transform[1] + transform[5] * transform[5] + transform[9] * transform[9]),
          Math.sqrt(transform[2] * transform[2] + transform[6] * transform[6] + transform[10] * transform[10])
        ) * worldScale;
        vec3.transformMat4(POSITION_SCRATCH, POSITION_SCRATCH, w);

        const radius = localRadius * scale;
        const sphere = mesh.instanceSpheres[index] ??= { center: vec3.create(), radius: 0 };
        vec3.copy(sphere.center, POSITION_SCRATCH);
        sphere.radius = radius;

        boundsMinX = Math.min(boundsMinX, POSITION_SCRATCH[0] - radius);
        boundsMinY = Math.min(boundsMinY, POSITION_SCRATCH[1] - radius);
        boundsMinZ = Math.min(boundsMinZ, POSITION_SCRATCH[2] - radius);
        boundsMaxX = Math.max(boundsMaxX, POSITION_SCRATCH[0] + radius);
        boundsMaxY = Math.max(boundsMaxY, POSITION_SCRATCH[1] + radius);
        boundsMaxZ = Math.max(boundsMaxZ, POSITION_SCRATCH[2] + radius);
      }
      if (mesh.instances.length)
      {
        // cpp:376 - Sphere(worldBounds).
        const sphereCenter = mesh.worldBoundingSphere.center;
        sphereCenter[0] = (boundsMinX + boundsMaxX) * 0.5;
        sphereCenter[1] = (boundsMinY + boundsMaxY) * 0.5;
        sphereCenter[2] = (boundsMinZ + boundsMaxZ) * 0.5;
        const sizeX = boundsMaxX - boundsMinX, sizeY = boundsMaxY - boundsMinY, sizeZ = boundsMaxZ - boundsMinZ;
        mesh.worldBoundingSphere.radius =
          Math.sqrt(sizeX * sizeX + sizeY * sizeY + sizeZ * sizeZ) * 0.5;

        // cpp:378-384 - live refresh of a registered sphere group.
        if (mesh.sphereHandle !== null)
        {
          this._meshManager.SetSphereGroupBounds(
            mesh.sphereHandle, mesh.worldBoundingSphere, mesh.flags);
        }
      }
    }

    // cpp:388-399.
    this._parentOverlayEffects = null;
    const spaceObject2Parent = BeClasses.DynamicCast(params.spaceObjectParent, EveSpaceObject2);
    if (spaceObject2Parent !== null)
    {
      const parentOverlays = spaceObject2Parent.GetOverlayEffects();
      if (parentOverlays.length > 0) this._parentOverlayEffects = parentOverlays;
    }

    // Carbon cpp:400-426: each part's overlay is aged against its own
    // instance - local mesh sphere, world instance sphere, and the part's own
    // bind-pose damage locators. A part whose mesh is not loaded gets Carbon's
    // default owner info, which resolves no locators.
    const damageTags = this._partDamageTags, damageOverlays = this._partDamageOverlayList;
    for (let i = 0; i < damageTags.length; i++)
    {
      const partTag = damageTags[i], overlay = damageOverlays[i];
      const info = EveDamageOverlayOwnerInfo.Reset(EveChildInstancedMeshes._partOwnerInfo);
      const found = this._FindMeshByPartTag(partTag, INSTANCE_INDEX);
      const geometry = found ? found.GetGeometryResource() : null;
      if (geometry && geometry.IsGood(this))
      {
        const meshData = geometry.GetMeshData(found.meshIndex);
        if (meshData)
        {
          const minBounds = meshData.minBounds;
          const maxBounds = meshData.maxBounds;
          const sizeX = maxBounds[0] - minBounds[0], sizeY = maxBounds[1] - minBounds[1], sizeZ = maxBounds[2] - minBounds[2];
          vec4.set(info.boundingSphere,
            (minBounds[0] + maxBounds[0]) * 0.5,
            (minBounds[1] + maxBounds[1]) * 0.5,
            (minBounds[2] + maxBounds[2]) * 0.5,
            Math.sqrt(sizeX * sizeX + sizeY * sizeY + sizeZ * sizeZ) * 0.5);
        }
        const worldSphere = found.instanceSpheres[INSTANCE_INDEX.value] ?? EMPTY_SPHERE;
        const frustum = updateContext.GetFrustum();
        info.estimatedPixelDiameter = Math.max(
          frustum.GetPixelSizeAccrossEst__CenterRadius(worldSphere.center, worldSphere.radius) * updateContext.GetInvLodFactor(), 0);
        info.isInFrustum = frustum.IsSphereVisible__CenterRadius(worldSphere.center, worldSphere.radius);
        this._partDamageLocators = FindDamageLocators(found.ownedLocatorSets);
        info.getDamageLocatorPositionOS = this._getPartDamageLocatorPositionOS;
      }
      overlay.UpdateAsyncronous(updateContext, info, 0, false);
    }

    if ((this._parentOverlayEffects && this._AnyMeshInheritsOverlayEffects()) ||
      this._HasAnyOwnOverlayEffects() || this._partDamageOverlays.size !== 0)
    {
      this._UpdateOverlayInstanceData(updateContext, parentVS, parentPS, previousWorldTransform);
    }

    this.hasUpdated = true;
  }

  /**
   * Builds one persistent VS/PS record pair per authored instance.
   *
   * @param {object} updateContext Scene-wide EveUpdateContext.
   * @param {object} parentVs The parent's vertex per-object record.
   * @param {object} parentPs The parent's pixel per-object record.
   * @param {mat4} previousWorldTransform The child's world transform from the previous frame.
   * @carbon
   */
  _UpdateOverlayInstanceData(updateContext, parentVs, parentPs, previousWorldTransform)
  {
    for (let i = 0; i < this.meshes.length; i++)
    {
      const mesh = this.meshes[i];
      if (!mesh.instances.length || !mesh.display || !this._MeshNeedsOverlayPods(mesh)) continue;

      if (!mesh.overlayPods || mesh.overlayPods.length !== mesh.instances.length)
      {
        // Each pod keeps the { vs, ps } record GetPerObjectData hands out as its frame pod.
        mesh.overlayPods = Array.from({ length: mesh.instances.length }, () =>
        {
          const vs = RawData.create("EveSpaceObjectVSData"), ps = RawData.create("EveSpaceObjectPSData");
          return { vs, ps, record: { vs, ps }, framePod: null };
        });
      }

      for (let index = 0; index < mesh.instances.length; index++)
      {
        const local = mat4.copy(OVERLAY_LOCAL_SCRATCH, mesh.instances[index].transform);
        const world = mat4.multiply(OVERLAY_WORLD_SCRATCH, this.worldTransform, local);
        const worldLast = mat4.multiply(
          OVERLAY_WORLD_LAST_SCRATCH, previousWorldTransform, local);
        if (!mat4.invert(OVERLAY_INV_WORLD_SCRATCH, world)) mat4.identity(OVERLAY_INV_WORLD_SCRATCH);
        if (!mat4.invert(OVERLAY_INV_LOCAL_SCRATCH, local)) mat4.identity(OVERLAY_INV_LOCAL_SCRATCH);

        const pod = mesh.overlayPods[index];
        pod.vs.CopyFrom(parentVs);
        pod.ps.CopyFrom(parentPs);
        const vs = pod.vs.GetData(), ps = pod.ps.GetData();
        RawData.WriteTransposed(vs, VS_WORLD, world);
        RawData.WriteTransposed(vs, VS_WORLD_LAST, worldLast);
        RawData.WriteTransposed(vs, VS_INV_WORLD, OVERLAY_INV_WORLD_SCRATCH);
        RawData.WriteTransposed(ps, PS_WORLD, world);
        RawData.WriteTransposed(ps, PS_WORLD_LAST, worldLast);
        RawData.WriteTransposed(ps, PS_INV_WORLD, OVERLAY_INV_WORLD_SCRATCH);

        vec3.set(OVERLAY_CLIP_SCRATCH, vs[VS_CLIP_DATA], vs[VS_CLIP_DATA + 1], vs[VS_CLIP_DATA + 2]);
        vec3.transformMat4(OVERLAY_CLIP_SCRATCH, OVERLAY_CLIP_SCRATCH, OVERLAY_INV_LOCAL_SCRATCH);
        vs[VS_CLIP_DATA] = OVERLAY_CLIP_SCRATCH[0];
        vs[VS_CLIP_DATA + 1] = OVERLAY_CLIP_SCRATCH[1];
        vs[VS_CLIP_DATA + 2] = OVERLAY_CLIP_SCRATCH[2];

        vec3.set(OVERLAY_CLIP_SCRATCH, ps[PS_CLIP_SPHERE_CENTER], ps[PS_CLIP_SPHERE_CENTER + 1], ps[PS_CLIP_SPHERE_CENTER + 2]);
        vec3.transformMat4(OVERLAY_CLIP_SCRATCH, OVERLAY_CLIP_SCRATCH, OVERLAY_INV_LOCAL_SCRATCH);
        ps[PS_CLIP_SPHERE_CENTER] = OVERLAY_CLIP_SCRATCH[0];
        ps[PS_CLIP_SPHERE_CENTER + 1] = OVERLAY_CLIP_SCRATCH[1];
        ps[PS_CLIP_SPHERE_CENTER + 2] = OVERLAY_CLIP_SCRATCH[2];

        if (!mesh.inheritOverlayEffects)
        {
          vs[VS_CLIP_DATA + 3] = 0;
          ps[PS_CLIP_RADIUS_SQ] = 0;
          ps[PS_CLIP_RADIUS2_SQ] = 0;
          ps[PS_CLIP_SPHERE_FACTOR] = 0;
          ps[PS_CLIP_SPHERE_FACTOR2] = 0;
        }

        // Carbon cpp:1324-1328: a damaged part flickers and reads its own
        // rows of the damage data texture.
        const damageOverlay = this._FindPartDamageOverlay(mesh.partTags[index]);
        if (damageOverlay)
        {
          ps[PS_SHIP_DATA + 1] = ps[PS_SHIP_DATA + 1] * damageOverlay.GetActivationStrength(updateContext);
          ps[PS_IMPACT_DATA_OFFSET] = damageOverlay.GetDataTextureOffset();
        }
      }
    }
  }

  /**
   * Reports whether any instanced mesh owns an overlay effect.
   *
   * @returns {boolean} True when any mesh owns an overlay effect.
   * @carbon
   */
  _HasAnyOwnOverlayEffects()
  {
    const meshes = this.meshes;
    for (let i = 0; i < meshes.length; i++) if (meshes[i].ownOverlayEffects.length !== 0) return true;
    return false;
  }

  /**
   * Reports whether any instanced mesh inherits its parent's overlays.
   *
   * @returns {boolean} True when any mesh inherits overlay effects.
   * @carbon
   */
  _AnyMeshInheritsOverlayEffects()
  {
    const meshes = this.meshes;
    for (let i = 0; i < meshes.length; i++) if (meshes[i].inheritOverlayEffects) return true;
    return false;
  }

  /**
   * Reports whether one mesh has an own or inherited overlay path.
   *
   * @param {EveChildInstancedMesh} mesh The mesh to test.
   * @returns {boolean} True when the mesh owns overlays, or inherits them while the parent has some.
   * @carbon
   */
  _MeshHasActiveOverlayEffects(mesh)
  {
    return mesh.ownOverlayEffects.length !== 0 ||
      (this._parentOverlayEffects !== null && mesh.inheritOverlayEffects);
  }

  /**
   * Finds the mesh holding an instance of a part, and that instance's index
   * (Carbon FindMeshByPartTag, cpp:1201-1218).
   *
   * @adapted JavaScript passes no number by pointer: Carbon's size_t* out-param is a record whose value receives the index
   * @param {number} partTag The part tag to find.
   * @param {{value: number}|null} [instanceIndex] Receives the instance's index, or null.
   * @returns {EveChildInstancedMesh|null} The mesh, or null.
   * @carbon
   */
  _FindMeshByPartTag(partTag, instanceIndex = null)
  {
    const meshes = this.meshes;
    for (let i = 0; i < meshes.length; i++)
    {
      const index = meshes[i].partTags.indexOf(partTag);
      if (index !== -1)
      {
        if (instanceIndex !== null) instanceIndex.value = index;
        return meshes[i];
      }
    }
    return null;
  }

  /**
   * Returns a part's damage overlay, or null (Carbon FindPartDamageOverlay, cpp:1220-1228).
   *
   * @param {number} partTag The part tag.
   * @returns {EveDamageOverlay|null} The part's damage overlay, or null.
   * @carbon
   */
  _FindPartDamageOverlay(partTag)
  {
    return this._partDamageOverlays.get(partTag) ?? null;
  }

  /**
   * Reports whether any instance of a mesh belongs to a damaged part (Carbon cpp:1230-1244).
   *
   * @param {EveChildInstancedMesh} mesh The mesh to test.
   * @returns {boolean} True when an instance of the mesh belongs to a part with a damage overlay.
   * @carbon
   */
  _MeshHasDamageOverlays(mesh)
  {
    if (this._partDamageOverlays.size === 0) return false;
    const partTags = mesh.partTags;
    for (let i = 0; i < partTags.length; i++) if (this._partDamageOverlays.has(partTags[i])) return true;
    return false;
  }

  /**
   * Reports whether a mesh needs per-instance overlay pods (Carbon cpp:1246-1249).
   *
   * @param {EveChildInstancedMesh} mesh The mesh to test.
   * @returns {boolean} True when the mesh has active overlays or damage overlays.
   * @carbon
   */
  _MeshNeedsOverlayPods(mesh)
  {
    return this._MeshHasActiveOverlayEffects(mesh) || this._MeshHasDamageOverlays(mesh);
  }

  /**
   * Carbon GetLocalToWorldTransform( Matrix& ) (EveChildInstancedMeshes.cpp:482-485): copies the world transform into out, and returns out.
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
   * Carbon EveChildInstancedMeshes::Setup (cpp:487-489) is an intentional no-op:
   * placement comes from the authored per-instance transforms, not from an SRT
   * setup.
   *
   * @implemented
   * @carbon
   */
  Setup()
  {
  }

  /**
   * Carbon EveChildInstancedMeshes no longer overrides ChangeLOD; it inherits
   * EveSpaceObjectChild::ChangeLOD (EveSpaceObjectChild.cpp:64-66), a no-op.
   *
   * @implemented
   */
  ChangeLOD()
  {
  }

  /**
   * Accepts and discards the placement origin; this child has no Carbon origin
   * field and stores none.
   *
   * @adapted
   */
  SetOrigin()
  {
  }

  /**
   * Carbon EveChildInstancedMeshes::IsAlwaysOn (cpp:260-263): true, so a
   * child whose overlays use bounding spheres is not hidden by its owner's
   * visibility gating.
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
   * Carbon EveChildInstancedMeshes::SetShaderOption (cpp:491-507): flips the
   * option and refreshes the effect hash on every area, then removes any
   * registered mesh-group handle and clears the latch - so the groups
   * re-register with the NEW effectHash on the next AddMeshesToManager pass.
   * Sphere/per-object handles deliberately stay registered.
   *
   * @param {string} name Shader option name, set on every area effect.
   * @param {string} value Shader option value.
   * @adapted Handle invalidation after manager removal is explicit in JavaScript; the option
   *   write, hash refresh and registration lifecycle otherwise follow Carbon.
   * @carbon
   */
  SetShaderOption(name, value)
  {
    const meshes = this.meshes;
    for (let i = 0; i < meshes.length; i++)
    {
      const mesh = meshes[i];
      const areas = mesh.areas;
      for (let j = 0; j < areas.length; j++)
      {
        const area = areas[j];
        area.effect.SetOption(name, value);
        area.effectHash = EveChildInstancedMeshes._GetEffectHash(area.effect);
        if (area.meshGroupHandle !== null)
        {
          this._meshManager.RemoveMeshGroup(area.meshGroupHandle);
          area.meshGroupHandle = null;
          this._allRegistered = false;
        }
      }
    }
    this._revision++;
  }

  /**
   * Carbon AddMesh (cpp:510-669). Instances join an existing mesh with the same geometry, mesh index, shadow and reflection flags, areas (effect path, hash, batch type and range), SOF hull and locator set, and locator-set ownership (cpp:531-606): they are appended after its instances, the mesh's manager registrations are dropped, and the latch clears so they re-register. Otherwise a mesh is appended: the area ducks are normalized, the instance transforms copied with each instance's sphere index, mirroring and picking indices (cpp:625-636), CASTS_SHADOW plus one flag bit per area batch type stamped (cpp:651-667), and the latch cleared.
   *
   * @adapted no raw pointers: the (pointer, count) argument pairs are iterables, copied to arrays. Returns false when
   *   there are no areas or no instances and true otherwise, where Carbon returns void. Coerces geometryPath,
   *   sofHullName and sofLocatorSetName to strings, meshIndex, partTag and the instance indices to unsigned integers,
   *   reflectionMode to an integer and castsShadow to a boolean. Ours: the areas are built by _CreateArea before the
   *   merge test, which coerces their fields; a merged-into mesh's handles are set to null after removal, since no
   *   manager invalidates them by reference; the mesh keeps a castsShadow copy; the geometry request is _LoadGeometry;
   *   _revision is incremented.
   * @param {string} geometryPath - path of the geometry resource the mesh renders from
   * @param {boolean} castsShadow - whether the mesh casts shadows
   * @param {number} reflectionMode - the EntityComponents reflection mode
   * @param {number} meshIndex - index of the mesh within the geometry resource
   * @param {Iterable} areas - area ducks ({effect, batchType, areaIndex, areaCount})
   * @param {Iterable<Float32Array>} instanceTransforms - 16-value matrices; copied, not retained
   * @param {string} sofHullName - SOF hull the instances came from, for picking
   * @param {string} sofLocatorSetName - SOF locator set the instances came from, for picking
   * @param {number} partTag - modular owner shared by every appended instance
   * @param {Iterable} ownedLocatorSets - the part's hull-local EveLocatorSets, merged by the owner per instance
   * @param {Object|null} armorDamageShader - the part's armour damage Tr2Effect
   * @returns {boolean} false when no areas or no instances were supplied (nothing is added)
   * Carbon declaration: EveChildInstancedMeshes::AddMesh (trinity/trinity/Eve/SpaceObject/Children/EveChildInstancedMeshes.h:88).
   * @carbon
   */
  AddMesh(
    geometryPath,
    castsShadow,
    reflectionMode,
    meshIndex,
    areas,
    instanceTransforms,
    sofHullName,
    sofLocatorSetName,
    partTag = 0,
    ownedLocatorSets = [],
    armorDamageShader = null
  )
  {
    const sourceAreas = Array.from(areas);
    const sourceTransforms = Array.from(instanceTransforms);
    if (!sourceAreas.length || !sourceTransforms.length)
    {
      return false;
    }

    // Carbon cpp:530: the new mesh's index, which every instance's picking
    // hit decodes to.
    const pickingMeshIndex = this.meshes.length >>> 0;
    const normalizedAreas = sourceAreas.map(area => EveChildInstancedMeshes._CreateArea(area));
    // Carbon cpp:578-583 and 627-632: the per-instance record. IsMirrored is
    // Determinant( m ) < 0 (MatrixUtils.cpp:28-31); a transpose has the same
    // determinant, so gl-matrix's reads Carbon's bytes unchanged.
    const CreateInstance = (transform, sphereIndex, instanceMeshIndex, instanceIndex) =>
    {
      const instance = new EveChildInstancedMeshInstance();
      mat4.copy(instance.transform, transform);
      instance.sphereIndex = sphereIndex >>> 0;
      instance.mirrored = mat4.determinant(transform) < 0;
      instance.pickingMeshIndex = instanceMeshIndex >>> 0;
      instance.pickingInstanceIndex = instanceIndex >>> 0;
      return instance;
    };

    const path = String(geometryPath ?? "");
    const index = Number(meshIndex) >>> 0;
    const reflection = Number(reflectionMode) | 0;
    const hullName = String(sofHullName ?? "");
    const locatorSetName = String(sofLocatorSetName ?? "");
    const ownsLocatorSets = Array.from(ownedLocatorSets).length !== 0;

    // Carbon cpp:531-606: merge into the first matching mesh.
    for (let existingIndex = 0; existingIndex < this.meshes.length; existingIndex++)
    {
      const existing = this.meshes[existingIndex];
      if (existing.geometryPath !== path || existing.meshIndex !== index)
      {
        continue;
      }
      if (existing.flags.GetCastsShadow() !== !!castsShadow || existing.reflectionMode !== reflection)
      {
        continue;
      }
      if (existing.areas.length !== normalizedAreas.length)
      {
        continue;
      }
      let areasEqual = true;
      for (let i = 0; i < normalizedAreas.length; ++i)
      {
        const a = existing.areas[i];
        const b = normalizedAreas[i];
        if (a.effect.GetEffectPathName() !== b.effect.GetEffectPathName() || a.batchType !== b.batchType ||
          a.areaIndex !== b.areaIndex || a.areaCount !== b.areaCount)
        {
          areasEqual = false;
          break;
        }
        if (a.effectHash !== EveChildInstancedMeshes._GetEffectHash(b.effect))
        {
          areasEqual = false;
          break;
        }
      }
      if (!areasEqual)
      {
        continue;
      }
      if (!(existing.sofHullName === hullName && existing.sofLocatorSetName === locatorSetName))
      {
        continue;
      }
      if ((existing.ownedLocatorSets.length === 0) !== !ownsLocatorSets)
      {
        continue;
      }

      const existingCount = existing.instances.length;
      let instanceIndex = existingCount;
      for (let i = 0; i < sourceTransforms.length; ++i)
      {
        existing.instances.push(CreateInstance(sourceTransforms[i], existingCount + i, existingIndex, instanceIndex++));
        existing.partTags.push(Number(partTag) >>> 0);
      }
      existing.instanceSpheres.length = existing.instances.length;
      if (existing.sphereHandle !== null)
      {
        existing.sphereHandle.owner.RemoveBoundingSphereGroup(existing.sphereHandle);
        existing.sphereHandle = null;
      }
      const areasList = existing.areas;
      for (let i = 0; i < areasList.length; i++)
      {
        const area = areasList[i];
        if (area.meshGroupHandle !== null)
        {
          area.meshGroupHandle.owner.RemoveMeshGroup(area.meshGroupHandle);
          area.meshGroupHandle = null;
        }
      }
      if (existing.ownedLocatorSets.length && this.GetOwner())
      {
        this.GetOwner().InvalidateMergedLocators("structure");
      }
      this._allRegistered = false;
      this._audioGeometryDirty = true;
      this._revision++;
      return true;
    }

    const instances = sourceTransforms.map((transform, sphereIndex) => CreateInstance(transform, sphereIndex, pickingMeshIndex, sphereIndex));

    const mesh = new EveChildInstancedMesh();
    mesh.geometryPath = path;
    mesh.castsShadow = !!castsShadow;
    mesh.reflectionMode = reflection;
    mesh.meshIndex = index;
    mesh.areas = normalizedAreas;
    mesh.instances = instances;
    mesh.partTags = instances.map(() => Number(partTag) >>> 0);
    mesh.sofHullName = hullName;
    mesh.sofLocatorSetName = locatorSetName;
    mesh.ownedLocatorSets = Array.from(ownedLocatorSets);
    mesh.armorDamageShader = armorDamageShader;

    // In the list before its geometry is asked for, as Carbon's emplace_back (cpp:608): a loaded one rebuilds at once.
    this.meshes.push(mesh);
    this._LoadGeometry(mesh);

    // Carbon cpp:663-666: the owner merges this part's sets per instance.
    if (mesh.ownedLocatorSets.length && this.GetOwner())
    {
      this.GetOwner().InvalidateMergedLocators("structure");
    }
    // Carbon (cpp:651-658): the CASTS_SHADOW flag and one bit per area batch
    // type are stamped at add time; RENDER_IN_REFLECTION is refreshed each
    // async pass. cpp:667 clears the registration latch.
    if (mesh.castsShadow)
    {
      mesh.flags.SetCastsShadow(true);
    }
    const areasList = mesh.areas;
    for (let i = 0; i < areasList.length; i++)
    {
      const area = areasList[i];
      mesh.flags.AddBatchType(area.batchType);
    }
    this._allRegistered = false;
    this._audioGeometryDirty = true;
    this._revision++;
    return true;
  }

  /**
   * Requests a mesh's geometry. The first mesh here to use a geometry registers for its load; a later one takes the
   * vertex declaration the first has.
   * Carbon: the end of EveChildInstancedMeshes::AddMesh (trinity/trinity/Eve/SpaceObject/Children/EveChildInstancedMeshes.cpp:637-649).
   *
   * @adapted a method of its own, because an expired geometry is requested again by the next update.
   * @param {EveChildInstancedMesh} mesh A mesh in `meshes`.
   * @returns {void}
   */
  _LoadGeometry(mesh)
  {
    const geometry = blue.resMan.GetResource(mesh.geometryPath);
    mesh.SetGeometryResource(geometry);
    if (geometry)
    {
      const seenMesh = this.meshes.find(m => m !== mesh && m.GetGeometryResource() === geometry);
      if (seenMesh)
      {
        // Bug (EveChildInstancedMeshes.cpp:640-648; Carbon known defect CE-377): the declaration is the first mesh's
        // whatever its meshIndex, so with a geometry already loaded a mesh of another index keeps the wrong one.
        mesh.combinedVertexDeclaration = seenMesh.combinedVertexDeclaration;
      }
      else
      {
        geometry.AddNotifyTarget(this);
      }
    }
  }

  /**
   * Removes every instance owned by a modular part, dropping empty meshes and
   * invalidating manager registrations.
   *
   * @param {number} partTag The part tag whose instances are removed.
   * @returns {boolean} Whether any instance was removed.
   * @adapted JavaScript explicitly nulls manager handles after removal; Carbon invalidates
   *   them by reference.
   * @carbon
   */
  RemoveInstancesByPartTag(partTag)
  {
    const tag = Number(partTag) >>> 0;
    let changed = false;
    let removedOwnedLocators = false;
    for (let meshIndex = this.meshes.length - 1; meshIndex >= 0; meshIndex--)
    {
      const mesh = this.meshes[meshIndex];
      const keptInstances = [];
      const keptTags = [];
      for (let instanceIndex = 0; instanceIndex < mesh.instances.length; instanceIndex++)
      {
        const instanceTag = Number(mesh.partTags[instanceIndex] ?? 0) >>> 0;
        if (instanceTag === tag)
        {
          changed = true;
          continue;
        }
        keptInstances.push(mesh.instances[instanceIndex]);
        keptTags.push(instanceTag);
      }
      if (keptInstances.length === mesh.instances.length) continue;
      removedOwnedLocators ||= mesh.ownedLocatorSets.length !== 0;
      this._audioGeometryDirty = true;

      if (mesh.sphereHandle !== null)
      {
        this._meshManager.RemoveBoundingSphereGroup(mesh.sphereHandle);
        mesh.sphereHandle = null;
      }
      const areas = mesh.areas;
      for (let i = 0; i < areas.length; i++)
      {
        const area = areas[i];
        if (area.meshGroupHandle !== null)
        {
          this._meshManager.RemoveMeshGroup(area.meshGroupHandle);
          area.meshGroupHandle = null;
        }
      }
      if (keptInstances.length === 0)
      {
        this.meshes.splice(meshIndex, 1);
        // cpp:701-707: the last mesh using a geometry takes the notify target with it.
        const geometry = mesh.GetGeometryResource();
        if (geometry && !this.meshes.some(m => m.GetGeometryResource() === geometry))
        {
          geometry.RemoveNotifyTarget(this);
        }
        continue;
      }
      mesh.instances = keptInstances;
      mesh.partTags = keptTags;
      mesh.instanceSpheres.length = keptInstances.length;
      for (let instanceIndex = 0; instanceIndex < keptInstances.length; instanceIndex++)
      {
        keptInstances[instanceIndex].sphereIndex = instanceIndex;
      }
    }
    if (changed)
    {
      this._allRegistered = false;
      this._revision++;
    }
    // Carbon cpp:738-742: the part's damage overlay goes with it, and the
    // owner re-merges without the part's locators.
    if (this._partDamageOverlays.delete(tag))
    {
      const index = this._partDamageTags.indexOf(tag);
      this._partDamageTags.splice(index, 1);
      this._partDamageOverlayList.splice(index, 1);
    }
    if (removedOwnedLocators && this.GetOwner())
    {
      this.GetOwner().InvalidateMergedLocators("structure");
    }
    return changed;
  }

  /**
   * Contributes every instance of every mesh to the owner's merged raycast set
   * (Carbon EveChildInstancedMeshes.cpp:1514-1559): the type-matching areas
   * are appended ONCE per mesh and shared by all of that mesh's instance
   * records via areaStart/areaCount; meshes with no matching areas contribute
   * nothing. Carbon row-vector instanceTransform * parentTransform maps to
   * gl-matrix multiply(out, parentTransform, instanceTransform).
   *
   * @param {number} type The TriBatchType of the areas to collect.
   * @param {mat4} parentTransform The parent's transform, composed with each instance transform.
   * @param {Array} out Receives one geometry record per instance.
   * @param {Array} areaPool Receives each mesh's matching areas once.
   * @implemented
   * @carbon
   */
  CollectOwnedGeometry(type, parentTransform, out, areaPool)
  {
    const meshes = this.meshes;
    for (let i = 0; i < meshes.length; i++)
    {
      const mesh = meshes[i];
      const geometry = mesh.GetGeometryResource();
      if (!geometry || !mesh.instances.length) continue;

      const areaStart = areaPool.length;
      const areas = mesh.areas;
      for (let j = 0; j < areas.length; j++)
      {
        const area = areas[j];
        if (area.batchType !== type) continue;
        areaPool.push({
          index: area.areaIndex,
          count: area.areaCount,
          alphaCutout: !!area.alphaCutout,
          reversed: !!area.reversed
        });
      }
      const areaCount = areaPool.length - areaStart;
      if (areaCount === 0) continue;

      const instances = mesh.instances;
      for (let j = 0; j < instances.length; j++)
      {
        const instance = instances[j];
        const childToObject = mat4.create();
        mat4.multiply(childToObject, parentTransform, instance.transform);
        out.push({ geometry, childToObject, areaStart, areaCount });
      }
    }
  }

  /**
   * Contributes each part's owned locator sets once per instance, tagged with
   * that instance's part (Carbon EveChildInstancedMeshes.cpp:1561-1583).
   * Carbon row-vector instanceTransform * parentTransform maps to gl-matrix
   * multiply(out, parentTransform, instanceTransform).
   *
   * @param {mat4} parentTransform The parent's transform, composed with each instance transform.
   * @param {Array} out Receives one locator-set record per instance and owned set.
   * @implemented
   * @carbon
   */
  CollectOwnedLocatorSets(parentTransform, out)
  {
    const meshes = this.meshes;
    for (let i = 0; i < meshes.length; i++)
    {
      const mesh = meshes[i];
      const ownedLocatorSets = mesh.ownedLocatorSets;
      for (let j = 0; j < ownedLocatorSets.length; j++)
      {
        const sets = ownedLocatorSets[j];
        if (!sets || !sets.GetLocators().length) continue;
        for (let index = 0; index < mesh.instances.length; index++)
        {
          const childToObject = mat4.create();
          mat4.multiply(childToObject, parentTransform, mesh.instances[index].transform);
          out.push({ childToObject, owner: this, partTag: mesh.partTags[index], sets });
        }
      }
    }
  }

  /**
   * Returns a part's damage overlay, or null while it has none (Carbon cpp:1585-1588).
   *
   * @param {number} partTag The part tag.
   * @returns {EveDamageOverlay|null} The part's damage overlay, or null.
   * @implemented
   * @carbon
   */
  GetPartDamageOverlay(partTag)
  {
    return this._FindPartDamageOverlay(partTag);
  }

  /**
   * Creates a part's damage overlay when it does not yet exist (Carbon cpp:1590-1597).
   *
   * @param {number} partTag The part tag.
   * @implemented
   * @carbon
   */
  CreatePartDamageOverlay(partTag)
  {
    if (!this._partDamageOverlays.has(partTag))
    {
      const overlay = new EveDamageOverlay();
      this._partDamageOverlays.set(partTag, overlay);
      this._partDamageTags.push(partTag);
      this._partDamageOverlayList.push(overlay);
    }
  }

  /**
   * Returns the armour damage shader of the mesh carrying a part (Carbon cpp:1599-1606).
   *
   * @param {number} partTag The part tag.
   * @returns {object|null} The armor damage shader of the mesh carrying the part, or null.
   * @implemented
   * @carbon
   */
  GetPartArmorDamageShaderEffect(partTag)
  {
    const found = this._FindMeshByPartTag(partTag);
    return found ? found.armorDamageShader : null;
  }

  /**
   * Writes the part-local pose of one of a part's damage locators. Shared
   * instances carry no skeleton, so the pose is the authored one (Carbon
   * cpp:1608-1622 passes a null animation updater).
   *
   * @param {number} partTag The part tag.
   * @param {number} index Index of the locator in the part's damage locators.
   * @param {vec3} position Receives the part-local locator position.
   * @param {vec3} direction Receives the part-local locator direction.
   * @returns {boolean} True when the pose was written.
   * @implemented
   * @carbon
   */
  GetPartDamageLocatorAnimatedLocal(partTag, index, position, direction)
  {
    const found = this._FindMeshByPartTag(partTag);
    if (!found) return false;
    const locators = FindDamageLocators(found.ownedLocatorSets);
    if (!locators || index < 0 || index >= locators.length) return false;
    EveGetLocatorPose(position, direction, null, locators[index]);
    return true;
  }

  /**
   * Overwrites the transform and mirroring of every instance owned by a modular part with an
   * ABSOLUTE new transform (Carbon EveChildInstancedMeshes.cpp:744-767,
   * PLAT-11963). No handle teardown - the per-frame async pass refreshes the
   * cull spheres from the live transforms - but a part that owns locators
   * invalidates the owner's merged set. The per-part filter lives HERE, not at
   * the call site (the shared child carries many parts' instances).
   *
   * @param {number} partTag The part tag whose instances are moved.
   * @param {vec3} translation The new translation.
   * @param {quat} rotation The new rotation.
   * @param {vec3} scale The new scale.
   * @implemented
   * @carbon
   */
  SetInstanceTransformByPartTag(partTag, translation, rotation, scale)
  {
    const tag = Number(partTag) >>> 0;
    const transform = mat4.fromRotationTranslationScale(mat4.create(), rotation, translation, scale);
    // Carbon cpp:748: IsMirrored( m ), Determinant( m ) < 0.
    const mirrored = mat4.determinant(transform) < 0;
    let movedOwnedLocators = false;
    const meshes = this.meshes;
    for (let i = 0; i < meshes.length; i++)
    {
      const mesh = meshes[i];
      for (let index = 0; index < mesh.instances.length; index++)
      {
        if ((Number(mesh.partTags[index] ?? 0) >>> 0) === tag)
        {
          mat4.copy(mesh.instances[index].transform, transform);
          mesh.instances[index].mirrored = mirrored;
          movedOwnedLocators ||= mesh.ownedLocatorSets.length !== 0;
          this._audioGeometryDirty = true;
        }
      }
    }
    // Carbon cpp:763-766: moved part-owned locators are re-merged.
    if (movedOwnedLocators && this.GetOwner())
    {
      this.GetOwner().InvalidateMergedLocators("partMoved");
    }
  }

  /**
   * Returns one [translation, rotation, scale] decomposition per instance of a
   * mesh (Carbon EveChildInstancedMeshes.cpp:947-972, script-exposed tooling);
   * each comes from DecomposeMirrorAware on the instance's world transform
   * (cpp:962), so a mirrored instance answers a negative X scale.
   *
   * @param {number} meshId Index of the mesh.
   * @returns {Array<{translation: vec3, rotation: quat, scale: vec3}>} One decomposition per instance.
   * @adapted Returns {translation, rotation, scale} objects for Carbon's Python tuples and throws RangeError for IndexError.
   */
  GetInstancesTransforms(meshId)
  {
    const index = Number(meshId) >>> 0;
    if (index >= this.meshes.length)
    {
      throw new RangeError("Mesh index out of range");
    }
    return this.meshes[index].instances.map(instance =>
    {
      const translation = vec3.create();
      const rotation = quat.create();
      const scale = vec3.create();
      mat4.decomposeMirrorAware(instance.transform, rotation, translation, scale);
      return { translation, rotation, scale };
    });
  }

  /**
   * Drops every mesh and clears the hasUpdated stamp so nothing re-registers
   * until another update pass runs; registration handles are NOT released here,
   * so call UnregisterFromMeshManager first when a manager still holds them.
   *
   * @adapted
   */
  Clear()
  {
    this.meshes.length = 0;
    this.hasUpdated = false;
    this._revision++;
  }

  /**
   * Decodes a picking area id back to the SOF locator it came from.
   *
   * @implemented
   * @param {number} areaId - mesh ordinal in the high 16 bits, locator index in the low 16 (the pairing AddMeshesToManager registers)
   * @returns {Array|null} [sofHullName, sofLocatorSetName, locatorIndex], or null when the mesh is unknown or carries no SOF hull name
   */
  GetSofSourceLocator(areaId)
  {
    const value = Number(areaId) >>> 0;
    const mesh = this.meshes[value >>> 16];
    if (!mesh || !mesh.sofHullName)
    {
      return null;
    }
    return [mesh.sofHullName, mesh.sofLocatorSetName, value & 0xffff];
  }

  /**
   * Number of meshes currently held.
   *
   * @returns {number} The number of meshes.
   * @implemented
   */
  GetMeshCount()
  {
    return this.meshes.length;
  }

  /**
   * Reports one mesh's authoring state as a positional tuple (Carbon's multiple out-params).
   *
   * @adapted no Python here: the 7-tuple is an array and the IndexError a RangeError. Coerces meshId to an unsigned
   *   integer.
   * @param {number} meshId - mesh index; RangeError when out of range
   * @returns {Array} [geometryPath, geometryResource, meshIndex, castsShadow, reflectionMode, areaCount, instanceCount]
   */
  GetMeshInfo(meshId)
  {
    const mesh = EveChildInstancedMeshes._GetMesh(this.meshes, meshId);
    return [
      mesh.geometryPath,
      mesh.GetGeometryResource(),
      mesh.meshIndex,
      mesh.flags.GetCastsShadow(),
      mesh.reflectionMode,
      mesh.areas.length,
      mesh.instances.length
    ];
  }

  /**
   * Reports one area of one mesh as a positional tuple (Carbon's multiple out-params).
   *
   * @adapted no Python here: the 4-tuple is an array and the IndexError a RangeError. Coerces meshId and areaId to
   *   unsigned integers.
   * @param {number} meshId - mesh index; RangeError when out of range
   * @param {number} areaId - area index within that mesh; RangeError when out of range
   * @returns {Array} [effect, batchType, areaIndex, areaCount] - the effect is the live reference
   */
  GetAreaInfo(meshId, areaId)
  {
    const mesh = EveChildInstancedMeshes._GetMesh(this.meshes, meshId);
    const index = Number(areaId) >>> 0;
    if (index >= mesh.areas.length)
    {
      throw new RangeError(`EveChildInstancedMeshes area index ${index} is out of range`);
    }
    const area = mesh.areas[index];
    return [area.effect, area.batchType, area.areaIndex, area.areaCount];
  }

  /**
   * Whether the given mesh is currently displayed; throws RangeError for an
   * unknown mesh index.
   *
   * @param {number} meshId Index of the mesh.
   * @returns {boolean} Whether the mesh is displayed.
   * @adapted no Python here: returns a boolean, and the IndexError is a RangeError. Coerces meshId to an unsigned
   *   integer.
   */
  GetMeshDisplay(meshId)
  {
    return EveChildInstancedMeshes._GetMesh(this.meshes, meshId).display;
  }

  /**
   * Carbon EveChildInstancedMeshes::SetMeshDisplay (cpp:1036-1064): a toggle
   * clears the latch; turning a mesh OFF eagerly removes its sphere and
   * mesh-group handles - which is why AddMeshesToManager's display-off skip
   * does NOT clear the latch (the handles are already gone).
   *
   * @param {number} meshId Index of the mesh.
   * @param {boolean} display Whether the mesh is displayed.
   * @adapted Handle invalidation after removal is explicit (Carbon's DataHandle is
   *   invalidated by the manager by reference).
   */
  SetMeshDisplay(meshId, display)
  {
    const mesh = EveChildInstancedMeshes._GetMesh(this.meshes, meshId);
    const next = !!display;
    if (mesh.display !== next)
    {
      mesh.display = next;
      this._allRegistered = false;
      if (!next)
      {
        if (mesh.sphereHandle !== null)
        {
          this._meshManager.RemoveBoundingSphereGroup(mesh.sphereHandle);
          mesh.sphereHandle = null;
        }
        const areas = mesh.areas;
        for (let i = 0; i < areas.length; i++)
        {
          const area = areas[i];
          if (area.meshGroupHandle !== null)
          {
            this._meshManager.RemoveMeshGroup(area.meshGroupHandle);
            area.meshGroupHandle = null;
          }
        }
      }
      this._revision++;
    }
  }

  /**
   * Returns whether one instanced mesh inherits parent overlay effects.
   *
   * @param {number} meshId Index of the mesh.
   * @returns {boolean} Whether the mesh inherits parent overlay effects.
   * @implemented
   */
  GetMeshInheritOverlayEffects(meshId)
  {
    return EveChildInstancedMeshes._GetMesh(this.meshes, meshId).inheritOverlayEffects;
  }

  /**
   * Enables or disables parent-overlay inheritance for one mesh.
   *
   * @param {number} meshId Index of the mesh.
   * @param {boolean} inherit Whether the mesh inherits parent overlay effects.
   * @implemented
   */
  SetMeshInheritOverlayEffects(meshId, inherit)
  {
    const mesh = EveChildInstancedMeshes._GetMesh(this.meshes, meshId);
    const next = !!inherit;
    if (mesh.inheritOverlayEffects === next) return;

    mesh.inheritOverlayEffects = next;
    this._allRegistered = false;
    const areas = mesh.areas;
    for (let i = 0; i < areas.length; i++)
    {
      const area = areas[i];
      if (area.meshGroupHandle === null) continue;
      this._meshManager.RemoveMeshGroup(area.meshGroupHandle);
      area.meshGroupHandle = null;
    }
  }

  /**
   * Adds an overlay effect owned by one instanced mesh.
   *
   * @param {number} meshId Index of the mesh.
   * @param {object} overlayEffect The overlay effect to add; null throws.
   * @implemented
   */
  AddMeshOverlayEffect(meshId, overlayEffect)
  {
    if (!overlayEffect) throw new TypeError("overlayEffect must not be null");
    EveChildInstancedMeshes._GetMesh(this.meshes, meshId).ownOverlayEffects.push(overlayEffect);
  }

  /**
   * Removes an overlay effect owned by one instanced mesh.
   *
   * @param {number} meshId Index of the mesh.
   * @param {object} overlayEffect The overlay effect to remove.
   * @implemented
   */
  RemoveMeshOverlayEffect(meshId, overlayEffect)
  {
    const overlays = EveChildInstancedMeshes._GetMesh(this.meshes, meshId).ownOverlayEffects;
    const index = overlays.indexOf(overlayEffect);
    if (index !== -1) overlays.splice(index, 1);
  }

  /**
   * Removes every overlay effect owned by one instanced mesh.
   *
   * @param {number} meshId Index of the mesh.
   * @implemented
   */
  ClearMeshOverlayEffects(meshId)
  {
    EveChildInstancedMeshes._GetMesh(this.meshes, meshId).ownOverlayEffects.length = 0;
  }

  /**
   * Returns the number of overlay effects owned by one instanced mesh.
   *
   * @param {number} meshId Index of the mesh.
   * @returns {number} The number of overlay effects the mesh owns.
   * @implemented
   */
  GetMeshOverlayEffectCount(meshId)
  {
    return EveChildInstancedMeshes._GetMesh(this.meshes, meshId).ownOverlayEffects.length;
  }

  /**
   * Returns a detached snapshot of one mesh - instance transforms cloned, areas
   * shallow-copied, geometry resource shared by reference - so callers can read
   * it without touching live registration state.
   *
   * @param {number} meshId Index of the mesh.
   * @returns {object} A detached copy of the mesh.
   * @adapted
   */
  GetMeshData(meshId)
  {
    const mesh = EveChildInstancedMeshes._GetMesh(this.meshes, meshId);
    return EveChildInstancedMeshes._CloneMesh(mesh);
  }

  /**
   * Monotonic counter bumped by every structural change (AddMesh, Clear,
   * SetMeshDisplay, SetShaderOption), for consumers caching
   * derived data.
   *
   * @returns {number} The structural revision counter.
   * @implemented
   */
  GetRevision()
  {
    return this._revision;
  }

  /**
   * Reports whether any active own or inherited overlay has a transparent pass.
   *
   * @returns {boolean} True when an active overlay has a transparent area.
   * @implemented
   * @carbon
   */
  HasTransparentBatches()
  {
    const parentOverlays = this._parentOverlayEffects;
    if (parentOverlays !== null)
    {
      for (let i = 0; i < parentOverlays.length; i++)
      {
        const overlay = parentOverlays[i];
        if (this._AnyMeshInheritsOverlayEffects() && overlay.HasTransparentArea()) return true;
      }
    }
    const meshes = this.meshes;
    for (let i = 0; i < meshes.length; i++)
    {
      const mesh = meshes[i];
      const ownOverlayEffects = mesh.ownOverlayEffects;
      for (let j = 0; j < ownOverlayEffects.length; j++)
      {
        const overlay = ownOverlayEffects[j];
        if (overlay.HasTransparentArea()) return true;
      }
    }
    return false;
  }

  /**
   * Returns the squared camera distance used to sort transparent overlays.
   *
   * @returns {number} Distance from the view position to the child's world position.
   * @implemented
   * @carbon
   */
  GetSortValue()
  {
    const viewPosition = Tr2Renderer.GetViewPosition();
    const dx = viewPosition[0] - this.worldTransform[12];
    const dy = viewPosition[1] - this.worldTransform[13];
    const dz = viewPosition[2] - this.worldTransform[14];
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  /**
   * Exposes stable per-instance CPU record pairs for this frame's overlay batches.
   *
   * @param {object|null} [_accumulator] The batch accumulator; unused.
   * @returns {{vs: object, ps: object}|null} The first overlay pod's records, or null when there are no overlay draws.
   * @adapted Ours: the frame pod is the { vs, ps } record each pod keeps over its persistent records, not an
   *   accumulator allocation, so the accumulator is unused and optional and Carbon's return of the first pod on a
   *   failed allocation is absent.
   * @carbon
   */
  GetPerObjectData(_accumulator = null)
  {
    if ((!this._parentOverlayEffects || !this._AnyMeshInheritsOverlayEffects()) &&
      !this._HasAnyOwnOverlayEffects() && this._partDamageOverlays.size === 0) return null;

    let first = null;
    const meshes = this.meshes;
    for (let i = 0; i < meshes.length; i++)
    {
      const mesh = meshes[i];
      if (!mesh.overlayPods) continue;
      if (!mesh.display || !this._MeshNeedsOverlayPods(mesh))
      {
        const overlayPods = mesh.overlayPods;
        for (let j = 0; j < overlayPods.length; j++)
        {
          const pod = overlayPods[j];
          pod.framePod = null;
        }
        continue;
      }
      const overlayPods = mesh.overlayPods;
      for (let j = 0; j < overlayPods.length; j++)
      {
        const pod = overlayPods[j];
        pod.framePod = pod.record;
        first ??= pod.framePod;
      }
    }
    return first;
  }

  /**
   * Emits child-owned then inherited overlays per visible instance and LOD.
   *
   * @param {object} batches The batch accumulator that receives the overlay batches.
   * @param {number} batchType The TriBatchType being collected.
   * @param {object|null} _perObjectData Per-object data; unused, each instance uses its own pod.
   * @param {number} [reason] The Tr2RenderReason.
   * @returns {boolean} Whether any batch was committed.
   * @adapted Ours: asks the geometry IsGood as its owner, which renews the resource link. Returns whether any batch was
   *   committed where Carbon returns void. The LOD is passed to EveMeshOverlayEffect's emit functions with the geometry
   *   and mesh index, and Carbon's skip of an instance whose LOD is null or has no valid allocations is not made here.
   *   Sets overlayAreaBlocksBuilt itself, which Carbon's RebuildOverlayAreaBlocks does.
   * @carbon
   */
  GetBatches(
    batches,
    batchType,
    _perObjectData,
    reason = Tr2RenderReason.TR2RENDERREASON_NORMAL)
  {
    if (!this.hasUpdated) return false;
    let committed = false;

    const meshes = this.meshes;
    for (let i = 0; i < meshes.length; i++)
    {
      const mesh = meshes[i];
      const inherited = this._parentOverlayEffects && mesh.inheritOverlayEffects
        ? this._parentOverlayEffects
        : null;
      const hasDamageOverlays = this._MeshHasDamageOverlays(mesh);
      if ((inherited === null && !mesh.ownOverlayEffects.length && !hasDamageOverlays) ||
        !mesh.display || !mesh.overlayPods) continue;
      if (reason === Tr2RenderReason.TR2RENDERREASON_REFLECTION && !EntityComponents.shouldReflect(mesh.reflectionMode)) continue;

      const geometry = mesh.GetGeometryResource();
      if (!geometry || !geometry.IsGood(this)) continue;
      if (!mesh.overlayAreaBlocksBuilt)
      {
        EveChildInstancedMeshes.rebuildOverlayAreaBlocks(mesh);
        mesh.overlayAreaBlocksBuilt = true;
      }

      for (let index = 0; index < mesh.overlayPods.length; index++)
      {
        const pod = mesh.overlayPods[index];
        if (!pod.framePod) continue;
        const sphere = mesh.instanceSpheres[index];
        if (!this._lastCameraFrustum.IsSphereVisible__CenterRadius(sphere.center, sphere.radius)) continue;

        const screenSize = this._lastCameraFrustum.GetPixelSizeAccrossEst__CenterRadius(sphere.center, sphere.radius) * this._lastInvLodFactor;
        const lod = geometry.GetMeshLod__ScreenSize(mesh.meshIndex, screenSize);
        const reverseWinding = mesh.instances[index].mirrored;

        // Carbon cpp:1490-1501: the part's damage pass comes first, under
        // its own and the inherited overlays.
        if (hasDamageOverlays)
        {
          const damageOverlay = this._FindPartDamageOverlay(mesh.partTags[index]);
          const damageShader = damageOverlay ? damageOverlay.GetArmorDamageShader(batchType) : null;
          if (damageShader)
          {
            committed = EveMeshOverlayEffect.emitDamageOverlayBatches(
              batches, pod.framePod, damageShader,
              mesh.overlayAreaBlocks, geometry, mesh.meshIndex, lod, reverseWinding) || committed;
          }
        }
        if (mesh.ownOverlayEffects.length)
        {
          committed = EveMeshOverlayEffect.emitOverlayBatches(
            batches, pod.framePod, batchType, mesh.ownOverlayEffects,
            mesh.overlayAreaBlocks, geometry, mesh.meshIndex, lod, reverseWinding) || committed;
        }
        if (inherited !== null)
        {
          committed = EveMeshOverlayEffect.emitOverlayBatches(
            batches, pod.framePod, batchType, inherited,
            mesh.overlayAreaBlocks, geometry, mesh.meshIndex, lod, reverseWinding) || committed;
        }
      }
    }
    return committed;
  }

  /**
   * Carbon EveChildInstancedMeshes::RegisterComponents (cpp:56-63):
   * unconditional InstancedMeshProvider + ShadowCaster leaf
   * self-registration.
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry)
    {
      registry.RegisterComponent(EveComponentType.InstancedMeshProvider, this);
      registry.RegisterComponent(EveComponentType.ShadowCaster, this);
    }
  }

  /**
   * Carbon EveChildInstancedMeshes::UnRegisterComponents (cpp:65-69)
   * unregisters the audio geometry and calls UnregisterFromMeshManager; own components were already removed by
   * EveEntity::UnRegister (EveEntity.cpp:90).
   *
   * @implemented
   * @carbon
   */
  UnRegisterComponents()
  {
    this._UnregisterAudioGeometry();
    this.UnregisterFromMeshManager();
  }

  /**
   * Carbon EveChildInstancedMeshes::UpdateAudioGeometry (cpp:71-120): with
   * audio geometry allowed and the
   * "eveIsAudioOcclusionGeometryEnabled" setting on, keeps one occluder per
   * instance registered with carbon-audio. The occluders are rebuilt when the
   * instances changed, and updated when the child moved or a geometry was
   * still loading; otherwise the audio geometry is unregistered.
   *
   * @implemented
   * @param {boolean} allowAudioGeometry Whether the parent lets this child occlude audio.
   * @returns {void}
   * @carbon
   */
  _UpdateAudioGeometry(allowAudioGeometry)
  {
    if (!allowAudioGeometry || !TriGeometryRes.eveIsAudioOcclusionGeometryEnabled)
    {
      this._UnregisterAudioGeometry();
      return;
    }

    const moved = !mat4.exactEquals(this._audioWorldTransform, this.worldTransform);
    if (!this._audioGeometryDirty && !this._audioGeometryPending && !moved)
    {
      return;
    }

    if (this._audioGeometryDirty)
    {
      let count = 0;
      for (let i = 0; i < this.meshes.length; ++i)
      {
        count += this.meshes[i].instances.length;
      }

      // std::vector::resize (cpp:92): the instances past the new size end, which releases each occluder, and new
      // ones are default-constructed.
      for (let i = count; i < this._audioInstances.length; ++i)
      {
        blue.desMan.FinalDelete(this._audioInstances[i]);
      }
      this._audioInstances.length = Math.min(this._audioInstances.length, count);
      while (this._audioInstances.length < count)
      {
        this._audioInstances.push(new EveChildInstancedMeshAudioInstance());
      }

      let slot = 0;
      for (let meshIndex = 0; meshIndex < this.meshes.length; ++meshIndex)
      {
        const instances = this.meshes[meshIndex].instances;
        for (let instanceIndex = 0; instanceIndex < instances.length; ++instanceIndex)
        {
          const audioInstance = this._audioInstances[slot++];
          audioInstance.mesh = meshIndex;
          mat4.copy(audioInstance.localTransform, instances[instanceIndex].transform);
        }
      }
      this._audioGeometryDirty = false;
    }

    if (!this._audioGeometry)
    {
      this._audioGeometry = EveAudioOccluder.createAudioGeometry();
    }

    mat4.copy(this._audioWorldTransform, this.worldTransform);
    this._audioGeometryPending = false;
    for (let i = 0; i < this._audioInstances.length; ++i)
    {
      const audioInstance = this._audioInstances[i];
      const mesh = this.meshes[audioInstance.mesh];
      const geometry = mesh.GetGeometryResource();
      this._audioGeometryPending ||= geometry !== null && geometry.IsLoading();
      // Carbon localTransform * m_worldTransform (row vectors): gl-matrix takes the operands swapped.
      mat4.multiply(AUDIO_WORLD_SCRATCH, this.worldTransform, audioInstance.localTransform);
      audioInstance.occluder.Update(this._audioGeometry, geometry, mesh.meshIndex, AUDIO_WORLD_SCRATCH);
    }
  }

  /**
   * Carbon EveChildInstancedMeshes::UnregisterAudioGeometry (cpp:122-126):
   * ends every audio instance, which releases its occluder's registration,
   * and marks the instances for a rebuild.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  _UnregisterAudioGeometry()
  {
    for (let i = 0; i < this._audioInstances.length; ++i)
    {
      blue.desMan.FinalDelete(this._audioInstances[i]);
    }
    this._audioInstances.length = 0;
    this._audioGeometryDirty = true;
  }

  /**
   * Unregisters the audio geometry, then from the mesh manager, and stops listening for the geometries.
   * Carbon: ~EveChildInstancedMeshes (trinity/trinity/Eve/SpaceObject/Children/EveChildInstancedMeshes.cpp:30-53).
   *
   * @adapted the raytracing meshes Carbon deletes here (cpp:45-52) are not ported; a geometry two meshes share is
   *   removed twice, which does nothing the second time, where Carbon looks for the first (cpp:38-39).
   * @returns {void}
   */
  _Destructor()
  {
    this._UnregisterAudioGeometry();
    this.UnregisterFromMeshManager();
    const meshes = this.meshes;
    for (let i = 0; i < meshes.length; i++)
    {
      const mesh = meshes[i];
      const geometry = mesh.GetGeometryResource();
      if (geometry)
      {
        geometry.RemoveNotifyTarget(this);
      }
    }
  }

  /**
   * Carbon EveChildInstancedMeshes::UnregisterFromMeshManager (cpp:128-153):
   * every registered mesh-group / sphere-group / per-object handle is removed
   * through the manager that issued the opaque handles, then the latch clears.
   *
   * @adapted Handle invalidation after removal is explicit (Carbon's DataHandle is
   *   invalidated by the manager by reference).
   * @carbon
   */
  UnregisterFromMeshManager()
  {
    const meshes = this.meshes;
    for (let i = 0; i < meshes.length; i++)
    {
      const mesh = meshes[i];
      const areas = mesh.areas;
      for (let j = 0; j < areas.length; j++)
      {
        const area = areas[j];
        if (area.meshGroupHandle !== null)
        {
          this._meshManager.RemoveMeshGroup(area.meshGroupHandle);
          area.meshGroupHandle = null;
        }
      }
      if (mesh.sphereHandle !== null)
      {
        this._meshManager.RemoveBoundingSphereGroup(mesh.sphereHandle);
        mesh.sphereHandle = null;
      }
    }
    if (this._perObjectDataHandle !== null)
    {
      this._meshManager.RemovePerObjectData(this._perObjectDataHandle);
      this._perObjectDataHandle = null;
    }
    if (this._perObjectDataNoClipHandle !== null)
    {
      this._meshManager.RemovePerObjectData(this._perObjectDataNoClipHandle);
      this._perObjectDataNoClipHandle = null;
    }
    this._meshManager = null;
    this._allRegistered = false;
  }

  /**
   * Carbon: EveChildInstancedMeshes::ReleaseResources (trinity/trinity/Eve/SpaceObject/Children/EveChildInstancedMeshes.cpp:1106-1112).
   * @implemented
   * @param {number} storage Native storage mask.
   * @carbon
   */
  ReleaseResources(storage)
  {
    if (storage & TriStorageFlags.TRISTORAGE_MANAGEDMEMORY) this.UnregisterFromMeshManager();
  }

  /**
   * Carbon: EveChildInstancedMeshes::OnPrepareResources (trinity/trinity/Eve/SpaceObject/Children/EveChildInstancedMeshes.cpp:1114-1117).
   * @implemented
   * @returns {boolean} True; normal manager collection restores registration handles.
   * @carbon
   */
  _OnPrepareResources()
  {
    return true;
  }

  /**
   * Carbon EveChildInstancedMeshes::AddMeshesToManager (cpp:813-900), the
   * InstancedMeshProvider entry the engine's CollectMeshes drives
   * (EveInstancedMeshManager.cpp:116-118; scene EveSpaceScene.cpp:1375).
   * Contract quirks preserved: nothing registers before the first update
   * pass (cpp:815-818); switching managers - read off the per-object handle's
   * owner - tears EVERYTHING down BEFORE the latch early-out (cpp:819-826);
   * the no-clip per-object record registers inside the mesh loop, after a
   * mesh passes the readiness checks (cpp:861-864); the latch is set optimistically and
   * cleared by ANY not-ready mesh/area so the per-frame caller retries until
   * geometry streams in - EXCEPT display-off meshes, which skip WITHOUT
   * clearing it (their handles were already removed by SetMeshDisplay);
   * handles are add-once (partial re-registration after SetShaderOption /
   * display toggles); an area-level effect failure clears the latch while
   * the mesh's sphere group STAYS registered (Carbon's asymmetry);
   * pickingOwnerIndex is the mesh ordinal (pairs with GetSofSourceLocator's
   * meshIndex<<16 decode).
   *
   * @param {object} manager The EveInstancedMeshManager the meshes register with.
   * @adapted Collection renews JS device residency. Manager allocation returns opaque handles instead of filling native output
   *   parameters, and the JavaScript object is the picking owner.
   * @carbon
   */
  AddMeshesToManager(manager)
  {
    this.KeepAlive();
    if (!this.hasUpdated)
    {
      return;
    }
    // Carbon cpp:819: the manager switch is read off the per-object handle's owner.
    if (this._perObjectDataHandle !== null && this._perObjectDataHandle.owner !== manager)
    {
      this.UnregisterFromMeshManager();
    }
    if (this._allRegistered)
    {
      return;
    }

    this._meshManager = manager;

    if (this._perObjectDataHandle === null)
    {
      this._perObjectDataHandle = manager.AddPerObjectData(this._perObjectData);
    }

    this._allRegistered = true;
    for (let meshIndex = 0; meshIndex < this.meshes.length; meshIndex++)
    {
      const mesh = this.meshes[meshIndex];
      if (!mesh.display)
      {
        continue;
      }
      const geometry = mesh.GetGeometryResource();
      // Carbon cpp:840-844: no geometry or no combined declaration yet.
      if (!geometry || mesh.combinedVertexDeclaration === Tr2EffectStateManager.Unknown)
      {
        this._allRegistered = false;
        continue;
      }
      // cpp:845-849.
      if (!geometry.IsGood(this))
      {
        this._allRegistered = false;
        continue;
      }
      if (!mesh.instances.length)
      {
        this._allRegistered = false;
        continue;
      }
      if (mesh.instances.length !== mesh.instanceSpheres.length)
      {
        this._allRegistered = false;
        continue;
      }

      // Carbon cpp:861-864: the no-clip record registers inside the loop, for
      // the first mesh that is ready to register and opts out of the clip.
      if (!mesh.inheritOverlayEffects && this._perObjectDataNoClipHandle === null)
      {
        this._perObjectDataNoClipHandle = manager.AddPerObjectData(this._perObjectDataNoClip);
      }

      if (mesh.sphereHandle === null)
      {
        mesh.sphereHandle = manager.AddBoundingSphereGroup(
          mesh.worldBoundingSphere,
          mesh.flags,
          mesh.instanceSpheres,
          mesh.instanceSpheres.length
        );
      }

      const areas = mesh.areas;
      for (let i = 0; i < areas.length; i++)
      {
        const area = areas[i];
        if (area.meshGroupHandle !== null)
        {
          continue;
        }
        // Asked before registering: renews it, and a not-good effect retries later.
        if (!area.effect || !area.effect.IsGood())
        {
          this._allRegistered = false;
          continue;
        }
        area.meshGroupHandle = manager.AddMeshGroup__StaticPerInstanceData(
          geometry,
          mesh.combinedVertexDeclaration,
          area.batchType,
          mesh.meshIndex,
          area.areaIndex,
          area.areaCount,
          area.reversed,
          area.effect,
          area.effectHash,
          mesh.inheritOverlayEffects ? this._perObjectDataHandle : this._perObjectDataNoClipHandle,
          mesh.sphereHandle,
          mesh.instances,
          mesh.instances.length,
          this,
          meshIndex
        );
      }
    }
  }

  /**
   * Carbon EveChildInstancedMeshes::IsCastingShadow (cpp:155-158) always
   * returns false (instanced shadows cull per instance group); presence
   * satisfies the "ShadowCaster" duck contract.
   *
   * @param {...*} _args Shadow query arguments; unused.
   * @returns {boolean} Always false.
   * @implemented
   * @carbon
   */
  IsCastingShadow__ShadowFrustum(..._args)
  {
    return false;
  }

  /**
   * Carbon EveChildInstancedMeshes::GetShadowBatches (cpp:160-162) is an
   * intentional no-op (the instanced mesh manager emits the batches).
   *
   * @param {...*} _args Shadow batch arguments; unused.
   * @implemented
   * @carbon
   */
  GetShadowBatches(..._args)
  {
  }

  /**
   * Carbon EveChildInstancedMeshes::GetShadowPerObjectData (cpp:164-167)
   * returns null (per-object data flows through the mesh manager).
   *
   * @param {...*} _args Shadow per-object data arguments; unused.
   * @returns {null} Always null.
   * @implemented
   * @carbon
   */
  GetShadowPerObjectData(..._args)
  {
    return null;
  }

  /**
   * Resolves a mesh index against the list, throwing RangeError rather than
   * returning undefined so every public accessor fails loudly.
   */
  /**
   * Carbon's static EveChildInstancedMeshes::RebuildOverlayAreaBlocks( Mesh& ) (cpp:1336-1360):
   * rebuilds the mesh's own two cached overlay block lists from its authored area descriptors.
   *
   * @param {EveChildInstancedMesh} mesh The mesh whose overlay area blocks are rebuilt.
   * @carbon
   */
  static rebuildOverlayAreaBlocks(mesh)
  {
    const out = mesh.overlayAreaBlocks;
    for (let i = 0; i < out.length; i++)
    {
      const blocks = out[i];
      blocks.length = 0;
    }

    const areas = mesh.areas;
    for (let i = 0; i < areas.length; i++)
    {
      const area = areas[i];
      if (area.batchType === TriBatchType.TRIBATCHTYPE_OPAQUE ||
        area.batchType === TriBatchType.TRIBATCHTYPE_TRANSPARENT ||
        area.batchType === TriBatchType.TRIBATCHTYPE_DECAL)
      {
        out[EveMeshOverlayEffect.OverlayType.TYPE_ALL].push(
          new TriRenderBatchAreaBlock(area.areaIndex, area.areaCount));
      }

      if (area.batchType === TriBatchType.TRIBATCHTYPE_OPAQUE)
      {
        out[EveMeshOverlayEffect.OverlayType.TYPE_OPAQUEONLY].push(
          new TriRenderBatchAreaBlock(area.areaIndex, area.areaCount));
      }
    }

    for (let i = 0; i < out.length; i++)
    {
      const blocks = out[i];
      TriRenderBatchAreaBlock.Optimize(blocks);
    }
  }

  /**
   * Looks up a mesh after converting its index to an unsigned 32-bit value.
   *
   * @param {EveChildInstancedMesh[]} meshes The owned mesh records.
   * @param {number} meshId The requested mesh index.
   * @returns {EveChildInstancedMesh} The indexed mesh record.
   * @throws {RangeError} When the converted index is outside the array.
   */
  static _GetMesh(meshes, meshId)
  {
    const index = Number(meshId) >>> 0;
    if (index >= meshes.length)
    {
      throw new RangeError(`EveChildInstancedMeshes mesh index ${index} is out of range`);
    }
    return meshes[index];
  }

  /**
   * Builds an area record from a plain duck, defaulting areaCount to 1 and
   * caching the effect hash the manager registers the mesh group under.
   *
   * @param {object|null} value The area description: effect, batchType, areaIndex, areaCount, alphaCutout and reversed.
   * @returns {EveChildInstancedMeshArea} The new area record.
   */
  static _CreateArea(value)
  {
    const source = value ?? {};
    const area = new EveChildInstancedMeshArea();
    area.effect = source.effect ?? null;
    area.batchType = Number(source.batchType) >>> 0;
    area.areaIndex = Number(source.areaIndex) >>> 0;
    area.areaCount = source.areaCount === undefined ? 1 : Number(source.areaCount) >>> 0;
    area.alphaCutout = !!source.alphaCutout;
    area.reversed = !!source.reversed;
    area.effectHash = EveChildInstancedMeshes._GetEffectHash(area.effect);
    return area;
  }

  /**
   * Carbon RebuildCachedData (cpp:773-811): for each mesh drawing `resource`,
   * the combined vertex declaration - the mesh's own elements on stream 0
   * plus the instance record's inputs on stream 1 at step rate 1: three
   * FLOAT32_4 rows at TEXCOORD8-10, three more at TEXCOORD11-13, a UINT32_1
   * at TEXCOORD14 and a UINT32_2 at TEXCOORD15. A mesh without elements
   * keeps UNINITIALIZED_DECLARATION and does not register.
   *
   * Carbon quirk, reproduced: `m_nextOffset[1] = 0` after TEXCOORD10
   * (cpp:790) restarts the stream-1 ledger, so TEXCOORD11-13 read the same
   * bytes as TEXCOORD8-10 - a static instance record's world transform
   * stands in as its previous-frame transform. That looks deliberate (a
   * static record has no previous transform), so it is not a CE.
   *
   * @adapted the mesh's elements are the geometry payload's
   *   declaration (GetMeshVertexElements) rather than the handle Carbon's
   *   loader stored; and the raytracing meshes Carbon frees here (cpp:800-808)
   *   are not ported.
   * @param {TriGeometryRes} resource The geometry that finished loading.
   * @carbon
   */
  RebuildCachedData(resource)
  {
    const meshes = this.meshes;
    for (let i = 0; i < meshes.length; i++)
    {
      const mesh = meshes[i];
      if (mesh.GetGeometryResource() !== resource)
      {
        continue;
      }
      this._audioGeometryDirty = true;
      mesh.combinedVertexDeclaration = Tr2EffectStateManager.Unknown;

      const meshElements = CarbonVertexElements(resource.GetMeshVertexElements(mesh.meshIndex));
      if (meshElements.length === 0)
      {
        continue;
      }
      const instance = new Tr2VertexDefinition();
      instance.Add("FLOAT32_4", "TEXCOORD", 8, 1, 1);
      instance.Add("FLOAT32_4", "TEXCOORD", 9, 1, 1);
      instance.Add("FLOAT32_4", "TEXCOORD", 10, 1, 1);
      instance.nextOffset[1] = 0;
      instance.Add("FLOAT32_4", "TEXCOORD", 11, 1, 1);
      instance.Add("FLOAT32_4", "TEXCOORD", 12, 1, 1);
      instance.Add("FLOAT32_4", "TEXCOORD", 13, 1, 1);
      instance.Add("UINT32_1", "TEXCOORD", 14, 1, 1);

      instance.Add("UINT32_2", "TEXCOORD", 15, 1, 1);
      const elements = meshElements.map(item => ({ ...item }));
      const items = instance.items;
      for (let j = 0; j < items.length; j++)
      {
        const item = items[j];
        elements.push(item);
      }
      mesh.combinedVertexDeclaration = Tr2EffectStateManager.getVertexDeclarationHandle(elements);
    }
  }

  /**
   * Nothing to release: the next RebuildCachedData replaces the declaration.
   * Carbon: EveChildInstancedMeshes::ReleaseCachedData (trinity/trinity/Eve/SpaceObject/Children/EveChildInstancedMeshes.cpp:769-771).
   *
   * @implemented
   * @param {TriGeometryRes} _resource The geometry about to reload.
   * @returns {void}
   * @carbon
   */
  ReleaseCachedData(_resource)
  {
  }

  /**
   * Lets go of an expired geometry: every mesh drawing it, its declaration, and the manager registrations that hold it.
   *
   * Ours: Carbon never expires a resource. resMan calls this when the link was not renewed, and the next
   * UpdateAsyncronous loads the geometry again from `geometryPath`.
   *
   * @param {TriGeometryRes} resource The expired geometry.
   * @returns {void}
   */
  RemoveCachedData(resource)
  {
    this.UnregisterFromMeshManager();
    const meshes = this.meshes;
    for (let i = 0; i < meshes.length; i++)
    {
      const mesh = meshes[i];
      if (mesh.GetGeometryResource() === resource)
      {
        mesh.SetGeometryResource(null);
        mesh.combinedVertexDeclaration = Tr2EffectStateManager.Unknown;
      }
    }
    resource.RemoveNotifyTarget(this);
  }

  /**
   * Deep-copies a mesh into a plain object for GetMeshData: instance transforms
   * cloned, areas spread-copied, the geometry resource shared by reference.
   *
   * @param {EveChildInstancedMesh} mesh The mesh to copy.
   * @returns {object} The detached copy.
   */
  static _CloneMesh(mesh)
  {
    return {
      geometryPath: mesh.geometryPath,
      geometry: mesh.GetGeometryResource(),
      castsShadow: mesh.castsShadow,
      reflectionMode: mesh.reflectionMode,
      meshIndex: mesh.meshIndex,
      areas: mesh.areas.map(area => ({ ...area })),
      instances: mesh.instances.map(instance => ({
        transform: mat4.clone(instance.transform),
        sphereIndex: instance.sphereIndex,
        mirrored: instance.mirrored,
        pickingMeshIndex: instance.pickingMeshIndex,
        pickingInstanceIndex: instance.pickingInstanceIndex
      })),
      partTags: mesh.partTags.slice(),
      sofHullName: mesh.sofHullName,
      sofLocatorSetName: mesh.sofLocatorSetName,
      display: mesh.display
    };
  }

  /**
   * Reads an owned effect's stable registration hash; null areas retain the
   * Carbon zero hash until their effect arrives.
   *
   * @param {object|null} effect The effect.
   * @returns {number} The effect's hash value, or 0 without an effect.
   */
  static _GetEffectHash(effect)
  {
    return effect ? Number(effect.GetHashValue()) || 0 : 0;
  }

  /**
   * Carbon EveChildInstancedMeshes::MeshArea (public, EveChildInstancedMeshes.h:76-86).
   *
   * @carbon
   */
  static MeshArea = EveChildInstancedMeshArea;

  /**
   * Carbon EveChildInstancedMeshes::Mesh (private, EveChildInstancedMeshes.h:144-190).
   *
   * @carbon
   */
  static Mesh = EveChildInstancedMesh;

  /**
   * Carbon EveChildInstancedMeshes::AudioInstance (private, EveChildInstancedMeshes.h:209-214).
   *
   * @carbon
   */
  static AudioInstance = EveChildInstancedMeshAudioInstance;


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
   * Offers the shared instanced-mesh bounds diagnostic.
   *
   * Carbon: EveChildInstancedMeshes::GetDebugOptions (trinity/trinity/Eve/SpaceObject/Children/EveChildInstancedMeshes.cpp:902-905).
   *
   * @adapted Options use the existing JavaScript Set.
   * @param {Set<string>} options Caller-owned options.
   * @returns {void}
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("Shared Instanced Mesh Bounds");
  }

  /**
   * Draws each nonempty mesh sphere followed by its instance spheres when the option is enabled.
   *
   * Carbon: EveChildInstancedMeshes::RenderDebugInfo (trinity/trinity/Eve/SpaceObject/Children/EveChildInstancedMeshes.cpp:907-924).
   *
   * @adapted Named factories replace implicit debug-reference/color constructors; the sphere overload is explicit.
   * @param {ITr2DebugRenderer2} renderer Debug renderer.
   * @returns {void}
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    if (!renderer.HasOption(this, "Shared Instanced Mesh Bounds")) return;
    const meshes = this.meshes;
    for (let i = 0; i < meshes.length; i++)
    {
      const mesh = meshes[i];
      if (!mesh.instanceSpheres.length) continue;
      renderer.DrawSphere__CenterRadius(Tr2DebugObjectReference.create__Object(this),
        mesh.worldBoundingSphere.center, mesh.worldBoundingSphere.radius, 20,
        ITr2DebugRenderer2.Effect.Wireframe, Tr2DebugColor.create__Uint32ZFail(0xffaa8800, 0x22aa8800));
      const instanceSpheres = mesh.instanceSpheres;
      for (let j = 0; j < instanceSpheres.length; j++)
      {
        const sphere = instanceSpheres[j];
        renderer.DrawSphere__CenterRadius(Tr2DebugObjectReference.create__Object(this),
          sphere.center, sphere.radius, 10, ITr2DebugRenderer2.Effect.Wireframe,
          Tr2DebugColor.create__Uint32ZFail(0xff008800, 0x22008800));
      }
    }
  }

  /**
   * Declares the unported concrete Carbon override.
   *
   * Carbon: EveChildInstancedMeshes::PushRtGeometry (trinity/trinity/Eve/SpaceObject/Children/EveChildInstancedMeshes.cpp:169-251).
   *
   * @notImplemented Native ray-tracing LOD records, per-object data and geometry submission are not ported.
   * @param {Tr2RaytracingManager} raytracingManager Geometry destination.
   * @returns {void}
   * @throws {Error} Until the concrete override is ported.
   * @carbon
   */
  PushRtGeometry(raytracingManager)
  {
    throw new Error("EveChildInstancedMeshes.PushRtGeometry is not implemented: Native ray-tracing LOD records, per-object data and geometry submission are not ported.");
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

// EveChildInstancedMeshes_Blue.cpp: native exposure.
