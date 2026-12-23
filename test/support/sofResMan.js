import { afterEach } from "node:test";
import { blue } from "../../npm/dist/blue/index.js";
import { getRegisteredConstructor } from "../../npm/dist/blue/exposure/registry.js";
import { EveSOFData } from "../../npm/dist/sof/index.js";

// TEST HELPER, not a runtime API.
//
// EveSOF loads its catalogue, its partial catalogue's record files and the
// documents a build inlines through blue.resMan.LoadObject, as Carbon's SOF
// loads through BeResMan. A test answers those loads from its fixtures by
// giving the installed manager this LoadObject; it is taken back after each test.

const restores = [];
afterEach(() =>
{
  while (restores.length) restores.pop()();
});

/**
 * Answers the installed manager's LoadObject with `load(path, init)` until the test ends.
 *
 * @param {(path: string, init: number) => *} load Answers one load; may return a promise.
 * @returns {{requests: string[]}} `requests` lists every path asked for, in order.
 */
export function installSofResMan(load)
{
  const resMan = blue.resMan;
  const own = Object.getOwnPropertyDescriptor(resMan, "LoadObject");
  const requests = [];
  resMan.LoadObject = async (path, init) =>
  {
    requests.push(path);
    return load(path, init);
  };
  restores.push(() =>
  {
    if (own) Object.defineProperty(resMan, "LoadObject", own);
    else delete resMan.LoadObject;
  });
  return { requests };
}

/**
 * The object resMan would build from a document's values, for a build that inlines it: EveSOF writes the
 * loaded object back as values. The classes the values name must be registered.
 *
 * @param {object|null|undefined} values Model values with `_type`, or nothing.
 * @returns {object|null} The object, or null.
 */
export function documentObject(values)
{
  return values === null || values === undefined ? null : getRegisteredConstructor(values._type).from(values);
}

/**
 * A hull record built from `values` as resMan builds one from a hull file: its lists typed, a plain entry as the list's
 * class and a built record as it is; the fields not given keep EveSOFDataHull's defaults.
 *
 * @param {object} values The hull's authored fields.
 * @returns {object} The EveSOFDataHull.
 */
export function hullRecord(values)
{
  return getRegisteredConstructor("EveSOFDataHull").from(values);
}

/**
 * A hull decal set record, as resMan reads one from a hull file. Its parameters name their class (`_type`), as the
 * parameter list holds several.
 *
 * @param {object} values The set's name, visibility group and items.
 * @returns {object} The EveSOFDataHullDecalSet.
 */
export function decalSet(values)
{
  return documentObject({ _type: "EveSOFDataHullDecalSet", ...values });
}

/** A hull sprite set record, as resMan reads one from a hull file. @param {object} values @returns {object} */
export function spriteSet(values)
{
  return documentObject({ _type: "EveSOFDataHullSpriteSet", ...values });
}

/** A hull spotlight set record, as resMan reads one from a hull file. @param {object} values @returns {object} */
export function spotlightSet(values)
{
  return documentObject({ _type: "EveSOFDataHullSpotlightSet", ...values });
}

/** A hull plane set record, as resMan reads one from a hull file. @param {object} values @returns {object} */
export function planeSet(values)
{
  return documentObject({ _type: "EveSOFDataHullPlaneSet", ...values });
}

/** A hull sprite line set record, as resMan reads one from a hull file. @param {object} values @returns {object} */
export function spriteLineSet(values)
{
  return documentObject({ _type: "EveSOFDataHullSpriteLineSet", ...values });
}

/** A hull haze set record, as resMan reads one from a hull file. @param {object} values @returns {object} */
export function hazeSet(values)
{
  return documentObject({ _type: "EveSOFDataHullHazeSet", ...values });
}

/**
 * A parameter's values with the class its value has, as an authored file names it: a number is a float, a boolean a
 * bool, two or three components a vector of that size, four the vec4 parameter.
 *
 * @param {object} values The parameter's name and value, and its class when given.
 * @returns {object} The values with `_type`.
 */
