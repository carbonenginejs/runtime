import { BeClasses } from "#exposure/registry";
import { exposure as be } from "#be";
import { ITr2LightOwner } from "../../lights/ITr2LightOwner.js";
import { Tr2DeviceResource } from "../../../core/device/Tr2DeviceResource.js";
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveBannerSet.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveBannerSet.cpp
import { EveEntity } from "../../EveEntity.js";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { box3 } from "#math/box3";
import { mat4 } from "#math/mat4";
import { sph3 } from "#math/sph3";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { meta, type } from "#schema";
import { BLUELISTEVENT } from "#consts/blue";
import { TriTextureRes } from "#trinity/resources";
import { IEveSpaceObjectAttachment } from "../IEveSpaceObjectAttachment.js";
import { EveBannerItem } from "./EveBannerItem.js";
import { EveBannerLight } from "./EveBannerLight.js";
import { EveComponentType } from "../../EntityComponents.js";
import { EveSpaceObjectAttachmentUtils } from "../EveSpaceObjectAttachmentUtils.js";
import { Tr2Light } from "../../lights/Tr2Light.js";
import { FLOAT_MAX } from "../../../core/view/TriFrustum.js";
import { CreateItemSetBoundingBoxes, GetItemSetAabb } from "../itemSetBounds.js";
import { num } from "#math/num";
import { RenderingMode, TriBatchType } from "#consts/graphics";
import { Tr2RenderBatch } from "../../../core/batch/TriRenderBatch/index.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../../core/context/Tr2RenderContext.js";
import { SharedGeometryBuffer } from "../../../core/mesh/TriGeometryResAllocations.js";
import { Tr2VertexDefinition, Tr2VertexDefinitionItem } from "../../../core/vertex/Tr2VertexDefinition/index.js";
import { Tr2VertexUsageCode } from "../../../core/vertex/usageCode.js";
import { Tr2EffectStateManager } from "../../../shader/Tr2EffectStateManager.js";
import { ITr2DebugRenderer2 } from "../../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../../blue/interfaces/Tr2DebugObjectReference.js";

/** sizeof( EveBannerSet::Vertex ) (cpp:65-84): position float3, normal half4, texCoord half2. */
const BANNER_VERTEX_SIZE = 24;

/** Carbon's TransformCoord: a point through a row-vector matrix (gl-matrix's bytes agree). */
function TransformCoord(out, v, m)
{
  return vec3.transformMat4(out, v, m);
}

/** Carbon's TransformNormal: a direction through the upper 3x3 (no translation). */
function TransformNormal(out, v, m)
{
  const [ x, y, z ] = v;
  out[0] = x * m[0] + y * m[4] + z * m[8];
  out[1] = x * m[1] + y * m[5] + z * m[9];
  out[2] = x * m[2] + y * m[6] + z * m[10];
  return out;
}
import { CreateLightRecord, MatrixCopyFrom3x4, ReleaseLightRecord } from "../../lights/lightConversion.js";
import { LightFeatures } from "../../lights/LightFeatures.js";
import { LightData } from "../../lights/LightData.js";
import { trinity } from "../../../CjsTrinity.js";
import { Tr2DeviceResourceState } from "../../../core/device/deviceResourceState.js";
import { IBlueStructureListNotify } from "#exposure/interfaces/IBlueStructureListNotify";
import { BlueStructureList } from "#exposure/BlueStructureList";


/**
 * A hull's authored banner quads, owning their static and per-bone bounds, the
 * largest single banner radius its LOD is measured on, and the banner lights.
 */
@be.define({
  notOwned: [
    "primaryTextureParameter"
  ],
  name: "EveBannerSet",
  // EveBannerSet.h:45-51: the C++ base list, in Carbon's order.
  inherit: [ IEveSpaceObjectAttachment, IInitialize, IBlueStructureListNotify, Tr2DeviceResource, ITr2LightOwner, EveEntity ],
  // EveBannerSet_Blue.cpp:10-26, in Carbon's order.
  interfaces: [ IInitialize, IEveSpaceObjectAttachment, ITr2LightOwner, EveEntity ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "key", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "effect", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE ],
    [ be.ATTR, "isPickable", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "banners", be.READ | be.PERSIST ],
    [ be.METHOD, "Rebuild", be.WRAP ],
    [ be.METHOD, "GetReference", be.WRAP ],
    [ meta.ATTR, "lights", meta.PERSIST ],
    [ meta.ATTR, "primaryTextureParameter", meta.PERSIST ]
  ]
})
export class EveBannerSet extends IEveSpaceObjectAttachment
{
  // Inherited from EveEntity (EveEntity.h:58-61); its constructor body is empty (EveEntity.cpp:36-41).

  /** m_registry (EveComponentRegistry*) - runtime-only. */
  registry = null;

  /** m_componentIndexLookup (std::vector<std::pair<uint32_t, uint32_t>>) - runtime-only. */
  _componentIndexLookup = new Map();

  /** m_indexInRegistry (size_t) - runtime-only. */
  indexInRegistry = -1;

  /** m_banners (PEveBannerItemStructureList) [READ, PERSIST] */
  @type.structList("EveBannerItem")
  banners = new BlueStructureList(EveBannerItem);

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_effect (Tr2EffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2Effect")
  effect = null;

  /** m_isPickable (bool) [READWRITE, PERSIST] */
  @type.boolean
  isPickable = false;

  /** m_display (bool) [READWRITE] */
  @type.boolean
  display = true;

  /** m_key (int32_t) [READWRITE, PERSIST] */
  @type.int32
  key = 0;

  /** @carbon */
  @type.object.embed.array("EveBannerLight")
  lights = [];

  // SOF-authored primary banner texture parameter; persisted so the values
  // interchange reproduces Carbon's hidden banner binding.
  /** @carbon */
  @type.object.ref("TriTextureParameter")
  primaryTextureParameter = null;

  /** m_aabb (h) - the union of every banner that rides the parent transform. */
  _staticBounds = box3.create();

  /** m_skinnedBoxes (cpp:403) - [{ boneIndex, bounds }], ascending. */
  _boneBounds = [];

  /** m_maxBannerRadius (cpp:421) - the largest single banner half-diagonal,
   *
   * @carbon
   * which is the radius the LOD test measures rather than the whole set. */
  _maxBannerRadius = 0;

  /**
   * m_isVisible - the result of the last UpdateVisibility.
   *
   * @carbon
   */
  _isVisible = true;

  /**
   * m_vertexDeclaration
   *
   * @carbon
   */
  _vertexDeclaration = Tr2EffectStateManager.Unknown;

  /**
   * m_vertexBuffer / m_indexBuffer: shared-buffer allocations, null until built.
   *
   * @carbon
   */
  _vertexBuffer = null;

  /** @carbon */
  _indexBuffer = null;

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; EveBannerSet.h:45-51).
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
   * Carbon's constructor (cpp:86-99).
   *
   * @adapted Carbon registers with the device and prepares the set here (cpp:98),
   *   as the Tr2DeviceResource base constructor registers (Tr2DeviceResource.cpp:10-13).
   *   Here the set does both on use (IsGood at its use site), so one built and never
   *   drawn is never listed and holds no device objects, and one left unused is
   *   released.
   */
  constructor()
  {
    super();
    // EveBannerSet.cpp:101.
    this.banners.SetNotify(this);
  }

