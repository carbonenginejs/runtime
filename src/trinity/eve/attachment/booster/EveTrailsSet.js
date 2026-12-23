import { exposure as be } from "#be";
// Source: trinity/trinity/Eve/SpaceObject/Attachments/EveTrailsSet.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/EveTrailsSet.cpp
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { Tr2DeviceResource } from "../../../core/device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../../../core/device/deviceResourceState.js";
import { mat4 } from "#math/mat4";
import { IsMatch, blue } from "#blue";
import { TriStorageFlags } from "#consts/graphics";
import { INotify } from "#blue";
import { meta, type } from "#schema";
import { Tr2RenderBatch } from "../../../core/batch/TriRenderBatch/index.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../../core/context/Tr2RenderContext.js";
import { CreateLodAllocations, SharedGeometryBuffer } from "../../../core/mesh/TriGeometryResAllocations.js";
import { CarbonVertexElements } from "../../../core/vertex/vertexUsage.js";
import { Tr2VertexUsageCode } from "../../../core/vertex/usageCode.js";
import { Tr2EffectStateManager } from "../../../shader/Tr2EffectStateManager.js";
import { TriGeometryRes } from "#trinity/resources/geometry";
import { EveTrailsSetSingleTrailData } from "./EveTrailsSetSingleTrailData.js";
import { IBlueAsyncResNotifyTarget } from "../../../../blue/interfaces/IBlueAsyncResNotifyTarget.js";

/** sizeof( InstanceVertex ): the booster's position and size as one float4. */
const INSTANCE_VERTEX_SIZE = 16;

/**
 * A booster set's trails: one trail mesh drawn once per booster, instanced,
 * its shape bent along each booster renderable's spline in the vertex shader.
 */
@be.define({
  name: "EveTrailsSet",
  // EveTrailsSet.h:24-28: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, INotify, IBlueAsyncResNotifyTarget, Tr2DeviceResource ],
  // EveTrailsSet_Blue.cpp:10-22, in Carbon's order.
  interfaces: [ IInitialize, INotify ],
  members: [
    [ be.ATTR, "display", be.READWRITE ],
    [ be.ATTR, "geometryResPath", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "fadeSpeed", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "effect", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "geometryResource", be.READ ],
    [ meta.ATTR, "trailData", meta.PERSISTONLY ]
  ]
})
export class EveTrailsSet extends IInitialize
{

  /**
   * m_geometryResource (TriGeometryResPtr) [READ]
   * Carbon: MAP_ATTRIBUTE (trinity/trinity/Eve/SpaceObject/Attachments/EveTrailsSet_Blue.cpp:22).
   */
  @type.object.ref("TriGeometryRes")
  geometryResource = null;

  /** m_fadeSpeed (float) [READWRITE, PERSIST] */
  @type.float32
  fadeSpeed = 1;

  /** m_effect (Tr2EffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2Effect")
  effect = null;

  /** m_geometryResPath (std::string) [READWRITE, PERSIST, NOTIFY] */


  @type.path("TriGeometryRes")
  geometryResPath = "";

  /** m_display (bool) [READWRITE] */
  @type.boolean
  display = true;

  /**
   * m_trailData (h:121): one record per booster with a trail. Carbon does not
   * map it. SOF writes the exposed records so the trail set built from values
   * can recover which boosters have trails.
   *
   * @carbon
   */
  @type.object.embed.array("EveTrailsSet::SingleTrailData")
  trailData = [];

  /**
   * m_trailVertexDecl: the trail mesh's elements plus the instance float4.
   *
   * @carbon
   */
  _trailVertexDecl = [];

  /**
   * m_trailVertexDeclElementCount: zero until the mesh has loaded.
   *
   * @carbon
   */
  _trailVertexDeclElementCount = 0;

  /**
   * m_vertexDeclHandle
   *
   * @carbon
   */
  _vertexDeclHandle = Tr2EffectStateManager.Unknown;

