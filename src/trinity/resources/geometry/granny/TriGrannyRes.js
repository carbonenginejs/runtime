// Source: trinity/trinity/Resources/TriGrannyRes.h
// Source: trinity/trinity/Resources/TriGrannyRes.cpp
// Source: trinity/trinity/Resources/TriGrannyRes_Blue.cpp
import { exposure as be } from "#be";
import { type, meta } from "#schema";
import { BlueAsyncRes, IBlueResource, ICacheable, blue as blueService } from "#blue";
import * as CcpLog from "#logging";
import { GeometryIO } from "#geometryio";
import { assertResourcePayloadObject } from "../../resourceBoundary.js";
import { Failed } from "../../../../trinityal/ALResult.js";
import { TriGeometryRes } from "../TriGeometryRes.js";
import { GrannyGetTotalTypeSize } from "../../../utilities/geometryUtils.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../../core/context/Tr2RenderContext.js";
import { Tr2GrannyIntersectionResult } from "./Tr2GrannyIntersectionResult.js";
import { CjsGrannyCurves } from "../../../curves/track/CjsGrannyCurves.js";

// std::numeric_limits<float>::min()
const FLOAT_MIN = 1.1754943508222875e-38;

const f = Math.fround;

/**
 * Moller-Trumbore ray / triangle test.
 *
 * Carbon: IntersectTri (trinity/trinity/Utilities/GeometryUtils.cpp:298-338; GeometryUtils.h:83).
 * The runtime has no port of it (the geometry resource intersects with its own helper), and the Granny
 * ray query needs Carbon's exact accept rules. Adapted: arithmetic is rounded to float32 step by step as
 * C++ `float` arithmetic is, and `u`, `v` and `dist` are returned as an object, not written through
 * references.
 *
 * @param {ArrayLike<number>} v0 Triangle vertex 0.
 * @param {ArrayLike<number>} v1 Triangle vertex 1.
 * @param {ArrayLike<number>} v2 Triangle vertex 2.
 * @param {ArrayLike<number>} pos Ray origin.
 * @param {ArrayLike<number>} dir Ray direction.
 * @returns {{u: number, v: number, dist: number}|null} The hit, or null.
 */
function IntersectTri(v0, v1, v2, pos, dir)
{
  const e1 = [ f(v1[0] - v0[0]), f(v1[1] - v0[1]), f(v1[2] - v0[2]) ];
  const e2 = [ f(v2[0] - v0[0]), f(v2[1] - v0[1]), f(v2[2] - v0[2]) ];
  const a = [
    f(f(dir[1] * e2[2]) - f(dir[2] * e2[1])),
    f(f(dir[2] * e2[0]) - f(dir[0] * e2[2])),
    f(f(dir[0] * e2[1]) - f(dir[1] * e2[0]))
  ];

  const det = f(f(f(e1[0] * a[0]) + f(e1[1] * a[1])) + f(e1[2] * a[2]));
  if (Math.abs(det) < FLOAT_MIN) return null;
  const invDet = f(1 / det);

  const t0 = [ f(pos[0] - v0[0]), f(pos[1] - v0[1]), f(pos[2] - v0[2]) ];
  const uu = f(f(f(f(t0[0] * a[0]) + f(t0[1] * a[1])) + f(t0[2] * a[2])) * invDet);
  if (uu < 0 || uu > 1) return null;

  const b = [
    f(f(t0[1] * e1[2]) - f(t0[2] * e1[1])),
    f(f(t0[2] * e1[0]) - f(t0[0] * e1[2])),
    f(f(t0[0] * e1[1]) - f(t0[1] * e1[0]))
  ];
  const vv = f(f(f(f(dir[0] * b[0]) + f(dir[1] * b[1])) + f(dir[2] * b[2])) * invDet);
  if (vv < 0 || f(uu + vv) > 1) return null;

  const t = f(f(f(f(e2[0] * b[0]) + f(e2[1] * b[1])) + f(e2[2] * b[2])) * invDet);
  if (t < 0) return null;

  return { u: uu, v: vv, dist: t };
}

/**
 * Offsets of the Position and Normal members of a Granny vertex type, and whether each is Real16
 * (BakeBlendshape's DatatypeInfo, TriGrannyRes.cpp:638-700).
 *
 * @param {Array<{name: string, type: number, arrayWidth: number}>} members Granny vertex type.
 * @returns {Object<string, {offset: number, half: boolean}>} Info by member name.
 */
function GrannyMemberInfos(members)
{
  const infos = {};
  let offset = 0;
  for (let i = 0; i < members.length; i++)
  {
    const member = members[i];
    if (member.name === "Position" || member.name === "Normal") infos[member.name] = { offset, half: member.type === 21 };
    offset += GrannyGetTotalTypeSize(member);
  }
  return infos;
}

/**
 * One float component, Real32 or Real16 (Vector3_16).
 *
 * @param {DataView} view Bytes.
 * @param {number} offset Element offset.
 * @param {number} axis Component.
 * @param {boolean} half Whether the element is Real16.
 * @returns {number} The value.
 */
function ReadGrannyFloat(view, offset, axis, half)
{
  return half ? HalfToFloat(view.getUint16(offset + axis * 2, true)) : view.getFloat32(offset + axis * 4, true);
}

/**
 * Writes one float component, Real32 or Real16 (Vector3_16).
 *
 * @param {DataView} view Bytes.
 * @param {number} offset Element offset.
 * @param {number} axis Component.
 * @param {boolean} half Whether the element is Real16.
 * @param {number} value The value.
 */
function WriteGrannyFloat(view, offset, axis, half, value)
{
  if (half) view.setUint16(offset + axis * 2, FloatToHalf(value), true);
  else view.setFloat32(offset + axis * 4, value, true);
}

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

/** FloatToHalf's float and the same four bytes as an integer. */
const HALF_FLOAT = new Float32Array(1); // alloc: made once for the module
const HALF_BITS = new Uint32Array(HALF_FLOAT.buffer); // alloc: its bits

/**
 * Float to IEEE half, rounding to nearest; subnormals flush to zero.
 *
 * @param {number} value The value.
 * @returns {number} Half bits.
 */
function FloatToHalf(value)
{
  HALF_FLOAT[0] = value;
  const u = HALF_BITS[0];
  const sign = (u >> 16) & 0x8000, exponent = ((u >> 23) & 0xff) - 127 + 15, mantissa = u & 0x7fffff;
  if (exponent <= 0) return sign;
  if (exponent >= 31) return sign | 0x7c00;
  // Added, not or-ed: a mantissa that rounds up to 1024 carries into the exponent.
  const half = sign + (exponent << 10) + Math.round(mantissa / 0x2000);
  return half;
}

/**
 * Runtime-owned Granny resource.
 *
 * The attached plain payload carries decoded Granny data. This resource
 * owns lifecycle identity; reader and engine-specific behavior stays outside.
 *
 * Carbon's `TriGrannyRes` holds the Granny file (`m_grannyFile`) or, for a `.cmf`, a `Tr2CmfContents`,
 * and every query reads `granny_file_info` or the CMF data. Here the payload is the shared GR2
 * projection `CjsGr2Format` emits (`models`, `meshes`, `animations`) and plays the part of
 * `granny_file_info`; `ValidateFileInfo` answers it. That projection is lossy, so a query it cannot
 * answer is marked `notImplemented` or `notSupported` at its own site. `Tr2CmfContents` is not ported
 * (trinity/dropped), so `m_cmfContents` is always empty: the CMF branch of each query is its
 * empty-contents outcome and a `.cmf` cannot be loaded.
 */
export class TriGrannyRes extends BlueAsyncRes
{
  /** Carbon's class name; never Function.name. */
  static className = "TriGrannyRes";

  /**
   * Ours: the options the load reads the granny file with, set to rebuild missing bounds.
   *
   * @type {object}
   */
  static formatOptions = { rebuildMissingBounds: true };

  /**
   * Ours: the reader the load reads the granny file with, made from geometryio's gr2 format at the first load and
   * kept, so every load shares one reader and its parse cache.
   *
   * @type {object|null}
   */
  static format = null;

  /**
   * m_memoryUsage: the sum of the file's expanded section sizes, set once the
   * Granny file is read (TriGrannyRes.cpp:253-258), so MotherLode can cache
   * the resource by size. A `.cmf` would take the stream's size (:213), but a
   * `.cmf` cannot load here, so it stays 0 and the cache does not keep it
   * (MotherLode.cpp:381-387), as for any failed load.
   *
   * @carbon
   */
  _memoryUsage = 0;

  /**
   * m_useCMF - whether the file is a `.cmf` (TriGrannyRes.h:140).
   *
   * @implemented
   * @carbon
   */
  _useCMF = true;

