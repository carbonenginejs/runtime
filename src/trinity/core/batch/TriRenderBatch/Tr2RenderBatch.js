import { type, meta } from "#schema";
// Source: trinity/trinity/TriRenderBatch.h
//   trinity/TriRenderBatch.cpp
//
// GPU-free CPU render-batch descriptor plus the binning/sort helpers. A batch
// holds opaque references to material/shader/geometry and plain draw arguments;
// it never touches a device. The engine adapter reads a finalized accumulator's
// batches and issues the actual draws (Carbon's Tr2RenderContextBase::RenderBatches*
// dispatch family stays engine-side and is intentionally NOT ported here).

import { RenderingMode } from "#consts/graphics";
import { Topology } from "#consts/render-context";
// The module, not the geometry barrel: the barrel's granny exports reach
// Tr2RenderContext and back to this batch folder, a load-order cycle.
import { TriGeometryRes } from "../../../resources/geometry/TriGeometryRes.js";

// Carbon sorts batches on raw pointer identity of shader/vertex-stream objects.
// JS has no pointer order, so a shader (Tr2Shader) and a buffer (Tr2BufferAL)
// carry an _orderId from the guid counter, made at construction. Only
// contiguity of equal references matters for binning, so the ordinal itself is
// irrelevant as long as it is consistent within a run; a null stream orders as
// 0, as Carbon's nullptr does.

/**
 * A batch's geometry source (ours): the geometry resource and the mesh and area range the batch draws.
 *
 * @typedef {object} Tr2RenderBatchGeometrySource
 * @property {TriGeometryRes|null} geometry The geometry resource.
 * @property {number} meshIndex The mesh index in the geometry.
 * @property {number} areaIndex The first area index.
 * @property {number} count The number of areas.
 * @property {boolean} reversed Whether the draw uses reversed winding.
 * @property {object|null} lod The LOD the area belongs to, or null.
 */

// Carbon's SetGeometry overloads have distinct JavaScript names. SetGeometry takes
// buffers and strides (TriRenderBatch.h:68); SetGeometry__Allocation and
// SetGeometry__AllocationSecondStream take Tr2SuballocatedBufferAllocation
// values (h:69-70, Tr2SuballocatedBuffer.h:23-66) and call their accessors
// directly, as TriRenderBatch.cpp:96-106 does. A caller holding a bare buffer
// uses SetGeometry. An allocation slot may be null here where a LOD has no
// index data; Carbon's references cannot be.

/** `vb.GetBuffer()` (TriRenderBatch.cpp:98), or null for no allocation. */
function AllocationBuffer(allocation)
{
  return allocation ? allocation.GetBuffer() : null;
}

/** `vb.GetStride()` (TriRenderBatch.cpp:98), or 0 for no allocation. */
function AllocationStride(allocation)
{
  return allocation ? allocation.GetStride() : 0;
}

// A single draw's worth of CPU descriptor state. Faithful to Carbon's
// Tr2RenderBatch struct; the vertex/index "buffer" slots hold whatever the
// producer supplies (in the GPU-free runtime these are geometry-resource-backed
// descriptors that the engine resolves to real buffers at dispatch time).

/**
 * One draw's worth of CPU descriptor state - material and shader key, geometry
 * binding, draw arguments and sort keys - holding no device resources.
 *
 * @carbon
 */
export class Tr2RenderBatch
{
  // Fields in Carbon's struct order and with its initializers
  // (TriRenderBatch.h:90-114); geometrySource is ours and follows the geometry members.

  /**
   * Carbon `m_material = nullptr` (TriRenderBatch.h:90).
   *
   * @carbon
   */
  material = null;

  /**
   * Carbon `m_shader = nullptr` (TriRenderBatch.h:91).
   *
   * @carbon
   */
  shader = null;

  /**
   * Carbon `m_vertexDeclaration = 0` (TriRenderBatch.h:93).
   *
   * @carbon
   */
  vertexDeclaration = 0;

  /**
   * Carbon `m_vertexStreams[2] = {}` (TriRenderBatch.h:94).
   *
   * @carbon
   */
  vertexStreams = [ null, null ];