  /**
   * m_instanceBuffer: a shared-buffer allocation, null until built.
   *
   * @carbon
   */
  _instanceBuffer = null;

  /** Explicit destruction prevents later draw-time reacquisition. */
  _destroyed = false;

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; EveTrailsSet.h:24-28).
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
   * Carbon Initialize (cpp:38-43): load the trail mesh.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  Initialize()
  {
    this.InitializeGeometryResource();
    return true;
  }

  /**
   * Carbon InitializeGeometryResource (cpp:50-72): detach from the old mesh,
   * forget its declaration, request the new one and rebuild when it has loaded.
   *
   * @adapted Manager-owned links replace native resource notify targets.
   * @carbon
   */
  InitializeGeometryResource()
  {
    if (this.geometryResource)
    {
      this.geometryResource.RemoveNotifyTarget(this);
      this.geometryResource = null;
    }
    this.Cleanup();
    if (this._destroyed) return;
    if (this.geometryResPath) this.geometryResource = blue.resMan.GetResource(this.geometryResPath);
    // Rebuilds at once when the mesh is already prepared.
    if (this.geometryResource) this.geometryResource.AddNotifyTarget(this);
  }

  /**
   * Carbon Cleanup (cpp:78-82): the declaration elements are no longer valid.
   *
   * @implemented
   * @carbon
   */
  Cleanup()
  {
    this._trailVertexDeclElementCount = 0;
  }

  /**
   * Sets the effect that draws the trails.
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
   * Carbon SetMeshResPath (cpp:96-101): set the path and fire its notification by hand.
   *
   * @implemented
   * @carbon
   * @param {string} path The trail mesh path; empty when missing.
   */
  SetMeshResPath(path)
  {
    this.geometryResPath = String(path ?? "");
    this.OnModified("geometryResPath");
  }

  /**
   * Carbon RebuildCachedData (cpp:112-136): once the trail mesh has loaded,
   * its declaration gains the instance float4 (TEXCOORD1 on stream 1 at
   * offset 0, one step per instance) and is interned.
   *
   * @adapted the decoded mesh keeps no declaration handle, so its elements
   *   are read directly, as EveSpaceObjectDecal does.
   * @carbon
   * @param {TriGeometryRes} resource The mesh that finished loading.
   */
  RebuildCachedData(resource)
  {
    // Carbon's notify target is told only of a successful load.
    if (resource !== this.geometryResource || !resource.IsGood() || !resource.GetMeshCount()) return;

    const elements = CarbonVertexElements(resource.GetMeshVertexElements(0));
    if (!elements.length) return;

    this._trailVertexDecl = [
      ...elements,
      { usage: Tr2VertexUsageCode.TEXCOORD, usageIndex: 1, type: "FLOAT32_4", offset: 0, stream: 1, instanceStepRate: 1 }
    ];
    this._vertexDeclHandle = Tr2EffectStateManager.getVertexDeclarationHandle(this._trailVertexDecl);
    this._trailVertexDeclElementCount = this._trailVertexDecl.length;
  }

  /**
   * Carbon ReleaseCachedData (cpp:144-148).
   *
   * @implemented
   * @carbon
   * @param {TriGeometryRes} _resource Unused.
   */
  ReleaseCachedData(_resource)
  {
    this.Cleanup();
  }

  /**
   * Lets go of an expired mesh: the declaration built from it, then the reference.
   *
   * Carbon never expires a resource, so it has no such callback. resMan calls this when the link expires, and GetBatches reacquires from geometryResPath.
   *
   * @param {TriGeometryRes} resource The expired mesh.
   * @returns {void}
   */
  RemoveCachedData(resource)
  {
    this.ReleaseCachedData(resource);
    if (this.geometryResource === resource) this.geometryResource = null;
    // The link goes with the data, so a holder releases a resource in one place (Destruct and expiry alike).
    resource.RemoveNotifyTarget(this);
  }

  /**
   * Cleans the trail declaration, detaches geometry and releases device storage.
   * Carbon: ~EveTrailsSet (trinity/trinity/Eve/SpaceObject/Attachments/EveTrailsSet.cpp:31-41).
   * @adapted Manager-owned links replace Carbon's per-resource notify targets.
   * @returns {void}
   * @adapted Preserves the prior explicit Destruct fences and cached-slot clearing; graph dispatch owns base cleanup.
   */
  _Destructor()
  {
    this._destroyed = true;
    // Carbon ~EveTrailsSet (Eve/SpaceObject/Attachments/EveTrailsSet.cpp:31-41): RemoveNotifyTarget on the geometry.
    if (this.geometryResource) this.RemoveCachedData(this.geometryResource);
    else this.Cleanup();
    this.ReleaseResources(TriStorageFlags.TRISTORAGE_ALL);
  }

  /**
   * Carbon OnModified (cpp:175-183): a new mesh path reloads.
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {*} propertyName The changed member, matched by name with IsMatch.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "geometryResPath")) this.InitializeGeometryResource();
    return true;
  }

  /**
   * Carbon Update (cpp:169-171): nothing; the motion lives on the booster renderables' splines.
   *
   * @implemented
   * @carbon
   * @param {number} _time Unused.
   */
  Update(_time)
  {
  }

  /**
   * Carbon Clear (cpp:177-184): drop the trails and the device half.
   *
   * @implemented
   * @carbon
   */
  Clear()
  {
    this.trailData.length = 0;
    this.ReleaseResources(TriStorageFlags.TRISTORAGE_ALL);
  }

  /**
   * Carbon Add (cpp:198-206): one trail at a booster's transform, with its size.
   *
   * @implemented
   * @carbon
   * @param {mat4} localMatrix The booster's transform; sixteen values.
   * @param {number} size The trail size; 0 when not a number.
   */
  Add(localMatrix, size)
  {
    if (!localMatrix || localMatrix.length !== 16)
    {
      throw new TypeError("EveTrailsSet transforms must contain 16 values");
    }
    const data = new EveTrailsSetSingleTrailData();
    mat4.copy(data.transform, localMatrix);
    data.size = Number(size) || 0;
    this.trailData.push(data);
  }

  /**
   * Carbon ReleaseResources (EveTrailsSet.cpp:231-235).
   *
   * @adapted Frees through the allocation's parent because shared buffers are per render context.
   * @carbon
   * @param {number} _storage The storage to release; unused.
   */
  ReleaseResources(_storage)
  {
    if (this._instanceBuffer && this._instanceBuffer.IsValid()) this._instanceBuffer._parent.Free(this._instanceBuffer);
    this._instanceBuffer = null;
    this._vertexDeclHandle = Tr2EffectStateManager.Unknown;
  }

  /**
   * Carbon OnPrepareResources (cpp:224-242): the declaration once the mesh is in, then the instances.
   *
   * Carbon's constructor registers with the device and prepares (cpp:13-20). Here
   * the set has no constructor: it registers and prepares on its first use (IsGood
   * at its use site), so a build that fails or is never drawn holds no device
   * objects.
   *
   * @implemented
   * @carbon
   * @returns {boolean} False when the vertex declaration cannot be made; otherwise true.
   */
  _OnPrepareResources()
  {
    if (this._trailVertexDeclElementCount && this._vertexDeclHandle === Tr2EffectStateManager.Unknown)
    {
      this._vertexDeclHandle = Tr2EffectStateManager.getVertexDeclarationHandle(this._trailVertexDecl);
      if (this._vertexDeclHandle === Tr2EffectStateManager.Unknown) return false;
    }
    this.InitializeInstanceBuffer();
    return true;
  }

  /**
   * Carbon InitializeInstanceBuffer (cpp:249-272): each trail's position
   * (_41, _42, _43 of its transform) and size as one float4.
   *
   * @implemented
   * @carbon
   */
  InitializeInstanceBuffer()
  {
    this._instanceBuffer = null;
    if (!this.trailData.length) return;

    const vertices = new Float32Array(this.trailData.length * 4);
    this.trailData.forEach((trail, i) =>
    {
      vertices.set([ trail.transform[12], trail.transform[13], trail.transform[14], trail.size ], i * 4);
    });

    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
    this._instanceBuffer = SharedGeometryBuffer(renderContext).Allocate(INSTANCE_VERTEX_SIZE, this.trailData.length, vertices, renderContext);
  }

  /**
   * Carbon GetBatches (cpp:280-331): the trail mesh's first LOD, instanced once
   * per booster, with the booster renderable's per-object data.
   *
   * @adapted a decoded mesh makes its LOD allocations on first draw, as
   *   Tr2MeshBase.CreateGeometryBatch does, where Carbon's are made when the
   *   resource prepares; and its LOD primitive count is the sum over its areas,
   *   which is what Carbon's m_primitiveCount holds.
   * @param {object} accumulator The batches.
   * @param {object} perObjectData The booster renderable's per-object data.
   * @carbon
   */
  GetBatches(accumulator, perObjectData)
  {
    if (this._destroyed || !this.display) return;
    if (!this.geometryResource && this.geometryResPath) this.InitializeGeometryResource();
    // Ask every dependency before combining, so none is left unrenewed while
    // another loads. Geometry changes arrive through manager callbacks.
    let good = true;
    if (!this.geometryResource || !this.geometryResource.IsGood(this)) good = false;
    if (!this.effect || !this.effect.IsGood()) good = false;
    // Registers with trinity on first use and renews it (Tr2DeviceResource.IsGood). Asked with the others, before the instance buffer preparing builds.
    if (!this.IsGood()) good = false;
    if (!good) return;
    if (!this._instanceBuffer) return;
    if (this._vertexDeclHandle === Tr2EffectStateManager.Unknown) return;
    if (!this.geometryResource.GetMeshCount()) return;

    const lod = this.geometryResource.GetMeshLod__LodIndex(0, 0);
    if (!lod) return;
    if (!lod.allocationsValid && !CreateLodAllocations(this.geometryResource, 0, lod, Tr2RenderContext_GetMainThreadRenderContext())) return;

    const vertices = lod.vertexAllocation;
    const instances = this._instanceBuffer;
    const batch = new Tr2RenderBatch();
    batch.SetMaterial(this.effect);
    batch.SetPerObjectData(perObjectData);
    batch.SetGeometry__AllocationSecondStream(this._vertexDeclHandle, vertices, instances, lod.indexAllocation);
    batch.SetDrawIndexedInstanced(
      TriGeometryRes.getPrimitiveCount(lod, 0, lod.areas.length) * 3,
      this.trailData.length,
      lod.indexAllocation.GetStartIndex(),
      vertices.GetOffset() / vertices.GetStride(),
      instances.GetOffset() / instances.GetStride());
    accumulator.Commit(batch);
  }

  /**
   * The authored rate at which a trail fades out behind its booster.
   *
   * @implemented
   * @carbon
   * @returns {number} The fade speed.
   */
  GetFadeSpeed()
  {
    return this.fadeSpeed;
  }

  /**
   * The trail placements as copies, for diagnostics.
   *
   * @returns {Array<object>} One { transform, size } record per trail.
   */
  GetTrailData()
  {
    return this.trailData.map(trail => ({ transform: mat4.clone(trail.transform), size: trail.size }));
  }

  /**
   * Carbon EveTrailsSet::SingleTrailData (private, EveTrailsSet.h:88-94).
   *
   * @carbon
   */
  static SingleTrailData = EveTrailsSetSingleTrailData;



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
}