  /**
   * Ours: the curve tolerance from the path's `?tolerance=N` query, a whole number of millimetres at 1 m from the
   * joint; 0 without one. The load sets it on its file's record, which compiles the file's tracks with it
   * (CjsGrannyCurves.getCompiledTrack). The query is part of the path, so each tolerance is a resource of its own.
   */
  _curveTolerance = 0;

  /**
   * Carbon: ~TriGrannyRes (trinity/trinity/Resources/TriGrannyRes.cpp:157-171): releases file/arena.
   * @adapted Existing family cleanup releases the decoded JS graph and morph overrides; no Granny file/arena handle or native CMF contents is acquired.
   */
  _Destructor()
  {
    this._OnShutdown();
  }

  /**
   * Carbon DoLoad (TriGrannyRes.cpp:200-260). Browser reads may use a worker;
   * retain the decoded Granny projection after the manager checks cancellation.
   *
   * @adapted the read may run on a worker, so the load awaits it and keeps the Granny projection once the attempt is
   *   still current. Ours: the ?tolerance query.
   * @returns {Promise<number>} Native LoadingResult.
   * @carbon
   */
  async _DoLoad()
  {
    this._useCMF = this.GetFilePath().endsWith(".cmf");
    if (this._useCMF) return BlueAsyncRes.LoadingResult.LR_FAILED;
    // cpp:220.
    TriGeometryRes.HandleGrannyDeprecation(this.GetPath());
    // Ours: the curve tolerance, read as Carbon's resources read their query (FindFirstQueryArgumentByName).
    const tolerance = this._FindFirstQueryArgumentByName("tolerance");
    // Digits only: Number() would also take "", "0x10", "1e1" and " 5".
    if (tolerance !== null && !/^\d+$/.test(tolerance[1]))
    {
      throw new RangeError(`TriGrannyRes: ?tolerance must be a whole number of millimetres at 1 m, not "${tolerance[1]}".`);
    }
    this._curveTolerance = tolerance === null ? 0 : Number(tolerance[1]);
    const resMan = blueService.resMan;
    const attempt = resMan._GetResourceLoad(this);
    const Gr2 = GeometryIO.getGeometryHandler("gr2");
    const descriptor = this.constructor.format ??= new Gr2(this.constructor.formatOptions);
    // The section array is read from the header first: the read may transfer the bytes to a worker.
    const sections = Gr2.readSections(this._dataStream.data);
    const payload = await resMan.ReadFormatOnce(this, descriptor, this._dataStream.data,
      resMan._GetResourceRequest(this));
    resMan._AssertResourceLoad(this, attempt);
    assertResourcePayloadObject("TriGrannyRes", payload);
    this._grannyFile = payload;
    // Ours: the file's record compiles its tracks at this tolerance, once for every animation playing it.
    CjsGrannyCurves.getFileRecord(payload).tolerance = this._curveTolerance;
    this._memoryUsage = 0;
    for (let i = 0; i < sections.length; i++) this._memoryUsage += sections[i].expandedSize;
    return BlueAsyncRes.LoadingResult.LR_SUCCESS;
  }


  /**
   * Carbon `IsMemoryUsageKnown` (TriGrannyRes.cpp:1727-1730): known once loaded.
   *
   * @implemented
   * @returns {boolean}
   */
  IsMemoryUsageKnown()
  {
    return !this.IsLoading();
  }

  /**
   * Carbon `GetMemoryUsage` (TriGrannyRes.cpp:1732-1735): `m_memoryUsage`.
   *
   * @implemented
   * @returns {number} Bytes.
   */
  GetMemoryUsage()
  {
    return this._memoryUsage;
  }

  /**
   * Carbon Load (TriGrannyRes.cpp:173-198), exposed as LoadForTools.
   *
   * @adapted browser I/O and decoding use resMan's normal background/worker
   *   and main preparation queues instead of Carbon's inline stream read.
   * @param {string} path Resource path.
   * @returns {Promise<boolean>} Whether loading and preparation succeeded.
   */
  async Load(path)
  {
    this.CancelPendingLoad();
    this.Initialize(path, "raw");
    try
    {
      await blueService.resMan.Ready(this);
      return this.IsGood();
    }
    catch
    {
      return false;
    }
  }

  /**
   * Whether the file was loaded as a `.cmf`.
   *
   * Carbon: TriGrannyRes::IsUsingCMF (trinity/trinity/Resources/TriGrannyRes.cpp:1800-1807;
   * TriGrannyRes.h:112). This port returns the loaded representation's CMF flag,
   * corresponding to Carbon's Granny-enabled branch.
   *
   * @implemented
   * @returns {boolean} Whether `Load` was given a `.cmf`.
   * @carbon
   */
  IsUsingCMF()
  {
    return this._useCMF;
  }

  /**
   * Ours: the curve tolerance this file's animation tracks compile with, from its `?tolerance=N` query, as its load
   * set it on the file's record: the largest error allowed, in millimetres at 1 m from the joint. 0, the default,
   * samples what Carbon samples.
   *
   * @returns {number} The tolerance, a whole number of at least 0.
   */
  GetCurveTolerance()
  {
    return this._curveTolerance;
  }

  /**
   * Carbon GetGrannyFile (TriGrannyRes.h:50-53). Adapted: the decoded JS graph
   * represents the native Granny file; no pointer escapes into JavaScript.
   *
   * @adapted JavaScript has no Granny SDK: answers the decoded gr2 read, where Carbon answers its granny_file.
   * @returns {object|null} Retained Granny graph.
   * @carbon
   */
  GetGrannyFile()
  {
    return this._grannyFile;
  }

  /**
   * One skeleton of the file.
   *
   * Carbon: TriGrannyRes::GetGrannySkeleton (trinity/trinity/Resources/TriGrannyRes.cpp:351-380;
   * TriGrannyRes.h:55). Not implemented: it indexes `granny_file_info::Skeletons`, the file's skeleton
   * list, which the projection does not keep (a model carries its own skeleton record).
   *
   * @notImplemented the gr2 read keeps no file skeleton list (granny_file_info::Skeletons), only each model's own.
   * @param {number} _skeletonIx The skeleton index; not read.
   * @throws {Error} Always.
   * @carbon
   */
  GetGrannySkeleton(_skeletonIx)
  {
    throw new Error("TriGrannyRes.GetGrannySkeleton is not implemented in CarbonEngineJS.");
  }

  /**
   * One mesh of the file.
   *
   * Carbon: TriGrannyRes::GetGrannyMesh (trinity/trinity/Resources/TriGrannyRes.cpp:277-302;
   * TriGrannyRes.h:57). It logs and answers null with no file, no file info or an index that is too
   * high.
   *
   * Bug (TriGrannyRes.cpp:293-299; Carbon known defect CE-411): a negative index passes the `MeshCount <= meshIx` test
   * and reads before the mesh list; here that read gives undefined.
   *
   * @adapted the file is the payload and the mesh is its projected mesh record, not a `granny_mesh`.
   * @param {number} meshIx Mesh index.
   * @returns {object|null|undefined} The projected mesh, null, or undefined for a negative index.
   * @carbon
   */
  GetGrannyMesh(meshIx)
  {
    const payload = this.GetGrannyFile();

    if (!payload)
    {
      CcpLog.CCP_LOGERR("TriGrannyRes::GetGrannyMesh: Object has no Granny file");
      return null;
    }

    if (payload.meshes.length <= meshIx)
    {
      CcpLog.CCP_LOGERR("TriGrannyRes::GetGrannyMesh: meshindex too high");
      return null;
    }

    return payload.meshes[meshIx];
  }

  /**
   * The vertex type definition of a mesh's primary vertex data.
   *
   * Carbon: TriGrannyRes::GetGrannyVertexType (trinity/trinity/Resources/TriGrannyRes.cpp:304-315;
   * TriGrannyRes.h:60). Not implemented: it returns the `granny_data_type_definition` array, which the
   * projection replaces with deinterleaved channels.
   *
   * @notImplemented the gr2 read keeps fixed float channels, not the mesh's granny_data_type_definition array.
   * @param {number} _meshIx The mesh index; not read.
   * @throws {Error} Always.
   * @carbon
   */
  GetGrannyVertexType(_meshIx)
  {
    throw new Error("TriGrannyRes.GetGrannyVertexType is not implemented in CarbonEngineJS.");
  }

  /**
   * The size in bytes of one vertex of a mesh.
   *
   * Carbon: TriGrannyRes::GetVertexSize (trinity/trinity/Resources/TriGrannyRes.cpp:317-349;
   * TriGrannyRes.h:63). Not implemented: it is the total size of the vertex type definition (or the
   * CMF stride), neither of which the projection keeps.
   *
   * @notImplemented the gr2 read keeps no vertex type to total, and Tr2CmfContents (the CMF stride) is dropped.
   * @param {number} _meshIx The mesh index; not read.
   * @throws {Error} Always.
   * @carbon
   */
  GetVertexSize(_meshIx)
  {
    throw new Error("TriGrannyRes.GetVertexSize is not implemented in CarbonEngineJS.");
  }

