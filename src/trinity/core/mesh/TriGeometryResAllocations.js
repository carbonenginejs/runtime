// Source: trinity/trinity/Resources/TriGeometryRes.cpp:33-38, :2019-2140
//   trinity/trinity/Tr2MeshBase.cpp:341-394
//
// Carbon's `TriGeometryRes::CreateLodFromCMFMesh`: a LOD's vertex bytes, its
// indices, and a REVERSED copy of the indices go into the process-wide shared
// geometry buffer, and the LOD remembers its allocations
// (`lod->m_vertexAllocation`, `m_indexAllocation`, `m_reversedIndexAllocation`,
// `m_allocationsValid`). `CreateGeometryBatch` then binds the allocations onto
// the batch and folds their offsets into the draw arguments.
//
// WHERE OURS DIFFERS. Carbon does this at load, inside the resource, through
// the main-thread context. Our geometry resource lives in a layer that cannot
// reach a context, so the allocations are made at the first batch that needs
// them, through the main-thread context: the batch builders call
// `RealizeBatchGeometry`, so every batch carries its buffer when committed. The
// LOD object is the payload's own, and the fields set on it are the ones
// `Tr2RenderBatch.resolveDrawArguments` already reads.
//
// The vertex bytes come from `TriGeometryRes.packLodGeometry`, which interleaves the payload's
// channels by the declaration (Carbon uploads the file's interleaved view
// verbatim; our payload is deinterleaved, so the packer is the inverse of the
// reader) and re-strides to a multiple of four.
import { Tr2EffectStateManager } from "../../shader/Tr2EffectStateManager.js";
import { CarbonVertexElements } from "../vertex/vertexUsage.js";
import { TriGeometryRes, g_ccpStatistics_geometryResBytes } from "#trinity/resources/geometry";
import * as CcpLog from "#logging";
import { Tr2GpuUsage } from "#consts/render-context";
import { Tr2SuballocatedBuffer } from "../device/Tr2SuballocatedBuffer/index.js";
import { TriDevice } from "../device/TriDevice.js";
import { Tr2RenderBatch } from "../batch/TriRenderBatch/index.js";

/** RealizeBatchGeometry's draw arguments, copied into the batch at once. */
const scratch = { draw_0: { indexCountPerInstance: 0, instanceCount: 0, startIndexLocation: 0, baseVertexLocation: 0, startInstanceLocation: 0 } };


/**
 * Carbon's `g_sharedBuffer`, one per backend rather than one per process:
 * a buffer created through the stub before the device arrived must not be the
 * one a WebGPU frame binds, and a process can hold both.
 */
const sharedBuffers = new WeakMap();

/** Carbon's usage for the shared buffer (`TriGeometryRes.cpp:33-36`, the non-DX11 form). */
const SHARED_BUFFER_USAGE = Tr2GpuUsage.VERTEX_BUFFER | Tr2GpuUsage.INDEX_BUFFER | Tr2GpuUsage.SHADER_RESOURCE;


/**
 * Releases an existing backend allocator at final context shutdown without creating one.
 * Carbon: shared allocator (trinity/trinity/Resources/TriGeometryRes.cpp:33-38).
 * @adapted Explicit context lifetime replaces process-global buffer destruction.
 * @param {object} renderContext The context whose backend is shutting down.
 * @returns {void}
 */
export function ReleaseSharedGeometryBuffer(renderContext)
{
  const key = renderContext.GetRenderContextAL();
  const buffer = sharedBuffers.get(key);
  if (!buffer) return;
  TriDevice.UnregisterResource(buffer);
  sharedBuffers.delete(key);
}

/**
 * The shared geometry buffer for the context's backend.
 * @param {object} renderContext The submitting context.
 * @returns {Tr2SuballocatedBuffer} Its shared allocator.
 */
