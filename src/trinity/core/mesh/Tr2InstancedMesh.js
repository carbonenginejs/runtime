import { BeClasses } from "#exposure/registry";
// Source: trinity/trinity/Tr2InstancedMesh.h
// Source: trinity/trinity/Tr2InstancedMesh.cpp
// Source: trinity/trinity/Tr2InstancedMesh_Blue.cpp
import { exposure as be } from "#be";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { mat4 } from "#math/mat4";
import { box3 } from "#math/box3";
import { meta, type } from "#schema";
import { ITr2DebugRenderer2 } from "../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../blue/interfaces/Tr2DebugObjectReference.js";
import { TriGeometryRes } from "#trinity/resources";
import { Tr2Mesh } from "./Tr2Mesh.js";
import { Tr2EffectStateManager } from "../../shader/Tr2EffectStateManager.js";
import { Tr2Renderer } from "../Tr2Renderer.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../context/Tr2RenderContext.js";
import { Tr2RenderBatch } from "../batch/TriRenderBatch/index.js";
import { CarbonVertexElements } from "../vertex/vertexUsage.js";
import { CreateLodAllocations } from "./TriGeometryResAllocations.js";
import { IsMatch, blue, EnumRegistrationType } from "#blue";
import { trinity } from "../../CjsTrinity.js";
import { Tr2DeviceResource } from "../device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../device/deviceResourceState.js";


/**
 * A mesh drawn once per entry of a separate instance-data stream, with static
 * bounds or bounds expanded by the per-instance size.
 *
 * Departs from Carbon: no ReleaseCachedData override. Carbon's makes the vertex declaration again when a geometry is
 * released (Tr2InstancedMesh.cpp:145-149). Ours would also run when a geometry expires and when the mesh ends
 * (Tr2Mesh.RemoveCachedData), where making the declaration can allocate buffers. Nothing draws meanwhile: GetBatches
 * skips a geometry that is not good, and RebuildCachedData makes the declaration when it is again.
 */
@be.define({
  name: "Tr2InstancedMesh",
  // Tr2InstancedMesh.h:22-24: the C++ base list, in Carbon's order.
  inherit: [ Tr2Mesh, Tr2DeviceResource ],
  // Tr2InstancedMesh_Blue.cpp:25-44, in Carbon's order.
  members: [
    [ be.ATTR, "instanceGeometryResource", be.PERSISTONLY, "_instanceGeometryResource" ],
    [ be.PROP, "instanceGeometryResource" ],
    [ be.ATTR_CHOOSER, "instanceGeometryResPath", be.READWRITE | be.NOTIFY | be.PERSIST, "blue.TriGR2Chooser" ],
    [ be.ATTR, "instanceMeshIndex", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR_CHOOSER, "boundsMethod", be.READWRITE | be.PERSIST | be.ENUM, "trinity.Tr2InstancedMesh.BoundsMethod" ],
    [ be.ATTR, "minBounds", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxBounds", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxInstanceSize", be.READWRITE | be.PERSIST ]
  ],
  chainTo: Tr2Mesh
})
export class Tr2InstancedMesh extends Tr2Mesh
{
  /**
   * Carbon m_vertexDeclaration: combined mesh and instance elements.
   *
   * @carbon
   */
  _vertexDeclaration = Tr2EffectStateManager.Unknown;

  /**
   * Carbon m_instanceDeclaration: provider handle used by the merge.
   *
   * @carbon
   */
  _instanceDeclaration = Tr2EffectStateManager.Unknown;

  /**
   * Carbon m_loadedGeometryResource, preferred over an assigned provider.
   *
   * @carbon
   */
  _loadedGeometryResource = null;

  /** Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Tr2InstancedMesh_Blue.cpp:39); chooser BoundsMethodChooser (trinity/trinity/Tr2InstancedMesh_Blue.cpp:13). */
  @type.int32
  @type.enum("trinity.Tr2InstancedMesh.BoundsMethod")
  @meta.ui({
    group: "Bounds"
  })
  boundsMethod = 0;

  /** Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Tr2InstancedMesh_Blue.cpp:31); chooser TriGR2Chooser (trinity/trinity/TriConstants.cpp:87). */
  @type.path("TriGeometryRes")
  instanceGeometryResPath = "";

  /** m_maxBounds (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  @meta.ui({
    group: "Bounds"
  })
  maxBounds = vec3.create();

  /** m_maxInstanceSize (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Bounds"
  })
  maxInstanceSize = 0;

  /** m_minBounds (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  @meta.ui({
    group: "Bounds"
  })
  minBounds = vec3.create();

  /**
   * m_instanceGeometryResource [PERSISTONLY]: the assigned provider; GetInstanceGeometryResource prefers the loaded one.
   *
   * @implemented
   */
  @type.object.ref("ITr2InstanceData")
  _instanceGeometryResource = null;