  /**
   * The byte offset of a named vertex member.
   *
   * Carbon: TriGrannyRes::GetVertexComponentOffset (trinity/trinity/Resources/TriGrannyRes.cpp:382-410;
   * TriGrannyRes.h:67). Not implemented: it scans the vertex type definition, which the projection does not keep.
   *
   * @notImplemented the gr2 read keeps no vertex type definition to scan for the member.
   * @param {number} _meshIx The mesh index; not read.
   * @param {string} _componentName The vertex member's name; not read.
   * @throws {Error} Always.
   * @carbon
   */
  GetVertexComponentOffset(_meshIx, _componentName)
  {
    throw new Error("TriGrannyRes.GetVertexComponentOffset is not implemented in CarbonEngineJS.");
  }

  /**
   * The file info, reporting the reason when there is none.
   *
   * Carbon: TriGrannyRes::ValidateFileInfo (trinity/trinity/Resources/TriGrannyRes.cpp:1667-1684;
   * TriGrannyRes.h:80). Logs "No Granny file loaded" without a file and "Invalid Granny file" without
   * file info, and answers null.
   *
   * @adapted `granny_file_info*` is the payload, the projection `CjsGr2Format` emits. It has no
   *   separate "invalid file info" state, so only the first message applies.
   * @returns {object|null} The payload, or null.
   * @carbon
   */
  ValidateFileInfo()
  {
    const payload = this.GetGrannyFile();

    if (!payload)
    {
      CcpLog.CCP_LOGERR("No Granny file loaded");
      return null;
    }

    return payload;
  }

  /**
   * The file info when an animation index is in range.
   *
   * Carbon: TriGrannyRes::ValidateAnimationIx (trinity/trinity/Resources/TriGrannyRes.cpp:1648-1665;
   * TriGrannyRes.h:158), protected. Logs "Animation index out of bounds" and answers null for an index
   * outside the file's animations.
   *
   * @adapted JavaScript has no Granny SDK: checks and answers the decoded gr2 read, not a granny_file_info.
   * @param {number} ix Animation index.
   * @returns {object|null} The payload, or null.
   * @carbon
   */
  _ValidateAnimationIx(ix)
  {
    const fi = this.ValidateFileInfo();

    if (!fi) return null;

    if (ix < 0 || ix >= fi.animations.length)
    {
      CcpLog.CCP_LOGERR("Animation index out of bounds");
      return null;
    }

    return fi;
  }

  /**
   * Checks a mesh index against the CMF contents.
   *
   * Carbon: TriGrannyRes::ValidateMeshIndex (trinity/trinity/Resources/TriGrannyRes.cpp:1009-1022;
   * TriGrannyRes.h:161), protected. It only ever looks at `m_cmfContents`.
   *
   * @adapted `Be::Result<std::string>` success is undefined and the failure message is thrown. Since
   *   `Tr2CmfContents` is not ported the contents are always empty, so the first check always fails.
   * @param {number} _meshIx Mesh index.
   * @returns {void}
   * @throws {Error} "Tried to use an invalid CMF file".
   * @carbon
   */
  _ValidateMeshIndex(_meshIx)
  {
    throw new Error("Tried to use an invalid CMF file");
  }

  /**
   * The number of models, as Carbon counts them.
   *
   * Carbon: TriGrannyRes::GetModelCount (trinity/trinity/Resources/TriGrannyRes.cpp:959-982;
   * TriGrannyRes.h:76). Exposed as the read-only property "modelCount" (TriGrannyRes_Blue.cpp:50-53).
   *
   * bug: the Granny branch returns `fi->AnimationCount`, not `fi->ModelCount` (cpp:974), so a Granny
   * file's model count is its animation count (the CMF branch counts skeletons). Reproduced.
   *
   * @adapted JavaScript has no Granny SDK: AnimationCount is the decoded gr2 read's animations' length.
   * @returns {number} The number of animations of a loaded file; 0 for the CMF branch or without a file.
   * @carbon
   */
  GetModelCount()
  {
    if (this.IsUsingCMF()) return 0;

    const fi = this.ValidateFileInfo();

    if (!fi) return 0;

    return fi.animations.length;
  }

  /**
   * Carbon property "modelCount" (TriGrannyRes_Blue.cpp:50-53, MAP_PROPERTY_READONLY): `GetModelCount`.
   *
   * @implemented
   * @returns {number} The model count as GetModelCount gives it.
   */
  get modelCount()
  {
    return this.GetModelCount();
  }

  /**
   * The name of a model.
   *
   * Carbon: TriGrannyRes::GetModelName (trinity/trinity/Resources/TriGrannyRes.cpp:1686-1725;
   * TriGrannyRes.h:77). Exposed (TriGrannyRes_Blue.cpp:54-59, MAP_METHOD_AND_WRAP). An index past the
   * models logs "Model index out of bounds" and answers "".
   *
   * @adapted JavaScript has no Granny SDK: the name is read from the decoded gr2 read's model records. A .cmf load
   *   fails here, so the CMF branch answers "", Carbon's answer for a resource that is not good (cpp:1688-1693).
   * @param {number} ix Model index.
   * @returns {string} The name, or "".
   */
  GetModelName(ix)
  {
    if (this.IsUsingCMF()) return "";

    const fi = this.ValidateFileInfo();

    if (!fi) return "";

    if (ix >>> 0 >= fi.models.length)
    {
      CcpLog.CCP_LOGERR("Model index out of bounds");
      return "";
    }

    return fi.models[ix].name;
  }

  /**
   * The number of meshes.
   *
   * Carbon: TriGrannyRes::GetMeshCount (trinity/trinity/Resources/TriGrannyRes.cpp:984-1007;
   * TriGrannyRes.h:84). Exposed as the method "GetMeshCount" and the read-only property "meshCount"
   * (TriGrannyRes_Blue.cpp:60-67).
   *
   * @adapted JavaScript has no Granny SDK: MeshCount is the decoded gr2 read's meshes' length.
   * @returns {number} The mesh count; 0 for the CMF branch or without a file.
   */
  GetMeshCount()
  {
    if (this.IsUsingCMF()) return 0;

    const fi = this.ValidateFileInfo();

    if (!fi) return 0;

    return fi.meshes.length;
  }

  /**
   * Carbon property "meshCount" (TriGrannyRes_Blue.cpp:60-63, MAP_PROPERTY_READONLY): `GetMeshCount`.
   *
   * @implemented
   * @returns {number} The mesh count.
   */
  get meshCount()
  {
    return this.GetMeshCount();
  }

  /**
   * The mesh a query is about, or the reason there is none.
   *
   * The checks the Granny branch of each mesh query opens with (TriGrannyRes.cpp:1038-1046,
   * repeated in every query).
   *
   * Bug (TriGrannyRes.cpp:1044, :1084, :1120, :1161, :1206, :1244, :1286, :1349; Carbon known defect CE-409): the
   * unsigned index is compared as a signed granny_int32x, so an index of 2^31 or more passes and reads past the mesh
   * list; here that read gives undefined and the query throws.
   *
   * @adapted JavaScript has no Be::Result: the failure message is thrown.
   * @param {number} meshIx Mesh index, an unsigned 32-bit integer.
   * @returns {object} The projected mesh.
   * @throws {Error} "Tried to get file info on an invalid Granny file" or "Mesh index out of range".
   */
  _GetValidMesh(meshIx)
  {
    const fi = this.ValidateFileInfo();

    if (!fi) throw new Error("Tried to get file info on an invalid Granny file");

    if ((meshIx | 0) >= fi.meshes.length) throw new Error("Mesh index out of range");

    return fi.meshes[meshIx >>> 0];
  }

  /**
   * The number of areas of a mesh.
   *
   * Carbon: TriGrannyRes::GetMeshAreaCount (trinity/trinity/Resources/TriGrannyRes.cpp:1024-1062;
   * TriGrannyRes.h:87). Exposed (TriGrannyRes_Blue.cpp:68-72, MAP_METHOD_AND_WRAP). Carbon answers the
   * topology's group count, or `MaterialBindingCount` for a mesh with no topology.
   *
   * @adapted `Be::Result<std::string>` with the output `count` is the count returned and a failed
   *   result is a thrown `Error` with Carbon's message. The projection keeps the topology's index groups
   *   and not the material bindings, so a mesh with no topology answers 0.
   * @param {number} meshIx Mesh index.
   * @returns {number} The area count.
   * @throws {Error} "Tried to use an invalid CMF file", "Tried to get file info on an invalid Granny file" or "Mesh index out of range".
   */
  GetMeshAreaCount(meshIx)
  {
    if (this.IsUsingCMF()) this._ValidateMeshIndex(meshIx);

    return this._GetValidMesh(meshIx).indices.length;
  }