  /**
   * Carbon `m_stride[2] = {}` (TriRenderBatch.h:95).
   *
   * @carbon
   */
  stride = [ 0, 0 ];

  /**
   * Carbon `m_indexBuffer = nullptr` (TriRenderBatch.h:96).
   *
   * @carbon
   */
  indexBuffer = null;

  /**
   * Carbon `m_indexStride = 0` (TriRenderBatch.h:97).
   *
   * @carbon
   */
  indexStride = 0;

  /**
   * Ours. Carbon's Tr2MeshBase::CreateGeometryBatch bakes the buffer
   * allocations and computed draw arguments into the batch during collection.
   * Here a mesh batch records only a geometry-resource and area-range
   * descriptor; Tr2RenderContext.SubmitGeometry realizes it at first submit
   * through RealizeBatchGeometry (TriGeometryResAllocations.js), which sets the
   * streams and re-resolves the draw arguments with resolveDrawArguments.
   * Null until SetGeometrySource, then this batch's own `_geometrySource` record.
   *
   * @type {Tr2RenderBatchGeometrySource|null}
   */
  geometrySource = null;

  /**
   * Ours. The record SetGeometrySource fills and geometrySource then points at, so a kept batch allocates no
   * descriptor per frame and never shares one with the batch it copied.
   *
   * @type {Tr2RenderBatchGeometrySource}
   */
  _geometrySource = { geometry: null, meshIndex: 0, areaIndex: 0, count: 0, reversed: false, lod: null };

  /**
   * Carbon `m_objectData = nullptr` (TriRenderBatch.h:99).
   *
   * @carbon
   */
  objectData = null;

  /**
   * Carbon `m_renderingMode = RM_ANY` (TriRenderBatch.h:100).
   *
   * @carbon
   */
  renderingMode = RenderingMode.RM_ANY;

  /**
   * Carbon `m_topology = TOP_TRIANGLES` (TriRenderBatch.h:101).
   *
   * Uses the abstraction layer's topology values because `SubmitGeometry`
   * passes the field directly to `SetTopology` (`Tr2RenderContext.cpp:86`).
   * The numeric values differ from D3D's: 4 is `TOP_LINES` in the AL.
   *
   * @carbon
   */
  topology = Topology.TOP_TRIANGLES;

  /**
   * Carbon `m_indexCountPerInstance = 0` (TriRenderBatch.h:103).
   *
   * @carbon
   */
  indexCountPerInstance = 0;

  /**
   * Carbon `m_instanceCount = 0` (TriRenderBatch.h:104).
   *
   * @carbon
   */
  instanceCount = 0;

  /**
   * Carbon `m_startIndexLocation = 0` (TriRenderBatch.h:105).
   *
   * @carbon
   */
  startIndexLocation = 0;

  /**
   * Carbon `m_baseVertexLocation = 0` (TriRenderBatch.h:106).
   *
   * @carbon
   */
  baseVertexLocation = 0;

  /**
   * Carbon `m_startInstanceLocation = 0` (TriRenderBatch.h:107).
   *
   * @carbon
   */
  startInstanceLocation = 0;

  /**
   * Carbon `m_pickingData = 0` (TriRenderBatch.h:109).
   *
   * @carbon
   */
  pickingData = 0;

  /**
   * Carbon `m_depth = 0` (TriRenderBatch.h:110).
   *
   * @carbon
   */
  depth = 0;

  /**
   * Carbon `m_priority = 0` (TriRenderBatch.h:112).
   *
   * @carbon
   */
  priority = 0;

  /**
   * Carbon `m_groupCount = 1` (TriRenderBatch.h:114). The effect-sort
   * partition rewrites this on the first batch of each bin-run to the run
   * length so dispatch can stride one state-set over several draws.
   * Meaningless on non-leading batches of a run.
   *
   * @carbon
   */
  groupCount = 1;

