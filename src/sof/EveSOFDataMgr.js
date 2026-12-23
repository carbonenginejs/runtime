import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
import { ccpHashFnv1 } from "#utils";

// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFDataMgr.h
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFDataMgr.cpp
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFDataMgr_Blue.cpp
import { BeClasses } from "#exposure/registry";
import { ClassInfo } from "#exposure/ClassInfo";
import { blue } from "#blue";
import * as CcpLog from "#logging";
import { EveSOFData } from "./EveSOFData.js";
import { EveSOFDataMaterial } from "./shared/EveSOFDataMaterial.js";
import { EveSOFDataRace } from "./race/EveSOFDataRace.js";
import { EveSOFDataGeneric } from "./generic/EveSOFDataGeneric.js";
import { EveSOFDataPattern } from "./pattern/EveSOFDataPattern.js";
import { EveSOFUtils } from "./shared/EveSOFUtils.js";


/**
 * Owns the CPU-side SOF lookup tables consumed by EveSOFDNA and EveSOF.
 *
 * Carbon declares its many projection records as nested C++ structs. They are
 * plain JavaScript records here; they are not persisted fields on the manager.
 */
@be.define({
  name: "EveSOFDataMgr",
  // EveSOFDataMgr.h:16-17: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFDataMgr_Blue.cpp:13-89, in Carbon's order.
  members: [
    [ be.METHOD, "LoadData", be.WRAP ],
    [ be.METHOD, "SetData", be.WRAP ],
    [ be.METHOD, "UpdateHull", be.WRAP ],
    [ be.METHOD, "UpdateFaction", be.WRAP ],
    [ be.METHOD, "UpdateRace", be.WRAP ],
    [ be.METHOD, "UpdateGeneric", be.WRAP ],
    [ be.METHOD, "UpdateMaterial", be.WRAP ],
    [ be.METHOD, "UpdatePattern", be.WRAP ],
    [ be.METHOD, "UpdateLayout", be.WRAP ],
    [ be.METHOD, "HasFactionData", be.WRAP ],
    [ be.METHOD, "HasHullData", be.WRAP ],
    [ be.METHOD, "HasRaceData", be.WRAP ],
    [ be.METHOD, "HasMaterialData", be.WRAP ],
    [ be.METHOD, "HasPatternData", be.WRAP ]
  ]
})

export class EveSOFDataMgr extends IRoot
{

  /** @carbon */
  static DistributionMethod = Object.freeze({
    RANDOM_INCLUCION: 0,
    PARENT_MATCH: 1,
    DEPLETION_COUNTER: 2,
    GRAPHIC_SETTING_MAP: 3
  });

  /**
   * Carbon: GetVisibilityGroupHash (EveSOFDataMgr.cpp:10-13), a function local to the data manager's file: the FNV-1
   * hash a set's visibility group is tested by (EveSOFDNA.IsInVisibilityData).
   *
   * @param {string} visibilityGroup A set's authored visibility group.
   * @returns {number} Its hash.
   */
  static getVisibilityGroupHash(visibilityGroup)
  {
    return ccpHashFnv1(visibilityGroup);
  }

  /** @carbon */
  _hullData = new Map();

  /** @carbon */
  _factionData = new Map();

  /** @carbon */
  _raceData = new Map();

  /** @carbon */
  _materialData = new Map();

  /** @carbon */
  _patternData = new Map();

  /** @carbon */
  _layoutData = new Map();

  /**
   * The generic record; a default one until generic data is installed.
   * @type {EveSOFDataGeneric}
   * @carbon
   */
  _genericData = new EveSOFDataGeneric();

  /** Ours: whether generic catalog data has been installed (HasGenericData). */
  _hasGenericData = false;

  /**
   * The partial-catalogue builder whose record files the List*DataNames answers also name, or null when the
   * catalogue is installed whole. EveSOF sets it with its own (`EveSOF.SetSofLibraryBuilder`).
   * @type {import("./CjsSofLibraryBuilder.js").CjsSofLibraryBuilder|null}
   */
  _sofLibraryBuilder = null;