  /**
   * The name of a mesh.
   *
   * Carbon: TriGrannyRes::GetMeshName (trinity/trinity/Resources/TriGrannyRes.cpp:1064-1094;
   * TriGrannyRes.h:88). Exposed (TriGrannyRes_Blue.cpp:73-77, MAP_METHOD_AND_WRAP).
   *
   * @adapted the output `name` is returned and a failed `Be::Result` is thrown, as `GetMeshAreaCount`.
   * @param {number} meshIx Mesh index.
   * @returns {string} The name.
   * @throws {Error} The `GetMeshAreaCount` messages.
   */
  GetMeshName(meshIx)
  {
    if (this.IsUsingCMF()) this._ValidateMeshIndex(meshIx);

    return this._GetValidMesh(meshIx).name;
  }

  /**
   * The names of the bones a mesh binds.
   *
   * Carbon: TriGrannyRes::GetMeshBoneBindings (trinity/trinity/Resources/TriGrannyRes.cpp:1096-1134;
   * TriGrannyRes.h:91). Exposed (TriGrannyRes_Blue.cpp:78-82, MAP_METHOD_AND_WRAP).
   *
   * @adapted the output vector is returned (a new array) and a failed `Be::Result` is thrown.
   * @param {number} meshIx Mesh index.
   * @returns {string[]} The bone names, in binding order.
   * @throws {Error} The `GetMeshAreaCount` messages.
   */
  GetMeshBoneBindings(meshIx)
  {
    if (this.IsUsingCMF()) this._ValidateMeshIndex(meshIx);

    return this._GetValidMesh(meshIx).boneBindings.map(binding => binding.name);
  }

  /**
   * The vertex declaration elements of a mesh as `[usage, usageIndex]` pairs.
   *
   * Carbon: TriGrannyRes::GetMeshVertexElements (trinity/trinity/Resources/TriGrannyRes.cpp:1136-1176;
   * TriGrannyRes.h:92). Exposed (TriGrannyRes_Blue.cpp:83-87, MAP_METHOD_AND_WRAP). Not implemented:
   * Carbon builds the declaration from the Granny vertex type (`BuildFromGrannyVertexDecl`), and the
   * projection keeps eight fixed channels instead of the file's vertex members.
   *
   * @notImplemented BuildFromGrannyVertexDecl needs the mesh's vertex type, which the gr2 read does not keep.
   * @param {number} _meshIx The mesh index; not read.
   * @throws {Error} Always.
   */
  GetMeshVertexElements(_meshIx)
  {
    throw new Error("TriGrannyRes.GetMeshVertexElements is not implemented in CarbonEngineJS.");
  }

  /**
   * The number of triangles of a mesh.
   *
   * Carbon: TriGrannyRes::GetMeshTriangleCount (trinity/trinity/Resources/TriGrannyRes.cpp:1178-1222;
   * TriGrannyRes.h:93). Exposed (TriGrannyRes_Blue.cpp:88-92, MAP_METHOD_AND_WRAP). Carbon sums
   * `TriCount` over the topology's groups, and answers 0 for a mesh with no topology.
   *
   * @adapted the output `count` is returned and a failed `Be::Result` is thrown. A group's `TriCount`
   *   is the length of its `faces` view over three.
   * @param {number} meshIx Mesh index.
   * @returns {number} The triangle count.
   * @throws {Error} The `GetMeshAreaCount` messages.
   */
  GetMeshTriangleCount(meshIx)
  {
    if (this.IsUsingCMF()) this._ValidateMeshIndex(meshIx);

    let count = 0;

    const indices = this._GetValidMesh(meshIx).indices;
    for (let i = 0; i < indices.length; i++)
    {
      const group = indices[i];
      count += group.faces.length / 3;
    }

    return count;
  }

  /**
   * The number of morph targets of a mesh.
   *
   * Carbon: TriGrannyRes::GetMeshMorphCount (trinity/trinity/Resources/TriGrannyRes.cpp:1224-1258;
   * TriGrannyRes.h:94). Exposed (TriGrannyRes_Blue.cpp:93-97, MAP_METHOD_AND_WRAP). Carbon answers
   * `MorphTargetCount`, or the vertex annotation set count when it is 0.
   *
   * @adapted the output `count` is returned and a failed `Be::Result` is thrown. The projection lists
   *   the morph targets followed by the annotation sets that hold rows, so an annotation set with no
   *   rows is not counted.
   * @param {number} meshIx Mesh index.
   * @returns {number} The morph target count.
   * @throws {Error} The `GetMeshAreaCount` messages.
   */
  GetMeshMorphCount(meshIx)
  {
    if (this.IsUsingCMF()) this._ValidateMeshIndex(meshIx);

    return this._GetValidMesh(meshIx).morphTargets.length;
  }

  /**
   * The name of a morph target of a mesh.
   *
   * Carbon: TriGrannyRes::GetMeshMorphName (trinity/trinity/Resources/TriGrannyRes.cpp:1260-1317;
   * TriGrannyRes.h:95). Exposed (TriGrannyRes_Blue.cpp:98-103, MAP_METHOD_AND_WRAP). Carbon names the
   * morph target by `ScalarName`, or the annotation set by `Name`.
   *
   * @adapted the output `name` is returned and a failed `Be::Result` is thrown (the extra message is
   *   "Morph target index out of range").
   * @param {number} meshIx Mesh index.
   * @param {number} morphIx Morph target index.
   * @returns {string} The name.
   * @throws {Error} The `GetMeshAreaCount` messages, or "Morph target index out of range".
   */
  GetMeshMorphName(meshIx, morphIx)
  {
    if (this.IsUsingCMF()) this._ValidateMeshIndex(meshIx);

    const mesh = this._GetValidMesh(meshIx);

    if (morphIx >>> 0 >= mesh.morphTargets.length) throw new Error("Morph target index out of range");

    return mesh.morphTargets[morphIx].name;
  }

  /**
   * The lowercase, digit-free names of every morph target of a mesh.
   *
   * Carbon: TriGrannyRes::GetAllMeshMorphNamesNoDigits (trinity/trinity/Resources/TriGrannyRes.cpp:1319-1404;
   * TriGrannyRes.h:96). Exposed (TriGrannyRes_Blue.cpp:104-110, MAP_METHOD_AND_WRAP). The Granny branch
   * copies each name into a 1024-byte buffer, dropping the digits '0'-'9' and lowercasing 'A'-'Z'.
   *
   * quirk: the copy stops after 1023 characters kept (cpp:1361-1378), so a longer name is truncated.
   * Reproduced.
   *
   * @adapted the output vector is returned (a new array) and a failed `Be::Result` is thrown.
   * @param {number} meshIx Mesh index.
   * @returns {string[]} One name per morph target.
   * @throws {Error} The `GetMeshAreaCount` messages.
   */
  GetAllMeshMorphNamesNoDigits(meshIx)
  {
    if (this.IsUsingCMF()) this._ValidateMeshIndex(meshIx);

    const mesh = this._GetValidMesh(meshIx);

    return mesh.morphTargets.map(target =>
    {
      let name = "";

      for (const c of target.name)
      {
        if (name.length === 1023) break;
        if (c >= "0" && c <= "9") continue;
        name += c >= "A" && c <= "Z" ? c.toLowerCase() : c;
      }

      return name;
    });
  }

  /**
   * The number of animations.
   *
   * Carbon: TriGrannyRes::GetAnimationCount (trinity/trinity/Resources/TriGrannyRes.cpp:1547-1575;
   * TriGrannyRes.h:98). Exposed as the read-only property "animationCount" (TriGrannyRes_Blue.cpp:111-114).
   *
   * @adapted JavaScript has no Granny SDK: AnimationCount is the decoded gr2 read's animations' length.
   * @returns {number} The animation count; 0 for the CMF branch or without a file.
   * @carbon
   */
  GetAnimationCount()
  {
    if (this.IsUsingCMF()) return 0;

    const fi = this.ValidateFileInfo();

    if (!fi) return 0;

    return fi.animations.length;
  }

  /**
   * Carbon property "animationCount" (TriGrannyRes_Blue.cpp:111-114, MAP_PROPERTY_READONLY): `GetAnimationCount`.
   *
   * @implemented
   * @returns {number} The animation count.
   */
  get animationCount()
  {
    return this.GetAnimationCount();
  }