  /**
   * Carbon's implicit copy assignment (`Tr2RenderBatch`, TriRenderBatch.h:85-114): every member, the stream and
   * stride arrays element by element. TriRenderBatchAccumulator's Commit copies a batch this way, as Carbon's
   * `push_back` copies it into the vector (TriRenderBatch.h:333-348). The geometry source, ours, is copied into
   * this batch's own record.
   *
   * @param {Tr2RenderBatch} other The batch to copy.
   * @returns {Tr2RenderBatch} This batch.
   * @carbon
   */
  Copy(other)
  {
    this.material = other.material;
    this.shader = other.shader;
    this.vertexDeclaration = other.vertexDeclaration;
    this.vertexStreams[0] = other.vertexStreams[0];
    this.vertexStreams[1] = other.vertexStreams[1];
    this.stride[0] = other.stride[0];
    this.stride[1] = other.stride[1];
    this.indexBuffer = other.indexBuffer;
    this.indexStride = other.indexStride;
    const source = other.geometrySource;
    if (source === null) this.geometrySource = null;
    else this.SetGeometrySource(source.geometry, source.meshIndex, source.areaIndex, source.count, source.reversed, source.lod);
    this.objectData = other.objectData;
    this.renderingMode = other.renderingMode;
    this.topology = other.topology;
    this.indexCountPerInstance = other.indexCountPerInstance;
    this.instanceCount = other.instanceCount;
    this.startIndexLocation = other.startIndexLocation;
    this.baseVertexLocation = other.baseVertexLocation;
    this.startInstanceLocation = other.startInstanceLocation;
    this.pickingData = other.pickingData;
    this.depth = other.depth;
    this.priority = other.priority;
    this.groupCount = other.groupCount;
    return this;
  }

  /** A default-constructed batch, which Copy from resets a batch that is reused. Never written. */
  static DEFAULT = new Tr2RenderBatch();

  /**
   * Carbon Tr2RenderBatch::SetMaterial (TriRenderBatch.cpp:75-79): sets the material and takes the shader key from
   * its shader-state interface. That key is both the validity test (see IsValid) and the primary bin/sort key; it is
   * null while the effect is still loading, which makes the batch invalid and keeps it out of the accumulator.
   *
   * @param {Tr2Effect} material The material; its shader-state interface becomes the shader key.
   * @implemented
   * @carbon
   */
  SetMaterial(material)
  {
    this.material = material;
    this.shader = material.GetShaderStateInterface();
  }

  /**
   * Sets the outermost sort key; lower priorities sort first.
   *
   * @param {number} priority The priority, stored as an unsigned integer.
   * @implemented
   * @carbon
   */
  SetPriority(priority)
  {
    this.priority = priority >>> 0;
  }

  // Carbon: SetGeometry(vertexDecl, Tr2BufferAL& vb, stride, Tr2BufferAL& ib, indexStride).

  /**
   * Binds one vertex stream and an index buffer with their strides, clearing the
   * second stream.
   *
   * @param {number} vertexDeclaration The vertex declaration handle.
   * @param {*} vertexBuffer The buffer for vertex stream 0.
   * @param {number} vertexStride Stream 0's stride in bytes.
   * @param {*} indexBuffer The index buffer.
   * @param {number} indexStride The index stride in bytes.
   * @implemented
   * @carbon
   */
  SetGeometry(vertexDeclaration, vertexBuffer, vertexStride, indexBuffer, indexStride)
  {
    this.vertexDeclaration = vertexDeclaration >>> 0;
    this.vertexStreams[0] = vertexBuffer ?? null;
    this.vertexStreams[1] = null;
    this.stride[0] = vertexStride >>> 0;
    this.indexBuffer = indexBuffer ?? null;
    this.indexStride = indexStride >>> 0;
  }

  /**
   * Carbon's SetGeometry( vertexDecl, Allocation& vb, Allocation& ib )
   * (TriRenderBatch.h:69): binds suballocated buffer allocations, taking each
   * allocation's buffer and stride (Carbon's mesh path).
   *
   * @param {number} vertexDeclaration The vertex declaration handle.
   * @param {Tr2SuballocatedBufferAllocation} vertexAllocation The vertex allocation, bound as stream 0.
   * @param {Tr2SuballocatedBufferAllocation} indexAllocation The index allocation.
   * @implemented
   * @carbon
   */
  SetGeometry__Allocation(vertexDeclaration, vertexAllocation, indexAllocation)
  {
    this.SetGeometry(
      vertexDeclaration,
      AllocationBuffer(vertexAllocation),
      AllocationStride(vertexAllocation),
      AllocationBuffer(indexAllocation),
      AllocationStride(indexAllocation)
    );
  }

