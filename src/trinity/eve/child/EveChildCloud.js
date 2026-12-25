// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildCloud.h
import { exposure as be } from "#be";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { Tr2DeviceResource } from "../../core/device/Tr2DeviceResource.js";
import { INotify, IsMatch } from "#exposure/interfaces/INotify";
import { IInitialize } from "#exposure/interfaces/IInitialize";
// Hand-maintained from Carbon source.
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { meta, type } from "#schema";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
import { ITr2DebugRenderer2 } from "../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../blue/interfaces/Tr2DebugObjectReference.js";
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
export class EveChildCloud extends ITr2Renderable
{
  // Inherited from EveSpaceObjectChild (trinity/trinity/Eve/SpaceObject/Children/EveSpaceObjectChild.h:404-409)
  /** @carbon */
  @type.sharedString
  name = "";

  /** @carbon */
  _owner = null;

  /** @carbon */
  _parent = null;

  /** @carbon */
  partTag = 0;

  /** m_sortingModifier (float) [READWRITE, PERSIST] */
  @type.float32
  sortingModifier = 1;

  /** m_currentIB [READ]: the index buffer, so the LOD, in use. */
  @type.uint64
  currentLod = 0;

  /** m_minScreenSize (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "LOD"
  })
  minScreenSize = 0;


  /** m_preTesselationLevel (uint32_t) [READWRITE, PERSIST, NOTIFY] */
  @type.uint32
  preTesselationLevel = 32;

  /** m_rotation (Quaternion) [READWRITE, PERSIST] */
  @type.quat
  rotation = quat.create();

  /** m_translation (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  translation = vec3.create();

  /** m_scaling (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  scaling = vec3.fromValues(1, 1, 1);

  /** m_effect (Tr2MaterialPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2Material")
  effect = null;

  /** m_volume (EveCloudEditableVolumePtr) [READWRITE, PERSIST] */
  @type.object.ref("EveCloudEditableVolume")
  volume = null;

  /** m_cellScreenSize (float) [READWRITE, PERSIST] */
  @type.float32
  cellScreenSize = 0.3;

  /** m_display (bool) [READWRITE] */
  @type.boolean
  display = true;

  /** m_boundingSphere (Vector4) [READ] */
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
   * Carbon's constructor: prepares its grid.
   *
   * @adapted Carbon registers with the device and prepares here, as the
   *   Tr2DeviceResource base constructor registers (Tr2DeviceResource.cpp:10-13).
   *   Here it does both on its first use (IsGood at its use site), so one built
   *   and never drawn is never listed and holds no device objects, and one left
   *   unused is released.
   */
  constructor()
  {
    super();
    // EveSpaceObjectChild's constructor body is empty (EveSpaceObjectChild.cpp:8-10).
  }