  /**
   * Carbon ReleaseResources (cpp:362-364): nothing to release.
   *
   * @implemented
   * @carbon
   * @param {number} _storage The storage to release; unused.
   */
  ReleaseResources(_storage)
  {
  }

  /**
   * Carbon m_activationStrength (ctor 0, EveBannerSet.cpp:94). Lights are
   * BLACK until UpdateLights runs.
   *
   * @carbon
   */
  _activationStrength = 0;

  /**
   * Carbon Rebuild (cpp:397-431): the bounds - the static box, the per-bone
   * boxes and the largest single banner half-diagonal - and every banner's
   * geometry into the shared buffer. A set without an effect builds neither,
   * so it reads as invisible rather than unbounded.
   *
   * @adapted Tr2SuballocatedBuffer has no Free, so the old allocations are
   *   dropped rather than returned. The bounds are built always, since visibility
   *   needs them before the first use; the geometry only once the set is
   *   prepared, and otherwise by _OnPrepareResources, so a build allocates nothing.
   */
  Rebuild()
  {
    box3.empty(this._staticBounds);
    this._boneBounds.length = 0;
    this._maxBannerRadius = 0;
    this._vertexBuffer = null;
    this._indexBuffer = null;

    // Carbon bails before building ANY bounds when the set has no effect
    // (cpp:406-409) - an effectless banner set is invisible, not unbounded.
    if (!this.effect)
    {
      return;
    }

    // Carbon inlines the shared grouping here, and never gates it on a skinned
    // flag: any banner with a bone of its own gets its own box (cpp:424).
    CreateItemSetBoundingBoxes(this._staticBounds, this._boneBounds, true, this.banners);

    for (const banner of this.banners)
    {
      banner.GetBounds(EveBannerSet._bannerScratch);
      this._maxBannerRadius = Math.max(
        this._maxBannerRadius,
        box3.radius(EveBannerSet._bannerScratch)
      );
    }

    if (this._state === Tr2DeviceResourceState.PREPARED) this._BuildGeometry();
  }

  /**
   * The geometry half of Carbon Rebuild (cpp:412-430): every banner's vertices
   * and indices into the shared buffer.
   *
   * Split out of Rebuild so it runs only once the set is prepared (Rebuild) or while it prepares (_OnPrepareResources): a build allocates nothing.
   *
   * @returns {void}
   */
  _BuildGeometry()
  {
    if (!this.effect) return;
    const vertices = [];
    const indices = [];
    for (const banner of this.banners) this.CreateBannerGeometry(vertices, indices, banner);

    if (vertices.length)
    {
      const bytes = new Uint8Array(vertices.length * BANNER_VERTEX_SIZE);
      const view = new DataView(bytes.buffer);
      vertices.forEach((vertex, i) =>
      {
        const base = i * BANNER_VERTEX_SIZE;
        for (let c = 0; c < 3; c++) view.setFloat32(base + c * 4, vertex.position[c], true);
        for (let c = 0; c < 3; c++) view.setUint16(base + 12 + c * 2, num.toHalfFloat(vertex.normal[c]), true);
        // Carbon writes the bone as an int8 into both bytes of normal.w (cpp:80-81).
        bytes[base + 18] = vertex.bone & 0xff;
        bytes[base + 19] = vertex.bone & 0xff;
        view.setUint16(base + 20, num.toHalfFloat(vertex.texCoord[0]), true);
        view.setUint16(base + 22, num.toHalfFloat(vertex.texCoord[1]), true);
      });

      const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
      const shared = SharedGeometryBuffer(renderContext);
      this._vertexBuffer = shared.Allocate(BANNER_VERTEX_SIZE, vertices.length, bytes, renderContext);
      this._indexBuffer = shared.Allocate(2, indices.length, Uint16Array.from(indices), renderContext);
    }
  }

  /**
   * Carbon OnPrepareResources (cpp:366-390): position, normal and texcoord,
   * plus BLENDINDICES pushed straight into the items at offset 16 without
   * advancing the ledger - so it reads the normal's z and w, where w carries
   * the bone. The buffers are built if they are missing.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  _OnPrepareResources()
  {
    const definition = new Tr2VertexDefinition();
    definition.Add("FLOAT32_3", "POSITION");
    definition.Add("FLOAT16_4", "NORMAL");
    definition.Add("FLOAT16_2", "TEXCOORD");

    const item = new Tr2VertexDefinitionItem();
    item.type = "BYTE_4";
    item.offset = 4 * 3 + 2 * 2;
    item.stream = 0;
    item.usage = Tr2VertexUsageCode.BLENDINDICES;
    item.usageIndex = 0;
    item.instanceStepRate = 0;
    definition.items.push(item);

    this._vertexDeclaration = Tr2EffectStateManager.getVertexDeclarationHandle(definition);
    if (!this._vertexBuffer || !this._indexBuffer) this._BuildGeometry();
    return true;
  }

  /**
   * Carbon GetBatches (cpp:185-217): one batch of every banner, additive (or
   * picking when pickable), not until the primary texture has loaded.
   *
   * @adapted Ours: asks the set and its effect IsGood first, which renews their device resources.
   * @carbon
   * @param {ITriRenderBatchAccumulator} batches The accumulator that receives the batch.
   * @param {number} batchType A TriBatchType value; only additive and picking draw.
   * @param {Tr2PerObjectData} perObjectData The per-object data set on the batch.
   * @param {number} _reason A Tr2RenderReason value; unused.
   */
  GetBatches(batches, batchType, perObjectData, _reason)
  {
    if (batchType !== TriBatchType.TRIBATCHTYPE_ADDITIVE && batchType !== TriBatchType.TRIBATCHTYPE_PICKING) return;
    if (batchType === TriBatchType.TRIBATCHTYPE_PICKING && !this.isPickable) return;
    if (!this.display || !this._isVisible || !this.effect) return;
    // Registers with trinity on first use and renews it (Tr2DeviceResource.IsGood). Before the buffer check: preparing builds it.
    const good = this.IsGood();
    // Asked with it, not after: renews what the effect holds, and skips it while its resource is not good.
    const effectGood = this.effect.IsGood();
    if (!good || !effectGood || !this._vertexBuffer) return;
    if (this.primaryTextureParameter && !this.primaryTextureParameter.GetResource()) return;

    const vertices = this._vertexBuffer;
    const indices = this._indexBuffer;
    const batch = new Tr2RenderBatch();
    batch.SetMaterial(this.effect);
    batch.SetPerObjectData(perObjectData);
    batch.SetPickingData(this.GetPickingID());
    batch.SetGeometry__Allocation(this._vertexDeclaration, vertices, indices);
    batch.SetDrawIndexedInstanced(indices.GetSize() / indices.GetStride(), 1, indices.GetStartIndex(), vertices.GetOffset() / vertices.GetStride(), 0);
    if (batchType === TriBatchType.TRIBATCHTYPE_ADDITIVE) batch.SetRenderingMode(RenderingMode.RM_ALPHA_ADDITIVE);
    batches.Commit(batch);
  }

