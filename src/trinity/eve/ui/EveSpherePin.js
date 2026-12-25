import { exposure as be } from "#be";
import { Tr2DeviceResource } from "../../core/device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../../core/device/deviceResourceState.js";
import { ITr2Pickable } from "../../core/ITr2Pickable.js";
// Source: trinity/trinity/Eve/UI/EveSpherePin.h
// Source: trinity/trinity/Eve/UI/EveSpherePin.cpp
// Hand-maintained after promotion from generated schema intake.
import { meta, type } from "#schema";
import { IEveSpaceObject2 } from "../IEveSpaceObject2.js";
import { IEveTransform } from "../IEveTransform.js";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { ITr2Renderable } from "../../core/ITr2Renderable.js";
import { blue, IInitialize, INotify, IsMatch, BlueList } from "#blue";
import { CcpTime } from "../../../blue/CcpTime.js";
import { Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";
import { TriBatchType } from "#consts/graphics";
import { Tr2Lod } from "../EveLODHelper.js";
import { Tr2PickType, TR2_PICK_TYPE_DEFAULT } from "#consts/graphics/tr2PickType";
import { Tr2Effect } from "../../shader/Tr2Effect.js";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../core/context/Tr2RenderContext.js";
import { Tr2RenderBatch } from "../../core/batch/TriRenderBatch/index.js";
import { CreateLodAllocations } from "../../core/mesh/TriGeometryResAllocations.js";
import { Tr2BufferAL } from "../../../trinityal/Tr2BufferAL/Tr2BufferAL.js";
import { Tr2BufferDescriptionAL } from "../../../trinityal/Tr2BufferAL/Tr2BufferDescriptionAL.js";
import { Failed } from "../../../trinityal/ALResult.js";
import { EveSpherePinIndexTree } from "./EveSpherePinIndexTree/index.js";
import { TriCurveSet } from "../../curves/TriCurveSet.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";

// Native s_treeMap shares one index per source resource. Weak keys replace
// its process-lifetime owning map so retired resources can be collected.
const treeMap = new WeakMap();

/** A UI sphere pin: authored SRT placement plus the pin constant record. */
@be.define({
  name: "EveSpherePin",
  // EveSpherePin.h:49-56: the C++ base list, in Carbon's order, less IBlueAsyncResNotifyTarget (h:54).
  // IBlueAsyncResNotifyTarget is ported (blue/interfaces), but this class does not implement its RemoveCachedData (ours, IBlueAsyncResNotifyTarget.js):
  // listing it would install the interface's abstract thrower and make a cast to it succeed.
  inherit: [ IInitialize, ITr2Renderable, IEveTransform, IEveSpaceObject2, Tr2DeviceResource, ITr2Pickable, INotify ],
  // EveSpherePin_Blue.cpp:10-46, in Carbon's order.
  interfaces: [ IInitialize, ITr2Renderable, IEveTransform, IEveSpaceObject2, ITr2Pickable, INotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "pinEffect", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "pickEffect", be.READ ],
    [ be.ATTR, "curveSets", be.READ | be.PERSIST ],
    [ be.ATTR, "geometryResPath", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "pinEffectResPath", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "sortValueMultiplier", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "translation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "enablePicking", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "uvAtlasScaleOffset", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "centerNormal", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "pinRadius", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "pinMaxRadius", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "pinRotation", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "pinColor", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "color", be.READWRITE | be.NOTIFY | be.PERSIST, "pinColor" ],
    [ be.ATTR, "pinAlphaThreshold", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "primitiveCount", be.READ ]
  ]
})
export class EveSpherePin extends IInitialize
{

  /** m_primitiveCount (int) [READ] */
  @type.int32
  primitiveCount = 0;

  /** m_translation (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  translation = vec3.create();

  /** m_rotation (Quaternion) [READWRITE, PERSIST] */
  @type.quat
  rotation = quat.create();

  /** m_scaling (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  scaling = vec3.fromValues(1, 1, 1);

  /** m_display (bool) [READWRITE, PERSIST] */
  @type.boolean
  display = true;

  /** m_enablePicking (bool) [READWRITE, PERSIST] */
  @type.boolean
  enablePicking = true;

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_pinColor (Color) [READWRITE, NOTIFY, PERSIST]; "color" is its second name (EveSpherePin_Blue.cpp:42-43). */
  @type.color
  pinColor = vec4.fromValues(1, 1, 1, 1);

  /** m_curveSets (PTriCurveSetVector) [READ, PERSIST] */
  @type.list("TriCurveSet")
  curveSets = new BlueList();

  /** m_sortValueMultiplier (float) [READWRITE, PERSIST] */
  @type.float32
  sortValueMultiplier = 1;

  /** m_centerNormal (Vector3) [READWRITE, NOTIFY, PERSIST] */


  @type.vec3
  centerNormal = vec3.fromValues(0, 0, 1);

  /** m_pinMaxRadius (float) [READWRITE, NOTIFY, PERSIST] */


  @type.float32
  pinMaxRadius = 0.2;

  /** m_pinRadius (float) [READWRITE, NOTIFY, PERSIST] */


  @type.float32
  pinRadius = 0.2;

  /** m_pinEffectResPath (std::string) [READWRITE, NOTIFY, PERSIST] */


  @type.path("Tr2EffectRes")
  pinEffectResPath = "";

  /** m_geomResPath (std::string) [READWRITE, NOTIFY, PERSIST] */


  @type.path("TriGeometryRes")
  geometryResPath = "";

  /** m_pinRotation (float) [READWRITE, NOTIFY, PERSIST] */


  @type.float32
  pinRotation = 0;

  /** m_pinAlphaThreshold (float) [READWRITE, NOTIFY, PERSIST] */


  @type.float32
  pinAlphaThreshold = 0;

  /** m_uvAtlasScaleOffset (Vector4) [READWRITE, NOTIFY, PERSIST] */


  @type.vec4
  uvAtlasScaleOffset = vec4.fromValues(1, 1, 0, 0);

  /** m_pinEffect (Tr2EffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2Effect")
  pinEffect = null;

  /** m_pickEffect (Tr2EffectPtr) [READ] */
  @type.object.ref("Tr2Effect")
  @meta.ui({
    skipValidation: true
  })
  pickEffect = null;

  /** m_worldTransform (EveSpherePin.cpp:46; ctor identity) - runtime state
   *
   * @carbon
   * stamped by UpdateViewDependentData; not persisted. */
  worldTransform = mat4.create();

  /**
   * Native local sphere: centerNormal and pinRadius, independent of geometry.
   *
   * @carbon
   */
  boundingSphere = vec4.create();

  /** @carbon */
  _geometryResource = null;
  /** @carbon */
  _tree = null;
  /** @carbon */
  _rebuildIndices = 0;
  /** @carbon */
  _indexBuffer = new Tr2BufferAL();
  /** Ours: the index build's result, reused: its primitive count and indices. */
  _indexResult = { primitives: 0, indices: [] };

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; EveSpherePin.h:49-56).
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
   * Carbon's constructor: creates its effects and bounds, and prepares.
   *
   * Carbon prepares here (its constructor); here nothing prepares during a build: the
   * first use (IsGood) does, so a build that fails or is never drawn holds no
   * device objects.
   *
   * @adapted Carbon registers with the device here, as the Tr2DeviceResource
   *   base constructor does (Tr2DeviceResource.cpp:10-13). Here it registers on
   *   use (IsGood at its use site), so one built and never drawn is never listed
   *   and one left unused is released.
   */
  constructor()
  {
    super();
    this.pinEffect = new Tr2Effect();
    this.pickEffect = new Tr2Effect();
    this.pickEffect.SetEffectPathName("res:/Graphics/Effect/Managed/Space/UI/SpherePinPicking.fx");
    this.BuildBoundingSphere();
  }

  /**
   * Carbon: ~EveSpherePin (trinity/trinity/Eve/UI/EveSpherePin.cpp:61-70): removes the geometry notify target,
   * calls ReleaseResources( TRISTORAGE_ALL ), then drops both effects. C++ then destroys the members, last
   * declared first (EveSpherePin.h:163-182): m_indexBuffer, a Tr2BufferAL held by value, frees its buffer, and
   * m_curveSets, a BlueList, clears its notify.
   * The effects are released here, never destructed, so a pin effect another pin shares stays usable; one
   * nobody else holds is freed by disuse (resMan link expiry). Nothing attaches a notify to `curveSets`, so there
   * is none to clear, and its items stay, as a Tr2Controller list's do.
   *
   * @adapted no notify target to remove (InitializeGeometryResource polls), so the geometry and its index tree are
   *   dropped; ReleaseResources already destroys m_indexBuffer, so the member's own destruction is not repeated.
   * @returns {void}
   */
  _Destructor()
  {
    this._geometryResource = null;
    this._tree = null;
    this.ReleaseResources();
    this.pinEffect = null;
    this.pickEffect = null;
  }

  /**
   * Native initialization requests geometry and refreshes bounds, not the draw effect path.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  Initialize()
  {
    this.InitializeGeometryResource();
    this.BuildBoundingSphere();
    return true;
  }

  /**
   * Applies native notification branches in order. JS coalesces changed names
   * into one call, so independent branches handle every field in that call.
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {string} name The changed member's name.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(name)
  {
    if (IsMatch(name, "geometryResPath")) this.InitializeGeometryResource();
    if (IsMatch(name, "pinEffectResPath")) this.pinEffect.SetEffectPathName(this.pinEffectResPath);
    if (IsMatch(name, "centerNormal") || IsMatch(name, "pinRadius")
      || IsMatch(name, "pinMaxRadius") || IsMatch(name, "pinRotation")
      || IsMatch(name, "pinColor")
      || IsMatch(name, "pinAlphaThreshold") || IsMatch(name, "uvAtlasScaleOffset"))
    {
      this.BuildBoundingSphere();
      if (IsMatch(name, "centerNormal") || IsMatch(name, "pinMaxRadius")) this._rebuildIndices = 1;
    }
    return true;
  }

  /**
   * Requests the decoded geometry resource. Native notification callbacks are
   * both empty; JS polls its readiness without installing inert subscriptions.
   *
   * @adapted
   * @carbon
   */
  InitializeGeometryResource()
  {
    this._tree = null;
    this._geometryResource = this.geometryResPath
      ? blue.resMan.GetResource(this.geometryResPath)
      : null;
  }

  /**
   * Releases selected indices; preparation marks the retained tree for regeneration.
   * Carbon: trinity/Eve/UI/EveSpherePin.cpp:109-153.
   *
   * @adapted idle release destroys indices retained by Carbon, freeing strongly
   *   registered AL storage without deterministic member destruction.
   * @carbon
   * @param {number} _storage The TriStorageFlags; unused.
   */
  ReleaseResources(_storage)
  {
    this._indexBuffer.Destroy();
  }

  /**
   * Requests index regeneration when initialized geometry outlives its AL buffer.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  _OnPrepareResources()
  {
    if (this._tree && this._tree.IsInitialized() && !this._indexBuffer.IsValid()) this._rebuildIndices = 1;
    return true;
  }

  /**
   * The native resource completion callback is empty.
   *
   * @implemented
   * @carbon
   * @param {*} _resource The resource that finished; unused.
   */
  RebuildCachedData(_resource)
  {
  }

  /**
   * The native resource release callback is empty.
   *
   * @implemented
   * @carbon
   * @param {*} _resource The resource being released; unused.
   */
  ReleaseCachedData(_resource)
  {
  }

  /**
   * Builds selected uint16 triangles. A reusable result replaces native out
   * references, and AL Create takes the existing JS description overload.
   * Empty selections destroy the old buffer but retain the native rebuild flag.
   *
   * @adapted JavaScript has no reference parameters: a reused result record carries the primitive count and indices;
   *   the AL description replaces the stride/count overload; the old buffer is destroyed where Carbon assigns an empty
   *   Tr2BufferAL; the indices are copied into a Uint16Array for the upload.
   * @carbon
   */
  CreateIndexBuffer()
  {
    const output = this._indexResult;
    if (!this._tree.GetIndices(this.centerNormal, this.pinMaxRadius, output)) return;
    this.primitiveCount = output.primitives;
    this._indexBuffer.Destroy();
    if (this.primitiveCount <= 0) return;
    // alloc: AL upload storage, created only when the native subset is dirty.
    const indices = new Uint16Array(output.indices.slice(0, this.primitiveCount * 3)); // alloc: retained until AL copies the upload
    const bytes = new Uint8Array(indices.buffer); // alloc: byte view of that upload
    const result = this._indexBuffer.Create(Tr2BufferDescriptionAL.create__Stride(
      2, this.primitiveCount * 3, Tr2GpuUsage.INDEX_BUFFER, Tr2CpuUsage.NONE
    ), bytes, Tr2RenderContext_GetMainThreadRenderContext());
    if (Failed(result)) return;
    this._rebuildIndices = 0;
  }

  /**
   * Shares and builds the native spherical index, then publishes a dirty subset.
   * JS geometry already retains decoded CPU channels, so the same resource
   * replaces Carbon's separate "raw" TriGrannyRes request.
   *
   * @adapted Ours: the geometry resource keeps its decoded CPU channels, so the pin's own geometry resource, or without
   *   one the resource at the path, stands in for Carbon's separate "raw" TriGrannyRes.
   * @carbon
   * @param {EveUpdateContext} _updateContext The update context; unused.
   */
  UpdateSyncronous(_updateContext)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSpherePin::UpdateSyncronous");
    if (!this._tree && this.geometryResPath)
    {
      const geometry = this._geometryResource
        ?? blue.resMan.GetResource(this.geometryResPath);
      if (geometry)
      {
        let tree = treeMap.get(geometry);
        if (!tree) treeMap.set(geometry, tree = new EveSpherePinIndexTree(geometry));
        this._tree = tree;
      }
      this._rebuildIndices = 1;
    }
    if (this._tree && this._rebuildIndices)
    {
      if (this._tree.IsInitialized() || this._tree.Initialize()) this.CreateIndexBuffer();
    }
    TelemetryZone.end(zone);
  }

  /**
   * Advances curves using native TimeAsDouble conversion from 100 ns ticks.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Supplies the time, in Blue ticks, converted to seconds for the curve sets.
   */
  UpdateAsyncronous(updateContext)
  {
    for (let i = 0; i < this.curveSets.length; i++)
    {
      const curveSet = this.curveSets[i];
      curveSet.Update(CcpTime.timeAsDouble(updateContext.GetTime()));
    }
  }

  /**
   * Native update orders synchronous geometry publication before curve updates.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Passed to both update phases.
   */
  Update__UpdateContext(updateContext)
  {
    this.UpdateSyncronous(updateContext);
    this.UpdateAsyncronous(updateContext);
  }

  /**
   * Carbon's Update( const EveUpdateContext& ) under its bare name.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Passed on to Update__UpdateContext.
   * @returns {void} Nothing; Update__UpdateContext returns no value.
   */
  Update(updateContext)
  {
    return this.Update__UpdateContext(updateContext);
  }

  /**
   * Native visibility updates placement but performs no frustum cull.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Supplies the frustum.
   * @param {mat4} parentTransform The parent transform the pin is placed under.
   */
  UpdateVisibility(updateContext, parentTransform)
  {
    if (!this.display) return;
    this.UpdateViewDependentData(updateContext.GetFrustum(), parentTransform);
  }

  /**
   * Carbon's GetRenderables( renderables ): forwards with no impostor manager.
   *
   * @implemented
   * @carbon
   * @param {Array} renderables Receives this pin when it is displayed.
   * @returns {void} Nothing; GetRenderables__Impostors returns no value.
   */
  GetRenderables(renderables)
  {
    return this.GetRenderables__Impostors(renderables, null);
  }

  /**
   * Native collection checks display only; the optional impostor manager is unused.
   *
   * @implemented
   * @carbon
   * @param {Array} renderables Receives this pin when it is displayed.
   * @param {*} _impostors The impostor manager; unused.
   */
  GetRenderables__Impostors(renderables, _impostors)
  {
    if (this.display) renderables.push(this);
  }

  /**
   * Native query returns the local sphere, without applying the world matrix.
   *
   * @implemented
   * @carbon
   * @param {vec4} out Receives the local bounding sphere.
   * @param {number} [_query=0] The bounding-sphere query; unused.
   * @returns {boolean} Always true.
   */
  GetBoundingSphere(out, _query = 0)
  {
    vec4.copy(out, this.boundingSphere);
    return true;
  }

  /**
   * Native bounds are the center normal and authored pin radius.
   *
   * @implemented
   * @carbon
   */
  BuildBoundingSphere()
  {
    vec4.set(this.boundingSphere, this.centerNormal[0], this.centerNormal[1], this.centerNormal[2], this.pinRadius);
  }

  /**
   * Native sphere pins always use high LOD.
   *
   * @implemented
   * @carbon
   * @returns {number} Always TR2_LOD_HIGH.
   */
  GetLODLevel()
  {
    return Tr2Lod.TR2_LOD_HIGH;
  }

  /**
   * Native model-center update is empty.
   *
   * @implemented
   * @carbon
   * @param {vec3} _position The position; left untouched.
   * @param {number} _time The time; unused.
   */
  UpdateModelCenterWorldPosition(_position, _time)
  {
  }

  /**
   * Native model-center query leaves its output untouched.
   *
   * @implemented
   * @carbon
   * @param {vec3} _position The output position; left untouched.
   */
  GetModelCenterWorldPosition(_position)
  {
  }

  /**
   * Native pins do not provide a local bounding box.
   *
   * @implemented
   * @carbon
   * @param {vec3} _min The output minimum corner; left untouched.
   * @param {vec3} _max The output maximum corner; left untouched.
   * @returns {boolean} Always false.
   */
  GetLocalBoundingBox(_min, _max)
  {
    return false;
  }

  /**
   * Native IEveTransform query deliberately returns identity.
   *
   * @implemented
   * @carbon
   * @param {mat4} out Receives the identity matrix.
   */
  GetLocalToWorldTransform(out)
  {
    mat4.identity(out);
  }


  /**
   * Carbon EveSpherePin::HasTransparentBatches is always true.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  HasTransparentBatches()
  {
    return true;
  }

  /**
   * Distance from the renderer's view, without per-frame vector allocation.
   *
   * @implemented
   * @carbon
   * @returns {number} The distance from the view position to the world-space sphere centre, times sortValueMultiplier.
   */
  GetSortValue()
  {
    const vec3_0 = EveSpherePin.scratch.vec3_0;
    vec3.transformMat4(vec3_0, this.boundingSphere, this.worldTransform);
    return vec3.distance(Tr2Renderer.GetViewPosition(), vec3_0) * this.sortValueMultiplier;
  }

  /**
   * Routes transparent and picking passes through the corresponding native effect.
   *
   * @implemented
   * @carbon
   * @param {ITriRenderBatchAccumulator} accumulator Receives the batch.
   * @param {number} batchType The TriBatchType being drawn; the transparent and picking passes draw.
   * @param {Tr2PerObjectData} perObjectData The per-object data set on the batch.
   * @param {number} _reason The render reason; unused.
   */
  GetBatches(accumulator, batchType, perObjectData, _reason)
  {
    if (batchType === TriBatchType.TRIBATCHTYPE_TRANSPARENT && this.pinEffect)
    {
      this.GetBatchWithEffect(accumulator, perObjectData, this.pinEffect);
    }
    else if (batchType === TriBatchType.TRIBATCHTYPE_PICKING && this.pickEffect && this.enablePicking)
    {
      this.GetBatchWithEffect(accumulator, perObjectData, this.pickEffect);
    }
  }

  /**
   * Binds selected pin indices beside shared mesh-zero / LOD-zero vertices.
   * JS realizes geometry lazily here because its resource layer cannot use AL.
   *
   * @adapted Ours: the resource layer cannot reach the AL, so the LOD's GPU allocations are created here on first draw
   *   where Carbon tests m_allocationsValid; also asks the effect's IsGood and its own before drawing, which Carbon
   *   does not.
   * @carbon
   * @param {ITriRenderBatchAccumulator} accumulator Receives the batch.
   * @param {Tr2PerObjectData} perObjectData The per-object data set on the batch.
   * @param {Tr2Effect} effect The material of the batch.
   */
  GetBatchWithEffect(accumulator, perObjectData, effect)
  {
    const geometry = this._geometryResource;
    // Ask everything before drawing, so nothing is left unrenewed while another loads.
    let good = true;
    if (!geometry || !geometry.IsGood()) good = false;
    if (!effect.IsGood()) good = false;
    // Registers with trinity on first use and renews it (Tr2DeviceResource.IsGood). Before the index buffer check: preparing builds it.
    if (!this.IsGood()) good = false;
    if (!good || geometry.GetMeshCount() < 1) return;
    const lod = geometry.GetMeshLod__LodIndex(0, 0);
    if (!lod || !this._indexBuffer.IsValid()) return;
    const context = Tr2RenderContext_GetMainThreadRenderContext();
    if (!CreateLodAllocations(geometry, 0, lod, context)) return;
    const vertices = lod.vertexAllocation;
    const batch = new Tr2RenderBatch();
    batch.SetMaterial(effect);
    batch.SetPerObjectData(perObjectData);
    batch.SetGeometry(geometry.GetMeshData(0).vertexDeclarationHandle,
      vertices.GetBuffer(), vertices.GetStride(), this._indexBuffer, this._indexBuffer.GetDesc().stride);
    batch.SetDrawIndexedInstanced(this.primitiveCount * 3, 1, 0, vertices.GetOffset() / vertices.GetStride(), 0);
    accumulator.Commit(batch);
  }

  /**
   * Native picking-mask routing, including transparent and additive requests.
   *
   * @implemented
   * @carbon
   * @param {ITriRenderBatchAccumulator} accumulator Receives the batches.
   * @param {number} [pickTypes=TR2_PICK_TYPE_DEFAULT] The Tr2PickTypes bits that select the passes.
   * @param {Tr2PerObjectData|null} [perObjectData=null] The per-object data set on the batches.
   */
  GetPickingBatches(accumulator, pickTypes = TR2_PICK_TYPE_DEFAULT, perObjectData = null)
  {
    if (pickTypes & Tr2PickType.PICK_TYPE_PICKING) this.GetBatches(accumulator, TriBatchType.TRIBATCHTYPE_PICKING, perObjectData);
    if (pickTypes & Tr2PickType.PICK_TYPE_OPAQUE) this.GetBatches(accumulator, TriBatchType.TRIBATCHTYPE_OPAQUE, perObjectData);
    if (pickTypes & Tr2PickType.PICK_TYPE_TRANSPARENT)
    {
      this.GetBatches(accumulator, TriBatchType.TRIBATCHTYPE_TRANSPARENT, perObjectData);
      this.GetBatches(accumulator, TriBatchType.TRIBATCHTYPE_ADDITIVE, perObjectData);
    }
  }


  /**
   * Carbon EveSpherePin::GetID uses the pin itself as its picking identity.
   *
   * @implemented
   * @carbon
   * @returns {EveSpherePin} This pin.
   */
  GetID()
  {
    return this;
  }

  /**
   * Carbon EveSpherePin::UpdateViewDependentData (cpp:243-251):
   * m_worldTransform = TransformationMatrix(scaling, rotation, translation) *
   * parentTransform. Carbon (row-vector): local * parent - local first, so
   * gl multiply(world, parent, local); Carbon (s, r, t) is gl
   * fromRotationTranslationScale (r, t, s). The frustum argument is unused
   * in Carbon's body and kept for signature parity.
   *
   * @implemented
   * @carbon
   * @param {TriFrustum} _frustum The frustum; unused.
   * @param {mat4} parentTransform The parent transform composed after the pin's own transform.
   */
  UpdateViewDependentData(_frustum, parentTransform)
  {
    const mat4_0 = EveSpherePin.scratch.mat4_0;
    mat4.fromRotationTranslationScale(mat4_0, this.rotation, this.translation, this.scaling);

    mat4.multiply(this.worldTransform, parentTransform, mat4_0);
  }

  /**
   * Carbon EveSpherePin::GetPerObjectData (cpp:336-357). One transient
   * payload; SetAndTranspose performs Carbon's `Transpose(m_worldTransform)`.
   * The struct registers with stages ["vs", "ps"]: the SAME bytes are bound
   * to both per-object slots (cpp:415-425).
   *
   * @implemented
   * @carbon
   * @param {ITriRenderBatchAccumulator} accumulator Allocates the per-object data.
   * @returns {Tr2PerObjectData|null} The filled record, or null when allocation fails.
   */
  GetPerObjectData(accumulator)
  {
    const data = accumulator.Alloc("EveSpherePinPerObjectData");
    if (!data) return null;

    data.SetAndTranspose("worldMatrix", this.worldTransform);
    data.Set("pinPosition", [
      this.centerNormal[0],
      this.centerNormal[1],
      this.centerNormal[2],
      this.pinRadius
    ]);
    data.Set("pinRotation", [this.pinRotation, 0, 0, 0]);
    data.Set("pinColor", this.pinColor);
    data.Set("pinThreshold", [this.pinAlphaThreshold, 0, 0, 0]);
    data.Set("pinRadiusPrecalc", [
      Math.sin(this.pinRadius),
      Math.cos(this.pinRadius),
      Math.sin(this.pinRotation),
      Math.cos(this.pinRotation)
    ]);
    data.Set("pinUV", this.uvAtlasScaleOffset);

    return data;
  }

  static scratch = { vec3_0: vec3.create(), mat4_0: mat4.create() };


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
   * Writes the object's world velocity; a static object writes zero.
   *
   * @implemented
   * @param {Float32Array} velocity Receives the velocity.
   * @carbon
   * @returns {void}
   * @delegates IEveSpaceObject2#GetWorldVelocity
   */
  GetWorldVelocity(velocity)
  {
    return IEveSpaceObject2.prototype.GetWorldVelocity.call(this, velocity);
  }

  /**
   * Registers this object and its attachments with the quad renderer.
   *
   * @param {object} _quadRenderer The scene's quad renderer.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#RegisterWithQuadRenderer
   */
  RegisterWithQuadRenderer(_quadRenderer)
  {
    return IEveSpaceObject2.prototype.RegisterWithQuadRenderer.call(this, _quadRenderer);
  }

  /**
   * Adds this object's quads for the frame; Carbon calls this in parallel.
   *
   * @param {object} _frustum The frame's frustum.
   * @param {object} _quadRenderer The scene's quad renderer.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#AddQuadsToQuadRenderer
   */
  AddQuadsToQuadRenderer(_frustum, _quadRenderer)
  {
    return IEveSpaceObject2.prototype.AddQuadsToQuadRenderer.call(this, _frustum, _quadRenderer);
  }

  /**
   * Fills the per-object VS and PS constant structs.
   *
   * @param {object} _vsData Receives EveSpaceObjectVSData.
   * @param {object} _psData Receives EveSpaceObjectPSData.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#GetPerObjectStructs
   */
  GetPerObjectStructs(_vsData, _psData)
  {
    return IEveSpaceObject2.prototype.GetPerObjectStructs.call(this, _vsData, _psData);
  }

  /**
   * Whether picking may hit this object.
   *
   * @implemented
   * @returns {boolean} True unless the object opts out.
   * @carbon
   * @delegates IEveSpaceObject2#IsPickable
   */
  IsPickable()
  {
    return IEveSpaceObject2.prototype.IsPickable.call(this);
  }

  /**
   * Whether this object occludes audio.
   *
   * @implemented
   * @returns {boolean} False unless the object opts in.
   * @carbon
   * @delegates IEveSpaceObject2#IsAudioOccluder
   */
  IsAudioOccluder()
  {
    return IEveSpaceObject2.prototype.IsAudioOccluder.call(this);
  }

  /**
   * Sets one named variable on the object's procedural containers.
   *
   * @param {string} _name The variable's name.
   * @param {number} _value Its new value.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#SetProceduralContainerVariable
   */
  SetProceduralContainerVariable(_name, _value)
  {
    return IEveSpaceObject2.prototype.SetProceduralContainerVariable.call(this, _name, _value);
  }

  /**
   * Fills the ParentData record passed down to children.
   *
   * @param {object} _parentData Receives the record.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#GetParentData
   */
  GetParentData(_parentData)
  {
    return IEveSpaceObject2.prototype.GetParentData.call(this, _parentData);
  }

  /**
   * Invalidates merged locator state after a structural change.
   *
   * @param {number} _reason A LocatorInvalidationReason.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#InvalidateMergedLocators
   */
  InvalidateMergedLocators(_reason)
  {
    return IEveSpaceObject2.prototype.InvalidateMergedLocators.call(this, _reason);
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
}

// EveSpherePin_Blue.cpp: native mapped contracts; picking uses the existing
// batch-mask API because this port has no ITr2Pickable contract class yet.