  /**
   * Recreates native geometry; explicit destruction replaces C++ buffer assignment.
   *
   * @returns {boolean} Always true.
   * @adapted explicit destruction replaces C++ buffer assignment, and only a
   *   prepared cloud prepares again; one not yet used is prepared by its first
   *   use.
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
   * @param {*} [value] The changed member, matched against "preTesselationLevel" with IsMatch.
   * @returns {boolean} Always true.
   * @adapted only a prepared cloud prepares again; one not yet used is prepared
   *   by its first use.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(value = null)
  {
    if (IsMatch(value, "preTesselationLevel"))
    {
      // Explicit destruction stands in for Carbon's buffer assignment and vector clear.
      this._vertexBuffer.Destroy();
      const indexBuffers = this._indexBuffers;
      for (let i = 0; i < indexBuffers.length; i++)
      {
        const buffer = indexBuffers[i];
        buffer.Destroy();
      }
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
    const indexBuffers = this._indexBuffers;
    for (let i = 0; i < indexBuffers.length; i++)
    {
      const buffer = indexBuffers[i];
      buffer.Destroy();
    }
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
   * @returns {boolean} False when a buffer or the vertex declaration could not be created, otherwise true.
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
   * @param {Array} renderables Receives this cloud when it is visible, updated and its geometry is prepared.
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
   * @returns {number} Distance from the view position to the cloud, less the scaling length times sortingModifier.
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
   * @param {object} batches The batch accumulator that receives the batch.
   * @param {number} batchType The TriBatchType being collected; only the transparent pass draws.
   * @param {object} perObjectData Per-object data set on the batch.
   * @param {number} _reason A Tr2RenderReason value; unused, as in Carbon.
   * @adapted Ours: asks the effect IsGood before drawing, which renews its device resources.
   * @carbon
   */
  GetBatches(batches, batchType, perObjectData, _reason)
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
   * @param {object} accumulator The batch accumulator the record is allocated from.
   * @returns {object|null} The filled per-object record, or null when none could be allocated.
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
    // CE-03, fixed upstream in trinity 0f9440b64: the vertical extent is scaled by the back-buffer height, where
    // Carbon at a0d47196 used the width for both (cpp:393-399).
    const x = (vec4_1[2] - vec4_1[0]) * trinity.device.width;
    const y = (vec4_1[3] - vec4_1[1]) * trinity.device.height;
    let size = Math.max(x, y) / this.preTesselationLevel / this.lastLodFactor;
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
   * @param {object} updateContext Scene-wide EveUpdateContext; supplies the time for the editable volume.
   * @param {object} params EveChildUpdateParams; supplies the child or space-object parent.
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
    // Carbon EveChildCloud.cpp:419-427: the child parent's transform, else the space object's.
    if (params.childParent)
    {
      params.childParent.GetLocalToWorldTransform(PARENT_TRANSFORM);
    }
    else
    {
      params.spaceObjectParent.GetLocalToWorldTransform(PARENT_TRANSFORM);
    }
    // Carbon row-vector local * parent maps to parent * local in gl-matrix.
    mat4.multiply(this.worldTransform, PARENT_TRANSFORM, this.localTransform);
    updateBoundingSphere(this);
    this.hasUpdated = true;
  }

  /**
   * Refreshes bounds from the transform finalized by the sync pass.
   *
   * @param {object} _updateContext Scene-wide EveUpdateContext; unused.
   * @param {object} _params EveChildUpdateParams; unused.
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
   * @param {object} updateContext Scene-wide EveUpdateContext; supplies the frustum and LOD factor.
   * @param {mat4} _parentTransform Parent-to-world transform; unused.
   * @param {number} _parentLod LOD of the owner space object; unused.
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
   * @param {vec4} out Receives the world centre in xyz and radius in w.
   * @param {number} [_query] The bounding-sphere query type; unused.
   * @returns {boolean} Always true.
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
   * @param {mat4} out Receives the world transform.
   * @returns {mat4} The out matrix.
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
   * @returns {boolean} Always true.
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
   * @param {vec4} out Receives the screen bounds as minX, minY, maxX, maxY in -1..1.
   * @param {mat4} worldView The world-view transform applied to the unit cube corners.
   * @param {mat4} projection The projection applied to the clipped points.
   * @param {object} scratch Scratch vectors: vec4_0 and vec3_1 to vec3_8.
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
   * Carbon EveSpaceObjectChild::GetName (EveSpaceObjectChild.cpp:12-15): the child's name. EveChildCloud inherits it
   * unchanged.
   *
   * @implemented
   * @returns {string} The name.
   * @delegates EveSpaceObjectChild#GetName
   * @carbon
   */
  GetName()
  {
    return EveSpaceObjectChild.prototype.GetName.call(this);
  }

  /**
   * Carbon EveSpaceObjectChild::SetName (EveSpaceObjectChild.cpp:17-20): sets the child's name. EveChildCloud inherits
   * it unchanged.
   *
   * @implemented
   * @param {string} name The new name.
   * @returns {void}
   * @delegates EveSpaceObjectChild#SetName
   * @carbon
   */
  SetName(name)
  {
    return EveSpaceObjectChild.prototype.SetName.call(this, name);
  }

  /**
   * Carbon EveSpaceObjectChild::RegisterWithQuadRenderer (EveSpaceObjectChild.cpp:35-37): does nothing. EveChildCloud
   * inherits it unchanged.
   *
   * @implemented
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   * @returns {void}
   * @delegates EveSpaceObjectChild#RegisterWithQuadRenderer
   * @carbon
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    return EveSpaceObjectChild.prototype.RegisterWithQuadRenderer.call(this, quadRenderer);
  }

  /**
   * Carbon EveSpaceObjectChild::AddQuadsToQuadRenderer (EveSpaceObjectChild.cpp:39-41): does nothing. EveChildCloud
   * inherits it unchanged.
   *
   * @implemented
   * @param {TriFrustum} frustum The culling frustum.
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   * @returns {void}
   * @delegates EveSpaceObjectChild#AddQuadsToQuadRenderer
   * @carbon
   */
  AddQuadsToQuadRenderer(frustum, quadRenderer)
  {
    return EveSpaceObjectChild.prototype.AddQuadsToQuadRenderer.call(this, frustum, quadRenderer);
  }

  /**
   * Carbon EveSpaceObjectChild::IsAlwaysOn (EveSpaceObjectChild.cpp:55-58): false. EveChildCloud inherits it
   * unchanged.
   *
   * @implemented
   * @returns {boolean} False.
   * @delegates EveSpaceObjectChild#IsAlwaysOn
   * @carbon
   */
  IsAlwaysOn()
  {
    return EveSpaceObjectChild.prototype.IsAlwaysOn.call(this);
  }

  /**
   * Carbon EveSpaceObjectChild::Setup (EveSpaceObjectChild.cpp:60-62): does nothing. EveChildCloud inherits it
   * unchanged.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @delegates EveSpaceObjectChild#Setup
   * @carbon
   */
  Setup(scale, rotation, translation, lowestLodVisible)
  {
    return EveSpaceObjectChild.prototype.Setup.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Carbon EveSpaceObjectChild::ChangeLOD (EveSpaceObjectChild.cpp:64-66): does nothing. EveChildCloud inherits it
   * unchanged.
   *
   * @implemented
   * @param {number} lod A `Tr2Lod`.
   * @returns {void}
   * @delegates EveSpaceObjectChild#ChangeLOD
   * @carbon
   */
  ChangeLOD(lod)
  {
    return EveSpaceObjectChild.prototype.ChangeLOD.call(this, lod);
  }

  /**
   * Carbon EveSpaceObjectChild::SetControllerVariable (EveSpaceObjectChild.cpp:68-70): does nothing. EveChildCloud
   * inherits it unchanged.
   *
   * @implemented
   * @param {string} name The controller variable's name.
   * @param {number} value The value.
   * @returns {void}
   * @delegates EveSpaceObjectChild#SetControllerVariable
   * @carbon
   */
  SetControllerVariable(name, value)
  {
    return EveSpaceObjectChild.prototype.SetControllerVariable.call(this, name, value);
  }

  /**
   * Carbon EveSpaceObjectChild::HandleControllerEvent (EveSpaceObjectChild.cpp:72-74): does nothing. EveChildCloud
   * inherits it unchanged.
   *
   * @implemented
   * @param {string} name The controller event's name.
   * @returns {void}
   * @delegates EveSpaceObjectChild#HandleControllerEvent
   * @carbon
   */
  HandleControllerEvent(name)
  {
    return EveSpaceObjectChild.prototype.HandleControllerEvent.call(this, name);
  }

  /**
   * Carbon EveSpaceObjectChild::StartControllers (EveSpaceObjectChild.cpp:76-78): does nothing. EveChildCloud
   * inherits it unchanged.
   *
   * @implemented
   * @returns {void}
   * @delegates EveSpaceObjectChild#StartControllers
   * @carbon
   */
  StartControllers()
  {
    return EveSpaceObjectChild.prototype.StartControllers.call(this);
  }

  /**
   * Carbon EveSpaceObjectChild::SetProceduralContainerVariable (EveSpaceObjectChild.cpp:80-82): does nothing.
   * EveChildCloud inherits it unchanged.
   *
   * @implemented
   * @param {string} name The procedural container variable's name.
   * @param {number} value The value.
   * @returns {void}
   * @delegates EveSpaceObjectChild#SetProceduralContainerVariable
   * @carbon
   */
  SetProceduralContainerVariable(name, value)
  {
    return EveSpaceObjectChild.prototype.SetProceduralContainerVariable.call(this, name, value);
  }

  /**
   * Carbon EveSpaceObjectChild::SetShaderOption (EveSpaceObjectChild.cpp:84-86): does nothing. EveChildCloud inherits
   * it unchanged.
   *
   * @implemented
   * @param {string} name The shader option's name.
   * @param {string} value The value.
   * @returns {void}
   * @delegates EveSpaceObjectChild#SetShaderOption
   * @carbon
   */
  SetShaderOption(name, value)
  {
    return EveSpaceObjectChild.prototype.SetShaderOption.call(this, name, value);
  }

  /**
   * Carbon EveSpaceObjectChild::SetOrigin (EveSpaceObjectChild.cpp:88-90): does nothing. EveChildCloud inherits it
   * unchanged.
   *
   * @implemented
   * @param {number} origin An `EveSpaceObjectChild.Origin`.
   * @returns {void}
   * @delegates EveSpaceObjectChild#SetOrigin
   * @carbon
   */
  SetOrigin(origin)
  {
    return EveSpaceObjectChild.prototype.SetOrigin.call(this, origin);
  }

  /**
   * Carbon EveSpaceObjectChild::AddTransformModifier (EveSpaceObjectChild.cpp:92-94): does nothing. EveChildCloud
   * inherits it unchanged.
   *
   * @implemented
   * @param {IEveChildTransformModifier} modifier The transform modifier.
   * @returns {void}
   * @delegates EveSpaceObjectChild#AddTransformModifier
   * @carbon
   */
  AddTransformModifier(modifier)
  {
    return EveSpaceObjectChild.prototype.AddTransformModifier.call(this, modifier);
  }

  /**
   * Carbon EveSpaceObjectChild::SetMute (EveSpaceObjectChild.cpp:96-98): does nothing. EveChildCloud inherits it
   * unchanged.
   *
   * @implemented
   * @param {boolean} isMuted Whether audio emitters are muted.
   * @returns {void}
   * @delegates EveSpaceObjectChild#SetMute
   * @carbon
   */
  SetMute(isMuted)
  {
    return EveSpaceObjectChild.prototype.SetMute.call(this, isMuted);
  }

  /**
   * Carbon EveSpaceObjectChild::GetPartTag (EveSpaceObjectChild.cpp:100-103): the part tag. EveChildCloud inherits it
   * unchanged.
   *
   * @implemented
   * @returns {number} The part tag.
   * @delegates EveSpaceObjectChild#GetPartTag
   * @carbon
   */
  GetPartTag()
  {
    return EveSpaceObjectChild.prototype.GetPartTag.call(this);
  }

  /**
   * Carbon EveSpaceObjectChild::SetPartTag (EveSpaceObjectChild.cpp:105-108): sets the part tag. EveChildCloud
   * inherits it unchanged.
   *
   * @implemented
   * @param {number} tag The part tag.
   * @returns {void}
   * @delegates EveSpaceObjectChild#SetPartTag
   * @carbon
   */
  SetPartTag(tag)
  {
    return EveSpaceObjectChild.prototype.SetPartTag.call(this, tag);
  }

  /**
   * Carbon EveSpaceObjectChild::GetOwner (EveSpaceObjectChild.cpp:115-118): the owner space object. EveChildCloud
   * inherits it unchanged.
   *
   * @implemented
   * @returns {IEveSpaceObject2|null} The owner, or null.
   * @delegates EveSpaceObjectChild#GetOwner
   * @carbon
   */
  GetOwner()
  {
    return EveSpaceObjectChild.prototype.GetOwner.call(this);
  }

  /**
   * Carbon EveSpaceObjectChild::SetOwner (EveSpaceObjectChild.cpp:110-113): sets the owner space object. EveChildCloud
   * inherits it unchanged.
   *
   * @implemented
   * @param {IEveSpaceObject2|null} owner The owner, or null.
   * @returns {void}
   * @delegates EveSpaceObjectChild#SetOwner
   * @carbon
   */
  SetOwner(owner)
  {
    return EveSpaceObjectChild.prototype.SetOwner.call(this, owner);
  }

  /**
   * Carbon EveSpaceObjectChild::GetParent (EveSpaceObjectChild.cpp:125-128): the parent child. EveChildCloud inherits
   * it unchanged.
   *
   * @implemented
   * @returns {EveSpaceObjectChild|null} The parent, or null.
   * @delegates EveSpaceObjectChild#GetParent
   * @carbon
   */
  GetParent()
  {
    return EveSpaceObjectChild.prototype.GetParent.call(this);
  }

  /**
   * Carbon EveSpaceObjectChild::SetParent (EveSpaceObjectChild.cpp:120-123): sets the parent child. EveChildCloud
   * inherits it unchanged.
   *
   * @implemented
   * @param {EveSpaceObjectChild|null} parent The parent, or null.
   * @returns {void}
   * @delegates EveSpaceObjectChild#SetParent
   * @carbon
   */
  SetParent(parent)
  {
    return EveSpaceObjectChild.prototype.SetParent.call(this, parent);
  }

  /**
   * Carbon EveSpaceObjectChild::CollectOwnedLocatorSets (EveSpaceObjectChild.cpp:130-132): does nothing.
   * EveChildCloud inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array} parentTransform The parent's transform.
   * @param {Array} out Receives the collected locator sets.
   * @returns {void}
   * @delegates EveSpaceObjectChild#CollectOwnedLocatorSets
   * @carbon
   */
  CollectOwnedLocatorSets(parentTransform, out)
  {
    return EveSpaceObjectChild.prototype.CollectOwnedLocatorSets.call(this, parentTransform, out);
  }

  /**
   * Carbon EveSpaceObjectChild::CollectOwnedGeometry (EveSpaceObjectChild.cpp:134-136): does nothing. EveChildCloud
   * inherits it unchanged.
   *
   * @implemented
   * @param {number} type A `TriBatchType`.
   * @param {Float32Array} parentTransform The parent's transform.
   * @param {Array} out Receives the collected geometries.
   * @param {Array} areaPool Receives the collected geometries' areas.
   * @returns {void}
   * @delegates EveSpaceObjectChild#CollectOwnedGeometry
   * @carbon
   */
  CollectOwnedGeometry(type, parentTransform, out, areaPool)
  {
    return EveSpaceObjectChild.prototype.CollectOwnedGeometry.call(this, type, parentTransform, out, areaPool);
  }

  /**
   * Carbon EveSpaceObjectChild::GetPartDamageOverlay (EveSpaceObjectChild.cpp:138-141): null. EveChildCloud inherits
   * it unchanged.
   *
   * @implemented
   * @param {number} partTag The part tag.
   * @returns {null} Null.
   * @delegates EveSpaceObjectChild#GetPartDamageOverlay
   * @carbon
   */
  GetPartDamageOverlay(partTag)
  {
    return EveSpaceObjectChild.prototype.GetPartDamageOverlay.call(this, partTag);
  }

  /**
   * Carbon EveSpaceObjectChild::CreatePartDamageOverlay (EveSpaceObjectChild.cpp:143-145): does nothing.
   * EveChildCloud inherits it unchanged.
   *
   * @implemented
   * @param {number} partTag The part tag.
   * @returns {void}
   * @delegates EveSpaceObjectChild#CreatePartDamageOverlay
   * @carbon
   */
  CreatePartDamageOverlay(partTag)
  {
    return EveSpaceObjectChild.prototype.CreatePartDamageOverlay.call(this, partTag);
  }

  /**
   * Carbon EveSpaceObjectChild::GetPartArmorDamageShaderEffect (EveSpaceObjectChild.cpp:147-150): null.
   * EveChildCloud inherits it unchanged.
   *
   * @implemented
   * @param {number} partTag The part tag.
   * @returns {null} Null.
   * @delegates EveSpaceObjectChild#GetPartArmorDamageShaderEffect
   * @carbon
   */
  GetPartArmorDamageShaderEffect(partTag)
  {
    return EveSpaceObjectChild.prototype.GetPartArmorDamageShaderEffect.call(this, partTag);
  }

  /**
   * Carbon EveSpaceObjectChild::GetPartDamageLocatorAnimatedLocal (EveSpaceObjectChild.cpp:152-155): writes nothing
   * and answers false. EveChildCloud inherits it unchanged.
   *
   * @implemented
   * @param {number} partTag The part tag.
   * @param {number} index The locator's index in the part's damage locator set.
   * @param {Float32Array} position Receives the child-local position.
   * @param {Float32Array} direction Receives the child-local direction.
   * @returns {boolean} False.
   * @delegates EveSpaceObjectChild#GetPartDamageLocatorAnimatedLocal
   * @carbon
   */
  GetPartDamageLocatorAnimatedLocal(partTag, index, position, direction)
  {
    return EveSpaceObjectChild.prototype.GetPartDamageLocatorAnimatedLocal.call(this, partTag, index, position, direction);
  }

  /**
   * Carbon EveSpaceObjectChild::RegisterChild (EveSpaceObjectChild.cpp:182-193): gives a child this parent, the owner
   * and a set part tag. EveChildCloud inherits it unchanged.
   *
   * @implemented
   * @param {EveSpaceObjectChild|null} child The child, or null to do nothing.
   * @returns {void}
   * @delegates EveSpaceObjectChild#RegisterChild
   * @carbon
   */
  RegisterChild(child)
  {
    return EveSpaceObjectChild.prototype.RegisterChild.call(this, child);
  }

  /**
   * Carbon EveSpaceObjectChild::UnregisterChild (EveSpaceObjectChild.cpp:195-204): clears a child's parent and owner.
   * EveChildCloud inherits it unchanged.
   *
   * @implemented
   * @param {EveSpaceObjectChild|null} child The child, or null to do nothing.
   * @returns {void}
   * @delegates EveSpaceObjectChild#UnregisterChild
   * @carbon
   */
  UnregisterChild(child)
  {
    return EveSpaceObjectChild.prototype.UnregisterChild.call(this, child);
  }

  /**
   * Carbon EveSpaceObjectChild::RegisterChildren (EveSpaceObjectChild.h:344-351): registers each child.
   * EveChildCloud inherits it unchanged.
   *
   * @implemented
   * @param {Iterable<EveSpaceObjectChild>} children The children.
   * @returns {void}
   * @delegates EveSpaceObjectChild#RegisterChildren
   * @carbon
   */
  RegisterChildren(children)
  {
    return EveSpaceObjectChild.prototype.RegisterChildren.call(this, children);
  }

  /**
   * Carbon EveSpaceObjectChild::UnregisterChildren (EveSpaceObjectChild.h:357-364): unregisters each child.
   * EveChildCloud inherits it unchanged.
   *
   * @implemented
   * @param {Iterable<EveSpaceObjectChild>} children The children.
   * @returns {void}
   * @delegates EveSpaceObjectChild#UnregisterChildren
   * @carbon
   */
  UnregisterChildren(children)
  {
    return EveSpaceObjectChild.prototype.UnregisterChildren.call(this, children);
  }
}

// EveChildCloud_Blue.cpp: native exposure.

// Native anonymous GetProjectedCubeBounds (cpp:69-160). Enumerating the 12
// unique edges instead of each face's edges removes duplicate extrema only.
const CUBE_EDGES = [0, 1, 0, 2, 0, 4, 1, 3, 1, 5, 2, 3, 2, 6, 3, 7, 4, 5, 4, 6, 5, 7, 6, 7];