  /**
   * Carbon CreateBannerGeometry (cpp:493-513): flat, or curved along one or both axes.
   *
   * @implemented
   * @carbon
   * @param {Array<object>} vertices The vertex list the banner's vertices are appended to.
   * @param {Array<number>} indices The index list the banner's indices are appended to.
   * @param {EveBannerItem} item The banner.
   */
  CreateBannerGeometry(vertices, indices, item)
  {
    const flatX = item.angleX <= 0;
    const flatY = item.angleY <= 0;
    if (flatX && flatY) this.CreateFlatBannerGeometry(vertices, indices, item);
    else if (flatX) this.CreateVerticalCurvedBannerGeometry(vertices, indices, item);
    else if (flatY) this.CreateHorizontalCurvedBannerGeometry(vertices, indices, item);
    else this.CreateCurvedBannerGeometry(vertices, indices, item);
  }

  /**
   * Carbon CreateFlatBannerGeometry (cpp:515-533): one quad.
   *
   * @implemented
   * @carbon
   * @param {Array<object>} vertices The vertex list the banner's vertices are appended to.
   * @param {Array<number>} indices The index list the banner's indices are appended to.
   * @param {EveBannerItem} item The banner.
   */
  CreateFlatBannerGeometry(vertices, indices, item)
  {
    const start = vertices.length;
    const transform = EveBannerSet._Transform(item);
    const normal = vec3.normalize(vec3.create(), TransformNormal(vec3.create(), [ 0, 0, 1 ], transform));
    const corner = (x, y, u, v) => vertices.push({ position: TransformCoord(vec3.create(), [ x, y, 0 ], transform), normal, texCoord: [ u, v ], bone: item.bone });

    corner(-0.5, -0.5, 0, 1);
    corner(-0.5, 0.5, 0, 0);
    corner(0.5, -0.5, 1, 1);
    corner(0.5, 0.5, 1, 0);
    indices.push(start, start + 1, start + 2, start + 2, start + 1, start + 3);
  }

  /**
   * Carbon CreateVerticalCurvedBannerGeometry (cpp:535-583): bent around X, a segment per 5 degrees.
   *
   * @implemented
   * @carbon
   * @param {Array<object>} vertices The vertex list the banner's vertices are appended to.
   * @param {Array<number>} indices The index list the banner's indices are appended to.
   * @param {EveBannerItem} item The banner.
   */
  CreateVerticalCurvedBannerGeometry(vertices, indices, item)
  {
    const start = vertices.length;
    const transform = EveBannerSet._Transform(item);
    const normalTransform = EveBannerSet._NormalTransform(transform);
    const angleY = Math.max(0, Math.min(item.angleY, 180));
    const segmentsY = 1 + Math.trunc(angleY / 5);
    const halfAngleY = angleY / 180 * Math.PI / 2;
    const scaleY = 0.5 / Math.sin(halfAngleY);

    for (let j = 0; j <= segmentsY; ++j)
    {
      const y = j / segmentsY;
      const angle = -halfAngleY + y * 2 * halfAngleY;
      const sinY = Math.sin(angle + Math.PI / 2);
      const cosY = Math.cos(angle + Math.PI / 2);
      for (let i = 0; i <= 1; ++i)
      {
        const sinX = i === 0 ? -0.5 : 0.5;
        const normal = [ 0, cosY / scaleY, sinY / scaleY ];
        vertices.push({
          position: TransformCoord(vec3.create(), [ sinX, cosY * scaleY, (sinY - 1) * scaleY ], transform),
          normal: vec3.normalize(vec3.create(), TransformNormal(vec3.create(), normal, normalTransform)),
          texCoord: [ i, y ],
          bone: item.bone
        });
      }
    }

    const index = (x, y) => x + 2 * y;
    for (let j = 0; j < segmentsY; ++j)
    {
      indices.push(start + index(0, j), start + index(1, j), start + index(0, j + 1), start + index(0, j + 1), start + index(1, j), start + index(1, j + 1));
    }
  }

  /**
   * Carbon CreateHorizontalCurvedBannerGeometry (cpp:585-634): bent around Y.
   *
   * @implemented
   * @carbon
   * @param {Array<object>} vertices The vertex list the banner's vertices are appended to.
   * @param {Array<number>} indices The index list the banner's indices are appended to.
   * @param {EveBannerItem} item The banner.
   */
  CreateHorizontalCurvedBannerGeometry(vertices, indices, item)
  {
    const start = vertices.length;
    const transform = EveBannerSet._Transform(item);
    const normalTransform = EveBannerSet._NormalTransform(transform);
    const angleX = Math.max(0, Math.min(item.angleX, 180));
    const segmentsX = 1 + Math.trunc(angleX / 5);
    const halfAngleX = angleX / 180 * Math.PI / 2;
    const scaleX = 0.5 / Math.sin(halfAngleX);

    for (let j = 0; j <= 1; ++j)
    {
      const y = j;
      const cosY = j === 0 ? 0.5 : -0.5;
      for (let i = 0; i <= segmentsX; ++i)
      {
        const x = i / segmentsX;
        const angle = -halfAngleX + x * 2 * halfAngleX;
        const sinX = Math.sin(angle);
        const cosX = Math.cos(angle);
        const normal = [ sinX / scaleX, 0, cosX / scaleX ];
        vertices.push({
          position: TransformCoord(vec3.create(), [ sinX * scaleX, cosY, (cosX - 1) * scaleX ], transform),
          normal: vec3.normalize(vec3.create(), TransformNormal(vec3.create(), normal, normalTransform)),
          texCoord: [ x, y ],
          bone: item.bone
        });
      }
    }

    const index = (x, y) => x + (segmentsX + 1) * y;
    for (let i = 0; i < segmentsX; ++i)
    {
      indices.push(start + index(i, 0), start + index(i + 1, 0), start + index(i, 1), start + index(i, 1), start + index(i + 1, 0), start + index(i + 1, 1));
    }
  }