export function SharedGeometryBuffer(renderContext)
{
  const key = renderContext.GetRenderContextAL();
  let buffer = sharedBuffers.get(key);

  if (!buffer)
  {
    buffer = new Tr2SuballocatedBuffer("TriGeometryRes shared vertex/index buffer", SHARED_BUFFER_USAGE);
    sharedBuffers.set(key, buffer);
  }

  return buffer;
}


/**
 * Reverses an index buffer's bytes, Carbon's `std::reverse` over u16 or u32
 * (`TriGeometryRes.cpp:2055-2076`).
 */
function ReversedIndices(bytes, format)
{
  const Typed = format === "uint32" ? Uint32Array : Uint16Array;
  const source = new Typed(bytes.buffer, bytes.byteOffset, bytes.byteLength / Typed.BYTES_PER_ELEMENT);
  const reversed = new Typed(source.length);

  for (let index = 0; index < source.length; index += 1) reversed[index] = source[source.length - 1 - index];

  return new Uint8Array(reversed.buffer); // alloc: byte view of the returned indices
}


/**
 * Makes a LOD's allocations in the shared buffer, once.
 *
 * The CMF source is the record's `originalLodIndex`, as Carbon's
 * CreateMeshesFromCMFFile reads it (TriGeometryRes.cpp:2392).
 *
 * @adapted made at the LOD's first batch, so a LOD never drawn is never uploaded, unwinding partial allocations on failure, where Carbon makes every kept LOD's at load (TriGeometryRes.cpp:2377-2420).
 * @param {object} geometry The `TriGeometryRes`.
 * @param {number} meshIndex The mesh.
 * @param {TriGeometryResLodData} lod The LOD record the batch's area belongs to.
 * @param {object} renderContext The `Tr2RenderContext` to allocate through.
 * @returns {boolean} Whether the LOD's allocations are valid afterwards.
 */
export function CreateLodAllocations(geometry, meshIndex, lod, renderContext)
{
  if (!lod) return false;
  if (lod.allocationsValid) return true;
  // Carbon chooses by the reader that ran (CreateMeshesFromCMFFile or CreateMeshesFromGrannyFile, cpp:607-669).
  if (!geometry.IsUsingCMF()) return CreateLodFromGrannyMesh(geometry, lod, renderContext);

  const cmfData = geometry.GetCMFData();
  const mesh = cmfData ? cmfData.meshes[meshIndex] : null;

  // Carbon indexes its CMF contents unguarded (cpp:2326); missing data is an error, not a quiet miss.
  if (!mesh) return LogLodFailure("no CMF mesh to build from", geometry, meshIndex, lod);

  const lodIndex = mesh.lods && mesh.lods.length ? lod.originalLodIndex : 0;
  const packed = TriGeometryRes.packLodGeometry(mesh, lodIndex);
  const index = packed.index ? IndexRanges(packed.index.bytes, packed.index.format, packed.index.count) : null;

  lod.reversedIndicesValid = false;
  try
  {
    // CR_RETURN_VAL( g_sharedBuffer.Allocate( ... ), false ) logs the failure (cpp:2048, :2069).
    if (!AllocateLodRanges(SharedGeometryBuffer(renderContext), lod, packed.vertex, index, renderContext))
    {
      return LogLodFailure("allocation failed", geometry, meshIndex, lod);
    }
    lod.reversedIndicesValid = index !== null;

    // Carbon stores these on the mesh/LOD at resource preparation. Geometry
    // providers use the same packed layout as ordinary mesh draws.
    lod.mesh.vertexDeclarationHandle = Tr2EffectStateManager.getVertexDeclarationHandle(CarbonVertexElements(packed.decl));
    lod.mesh.bytesPerVertex = packed.vertex.stride;
    lod.vertexCount = packed.vertex.count;
    lod.allocationsValid = true;

    // Memory use is only approximate, as a hint for the resource cache: the
    // vertices, the indices and their reversed copy (TriGeometryRes.cpp:2143-2146).
    // Carbon adds the resource's total to the statistic once its meshes are
    // made (cpp:2401); ours makes each LOD at its first batch, so adds its bytes here.
    const indexBytes = packed.index ? packed.index.bytes.byteLength : 0;
    const memoryUse = packed.vertex.bytes.byteLength + indexBytes + indexBytes;
    geometry._memoryUse += memoryUse;
    g_ccpStatistics_geometryResBytes.Add(memoryUse);
    return true;
  }
  finally
  {
    // Carbon frees earlier allocations when either index allocation fails
    // (TriGeometryRes.cpp:2048-2053, 2069-2074). A JS upload can also throw.
    if (!lod.allocationsValid) FreeLodAllocations(lod);
  }
}


