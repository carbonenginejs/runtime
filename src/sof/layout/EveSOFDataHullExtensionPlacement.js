// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
import { exposure as be } from "#be";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { IEveSOFDataHullExtensionPlacement } from "./IEveSOFDataHullExtensionPlacement.js";
import { EveSOFDNADescriptor } from "../shared/EveSOFDNADescriptor.js";
import { EveSOFDataHullExtensionPlacementDistributionPlacement } from "./EveSOFDataHullExtensionPlacementDistributionPlacement.js";
import { vec3 } from "#math/vec3";
import { BlueList } from "#blue";
import { IEveSOFDataHullExtensionPlacementDistribution } from "./IEveSOFDataHullExtensionPlacementDistribution.js";

/** Defines a concrete hull extension by DNA, locator, offset, distribution, conditions, and build flags. */
@be.define({
  name: "EveSOFDataHullExtensionPlacement",
  // EveSOFData.h:2063-2064: the C++ base list, in Carbon's order.
  inherit: [ IEveSOFDataHullExtensionPlacement ],
  // EveSOFData_Blue2.cpp:267-280, in Carbon's order.
  interfaces: [ IEveSOFDataHullExtensionPlacement ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "enabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "locatorSetName", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "offset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "distribution", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "distributionConditions", be.READ | be.PERSIST ],
    [ be.ATTR, "descriptor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isInstanced", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isShared", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "extendsBoundingSphere", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "extendsShieldEllipsoid", be.READWRITE | be.PERSIST ]
  ]
})
export class EveSOFDataHullExtensionPlacement extends IEveSOFDataHullExtensionPlacement
{

  /** m_distributionConditions (PIEveSOFDataHullExtensionPlacementDistributionVector) [READ, PERSIST] */

  @type.list("IEveSOFDataHullExtensionPlacementDistribution")
  distributionConditions = new BlueList(IEveSOFDataHullExtensionPlacementDistribution);

  /** m_extendsBoundingSphere (bool) [READWRITE, PERSIST] */

  @type.boolean
  extendsBoundingSphere = true;

  /** m_extendsShieldEllipsoid (bool) [READWRITE, PERSIST] */

  @type.boolean
  extendsShieldEllipsoid = true;

  /** m_isShared (bool) [READWRITE, PERSIST] */

  @type.boolean
  isShared = false;

  /** m_isInstanced (bool) [READWRITE, PERSIST] */

  @type.boolean
  isInstanced = true;

  /** m_enabled (bool) [READWRITE, PERSIST] */

  @type.boolean
  enabled = true;

  /** m_distribution (EveSOFDataHullExtensionPlacementDistributionPlacementPtr) [READWRITE, PERSIST] */

  @type.object.ref("EveSOFDataHullExtensionPlacementDistributionPlacement")
  distribution = new EveSOFDataHullExtensionPlacementDistributionPlacement();

  /** m_descriptor (EveSOFDNADescriptorPtr) [READWRITE, PERSIST] */

  @type.object.ref("EveSOFDNADescriptor")
  descriptor = new EveSOFDNADescriptor();

  /** m_locatorSetName (std::string) [READWRITE, PERSIST] */

  @type.string
  locatorSetName = "";

  /** m_name (std::string) [READWRITE, PERSIST] */

  @type.string
  name = "";

  /** m_offset (Vector3) [READWRITE, PERSIST] */

  @type.vec3
  offset = vec3.create();

}