  /** m_instanceMeshIndex (int32_t) [READWRITE, PERSIST, NOTIFY] */
  @type.int32
  instanceMeshIndex = 0;

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; Tr2InstancedMesh.h:22-24).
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
   * Ends the final owner's mesh lifetime; shared providers are only detached.
   * Adapted: explicit JS teardown replaces the native mesh and device-resource
   * destructors, including base geometry completion subscriptions.
   *
   * Carbon: ~Tr2InstancedMesh (trinity/trinity/Tr2InstancedMesh.cpp:47-50).
   * @adapted Retains instance/declaration cleanup; graph dispatch runs mesh and device cleanup.
   */
  _Destructor()
  {
    this._instanceGeometryResource = null;
    this._loadedGeometryResource = null;
    this.ReleaseResources();
  }

  /**
   * Loads the instance path before base geometry (Tr2InstancedMesh.cpp:57-69).
   *
   * @returns {boolean} What the base `Tr2Mesh.Initialize` returns.
   * @implemented
   * @carbon
   */
  Initialize()
  {
    if (!this.deferGeometryLoad && this.instanceGeometryResPath)
    {
      this._loadedGeometryResource = blue.resMan.GetResource(this.instanceGeometryResPath);
    }
    return super.Initialize();
  }

  /**
   * Resource path the instance data is loaded from.
   *
   * @returns {string} The instance geometry resource path.
   * @implemented
   * @carbon
   */
  GetInstanceMeshResPath()
  {
    return this.instanceGeometryResPath;
  }

  /**
   * Sets the instance-data resource path; schedules the instanceBuffer rebuild.
   *
   * @param {string} path The resource path; null or undefined stores "".
   * @adapted
   * @carbon
   */
  SetInstanceMeshResPath(path)
  {
    this.instanceGeometryResPath = String(path ?? "");
    this.OnModified("instanceGeometryResPath");
  }

  /**
   * Index of the instance buffer within the instance geometry resource.
   *
   * @returns {number} The instance mesh index.
   * @implemented
   * @carbon
   */
  GetInstanceMeshIndex()
  {
    return this.instanceMeshIndex;
  }

  /**
   * The bound instance-data provider (an ITr2InstanceData), or null when none is
   * set.
   *
   * @returns {ITr2InstanceData|null} The loaded provider, else the bound one, or null.
   * @implemented
   * @carbon
   */
  GetInstanceGeometryResource()
  {
    return this._loadedGeometryResource ?? this._instanceGeometryResource;
  }

  /**
   * Binds the instance provider and rebuilds declarations (cpp:198-208).
   *
   * @param {ITr2InstanceData|null} resource The instance provider; the same one again does nothing.
   * @implemented
   * @carbon
   */
  SetInstanceGeometryRes(resource)
  {
    if (this._instanceGeometryResource === resource) return;
    this._instanceGeometryResource = resource;
    this._loadedGeometryResource = null;
    this.CreateVertexDeclaration();
  }

  /**
   * instanceGeometryResource (MAP_PROPERTY): Carbon's property over GetInstanceGeometryResource/SetInstanceGeometryRes, which the macro calls.
   * Carbon: MAP_PROPERTY (trinity/trinity/Tr2InstancedMesh_Blue.cpp:29).
   *
   * @returns {ITr2InstanceData|null} What `GetInstanceGeometryResource` returns.
   * @implemented
   */
  @type.object.ref("ITr2InstanceData")
  get instanceGeometryResource()
  {
    return this.GetInstanceGeometryResource();
  }

  /**
   * Binds the instance provider through `SetInstanceGeometryRes`.
   *
   * @param {ITr2InstanceData|null} value The instance provider.
   * @implemented
   */
  set instanceGeometryResource(value)
  {
    this.SetInstanceGeometryRes(value);
  }

  /**
   * Invalidates both cached declarations (Tr2InstancedMesh.cpp:78-82).
   *
   * @implemented
   * @carbon
   */
  ReleaseResources()
  {
    this._vertexDeclaration = Tr2EffectStateManager.Unknown;
    this._instanceDeclaration = Tr2EffectStateManager.Unknown;
  }

  /**
   * Recreates declarations when the device can prepare resources (cpp:89-93).
   *
   * Nothing prepares this during a build, as in Carbon (constructor cpp:31-45, Initialize
   * cpp:60-70): the combined declaration needs both the geometry and the instance provider, which
   * load later, so it is made when they are ready (RebuildCachedData, cpp:160-164) or at the draw.
   *
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  _OnPrepareResources()
  {
    this.CreateVertexDeclaration();
    return true;
  }

  /**
   * Rebuilds the declaration before the base geometry caches (cpp:160-164).
   *
   * @param {object} resource The resource that reloaded, passed to the base.
   * @implemented
   * @carbon
   */
  RebuildCachedData(resource)
  {
    this.CreateVertexDeclaration();
    super.RebuildCachedData(resource);
  }

  /**
   * Loads changed instance paths, releases deferred loading and refreshes
   * declarations (Tr2InstancedMesh.cpp:105-138).
   *
   * @param {*} propertyName The changed member.
   * @returns {boolean} What the base `Tr2Mesh._OnNotifyMember` returns.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "instanceGeometryResPath"))
    {
      if (!this.deferGeometryLoad)
      {
        this.SetInstanceGeometryRes(this.instanceGeometryResPath
          ? blue.resMan.GetResource(this.instanceGeometryResPath)
          : null);
      }
    }
    else if (IsMatch(propertyName, "deferGeometryLoad"))
    {
      if (!this.deferGeometryLoad && !this._loadedGeometryResource) this.Initialize();
    }
    if (IsMatch(propertyName, "instanceMeshIndex") || IsMatch(propertyName, "meshIndex")) this.CreateVertexDeclaration();
    return super._OnNotifyMember(propertyName);
  }

  /**
   * Collects indexed instance batches (Tr2InstancedMesh.cpp:219-311).
   *
   * @adapted the resource layer cannot access the AL, so cold LOD allocations
   *   are made here through the ambient context before binding both streams.
   *   Carbon prepares at resource load; our resource layer cannot import Trinity,
   *   so preparation happens at first use, including assigned geometry providers.
   *   Deferring to SubmitGeometry would clear stream1 and reset instance count.
   *   JS accepts a batch type or area list and returns whether it committed any
   *   batch; Carbon returns void. The retired Mac NVIDIA driver flag has no JS
   *   backend equivalent.
   * @param {object} batches Destination accumulator.
   * @param {number|Array} areas Batch type or mesh areas.
   * @param {object|null} data Per-object data.
   * @param {number} [screenSize] Projected mesh size.
   * @param {boolean} [reverseAreas] Reverse each area's authored winding.
   * @returns {boolean} Whether a batch was committed.
   * Carbon declaration: Tr2InstancedMesh::GetBatches (trinity/trinity/Tr2InstancedMesh.h:85).
   * @carbon
   */
  GetBatches(batches, areas, data, screenSize = Infinity, reverseAreas = false)
  {
    if (!this.display) return false;
    const geometry = this.GetGeometryResource();
    const geometryGood = geometry ? geometry.IsGood() : false;
    // Registers with trinity on first use and renews it (Tr2DeviceResource.IsGood). A bare call: the declaration check below
    // rebuilds what preparing makes.
    this.IsGood();
    const provider = this.GetInstanceGeometryResource();
    if (!provider) return false;
    // The provider's use (Tr2DeviceResource.IsGood registers and renews it) is asked here, by its consumer, before
    // its readiness: readiness is false until preparing has run, and stays a pure query, as Carbon's const
    // IsInstanceDataReady is. A provider that owns device objects is a Tr2DeviceResource (Tr2DirectInstanceData.h,
    // Tr2RuntimeInstanceData.h, Tr2ParticleSystem.h); a geometry resource is not and is skipped.
    const deviceProvider = BeClasses.DynamicCast(provider, Tr2DeviceResource);
    if (deviceProvider) deviceProvider.IsGood();
    const instanceGeometry = BeClasses.DynamicCast(provider, TriGeometryRes);
    const providerGood = instanceGeometry ? instanceGeometry.IsGood() : true;
    if (!geometryGood || !providerGood || !provider.IsInstanceDataReady()) return false;
    if (instanceGeometry && !CreateLodAllocations(instanceGeometry, this.instanceMeshIndex,
      instanceGeometry.GetMeshLod__ScreenSize(this.instanceMeshIndex, screenSize), Tr2RenderContext_GetMainThreadRenderContext())) return false;
    if (this._vertexDeclaration === Tr2EffectStateManager.Unknown ||
      this._instanceDeclaration !== provider.GetInstanceBufferVertexDeclaration(this.instanceMeshIndex))
    {
      this.CreateVertexDeclaration();
      if (this._vertexDeclaration === Tr2EffectStateManager.Unknown) return false;
    }
    const lod = geometry.GetMeshLod__ScreenSize(this.meshIndex, screenSize);
    if (!lod || !CreateLodAllocations(geometry, this.meshIndex, lod, Tr2RenderContext_GetMainThreadRenderContext())) return false;
    const instanceData = provider.GetInstanceData(this.instanceMeshIndex, screenSize);
    if (instanceData.count === 0) return false;
    const list = Array.isArray(areas) ? areas : this.GetAreas(areas);
    if (!list) return false;
    let committed = false;
    for (const area of list)
    {
      if (!area.GetDisplay()) continue;
      const material = area.GetMaterialInterface();
      if (!material) continue;
      // Ask before drawing: renews what the effect holds, and skips it while its resource is not good.
      if (!material.IsGood()) continue;
      const reversed = area.GetReversed() !== reverseAreas;
      if (reversed && !lod.reversedIndicesValid) continue;
      const draw = Tr2RenderBatch.resolveDrawArguments(lod, area.GetIndex(), area.GetCount(), reversed);
      if (!draw) continue;
      const batch = new Tr2RenderBatch();
      batch.SetMaterial(material);
      batch.SetPerObjectData(data);
      batch.SetGeometry__Allocation(this._vertexDeclaration, lod.vertexAllocation,
        reversed ? lod.reversedIndexAllocation : lod.indexAllocation);
      batch.SetStreamSource(1, instanceData.buffer, instanceData.stride);
      batch.SetDrawIndexedInstanced(draw.indexCountPerInstance, instanceData.count,
        draw.startIndexLocation, draw.baseVertexLocation, instanceData.offset / instanceData.stride);
      committed = batches.Commit(batch) || committed;
    }
    return committed;
  }

  /**
   * Merges mesh and instance declarations (cpp:464-528). Only appended elements
   * change: stream1, step rate1 and semantic index+8. Adapted: the decoded mesh
   * uses CMF scalar type names, so the existing CarbonVertexElements/ESM array
   * representation is retained rather than inventing a numeric offset ledger.
   * Carbon prepares at resource load; our resource layer cannot import Trinity,
   * so preparation happens at first use, for loaded and assigned providers.
   *
   * @adapted
   * @carbon
   */
  CreateVertexDeclaration()
  {
    this._vertexDeclaration = Tr2EffectStateManager.Unknown;
    this._instanceDeclaration = Tr2EffectStateManager.Unknown;
    if (!Tr2Renderer.IsResourceCreationAllowed()) return;
    const provider = this.GetInstanceGeometryResource();
    if (!provider || !provider.IsInstanceDataReady()) return;
    const instanceGeometry = BeClasses.DynamicCast(provider, TriGeometryRes);
    if (instanceGeometry && provider.GetInstanceBufferVertexDeclaration(this.instanceMeshIndex) === Tr2EffectStateManager.Unknown &&
      !CreateLodAllocations(instanceGeometry, this.instanceMeshIndex,
        instanceGeometry.GetMeshLod__ScreenSize(this.instanceMeshIndex, Infinity), Tr2RenderContext_GetMainThreadRenderContext())) return;
    const handle = provider.GetInstanceBufferVertexDeclaration(this.instanceMeshIndex);
    this._instanceDeclaration = handle;
    if (handle === Tr2EffectStateManager.Unknown) return;
    const definition = Tr2EffectStateManager.getVertexDeclarationElements(handle);
    if (!definition) return;
    const instances = definition.items ?? definition;
    const geometry = this.GetGeometryResource();
    if (!geometry || !geometry.IsGood()) return;
    const mesh = CarbonVertexElements(geometry.GetMeshVertexElements(this.meshIndex));
    if (!mesh.length || !instances.length) return;
    const merged = mesh.map(item => ({ ...item }));
    for (const item of instances)
    {
      merged.push({ ...item, stream: 1, instanceStepRate: 1, usageIndex: item.usageIndex + 8 });
    }
    this._vertexDeclaration = Tr2EffectStateManager.getVertexDeclarationHandle(merged);
  }

  /**
   * Returns the combined declaration handle (Tr2InstancedMesh.cpp:531-534).
   *
   * @returns {number} The vertex declaration handle.
   * @implemented
   * @carbon
   */
  GetVertexDeclaration()
  {
    return this._vertexDeclaration;
  }

  /**
   * Carbon Tr2InstancedMesh::SetBoundingBox (Tr2InstancedMesh.cpp:396-400): sets the static bounds used when
   * boundsMethod is STATIC.
   *
   * @param {vec3} minBounds The minimum corner.
   * @param {vec3} maxBounds The maximum corner.
   * @implemented
   * @carbon
   */
  SetBoundingBox(minBounds, maxBounds)
  {
    vec3.copy(this.minBounds, minBounds);
    vec3.copy(this.maxBounds, maxBounds);
  }

  /**
   * Switches to DYNAMIC bounds, where the instance stream's box is expanded by a
   * fixed instance size in world units.
   *
   * @param {number} maxInstanceSize The instance size in world units.
   * @adapted
   * @carbon
   */
  SetDynamicBounds(maxInstanceSize)
  {
    this.boundsMethod = Tr2InstancedMesh.BoundsMethod.DYNAMIC;
    this.maxInstanceSize = Number(maxInstanceSize) || 0;
  }

  /**
   * Switches to DYNAMIC_SCALED bounds, where the instance stream's box is
   * expanded by maxScale multiplied by the mesh geometry's own radius.
   *
   * @param {number} maxScale The largest instance scale.
   * @adapted
   * @carbon
   */
  SetDynamicScaledBounds(maxScale)
  {
    this.boundsMethod = Tr2InstancedMesh.BoundsMethod.DYNAMIC_SCALED;
    this.maxInstanceSize = Number(maxScale) || 0;
  }

  /**
   * The whole-mesh bounds, Carbon's Tr2InstancedMesh::GetBounds (Tr2InstancedMesh.cpp:306-341): the authored static
   * box, or the instance stream's box expanded by the instance size (scaled by the instance box's corner radius
   * under DYNAMIC_SCALED). Carbon's override reads none of the bone, binding or morph parameters. Without an instance
   * resource, or while its instance buffer's box is empty (no particle alive), Carbon returns the empty box ungrown
   * (cpp:316-325).
   *
   * @adapted null is answered where Carbon answers its empty box, as Tr2MeshBase#GetBounds does.
   * @param {mat4[]|null} [_boneTransforms] Unused, as in Carbon.
   * @param {ArrayLike<number>|null} [_meshBindingIndices] Unused, as in Carbon.
   * @param {number} [_boneCount] Unused, as in Carbon.
   * @param {{ index: number, weight: number }[]|null} [_morphTargets] Unused, as in Carbon.
   * @param {number} [_morphTargetsCount] Unused, as in Carbon.
   * @param {{ min: vec3, max: vec3 }} out Receives the box, Carbon's by-value AxisAlignedBox.
   * @returns {{min: vec3, max: vec3}|null} `out`, or null for the empty box.
   * @carbon
   */
  GetBounds(_boneTransforms, _meshBindingIndices, _boneCount, _morphTargets, _morphTargetsCount, out)
  {
    if (this.boundsMethod === Tr2InstancedMesh.BoundsMethod.STATIC)
    {
      vec3.copy(out.min, this.minBounds);
      vec3.copy(out.max, this.maxBounds);
      return out;
    }

    const instanceResource = this.GetInstanceGeometryResource();
    const source = instanceResource ? instanceResource.GetInstanceBufferBoundingBox(this.instanceMeshIndex, Tr2InstancedMesh._instanceBufferBounds) : null;
    if (!source || !Tr2InstancedMesh._IsInitialized(source)) return null;

    // cpp:328-339: under DYNAMIC_SCALED the size is scaled by the instance box's corner radius when the box is set.
    let size = this.maxInstanceSize;
    if (this.boundsMethod === Tr2InstancedMesh.BoundsMethod.DYNAMIC_SCALED)
    {
      const instance = this.GetInstanceBounds(Tr2InstancedMesh._instanceBounds);
      if (Tr2InstancedMesh._IsInitialized(instance)) size = Math.fround(size * Tr2InstancedMesh._CornerRadius(instance));
    }

    for (let index = 0; index < 3; index++)
    {
      out.min[index] = source.min[index] - size;
      out.max[index] = source.max[index] + size;
    }
    return out;
  }

  /**
   * Overrides Tr2Mesh - loading state also waits on the instance geometry.
   * Carbon combines the terms with &&, so a ready base mesh reports loaded
   * even while instance data settles; ported verbatim.
   *
   * @returns {boolean} True while the base is loading and the bound instance provider is not ready.
   */
  get isLoading()
  {
    return super.isLoading &&
      !!this.GetInstanceGeometryResource() &&
      !this.GetInstanceGeometryResource().IsInstanceDataReady();
  }

  /**
   * Overrides Tr2MeshBase - instanced areas share the whole-mesh bounds.
   *
   * @param {number} _areaIndex The area; ignored.
   * @param {*} _boneTransforms The bone transforms; ignored.
   * @param {{ min: vec3, max: vec3 }} out Receives the box, Carbon's by-value AxisAlignedBox.
   * @returns {{min: vec3, max: vec3}} What `GetBounds` returns: `out`.
   * @implemented
   * @carbon
   */
  GetAreaBounds(_areaIndex, _boneTransforms, out)
  {
    return this.GetBounds(null, null, 0, null, 0, out);
  }

  /**
   * Carbon Tr2InstancedMesh::GetInstanceBounds (Tr2InstancedMesh.cpp:346-355): the bounding box of a single
   * instance, the mesh's own geometry box. Without one it is a default-constructed CcpMath::AxisAlignedBox, min
   * FLT_MAX and max -FLT_MAX (AxisAlignedBox_inline.h:12-16).
   *
   * @param {{ min: vec3, max: vec3 }} out Receives the box, Carbon's by-value AxisAlignedBox.
   * @returns {{min: vec3, max: vec3}} `out`: the geometry's box, or the default empty box.
   * @implemented
   * @carbon
   */
  GetInstanceBounds(out)
  {
    const geometryResource = this.GetGeometryResource();
    if (geometryResource && geometryResource.GetBoundingBox(this.meshIndex, out.min, out.max)) return out;
    vec3.copy(out.min, Tr2InstancedMesh._emptyMin);
    vec3.copy(out.max, Tr2InstancedMesh._emptyMax);
    return out;
  }

  /**
   * Carbon Tr2InstancedMesh::GetInstanceBoundsClosestToPoint (Tr2InstancedMesh.cpp:358-382): the sphere of the
   * instance nearest to the given point. Shrinks the outer bounds by the instance size and clamps the point into
   * the result. Returns null for the STATIC bounds method, matching Carbon's empty sphere.
   *
   * Fix (Tr2InstancedMesh.cpp:365-372; Carbon known defect CE-459): Carbon measures GetInstanceBounds() without
   * testing it, so a mesh whose geometry has no box yet gets an infinite instance size (NaN with a zero
   * maxInstanceSize); the port leaves the instance size unscaled then, as Carbon's GetBounds does (cpp:331-339).
   *
   * @param {vec3} point The point to clamp.
   * @param {vec4} out Receives the sphere: centre in 0-2, radius in 3.
   * @returns {vec4|null} `out`, or null for STATIC bounds.
   * @adapted JavaScript has no value types: the sphere is written into the caller's vec4, and null is answered where
   *   Carbon answers an empty sphere (radius -1). A mesh with no geometry box keeps its instance size unscaled (the
   *   fix above). GetBounds answers null for Carbon's empty box, which is used here as Carbon has it. The point's
   *   components are coerced with Number(x) || 0
   * @carbon
   */
  GetInstanceBoundsClosestToPoint(point, out)
  {
    let instanceSize = this.maxInstanceSize;
    switch (this.boundsMethod)
    {
      case Tr2InstancedMesh.BoundsMethod.DYNAMIC:
        break;
      case Tr2InstancedMesh.BoundsMethod.DYNAMIC_SCALED:
      {
        // cpp:365-370; the IsInitialized test is the fix above.
        const instance = this.GetInstanceBounds(Tr2InstancedMesh._instanceBounds);
        if (Tr2InstancedMesh._IsInitialized(instance)) instanceSize = Math.fround(instanceSize * Tr2InstancedMesh._CornerRadius(instance));
        break;
      }
      default:
        return null;
    }

    // Grow (AxisAlignedBox_inline.h:144-152) leaves an uninitialized box alone: GetBounds answers null for it, and
    // the clamp reads Carbon's empty box.
    let outer = this.GetBounds(null, null, 0, null, 0, Tr2InstancedMesh._outerBounds);
    if (outer === null)
    {
      outer = Tr2InstancedMesh._outerBounds;
      vec3.copy(outer.min, Tr2InstancedMesh._emptyMin);
      vec3.copy(outer.max, Tr2InstancedMesh._emptyMax);
    }
    else
    {
      for (let index = 0; index < 3; index++)
      {
        outer.min[index] += instanceSize;
        outer.max[index] -= instanceSize;
      }
    }

    // ClosestPointToBoundingBox (BoundingBox.cpp:748-751).
    for (let index = 0; index < 3; index++)
    {
      out[index] = Math.min(Math.max(Number(point[index]) || 0, outer.min[index]), outer.max[index]);
    }
    out[3] = instanceSize;
    return out;
  }

  /**
   * Carbon Tr2InstancedMesh::GetDebugOptions (Tr2InstancedMesh.cpp:520-523;
   * Tr2InstancedMesh.h:99). Overrides Tr2MeshBase's and, as Carbon's does, does
   * not offer the base "Mesh Bounds" option.
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("Instance Mesh Bounds");
  }

  /**
   * Carbon Tr2InstancedMesh::RenderDebugInfo (Tr2InstancedMesh.cpp:525-551;
   * Tr2InstancedMesh.h:100). Under "Instance Mesh Bounds": the authored static
   * box for STATIC bounds; otherwise, while the instance resource is set and
   * the eye is outside the whole-mesh bounds, the box around the instance
   * sphere nearest the eye (the eye taken into mesh space through the inverse
   * world transform), then the whole-mesh bounds. All under worldTransform as
   * wireframe boxes. The skinning and morph arguments are accepted to match the
   * base signature and, as in Carbon, unused.
   *
   * Carbon quirk (cpp:541): the eye-outside test compares the WORLD view
   * position against the mesh-space bounds; reproduced.
   *
   * @adapted Carbon skips the dynamic drawing when GetBounds returns an
   *   uninitialised box (AxisAlignedBox_inline.h:43-51). This class's GetBounds
   *   returns a zero box in that case instead, so the zero box is drawn here
   *   where Carbon draws nothing. Carbon's Tr2Renderer::GetViewPosition static
   *   is read from the main-thread render context, which holds it in this port.
   * @param {mat4} worldTransform
   * @param {ITr2DebugRenderer2} renderer
   * @param {mat4[]|null} [_boneTransforms]
   * @param {ArrayLike<number>|null} [_meshBindingIndices]
   * @param {number} [_boneCount]
   * @param {{ index: number, weight: number }[]|null} [_morphTargets]
   * @param {number} [_morphTargetsCount]
   * @carbon
   */
  RenderDebugInfo(worldTransform, renderer, _boneTransforms = null, _meshBindingIndices = null, _boneCount = 0, _morphTargets = null, _morphTargetsCount = 0)
  {
    if (renderer.HasOption(this, "Instance Mesh Bounds"))
    {
      if (this.boundsMethod === Tr2InstancedMesh.BoundsMethod.STATIC)
      {
        renderer.DrawBox__Transform(
          Tr2DebugObjectReference.create__Object(this),
          worldTransform,
          this.minBounds,
          this.maxBounds,
          ITr2DebugRenderer2.Effect.Wireframe,
          Tr2DebugColor.create__Uint32ZFail(0xffaa8800, 0x22aa8800));
      }
      else
      {
        const parentBounds = this.GetBounds(null, null, 0, null, 0, Tr2InstancedMesh._debugBounds);
        if (parentBounds)
        {
          if (this._instanceGeometryResource)
          {
            const viewPosition = Tr2Renderer.GetViewPosition();

            // Carbon Inverse returns the matrix itself when it is singular (math/src/Matrix.cpp:12-16).
            const inverseWorld = Tr2InstancedMesh._debugInverseWorld;
            if (!mat4.invert(inverseWorld, worldTransform))
            {
              mat4.copy(inverseWorld, worldTransform);
            }
            const localView = vec3.transformMat4(Tr2InstancedMesh._debugPoint, viewPosition, inverseWorld);
            const sphere = this.GetInstanceBoundsClosestToPoint(localView, Tr2InstancedMesh._debugSphere);

            // Carbon quirk (cpp:541): world view position against mesh-space bounds.
            const parentBox = box3.fromBounds(Tr2InstancedMesh._debugBox, parentBounds.min, parentBounds.max);
            // A sphere is set when its radius is not negative (Sphere_inline.h:33-36); STATIC returns null.
            if (sphere !== null && sphere[3] >= 0 && !box3.containsPoint(parentBox, viewPosition))
            {
              // Carbon AxisAlignedBox( sphere ) (AxisAlignedBox_inline.h:30-34).
              const radius = sphere[3];
              const aabbMin = vec3.set(Tr2InstancedMesh._debugMin, sphere[0] - radius, sphere[1] - radius, sphere[2] - radius);
              const aabbMax = vec3.set(Tr2InstancedMesh._debugMax, sphere[0] + radius, sphere[1] + radius, sphere[2] + radius);
              renderer.DrawBox__Transform(
                Tr2DebugObjectReference.create__Object(this),
                worldTransform,
                aabbMin,
                aabbMax,
                ITr2DebugRenderer2.Effect.Wireframe,
                Tr2DebugColor.create__Uint32ZFail(0xff008888, 0x22008888));
            }
          }
          renderer.DrawBox__Transform(
            Tr2DebugObjectReference.create__Object(this),
            worldTransform,
            parentBounds.min,
            parentBounds.max,
            ITr2DebugRenderer2.Effect.Wireframe,
            Tr2DebugColor.create__Uint32ZFail(0xff888888, 0x22888888));
        }
      }
    }
  }

  /**
   * Carbon's EnumerateVertices lambda in GetBounds and GetInstanceBoundsClosestToPoint (Tr2InstancedMesh.cpp:333-337,
   * :366-369; AxisAlignedBox_inline.h:165-175): the square root of the largest squared corner length, in float.
   *
   * @param {{min: vec3, max: vec3}} box The instance box.
   * @returns {number} The corner radius.
   */
  static _CornerRadius(box)
  {
    let radius = 0;
    for (let corner = 0; corner < 8; corner++)
    {
      const x = corner & 4 ? box.max[0] : box.min[0];
      const y = corner & 2 ? box.max[1] : box.min[1];
      const z = corner & 1 ? box.max[2] : box.min[2];
      radius = Math.max(radius, Math.fround(Math.fround(Math.fround(x * x) + Math.fround(y * y)) + Math.fround(z * z)));
    }
    return Math.fround(Math.sqrt(radius));
  }

  /**
   * Carbon AxisAlignedBox::IsInitialized (AxisAlignedBox_inline.h:43-46): the box differs from a default-constructed
   * one.
   *
   * @param {{min: vec3, max: vec3}} box The box.
   * @returns {boolean} Whether the box is not the default empty box.
   */
  static _IsInitialized(box)
  {
    return !vec3.exactEquals(box.min, Tr2InstancedMesh._emptyMin) || !vec3.exactEquals(box.max, Tr2InstancedMesh._emptyMax);
  }

  /** A default-constructed CcpMath::AxisAlignedBox's min: FLT_MAX on each axis (AxisAlignedBox_inline.h:13). */
  static _emptyMin = [ 3.4028234663852886e38, 3.4028234663852886e38, 3.4028234663852886e38 ];

  /** A default-constructed CcpMath::AxisAlignedBox's max: -FLT_MAX on each axis (AxisAlignedBox_inline.h:14). */
  static _emptyMax = [ -3.4028234663852886e38, -3.4028234663852886e38, -3.4028234663852886e38 ];

  // RenderDebugInfo scratch (debug drawing is single-threaded).
  /** Scratch for the instance resource's box in GetBounds. */
  static _instanceBufferBounds = { min: vec3.create(), max: vec3.create() };

  /** Scratch for GetInstanceBounds in GetBounds and GetInstanceBoundsClosestToPoint. */
  static _instanceBounds = { min: vec3.create(), max: vec3.create() };

  /** Scratch for the whole-mesh box in GetInstanceBoundsClosestToPoint. */
  static _outerBounds = { min: vec3.create(), max: vec3.create() };

  /** Scratch for the debug draw's whole-mesh box. */
  static _debugBounds = { min: vec3.create(), max: vec3.create() };

  /** Scratch for the debug draw's nearest instance sphere. */
  static _debugSphere = vec4.create();

  static _debugInverseWorld = mat4.create();
  static _debugPoint = vec3.create();
  static _debugBox = box3.create();
  static _debugMin = vec3.create();
  static _debugMax = vec3.create();

  /** @carbon */
  static BoundsMethod = {
    STATIC: 0,
    DYNAMIC: 1,
    DYNAMIC_SCALED: 2
  };

  /**
   * The development description (Tr2InstancedMesh.h:51-54).
   *
   * @adapted a C++ output reference becomes the return value
   * @returns {string} The description.
   * @carbon
   */
  GetDescription()
  {
    return "Tr2InstancedMesh";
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

// Registered as Carbon registers it (trinity/trinity/Tr2InstancedMesh_Blue.cpp:21).
blue.enums.Create("trinity.Tr2InstancedMesh.BoundsMethod", Tr2InstancedMesh.BoundsMethod, {
  exposedName: "Tr2InstanceMeshBoundsMethod", exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
  chooser: [
    { name: "STATIC", value: Tr2InstancedMesh.BoundsMethod.STATIC, description: "Bounds are defined explicitely on the mesh" },
    { name: "DYNAMIC", value: Tr2InstancedMesh.BoundsMethod.DYNAMIC, description: "Bounds are defined by instance geometry and max instance size" },
    { name: "DYNAMIC_SCALED", value: Tr2InstancedMesh.BoundsMethod.DYNAMIC_SCALED, description: "Bounds are defined by instance geometry and max instance size; instance size is scaled by geometry size" }
  ]
});