/**
 * A LOD's index bytes with their element stride and their reversed copy.
 *
 * @param {Uint8Array} bytes The index bytes.
 * @param {string} format "uint16" or "uint32".
 * @param {number} count Indices.
 * @returns {{stride: number, count: number, bytes: Uint8Array, reversed: Uint8Array}} The ranges AllocateLodRanges uploads.
 */
function IndexRanges(bytes, format, count)
{
  return { stride: format === "uint32" ? 4 : 2, count, bytes, reversed: ReversedIndices(bytes, format) };
}

/**
 * Makes a LOD's vertex, index and reversed index allocations, all in one buffer of the shared geometry buffer.
 *
 * Ours: Carbon's pool is one buffer, so a LOD's vertices and indices share it (TriGeometryRes.cpp:2045-2079), and a
 * render batch group binds its first batch's index buffer for every batch (Tr2RenderContext.cpp:460-535). Ours can
 * hold a second buffer, so the indices go in the buffer the vertices took; when they do not fit there, the LOD's
 * allocations are freed and made again in a new buffer.
 *
 * @param {Tr2SuballocatedBuffer} shared The shared geometry buffer.
 * @param {TriGeometryResLodData} lod The LOD; its allocation fields are set.
 * @param {{stride: number, count: number, bytes: Uint8Array}} vertex The vertex bytes.
 * @param {{stride: number, count: number, bytes: Uint8Array, reversed: Uint8Array}|null} index The index ranges, or null.
 * @param {object} renderContext The `Tr2RenderContext` to allocate through.
 * @returns {boolean} Whether every allocation was made.
 */
function AllocateLodRanges(shared, lod, vertex, index, renderContext)
{
  let buffer = null;
  for (let attempt = 0; attempt < 2; attempt++)
  {
    lod.vertexAllocation = shared.Allocate(vertex.stride, vertex.count, vertex.bytes, renderContext, buffer);
    if (!lod.vertexAllocation) return false;
    if (index === null) return true;

    buffer = lod.vertexAllocation.GetBuffer();
    lod.indexAllocation = shared.Allocate(index.stride, index.count, index.bytes, renderContext, buffer);
    if (lod.indexAllocation) lod.reversedIndexAllocation = shared.Allocate(index.stride, index.count, index.reversed, renderContext, buffer);
    if (lod.reversedIndexAllocation) return true;

    FreeLodAllocations(lod);
    buffer = shared.AddBuffer(renderContext);
    if (!buffer) return false;
  }
  return false;
}

/**
 * Frees whatever allocations a LOD holds and clears them.
 *
 * @param {TriGeometryResLodData} lod The LOD.
 * @returns {void}
 */
function FreeLodAllocations(lod)
{
  if (lod.vertexAllocation) lod.vertexAllocation._parent.Free(lod.vertexAllocation);
  if (lod.indexAllocation) lod.indexAllocation._parent.Free(lod.indexAllocation);
  if (lod.reversedIndexAllocation) lod.reversedIndexAllocation._parent.Free(lod.reversedIndexAllocation);
  lod.vertexAllocation = null;
  lod.indexAllocation = null;
  lod.reversedIndexAllocation = null;
  lod.reversedIndicesValid = false;
}