  /**
   * Carbon's LoadData( filePath ) (EveSOFDataMgr.cpp:592-610): loads the catalogue through resMan as an
   * EveSOFData, refusing an object of another class as Carbon's LoadObject<EveSOFData> does, then SetData.
   *
   * @adapted returns a promise, as resMan's LoadObject does (JS cannot block on a read).
   * @param {string} filePath Res path of the catalogue file.
   * @returns {Promise<boolean>} Whether the catalogue was installed.
   */
  async LoadData(filePath)
  {
    CcpLog.CCP_LOGNOTICE("SOF: start loading data from: %s", filePath);

    // load via resman
    const dbData = BeClasses.DynamicCast(await blue.resMan.LoadObject(filePath), EveSOFData);
    if (!dbData)
    {
      CcpLog.CCP_LOGERR("Couldn't find SOF db data resource file %s or it is not of correct type!", filePath);
      return false;
    }

    // set it, so we create the stl containers in here
    if (!this.SetData(dbData))
    {
      CcpLog.CCP_LOGERR("resource set SOF db data resource file: %s", filePath);
      return false;
    }
    return true;
  }

  /**
   * Names the partial-catalogue builder whose record files List*DataNames also list; null lists installed
   * records only. Ours: Carbon installs its catalogue whole, so it has no partial one to list.
   *
   * @param {import("./CjsSofLibraryBuilder.js").CjsSofLibraryBuilder|null} builder The builder, or null.
   * @returns {this}
   */
  SetSofLibraryBuilder(builder)
  {
    this._sofLibraryBuilder = builder;
    return this;
  }

  /**
   * `SetData` (EveSOFDataMgr.cpp:514-589) - rebuilds the manager's lookup
   * tables from a hydrated EveSOFData graph.
   *
   * @adapted Carbon prepares every record here (`LoadHullData` and the rest,
   *   `GenerateHullData` per hull, :645-1203). Ours stores each record by name and
   *   prepares it on its first request (`GetHullData` and the rest), keeping the
   *   result: a page that builds a dozen ships should not prepare thousands of
   *   records. Generic data is still prepared here, as every build reads it.
   *   Callers get the same prepared records as before.
   * @param {EveSOFData} data The hydrated catalogue graph.
   * @returns {boolean} True when every table was rebuilt; false when `data` is missing, a record is missing or
   *   repeats a name already stored, or the generic record is absent.
   */
  SetData(data)
  {
    if (!data) return false;

    this._clear();
    if (!indexNamed(data.hull, this._hullData, projectHull)) return false;
    if (!indexNamed(data.faction, this._factionData, null)) return false;
    if (!indexNamed(data.race, this._raceData, null)) return false;
    if (!indexNamed(data.material, this._materialData, null)) return false;
    if (!indexNamed(data.pattern, this._patternData, null)) return false;
    if (!indexNamed(data.layout, this._layoutData, null)) return false;
    if (!data.generic) return false;
    this._genericData = data.generic;
    this._hasGenericData = true;
    return true;
  }

  /**
   * Tests the exact hull key in the manager's normalized projection table.
   *
   * @implemented
   * @param {string} name The hull's name.
   * @returns {boolean} True when a hull record is stored under that name.
   */
  HasHullData(name)
  {
    return this._hullData.has(String(name));
  }

  /**
   * Returns the normalized hull projection for an exact key, or null when
   * absent.
   *
   * @adapted the record is prepared on its first request and the result kept
   *   (see `SetData`); Carbon prepared it at load.
   * @param {string} name The hull's name.
   * @returns {object|null} The prepared hull projection, or null when no hull has that name.
   * @carbon
   */
  GetHullData(name)
  {
    return getProjection(this._hullData.get(String(name)));
  }

  /**
   * Ours: an exact hull's build class, read from its stored record. Asking
   * every hull for it prepares none of them, which `GetHullData` would.
   *
   * @param {string} name The hull's name, as listed.
   * @returns {number|null} An `EveSOFDataHull.BuildClass` value, or null for an unknown hull.
   */
  GetHullBuildClass(name)
  {
    const entry = this._hullData.get(String(name));
    return entry === undefined ? null : readBuildClass(entry.record);
  }