export function parameterValues(values)
{
  if (values._type !== undefined) return values;
  const value = values.value;
  const type = typeof value === "number" ? "EveSOFDataParameterFloat"
    : typeof value === "boolean" ? "EveSOFDataParameterBool"
      : value.length === 2 ? "EveSOFDataParameterVector2"
        : value.length === 3 ? "EveSOFDataParameterVector3" : "EveSOFDataParameter";
  return { _type: type, ...values };
}

/** A material record, as resMan reads one from a material file. @param {object} values @returns {object} */
export function material(values)
{
  return documentObject({
    _type: "EveSOFDataMaterial",
    ...values,
    parameters: (values.parameters ?? []).map(parameterValues)
  });
}

/**
 * A race record, as resMan reads one from a race file; its damage parameters get the class their value has.
 *
 * @param {object} values The race's name, heat colour types, booster and damage.
 * @returns {object} The EveSOFDataRace.
 */
export function race(values)
{
  const fields = { _type: "EveSOFDataRace", ...values };
  if (values.damage) fields.damage = raceDamageValues(values.damage);
  return documentObject(fields);
}

/**
 * A generic record, as resMan reads one from generic.black; its shaders' default parameters get the class their value
 * has.
 *
 * @param {object} values The generic fields.
 * @returns {object} The EveSOFDataGeneric.
 */
export function genericRecord(values)
{
  const fields = { _type: "EveSOFDataGeneric", ...values };
  if (values.areaShaders) fields.areaShaders = values.areaShaders.map(genericShaderValues);
  if (values.bannerShader) fields.bannerShader = genericShaderValues(values.bannerShader);
  return documentObject(fields);
}

function genericShaderValues(values)
{
  return values.defaultParameters ? { ...values, defaultParameters: values.defaultParameters.map(parameterValues) } : values;
}

/** A generic area or banner shader record; its default parameters get the class their value has. @param {object} values @returns {object} */
export function genericShader(values)
{
  return documentObject({ _type: "EveSOFDataGenericShader", ...genericShaderValues(values) });
}

/** A generic decal shader record. @param {object} values @returns {object} */
export function genericDecalShader(values)
{
  return documentObject({ _type: "EveSOFDataGenericDecalShader", ...values });
}

/** A generic damage record. @param {object} values @returns {object} */
export function genericDamage(values)
{
  return documentObject({ _type: "EveSOFDataGenericDamage", ...values });
}

/** A generic hull damage record. @param {object} values @returns {object} */
export function genericHullDamage(values)
{
  return documentObject({ _type: "EveSOFDataGenericHullDamage", ...values });
}

/** An area material record, as the generic wreck material or a faction's area type holds one. @param {object} values @returns {object} */
export function areaMaterialRecord(values)
{
  return documentObject({ _type: "EveSOFDataAreaMaterial", ...values });
}

/**
 * A faction record, as resMan reads one from a faction file. Its sets take the values a values bag gives them: colours
 * and logos by type name, area materials by area name.
 *
 * @param {object} values The faction's fields.
 * @returns {object} The EveSOFDataFaction.
 */
export function factionRecord(values)
{
  return documentObject({ _type: "EveSOFDataFaction", ...values });
}

/** A faction colour set record, its colours by type name. @param {object} values @returns {object} */
export function factionColorSet(values)
{
  return documentObject({ _type: "EveSOFDataFactionColorSet", ...values });
}

/** A faction logo set record, its logos by type name. @param {object} values @returns {object} */
export function factionLogoSet(values)
{
  return documentObject({ _type: "EveSOFDataLogoSet", ...values });
}

/** A faction visibility group set record. @param {object} values @returns {object} */
export function factionVisibilityGroupSet(values)
{
  return documentObject({ _type: "EveSOFDataFactionVisibilityGroupSet", ...values });
}

/** A faction's area types record, its area materials by area name. @param {object} values @returns {object} */
export function factionAreaTypes(values)
{
  return documentObject({ _type: "EveSOFDataArea", ...values });
}