  /**
   * Carbon CreateCurvedBannerGeometry (cpp:636-693): bent around both axes.
   *
   * @implemented
   * @carbon
   * @param {Array<object>} vertices The vertex list the banner's vertices are appended to.
   * @param {Array<number>} indices The index list the banner's indices are appended to.
   * @param {EveBannerItem} item The banner.
   */
  CreateCurvedBannerGeometry(vertices, indices, item)
  {
    const start = vertices.length;
    const transform = EveBannerSet._Transform(item);
    const normalTransform = EveBannerSet._NormalTransform(transform);
    const angleX = Math.max(0, Math.min(item.angleX, 180));
    const angleY = Math.max(0, Math.min(item.angleY, 180));
    const segmentsX = 1 + Math.trunc(angleX / 5);
    const segmentsY = 1 + Math.trunc(angleY / 5);
    const halfAngleX = angleX / 180 * Math.PI / 2;
    const halfAngleY = angleY / 180 * Math.PI / 2;
    const scaleX = 0.5 / Math.sin(halfAngleX);
    const scaleY = 0.5 / Math.sin(halfAngleY);
    const scaleZ = Math.min(scaleX, scaleY);

    for (let j = 0; j <= segmentsY; ++j)
    {
      const y = j / segmentsY;
      const angleOfY = -halfAngleY + y * 2 * halfAngleY;
      const sinY = Math.sin(angleOfY + Math.PI / 2);
      const cosY = Math.cos(angleOfY + Math.PI / 2);
      for (let i = 0; i <= segmentsX; ++i)
      {
        const x = i / segmentsX;
        const angleOfX = -halfAngleX + x * 2 * halfAngleX;
        const sinX = Math.sin(angleOfX);
        const cosX = Math.cos(angleOfX);
        const normal = [ sinX * sinY / scaleX, cosY / scaleY, cosX * sinY / scaleZ ];
        vertices.push({
          position: TransformCoord(vec3.create(), [ sinX * sinY * scaleX, cosY * scaleY, (cosX * sinY - 1) * scaleZ ], transform),
          normal: vec3.normalize(vec3.create(), TransformNormal(vec3.create(), normal, normalTransform)),
          texCoord: [ x, y ],
          bone: item.bone
        });
      }
    }

    const index = (x, y) => x + (segmentsX + 1) * y;
    for (let j = 0; j < segmentsY; ++j)
    {
      for (let i = 0; i < segmentsX; ++i)
      {
        indices.push(start + index(i, j), start + index(i + 1, j), start + index(i, j + 1), start + index(i, j + 1), start + index(i + 1, j), start + index(i + 1, j + 1));
      }
    }
  }

  /**
   * Carbon TransformationMatrix( scaling, rotation, position ).
   *
   * @param {EveBannerItem} item The banner.
   * @returns {mat4} A new matrix from the banner's scaling, rotation and position.
   */
  static _Transform(item)
  {
    return mat4.fromRotationTranslationScale(mat4.create(), item.rotation, item.position, item.scaling);
  }

  /**
   * Carbon Inverse( Transpose( transform ) ).
   *
   * @param {mat4} transform The banner transform.
   * @returns {mat4|null} A new matrix, or null when the transform cannot be inverted.
   */
  static _NormalTransform(transform)
  {
    const out = mat4.transpose(mat4.create(), transform);
    return mat4.invert(out, out);
  }

  /**
   * Carbon EveBannerSet::GetAabb (cpp:392-395): the item-set bounds. The bone
   * count is forwarded ungated - a banner set has no skinned flag.
   *
   * @implemented
   * @carbon
   * @param {box3} out Receives the bounds.
   * @param {Float32Array|null} bones Packed Float4x3 bone matrices.
   * @param {number} boneCount The number of bones.
   * @returns {box3} out
   */
  GetAabb(out, bones = null, boneCount = 0)
  {
    return GetItemSetAabb(out, this._staticBounds, this._boneBounds, bones, boneCount);
  }

  /**
   * The largest single banner half-diagonal, as measured by the last Rebuild.
   *
   * @adapted Carbon reads the m_maxBannerRadius member directly; JavaScript exposes it
   *   through an accessor.
   * @returns {number} The largest banner half-diagonal.
   */
  GetMaxBannerRadius()
  {
    return this._maxBannerRadius;
  }

  /**
   * The result of the last UpdateVisibility (Carbon m_isVisible).
   *
   * @adapted Carbon reads the m_isVisible member directly; JavaScript exposes it through an
   *   accessor.
   * @returns {boolean} Whether the set was visible at the last update.
   */
  GetVisibility()
  {
    return this._isVisible;
  }

