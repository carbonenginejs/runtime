import { getResourceExtension, normalizeResourceExtension } from "#utils/path";
import { CjsMeshConstructor, MeshPrefix } from "./CjsMeshConstructor.js";
import { Tr2DeviceResource } from "../../core/device/Tr2DeviceResource.js";
import { TriDevice } from "../../core/device/TriDevice.js";
import { Tr2DeviceResourceState } from "../../core/device/deviceResourceState.js";
import { blue as blueService } from "#blue/blue";
import { exposure as be } from "#be";
// Source: trinity/trinity/Resources/TriGeometryRes.h
// Source: trinity/trinity/Resources/TriGeometryRes.cpp
// Source: trinity/trinity/Resources/TriGeometryRes_Blue.cpp
import { type, meta, SettingApplies, SettingCategory } from "#schema";
import { box3 } from "#math/box3";
import { triangleNormalTo } from "#math/mesh";
import { ray3 } from "#math/ray3";
import { sph3 } from "#math/sph3";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { mat4 } from "#math/mat4";
import { BlueAsyncRes, ICacheable, IBlueResource } from "#blue";
import { ITr2InstanceData } from "../../core/mesh/ITr2InstanceData/ITr2InstanceData.js";
import { TriStorageFlags } from "#consts/graphics";
import { Tr2RaycastGeometryRes } from "./Tr2RaycastGeometryRes.js";
import { GeometryIO } from "#geometryio";
import { CjsCmfFormat } from "#resource/formats/cmf";
import { TriGeometryResMeshData } from "./TriGeometryResMeshData.js";
import { GrannyDeprecationLevel } from "./grannyDeprecationLevel.js";
import { TriGeometryResLodData } from "./TriGeometryResLodData.js";
import { TriGeometryResAreaData } from "./TriGeometryResAreaData.js";
import { TriGeometryResSkeletonData } from "./TriGeometryResSkeletonData.js";
import { TriGeometryResJointData } from "./TriGeometryResJointData.js";
import { TriJointBinding } from "./TriJointBinding.js";
import { minimumModelLOD } from "../../core/device/minimumModelLOD.js";
import { BuildFromGrannyVertexDecl } from "../../core/vertex/vertexUsage.js";
import { CcpStaticStatisticsEntry } from "../../../global/statistics/CcpStaticStatisticsEntry.js";
import { CcpStatisticsType_t } from "../../../global/consts/ccpStatistics.js";

// TriGeometryRes.cpp:34: the memory geometry resources hold, the sum of their `_memoryUse`. The allocations that add
// to it are TriGeometryResAllocations'.
export const g_ccpStatistics_geometryResBytes = new CcpStaticStatisticsEntry("Trinity/geometryResBytes", false, CcpStatisticsType_t.CST_MEMORY, "Size of memory occupied by geometry resources.");
import { Tr2VertexUsageCode } from "../../core/vertex/usageCode.js";
import { Tr2EffectStateManager } from "../../shader/Tr2EffectStateManager.js";
import { ConvertDataToVector3, GetMeshVertexPosition, GetVertexPositionOffsetAndType, GrannyGetTotalTypeSize } from "../../utilities/geometryUtils.js";
import * as CcpLog from "#logging";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";
import {
  assertResourcePayloadArray,
  assertResourcePayloadObject,
  resourceBoundaryError,
  resourcePayloadError
} from "../resourceBoundary.js";

/** @typedef {object} CmfGraph The CMF graph `CjsCmfFormat` reads: meshes, skeletons and animations as plain data. */

/** WebGPU's `arrayStride` alignment, which WebGL2 also satisfies trivially. */
const STRIDE_ALIGNMENT = 4;


/**
 * Rounds a packed vertex buffer up to an aligned stride.
 *
 * A declaration's extent is a TIGHT max-offset sum with no rounding, so a decl
 * of three `UInt8Norm` components packs at stride 3 and no device will take it.
 * Element offsets are unchanged by the widening - only the gap after the last
 * component grows - so the declaration stays correct against the result.
 *
 * @param {{bytes: Uint8Array, stride: number, count: number}} packed
 * @returns {{bytes: Uint8Array, stride: number, count: number}} The input when already aligned.
 */
function AlignStride(packed)
{
  const remainder = packed.stride % STRIDE_ALIGNMENT;

  if (packed.stride > 0 && remainder === 0) return packed;

  const stride = packed.stride + (STRIDE_ALIGNMENT - remainder);
  const bytes = new Uint8Array(stride * packed.count); // alloc: the aligned vertex bytes

  for (let i = 0; i < packed.count; i++)
  {
    bytes.set(packed.bytes.subarray(i * packed.stride, (i + 1) * packed.stride), i * stride);
  }

  return { bytes, stride, count: packed.count };
}


// Scratch edges for the picking cross product. Picking is synchronous and the
// result is consumed before the next hit, so one pair is enough.
//
// PLAIN arrays, not `vec3.create()`, because the destination is one: the hit
// record's `unnormalizedNormal` is `[ 0, 0, 0 ]`, so the products stay in double
// precision the whole way. Rounding the two edges to a math array's element type
// first perturbs the result on all but 2.5% of triangles, and by as much as 1.8%
// relatively where the cross product cancels - which is exactly the thin sliver
// a picking ray is most likely to graze.
const edgeAB = [ 0, 0, 0 ];
const edgeAC = [ 0, 0, 0 ];

/** Carbon GetRaycastStack (TriGeometryRes.cpp:1628-1632): the BVH traversal stack, one per thread; JavaScript has one. */
const raycastStack = [];

/** Scratch for GetIntersectionPoints: the hit triangle's two edges. */
const vec3_0 = vec3.create();
const vec3_1 = vec3.create();

/**
 * A payload bounds object as Carbon's `std::pair<Vector3, Vector3>`: a new `[min, max]` pair of
 * three-element arrays; zeros when there are no bounds.
 *
 * @param {{min: ArrayLike<number>, max: ArrayLike<number>}|null} bounds
 * @returns {Array<number[]>}
 */
function boundsPair(bounds)
{
  if (!bounds) return [ [ 0, 0, 0 ], [ 0, 0, 0 ] ];
  return [
    [ bounds.min[0], bounds.min[1], bounds.min[2] ],
    [ bounds.max[0], bounds.max[1], bounds.max[2] ]
  ];
}

/** The shared GR2 projection's channel names for Granny vertex members (formats/gr2/core/shared.js). */
const GRANNY_CHANNEL_NAMES = {
  Position: "position", BoneIndices: "blendIndice", Tangent: "tangent", Normal: "normal",
  TextureCoordinates0: "texcoord0", TextureCoordinates1: "texcoord1", Binormal: "binormal", BoneWeights: "blendWeight"
};

/** Bytes and float reader per Granny member type, dequantized as the shared GR2 projection does. */
const GRANNY_DEQUANTIZE = {
  10: [ 4, (view, offset) => view.getFloat32(offset, true) ],
  11: [ 1, (view, offset) => view.getInt8(offset) ],
  12: [ 1, (view, offset) => view.getUint8(offset) ],
  13: [ 1, (view, offset) => view.getInt8(offset) * Math.fround(1 / 127) ],
  14: [ 1, (view, offset) => view.getUint8(offset) * Math.fround(1 / 255) ],
  15: [ 2, (view, offset) => view.getInt16(offset, true) ],
  16: [ 2, (view, offset) => view.getUint16(offset, true) ],
  17: [ 2, (view, offset) => view.getInt16(offset, true) * Math.fround(1 / 32767) ],
  18: [ 2, (view, offset) => view.getUint16(offset, true) * Math.fround(1 / 65535) ],
  19: [ 4, (view, offset) => view.getInt32(offset, true) ],
  20: [ 4, (view, offset) => view.getUint32(offset, true) ],
  21: [ 2, (view, offset) => HalfToFloat(view.getUint16(offset, true)) ]
};

/**
 * IEEE half to float.
 *
 * @param {number} h Half bits.
 * @returns {number} The value.
 */
function HalfToFloat(h)
{
  const sign = h & 0x8000 ? -1 : 1, exponent = (h >> 10) & 0x1f, fraction = h & 0x3ff;
  if (exponent === 0) return sign * fraction * 2 ** -24;
  if (exponent === 31) return fraction ? NaN : sign * Infinity;
  return sign * (1 + fraction / 1024) * 2 ** (exponent - 15);
}

/**
 * Whether a position element is FLOAT32_3 or FLOAT32_4, which the morph scans read with getFloat32 directly, as
 * ConvertDataToVector3 reads them, instead of through its type switch at every vertex.
 *
 * @param {string} declType The element's data type name.
 * @returns {boolean} Whether it is a 32-bit float position.
 */
function IsFloat32Position(declType)
{
  return declType === "FLOAT32_3" || declType === "FLOAT32_4";
}

/**
 * Resource record that owns geometry payload facts (meshes, optional
 * skeletons and animations) and LOD-force metadata. Device buffers and vertex
 * declarations are allocated through the abstraction layer.
 *
 * Geometry inspection composes the generic math supplied by the runtime global layer
 * with resource-specific payload traversal.
 */

export class TriGeometryRes extends BlueAsyncRes
{
  /**
   * g_eveIsAudioOcclusionGeometryEnabled (TriGeometryRes.cpp:24-25): the "eveIsAudioOcclusionGeometryEnabled"
   * setting.
   */
  @be.setting({
    name: "eveIsAudioOcclusionGeometryEnabled",
    category: SettingCategory.AUDIO
  })
  static eveIsAudioOcclusionGeometryEnabled = false;

  /**
   * g_eveAudioOcclusionLodFallback (TriGeometryRes.cpp:27-29): meshes without an authored audio
   * occlusion mesh use their lowest LOD instead. The "eveAudioOcclusionLodFallback" setting.
   */
  @be.setting({
    name: "eveAudioOcclusionLodFallback",
    category: SettingCategory.AUDIO,
    applies: SettingApplies.LOAD
  })
  static eveAudioOcclusionLodFallback = true;

  /**
   * g_grannyDeprecationLevel (TriGeometryRes.cpp:31-32): how HandleGrannyDeprecation reports a Granny load, a
   * GrannyDeprecationLevel. The "grannyDeprecationLevel" setting.
   */
  @be.setting({
    name: "grannyDeprecationLevel",
    category: SettingCategory.RESOURCES
  })
  static grannyDeprecationLevel = GrannyDeprecationLevel.LOG_ERROR_AND_ASSERT;

  /**
   * Ours: a geometry load keeps one LOD of each mesh, the first the device's minimum model LOD leaves, so no mesh
   * switches LOD. The "geometryFirstLodOnly" setting; a geometry loaded before it changed keeps its LODs until it
   * loads again. Carbon pins one LOD per resource with `forceLod` and `forcedLodIndex` (TriGeometryRes.h:407-408),
   * after loading them all.
   */
  @meta.setting({
    name: "geometryFirstLodOnly",
    category: SettingCategory.RESOURCES,
    applies: SettingApplies.LOAD
  })
  static firstLodOnly = false;