  /**
   * Carbon's SetGeometry( vertexDecl, vb1, vb2, ib ) (h:70): the second
   * allocation becomes vertex stream 1. Named for what it adds to
   * SetGeometry__Allocation; formerly SetGeometryFromAllocations2.
   *
   * @param {number} vertexDeclaration The vertex declaration handle.
   * @param {Tr2SuballocatedBufferAllocation} vertexAllocation1 The vertex allocation bound as stream 0.
   * @param {Tr2SuballocatedBufferAllocation} vertexAllocation2 The vertex allocation bound as stream 1.
   * @param {Tr2SuballocatedBufferAllocation} indexAllocation The index allocation.
   * @implemented
   * @carbon
   */
  SetGeometry__AllocationSecondStream(vertexDeclaration, vertexAllocation1, vertexAllocation2, indexAllocation)
  {
    this.SetGeometry__Allocation(vertexDeclaration, vertexAllocation1, indexAllocation);
    this.vertexStreams[1] = AllocationBuffer(vertexAllocation2);
    this.stride[1] = AllocationStride(vertexAllocation2);
  }

  // Geometry binding: records the resource + mesh/area range. Resolving it into
  // buffers and draw arguments at dispatch is not ported yet.

  /**
   * GPU-free geometry binding: records the geometry resource plus the mesh and
   * area range for the engine to resolve into realized buffers and draw
   * arguments at dispatch.
   * Ours: Carbon has no counterpart (it binds realized buffers through
   * SetGeometry); this lets a batch be built before its geometry is on the GPU.
   *
   * @param {TriGeometryRes|null} geometry The geometry resource.
   * @param {number} meshIndex The mesh index in the geometry.
   * @param {number} areaIndex The first area index.
   * @param {number} count The number of areas.
   * @param {boolean} reversed Whether the draw uses reversed winding.
   * @param {object|null} [lod=null] The LOD the area belongs to, or null.
   */
  SetGeometrySource(geometry, meshIndex, areaIndex, count, reversed, lod = null)
  {
    const source = this._geometrySource;
    source.geometry = geometry ?? null;
    source.meshIndex = meshIndex >>> 0;
    source.areaIndex = areaIndex | 0;
    source.count = count | 0;
    source.reversed = !!reversed;
    // The LOD the area belongs to, so the render context can realize its
    // allocations at submit and recompute the draw arguments against them.
    source.lod = lod ?? null;
    this.geometrySource = source;
  }

  /**
   * Sets the vertex-declaration key, which participates in both binning and
   * sorting.
   *
   * @param {number} vertexDeclaration The vertex declaration handle.
   * @implemented
   * @carbon
   */
  SetVertexDeclaration(vertexDeclaration)
  {
    this.vertexDeclaration = vertexDeclaration >>> 0;
  }

  /**
   * Binds one vertex stream slot and its stride.
   *
   * @param {number} index The stream slot, 0 or 1.
   * @param {*} vertexBuffer The vertex buffer.
   * @param {number} vertexStride The stride in bytes.
   * @adapted
   * @carbon
   */
  SetStreamSource(index, vertexBuffer, vertexStride)
  {
    this.vertexStreams[index] = vertexBuffer ?? null;
    this.stride[index] = vertexStride >>> 0;
  }

  // Carbon spells this SetInidices (a typo in the C++ API); we use the corrected
  // name since both producer and consumer are ours.

  /**
   * Binds the index buffer and its stride; Carbon spells this SetInidices, a
   * typo corrected here because both producer and consumer are ours.
   *
   * @param {*} indexBuffer The index buffer.
   * @param {number} indexStride The index stride in bytes.
   * @adapted
   * @renamed SetInidices
   * @carbon
   */
  SetIndices(indexBuffer, indexStride)
  {
    this.indexBuffer = indexBuffer ?? null;
    this.indexStride = indexStride >>> 0;
  }