  /**
   * Carbon EveBannerSet::UpdateVisibility (cpp:117-161). The frustum test is the
   * usual transformed item-set box, but the LOD gate is unlike any other set:
   *
   * - It measures the CLOSEST POINT ON THE SET SPHERE to the camera, carrying
   *   the largest SINGLE banner radius. A row of banners therefore lods out on
   *   how big one banner looks, not on how big the row is.
   * - A camera INSIDE the set sphere skips the gate entirely and leaves the
   *   screen size at FLT_MAX, which is also what the effect is then told.
   * - The bar is HALF the visibility threshold, not the threshold.
   *
   * The effect is told the screen size on EVERY path, culled or not, because it
   * drives texture streaming rather than drawing.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext The frame's update context; supplies the frustum and visibility threshold.
   * @param {mat4} parentTransform The parent's world transform.
   * @param {Float32Array|null} bones Packed Float4x3 bone matrices.
   * @param {number} boneCount The number of bones.
   * @returns {boolean} Whether the set is visible.
   */
  UpdateVisibility(updateContext, parentTransform, bones = null, boneCount = 0)
  {
    const aabb = this.GetAabb(EveBannerSet._aabbScratch, bones, boneCount);
    if (box3.isEmpty(aabb))
    {
      this._isVisible = false;
      return false;
    }

    box3.transformMat4(aabb, aabb, parentTransform);

    const frustum = updateContext.GetFrustum();
    this._isVisible = frustum.IsBoxVisible(aabb);

    let isLoddedOut = true;
    let screenSize = FLOAT_MAX;

    // Carbon BoundingSphereFromBox: the box centre with half its full
    // diagonal. The centre is written into the sphere in place, so the radius
    // is assigned after - never inside a sph3.set that would clear it. The centre is sphere[0..2], which the vec3
    // calls read and write.
    const sphere = EveBannerSet._sphereScratch;
    sphere[3] = box3.toPositionRadius(aabb, sphere);

    if (sph3.containsPoint(sphere, frustum.viewPos))
    {
      isLoddedOut = false;
    }
    else
    {
      // The point on the set sphere nearest the camera, given the largest
      // single banner as the thing being measured.
      const closest = vec3.subtract(EveBannerSet._closestScratch, frustum.viewPos, sphere);
      vec3.normalize(closest, closest);
      vec3.scaleAndAdd(closest, sphere, closest, sph3.radius(sphere));

      const element = sph3.fromPositionRadius(EveBannerSet._elementScratch, closest, this._maxBannerRadius);
      screenSize = frustum.GetPixelSizeAccrossEst(element);
      if (screenSize > updateContext.GetVisibilityThreshold() * 0.5)
      {
        isLoddedOut = false;
      }
    }

    if (this.effect)
    {
      this.effect.UsedWithScreenSize(screenSize, this._maxBannerRadius, EveBannerSet._uvDensities);
    }

    if (isLoddedOut)
    {
      this._isVisible = false;
    }
    return this._isVisible;
  }

  /**
   * Carbon EveBannerSet::GetDebugOptions (cpp:218-223).
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("Banner Sets");
    options.add("Banner Sets Bounds");
    options.add("Banner Sets Lights");
  }

  /**
   * Carbon EveBannerSet::RenderDebugInfo (cpp:225-311): three independent
   * options.
   *
   * "Banner Sets" draws every banner TWICE - wireframe then solid - as a
   * near-flat box (z +/- 0.005), NOT the half-open bounds box the LOD uses. A
   * banner whose bone index is out of range is drawn RED instead of blue, which
   * is how a missing bone shows up on screen. Each banner's owner is the
   * banner list with the banner's index as the area.
   *
   * "Banner Sets Bounds" draws the item-set box in the parent space, and
   * "Banner Sets Lights" draws each light twice, inner then outer radius, with
   * the saturated authored color - or the texture average color when a primary
   * texture parameter is attached, exactly as GetLights decides it.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @param {mat4} parentTransform
   * @param {Float32Array|null} bones Packed Float4x3 bone matrices.
   * @param {number} boneCount
   * @carbon
   */
  RenderDebugInfo(renderer, parentTransform, bones, boneCount)
  {
    if (renderer.HasOption(this, "Banner Sets"))
    {
      const transform = EveBannerSet._debugTransform;
      for (let index = 0; index < this.banners.length; index++)
      {
        const banner = this.banners[index];
        mat4.fromRotationTranslationScale(transform, banner.rotation, banner.position, banner.scaling);

        let color = EveBannerSet._debugBannerColor;
        if (banner.bone >= 0)
        {
          if (banner.bone < boneCount)
          {
            MatrixCopyFrom3x4(EveBannerSet._debugBone, bones, banner.bone);
            // Carbon (row-vector): t *= boneTF - the banner applies first.
            mat4.multiply(transform, EveBannerSet._debugBone, transform);
          }
          else
          {
            color = EveBannerSet._debugMissingBoneColor;
          }
        }
        // Carbon (row-vector): t *= parentTransform.
        mat4.multiply(transform, parentTransform, transform);

        renderer.DrawBox__Transform(
          Tr2DebugObjectReference.create__ObjectArea(this.banners, index),
          transform,
          EveBannerSet._debugBoxMin,
          EveBannerSet._debugBoxMax,
          ITr2DebugRenderer2.Effect.Wireframe,
          Tr2DebugColor.create__Color(color));
        renderer.DrawBox__Transform(
          Tr2DebugObjectReference.create__ObjectArea(this.banners, index),
          transform,
          EveBannerSet._debugBoxMin,
          EveBannerSet._debugBoxMax,
          ITr2DebugRenderer2.Effect.Solid,
          Tr2DebugColor.create__Uint32(0));
      }
    }

    if (renderer.HasOption(this, "Banner Sets Bounds"))
    {
      const aabb = this.GetAabb(EveBannerSet._debugBounds, bones, boneCount);
      renderer.DrawBox__Transform(
        Tr2DebugObjectReference.create__Object(this),
        parentTransform,
        box3.$min(aabb),
        box3.$max(aabb),
        ITr2DebugRenderer2.Effect.Wireframe,
        Tr2DebugColor.create__Uint32(0xff00ff00));
    }

    if (renderer.HasOption(this, "Banner Sets Lights"))
    {
      const color = EveBannerSet._debugLightColor;
      for (const light of this.lights)
      {
        const transform = mat4.fromTranslation(EveBannerSet._debugTransform, light.lightData.position);
        // Carbon (row-vector): TranslationMatrix(position) * boneMatrix.
        mat4.multiply(transform, light.boneMatrix, transform);

        EveSpaceObjectAttachmentUtils.saturate(color, light.lightData.color, light.saturation);
        if (this.primaryTextureParameter)
        {
          this.GetAverageColor(color);
        }

        color[3] = 0.5;
        renderer.DrawSphere__TransformRadius(
          Tr2DebugObjectReference.create__ObjectArea(this.banners, light.index),
          transform,
          light.lightData.innerRadius,
          10,
          ITr2DebugRenderer2.Effect.Solid,
          Tr2DebugColor.create__Color(color));

        color[3] = 0.3;
        renderer.DrawSphere__TransformRadius(
          Tr2DebugObjectReference.create__ObjectArea(this.banners, light.index),
          transform,
          light.lightData.radius,
          10,
          ITr2DebugRenderer2.Effect.Solid,
          Tr2DebugColor.create__Color(color));
      }
    }
  }

