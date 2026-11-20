// Source: trinity/trinity/Resources/TriGeometryRes.h
// Schema: format-carbon resources/TriGeometryResJointData.json; maintained by the runtime resource layer.
import { type, meta } from "#schema";
import { mat4 } from "#math/mat4";

/**
 * Data record mirroring Carbon's geometry joint entry: a joint name, parent-joint index, and inverse world transform.
 *
 * @carbon
 */
export class TriGeometryResJointData
{

  /**
   * m_name (std::string)
   *
   * @carbon
   */
  name = "";

  /**
   * m_parentJoint (unsigned int). Carbon leaves it unset (TriGeometryRes.h:237).
   *
   * @carbon
   */
  parentJoint = 0;

  /**
   * m_inverseWorldTransform (Matrix)
   *
   * @carbon
   */
  inverseWorldTransform = mat4.create();

}

meta.decorateField(TriGeometryResJointData, "name", type.string);
meta.decorateField(TriGeometryResJointData, "parentJoint", type.uint32);
meta.decorateField(TriGeometryResJointData, "inverseWorldTransform", type.mat4);
meta.define("TriGeometryResJointData")(TriGeometryResJointData);
