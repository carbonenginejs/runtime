import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import { blue } from "#blue";

/** Stores a pattern layer's projection modes, area types, and material slots. */
@be.define({
  name: "EveSOFDataPatternLayerProperties",
  // EveSOFData.h:489-490: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  members: [
    [ be.ATTR_CHOOSER, "projectionTypeU", be.READWRITE | be.PERSIST | be.ENUM, "trinity.EveSOFDataPatternLayerProperties.ProjectionType" ],
    [ be.ATTR_CHOOSER, "projectionTypeV", be.READWRITE | be.PERSIST | be.ENUM, "trinity.EveSOFDataPatternLayerProperties.ProjectionType" ],
    [ be.ATTR, "isTargetMtl1", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isTargetMtl2", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isTargetMtl3", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isTargetMtl4", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "Primary", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "Glass", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "Sails", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "Reactor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "Darkhull", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "Rock", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "Monument", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "Ornament", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "SimplePrimary", be.READWRITE | be.PERSIST ]
  ]
})

export class EveSOFDataPatternLayerProperties extends IRoot
{

  /** @carbon */
  static ProjectionType = {
    PROJECTION_REPEAT: 0,
    PROJECTION_CLAMP: 1,
    PROJECTION_BORDER: 2
  };

  /** The AreaType names (EveSOFData.h:363), indexed by value. */
  static AreaTypes = Object.freeze([
    "Primary",
    "Glass",
    "Sails",
    "Reactor",
    "Darkhull",
    null,
    "Rock",
    "Monument",
    "Ornament",
    "SimplePrimary",
    null
  ]);

  /**
   * m_projectionTypeU (ProjectionType - enum ProjectionType) [READWRITE, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:1167); chooser EveSOFDataPatternLayerProjectionTypeChooser (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:1153).
   */
  @type.int32
  @type.enum("trinity.EveSOFDataPatternLayerProperties.ProjectionType")
  @meta.ui({
    group: "Projection Direction"
  })
  projectionTypeU = 0;

  /**
   * m_projectionTypeV (ProjectionType - enum ProjectionType) [READWRITE, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:1168); chooser EveSOFDataPatternLayerProjectionTypeChooser (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:1153).
   */
  @type.int32
  @type.enum("trinity.EveSOFDataPatternLayerProperties.ProjectionType")
  @meta.ui({
    group: "Projection Direction"
  })
  projectionTypeV = 0;

  /** m_applicableAreas[EveSOFDataArea::AreaType::TYPE_PRIMARY] (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Applicable Areas"
  })
  Primary = true;

  /** m_applicableAreas[EveSOFDataArea::AreaType::TYPE_GLASS] (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Applicable Areas"
  })
  Glass = true;

  /** m_applicableAreas[EveSOFDataArea::AreaType::TYPE_SAILS] (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Applicable Areas"
  })
  Sails = true;

  /** m_applicableAreas[EveSOFDataArea::AreaType::TYPE_REACTOR] (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Applicable Areas"
  })
  Reactor = true;

  /** m_applicableAreas[EveSOFDataArea::AreaType::TYPE_DARKHULL] (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Applicable Areas"
  })
  Darkhull = true;

  /** m_applicableAreas[EveSOFDataArea::AreaType::TYPE_ROCK] (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Applicable Areas"
  })
  Rock = true;

  /** m_applicableAreas[EveSOFDataArea::AreaType::TYPE_MONUMENT] (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Applicable Areas"
  })
  Monument = true;

  /** m_applicableAreas[EveSOFDataArea::AreaType::TYPE_ORNAMENT] (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Applicable Areas"
  })
  Ornament = true;

  /** m_applicableAreas[EveSOFDataArea::AreaType::TYPE_SIMPLEPRIMARY] (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Applicable Areas"
  })
  SimplePrimary = true;

  /** m_isTargetMtl1 (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Materials"
  })
  isTargetMtl1 = true;

  /** m_isTargetMtl2 (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Materials"
  })
  isTargetMtl2 = true;

  /** m_isTargetMtl3 (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Materials"
  })
  isTargetMtl3 = true;

  /** m_isTargetMtl4 (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Materials"
  })
  isTargetMtl4 = true;

  /**
   * Honors an explicitly false named or enum-resolved area flag and treats
   * missing or unmapped slots as applicable.
   *
   * @param {number|string} areaType An area type index into `AreaTypes`, or the area flag's name.
   * @returns {boolean} False only when the named flag is false; true for a missing or unmapped slot.
   */
  IsApplicableToArea(areaType)
  {
    const name = typeof areaType === "number" ? this.constructor.AreaTypes[areaType] : areaType;
    return name ? this[name] !== false : true;
  }

}

// Native chooser labels and selection; the enum object retains all C++ members.
// Carbon reuses this chooser but declares this enum type independently.
blue.enums.Create("trinity.EveSOFDataPatternLayerProperties.ProjectionType", EveSOFDataPatternLayerProperties.ProjectionType, {
  chooser: [
    { name: "Repeat", value: EveSOFDataPatternLayerProperties.ProjectionType.PROJECTION_REPEAT, description: "Repeat pattern texture projection" },
    { name: "Clamp", value: EveSOFDataPatternLayerProperties.ProjectionType.PROJECTION_CLAMP, description: "Clamp the projection" },
    { name: "Border", value: EveSOFDataPatternLayerProperties.ProjectionType.PROJECTION_BORDER, description: "Border the projection" }
  ]
});
