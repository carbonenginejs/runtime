import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { ccpHashFnv1 } from "#utils";
import { EveSOFDataFactionChild } from "./EveSOFDataFactionChild.js";
import { EveSOFDataFactionColorSet } from "./EveSOFDataFactionColorSet.js";
import { EveSOFDataFactionPlaneSet } from "./EveSOFDataFactionPlaneSet.js";
import { EveSOFDataFactionSpotlightSet } from "./EveSOFDataFactionSpotlightSet.js";
import { EveSOFDataArea } from "../shared/EveSOFDataArea.js";
import { EveSOFDataLogoSet } from "../shared/EveSOFDataLogoSet.js";
import { EveSOFDataTexture } from "../shared/EveSOFDataTexture.js";
import { EveSOFUtils } from "../shared/EveSOFUtils.js";

/** Ours: each faction record's FactionData, generated on its first request (`EveSOFDataFaction.generateFactionData`). */
const factionDataByRecord = new WeakMap();

/**
 * A faction as the SOF data manager keeps it (Carbon EveSOFDataMgr::FactionData, EveSOFDataMgr.h).
 *
 * @typedef {object} FactionData
 * @property {string} resPathInsert The faction's res path insert.
 * @property {number[]} materialUsageList The material slot each of the four materials uses.
 * @property {{colors: number[][]}} colorData One colour per colour type.
 * @property {{logos: Array<{textures: Map<string, {resFilePath: string}>}>}} logoSetData One logo per logo type.
 * @property {Set<number>} visibilityData The FNV1 hash of each visibility group the faction shows.
 * @property {Map<number, {coneColor: number[], flareColor: number[], spriteColor: number[]}>} spotlightSetsColors
 *   Spotlight set colours by group index.
 * @property {Map<number, {color: number[]}>} planeSetsColors Plane set colours by group index.
 * @property {Map<number, {isVisible: boolean}>} childData Child visibility by group index.
 * @property {{materialNames: Map<string, string>, glowColor: Map<string, number>}} areaMaterials Each area's material
 *   names by `area:slot` and its glow colour type by `area:GeneralGlowColor`.
 * @property {import("../shared/EveSOFUtils.js").PatternLayerData} defaultPatternInfo The default pattern layer.
 * @property {string} defaultPatternLayer1MaterialName The default pattern's first layer material.
 * @property {string} defaultPatternLayer2MaterialName The default pattern's second layer material.
 * @property {string} defaultPatternName The default pattern's name.
 */

/** Aggregates a faction's area, color, logo, pattern, material-slot, visibility, plane, spotlight, child, and resource-path configuration. */
@be.define({
  name: "EveSOFDataFaction",
  // EveSOFData.h:1736-1737: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue2.cpp:146-166, in Carbon's order.
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "description", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "resPathInsert", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "areaTypes", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "colorSet", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "logoSet", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "spotlightSets", be.READ | be.PERSIST ],
    [ be.ATTR, "planeSets", be.READ | be.PERSIST ],
    [ be.ATTR, "children", be.READ | be.PERSIST ],
    [ be.ATTR, "visibilityGroupSet", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "materialUsageMtl1", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "materialUsageMtl2", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "materialUsageMtl3", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "materialUsageMtl4", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "defaultPattern", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "defaultPatternLayer1MaterialName", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "defaultPatternLayer2MaterialName", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "defaultPatternName", be.READWRITE | be.PERSIST ]
  ]
})

export class EveSOFDataFaction extends IRoot
{

  /** m_areaTypes (EveSOFDataAreaPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveSOFDataArea")
  areaTypes = null;

  /** m_colorSet (EveSOFDataFactionColorSetPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveSOFDataFactionColorSet")
  colorSet = null;

  /** m_logoSet (EveSOFDataLogoSetPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveSOFDataLogoSet")
  logoSet = null;

  /** m_description (std::string) [READWRITE, PERSIST] */
  @type.string
  description = "";

  /** m_children (PEveSOFDataFactionChildVector) [READ, PERSIST] */
  @type.list("EveSOFDataFactionChild")
  children = new BlueList();

  /** m_planeSets (PEveSOFDataFactionPlaneSetVector) [READ, PERSIST] */
  @type.list("EveSOFDataFactionPlaneSet")
  planeSets = new BlueList();

  /** m_spotlightSets (PEveSOFDataFactionSpotlightSetVector) [READ, PERSIST] */
  @type.list("EveSOFDataFactionSpotlightSet")
  spotlightSets = new BlueList();

