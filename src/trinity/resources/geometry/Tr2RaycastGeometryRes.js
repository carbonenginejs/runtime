import { blue as blueService } from "#blue/blue";
// Source: trinity/trinity/Resources/TriGeometryRes.h
// Source: trinity/trinity/Resources/TriGeometryRes.cpp
import { type, meta } from "#schema";
import { BlueAsyncRes, IBlueResource } from "#blue";
import { exposure as be } from "#be";


/** CPU raycast session resource borrowed from a resident TriGeometryRes. */
export class Tr2RaycastGeometryRes extends BlueAsyncRes
{
  /** @carbon */
  lodIndices = [];

  /** @carbon */
  bvh = null;

  /** Ours: the resident geometry that answers ray tests (SetSource); Carbon's resource holds its own BVH. */
  _source = null;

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
   * Carbon GetBVH (TriGeometryRes.cpp:83-86): the CPU bounding-volume
   * hierarchy DoLoad built, by mutable reference. Null until this runtime
   * grows the BVH type; the accessor is the contract callers hold.
   *
   * @adapted not yet ported: the BVH type, so the member returned is null.
   * @returns {*} The BVH; null in this runtime.
   * @carbon
   */
  GetBVH()
  {
    return this.bvh;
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
   * Attaches the resident geometry that answers this raycast session, and marks the resource prepared; a null
   * source leaves it prepared and not good, as a failed load does.
   *
   * @implemented
   * @param {object|null} source Canonical geometry projection retained for CPU ray tests, or null.
   * @returns {Tr2RaycastGeometryRes} This resource.
   */
  SetSource(source)
  {
    this._source = source;
    this._isPrepared = true;
    this._isGood = source !== null;
    return this;
  }

  /**
   * Writes the nearest ray intersection with the attached resident geometry into `result`.
   *
   * @param {vec3} position The ray origin.
   * @param {vec3} direction The ray direction.
   * @param {object} result Receives the hit's distance, position, point, normals and mesh, area and bone indices.
   * @param {number} [areaIndex=-1] The area to test, or -1 for all.
   * @param {number} [rayLength=Infinity] The longest distance, in direction lengths, that counts as a hit.
   * @returns {boolean} True on a hit; throws without a source.
   */
  GetIntersectionPoints(position, direction, result, areaIndex = -1, rayLength = Infinity)
  {
    if (!this._source)
    {
      throw new Error("Tr2RaycastGeometryRes has no resident geometry source.");
    }
    return this._source._IntersectRaycastGeometry(
      position, direction, result, areaIndex, rayLength);
  }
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

