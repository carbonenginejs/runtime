import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";

/** Stores the hull, faction, race, pattern, and layout selections encoded by one parsed SOF DNA value. */
@be.define({
  name: "EveSOFDNADescriptor",
  // EveSOFData.h:1918-1919: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue2.cpp:394-404, in Carbon's order.
  members: [
    [ be.ATTR, "hull", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "faction", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "race", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "layout", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "pattern", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "material1", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "material2", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "material3", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "material4", be.READWRITE | be.PERSIST ]
  ]
})

@meta.ui({
  icon: "far-dna"
})
export class EveSOFDNADescriptor extends IRoot
{

  /** m_material1 (std::string) [READWRITE, PERSIST] */
  @type.string
  @meta.ui({
    widget: "materialpicker"
  })
  material1 = "";

  /** m_material2 (std::string) [READWRITE, PERSIST] */
  @type.string
  @meta.ui({
    widget: "materialpicker"
  })
  material2 = "";

  /** m_material3 (std::string) [READWRITE, PERSIST] */
  @type.string
  @meta.ui({
    widget: "materialpicker"
  })
  material3 = "";

  /** m_material4 (std::string) [READWRITE, PERSIST] */
  @type.string
  @meta.ui({
    widget: "materialpicker"
  })
  material4 = "";

  /** m_faction (std::string) [READWRITE, PERSIST] */
  @type.string
  @meta.ui({
    widget: "factionpicker"
  })
  faction = "";

  /** m_hull (std::string) [READWRITE, PERSIST] */
  @type.string
  @meta.ui({
    widget: "hullextensionpicker"
  })
  hull = "";

  /** m_layout (std::string) [READWRITE, PERSIST] */
  @type.string
  @meta.ui({
    widget: "layoutpicker"
  })
  layout = "";

  /** m_pattern (std::string) [READWRITE, PERSIST] */
  @type.string
  @meta.ui({
    widget: "patternpicker"
  })
  pattern = "";

  /** m_race (std::string) [READWRITE, PERSIST] */
  @type.string
  @meta.ui({
    widget: "racepicker"
  })
  race = "";

}
