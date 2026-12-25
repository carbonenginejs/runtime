import { exposure as be } from "#be";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
import { ITr2DebugRenderer2 } from "../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../blue/interfaces/Tr2DebugObjectReference.js";
import { Tr2DeviceResource } from "../../core/device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../../core/device/deviceResourceState.js";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildLineSet.h
// Hand-maintained from Carbon source, promoted out of generated intake.
import { meta, type } from "#schema";
import { vec3 } from "#math/vec3";
import { quat } from "#math/quat";
import { EveChildTransform } from "./EveChildTransform.js";
import { color } from "#math/color";
import { vec4 } from "#math/vec4";
import { ITr2Renderable } from "../../core/ITr2Renderable.js";
import { blue, EnumRegistrationType, IInitialize, INotify, IsMatch, BlueList } from "#blue";
import { mat4 } from "#math/mat4";
import { sph3 } from "#math/sph3";
import { Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";
import { TriBatchType } from "#consts/graphics";
import { Failed } from "../../../trinityal/ALResult.js";
import { Tr2BufferAL } from "../../../trinityal/Tr2BufferAL/Tr2BufferAL.js";
import { Tr2BufferDescriptionAL } from "../../../trinityal/Tr2BufferAL/Tr2BufferDescriptionAL.js";
import { EveCurveLineSet } from "../ui/lines/EveCurveLineSet.js";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { Tr2EffectStateManager } from "../../shader/Tr2EffectStateManager.js";
import { Tr2VertexDefinition } from "../../core/vertex/Tr2VertexDefinition/Tr2VertexDefinition.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../core/context/Tr2RenderContext.js";
import { CreateLodAllocations, RealizeBatchGeometry } from "../../core/mesh/TriGeometryResAllocations.js";
import { RawData } from "../../core/rawData/RawData.js";
import { EveChildLineSetPerObjectData } from "../../core/rawData/perObjectData/EveChildLineSetPerObjectData.js";
import { CalculateBoundingSphereForLineSetPaths } from "./lineSetPaths/IEveLineSetPath.js";
import { trinity } from "../../CjsTrinity.js";
import { IEveLineSetPath } from "./lineSetPaths/IEveLineSetPath.js";
import { Tr2RenderBatch } from "../../core/batch/TriRenderBatch/index.js";

const DEBUG_TRANSFORM = mat4.create();

/** A child that renders a set of curved and sphere-projected line paths, as object geometry, as dedicated line rendering, or both. */
@be.define({
  name: "EveChildLineSet",
  // EveChildLineSet.h:19-26: the C++ base list, in Carbon's order.
  inherit: [ EveSpaceObjectChild, IInitialize, Tr2DeviceResource, ITr2Renderable, EveChildTransform, INotify, ITr2DebugRenderable ],
  // EveChildLineSet_Blue.cpp:19-54, in Carbon's order.
  interfaces: [ EveSpaceObjectChild, IEveSpaceObjectChild, IInitialize, INotify, ITr2Renderable ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "alwaysOn", be.READWRITE | be.PERSIST ],
    [ be.PROP_RO, "isUpdating" ],
    [ be.ATTR, "translation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "renderType", be.READWRITE | be.PERSIST | be.ENUM | be.NOTIFY, "trinity.EveChildLineSet.lineSetType" ],
    [ be.ATTR, "minScreenSize", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "currentScreenSize", be.READ ],
    [ be.ATTR, "additiveBatches", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "scrollSpeed", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "brightness", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "baseColor", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "animColor", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.METHOD, "GetVertexElementAddedThroughCode", be.WRAP ],
    [ be.ATTR, "lines", be.READ | be.PERSIST ],
    [ be.ATTR, "lineSet", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "mesh", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.PROP_RO, "partTag" ],
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ]
  ]
})
export class EveChildLineSet extends EveSpaceObjectChild
{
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

  /**
   * m_type (lineSetType - enum lineSetType) [READWRITE, PERSIST, ENUM, NOTIFY]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/EveChildLineSet_Blue.cpp:34); chooser LineSetTypeChooser (trinity/trinity/Eve/SpaceObject/Children/EveChildLineSet_Blue.cpp:7).
   */
  @type.int32
  @type.enum("trinity.EveChildLineSet.lineSetType")
  renderType = 1;

