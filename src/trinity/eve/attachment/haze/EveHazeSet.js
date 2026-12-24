import { exposure as be } from "#be";
import { ITr2LightOwner } from "../../lights/ITr2LightOwner.js";
import { EveSpaceObjectAttachmentUtils } from "../EveSpaceObjectAttachmentUtils.js";
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveHazeSet.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveHazeSet.cpp
import { EveEntity } from "../../EveEntity.js";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { box3 } from "#math/box3";
import { mat3 } from "#math/mat3";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { meta, type } from "#schema";
import { IEveSpaceObjectAttachment } from "../IEveSpaceObjectAttachment.js";
import { EveHazeSetLight } from "./EveHazeSetLight.js";
import { EveComponentType } from "../../EntityComponents.js";
import { Tr2Light } from "../../lights/Tr2Light.js";
import { CreateLightRecord, MatrixCopyFrom3x4, ReleaseLightRecord } from "../../lights/lightConversion.js";
import { LightFeatures } from "../../lights/LightFeatures.js";
import { CreateItemSetBoundingBoxes, GetItemSetAabb } from "../itemSetBounds.js";
import { TriBatchType } from "#consts/graphics";
import { Tr2RenderReason } from "../../../generated/trinityCore/enums.js";
import { Tr2Renderer } from "../../../core/Tr2Renderer.js";
import { Tr2RenderBatch } from "../../../core/batch/TriRenderBatch/index.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../../core/context/Tr2RenderContext.js";
import { SharedGeometryBuffer } from "../../../core/mesh/TriGeometryResAllocations.js";
import { Tr2VertexDefinition } from "../../../core/vertex/Tr2VertexDefinition/index.js";
import { Tr2EffectStateManager } from "../../../shader/Tr2EffectStateManager.js";
import { Tr2DeviceResource } from "../../../core/device/Tr2DeviceResource.js";
import { Tr2SuballocatedBufferAllocation } from "../../../core/device/Tr2SuballocatedBuffer/index.js";
import { ITr2DebugRenderer2 } from "../../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../../blue/interfaces/Tr2DebugObjectReference.js";
import { Tr2DeviceResourceState } from "../../../core/device/deviceResourceState.js";
import { BlueList } from "#blue";
import { EveHazeSetItem } from "./EveHazeSetItem.js";

// Carbon's function-local s_hazeVertexDecl (EveHazeSet.cpp:131-145), stream 0:
// it lands on HazeVertex (cpp:15-31) - three transform rows, three inverse
// rows, hazeData and colour as float4, then the corner index and bone index
// as bytes with two bytes of padding: 132 bytes.
const HAZE_VERTEX_DEFINITION = new Tr2VertexDefinition();
for (let usageIndex = 0; usageIndex < 7; usageIndex++) HAZE_VERTEX_DEFINITION.Add("FLOAT32_4", "TEXCOORD", usageIndex);
HAZE_VERTEX_DEFINITION.Add("FLOAT32_4", "COLOR", 0);
HAZE_VERTEX_DEFINITION.Add("UBYTE_4", "TEXCOORD", 7);

/** sizeof( HazeVertex ). */
const HAZE_VERTEX_SIZE = 132;

/** Carbon's s_boxInds (cpp:157-164): each box face's four corners. */
const BOX_INDICES = [ [ 0, 1, 2, 3 ], [ 7, 6, 5, 4 ], [ 0, 4, 5, 1 ], [ 3, 2, 6, 7 ], [ 1, 5, 6, 2 ], [ 4, 0, 3, 7 ] ];

/**
 * Carbon's XMQuaternionRotationMatrix: the rotation of the upper 3x3, read as
 * it stands (no scale is divided out, unlike mat4.getRotation). The byte
 * layouts agree, so gl-matrix's fromMat3 yields the same quaternion.
 * @param {quat} out
 * @param {mat4} m
 * @returns {quat} out
 */
function QuaternionRotationMatrix(out, m)
{
  return quat.fromMat3(out, mat3.fromMat4(DEBUG_BASIS, m));
}

// RenderDebugInfo scratch (debug drawing is single-threaded).
const DEBUG_BASIS = mat3.create();
const DEBUG_BONE = mat4.create();
const DEBUG_TRANSFORM = mat4.create();
const DEBUG_WORLD = mat4.create();
const DEBUG_ROTATION = quat.create();
const DEBUG_BONE_ROTATION = quat.create();
const DEBUG_POSITION = vec3.create();
const DEBUG_LIGHT_COLOR = vec4.create();