  /**
   * The name of an animation.
   *
   * Carbon: TriGrannyRes::GetAnimationName (trinity/trinity/Resources/TriGrannyRes.cpp:1577-1610;
   * TriGrannyRes.h:99). Exposed (TriGrannyRes_Blue.cpp:115-119, MAP_METHOD_AND_WRAP).
   *
   * @adapted JavaScript has no Granny SDK: the name is read from the decoded gr2 read's animation records. A .cmf
   *   load fails here, so the CMF branch answers "", Carbon's answer for a resource that is not good (cpp:1579-1584).
   * @param {number} ix Animation index.
   * @returns {string} The name, or "" for an index outside the animations.
   */
  GetAnimationName(ix)
  {
    if (this.IsUsingCMF()) return "";

    const fi = this._ValidateAnimationIx(ix);

    if (!fi) return "";

    return fi.animations[ix].name;
  }

  /**
   * The duration of an animation in seconds.
   *
   * Carbon: TriGrannyRes::GetAnimationDuration (trinity/trinity/Resources/TriGrannyRes.cpp:1612-1646;
   * TriGrannyRes.h:101). Exposed (TriGrannyRes_Blue.cpp:120-125, MAP_METHOD_AND_WRAP).
   *
   * @adapted JavaScript has no Granny SDK: the duration is read from the decoded gr2 read's animation records.
   * @param {number} ix Animation index.
   * @returns {number} The duration, or 0 for an index outside the animations.
   */
  GetAnimationDuration(ix)
  {
    if (this.IsUsingCMF()) return 0;

    const fi = this._ValidateAnimationIx(ix);

    if (!fi) return 0;

    return fi.animations[ix].duration;
  }

  /**
   * The number of track groups of the file.
   *
   * Carbon: TriGrannyRes::GetTrackGroupCount (trinity/trinity/Resources/TriGrannyRes.cpp:1504-1521;
   * TriGrannyRes.h:106). Exposed (TriGrannyRes_Blue.cpp:127). Not implemented: it counts
   * `granny_file_info::TrackGroups`, the file's own list; the projection keeps track groups only under
   * each animation.
   *
   * @notImplemented the gr2 read keeps no file track group list (granny_file_info::TrackGroups), only each animation's.
   * @throws {Error} Always.
   */
  GetTrackGroupCount()
  {
    throw new Error("TriGrannyRes.GetTrackGroupCount is not implemented in CarbonEngineJS.");
  }

  /**
   * The name of a track group of the file.
   *
   * Carbon: TriGrannyRes::GetTrackGroupName (trinity/trinity/Resources/TriGrannyRes.cpp:1523-1545;
   * TriGrannyRes.h:105). Exposed (TriGrannyRes_Blue.cpp:128-132). Not implemented, as `GetTrackGroupCount`.
   *
   * @notImplemented the gr2 read keeps no file track group list (granny_file_info::TrackGroups), only each animation's.
   * @param {number} _groupIdx The track group index; not read.
   * @throws {Error} Always.
   */
  GetTrackGroupName(_groupIdx)
  {
    throw new Error("TriGrannyRes.GetTrackGroupName is not implemented in CarbonEngineJS.");
  }

  /**
   * The number of vector tracks of a track group of the file.
   *
   * Carbon: TriGrannyRes::GetVectorTrackCount (trinity/trinity/Resources/TriGrannyRes.cpp:1406-1427;
   * TriGrannyRes.h:103). Exposed (TriGrannyRes_Blue.cpp:133-137). Not implemented, as `GetTrackGroupCount`.
   *
   * @notImplemented the gr2 read keeps no file track group list (granny_file_info::TrackGroups), only each animation's.
   * @param {number} _groupIdx The track group index; not read.
   * @throws {Error} Always.
   */
  GetVectorTrackCount(_groupIdx)
  {
    throw new Error("TriGrannyRes.GetVectorTrackCount is not implemented in CarbonEngineJS.");
  }

  /**
   * The name of a vector track of a track group of the file.
   *
   * Carbon: TriGrannyRes::GetVectorTrackName (trinity/trinity/Resources/TriGrannyRes.cpp:1429-1453;
   * TriGrannyRes.h:104). Exposed (TriGrannyRes_Blue.cpp:138-143). Not implemented, as `GetTrackGroupCount`.
   *
   * @notImplemented the gr2 read keeps no file track group list (granny_file_info::TrackGroups), only each animation's.
   * @param {number} _groupIdx The track group index; not read.
   * @param {number} _ix The vector track index; not read.
   * @throws {Error} Always.
   */
  GetVectorTrackName(_groupIdx, _ix)
  {
    throw new Error("TriGrannyRes.GetVectorTrackName is not implemented in CarbonEngineJS.");
  }

  /**
   * The number of event (text) tracks of a track group of the file.
   *
   * Carbon: TriGrannyRes::GetEventTrackCount (trinity/trinity/Resources/TriGrannyRes.cpp:1455-1476;
   * TriGrannyRes.h:107). Exposed (TriGrannyRes_Blue.cpp:144-148). Not implemented: the projection keeps no text tracks.
   *
   * @notImplemented the gr2 read keeps no text tracks, nor the file's track group list (granny_file_info::TrackGroups).
   * @param {number} _groupIdx The track group index; not read.
   * @throws {Error} Always.
   */
  GetEventTrackCount(_groupIdx)
  {
    throw new Error("TriGrannyRes.GetEventTrackCount is not implemented in CarbonEngineJS.");
  }

  /**
   * The name of an event (text) track of a track group of the file.
   *
   * Carbon: TriGrannyRes::GetEventTrackName (trinity/trinity/Resources/TriGrannyRes.cpp:1478-1502;
   * TriGrannyRes.h:108). Exposed (TriGrannyRes_Blue.cpp:149-154). Not implemented: the projection keeps no text tracks.
   *
   * @notImplemented the gr2 read keeps no text tracks, nor the file's track group list (granny_file_info::TrackGroups).
   * @param {number} _groupIdx The track group index; not read.
   * @param {number} _ix The event track index; not read.
   * @throws {Error} Always.
   */
  GetEventTrackName(_groupIdx, _ix)
  {
    throw new Error("TriGrannyRes.GetEventTrackName is not implemented in CarbonEngineJS.");
  }

