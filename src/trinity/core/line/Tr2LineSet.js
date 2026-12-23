import { exposure as be } from "#be";
import { ITr2Renderable } from "../ITr2Renderable.js";
import { ITr2Pickable } from "../ITr2Pickable.js";
// Source: trinity/trinity/Tr2LineSet.h
import { IInitialize } from "#exposure/interfaces/IInitialize";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { Tr2PrimitiveSet } from "./Tr2PrimitiveSet.js";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { LineData } from "./LineData.js";
import { Triangle } from "./Triangle.js";
import { Tr2CpuUsage, Tr2GpuUsage, Topology } from "#consts/render-context";
import { Tr2BufferAL } from "../../../trinityal/Tr2BufferAL/Tr2BufferAL.js";
import { Tr2BufferDescriptionAL } from "../../../trinityal/Tr2BufferAL/Tr2BufferDescriptionAL.js";
import { Failed } from "../../../trinityal/ALResult.js";
import { Tr2VertexDefinition } from "../vertex/Tr2VertexDefinition/Tr2VertexDefinition.js";
import { Tr2EffectStateManager } from "../../shader/Tr2EffectStateManager.js";
import { Tr2Renderer } from "../Tr2Renderer.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../context/Tr2RenderContext.js";
import { Tr2RenderBatch } from "../batch/TriRenderBatch/index.js";
import { Tr2DeviceResource } from "../device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../device/deviceResourceState.js";


/** A set of coloured lines with an accompanying picking-triangle list, submitted as one buffer. */
@be.define({
  name: "Tr2LineSet",
  // Tr2LineSet.h:26-29: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, Tr2PrimitiveSet, Tr2DeviceResource ],
  // Tr2LineSet_Blue.cpp:10-32, in Carbon's order.
  interfaces: [ IInitialize, ITr2Renderable, Tr2PrimitiveSet, ITr2Pickable ],
  members: [
    [ be.METHOD, "AddPickingTriangle", be.WRAP ],
    [ be.METHOD, "AddLine", be.WRAP ],
    [ be.METHOD, "ClearLines", be.WRAP ],
    [ be.METHOD, "ClearPickingTriangles", be.WRAP ],
    [ be.METHOD, "SubmitChanges", be.WRAP ]
  ],
  chainTo: Tr2PrimitiveSet
})
export class Tr2LineSet extends IInitialize
{
  // Inherited from Tr2PrimitiveSet (trinity/trinity/Tr2PrimitiveSet.h:65-92)
  /** m_localTransform (Matrix) [READWRITE, PERSIST] */
  localTransform = mat4.create();

  /** m_worldTransform (Matrix) [READ] */
  worldTransform = mat4.create();

  /** m_pythonUserData (PyObject*) [READWRITE] */
  _userData = null;

  /** m_viewOriented (bool) [READWRITE, PERSIST] */
  viewOriented = false;

  /** m_scaleByDistanceToView (bool) [READWRITE, PERSIST] */
  scaleByDistanceToView = false;

  /** m_color (Color) [READWRITE, NOTIFY, PERSIST] */
  color = vec4.fromValues(0.5, 0.5, 0.5, 1);

  /** m_scale (float) [READ] */
  scale = 1;

  /** m_effect (Tr2EffectPtr) [READWRITE, NOTIFY, PERSIST] */
  effect = null;

  /** m_pickEffect (Tr2EffectPtr) [READWRITE, NOTIFY, PERSIST] */
  pickEffect = null;

  /** m_name (std::string) [READWRITE, PERSIST] */
  name = "";

  /**
   * Native local-space bound; CleanUp in derived sets deliberately retains it.
   *
   * @carbon
   */
  boundingSphere = vec4.create();

  /**
   * m_vertexDeclHandle (unsigned int)
   *
   * @carbon
   */
  _vertexDeclHandle = Tr2EffectStateManager.Unknown;

  /**
   * m_vertexBuffer (Tr2BufferAL)
   *
   * @carbon
   */
  _vertexBuffer = new Tr2BufferAL();

  /** Set by _Destructor; a later resource preparation returns false. */
  _destroyed = false;

  /**
   * m_lines (std::vector<LineData>)
   *
   * @carbon
   */
  @type.object.embed.array("LineData")
  lines = [];

  /**
   * m_maxCurrentLineCount (unsigned int)
   *
   * @carbon
   */
  @type.uint32
  maxCurrentLineCount = 0;

  /**
   * m_currentSubmittedLineCount (unsigned int)
   *
   * @carbon
   */
  @type.uint32
  currentSubmittedLineCount = 0;

