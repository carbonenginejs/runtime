import { exposure as be } from "#be";
import { Tr2DeviceResource } from "../../core/device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../../core/device/deviceResourceState.js";
import { ITr2Pickable } from "../../core/ITr2Pickable.js";
// Source: trinity/trinity/Eve/UI/EveSpherePin.h
// Source: trinity/trinity/Eve/UI/EveSpherePin.cpp
// Hand-maintained after promotion from generated schema intake.
import { type } from "#schema";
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
export class EveSpherePin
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
  curveSets = new BlueList(TriCurveSet, { className: "TriCurveSet" });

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
  _indexResult = { primitives: 0, indices: [] };

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; EveSpherePin.h:49-56).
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
   * Carbon's constructor: creates its effects and bounds, and prepares.
   *
   * Carbon prepares here (its constructor); here nothing prepares during a build: the
   * first use (IsGood) does, so a build that fails or is never drawn holds no
   * device objects (docs internal/decisions/device-resource-registration.md, Revised lifecycle § 2).
   *
   * @adapted Carbon registers with the device here, as the Tr2DeviceResource
   *   base constructor does (Tr2DeviceResource.cpp:10-13). Here it registers on
   *   use (IsGood at its use site), so one built and never drawn is never listed
   *   and one left unused is released (docs internal/decisions/device-resource-registration.md).
   */
  constructor()
  {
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
   * @implemented
   * @carbon
   */

  OnModified(name)
  {
    if (IsMatch(name, "geometryResPath")) this.InitializeGeometryResource();
    if (IsMatch(name, "pinEffectResPath")) this.pinEffect.SetEffectPathName(this.pinEffectResPath);
    if (IsMatch(name, "centerNormal") || IsMatch(name, "pinRadius")
      || IsMatch(name, "pinMaxRadius") || IsMatch(name, "pinRotation")
      || IsMatch(name, "pinColor") || IsMatch(name, "color")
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
   */

  _OnPrepareResources()
  {
    if (this._tree && this._tree.IsInitialized() && !this._indexBuffer.IsValid()) this._rebuildIndices = 1;
    return true;
  }

  /**
   * The native resource completion callback is empty.
   *
   * @adapted
   * @carbon
   */

  RebuildCachedData(_resource)
  {
  }

  /**
   * The native resource release callback is empty.
   *
   * @adapted
   * @carbon
   */

  ReleaseCachedData(_resource)
  {
  }

  /**
   * Builds selected uint16 triangles. A reusable result replaces native out
   * references, and AL Create takes the existing JS description overload.
   * Empty selections destroy the old buffer but retain the native rebuild flag.
   *
   * @adapted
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
   * @adapted
   * @carbon
   */

  UpdateSyncronous(_updateContext)
  {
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
  }

  /**
   * Advances curves using native TimeAsDouble conversion from 100 ns ticks.
   *
   * @implemented
   * @carbon
   */

  UpdateAsyncronous(updateContext)
  {
    for (const curveSet of this.curveSets) curveSet.Update(CcpTime.timeAsDouble(updateContext.GetTime()));
  }

  /**
   * Native update orders synchronous geometry publication before curve updates.
   *
   * @implemented
   * @carbon
   */

  Update__UpdateContext(updateContext)
  {
    this.UpdateSyncronous(updateContext);
    this.UpdateAsyncronous(updateContext);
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
   * Native visibility updates placement but performs no frustum cull.
   *
   * @implemented
   * @carbon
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
   */

  GetLODLevel()
  {
    return Tr2Lod.TR2_LOD_HIGH;
  }

  /**
   * Native model-center update is empty.
   *
   * @adapted
   * @carbon
   */

  UpdateModelCenterWorldPosition(_position, _time)
  {
  }

  /**
   * Native model-center query leaves its output untouched.
   *
   * @adapted
   * @carbon
   */

  GetModelCenterWorldPosition(_position)
  {
  }

  /**
   * Native pins do not provide a local bounding box.
   *
   * @implemented
   * @carbon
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
   * @adapted
   * @carbon
   */

  GetBatchWithEffect(accumulator, perObjectData, effect)
  {
    const geometry = this._geometryResource;
    // Ask everything before drawing, so nothing is left unrenewed while another loads.
    let good = true;
    if (!geometry || !geometry.IsGood()) good = false;
    if (!effect || !effect.IsGood()) good = false;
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

}

// EveSpherePin_Blue.cpp: native mapped contracts; picking uses the existing
// batch-mask API because this port has no ITr2Pickable contract class yet.
