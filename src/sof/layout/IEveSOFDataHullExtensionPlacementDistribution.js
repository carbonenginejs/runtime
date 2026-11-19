import { exposure as be } from "#be";
import { IRoot } from "../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
import { type, meta } from "#schema";

/** Common Carbon interface for hull-extension placement conditions. */
@be.interface({
  name: "IEveSOFDataHullExtensionPlacementDistribution",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ]
  ]
})
export class IEveSOFDataHullExtensionPlacementDistribution extends IRoot
{

  /**
   * m_name (std::string); persisted by each concrete Blue class.
   *
   * @carbon
   */

  @type.string
  name = "";

}