  /**
   * Tests the exact faction key in the manager's normalized projection table.
   *
   * @implemented
   * @param {string} name The faction's name.
   * @returns {boolean} True when a faction record is stored under that name.
   */
  HasFactionData(name)
  {
    return this._factionData.has(String(name));
  }

  /**
   * Returns the faction record with an exact key, or null when absent.
   *
   * @adapted Returns the faction record, which callers read directly; Carbon returns the FactionData it generated at load (EveSOFDataFaction.generateFactionData).
   * @param {string} name The faction's name.
   * @returns {import("./faction/EveSOFDataFaction.js").EveSOFDataFaction|null} The faction record, or null when no
   *   faction has that name.
   * @carbon
   */
  GetFactionData(name)
  {
    const entry = this._factionData.get(String(name));
    return entry !== undefined ? entry.record : null;
  }

  /**
   * Tests the exact race key in the manager's normalized projection table.
   *
   * @implemented
   * @param {string} name The race's name.
   * @returns {boolean} True when a race record is stored under that name.
   */
  HasRaceData(name)
  {
    return this._raceData.has(String(name));
  }

  /**
   * Returns the RaceData of the race with an exact key, or null when absent.
   *
   * @adapted Carbon generates it for each race at load and returns the stored one; ours generates it from the race
   *   record on each request (EveSOFDataRace.generateRaceData).
   * @param {string} name The race's name.
   * @returns {object|null} The race's boosters, areaMaterials and damage, or null when no race has that name.
   * @carbon
   */
  GetRaceData(name)
  {
    const entry = this._raceData.get(String(name));
    return entry !== undefined ? EveSOFDataRace.generateRaceData(entry.record) : null;
  }

  /**
   * Tests the exact material key in the manager's normalized projection table.
   *
   * @implemented
   * @param {string} name The material's name.
   * @returns {boolean} True when a material record is stored under that name.
   */
  HasMaterialData(name)
  {
    return this._materialData.has(String(name));
  }

  /**
   * Returns the MaterialData of the material with an exact key, or null when absent.
   *
   * @adapted Carbon generates it for each material at load and returns the stored one; ours generates it from the
   *   material record on each request (EveSOFDataMaterial.generateMaterialData).
   * @param {string} name The material's name.
   * @returns {{parameters: Map<string, number[]>}|null} The material's parameters by name, or null when no material has
   *   that name.
   * @carbon
   */
  GetMaterialData(name)
  {
    const entry = this._materialData.get(String(name));
    return entry !== undefined ? EveSOFDataMaterial.generateMaterialData(entry.record) : null;
  }

  /**
   * Tests the exact pattern key in the manager's normalized projection table.
   *
   * @implemented
   * @param {string} name The pattern's name.
   * @returns {boolean} True when a pattern record is stored under that name.
   */
  HasPatternData(name)
  {
    return this._patternData.has(String(name));
  }

  /**
   * Returns the pattern record with an exact key, or null when absent.
   *
   * @adapted Returns the pattern record, which callers read directly; Carbon returns the PatternData it generated at load (EveSOFDataPattern.generatePatternData).
   * @param {string} name The pattern's name.
   * @returns {EveSOFDataPattern|null} The pattern record, or null when no pattern has that name.
   * @carbon
   */
  GetPatternData(name)
  {
    const entry = this._patternData.get(String(name));
    return entry !== undefined ? entry.record : null;
  }

  /**
   * Tests the exact layout key in the manager's normalized projection table.
   *
   * @implemented
   * @param {string} name The layout's name.
   * @returns {boolean} True when a layout record is stored under that name.
   * @carbon
   */
  HasLayoutData(name)
  {
    return this._layoutData.has(String(name));
  }

  /**
   * Carbon's GetLayoutData( name ) (EveSOFDataMgr.cpp:321): one layout, or null.
   *
   * @adapted Returns the layout record, which callers read directly; Carbon returns the LayoutData it generated at load (EveSOFDataLayout.generateLayoutData).
   * @param {string} name The layout's name.
   * @returns {import("./layout/EveSOFDataLayout.js").EveSOFDataLayout|null} The layout record, or null when no layout
   *   has that name.
   * @carbon
   */
  GetLayoutData(name)
  {
    const entry = this._layoutData.get(String(name));
    return entry !== undefined ? entry.record : null;
  }

