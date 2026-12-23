import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { EveSOFDataFactionColorSet } from "../faction/EveSOFDataFactionColorSet.js";
import { EveSOFDataBooster } from "../shared/EveSOFDataBooster.js";
import { EveSOFDataBoosterShape } from "../shared/EveSOFDataBoosterShape.js";
import { EveSOFDataRaceDamage } from "./EveSOFDataRaceDamage.js";
import { EveSOFDataParameter } from "../shared/EveSOFDataParameter.js";
import { EveSOFDataTexture } from "../shared/EveSOFDataTexture.js";

/** Names a race, stores its heat color, and combines race-level booster and damage configuration. */
@be.define({
  name: "EveSOFDataRace",
  // EveSOFData.h:1864-1865: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue2.cpp:174-181, in Carbon's order.
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "booster", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "hullPrimaryHeatColorType", be.READWRITE | be.PERSIST | be.ENUM, "trinity.SOFDataFactionColorChooser.ColorType" ],
    [ be.ATTR_CHOOSER, "hullReactorHeatColorType", be.READWRITE | be.PERSIST | be.ENUM, "trinity.SOFDataFactionColorChooser.ColorType" ],
    [ be.ATTR, "damage", be.READWRITE | be.PERSIST ]
  ]
})

export class EveSOFDataRace extends IRoot
{
  /** ColorType (EveSOFData.h:177). */
  static ColorType = EveSOFDataFactionColorSet.ColorType;


  /**
   * m_hullPrimaryHeatColorType (SOFDataFactionColorChooser::ColorType - enum ColorType) [READWRITE, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue2.cpp:179); chooser EveSOFDataFactionColorSetTypeChooser (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:10).
   */
  @type.int32
  @type.enum("trinity.SOFDataFactionColorChooser.ColorType")
  hullPrimaryHeatColorType = 16;

  /**
   * m_hullReactorHeatColorType (SOFDataFactionColorChooser::ColorType - enum ColorType) [READWRITE, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue2.cpp:180); chooser EveSOFDataFactionColorSetTypeChooser (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:10).
   */
  @type.int32
  @type.enum("trinity.SOFDataFactionColorChooser.ColorType")
  hullReactorHeatColorType = 14;

  /** m_booster (EveSOFDataBoosterPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveSOFDataBooster")
  booster = null;

  /** m_damage (EveSOFDataRaceDamagePtr) [READWRITE, PERSIST] */
  @type.object.ref("EveSOFDataRaceDamage")
  damage = null;

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /**
   * Composes the name, heat-color selectors, booster, and damage from base and
   * nonempty overrides into a reusable race record.
   *
   * @param {EveSOFDataRace|null} base The base race, or null.
   * @param {EveSOFDataRace|null} overrides The overriding race, or null; its null, undefined or empty values do not
   *   override.
   * @param {EveSOFDataRace|null} [out=null] The race to write into; null creates one.
   * @returns {EveSOFDataRace} `out`; its booster and damage are null when neither race has one.
   */
  static combine(base, overrides, out = null)
  {
    out ??= new this();
    out.name = selectValue(base, overrides, "name", out.name);
    out.hullPrimaryHeatColorType = selectValue(base, overrides, "hullPrimaryHeatColorType", out.hullPrimaryHeatColorType);
    out.hullReactorHeatColorType = selectValue(base, overrides, "hullReactorHeatColorType", out.hullReactorHeatColorType);
    const booster = selectRecord(base, "booster"), boosterOverrides = selectRecord(overrides, "booster");
    out.booster = booster || boosterOverrides ? EveSOFDataBooster.combine(booster, boosterOverrides, out.booster) : null;
    const damage = selectRecord(base, "damage"), damageOverrides = selectRecord(overrides, "damage");
    out.damage = damage || damageOverrides ? EveSOFDataRaceDamage.combine(damage, damageOverrides, out.damage) : null;
    return out;
  }

  /**
   * Carbon: EveSOFDataMgr::GenerateRaceData (EveSOFDataMgr.cpp:1429-1516). The race's RaceData: its booster data, the
   * heat glow colour types of its primary and reactor areas, and its impact damage parameters and textures by name.
   *
   * Ours: Carbon's data manager keeps this for each race from load; ours generates it on each request.
   * @param {EveSOFDataRace} race The race record.
   * @returns {{boosters: object, areaMaterials: object, damage: object}} The race's data.
   */
  static generateRaceData(race)
  {
    // The primary (0) and reactor (3) area types' heat glow (EveSOFDataMgr.cpp:1475-1478).
    const areaMaterials = { materialNames: new Map(), glowColor: new Map() };
    areaMaterials.glowColor.set("0:GeneralHeatGlowColor", race.hullPrimaryHeatColorType);
    areaMaterials.glowColor.set("3:GeneralHeatGlowColor", race.hullReactorHeatColorType);
    return { boosters: generateRaceBoosterData(race.booster), areaMaterials, damage: generateRaceDamageData(race.damage) };
  }

}