/** A faction spotlight set record. @param {object} values @returns {object} */
export function factionSpotlightSet(values)
{
  return documentObject({ _type: "EveSOFDataFactionSpotlightSet", ...values });
}

/** A faction plane set record. @param {object} values @returns {object} */
export function factionPlaneSet(values)
{
  return documentObject({ _type: "EveSOFDataFactionPlaneSet", ...values });
}

/**
 * A layout record, as resMan reads one from a layout file. Its placements become records (placementRecord) and its
 * depletion counters too; a placement already built stays as it is.
 *
 * @param {object} values The layout's fields.
 * @returns {object} The EveSOFDataLayout.
 */
export function layoutRecord(values)
{
  return Object.assign(new (getRegisteredConstructor("EveSOFDataLayout"))(), values, {
    placements: (values.placements ?? []).map(placementRecord),
    depletionCounters: (values.depletionCounters ?? []).map(depletionCounterRecord)
  });
}

/**
 * A layout placement record. A placement and its conditions that name no class take the one their fields have, as
 * an authored file names it: a placement with placements and no descriptor or locator set is a group, and a condition
 * is a parent match, depletion counter, graphic settings map or random chance by its field. A built placement stays.
 *
 * @param {object} values The placement's fields, or a built placement.
 * @returns {object} The placement record.
 */
export function placementRecord(values)
{
  return Object.getPrototypeOf(values) === Object.prototype ? documentObject(placementValues(values)) : values;
}

/** A layout depletion counter record. @param {object} values @returns {object} */
export function depletionCounterRecord(values)
{
  return documentObject({ _type: "EveSOFDataDistributionDepletionCounter", ...values });
}

function placementValues(values)
{
  const isGroup = Array.isArray(values.placements) && values.descriptor === undefined && values.locatorSetName === undefined;
  const result = { _type: isGroup ? "EveSOFDataHullExtensionPlacementGroup" : "EveSOFDataHullExtensionPlacement", ...values };
  if (values.placements) result.placements = values.placements.map(placementValues);
  if (values.distributionConditions) result.distributionConditions = values.distributionConditions.map(conditionValues);
  return result;
}

function conditionValues(values)
{
  const type = "parentDescriptor" in values ? "EveSOFDataHullExtensionPlacementDistributionParentMatch"
    : "depletionCounters" in values ? "EveSOFDataHullExtensionPlacementDistributionDepletionCounter"
      : "displayFilter" in values ? "EveSOFDataHullExtensionPlacementDistributionMapGraphicSettings"
        : "EveSOFDataHullExtensionPlacementDistributionRandomChance";
  return { _type: type, ...values };
}

/** A pattern record, as resMan reads one from a pattern file, its layers and projections with it. @param {object} values @returns {object} */
export function patternRecord(values)
{
  return documentObject({ _type: "EveSOFDataPattern", ...values });
}

/** A pattern layer record, as a faction's default pattern holds one. @param {object} values @returns {object} */
export function patternLayerRecord(values)
{
  return documentObject({ _type: "EveSOFDataPatternLayer", ...values });
}

/** A faction child record. @param {object} values @returns {object} */
export function factionChild(values)
{
  return documentObject({ _type: "EveSOFDataFactionChild", ...values });
}

/** A race booster record, as a race file holds one. @param {object} values @returns {object} */
export function raceBooster(values)
{
  return documentObject({ _type: "EveSOFDataBooster", ...values });
}

/** A race damage record, as a race file holds one. @param {object} values @returns {object} */
export function raceDamage(values)
{
  return documentObject(raceDamageValues(values));
}

function raceDamageValues(values)
{
  return {
    _type: "EveSOFDataRaceDamage",
    ...values,
    armorImpactParameters: (values.armorImpactParameters ?? []).map(parameterValues),
    shieldImpactParameters: (values.shieldImpactParameters ?? []).map(parameterValues)
  };
}

/** A hull animation record, as resMan reads one from a hull file. @param {object} values @returns {object} */
export function hullAnimation(values)
{
  return documentObject({ _type: "EveSOFDataHullAnimation", ...values });
}

