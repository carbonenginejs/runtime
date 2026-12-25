import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import "./enums.js";

/** Names a controller resource path and its build filter, deriving the controller name from the path. */
@be.define({
  name: "EveSOFDataHullController",
  // EveSOFData.h:1490-1491: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  members: [
    [ be.PROP_RO, "name" ],
    [ be.ATTR, "path", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "buildFilter", be.READWRITE | be.PERSIST, "trinity.EveSOFDataHullBuildFilter" ],
    [ be.ATTR, "visibilityGroup", be.READWRITE | be.PERSIST ]
  ]
})
export class EveSOFDataHullController extends IRoot
{

  /**
   * m_buildFilter (uint32_t) [READWRITE, PERSIST]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:910); chooser EveSOFDataHullBuildFilterChooser (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:104).
   */
  @type.uint32
  buildFilter = 0xffffffff;

  /** m_path (std::string) [READWRITE, PERSIST] */
  @type.path("object")
  @meta.ui({
    widget: "filepath",
    fileFilter: "redfile"
  })
  path = "";

  /**
   * m_visibilityGroup (BlueSharedString) [READWRITE, PERSIST], `PRIMARY_VISIBILITY_GROUP` by default.
   * Carbon: MAP_ATTRIBUTE (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:911); default EveSOFData.cpp:9, :300-302.
   */
  @type.sharedString
  @meta.ui({
    widget: "visibilitygroup"
  })
  visibilityGroup = "primary";

  /**
   * Carbon MAP_PROPERTY_READONLY "name" over GetName
   * (EveSOFData_Blue.cpp:902): the controller path's basename without its extension. Carbon persists no name for
   * this class; the getter derives it.
   *
   * @implemented
   * @returns {string} The controller path's file name without its extension; empty when the path has no `/`.
   */
  @type.string
  get name()
  {
    return this.GetName();
  }

  /**
   * Derives the controller resource's basename without its extension when a
   * forward-slash-qualified path is available.
   *
   * @returns {string} The controller path's file name without its extension; empty when the path has no `/`.
   * @carbon
   */
  GetName()
  {
    const slash = this.path.lastIndexOf("/");
    if (slash === -1)
    {
      return "";
    }
    let result = this.path.substring(slash + 1);
    const dot = result.lastIndexOf(".");
    if (dot !== -1)
    {
      result = result.substring(0, dot);
    }
    return result;
  }

}