  /**
   * Carbon's GetLayoutData( std::vector<std::string>& names )
   * (EveSOFDataMgr.cpp:335): the named layouts in request order, skipping
   * missing names and keeping duplicates.
   *
   * @adapted Returns the layout records, as GetLayoutData does.
   * @param {string[]} names The layouts' names.
   * @returns {Array<import("./layout/EveSOFDataLayout.js").EveSOFDataLayout>} The layout records found.
   * @carbon
   */
  GetLayoutData__Vector(names)
  {
    const result = [];
    for (const name of names)
    {
      const layout = this.GetLayoutData(name);
      if (layout !== null) result.push(layout);
    }
    return result;
  }

  /**
   * Returns the generic record.
   *
   * @adapted Returns the generic record, which callers read directly; Carbon returns the GenericData it generated at load (EveSOFDataGeneric.generateGenericData).
   * @returns {EveSOFDataGeneric} The generic record; a default one until generic data is installed.
   * @carbon
   */
  GetGenericData()
  {
    return this._genericData;
  }

  /**
   * Reports whether generic catalog data has been installed, by `SetData` or `UpdateGeneric`.
   *
   * @returns {boolean} True once generic data is installed; false after a clear.
   */
  HasGenericData()
  {
    return this._hasGenericData;
  }

  /**
   * Lists hull names for read-only catalog consumers, as the records are keyed, so a listed name looks up
   * as given: every installed record and, with a partial catalogue, every record file its builder's folder
   * holds (CjsSofLibraryBuilder.ListRecordNames).
   *
   * @returns {string[]} The hull names, sorted.
   */
  ListHullDataNames()
  {
    return this._ListDataNames(this._hullData, "hull");
  }

  /**
   * Lists faction names for read-only catalog consumers, as the records are keyed, so a listed name looks up
   * as given: every installed record and, with a partial catalogue, every record file its builder's folder
   * holds (CjsSofLibraryBuilder.ListRecordNames).
   *
   * @returns {string[]} The faction names, sorted.
   */
  ListFactionDataNames()
  {
    return this._ListDataNames(this._factionData, "faction");
  }

  /**
   * Lists race names for read-only catalog consumers, as the records are keyed, so a listed name looks up
   * as given: every installed record and, with a partial catalogue, every record file its builder's folder
   * holds (CjsSofLibraryBuilder.ListRecordNames).
   *
   * @returns {string[]} The race names, sorted.
   */
  ListRaceDataNames()
  {
    return this._ListDataNames(this._raceData, "race");
  }

  /**
   * Lists material names for read-only catalog consumers, as the records are keyed, so a listed name looks up
   * as given: every installed record and, with a partial catalogue, every record file its builder's folder
   * holds (CjsSofLibraryBuilder.ListRecordNames).
   *
   * @returns {string[]} The material names, sorted.
   */
  ListMaterialDataNames()
  {
    return this._ListDataNames(this._materialData, "material");
  }

  /**
   * Lists pattern names for read-only catalog consumers, as the records are keyed, so a listed name looks up
   * as given: every installed record and, with a partial catalogue, every record file its builder's folder
   * holds (CjsSofLibraryBuilder.ListRecordNames).
   *
   * @returns {string[]} The pattern names, sorted.
   */
  ListPatternDataNames()
  {
    return this._ListDataNames(this._patternData, "pattern");
  }

  /**
   * Lists the pattern names, as the records are keyed, with an application for one known hull, named exactly.
   * The stored records answer, so listing prepares no pattern.
   *
   * @param {string} hullName The hull's name, as keyed.
   * @returns {string[]|null} The pattern names, sorted, or null when no hull has that name.
   */
  ListPatternDataNamesForHull(hullName)
  {
    if (!this._hullData.has(String(hullName))) return null;
    const result = [];
    for (const [name, entry] of this._patternData)
    {
      if (name && patternAppliesToHull(entry.record, hullName))
      {
        result.push(name);
      }
    }
    return result.sort((left, right) => left.localeCompare(right));
  }

