// Source: trinity/trinity/Resources/TriGeometryRes.h
// Schema: format-carbon resources/TriGeometryResSkeletonData.json; maintained by the runtime resource layer.
import { type, meta } from "#schema";

/**
 * Data record mirroring Carbon's geometry skeleton block, pairing a skeleton name with its joint list.
 *
 * @carbon
 */
export class TriGeometryResSkeletonData
{

  /**
   * m_name (std::string)
   *
   * @carbon
   */
  name = "";

  /**
   * m_joints (TrackableStdVector<TriGeometryResJointData>)
   *
   * @carbon
   */
  joints = [];

  /**
   * Finds an exact joint name, returning Carbon's unsigned invalid sentinel
   * (TriGeometryRes.cpp:1864-1876).
   *
   * @implemented
   * @param {string} name The joint name.
   * @returns {number} The joint's index, or 0xffffffff when no joint has the name.
   * @carbon
   */
  FindJoint(name)
  {
    const jointCount = this.joints.length;
    for (let ix = 0; ix < jointCount; ++ix)
    {
      if (name === this.joints[ix].name)
      {
        return ix;
      }
    }

    return 0xffffffff;
  }

}

meta.decorateField(TriGeometryResSkeletonData, "name", type.string);
meta.decorateField(TriGeometryResSkeletonData, "joints", type.object.embed.array("TriGeometryResJointData"));
meta.define("TriGeometryResSkeletonData")(TriGeometryResSkeletonData);
