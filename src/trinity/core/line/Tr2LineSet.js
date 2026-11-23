import { exposure as be } from "#be";
import { ITr2Renderable } from "../ITr2Renderable.js";
import { ITr2Pickable } from "../ITr2Pickable.js";
// Source: trinity/trinity/Tr2LineSet.h
import { IInitialize } from "../../../blue/exposure/IInitialize.js";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { Tr2PrimitiveSet } from "./Tr2PrimitiveSet.js";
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
export class Tr2LineSet extends Tr2PrimitiveSet
{

  _vertexDeclHandle = Tr2EffectStateManager.Unknown;
  _vertexBuffer = new Tr2BufferAL();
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
  // The bag's inherit copies its methods, not its fields. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:22-62).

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
   * Carbon method AddLine (MAP_METHOD_AND_WRAP; Tr2LineSet.cpp:180-190): a LineData holding the two ends.
   *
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
   * still released by the sweep (docs internal/decisions/device-resource-registration.md, Revised lifecycle § 2).
   *
   * @adapted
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
   * @adapted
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
   * device objects (docs internal/decisions/device-resource-registration.md, Revised lifecycle § 2).
   *
   * @adapted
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
   * @adapted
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
   * @adapted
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
        bound[3] = Math.max(bound[3], Math.hypot(data[offset] - bound[0], data[offset + 1] - bound[1], data[offset + 2] - bound[2]));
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
}
