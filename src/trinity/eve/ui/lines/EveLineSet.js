import { exposure as be } from "#be";
import { Tr2DeviceResource } from "../../../core/device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../../../core/device/deviceResourceState.js";
// Source: trinity/trinity/Eve/UI/EveLineSet.h
// Source: trinity/trinity/Eve/UI/EveLineSet.cpp
import { IInitialize } from "../../../../blue/exposure/IInitialize.js";
// Hand-maintained after promotion from generated schema intake.
import { type } from "#schema";
import { IEveSpaceObject2 } from "../../IEveSpaceObject2.js";
import { IEveTransform } from "../../IEveTransform.js";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { quat } from "#math/quat";
import { sph3 } from "#math/sph3";
import { Tr2Lod } from "#consts/trinity";
import { TriBatchType } from "#consts/graphics";
import { Topology, Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";
import { Failed } from "../../../../trinityal/ALResult.js";
import { Tr2BufferAL } from "../../../../trinityal/Tr2BufferAL/Tr2BufferAL.js";
import { Tr2BufferDescriptionAL } from "../../../../trinityal/Tr2BufferAL/Tr2BufferDescriptionAL.js";
import { ITr2Renderable } from "../../../core/ITr2Renderable.js";
import { Tr2PerObjectDataStandard } from "../../../core/rawData/perObjectData/Tr2PerObjectDataStandard.js";
import { Tr2VertexDefinition } from "../../../core/vertex/Tr2VertexDefinition/Tr2VertexDefinition.js";
import { Tr2EffectStateManager } from "../../../shader/Tr2EffectStateManager.js";
import { Tr2Renderer } from "../../../core/Tr2Renderer.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../../core/context/Tr2RenderContext.js";
import { Tr2RenderBatch } from "../../../core/batch/TriRenderBatch/Tr2RenderBatch.js";
import { EveLineData } from "../../EveLineData.js";


/** EveLineData (EveLineSet.h:22-28): position1, color1, position2, color2, two 28-byte vertices. */
const EVE_LINE_DATA_FLOATS = 14;
const EVE_LINE_DATA_SIZE = EVE_LINE_DATA_FLOATS * 4;


/**
 * Carbon's EveLineSet: tactical-overlay lines kept as CPU records and drawn from a vertex buffer that SubmitChanges
 * uploads. Each line is two vertices of a position and a colour, drawn as a line list, additive unless
 * renderTransparent.
 */
@be.define({
  name: "EveLineSet",
  // EveLineSet.h:30-34: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, ITr2Renderable, IEveTransform, IEveSpaceObject2, Tr2DeviceResource ],
  // EveLineSet_Blue.cpp:10-78, in Carbon's order.
  interfaces: [ IInitialize, ITr2Renderable, IEveTransform, IEveSpaceObject2 ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "effect", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "renderTransparent", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "translationCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotationCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "AddLine", be.WRAP ],
    [ be.METHOD, "RemoveLine", be.WRAP ],
    [ be.METHOD, "ChangeLine", be.WRAP ],
    [ be.METHOD, "ChangeLineColor", be.WRAP ],
    [ be.METHOD, "ChangeLinePosition", be.WRAP ],
    [ be.METHOD, "ClearLines", be.WRAP ],
    [ be.METHOD, "SubmitChanges", be.WRAP ]
  ]
})
export class EveLineSet
{

  /**
   * Carbon's pending CPU line records (m_lines: std::vector<EveLineData>, EveLineSet.h:109).
   *
   * @carbon
   */
  @type.object.embed.array("EveLineData")
  lines = [];

  /** @carbon */
  @type.uint32
  maxCurrentLineCount = 0;

  /** @carbon */
  @type.uint32
  currentSubmittedLineCount = 0;

  /** m_scaling (Vector3) [READWRITE, PERSIST] */

  @type.vec3
  scaling = vec3.fromValues(1, 1, 1);

  /** m_name (std::string) [READWRITE, PERSIST] */

  @type.string
  name = "";

  /** m_ballRotation (ITriQuaternionFunctionPtr) [READWRITE, PERSIST] */

  @type.object.ref("ITriQuaternionFunction")
  rotationCurve = null;

  /** m_effect (Tr2EffectPtr) [READWRITE, NOTIFY, PERSIST] */


  @type.object.ref("Tr2Effect")
  effect = null;

  /** m_display (bool) [READWRITE, PERSIST] */

  @type.boolean
  display = true;

  /** m_isRenderedAsTransparent (bool) [READWRITE, PERSIST] */

  @type.boolean
  renderTransparent = false;

  /** m_ballPosition (ITriVectorFunctionPtr) [READWRITE, PERSIST] */

  @type.object.ref("ITriVectorFunction")
  translationCurve = null;

  /** m_worldTransform (EveLineSet.h:119) - runtime state stamped by
   *
   * @carbon
   * UpdateSyncronous from the curves and scaling; not persisted. */
  worldTransform = mat4.create();

  /**
   * m_boundingSphere: rebuilt by SubmitChanges from the line end points.
   *
   * @carbon
   */
  boundingSphere = vec4.create();

  /**
   * m_vertexDeclHandle
   *
   * @carbon
   */
  _vertexDeclHandle = Tr2EffectStateManager.Unknown;

  /**
   * m_vertexBuffer
   *
   * @carbon
   */
  _vertexBuffer = new Tr2BufferAL();

  /** The EveLineData bytes an upload copies from, grown with the line count. */
  _staging = new Float32Array(0);

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; EveLineSet.h:30-34).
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
   * Carbon Initialize (cpp:35-42): seeds the line capacity at 100 and prepares the resources. Carbon also reserves
   * the line vector; a JavaScript array needs no reserve.
   *
   * Carbon prepares here (EveLineSet::Initialize); here nothing prepares during a build: the
   * first use (IsGood) does, so a build that fails or is never drawn holds no
   * device objects (docs internal/decisions/device-resource-registration.md, Revised lifecycle § 2).
   *
   * @adapted Carbon Initialize (cpp:35-42): seeds the line capacity at 100 and prepares the resources. Carbon also reserves the line vector; a JavaScript array needs no reserve. Carbo
   * @carbon
   */

  Initialize()
  {
    this.maxCurrentLineCount = 100;
    return true;
  }

  /**
   * Carbon ReleaseResources (cpp:45-50). Adapted: the buffer is destroyed explicitly.
   *
   * @adapted Carbon ReleaseResources (cpp:45-50). Adapted: the buffer is destroyed explicitly
   * @carbon
   */

  ReleaseResources(_storage)
  {
    this._vertexDeclHandle = Tr2EffectStateManager.Unknown;
    this._vertexBuffer.Destroy();
  }

  /**
   * Releases final ownership because JavaScript has no deterministic destructor.
   *
   * Carbon: ~EveLineSet (trinity/trinity/Eve/UI/EveLineSet.cpp:28-31).
   * @adapted Retains existing explicit JS member cleanup; the graph dispatches base hooks.
   */
  _Destructor()
  {
    this.ReleaseResources();
  }

  /**
   * Carbon OnPrepareResources (cpp:52-96): interns the position and colour declaration, creates a vertex buffer of
   * maxCurrentLineCount lines on first need, and uploads the current lines.
   *
   * @adapted the AL description replaces the native stride/count overload.
   * @carbon
   */

  _OnPrepareResources()
  {
    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();

    if (this._vertexDeclHandle === Tr2EffectStateManager.Unknown)
    {
      this._vertexDeclHandle = Tr2EffectStateManager.getVertexDeclarationHandle(EveLineSet._VertexDefinition());
      if (this._vertexDeclHandle === Tr2EffectStateManager.Unknown) return false;
    }

    if (!this._vertexBuffer.IsValid())
    {
      if (Failed(this._vertexBuffer.Create(Tr2BufferDescriptionAL.create__Stride(EVE_LINE_DATA_SIZE, this.maxCurrentLineCount,
        Tr2GpuUsage.VERTEX_BUFFER, Tr2CpuUsage.WRITE_OFTEN), null, renderContext))) return false;
    }

    if (!this._Upload(renderContext)) return false;
    this.currentSubmittedLineCount = this.lines.length;
    return true;
  }

  /**
   * Carbon UpdateSyncronous (cpp:97-114): samples the position and rotation curves, then m_worldTransform =
   * TransformationMatrix( scaling, rotation, translation ), which is gl's fromRotationTranslationScale( r, t, s ).
   *
   * @implemented
   * @carbon
   */

  UpdateSyncronous(updateContext)
  {
    const { vec3_0, quat_0 } = EveLineSet.scratch;
    vec3.zero(vec3_0);
    quat.identity(quat_0);
    const time = updateContext.GetTime();

    if (this.translationCurve) this.translationCurve.Update__Ticks(time, vec3_0);
    if (this.rotationCurve) this.rotationCurve.Update__Ticks(time, quat_0);

    mat4.fromRotationTranslationScale(this.worldTransform, quat_0, vec3_0, this.scaling);
  }

  /**
   * Carbon UpdateAsyncronous (cpp:117-119): nothing to do.
   *
   * @implemented
   * @carbon
   */

  UpdateAsyncronous(_updateContext)
  {
  }

  /**
   * Carbon EveLineSet::Update forwards to UpdateSyncronous (cpp:120-123).
   *
   * @implemented
   * @carbon
   */

  Update__UpdateContext(updateContext)
  {
    this.UpdateSyncronous(updateContext);
  }

  /**
   * Carbon's Update( const EveUpdateContext& ) under its bare name (rule 11).
   *
   * @implemented
   * @carbon
   */

  Update(updateContext)
  {
    return this.Update__UpdateContext(updateContext);
  }

  /**
   * Carbon UpdateViewDependentData (cpp:130-132): nothing to do.
   *
   * @implemented
   * @carbon
   */

  UpdateViewDependentData(_frustum, _parentTransform)
  {
  }

  /**
   * Carbon UpdateVisibility (cpp:134-136): nothing to do; a line set is never culled.
   *
   * @implemented
   * @carbon
   */

  UpdateVisibility(_updateContext, _parentTransform)
  {
  }

  /**
   * Carbon's GetRenderables( renderables, impostors ) (cpp:138-146): the set itself while displayed.
   *
   * @implemented
   * @carbon
   */

  GetRenderables__Impostors(out, _impostors = null)
  {
    if (!this.display) return out;
    out.push(this);
    return out;
  }

  /**
   * Carbon's GetRenderables( renderables ) (cpp:148-151): forwards with no impostor manager.
   *
   * @implemented
   * @carbon
   */

  GetRenderables(out)
  {
    return this.GetRenderables__Impostors(out, null);
  }

  /**
   * Carbon GetBoundingSphere (cpp:153-157): the sphere SubmitChanges last built; always valid.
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
   * Carbon AddLine (cpp:233-244): appends a line without submitting it, and returns its index.
   *
   * @implemented
   */
  AddLine(position1, color1, position2, color2)
  {
    const newLine = new EveLineData();
    vec3.copy(newLine.position1, position1);
    vec4.copy(newLine.color1, color1);
    vec3.copy(newLine.position2, position2);
    vec4.copy(newLine.color2, color2);
    this.lines.push(newLine);
    return this.lines.length - 1;
  }

  /**
   * Carbon ChangeLineColor (cpp:305-313): an out-of-range id is ignored.
   *
   * @implemented
   */
  ChangeLineColor(id, color1, color2)
  {
    if (id < this.lines.length)
    {
      const line = this.lines[id];
      vec4.copy(line.color1, color1);
      vec4.copy(line.color2, color2);
    }
  }

  /**
   * Carbon ChangeLine (cpp:293-303): an out-of-range id is ignored.
   *
   * @implemented
   */
  ChangeLine(id, position1, color1, position2, color2)
  {
    if (id < this.lines.length)
    {
      const line = this.lines[id];
      vec3.copy(line.position1, position1);
      vec3.copy(line.position2, position2);
      vec4.copy(line.color1, color1);
      vec4.copy(line.color2, color2);
    }
  }

  /**
   * Carbon ChangeLinePosition (cpp:315-323): an out-of-range id is ignored.
   *
   * @implemented
   */
  ChangeLinePosition(id, position1, position2)
  {
    if (id < this.lines.length)
    {
      const line = this.lines[id];
      vec3.copy(line.position1, position1);
      vec3.copy(line.position2, position2);
    }
  }

  /**
   * Carbon ClearLines (cpp:325-327): needs SubmitChanges to take effect.
   *
   * @implemented
   */
  ClearLines()
  {
    this.lines.length = 0;
  }

  /**
   * Carbon RemoveLine (cpp:285-291): an out-of-range id is ignored; later ids shift down.
   *
   * @implemented
   */
  RemoveLine(id)
  {
    if (id < this.lines.length) this.lines.splice(id, 1);
  }

  /**
   * Carbon SubmitChanges (cpp:246-283): grows the buffer when the lines outgrow it, prepares the resources, uploads
   * the lines, and rebuilds the bounding sphere from their end points.
   *
   * Prepares now, as Carbon does, rather than on first use: the upload below
   * writes into the vertex buffer that preparing creates at maxCurrentLineCount,
   * and without it the submit returns false before recording
   * currentSubmittedLineCount and rebuilding boundingSphere, which the next draw
   * counts and culls by. IsGood then lists and stamps the set as in use, since submitted lines are about
   * to be drawn; one submitted and never drawn is still released by the sweep
   * (docs internal/decisions/device-resource-registration.md, Revised lifecycle § 2).
   *
   * @adapted Carbon grows to the line vector's capacity, which its allocator chooses; a JavaScript array has none, so
   *   the buffer grows to the line count.
   */
  SubmitChanges()
  {
    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();

    if (this.lines.length > this.maxCurrentLineCount)
    {
      this.maxCurrentLineCount = this.lines.length;
      this.ReleaseResources();
    }

    // Make sure the resources are prepared.
    this.PrepareResources();
    this.IsGood();

    if (!this._vertexBuffer.IsValid()) return false;

    if (!this._Upload(renderContext)) return false;
    this.currentSubmittedLineCount = this.lines.length;

    // Also rebuild the bounding sphere.
    vec4.set(this.boundingSphere, 0, 0, 0, 0);
    for (const line of this.lines)
    {
      sph3.boundingSphereUpdateCarbon(this.boundingSphere, line.position1);
      sph3.boundingSphereUpdateCarbon(this.boundingSphere, line.position2);
    }
    return true;
  }

  /**
   * Carbon EveLineSet::HasTransparentBatches is always true (cpp:161-164).
   *
   * @implemented
   * @carbon
   */

  HasTransparentBatches()
  {
    return true;
  }

  /**
   * Carbon GetBatches (cpp:166-201): transparent when renderTransparent, otherwise additive; while displayed, with a
   * vertex buffer and a declaration, one line-list draw of the submitted lines' vertices.
   *
   * @implemented
   * @carbon
   */

  GetBatches(accumulator, batchType, perObjectData, _reason)
  {
    // Only rendered as transparent or additive.
    if (!(batchType === TriBatchType.TRIBATCHTYPE_TRANSPARENT && this.renderTransparent)
      && !(batchType === TriBatchType.TRIBATCHTYPE_ADDITIVE && !this.renderTransparent)) return;
    if (!this.display) return;
    // Registers with trinity on first use and renews it (Tr2DeviceResource.IsGood). Before the buffer checks: preparing builds and fills them.
    if (!this.IsGood()) return;
    if (!this._vertexBuffer.IsValid()) return;
    if (this._vertexDeclHandle === Tr2EffectStateManager.Unknown) return;

    const batch = new Tr2RenderBatch();
    batch.SetMaterial(this.effect);
    batch.SetPerObjectData(perObjectData);
    batch.SetVertexDeclaration(this._vertexDeclHandle);
    batch.SetStreamSource(0, this._vertexBuffer, EVE_LINE_DATA_SIZE / 2);
    batch.SetTopology(Topology.TOP_LINES);
    batch.SetDrawInstanced(this.currentSubmittedLineCount * 2, 1, 0, 0);
    accumulator.Commit(batch);
  }

  /**
   * Carbon GetSortValue (cpp:203-208): the distance from the view position to the world translation.
   *
   * @implemented
   * @carbon
   */

  GetSortValue()
  {
    const viewPosition = Tr2Renderer.GetViewPosition();
    const world = this.worldTransform;
    const dx = viewPosition[0] - world[12];
    const dy = viewPosition[1] - world[13];
    const dz = viewPosition[2] - world[14];

    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  /**
   * Carbon EveLineSet::GetPerObjectData (cpp:210-231): a Tr2PerObjectDataStandard
   * carrying EvePerObjectVSData and EvePerObjectPSData, each with a transposed
   * WorldMat, bound as two constant buffers.
   *
   * Carbon leases the object from the accumulator and copies a stack struct into
   * each of its buffers; the lease here creates the buffers in those named
   * layouts, so the writes below land where the copy would have put them.
   * SetAndTranspose is Carbon's `Transpose( m_worldTransform )`.
   *
   * @implemented
   * @carbon
   */

  GetPerObjectData(accumulator)
  {
    const data = Tr2PerObjectDataStandard.alloc(accumulator, "EvePerObjectVSData", "EvePerObjectPSData");

    data.vs.SetAndTranspose("WorldMat", this.worldTransform);
    data.ps.SetAndTranspose("WorldMat", this.worldTransform);

    return data;
  }

  /** Carbon's memcpy of m_lines into the mapped buffer (cpp:79-88, 264-270), as packed EveLineData. */
  _Upload(renderContext)
  {
    const count = this.lines.length;
    if (this._staging.length < count * EVE_LINE_DATA_FLOATS)
    {
      this._staging = new Float32Array(count * EVE_LINE_DATA_FLOATS); // alloc: grows with the line count
    }
    const staging = this._staging;
    for (let index = 0; index < count; index++)
    {
      const line = this.lines[index], offset = index * EVE_LINE_DATA_FLOATS;
      staging.set(line.position1, offset);
      staging.set(line.color1, offset + 3);
      staging.set(line.position2, offset + 7);
      staging.set(line.color2, offset + 10);
    }
    const mapping = this._vertexBuffer.MapForWriting(renderContext);
    if (Failed(mapping.result) || !mapping.data) return false;
    if (count) mapping.data.set(new Uint8Array(staging.buffer, 0, count * EVE_LINE_DATA_SIZE)); // alloc: byte view for the upload
    this._vertexBuffer.UnmapForWriting(renderContext);
    return true;
  }

  /** The line vertex: a float3 POSITION and a float4 TEXCOORD colour (cpp:58-60). */
  static _VertexDefinition()
  {
    const definition = new Tr2VertexDefinition();
    definition.Add("FLOAT32_3", "POSITION");
    definition.Add("FLOAT32_4", "TEXCOORD");
    return definition;
  }

  /**
   * Carbon: UpdateModelCenterWorldPosition (trinity/trinity/Eve/UI/EveLineSet.h:61-63). Leaves position untouched.
   *
   * @implemented
   * @carbon
   */
  UpdateModelCenterWorldPosition(position, t)
  {
  }

  /**
   * Carbon: GetModelCenterWorldPosition (trinity/trinity/Eve/UI/EveLineSet.h:64-66). Leaves position untouched.
   *
   * @implemented
   * @carbon
   */
  GetModelCenterWorldPosition(position)
  {
  }

  /**
   * Carbon: GetLocalBoundingBox (trinity/trinity/Eve/UI/EveLineSet.h:67-70). No local box; leaves outputs untouched.
   *
   * @implemented
   * @carbon
   */
  GetLocalBoundingBox(min, max)
  {
    return false;
  }

  /**
   * Carbon: GetLocalToWorldTransform (trinity/trinity/Eve/UI/EveLineSet.h:71-74). Writes identity into caller storage.
   *
   * @implemented
   * @carbon
   */
  GetLocalToWorldTransform(transform)
  {
    mat4.identity(transform);
  }

  /**
   * Carbon: GetLODLevel (trinity/trinity/Eve/UI/EveLineSet.h:92-95). Always returns high LOD.
   *
   * @implemented
   * @carbon
   */
  GetLODLevel()
  {
    return Tr2Lod.TR2_LOD_HIGH;
  }

  static scratch = {
    vec3_0: vec3.create(),
    quat_0: quat.create()
  };
}
