import * as CcpLog from "#logging";
import { exposure as be } from "#be";
// Source: trinity/trinity/Tr2GrannyPrimitiveSet.h
// Source: trinity/trinity/Tr2GrannyPrimitiveSet.cpp
// Source: trinity/trinity/Tr2GrannyPrimitiveSet_Blue.cpp
// Hand-maintained after promotion from generated intake.
import { type } from "#schema";
import { blue, IInitialize, IsMatch } from "#blue";
import { Tr2CpuUsage, Tr2GpuUsage, Topology } from "#consts/render-context";
import { decodeTangentFrame } from "#math/tangent";
import { mat4 } from "#math/mat4";
import { vec4 } from "#math/vec4";
import { Tr2PrimitiveSet } from "./Tr2PrimitiveSet.js";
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
import { GetMeshVertexPosition, GetVertexPositionOffsetAndType, GrannyGetTotalTypeSize } from "../../utilities/geometryUtils.js";
import { TriGeometryRes } from "#trinity/resources/geometry";
import { IBlueAsyncResNotifyTarget } from "../../../blue/interfaces/IBlueAsyncResNotifyTarget.js";

/** Granny/CMF debug geometry rendered as colored triangle edges, solids, or picking triangles. */
@be.define({
  name: "Tr2GrannyPrimitiveSet",
  // Tr2GrannyPrimitiveSet.h:19-23: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, Tr2PrimitiveSet, Tr2DeviceResource, IBlueAsyncResNotifyTarget ],
  // Tr2GrannyPrimitiveSet_Blue.cpp:11-18, in Carbon's order.
  interfaces: [ IInitialize ],
  members: [
    [ be.ATTR_CHOOSER, "grannyResPath", be.READWRITE | be.PERSIST | be.NOTIFY, "blue.TriGR2Chooser" ],
    [ be.ATTR, "grannyRes", be.READ ],
    [ be.ATTR, "renderSolid", be.READWRITE | be.PERSIST ]
  ],
  chainTo: Tr2PrimitiveSet
})
export class Tr2GrannyPrimitiveSet extends IInitialize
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

  /**
   * Native resource path (Blue READWRITE | PERSIST | NOTIFY).
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Tr2GrannyPrimitiveSet_Blue.cpp:15); chooser TriGR2Chooser (trinity/trinity/TriConstants.cpp:87).
   */
  @type.path("TriGeometryRes")
  grannyResPath = "";

  /** Native solid-versus-wire draw switch. */
  @type.boolean
  renderSolid = false;

  /**
   * m_grannyRes (TriGrannyResPtr) [READ]
   * Carbon: MAP_ATTRIBUTE (trinity/trinity/Tr2GrannyPrimitiveSet_Blue.cpp:16).
   * The ordinary geometry factory supplies TriGeometryRes, replacing the raw SDK handle.
   */
  @type.object.ref("TriGeometryRes")
  grannyRes = null;

  /** @carbon */
  @type.float32Array
  _points = new Float32Array(0); // alloc: initially empty, owned variable-length geometry cache.
  /** @carbon */
  @type.uint32Array
  _triangleIndices = new Uint32Array(0); // alloc: initially empty, owned variable-length geometry cache.
  /** @carbon */
  @type.uint32Array
  _lineIndices = new Uint32Array(0); // alloc: initially empty, owned variable-length geometry cache.
  /** @carbon */
  @type.uint32
  _primitiveCount = 0;
  /** @carbon */
  @type.uint32
  _pickingPrimitiveCount = 0;
  /** @carbon */
  @type.uint32
  _pickingIndexOffset = 0;
  /** @carbon */
  _triangleIndexBuffer = new Tr2BufferAL();
  /** @carbon */
  _lineIndexBuffer = new Tr2BufferAL();
  /** Set by _Destructor; later rebuilds and notifications return early. */
  _destroyed = false;

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; Tr2GrannyPrimitiveSet.h:19-23).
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
   * Acquires the authored resource after reader population (cpp:38-44).
   *
   * Carbon prepares here (Tr2GrannyPrimitiveSet::Initialize); here nothing prepares during a build: the
   * first use (IsGood) does, so a build that fails or is never drawn holds no
   * device objects.
   *
   * @adapted Acquires the authored resource after reader population (cpp:38-44). Carbon prepares here (Tr2GrannyPrimitiveSet::Initialize); here nothing prepares during a build: the fi
   * @returns {boolean} Always true.
   * @carbon
   */
  Initialize()
  {
    this.SetGrannyResource();
    return true;
  }

  /**
   * Resource replacement precedes the base's color notification (cpp:174-182).
   *
   * @param {*} names The changed members; a change to `grannyResPath` replaces the resource.
   * @returns {boolean} What the base `Tr2PrimitiveSet._OnNotifyMember` returns.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(names)
  {
    if (IsMatch(names, "grannyResPath")) this.SetGrannyResource();
    return Tr2PrimitiveSet.prototype._OnNotifyMember.call(this, names);
  }

  /**
   * Carbon: SetGrannyResource (trinity/trinity/Tr2GrannyPrimitiveSet.cpp:214-237).
   *
   * @adapted Requests ordinary TriGeometryRes rather than Carbon's "raw" suffix;
   *   this implementation reads its decoded mesh channels rather than SDK handles.
   *   A pending nonempty replacement retains the old primitive buffers until it
   *   succeeds, as native does.
   * @carbon
   */
  SetGrannyResource()
  {
    if (this.grannyRes)
    {
      this.grannyRes.RemoveNotifyTarget(this);
      this.grannyRes = null;
    }
    if (this._destroyed) return;

    if (this.grannyResPath) this.grannyRes = blue.resMan.GetResource(this.grannyResPath);
    else this.ReleaseCachedData(this.grannyRes);

    // Rebuilds at once when the resource is already prepared.
    if (this.grannyRes) this.grannyRes.AddNotifyTarget(this);
  }

  /**
   * Releases only the current resource's derived data (cpp:185-191).
   *
   * @param {object} resource The resource that released its data; only the current resource cleans up.
   * @implemented
   * @carbon
   */
  ReleaseCachedData(resource)
  {
    if (resource === this.grannyRes) this.CleanUp();
  }

  /**
   * Lets go of an expired resource: what was built from it, then the reference.
   *
   * Carbon never expires a resource, so it has no such callback. resMan calls this when the link expires, and GetBatchesImpl reacquires from grannyResPath.
   *
   * @param {TriGeometryRes} resource The expired resource.
   * @returns {void}
   */
  RemoveCachedData(resource)
  {
    this.ReleaseCachedData(resource);
    if (this.grannyRes === resource) this.grannyRes = null;
    // The link goes with the data, so a holder releases a resource in one place (Destruct and expiry alike).
    resource.RemoveNotifyTarget(this);
  }

  /**
   * Releases primitive buffers and removes device and resource registrations.
   * Carbon: ~Tr2GrannyPrimitiveSet (trinity/trinity/Tr2GrannyPrimitiveSet.cpp:24-33).
   * @adapted Manager-owned links replace Carbon's per-resource notify targets.
   * @adapted JavaScript has no reference count to Unlock; IRoot.Unlock is unsupported.
   * @adapted The device base owns unregistration; repeating the native explicit call would increment the JS generation twice.
   * @returns {void}
   * @adapted Preserves the prior explicit Destruct fences and cached-slot clearing; graph dispatch owns base cleanup.
   */
  _Destructor()
  {
    this._destroyed = true;
    // Carbon ~Tr2GrannyPrimitiveSet (Tr2GrannyPrimitiveSet.cpp:24-33): RemoveNotifyTarget on the granny resource.
    if (this.grannyRes) this.RemoveCachedData(this.grannyRes);
    else this.CleanUp();
  }

  /**
   * Rebuilds only a successfully prepared current resource (cpp:194-202).
   *
   * Prepares now, as Carbon does, rather than on first use: CreatePrimitive
   * replaced the points and index lists from the reloaded resource, and
   * preparing is what uploads them and recomputes boundingSphere (mean centre,
   * maximum point distance), which picking and culling read. IsGood then
   * stamps the set as in use, since its resource reloaded under a set that is
   * being drawn. The device sweep releases a rebuilt set left unused.
   *
   * @adapted Rebuilds only a successfully prepared current resource (cpp:194-202). Prepares now, as Carbon does, rather than on first use: CreatePrimitive replaced the points and inde
   * @param {object} resource The resource that reloaded; only the current, good resource rebuilds.
   * @carbon
   */
  RebuildCachedData(resource)
  {
    if (this._destroyed || resource !== this.grannyRes || !resource || !resource.IsGood()) return;
    this.CleanUp();
    this.CreatePrimitive();
    this.PrepareResources();
    this.IsGood();
  }

  /**
   * Clears cached geometry and GPU storage, retaining the native last bound (cpp:205-212).
   *
   * @adapted Clears cached geometry and GPU storage, retaining the native last bound (cpp:205-212)
   * @carbon
   */
  CleanUp()
  {
    this._points = new Float32Array(0); // alloc: discard the prior retained vertex payload.
    this._triangleIndices = new Uint32Array(0); // alloc: discard cached indices.
    this._lineIndices = new Uint32Array(0); // alloc: discard cached indices.
    this._primitiveCount = this._pickingPrimitiveCount = this._pickingIndexOffset = 0;
    this.ReleaseResources();
  }

  /**
   * Keeps source-format provenance despite the common decoded payload shape (cpp:240-253).
   *
   * @implemented
   * @carbon
   */
  CreatePrimitive()
  {
    if (!this.grannyRes) return;
    if (this.grannyRes.IsUsingCMF()) this.CreatePrimitiveFromCMF();
    else this.CreatePrimitiveFromGranny();
  }

  /**
   * Decoded CPU channels replace native CMF streams; exact picking name is preserved.
   *
   * @adapted Decoded CPU channels replace native CMF streams; exact picking name is preserved
   * @carbon
   */
  CreatePrimitiveFromCMF()
  {
    this._CreateDecodedPrimitive(false);
  }

  /**
   * Decoded CPU channels replace the Granny SDK; native picking-prefix matching
   * is preserved. The shared projection retains the complete topology stream,
   * including triangles outside material groups, as the native SDK does.
   *
   * @adapted Decoded CPU channels replace the Granny SDK; native picking-prefix matching is preserved. The shared projection retains the complete topology stream, including triangles
   * @carbon
   */
  CreatePrimitiveFromGranny()
  {
    this._CreateDecodedPrimitive(true);
  }

  /**
   * Packs the common TriangleVertex layout after moving the dedicated picking mesh last.
   *
   * @param {boolean} granny Whether to read the meshes from the Granny file; otherwise they come from the CMF data.
   */
  _CreateDecodedPrimitive(granny)
  {
    if (!this.grannyRes) return;
    const meshes = [], resource = this.grannyRes;
    let picking = null, vertexCount = 0, indexCount = 0;
    // Carbon's Granny branch walks the file's meshes (CreatePrimitiveFromGranny); each is decoded here.
    const entries = granny ? resource.GetGrannyInfo().Meshes.map(DecodeGrannyMesh) : null;
    for (let index = 0; index < (entries ? entries.length : resource.GetMeshCount()); index++)
    {
      if (entries)
      {
        const entry = entries[index];
        if (entry.mesh.name.startsWith("picking")) picking = entry;
        else { meshes.push(entry); indexCount += entry.faces.length; }
        continue;
      }
      // The vertices are the CMF source's, as Carbon's CreatePrimitiveFromCMF reads them (GetCMFData).
      const mesh = resource.GetCMFData().meshes[index], lod = resource.GetCMFLod(index, resource.GetMeshLod__LodIndex(index, 0));
      const count = lod.vb && lod.vb.stride ? lod.vb.size / lod.vb.stride : lod.vertexCount ?? mesh.vertexCount ?? (lod.vertex.position ? lod.vertex.position.length / 3 : 0);
      const faces = ReadIndices(resource.GetCMFData(), mesh, lod);
      const entry = { mesh, lod, count, faces };
      const name = mesh.name ?? "";
      if (granny ? name.startsWith("picking") : name === "picking") picking = entry;
      else { meshes.push(entry); indexCount += faces.length; }
    }
    this._pickingIndexOffset = picking ? indexCount : 0;
    this._pickingPrimitiveCount = picking ? picking.faces.length / 3 : 0;
    if (picking) { meshes.push(picking); indexCount += picking.faces.length; }
    this._primitiveCount = indexCount / 3;

    // cpp:316-320: a mesh with no positions stays counted above and adds no points or indices.
    const drawn = meshes.filter(({ lod }) =>
    {
      if (lod.vertex.position) return true;
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "Tr2GrannyPrimitiveSet::CreatePrimitiveFromCMF: mesh has no Position element");
      return false;
    });
    indexCount = 0;
    for (let i = 0; i < drawn.length; i++)
    {
      const entry = drawn[i];
      vertexCount += entry.count;
      indexCount += entry.faces.length;
    }
    this._points = new Float32Array(vertexCount * 10); // alloc: retained 40-byte TriangleVertex records.
    this._triangleIndices = new Uint32Array(indexCount); // alloc: retained native uint32 triangles.
    this._lineIndices = new Uint32Array(indexCount * 2); // alloc: retained edge indices.
    let vertexOffset = 0, indexOffset = 0, lineOffset = 0;
    for (let i = 0; i < drawn.length; i++)
    {
      const entry = drawn[i], lod = entry.lod, count = entry.count, faces = entry.faces;
      if (count === 0) continue;
      const vertex = lod.vertex, width = vertex.position.length / count;
      if (!Number.isInteger(count) || ![3, 4].includes(width)) throw new Error("Tr2GrannyPrimitiveSet: invalid position stream width");
      for (let index = 0; index < count; index++)
      {
        const target = (vertexOffset + index) * 10;
        for (let axis = 0; axis < 3; axis++) this._points[target + axis] = vertex.position[index * width + axis];
        ReadNormal(this._points, target + 3, vertex, index, count, granny);
        this._points.set(this.color, target + 6);
      }
      for (let index = 0; index < faces.length; index++) this._triangleIndices[indexOffset++] = faces[index] + vertexOffset;
      for (let index = 0; index < faces.length; index += 3)
      {
        const a = faces[index] + vertexOffset, b = faces[index + 1] + vertexOffset, c = faces[index + 2] + vertexOffset;
        this._lineIndices.set([a, b, b, c, c, a], lineOffset);
        lineOffset += 6;
      }
      vertexOffset += count;
    }
  }

  /**
   * Updates cached vertex colors, without reassigning the authored color field (cpp:519-526).
   *
   * Prepares now, as Carbon does, rather than on first use: preparing is the
   * only path that copies the recoloured points into the vertex buffer, so a
   * set already drawn would otherwise keep its old colour. No CPU state changes
   * here (the bounds it recomputes are unchanged). IsGood then lists and stamps the set
   * as in use, since a recolour is for display; one recoloured and never drawn
   * is still released by the sweep.
   *
   * @adapted Updates cached vertex colors, without reassigning the authored color field (cpp:519-526). Prepares now, as Carbon does, rather than on first use: preparing is the only pa
   * @param {vec4} color The colour written into every cached vertex.
   * @carbon
   */
  SetCurrentColor(color)
  {
    for (let offset = 6; offset < this._points.length; offset += 10) this._points.set(color, offset);
    this.PrepareResources();
    this.IsGood();
  }

  /**
   * Explicit destruction replaces native empty-handle assignment (cpp:47-53).
   *
   * @adapted Explicit destruction replaces native empty-handle assignment (cpp:47-53)
   * @carbon
   */
  ReleaseResources()
  {
    this._vertexDeclHandle = Tr2EffectStateManager.Unknown;
    this._vertexBuffer.Destroy();
    this._triangleIndexBuffer.Destroy();
    this._lineIndexBuffer.Destroy();
  }

  /**
   * Creates and uploads native buffers through existing AL descriptions (cpp:54-133).
   *
   * @adapted Creates and uploads native buffers through existing AL descriptions (cpp:54-133)
   * @returns {boolean} False when the declaration or a buffer cannot be created or mapped.
   * @carbon
   */
  _OnPrepareResources()
  {
    const declaration = Tr2GrannyPrimitiveSet._declaration;
    if (declaration.empty())
    {
      declaration.Add("FLOAT32_3", "POSITION");
      declaration.Add("FLOAT32_3", "NORMAL");
      declaration.Add("FLOAT32_4", "TEXCOORD");
    }
    this._vertexDeclHandle = Tr2EffectStateManager.getVertexDeclarationHandle(declaration);
    if (this._vertexDeclHandle === Tr2EffectStateManager.Unknown) return false;
    const context = Tr2RenderContext_GetMainThreadRenderContext();
    if (this._points.length)
    {
      if (!this._vertexBuffer.IsValid() && Failed(this._vertexBuffer.Create(Tr2BufferDescriptionAL.create__Stride(
        40, this._points.length / 10, Tr2GpuUsage.VERTEX_BUFFER, Tr2CpuUsage.WRITE_OFTEN), null, context))) return false;
      const mapped = this._vertexBuffer.MapForWriting(context);
      if (Failed(mapped.result)) return false;
      mapped.data.set(new Uint8Array(this._points.buffer)); // alloc: byte view of the retained vertex payload for the AL copy.
      // Carbon math/src/Vector3.cpp: mean center, then maximum point distance.
      const bound = this.boundingSphere, count = this._points.length / 10;
      bound.fill(0);
      for (let offset = 0; offset < this._points.length; offset += 10)
        for (let axis = 0; axis < 3; axis++) bound[axis] += this._points[offset + axis];
      for (let axis = 0; axis < 3; axis++) bound[axis] /= count;
      for (let offset = 0; offset < this._points.length; offset += 10)
      {
        const dx = this._points[offset] - bound[0], dy = this._points[offset + 1] - bound[1], dz = this._points[offset + 2] - bound[2];
        bound[3] = Math.max(bound[3], Math.sqrt(dx * dx + dy * dy + dz * dz));
      }
      this._vertexBuffer.UnmapForWriting(context);
    }
    const uploads = [[this._triangleIndexBuffer, this._triangleIndices], [this._lineIndexBuffer, this._lineIndices]];
    for (let i = 0; i < uploads.length; i++)
    {
      const upload = uploads[i], buffer = upload[0], data = upload[1];
      if (data.length && Failed(buffer.Create(Tr2BufferDescriptionAL.create__Stride(4, data.length,
        Tr2GpuUsage.INDEX_BUFFER, Tr2CpuUsage.NONE), new Uint8Array(data.buffer), context))) return false; // alloc: byte view for the AL upload.
    }
    return true;
  }

  /**
   * Emits native ordinary or dedicated picking ranges (cpp:135-171).
   *
   * @adapted Resource and device readiness renew independently; manager
   *   notifications rebuild or release the derived primitive data.
   * @param {Tr2BatchAccumulator} accumulator Batch destination.
   * @param {object} perObjectData Owner per-object constants.
   * @param {Tr2Effect|null} effect Explicit effect override.
   * @param {number} reason Render pass reason.
   * @carbon
   */
  GetBatchesImpl(accumulator, perObjectData, effect, reason)
  {
    if (this._destroyed) return;
    if (!this.grannyRes && this.grannyResPath) this.SetGrannyResource();
    const resource = this.grannyRes;
    let good = true;
    if (resource && !resource.IsGood(this)) good = false;
    // Registers with trinity on first use and renews it (Tr2DeviceResource.IsGood). Before the buffer checks: preparing builds them.
    if (!this.IsGood()) good = false;
    if (!good) return;
    if (!this._vertexBuffer.IsValid() || this._vertexDeclHandle === Tr2EffectStateManager.Unknown) return;
    const picking = reason === Tr2PrimitiveSet.GetBatchesReason.Picking;
    const solid = this.renderSolid || picking, batch = new Tr2RenderBatch();
    batch.SetMaterial(effect);
    batch.SetPerObjectData(perObjectData);
    batch.SetGeometry(this._vertexDeclHandle, this._vertexBuffer, 40, solid ? this._triangleIndexBuffer : this._lineIndexBuffer, 4);
    if (!solid) batch.SetTopology(Topology.TOP_LINES);
    const dedicated = picking && this._pickingPrimitiveCount > 0;
    batch.SetDrawIndexedInstanced(dedicated ? this._pickingPrimitiveCount * 3 :
      (this._primitiveCount - this._pickingPrimitiveCount) * (solid ? 3 : 6), 1, dedicated ? this._pickingIndexOffset : 0, 0, 0);
    accumulator.Commit(batch);
  }

  /**
   * Native development resource description, returned instead of an output string.
   *
   * @adapted Native development resource description, returned instead of an output string
   * @carbon
   */
  GetDescription()
  {
    return "<Tr2GrannyPrimitiveSet>";
  }


  static _declaration = new Tr2VertexDefinition();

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