  /**
   * The SOF reference id of the banner at an index, which is how a caller maps a
   * picked banner back to its authored slot.
   *
   * @implemented
   * @param {number} index The banner's index.
   * @returns {number} The banner's reference id.
   */
  GetReference(index)
  {
    return this.banners[index].reference;
  }

  /**
   * Measures the generated banner surface exactly as Carbon does: flat
   * banners use authored X/Y scale, while curved banners sum the same
   * approximately five-degree transformed arc chords used by geometry
   * generation.
   *
   * @implemented
   * @carbon
   * @param {EveBannerItem} banner The banner to measure.
   * @returns {number} The banner's width divided by its height.
   */
  static GetBannerAspectRatio(banner)
  {
    const flatX = banner.angleX <= 0;
    const flatY = banner.angleY <= 0;
    if (flatX && flatY)
    {
      return banner.scaling[0] / banner.scaling[1];
    }

    const transform = mat4.fromRotationTranslationScale(
      EveBannerSet._aspectTransform,
      banner.rotation,
      banner.position,
      banner.scaling
    );
    if (flatX)
    {
      const angleY = EveBannerSet._clampBannerAngle(banner.angleY);
      const halfAngleY = angleY / 180 * Math.PI / 2;
      const scaleY = 0.5 / Math.sin(halfAngleY);
      const vLength = EveBannerSet._measureVerticalArc(transform, angleY, halfAngleY, scaleY, scaleY);
      return banner.scaling[0] / vLength;
    }
    if (flatY)
    {
      const angleX = EveBannerSet._clampBannerAngle(banner.angleX);
      const halfAngleX = angleX / 180 * Math.PI / 2;
      const scaleX = 0.5 / Math.sin(halfAngleX);
      const uLength = EveBannerSet._measureHorizontalArc(transform, angleX, halfAngleX, scaleX, scaleX);
      return uLength / banner.scaling[1];
    }

    const angleX = EveBannerSet._clampBannerAngle(banner.angleX);
    const angleY = EveBannerSet._clampBannerAngle(banner.angleY);
    const halfAngleX = angleX / 180 * Math.PI / 2;
    const halfAngleY = angleY / 180 * Math.PI / 2;
    const scaleX = 0.5 / Math.sin(halfAngleX);
    const scaleY = 0.5 / Math.sin(halfAngleY);
    const scaleZ = Math.min(scaleX, scaleY);
    const uLength = EveBannerSet._measureHorizontalArc(transform, angleX, halfAngleX, scaleX, scaleZ);
    const vLength = EveBannerSet._measureVerticalArc(transform, angleY, halfAngleY, scaleY, scaleZ);
    return uLength / vLength;
  }

  /**
   * Carbon Initialize (cpp:105-109) is Rebuild; the declaration comes from the
   * constructor's PrepareResources (cpp:98).
   *
   * @adapted Carbon prepares here (the constructor, cpp:98); here nothing prepares during a
   *   build: the first use (IsGood) does, so a build that fails or is never drawn
   *   holds no device objects.
   * @carbon
   * @returns {boolean} Always true.
   */
  Initialize()
  {
    this.Rebuild();
    return true;
  }

  /**
   * Copies a loose banner description into a stored EveBannerItem, appends it
   * and returns the copy; the source object is not retained.
   *
   * @implemented
   * @carbon
   * @param {object} banner The banner description to copy.
   * @returns {EveBannerItem} The stored copy.
   */
  AddBanner(banner)
  {
    // EveBannerSet.cpp:322-325: Append copies the record and tells this set (OnStructureListModified).
    this.banners.Append(EveBannerSet._copyBanner(banner));
    return this.banners[this.banners.length - 1];
  }

  /**
   * Carbon structure-list observer, EveBannerSet.cpp:357–360.
   *
   * @implemented
   * @carbon
   */
  OnStructureListModified()
  {
    this.Rebuild();
  }

  /**
   * Refreshes derived banner bounds after supported list mutations.
   *
   * Adapted: JS represents the native structure list as an array; child mutations forward to
   * its native owner callback. Unload arrives before array clearing, so it clears the
   * derived bounds directly.
   *
   * @param {number} event The list event flags.
   * @param {number} _key Unused.
   * @param {number} _key2 Unused.
   * @param {*} _value Unused.
   * @param {BlueList} list The list that changed; only the banner list is handled.
   */
  OnListModified(event, _key, _key2, _value, list)
  {
    if (list !== this.banners) return;
    if ((event & BLUELISTEVENT.BELIST_EVENTMASK) === BLUELISTEVENT.BELIST_UNLOADSTART)
    {
      box3.empty(this._staticBounds);
      this._boneBounds.length = 0;
      this._maxBannerRadius = 0;
    }
    else this.OnStructureListModified();
  }

  /**
   * Sets the effect that draws the banners; without one Rebuild produces no
   * bounds and the set never draws.
   *
   * @implemented
   * @carbon
   * @param {Tr2Effect|null} effect The effect, or null.
   */
  SetEffect(effect)
  {
    this.effect = effect ?? null;
  }

  /**
   * Sets the banner key that the set's picking id is derived from.
   *
   * @implemented
   * @carbon
   * @param {number} key The banner key, read as a 32-bit integer.
   */
  SetKey(key)
  {
    this.key = Number(key) | 0;
  }

  /**
   * The picking id this set writes, which is 101 plus the authored key.
   *
   * @implemented
   * @carbon
   * @returns {number} 101 plus the key, as an unsigned 32-bit number.
   */
  GetPickingID()
  {
    return (101 + this.key) >>> 0;
  }

  /**
   * Carbon SetShaderOption (EveBannerSet.cpp:314-320): sets a shader option on
   * the banner effect when one is attached.
   *
   * @implemented
   * @carbon
   * @param {string} name The shader option name.
   * @param {string} value The shader option value.
   */
  SetShaderOption(name, value)
  {
    if (this.effect)
    {
      this.effect.SetOption(name, value);
    }
  }

  /**
   * Sets the texture parameter whose average colour replaces the authored colour
   * of every banner light.
   * Carbon: EveBannerSet::SetPrimaryTextureParameter (trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveBannerSet.cpp:342-345).
   *
   * @implemented
   * @carbon
   * @param {TriTextureParameter|null} parameter The texture parameter, or null.
   */
  SetPrimaryTextureParameter(parameter)
  {
    this.primaryTextureParameter = parameter;
  }