/** The unit box Carbon draws for each haze (cpp:348-349). */
const DEBUG_BOX_MIN = vec3.fromValues(-0.5, -0.5, -0.5);
const DEBUG_BOX_MAX = vec3.fromValues(0.5, 0.5, 0.5);


/**
 * A hull's authored haze volumes, owning their per-bone bounds and the point
 * lights the haze emits.
 */
@be.define({
  name: "EveHazeSet",
  // EveHazeSet.h:40-45: the C++ base list, in Carbon's order.
  inherit: [ IEveSpaceObjectAttachment, IInitialize, Tr2DeviceResource, ITr2LightOwner, EveEntity ],
  // EveHazeSet_Blue.cpp:10-22, in Carbon's order.
  interfaces: [ IInitialize, IEveSpaceObjectAttachment, ITr2LightOwner, EveEntity ],
  members: [
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "hazes", be.READ | be.PERSIST ],
    [ be.ATTR, "effect", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "Rebuild", be.WRAP ],
    [ meta.ATTR, "lights", meta.PERSIST ]
  ]
})
export class EveHazeSet extends IEveSpaceObjectAttachment
{
  // Inherited from EveEntity (EveEntity.h:58-61); its constructor body is empty (EveEntity.cpp:36-41).

  /** m_registry (EveComponentRegistry*) - runtime-only. */
  registry = null;

  /** m_componentIndexLookup (std::vector<std::pair<uint32_t, uint32_t>>) - runtime-only. */
  _componentIndexLookup = new Map();

  /** m_indexInRegistry (size_t) - runtime-only. */
  indexInRegistry = -1;

  /** m_effect (Tr2EffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2Effect")
  effect = null;

  /** m_display (bool) [READWRITE, PERSIST] */
  @type.boolean
  display = true;

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_hazes (PEveHazeSetItemVector) [READ, PERSIST] */
  @type.list("EveHazeSetItem")
  hazes = new BlueList();

  /** @carbon */
  @type.object.embed.array("EveHazeSetLight")
  lights = [];

  /** m_aabb - the union of every haze that rides the parent transform. */
  _staticBounds = box3.create();

  /** m_boundingBoxes - [{ boneIndex, bounds }], ascending. */
  _boneBounds = [];

  /** Carbon m_activationStrength (ctor 0, EveHazeSet.cpp:66) and
   * m_boosterGain (ctor `false` = 0.0f, cpp:67 - a float initialized with a
   *
   * @carbon
   * bool, verbatim quirk). Lights are BLACK until UpdateLights runs. */
  _activationStrength = 0;

  /** @carbon */
  _boosterGain = 0;

  /**
   * m_vertexDeclHandle
   *
   * @carbon
   */
  _vertexDeclHandle = Tr2EffectStateManager.Unknown;

  /**
   * m_vertexCount: 24 per haze, a box of six quads.
   *
   * @carbon
   */
  _vertexCount = 0;

  /**
   * m_parentMirrored (h:112): the parent transform flips winding, so the reversed quad indices draw.
   *
   * @carbon
   */
  _parentMirrored = false;

  /**
   * m_vertexBuffer (h:110): the shared-buffer allocation, invalid until prepared.
   *
   * @carbon
   */
  _vertexBuffer = new Tr2SuballocatedBufferAllocation();

