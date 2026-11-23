// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildCloud.h
import { exposure as be } from "#be";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { Tr2DeviceResource } from "../../core/device/Tr2DeviceResource.js";
import { INotify, IsMatch } from "../../../blue/exposure/INotify.js";
import { IInitialize } from "../../../blue/exposure/IInitialize.js";
// Hand-maintained from Carbon source.
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { type } from "#schema";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
import { ITr2DebugRenderable, ITr2DebugRenderer2, Tr2DebugColor, Tr2DebugObjectReference } from "#interfaces";
import { ITr2Renderable } from "../../core/ITr2Renderable.js";
import { RenderingMode, TriBatchType } from "#consts/graphics";
import { Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";
import { Failed } from "../../../trinityal/ALResult.js";
import { Tr2BufferAL } from "../../../trinityal/Tr2BufferAL/Tr2BufferAL.js";
import { Tr2BufferDescriptionAL } from "../../../trinityal/Tr2BufferAL/Tr2BufferDescriptionAL.js";
import { Tr2VertexDefinition } from "../../core/vertex/Tr2VertexDefinition/Tr2VertexDefinition.js";
import { Tr2EffectStateManager } from "../../shader/Tr2EffectStateManager.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../core/context/Tr2RenderContext.js";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { Tr2RenderBatch } from "../../core/batch/TriRenderBatch/Tr2RenderBatch.js";
import { EveChildCloudPerObjectData } from "../../core/rawData/perObjectData/EveChildCloudPerObjectData.js";
import { trinity } from "../../CjsTrinity.js";
import { Tr2DeviceResourceState } from "../../core/device/deviceResourceState.js";


const LOCAL_MIN = vec3.fromValues(-0.5, -0.5, -0.5);
const LOCAL_MAX = vec3.fromValues(0.5, 0.5, 0.5);
const PARENT_TRANSFORM = mat4.create();
const BOUNDS_MIN = vec3.create();
const BOUNDS_MAX = vec3.create();


function updateBoundingSphere(cloud)
{
  vec3.transformMat4(BOUNDS_MIN, LOCAL_MIN, cloud.worldTransform);
  vec3.transformMat4(BOUNDS_MAX, LOCAL_MAX, cloud.worldTransform);
  vec4.set(
    cloud.boundingSphere,
    (BOUNDS_MIN[0] + BOUNDS_MAX[0]) * 0.5,
    (BOUNDS_MIN[1] + BOUNDS_MAX[1]) * 0.5,
    (BOUNDS_MIN[2] + BOUNDS_MAX[2]) * 0.5,
    vec3.distance(BOUNDS_MIN, BOUNDS_MAX) * 0.5);
}


/**
 * Describes a transformable volumetric cloud child, including its effect, editable volume, tessellation, LOD, and bounds state.
 *
 * Legacy transformable volumetric-cloud child. Trinity owns its authored
 * state, SRT composition, visibility, tessellated screen grid and draw data.
 * Source: trinity/trinity/Eve/SpaceObject/Children/EveChildCloud.cpp.
 */
@be.define({
  name: "EveChildCloud",
  // EveChildCloud.h:22-28: the C++ base list, in Carbon's order.
  inherit: [ ITr2Renderable, Tr2DeviceResource, IInitialize, INotify, EveSpaceObjectChild, ITr2DebugRenderable ],
  // EveChildCloud_Blue.cpp:11-42, in Carbon's order.
  interfaces: [ ITr2Renderable, IInitialize, INotify, EveSpaceObjectChild, IEveSpaceObjectChild ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE ],
    [ be.ATTR, "sortingModifier", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "effect", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "translation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "boundingSphere", be.READ ],
    [ be.ATTR, "preTesselationLevel", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "volume", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minScreenSize", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "cellScreenSize", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "currentLod", be.READ ],
    [ be.PROP_RO, "partTag" ],
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ]
  ]
})
export class EveChildCloud extends EveSpaceObjectChild
{
  @type.float32
  sortingModifier = 1;

  @type.uint64
  currentLod = 0;

  @type.float32
  minScreenSize = 0;


  @type.uint32
  preTesselationLevel = 32;

  @type.quat
  rotation = quat.create();

  @type.vec3
  translation = vec3.create();

  @type.vec3
  scaling = vec3.fromValues(1, 1, 1);

  @type.object.ref("Tr2Material")
  effect = null;

  @type.object.ref("EveCloudEditableVolume")
  volume = null;

  @type.float32
  cellScreenSize = 0.3;

  @type.boolean
  display = true;

  @type.vec4
  boundingSphere = vec4.create();

  /**
   * Runtime-local authored SRT transform.
   *
   * @carbon
   */
  localTransform = mat4.create();

  /**
   * Runtime world transform composed during the sync pass.
   *
   * @carbon
   */
  worldTransform = mat4.create();

  /**
   * Whether the last visibility pass accepted the cloud.
   *
   * @carbon
   */
  isVisible = false;

  /**
   * Carbon does not render the cloud before its first update.
   *
   * @carbon
   */
  hasUpdated = false;

  /**
   * LOD factor retained for an engine's tessellation selection.
   *
   * @carbon
   */
  lastLodFactor = 1;

  /** @carbon */
  _vertexBuffer = new Tr2BufferAL();

  /** @carbon */
  _indexBuffers = [];

  /** @carbon */
  _declaration = Tr2EffectStateManager.Unknown;

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; EveChildCloud.h:22-28).
  // The bag's inherit copies its methods, not its fields. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:27-63).

  /** Tr2DeviceResource: when set, the idle sweep skips this resource; only shared Trinity infrastructure sets it. */
  _neverPurge = false;

  /** Tr2DeviceResource: `NONE` or `PREPARED` (`Tr2DeviceResourceState`). */
  _state = Tr2DeviceResourceState.NONE;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) of the last use. */
  _stamp = 0;

  /** Tr2DeviceResource: moves on whenever this resource's registration stops being valid, so the old entry is dropped. */
  _generation = 0;

  /** Tr2DeviceResource: the generation of its entry in the registry, so it is registered once per generation. */
  _registeredGeneration = -1;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) before which a failed prepare is not tried again. */
  _retryAt = 0;

  /**
   * Carbon's constructor: prepares its grid.
   *
   * @adapted Carbon registers with the device and prepares here, as the
   *   Tr2DeviceResource base constructor registers (Tr2DeviceResource.cpp:10-13).
   *   Here it does both on its first use (IsGood at its use site), so one built
   *   and never drawn is never listed and holds no device objects, and one left
   *   unused is released (docs internal/decisions/device-resource-registration.md, Revised lifecycle § 2).
   */
  constructor()
  {
    super();
  }

  /**
   * Recreates native geometry; explicit destruction replaces C++ buffer assignment.
   *
   * @adapted explicit destruction replaces C++ buffer assignment, and only a
   *   prepared cloud prepares again; one not yet used is prepared by its first
   *   use (docs internal/decisions/device-resource-registration.md, Revised lifecycle § 2).
   * @carbon
   */

  Initialize()
  {
    this.ReleaseResources();
    if (this._state === Tr2DeviceResourceState.PREPARED) this.PrepareResources();
    return true;
  }

  /**
   * Carbon OnModified (cpp:200-209): a new tessellation level drops the vertex
   * and index buffers and prepares them again. The vertex declaration is kept.
   *
   * @adapted only a prepared cloud prepares again; one not yet used is prepared
   *   by its first use (docs internal/decisions/device-resource-registration.md, Revised lifecycle § 2).
   * @carbon
   */

  OnModified(value = null)
  {
    if (IsMatch(value, "preTesselationLevel"))
    {
      // Explicit destruction stands in for Carbon's buffer assignment and vector clear.
      this._vertexBuffer.Destroy();
      for (const buffer of this._indexBuffers) buffer.Destroy();
      this._indexBuffers.length = 0;
      if (this._state === Tr2DeviceResourceState.PREPARED) this.PrepareResources();
    }
    return true;
  }

  /**
   * Releases owned grid storage; preparation rebuilds both buffer kinds.
   * Carbon: trinity/Eve/SpaceObject/Children/EveChildCloud.cpp:274-350.
   *
   * @adapted idle release also destroys the vertex buffer retained by Carbon;
   *   explicit AL destruction frees registered storage without C++ member RAII.
   * @carbon
   */

  ReleaseResources()
  {
    this._declaration = Tr2EffectStateManager.Unknown;
    this._vertexBuffer.Destroy();
    for (const buffer of this._indexBuffers) buffer.Destroy();
    this._indexBuffers.length = 0;
  }

  /**
   * Releases final ownership because JavaScript has no deterministic destructor.
   *
   * Carbon: ~EveChildCloud (trinity/trinity/Eve/SpaceObject/Children/EveChildCloud.cpp:188-190).
   * @adapted Retains existing explicit JS member cleanup; the graph dispatches base hooks.
   */
  _Destructor()
  {
    this.ReleaseResources();
  }

  /**
   * Builds Carbon's staggered float2 grid and uint16 LODs (cpp:280-350).
   *
   * @adapted the AL description replaces the native stride/count overload.
   *   Native quirks retained: LODs stop ABOVE 16, and uint16 indices wrap.
   * @carbon
   */

  _OnPrepareResources()
  {
    const dimension = this.preTesselationLevel;
    const context = Tr2RenderContext_GetMainThreadRenderContext();
    if (!this._vertexBuffer.IsValid())
    {
      const vertices = new Float32Array((dimension + 1) * (dimension + 1) * 2); // alloc: authored grid vertex stream
      for (let j = 0; j <= dimension; j++)
      {
        for (let i = 0; i <= dimension; i++)
        {
          const offset = (i + j * (dimension + 1)) * 2;
          vertices[offset] = (i - 0.5 + 0.5 * (j % 2)) / (dimension - 0.5) * 2 - 1;
          vertices[offset + 1] = j / dimension * 2 - 1;
        }
      }
      if (Failed(this._vertexBuffer.Create(Tr2BufferDescriptionAL.create__Stride(
        8, vertices.length / 2, Tr2GpuUsage.VERTEX_BUFFER, Tr2CpuUsage.NONE
      ), vertices, context))) return false;
    }
    if (!this._indexBuffers.length)
    {
      let factor = 1;
      for (let dim = dimension; dim > 16; dim = Math.floor(dim / 2))
      {
        const indices = new Uint16Array(dim * dim * 6); // alloc: authored LOD index stream
        let offset = 0;
        for (let j = 0; j < dim; j++)
        {
          for (let i = 0; i < dim; i++)
          {
            const a = (i + j * (dimension + 1)) * factor;
            const b = (i + 1 + j * (dimension + 1)) * factor;
            const c = (i + (j + 1) * (dimension + 1)) * factor;
            const d = (i + 1 + (j + 1) * (dimension + 1)) * factor;
            indices[offset++] = a;
            indices[offset++] = b;
            indices[offset++] = j % 2 ? d : c;
            indices[offset++] = j % 2 ? d : c;
            indices[offset++] = j % 2 ? c : b;
            indices[offset++] = j % 2 ? a : d;
          }
        }
        const buffer = new Tr2BufferAL();
        if (Failed(buffer.Create(Tr2BufferDescriptionAL.create__Stride(
          2, indices.length, Tr2GpuUsage.INDEX_BUFFER, Tr2CpuUsage.NONE
        ), indices, context))) return false;
        this._indexBuffers.push(buffer);
        factor *= 2;
      }
    }
    if (this._declaration === Tr2EffectStateManager.Unknown)
    {
      const definition = EveChildCloud._vertexDefinition;
      if (definition.empty()) definition.Add("FLOAT32_2", "POSITION");
      this._declaration = Tr2EffectStateManager.getVertexDeclarationHandle(definition);
    }
    return true;
  }

  /**
   * Collects only visible, updated clouds with prepared geometry (cpp:218-230).
   *
   * @implemented
   * @carbon
   */

  GetRenderables(renderables)
  {
    if (!this.isVisible || !this.hasUpdated) return;
    // Registers with trinity on first use and renews it (Tr2DeviceResource.IsGood). Before the grid checks: preparing builds it.
    if (!this.IsGood() || !this._indexBuffers.length || this._declaration === Tr2EffectStateManager.Unknown) return;
    renderables.push(this);
  }

  /**
   * Distance from the renderer's view, less the scaled sorting radius (cpp:247-252).
   *
   * @implemented
   * @carbon
   */

  GetSortValue()
  {
    const { vec3_0 } = EveChildCloud.scratch;
    mat4.getTranslation(vec3_0, this.worldTransform);
    return vec3.distance(Tr2Renderer.GetViewPosition(), vec3_0) - vec3.length(this.scaling) * this.sortingModifier;
  }

  /**
   * Submits the native transparent indexed triangle grid (cpp:254-273).
   * Carbon creates a local batch and Commit copies it (TriRenderBatch.h:333-349).
   * The JS accumulator retains ownership, so each submission needs a fresh batch.
   *
   * @adapted
   * @carbon
   */

  GetBatches(batches, batchType, perObjectData)
  {
    if (batchType !== TriBatchType.TRIBATCHTYPE_TRANSPARENT || !this.effect ||
      this._declaration === Tr2EffectStateManager.Unknown || !this._indexBuffers.length) return;
    // Ask before drawing: renews what the effect holds, and skips it while its resource is not good.
    if (!this.effect.IsGood()) return;
    const indexBuffer = this._indexBuffers[Math.min(this.currentLod, this._indexBuffers.length - 1)];
    const batch = new Tr2RenderBatch();
    batch.SetMaterial(this.effect);
    batch.SetPerObjectData(perObjectData);
    batch.SetRenderingMode(RenderingMode.RM_ALPHA);
    batch.SetGeometry(this._declaration, this._vertexBuffer, 8, indexBuffer, 2);
    batch.SetDrawIndexedInstanced(indexBuffer.GetDesc().count, 1, 0, 0, 0);
    batches.Commit(batch);
  }

  /**
   * Fills the native 19-register VS block and selects grid LOD (cpp:352-407).
   *
   * @adapted RawData owns the single GPU transpose. Empty clipped bounds use a zero-area rectangle,
   *   replacing the donor's uninitialized points[0] read when every point is clipped.
   * @carbon
   */

  GetPerObjectData(accumulator)
  {
    const record = EveChildCloudPerObjectData.alloc(accumulator);
    if (!record) return null;
    const data = record.data;
    const projection = Tr2Renderer.GetProjectionTransform();
    const { mat4_0, mat4_1, mat4_2, vec3_0, vec4_0, vec4_1 } = EveChildCloud.scratch;
    data.SetAndTranspose("world", this.worldTransform);
    // Carbon world * view: local first, so gl-matrix reverses the operands.
    mat4.multiply(mat4_0, Tr2Renderer.GetViewTransform(), this.worldTransform);
    data.SetAndTranspose("worldView", mat4_0);
    mat4.transpose(mat4_1, mat4_0);
    vec4.set(vec4_0, 0, 0, -1, -Tr2Renderer.GetFrontClip());
    vec4.transformMat4(vec4_0, vec4_0, mat4_1);
    data.Set("nearPlaneLocal", vec4_0);
    if (!mat4.invert(mat4_1, mat4_0)) mat4.copy(mat4_1, mat4_0);
    data.SetAndTranspose("worldViewInv", mat4_1);
    vec3.set(vec3_0, 0, 0, 0);
    vec3.transformMat4(vec3_0, vec3_0, mat4_1);
    data.Set("eyePosLocal", vec3_0);
    // Carbon world * view * projection: projection is applied last.
    mat4.multiply(mat4_2, projection, mat4_0);
    vec3.set(vec3_0, 0, 0, 0);
    vec3.transformMat4(vec3_0, vec3_0, mat4_2);
    data.Set("screenDepth", vec3_0[2]);
    mat4.copy(mat4_2, projection);
    mat4_2[10] = -1;
    mat4_2[14] = -1000;
    if (!mat4.invert(mat4_1, mat4_2)) mat4.copy(mat4_1, mat4_2);
    data.SetAndTranspose("projectionInv", mat4_1);
    EveChildCloud.getProjectedCubeBounds(vec4_1, mat4_0, mat4_2, EveChildCloud.scratch);
    data.Set("screenSize", vec4_1);
    // Carbon bug CE-03: BOTH axes use back-buffer WIDTH (cpp:393-399).
    let size = Math.max(vec4_1[2] - vec4_1[0], vec4_1[3] - vec4_1[1]) *
      trinity.device.width / this.preTesselationLevel / this.lastLodFactor;
    this.currentLod = 0;
    while (size < this.cellScreenSize && this.currentLod + 1 < this._indexBuffers.length)
    {
      size *= 2;
      this.currentLod++;
    }
    return record;
  }

  /**
   * Carbon EveChildCloud::GetDebugOptions (cpp:438-445): its own box option,
   * then the editable volume's.
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */

  GetDebugOptions(options)
  {
    options.add("Bounding Box");
    if (this.volume)
    {
      this.volume.GetDebugOptions(options);
    }
  }

  /**
   * Carbon EveChildCloud::RenderDebugInfo (cpp:447-461): with "Bounding Box",
   * the unit box under the world transform; then the editable volume's debug
   * info under the same transform.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @carbon
   */

  RenderDebugInfo(renderer)
  {
    if (renderer.HasOption(this, "Bounding Box"))
    {
      const color = 0xff00ff00;
      renderer.DrawBox__Transform(
        Tr2DebugObjectReference.create__Object(this),
        this.worldTransform,
        LOCAL_MIN,
        LOCAL_MAX,
        ITr2DebugRenderer2.Effect.Wireframe,
        Tr2DebugColor.create__Uint32(color));
    }

    if (this.volume)
    {
      this.volume.RenderDebugInfo(renderer, this.worldTransform);
    }
  }

  /**
   * Advances the editable volume, composes local SRT with its live parent and refreshes bounds.
   *
   * @implemented
   * @carbon
   */

  UpdateSyncronous(updateContext, params)
  {
    if (this.volume)
    {
      this.volume.Update(updateContext.GetTime());
    }

    mat4.fromRotationTranslationScale(
      this.localTransform, this.rotation, this.translation, this.scaling);
    const parent = params.childParent ?? params.spaceObjectParent;
    const parentTransform = parent.GetLocalToWorldTransform(PARENT_TRANSFORM);
    // Carbon row-vector local * parent maps to parent * local in gl-matrix.
    mat4.multiply(this.worldTransform, parentTransform, this.localTransform);
    updateBoundingSphere(this);
    this.hasUpdated = true;
  }

  /**
   * Refreshes bounds from the transform finalized by the sync pass.
   *
   * @implemented
   * @carbon
   */

  UpdateAsyncronous(_updateContext, _params)
  {
    updateBoundingSphere(this);
  }

  /**
   * Applies Carbon's display, frustum and minimum-screen-size visibility gate.
   *
   * @implemented
   * @carbon
   */

  UpdateVisibility(updateContext, _parentTransform, _parentLod)
  {
    const frustum = updateContext.GetFrustum();
    this.isVisible = this.display &&
      frustum.IsSphereVisible(this.boundingSphere) &&
      frustum.GetPixelSizeAccross(this.boundingSphere) >=
        this.minScreenSize * updateContext.GetLodFactor();
    this.lastLodFactor = updateContext.GetLodFactor();
  }

  /**
   * Copies the current world-space sphere and always reports it available.
   *
   * @implemented
   * @carbon
   */

  GetBoundingSphere(out, _query = 0)
  {
    vec4.copy(out, this.boundingSphere);
    return true;
  }

  /**
   * Copies the transform composed during the last sync pass.
   *
   * @implemented
   * @carbon
   */

  GetLocalToWorldTransform(out)
  {
    return mat4.copy(out, this.worldTransform);
  }

  /**
   * Carbon always routes this legacy cloud through transparent rendering.
   *
   * @implemented
   * @carbon
   */

  HasTransparentBatches()
  {
    return true;
  }

  /**
   * Projects the clipped cube to screen bounds (EveChildCloud.cpp:69-160).
   *
   * @adapted visit the 12 unique edges instead of duplicated per-face edges;
   *   repeated candidates cannot change extrema. The all-points-clipped native
   *   bug reads uninitialized points[0]; use an explicit zero-area rectangle.
   */
  static getProjectedCubeBounds(out, worldView, projection, scratch)
  {
    const { vec4_0 } = scratch;
    const corners = [scratch.vec3_1, scratch.vec3_2, scratch.vec3_3, scratch.vec3_4, scratch.vec3_5, scratch.vec3_6, scratch.vec3_7, scratch.vec3_8];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < 8; i++)
    {
      vec3.set(corners[i], (i & 1) ? 0.5 : -0.5, (i & 2) ? 0.5 : -0.5, (i & 4) ? 0.5 : -0.5);
      vec3.transformMat4(corners[i], corners[i], worldView);
    }
    for (let i = 0; i < CUBE_EDGES.length; i += 2)
    {
      const a = corners[CUBE_EDGES[i]], b = corners[CUBE_EDGES[i + 1]];
      const v0 = a[2] + 1, v1 = b[2] + 1;
      for (let candidate = 0; candidate < 3; candidate++)
      {
        if (candidate === 0 && v0 <= 0) vec4.set(vec4_0, a[0], a[1], a[2], 0);
        else if (candidate === 1 && v1 <= 0) vec4.set(vec4_0, b[0], b[1], b[2], 0);
        else if (candidate === 2 && v0 * v1 < 0)
        {
          const t = v0 / (v0 - v1);
          vec4.set(vec4_0, a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2]), 0);
        }
        else continue;
        // Native deliberately projects w=0; the fake projection's translation is excluded.
        vec4.transformMat4(vec4_0, vec4_0, projection);
        const x = Math.max(-1, Math.min(1, vec4_0[0] / vec4_0[3]));
        const y = Math.max(-1, Math.min(1, vec4_0[1] / vec4_0[3]));
        minX = Math.min(minX, x); minY = Math.min(minY, y);
        maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
      }
    }
    // Explicit adaptation of the donor's empty-array undefined read.
    if (minX === Infinity) minX = minY = maxX = maxY = 0;
    vec4.set(out, minX, minY, maxX, maxY);
  }

  static _vertexDefinition = new Tr2VertexDefinition();

  static scratch = {
    mat4_0: mat4.create(), mat4_1: mat4.create(), mat4_2: mat4.create(),
    vec3_0: vec3.create(), vec4_0: vec4.create(), vec4_1: vec4.create(),
    vec3_1: vec3.create(), vec3_2: vec3.create(), vec3_3: vec3.create(), vec3_4: vec3.create(),
    vec3_5: vec3.create(), vec3_6: vec3.create(), vec3_7: vec3.create(), vec3_8: vec3.create()
  };

}

// EveChildCloud_Blue.cpp: native exposure.

// Native anonymous GetProjectedCubeBounds (cpp:69-160). Enumerating the 12
// unique edges instead of each face's edges removes duplicate extrema only.
const CUBE_EDGES = [0, 1, 0, 2, 0, 4, 1, 3, 1, 5, 2, 3, 2, 6, 3, 7, 4, 5, 4, 6, 5, 7, 6, 7];