  /**
   * Lists layout names for read-only catalog consumers, as the records are keyed, so a listed name looks up
   * as given: every installed record and, with a partial catalogue, every record file its builder's folder
   * holds (CjsSofLibraryBuilder.ListRecordNames).
   *
   * @returns {string[]} The layout names, sorted.
   */
  ListLayoutDataNames()
  {
    return this._ListDataNames(this._layoutData, "layout");
  }

  /**
   * One collection's names, as keyed and sorted: the installed records, merged with the builder's record
   * files when the catalogue is partial. No record is read or prepared to answer.
   *
   * @param {Map<string, object>} values The installed records.
   * @param {string} kind The builder's catalogue kind (`hull`, `faction`, ...).
   * @returns {string[]} The names.
   */
  _ListDataNames(values, kind)
  {
    const names = listCatalogNames(values);
    if (this._sofLibraryBuilder === null) return names;

    const listed = new Set(names);
    for (const name of this._sofLibraryBuilder.ListRecordNames(kind)) listed.add(name);
    return [...listed].sort((left, right) => left.localeCompare(right));
  }

  /**
   * Returns only one pattern's detached application for one hull, as plain JSON values. Both names match
   * without regard to case or surrounding spaces.
   *
   * @param {string} patternName The pattern's name.
   * @param {string} hullName The hull's name.
   * @returns {object|null} The application's JSON copy, or null when the pattern or its application for the
   *   hull is missing.
   */
  GetPatternHullDataJson(patternName, hullName)
  {
    const pattern = getCatalogValue(this._patternData, patternName);
    if (pattern === null) return null;
    const application = getMapValue(getPatternApplications(EveSOFDataPattern.generatePatternData(pattern)), hullName);
    return application ? projectJsonValue(application) : null;
  }

  /**
   * Normalizes a supplied hull graph and stores its projection under the
   * requested key.
   *
   * @implemented
   * @param {string} name The key to store it under.
   * @param {object} value The hull record.
   * @returns {boolean} True when stored; false when `value` is missing.
   */
  UpdateHull(name, value)
  {
    return updateNamed(this._hullData, name, value, projectHull);
  }

  /**
   * Normalizes a supplied faction graph and stores its projection under the
   * requested key.
   *
   * @implemented
   * @param {string} name The key to store it under.
   * @param {object} value The faction record.
   * @returns {boolean} True when stored; false when `value` is missing.
   */
  UpdateFaction(name, value)
  {
    return updateNamed(this._factionData, name, value, null);
  }

  /**
   * Normalizes a supplied race graph and stores its projection under the
   * requested key.
   *
   * @implemented
   * @param {string} name The key to store it under.
   * @param {object} value The race record.
   * @returns {boolean} True when stored; false when `value` is missing.
   */
  UpdateRace(name, value)
  {
    return updateNamed(this._raceData, name, value, null);
  }

  /**
   * Normalizes a supplied material graph and stores its projection under the
   * requested key.
   *
   * @implemented
   * @param {string} name The key to store it under.
   * @param {object} value The material record.
   * @returns {boolean} True when stored; false when `value` is missing.
   */
  UpdateMaterial(name, value)
  {
    return updateNamed(this._materialData, name, value, null);
  }

  /**
   * Rejects a missing value, otherwise normalizes and replaces the keyed pattern
   * projection.
   *
   * @implemented
   * @param {string} name The key to store it under.
   * @param {object} value The pattern record.
   * @returns {boolean} True when stored; false when `value` is missing.
   */
  UpdatePattern(name, value)
  {
    if (!value) return false;
    return updateNamed(this._patternData, name, value, null);
  }

  /**
   * Rejects a missing value, otherwise normalizes and replaces the keyed layout
   * projection.
   *
   * @implemented
   * @param {string} name The key to store it under.
   * @param {object} value The layout record.
   * @returns {boolean} True when stored; false when `value` is missing.
   */
  UpdateLayout(name, value)
  {
    if (!value) return false;
    return updateNamed(this._layoutData, name, value, null);
  }