  /**
   * The nearest triangle a ray hits.
   *
   * Carbon: TriGrannyRes::RayIntersection (trinity/trinity/Resources/TriGrannyRes.cpp:2096-2276;
   * TriGrannyRes.h:110) and, for a Granny file, `GrannyRayIntersection` (cpp:1830-2085). Exposed
   * (TriGrannyRes_Blue.cpp:157-165, MAP_METHOD_AND_WRAP). Each triangle of the chosen mesh (every mesh
   * when `meshIndex` is negative) and area (every area when `areaIndex` is negative; it needs a mesh)
   * is tested with `IntersectTri`; the nearest hit fills the result: position, and the interpolated
   * normal (normalised), first texture coordinates and the first bone index of the first vertex when the
   * mesh has those channels.
   *
   * quirk: like Carbon, a hit is found among triangles whose `dist` is below the closest so far with no
   * back-face test; two triangles at the same distance keep the first.
   *
   * @adapted the file is the payload and its channels are the projection's float arrays, so the
   *   vertex members are read from `vertex.position`, `normal`, `texcoord0` and `blendIndice` with the
   *   channel's own width (a four-wide position is read as its first three). Carbon reads the bone index
   *   as the first byte of the vertex's index member; the projection holds it as a number. A mesh with no
   *   index stream is skipped, as one with no `PrimaryTopology` is. A mesh without a position channel is skipped.
   * @param {ArrayLike<number>} pos Ray origin.
   * @param {ArrayLike<number>} dir Ray direction.
   * @param {number} meshIndex Mesh to test; negative for all.
   * @param {number} areaIndex Area to test; negative for all.
   * @returns {Tr2GrannyIntersectionResult|null} The hit, or null.
   */
  RayIntersection(pos, dir, meshIndex, areaIndex)
  {
    if (this.IsUsingCMF()) return null;

    const fi = this.GetGrannyFile();

    if (!fi) return null;

    if (meshIndex >= 0 && meshIndex >= fi.meshes.length) return null;
    if (areaIndex >= 0 && meshIndex < 0) return null;
    if (areaIndex >= 0)
    {
      if (!fi.meshes[meshIndex].indexBuffer) return null;
      if (areaIndex >= fi.meshes[meshIndex].indices.length) return null;
    }

    const meshCount = meshIndex >= 0 ? 1 : fi.meshes.length;
    const meshOffset = meshIndex >= 0 ? meshIndex : 0;
    let closestDist = 3.4028234663852886e38;
    let result = null;

    for (let i = 0; i < meshCount; ++i)
    {
      const mesh = fi.meshes[i + meshOffset];

      if (!mesh.indexBuffer) continue;

      const vertices = mesh.vertex;
      const vertexCount = mesh.vertexCount ?? vertices.position.length / 3;

      if (!vertices.position.length) continue;

      const positionWidth = vertices.position.length / vertexCount;
      const normalWidth = vertices.normal.length / vertexCount;
      const uvWidth = vertices.texcoord0.length / vertexCount;
      const boneWidth = vertices.blendIndice.length / vertexCount;
      const area = areaIndex >= 0 ? mesh.indices[areaIndex] : null;
      let index = area ? area.firstElement * 3 : 0;
      const triCount = area ? area.faces.length / 3 : mesh.indexBuffer.length / 3;

      for (let j = 0; j < triCount; ++j)
      {
        const a = mesh.indexBuffer[index++];
        const b = mesh.indexBuffer[index++];
        const c = mesh.indexBuffer[index++];
        const p0 = vertices.position.subarray(a * positionWidth, a * positionWidth + 3);
        const p1 = vertices.position.subarray(b * positionWidth, b * positionWidth + 3);
        const p2 = vertices.position.subarray(c * positionWidth, c * positionWidth + 3);
        const hit = IntersectTri(p0, p1, p2, pos, dir);

        if (hit === null || !(hit.dist < closestDist)) continue;

        closestDist = hit.dist;
        result = new Tr2GrannyIntersectionResult();
        result.meshIndex = i + meshOffset;
        result.areaIndex = area ? areaIndex : this._FindAreaIndex(mesh, index - 3);

        for (let k = 0; k < 3; ++k)
        {
          result.position[k] = f(f(p0[k] + f(f(p1[k] - p0[k]) * hit.u)) + f(f(p2[k] - p0[k]) * hit.v));
        }
        result.hasPosition = true;

        if (normalWidth)
        {
          const n = [ 0, 0, 0 ];
          for (let k = 0; k < 3; ++k)
          {
            const n0 = vertices.normal[a * normalWidth + k];
            n[k] = f(f(n0 + f(f(vertices.normal[b * normalWidth + k] - n0) * hit.u)) + f(f(vertices.normal[c * normalWidth + k] - n0) * hit.v));
          }
          const length = f(Math.sqrt(f(f(f(n[0] * n[0]) + f(n[1] * n[1])) + f(n[2] * n[2]))));
          for (let k = 0; k < 3; ++k) result.normal[k] = f(n[k] / length);
          result.hasNormal = true;
        }
        else
        {
          result.normal.fill(0);
          result.hasNormal = false;
        }

        if (uvWidth)
        {
          for (let k = 0; k < 2; ++k)
          {
            const t0 = vertices.texcoord0[a * uvWidth + k];
            result.uv[k] = f(f(t0 + f(f(vertices.texcoord0[b * uvWidth + k] - t0) * hit.u)) + f(f(vertices.texcoord0[c * uvWidth + k] - t0) * hit.v));
          }
          result.hasUv = true;
        }
        else
        {
          result.uv.fill(0);
          result.hasUv = false;
        }

        if (boneWidth)
        {
          result.boneIndex = vertices.blendIndice[a * boneWidth];
          result.hasBoneIndex = true;
        }
        else
        {
          result.boneIndex = -1;
          result.hasBoneIndex = false;
        }
      }
    }

    return result;
  }

  /**
   * The area whose triangle range holds a triangle's first index.
   *
   * Carbon: FindAreaIndex, an anonymous-namespace helper of TriGrannyRes.cpp (cpp:1937-1948). The index
   * is divided by 3 and the first group with `TriFirst <= index < TriFirst + TriCount` wins.
   *
   * @adapted JavaScript has no Granny SDK: the topology's groups are the decoded mesh's index groups.
   * @param {object} mesh A projected mesh.
   * @param {number} index Index of the triangle's first vertex index.
   * @returns {number} The area index, or -1.
   */
  _FindAreaIndex(mesh, index)
  {
    const triangle = Math.trunc(index / 3);

    for (let i = 0; i < mesh.indices.length; ++i)
    {
      const group = mesh.indices[i];

      if (triangle >= group.firstElement && triangle < group.firstElement + group.faces.length / 3) return i;
    }

    return -1;
  }

  /**
   * Carbon CreateGeometryRes (TriGrannyRes.cpp:1737-1752): a new geometry, set up from this resource's shared data.
   *
   * @adapted the geometry is returned rather than through an out pointer, and its device buffers are made at its first
   *   draw or bake (PrepareFromGrannyRes).
   * @returns {TriGeometryRes} The geometry.
   */
  CreateGeometryRes()
  {
    const geometry = new TriGeometryRes();
    geometry.PrepareFromGrannyRes(this);
    return geometry;
  }

  /**
   * Bakes a blendshape by naming each morph target's weight.
   *
   * Carbon: TriGrannyRes::BakeBlendshape (trinity/trinity/Resources/TriGrannyRes.cpp:417-421;
   * TriGrannyRes.h:73), the overload taking `NameToWeightMap`. Not implemented: it blends the morph
   * targets into a vertex buffer and uploads it through a `Tr2SuballocatedBuffer::Allocation`.
   *
   * @notImplemented Carbon calls it nowhere, and the gr2 read keeps no Granny vertex bytes for the bake to blend.
   * @param {number} _meshIx The mesh index; not read.
   * @param {*} _nameToWeight The morph target weights by name; not read.
   * @param {*} _vertexData The vertex buffer allocation to write; not read.
   * @param {*} _renderContext The render context for the upload; not read.
   * @param {number} _vertexDataSize The vertex data size in bytes; not read.
   * @throws {Error} Always.
   * @carbon
   */
  BakeBlendshape__NameToWeight(_meshIx, _nameToWeight, _vertexData, _renderContext, _vertexDataSize)
  {
    throw new Error("TriGrannyRes.BakeBlendshape__NameToWeight is not implemented in CarbonEngineJS.");
  }

  /**
   * Bakes a blendshape from a weight list matching the morph target layout.
   *
   * Carbon: TriGrannyRes::BakeBlendshape (trinity/trinity/Resources/TriGrannyRes.cpp:412-415;
   * TriGrannyRes.h:76), the overload taking `std::vector<float>` weights. Not implemented, as
   * `BakeBlendshape__NameToWeight`.
   *
   * @notImplemented the gr2 read keeps no Granny vertex bytes; its one caller, BakeBlendshapeFromScript, bakes itself.
   * @param {number} _meshIx The mesh index; not read.
   * @param {number[]} _weights The morph target weights, in layout order; not read.
   * @param {*} _vertexData The vertex buffer allocation to write; not read.
   * @param {*} _renderContext The render context for the upload; not read.
   * @param {number} _vertexDataSize The vertex data size in bytes; not read.
   * @throws {Error} Always.
   * @carbon
   */
  BakeBlendshape__Weights(_meshIx, _weights, _vertexData, _renderContext, _vertexDataSize)
  {
    throw new Error("TriGrannyRes.BakeBlendshape__Weights is not implemented in CarbonEngineJS.");
  }