  /**
   * Sets the primitive topology; only TRIANGLELIST batches are eligible for GDPR
   * binning.
   *
   * @param {number} topology The `Topology` value.
   * @implemented
   * @carbon
   */
  SetTopology(topology)
  {
    this.topology = topology;
  }

  /**
   * References the per-object payload the engine binds when dispatching this
   * batch; the batch borrows it and does not own it.
   *
   * @param {*} objectData The per-object payload, or null.
   * @implemented
   * @carbon
   */
  SetPerObjectData(objectData)
  {
    this.objectData = objectData ?? null;
  }

  /**
   * Records the indexed instanced draw arguments verbatim.
   *
   * @param {number} indexCountPerInstance Indices drawn per instance.
   * @param {number} instanceCount Number of instances.
   * @param {number} startIndexLocation First index read.
   * @param {number} baseVertexLocation Value added to each index.
   * @param {number} startInstanceLocation First instance.
   * @implemented
   * @carbon
   */
  SetDrawIndexedInstanced(indexCountPerInstance, instanceCount, startIndexLocation, baseVertexLocation, startInstanceLocation)
  {
    this.indexCountPerInstance = indexCountPerInstance >>> 0;
    this.instanceCount = instanceCount >>> 0;
    this.startIndexLocation = startIndexLocation >>> 0;
    this.baseVertexLocation = baseVertexLocation >>> 0;
    this.startInstanceLocation = startInstanceLocation >>> 0;
  }

  // Non-indexed draw: reuses indexCountPerInstance for the vertex count and
  // startIndexLocation for the start vertex; baseVertexLocation is left as is.

  /**
   * Records a non-indexed instanced draw, reusing indexCountPerInstance for the
   * vertex count and startIndexLocation for the start vertex; baseVertexLocation
   * is left untouched.
   *
   * @param {number} vertexCountPerInstance Vertices drawn per instance.
   * @param {number} instanceCount Number of instances.
   * @param {number} startVertexLocation First vertex.
   * @param {number} startInstanceLocation First instance.
   * @implemented
   * @carbon
   */
  SetDrawInstanced(vertexCountPerInstance, instanceCount, startVertexLocation, startInstanceLocation)
  {
    this.indexCountPerInstance = vertexCountPerInstance >>> 0;
    this.instanceCount = instanceCount >>> 0;
    this.startIndexLocation = startVertexLocation >>> 0;
    this.startInstanceLocation = startInstanceLocation >>> 0;
  }

  /**
   * Sets the batch's rendering mode; note that Commit overwrites it with the
   * accumulator's own mode.
   *
   * @param {number} mode The `RenderingMode`.
   * @implemented
   * @carbon
   */
  SetRenderingMode(mode)
  {
    this.renderingMode = mode;
  }

  /**
   * Carbon's SetPickingData( pickingData ) (TriRenderBatch.cpp:169).
   *
   * @implemented
   * @param {number} pickingData uint32 picking value.
   * @carbon
   */
  SetPickingData(pickingData)
  {
    this.pickingData = pickingData >>> 0;
  }

  /**
   * Carbon's SetPickingData( meshIndex, areaIndex ) (TriRenderBatch.cpp:174):
   * the mesh index shifted above the low byte of the area index.
   *
   * @implemented
   * @param {number} meshIndex
   * @param {number} areaIndex
   * @carbon
   */
  SetPickingData__MeshArea(meshIndex, areaIndex)
  {
    this.SetPickingData((meshIndex << 8) | (areaIndex & 0xff));
  }

  // A batch is valid iff it has a shader (i.e. SetMaterial was called with a
  // material that exposed a shader-state interface). Invalid batches are dropped
  // silently at Commit time.

  /**
   * A batch is valid only once it has a shader, that is once SetMaterial
   * received a material; invalid batches are dropped silently at Commit.
   *
   * @returns {boolean} True when the batch has a shader.
   * @implemented
   * @carbon
   */
  IsValid()
  {
    return this.shader !== null && this.shader !== undefined;
  }