  /**
   * Rejects a missing value, otherwise replaces the manager's generic record.
   *
   * @implemented
   * @param {EveSOFDataGeneric} value The generic record.
   * @returns {boolean} True when installed; false when `value` is missing.
   */
  UpdateGeneric(value)
  {
    if (!value) return false;
    this._genericData = value;
    this._hasGenericData = true;
    return true;
  }

  /**
   * Empties every named record table and restores a default generic record.
   */
  _clear()
  {
    this._hullData.clear();
    this._factionData.clear();
    this._raceData.clear();
    this._materialData.clear();
    this._patternData.clear();
    this._layoutData.clear();
    this._genericData = new EveSOFDataGeneric();
    this._hasGenericData = false;
  }

}



function indexNamed(values, target, projector)
{
  for (const value of Array.isArray(values) ? values : [])
  {
    if (!value || target.has(String(value.name))) return false;
    target.set(String(value.name), createRecordEntry(value, projector));
  }
  return true;
}

/**
 * One stored record: the authored record, how to prepare it, and the prepared
 * projection once a caller has asked for it.
 *
 * @param {object} record Authored SOF record.
 * @param {(record: object) => object} projector Its prepare step (`projectHull` and the rest).
 * @returns {{record: object, projector: Function, projection: ?object}} The entry.
 */
function createRecordEntry(record, projector)
{
  return { record, projector, projection: null };
}

/**
 * The prepared projection of a stored record, preparing it on first request.
 *
 * @param {{record: object, projector: Function, projection: ?object}|undefined} entry The stored record.
 * @returns {object|null} The projection, or null when there is no record.
 */
function getProjection(entry)
{
  if (entry === undefined) return null;
  if (entry.projection === null) entry.projection = entry.projector(entry.record);
  return entry.projection;
}

/**
 * A collection's names as the records are keyed (each record's own name, EveSOFDataMgr.cpp:377, :664), so a
 * listed name looks up as given, sorted.
 *
 * @param {Map<string, object>} values The records.
 * @returns {string[]} The names.
 */
function listCatalogNames(values)
{
  return [...values.keys()].filter(Boolean).sort((left, right) => left.localeCompare(right));
}

function getCatalogValue(values, name)
{
  const requested = normalizeCatalogName(name);
  if (!requested) return null;
  for (const [key, entry] of values)
  {
    if (normalizeCatalogName(key) === requested) return entry.record;
  }
  return null;
}

function getMapValue(values, name)
{
  if (!(values instanceof Map)) return null;
  const requested = normalizeCatalogName(name);
  if (!requested) return null;
  for (const [key, value] of values)
  {
    if (normalizeCatalogName(key) === requested) return value;
  }
  return null;
}

function getPatternApplications(pattern)
{
  return pattern.sof6 === true
    ? pattern.applicationData
    : pattern.oldApplicationData;
}

/**
 * Whether a stored pattern record has an application for a hull, from the lists EveSOFDataPattern.generatePatternData reads:
 * the groups' projections for a SOF6 pattern, its own projections for any other.
 *
 * @param {object} record Authored pattern record.
 * @param {string} hullName The hull's name.
 * @returns {boolean} True when the pattern can be applied to the hull.
 */
function patternAppliesToHull(record, hullName)
{
  const requested = normalizeCatalogName(hullName);
  const namesHull = projections => (projections ?? []).some(hull => normalizeCatalogName(hull.name) === requested);

  return record.sof6 === true
    ? (record.applicationGroups ?? []).some(group => namesHull(group.projections))
    : namesHull(record.projections);
}

function normalizeCatalogName(value)
{
  return String(value ?? "").trim().toLowerCase();
}

const OMIT_JSON_VALUE = Symbol("omitJsonValue");