  /**
   * m_cachedTransforms: each haze's local transform.
   *
   * @carbon
   */
  _cachedTransforms = [];

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; EveHazeSet.h:40-45).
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
   * Carbon's constructor (cpp:62-70). Destruct unregisters it.
   *
   * @adapted Carbon registers with the device here, as the Tr2DeviceResource
   *   base constructor does (Tr2DeviceResource.cpp:10-13). Here the set registers
   *   on use (IsGood at its use site), so one built and never drawn is never
   *   listed and one left unused is released.
   */
  constructor()
  {
    super();
  }

  /**
   * Carbon's destructor (cpp:76-78) is empty; what it releases is its
   * members' and bases': the m_vertexBuffer Allocation destructor frees the
   * shared-buffer range (Tr2SuballocatedBuffer.cpp:184-190) and the
   * Tr2DeviceResource destructor unregisters (Tr2DeviceResource.cpp:15-18).
   *
   * JavaScript has no deterministic destructor, so the owner calls this
   * explicitly. No owner calls Destruct yet.
   *
   * Carbon: ~EveHazeSet (trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveHazeSet.cpp:76-78).
   * @adapted Retains existing explicit JS member cleanup; the graph dispatches base hooks.
   */
  _Destructor()
  {
    if (this._vertexBuffer.IsValid()) this._vertexBuffer._parent.Free(this._vertexBuffer);
  }

  /**
   * Sets the effect that draws the haze volumes.
   *
   * @implemented
   * @carbon
   * @param {Tr2Effect|null} effect The effect, or null.
   */
  Setup(effect)
  {
    this.effect = effect ?? null;
  }

  /**
   * Carbon Initialize (cpp:77-82): the device half, then the bounds.
   *
   * @adapted Carbon prepares here (cpp:79); here nothing prepares during a
   *   build: the first use (IsGood) does, so a build that fails or is never drawn
   *   holds no device objects.
   * @carbon
   * @returns {boolean} Always true.
   */
  Initialize()
  {
    this.CreateBoundingBox();
    return true;
  }

  /**
   * Carbon Rebuild (cpp:298-303): release and prepare the device half again,
   * then the bounds.
   *
   * @adapted only a prepared set prepares again; one not yet used is prepared by
   *   its first use.
   */
  Rebuild()
  {
    this.ReleaseResources(0);
    if (this._state === Tr2DeviceResourceState.PREPARED) this.PrepareResources();
    this.CreateBoundingBox();
  }

  /**
   * Carbon ReleaseResources (cpp:105-109): forgets the vertex declaration and
   * frees the vertex range back to the shared buffer.
   *
   * @adapted the allocation's own parent stands in for g_sharedBuffer, since
   *   the shared buffer here is per render context (TriGeometryResAllocations).
   * @carbon
   * @param {number} _storage The storage to release; unused.
   */
  ReleaseResources(_storage)
  {
    this._vertexDeclHandle = Tr2EffectStateManager.Unknown;
    if (this._vertexBuffer.IsValid()) this._vertexBuffer._parent.Free(this._vertexBuffer);
  }

  /**
   * Carbon OnPrepareResources (cpp:117-203): the declaration, then 24
   * vertices per haze - each box face's four corners carrying the haze's
   * local transform and inverse as rows, its haze data and colour, the corner
   * index and bone index - into the shared buffer, and quad-list indices for
   * all of them.
   *
   * @implemented
   * @carbon
   * @returns {boolean} False when the declaration or the allocation fails; otherwise true.
   */
  _OnPrepareResources()
  {
    this._cachedTransforms = [];

    if (this._vertexBuffer.IsValid()) return true;
    if (!this.hazes.length) return true;

    this._vertexDeclHandle = Tr2EffectStateManager.getVertexDeclarationHandle(HAZE_VERTEX_DEFINITION);
    if (this._vertexDeclHandle === Tr2EffectStateManager.Unknown) return false;

    this._vertexCount = 24 * this.hazes.length;
    const bytes = new Uint8Array(this._vertexCount * HAZE_VERTEX_SIZE);
    const view = new DataView(bytes.buffer);
    const inverse = mat4.create();

    this.hazes.forEach((haze, i) =>
    {
      // Carbon TransformationMatrix( scaling, rotation, position ) and Inverse.
      const transform = mat4.fromRotationTranslationScale(mat4.create(), haze.rotation, haze.position, haze.scaling);
      mat4.invert(inverse, transform);

      for (let face = 0; face < 6; face++)
      {
        for (let corner = 0; corner < 4; corner++)
        {
          const base = (i * 24 + face * 4 + corner) * HAZE_VERTEX_SIZE;

          // Row N = (m._1N, m._2N, m._3N, m._4N); Carbon's _rc sits at
          // memory (r - 1) * 4 + (c - 1), which the byte layouts share.
          for (let r = 0; r < 3; r++)
          {
            for (let c = 0; c < 4; c++)
            {
              view.setFloat32(base + r * 16 + c * 4, transform[c * 4 + r], true);
              view.setFloat32(base + 48 + r * 16 + c * 4, inverse[c * 4 + r], true);
            }
          }
          for (let c = 0; c < 4; c++)
          {
            view.setFloat32(base + 96 + c * 4, haze.hazeData[c], true);
            view.setFloat32(base + 112 + c * 4, haze.color[c], true);
          }
          bytes[base + 128] = BOX_INDICES[face][corner];
          bytes[base + 129] = haze.boneIndex & 0xff;
        }
      }
      this._cachedTransforms.push(transform);
    });

    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
    const allocation = SharedGeometryBuffer(renderContext).Allocate(HAZE_VERTEX_SIZE, this._vertexCount, bytes, renderContext);
    if (!allocation) return false;
    this._vertexBuffer = allocation;

    Tr2Renderer.ReserveQuadListIndexBuffer(this._vertexCount / 4);
    return true;
  }

  /**
   * Carbon GetBatches (cpp:254-292): one additive batch of all the boxes,
   * indexed as quads, never in a reflection.
   *
   * @adapted Ours: asks the set and its effect IsGood first, which renews their device resources, before the vertex
   *   buffer and declaration tests that Carbon makes first. The indices are set from the index allocation's buffer and
   *   stride, where Carbon passes the allocation to SetInidices.
   * @carbon
   * @param {ITriRenderBatchAccumulator} accumulator The accumulator that receives the batch.
   * @param {number} batchType A TriBatchType value; only additive draws.
   * @param {Tr2PerObjectData} perObjectData The per-object data set on the batch.
   * @param {number} reason A Tr2RenderReason value; a reflection draws nothing.
   */
  GetBatches(accumulator, batchType, perObjectData, reason = Tr2RenderReason.TR2RENDERREASON_NORMAL)
  {
    if (batchType !== TriBatchType.TRIBATCHTYPE_ADDITIVE || reason === Tr2RenderReason.TR2RENDERREASON_REFLECTION) return;
    if (!this.display || !this.effect) return;
    // Registers with trinity on first use and renews it (Tr2DeviceResource.IsGood). Before the buffer checks: preparing builds them.
    const good = this.IsGood();
    // Asked with it, not after: renews what the effect holds, and skips it while its resource is not good.
    const effectGood = this.effect.IsGood();
    if (!good || !effectGood) return;
    if (!this._vertexBuffer.IsValid() || this._vertexDeclHandle === Tr2EffectStateManager.Unknown) return;

    // cpp:278.
    const indexBuffer = this._parentMirrored ? Tr2Renderer.GetReversedQuadListIndexBuffer() : Tr2Renderer.GetQuadListIndexBuffer();
    if (!indexBuffer.IsValid()) return;

    const vertices = this._vertexBuffer;
    const batch = new Tr2RenderBatch();
    batch.SetMaterial(this.effect);
    batch.SetPerObjectData(perObjectData);
    batch.SetVertexDeclaration(this._vertexDeclHandle);
    batch.SetStreamSource(0, vertices.GetBuffer(), vertices.GetStride());
    batch.SetIndices(indexBuffer.GetBuffer(), indexBuffer.GetStride());
    batch.SetDrawIndexedInstanced(this._vertexCount / 2 * 3, 1, indexBuffer.GetStartIndex(), vertices.GetOffset() / vertices.GetStride(), 0);
    accumulator.Commit(batch);
  }

  /**
   * Carbon CreateBoundingBox (EveHazeSet.cpp:245-248): one delegation to the
   * shared item-set helper, always skinned.
   *
   * @implemented
   * @carbon
   */
  CreateBoundingBox()
  {
    CreateItemSetBoundingBoxes(this._staticBounds, this._boneBounds, true, this.hazes);
  }

  /**
   * Carbon EveHazeSet::UpdateVisibility (cpp:208-218). Unlike the other sets
   * this one has no GetAabb of its own and never gates the bone count, because
   * its bounds are always built skinned.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext The frame's update context; supplies the frustum.
   * @param {mat4} parentTransform The parent's world transform.
   * @param {Float32Array|null} bones Packed Float4x3 bone matrices.
   * @param {number} boneCount The number of bones.
   * @returns {boolean} Whether the set's box is in the frustum.
   */
  UpdateVisibility(updateContext, parentTransform, bones = null, boneCount = 0)
  {
    // Carbon IsMirrored (Utilities/MatrixUtils.cpp:28-31): Determinant( m ) < 0; a transpose keeps it.
    this._parentMirrored = mat4.determinant(parentTransform) < 0;
    const aabb = GetItemSetAabb(
      EveHazeSet._aabbScratch,
      this._staticBounds,
      this._boneBounds,
      bones,
      boneCount
    );
    if (box3.isEmpty(aabb))
    {
      return false;
    }

    box3.transformMat4(aabb, aabb, parentTransform);
    return updateContext.GetFrustum().IsBoxVisible(aabb);
  }

  /**
   * Appends an authored haze item; the bounds only pick it up on the next
   * Rebuild.
   *
   * @implemented
   * @carbon
   * @param {EveHazeSetItem} item The haze item.
   */
  AddHazeItem(item)
  {
    this.hazes.push(item);
  }

  /**
   * Carbon EveHazeSet::GetDebugOptions (cpp:319-323).
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("Haze Sets");
    options.add("Haze Sets Lights");
  }

  /**
   * Carbon EveHazeSet::RenderDebugInfo (cpp:326-381): two independent options.
   *
   * "Haze Sets" draws every haze as a unit box twice - wireframe, then solid
   * with a zero colour - owned by the haze. A haze with a bone in range has its
   * position moved through the bone and its rotation followed by the bone's
   * rotation before the box transform is built; an out-of-range bone is
   * silently ignored (no colour change, unlike the banner and sprite sets).
   *
   * "Haze Sets Lights" draws each light twice, inner then outer radius, owned
   * by the light's haze.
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
    if (renderer.HasOption(this, "Haze Sets"))
    {
      for (const haze of this.hazes)
      {
        const boneIndex = haze.boneIndex;
        const rotation = quat.copy(DEBUG_ROTATION, haze.rotation);
        const position = vec3.copy(DEBUG_POSITION, haze.position);

        if (boneIndex > -1 && boneIndex < boneCount)
        {
          const boneTF = mat4.identity(DEBUG_BONE);
          MatrixCopyFrom3x4(boneTF, bones, boneIndex);
          vec3.transformMat4(position, position, boneTF);

          // Carbon: XMQuaternionMultiply( rotation, XMQuaternionRotationMatrix( boneTF ) ) -
          // rotation first, then the bone's, so the Hamilton product is bone * rotation.
          QuaternionRotationMatrix(DEBUG_BONE_ROTATION, boneTF);
          quat.multiply(rotation, DEBUG_BONE_ROTATION, rotation);
        }

        // Carbon (row-vector): XMMatrixTransformation( 0, identity, scaling, 0, rotation, position ) = S * R * T.
        const t = mat4.fromRotationTranslationScale(DEBUG_TRANSFORM, rotation, position, haze.scaling);
        // Carbon (row-vector): t * parentTransform.
        const world = mat4.multiply(DEBUG_WORLD, parentTransform, t);

        renderer.DrawBox__Transform(
          Tr2DebugObjectReference.create__Object(haze),
          world,
          DEBUG_BOX_MIN,
          DEBUG_BOX_MAX,
          ITr2DebugRenderer2.Effect.Wireframe,
          Tr2DebugColor.create__Uint32ZFail(0xff00ffff, 0x2200ffff));
        renderer.DrawBox__Transform(
          Tr2DebugObjectReference.create__Object(haze),
          world,
          DEBUG_BOX_MIN,
          DEBUG_BOX_MAX,
          ITr2DebugRenderer2.Effect.Solid,
          Tr2DebugColor.create__Uint32(0));
      }
    }

    if (renderer.HasOption(this, "Haze Sets Lights"))
    {
      for (const l of this.lights)
      {
        const t = mat4.fromTranslation(DEBUG_TRANSFORM, l.lightData.position);
        // Carbon (row-vector): TranslationMatrix( l.lightData.position ) * l.boneMatrix.
        mat4.multiply(t, l.boneMatrix, t);

        const c = vec4.copy(DEBUG_LIGHT_COLOR, l.lightData.color);

        c[3] = 0.5;

        // Carbon quirk (cpp:361): `>` not `>=`, so an index equal to the haze
        // count reads one past the end; reproduced as an undefined read.
        const hazeItem = l.index > this.hazes.length ? null : this.hazes[l.index];

        renderer.DrawSphere__TransformRadius(
          Tr2DebugObjectReference.create__Object(hazeItem),
          t,
          l.lightData.innerRadius,
          10,
          ITr2DebugRenderer2.Effect.Solid,
          Tr2DebugColor.create__Color(c));

        c[3] = 0.3;
        renderer.DrawSphere__TransformRadius(
          Tr2DebugObjectReference.create__Object(hazeItem),
          t,
          l.lightData.radius,
          10,
          ITr2DebugRenderer2.Effect.Solid,
          Tr2DebugColor.create__Color(c));
      }
    }
  }

  /**
   * Sets a shader option on the haze effect, doing nothing when no effect is attached.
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
   * Appends a value copy of an already constructed attachment light.
   * Carbon: EveHazeSet::AddLightFromSOF (trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveHazeSet.cpp:391-394).
   *
   * @adapted Explicit Copy replaces std::vector's implicit struct copy.
   * @param {EveHazeSetLight} light The typed light to append.
   * @returns {void}
   */
  AddLightFromSOF(light)
  {
    this.lights.push(new EveHazeSetLight().Copy(light));
  }

  /**
   * Carbon EveHazeSet::RegisterComponents (cpp:394-401): LightOwner when
   * lights are authored.
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry && this.lights.length)
    {
      registry.RegisterComponent(EveComponentType.LightOwner, this);
    }
  }

  /**
   * Carbon EveHazeSet::UpdateLights (cpp:219-239): the shared packed-set
   * bone pattern (boneIndex >= 0; column-stride Float4x3 unpack; 4th
   * column zeroed, [15] = 1; boneMatrix *= parentTransform - Carbon
   * row-vector, bone FIRST: gl operands SWAP; else copy the parent). Stamps
   * BOTH activationStrength and boosterGain (cpp:237-238).
   *
   * @adapted Carbon skips bone 0 here (EveHazeSet.cpp:223; CE-27), so a light on binding 0
   *   gets only the parent transform. Binding 0 is a mesh bone binding and can
   *   be animated - the Bowhead (orecs2_t1) moves its MASTER binding through
   *   Normal2Warp - so ours applies bone 0 like any other.
   * @carbon
   * @param {mat4} parentTransform The parent's world transform.
   * @param {Float32Array|null} bones Packed Float4x3 bone matrices.
   * @param {number} boneCount The number of bones.
   * @param {number} activationStrength The parent's activation strength, stored for GetLights.
   * @param {number} boosterGain The booster gain, stored for GetLights.
   */
  UpdateLights(parentTransform, bones, boneCount, activationStrength, boosterGain = 0)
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
    this._boosterGain = Number(boosterGain) || 0;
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
   * Carbon EveHazeSet::GetLights (cpp:403-418): parentBrightness is set
   * INSIDE the loop (cpp:409) because boosterGainInfluence lights multiply
   * it by the booster gain (cpp:410-413); point conversion on the bone
   * matrix; no blink/fade, no gates.
   *
   * @adapted Profile-index packing is by-reference per lightConversion.js conventions.
   * @carbon
   * @param {Tr2LightManager} lightManager The light manager that receives the lights.
   */
  GetLights(lightManager)
  {
    const features = EveHazeSet._features;
    features.parentScale = 1;
    const quality = lightManager.GetCurrentSpaceSceneShadowQuality();
    const record = EveHazeSet._lightRecord;

    for (const light of this.lights)
    {
      features.parentBrightness = this._activationStrength;
      if (light.boosterGainInfluence)
      {
        features.parentBrightness *= this._boosterGain;
      }
      light.lightData.AsPerPointLightData(light.boneMatrix, features, quality, record);
      record.lightType = Tr2Light.POINT_LIGHT;
      record.lightData = light.lightData;
      record.lightProfile = EveSpaceObjectAttachmentUtils.lightProfile(this, light);
      record.owner = this;
      lightManager.AddLight(record);
      ReleaseLightRecord(record);
    }
  }

  /** Per-frame scratch - UpdateVisibility must not allocate. */
  static _aabbScratch = box3.create();

  static _features = new LightFeatures();

  /**
   * Per-light scratch (Tr2LightManager::PerLightData, Tr2LightManager.h:55-85).
   *
   * @adapted A reused static record stands in for Carbon's per-call local;
   *   ReleaseLightRecord clears its object references after each submission
   *   to keep the local's lifetime.
   */
  static _lightRecord = CreateLightRecord();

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

// EveHazeSet_Blue.cpp: native exposure; unported contracts: ITr2LightOwner.