  // Carbon Tr2MeshBase.cpp:341-395 (the draw arguments inside
  // CreateGeometryBatch) and Tr2SuballocatedBuffer.cpp:212-215
  // (Allocation::GetStartIndex).
  //
  // THE ARITHMETIC LIVES HERE ONCE. Carbon replicates this expression in
  // Tr2InstancedMesh and at least eight further call sites that bypass
  // CreateGeometryBatch; that duplication is a defect this port declines to
  // inherit. Every producer calls resolveDrawArguments instead.
  //
  // A draw argument is neither wholly CPU-derivable nor wholly the engine's:
  //
  //   primCount  - pure geometry data (area primitive counts). CPU.
  //   firstIndex - pure geometry data. CPU.
  //   startIndex - firstIndex PLUS the index allocation's start index. The base
  //                is a suballocation, which only a realizing engine knows.
  //   baseVertex - the vertex allocation's offset / stride, which IS
  //                GetStartIndex() hand-inlined (Tr2MeshBase.cpp:391).
  //
  // The two bases default to ZERO when nothing has realized the geometry, and
  // zero is the CORRECT answer for an engine that gives each mesh its own
  // buffers rather than suballocating from a shared one - which is what ccpwgl
  // does and what a first WebGL implementation naturally does. A suballocating
  // engine writes its allocation into the resource and the same expression
  // yields the pooled bases. Trinity never sees a GPU handle: it asks the
  // allocation for two integers.
  //
  // Carbon gates the BATCH on lod->m_allocationsValid, because in Carbon an
  // unbuilt draw cannot exist. Here the allocations are not built yet, so an unbuilt
  // LOD is normal and the flags gate the DRAW ARGUMENTS instead: collection
  // still emits the geometry-source descriptor.
  //
  // LOD selection and the primitive-count sum are NOT here. Carbon declares
  // both beside TriGeometryRes (Resources/TriGeometryRes.h:202/:242), which
  // the runtime resource layer owns.

  /**
   * Carbon's indexed draw arguments for one mesh area of one LOD, or null when
   * the area contributes no primitives or a reversed draw has no reversed
   * indices - both of which are Carbon's "emit no batch" answers.
   *
   * `reversed` is the already-resolved winding for this draw, which Carbon
   * computes as `area->GetReversed() != reverseWinding` at the call site.
   *
   * @param {object|null} lod The geometry LOD.
   * @param {number} areaIndex The first area index; clamped to at least 0.
   * @param {number} areaCount The number of areas; clamped to at least 0.
   * @param {boolean} [reversed=false] Whether the draw uses reversed winding.
   * @param {{indexCountPerInstance: number, instanceCount: number, startIndexLocation: number, baseVertexLocation: number, startInstanceLocation: number}} [out]
   *   Receives the arguments, filled and returned, so a caller that copies them into its batch at once can pass one it
   *   reuses; a new one when omitted.
   * @returns {{indexCountPerInstance: number, instanceCount: number, startIndexLocation: number, baseVertexLocation: number, startInstanceLocation: number}|null} `out`, or null.
   */
  static resolveDrawArguments(lod, areaIndex, areaCount, reversed = false, out = { indexCountPerInstance: 0, instanceCount: 0, startIndexLocation: 0, baseVertexLocation: 0, startInstanceLocation: 0 })
  {
    if (!lod) return null;

    // Carbon clamps both to zero before use (Tr2MeshBase.cpp:356).
    const index = Math.max(0, areaIndex | 0);
    const count = Math.max(0, areaCount | 0);

    const primitiveCount = TriGeometryRes.getPrimitiveCount(lod, index, count);

    if (!primitiveCount) return null;

    // A LOD not uploaded yet has no reversed indices either: the submit uploads both and resolves the draw again.
    if (reversed && lod.allocationsValid && !lod.reversedIndicesValid) return null;

    // Not `area.firstIndex` directly: a CMF-shaped LOD writes the area start as
    // a first TRIANGLE, and the geometry layer owns that conversion.
    const firstIndex = TriGeometryRes.getAreaFirstIndex(lod.areas[index]);

    // The start index counts in this allocation, so the caller binds the same
    // one (GetAreaIndexRange, TriGeometryRes.cpp:202-219).
    const indices = reversed ? lod.reversedIndexAllocation : lod.indexAllocation;

    const startIndexLocation = reversed
      ? Tr2RenderBatch.startIndexOf(indices) + TriGeometryRes.getLodPrimitiveCount(lod) * 3 - firstIndex - primitiveCount * 3
      : Tr2RenderBatch.startIndexOf(indices) + firstIndex;

    out.indexCountPerInstance = primitiveCount * 3;
    out.instanceCount = 1;
    out.startIndexLocation = startIndexLocation;
    out.baseVertexLocation = Tr2RenderBatch.startIndexOf(lod.vertexAllocation);
    out.startInstanceLocation = 0;
    return out;
  }