  /**
   * The shared body of the blendshape bakes.
   *
   * Carbon: TriGrannyRes::BakeBlendshape (trinity/trinity/Resources/TriGrannyRes.cpp:423-957;
   * TriGrannyRes.h:171), protected, the overload with the optional name map and `deltaOnly`. Not
   * implemented, as `BakeBlendshape__NameToWeight`.
   *
   * @notImplemented the gr2 read keeps no Granny vertex bytes, and its CMF branch needs Tr2CmfContents (dropped).
   * @param {number} _meshIx The mesh index; not read.
   * @param {number[]} _weights The morph target weights, in layout order; not read.
   * @param {*} _vertexData The vertex buffer allocation to write; not read.
   * @param {*} _renderContext The render context for the upload; not read.
   * @param {number} _vertexDataSize The vertex data size in bytes; not read.
   * @param {*} _nameToWeight The morph target weights by name, or null; not read.
   * @param {boolean} _deltaOnly Whether only the deltas are baked; not read.
   * @throws {Error} Always.
   * @carbon
   */
  _BakeBlendshape__DeltaOnly(_meshIx, _weights, _vertexData, _renderContext, _vertexDataSize, _nameToWeight, _deltaOnly)
  {
    throw new Error("TriGrannyRes._BakeBlendshape__DeltaOnly is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon BakeBlendshape's Granny branch (TriGrannyRes.cpp:566-900) for a destination geometry
   * read as Granny: the base vertices as Granny stores them, plus each weighted target's Position and
   * Normal (Real32 or Real16, either side), from morph targets or, without them, the vertex
   * annotation sets; uploaded into the destination's LOD-zero allocation, whose size must match.
   *
   * @adapted the Granny mesh is the destination geometry's own granny file (the same file this
   *   resource reads as shared data), since Carbon bakes from the file's vertex bytes and this
   *   resource does not keep them. Name-to-weight and delta-only baking are not reached here.
   * @param {number} meshIx Granny mesh index in the file.
   * @param {ArrayLike<number>} weights One weight per target.
   * @param {TriGeometryRes} geom Destination geometry read as Granny.
   * @returns {boolean} True after a successful vertex upload.
   * @throws {Error} With Carbon's messages, when the mesh, weights or destination do not fit.
   * @carbon
   */
  _BakeBlendshape__GrannyFile(meshIx, weights, geom)
  {
    const mesh = geom.GetGrannyInfo().Meshes[meshIx];
    if (!mesh) throw new Error("Mesh index out of range");
    const lod = geom.GetMeshLod__LodIndex(meshIx, 0);
    if (!lod) throw new Error("Trying to bake using geometryRes with NULL lod");
    if (!lod.allocationsValid) throw new Error("Trying to bake to a null vertex buffer");
    const vertices = mesh.PrimaryVertexData.Vertices;
    const vertexCount = vertices.count, bytesPerVertex = vertices.stride;
    if (vertexCount * bytesPerVertex !== lod.vertexCount * lod.mesh.bytesPerVertex) throw new Error("TriGrannyRes::BakeBlendshape: Incorrect vertex buffer size");

    const annotations = mesh.PrimaryVertexData.VertexAnnotationSets ?? [];
    const fromAnnotations = !(mesh.MorphTargets ?? []).length;
    const numBlends = fromAnnotations ? annotations.length : mesh.MorphTargets.length;
    if (numBlends === 0) return true;
    if (weights.length !== numBlends)
    {
      throw new Error("TriGrannyRes::BakeBlendshape: Incorrect number of weights - " + weights.length + " given, " + numBlends + " expected");
    }
    const typed = annotations.find(set => set.VertexAnnotations && set.VertexAnnotations.type);
    const blendFormat = fromAnnotations
      ? (typed ? typed.VertexAnnotations.type : null)
      : mesh.MorphTargets[0].VertexData.Vertices.type;

    const local = new Uint8Array(vertices.bytes); // alloc: Carbon's localVertexData
    const context = Tr2RenderContext_GetMainThreadRenderContext();
    if (!blendFormat)
    {
      if (Failed(lod.vertexAllocation.Update(local, context))) throw new Error("Blendshape vertex upload failed");
      return true;
    }
    const infos = GrannyMemberInfos(vertices.type), blendInfos = GrannyMemberInfos(blendFormat);
    const baseView = new DataView(local.buffer);
    for (let j = 0; j < numBlends; ++j)
    {
      const weight = Math.fround(weights[j]);
      if (weight < Math.fround(1e-4)) continue;
      const blend = fromAnnotations ? annotations[j].VertexAnnotations : mesh.MorphTargets[j].VertexData.Vertices;
      const vertexIndices = fromAnnotations ? annotations[j].VertexAnnotationIndices : null;
      const count = fromAnnotations ? (vertexIndices ? vertexIndices.length : 0) : blend.count;
      if (!fromAnnotations && count !== vertexCount)
      {
        throw new Error("TriGrannyRes::BakeBlendshape: Vertex count of morph target doesn't match vertex count of base vertex data");
      }
      const blendView = new DataView(blend.bytes.buffer, blend.bytes.byteOffset, blend.bytes.byteLength);
      const names = [ "Position", "Normal" ];
      for (let k = 0; k < names.length; k++)
      {
        const name = names[k];
        const base = infos[name], delta = blendInfos[name];
        if (!base || !delta) continue;
        for (let i = 0; i < count; ++i)
        {
          const vertexIx = vertexIndices ? vertexIndices[i] : i;
          const baseOffset = vertexIx * bytesPerVertex + base.offset, deltaOffset = i * blend.stride + delta.offset;
          for (let axis = 0; axis < 3; axis++)
          {
            const value = ReadGrannyFloat(baseView, baseOffset, axis, base.half)
              + weight * ReadGrannyFloat(blendView, deltaOffset, axis, delta.half);
            WriteGrannyFloat(baseView, baseOffset, axis, base.half, value);
          }
        }
      }
    }
    if (Failed(lod.vertexAllocation.Update(local, context))) throw new Error("Blendshape vertex upload failed");
    return true;
  }

  /**
   * Bakes weights from immutable source channels into an allocated destination.
   * Carbon: TriGrannyRes.cpp:423-565,1754-1798. Adapted: Granny is normalized
   * to CMF by the JS reader, so its absolute-target arithmetic is used even
   * for GR2 input. Unsupported packed frames fail before upload. Float32
   * operations retain the native threshold and do not clamp weights above one.
   * As in Carbon, CPU source channels stay immutable; only the destination
   * vertex allocation is rewritten. Picking retains the source geometry.
   *
   * @adapted
   * @param {number} meshIx Source and destination mesh index.
   * @param {ArrayLike<number>} weights Weights in exact source target order.
   * @param {TriGeometryRes} geom Independently owned destination geometry.
   * @returns {boolean} True after a successful vertex upload.
   */
  BakeBlendshapeFromScript(meshIx, weights, geom)
  {
    if (!geom.IsUsingCMF())
    {
      if (this._morphOffsetOverrides.size || this._vertexWeightOverrides.size) throw new Error("Morph offset and vertex weight overrides require CMF geometry");
      return this._BakeBlendshape__GrannyFile(meshIx, weights, geom);
    }
    const source = TriGeometryRes.canonicalMorphSource(this.GetGrannyFile()).meshes[meshIx];
    const destination = geom.GetMeshData(meshIx);
    const lod = geom.GetMeshLod__LodIndex(meshIx, 0);
    if (!source || !destination || !lod || !lod.allocationsValid) throw new Error("Blendshape requires a valid allocated destination LOD");
    if (weights.length !== source.morphTargets.targets.length) throw new RangeError("Blendshape weight count does not match targets");
    if (source.decl.some(element => /PackedTangent/.test(element.usage))) throw new Error("Packed tangent blendshape baking is not implemented");
    const base = source.lods[0].vertex;
    const destinationLod = geom.GetCMFLod(meshIx, lod);
    const destinationVertex = destinationLod ? destinationLod.vertex : null;
    if (!base.position || !destinationVertex || destinationVertex.position.length !== base.position.length) throw new Error("Blendshape destination layout mismatch");
    const vertex = Object.fromEntries(Object.entries(base).map(([key, value]) => [key, value.slice()]));
    const weightOverride = this._vertexWeightOverrides.get(meshIx);
    if (weightOverride)
    {
      vertex.blendIndice = weightOverride.blendIndice;
      vertex.blendWeight = weightOverride.blendWeight;
    }

    for (let index = 0; index < weights.length; index++)
    {
      const weight = f(weights[index]);
      if (!Number.isFinite(weight)) throw new TypeError("Blendshape weights must be finite float32 values");
      if (weight < f(1e-4)) continue;
      const target = source.lods[0].morphTargets[index].vertex;
      const override = this._morphOffsetOverrides.get(`${meshIx}:${index}`);
      const channels = ["position", "normal", "tangent", "binormal"];
      for (let k = 0; k < channels.length; k++)
      {
        const channel = channels[k];
        if (!target[channel]) continue;
        if (!base[channel] || target[channel].length !== base[channel].length) throw new Error("Blendshape channel layout mismatch");
        const offsets = override ? override[channel] : null;
        for (let i = 0; i < vertex[channel].length; i++)
          vertex[channel][i] = f(vertex[channel][i] + f(weight * (offsets ? offsets[i] : f(target[channel][i] - base[channel][i]))));
      }
    }
    const packed = TriGeometryRes.packLodGeometry({ ...source, lods: [{ ...source.lods[0], vertex }] }, 0);
    if (packed.vertex.stride !== destination.bytesPerVertex || packed.vertex.count !== lod.vertexCount) throw new Error("Blendshape destination buffer mismatch");
    if (Failed(lod.vertexAllocation.Update(packed.vertex.bytes, Tr2RenderContext_GetMainThreadRenderContext())))
    {
      throw new Error("Blendshape vertex upload failed");
    }
    return true;
  }

  /**
   * A morph target's base positions and offsets, read from the data the bake uses.
   *
   * Carbon bakes shipped morph data and has no way to replace it.
   *
   * @param {number} meshIx Mesh index.
   * @param {number} morphIx Morph target index.
   * @returns {{base: Float32Array, position: Float32Array, normal: ?Float32Array}} Fresh copies.
   */
  GetMorphTargetOffsets(meshIx, morphIx)
  {
    const lod = TriGeometryRes.canonicalMorphSource(this.GetGrannyFile()).meshes[meshIx].lods[0];
    const target = lod.morphTargets[morphIx].vertex;
    const offsets = channel => Float32Array.from(target[channel], (value, i) => f(value - lod.vertex[channel][i]));
    return {
      base: Float32Array.from(lod.vertex.position),
      position: offsets("position"),
      normal: target.normal && lod.vertex.normal ? offsets("normal") : null
    };
  }

  /**
   * Replaces one morph target's offsets for later bakes, in memory only.
   *
   * The shipped data stays untouched.
   *
   * @param {number} meshIx Mesh index.
   * @param {number} morphIx Morph target index.
   * @param {Float32Array} position Replacement position offsets.
   * @param {?Float32Array} [normal=null] Replacement normal offsets; null keeps the shipped ones.
   * @returns {void}
   */
  SetMorphTargetOffsets(meshIx, morphIx, position, normal = null)
  {
    const lod = TriGeometryRes.canonicalMorphSource(this.GetGrannyFile()).meshes[meshIx].lods[0];
    if (position.length !== lod.vertex.position.length) throw new RangeError("Morph offset override does not match the mesh");
    this._morphOffsetOverrides.set(`${meshIx}:${morphIx}`, normal ? { position, normal } : { position });
  }

  /**
   * A mesh's base positions, skin influences and the names of the bones its influences index, read from the data the
   * bake uses.
   *
   * Carbon bakes shipped skin weights and has no way to replace them.
   *
   * @param {number} meshIx Mesh index.
   * @returns {{base: Float32Array, blendIndice: Float32Array, blendWeight: Float32Array, bones: string[]}} Fresh copies.
   */
  GetVertexWeights(meshIx)
  {
    const mesh = TriGeometryRes.canonicalMorphSource(this.GetGrannyFile()).meshes[meshIx], vertex = mesh.lods[0].vertex;
    return {
      base: Float32Array.from(vertex.position),
      blendIndice: Float32Array.from(vertex.blendIndice),
      blendWeight: Float32Array.from(vertex.blendWeight),
      bones: mesh.boneBindings.map(binding => binding.name)
    };
  }

  /**
   * Replaces one mesh's skin influences for later bakes, in memory only.
   *
   * The shipped data stays untouched.
   *
   * @param {number} meshIx Mesh index.
   * @param {Float32Array} blendIndice Replacement bone indices, as `GetVertexWeights` gives them.
   * @param {Float32Array} blendWeight Replacement weights.
   * @returns {void}
   */
  SetVertexWeightOverrides(meshIx, blendIndice, blendWeight)
  {
    const vertex = TriGeometryRes.canonicalMorphSource(this.GetGrannyFile()).meshes[meshIx].lods[0].vertex;
    if (blendIndice.length !== vertex.blendIndice.length || blendWeight.length !== vertex.blendWeight.length) throw new RangeError("Vertex weight override does not match the mesh");
    this._vertexWeightOverrides.set(meshIx, { blendIndice, blendWeight });
  }

  /**
   * Restores a mesh's shipped skin influences for later bakes.
   *
   * Pair of `SetVertexWeightOverrides`.
   *
   * @param {number} meshIx Mesh index.
   * @returns {void}
   */
  ClearVertexWeightOverrides(meshIx)
  {
    this._vertexWeightOverrides.delete(meshIx);
  }

  /**
   * Restores a morph target's shipped offsets for later bakes.
   *
   * Pair of `SetMorphTargetOffsets`.
   *
   * @param {number} meshIx Mesh index.
   * @param {number} morphIx Morph target index.
   * @returns {void}
   */
  ClearMorphTargetOffsets(meshIx, morphIx)
  {
    this._morphOffsetOverrides.delete(`${meshIx}:${morphIx}`);
  }

  /**
   * The CMF data.
   *
   * Carbon: TriGrannyRes::GetCMFData (trinity/trinity/Resources/TriGrannyRes.cpp:1809-1812;
   * TriGrannyRes.h:114): the CMF contents' data, null for empty contents (Tr2CmfContent.cpp:43-50).
   *
   * @adapted Tr2CmfContents is dropped (trinity/dropped/README.md), so the contents are always empty: null is
   *   Carbon's answer for them.
   * @returns {null} Always null.
   * @carbon
   */
  GetCMFData()
  {
    return null;
  }

  /**
   * The bytes of a CMF buffer view.
   *
   * Carbon: TriGrannyRes::GetCMFViewData (trinity/trinity/Resources/TriGrannyRes.cpp:1814-1817;
   * TriGrannyRes.h:115). Not supported, as `GetCMFData`.
   *
   * @notSupported Tr2CmfContents is dropped (trinity/dropped/README.md); CjsCmfFormat replaces it.
   * @param {*} _view The CMF buffer view; not read.
   * @throws {Error} Always.
   * @carbon
   */
  GetCMFViewData(_view)
  {
    throw new Error("TriGrannyRes.GetCMFViewData: Tr2CmfContents is not supported.");
  }

  /**
   * The CMF contents.
   *
   * Carbon: TriGrannyRes::GetCMFContents (trinity/trinity/Resources/TriGrannyRes.cpp:1819-1822;
   * TriGrannyRes.h:116). Not supported, as `GetCMFData`.
   *
   * @notSupported Tr2CmfContents is dropped (trinity/dropped/README.md); CjsCmfFormat replaces it.
   * @throws {Error} Always.
   * @carbon
   */
  GetCMFContents()
  {
    throw new Error("TriGrannyRes.GetCMFContents: Tr2CmfContents is not supported.");
  }

  /**
   * Carbon `DoPrepare` (TriGrannyRes.cpp:271-275): nothing to prepare.
   *
   * @implemented
   * @returns {boolean} Always true.
   * @carbon
   */
  _DoPrepare()
  {
    return true;
  }


  /**
   * m_grannyFile, represented by the decoded Granny graph in JS.
   *
   * @carbon
   */
  _grannyFile = null;

  /** Morph offsets replaced in memory, by `meshIx:morphIx`. Ours; see `SetMorphTargetOffsets`. */
  _morphOffsetOverrides = new Map();

  /** Skin influences replaced in memory, by mesh index. Ours; see `SetVertexWeightOverrides`. */
  _vertexWeightOverrides = new Map();


  /**
   * Drop the graph owned by Carbon's resource destructor.
   *
   * @adapted explicit JS teardown replaces native destruction.
   * @returns {void}
   */
  _OnShutdown()
  {
    this._grannyFile = null;
    this._morphOffsetOverrides.clear();
    this._vertexWeightOverrides.clear();
    this._memoryUsage = 0;
  }
}


meta.decorateField(TriGrannyRes, "modelCount", type.int32);
meta.decorateField(TriGrannyRes, "meshCount", type.int32);
meta.decorateField(TriGrannyRes, "animationCount", type.int32);
be.define({
  name: "TriGrannyRes",
  chainTo: BlueAsyncRes,
  interfaces: [ IBlueResource, ICacheable ],
  members: [
    [ be.ICACHEABLE_METHODS ],
    [ be.METHOD, "LoadForTools", be.WRAP, "Load" ],
    [ be.PROP_RO, "modelCount" ],
    [ be.METHOD, "GetModelName", be.WRAP ],
    [ be.METHOD, "GetMeshCount", be.WRAP ],
    [ be.PROP_RO, "meshCount" ],
    [ be.METHOD, "GetMeshAreaCount", be.WRAP ],
    [ be.METHOD, "GetMeshName", be.WRAP ],
    [ be.METHOD, "GetMeshBoneBindings", be.WRAP ],
    [ be.METHOD, "GetMeshVertexElements", be.WRAP ],
    [ be.METHOD, "GetMeshTriangleCount", be.WRAP ],
    [ be.METHOD, "GetMeshMorphCount", be.WRAP ],
    [ be.METHOD, "GetMeshMorphName", be.WRAP ],
    [ be.METHOD, "GetAllMeshMorphNamesNoDigits", be.WRAP ],
    [ be.PROP_RO, "animationCount" ],
    [ be.METHOD, "GetAnimationName", be.WRAP ],
    [ be.METHOD, "GetAnimationDuration", be.WRAP ],
    [ be.METHOD, "GetTrackGroupCount", be.WRAP ],
    [ be.METHOD, "GetTrackGroupName", be.WRAP ],
    [ be.METHOD, "GetVectorTrackCount", be.WRAP ],
    [ be.METHOD, "GetVectorTrackName", be.WRAP ],
    [ be.METHOD, "GetEventTrackCount", be.WRAP ],
    [ be.METHOD, "GetEventTrackName", be.WRAP ],
    [ be.METHOD, "RayIntersection", be.WRAP ],
    [ be.METHOD, "CreateGeometryRes", be.WRAP ],
    [ be.METHOD, "BakeBlendshape", be.WRAP, "BakeBlendshapeFromScript" ]
  ],
  // TriGrannyRes.h:60-62: the C++ base list, in Carbon's order.
  inherit: [ BlueAsyncRes, ICacheable ],
})(TriGrannyRes);
// TriGrannyRes_Blue.cpp:32-33, in Carbon's order.
// Carbon: TriGrannyRes::ExposeToBlue (trinity/trinity/Resources/TriGrannyRes_Blue.cpp:173).