  /**
   * Carbon's free HandleGrannyDeprecation (TriGeometryRes.cpp:45-65): reports a Granny load at the
   * "grannyDeprecationLevel" setting's level.
   *
   * @adapted CCP_ASSERT_M is a debug-build check, compiled out of the release build, so LOG_ERROR_AND_ASSERT logs as
   *   LOG_ERROR does and an unknown level does nothing.
   * @param {string} path The resource path.
   * @returns {void}
   * @carbon
   */
  static HandleGrannyDeprecation(path)
  {
    switch (TriGeometryRes.grannyDeprecationLevel)
    {
      case GrannyDeprecationLevel.DO_NOTHING:
        break;
      case GrannyDeprecationLevel.LOG_ERROR:
      case GrannyDeprecationLevel.LOG_ERROR_AND_ASSERT:
        CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "Don't load granny! Use CMF! Tried to load: %s", path);
        break;
      default:
        break;
    }
  }

  /**
   * Ours: the options the load reads a granny file with, set to read its file info, as Carbon's load does
   * (GrannyGetFileInfo).
   *
   * @type {object}
   */
  static formatOptions = { grannyFileInfo: true };

  /**
   * Ours: the reader the load reads a granny file with, made by `getReader` from geometryio's gr2 format.
   *
   * @type {object|null}
   */
  static format = null;

  /**
   * Ours: the reader the load reads a `.cmf` file with, as Carbon's DoLoad reads one with ReadCMFFile
   * (TriGeometryRes.cpp:571-596), made by `getReader` from geometryio's cmf format.
   *
   * @type {object|null}
   */
  static cmfFormat = null;

  /**
   * Ours: this class's reader for a geometry extension, made from the format geometryio has for it at its first use
   * and kept, so every load shares one reader and its parse cache.
   *
   * @param {string} extension "cmf" or "gr2".
   * @returns {object} The reader.
   */
  static getReader(extension)
  {
    if (extension === "cmf") return this.cmfFormat ??= new (GeometryIO.getGeometryHandler("cmf"))();
    return this.format ??= new (GeometryIO.getGeometryHandler("gr2"))(this.formatOptions);
  }

  /**
   * The CMF data each Granny payload reads as, keyed by the payload, so a replaced or released payload never reuses
   * another's channels and a drag never converts a mesh again.
   *
   * @type {WeakMap<object, CmfGraph>}
   */
  static _canonicalMorphSources = new WeakMap();

  /**
   * The CMF data a Granny payload reads as: one projection per payload, made at its first use and shared by every
   * reader, as Carbon's geometries share their resource's data (TriGeometryRes.cpp:1302-1344). The blendshape bake
   * reads it and PrepareFromGrannyRes sets each geometry up from it; no reader writes it. The JS geometry cannot read
   * the Granny projection itself (its granny_file_info overload of SetupMeshes is not ported), so it reads this.
   *
   * @param {object} payload The decoded Granny projection, `TriGrannyRes.GetGrannyFile()`.
   * @returns {CmfGraph} Its CMF data.
   */
  static canonicalMorphSource(payload)
  {
    let source = TriGeometryRes._canonicalMorphSources.get(payload);
    if (source === undefined)
    {
      source = CjsCmfFormat.loadShared(payload);
      TriGeometryRes._canonicalMorphSources.set(payload, source);
    }
    return source;
  }

  /**
   * Carbon: TriGeometryRes::CreateLodFromCMFMesh (trinity/trinity/Resources/TriGeometryRes.cpp:2019-2140).
   * Channels and index groups are taken from the LOD when it carries its own and
   * from the mesh otherwise, because a single-LOD payload keeps them only on the
   * mesh. The declaration is always the mesh's: a LOD varies which triangles it
   * draws, not what a vertex is.
   *
   * @adapted our worker payload is deinterleaved; repack it and align the stride
   *   for WebGPU before the existing allocation path consumes it.
   *   Packs one LOD of a decoded mesh into interleaved vertex bytes and an index
   *   buffer.
   * @param {object} mesh Decoded mesh carrying `decl` and channels.
   * @param {number} [lodIndex] Which LOD to pack.
   * @returns {{decl: Array<object>, vertex: object, index: object|null}}
   * @throws {Error} When the mesh has no declaration to pack against.
   */
  static packLodGeometry(mesh, lodIndex = 0)
  {
    const decl = mesh.decl ?? mesh.vertexElements;

    if (!decl || !decl.length)
    {
      throw new Error("Cannot pack geometry: the mesh carries no vertex declaration");
    }

    const lod = mesh.lods ? mesh.lods[lodIndex] : undefined;
    const channels = (lod ? lod.vertex : undefined) ?? mesh.vertex ?? {};

    const vertex = AlignStride(CjsCmfFormat.packVertexBuffer(decl, channels));

    return { decl, vertex, index: TriGeometryRes.packLodIndices(mesh, lodIndex) };
  }

  /**
   * Pads a vertex buffer's stride to WebGPU's four-byte alignment (AlignStride).
   *
   * Shared by the CMF and Granny allocation paths.
   *
   * @param {{bytes: Uint8Array, stride: number, count: number}} packed Vertex bytes.
   * @returns {{bytes: Uint8Array, stride: number, count: number}} The input when already aligned.
   */
  static alignStride(packed)
  {
    return AlignStride(packed);
  }

  /**
   * Carbon: TriGeometryRes::CreateLodFromCMFMesh (trinity/trinity/Resources/TriGeometryRes.cpp:2055-2076).
   *
   * @adapted our deinterleaved payload needs packing before native-style buffer allocation.
   *   Packs one LOD's index buffer alone, from the same LOD-then-mesh sources
   *   packLodGeometry uses; the wireframe edge build reads it without repacking
   *   the vertices.
   * @param {object} mesh Decoded mesh.
   * @param {number} [lodIndex] Which LOD to pack.
   * @returns {{bytes: Uint8Array, format: string, count: number}|null} Null when the LOD has no indices.
   */
  static packLodIndices(mesh, lodIndex = 0)
  {
    const lod = mesh.lods ? mesh.lods[lodIndex] : undefined;
    const lodGroups = lod ? lod.indices : undefined;
    const groups = lodGroups ?? mesh.indices ?? null;
    const indexBuffer = (lod ? lod.indexBuffer : undefined) ?? (lodGroups ? null : mesh.indexBuffer) ?? null;
    const packedIndices = groups || indexBuffer ? CjsCmfFormat.packIndexBuffer(groups, indexBuffer) : null;

    return packedIndices && packedIndices.count > 0
      ? { bytes: packedIndices.bytes, format: packedIndices.stride === 4 ? "uint32" : "uint16", count: packedIndices.count }
      : null;
  }

  /** m_forceLod (bool) [READWRITE] */
  forceLod = false;
  /** m_forcedLodIndex (int32_t) [READWRITE] */
  forcedLodIndex = -1;
  /** m_name (std::string) [READWRITE] */
  name = "";

  /** m_bvh.geometry (Tr2RaycastGeometryResPtr) @carbon */
  _raycastGeometry = null;

  /** m_bvh.sessions (int32_t) @carbon */
  _raycastUsers = 0;


  /**
   * m_useCMF - which reader loaded this resource; Carbon starts true (cpp:210).
   *
   * @carbon
   */
  _useCMF = true;

  /** m_pGrannyFile - the gr2 read ReadGrannyFile kept, or null. */
  _grannyFile = null;

  /**
   * m_sourceGranny: the TriGrannyRes PrepareFromGrannyRes set this up from, whose data it shares
   * (TriGeometryRes.h:389, cpp:1340). A plain reference to the object, not a resMan owner link.
   *
   * @type {TriGrannyRes|null}
   * @carbon
   */
  _sourceGranny = null;


  /**
   * m_memoryUse: what `GetMemoryUsage` reports. Each LOD adds its buffers when
   * its allocations are made (CreateLodAllocations).
   *
   * @carbon
   */
  _memoryUse = 0;


  /**
   * m_meshes: the mesh records SetupMeshes builds, one per mesh (TriGeometryRes.h).
   *
   * @carbon
   */
  _meshes = [];

  /**
   * m_skeletons: the skeleton records SetupSkeletons builds (TriGeometryRes.h).
   *
   * @carbon
   */
  _skeletons = [];

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; TriGeometryRes.h:261-265).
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
   * Carbon SetupMeshes, which overloads on `const cmf::Data&` (cpp:855) and
   * `granny_file_info*` (cpp:953). Routes CMF data to SetupMeshes__CmfData;
   * engine code calls the specific name.
   *
   * @adapted the Granny overload is not ported yet: a Granny file info throws.
   * @param {object} payload Decoded CMF data.
   * @returns {boolean} Whether the mesh records were installed.
   * @throws {Error} For a Granny file info.
   * @carbon
   */
  SetupMeshes(payload)
  {
    if (payload.grannyFileFormatRevision !== undefined)
    {
      throw new Error("TriGeometryRes.SetupMeshes: the granny_file_info overload (cpp:953) is not ported yet.");
    }
    return this.SetupMeshes__CmfData(payload);
  }

  /**
   * Carbon SetupMeshes( const cmf::Data& ) (TriGeometryRes.cpp:855-950): builds
   * one TriGeometryResMeshData per mesh, with its LODs and areas.
   *
   * @adapted the payload is also kept whole as `_cmfData` (Carbon's
   *   m_cmfContents), where readers of vertices and indices find them, as
   *   Carbon's CMF branches read m_cmfContents. The records follow the payload shapes the reader and the
   *   tests produce: a mesh with no `lods` is its own only LOD; an area takes its
   *   name, flags and bounds from the mesh area and its range from the LOD area,
   *   under either the CMF or the Carbon field name, and so does a LOD's
   *   screen size: the CMF `threshold` as Carbon reads it (cpp:905), or a
   *   payload's own `maxScreenSize`. Two fields keep our values rather than
   *   Carbon's: the sphere is the payload's (Carbon: from the bounds box,
   *   cpp:874-875), and the declaration handle and
   *   stride are set when a LOD is first allocated (Carbon: here, cpp:863-865,
   *   from the CMF stride; ours is packed and aligned then). The minimum model
   *   LOD is read from minimumModelLOD.js, where TriDevice keeps it; with the
   *   "geometryFirstLodOnly" setting (ours) a mesh keeps the first LOD it loads and no other.
   * @param {object} payload Decoded CMF data.
   * @returns {boolean} Whether the mesh records were installed.
   * @carbon
   */
  SetupMeshes__CmfData(payload)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "TriGeometryRes::SetupMeshes");
    try
    {
      if (this._raycastUsers !== 0) throw new Error("TriGeometryRes data cannot change during an active raycast session.");
      assertResourcePayloadObject("TriGeometryRes", payload);
      assertResourcePayloadArray("TriGeometryRes", payload, "meshes");
      for (const field of [ "skeletons", "animations" ])
      {
        if (payload[field] !== undefined && !Array.isArray(payload[field]))
        {
          throw resourcePayloadError("TriGeometryRes", "Expected an array when provided.", field);
        }
      }
      this._OnShutdown();
      this._raycastGeometry = null;

      // cpp:863: the LODs finer than the device's minimum model LOD are not loaded.
      const minimumLOD = minimumModelLOD;

      this._cmfData = payload;
      this._meshes = payload.meshes.map(cmfMesh => TriGeometryRes._BuildMeshRecord(cmfMesh, minimumLOD));
      return true;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * One mesh record from one CMF mesh: the loop body of Carbon SetupMeshes(
   * const cmf::Data& ) (TriGeometryRes.cpp:867-946).
   *
   * Split out of SetupMeshes__CmfData so the loop reads as Carbon's.
   *
   * @param {object} cmfMesh Decoded CMF mesh.
   * @param {number} minimumLOD The device's minimum model LOD: the first LOD loaded, clamped to the mesh's last.
   * @returns {TriGeometryResMeshData} The mesh record.
   */
  static _BuildMeshRecord(cmfMesh, minimumLOD)
  {
    const mesh = new TriGeometryResMeshData();
    mesh.name = cmfMesh.name ?? "";
    // Unknown until the first allocation sets it (see the method's @adapted note).
    mesh.vertexDeclarationHandle = 0xFFFFFFFF;

    const bounds = TriGeometryRes.getBounds(cmfMesh);
    if (bounds)
    {
      vec3.copy(mesh.minBounds, bounds.min);
      vec3.copy(mesh.maxBounds, bounds.max);
    }
    const sphere = TriGeometryRes.getSphere(cmfMesh);
    if (sphere) vec4.copy(mesh.boundingSphere, sphere);

    mesh.jointBindings = (cmfMesh.boneBindings ?? []).map(joint =>
    {
      const binding = new TriJointBinding();
      binding.name = joint.name ?? "";
      const jointBounds = TriGeometryRes.getBounds(joint);
      if (jointBounds)
      {
        vec3.copy(binding.obbMin, jointBounds.min);
        vec3.copy(binding.obbMax, jointBounds.max);
      }
      return binding;
    });

    const targets = cmfMesh.morphTargets ? cmfMesh.morphTargets.targets : [];
    const cmfLods = cmfMesh.lods && cmfMesh.lods.length ? cmfMesh.lods : [ cmfMesh ];
    mesh.lods = [];
    // cpp:893-895: ClampInt( minimumLOD, 0, lods.size() - 1 ), then the LODs from there; only that one with
    // "geometryFirstLodOnly" (ours).
    const firstLodIndex = Math.min(Math.max(minimumLOD, 0), cmfLods.length - 1);
    const lastLodIndex = TriGeometryRes.firstLodOnly ? firstLodIndex : cmfLods.length - 1;
    for (let i = firstLodIndex; i <= lastLodIndex; i++)
    {
      const cmfLod = cmfLods[i];
      const lod = new TriGeometryResLodData();
      lod.mesh = mesh;
      lod.grannyMeshIndex = -1;
      lod.name = mesh.name;
      lod.maxScreenSize = cmfLod.threshold !== undefined ? Math.fround(cmfLod.threshold) : cmfLod.maxScreenSize ?? 0;
      lod.vertexCount = TriGeometryRes._GetLodVertexCount(cmfMesh, cmfLod);
      lod.primitiveCount = TriGeometryRes.getLodPrimitiveCount(cmfLod);
      lod.uvDensities = Array.from(cmfMesh.uvDensities ?? []);
      lod.areas = (cmfLod.areas ?? []).map((cmfLodArea, groupIndex) =>
      {
        const cmfMeshArea = (cmfMesh.areas ? cmfMesh.areas[groupIndex] : undefined) ?? cmfLodArea;
        const area = new TriGeometryResAreaData();
        area.name = cmfMeshArea.name ?? "";
        area.firstIndex = TriGeometryRes.getAreaFirstIndex(cmfLodArea);
        area.primitiveCount = TriGeometryRes.getAreaPrimitiveCount(cmfLodArea);
        area.isSkinned = Boolean(cmfMeshArea.affectedByBones);
        area.isMorphed = Boolean(cmfMeshArea.affectedByMorphTargets);
        const areaBounds = TriGeometryRes.getBounds(cmfMeshArea);
        if (areaBounds)
        {
          vec3.copy(area.minBounds, areaBounds.min);
          vec3.copy(area.maxBounds, areaBounds.max);
        }
        return area;
      });
      // Carbon fills these while building the LOD's buffers (cpp:2110-2134 for CMF, :2260-2293 for Granny): the target
      // names less the exporter's "Shape" suffix, a cleared baked flag per target, and the deformation amount, the CMF
      // target's maxDisplacement (for Granny, the largest morph-to-base distance, which the gr2 conversion has
      // already reduced to the same maxDisplacement). They are filled here, at load, because the buffers are built at
      // the first draw and GetBounds reads the amounts before it.
      lod.morphTargetNames = targets.map(target => TriGeometryRes.stripShapeSuffix(target.name));
      lod.isBakedMorphTarget = targets.map(() => false);
      lod.morphTargetDeformationAmounts = targets.map(target => target.maxDisplacement);
      lod.originalLodIndex = i;
      mesh.lods.push(lod);
    }

    let lodMask = 0;
    for (const lod of mesh.lods) lodMask |= 1 << lod.originalLodIndex;
    mesh.lodMask = lodMask >>> 0;
    return mesh;
  }

  /**
   * A CMF LOD's vertex count: Carbon's `GetStreamElementCount( cmfLod.vb )`
   * (TriGeometryRes.cpp:907) where the payload keeps the buffer view, otherwise
   * the decoded position channel's count.
   *
   * Our payload may hold decoded channels instead of a buffer view.
   *
   * @param {object} cmfMesh Decoded CMF mesh.
   * @param {object} cmfLod Decoded LOD, or the mesh when it is its own LOD.
   * @returns {number} Vertex count; 0 when the payload holds no vertices.
   */
  static _GetLodVertexCount(cmfMesh, cmfLod)
  {
    if (cmfLod.vertexCount !== undefined) return cmfLod.vertexCount;
    if (cmfLod.vb && cmfLod.vb.stride > 0) return Math.floor(cmfLod.vb.size / cmfLod.vb.stride);
    if (cmfMesh.vertexCount !== undefined) return cmfMesh.vertexCount;
    const positions = (cmfLod.vertex ? cmfLod.vertex.position : undefined) ?? (cmfMesh.vertex ? cmfMesh.vertex.position : undefined);
    return TriGeometryRes.getPositionCount(positions ?? null);
  }

  /**
   * Carbon SetupMeshes( granny_file_info* ) (TriGeometryRes.cpp:953-1184): one mesh record per main
   * mesh, each Granny LOD mesh folded into the mesh its MeshBoundsInfo names (`sourceMeshIndex`) at
   * its `maxScreenSize`, with the authored bounds and UV densities, area names from the material
   * bindings, and each mesh's LODs sorted from the largest screen size down.
   *
   * @adapted the file info is the GR2 reader's granny_file_info view (vertex arrays as their bytes and
   *   reflected type), and MeshBoundsInfo is read from the reflected ExtendedData by Carbon's member
   *   names rather than through GrannyConvertTree. The minimum model LOD is read from minimumModelLOD.js,
   *   where TriDevice keeps it; with the "geometryFirstLodOnly" setting (ours) a mesh keeps the first LOD
   *   the minimum leaves and no other.
   * @param {object} gi The granny_file_info.
   * @returns {boolean} False when a mesh has no primary vertex data or topology.
   * @carbon
   */
  SetupMeshes__GrannyFileInfo(gi)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "TriGeometryRes::SetupMeshes");
    try
    {
      if (this._raycastUsers !== 0) throw new Error("TriGeometryRes data cannot change during an active raycast session.");
      this._OnShutdown();
      this._raycastGeometry = null;

      const meshes = [];
      // Used by LOD meshes to find the model they belong to.
      const grannyMeshIndexToMeshMap = new Array(gi.Meshes.length).fill(null);

      for (let meshIndex = 0; meshIndex < gi.Meshes.length; ++meshIndex)
      {
        const grannyMesh = gi.Meshes[meshIndex];

        if (!grannyMesh || !grannyMesh.PrimaryVertexData || !grannyMesh.PrimaryTopology)
        {
          CcpLog.CCP_LOGWARN("Trying to load geometry with no primary vertex data and/or topology");
          return false;
        }

        const vertexDefinition = BuildFromGrannyVertexDecl(grannyMesh.PrimaryVertexData.Vertices.type);
        const vertexDeclarationHandle = Tr2EffectStateManager.getVertexDeclarationHandle(vertexDefinition);
        const bytesPerVertex = vertexDefinition.nextOffset[0];

        // Look for mesh bounds info in the Granny file.
        const extended = grannyMesh.ExtendedData;
        const mbi = extended && extended.typeName === "MeshBoundsInfo" ? extended : null;

        // GrannyConvertTree zero-fills members an older MeshBoundsInfo lacks (cpp:986).
        const mbiMaxScreenSize = mbi ? mbi.maxScreenSize ?? 0 : 0;
        let mesh = null;
        let maxScreenSize = Infinity;
        const mainLod = !mbi || mbiMaxScreenSize <= 0;

        if (!mainLod)
        {
          // We are an LOD of an existing mesh. Add ourselves to it.
          mesh = grannyMeshIndexToMeshMap[mbi.sourceMeshIndex ?? 0];
          if (mesh.vertexDeclarationHandle !== vertexDeclarationHandle || mesh.bytesPerVertex !== bytesPerVertex) continue;
          maxScreenSize = mbiMaxScreenSize;
        }
        else
        {
          // We are the main LOD of a mesh, so we need to create a new mesh.
          mesh = new TriGeometryResMeshData();
          mesh.name = grannyMesh.Name ?? "";
          vec3.set(mesh.minBounds, Infinity, Infinity, Infinity);
          vec3.set(mesh.maxBounds, -Infinity, -Infinity, -Infinity);
          vec4.set(mesh.boundingSphere, 0, 0, 0, 0);
          mesh.vertexDeclarationHandle = vertexDeclarationHandle;
          mesh.bytesPerVertex = bytesPerVertex;
          mesh.jointBindings = (grannyMesh.BoneBindings ?? []).map(source =>
          {
            const binding = new TriJointBinding();
            binding.name = source.BoneName ?? "";
            vec3.copy(binding.obbMin, source.OBBMin);
            vec3.copy(binding.obbMax, source.OBBMax);
            return binding;
          });
          mesh.lods = [];
          meshes.push(mesh);
        }

        // A LOD mesh references the granny mesh index of its "parent" mesh.
        grannyMeshIndexToMeshMap[meshIndex] = mesh;

        const lod = new TriGeometryResLodData();
        lod.mesh = mesh;
        lod.grannyMeshIndex = meshIndex;
        lod.name = grannyMesh.Name ?? "";
        lod.maxScreenSize = maxScreenSize;
        lod.vertexCount = grannyMesh.PrimaryVertexData.Vertices.count;
        lod.primitiveCount = 0;
        this._SetupGrannyMorphTables(lod, grannyMesh);

        if (mbi)
        {
          // The UV densities, if available, are used for texture streaming.
          if (mbi.uvDensities && mbi.uvDensities.length) lod.uvDensities = Array.from(mbi.uvDensities);
          if (mainLod && mbi.bounds) TriGeometryRes._BoundingBoxUpdate(mesh.minBounds, mesh.maxBounds, mbi.bounds.min, mbi.bounds.max);
        }

        const topology = grannyMesh.PrimaryTopology;
        lod.areas = topology.Groups.map((group, groupIndex) =>
        {
          const area = new TriGeometryResAreaData();
          const binding = grannyMesh.MaterialBindings ? grannyMesh.MaterialBindings[group.MaterialIndex] : null;
          area.name = binding && binding.Material ? binding.Material.Name ?? "" : "";
          area.firstIndex = group.TriFirst * 3;
          area.primitiveCount = group.TriCount;
          lod.primitiveCount += area.primitiveCount;
          area.isSkinned = this.IsAreaSkinned(area, grannyMesh, gi, bytesPerVertex);
          area.isMorphed = this.IsAreaMorphed(area, grannyMesh, gi);
          // Carbon asserts the MeshBoundsInfo covers every area (cpp:1129); one that does not is read from the vertices.
          const areaInfo = mbi && mbi.areaInfo ? mbi.areaInfo[groupIndex] : null;
          if (areaInfo)
          {
            vec3.copy(area.minBounds, areaInfo.bounds.min);
            vec3.copy(area.maxBounds, areaInfo.bounds.max);
          }
          else
          {
            this.DetermineAreaBoundsAndVertCount(area, grannyMesh, bytesPerVertex);
            // An area without vertices has an invalid box, so it is not included.
            if (mainLod && area.primitiveCount)
            {
              TriGeometryRes._BoundingBoxUpdate(mesh.minBounds, mesh.maxBounds, area.minBounds, area.maxBounds);
            }
          }
          return area;
        });

        mesh.lods.push(lod);
      }

      // cpp:1157-1184: each mesh's LODs sorted from the largest screen size down and numbered, the finer ones the
      // device's minimum model LOD names dropped, and the mask made from those left.
      const minimumLOD = minimumModelLOD;
      for (const mesh of meshes)
      {
        mesh.lods.sort((a, b) => b.maxScreenSize - a.maxScreenSize);
        for (let index = 0; index < mesh.lods.length; index++) mesh.lods[index].originalLodIndex = index;

        if (minimumLOD > 0)
        {
          const toRemove = Math.min(minimumLOD, mesh.lods.length - 1);
          if (toRemove > 0) mesh.lods.splice(0, toRemove);
        }
        // Ours: "geometryFirstLodOnly" keeps the first LOD left and no other.
        if (TriGeometryRes.firstLodOnly && mesh.lods.length > 1) mesh.lods.length = 1;

        let lodMask = 0;
        for (let index = 0; index < mesh.lods.length; index++) lodMask |= 1 << mesh.lods[index].originalLodIndex;
        mesh.lodMask = lodMask >>> 0;
      }

      this._cmfData = null;
      this._meshes = meshes;
      return true;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * A Granny LOD's morph tables, which Carbon fills while building its buffers (CreateLodFromGrannyMesh,
   * TriGeometryRes.cpp:2260-2293): each target's ScalarName less the exporter's "Shape" suffix, a
   * cleared baked flag, and CalculateMorphDeformationAmount (cpp:2008-2023), the largest distance a
   * target moves a vertex, each read through its own declaration.
   *
   * @adapted filled at load, as the CMF branch's are, because GetBounds reads the amounts before the
   *   buffers exist (they are built at the first draw).
   * @adapted float positions are read directly, the type picked once per target; the values are ConvertDataToVector3's.
   * @param {TriGeometryResLodData} lod LOD record, updated.
   * @param {object} grannyMesh Granny mesh.
   */
  _SetupGrannyMorphTables(lod, grannyMesh)
  {
    const targets = grannyMesh.MorphTargets ?? [];
    lod.morphTargetNames = targets.map(target => TriGeometryRes.stripShapeSuffix(target.ScalarName ?? ""));
    lod.isBakedMorphTarget = targets.map(() => false);
    if (!targets.length)
    {
      lod.morphTargetDeformationAmounts = [];
      return;
    }
    const baseData = TriGeometryRes._InitMorphToBaseData(BuildFromGrannyVertexDecl(grannyMesh.PrimaryVertexData.Vertices.type));
    const base = grannyMesh.PrimaryVertexData.Vertices;
    const baseView = new DataView(base.bytes.buffer, base.bytes.byteOffset, base.bytes.byteLength);
    const vertex = [ 0, 0, 0 ], morphVertex = [ 0, 0, 0 ];
    lod.morphTargetDeformationAmounts = targets.map(target =>
    {
      const morphData = TriGeometryRes._InitMorphToBaseData(BuildFromGrannyVertexDecl(target.VertexData.Vertices.type));
      const morph = target.VertexData.Vertices;
      const morphView = new DataView(morph.bytes.buffer, morph.bytes.byteOffset, morph.bytes.byteLength);
      const baseOffset = baseData.positionByteOffset, baseStride = baseData.bytesPerVertex;
      const morphOffset = morphData.positionByteOffset, morphStride = morphData.bytesPerVertex;
      const dataIsDeltas = target.DataIsDeltas, count = base.count;
      let maxAmount = 0;

      // Both positions FLOAT32_3 or FLOAT32_4: a loop of its own reads them with getFloat32, as ConvertDataToVector3
      // does, without its type switch on every vertex; any other type takes Carbon's read.
      if (IsFloat32Position(baseData.declType) && IsFloat32Position(morphData.declType))
      {
        for (let index = 0; index < count; index++)
        {
          const b = baseOffset + index * baseStride, m = morphOffset + index * morphStride;
          let x = morphView.getFloat32(m, true), y = morphView.getFloat32(m + 4, true), z = morphView.getFloat32(m + 8, true);
          if (!dataIsDeltas)
          {
            x -= baseView.getFloat32(b, true);
            y -= baseView.getFloat32(b + 4, true);
            z -= baseView.getFloat32(b + 8, true);
          }
          maxAmount = Math.max(maxAmount, x * x + y * y + z * z);
        }
      }
      else
      {
        for (let index = 0; index < count; index++)
        {
          ConvertDataToVector3(baseData.declType, baseView, baseOffset + index * baseStride, vertex);
          ConvertDataToVector3(morphData.declType, morphView, morphOffset + index * morphStride, morphVertex);
          let x = morphVertex[0], y = morphVertex[1], z = morphVertex[2];
          if (!dataIsDeltas)
          {
            x -= vertex[0];
            y -= vertex[1];
            z -= vertex[2];
          }
          maxAmount = Math.max(maxAmount, x * x + y * y + z * z);
        }
      }
      return Math.fround(Math.sqrt(maxAmount));
    });
  }

  /**
   * Carbon BoundingBoxUpdate with a box: grows min/max to include another box.
   *
   * Carbon's math helper, kept beside its callers.
   *
   * @param {vec3} min Box minimum, updated.
   * @param {vec3} max Box maximum, updated.
   * @param {ArrayLike<number>} otherMin Other minimum.
   * @param {ArrayLike<number>} otherMax Other maximum.
   */
  static _BoundingBoxUpdate(min, max, otherMin, otherMax)
  {
    for (let axis = 0; axis < 3; axis++)
    {
      if (otherMin[axis] < min[axis]) min[axis] = otherMin[axis];
      if (otherMax[axis] > max[axis]) max[axis] = otherMax[axis];
    }
  }

  /**
   * A Granny mesh's index array as Carbon reads it: Indices16 as unsigned 16-bit when present,
   * otherwise the 32-bit Indices.
   *
   * The reader reflects Indices16 as Int16 members; Carbon reads the storage as granny_uint16.
   *
   * @param {object} grannyMesh Granny mesh.
   * @returns {Uint16Array|Int32Array} The index array.
   */
  static grannyIndices(grannyMesh)
  {
    const { Indices16, Indices } = grannyMesh.PrimaryTopology;
    if (Indices16 && Indices16.length) return new Uint16Array(Indices16.buffer, Indices16.byteOffset, Indices16.length); // alloc: view of the file's indices
    return Indices;
  }

  /**
   * Carbon GetVertexComponentOffset (TriGeometryRes.cpp:377-400): the byte offset of a named member
   * in a Granny mesh's vertex, or -1.
   *
   * @implemented
   * @param {object} grannyMesh Granny mesh.
   * @param {string} componentName Granny member name.
   * @returns {number} Offset, or -1.
   * @carbon
   */
  GetVertexComponentOffset(grannyMesh, componentName)
  {
    let offset = 0;
    for (const member of grannyMesh.PrimaryVertexData.Vertices.type)
    {
      if (member.name === componentName) return offset;
      offset += GrannyGetTotalTypeSize(member);
    }
    return -1;
  }

  /**
   * Carbon DetermineAreaBoundsAndVertCount (TriGeometryRes.cpp:676-713): an area's box from the
   * positions its triangles reference.
   *
   * @implemented
   * @param {TriGeometryResAreaData} area Area, updated.
   * @param {object} grannyMesh Granny mesh.
   * @param {number} bytesPerVertex Vertex stride.
   * @carbon
   */
  DetermineAreaBoundsAndVertCount(area, grannyMesh, bytesPerVertex)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "TriGeometryRes::DetermineAreaBoundsAndVertCount");
    const { positionOffset, positionType } = GetVertexPositionOffsetAndType(grannyMesh);
    vec3.set(area.minBounds, Infinity, Infinity, Infinity);
    vec3.set(area.maxBounds, -Infinity, -Infinity, -Infinity);
    const indices = TriGeometryRes.grannyIndices(grannyMesh);
    const position = [ 0, 0, 0 ];
    for (let vIx = 0; vIx < area.primitiveCount * 3; ++vIx)
    {
      GetMeshVertexPosition(grannyMesh, indices[vIx + area.firstIndex], position, bytesPerVertex, positionOffset, positionType);
      TriGeometryRes._BoundingBoxUpdate(area.minBounds, area.maxBounds, position, position);
    }
    TelemetryZone.end(zone);
  }

  /**
   * Carbon IsAreaSkinned (TriGeometryRes.cpp:716-798): whether any vertex of the area is bound to a
   * bone other than the root of the first model whose skeleton has more than one bone.
   *
   * @implemented
   * @param {TriGeometryResAreaData} area Area.
   * @param {object} grannyMesh Granny mesh.
   * @param {object} gi The granny_file_info.
   * @param {number} bytesPerVertex Vertex stride.
   * @returns {boolean} Whether the area is skinned.
   * @carbon
   */
  IsAreaSkinned(area, grannyMesh, gi, bytesPerVertex)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "TriGeometryRes::IsAreaSkinned");
    try
    {
      const boneIndexOffset = this.GetVertexComponentOffset(grannyMesh, "BoneIndices");
      // If there are no bone indices, we are done.
      if (boneIndexOffset === -1) return false;

      let rootBone = null;
      for (const model of gi.Models ?? [])
      {
        if (model.Skeleton && model.Skeleton.Bones.length > 1 && model.MeshBindings.length > 0)
        {
          rootBone = model.Skeleton.Bones[0].Name;
          break;
        }
      }
      const rootBoneIndex = rootBone === null ? -1
        : (grannyMesh.BoneBindings ?? []).findIndex(binding => binding.BoneName && binding.BoneName === rootBone);
      if (rootBoneIndex < 0) return true;

      const bytes = grannyMesh.PrimaryVertexData.Vertices.bytes;
      const indices = TriGeometryRes.grannyIndices(grannyMesh);
      for (let vIx = 0; vIx < area.primitiveCount * 3; ++vIx)
      {
        const base = indices[vIx + area.firstIndex] * bytesPerVertex + boneIndexOffset;
        for (let bone = 0; bone < 4; bone++)
        {
          // Found it attached to a bone, so return early.
          if (bytes[base + bone] !== rootBoneIndex) return true;
        }
      }
      // No vertex has a valid bone index.
      return false;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon IsAreaMorphed (TriGeometryRes.cpp:800-852): whether any morph target moves a vertex of
   * the area by more than sqrt(0.001).
   *
   * Carbon reads the delta flag from the first morph target for every target
   * (`myMesh->MorphTargets->DataIsDeltas`, cpp:823); so does this (quirk).
   *
   * @adapted float positions are read directly, the type picked once per call; the values are ConvertDataToVector3's.
   * @param {TriGeometryResAreaData} area Area.
   * @param {object} myMesh Granny mesh.
   * @param {object} _gi The granny_file_info (unused, as in Carbon).
   * @returns {boolean} Whether the area is morphed.
   * @carbon
   */
  IsAreaMorphed(area, myMesh, _gi)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "TriGeometryRes::IsAreaMorphed");
    try
    {
      const targets = myMesh.MorphTargets ?? [];
      if (targets.length === 0) return false;

      const EPSILON = Math.fround(0.001);
      const baseData = TriGeometryRes._InitMorphToBaseData(BuildFromGrannyVertexDecl(myMesh.PrimaryVertexData.Vertices.type));
      const morphData = TriGeometryRes._InitMorphToBaseData(BuildFromGrannyVertexDecl(targets[0].VertexData.Vertices.type));
      const dataIsDeltas = Boolean(targets[0].DataIsDeltas);
      const base = myMesh.PrimaryVertexData.Vertices.bytes;
      const baseView = new DataView(base.buffer, base.byteOffset, base.byteLength);
      const indices = TriGeometryRes.grannyIndices(myMesh);
      const vertex = [ 0, 0, 0 ], morphVertex = [ 0, 0, 0 ];

      // Both positions FLOAT32_3 or FLOAT32_4: a loop of its own reads them with getFloat32, as ConvertDataToVector3
      // does, without its type switch on every vertex; any other type takes Carbon's read.
      const floatPositions = IsFloat32Position(baseData.declType) && IsFloat32Position(morphData.declType);
      const baseOffset = baseData.positionByteOffset, baseStride = baseData.bytesPerVertex;
      const morphOffset = morphData.positionByteOffset, morphStride = morphData.bytesPerVertex;
      const first = area.firstIndex, count = area.primitiveCount * 3;

      for (let i = 0; i < targets.length; i++)
      {
        const morph = targets[i].VertexData.Vertices.bytes;
        const morphView = new DataView(morph.buffer, morph.byteOffset, morph.byteLength);
        if (floatPositions)
        {
          for (let vIx = 0; vIx < count; ++vIx)
          {
            const index = indices[vIx + first];
            const b = baseOffset + index * baseStride, m = morphOffset + index * morphStride;
            let x = morphView.getFloat32(m, true), y = morphView.getFloat32(m + 4, true), z = morphView.getFloat32(m + 8, true);
            if (!dataIsDeltas)
            {
              x -= baseView.getFloat32(b, true);
              y -= baseView.getFloat32(b + 4, true);
              z -= baseView.getFloat32(b + 8, true);
            }
            if (x * x + y * y + z * z > EPSILON) return true;
          }
        }
        else
        {
          for (let vIx = 0; vIx < count; ++vIx)
          {
            const index = indices[vIx + first];
            ConvertDataToVector3(baseData.declType, baseView, baseOffset + index * baseStride, vertex);
            ConvertDataToVector3(morphData.declType, morphView, morphOffset + index * morphStride, morphVertex);
            let x = morphVertex[0], y = morphVertex[1], z = morphVertex[2];
            if (!dataIsDeltas)
            {
              x -= vertex[0];
              y -= vertex[1];
              z -= vertex[2];
            }
            if (x * x + y * y + z * z > EPSILON) return true;
          }
        }
      }
      return false;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon InitMorphToBaseData (TriGeometryRes.cpp:146-155): a definition's stride and its POSITION 0
   * item's offset and type.
   *
   * Carbon's file-local helper, kept on its caller.
   *
   * @param {Tr2VertexDefinition} decl Vertex definition.
   * @returns {{bytesPerVertex: number, positionByteOffset: number, declType: string}} The data.
   */
  static _InitMorphToBaseData(decl)
  {
    const position = decl.items.find(item => item.usage === Tr2VertexUsageCode.POSITION && item.usageIndex === 0);
    return { bytesPerVertex: decl.nextOffset[0], positionByteOffset: position ? position.offset : 0,
      declType: position ? position.type : "DT_UNKNOWN_TYPE" };
  }

  /**
   * Carbon SetupSkeletons( granny_file_info* ) (TriGeometryRes.cpp:1212-1241): one skeleton record
   * per Granny skeleton, a joint per bone with its parent index and inverse world transform.
   *
   * @implemented
   * @param {object} gi The granny_file_info.
   * @carbon
   */
  SetupSkeletons__GrannyFileInfo(gi)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "TriGeometryRes::SetupSkeletons");
    this._skeletons = (gi.Skeletons ?? []).map(skel =>
    {
      const record = new TriGeometryResSkeletonData();
      record.name = skel.Name ?? "";
      record.joints = skel.Bones.map(bone =>
      {
        const joint = new TriGeometryResJointData();
        joint.name = bone.Name ?? "";
        joint.parentJoint = bone.ParentIndex >>> 0;
        // Granny's InverseWorld4x4, reflected in the file as InverseWorldTransform.
        mat4.copy(joint.inverseWorldTransform, bone.InverseWorldTransform);
        return joint;
      });
      return record;
    });
    TelemetryZone.end(zone);
  }

  /**
   * Explicitly release the LOD allocations owned by Carbon's resource destructor.
   *
   * @adapted explicit JS teardown replaces native destruction.
   * @returns {void}
   */
  _OnShutdown()
  {
    this.DestroyRayCaster();
    for (const mesh of this._meshes)
    {
      for (const lod of mesh.lods)
      {
        // wireframeIndexAllocation: the lazy edge list wireframe draws build
        // (TriGeometryResAllocations.CreateLodWireframeIndices).
        for (const field of [ "vertexAllocation", "indexAllocation", "reversedIndexAllocation", "wireframeIndexAllocation" ])
        {
          const allocation = lod[field];
          if (allocation && allocation._parent) allocation._parent.Free(allocation);
          lod[field] = null;
        }
        lod.allocationsValid = false;
        lod.reversedIndicesValid = false;
      }
    }
    this._ForgetGrannyFile();
    // TriGeometryRes.cpp:1860-1861.
    g_ccpStatistics_geometryResBytes.Add(-this._memoryUse);
    this._memoryUse = 0;
    this._cmfData = null;
    this._meshes = [];
    this._skeletons = [];
  }

  /**
   * Carbon: ~TriGeometryRes (trinity/trinity/Resources/TriGeometryRes.cpp:233-241): DestroyRayCaster,
   * ReleaseResources(TRISTORAGE_ALL) (cpp:515-528), ClearGrannyData and ClearCMFData; then the implicit release of
   * the m_sourceGranny smart pointer (TriGeometryRes.h:389).
   *
   * @adapted The family cleanup frees the LOD allocations, Granny file and CMF data in one step; unlike
   *   our ReleaseResources it does not announce a cached-data release, which Carbon's does not.
   * @returns {void}
   */
  _Destructor()
  {
    this.CancelPendingLoad();
    this._isGood = this._isPrepared = false;
    this._OnShutdown();
    this._sourceGranny = null;
  }

  /**
   * Carbon `IsMemoryUsageKnown` (TriGeometryRes.cpp:1835-1838): known once loaded.
   *
   * @implemented
   * @returns {boolean}
   */
  IsMemoryUsageKnown()
  {
    return !this.IsLoading();
  }

  /**
   * Carbon `GetMemoryUsage` (TriGeometryRes.cpp:1840-1843): `m_memoryUse`.
   *
   * @adapted Carbon builds every LOD's buffers while preparing; they are built
   *   here when a LOD is first drawn, so the figure counts the LODs drawn so far.
   *   Geometry used without being drawn directly can report zero, because the
   *   value excludes load-time vertex and index data before a LOD is built.
   *   MotherLode purges expired entries that report a known size of zero.
   * @returns {number} Bytes.
   */
  GetMemoryUsage()
  {
    return this._memoryUse;
  }

  /**
   * Carbon ReadGrannyFile (TriGeometryRes.cpp:1264-1299): keeps the granny file info and sets up the
   * meshes and skeletons from it (SetupMeshes__GrannyFileInfo, SetupSkeletons__GrannyFileInfo).
   *
   * @adapted the file info is the GR2 reader's (`{ grannyFileInfo, version }`, the geometry route's
   *   read); bytes are read into it here. A shared GR2 projection, which TriGrannyRes hands over, is
   *   still projected to CMF data, because TriGrannyRes keeps no file info.
   * @param {object|ArrayBufferView} bytes The file info read, a shared projection, or the file's bytes.
   * @returns {boolean} Whether meshes and skeletons were installed.
   * @carbon
   */
  ReadGrannyFile(bytes)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "TriGeometryRes::ReadGrannyFile");
    try
    {
      if (bytes.grannyFileInfo)
      {
        const gi = bytes.grannyFileInfo;
        if (!this.SetupMeshes__GrannyFileInfo(gi)) return false;
        this.SetupSkeletons__GrannyFileInfo(gi);
        this._useCMF = false;
        this._grannyFile = gi;
        this._grannyVersion = bytes.version;
        return true;
      }
      // Bytes are read as the granny file info, as the geometry route reads them.
      if (bytes.grannyFileFormatRevision === undefined)
      {
        const raw = GeometryIO.getGeometryHandler("gr2").readRaw(bytes, { rawArrays: true });
        return this.ReadGrannyFile({ grannyFileInfo: raw.fileInfo, version: raw.version });
      }
      // A shared projection handed in (TriGrannyRes, which reads the gr2raw route as shared data) is
      // still projected to CMF; TriGrannyRes does not keep the file info. The installed data is CMF,
      // so the geometry reads as CMF: the device path and readers take the CMF branch. The
      // projection is kept as the granny file for the animation sampler (GetGrannyInfo).
      const granny = bytes;
      const data = CjsCmfFormat.loadShared(granny);
      if (!this.SetupMeshes__CmfData(data)) return false;
      this.SetupSkeletons__CmfData(data);
      this._useCMF = true;
      this._grannyFile = granny;
      // A shared projection read is already the shape GetGrannySharedInfo answers.
      this._grannySharedInfo = granny;
      return true;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon ReadCMFFile (TriGeometryRes.cpp:1224-1242), using the JS CMF reader.
   *
   * @adapted
   * @param {object|ArrayBufferView} bytes Decoded CMF data or its bytes.
   * @returns {boolean} Whether meshes and skeletons were installed.
   * @carbon
   */
  ReadCMFFile(bytes)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "TriGeometryRes::ReadCMFFile");
    try
    {
      const data = bytes.meshes ? bytes : CjsCmfFormat.read(bytes);
      if (!this.SetupMeshes__CmfData(data)) return false;
      this.SetupSkeletons__CmfData(data);
      this._useCMF = true;
      return true;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * The granny file this resource was read from, or null for a CMF source.
   *
   * @adapted Carbon `GetGrannyInfo` (cpp:242-252) answers the file info of m_pGrannyFile;
   *   here that is the gr2 reader's output, kept whole.
   * @returns {object|null} The gr2 read.
   * @carbon
   */
  GetGrannyInfo()
  {
    return this._grannyFile;
  }

  /**
   * The shared GR2 projection of the granny file's animations, models and skeletons, with the
   * meshes' bone bindings and none of their vertex data; built once per file.
   *
   * Our animation sampler and the turret's dynamic bounds read the shared projection's shape, not granny_file_info; Carbon reads the file info itself. Vertex data is left out, since no such reader needs it and the file keeps it as bytes.
   *
   * @returns {object|null} The projection, or null without a granny file.
   */
  GetGrannySharedInfo()
  {
    if (!this._grannyFile) return null;
    if (this._grannySharedInfo) return this._grannySharedInfo;
    const fi = this._grannyFile;
    const stripped = new Map((fi.Meshes ?? []).map(mesh =>
      [ mesh, mesh && { ...mesh, PrimaryVertexData: null, PrimaryTopology: null, MorphTargets: [] } ]));
    const view = {
      ...fi,
      Meshes: (fi.Meshes ?? []).map(mesh => stripped.get(mesh)),
      Models: (fi.Models ?? []).map(model => model && {
        ...model,
        MeshBindings: (model.MeshBindings ?? []).map(binding => ({ ...binding, Mesh: stripped.get(binding.Mesh) ?? binding.Mesh }))
      })
    };
    this._grannySharedInfo = GeometryIO.getGeometryHandler("gr2").projectShared(view, this._grannyVersion);
    return this._grannySharedInfo;
  }

  /**
   * One LOD's vertex positions as a flat xyz list, from whichever reader ran: the Granny mesh's
   * vertex bytes (read through GetMeshVertexPosition) or the CMF source's position channel.
   *
   * The CPU readers of positions (bounds, spheres, decal selection, ray queries) read Carbon's data through this rather than one shape each.
   *
   * @param {number} meshIndex Mesh index.
   * @param {TriGeometryResLodData} lod LOD record of that mesh.
   * @returns {ArrayLike<number>|null} Positions, or null when the data is not resident.
   */
  GetLodPositions(meshIndex, lod)
  {
    if (this._useCMF)
    {
      const cmfLod = this.GetCMFLod(meshIndex, lod);
      if (cmfLod === null) return null;
      if (cmfLod.vertex && cmfLod.vertex.position) return cmfLod.vertex.position;
      const cmfMesh = this._GetCMFMesh(meshIndex);
      return cmfMesh.vertex ? cmfMesh.vertex.position ?? null : null;
    }
    const grannyMesh = this._grannyFile.Meshes[lod.grannyMeshIndex];
    if (!grannyMesh) return null;
    let positions = this._grannyPositions.get(grannyMesh);
    if (!positions)
    {
      const { positionOffset, positionType } = GetVertexPositionOffsetAndType(grannyMesh);
      const vertices = grannyMesh.PrimaryVertexData.Vertices;
      positions = new Float32Array(vertices.count * 3); // alloc: cached per granny mesh for the file's life
      const point = [ 0, 0, 0 ];
      for (let index = 0; index < vertices.count; index++)
      {
        GetMeshVertexPosition(grannyMesh, index, point, vertices.stride, positionOffset, positionType);
        positions[index * 3] = point[0];
        positions[index * 3 + 1] = point[1];
        positions[index * 3 + 2] = point[2];
      }
      this._grannyPositions.set(grannyMesh, positions);
    }
    return positions;
  }

  /**
   * One LOD's triangle indices, from whichever reader ran.
   *
   * As GetLodPositions.
   *
   * @param {number} meshIndex Mesh index.
   * @param {TriGeometryResLodData} lod LOD record of that mesh.
   * @returns {ArrayLike<number>|null} Indices, or null when the data is not resident.
   */
  GetLodIndices(meshIndex, lod)
  {
    if (this._useCMF)
    {
      const cmfMesh = this._GetCMFMesh(meshIndex);
      const packed = cmfMesh ? TriGeometryRes.packLodIndices(cmfMesh, cmfMesh.lods && cmfMesh.lods.length ? lod.originalLodIndex : 0) : null;
      return packed ? new (packed.format === "uint32" ? Uint32Array : Uint16Array)(packed.bytes.buffer, packed.bytes.byteOffset, packed.count) : null;
    }
    const grannyMesh = this._grannyFile.Meshes[lod.grannyMeshIndex];
    return grannyMesh ? TriGeometryRes.grannyIndices(grannyMesh) : null;
  }

  /**
   * One mesh as decoded vertex channels and per-area triangle lists, the shape our own CPU readers
   * take (the Incarna emulator, Graphene's character tools): the CMF mesh itself, or for a Granny
   * mesh its first LOD's vertex members decoded as the shared GR2 projection names and dequantizes
   * them (position, normal, tangent, binormal, texcoord0/1, blendIndice, blendWeight), with one
   * index group per area of the record's first LOD.
   *
   * Carbon's readers take the vertex bytes; these readers of ours take channels.
   *
   * @param {number} meshIndex Mesh index.
   * @returns {{vertex: Object<string, Float32Array>, indices: Array<{faces: ArrayLike<number>}>}|null} The mesh, or null.
   */
  GetDecodedMesh(meshIndex)
  {
    if (this._useCMF) return this._GetCMFMesh(meshIndex);
    const mesh = this._meshes[meshIndex];
    const grannyMesh = mesh ? this._grannyFile.Meshes[mesh.lods[0].grannyMeshIndex] : null;
    if (!grannyMesh) return null;
    let decoded = this._grannyDecoded.get(grannyMesh);
    if (decoded) return decoded;
    const vertices = grannyMesh.PrimaryVertexData.Vertices;
    const view = new DataView(vertices.bytes.buffer, vertices.bytes.byteOffset, vertices.bytes.byteLength);
    const vertex = {};
    let memberOffset = 0;
    for (const member of vertices.type)
    {
      const channelName = GRANNY_CHANNEL_NAMES[member.name];
      const reader = GRANNY_DEQUANTIZE[member.type];
      const width = Math.max(1, member.arrayWidth);
      if (channelName && reader)
      {
        const channel = new Float32Array(vertices.count * width); // alloc: cached per granny mesh for the file's life
        for (let index = 0; index < vertices.count; index++)
          for (let component = 0; component < width; component++)
            channel[index * width + component] = reader[1](view, index * vertices.stride + memberOffset + component * reader[0]);
        vertex[channelName] = channel;
      }
      memberOffset += GrannyGetTotalTypeSize(member);
    }
    const all = TriGeometryRes.grannyIndices(grannyMesh);
    decoded = {
      vertex,
      indices: mesh.lods[0].areas.map(area => ({ faces: all.subarray(area.firstIndex, area.firstIndex + area.primitiveCount * 3) }))
    };
    this._grannyDecoded.set(grannyMesh, decoded);
    return decoded;
  }

  /** Decoded meshes per granny mesh, for GetDecodedMesh. */
  _grannyDecoded = new WeakMap();

  /** Decoded positions per granny mesh, for GetLodPositions. */
  _grannyPositions = new WeakMap();

  /** The shared projection GetGrannySharedInfo built, or null. */
  _grannySharedInfo = null;

  /** The granny file's version, which the shared projection records. */
  _grannyVersion = 0;

  /**
   * Drops the kept granny file; the resource reads as CMF again, Carbon's default.
   *
   * @implemented
   */
  _ForgetGrannyFile()
  {
    this._useCMF = true;
    this._grannyFile = null;
    this._grannySharedInfo = null;

  }

  /**
   * Get mesh count from the CPU geometry payload.
   *
   * @implemented
   * @returns {number}
   */
  GetMeshCount()
  {
    return this._meshes.length;
  }

  /**
   * Carbon GetAnimationCount (TriGeometryRes.cpp:278-297): the CMF data's animations, or the granny file's.
   *
   * @adapted a CMF payload may hold no `animations` list, which counts as none.
   * @returns {number}
   * @carbon
   */
  GetAnimationCount()
  {
    if (this._useCMF) return this._isGood && this._cmfData !== null && this._cmfData.animations ? this._cmfData.animations.length : 0;
    return this._grannyFile !== null && this._grannyFile.Animations ? this._grannyFile.Animations.length : 0;
  }

  /**
   * Get skeleton count from the CPU geometry payload.
   *
   * @implemented
   * @returns {number}
   * @carbon
   */
  GetSkeletonCount()
  {
    return this._skeletons.length;
  }

  /**
   * Get one resource-owned skeleton from the CPU geometry payload.
   *
   * @adapted
   * @param {number} skeletonIndex
   * @returns {*}
   * @carbon
   */
  GetSkeletonData(skeletonIndex = 0)
  {
    const index = Number(skeletonIndex);

    if (!Number.isInteger(index) || index < 0)
    {
      return null;
    }

    return this._skeletons[index] ?? null;
  }

  /**
   * Get mesh area count from a CPU geometry payload mesh.
   *
   * @adapted
   * @param {number} meshIndex
   * @returns {number}
   */
  GetMeshAreaCount(meshIndex = 0)
  {
    const mesh = this.GetMeshData(meshIndex);
    return mesh ? mesh.lods[0].areas.length : 0;
  }

  /**
   * Carbon GetMeshData (TriGeometryRes.cpp:304-312): the mesh record, or null
   * while the geometry is not good or when the index is absent.
   *
   * @implemented
   * @param {number} meshIndex Mesh index.
   * @returns {TriGeometryResMeshData|null} Mesh record, or null.
   * @carbon
   */
  GetMeshData(meshIndex = 0)
  {
    return this._isGood ? this._meshes[meshIndex] ?? null : null;
  }

  /**
   * Carbon GetAudioGeometry (TriGeometryRes.cpp:367-379): the mesh's audio geometry, or null while the
   * "eveIsAudioOcclusionGeometryEnabled" setting is off or the mesh has none. No mesh has one yet, because
   * extractAudioGeometry is not ported.
   *
   * @implemented
   * @param {number} meshIx Mesh index.
   * @returns {AudioGeometryResData|null} The audio geometry, or null.
   * @carbon
   */
  GetAudioGeometry(meshIx)
  {
    if (!TriGeometryRes.eveIsAudioOcclusionGeometryEnabled)
    {
      return null;
    }

    const mesh = this.GetMeshData(meshIx);
    if (!mesh || !mesh.audioGeometry)
    {
      return null;
    }

    return mesh.audioGeometry;
  }

  /**
   * Carbon's file-static ExtractAudioGeometry (TriGeometryRes.cpp:2314-2373): a mesh's audio occlusion geometry, the
   * authored audioOcclusionMesh, or the lowest loaded LOD's positions and indices when the file has none and the
   * "eveAudioOcclusionLodFallback" setting is on (TriangleList only, at most 0xFFFF triangles); null otherwise.
   * Carbon calls it per mesh from CreateMeshesFromCMFFile while "eveIsAudioOcclusionGeometryEnabled" is on
   * (cpp:2395-2398), a call this port does not make (see _DoPrepare).
   *
   * @notImplemented audio geometry extraction from CMF is unported, and Tr2AudGeometryData belongs to the audio layer.
   * @param {object} _cmfContents The CMF contents.
   * @param {object} _cmfMesh The CMF mesh.
   * @param {TriGeometryResMeshData} _mesh The mesh record.
   * @returns {AudioGeometryResData|null} The audio geometry, or null.
   * @carbon
   */
  static extractAudioGeometry(_cmfContents, _cmfMesh, _mesh)
  {
    throw new Error("TriGeometryRes.extractAudioGeometry: audio geometry extraction from CMF is not ported.");
  }

  /**
   * The CMF source of one LOD record: the decoded LOD it was built from, or
   * the mesh itself when the mesh was its own LOD. Carbon reads the same
   * through `cmfContents.GetData()->meshes[i].lods[lod->m_originalLodIndex]`
   * (TriGeometryRes.cpp:2326).
   *
   * Our payload may flatten a single-LOD mesh.
   *
   * @param {number} meshIndex Mesh index.
   * @param {TriGeometryResLodData} lod LOD record of that mesh.
   * @returns {object|null} The decoded CMF LOD, or null without CMF data.
   */
  GetCMFLod(meshIndex, lod)
  {
    const cmfMesh = this._GetCMFMesh(meshIndex);
    if (cmfMesh === null) return null;
    return cmfMesh.lods && cmfMesh.lods.length ? cmfMesh.lods[lod.originalLodIndex] ?? null : cmfMesh;
  }

  /**
   * One mesh of the CMF data.
   *
   * @param {number} meshIndex Mesh index.
   * @returns {object|null} The mesh, or null without CMF data or for an absent index.
   */
  _GetCMFMesh(meshIndex)
  {
    return this._cmfData !== null ? this._cmfData.meshes[meshIndex] ?? null : null;
  }

  /**
   * Returns the decoded CMF-shaped payload used by Carbon mesh consumers.
   *
   * @implemented
   * @returns {object|null} The payload, or null when none is loaded.
   * @carbon
   */
  GetCMFData()
  {
    return this._cmfData;
  }

  /**
   * Whether this resource was read from a CMF file.
   *
   * Carbon `IsUsingCMF` (cpp:2959-2966) answers m_useCMF, which the reader
   * sets - by file type, not by payload shape. Every payload here is CMF-shaped,
   * a granny one included, so the shape cannot answer it.
   *
   * @implemented
   * @returns {boolean} True unless ReadGrannyFile loaded it.
   * @carbon
   */
  IsUsingCMF()
  {
    return this._useCMF;
  }

  // Carbon TriGeometryRes.cpp:294-319. Walks LODs from the LOWEST quality up
  // and takes the first whose authored maxScreenSize still covers the requested
  // size; a request larger than the best LOD falls back to LOD 0, which Carbon
  // comments explicitly. forceLod pins the index instead, clamped to the last
  // LOD.

  /**
   * The LOD index this mesh should be drawn at for a screen size, or -1 when the
   * mesh does not exist.
   *
   * @adapted
   * @param {number} meshIndex
   * @param {number} screenSize
   * @returns {number}
   * @carbon
   */
  GetLodIndexForScreenSize(meshIndex = 0, screenSize = Infinity)
  {
    const mesh = this.GetMeshData(meshIndex);

    if (!mesh) return -1;

    const lods = mesh.lods;
    const lastLod = lods.length - 1;

    if (this.forceLod && this.forcedLodIndex >= 0)
    {
      return Math.min(this.forcedLodIndex, lastLod);
    }

    for (let index = lastLod; index >= 0; index--)
    {
      const maxScreenSize = lods[index].maxScreenSize;
      if (maxScreenSize >= screenSize) return index;
    }

    return 0;
  }

  // Carbon TriGeometryRes.cpp:268-279. Carbon overloads this on float
  // screenSize versus int lodIndex; JavaScript cannot, so the index form is
  // GetMeshLod__LodIndex. Carbon indexes m_lods with the result unguarded, so a
  // mesh with an EMPTY lod list reads out of bounds there; this port returns
  // null (a known Carbon defect).

  /**
   * The LOD data this mesh should be drawn at for a screen size, or null when
   * the mesh has no LODs.
   *
   * @adapted JavaScript cannot express undefined behaviour: an empty LOD list answers null (Carbon known defect CE-18).
   * @param {number} meshIndex
   * @param {number} screenSize
   * @returns {object|null}
   * @carbon
   */
  GetMeshLod__ScreenSize(meshIndex, screenSize)
  {
    return this.GetMeshLod__LodIndex(meshIndex, this.GetLodIndexForScreenSize(meshIndex, screenSize));
  }

  /**
   * The LOD data at an explicit index, or null when the mesh or index does not
   * exist (Carbon TriGeometryRes.cpp:281-292).
   *
   * @implemented
   * @param {number} meshIndex
   * @param {number} lodIndex
   * @returns {object|null}
   * @carbon
   */
  GetMeshLod__LodIndex(meshIndex, lodIndex)
  {
    const mesh = this.GetMeshData(meshIndex);

    if (!mesh || lodIndex < 0) return null;

    return lodIndex < mesh.lods.length ? mesh.lods[lodIndex] : null;
  }

  /**
   * Get mesh name from a CPU geometry payload.
   *
   * @adapted
   * @param {number} meshIndex
   * @returns {string}
   */
  GetMeshName(meshIndex = 0)
  {
    const mesh = this.GetMeshData(meshIndex);
    return mesh ? mesh.name : "";
  }

  /**
   * Get mesh area name from a CPU geometry payload.
   *
   * @adapted
   * @param {number} meshIndex
   * @param {number} areaIndex
   * @returns {string}
   */
  GetMeshAreaName(meshIndex = 0, areaIndex = 0)
  {
    const mesh = this.GetMeshData(meshIndex);
    const area = mesh ? mesh.lods[0].areas[areaIndex] : undefined;
    return area ? area.name : "";
  }

  /**
   * The bounding box of one area of one mesh, for script.
   *
   * Carbon: TriGeometryRes::GetAreaBoundingBoxFromScript (trinity/trinity/Resources/TriGeometryRes.cpp:2875-2894;
   * TriGeometryRes.h:293). Exposed as "GetAreaBoundingBox"
   * (TriGeometryRes_Blue.cpp:83-88, MAP_METHOD_AND_WRAP).
   *
   * @adapted Carbon fills `bounds` (a `std::pair<Vector3, Vector3>`) and returns a
   *   `Be::Result`; the pair is the return value and a failed result is thrown
   *   as an `Error` with Carbon's message. Area `areaIx` of the first LOD is read
   *   from the payload (cpp:2884). A payload area that holds no bounds yields
   *   zeros, as an unfilled `Vector3` member does.
   * @param {number} meshIx Mesh index.
   * @param {number} areaIx Area index.
   * @returns {Array<number[]>} `[min, max]`, each a three-element array.
   * @throws {Error} "Mesh index out of range, or invalid mesh" or "Area index out of range".
   */
  GetAreaBoundingBoxFromScript(meshIx, areaIx)
  {
    const mesh = this.GetMeshData(meshIx);
    if (!mesh) throw new Error("Mesh index out of range, or invalid mesh");

    const areas = mesh.lods[0].areas;
    if (areaIx < 0 || areaIx >= areas.length) throw new Error("Area index out of range");

    return boundsPair({ min: areas[areaIx].minBounds, max: areas[areaIx].maxBounds });
  }

  /**
   * The bounding box of one mesh, for script.
   *
   * Carbon: TriGeometryRes::GetBoundingBoxFromScript (trinity/trinity/Resources/TriGeometryRes.cpp:416-431;
   * TriGeometryRes.h:326). Exposed as "GetBoundingBox"
   * (TriGeometryRes_Blue.cpp:90-94, MAP_METHOD_AND_WRAP).
   *
   * @adapted the `std::pair<Vector3, Vector3>` out parameter is the return
   *   value and a failed `Be::Result` is thrown as an `Error` with Carbon's
   *   message.
   * @param {number} meshIx Mesh index.
   * @returns {Array<number[]>} `[min, max]`, each a three-element array.
   * @throws {Error} "Mesh index out of bounds" or "Invalid mesh".
   */
  GetBoundingBoxFromScript(meshIx)
  {
    if (!(meshIx < this._meshes.length)) throw new Error("Mesh index out of bounds");

    const mesh = this._meshes[meshIx];
    if (!mesh) throw new Error("Invalid mesh");

    return boundsPair({ min: mesh.minBounds, max: mesh.maxBounds });
  }

  /**
   * The bounding sphere of one mesh, for script.
   *
   * Carbon: TriGeometryRes::GetBoundingSphereFromScript (trinity/trinity/Resources/TriGeometryRes.cpp:2896-2910;
   * TriGeometryRes.h:329). Exposed as "GetBoundingSphere"
   * (TriGeometryRes_Blue.cpp:95-99, MAP_METHOD_AND_WRAP).
   *
   * @adapted the `std::pair<Vector3, float>` out parameter is the return value
   *   and a failed `Be::Result` is thrown as an `Error` with Carbon's message.
   * @param {number} meshIx Mesh index.
   * @returns {Array} `[center, radius]`: a three-element array and a number.
   * @throws {Error} "Mesh index out of range" or "Invalid mesh".
   */
  GetBoundingSphereFromScript(meshIx)
  {
    if (!(meshIx < this._meshes.length)) throw new Error("Mesh index out of range");

    const mesh = this._meshes[meshIx];
    if (!mesh) throw new Error("Invalid mesh");

    const sphere = mesh.boundingSphere;
    return [ [ sphere[0], sphere[1], sphere[2] ], sphere[3] ];
  }

  /**
   * Carbon GetAreaBoundingBox (TriGeometryRes.cpp:433-456): the bounds of one
   * area of the mesh's first LOD, filled into the caller's vectors.
   *
   * @param {number} meshIndex
   * @param {number} areaIndex
   * @param {vec3} outMin Receives the minimum corner.
   * @param {vec3} outMax Receives the maximum corner.
   * @returns {boolean} Whether the area exists; the vectors are written only then.
   * @carbon
   */
  GetAreaBoundingBox(meshIndex, areaIndex, outMin, outMax)
  {
    const mesh = this.GetMeshData(meshIndex);
    const area = mesh ? mesh.lods[0].areas[areaIndex] : undefined;
    if (!area) return false;
    vec3.copy(outMin, area.minBounds);
    vec3.copy(outMax, area.maxBounds);
    return true;
  }

  /**
   * Carbon GetBoundingBox (TriGeometryRes.cpp:402-414): the mesh record's box, filled into the caller's vectors.
   *
   * @param {number} meshIndex
   * @param {vec3} outMin Receives the minimum corner.
   * @param {vec3} outMax Receives the maximum corner.
   * @returns {boolean} Whether the mesh exists; the vectors are written only then.
   * @carbon
   */
  GetBoundingBox(meshIndex, outMin, outMax)
  {
    const mesh = this.GetMeshData(meshIndex);
    if (!mesh) return false;
    vec3.copy(outMin, mesh.minBounds);
    vec3.copy(outMax, mesh.maxBounds);
    return true;
  }

  /**
   * Carbon GetBoundingSphere (TriGeometryRes.cpp:458-469): the mesh record's
   * sphere, zero for a granny mesh until RecalculateBoundingSphere (cpp:1039).
   *
   * @adapted without an out vector the sphere is returned (null when the mesh is
   *   absent); with one, it is filled and the result is whether the mesh exists.
   * @param {number} meshIndex
   * @param {ArrayLike<number>|null} out
   * @returns {*|boolean}
   * @carbon
   */
  GetBoundingSphere(meshIndex = 0, out = null)
  {
    const mesh = this.GetMeshData(meshIndex);
    const sphere = mesh ? mesh.boundingSphere : null;
    if (!out) return sphere;
    if (!sphere) return false;
    vec4.copy(out, sphere);
    return true;
  }

  /**
   * Calculate a transformed bounding box from canonical CPU vertex data.
   *
   * Carbon stores the same matrix bytes as gl-matrix; transforming one point
   * therefore uses the ordinary column-vector index layout.
   *
   * @adapted
   * @param {number} meshIndex
   * @param {ArrayLike<number>} transform
   * @returns {{min: number[], max: number[]}|null}
   */
  CalculateBoundingBoxFromTransform(meshIndex = 0, transform = null)
  {
    if (!transform || transform.length < 16)
    {
      throw new TypeError("TriGeometryRes transform must contain 16 matrix elements.");
    }
    const mesh = this.GetDecodedMesh(meshIndex);
    if (!mesh) return null;
    const positions = TriGeometryRes.getMeshPositions(mesh);
    const sourceBounds = TriGeometryRes.getBounds(this._useCMF ? mesh : null);
    if (!positions && !sourceBounds) return null;

    const
      bounds = box3.alloc(),
      point = vec3.alloc();
    try
    {
      if (!TriGeometryRes.setBoundsFromPositions(bounds, positions, point))
      {
        if (!sourceBounds) return null;
        box3.fromBounds(bounds, sourceBounds.min, sourceBounds.max);
      }
      box3.transformMat4(bounds, bounds, transform);
      return {
        min: [ bounds[0], bounds[1], bounds[2] ],
        max: [ bounds[3], bounds[4], bounds[5] ]
      };
    }
    finally
    {
      vec3.unalloc(point);
      box3.unalloc(bounds);
    }
  }

  /**
   * Carbon RecalculateBoundingSphere (TriGeometryRes.cpp:1347-1426): each mesh
   * record's sphere from its vertex positions.
   *
   * @adapted the positions are read from the CMF source, falling back to its
   *   bounds box when it holds none.
   * @returns {boolean} Whether any sphere was set.
   */
  RecalculateBoundingSphere()
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "TriGeometryRes::RecalculateBoundingSphere");
    let updated = false;
    const
      sphere = sph3.alloc(),
      point = vec3.alloc();
    try
    {
      for (let meshIndex = 0; meshIndex < this._meshes.length; meshIndex++)
      {
        const mesh = this._meshes[meshIndex];
        if (this._useCMF)
        {
          const cmfMesh = this._GetCMFMesh(meshIndex);
          if (!cmfMesh || !TriGeometryRes.calculateMeshSphere(sphere, cmfMesh, point)) continue;
        }
        // Carbon reads the first LOD's positions (cpp:1363-1384); a Granny LOD's are its file bytes.
        else if (!TriGeometryRes.setSphereFromPositions(sphere, this.GetLodPositions(meshIndex, mesh.lods[0]), point)) continue;
        vec4.copy(mesh.boundingSphere, sphere);
        updated = true;
      }
      return updated;
    }
    finally
    {
      vec3.unalloc(point);
      sph3.unalloc(sphere);
      TelemetryZone.end(zone);
    }
  }

  /**
   * Reloads a released geometry handle through its existing manager hook.
   * Carbon clears geometry caches and delegates to BlueAsyncRes::Reload
   * (TriGeometryRes.cpp:1855-1863). JS release already clears those caches;
   * the base owns bounded same-handle recovery from PURGED/FAILED. A prepared
   * handle is not force-refetched here; an explicit native Reload refills the same handle.
   *
   * @adapted
   * @param {object} [options={}] Resource activity options.
   * @returns {boolean} Whether recovery started.
   */
  Reload(options = {})
  {
    return super.Reload(options);
  }

  /**
   * The near intersection of a ray with the geometry, for script.
   *
   * Carbon: TriGeometryRes::GetIntersectionPointNormalBoneFromScript (trinity/trinity/Resources/TriGeometryRes.cpp:1511-1517;
   * TriGeometryRes.h:319). Exposed as "GetIntersectionPointNormalBone"
   * (TriGeometryRes_Blue.cpp:133-138, MAP_METHOD_AND_WRAP).
   *
   * @adapted Carbon returns the nested pair `(hit, (boneIndex, (position,
   *   normal)))` built from `GetIntersectionPoints`; this returns the same facts
   *   as one object, the shape the CPU intersection already produces (`hit`,
   *   `boneIndex`, `position`, `normal`, with `point`, `unnormalizedNormal`,
   *   `distance`, `meshIndex` and `areaIndex` beside them). It intersects the
   *   resident CPU meshes directly, which is Carbon's legacy fallback
   *   (cpp:1635-1638), not the BVH of a prepared ray caster, and throws when no
   *   CPU geometry is resident.
   * @param {ArrayLike<number>} position Ray origin.
   * @param {ArrayLike<number>} direction Ray direction.
   * @returns {object} The hit; `hit` is false with a zero position and normal and bone -1 on a miss.
   */
  GetIntersectionPointNormalBone(position, direction)
  {
    return TriGeometryRes.intersectGeometry(
      this.RequireIntersectionMeshes(),
      position,
      direction,
      -1
    );
  }

  /**
   * The near intersection of a ray with one area of the geometry, for script.
   *
   * Carbon: TriGeometryRes::GetAreaIntersectionPointNormalBoneFromScript (trinity/trinity/Resources/TriGeometryRes.cpp:1519-1537;
   * TriGeometryRes.h:320). Exposed as "GetAreaIntersectionPointNormalBone"
   * (TriGeometryRes_Blue.cpp:140-146, MAP_METHOD_AND_WRAP).
   *
   * Adapted as `GetIntersectionPointNormalBone` is: one object for
   * Carbon's nested pair, a failed `Be::Result` thrown. -1 is every area,
   * Carbon's "legacy behavior" value (cpp:1523); Carbon's cast of the signed
   * index to unsigned (cpp:1527-1529) is not needed, since -1 stays -1.
   *
   * @adapted
   * @param {ArrayLike<number>} position Ray origin.
   * @param {ArrayLike<number>} direction Ray direction.
   * @param {number} areaIndex The mesh area index; -1 for all areas.
   * @returns {object} See `GetIntersectionPointNormalBone`.
   * @throws {RangeError} "Invalid area index" below -1 (JS also refuses a non-integer).
   */
  GetAreaIntersectionPointNormalBone(position, direction, areaIndex)
  {
    if (!Number.isInteger(areaIndex) || areaIndex < -1)
    {
      throw new RangeError("Invalid area index");
    }
    return TriGeometryRes.intersectGeometry(
      this.RequireIntersectionMeshes(),
      position,
      direction,
      areaIndex
    );
  }

  /**
   * Carbon TriGeometryRes::PrepareRayCaster (cpp:1571-1590): opens one ray session. The first session of a .cmf
   * geometry makes the ray caster and loads it, over each mesh's first LOD.
   *
   * @adapted Carbon tests m_useCMF, which its DoLoad sets from the path (cpp:570); ours is also true for a .gr2 file
   *   read as CMF data, so the path is tested. A .gr2 geometry, which Carbon gives no ray caster, gets one that is
   *   ready at once (Tr2RaycastGeometryRes.SetSource), and its queries walk the resident CPU meshes.
   */
  PrepareRayCaster()
  {
    this._raycastUsers++;

    if (this._raycastGeometry)
    {
      return;
    }

    if (this._IsCMFFile())
    {
      const lodIndices = this._meshes.map(mesh => mesh ? mesh.lods[0].originalLodIndex : 0);

      this._raycastGeometry = new Tr2RaycastGeometryRes();
      this._raycastGeometry.SetLodIndices(lodIndices);
      this._raycastGeometry.Initialize(this.GetFilePath(), this.GetExt());
      return;
    }

    // A geometry that cannot be read leaves a prepared, failed resource, as Carbon's failed load does.
    let source = this;
    try
    {
      this.RequireIntersectionMeshes();
    }
    catch (_error)
    {
      source = null;
    }
    this._raycastGeometry = new Tr2RaycastGeometryRes().SetSource(source);
  }

  /**
   * Closes exactly one raycast session and drops the derived acceleration resource at zero.
   *
   * @adapted
   */
  ResetRayCaster()
  {
    if (this._raycastUsers === 0)
    {
      throw new Error("TriGeometryRes.ResetRayCaster called without a matching PrepareRayCaster.");
    }
    this._raycastUsers--;
    if (this._raycastUsers === 0)
    {
      this._raycastGeometry = null;
    }
  }

  /**
   * Reports whether the reference-counted CPU raycast resource is ready (cpp:1615-1618).
   *
   * @implemented
   * @returns {boolean} True when the raycast geometry exists and is good.
   * @carbon
   */
  IsRayCasterReady()
  {
    return this._raycastGeometry !== null && this._raycastGeometry.IsGood();
  }

  /**
   * Reports whether the current raycast preparation session failed (cpp:1620-1627): an open session whose geometry
   * a release destroyed, or a geometry that finished preparing and is not good.
   *
   * @implemented
   * @returns {boolean} True when preparation failed.
   * @carbon
   */
  HasRayCasterPreparationFailed()
  {
    if (this._raycastUsers > 0 && !this._raycastGeometry) return true;
    return this._raycastGeometry !== null && this._raycastGeometry.IsPrepared() && !this._raycastGeometry.IsGood();
  }

  /**
   * Drop the derived raycast geometry, whether or not sessions are open.
   *
   * cpp:1592-1599: a load still running is cancelled first. Carbon ignores the session count here; an open session
   * discovers the loss through HasRayCasterPreparationFailed.
   *
   * @adapted returns this resource, where Carbon returns void.
   * @returns {TriGeometryRes} This resource.
   * @carbon
   */
  DestroyRayCaster()
  {
    if (this._raycastGeometry !== null)
    {
      this._raycastGeometry.CancelPendingLoad();
      this._raycastGeometry = null;
    }
    return this;
  }

  /**
   * Carbon ReleaseResources (TriGeometryRes.cpp:496-509). Explicit JS teardown
   * replaces the mesh allocation destructors; device release is not cache purge.
   *
   * @adapted
   * @param {number} [storage] Native storage mask.
   * @returns {TriGeometryRes} This resource.
   * @carbon
   */
  ReleaseResources(storage = TriStorageFlags.TRISTORAGE_ALL)
  {
    if (!(storage & TriStorageFlags.TRISTORAGE_MANAGEDMEMORY)) return this;
    this.CancelPendingLoad();
    this._isGood = this._isPrepared = false;
    this._NotifyReleaseCachedData();
    this._OnShutdown();
    return this;
  }

  /**
   * Carbon TriGeometryRes::GetIntersectionPoints (cpp:1635-1699): the nearest ray hit. A .cmf geometry whose ray
   * caster is ready asks its BVH, over one area index of every mesh or over all of them, and fills in the hit's
   * position, its triangle's unnormalized normal, the first vertex's first bone and, with vertex colours, the first
   * vertex's colour and the colour at the hit. Any other geometry walks the CPU meshes, as Carbon does on the main
   * thread (cpp:1637-1645).
   *
   * @adapted Carbon's walk is m_useCMF-gated; a .gr2 file read as CMF data walks too (see PrepareRayCaster), and the
   *   walk also fills in the point, normal, mesh and area. The BVH answer is written as new vectors on `result`.
   * @param {vec3} position The ray origin.
   * @param {vec3} direction The ray direction.
   * @param {object} result Receives the hit.
   * @param {number} [areaIndex=-1] The area to test, or -1 for all.
   * @param {number} [rayLength=Infinity] The longest distance that counts as a hit.
   * @returns {boolean} True on a hit.
   * @carbon
   */
  GetIntersectionPoints(position, direction, result, areaIndex = -1, rayLength = Infinity)
  {
    if (!this._IsCMFFile() || this._raycastGeometry === null || !this._raycastGeometry.IsGood())
    {
      return this._IntersectRaycastGeometry(position, direction, result, areaIndex, rayLength);
    }

    const rayHit = { meshIndex: 0, primitive: 0, u: 0, v: 0, distance: 0 };
    const ray = { origin: position, direction };
    let hit = false;
    if (areaIndex !== -1)
    {
      hit = this._raycastGeometry.GetBVH().IntersectAreaAcrossMeshes(raycastStack, ray, rayLength, areaIndex, rayHit);
    }
    else
    {
      hit = this._raycastGeometry.GetBVH().IntersectAll(raycastStack, ray, rayLength, rayHit);
    }

    if (!hit)
    {
      return false;
    }

    result.distance = rayHit.distance;
    result.position = vec3.scaleAndAdd(vec3.create(), position, direction, rayHit.distance); // alloc: the hit record's own vector

    const bvh = this._raycastGeometry.GetBVH();
    const indices = bvh.GetIndices(rayHit.meshIndex);
    const positions = bvh.GetPositions(rayHit.meshIndex);
    const bones = bvh.GetBones(rayHit.meshIndex);
    const colors = bvh.GetColors(rayHit.meshIndex);

    const index1 = indices[rayHit.primitive * 3 + 0];
    const index2 = indices[rayHit.primitive * 3 + 1];
    const index3 = indices[rayHit.primitive * 3 + 2];

    const p1 = index1 * 3, p2 = index2 * 3, p3 = index3 * 3;
    const avec = vec3.set(vec3_0, positions[p2] - positions[p1], positions[p2 + 1] - positions[p1 + 1], positions[p2 + 2] - positions[p1 + 2]);
    const bvec = vec3.set(vec3_1, positions[p3] - positions[p1], positions[p3 + 1] - positions[p1 + 1], positions[p3 + 2] - positions[p1 + 2]);
    result.unnormalizedNormal = vec3.cross(vec3.create(), avec, bvec); // alloc: the hit record's own vector

    if (bones !== null)
    {
      result.boneIndex = bones[index1 * 4];
    }
    if (colors !== null)
    {
      const v1 = 1 - (rayHit.u + rayHit.v);
      const color1 = colors.subarray(index1 * 4, index1 * 4 + 4);
      const color2 = colors.subarray(index2 * 4, index2 * 4 + 4);
      const color3 = colors.subarray(index3 * 4, index3 * 4 + 4);
      result.firstVertexColor = vec4.clone(color1); // alloc: the hit record's own colour
      result.interpolatedVertexColor = vec4.create(); // alloc: the hit record's own colour
      vec4.scale(result.interpolatedVertexColor, color1, v1);
      vec4.scaleAndAdd(result.interpolatedVertexColor, result.interpolatedVertexColor, color2, rayHit.u);
      vec4.scaleAndAdd(result.interpolatedVertexColor, result.interpolatedVertexColor, color3, rayHit.v);
    }

    return true;
  }

  /**
   * Carbon TriGeometryRes::VisualizeBVH (cpp:2981-2987): draws the ray caster's BVH once it is ready. A .gr2
   * geometry's ray caster has an empty one and draws nothing.
   *
   * @implemented
   * @param {Tr2DebugObjectReference} owner The object the boxes belong to.
   * @param {mat4} transform The geometry's world transform.
   * @param {ITr2DebugRenderer2} renderer The debug renderer.
   * @carbon
   */
  VisualizeBVH(owner, transform, renderer)
  {
    if (this._raycastGeometry !== null && this._raycastGeometry.IsGood())
    {
      this._raycastGeometry.GetBVH().Visualize(owner, transform, renderer);
    }
  }

  /**
   * Whether this resource was read from a .cmf file, which Carbon's DoLoad decides by the path's ending (cpp:570).
   *
   * @returns {boolean} True for a .cmf path.
   */
  _IsCMFFile()
  {
    return normalizeResourceExtension(getResourceExtension(this.GetPath())) === "cmf";
  }

  /**
   * Internal implementation borrowed by Tr2RaycastGeometryRes.
   *
   * @param {vec3} position The ray origin.
   * @param {vec3} direction The ray direction.
   * @param {object} result Receives the hit's distance, position, point, normals and mesh, area and bone indices.
   * @param {number} areaIndex The area to test, or -1 for all.
   * @param {number} rayLength The longest distance, in direction lengths, that counts as a hit.
   * @returns {boolean} True on a hit within the ray length.
   */
  _IntersectRaycastGeometry(position, direction, result, areaIndex, rayLength)
  {
    const hit = TriGeometryRes.intersectGeometry(
      this.RequireIntersectionMeshes(), position, direction, areaIndex);
    if (!hit.hit) return false;

    const dx = hit.point[0] - position[0];
    const dy = hit.point[1] - position[1];
    const dz = hit.point[2] - position[2];
    const denominator = direction[0] * direction[0] +
      direction[1] * direction[1] + direction[2] * direction[2];
    const distance = denominator
      ? (dx * direction[0] + dy * direction[1] + dz * direction[2]) / denominator
      : Infinity;
    if (distance < 0 || distance > rayLength) return false;

    result.distance = distance;
    result.position = result.position ?? result.point ?? vec3.create();
    result.point = result.point ?? result.position;
    result.normal = result.normal ?? vec3.create();
    result.unnormalizedNormal = result.unnormalizedNormal ?? vec3.create();
    vec3.copy(result.position, hit.point);
    vec3.copy(result.point, hit.point);
    vec3.copy(result.normal, hit.normal);
    vec3.copy(result.unnormalizedNormal, hit.unnormalizedNormal);
    result.meshIndex = hit.meshIndex;
    result.areaIndex = hit.areaIndex;
    result.boneIndex = hit.boneIndex;
    return true;
  }

  /**
   * The CPU triangle data an intersection query needs, or a loud failure.
   *
   * A ray query used to read `GetPayload()?.meshes`, and `intersectGeometry`
   * loops over `meshes?.length || 0`. So an absent payload produced a clean
   * MISS: `hit: false`, no error, indistinguishable from the ray genuinely
   * passing the object by. Picking would appear to work and simply stop
   * hitting things, and the symptom reads as a maths bug rather than a
   * residency one.
   *
   * Carbon never has to answer this, because it holds the loaded file for the
   * resource's lifetime and its CPU data is always resident. Ours is
   * releasable, so the unavailable case is real and must be named.
   *
   * Throwing is the interim answer, not the final one: once accuracy tiers
   * exist a query degrades to bounds or sphere and reports which produced it.
   * What it must never do again is report absence as a miss.
   *
   * @implemented
   * @returns {Array<*>} Canonical CPU meshes.
   * @throws {Error} When the CPU geometry is not resident.
   */
  RequireIntersectionMeshes()
  {
    // A Granny file's meshes are read through GetDecodedMesh, which carries the same positions and groups.
    const meshes = this._useCMF ? (this._cmfData !== null ? this._cmfData.meshes : null)
      : this._grannyFile ? this._meshes.map((_mesh, meshIndex) => this.GetDecodedMesh(meshIndex)) : null;
    if (!Array.isArray(meshes))
    {
      throw new Error(
        "TriGeometryRes cannot answer an intersection query: CPU geometry is "
        + "not resident. The payload was never loaded or has been released. "
        + "Reload through BlueResMan before querying."
      );
    }
    return meshes;
  }

  /**
   * Carbon GetMeshVertexElements (TriGeometryRes.cpp:2939-2966): a mesh's vertex elements. For a
   * Granny mesh, the items of the declaration SetupMeshes interned (m_vertexDeclarationHandle).
   *
   * @adapted a CMF mesh answers its CMF declaration (usage names), which the callers translate
   *   with CarbonVertexElements; Carbon reads both from the interned declaration and answers
   *   (usage, index) pairs. An absent mesh answers an empty list rather than an error.
   * @param {number} meshIndex
   * @returns {Array<*>}
   */
  GetMeshVertexElements(meshIndex = 0)
  {
    if (!this._useCMF)
    {
      const mesh = this._meshes[meshIndex];
      const definition = mesh ? Tr2EffectStateManager.getVertexDeclarationElements(mesh.vertexDeclarationHandle) : null;
      return definition ? definition.items ?? definition : [];
    }
    // The CMF reader emits the element list as `decl`, matching the CMF struct
    // field; this accessor read only `vertexElements`, which no reader in this
    // package populates, so it returned an empty list for every real decoded
    // payload. Both names are accepted because the name is the producer's.
    const mesh = this._GetCMFMesh(meshIndex);

    return mesh !== null ? mesh.decl || mesh.vertexElements || [] : [];
  }

  /**
   * Returns IsGood, as Carbon's ITr2InstanceData readiness does (cpp:2769-2772).
   *
   * @implemented
   * @returns {boolean} IsGood's answer.
   * @carbon
   */
  IsInstanceDataReady()
  {
    return this.IsGood();
  }

  /**
   * Returns the selected LOD's vertex allocation as an instance stream (cpp:2774-2788).
   *
   * @adapted a plain record avoids a resource-to-Trinity import. Null is the
   *   uninitialized AL buffer; before lazy preparation the stream is empty.
   * @param {number} bufferIndex Mesh index.
   * @param {number} screenSize Projected size for LOD selection.
   * @returns {object} Buffer, byte offset, byte stride and vertex count.
   * @carbon
   */
  GetInstanceData(bufferIndex = 0, screenSize = Infinity)
  {
    const mesh = this.GetMeshData(bufferIndex);
    const lod = mesh ? this.GetMeshLod__ScreenSize(bufferIndex, screenSize) : null;
    const allocation = lod ? lod.vertexAllocation : null;
    if (!allocation) return { buffer: null, offset: 0, stride: 0, count: 0 };
    return { buffer: allocation.GetBuffer(), offset: allocation.GetOffset(),
      stride: mesh.bytesPerVertex, count: lod.vertexCount };
  }

  /**
   * Returns the prepared mesh declaration or Carbon's ~0u sentinel (cpp:2799-2806).
   *
   * @adapted the Trinity allocation helper installs the handle on first use;
   *   the resource layer cannot import Tr2EffectStateManager to name the sentinel.
   * @param {number} bufferIndex Mesh index.
   * @returns {number} Vertex declaration handle.
   * @carbon
   */
  GetInstanceBufferVertexDeclaration(bufferIndex = 0)
  {
    const mesh = this._meshes[bufferIndex];
    return mesh ? mesh.vertexDeclarationHandle : 0xFFFFFFFF;
  }

  /**
   * Returns mesh-local bounds or Carbon's empty box (cpp:2808-2817).
   *
   * @adapted Carbon returns the box by value; it is copied into the caller's out. An absent mesh never borrows the
   *   whole resource's bounds.
   * @param {number} bufferIndex Mesh index.
   * @param {{ min: vec3, max: vec3 }} out Receives the box.
   * @returns {{ min: vec3, max: vec3 }} `out`.
   * @carbon
   */
  GetInstanceBufferBoundingBox(bufferIndex, out)
  {
    const source = TriGeometryRes.getBounds(this.GetMeshData(bufferIndex));
    if (source)
    {
      vec3.copy(out.min, source.min);
      vec3.copy(out.max, source.max);
      return out;
    }
    box3.bounds.empty(out.min, out.max);
    return out;
  }

  /**
   * Saving belongs to the selected geometry format writer and destination.
   *
   * @notImplemented not yet ported: builds a one-mesh CMF (or Granny) file from LOD 0's vertex and index
   *   allocations and writes it at the path (cpp:2425-2581).
   * @throws {Error}
   */
  SaveMesh()
  {
    throw resourceBoundaryError(
      "TriGeometryRes",
      "SaveMesh",
      "Use a geometry format writer with the resource payload and a caller-owned destination."
    );
  }


  // Carbon TriGeometryRes.cpp:158-178, declared beside the class
  // (TriGeometryRes.h:202) because it reads LOD data rather than resource
  // state - which is why it is static here. It returns a PLAIN SUM and does not
  // multiply by three: the *3 belongs to the caller, so triangles-only is a
  // property of the mesh draw path rather than of the geometry layer.

  /**
   * The summed primitive count over `count` areas of a LOD starting at `index`,
   * with the run clamped to the area list as Carbon clamps it; zero when the
   * index is out of range, which callers treat as "emit no draw".
   *
   * @param {object|null} lod
   * @param {number} index
   * @param {number} count
   * @returns {number}
   */
  static getPrimitiveCount(lod, index, count)
  {
    const areas = lod.areas;
    const areaCount = areas.length;

    if (index >= areaCount) return 0;

    const run = index + count > areaCount ? areaCount - index : count;

    let primitiveCount = 0;

    for (let offset = 0; offset < run; offset++)
    {
      primitiveCount += TriGeometryRes.getAreaPrimitiveCount(areas[index + offset]);
    }

    return primitiveCount;
  }

  // A CMF LOD AREA IS NOT A CARBON AREA, AND THE DIFFERENCE IS A FACTOR OF THREE.
  //
  // Carbon converts at the read boundary (TriGeometryRes.cpp:905-906):
  //
  //     area.m_firstIndex     = cmfLodMeshArea.firstElement * 3;
  //     area.m_primitiveCount = cmfLodMeshArea.elementCount;
  //
  // `firstElement` counts TRIANGLES and `m_firstIndex` counts INDICES, so the
  // start converts and the count does not. Reading `firstElement` as an index
  // would draw the right number of triangles from a third of the way into the
  // area - plausible geometry, wrong geometry, and no error anywhere.
  //
  // Both names are accepted for the same reason `decl`/`vertexElements` are
  // accepted above: the name is the producer's. A payload built by a reader
  // that already speaks Carbon's vocabulary is passed through unconverted.

  /**
   * One area's primitive count, under whichever name the producer used.
   *
   * @param {object|null} area
   * @returns {number} Triangle count; zero when the area is absent or unnamed.
   */
  static getAreaPrimitiveCount(area)
  {
    return area.primitiveCount ?? area.elementCount ?? 0;
  }

  /**
   * One area's first INDEX, converting a CMF first-triangle when that is what
   * the producer wrote.
   *
   * @param {object|null} area
   * @returns {number} Index offset into the LOD's index buffer.
   */
  static getAreaFirstIndex(area)
  {
    if (area.firstIndex !== undefined) return area.firstIndex;
    if (area.firstElement !== undefined) return area.firstElement * 3;

    return 0;
  }

  /**
   * A LOD's total primitive count.
   *
   * Carbon takes this from the index stream rather than from the areas
   * (`GetStreamElementCount( cmfLod.ib ) / 3`, TriGeometryRes.cpp:890), because
   * an area list need not cover every triangle. Falling back to the area sum
   * keeps a payload that carries areas but no index-stream extent usable, and
   * only the reversed draw path reads this at all.
   *
   * @param {object|null} lod
   * @returns {number}
   */
  static getLodPrimitiveCount(lod)
  {
    if (lod.primitiveCount !== undefined) return lod.primitiveCount;

    if (lod.ib && lod.ib.stride > 0 && lod.ib.size > 0) return Math.floor(lod.ib.size / lod.ib.stride / 3);

    return lod.areas ? TriGeometryRes.getPrimitiveCount(lod, 0, lod.areas.length) : 0;
  }

  /**
   * Gets the canonical area list from a mesh or its first LOD.
   *
   * @param {object|null} mesh
   * @returns {Array<*>|null}
  */
  static getMeshAreas(mesh)
  {
    if (mesh.areas) return mesh.areas;
    return mesh.lods && mesh.lods.length ? mesh.lods[0].areas ?? null : null;
  }

  /**
   * A morph target's name less the exporter's "Shape" suffix, as Carbon stores it (TriGeometryRes.cpp:2113-2120 and
   * 2268-2275): only a name longer than the suffix loses it.
   * @param {string} name
   * @returns {string}
   */
  static stripShapeSuffix(name)
  {
    return name.length > 5 && name.endsWith("Shape") ? name.slice(0, -5) : name;
  }

  /**
   * Gets canonical bounds from a geometry payload object.
   *
   * @param {object|null} value
   * @returns {{min: ArrayLike<number>, max: ArrayLike<number>}|null}
  */
  static getBounds(value)
  {
    if (!value || typeof value !== "object") return null;
    if (value.bounds && value.bounds.min && value.bounds.max) return value.bounds;
    if (value.minBounds && value.maxBounds)
    {
      return { min: value.minBounds, max: value.maxBounds };
    }
    return null;
  }

  /**
   * Gets the canonical bounding sphere from a geometry payload object.
   *
   * @param {object|null} value
   * @returns {ArrayLike<number>|null}
  */
  static getSphere(value)
  {
    if (!value || typeof value !== "object") return null;
    return value.sphere || value.boundingSphere || null;
  }

  /**
   * Copies bounds into caller-owned outputs, or returns the source object.
   *
   * @param {{min: ArrayLike<number>, max: ArrayLike<number>}|null} bounds
   * @param {ArrayLike<number>|null} outMin
   * @param {ArrayLike<number>|null} outMax
   * @returns {*|boolean}
  */

  /**
   * Gets canonical positions from a mesh or its first LOD.
   *
   * @param {object|null} mesh
   * @returns {ArrayLike<number>|Array<ArrayLike<number>>|null}
  */
  static getMeshPositions(mesh)
  {
    if (mesh.vertex && mesh.vertex.position) return mesh.vertex.position;
    if (mesh.positions) return mesh.positions;
    if (!mesh.lods || !mesh.lods.length) return null;

    const lod = mesh.lods[0];
    return (lod.vertex ? lod.vertex.position : null) || lod.positions || null;
  }

  /**
   * Gets the number of vertices represented by flat or nested positions.
   *
   * @param {ArrayLike<number>|Array<ArrayLike<number>>|null} positions
   * @returns {number}
  */
  static getPositionCount(positions)
  {
    if (!positions) return 0;
    return typeof positions[0] === "number"
      ? Math.floor(positions.length / 3)
      : positions.length;
  }

  /**
   * Calculates bounds from canonical positions using caller-owned scratch.
   *
   * @param {ArrayLike<number>} out
   * @param {ArrayLike<number>|Array<ArrayLike<number>>|null} positions
   * @param {ArrayLike<number>} point
   * @returns {boolean}
  */
  static setBoundsFromPositions(out, positions, point)
  {
    const count = this.getPositionCount(positions);
    let found = false;
    for (let index = 0; index < count; index++)
    {
      if (!this.copyPosition(point, positions, index)) continue;
      if (!found)
      {
        out[0] = out[3] = point[0];
        out[1] = out[4] = point[1];
        out[2] = out[5] = point[2];
        found = true;
        continue;
      }
      out[0] = Math.min(out[0], point[0]);
      out[1] = Math.min(out[1], point[1]);
      out[2] = Math.min(out[2], point[2]);
      out[3] = Math.max(out[3], point[0]);
      out[4] = Math.max(out[4], point[1]);
      out[5] = Math.max(out[5], point[2]);
    }
    return found;
  }

  /**
   * Calculates a bounding sphere from positions using caller-owned scratch.
   *
   * @param {ArrayLike<number>} out
   * @param {ArrayLike<number>|Array<ArrayLike<number>>|null} positions
   * @param {ArrayLike<number>} point
   * @returns {boolean}
  */
  static setSphereFromPositions(out, positions, point)
  {
    const count = this.getPositionCount(positions);
    let
      found = false,
      minX = Infinity,
      minY = Infinity,
      minZ = Infinity,
      maxX = -Infinity,
      maxY = -Infinity,
      maxZ = -Infinity;

    for (let index = 0; index < count; index++)
    {
      if (!this.copyPosition(point, positions, index)) continue;
      minX = Math.min(minX, point[0]);
      minY = Math.min(minY, point[1]);
      minZ = Math.min(minZ, point[2]);
      maxX = Math.max(maxX, point[0]);
      maxY = Math.max(maxY, point[1]);
      maxZ = Math.max(maxZ, point[2]);
      found = true;
    }
    if (!found) return false;

    out[0] = (minX + maxX) * 0.5;
    out[1] = (minY + maxY) * 0.5;
    out[2] = (minZ + maxZ) * 0.5;
    let maxSquaredRadius = 0;
    for (let index = 0; index < count; index++)
    {
      if (!this.copyPosition(point, positions, index)) continue;
      const
        x = out[0] - point[0],
        y = out[1] - point[1],
        z = out[2] - point[2];
      maxSquaredRadius = Math.max(maxSquaredRadius, x * x + y * y + z * z);
    }
    out[3] = Math.sqrt(maxSquaredRadius);
    return true;
  }

  /**
   * Calculates a mesh sphere from positions or existing bounds.
   *
   * @param {ArrayLike<number>} out
   * @param {object} mesh
   * @param {ArrayLike<number>} point
   * @returns {boolean}
  */
  static calculateMeshSphere(out, mesh, point)
  {
    if (this.setSphereFromPositions(out, this.getMeshPositions(mesh), point)) return true;
    const bounds = this.getBounds(mesh);
    if (!bounds) return false;
    sph3.fromBounds(out, bounds.min, bounds.max);
    return true;
  }

  /**
   * Stores a calculated sphere in the mesh's canonical sphere fields.
   *
   * @param {object} mesh
   * @param {ArrayLike<number>} sphere
   * @returns {void}
  */
  static setMeshSphere(mesh, sphere)
  {
    if (mesh.sphere && typeof mesh.sphere.set === "function") mesh.sphere.set(sphere);
    else mesh.sphere = [ ...sphere ];
    if (mesh.boundingSphere && typeof mesh.boundingSphere.set === "function")
    {
      mesh.boundingSphere.set(sphere);
    }
    else if ("boundingSphere" in mesh)
    {
      mesh.boundingSphere = [ ...sphere ];
    }
  }

  /**
   * Intersects a ray with canonical CPU geometry.
   *
   * @param {Array<object>|null} meshes
   * @param {ArrayLike<number>} position
   * @param {ArrayLike<number>} direction
   * @param {number} areaIndex
   * @returns {object}
  */
  static intersectGeometry(meshes, position, direction, areaIndex)
  {
    this.validateRayVector(position, "position");
    this.validateRayVector(direction, "direction");
    const
      ray = ray3.from(ray3.alloc(), position, direction),
      point = vec3.alloc(),
      vertexA = vec3.alloc(),
      vertexB = vec3.alloc(),
      vertexC = vec3.alloc(),
      normal = vec3.alloc();
    let nearest = null;
    try
    {
      for (let meshIndex = 0; meshIndex < meshes.length; meshIndex++)
      {
        const mesh = meshes[meshIndex];
        const positions = this.getMeshPositions(mesh);
        if (!positions) continue;
        const groups = mesh.indices || (mesh.lods && mesh.lods.length ? mesh.lods[0].indices : null) || null;
        if (ArrayBuffer.isView(groups)
          || (Array.isArray(groups) && typeof groups[0] === "number"))
        {
          if (areaIndex !== -1 && areaIndex !== 0) continue;
          nearest = this.intersectFaces(
            nearest,
            groups,
            0,
            mesh,
            meshIndex,
            positions,
            position,
            ray,
            point,
            vertexA,
            vertexB,
            vertexC,
            normal
          );
          continue;
        }
        if (Array.isArray(groups))
        {
          for (let groupIndex = 0; groupIndex < groups.length; groupIndex++)
          {
            if (areaIndex !== -1 && areaIndex !== groupIndex) continue;
            const faces = groups[groupIndex].faces || groups[groupIndex].indices || [];
            nearest = this.intersectFaces(
              nearest,
              faces,
              groupIndex,
              mesh,
              meshIndex,
              positions,
              position,
              ray,
              point,
              vertexA,
              vertexB,
              vertexC,
              normal
            );
          }
          continue;
        }
        if (areaIndex === -1 || areaIndex === 0)
        {
          nearest = this.intersectFaces(
            nearest,
            null,
            0,
            mesh,
            meshIndex,
            positions,
            position,
            ray,
            point,
            vertexA,
            vertexB,
            vertexC,
            normal
          );
        }
      }
      if (nearest) return nearest;
      const hitPosition = [ 0, 0, 0 ];
      return {
        hit: false,
        boneIndex: -1,
        position: hitPosition,
        point: hitPosition,
        normal: [ 0, 0, 0 ],
        unnormalizedNormal: [ 0, 0, 0 ],
        distance: Infinity,
        meshIndex: -1,
        areaIndex
      };
    }
    finally
    {
      vec3.unalloc(normal);
      vec3.unalloc(vertexC);
      vec3.unalloc(vertexB);
      vec3.unalloc(vertexA);
      vec3.unalloc(point);
      ray3.unalloc(ray);
    }
  }

  /**
   * Validates a caller-provided ray vector.
   *
   * @param {ArrayLike<number>} value
   * @param {string} name
   * @returns {void}
  */
  static validateRayVector(value, name)
  {
    if (!value
      || value.length < 3
      || !Number.isFinite(value[0])
      || !Number.isFinite(value[1])
      || !Number.isFinite(value[2]))
    {
      throw new TypeError(`TriGeometryRes ray ${name} must contain three finite numbers.`);
    }
  }

  /**
   * Intersects a ray with one flat face list.
   *
   * @param {object|null} nearest
   * @param {ArrayLike<number>|null} faces
   * @param {number} areaIndex
   * @param {object} mesh
   * @param {number} meshIndex
   * @param {ArrayLike<number>|Array<ArrayLike<number>>} positions
   * @param {ArrayLike<number>} rayOrigin
   * @param {ArrayLike<number>} ray
   * @param {ArrayLike<number>} point
   * @param {ArrayLike<number>} vertexA
   * @param {ArrayLike<number>} vertexB
   * @param {ArrayLike<number>} vertexC
   * @param {ArrayLike<number>} normal
   * @returns {object|null}
  */
  static intersectFaces(
    nearest,
    faces,
    areaIndex,
    mesh,
    meshIndex,
    positions,
    rayOrigin,
    ray,
    point,
    vertexA,
    vertexB,
    vertexC,
    normal
  )
  {
    const count = faces ? faces.length : this.getPositionCount(positions);
    for (let index = 0; index + 2 < count; index += 3)
    {
      const
        vertexIndexA = faces ? faces[index] : index,
        vertexIndexB = faces ? faces[index + 1] : index + 1,
        vertexIndexC = faces ? faces[index + 2] : index + 2;
      if (!this.copyPosition(vertexA, positions, vertexIndexA)
        || !this.copyPosition(vertexB, positions, vertexIndexB)
        || !this.copyPosition(vertexC, positions, vertexIndexC)
        || !ray3.getIntersectVertices(
          point,
          ray,
          vertexA,
          vertexB,
          vertexC,
          false
        ))
      {
        continue;
      }
      const distance = vec3.distance(rayOrigin, point);
      if (nearest && nearest.distance <= distance) continue;
      if (!nearest)
      {
        const hitPosition = [ 0, 0, 0 ];
        nearest = {
          hit: true,
          boneIndex: -1,
          position: hitPosition,
          point: hitPosition,
          normal: [ 0, 0, 0 ],
          unnormalizedNormal: [ 0, 0, 0 ],
          distance,
          meshIndex,
          areaIndex
        };
      }
      nearest.boneIndex = this.getMeshBoneIndex(mesh, vertexIndexA);
      vec3.copy(nearest.position, point);
      // (B - A) x (C - A). This was written out in full one line above a
      // `triangleNormalTo` call that computes the NORMALISED version of the same
      // vector, so the winding convention lived in two places at once.
      vec3.subtract(edgeAB, vertexB, vertexA);
      vec3.subtract(edgeAC, vertexC, vertexA);
      vec3.cross(nearest.unnormalizedNormal, edgeAB, edgeAC);
      triangleNormalTo(normal, vertexA, vertexB, vertexC);
      vec3.copy(nearest.normal, normal);
      nearest.distance = distance;
      nearest.meshIndex = meshIndex;
      nearest.areaIndex = areaIndex;
    }
    return nearest;
  }

  /**
   * Copies one flat or nested position into caller-owned output.
   *
   * @param {ArrayLike<number>} out
   * @param {ArrayLike<number>|Array<ArrayLike<number>>} positions
   * @param {number} index
   * @returns {boolean}
  */
  static copyPosition(out, positions, index)
  {
    if (!Number.isInteger(index) || index < 0) return false;
    if (typeof positions[0] === "number")
    {
      const offset = index * 3;
      if (offset + 2 >= positions.length) return false;
      out[0] = positions[offset];
      out[1] = positions[offset + 1];
      out[2] = positions[offset + 2];
      return true;
    }
    const point = positions[index];
    if (!point || point.length < 3) return false;
    out[0] = point[0];
    out[1] = point[1];
    out[2] = point[2];
    return true;
  }

  /**
   * Gets the first blend index for a mesh vertex.
   *
   * @param {object} mesh
   * @param {number} vertexIndex
   * @returns {number}
  */
  static getMeshBoneIndex(mesh, vertexIndex)
  {
    const indices = (mesh.vertex ? mesh.vertex.blendIndices : null) || mesh.blendIndices;
    if (!indices) return -1;
    if (typeof indices[0] === "number")
    {
      return Number(indices[vertexIndex * 4] ?? indices[vertexIndex] ?? -1);
    }
    const vertexIndices = indices[vertexIndex];
    return vertexIndices ? Number(vertexIndices[0] ?? -1) : -1;
  }


  /** Retained CMF projection; family data is never stored on resMan. */
  _cmfData = null;

  /**
   * Carbon SetupSkeletons, which overloads on `const cmf::Data&` (cpp:1187) and
   * `granny_file_info*` (cpp:1212). Routes CMF data to
   * SetupSkeletons__CmfData; engine code calls the specific name.
   *
   * @adapted the Granny overload is not ported yet: a Granny file info throws.
   * @param {object} data Decoded CMF data.
   * @throws {Error} For a Granny file info.
   * @carbon
   */
  SetupSkeletons(data)
  {
    if (data.grannyFileFormatRevision !== undefined)
    {
      throw new Error("TriGeometryRes.SetupSkeletons: the granny_file_info overload (cpp:1212) is not ported yet.");
    }
    this.SetupSkeletons__CmfData(data);
  }

  /**
   * Carbon SetupSkeletons( const cmf::Data& ) (TriGeometryRes.cpp:1187-1209):
   * one TriGeometryResSkeletonData per skeleton, a joint per bone with its
   * parent index and inverse bind transform.
   *
   * @adapted the decoded skeletons are also kept on `_cmfData`, which consumers
   *   still read until they move onto the records. A skeleton without
   *   `invBindTransforms` keeps identity joints.
   * @param {object} data Decoded CMF data.
   * @carbon
   */
  SetupSkeletons__CmfData(data)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "TriGeometryRes::SetupSkeletons");
    const skeletons = data.skeletons || [];
    if (this._cmfData) this._cmfData.skeletons = skeletons;
    this._skeletons = skeletons.map(skel =>
    {
      const record = new TriGeometryResSkeletonData();
      record.name = skel.name ?? "";
      record.joints = (skel.bones ?? []).map((bone, jointIx) =>
      {
        const joint = new TriGeometryResJointData();
        joint.name = typeof bone === "string" ? bone : bone.name ?? "";
        joint.parentJoint = ((skel.parents ? skel.parents[jointIx] : undefined) ?? 0xffffffff) >>> 0;
        const inverse = skel.invBindTransforms ? skel.invBindTransforms[jointIx] : undefined;
        if (inverse) mat4.copy(joint.inverseWorldTransform, inverse);
        return joint;
      });
      return record;
    });
    TelemetryZone.end(zone);
  }

  /**
   * Decode the native file, or the existing dynamic single-mesh projection. A `.cmf` path reads with the CMF reader
   * and any other with Granny's, as Carbon's DoLoad chooses (TriGeometryRes.cpp:571-603).
   *
   * @adapted the read may run on a worker, so the load awaits it and keeps the data once the attempt is still current
   * @returns {Promise<number>} A `BlueAsyncRes.LoadingResult`: LR_SUCCESS or LR_FAILED.
   * @carbon
   */
  async _DoLoad()
  {
    let data;
    if (this.GetPath().startsWith(MeshPrefix))
    {
      const request = CjsMeshConstructor.parseQuery(this.GetPath().slice(MeshPrefix.length));
      if (!request) return BlueAsyncRes.LoadingResult.LR_FAILED;
      const bytes = this._dataStream.data;
      if (request.path.toLowerCase().endsWith(".cmf"))
        data = CjsCmfFormat.read(bytes, { meshIndex: request.meshIndex });
      else
      {
        const resMan = blueService.resMan;
        const attempt = resMan._GetResourceLoad(this);
        const format = this.constructor.getReader("gr2");
        const options = resMan._GetResourceRequest(this);
        const shared = await resMan.ReadFormatOnce(this, format, bytes, {
          ...options, formatOptions: { ...options.formatOptions, meshIndex: request.meshIndex }
        });
        resMan._AssertResourceLoad(this, attempt);
        data = shared.grannyFileInfo ? shared : CjsCmfFormat.loadShared(shared);
      }
    }
    else
    {
      const resMan = blueService.resMan;
      const attempt = resMan._GetResourceLoad(this);
      const request = resMan._GetResourceRequest(this);
      const cmf = normalizeResourceExtension(request.ext || getResourceExtension(this.GetPath())) === "cmf";
      const format = this.constructor.getReader(cmf ? "cmf" : "gr2");
      // cpp:598: a Granny file is reported before it is read.
      if (!cmf) TriGeometryRes.HandleGrannyDeprecation(this.GetPath());
      data = await resMan.ReadFormatOnce(this, format, this._dataStream.data, request);
      resMan._AssertResourceLoad(this, attempt);
    }
    const loaded = data.grannyFileInfo || data.grannyFileFormatRevision !== undefined
      ? this.ReadGrannyFile(data) : this.ReadCMFFile(data);
    return loaded ? BlueAsyncRes.LoadingResult.LR_SUCCESS : BlueAsyncRes.LoadingResult.LR_FAILED;
  }

  /**
   * Carbon DoPrepare (TriGeometryRes.cpp:611-677): ready once either reader has set up the meshes; with geometry loads
   * disabled it fails (cpp:622-625).
   *
   * @adapted each LOD's buffers are made at its first draw (CreateLodAllocations), not here, so
   *   CreateMeshesFromCMFFile (cpp:631) does not run, nor its per-mesh extractAudioGeometry call
   *   (cpp:2395-2398, not ported): no mesh has audio geometry. The granny file is kept rather than freed
   *   when it has no animations or bone bindings (cpp:654-672), since CPU readers (bounds, picking, decals)
   *   read it.
   * @returns {boolean} True when CMF data or a granny file is loaded.
   * @carbon
   */
  _DoPrepare()
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "TriGeometryRes::DoPrepare");
    try
    {
      // Tr2Renderer, through TriDevice: this module cannot import it.
      if (TriDevice.Tr2Renderer.isGeometryLoadDisabled()) return false;
      return this._cmfData !== null || this._grannyFile !== null;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon PrepareFromGrannyRes (TriGeometryRes.cpp:1306-1348): sets the meshes and skeletons
   * up from the CMF data the TriGrannyRes holds, shared, not copied, and keeps the resource
   * (m_sourceGranny). Every geometry made from one resource reads the same data; each owns
   * only its mesh records and its device buffers, which is all a blendshape bake writes.
   *
   * @adapted Carbon takes m_useCMF from its TriGrannyRes and sets up from whichever data
   *   that holds. Ours holds the shared GR2 projection, so the data shared is that
   *   projection's CMF data (TriGeometryRes.canonicalMorphSource), and the geometry
   *   reads as CMF. CreateMeshesFromCMFFile (cpp:1324) does not run here: each LOD's
   *   buffers are made from the shared data at its first draw or bake
   *   (CreateLodAllocations), as for every geometry, and its per-mesh extractAudioGeometry
   *   call (cpp:2395-2398) is skipped with it (see _DoPrepare).
   * @param {TriGrannyRes} resource Source Granny resource.
   * @returns {void}
   * @carbon
   */
  PrepareFromGrannyRes(resource)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "TriGeometryRes::PrepareFromGrannyRes");
    try
    {
      const source = resource.GetGrannyFile();
      if (source === null) return;

      const data = TriGeometryRes.canonicalMorphSource(source);
      this._useCMF = true;
      this.SetupMeshes__CmfData(data);
      this.SetupSkeletons__CmfData(data);

      this._sourceGranny = resource;
      this._SetPrepared(true);
      this._SetGood(true);
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * The existing dynamic mesh path reads its named source, preserving native attempt cancellation.
   *
   * @adapted Ours: a dynamic:/mesh/ path (CjsMeshConstructor) reads the file it names; others open through the base.
   * @returns {Promise<boolean>} True once the source is read; a path without the dynamic mesh prefix opens through
   *   the base class.
   */
  async _DoOpenStream()
  {
    if (!this.GetPath().startsWith(MeshPrefix))
    {
      return super._DoOpenStream();
    }
    const request = CjsMeshConstructor.parseQuery(this.GetPath().slice(MeshPrefix.length));
    if (!request)
    {
      const error = new Error("Invalid dynamic mesh path: " + this.GetPath());
      error.code = "CJS_GEOMETRY_DYNAMIC_PATH_INVALID";
      throw error;
    }
    const attempt = blueService.resMan._GetResourceLoad(this);
    const data = await blueService.resMan.ReadResource(request.path);
    blueService.resMan._AssertResourceLoad(this, attempt);
    this._dataStream = { form: "bytes", data };
    return true;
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
   * Identifies this resource and its path for device diagnostics.
   *
   * Carbon: TriGeometryRes::GetDescription (trinity/trinity/Resources/TriGeometryRes.cpp:531-536).
   *
   * @adapted Returns the description instead of writing an output string.
   * @returns {string} The resource kind and quoted path.
   * @carbon
   */
  GetDescription()
  {
    return `TriGeometryRes: '${this.GetPath()}'`;
  }

  /**
   * Restarts loading only when this resource is neither ready nor loading.
   *
   * Carbon: TriGeometryRes::OnPrepareResources (trinity/trinity/Resources/TriGeometryRes.cpp:504-513).
   *
   * @adapted The protected native callback uses the existing device-base _OnPrepareResources spelling.
   * @returns {boolean} True, including when loading has just been requested.
   * @carbon
   */
  _OnPrepareResources()
  {
    if (this.IsPrepared() || this.IsLoading()) return true;
    this.Initialize(this.path, this.ext);
    return true;
  }
}

// Declared as data rather than with decorators, so the resource tree loads from
// source without a transform. Field order is key order, and GetValues() exports
// in that order.

meta.decorateField(TriGeometryRes, "forceLod", type.boolean);
meta.decorateField(TriGeometryRes, "forcedLodIndex", type.int32);
meta.decorateField(TriGeometryRes, "name", type.string);
meta.decorateField(TriGeometryRes, "forcedLodIndex", meta.ui({
  group: "Debug"
}));
meta.decorateField(TriGeometryRes, "forceLod", meta.ui({
  group: "Debug"
}));
be.define({
  name: "TriGeometryRes",
  chainTo: BlueAsyncRes,
  interfaces: [ IBlueResource, ICacheable, ITr2InstanceData ],
  members: [
    [ be.ATTR, "forceLod", be.READWRITE ],
    [ be.ATTR, "forcedLodIndex", be.READWRITE ],
    [ be.ATTR, "name", be.READWRITE ],
    [ be.METHOD, "GetMeshCount", be.WRAP ],
    [ be.METHOD, "GetMeshAreaCount", be.WRAP ],
    [ be.METHOD, "GetMeshName", be.WRAP ],
    [ be.METHOD, "GetMeshAreaName", be.WRAP ],
    [ be.METHOD, "GetAreaBoundingBox", be.WRAP, "GetAreaBoundingBoxFromScript" ],
    [ be.METHOD, "GetBoundingBox", be.WRAP, "GetBoundingBoxFromScript" ],
    [ be.METHOD, "GetBoundingSphere", be.WRAP, "GetBoundingSphereFromScript" ],
    [ be.METHOD, "CalculateBoundingBoxFromTransform", be.WRAP ],
    [ be.METHOD, "RecalculateBoundingSphere", be.WRAP ],
    [ be.METHOD, "Reload", be.WRAP ],
    [ be.METHOD, "GetIntersectionPointNormalBone", be.WRAP ],
    [ be.METHOD, "GetAreaIntersectionPointNormalBone", be.WRAP ],
    [ be.METHOD, "PrepareRayCaster", be.WRAP ],
    [ be.METHOD, "ResetRayCaster", be.WRAP ],
    [ be.METHOD, "IsRayCasterReady", be.WRAP ],
    [ be.METHOD, "HasRayCasterPreparationFailed", be.WRAP ],
    [ be.ICACHEABLE_METHODS ],
    [ be.METHOD, "GetMeshVertexElements", be.WRAP ],
    [ be.METHOD, "SaveMesh", be.WRAP ]
  ],
  // TriGeometryRes.h:261-265: the C++ base list, in Carbon's order.
  inherit: [ BlueAsyncRes, ICacheable, Tr2DeviceResource, ITr2InstanceData ],
})(TriGeometryRes);
// MAP_INTERFACE rows from TriGeometryRes_Blue.cpp:40-43.
// Carbon: TriGeometryRes::ExposeToBlue (trinity/trinity/Resources/TriGeometryRes_Blue.cpp:175).