  /**
   * Appends a value copy of an already constructed attachment light.
   * Carbon: EveBannerSet::AddLightFromSOF (trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveBannerSet.cpp:337-340).
   *
   * @adapted Explicit Copy replaces std::vector's implicit struct copy.
   * @param {EveBannerLight} light The typed light to append.
   * @returns {void}
   */
  AddLightFromSOF(light)
  {
    this.lights.push(new EveBannerLight().Copy(light));
  }

  /**
   * Carbon EveBannerSet::RegisterComponents (cpp:457-464): LightOwner
   * UNCONDITIONAL (no lights-empty check, unlike the other packed sets -
   * GetLights self-gates on display/lights instead, cpp:468).
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry)
    {
      registry.RegisterComponent(EveComponentType.LightOwner, this);
    }
  }

  /**
   * Carbon EveBannerSet::UpdateLights (cpp:164-183): the shared packed-set
   * bone pattern (boneIndex >= 0; column-stride Float4x3 unpack; 4th
   * column zeroed, [15] = 1; boneMatrix *= parentTransform - Carbon
   * row-vector, bone FIRST: gl operands SWAP; else copy the parent). Stamps
   * the activation strength (boosterGain unused by banners).
   *
   * @adapted Carbon skips bone 0 here (EveBannerSet.cpp:168; CE-27), so a light on binding 0
   *   gets only the parent transform. Binding 0 is a mesh bone binding and can
   *   be animated - the Bowhead (orecs2_t1) moves its MASTER binding through
   *   Normal2Warp - so ours applies bone 0 like any other.
   * @carbon
   * @param {mat4} parentTransform The parent's world transform.
   * @param {Float32Array|null} bones Packed Float4x3 bone matrices.
   * @param {number} boneCount The number of bones.
   * @param {number} activationStrength The parent's activation strength, stored for GetLights.
   * @param {number} _boosterGain Unused.
   */
  UpdateLights(parentTransform, bones, boneCount, activationStrength, _boosterGain = 0)
  {
    for (let i = 0; i < this.lights.length; i++)
    {
      const light = this.lights[i];
      const boneIndex = light.lightData.boneIndex;
      if (bones && boneIndex >= 0 && boneIndex < boneCount)
      {
        MatrixCopyFrom3x4(light.boneMatrix, bones, boneIndex);
        light.boneMatrix[3] = 0;
        light.boneMatrix[7] = 0;
        light.boneMatrix[11] = 0;
        light.boneMatrix[15] = 1;
        // Carbon (row-vector): boneMatrix * parentTransform - bone first.
        mat4.multiply(light.boneMatrix, parentTransform, light.boneMatrix);
      }
      else
      {
        mat4.copy(light.boneMatrix, parentTransform);
      }
    }
    this._activationStrength = Number(activationStrength) || 0;
  }

  /**
   * Reads the primary texture's average colour, or transparent black when its
   * parameter or texture resource is absent or has the wrong concrete type.
   * Carbon GetAverageColor (EveBannerSet.cpp:441-455).
   *
   * @adapted Writes and returns the caller's colour vector instead of a Color value.
   * @param {vec4} out Destination colour.
   * @returns {vec4} The destination colour.
   * @carbon
   */
  GetAverageColor(out)
  {
    const parameter = this.primaryTextureParameter;
    if (!parameter || !parameter.GetResource())
    {
      out.fill(0);
      return out;
    }
    const resource = BeClasses.DynamicCast(parameter.GetResource(), TriTextureRes);
    if (!resource)
    {
      out.fill(0);
      return out;
    }
    const average = resource.GetAverageColor();
    out[0] = average[0];
    out[1] = average[1];
    out[2] = average[2];
    out[3] = average[3];
    return out;
  }

  /**
   * Ours: a light profile has loaded. Nothing is built from it here; the light manager reads it at each collection.
   * Carbon's lights hold the profile without a notify target.
   *
   * @param {Tr2LightProfileRes} _resource The profile.
   * @returns {void}
   */
  RebuildCachedData(_resource)
  {
  }

  /**
   * Ours: a light profile is about to reload or has failed; nothing here was built from it.
   *
   * @param {Tr2LightProfileRes} _resource The profile.
   * @returns {void}
   */
  ReleaseCachedData(_resource)
  {
  }

  /**
   * Ours: a light profile's link expired, so the lights let go of it; the next collection loads it again.
   *
   * @param {Tr2LightProfileRes} resource The expired profile.
   * @returns {void}
   */
  RemoveCachedData(resource)
  {
    EveSpaceObjectAttachmentUtils.releaseLightProfile(this, this.lights, resource);
  }

  /**
   * Ours: lets go of the light profiles' links when the set ends.
   *
   * @param {object} _options Destruct options.
   * @returns {void}
   */
  OnDestruct(_options)
  {
    const lights = this.lights;
    for (let index = 0; index < lights.length; index++)
    {
      const profile = lights[index].lightProfile;
      if (profile !== null) EveSpaceObjectAttachmentUtils.releaseLightProfile(this, lights, profile);
    }
  }

  /**
   * Carbon EveBannerSet::GetLights (cpp:466-491): the ONLY packed set with
   * a display gate in GetLights (its registration is unconditional,
   * cpp:457-464); an averageColor with zero alpha submits NOTHING (texture
   * not loaded yet, cpp:474-477); the loop iterates BY VALUE (`auto light`,
   * cpp:482) - the authored color is REPLACED entirely by
   * Saturate(averageColor, saturation) on a scratch copy (cpp:484 -
   * contrast EvePlaneSet's multiply); no blink/fade; point conversion on
   * the bone matrix.
   *
   * @adapted The light manager receives a JavaScript light record carrying the profile
   *   reference; average colour is read through the texture resource contract.
   * @carbon
   * @param {Tr2LightManager} lightManager The light manager that receives the lights.
   */
  GetLights(lightManager)
  {
    if (!this.display || this.lights.length === 0)
    {
      return;
    }
    const averageColor = EveBannerSet._averageColorScratch;
    this.GetAverageColor(averageColor);
    if (averageColor[3] === 0)
    {
      return;
    }

    const features = EveBannerSet._features;
    features.parentBrightness = this._activationStrength;
    features.parentScale = 1;
    const quality = lightManager.GetCurrentSpaceSceneShadowQuality();
    const record = EveBannerSet._lightRecord;
    const dataCopy = EveBannerSet._lightDataScratch;

    for (const light of this.lights)
    {
      dataCopy.Copy(light.lightData);
      EveSpaceObjectAttachmentUtils.saturate(dataCopy.color, averageColor, light.saturation);
      dataCopy.AsPerPointLightData(light.boneMatrix, features, quality, record);
      record.lightType = Tr2Light.POINT_LIGHT;
      record.lightData = light.lightData;
      record.lightProfile = EveSpaceObjectAttachmentUtils.lightProfile(this, light);
      record.owner = this;
      lightManager.AddLight(record);
      ReleaseLightRecord(record);
    }
  }