  /** m_lineSet (EveCurveLineSetPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveCurveLineSet")
  @meta.ui({
    hidden: true
  })
  lineSet = null;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_display (bool) [READWRITE, PERSIST] */
  @type.boolean
  display = true;

  /** m_minScreenSize (float) [READWRITE, PERSIST] */
  @type.float32
  minScreenSize = -1;

  /** m_brightness (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  @meta.ui({
    group: "LineRender"
  })
  brightness = 1;

  /** m_baseColor (Vector4) [READWRITE, PERSIST, NOTIFY] */


  @type.vec4
  @meta.ui({
    group: "LineRender"
  })
  baseColor = vec4.fromValues(1, 1, 1, 1);

  /** m_animColor (Vector4) [READWRITE, PERSIST, NOTIFY] */


  @type.vec4
  @meta.ui({
    group: "LineRender"
  })
  animColor = color.createLinear();

  /** m_additiveBatch (bool) [READWRITE, PERSIST, NOTIFY] */


  @type.boolean
  @meta.ui({
    group: "LineRender"
  })
  additiveBatches = false;

  /** m_scrollSpeed (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  @meta.ui({
    group: "LineRender"
  })
  scrollSpeed = 0;

  /** m_lines (PIEveLineSetPathVector) [READ, PERSIST] */
  @type.list("IEveLineSetPath")
  lines = new BlueList();

  /** m_isAlwaysOn (bool) [READWRITE, PERSIST] */
  @type.boolean
  alwaysOn = false;

  /** m_currentScreenSize (float) [READ] */
  @type.float32
  currentScreenSize = 1;

  /** m_mesh (Tr2MeshPtr) [READWRITE, PERSIST, NOTIFY] */


  @type.object.ref("Tr2Mesh")
  mesh = null;

  /** @carbon */
  _worldVelocity = vec3.create();

  /** @carbon */
  _ownerMaxSpeed = 0;

  /** @carbon */
  _updateLineSet = true;

  /** @carbon */
  _hasUpdated = false;

  /** @carbon */
  _isVisible = true;

  /** @carbon */
  _boundingSphere = vec4.fromValues(0, 0, 0, 1);

  /** @carbon */
  _vertexBuffer = new Tr2BufferAL();

  /** @carbon */
  _stride = 48;

  /** @carbon */
  _vertexCount = 0;

  /** @carbon */
  _totalObjectCount = 0;

  /** @carbon */
  _vertexDeclarationHandle = Tr2EffectStateManager.Unknown;

  /** @carbon */
  _cachedSVD = 0;

  /** @carbon */
  _vsData = RawData.create("EveSpaceObjectVSData");

  /** @carbon */
  _psData = RawData.create("EveSpaceObjectPSData");