function projectJsonValue(value, stack = new Set())
{
  if (value === undefined || typeof value === "function" || typeof value === "symbol")
  {
    return OMIT_JSON_VALUE;
  }
  if (value === null || typeof value === "string" || typeof value === "boolean")
  {
    return value;
  }
  if (typeof value === "number")
  {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "bigint")
  {
    return String(value);
  }
  if (value instanceof ArrayBuffer)
  {
    return Array.from(new Uint8Array(value));
  }
  if (value instanceof DataView)
  {
    return Array.from(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
  }
  if (ArrayBuffer.isView(value))
  {
    return Array.from(value, item => {
      const projected = projectJsonValue(item, stack);
      return projected === OMIT_JSON_VALUE ? null : projected;
    });
  }
  if (stack.has(value))
  {
    throw new TypeError("SOF catalog JSON projection cannot contain circular values");
  }

  stack.add(value);
  try
  {
    if (value instanceof Map)
    {
      const result = {};
      const entries = [...value.entries()]
        .map(([key, item]) => [String(key), item])
        .sort(([left], [right]) => left.localeCompare(right));
      for (const [key, item] of entries)
      {
        const projected = projectJsonValue(item, stack);
        if (projected !== OMIT_JSON_VALUE) result[key] = projected;
      }
      return result;
    }
    if (value instanceof Set)
    {
      return [...value]
        .map(item => projectJsonValue(item, stack))
        .filter(item => item !== OMIT_JSON_VALUE)
        .sort(compareJsonValues);
    }
    if (Array.isArray(value))
    {
      return value.map(item => {
        const projected = projectJsonValue(item, stack);
        return projected === OMIT_JSON_VALUE ? null : projected;
      });
    }
    if (ClassInfo.getData(value.constructor) !== null)
    {
      return projectJsonValue(
        value.GetValues({ skipGUIDs: true }),
        stack
      );
    }

    const result = {};
    for (const key of Object.keys(value).sort((left, right) => left.localeCompare(right)))
    {
      const projected = projectJsonValue(value[key], stack);
      if (projected !== OMIT_JSON_VALUE) result[key] = projected;
    }
    return result;
  }
  finally
  {
    stack.delete(value);
  }
}

function compareJsonValues(left, right)
{
  return JSON.stringify(left).localeCompare(JSON.stringify(right));
}

function updateNamed(target, name, value, projector)
{
  if (!value) return false;
  target.set(String(name), createRecordEntry(value, projector));
  return true;
}

/**
 * A hull record's build class. A record that stores none has EveSOFDataHull's default, BUILDCLASS_SHIP
 * (EveSOFData.cpp:346); Carbon copies it at EveSOFDataMgr.cpp:677.
 *
 * @param {object} record Authored hull record.
 * @returns {number} An `EveSOFDataHull.BuildClass` value.
 */
function readBuildClass(record)
{
  return Number(record.buildClass ?? 0);
}

function projectHull(value)
{
  return {
    ...value,
    buildClass: readBuildClass(value),
    impactEffectType: Number(value.impactEffectType ?? 0),
    geometryResFilePath: String(value.geometryResFilePath ?? ""),
    boundingSphere: copyArray(value.boundingSphere, [0, 0, 0, 0]),
    shapeEllipsoidCenter: copyArray(value.shapeEllipsoidCenter, [0, 0, 0]),
    shapeEllipsoidRadius: copyArray(value.shapeEllipsoidRadius, [-1, -1, -1]),
    shapeEllipsoid: {
      center: copyArray(value.shapeEllipsoidCenter, [0, 0, 0]),
      radius: copyArray(value.shapeEllipsoidRadius, [-1, -1, -1])
    },
    modelRotationCurvePath: String(value.modelRotationCurvePath ?? ""),
    modelTranslationCurvePath: String(value.modelTranslationCurvePath ?? ""),
    locatorTurrets: (Array.isArray(value.locatorTurrets) ? value.locatorTurrets : []).map(locator => ({
      name: String(locator.name ?? ""),
      transform: copyArray(locator.transform, identityMatrix())
    })),
    audioPosition: copyArray(value.audioPosition, [0, 0, 0]),
    defaultPattern: EveSOFUtils.generatePatternProjectionData(value.defaultPattern ? value.defaultPattern.transformLayer1 : null)
  };
}

function copyArray(value, fallback)
{
  return value && typeof value.length === "number" ? Array.from(value) : fallback.slice();
}

function identityMatrix()
{
  return [
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1
  ];
}


// Native service exposure has no lifecycle interfaces or exposure parent.