/**
 * Logs why a LOD's allocations could not be made, naming the resource, mesh and LOD, and answers
 * false.
 *
 * Ours: Carbon logs a failed Allocate through CR_RETURN_VAL and asserts on the missing data it
 * indexes unguarded; a JS frame must not die at a draw, so both log here and the batch is not drawn.
 *
 * @param {string} reason What failed.
 * @param {object} geometry The `TriGeometryRes`.
 * @param {number} meshIndex The mesh (CMF) or granny mesh index.
 * @param {TriGeometryResLodData} lod The LOD record.
 * @returns {boolean} False.
 */
function LogLodFailure(reason, geometry, meshIndex, lod)
{
  CcpLog.CCP_LOGERR(`TriGeometryRes ${geometry.GetPath()}: mesh ${meshIndex} LOD ${lod.originalLodIndex}: ${reason}; not drawn`);
  return false;
}

/**
 * A Granny mesh's indices at Carbon's width: 16-bit indices as they are; 32-bit ones narrowed to
 * 16 bits unless the mesh has more than 65535 vertices (TriGeometryRes.cpp:2179-2196, where
 * GrannyCopyMeshIndices does the narrowing).
 *
 * @param {object} grannyMesh Granny mesh from the file info.
 * @returns {{bytes: Uint8Array, format: string, count: number}|null} Index bytes, or null without indices.
 */
function GrannyIndexBytes(grannyMesh)
{
  const indices = TriGeometryRes.grannyIndices(grannyMesh);
  if (!indices || !indices.length) return null;
  const vertexCount = grannyMesh.PrimaryVertexData.Vertices.count;
  const Typed = indices instanceof Uint16Array || vertexCount <= 65535 ? Uint16Array : Uint32Array;
  const copy = Typed.from(indices); // alloc: Carbon's tempBuffer, uploaded and reversed
  return { bytes: new Uint8Array(copy.buffer), format: Typed === Uint16Array ? "uint16" : "uint32", count: copy.length }; // alloc: byte view of the returned indices
}

/**
 * Carbon CreateLodFromGrannyMesh (TriGeometryRes.cpp:2152-2308): a LOD's vertex, index and reversed
 * index allocations from its Granny mesh, the vertices uploaded as Granny stores them.
 *
 * @adapted made at the LOD's first draw, as the CMF branch is. The morph target allocation
 *   (cpp:2233-2298) is not made here, as the CMF branch's is not (morphs are built by their
 *   consumers). A stride that is not a multiple of four is padded for WebGPU, and the record's stride
 *   follows it.
 * @param {object} geometry The `TriGeometryRes`.
 * @param {TriGeometryResLodData} lod The LOD record.
 * @param {object} renderContext The `Tr2RenderContext` to allocate through.
 * @returns {boolean} Whether the LOD's allocations are valid afterwards.
 */
function CreateLodFromGrannyMesh(geometry, lod, renderContext)
{
  const grannyMesh = geometry.GetGrannyInfo().Meshes[lod.grannyMeshIndex];
  // Carbon indexes gi->Meshes unguarded (cpp:2372); missing data is an error, not a quiet miss.
  if (!grannyMesh) return LogLodFailure("no granny mesh to build from", geometry, lod.grannyMeshIndex, lod);
  const vertices = grannyMesh.PrimaryVertexData.Vertices;
  const packed = TriGeometryRes.alignStride({ bytes: vertices.bytes, stride: vertices.stride, count: vertices.count });
  const index = GrannyIndexBytes(grannyMesh);
  if (!index) return false;

  try
  {
    // CR_RETURN_VAL( g_sharedBuffer.Allocate( ... ), false ) logs the failure (cpp:2198).
    if (!AllocateLodRanges(SharedGeometryBuffer(renderContext), lod, packed, IndexRanges(index.bytes, index.format, index.count), renderContext))
    {
      return LogLodFailure("allocation failed", geometry, lod.grannyMeshIndex, lod);
    }
    lod.reversedIndicesValid = true;
    lod.mesh.bytesPerVertex = packed.stride;
    lod.allocationsValid = true;
    // Memory use is only approximate, as a hint for the resource cache (cpp:2302-2305);
    // the statistic as above (cpp:2419).
    const memoryUse = packed.bytes.byteLength + index.bytes.byteLength * 2;
    geometry._memoryUse += memoryUse;
    g_ccpStatistics_geometryResBytes.Add(memoryUse);
    return true;
  }
  finally
  {
    if (!lod.allocationsValid) FreeLodAllocations(lod);
  }
}