/** A hull sound emitter record, as resMan reads one from a hull file. @param {object} values @returns {object} */
export function hullSoundEmitter(values)
{
  return documentObject({ _type: "EveSOFDataHullSoundEmitter", ...values });
}

/** A hull controller record, as resMan reads one from a hull file. @param {object} values @returns {object} */
export function hullController(values)
{
  return documentObject({ _type: "EveSOFDataHullController", ...values });
}

/**
 * A hull booster record, as resMan reads one from a hull file. Its parameters name their class (`_type`), as the
 * parameter list holds several.
 *
 * @param {object} values The booster's flags, overrides, parameters, textures and items.
 * @returns {object} The EveSOFDataHullBooster.
 */
export function hullBooster(values)
{
  return documentObject({ _type: "EveSOFDataHullBooster", ...values });
}

/** A hull child record, as resMan reads one from a hull file. @param {object} values @returns {object} */
export function child(values)
{
  return documentObject({ _type: "EveSOFDataHullChild", ...values });
}

/** A hull child set record, as resMan reads one from a hull file. @param {object} values @returns {object} */
export function childSet(values)
{
  return documentObject({ _type: "EveSOFDataHullChildSet", ...values });
}

/** An instanced mesh record, as resMan reads one from a hull file. @param {object} values @returns {object} */
export function instancedMesh(values)
{
  return documentObject({ _type: "EveSOFDataInstancedMesh", ...values });
}

/** A hull banner record, as resMan reads one from a hull file. @param {object} values @returns {object} */
export function banner(values)
{
  return documentObject({ _type: "EveSOFDataHullBanner", ...values });
}

/** A hull banner set record, as resMan reads one from a hull file. @param {object} values @returns {object} */
export function bannerSet(values)
{
  return documentObject({ _type: "EveSOFDataHullBannerSet", ...values });
}

// A light item's class by its LIGHT_TYPE: Carbon's constructors set m_data.type (EveSOFData.cpp:1014-1025).
const LIGHT_SET_ITEM_CLASSES = [
  "EveSOFDataHullLightSetItem",
  "EveSOFDataHullLightSetTexturedPointLight",
  "EveSOFDataHullLightSetSpotLight"
];

/**
 * A hull light set record, as resMan reads one from a hull file. A plain item with no `_type` names its LIGHT_TYPE in
 * `type`, which picks its class.
 *
 * @param {object} values The set's name, visibility group and items.
 * @returns {object} The EveSOFDataHullLightSet.
 */
export function lightSet(values)
{
  const items = (values.items ?? []).map(item =>
  {
    if (item._type !== undefined || !Object.hasOwn(item, "type")) return item;
    const { type, ...fields } = item;
    return { _type: LIGHT_SET_ITEM_CLASSES[type], ...fields };
  });
  return documentObject({ _type: "EveSOFDataHullLightSet", ...values, items });
}

/**
 * A hull locator set record, as resMan reads one from a hull file.
 *
 * @param {object} values The set's name and locators.
 * @returns {object} The EveSOFDataHullLocatorSet.
 */
export function locatorSet(values)
{
  return documentObject({ _type: "EveSOFDataHullLocatorSet", ...values });
}

/**
 * A hull locator set group record, as resMan reads one from a hull file.
 *
 * @param {object} values The group's name and its sets.
 * @returns {object} The EveSOFDataHullLocatorSetGroup.
 */
export function locatorSetGroup(values)
{
  return documentObject({ _type: "EveSOFDataHullLocatorSetGroup", ...values });
}

/**
 * The EveSOFData resMan would build from a catalogue file, holding `values`' sections: EveSOFDataMgr.LoadData
 * refuses an object of another class, as Carbon's LoadObject<EveSOFData> does.
 *
 * @param {object} values The catalogue's sections (generic, hull, faction, ...).
 * @returns {EveSOFData} The catalogue object.
 */
export function sofCatalogue(values)
{
  return Object.assign(new EveSOFData(), values);
}