/**
 * Binary CMF retains its full index stream independently of area ranges.
 * Granny projections retain the full typed stream with material ranges as
 * views. Legacy group-only payloads retain their concatenated fallback.
 */
function ReadIndices(payload, _mesh, lod)
{
  if (lod.indexBuffer)
  {
    if (lod.indexBuffer.length % 3) throw new Error("Tr2GrannyPrimitiveSet: incomplete triangle index stream");
    return lod.indexBuffer;
  }
  const indices = [];
  const view = lod.ib, buffer = payload.buffers && view ? payload.buffers[view.index] : null, bytes = buffer ? buffer.data : null;
  if (bytes && view.size)
  {
    if (view.stride !== 2 && view.stride !== 4) throw new Error("Tr2GrannyPrimitiveSet: unsupported index stride");
    const data = new DataView(bytes.buffer, bytes.byteOffset + view.offset, view.size);
    for (let offset = 0; offset < view.size; offset += view.stride)
      indices.push(view.stride === 2 ? data.getUint16(offset, true) : data.getUint32(offset, true));
  }
  else
  {
    const groups = lod.indices;
    for (let i = 0; i < groups.length; i++)
    {
      const group = groups[i], faces = group.faces;
      for (let j = 0; j < faces.length; j++)
      {
        const index = faces[j];
        indices.push(index);
      }
    }
  }
  if (indices.length % 3) throw new Error("Tr2GrannyPrimitiveSet: incomplete triangle index stream");
  return indices;
}

