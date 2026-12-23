import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import "#consts/trinity";
import { type } from "#schema";
import { Tr2Lod } from "#consts/trinity";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import "./enums.js";

/** Places a RED child resource with build and LOD policy plus scale, rotation, and translation, deriving its name from the resource path. */
@be.define({
  name: "EveSOFDataHullChildSetItem",
  // EveSOFData.h:1193-1194: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue.cpp:841-849, in Carbon's order.
  members: [
    [ be.PROP_RO, "name" ],
    [ be.ATTR, "redFilePath", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lowestLodVisible", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "translation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "buildFilter", be.READWRITE | be.PERSIST, "trinity.EveSOFDataHullBuildFilter" ]
  ]
})
export class EveSOFDataHullChildSetItem extends IRoot
{
  /** Tr2Lod (Tr2LodResource.h:7). */
  static Tr2Lod = Tr2Lod;


  /**
   * m_buildFilter (uint32_t) [READWRITE, PERSIST]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:849); chooser EveSOFDataHullBuildFilterChooser (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:104).
   */
  @type.uint32
  buildFilter = 0xffffffff;

  /** m_redFilePath (std::string) [READWRITE, PERSIST] */
  @type.path("object")
  redFilePath = "";

  /** m_lowestLodVisible (Tr2Lod - enum Tr2Lod) [READWRITE, PERSIST] */
  @type.int32
  @type.enum("trinity.Tr2Lod")
  lowestLodVisible = 0;

  /** m_translation (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  translation = vec3.create();

  /** m_rotation (Quaternion) [READWRITE, PERSIST] */
  @type.quat
  rotation = quat.create();

  /** m_scaling (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  scaling = vec3.fromValues(1, 1, 1);

  /**
   * Carbon MAP_PROPERTY_READONLY "name" over GetName
   * (EveSOFData_Blue.cpp:843): the red file path's basename without its extension. Carbon persists no name for
   * this class; the getter derives it.
   *
   * @implemented
   * @returns {string} The red file path's file name without its extension; empty when the path has no `/`.
   */
  @type.string
  get name()
  {
    return this.GetName();
  }

  /**
   * Derives a child-set item's basename without its extension only from resource
   * paths containing a forward slash.
   *
   * @returns {string} The red file path's file name without its extension; empty when the path has no `/`.
   * @carbon
   */
  GetName()
  {
    const slash = this.redFilePath.lastIndexOf("/");
    if (slash === -1)
    {
      return "";
    }
    let result = this.redFilePath.substring(slash + 1);
    const dot = result.lastIndexOf(".");
    if (dot !== -1)
    {
      result = result.substring(0, dot);
    }
    return result;
  }

}