  /**
   * The start index of a realized suballocation, Carbon's
   * Allocation::GetStartIndex (Tr2SuballocatedBuffer.h), or zero when the
   * geometry is unrealized and holds no allocation.
   *
   * @param {Tr2SuballocatedBufferAllocation|null} allocation The allocation, or null.
   * @returns {number} The allocation's start index, or 0.
   */
  static startIndexOf(allocation)
  {
    return allocation ? allocation.GetStartIndex() >>> 0 : 0;
  }
}

// Two batches can share a single state-set (one bin/GDPR group) iff all of these
// match. Note: priority, material and topology are intentionally NOT compared
// here (faithful to Carbon CanBeBinned).

/**
 * Whether two batches can share one state-set: shader, vertex declaration, index
 * stride, both vertex streams and rendering mode must match, while priority,
 * material and topology are deliberately not compared (faithful to Carbon).
 *
 * @param {Tr2RenderBatch} batch1 The first batch.
 * @param {Tr2RenderBatch} batch2 The second batch.
 * @returns {boolean} True when the two can share one state-set.
 */
export function CanBeBinned(batch1, batch2)
{
  return batch1.shader === batch2.shader
    && batch1.vertexDeclaration === batch2.vertexDeclaration
    && batch1.indexStride === batch2.indexStride
    && batch1.vertexStreams[0] === batch2.vertexStreams[0]
    && batch1.vertexStreams[1] === batch2.vertexStreams[1]
    && batch1.renderingMode === batch2.renderingMode;
}

// JS comparator (negative/zero/positive) reproducing Carbon Compare's strict-weak
// ordering: priority, shader, vertexDeclaration, indexStride, stream0, stream1,
// renderingMode. Pointer identity is replaced by a stable per-reference order id.

/**
 * Strict-weak comparator reproducing Carbon's batch ordering - priority, shader,
 * vertex declaration, index stride, stream 0, stream 1, rendering mode - with
 * pointer identity replaced by stable order ids.
 *
 * @param {Tr2RenderBatch} batch1 The first batch.
 * @param {Tr2RenderBatch} batch2 The second batch.
 * @returns {number} Negative when `batch1` sorts first, positive when `batch2` does, 0 when equal.
 */
export function CompareBatches(batch1, batch2)
{
  if (batch1.priority !== batch2.priority) return batch1.priority - batch2.priority;

  if (batch1.shader !== batch2.shader) return batch1.shader._orderId - batch2.shader._orderId;

  if (batch1.vertexDeclaration !== batch2.vertexDeclaration) return batch1.vertexDeclaration - batch2.vertexDeclaration;
  if (batch1.indexStride !== batch2.indexStride) return batch1.indexStride - batch2.indexStride;

  const stream0a = batch1.vertexStreams[0], stream0b = batch2.vertexStreams[0];
  if (stream0a !== stream0b) return (stream0a === null ? 0 : stream0a._orderId) - (stream0b === null ? 0 : stream0b._orderId);

  const stream1a = batch1.vertexStreams[1], stream1b = batch2.vertexStreams[1];
  if (stream1a !== stream1b) return (stream1a === null ? 0 : stream1a._orderId) - (stream1b === null ? 0 : stream1b._orderId);

  return batch1.renderingMode - batch2.renderingMode;
}

/** The merge buffer SortBatches works in, kept across calls and grown to the largest vector. */
const sortScratch = [];