/**
 * Expands a triangle list into its edge list: each triangle (a, b, c) becomes
 * the three lines a-b, b-c, c-a, so index i of the triangle list starts at
 * index 2i of the edge list.
 */
function EdgeIndices(bytes, format)
{
  const Typed = format === "uint32" ? Uint32Array : Uint16Array;
  const source = new Typed(bytes.buffer, bytes.byteOffset, bytes.byteLength / Typed.BYTES_PER_ELEMENT);
  const triangleIndexCount = source.length - source.length % 3;
  const edges = new Typed(triangleIndexCount * 2);

  for (let index = 0; index < triangleIndexCount; index += 3)
  {
    const a = source[index], b = source[index + 1], c = source[index + 2];
    const out = index * 2;
    edges[out] = a;
    edges[out + 1] = b;
    edges[out + 2] = b;
    edges[out + 3] = c;
    edges[out + 4] = c;
    edges[out + 5] = a;
  }

  return new Uint8Array(edges.buffer); // alloc: byte view of the returned edges
}

/** LODs already reported as having no CPU indices to build edges from. */
const reportedWithoutIndices = new WeakSet();

/**
 * Makes a LOD's wireframe edge-index allocation in the shared buffer, once,
 * on its first wireframe draw. ReleasePayload frees it with the LOD's other
 * allocations.
 *
 * Ours: Carbon draws wireframe through the fill-mode render-state override
 * (Tr2EffectStateManager.cpp:801-812). Neither browser backend has a fill
 * mode, so wireframe is drawn as a line list over this edge buffer instead
 * (route (a)); see Tr2EffectStateManager's wireframe note.
 *
 * @param {object} geometry The `TriGeometryRes`.
 * @param {number} meshIndex The mesh.
 * @param {object} lod The LOD the batch's area belongs to.
 * @param {object} renderContext The `Tr2RenderContext` to allocate through.
 * @returns {boolean} Whether the LOD has an edge allocation afterwards.
 */
export function CreateLodWireframeIndices(geometry, meshIndex, lod, renderContext)
{
  if (lod.wireframeIndexAllocation) return true;

  let indices;
  if (geometry.IsUsingCMF())
  {
    const cmfData = geometry.GetCMFData();
    const mesh = cmfData ? cmfData.meshes[meshIndex] : null;
    const lodIndex = mesh && mesh.lods && mesh.lods.length ? lod.originalLodIndex : 0;
    indices = mesh ? TriGeometryRes.packLodIndices(mesh, lodIndex) : null;
  }
  else
  {
    const grannyMesh = geometry.GetGrannyInfo().Meshes[lod.grannyMeshIndex];
    indices = grannyMesh ? GrannyIndexBytes(grannyMesh) : null;
  }

  if (!indices)
  {
    if (!reportedWithoutIndices.has(lod))
    {
      reportedWithoutIndices.add(lod);
      CcpLog.CCP_LOGWARN(`Wireframe: mesh ${meshIndex} has no CPU indices to build edges from; drawn solid`);
    }
    return false;
  }

  const stride = indices.format === "uint32" ? 4 : 2;
  const edges = EdgeIndices(indices.bytes, indices.format);
  const allocation = SharedGeometryBuffer(renderContext).Allocate(stride, edges.byteLength / stride, edges, renderContext);

  if (!allocation) return false;

  lod.wireframeIndexAllocation = allocation;
  geometry._memoryUse += edges.byteLength;
  g_ccpStatistics_geometryResBytes.Add(edges.byteLength);
  return true;
}

