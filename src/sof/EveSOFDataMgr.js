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
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { EveSOFDataFactionColorSet } from "./faction/EveSOFDataFactionColorSet.js";

// CARBON'S DEFAULTS FOR ABSENT COLOUR TYPES. A .black record stores only the
// fields that differ from the class default, so a missing colour type means
// the constructor's value, never 0 (Primary): EveSOFDataAreaMaterial's glow
// is Hull (EveSOFData.cpp:32), EveSOFDataRace's heat glows Booster and
// Reactor (EveSOFData.cpp:356-357). Falling back to 0 gave every hull area
// the faction's Primary colour as its glow - an ordinary colour where an HDR
// glow belongs, about ten times too dark.
const { TYPE_HULL, TYPE_BOOSTER, TYPE_REACTOR } = EveSOFDataFactionColorSet.ColorType;

const LOGO_KEYS = Object.freeze(["Primary", "Secondary", "Tertiary", "Marking_01", "Marking_02"]);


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

  /** @carbon */
  _genericData = createGenericData(null);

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
    if (!indexNamed(data.faction, this._factionData, projectFaction)) return false;
    if (!indexNamed(data.race, this._raceData, projectRace)) return false;
    if (!indexNamed(data.material, this._materialData, projectMaterial)) return false;
    if (!indexNamed(data.pattern, this._patternData, projectPattern)) return false;
    if (!indexNamed(data.layout, this._layoutData, projectLayout)) return false;
    if (!data.generic) return false;
    this._genericData = createGenericData(data.generic);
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
   * Returns the normalized faction projection for an exact key, or null when
   * absent.
   *
   * @adapted the record is prepared on its first request and the result kept
   *   (see `SetData`); Carbon prepared it at load.
   * @param {string} name The faction's name.
   * @returns {object|null} The prepared faction projection, or null when no faction has that name.
   * @carbon
   */
  GetFactionData(name)
  {
    return getProjection(this._factionData.get(String(name)));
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
   * Returns the normalized race projection for an exact key, or null when
   * absent.
   *
   * @adapted the record is prepared on its first request and the result kept
   *   (see `SetData`); Carbon prepared it at load.
   * @param {string} name The race's name.
   * @returns {object|null} The prepared race projection, or null when no race has that name.
   * @carbon
   */
  GetRaceData(name)
  {
    return getProjection(this._raceData.get(String(name)));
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
   * Returns the normalized material projection for an exact key, or null when
   * absent.
   *
   * @adapted the record is prepared on its first request and the result kept
   *   (see `SetData`); Carbon prepared it at load.
   * @param {string} name The material's name.
   * @returns {object|null} The prepared material projection, or null when no material has that name.
   * @carbon
   */
  GetMaterialData(name)
  {
    return getProjection(this._materialData.get(String(name)));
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
   * Returns the normalized pattern projection for an exact key, or null when
   * absent.
   *
   * @adapted the record is prepared on its first request and the result kept
   *   (see `SetData`); Carbon prepared it at load.
   * @param {string} name The pattern's name.
   * @returns {object|null} The prepared pattern projection, or null when no pattern has that name.
   * @carbon
   */
  GetPatternData(name)
  {
    return getProjection(this._patternData.get(String(name)));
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
   * @adapted the record is prepared on its first request and the result kept
   *   (see `SetData`); Carbon prepared it at load.
   * @param {string} name The layout's name.
   * @returns {object|null} The prepared layout projection, or null when no layout has that name.
   * @carbon
   */
  GetLayoutData(name)
  {
    return getProjection(this._layoutData.get(String(name)));
  }

  /**
   * Carbon's GetLayoutData( std::vector<std::string>& names )
   * (EveSOFDataMgr.cpp:335): the named layouts in request order, skipping
   * missing names and keeping duplicates.
   *
   * @implemented
   * @param {string[]} names
   * @returns {object[]}
   * @carbon
   */
  GetLayoutData__Vector(names)
  {
    const result = [];
    for (const name of names)
    {
      const layout = this.GetLayoutData(name);
      if (layout) result.push(layout);
    }
    return result;
  }

  /**
   * Exposes the current normalized generic projection used by DNA and SOF
   * assembly.
   *
   * @implemented
   * @returns {object} The generic projection; an empty one until generic data is installed.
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
    if (!pattern) return null;
    const application = getMapValue(getPatternApplications(pattern), hullName);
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
    return updateNamed(this._factionData, name, value, projectFaction);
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
    return updateNamed(this._raceData, name, value, projectRace);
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
    return updateNamed(this._materialData, name, value, projectMaterial);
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
    return updateNamed(this._patternData, name, value, projectPattern);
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
    return updateNamed(this._layoutData, name, value, projectLayout);
  }

  /**
   * Rejects a missing value, otherwise replaces the manager's normalized generic
   * projection.
   *
   * @implemented
   * @param {object} value The generic record.
   * @returns {boolean} True when installed; false when `value` is missing.
   */
  UpdateGeneric(value)
  {
    if (!value) return false;
    this._genericData = createGenericData(value);
    this._hasGenericData = true;
    return true;
  }

  /**
   * Empties every named projection table and restores an empty normalized
   * generic record.
   */
  _clear()
  {
    this._hullData.clear();
    this._factionData.clear();
    this._raceData.clear();
    this._materialData.clear();
    this._patternData.clear();
    this._layoutData.clear();
    this._genericData = createGenericData(null);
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
    if (normalizeCatalogName(key) === requested) return getProjection(entry);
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
 * Whether a stored pattern record has an application for a hull, from the same lists `projectPattern` reads:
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
  const opaqueAreas = projectAreas(value.opaqueAreas);
  const meshIndexToOpaqueAreaLookup = new Map();
  opaqueAreas.forEach((area, index) => meshIndexToOpaqueAreaLookup.set(area.index, index));
  const locatorSets = new Map();
  const locatorState = { uniqueID: 0 };
  for (const locatorSet of Array.isArray(value.locatorSets) ? value.locatorSets : [])
  {
    projectLocatorSet(locatorSet, locatorSets, locatorState);
  }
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
    opaqueAreas,
    decalAreas: projectAreas(value.decalAreas),
    transparentAreas: projectAreas(value.transparentAreas),
    additiveAreas: projectAreas(value.additiveAreas),
    distortionAreas: projectAreas(value.distortionAreas),
    hullDecalSets: projectHullDecalSets(value.decalSets),
    hullLightSets: projectHullLightSets(value.lightSets),
    spriteSets: projectHullSpriteSets(value.spriteSets),
    spotlightSets: projectHullSpotlightSets(value.spotlightSets),
    planeSets: projectHullPlaneSets(value.planeSets),
    spriteLineSets: projectHullSpriteLineSets(value.spriteLineSets),
    hazeSets: projectHullHazeSets(value.hazeSets),
    banners: projectHullBanners(value.banners),
    bannerSets: projectHullBannerSets(value.bannerSets),
    children: projectHullChildren(value.children),
    childSets: projectHullChildSets(value.childSets),
    instancedMeshes: projectHullInstancedMeshes(value.instancedMeshes),
    animations: projectHullAnimations(value.animations),
    soundEmitters: projectHullSoundEmitters(value.soundEmitters),
    controllers: projectHullControllers(value.controllers),
    boosters: projectHullBooster(value.booster),
    modelRotationCurvePath: String(value.modelRotationCurvePath ?? ""),
    modelTranslationCurvePath: String(value.modelTranslationCurvePath ?? ""),
    locatorTurrets: (Array.isArray(value.locatorTurrets) ? value.locatorTurrets : []).map(locator => ({
      name: String(locator.name ?? ""),
      transform: copyArray(locator.transform, identityMatrix())
    })),
    locatorSets,
    meshIndexToOpaqueAreaLookup,
    audioPosition: copyArray(value.audioPosition, [0, 0, 0]),
    defaultPattern: projectPatternProjection(value.defaultPattern ? value.defaultPattern.transformLayer1 : null)
  };
}

function projectHullChildren(values)
{
  return (Array.isArray(values) ? values : []).filter(Boolean).map(value => ({
    redFilePath: String(value.redFilePath ?? ""),
    lowestLodVisible: Number(value.lowestLodVisible ?? 0),
    translation: copyArray(value.translation, [0, 0, 0]),
    rotation: copyArray(value.rotation, [0, 0, 0, 1]),
    scaling: copyArray(value.scaling, [1, 1, 1]),
    id: Number(value.id ?? -1),
    groupIndex: Number(value.groupIndex ?? -1),
    buildFilter: Number(value.buildFilter ?? 0xffffffff) >>> 0
  }));
}

function projectHullChildSets(values)
{
  return (Array.isArray(values) ? values : []).filter(Boolean).map(value => ({
    visibilityGroup: ccpHashFnv1(String(value.visibilityGroup ?? "primary")),
    // Carbon hashes the group and keeps no name; the catalog retains it so
    // callers can report which groups a hull offers (never emitted in a document).
    visibilityGroupName: String(value.visibilityGroup ?? "primary"),
    items: (Array.isArray(value.items) ? value.items : []).filter(Boolean).map(item => ({
      redFilePath: String(item.redFilePath ?? ""),
      lowestLodVisible: Number(item.lowestLodVisible ?? 0),
      translation: copyArray(item.translation, [0, 0, 0]),
      rotation: copyArray(item.rotation, [0, 0, 0, 1]),
      scaling: copyArray(item.scaling, [1, 1, 1]),
      buildFilter: Number(item.buildFilter ?? 0xffffffff) >>> 0
    }))
  }));
}

function projectHullAnimations(values)
{
  return (Array.isArray(values) ? values : []).filter(Boolean).map(value => ({
    name: String(value.name ?? ""),
    startRotationValue: copyArray(value.startRotationValue, [0, 0, 0, 1]),
    endRotationValue: copyArray(value.endRotationValue, [0, 0, 0, 1]),
    startRotationTime: Number(value.startRotationTime ?? -1),
    endRotationTime: Number(value.endRotationTime ?? -1),
    startTranslationValue: copyArray(value.startTranslationValue, [0, 0, 0]),
    endTranslationValue: copyArray(value.endTranslationValue, [0, 0, 0]),
    startTranslationTime: Number(value.startTranslationTime ?? -1),
    endTranslationTime: Number(value.endTranslationTime ?? -1),
    id: Number(value.id ?? -1),
    startRate: Number(value.startRate ?? -1),
    endRate: Number(value.endRate ?? -1)
  }));
}

function projectHullSoundEmitters(values)
{
  return (Array.isArray(values) ? values : []).filter(Boolean).map(value => ({
    name: String(value.name ?? ""),
    prefix: String(value.prefix ?? ""),
    position: copyArray(value.position, [0, 0, 0]),
    rotation: copyArray(value.rotation, [0, 0, 0, 1]),
    attenuationScalingFactor: Number(value.attenuationScalingFactor ?? 1)
  }));
}

function projectHullControllers(values)
{
  // Carbon: EveSOFDataMgr.cpp:1191-1197; the group hashed with CcpHashFNV1, "primary" by default (EveSOFData.cpp:9, :300-302).
  return (Array.isArray(values) ? values : []).filter(Boolean).map(value => ({
    path: String(value.path ?? ""),
    buildFilter: Number(value.buildFilter ?? 0xffffffff) >>> 0,
    visibilityGroup: ccpHashFnv1(String(value.visibilityGroup ?? "primary"))
  }));
}

function projectHullBooster(value)
{
  if (!value) value = {};
  return {
    alwaysOn: value.alwaysOn === true,
    hasTrails: value.hasTrails !== false,
    // Per-hull booster overrides (Carbon EveSOFDataHullBooster,
    // EveSOFData.h:1088-1092; read at EveSOFDataMgr.cpp:695-709): empty
    // strings mean the EveChildBoosterSet defaults apply.
    driveName: String(value.driveName ?? ""),
    effectPath: String(value.effectPath ?? ""),
    parameters: projectParameterMap(value.parameters),
    textures: projectTextureMap(value.textures),
    items: (Array.isArray(value.items) ? value.items : []).filter(Boolean).map(item => ({
      transform: copyArray(item.transform, identityMatrix()),
      functionality: copyArray(item.functionality, [0, 1, 1, 1]),
      hasTrail: item.hasTrail !== false,
      atlasIndex0: Number(item.atlasIndex0 ?? 0) >>> 0,
      atlasIndex1: Number(item.atlasIndex1 ?? 0) >>> 0,
      lightScale: Number(item.lightScale ?? 1)
    }))
  };
}

function projectHullInstancedMeshes(values)
{
  return (Array.isArray(values) ? values : []).filter(Boolean).map(value => {
    const bounds = createEmptyBounds();
    const instances = (Array.isArray(value.instances) ? value.instances : []).filter(Boolean).map(item => {
      const scaling = copyArray(item.scaling, [1, 1, 1]);
      const matrix = mat4.fromRotationTranslationScale(
        mat4.create(),
        copyArray(item.rotation, [0, 0, 0, 1]),
        copyArray(item.translation, [0, 0, 0]),
        scaling
      );
      includeTransformedScalingBounds(bounds, matrix, scaling);
      const transform0 = [matrix[0], matrix[4], matrix[8], matrix[12]];
      const transform1 = [matrix[1], matrix[5], matrix[9], matrix[13]];
      const transform2 = [matrix[2], matrix[6], matrix[10], matrix[14]];
      return {
        transform0,
        transform1,
        transform2,
        lastTransform0: transform0.slice(),
        lastTransform1: transform1.slice(),
        lastTransform2: transform2.slice(),
        boneIndex: Number(item.boneIndex ?? 0) | 0
      };
    });
    const textures = new Map();
    for (const texture of Array.isArray(value.textures) ? value.textures : [])
    {
      if (!texture) continue;
      textures.set(String(texture.name ?? ""), {
        resFilePath: String(texture.resFilePath ?? "")
      });
    }
    return {
      name: String(value.name ?? ""),
      lowestLodVisible: Number(value.lowestLodVisible ?? 0),
      displayModifier: Number(value.displayModifier ?? 5),
      geometryResPath: String(value.geometryResPath ?? ""),
      shader: String(value.shader ?? ""),
      textures: new Map([...textures.entries()].sort(([left], [right]) => left.localeCompare(right))),
      instances,
      bounds: finalizeBounds(bounds)
    };
  });
}

function createEmptyBounds()
{
  return {
    min: [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY],
    max: [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY],
    populated: false
  };
}

/** Mirrors Carbon's authored AABB[-scaling,+scaling] transform projection. */
function includeTransformedScalingBounds(bounds, matrix, scaling)
{
  const extent = scaling.map(Math.abs);
  for (const x of [-extent[0], extent[0]])
  {
    for (const y of [-extent[1], extent[1]])
    {
      for (const z of [-extent[2], extent[2]])
      {
        const point = vec3.transformMat4(vec3.create(), [x, y, z], matrix);
        for (let axis = 0; axis < 3; axis++)
        {
          bounds.min[axis] = Math.min(bounds.min[axis], point[axis]);
          bounds.max[axis] = Math.max(bounds.max[axis], point[axis]);
        }
        bounds.populated = true;
      }
    }
  }
}

function finalizeBounds(bounds)
{
  return bounds.populated
    ? { min: bounds.min, max: bounds.max }
    : { min: [0, 0, 0], max: [0, 0, 0] };
}

function projectHullBanners(values)
{
  const groups = new Map();
  let reference = 0;
  for (const value of Array.isArray(values) ? values : [])
  {
    if (!value) continue;
    const usage = Number(value.usage ?? 3);
    if (!groups.has(usage)) groups.set(usage, { usage, items: [] });
    const light = value.lightOverride ?? {};
    groups.get(usage).items.push({
      item: projectBannerItem(value, reference++),
      visibilityGroup: ccpHashFnv1(String(value.visibilityGroup ?? "primary")),
      visibilityGroupName: String(value.visibilityGroup ?? "primary"),
      bannerLight: {
        radiusMultiplier: Number(light.radiusMultiplier ?? 1),
        brightness: Number(light.brightness ?? 1),
        innerRadiusMultiplier: Number(light.innerRadiusMultiplier ?? 0.3),
        noiseAmplitude: Number(light.noiseAmplitude ?? 0),
        noiseFrequency: Number(light.noiseFrequency ?? 1),
        noiseOctaves: Number(light.noiceOctaves ?? light.noiseOctaves ?? 1),
        saturation: Number(light.saturation ?? 1)
      }
    });
  }
  return [...groups.values()];
}

function projectHullBannerSets(values)
{
  const result = [];
  let reference = 0;
  for (const value of Array.isArray(values) ? values : [])
  {
    if (!value) continue;
    const groups = new Map();
    for (const banner of Array.isArray(value.banners) ? value.banners : [])
    {
      if (!banner) continue;
      const usage = Number(banner.usage ?? 3);
      if (!groups.has(usage)) groups.set(usage, []);
      groups.get(usage).push({
        item: projectBannerItem(banner, reference++),
        light: projectPointLightAttachment(banner.light)
      });
    }
    result.push({
      visibilityGroup: ccpHashFnv1(String(value.visibilityGroup ?? "primary")),
      visibilityGroupName: String(value.visibilityGroup ?? "primary"),
      bannerTypes: new Map([...groups.entries()].sort(([left], [right]) => left - right))
    });
  }
  return result;
}

function projectBannerItem(value, reference)
{
  return {
    position: copyArray(value.position, [0, 0, 0]),
    scaling: copyArray(value.scaling, [1, 1, 1]),
    rotation: copyArray(value.rotation, [0, 0, 0, 1]),
    angleX: Number(value.angleX ?? 0),
    angleY: Number(value.angleY ?? 0),
    bone: Number(value.boneIndex ?? -1),
    reference
  };
}

function projectHullHazeSets(values)
{
  return (Array.isArray(values) ? values : []).filter(Boolean).map(value => ({
    hazeType: Number(value.hazeType ?? 0),
    skinned: value.skinned === true,
    visibilityGroup: ccpHashFnv1(String(value.visibilityGroup ?? "primary")),
    visibilityGroupName: String(value.visibilityGroup ?? "primary"),
    items: (Array.isArray(value.items) ? value.items : []).filter(Boolean).map(item => ({
      colorType: Number(item.colorType ?? 0),
      boneIndex: Number(item.boneIndex ?? -1),
      position: copyArray(item.position, [0, 0, 0]),
      scaling: copyArray(item.scaling, [1, 1, 1]),
      rotation: copyArray(item.rotation, [0, 0, 0, 1]),
      hazeBrightness: Number(item.hazeBrightness ?? 1),
      hazeFalloff: Number(item.hazeFalloff ?? 6),
      sourceBrightness: Number(item.sourceBrightness ?? 2),
      sourceSize: Number(item.sourceSize ?? 0.2),
      boosterGainInfluence: item.boosterGainInfluence === true,
      saturation: Number(item.saturation ?? 1),
      lights: (Array.isArray(item.lights) ? item.lights : []).filter(Boolean).map(projectPointLightAttachment)
    }))
  }));
}

function projectHullSpriteLineSets(values)
{
  return (Array.isArray(values) ? values : []).filter(Boolean).map(value => ({
    skinned: value.skinned === true,
    visibilityGroup: ccpHashFnv1(String(value.visibilityGroup ?? "primary")),
    visibilityGroupName: String(value.visibilityGroup ?? "primary"),
    items: (Array.isArray(value.items) ? value.items : []).filter(Boolean).map(item => ({
      blinkPhaseShift: Number(item.blinkPhaseShift ?? 0),
      blinkPhase: Number(item.blinkPhase ?? 0),
      blinkRate: Number(item.blinkRate ?? 0.1),
      boneIndex: Number(item.boneIndex ?? 0),
      falloff: Number(item.falloff ?? 0),
      maxScale: Number(item.maxScale ?? 10),
      minScale: Number(item.minScale ?? 1),
      position: copyArray(item.position, [0, 0, 0]),
      scaling: copyArray(item.scaling, [1, 1, 1]),
      rotation: copyArray(item.rotation, [0, 0, 0, 1]),
      spacing: Number(item.spacing ?? 1),
      isCircle: item.isCircle === true,
      intensity: Number(item.intensity ?? 1),
      saturation: Number(item.saturation ?? 1),
      colorType: Number(item.colorType ?? 0),
      light: projectPointLightAttachment(item.light)
    }))
  }));
}

function projectHullPlaneSets(values)
{
  return (Array.isArray(values) ? values : []).filter(Boolean).map(value => ({
    layer1MapResPath: String(value.layer1MapResPath ?? ""),
    layer2MapResPath: String(value.layer2MapResPath ?? ""),
    maskMapResPath: String(value.maskMapResPath ?? ""),
    visibilityGroup: ccpHashFnv1(String(value.visibilityGroup ?? "primary")),
    visibilityGroupName: String(value.visibilityGroup ?? "primary"),
    atlasSize: Number(value.atlasSize ?? 1) >>> 0,
    atlasAspectRatio: copyArray(value.atlasAspectRatio, [1, 1]),
    skinned: value.skinned === true,
    usage: Number(value.usage ?? 0),
    items: (Array.isArray(value.items) ? value.items : []).filter(Boolean).map(item => ({
      boneIndex: Number(item.boneIndex ?? -1),
      layer1Scroll: copyArray(item.layer1Scroll, [0, 0, 0, 0]),
      layer1Transform: copyArray(item.layer1Transform, [0, 0, 0, 0]),
      layer2Scroll: copyArray(item.layer2Scroll, [0, 0, 0, 0]),
      layer2Transform: copyArray(item.layer2Transform, [0, 0, 0, 0]),
      position: copyArray(item.position, [0, 0, 0]),
      rotation: copyArray(item.rotation, [0, 0, 0, 1]),
      scaling: copyArray(item.scaling, [1, 1, 1]),
      color: copyArray(item.color, [1, 1, 1, 1]),
      colorType: Number(item.colorType ?? 0),
      intensity: Number(item.intensity ?? 1),
      groupIndex: Number(item.groupIndex ?? -1),
      maskMapAtlasIndex: Number(item.maskMapAtlasIndex ?? 0),
      rate: Number(item.blinkRate ?? 1),
      phase: Number(item.blinkPhase ?? 0),
      dutyCycle: Number(item.dutyCycle ?? 1),
      blinkMode: Number(item.blinkMode ?? 0),
      saturation: Number(item.saturation ?? 1),
      lights: (Array.isArray(item.lights) ? item.lights : []).filter(Boolean).map(projectPointLightAttachment)
    }))
  }));
}

function projectHullSpotlightSets(values)
{
  return (Array.isArray(values) ? values : []).filter(Boolean).map(value => ({
    skinned: value.skinned === true,
    zOffset: Number(value.zOffset ?? 0),
    visibilityGroup: ccpHashFnv1(String(value.visibilityGroup ?? "primary")),
    visibilityGroupName: String(value.visibilityGroup ?? "primary"),
    coneTextureResPath: String(value.coneTextureResPath ?? ""),
    glowTextureResPath: String(value.glowTextureResPath ?? ""),
    items: (Array.isArray(value.items) ? value.items : []).filter(Boolean).map(item => ({
      boneIndex: Number(item.boneIndex ?? 0),
      boosterGainInfluence: item.boosterGainInfluence === true,
      colorType: Number(item.colorType ?? 12),
      spriteScale: copyArray(item.spriteScale, [1, 1, 1]),
      transform: copyArray(item.transform, identityMatrix()),
      groupIndex: Number(item.groupIndex ?? -1),
      coneIntensity: Number(item.coneIntensity ?? 0),
      flareIntensity: Number(item.flareIntensity ?? 0),
      spriteIntensity: Number(item.spriteIntensity ?? 0),
      saturation: Number(item.saturation ?? 1),
      light: projectSpotLightAttachment(item.light)
    }))
  }));
}

function projectSpotLightAttachment(value)
{
  if (!value) return null;
  return {
    translation: copyArray(value.translation, [0, 0, 0]),
    saturation: Number(value.saturation ?? 1),
    intensity: Number(value.intensity ?? 1),
    innerAngleMultiplier: Number(value.innerAngleMultiplier ?? 0.5),
    outerAngleMultiplier: Number(value.outerAngleMultiplier ?? 1),
    innerScaleMultiplier: Number(value.innerScaleMultiplier ?? 1),
    outerScaleMultiplier: Number(value.outerScaleMultiplier ?? 1),
    noiseAmplitude: Number(value.noiseAmplitude ?? 0),
    noiseFrequency: Number(value.noiseFrequency ?? 1),
    noiseOctaves: Number(value.noiseOctaves ?? 1),
    lightProfilePath: String(value.lightProfilePath ?? "")
  };
}

function projectHullSpriteSets(values)
{
  return (Array.isArray(values) ? values : []).filter(Boolean).map(value => ({
    skinned: value.skinned === true,
    visibilityGroup: ccpHashFnv1(String(value.visibilityGroup ?? "primary")),
    visibilityGroupName: String(value.visibilityGroup ?? "primary"),
    items: (Array.isArray(value.items) ? value.items : []).filter(Boolean).map(item => ({
      position: copyArray(item.position, [0, 0, 0]),
      blinkRate: Number(item.blinkRate ?? 0.1),
      blinkPhase: Number(item.blinkPhase ?? 0),
      minScale: Number(item.minScale ?? 1),
      maxScale: Number(item.maxScale ?? 10),
      falloff: Number(item.falloff ?? 0),
      intensity: Number(item.intensity ?? 1),
      saturation: Number(item.saturation ?? 1),
      boneIndex: Number(item.boneIndex ?? 0),
      colorType: Number(item.colorType ?? 0),
      light: projectPointLightAttachment(item.light)
    }))
  }));
}

function projectPointLightAttachment(value)
{
  if (!value) return null;
  return {
    translation: copyArray(value.translation, [0, 0, 0]),
    rotation: copyArray(value.rotation, [0, 0, 0, 1]),
    saturation: Number(value.saturation ?? 1),
    intensity: Number(value.intensity ?? 1),
    innerScaleMultiplier: Number(value.innerScaleMultiplier ?? 1),
    outerScaleMultiplier: Number(value.outerScaleMultiplier ?? 2),
    noiseAmplitude: Number(value.noiseAmplitude ?? 0),
    noiseFrequency: Number(value.noiseFrequency ?? 1),
    noiseOctaves: Number(value.noiseOctaves ?? 1),
    lightProfilePath: String(value.lightProfilePath ?? "")
  };
}

function projectHullLightSets(values)
{
  return (Array.isArray(values) ? values : []).filter(Boolean).map(value => ({
    visibilityGroup: ccpHashFnv1(String(value.visibilityGroup ?? "primary")),
    visibilityGroupName: String(value.visibilityGroup ?? "primary"),
    items: (Array.isArray(value.items) ? value.items : []).filter(Boolean).map(projectHullLightSetItem)
  }));
}

function projectHullLightSetItem(value)
{
  return {
    type: getHullLightType(value),
    position: copyArray(value.position, [0, 0, 0]),
    rotation: copyArray(value.rotation, [0, 0, 0, 1]),
    radius: Number(value.radius ?? 0),
    innerRadius: Number(value.innerRadius ?? 0),
    brightness: Number(value.brightness ?? 0),
    noiseAmplitude: Number(value.noiseAmplitude ?? 0),
    noiseFrequency: Number(value.noiseFrequency ?? 1),
    noiseOctaves: Number(value.noiseOctaves ?? 1),
    lightColor: Number(value.lightColor ?? 0),
    texturePath: String(value.texturePath ?? ""),
    innerAngle: Number(value.innerAngle ?? 0),
    outerAngle: Number(value.outerAngle ?? 0),
    boneIndex: Number(value.boneIndex ?? -1),
    flags: Number(value.flags ?? 1)
  };
}

/**
 * Projects Carbon's constructor-set m_data.type (EveSOFData.cpp:988-1020).
 * Adapted: plain decoded values carry _type instead of running the native
 * constructor. Preserve existing numeric projections and registered identities.
 */
function getHullLightType(value)
{
  if (Number.isInteger(value.type)) return Number(value.type);
  const className = getStableClassName(value) || String(value._type ?? "");
  if (className.endsWith("TexturedPointLight")) return 1;
  if (className.endsWith("SpotLight")) return 2;
  return 0;
}

function getStableClassName(value)
{
  const info = ClassInfo.getData(value.constructor);
  return info !== null ? info.classId : String(value._sourceClassName ?? "");
}

function projectLocatorSet(value, target, state)
{
  if (!value) return;
  if (Array.isArray(value.locators))
  {
    const name = String(value.name ?? "");
    for (const locator of value.locators)
    {
      if (!target.has(name)) target.set(name, []);
      const locators = target.get(name);
      locators.push({
        position: copyArray(locator.position, [0, 0, 0]),
        rotation: copyArray(locator.rotation, [0, 0, 0, 1]),
        scaling: copyArray(locator.scaling, [1, 1, 1]),
        boneIndex: Number(locator.boneIndex ?? -1),
        uniqueID: state.uniqueID++
      });
    }
    return;
  }
  for (const child of Array.isArray(value.locatorSets) ? value.locatorSets : [])
  {
    projectLocatorSet(child, target, state);
  }
}

function projectHullDecalSets(values)
{
  return (Array.isArray(values) ? values : []).filter(Boolean).map(value => ({
    visibilityGroup: ccpHashFnv1(String(value.visibilityGroup ?? "primary")),
    visibilityGroupName: String(value.visibilityGroup ?? "primary"),
    items: (Array.isArray(value.items) ? value.items : []).filter(Boolean).map(projectHullDecalSetItem)
  }));
}

function projectHullDecalSetItem(value)
{
  return {
    usage: Number(value.usage ?? 0),
    position: copyArray(value.position, [0, 0, 0]),
    rotation: copyArray(value.rotation, [0, 0, 0, 1]),
    scaling: copyArray(value.scaling, [1, 1, 1]),
    boneIndex: Number(value.boneIndex ?? -1),
    meshIndex: Number(value.meshIndex ?? -1),
    glowColorType: Number(value.glowColorType ?? 0),
    logoType: Number(value.logoType ?? 0),
    textures: projectTextureMap(value.textures),
    parameters: projectParameterMap(value.parameters),
    indexBuffers: projectDecalIndexBuffers(value.indexBuffers),
    multiHullIndexBuffers: (Array.isArray(value.multiHullIndexBuffers) ? value.multiHullIndexBuffers : [])
      .filter(Boolean)
      .map(item => ({
        combinedGeometryResPath: String(item.combinedGeometryResPath ?? ""),
        indexBuffers: projectDecalIndexBuffers(item.indexBuffers)
      }))
  };
}

function projectDecalIndexBuffers(values)
{
  return (Array.isArray(values) ? values : []).filter(Boolean).map(value => {
    return Array.from(value.indexBuffer ?? [], index => Number(index) >>> 0);
  });
}

function projectFaction(value)
{
  const logos = LOGO_KEYS.map((key, type) =>
  {
    const logo = selectNamedSlot(value.logoSet, key, "logos", type);
    return { textures: projectTextureMap(logo ? logo.textures : null) };
  });
  const visibilityGroups = (value.visibilityGroupSet && Array.isArray(value.visibilityGroupSet.visibilityGroups)
    ? value.visibilityGroupSet.visibilityGroups
    : []).map(item => String(item.str ?? ""));
  const visibilityData = new Set(visibilityGroups.map(name => ccpHashFnv1(name)));
  const spotlightSetsColors = new Map();
  for (const set of Array.isArray(value.spotlightSets) ? value.spotlightSets : [])
  {
    if (!set) continue;
    spotlightSetsColors.set(Number(set.groupIndex ?? -1), {
      coneColor: copyArray(set.coneColor, [0, 0, 0, 0]),
      flareColor: copyArray(set.flareColor, [0, 0, 0, 0]),
      spriteColor: copyArray(set.spriteColor, [0, 0, 0, 0])
    });
  }
  const planeSetsColors = new Map();
  for (const set of Array.isArray(value.planeSets) ? value.planeSets : [])
  {
    if (!set) continue;
    planeSetsColors.set(Number(set.groupIndex ?? -1), {
      color: copyArray(set.color, [0, 0, 0, 0])
    });
  }
  const factionChildren = new Map();
  for (const child of Array.isArray(value.children) ? value.children : [])
  {
    if (!child) continue;
    factionChildren.set(Number(child.groupIndex ?? -1), {
      groupIndex: Number(child.groupIndex ?? -1),
      name: String(child.name ?? ""),
      isVisible: child.isVisible === true
    });
  }
  return {
    ...value,
    colorData: {
      colors: value.colorSet
        ? FACTION_COLOR_KEYS.map((key, index) =>
        {
          const color = selectNamedSlot(value.colorSet, key, "colors", index);
          return isVector4(color) ? copyVector(color) : factionColorDefault(index);
        })
        : FACTION_COLOR_KEYS.map(() => [0, 0, 0, 0])
    },
    areaMaterials: projectAreaMaterials(value.areaTypes),
    visibilityGroups,
    logoSetData: { logos },
    visibilityData,
    spotlightSetsColors,
    planeSetsColors,
    factionChildren,
    materialUsageList: [
      value.materialUsageMtl1 ?? 0,
      value.materialUsageMtl2 ?? 1,
      value.materialUsageMtl3 ?? 2,
      value.materialUsageMtl4 ?? 3
    ],
    defaultPatternInfo: projectPatternLayer(value.defaultPattern, null),
    defaultPatternLayer1MaterialName: String(value.defaultPatternLayer1MaterialName ?? ""),
    defaultPatternLayer2MaterialName: String(value.defaultPatternLayer2MaterialName ?? ""),
    defaultPatternName: String(value.defaultPatternName ?? "")
  };
}

function projectRace(value)
{
  const areaMaterials = createAreaMaterialData();
  areaMaterials.glowColor.set("0:GeneralHeatGlowColor", Number(value.hullPrimaryHeatColorType ?? TYPE_BOOSTER));
  areaMaterials.glowColor.set("3:GeneralHeatGlowColor", Number(value.hullReactorHeatColorType ?? TYPE_REACTOR));
  return {
    ...value,
    areaMaterials,
    boosters: projectRaceBooster(value.booster),
    damage: projectRaceDamage(value.damage)
  };
}

function projectRaceBooster(value)
{
  // Bug (EveSOFDataMgr.cpp:1414, :1432; Carbon known defect CE-386): a race with no booster leaves RaceBoosterData's
  // scalar members uninitialized, and SetupBoosters reads them (EveSOF.cpp:2966). Here they take these defaults.
  if (!value) value = {};
  return {
    scale: copyArray(value.scale, [1, 1, 1, 1]),
    glowScale: Number(value.glowScale ?? 1),
    glowColor: copyArray(value.glowColor, [0, 0, 0, 0]),
    warpGlowColor: copyArray(value.warpGlowColor, [0, 0, 0, 0]),
    symHaloScale: Number(value.symHaloScale ?? 1),
    haloScaleX: Number(value.haloScaleX ?? 1),
    haloScaleY: Number(value.haloScaleY ?? 1),
    haloColor: copyArray(value.haloColor, [0, 0, 0, 0]),
    warpHaloColor: copyArray(value.warpHaloColor ?? value.warpHalpColor, [0, 0, 0, 0]),
    trailColor: copyArray(value.trailColor, [0, 0, 0, 0]),
    trailSize: copyArray(value.trailSize, [0, 0, 0, 0]),
    shape0: projectRaceBoosterShape(value.shape0),
    shape1: projectRaceBoosterShape(value.shape1),
    warpShape0: projectRaceBoosterShape(value.warpShape0),
    warpShape1: projectRaceBoosterShape(value.warpShape1),
    shapeAtlasResPath: String(value.shapeAtlasResPath ?? ""),
    gradient0ResPath: String(value.gradient0ResPath ?? ""),
    gradient1ResPath: String(value.gradient1ResPath ?? ""),
    shapeAtlasHeight: Number(value.shapeAtlasHeight ?? 0) >>> 0,
    shapeAtlasCount: Number(value.shapeAtlasCount ?? 0) >>> 0,
    lightOffset: Number(value.lightOffset ?? 0),
    lightRadius: Number(value.lightRadius ?? 0),
    lightWarpRadius: Number(value.lightWarpRadius ?? 0),
    lightFlickerAmplitude: Number(value.lightFlickerAmplitude ?? 0),
    lightFlickerFrequency: Number(value.lightFlickerFrequency ?? 0),
    lightColor: copyArray(value.lightColor, [0, 0, 0, 0]),
    lightWarpColor: copyArray(value.lightWarpColor, [0, 0, 0, 0])
  };
}

function projectRaceBoosterShape(value)
{
  if (!value) value = {};
  return {
    noiseFunction: Number(value.noiseFunction ?? 0),
    noiseSpeed: Number(value.noiseSpeed ?? 0),
    noiseAmplitureStart: copyArray(value.noiseAmplitureStart, [0, 0, 0, 0]),
    noiseAmplitureEnd: copyArray(value.noiseAmplitureEnd, [0, 0, 0, 0]),
    noiseFrequency: copyArray(value.noiseFrequency, [0, 0, 0, 0]),
    color: copyArray(value.color, [0, 0, 0, 0])
  };
}

function projectRaceDamage(value)
{
  if (!value) value = {};
  return {
    armorDamageParameters: projectParameterMap(value.armorImpactParameters),
    armorDamageTextures: projectTextureMap(value.armorImpactTextures),
    shieldDamageParameters: projectParameterMap(value.shieldImpactParameters),
    shieldDamageTextures: projectTextureMap(value.shieldImpactTextures)
  };
}

function projectParameterMap(values)
{
  const result = new Map();
  for (const value of Array.isArray(values) ? values : [])
  {
    if (value) result.set(String(value.name ?? ""), flattenParameterValue(value));
  }
  return new Map([...result].sort(([a], [b]) => a.localeCompare(b)));
}

function projectTextureMap(values)
{
  const result = new Map();
  for (const value of Array.isArray(values) ? values : [])
  {
    if (value) result.set(String(value.name ?? ""), { resFilePath: String(value.resFilePath ?? "") });
  }
  return new Map([...result].sort(([a], [b]) => a.localeCompare(b)));
}

function projectMaterial(value)
{
  const parameters = new Map();
  for (const parameter of Array.isArray(value.parameters) ? value.parameters : [])
  {
    // Carbon copies the Vector4 by value into the map through the virtual
    // GetValue (EveSOFDataMgr.cpp:1845-1855); do not alias the authored array.
    if (parameter) parameters.set(String(parameter.name), flattenParameterValue(parameter));
  }
  return { ...value, parameters };
}

function projectPattern(value)
{
  const oldApplicationData = new Map();
  const applicationData = new Map();
  // Carbon copies the layer struct BY VALUE into every application pair
  // (EveSOFDataMgr.cpp:1538-1570 push_back(make_pair(pld, ppd))), so each
  // hull application owns an independent layer record.
  for (const hull of Array.isArray(value.projections) ? value.projections : [])
  {
    oldApplicationData.set(String(hull.name ?? ""), {
      layerAndProjection: [
        { layer: projectPatternLayer(value.layer1, null), projection: projectPatternProjection(hull.transformLayer1) },
        { layer: projectPatternLayer(value.layer2, null), projection: projectPatternProjection(hull.transformLayer2) }
      ]
    });
  }
  for (const group of Array.isArray(value.applicationGroups) ? value.applicationGroups : [])
  {
    for (const hull of Array.isArray(group.projections) ? group.projections : [])
    {
      const layerAndProjection = [];
      if (value.layer1 && group.layer1Properties && hull.transformLayer1)
      {
        layerAndProjection.push({
          layer: projectPatternLayer(value.layer1, group.layer1Properties),
          projection: projectPatternProjection(hull.transformLayer1)
        });
      }
      if (value.layer2 && group.layer2Properties && hull.transformLayer2)
      {
        layerAndProjection.push({
          layer: projectPatternLayer(value.layer2, group.layer2Properties),
          projection: projectPatternProjection(hull.transformLayer2)
        });
      }
      applicationData.set(String(hull.name ?? ""), { layerAndProjection });
    }
  }
  return { ...value, oldApplicationData, applicationData };
}

function projectPatternLayer(layer, properties)
{
  const applicableAreas = new Map(Array.from({ length: 11 }, (_, index) => [index, true]));
  if (properties)
  {
    const keys = ["Primary", "Glass", "Sails", "Reactor", "Darkhull", null, "Rock", "Monument", "Ornament", "SimplePrimary", null];
    keys.forEach((key, index) => {
      applicableAreas.set(index, key ? properties[key] !== false : true);
    });
  }
  if (!layer)
  {
    return {
      textureName: "",
      textureResFilePath: "",
      projectionAddressModeU: 1,
      projectionAddressModeV: 1,
      materialSourceID: 0,
      materialTargets: [0, 0, 0, 0],
      applicableAreas
    };
  }
  const source = properties ?? layer;
  return {
    textureName: String(layer.textureName ?? ""),
    textureResFilePath: String(layer.textureResFilePath ?? ""),
    projectionAddressModeU: projectAddressMode(source.projectionTypeU),
    projectionAddressModeV: projectAddressMode(source.projectionTypeV),
    materialSourceID: Number(layer.materialSource ?? 0),
    materialTargets: [source.isTargetMtl1, source.isTargetMtl2, source.isTargetMtl3, source.isTargetMtl4]
      .map(value => value === false ? 0 : 1),
    applicableAreas
  };
}

function projectPatternProjection(value)
{
  return value ? {
    enabled: true,
    position: copyArray(value.position, [0, 0, 0]),
    scaling: copyArray(value.scaling, [1, 1, 1]),
    rotation: copyArray(value.rotation, [0, 0, 0, 1]),
    isMirrored: value.isMirrored === true
  } : {
    enabled: false,
    position: [0, 0, 0],
    scaling: [1, 1, 1],
    rotation: [0, 0, 0, 1],
    isMirrored: false
  };
}

function projectAddressMode(value)
{
  if (Number(value) === 1) return 3;
  if (Number(value) === 2) return 4;
  return 1;
}

function projectLayout(value)
{
  return {
    name: String(value.name ?? ""),
    seed: Number(value.seed ?? 1337) >>> 0,
    scrambleSeed: value.randomizeSeedOnLoad === true,
    placements: projectExtensionPlacements(value.placements),
    depletionCounters: projectDepletionCounters(value.depletionCounters)
  };
}

function projectExtensionPlacements(values)
{
  return (Array.isArray(values) ? values : [])
    .filter(Boolean)
    .map(projectExtensionPlacement);
}

function projectExtensionPlacement(value)
{
  if (isExtensionPlacementGroup(value))
  {
    return {
      name: String(value.name ?? ""),
      enabled: value.enabled !== false,
      isAGroup: true,
      depletionCounters: projectDepletionCounters(value.depletionCounters),
      placements: projectExtensionPlacements(value.placements),
      placementConditions: projectDistributionConditions(value.distributionConditions)
    };
  }

  return {
    name: String(value.name ?? ""),
    enabled: value.enabled !== false,
    offset: copyArray(value.offset, [0, 0, 0]),
    locatorSetName: String(value.locatorSetName ?? ""),
    descriptor: projectDnaDescriptor(value.descriptor),
    isInstanced: value.isInstanced !== false,
    isShared: value.isShared === true,
    extendsBoundingSphere: value.extendsBoundingSphere !== false,
    extendsShieldEllipsoid: value.extendsShieldEllipsoid !== false,
    hasDistribution: value.distribution != null,
    distribution: projectPlacementDistribution(value.distribution),
    placementConditions: projectDistributionConditions(value.distributionConditions),
    isAGroup: false,
    depletionCounters: [],
    placements: []
  };
}

function isExtensionPlacementGroup(value)
{
  const className = getStableClassName(value);
  // Carbon's unpacker currently casts Bucket through its concrete Placement
  // lineage, so it does not recurse into Bucket. JavaScript deliberately keeps
  // Bucket group-like because the authored type owns `placements`; retain this
  // compatibility repair until authored data or a native fixture proves the
  // native leaf behavior is required.
  if (className === "EveSOFDataHullExtensionBucket") return true;
  if (className === "EveSOFDataHullExtensionPlacementGroup") return true;
  if (className === "EveSOFDataHullExtensionPlacement") return false;
  return Array.isArray(value.placements)
    && !Object.hasOwn(value, "descriptor")
    && !Object.hasOwn(value, "locatorSetName");
}

function projectDnaDescriptor(value)
{
  if (!value) value = {};
  return {
    hull: String(value.hull ?? ""),
    faction: String(value.faction ?? ""),
    race: String(value.race ?? ""),
    pattern: String(value.pattern ?? ""),
    material1: String(value.material1 ?? ""),
    material2: String(value.material2 ?? ""),
    material3: String(value.material3 ?? ""),
    material4: String(value.material4 ?? ""),
    layout: String(value.layout ?? ""),
    seed: String(value.seed ?? "")
  };
}

function projectPlacementDistribution(value)
{
  if (!value) value = {};
  return {
    completeness: Number(value.completeness ?? 1),
    placementBias: copyArray(value.placementBias, [0, 0, 0]),
    centerBias: Number(value.centerBias ?? 0),
    cap: Number(value.cap ?? 0) | 0,
    randomRotationStepSizeYPR: copyArray(
      value.randomRotationStepSizeYPR,
      [0.008802, 0.0086497, 0.0086497, 0.9998864]
    ),
    randomRotationMaxSteps: copyArray(value.randomRotationMaxSteps, [0, 0, 0]),
    randomScaleMin: copyArray(value.randomScaleMin, [1, 1, 1]),
    randomScaleMax: copyArray(value.randomScaleMax, [1, 1, 1]),
    uniformScaling: value.uniformScale !== false,
    occupyLocators: value.occupyLocators !== false
  };
}

function projectDistributionConditions(values)
{
  return (Array.isArray(values) ? values : [])
    .filter(Boolean)
    .map(projectDistributionCondition);
}

function projectDistributionCondition(value)
{
  const className = getStableClassName(value);
  const result = {
    distributionType: EveSOFDataMgr.DistributionMethod.RANDOM_INCLUCION,
    seed: 0,
    spaceObjectParentDescriptor: projectDnaDescriptor(null),
    depletionCounters: [],
    triggerChance: 0,
    displayModifier: 0
  };

  if (className.endsWith("ParentMatch") || Object.hasOwn(value, "parentDescriptor"))
  {
    result.distributionType = EveSOFDataMgr.DistributionMethod.PARENT_MATCH;
    result.spaceObjectParentDescriptor = projectDnaDescriptor(value.parentDescriptor);
  }
  else if (className.endsWith("DepletionCounter") || Object.hasOwn(value, "depletionCounters"))
  {
    result.distributionType = EveSOFDataMgr.DistributionMethod.DEPLETION_COUNTER;
    result.depletionCounters = projectDepletionCounters(value.depletionCounters);
  }
  else if (className.endsWith("MapGraphicSettings") || Object.hasOwn(value, "displayFilter"))
  {
    result.distributionType = EveSOFDataMgr.DistributionMethod.GRAPHIC_SETTING_MAP;
    result.displayModifier = Number(value.displayFilter ?? 5) | 0;
  }
  else if (className.endsWith("RandomChance") || Object.hasOwn(value, "chanceOfUsage"))
  {
    result.triggerChance = Number(value.chanceOfUsage ?? 1);
  }

  return result;
}

function projectDepletionCounters(values)
{
  return (Array.isArray(values) ? values : [])
    .filter(Boolean)
    .map(value => ({
      counterName: String(value.name ?? value.counterName ?? ""),
      counterValue: Number(value.value ?? value.counterValue ?? 1) | 0
    }));
}

/**
 * The manager's generic projection of a generic record. With no record it is Carbon's default-constructed
 * GenericData (EveSOFDataMgr.h:802-831): every member empty, strings "". Carbon leaves turretAreaType uninitialized;
 * it takes EveSOFDataGeneric's default, 0.
 *
 * @param {?object} value The generic record, or null.
 * @returns {object} The projection.
 */
function createGenericData(value)
{
  if (!value)
  {
    return {
      resPathDefaultAlliance: "",
      resPathDefaultCorp: "",
      resPathDefaultCeo: "",
      shaderPrefix: "",
      shaderPrefixAnimated: "",
      areaShaderLocation: "",
      decalShaderLocation: "",
      materialPrefixes: [],
      patternMaterialPrefixes: [],
      variants: new Map(),
      areaShaderData: new Map(),
      decalShaderData: new Map(),
      decalMinScreenSize: [0, 0, 0, 0, 0, 0, 0],
      categoryData: new Map(),
      genericWreckMaterialData: createAreaMaterialData(),
      damage: projectGenericDamage(null),
      hullDamage: projectGenericHullDamage(null),
      swarmBehavior: projectSwarmBehavior(null),
      bannerShader: null,
      turretAreaType: 0
    };
  }

  const materialPrefixes = (Array.isArray(value.materialPrefixes) ? value.materialPrefixes : [])
    .map(item => typeof item === "string" ? item : String(item.str ?? ""));
  const patternMaterialPrefixes = (Array.isArray(value.patternMaterialPrefixes) ? value.patternMaterialPrefixes : [])
    .map(item => typeof item === "string" ? item : String(item.str ?? ""));
  const areaShaderData = new Map();
  for (const shader of Array.isArray(value.areaShaders) ? value.areaShaders : [])
  {
    if (shader) areaShaderData.set(String(shader.shader), projectGenericShader(shader));
  }
  const decalShaderData = new Map();
  for (const shader of Array.isArray(value.decalShaders) ? value.decalShaders : [])
  {
    if (shader) decalShaderData.set(String(shader.shader), {
      parameters: (Array.isArray(shader.parameters) ? shader.parameters : [])
        .map(item => typeof item === "string" ? item : String(item.str ?? "")),
      defaultTextures: projectTextureMap(shader.defaultTextures),
      parentTextures: (Array.isArray(shader.parentTextures) ? shader.parentTextures : [])
        .map(item => typeof item === "string" ? item : String(item.str ?? "")),
      additive: shader.additive === true
    });
  }
  const variants = new Map();
  for (const variant of Array.isArray(value.variants) ? value.variants : [])
  {
    if (!variant.hullArea) continue;
    variants.set(String(variant.name), {
      ...variant,
      hullAreaData: projectHullArea(variant.hullArea)
    });
  }
  const categoryData = new Map();
  for (const category of Array.isArray(value.hullCategoriesData) ? value.hullCategoriesData : [])
  {
    if (category.name) categoryData.set(String(category.name), Number(category.reflectionMode ?? 0));
  }
  return {
    ...value,
    materialPrefixes,
    patternMaterialPrefixes,
    areaShaderData,
    decalShaderData,
    categoryData,
    decalMinScreenSize: [
      Number(value.decalMinScreenSizeSTANDARD ?? 0),
      Number(value.decalMinScreenSizeKILLCOUNTER ?? 0),
      Number(value.decalMinScreenSizeHOLE ?? 0),
      Number(value.decalMinScreenSizeCYLINDRICAL ?? 0),
      Number(value.decalMinScreenSizeGLOWCYLINDRICAL ?? 0),
      Number(value.decalMinScreenSizeGLOWSTANDARD ?? 0),
      Number(value.decalMinScreenSizeLOGO ?? 0)
    ],
    genericWreckMaterialData: projectSingleAreaMaterial(value.genericWreckMaterial, 5),
    damage: projectGenericDamage(value.damage),
    hullDamage: projectGenericHullDamage(value.hullDamage),
    swarmBehavior: projectSwarmBehavior(value.swarm),
    variants,
    bannerShader: value.bannerShader ? projectGenericShader(value.bannerShader) : null
  };
}

function projectSwarmBehavior(value)
{
  if (!value) value = {};
  return {
    mass: 1,
    speedMultiplier: Number(value.speedMultiplier ?? 1.1),
    speedMinimum: Number(value.speedMinimum ?? 10),
    agility: 2,
    maxDistance0: Number(value.maxDistance0 ?? 500),
    maxDistance1: Number(value.maxDistance1 ?? 125),
    timeMultiplier: 1,
    maxTime: Number(value.maxTime ?? 0.2),
    speed0: Number(value.speed0 ?? 700),
    speed1: Number(value.speed1 ?? 1000),
    weightCohesion: Number(value.weightCohesion ?? 0.1),
    weightSeparation: Number(value.weightSeparation ?? 0.1),
    separationDistance: Number(value.separationDistance ?? 250),
    weightAlign: Number(value.weightAlign ?? 50),
    weightWander: Number(value.weightWander ?? 0.33),
    wanderFluctuation: Number(value.wanderFluctuation ?? 0.05),
    wanderDistance: Number(value.wanderDistance ?? 100),
    wanderRadius: Number(value.wanderRadius ?? 80),
    weightAnchor: Number(value.weightAnchor ?? 0.5),
    anchorRadius0: Number(value.anchorRadius0 ?? 75),
    anchorRadius1: Number(value.anchorRadius1 ?? 250),
    weightDecelerate: Number(value.weightDeceleration ?? 0.1),
    maxDeceleration: Number(value.maxDeceleration ?? 200),
    weightFormation: Number(value.weightFormation ?? 1),
    formationDistance: Number(value.formationDistance ?? 50)
  };
}

function projectGenericDamage(value)
{
  if (!value)
  {
    value = {};
  }
  return {
    flickerPerlinSpeed: Number(value.flickerPerlinSpeed ?? 0),
    flickerPerlinAlpha: Number(value.flickerPerlinAlpha ?? 0),
    flickerPerlinBeta: Number(value.flickerPerlinBeta ?? 0),
    flickerPerlinN: Number(value.flickerPerlinN ?? 0),
    armorParticleRate: Number(value.armorParticleRate ?? 0),
    armorParticleAngle: Number(value.armorParticleAngle ?? 0),
    armorParticleMinMaxSpeed: copyArray(value.armorParticleMinMaxSpeed, [0, 0]),
    armorParticleMinMaxLifeTime: copyArray(value.armorParticleMinMaxLifeTime, [0, 0]),
    armorParticleSizes: copyArray(value.armorParticleSizes, [0, 0, 0, 0]),
    armorParticleColors: [
      copyVector(value.armorParticleColor0),
      copyVector(value.armorParticleColor1),
      copyVector(value.armorParticleColor2),
      copyVector(value.armorParticleColor3)
    ],
    armorParticleTextureIndex: Number(value.armorParticleTextureIndex ?? 0),
    armorParticleVelocityStretchRotation: Number(value.armorParticleVelocityStretchRotation ?? 0),
    armorParticleDrag: Number(value.armorParticleDrag ?? 0),
    armorParticleTurbulenceAmplitude: Number(value.armorParticleTurbulenceAmplitude ?? 0),
    armorParticleTurbulenceFrequency: Number(value.armorParticleTurbulenceFrequency ?? 0),
    armorParticleColorMidPoint: Number(value.armorParticleColorMidPoint ?? 0),
    armorShader: String(value.armorShader ?? ""),
    shieldShaderEllipsoid: String(value.shieldShaderEllipsoid ?? ""),
    shieldShaderHull: String(value.shieldShaderHull ?? ""),
    shieldGeometryResFilePath: String(value.shieldGeometryResFilePath ?? "")
  };
}

function projectGenericHullDamage(value)
{
  if (!value)
  {
    value = {};
  }
  return {
    hullParticleRate: Number(value.hullParticleRate ?? 0),
    hullParticleAngle: Number(value.hullParticleAngle ?? 0),
    hullParticleInnerAngle: Number(value.hullParticleInnerAngle ?? 0),
    hullParticleColorMidpoint: Number(value.hullParticleColorMidpoint ?? 0),
    hullParticleMinMaxSpeed: copyArray(value.hullParticleMinMaxSpeed, [0, 0]),
    hullParticleMinMaxLifeTime: copyArray(value.hullParticleMinMaxLifeTime, [0, 0]),
    hullParticleSizes: copyArray(value.hullParticleSizes, [0, 0, 0, 0]),
    hullParticleColors: [
      copyVector(value.hullParticleColor0),
      copyVector(value.hullParticleColor1),
      copyVector(value.hullParticleColor2),
      copyVector(value.hullParticleColor3)
    ],
    hullParticleTextureIndex: Number(value.hullParticleTextureIndex ?? 0),
    hullParticleVelocityStretchRotation: Number(value.hullParticleVelocityStretchRotation ?? 0),
    hullParticleDrag: Number(value.hullParticleDrag ?? 0),
    hullParticleTurbulenceAmplitude: Number(value.hullParticleTurbulenceAmplitude ?? 0),
    hullParticleTurbulenceFrequency: Number(value.hullParticleTurbulenceFrequency ?? 0)
  };
}

function projectAreas(values)
{
  return (Array.isArray(values) ? values : []).map(projectHullArea);
}

function projectHullArea(value)
{
  const textures = new Map();
  for (const texture of Array.isArray(value.textures) ? value.textures : [])
  {
    if (texture) textures.set(String(texture.name), { resFilePath: String(texture.resFilePath ?? "") });
  }
  const parameters = new Map();
  for (const parameter of Array.isArray(value.parameters) ? value.parameters : [])
  {
    if (parameter) parameters.set(String(parameter.name), flattenParameterValue(parameter));
  }
  return {
    index: Number(value.index ?? 0),
    count: Number(value.count ?? 1),
    blockedMaterials: Number(value.blockedMaterials ?? 0),
    shader: String(value.shader ?? ""),
    areaType: Number(value.areaType ?? 0),
    name: String(value.name ?? ""),
    textures,
    parameters
  };
}

function projectGenericShader(value)
{
  const defaultTextures = new Map();
  for (const texture of Array.isArray(value.defaultTextures) ? value.defaultTextures : [])
  {
    if (texture) defaultTextures.set(String(texture.name), { resFilePath: String(texture.resFilePath ?? "") });
  }
  const defaultParameters = new Map();
  for (const parameter of Array.isArray(value.defaultParameters) ? value.defaultParameters : [])
  {
    if (parameter) defaultParameters.set(String(parameter.name), flattenParameterValue(parameter));
  }
  const parameters = (Array.isArray(value.parameters) ? value.parameters : [])
    .map(item => typeof item === "string" ? item : String(item.str ?? ""));
  return {
    shader: String(value.shader ?? ""),
    parameters,
    defaultParameters,
    defaultTextures,
    transparencyTextureName: String(value.transparencyTextureName ?? ""),
    doGenerateDepthArea: value.doGenerateDepthArea !== false
  };
}

const AREA_MATERIAL_KEYS = Object.freeze([
  "Primary",
  "Glass",
  "Sails",
  "Reactor",
  "Darkhull",
  "Wreck",
  "Rock",
  "Monument",
  "Ornament",
  "SimplePrimary",
  "Turret"
]);

const FACTION_COLOR_KEYS = Object.freeze([
  "Primary",
  "Secondary",
  "Tertiary",
  "Black",
  "White",
  "Yellow",
  "Orange",
  "Red",
  "Blue",
  "Green",
  "Cyan",
  "Fire",
  "Hull",
  "Glass",
  "Reactor",
  "Darkhull",
  "Booster",
  "Killmark",
  "PrimaryLight",
  "SecondaryLight",
  "TertiaryLight",
  "WhiteLight",
  "PrimaryHologram",
  "SecondaryHologram",
  "TertiaryHologram",
  "State0",
  "State1",
  "State2",
  "State3",
  "StateVulnerable",
  "StateInvulnerable",
  "PrimaryForcefield",
  "SecondaryForcefield",
  "PrimaryBanner",
  "PrimaryFx",
  "SecondaryFx",
  "PrimarySpotlight",
  "SecondarySpotlight",
  "TertiarySpotlight",
  "PrimaryBillboard",
  "PrimaryWarpFx",
  "PrimaryAttackFX",
  "PrimarySiegeFX",
  "PrimaryDockedFX"
]);

function factionColorDefault(index)
{
  switch (index)
  {
    case 39: return [2.5, 2.5, 2.5, 2.5];
    case 40: return [1, 99 / 255, 51 / 255, 1];
    case 41: return [1, 24 / 255, 11 / 255, 1];
    case 42: return [1, 94 / 255, 45 / 255, 1];
    case 43: return [76 / 255, 130 / 255, 226 / 255, 1];
    default: return [0, 0, 0, 1];
  }
}

function createAreaMaterialData()
{
  return {
    materialNames: new Map(),
    glowColor: new Map()
  };
}

function projectAreaMaterials(areaTypes)
{
  const result = createAreaMaterialData();
  if (!areaTypes) return result;
  AREA_MATERIAL_KEYS.forEach((key, areaType) =>
    mergeAreaMaterial(result, selectNamedSlot(areaTypes, key, "materials", areaType), areaType));
  return result;
}

/**
 * Reads one type-indexed slot (an area material, faction colour or logo) from
 * any of the three shapes that reach these projections:
 * - a class instance stores Carbon's array (`m_materials[TYPE_MAX]` and the
 *   like), indexed by the type enum, as Carbon reads it (EveSOFDataMgr.cpp:1284-1371);
 * - an exported values bag carries the exposed slot names ("Primary", "Glass");
 * - the decoded data.black payload carries a lowercase-keyed child map.
 *
 * @param {object|null} container Area, colour or logo set in any shape.
 * @param {string} key Exposed slot name.
 * @param {string} mapName Storage member name ("materials", "colors", "logos").
 * @param {number} index Type enum value.
 * @returns {*} The slot value, or null.
 */
function selectNamedSlot(container, key, mapName, index)
{
  if (!container) return null;
  if (container[key] !== undefined && container[key] !== null) return container[key];
  const slots = container[mapName];
  if (!slots) return null;
  if (Array.isArray(slots)) return slots[index] ?? null;
  const lowercase = key.toLowerCase();
  const direct = slots instanceof Map ? slots.get(lowercase) ?? slots.get(key) : slots[lowercase] ?? slots[key];
  if (direct !== undefined && direct !== null) return direct;

  // CASE-INSENSITIVE AGAINST THE SLOT KEYS. Carbon indexes a colour set by
  // the type enum (EveSOF.cpp:1103-1108, 1287), so a name's casing never
  // mattered there. Here the slot keys are camelCase ("primarySpotlight")
  // and the requested names mix PascalCase and acronyms ("PrimarySpotlight",
  // "PrimaryFx", "PrimaryAttackFX"); lower-casing only the request found
  // single-word types and sent every multi-word one to the black default.
  const entries = slots instanceof Map ? slots.entries() : Object.entries(slots);
  for (const [ slotKey, value ] of entries)
  {
    if (String(slotKey).toLowerCase() === lowercase) return value ?? null;
  }
  return null;
}

function projectSingleAreaMaterial(value, areaType)
{
  const result = createAreaMaterialData();
  mergeAreaMaterial(result, value, areaType);
  return result;
}

function mergeAreaMaterial(result, value, areaType)
{
  if (!value) return;
  [
    areaMaterialName(value.material1, "material1"),
    areaMaterialName(value.material2, "material2"),
    areaMaterialName(value.material3, "material3"),
    areaMaterialName(value.material4, "material4")
  ].forEach((name, materialIndex) => {
    if (name) result.materialNames.set(`${areaType}:${materialIndex}`, name);
  });
  result.glowColor.set(`${areaType}:GeneralGlowColor`, Number(value.colorType ?? TYPE_HULL));
}

/**
 * Carbon's m_material[N] is a plain string, but the decoded data.black record
 * wraps each slot in its own single-key object ({ material1: "name" }).
 * Stringifying that wrapper produced "[object Object]" material names, so no
 * material record was ever found.
 */
function areaMaterialName(value, key)
{
  if (!value) return "";
  if (typeof value === "string") return value;
  return String(value[key] ?? value.name ?? value.str ?? "");
}

function isVector4(value)
{
  return value && typeof value !== "string" && typeof value.length === "number" && value.length === 4;
}

function copyVector(value)
{
  return value ? Array.from(value) : [0, 0, 0, 0];
}

/**
 * Flattens one authored parameter record to a shader vec4 the way Carbon's
 * virtual EveSOFDataParameter::GetValue does (EveSOFData.cpp:85-102): typed
 * records answer through GetValue when they are live class instances, and
 * plain data flattens by value shape - booleans and numbers broadcast to all
 * four components, two-component values zero-pad z and w, three-component
 * values zero-pad w (0, not 1), four-component values copy through.
 */
function flattenParameterValue(parameter)
{
  // SOF accepts plain data and real objects by design.
  if (parameter.GetValue) return Array.from(parameter.GetValue());
  const value = parameter.value;
  if (typeof value === "boolean")
  {
    const scalar = value ? 1 : 0;
    return [scalar, scalar, scalar, scalar];
  }
  if (typeof value === "number") return [value, value, value, value];
  if (!value) return [0, 0, 0, 0];
  if (value.length === 2) return [Number(value[0]), Number(value[1]), 0, 0];
  if (value.length === 3) return [Number(value[0]), Number(value[1]), Number(value[2]), 0];
  return copyArray(value, [0, 0, 0, 0]);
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