  /**
   * m_pickingVertexDeclHandle (unsigned int)
   *
   * @carbon
   */
  @type.uint32
  pickingVertexDeclHandle = Tr2EffectStateManager.Unknown;

  /**
   * m_pickingVertexBuffer (Tr2BufferAL)
   *
   * @carbon
   */
  pickingVertexBuffer = new Tr2BufferAL();

  /**
   * m_triangles (std::vector<Triangle>)
   *
   * @carbon
   */
  @type.object.embed.array("Triangle")
  triangles = [];

  /**
   * m_maxCurrentTriangleCount (unsigned int)
   *
   * @carbon
   */
  @type.uint32
  maxCurrentTriangleCount = 0;

  /**
   * m_currentSubmittedTriangleCount (unsigned int)
   *
   * @carbon
   */
  @type.uint32
  currentSubmittedTriangleCount = 0;

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; Tr2LineSet.h:26-29).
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
   * Carbon method AddLine (MAP_METHOD_AND_WRAP; Tr2LineSet.cpp:180-190): a LineData holding the two ends.
   *
   * @param {vec3} position1 The start position.
   * @param {vec4} color1 The colour at the start position.
   * @param {vec3} position2 The end position.
   * @param {vec4} color2 The colour at the end position.
   * @implemented
   */
  AddLine(position1, color1, position2, color2)
  {
    const newLine = new LineData();
    vec3.copy(newLine.position1, position1);
    vec4.copy(newLine.color1, color1);
    vec3.copy(newLine.position2, position2);
    vec4.copy(newLine.color2, color2);
    this.lines.push(newLine);
  }

  /** Carbon method AddPickingTriangle (MAP_METHOD_AND_WRAP). */
  /**
   * Appends a triangle to the picking list that accompanies the lines (Tr2LineSet.cpp:193-202).
   *
   * @param {vec3} position1 The first corner.
   * @param {vec3} position2 The second corner.
   * @param {vec3} position3 The third corner.
   * @implemented
   */
  AddPickingTriangle(position1, position2, position3)
  {
    const newTriangle = new Triangle();
    vec3.copy(newTriangle.position1, position1);
    vec3.copy(newTriangle.position2, position2);
    vec3.copy(newTriangle.position3, position3);
    this.triangles.push(newTriangle);
  }

  /**
   * Carbon method ClearLines (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  ClearLines()
  {
    this.lines.length = 0;
  }

  /** Carbon method ClearPickingTriangles (MAP_METHOD_AND_WRAP). */
  /**
   * Empties the picking-triangle list, leaving the lines intact.
   *
   * @implemented
   */
  ClearPickingTriangles()
  {
    this.triangles.length = 0;
  }

  /**
   * Native SubmitChanges; JS array length replaces inaccessible vector capacity.
   *
   * Prepares now, as Carbon does, rather than on first use: preparing is what
   * uploads the submitted lines and picking triangles, records
   * currentSubmittedLineCount and currentSubmittedTriangleCount, and rebuilds
   * boundingSphere from the line end points, and the next draw's culling and
   * vertex counts read those. IsGood then lists and stamps the set as in use, since
   * submitted lines are about to be drawn; one submitted and never drawn is
   * still released by the sweep.
   *
   * @returns {boolean} Always true.
   * @adapted JavaScript arrays expose no capacity: the counts take the array length; Ours: asks IsGood after preparing
   */
  SubmitChanges()
  {
    if (this.lines.length > this.maxCurrentLineCount)
    {
      this.maxCurrentLineCount = this.lines.length;
      // Native quirk: the triangle capacity check is nested in the line check.
      if (this.triangles.length > this.maxCurrentTriangleCount) this.maxCurrentTriangleCount = this.triangles.length;
    }
    this.ReleaseResources();
    this.PrepareResources();
    this.IsGood();
    return true;
  }

  /**
   * Recolors all existing vertices and submits them, as Carbon does.
   *
   * @param {vec4} color The colour for both ends of every line.
   * @implemented
   * @carbon
   */
  SetCurrentColor(color)
  {
    for (const line of this.lines)
    {
      vec4.copy(line.color1, color);
      vec4.copy(line.color2, color);
    }
    this.SubmitChanges();
  }

  /**
   * Prepares existing geometry after reader population; JS arrays need no reserve.
   *
   * Carbon prepares here (Tr2LineSet::Initialize); here nothing prepares during a build: the
   * first use (IsGood) does, so a build that fails or is never drawn holds no
   * device objects.
   *
   * @returns {boolean} Always true.
   * @adapted JavaScript arrays need no reserve; Ours: nothing prepares here, the first use does
   * @carbon
   */
  Initialize()
  {
    this.maxCurrentLineCount = this.maxCurrentTriangleCount = 100;
    return true;
  }

  /**
   * Explicit AL destruction replaces Carbon's empty reference-counted handles.
   *
   * @adapted JavaScript has no destructors: both buffers are destroyed explicitly where Carbon assigns empty ones;
   *   Carbon's unused TriStorage parameter is not declared
   * @carbon
   */
  ReleaseResources()
  {
    this._vertexDeclHandle = Tr2EffectStateManager.Unknown;
    this._vertexBuffer.Destroy();
    this.pickingVertexDeclHandle = Tr2EffectStateManager.Unknown;
    this.pickingVertexBuffer.Destroy();
  }

  /**
   * Packs Carbon's native vertex records into mapped AL storage instead of memcpy.
   *
   * @returns {boolean} False when the set is destroyed, or a declaration or buffer cannot be created or mapped.
   * @adapted JavaScript has no memcpy of structs: vertices are packed field by field into the mapped buffer, and the
   *   buffers' Create takes a description object. Carbon's ComputeBoundingSphere is written inline over the mapped
   *   vertices, after the copy where Carbon calls it before mapping. Answers false when the set is destroyed, a test
   *   Carbon lacks
   * @carbon
   */
  _OnPrepareResources()
  {
    if (this._destroyed) return false;
    if (this._vertexDeclHandle === Tr2EffectStateManager.Unknown)
    {
      const declaration = new Tr2VertexDefinition();
      declaration.Add("FLOAT32_3", "POSITION");
      declaration.Add("FLOAT32_4", "TEXCOORD");
      this._vertexDeclHandle = Tr2EffectStateManager.getVertexDeclarationHandle(declaration);
      if (this._vertexDeclHandle === Tr2EffectStateManager.Unknown) return false;
    }
    if (this.pickingVertexDeclHandle === Tr2EffectStateManager.Unknown)
    {
      const declaration = new Tr2VertexDefinition();
      declaration.Add("FLOAT32_3", "POSITION");
      this.pickingVertexDeclHandle = Tr2EffectStateManager.getVertexDeclarationHandle(declaration);
      if (this.pickingVertexDeclHandle === Tr2EffectStateManager.Unknown) return false;
    }
    const context = Tr2RenderContext_GetMainThreadRenderContext();
    if (this.lines.length)
    {
      if (!this._vertexBuffer.IsValid() || this.currentSubmittedLineCount < this.lines.length)
      {
        if (Failed(this._vertexBuffer.Create(Tr2BufferDescriptionAL.create__Stride(56, this.lines.length,
          Tr2GpuUsage.VERTEX_BUFFER, Tr2CpuUsage.WRITE_OFTEN), null, context))) return false;
        this.currentSubmittedLineCount = this.lines.length;
      }
      const mapped = this._vertexBuffer.MapForWriting(context);
      if (Failed(mapped.result)) return false;
      const data = new Float32Array(mapped.data.buffer, mapped.data.byteOffset, this.lines.length * 14); // alloc: view of mapped AL storage.
      let offset = 0;
      for (const item of this.lines)
      {
        for (let vertex = 1; vertex <= 2; vertex++)
        {
          data.set(item["position" + vertex], offset);
          data.set(item["color" + vertex], offset + 3);
          offset += 7;
        }
      }
      // Carbon ComputeBoundingSphere: mean of vertices, then maximum distance.
      const bound = this.boundingSphere;
      bound.fill(0);
      for (let offset = 0; offset < data.length; offset += 7)
        for (let axis = 0; axis < 3; axis++) bound[axis] += data[offset + axis];
      for (let axis = 0; axis < 3; axis++) bound[axis] /= this.lines.length * 2;
      for (let offset = 0; offset < data.length; offset += 7)
      {
        const dx = data[offset] - bound[0], dy = data[offset + 1] - bound[1], dz = data[offset + 2] - bound[2];
        bound[3] = Math.max(bound[3], Math.sqrt(dx * dx + dy * dy + dz * dz));
      }
      this._vertexBuffer.UnmapForWriting(context);
    }
    if (this.triangles.length)
    {
      if (!this.pickingVertexBuffer.IsValid() || this.currentSubmittedTriangleCount < this.triangles.length)
      {
        if (Failed(this.pickingVertexBuffer.Create(Tr2BufferDescriptionAL.create__Stride(36, this.triangles.length,
          Tr2GpuUsage.VERTEX_BUFFER, Tr2CpuUsage.WRITE_OFTEN), null, context))) return false;
        this.currentSubmittedTriangleCount = this.triangles.length;
      }
      const mapped = this.pickingVertexBuffer.MapForWriting(context);
      if (Failed(mapped.result)) return false;
      const data = new Float32Array(mapped.data.buffer, mapped.data.byteOffset, this.triangles.length * 9); // alloc: mapped picking vertex view.
      let offset = 0;
      for (const triangle of this.triangles)
      {
        data.set(triangle.position1, offset);
        data.set(triangle.position2, offset + 3);
        data.set(triangle.position3, offset + 6);
        offset += 9;
      }
      this.pickingVertexBuffer.UnmapForWriting(context);
    }
    return true;
  }

  /**
   * Native Tr2LineSet draw dispatch, including the visible-buffer gate for picking.
   *
   * @param {ITriRenderBatchAccumulator} accumulator The accumulator that receives the batch.
   * @param {Tr2PerObjectData|null} perObjectData The per-object data the batch uses.
   * @param {Tr2Effect} effect The material to draw with.
   * @param {number} reason A `Tr2PrimitiveSet.GetBatchesReason`; picking draws the triangles when there are any.
   * @implemented
   * @carbon
   */
  GetBatchesImpl(accumulator, perObjectData, effect, reason)
  {
    // Registers with trinity on first use and renews it (Tr2DeviceResource.IsGood). Before the buffer checks: preparing builds them.
    if (!this.IsGood() || !this._vertexBuffer.IsValid()) return;
    const picking = reason === Tr2PrimitiveSet.GetBatchesReason.Picking && this.currentSubmittedTriangleCount > 0;
    const declaration = picking ? this.pickingVertexDeclHandle : this._vertexDeclHandle;
    if (declaration === Tr2EffectStateManager.Unknown) return;
    const batch = new Tr2RenderBatch();
    batch.SetMaterial(effect);
    batch.SetPerObjectData(perObjectData);
    batch.SetVertexDeclaration(declaration);
    if (!picking) batch.SetTopology(Topology.TOP_LINES);
    batch.SetStreamSource(0, picking ? this.pickingVertexBuffer : this._vertexBuffer, picking ? 12 : 28);
    batch.SetDrawInstanced(picking ? this.currentSubmittedTriangleCount * 3 : this.currentSubmittedLineCount * 2, 1, 0, 0);
    accumulator.Commit(batch);
  }

  /**
   * Owner teardown replaces the C++ destructor and automatic device unregistration.
   *
   * Carbon: ~Tr2LineSet (trinity/trinity/Tr2LineSet.cpp:21-24).
   * @adapted Retains existing JS teardown; the graph dispatches each base hook.
   * @returns {void}
   */
  _Destructor()
  {
    this._destroyed = true;
    this.ReleaseResources();
  }


  /**
   * The development description (Tr2LineSet.h:45-48).
   *
   * @adapted a C++ output reference becomes the return value
   * @returns {string} The description.
   * @carbon
   */
  GetDescription()
  {
    return "<Tr2LineSet>";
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
   * Carbon Tr2PrimitiveSet::OnModified (Tr2PrimitiveSet.cpp:170-178): an
   * edited color goes through the virtual SetCurrentColor.
   *
   * @param {string|string[]|null} names The changed member's name.
   * @returns {boolean} True.
   * @delegates Tr2PrimitiveSet#OnModified
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(names)
  {
    return Tr2PrimitiveSet.prototype._OnNotifyMember.call(this, names);
  }

  /**
   * Carbon Tr2PrimitiveSet::GetBatches (Tr2PrimitiveSet.cpp:51-65): the opaque
   * pass draws with the effect, the picking pass with the pick effect.
   *
   * @adapted the effect is asked IsGood() first (Tr2Effect.IsGood).
   * @param {ITriRenderBatchAccumulator} accumulator Receives the batches.
   * @param {number} batchType A `TriBatchType`.
   * @param {object} perObjectData The object's per-object data.
   * @param {number} [reason] The render reason.
   * @returns {void}
   * @delegates Tr2PrimitiveSet#GetBatches
   * @carbon
   */
  GetBatches(accumulator, batchType, perObjectData, reason)
  {
    return Tr2PrimitiveSet.prototype.GetBatches.call(this, accumulator, batchType, perObjectData, reason);
  }

  /**
   * Carbon Tr2PrimitiveSet::HasTransparentBatches (Tr2PrimitiveSet.cpp:46-49).
   *
   * @implemented
   * @returns {boolean} True.
   * @delegates Tr2PrimitiveSet#HasTransparentBatches
   * @carbon
   */
  HasTransparentBatches()
  {
    return Tr2PrimitiveSet.prototype.HasTransparentBatches.call(this);
  }

  /**
   * Carbon Tr2PrimitiveSet::GetSortValue (Tr2PrimitiveSet.cpp:67-75): the
   * distance from the view to the bounding sphere's surface.
   *
   * @implemented
   * @returns {number} The sort value.
   * @delegates Tr2PrimitiveSet#GetSortValue
   * @carbon
   */
  GetSortValue()
  {
    return Tr2PrimitiveSet.prototype.GetSortValue.call(this);
  }

  /**
   * Carbon Tr2PrimitiveSet::GetBoundingSphere (Tr2PrimitiveSet.cpp:77-85): the
   * bounding sphere in world space.
   *
   * @adapted the caller passes the output Carbon returns by value.
   * @param {vec4} out Receives the sphere.
   * @returns {vec4} out.
   * @delegates Tr2PrimitiveSet#GetBoundingSphere
   * @carbon
   */
  GetBoundingSphere(out)
  {
    return Tr2PrimitiveSet.prototype.GetBoundingSphere.call(this, out);
  }

  /**
   * Carbon Tr2PrimitiveSet::GetWorldTransform (Tr2PrimitiveSet.h:28-31).
   *
   * @implemented
   * @returns {mat4} The world transform.
   * @delegates Tr2PrimitiveSet#GetWorldTransform
   * @carbon
   */
  GetWorldTransform()
  {
    return Tr2PrimitiveSet.prototype.GetWorldTransform.call(this);
  }

  /**
   * Carbon Tr2PrimitiveSet::GetID (Tr2PrimitiveSet.h:37-40): the object a
   * picked area represents.
   *
   * @adapted the JS object is Carbon's raw root.
   * @param {number} areaId The picked area.
   * @returns {object} This object.
   * @delegates Tr2PrimitiveSet#GetID
   * @carbon
   */
  GetID(areaId)
  {
    return Tr2PrimitiveSet.prototype.GetID.call(this, areaId);
  }

  /**
   * Carbon Tr2PrimitiveSet::GetPerObjectData (Tr2PrimitiveSet.cpp:87-107): the
   * world matrix for both shader stages.
   *
   * @adapted existing single-matrix layouts hold Carbon's cpp-local structs.
   * @param {ITriRenderBatchAccumulator} accumulator Allocates the data.
   * @returns {Tr2PerObjectDataStandard|null} The data, or null when allocation fails.
   * @delegates Tr2PrimitiveSet#GetPerObjectData
   * @carbon
   */
  GetPerObjectData(accumulator)
  {
    return Tr2PrimitiveSet.prototype.GetPerObjectData.call(this, accumulator);
  }

  /**
   * Carbon Tr2PrimitiveSet::UpdateTransform (Tr2PrimitiveSet.cpp:109-166): the
   * view-oriented and distance-scaled world transform.
   *
   * @implemented
   * @returns {void}
   * @delegates Tr2PrimitiveSet#UpdateTransform
   * @carbon
   */
  UpdateTransform()
  {
    return Tr2PrimitiveSet.prototype.UpdateTransform.call(this);
  }

  /**
   * Carbon Tr2PrimitiveSet::GetPickingBatches (Tr2PrimitiveSet.cpp:180-195):
   * the requested pick types through the regular batch gates.
   *
   * @implemented
   * @param {ITriRenderBatchAccumulator} accumulator Receives the batches.
   * @param {number} pickTypes `Tr2PickType` flags.
   * @param {object} perObjectData The object's per-object data.
   * @returns {void}
   * @delegates Tr2PrimitiveSet#GetPickingBatches
   * @carbon
   */
  GetPickingBatches(accumulator, pickTypes, perObjectData)
  {
    return Tr2PrimitiveSet.prototype.GetPickingBatches.call(this, accumulator, pickTypes, perObjectData);
  }

  /**
   * Carbon ITr2Renderable::IsVisible (ITr2Renderable.h:46-49), which
   * Tr2PrimitiveSet inherits.
   *
   * @implemented
   * @param {EveUpdateContext} updateContext The update context.
   * @returns {boolean} True.
   * @delegates Tr2PrimitiveSet#IsVisible
   * @carbon
   */
  IsVisible(updateContext)
  {
    return Tr2PrimitiveSet.prototype.IsVisible.call(this, updateContext);
  }
}