/** Bytes and decoder per Granny member type, for the members a primitive reads as floats. */
const GRANNY_FLOAT_READERS = {
  10: [ 4, (view, offset) => view.getFloat32(offset, true) ],
  13: [ 1, (view, offset) => view.getInt8(offset) / 127 ],
  14: [ 1, (view, offset) => view.getUint8(offset) / 255 ],
  17: [ 2, (view, offset) => view.getInt16(offset, true) / 32767 ],
  18: [ 2, (view, offset) => view.getUint16(offset, true) / 65535 ]
};

/**
 * One Granny mesh as the primitive reads it: its name, positions (GetMeshVertexPosition), its
 * Normal member as floats when it has one, and its triangle indices.
 *
 * @param {object} grannyMesh Granny mesh from the file info.
 * @returns {{mesh: {name: string}, lod: {vertex: object}, count: number, faces: number[]}} The entry.
 */
function DecodeGrannyMesh(grannyMesh)
{
  const vertices = grannyMesh.PrimaryVertexData.Vertices, count = vertices.count;
  const view = new DataView(vertices.bytes.buffer, vertices.bytes.byteOffset, vertices.bytes.byteLength);
  const { positionOffset, positionType } = GetVertexPositionOffsetAndType(grannyMesh);
  const position = new Float32Array(count * 3), point = [ 0, 0, 0 ]; // alloc: decoded once per primitive build
  for (let index = 0; index < count; index++)
  {
    GetMeshVertexPosition(grannyMesh, index, point, vertices.stride, positionOffset, positionType);
    position.set(point, index * 3);
  }
  let normal = null, memberOffset = 0;
  const members = vertices.type;
  for (let i = 0; i < members.length; i++)
  {
    const member = members[i];
    const reader = GRANNY_FLOAT_READERS[member.type];
    if (member.name === "Normal" && reader)
    {
      normal = new Float32Array(count * 3); // alloc: decoded once per primitive build
      for (let index = 0; index < count; index++)
        for (let axis = 0; axis < 3; axis++)
          normal[index * 3 + axis] = reader[1](view, index * vertices.stride + memberOffset + axis * reader[0]);
      break;
    }
    memberOffset += GrannyGetTotalTypeSize(member);
  }
  return { mesh: { name: grannyMesh.Name ?? "" }, lod: { vertex: normal ? { position, normal } : { position } }, count,
    faces: Array.from(TriGeometryRes.grannyIndices(grannyMesh)) };
}

