import { exposure as be } from "#be";
import { BlueAsyncRes, IBlueResource, ICacheable } from "#blue";
import { CjsShpFormat } from "#resource/formats/shp";

/**
 * An Incarna interior cell's SH probes, from a `.shp` file: probe sets, each a grid of probes over a box its transform
 * maps into the unit cube about the origin, each probe three 4x4 SH matrices (red, green, blue), as
 * `Tr2InteriorCell::GetSHProbe` reads them. Its load reads its file with the `.shp` reader (`CjsShpFormat`).
 *
 * Carbon removed the class in trinity 848a0e725. Its members and methods are those of `Tr2SHProbeRes.h` (:5-39),
 * `.cpp` and `_Blue.cpp` at 848a0e725~1.
 */
export class Tr2SHProbeRes extends BlueAsyncRes
{
  /** Carbon's class name; never Function.name. */
  static className = "Tr2SHProbeRes";

  /** m_data's size: the file's, as Carbon copies it (Tr2SHProbeRes.cpp:39-40 at trinity 848a0e725~1). */
  _dataSize = 0;

  /**
   * m_probeSets: each set's resolutions, its transform and its SH matrices, views into the reader's copy of the file where
   * Carbon keeps a pointer into its own.
   */
  _probeSets = [];

  /**
   * Carbon IsMemoryUsageKnown (Tr2SHProbeRes.cpp:12-15 at trinity 848a0e725~1): known once loaded.
   *
   * @implemented
   * @returns {boolean}
   */
  IsMemoryUsageKnown()
  {
    return !this.IsLoading();
  }

  /**
   * Carbon GetMemoryUsage (Tr2SHProbeRes.cpp:17-20 at trinity 848a0e725~1): the copied file's size.
   *
   * @implemented
   * @returns {number} Bytes.
   */
  GetMemoryUsage()
  {
    return this._dataSize;
  }

  /**
   * Carbon DoLoad (Tr2SHProbeRes.cpp:22-53 at trinity 848a0e725~1): its file's probe sets, read by the `.shp` reader,
   * which refuses a file of another version or too short for its header; the load then fails.
   *
   * @implemented
   * @returns {number} Native LoadingResult.
   */
  _DoLoad()
  {
    const file = CjsShpFormat.read(this._dataStream.data);
    if (file === null) return BlueAsyncRes.LoadingResult.LR_FAILED;
    this._dataSize = file.byteLength;
    this._probeSets = file.sets;
    return BlueAsyncRes.LoadingResult.LR_SUCCESS;
  }

  /**
   * Carbon DoPrepare (Tr2SHProbeRes.cpp:55-58 at trinity 848a0e725~1): nothing to prepare.
   *
   * @implemented
   * @returns {boolean} True.
   */
  _DoPrepare()
  {
    return true;
  }

  /**
   * Carbon GetProbeSetCount (Tr2SHProbeRes.cpp:60-63 at trinity 848a0e725~1).
   *
   * @implemented
   * @returns {number}
   */
  GetProbeSetCount()
  {
    return this._probeSets.length;
  }

  /**
   * Carbon GetProbeSet (Tr2SHProbeRes.cpp:65-78 at trinity 848a0e725~1): a set's resolutions and transform, and its SH
   * matrices, three per probe.
   *
   * @adapted the out-parameters are one object: the resolutions and the transform copied, the SH matrices a view into
   *   the copied file, as Carbon hands a pointer into its copy.
   * @param {number} index The set.
   * @param {{ resolutionX: number, resolutionY: number, resolutionZ: number, transform: mat4, shData: Float32Array|null }} out
   *   Receives the set.
   * @returns {boolean} Whether the set exists.
   */
  GetProbeSet(index, out)
  {
    if (this._probeSets.length <= index) return false;
    const set = this._probeSets[index];
    out.resolutionX = set.resolutionX;
    out.resolutionY = set.resolutionY;
    out.resolutionZ = set.resolutionZ;
    out.transform.set(set.transform);
    out.shData = set.shData;
    return true;
  }
}

be.define({
  name: "Tr2SHProbeRes",
  chainTo: BlueAsyncRes,
  interfaces: [ IBlueResource, ICacheable ],
  members: [
    [ be.ICACHEABLE_METHODS ]
  ],
  inherit: [ BlueAsyncRes, ICacheable ]
})(Tr2SHProbeRes);
// Carbon: Tr2SHProbeRes::ExposeToBlue (Tr2SHProbeRes_Blue.cpp:17-27 at trinity 848a0e725~1).