  /** m_visibilityGroupSet (EveSOFDataFactionVisibilityGroupSetPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveSOFDataFactionVisibilityGroupSet")
  visibilityGroupSet = null;

  /** m_resPathInsert (std::string) [READWRITE, PERSIST] */
  @type.string
  resPathInsert = "";

  /** m_materialUsageMtl1 (int32_t) [READWRITE, PERSIST] */
  @type.int32
  @meta.ui({
    group: "MaterialUsage"
  })
  materialUsageMtl1 = 0;

  /** m_materialUsageMtl2 (int32_t) [READWRITE, PERSIST] */
  @type.int32
  @meta.ui({
    group: "MaterialUsage"
  })
  materialUsageMtl2 = 1;

  /** m_materialUsageMtl3 (int32_t) [READWRITE, PERSIST] */
  @type.int32
  @meta.ui({
    group: "MaterialUsage"
  })
  materialUsageMtl3 = 2;

  /** m_materialUsageMtl4 (int32_t) [READWRITE, PERSIST] */
  @type.int32
  @meta.ui({
    group: "MaterialUsage"
  })
  materialUsageMtl4 = 3;

  /** m_defaultPattern (EveSOFDataPatternLayerPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveSOFDataPatternLayer")
  @meta.ui({
    group: "DefaultPattern"
  })
  defaultPattern = null;

  /** m_defaultPatternLayer1MaterialName (std::string) [READWRITE, PERSIST] */
  @type.string
  @meta.ui({
    group: "DefaultPattern",
    widget: "materialpicker"
  })
  defaultPatternLayer1MaterialName = "";

  /** m_defaultPatternLayer2MaterialName (std::string) [READWRITE, PERSIST] */
  @type.string
  @meta.ui({
    group: "DefaultPattern",
    subGroup: "WIP",
    widget: "materialpicker"
  })
  defaultPatternLayer2MaterialName = "";

  /** m_defaultPatternName (std::string) [READWRITE, PERSIST] */
  @type.string
  @meta.ui({
    group: "DefaultPattern",
    subGroup: "WIP",
    widget: "patternpicker"
  })
  defaultPatternName = "";

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /**
   * Tests whether the faction visibility table contains the requested group
   * name.
   *
   * @param {string} name The visibility group's name.
   * @returns {boolean} True when the faction's visibility group set holds it; false without a set.
   */
  HasVisibilityGroup(name)
  {
    return this.visibilityGroupSet ? this.visibilityGroupSet.Has(name) : false;
  }

  /**
   * Applies the faction visibility table to an object's visibility-group
   * membership.
   *
   * @param {object} value A SOF object record carrying a `visibilityGroup`.
   * @returns {boolean} True when the faction's visibility group set holds the object's group; false without a set.
   */
  IsObjectVisible(value)
  {
    return this.visibilityGroupSet ? this.visibilityGroupSet.IsObjectVisible(value) : false;
  }

  /**
   * Selects the first authored plane-set override with the requested group
   * index, or null.
   *
   * @param {number} groupIndex The group index to match.
   * @returns {EveSOFDataFactionPlaneSet|null} The first plane set with that group index, or null.
   */
  FindPlaneSetByGroupIndex(groupIndex)
  {
    return this.planeSets.find(value => value.groupIndex === groupIndex) ?? null;
  }

  /**
   * Selects the first authored spotlight-set override with the requested group
   * index, or null.
   *
   * @param {number} groupIndex The group index to match.
   * @returns {EveSOFDataFactionSpotlightSet|null} The first spotlight set with that group index, or null.
   */
  FindSpotlightSetByGroupIndex(groupIndex)
  {
    return this.spotlightSets.find(value => value.groupIndex === groupIndex) ?? null;
  }