/** Native CMF packed-tangent precedence (TriGrannyRes.cpp:25-105); Granny reads its normal channel. */
function ReadNormal(out, offset, vertex, index, count, granny)
{
  const packed = !granny && vertex.packedTangent;
  const legacy = !granny && vertex.packedTangentLegacy;
  if (packed)
  {
    // mesh/src/cmf/tangents.cpp:328-387. Preserve the authored fourth component.
    const base = index * 4, x = packed[base], y = packed[base + 1], z = packed[base + 2], sign = packed[base + 3];
    const w = Math.sqrt(Math.min(1, Math.max(0, 1 - x * x - y * y - z * z)));
    out[offset] = (2 * x * z + 2 * y * w) * sign;
    out[offset + 1] = (2 * y * z - 2 * x * w) * sign;
    out[offset + 2] = (1 - 2 * x * x - 2 * y * y) * sign;
  }
  else if (legacy)
  {
    const base = index * 4;
    out.set(decodeTangentFrame([legacy[base], legacy[base + 1], legacy[base + 2], legacy[base + 3]]).N, offset);
  }
  else if (vertex.normal)
  {
    const width = vertex.normal.length / count;
    for (let axis = 0; axis < 3; axis++) out[offset + axis] = vertex.normal[index * width + axis];
  }
}


