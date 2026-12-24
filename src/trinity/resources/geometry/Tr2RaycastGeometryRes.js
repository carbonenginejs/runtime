import { blue as blueService } from "#blue/blue";
// Source: trinity/trinity/Resources/TriGeometryRes.h
// Source: trinity/trinity/Resources/TriGeometryRes.cpp
import { type, meta } from "#schema";
import { BlueAsyncRes, IBlueResource } from "#blue";
import { exposure as be } from "#be";
import { CjsCmfFormat } from "#resource/formats/cmf";
import { BoundingVolumeHierarchy } from "../../utilities/BoundingVolumeHierarchy.js";


/**
 * The CPU ray caster of a TriGeometryRes: loads the geometry's .cmf file again and builds a bounding-volume hierarchy
 * over the chosen LOD of each mesh, which the geometry's ray queries walk.
 *
 * A .gr2 geometry's ray caster loads nothing: SetSource marks it ready, and the geometry's queries walk its resident
 * CPU meshes.
 */
export class Tr2RaycastGeometryRes extends BlueAsyncRes
{
  /** @carbon */
  lodIndices = [];

  /** @carbon */
  bvh = new BoundingVolumeHierarchy();

  /**
   * Carbon SetLodIndices (TriGeometryRes.cpp:78-81): one assignment, but
   * load-bearing - DoLoad validates the count against the CMF's mesh count
   * and each index against that mesh's LOD count, failing the load otherwise
   * (cpp:110-124), so the indices must be set before the load runs.
   *
   * @implemented
   * @param {number[]} lodIndices One LOD index per mesh.
   * @carbon
   */
  SetLodIndices(lodIndices)
  {
    this.lodIndices = lodIndices;
  }

  /**
   * Carbon GetBVH (TriGeometryRes.cpp:83-86): the CPU bounding-volume hierarchy DoLoad built; an empty one before the
   * load, and for a .gr2 geometry's ray caster.
   *
   * @implemented
   * @returns {BoundingVolumeHierarchy} The hierarchy.
   * @carbon
   */
  GetBVH()
  {
    return this.bvh;
  }

  /**
   * Carbon Tr2RaycastGeometryRes::DoLoad (TriGeometryRes.cpp:88-128): reads the .cmf file, checks that there is one LOD
   * index per mesh and that each names one of its mesh's LODs, and builds the hierarchy over those LODs.
   *
   * @adapted the read goes through resMan's format reader and may run on a worker, so the load awaits it and keeps the
   *   data once the attempt is still current; a read that fails throws, where Carbon's empty Tr2CmfContents answers
   *   LR_FAILED. Carbon's debug assertion on the ".cmf" ending (cpp:101) is not ported.
   * @returns {Promise<number>} A `BlueAsyncRes.LoadingResult`: LR_SUCCESS or LR_FAILED.
   * @carbon
   */
  async _DoLoad()
  {
    if (!this._dataStream)
    {
      return BlueAsyncRes.LoadingResult.LR_FAILED;
    }

    const resMan = blueService.resMan;
    const attempt = resMan._GetResourceLoad(this);
    const cmfData = await resMan.ReadFormatOnce(this, this.constructor.cmfFormat, this._dataStream.data, resMan._GetResourceRequest(this));
    resMan._AssertResourceLoad(this, attempt);

    if (this.lodIndices.length !== cmfData.meshes.length)
    {
      return BlueAsyncRes.LoadingResult.LR_FAILED;
    }

    for (let i = 0; i < cmfData.meshes.length; i++)
    {
      if (this.lodIndices[i] >= cmfData.meshes[i].lods.length)
      {
        return BlueAsyncRes.LoadingResult.LR_FAILED;
      }
    }

    // BVH creation also decompresses the cmf buffers, which allows safe multithreaded raycast queries.
    this.bvh = BoundingVolumeHierarchy.create__Content(cmfData, this.lodIndices);

    return BlueAsyncRes.LoadingResult.LR_SUCCESS;
  }

  /**
   * Carbon: Tr2RaycastGeometryRes::DoPrepare (TriGeometryRes.cpp:130-133): nothing to
   * prepare. The BVH DoLoad builds is the whole resource; no device object is made.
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
   * Makes this the ray caster of a .gr2 geometry, which Carbon does not give one: prepared, and good when the geometry's
   * CPU meshes are resident, so its ray sessions open and its queries walk those meshes. A null geometry leaves it
   * prepared and not good, as a failed load does.
   *
   * @param {object|null} source The geometry, or null when its CPU meshes are not resident.
   * @returns {Tr2RaycastGeometryRes} This resource.
   */
  SetSource(source)
  {
    this._isPrepared = true;
    this._isGood = source !== null;
    return this;
  }

  /**
   * Ours: the reader the load reads the .cmf file with, as TriGeometryRes's does.
   *
   * @type {CjsCmfFormat}
   */
  static cmfFormat = new CjsCmfFormat();
}



meta.decorateField(Tr2RaycastGeometryRes, "lodIndices", type.int32.array());
meta.decorateField(Tr2RaycastGeometryRes, "bvh", type.rawStruct("BVH::BoundingVolumeHierarchy"));
be.define({
  name: "Tr2RaycastGeometryRes",
  // TriGeometryRes.h:25-26: the C++ base list, in Carbon's order.
  inherit: [ BlueAsyncRes ],
  chainTo: BlueAsyncRes,
  interfaces: [ IBlueResource ]
})(Tr2RaycastGeometryRes);
// TriGeometryRes_Blue.cpp:31.
// Carbon: Tr2RaycastGeometryRes::ExposeToBlue (trinity/trinity/Resources/TriGeometryRes_Blue.cpp:33).