  /** The mapped vertex buffer's DataView and the write offset each line's UpdateBuffer advances. */
  _instanceCursor = { view: null, offset: 0 };

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; EveChildLineSet.h:19-26).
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
   * Carbon's constructor: initializes default lines.
   *
   * @adapted Carbon registers with the device here, as the Tr2DeviceResource
   *   base constructor does (Tr2DeviceResource.cpp:10-13). Here it registers on
   *   use (IsGood at its use site), so one built and never drawn is never listed
   *   and one left unused is released.
   */
  constructor()
  {
    super();
    this.Initialize();
  }

  /**
   * Drops the JavaScript view over the mapped instance storage, which Carbon does not have.
   *
   * The DataView cursor replaces Carbon's uint8_t* walk (UpdateBuffer); C++ state ends in _Destructor.
   */
  OnDestruct()
  {
    this._instanceCursor.view = null;
  }

  /**
   * Carbon: ~EveChildLineSet (trinity/trinity/Eve/SpaceObject/Children/EveChildLineSet.cpp:72-74).
   * The body is empty; C++ then destroys the members, last declared first (EveChildLineSet.h:114-144):
   * m_lines, a BlueList whose own destructor clears its notify; m_mesh and m_lineSet, Ptrs that drop their
   * count; and m_vertexBuffer, a Tr2BufferAL held by value, which frees its buffer.
   * A shared line set or mesh is released here, never destructed; one nobody else holds is freed by disuse
   * (the device idle sweep). Nothing attaches a notify to `lines`, so there is none to clear, and its items
   * stay, as a Tr2Controller list's do.
   *
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    this.mesh = null;
    this._vertexBuffer.Destroy();
    this.lineSet = null;
  }

  /**
   * Carbon EveChildLineSet::Initialize (cpp:76-90): creates a line set only if none is held, then regenerates
   * paths. A line set replaced before this runs is dropped by the assignment, as a BluePtr assignment drops its
   * count; one nobody else holds is freed by disuse.
   *
   * @implemented
   * @returns {boolean} True, as Carbon's always answers.
   * @carbon
   */
  Initialize()
  {
    if (!this.lineSet) this.lineSet = new EveCurveLineSet();
    this.GenerateManagedPoints();
    this.InitializeLineSet();
    return true;
  }

  /**
   * Updates additive selection immediately and defers regeneration until collection.
   *
   * @param {*} name The changed member; "additiveBatches" updates the line set's additive flag at once.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(name)
  {
    if (IsMatch(name, "additiveBatches")) this.lineSet.SetAdditiveFlag(this.additiveBatches);
    this._updateLineSet = true;
    return true;
  }

  /**
   * Regenerates every path beneath the current world transform, then bounds.
   *
   * @implemented
   * @carbon
   */
  GenerateManagedPoints()
  {
    const lines = this.lines;
    for (let i = 0; i < lines.length; i++)
    {
      const line = lines[i];
      line.GeneratePoints(this.worldTransform);
    }
    this.UpdateBoundingSphere();
  }

  /**
   * Empty path lists intentionally retain old line geometry (native cpp:149-165).
   *
   * @implemented
   * @carbon
   */
  InitializeLineSet()
  {
    if (!this.lineSet || !this.lines.length) return;
    this.lineSet.ClearLines();
    this.lineSet.SetDynamicFlag(true);
    const { vec4_0, vec4_1 } = EveChildLineSet.scratch;
    vec4.scale(vec4_0, this.baseColor, this.brightness);
    vec4.scale(vec4_1, this.animColor, this.brightness);
    const lines = this.lines;
    for (let i = 0; i < lines.length; i++)
    {
      const line = lines[i];
      line.AddLinesToSet(this.lineSet, vec4_0, vec4_1, this.scrollSpeed);
    }
    this.lineSet.SubmitChanges();
  }

  /**
   * Aggregates path bounds with the selected mesh radius. Carbon's local sphere
   * starts at zero (Vector4_inline.h:6-12) and the helper leaves it so for an
   * empty path list, so the bound becomes a zero sphere then.
   *
   * @param {boolean} [reCalculateChildren] Whether each path recalculates its own bounds first.
   * @adapted the mesh radius is read through the geometry's GetBoundingSphere where Carbon reads
   *   m_boundingSphere.w from the mesh data.
   * @carbon
   */
  UpdateBoundingSphere(reCalculateChildren = true)
  {
    let objectSizeBonus = 0;
    if (this.renderType !== EveChildLineSet.lineSetType.LINE_RENDER && this.mesh)
    {
      const geometry = this.mesh.GetGeometryResource();
      if (geometry && geometry.IsGood())
      {
        const { vec4_0 } = EveChildLineSet.scratch;
        geometry.GetBoundingSphere(this.mesh.GetMeshIndex(), vec4_0);
        objectSizeBonus = vec4_0[3];
      }
    }

    // Carbon: Vector4 sphere (cpp:169), written by the helper or left zero, then m_boundingSphere = sphere (cpp:186).
    vec4.set(this._boundingSphere, 0, 0, 0, 0);
    CalculateBoundingSphereForLineSetPaths(this._boundingSphere, this.lines, reCalculateChildren, objectSizeBonus);
  }

  /**
   * Culls the world bounding sphere and measures its pixel size against minScreenSize, then refreshes the line set's and
   * each path's visibility.
   *
   * Fix (EveChildLineSet.cpp:197-203; Carbon known defect CE-01): Carbon culls the world sphere but measures the pixel
   * size of the local one, so an authored minScreenSize hides or shows the set by the camera's distance to the local
   * sphere's centre, not to the set. Here the world sphere is measured.
   *
   * @param {object} updateContext Scene-wide EveUpdateContext; supplies the frustum.
   * @param {mat4} _parentTransform Parent-to-world transform; unused.
   * @param {number} parentLod LOD of the owner space object, passed to each path.
   * @adapted fixes CE-01 (the world sphere is measured)
   * @carbon
   */
  UpdateVisibility(updateContext, _parentTransform, parentLod)
  {
    if (!this.display) return;
    this._isVisible = false;
    const { vec4_0 } = EveChildLineSet.scratch;
    sph3.transformMat4(vec4_0, this._boundingSphere, this.worldTransform);
    const frustum = updateContext.GetFrustum();
    if (frustum.IsSphereVisible(vec4_0))
    {
      this.currentScreenSize = frustum.GetPixelSizeAccross(vec4_0);
      if (this.currentScreenSize >= this.minScreenSize) this._isVisible = true;
    }
    if (this.lineSet) this.lineSet.UpdateVisibility(updateContext, this.worldTransform);
    for (let i = 0; i < this.lines.length; i++)
    {
      const line = this.lines[i];
      line.UpdateVisibility(frustum, parentLod, this.worldTransform);
    }
  }

  /**
   * Consumes pending regeneration only once an update and visibility allow collection.
   *
   * @param {Array} renderables Receives this child for object rendering and the line set's renderables for line
   *   rendering.
   * @implemented
   * @carbon
   */
  GetRenderables(renderables)
  {
    if (!this.IsUpdating() || !this._hasUpdated) return;
    if (this._updateLineSet)
    {
      this.GenerateManagedPoints();
      this.InitializeLineSet();
      this._updateLineSet = false;
    }
    if (this.renderType !== EveChildLineSet.lineSetType.LINE_RENDER) renderables.push(this);
    if (this.renderType !== EveChildLineSet.lineSetType.OBJECT_RENDER && this.lineSet) this.lineSet.GetRenderables(renderables);
  }

  /**
   * Writes the aggregate bound transformed into world space using gl-matrix layout.
   *
   * @param {vec4} out Receives the world centre in xyz and radius in w.
   * @param {number} [_query] The bounding-sphere query type; unused.
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  GetBoundingSphere(out, _query = 0)
  {
    sph3.transformMat4(out, this._boundingSphere, this.worldTransform);
    return true;
  }

  /**
   * Updates every path before visibility gates, then fills the selected render modes.
   *
   * The lines are added by each path's last visibility answer (EveChildLineSet.cpp:258-292). In Carbon a pick since the
   * last frame has replaced that answer with its one-pixel frustum's (Carbon known defect CE-379); the fix is at the
   * cause, EveSpaceScene.GetPickingObjectsToRender, which culls again with the restored frustum.
   *
   * @param {object} updateContext Scene-wide EveUpdateContext, passed to each path.
   * @param {object} params EveChildUpdateParams, passed to each path; supplies ownerMaxSpeed.
   * @implemented
   * @carbon
   */
  UpdateSyncronous(updateContext, params)
  {
    this.CreateSpriteVertexDeclaration();
    this._ownerMaxSpeed = params.ownerMaxSpeed;
    let updateBounds = false;
    for (let i = 0; i < this.lines.length; i++)
    {
      const line = this.lines[i];
      updateBounds = line.Update(updateContext, params) || updateBounds;
    }
    if (updateBounds) this.UpdateBoundingSphere(false);
    if (!this.IsUpdating()) return;
    if (this.renderType === EveChildLineSet.lineSetType.OBJECT_RENDER || this.renderType === EveChildLineSet.lineSetType.BOTH)
    {
      this.UpdateBuffer(Tr2RenderContext_GetMainThreadRenderContext());
    }
    if (this.renderType === EveChildLineSet.lineSetType.LINE_RENDER || this.renderType === EveChildLineSet.lineSetType.BOTH) this.InitializeLineSet();
  }

  /**
   * Copies parent constants, updates transforms and opens the render gate.
   * RawData receives logical matrices and applies Carbon's sole transpose;
   * inverse-of-transpose is encoded as transpose-of-inverse. A singular JS
   * inverse writes nonfinite data instead of reusing an unrelated scratch value.
   *
   * @param {object} _updateContext Scene-wide EveUpdateContext; unused.
   * @param {object} params EveChildUpdateParams; supplies the parent transform and the space-object parent.
   * @adapted JavaScript has no structs, so the constants are set by name; a singular inverse is written as NaN.
   * @carbon
   */
  UpdateAsyncronous(_updateContext, params)
  {
    const { mat4_0, mat4_1 } = EveChildLineSet.scratch;
    mat4.copy(mat4_0, params.localToWorldTransform);
    if (params.childParent) params.childParent.GetLocalToWorldTransform(mat4_0);
    else if (params.spaceObjectParent)
    {
      params.spaceObjectParent.GetLocalToWorldTransform(mat4_0);
      params.spaceObjectParent.GetPerObjectStructs(this._vsData, this._psData);
    }
    this._vsData.SetAndTranspose("worldTransformLast", this.worldTransform);
    this._psData.SetAndTranspose("worldTransformLast", this.worldTransform);
    this.UpdateTransform(mat4_0);
    if (!mat4.invert(mat4_1, this.worldTransform)) mat4_1.fill(NaN);
    this._vsData.SetAndTranspose("worldTransform", this.worldTransform);
    this._vsData.SetAndTranspose("invWorldTransform", mat4_1);
    this._psData.SetAndTranspose("worldTransform", this.worldTransform);
    this._psData.SetAndTranspose("invWorldTransform", mat4_1);
    this._hasUpdated = true;
  }

  /**
   * Carbon EveChildLineSet::UpdateBuffer (EveChildLineSet.cpp:294-325): maps the owned AL buffer, passes one advancing
   * cursor through all paths and unmaps.
   *
   * @param {object} renderContext The render context the instance buffer is created and mapped on.
   * @adapted typed arrays for views: a DataView cursor, kept between calls and rebuilt when the mapping changes,
   *   replaces the advancing uint8_t pointer. GetPointCount returns its count, the buffer is created from an AL
   *   description, and MapForWriting returns its result and data together.
   * @carbon
   */
  UpdateBuffer(renderContext)
  {
    this._totalObjectCount = 0;
    const lines = this.lines;
    for (let i = 0; i < lines.length; i++)
    {
      const line = lines[i];
      this._totalObjectCount += line.GetPointCount();
    }
    if (!this._vertexBuffer.IsValid() || this._vertexBuffer.GetDesc().count < this._totalObjectCount)
    {
      this._vertexBuffer.Create(Tr2BufferDescriptionAL.create__Stride(
        this._stride, this._totalObjectCount, Tr2GpuUsage.VERTEX_BUFFER, Tr2CpuUsage.WRITE_OFTEN
      ), null, renderContext);
    }
    const mapped = this._vertexBuffer.MapForWriting(renderContext);
    if (Failed(mapped.result)) return;
    const cursor = this._instanceCursor;
    if (!cursor.view || cursor.view.buffer !== mapped.data.buffer || cursor.view.byteOffset !== mapped.data.byteOffset || cursor.view.byteLength !== mapped.data.byteLength)
    {
      cursor.view = new DataView(mapped.data.buffer, mapped.data.byteOffset, mapped.data.byteLength);
    }
    cursor.offset = 0;
    const linesList = this.lines;
    for (let i = 0; i < linesList.length; i++)
    {
      const line = linesList[i];
      line.UpdateBuffer(renderContext, cursor, this.worldTransform, this._stride);
    }
    this._vertexBuffer.UnmapForWriting(renderContext);
  }

  /**
   * Extends the mesh declaration with current/previous instance aliases.
   * JS prepares the lazy geometry allocations here so its declaration exists;
   * Carbon already has that storage when UpdateSyncronous runs.
   *
   * @adapted Ours: creates the mesh LOD's allocations here, where Carbon's already exist, and returns with the
   *   handles unchanged when that fails. getVertexDeclarationElements returns the elements where Carbon fills an out
   *   definition, and the body accepts either a flat element array or a definition.
   * @carbon
   */
  CreateSpriteVertexDeclaration()
  {
    if (this.mesh)
    {
      const geometry = this.mesh.GetGeometryResource();
      if (!geometry) return;
      if (geometry.IsGood())
      {
        const index = this.mesh.GetMeshIndex();
        if (!CreateLodAllocations(geometry, index, geometry.GetMeshLod__LodIndex(index, 0), Tr2RenderContext_GetMainThreadRenderContext())) return;
        const meshData = geometry.GetMeshData(index);
        if (meshData.vertexDeclarationHandle !== this._cachedSVD)
        {
          const base = Tr2EffectStateManager.getVertexDeclarationElements(meshData.vertexDeclarationHandle);
          const declaration = new Tr2VertexDefinition();
          declaration.items = (Array.isArray(base) ? base : base.items).map(item => ({ ...item }));
          // Packed resource declarations are flat lists for stream zero. A
          // native-shaped definition carries its own per-stream offset ledger.
          if (Array.isArray(base)) declaration.nextOffset[0] = meshData.bytesPerVertex;
          else declaration.nextOffset = base.nextOffset.slice();
          for (let index = 8; index <= 10; index++) declaration.Add("FLOAT32_4", "TEXCOORD", index, 1, 1);
          // Native aliases previous transforms to current for procedural points.
          declaration.nextOffset[1] = 0;
          for (let index = 11; index <= 13; index++) declaration.Add("FLOAT32_4", "TEXCOORD", index, 1, 1);
          this._vertexDeclarationHandle = Tr2EffectStateManager.getVertexDeclarationHandle(declaration);
          this._cachedSVD = meshData.vertexDeclarationHandle;
        }
        return;
      }
    }
    this._cachedSVD = this._vertexDeclarationHandle = Tr2EffectStateManager.Unknown;
  }

  /**
   * Builds native instanced batches from LOD zero of mesh zero (cpp:473).
   * JS realizes its geometry descriptor before setting stream 1 and instance
   * count, otherwise deferred preparation would overwrite those native fields.
   *
   * @param {object} batches The batch accumulator that receives the batches.
   * @param {number} batchType The TriBatchType whose mesh areas are drawn.
   * @param {object} perObjectData Per-object data set on every batch.
   * @param {number} _reason Render reason; unused.
   * @adapted Ours: asks IsGood first and creates the LOD's allocations at first draw, where Carbon tests
   *   m_allocationsValid. The batch is built by the mesh's CreateGeometryBatch into a scratch batch and realized with
   *   RealizeBatchGeometry before stream 1 is set; a batch that is null or does not realize is skipped.
   * @carbon
   */
  GetBatches(batches, batchType, perObjectData, _reason)
  {
    if (!this.display) return;
    if ((this.renderType !== EveChildLineSet.lineSetType.OBJECT_RENDER && this.renderType !== EveChildLineSet.lineSetType.BOTH) || !this.mesh) return;
    // Registers with trinity on first use and renews it (Tr2DeviceResource.IsGood). Before the instance buffer check: preparing builds it.
    const good = this.IsGood();
    const geometry = this.mesh.GetGeometryResource();
    const geometryGood = geometry ? geometry.IsGood() : false;
    if (!good || !geometryGood) return;
    if (this._cachedSVD === Tr2EffectStateManager.Unknown || this._vertexDeclarationHandle === Tr2EffectStateManager.Unknown || !this._vertexBuffer.IsValid()) return;
    const context = Tr2RenderContext_GetMainThreadRenderContext();
    const lod = geometry.GetMeshLod__LodIndex(0, 0);
    if (!lod || !CreateLodAllocations(geometry, 0, lod, context)) return;
    const batch_0 = EveChildLineSet.scratch.batch_0;
    const areas = this.mesh.GetAreas(batchType);
    for (let i = 0; i < areas.length; i++)
    {
      const area = areas[i];
      const batch = this.mesh.CreateGeometryBatch(geometry, area, perObjectData, false, lod, batch_0);
      if (!batch) continue;
      batch.geometrySource.meshIndex = 0;
      if (!RealizeBatchGeometry(batch, context)) continue;
      batch.SetVertexDeclaration(this._vertexDeclarationHandle);
      batch.SetStreamSource(1, this._vertexBuffer, this._stride);
      batch.instanceCount = this._totalObjectCount;
      batches.Commit(batch);
    }
  }

  /**
   * Allocates the record from the accumulator and points it at this child's persistent constants.
   *
   * @param {ITriRenderBatchAccumulator} accumulator The batch accumulator the record is allocated from.
   * @returns {EveChildLineSetPerObjectData} A record over this child's vertex and pixel data.
   * @adapted a JavaScript allocation throws rather than answering null, so Carbon's null return (cpp:418-421) has no case
   * @carbon
   */
  GetPerObjectData(accumulator)
  {
    const data = accumulator.Allocate(EveChildLineSetPerObjectData);
    data.vsData = this._vsData;
    data.psData = this._psData;
    return data;
  }

  /**
   * Reports transparent mesh areas only when display is enabled.
   *
   * @returns {boolean} True when displayed and the mesh has transparent areas.
   * @implemented
   * @carbon
   */
  HasTransparentBatches()
  {
    return !!(this.display && this.mesh && this.mesh.GetAreas(TriBatchType.TRIBATCHTYPE_TRANSPARENT).length);
  }

  /**
   * Creates Carbon's initial instance capacity using the AL description overload.
   *
   * Nothing prepares this during a build, as in Carbon: the constructor (cpp:44-70) runs
   * Initialize (cpp:76-104), which builds only the CPU line set. The instance buffer is sized by the
   * line objects, so it is made here, when the device prepares, and grown where it is filled when
   * invalid or too small (UpdateBuffer, cpp:304-312).
   *
   * @returns {boolean} True when the instance buffer was created.
   * @adapted JavaScript has no overloads, so the buffer is created from an AL description.
   * @carbon
   */
  _OnPrepareResources()
  {
    return !Failed(this._vertexBuffer.Create(Tr2BufferDescriptionAL.create__Stride(
      this._stride, 128, Tr2GpuUsage.VERTEX_BUFFER, Tr2CpuUsage.WRITE_OFTEN
    ), null, Tr2RenderContext_GetMainThreadRenderContext()));
  }

  /**
   * Resets declarations and releases instance storage for the next preparation/update.
   * Carbon: trinity/Eve/SpaceObject/Children/EveChildLineSet.cpp:105-122,
   *   294-325 and 540-544.
   *
   * @adapted idle release destroys the buffer retained by Carbon, freeing
   *   strongly registered AL storage without deterministic member destruction.
   * @carbon
   */
  ReleaseResources()
  {
    this._cachedSVD = this._vertexDeclarationHandle = Tr2EffectStateManager.Unknown;
    this._vertexBuffer.Destroy();
  }

  /**
   * Copies the child's current world transform into caller-owned storage.
   *
   * @param {mat4} out Receives the world transform.
   * @implemented
   * @carbon
   */
  GetLocalToWorldTransform(out)
  {
    mat4.copy(out, this.worldTransform);
  }

  /**
   * Returns Carbon's authored activation bypass.
   *
   * @returns {boolean} The always-on flag.
   * @implemented
   * @carbon
   */
  IsAlwaysOn()
  {
    return this.alwaysOn;
  }

  /**
   * Native Blue readonly property (EveChildLineSet_Blue.cpp:30).
   *
   * @returns {boolean} The result of IsUpdating.
   */
  @type.boolean
  get isUpdating()
  {
    return this.IsUpdating();
  }

  /**
   * Returns whether both display and the last visibility test allow updates.
   *
   * @returns {boolean} True when displayed and visible at the last visibility test.
   * @implemented
   * @carbon
   */
  IsUpdating()
  {
    return this.display && this._isVisible;
  }

  /**
   * Carbon EveChildLineSet::Setup (EveChildLineSet.cpp:506-509): applies the SRT values through EveChildTransform's
   * Setup, qualified.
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
    EveChildTransform.prototype.Setup.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Returns the mesh assigned to object rendering.
   *
   * @returns {object|null} The mesh used for object rendering.
   * @implemented
   * @carbon
   */
  GetMesh()
  {
    return this.mesh;
  }

  /**
   * Returns the owner's most recently supplied speed.
   *
   * @returns {number} The owner's maximum speed from the last sync update.
   * @implemented
   * @carbon
   */
  GetOwnerMaxSpeed()
  {
    return this._ownerMaxSpeed;
  }

  /**
   * Copies the native world velocity (zero until another owner changes it).
   *
   * @param {vec3} out Receives the world velocity.
   * @implemented
   * @carbon
   */
  GetWorldVelocity(out)
  {
    vec3.copy(out, this._worldVelocity);
  }

  /**
   * Native child-line objects have a constant sort value.
   *
   * @returns {number} Always 0.
   * @implemented
   * @carbon
   */
  GetSortValue()
  {
    return 0;
  }

  /**
   * Native shader-option hook is empty.
   *
   * @param {string} _name Shader option name; unused.
   * @param {string} _value Shader option value; unused.
   * @implemented
   * @carbon
   */
  SetShaderOption(_name, _value)
  {
  }

  /**
   * Native child-line LOD hook is empty.
   *
   * @param {number} _lod The owner's new LOD; unused.
   * @implemented
   * @carbon
   */
  ChangeLOD(_lod)
  {
  }

  /**
   * Carbon EveChildLineSet::GetDebugOptions (cpp:511-514).
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("LineSets");
  }

  /**
   * Carbon EveChildLineSet::RenderDebugInfo (cpp:516-532): nothing while
   * hidden; otherwise every path's debug info under the world transform, then
   * the bounding sphere placed at its centre under the world transform with
   * "Bounding Sphere".
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    if (!this.display)
    {
      return;
    }

    const lines = this.lines;
    for (let i = 0; i < lines.length; i++)
    {
      const line = lines[i];
      line.RenderDebugInfo(renderer, this.worldTransform);
    }

    if (renderer.HasOption(this, "Bounding Sphere"))
    {
      // Carbon (row-vector): TranslationMatrix( m_boundingSphere.GetXYZ() ) * m_worldTransform.
      const transform = mat4.translate(DEBUG_TRANSFORM, this.worldTransform, this._boundingSphere);
      renderer.DrawSphere__TransformRadius(
        Tr2DebugObjectReference.create__Object(this),
        transform,
        this._boundingSphere[3],
        12,
        ITr2DebugRenderer2.Effect.Wireframe,
        Tr2DebugColor.create__Uint32(0xaaffffaa));
    }
  }

  /**
   * Returns native numeric TEXCOORD usage/index pairs in JS tuples.
   *
   * @returns {Array<Array<number>>} Usage and usage-index pairs of the instance vertex elements.
   * @implemented
   */
  @meta.ui({
    hidden: true
  })
  GetVertexElementAddedThroughCode()
  {
    return [[5, 8], [5, 9], [5, 10]];
  }

  static scratch = {
    vec4_0: vec4.create(),
    vec4_1: vec4.create(),
    mat4_0: mat4.create(),
    mat4_1: mat4.create(),
    batch_0: new Tr2RenderBatch()
  };

  /** @carbon */
  static lineSetType = {
    OBJECT_RENDER: 0,
    LINE_RENDER: 1,
    BOTH: 2,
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
   * Carbon EveChildTransform::ComputeLocalTransform (EveChildTransform.cpp:101-104): a static or non-SRT child answers
   * its stored local transform; otherwise the SRT values compose without writing localTransform. EveChildLineSet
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
   * the SRT values when useSRT is set. EveChildLineSet inherits it unchanged.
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
   * sets up. EveChildLineSet inherits it unchanged.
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
   * sets up. EveChildLineSet inherits it unchanged.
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
   * parent's for this frame. EveChildLineSet inherits it unchanged.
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
}

// Registered as Carbon registers it (trinity/trinity/Eve/SpaceObject/Children/EveChildLineSet_Blue.cpp:13).
blue.enums.Create("trinity.EveChildLineSet.lineSetType", EveChildLineSet.lineSetType, {
  exposedName: "LineSetTypes", exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
  chooser: [
    { name: "ObjectRender", value: EveChildLineSet.lineSetType.OBJECT_RENDER, description: "sprites or other objects are rendered at each segment" },
    { name: "LineRender", value: EveChildLineSet.lineSetType.LINE_RENDER, description: "To render a 3dLine shader between the points" },
    { name: "Both", value: EveChildLineSet.lineSetType.BOTH, description: "Both of the above" }
  ]
});