  static _debugTransform = mat4.create();

  static _debugBone = mat4.create();

  static _debugBounds = box3.create();

  static _debugLightColor = new Float32Array(4);

  static _debugBoxMin = [-0.5, -0.5, -0.005];

  static _debugBoxMax = [0.5, 0.5, 0.005];

  static _debugBannerColor = [0.1, 0.1, 0.7, 0.5];

  static _debugMissingBoneColor = [0.7, 0.1, 0.1, 0.5];

  /** Per-frame scratch - UpdateVisibility must not allocate. */
  static _aabbScratch = box3.create();

  static _sphereScratch = sph3.create();

  static _elementScratch = sph3.create();

  static _closestScratch = vec3.create();

  static _bannerScratch = box3.create();

  /** Carbon passes a single 1.0 density (cpp:154) - a banner is one flat quad. */
  static _uvDensities = [1];

  static _features = new LightFeatures();

  /**
   * Per-light scratch (Tr2LightManager::PerLightData, Tr2LightManager.h:55-85).
   *
   * @adapted A reused static record stands in for Carbon's per-call local;
   *   ReleaseLightRecord clears its object references after each submission
   *   to keep the local's lifetime.
   */
  static _lightRecord = CreateLightRecord();

  static _lightDataScratch = new LightData();

  static _averageColorScratch = new Float32Array(4);

  static _aspectTransform = mat4.create();

  static _aspectPosition = vec3.create();

  static _aspectPreviousPosition = vec3.create();

  /**
   * Clamps an authored curvature angle to the 0..180 degree range the arc
   * measurement assumes.
   *
   * @param {number} angle The angle in degrees.
   * @returns {number} The angle clamped to 0..180.
   */
  static _clampBannerAngle(angle)
  {
    return Math.max(0, Math.min(Number(angle), 180));
  }

  /**
   * Sums the transformed chord lengths of the horizontal curvature arc, sampled
   * at roughly one segment per five degrees, giving the banner's real U length
   * as the generated geometry would have it.
   *
   * @param {mat4} transform The banner transform.
   * @param {number} angle The curvature angle in degrees.
   * @param {number} halfAngle Half the angle, in radians.
   * @param {number} scaleX The arc's X scale.
   * @param {number} scaleZ The arc's Z scale.
   * @returns {number} The arc length.
   */
  static _measureHorizontalArc(transform, angle, halfAngle, scaleX, scaleZ)
  {
    const segments = 1 + Math.floor(angle / 5);
    const position = EveBannerSet._aspectPosition;
    const previous = EveBannerSet._aspectPreviousPosition;
    let length = 0;

    for (let index = 0; index <= segments; index++)
    {
      const value = index / segments;
      const sampleAngle = -halfAngle + value * 2 * halfAngle;
      vec3.set(
        position,
        Math.sin(sampleAngle) * scaleX,
        0,
        (Math.cos(sampleAngle) - 1) * scaleZ
      );
      vec3.transformMat4(position, position, transform);
      if (index) length += vec3.distance(previous, position);
      vec3.copy(previous, position);
    }
    return length;
  }

  /**
   * Sums the transformed chord lengths of the vertical curvature arc, sampled at
   * roughly one segment per five degrees, giving the banner's real V length as
   * the generated geometry would have it.
   *
   * @param {mat4} transform The banner transform.
   * @param {number} angle The curvature angle in degrees.
   * @param {number} halfAngle Half the angle, in radians.
   * @param {number} scaleY The arc's Y scale.
   * @param {number} scaleZ The arc's Z scale.
   * @returns {number} The arc length.
   */
  static _measureVerticalArc(transform, angle, halfAngle, scaleY, scaleZ)
  {
    const segments = 1 + Math.floor(angle / 5);
    const position = EveBannerSet._aspectPosition;
    const previous = EveBannerSet._aspectPreviousPosition;
    let length = 0;

    for (let index = 0; index <= segments; index++)
    {
      const value = index / segments;
      const sampleAngle = -halfAngle + value * 2 * halfAngle + Math.PI / 2;
      vec3.set(
        position,
        0,
        Math.cos(sampleAngle) * scaleY,
        (Math.sin(sampleAngle) - 1) * scaleZ
      );
      vec3.transformMat4(position, position, transform);
      if (index) length += vec3.distance(previous, position);
      vec3.copy(previous, position);
    }
    return length;
  }

  /**
   * Builds an EveBannerItem from a loose banner description, leaving the item's
   * own default in place for every field the source omits.
   *
   * @param {object|null} source The banner description; null gives a default item.
   * @returns {EveBannerItem} The new item.
   */
  static _copyBanner(source)
  {
    const banner = new EveBannerItem();
    if (!source) return banner;
    banner.bone = Number(source.bone ?? -1) | 0;
    vec3.copy(banner.position, source.position ?? banner.position);
    quat.copy(banner.rotation, source.rotation ?? banner.rotation);
    vec3.copy(banner.scaling, source.scaling ?? banner.scaling);
    banner.angleX = Number(source.angleX ?? 0);
    banner.angleY = Number(source.angleY ?? 0);
    banner.reference = Number(source.reference ?? 0) | 0;
    return banner;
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
   * Leaves adding a light to owners that override this native default.
   *
   * @implemented
   * @param {object} _light The Tr2Light.
   * @returns {void}
   * @carbon
   * @delegates ITr2LightOwner#AddLight
   */
  AddLight(_light)
  {
    return ITr2LightOwner.prototype.AddLight.call(this, _light);
  }

  /**
   * Leaves clearing lights to owners that override this native default.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates ITr2LightOwner#ClearLights
   */
  ClearLights()
  {
    return ITr2LightOwner.prototype.ClearLights.call(this);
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
   * Override point where a subclass releases the components it published; nothing by default.
   * Carbon: EveEntity::UnRegisterComponents (EveEntity.h:49), inherited unchanged.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates EveEntity#UnRegisterComponents
   */
  UnRegisterComponents()
  {
    return EveEntity.prototype.UnRegisterComponents.call(this);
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

// EveBannerSet_Blue.cpp: native exposure; unported contracts: ITr2LightOwner.