/**
 * The line-list draw that shows a realized geometry batch as wireframe: the
 * batch's area range (start, count) in the edge buffer is (start * 2,
 * count * 2). Winding does not matter to edges, so a reversed batch draws the
 * forward range.
 *
 * @param {object} batch A realized `Tr2RenderBatch` whose `geometrySource` is set.
 * @param {object} renderContext The `Tr2RenderContext` submitting it.
 * @returns {{indexBuffer: object, indexStride: number, indexCountPerInstance: number, startIndexLocation: number}|null}
 *   Null when the LOD has no edges or the area no primitives.
 */
export function ResolveWireframeDraw(batch, renderContext)
{
  const source = batch.geometrySource;
  const lod = source.lod ?? source.geometry.GetMeshLod__LodIndex(source.meshIndex, 0);

  if (!lod || !CreateLodWireframeIndices(source.geometry, source.meshIndex, lod, renderContext)) return null;

  const index = Math.max(0, source.areaIndex | 0);
  const count = Math.max(0, source.count | 0);
  const primitiveCount = TriGeometryRes.getPrimitiveCount(lod, index, count);

  if (!primitiveCount) return null;

  const firstIndex = TriGeometryRes.getAreaFirstIndex(lod.areas[index]);
  const allocation = lod.wireframeIndexAllocation;

  return {
    indexBuffer: allocation.GetBuffer(),
    indexStride: allocation.GetStride(),
    indexCountPerInstance: primitiveCount * 3 * 2,
    startIndexLocation: allocation.GetStartIndex() + firstIndex * 2
  };
}


/**
 * Gives a descriptor-carrying batch its buffers and draw arguments.
 *
 * This is the second half of Carbon's `CreateGeometryBatch`
 * (`Tr2MeshBase.cpp:372-392`): `SetGeometry` from the LOD's allocations, then
 * the draw arguments with the allocations' start indices folded in. An area
 * with no primitives or no valid index range is refused, as Carbon's invalid
 * batch is. The batch builders call it as they build the batch.
 *
 * @param {object} batch A `Tr2RenderBatch` whose `geometrySource` is set.
 * @param {object} renderContext The main-thread `Tr2RenderContext`, which the LOD's allocations are made through.
 * @returns {boolean} Whether the batch now carries buffers and a draw.
 */
export function RealizeBatchGeometry(batch, renderContext)
{
  const source = batch.geometrySource;

  if (!source || !source.geometry) return false;

  const lod = source.lod ?? source.geometry.GetMeshLod__LodIndex(source.meshIndex, 0);

  if (!CreateLodAllocations(source.geometry, source.meshIndex, lod, renderContext)) return false;

  const draw = Tr2RenderBatch.resolveDrawArguments(lod, source.areaIndex, source.count, source.reversed, scratch.draw_0);

  // No primitives, or no valid index range: Carbon's CreateGeometryBatch
  // returns an invalid batch (Tr2MeshBase.cpp:356-366), so nothing is drawn.
  if (!draw) return false;

  // A reversed draw binds the reversed indices its start index counts in (GetAreaIndexRange, TriGeometryRes.cpp:202-219).
  batch.SetGeometry__Allocation(lod.mesh.vertexDeclarationHandle, lod.vertexAllocation,
    source.reversed ? lod.reversedIndexAllocation : lod.indexAllocation);

  batch.SetDrawIndexedInstanced(
    draw.indexCountPerInstance,
    draw.instanceCount,
    draw.startIndexLocation,
    draw.baseVertexLocation,
    draw.startInstanceLocation
  );

  return true;
}