/**
 * Sorts batches in place by a three-way comparator, stably: a bottom-up merge sort through a buffer kept across calls,
 * where Array.prototype.sort allocates its merge buffers each call. Equal batches keep their order, as they do under
 * Array.prototype.sort, so the result is the same.
 *
 * @param {Array<Tr2RenderBatch>} batches The batches, sorted in place.
 * @param {(batch1: Tr2RenderBatch, batch2: Tr2RenderBatch) => number} compare Negative when the first sorts first.
 */
export function SortBatches(batches, compare)
{
  const count = batches.length;
  if (count < 2) return;

  let source = batches, target = sortScratch;
  for (let width = 1; width < count; width *= 2)
  {
    for (let start = 0; start < count; start += 2 * width)
    {
      const middle = Math.min(start + width, count), end = Math.min(start + 2 * width, count);
      let left = start, right = middle, at = start;
      while (left < middle && right < end) target[at++] = compare(source[right], source[left]) < 0 ? source[right++] : source[left++];
      while (left < middle) target[at++] = source[left++];
      while (right < end) target[at++] = source[right++];
    }
    const swap = source;
    source = target;
    target = swap;
  }

  if (source !== batches)
  {
    for (let i = 0; i < count; i++) batches[i] = source[i];
  }
  for (let i = 0; i < count; i++) sortScratch[i] = null;
}

// Sorts a batch vector and writes each bin-run's length onto the run's leading
// batch (groupCount). Mirrors Tr2GdprBatchFullPartition. JS Array.sort is stable,
// so the "full" and "stable" partition variants are behaviourally identical here.

/**
 * Sorts a batch vector and writes each bin-run's length onto that run's leading
 * batch groupCount, so dispatch can stride one state-set over several draws.
 *
 * @param {Array<Tr2RenderBatch>} batches The batches, sorted in place.
 */
export function Tr2GdprBatchFullPartition(batches)
{
  PartitionBatchGroups(batches);
}

/**
 * Stable variant of the full partition, behaviourally identical here because JS
 * Array.sort is already stable.
 *
 * @param {Array<Tr2RenderBatch>} batches The batches, sorted in place.
 */
export function Tr2GdprBatchStableFullPartition(batches)
{
  PartitionBatchGroups(batches);
}

function PartitionBatchGroups(batches)
{
  if (batches.length === 0) return;

  SortBatches(batches, CompareBatches);

  let first = 0;
  for (let current = 0; current < batches.length; current++)
  {
    if (!CanBeBinned(batches[first], batches[current]))
    {
      batches[first].groupCount = current - first;
      first = current;
    }
  }
  batches[first].groupCount = batches.length - first;
}

meta.decorateField(Tr2RenderBatch, "vertexDeclaration", type.uint32);
meta.decorateField(Tr2RenderBatch, "indexStride", type.uint32);
meta.decorateField(Tr2RenderBatch, "indexCountPerInstance", type.uint32);
meta.decorateField(Tr2RenderBatch, "instanceCount", type.uint32);
meta.decorateField(Tr2RenderBatch, "startIndexLocation", type.uint32);
meta.decorateField(Tr2RenderBatch, "baseVertexLocation", type.uint32);
meta.decorateField(Tr2RenderBatch, "startInstanceLocation", type.uint32);
meta.decorateField(Tr2RenderBatch, "pickingData", type.uint32);
meta.decorateField(Tr2RenderBatch, "depth", type.uint32);
meta.decorateField(Tr2RenderBatch, "priority", type.uint32);
meta.decorateField(Tr2RenderBatch, "groupCount", type.uint32);
meta.decorateField(Tr2RenderBatch, "stride", type.uint32.array(2));
meta.decorateField(Tr2RenderBatch, "renderingMode", type.int32);
meta.decorateField(Tr2RenderBatch, "topology", type.int32);
meta.decorateField(Tr2RenderBatch, "material", type.object.weak("Tr2Material"));
// States: each setter is TriRenderBatch.cpp:75-170, IsValid is cpp:172-175. SetMaterial is adapted: a null material clears the shader where Carbon
// dereferences it. SetStreamSource and SetIndices are adapted: only the buffer-and-stride overload is ported, not the suballocation one.
meta.define("Tr2RenderBatch")(Tr2RenderBatch);