  /**
   * Carbon: EveSOFDataMgr::GenerateFactionData (EveSOFDataMgr.cpp:1266-1393). The faction's FactionData: its res path
   * insert and material usage, its colours and logos by type, its visibility group hashes, its spotlight and plane set
   * colours and child visibility by group index, its area materials and its default pattern.
   *
   * Ours: Carbon's data manager generates this for each faction at load and looks it up after; ours generates it on the
   * first request for a record and keeps it, keyed by the record; a record given to UpdateFaction is generated again.
   * Callers read it and never change it.
   * @param {EveSOFDataFaction} faction The faction record.
   * @returns {FactionData} The faction's data.
   */
  static generateFactionData(faction)
  {
    const kept = factionDataByRecord.get(faction);
    if (kept !== undefined) return kept;

    // cpp:1277-1286: zeros unless the faction has a colour set.
    const { ColorType } = EveSOFDataFactionColorSet;
    const colors = new Array(ColorType.TYPE_MAX);
    for (let type = 0; type < ColorType.TYPE_MAX; type++)
    {
      colors[type] = faction.colorSet !== null ? Array.from(faction.colorSet.colors[type]) : [ 0, 0, 0, 0 ];
    }

    // cpp:1288-1312: every logo type, with the textures of those the set has.
    const { LogoType } = EveSOFDataLogoSet;
    const logos = new Array(LogoType.TYPE_MAX);
    for (let type = 0; type < LogoType.TYPE_MAX; type++)
    {
      const logo = faction.logoSet !== null ? faction.logoSet.logos[type] : null;
      logos[type] = { textures: logo !== null ? EveSOFDataTexture.getTextureDataByName(logo.textures) : new Map() };
    }

    // cpp:1314-1324.
    const visibilityData = new Set();
    if (faction.visibilityGroupSet !== null)
    {
      const groups = faction.visibilityGroupSet.visibilityGroups;
      for (let index = 0; index < groups.length; index++) visibilityData.add(ccpHashFnv1(groups[index].str));
    }

    // cpp:1326-1361: a later set or child of a group index replaces an earlier one.
    const spotlightSetsColors = new Map();
    for (let index = 0; index < faction.spotlightSets.length; index++)
    {
      const set = faction.spotlightSets[index];
      spotlightSetsColors.set(set.groupIndex, {
        coneColor: Array.from(set.coneColor),
        flareColor: Array.from(set.flareColor),
        spriteColor: Array.from(set.spriteColor)
      });
    }
    const planeSetsColors = new Map();
    for (let index = 0; index < faction.planeSets.length; index++)
    {
      const set = faction.planeSets[index];
      planeSetsColors.set(set.groupIndex, { color: Array.from(set.color) });
    }
    const childData = new Map();
    for (let index = 0; index < faction.children.length; index++)
    {
      const child = faction.children[index];
      childData.set(child.groupIndex, { isVisible: child.isVisible });
    }

    const factionData = {
      resPathInsert: faction.resPathInsert,
      materialUsageList: [
        faction.materialUsageMtl1,
        faction.materialUsageMtl2,
        faction.materialUsageMtl3,
        faction.materialUsageMtl4
      ],
      colorData: { colors },
      logoSetData: { logos },
      visibilityData,
      spotlightSetsColors,
      planeSetsColors,
      childData,
      areaMaterials: generateAreaMaterials(faction.areaTypes),
      // cpp:1388-1392.
      defaultPatternInfo: EveSOFUtils.generatePatternLayerData(faction.defaultPattern, null),
      defaultPatternLayer1MaterialName: faction.defaultPatternLayer1MaterialName,
      defaultPatternLayer2MaterialName: faction.defaultPatternLayer2MaterialName,
      defaultPatternName: faction.defaultPatternName
    };
    factionDataByRecord.set(faction, factionData);
    return factionData;
  }

  /**
   * Ours: drops the FactionData kept for a record, so the next request generates it again. EveSOFDataMgr.UpdateFaction
   * calls it, as Carbon's data manager generates the data again from the record it is given.
   *
   * @param {EveSOFDataFaction} faction The faction record.
   */
  static clearFactionData(faction)
  {
    factionDataByRecord.delete(faction);
  }

}

// EveSOFDataMgr.cpp:1363-1386: each area's named materials by area and slot, and its glow colour type.
function generateAreaMaterials(areaTypes)
{
  const areaMaterials = { materialNames: new Map(), glowColor: new Map() };
  if (areaTypes === null) return areaMaterials;

  for (let areaType = 0; areaType < EveSOFDataArea.AreaType.TYPE_MAX; areaType++)
  {
    const areaMaterial = areaTypes.materials[areaType];
    if (areaMaterial === null) continue;

    const names = [ areaMaterial.material1, areaMaterial.material2, areaMaterial.material3, areaMaterial.material4 ];
    for (let slot = 0; slot < names.length; slot++)
    {
      if (names[slot] !== "") areaMaterials.materialNames.set(`${areaType}:${slot}`, names[slot]);
    }
    areaMaterials.glowColor.set(`${areaType}:GeneralGlowColor`, areaMaterial.colorType);
  }
  return areaMaterials;
}