// EveSOFDataMgr.cpp:1431-1472.
function generateRaceBoosterData(booster)
{
  // Bug (EveSOFDataMgr.cpp:1414, :1432; Carbon known defect CE-386): a race with no booster leaves RaceBoosterData's
  // scalar members uninitialized, and SetupBoosters reads them (EveSOF.cpp:2966). Ours takes the booster record's
  // defaults.
  const source = booster !== null ? booster : new EveSOFDataBooster();
  return {
    scale: Array.from(source.scale),
    glowScale: source.glowScale,
    glowColor: Array.from(source.glowColor),
    warpGlowColor: Array.from(source.warpGlowColor),
    symHaloScale: source.symHaloScale,
    haloScaleX: source.haloScaleX,
    haloScaleY: source.haloScaleY,
    haloColor: Array.from(source.haloColor),
    warpHaloColor: Array.from(source.warpHalpColor),
    trailColor: Array.from(source.trailColor),
    trailSize: Array.from(source.trailSize),
    shape0: generateRaceBoosterShape(source.shape0),
    shape1: generateRaceBoosterShape(source.shape1),
    warpShape0: generateRaceBoosterShape(source.warpShape0),
    warpShape1: generateRaceBoosterShape(source.warpShape1),
    shapeAtlasResPath: source.shapeAtlasResPath,
    gradient0ResPath: source.gradient0ResPath,
    gradient1ResPath: source.gradient1ResPath,
    shapeAtlasHeight: source.shapeAtlasHeight,
    shapeAtlasCount: source.shapeAtlasCount,
    lightOffset: source.lightOffset,
    lightRadius: source.lightRadius,
    lightWarpRadius: source.lightWarpRadius,
    lightFlickerAmplitude: source.lightFlickerAmplitude,
    lightFlickerFrequency: source.lightFlickerFrequency,
    lightColor: Array.from(source.lightColor),
    lightWarpColor: Array.from(source.lightWarpColor)
  };
}

// Carbon's copyShape (EveSOFDataMgr.cpp:1446-1458).
// Fix (EveSOFDataMgr.cpp:1446-1458; Carbon known defect CE-416): Carbon reads through each shape pointer unchecked, so
// a booster whose file sets a shape to null faults; ours reads a null shape as a default shape. A booster record
// constructs all four shapes.
function generateRaceBoosterShape(shape)
{
  const source = shape !== null ? shape : new EveSOFDataBoosterShape();
  return {
    noiseFunction: source.noiseFunction,
    noiseSpeed: source.noiseSpeed,
    noiseAmplitureStart: Array.from(source.noiseAmplitureStart),
    noiseAmplitureEnd: Array.from(source.noiseAmplitureEnd),
    noiseFrequency: Array.from(source.noiseFrequency),
    color: Array.from(source.color)
  };
}

// EveSOFDataMgr.cpp:1480-1515: each impact list by name; a race with no damage record has empty maps.
function generateRaceDamageData(damage)
{
  if (damage === null)
  {
    return {
      armorDamageParameters: new Map(),
      armorDamageTextures: new Map(),
      shieldDamageParameters: new Map(),
      shieldDamageTextures: new Map()
    };
  }
  return {
    armorDamageParameters: EveSOFDataParameter.getMapByName(damage.armorImpactParameters),
    armorDamageTextures: EveSOFDataTexture.getTextureDataByName(damage.armorImpactTextures),
    shieldDamageParameters: EveSOFDataParameter.getMapByName(damage.shieldImpactParameters),
    shieldDamageTextures: EveSOFDataTexture.getTextureDataByName(damage.shieldImpactTextures)
  };
}

function selectValue(base, overrides, name, fallback)
{
  const value = overrides ? overrides[name] : null;
  if (value !== null && value !== undefined && value !== "") return value;
  return (base ? base[name] : null) ?? fallback;
}

/** A race's booster or damage record, or null where the race is missing or has none. */
function selectRecord(race, name)
{
  return race ? race[name] : null;
}
