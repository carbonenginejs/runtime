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
import { EveSOFDataHull } from "./hull/EveSOFDataHull.js";
import { EveSOFDataFaction } from "./faction/EveSOFDataFaction.js";
import { EveSOFDataParameter } from "./shared/EveSOFDataParameter.js";
import { EveSOFDataTexture } from "./shared/EveSOFDataTexture.js";


/**
 * Owns the CPU-side SOF lookup tables consumed by EveSOFDNA and EveSOF: each SOF record by name.
 *
 * Carbon keeps the data it generates from each record, as nested C++ structs; ours keeps the records, and callers
 * generate that data with the SOF data classes' statics.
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
   * Quirk (EveSOFDataMgr.cpp:522-526; Carbon known defect CE-353): Carbon clears the hulls, factions, races and
   * materials first, not the patterns or layouts, so a second SetData naming a pattern or layout already held fails
   * as a duplicate (:1806-1810, :1834-1838). Ours clears every table; not yet reproduced.
   *
   * @adapted Stores each record by name, where Carbon stores the data it generates from each (`GenerateHullData` and
   *   the rest, :645-1203); callers generate that data from the record.
   * @param {EveSOFData} data The hydrated catalogue graph.
   * @returns {boolean} True when every table was rebuilt; false when `data` is missing, a record is missing or
   *   repeats a name already stored, or the generic record is absent.
   */
  SetData(data)
  {
    if (!data)
    {
      CcpLog.CCP_LOGERR("No data passed to EveSOFDataMgr::SetData");
      return false;
    }

    this._clear();
    clearListMaps();
    if (!indexNamed(data.hull, this._hullData, "hull"))
    {
      CcpLog.CCP_LOGERR("Error loading hull data!");
      return false;
    }
    CcpLog.CCP_LOGNOTICE("SOF: loaded %zu hulls", this._hullData.size);
    // Carbon generates each hull's data, its locator sets among it, from the record it loads (LoadHullData,
    // EveSOFDataMgr.cpp:661), so a record edited since it was last given is built again.
    this._hullData.forEach(hull => EveSOFDataHull.clearLocatorSets(hull));

    if (!indexNamed(data.faction, this._factionData, "faction"))
    {
      CcpLog.CCP_LOGERR("Error loading faction data!");
      return false;
    }
    CcpLog.CCP_LOGNOTICE("SOF: loaded %zu factions", this._factionData.size);
    // Carbon generates each faction's FactionData from the record it loads (LoadFactionData, EveSOFDataMgr.cpp:1250-1252),
    // so a record edited since it was last given is generated again.
    this._factionData.forEach(faction => EveSOFDataFaction.clearFactionData(faction));

    if (!indexNamed(data.race, this._raceData, "race"))
    {
      CcpLog.CCP_LOGERR("Error loading race data!");
      return false;
    }
    CcpLog.CCP_LOGNOTICE("SOF: loaded %zu races", this._raceData.size);

    if (!indexNamed(data.material, this._materialData, "material"))
    {
      CcpLog.CCP_LOGERR("Error loading material data!");
      return false;
    }
    CcpLog.CCP_LOGNOTICE("SOF: loaded %zu materials", this._materialData.size);
    // LoadMaterialData generates each material's MaterialData from the record (EveSOFDataMgr.cpp:1538).
    this._materialData.forEach(material => EveSOFDataMaterial.clearMaterialData(material));

    if (!indexNamed(data.pattern, this._patternData, "pattern"))
    {
      CcpLog.CCP_LOGERR("Error loading pattern data!");
      return false;
    }
    CcpLog.CCP_LOGNOTICE("SOF: loaded %zu patterns", this._patternData.size);
    // LoadPatternData generates each pattern's PatternData from the record (EveSOFDataMgr.cpp:1814).
    this._patternData.forEach(pattern => EveSOFDataPattern.clearPatternData(pattern));

    if (!indexNamed(data.layout, this._layoutData, "layout"))
    {
      CcpLog.CCP_LOGERR("Error loading layout data!");
      return false;
    }
    CcpLog.CCP_LOGNOTICE("SOF: loaded %zu layouts", this._layoutData.size);

    if (!data.generic)
    {
      CcpLog.CCP_LOGERR("Error loading generic data!");
      return false;
    }
    this._genericData = data.generic;
    this._hasGenericData = true;
    CcpLog.CCP_LOGNOTICE("SOF: loaded generics");
    return true;
  }

  /**
   * Tests the exact hull key in the manager's record table.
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
   * Returns the hull record with an exact key, or null when absent.
   *
   * @adapted Returns the hull record, which callers read directly; Carbon returns the HullData it generated at load (EveSOFDataHull's statics, getLocatorSets and the rest).
   * @param {string} name The hull's name.
   * @returns {import("./hull/EveSOFDataHull.js").EveSOFDataHull|null} The hull record, or null when no hull has that
   *   name.
   * @carbon
   */
  GetHullData(name)
  {
    return this._hullData.get(String(name)) ?? null;
  }

  /**
   * Ours: an exact hull's build class, read from its record.
   *
   * @param {string} name The hull's name, as listed.
   * @returns {number|null} An `EveSOFDataHull.BuildClass` value, or null for an unknown hull.
   */
  GetHullBuildClass(name)
  {
    const hull = this._hullData.get(String(name));
    return hull === undefined ? null : hull.buildClass;
  }

  /**
   * Tests the exact faction key in the manager's record table.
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
    return this._factionData.get(String(name)) ?? null;
  }

  /**
   * Tests the exact race key in the manager's record table.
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
   * Returns the authored race record before generation of RaceData.
   *
   * @implemented
   * @param {string} name Exact race name.
   * @returns {EveSOFDataRace|null} The installed record, or null.
   */
  GetRaceRecord(name)
  {
    return this._raceData.get(String(name)) ?? null;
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
    const race = this.GetRaceRecord(name);
    return race !== null ? EveSOFDataRace.generateRaceData(race) : null;
  }

  /**
   * Tests the exact material key in the manager's record table.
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
   * Returns the authored material record before generation of MaterialData.
   *
   * @implemented
   * @param {string} name Exact material name.
   * @returns {EveSOFDataMaterial|null} The installed record, or null.
   */
  GetMaterialRecord(name)
  {
    return this._materialData.get(String(name)) ?? null;
  }

  /**
   * Returns the MaterialData of the material with an exact key, or null when absent.
   *
   * @adapted Carbon generates it for each material at load and returns the stored one; ours generates it on the first
   *   request for each material record and returns the same one after (EveSOFDataMaterial.generateMaterialData).
   * @param {string} name The material's name.
   * @returns {{parameters: Map<string, number[]>}|null} The material's parameters by name, or null when no material has
   *   that name.
   * @carbon
   */
  GetMaterialData(name)
  {
    const material = this.GetMaterialRecord(name);
    return material !== null ? EveSOFDataMaterial.generateMaterialData(material) : null;
  }

  /**
   * Tests the exact pattern key in the manager's record table.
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
    return this._patternData.get(String(name)) ?? null;
  }

  /**
   * Tests the exact layout key in the manager's record table.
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
    return this._layoutData.get(String(name)) ?? null;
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
    for (let i = 0; i < names.length; i++)
    {
      const name = names[i];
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
   * The stored records answer.
   *
   * @param {string} hullName The hull's name, as keyed.
   * @returns {string[]|null} The pattern names, sorted, or null when no hull has that name.
   */
  ListPatternDataNamesForHull(hullName)
  {
    if (!this._hullData.has(String(hullName))) return null;
    const result = [];
    for (const [name, pattern] of this._patternData)
    {
      if (name && patternAppliesToHull(pattern, hullName))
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
   * files when the catalogue is partial. No record is read to answer.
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
    const recordNames = this._sofLibraryBuilder.ListRecordNames(kind);
    for (let i = 0; i < recordNames.length; i++)
    {
      const name = recordNames[i];
      listed.add(name);
    }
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
   * Stores a supplied hull record under the requested key; its locator sets are built again on the next request, as
   * Carbon's generates the hull data from the record given (EveSOFDataMgr.cpp:365-380).
   *
   * @implemented
   * @param {string} name The key to store it under.
   * @param {object} value The hull record.
   * @returns {boolean} True when stored; false when `value` is missing.
   */
  UpdateHull(name, value)
  {
    if (!updateNamed(this._hullData, name, value)) return false;
    EveSOFDataHull.clearLocatorSets(value);
    clearListMaps();
    return true;
  }

  /**
   * Stores a supplied faction record under the requested key; its FactionData is generated again on the next request,
   * as Carbon's generates it from the record given (EveSOFDataMgr.cpp:386-401).
   *
   * @implemented
   * @param {string} name The key to store it under.
   * @param {object} value The faction record.
   * @returns {boolean} True when stored; false when `value` is missing.
   */
  UpdateFaction(name, value)
  {
    if (!updateNamed(this._factionData, name, value)) return false;
    EveSOFDataFaction.clearFactionData(value);
    clearListMaps();
    return true;
  }

  /**
   * Stores a supplied race record under the requested key.
   *
   * @implemented
   * @param {string} name The key to store it under.
   * @param {object} value The race record.
   * @returns {boolean} True when stored; false when `value` is missing.
   */
  UpdateRace(name, value)
  {
    if (!updateNamed(this._raceData, name, value)) return false;
    clearListMaps();
    return true;
  }

  /**
   * Stores a supplied material record under the requested key; its MaterialData is generated again on the next request,
   * as Carbon's generates it from the record given (EveSOFDataMgr.cpp:428-443).
   *
   * @implemented
   * @param {string} name The key to store it under.
   * @param {object} value The material record.
   * @returns {boolean} True when stored; false when `value` is missing.
   */
  UpdateMaterial(name, value)
  {
    if (!updateNamed(this._materialData, name, value)) return false;
    EveSOFDataMaterial.clearMaterialData(value);
    clearListMaps();
    return true;
  }

  /**
   * Rejects a missing value, otherwise stores the pattern record under the requested key; its PatternData is generated
   * again on the next request, as Carbon's generates it from the record given (EveSOFDataMgr.cpp:449-468).
   *
   * @implemented
   * @param {string} name The key to store it under.
   * @param {object} value The pattern record.
   * @returns {boolean} True when stored; false when `value` is missing.
   */
  UpdatePattern(name, value)
  {
    if (!value) return false;
    updateNamed(this._patternData, name, value);
    EveSOFDataPattern.clearPatternData(value);
    clearListMaps();
    return true;
  }

  /**
   * Rejects a missing value, otherwise stores the layout record under the requested key.
   *
   * @implemented
   * @param {string} name The key to store it under.
   * @param {object} value The layout record.
   * @returns {boolean} True when stored; false when `value` is missing.
   */
  UpdateLayout(name, value)
  {
    if (!value) return false;
    if (!updateNamed(this._layoutData, name, value)) return false;
    clearListMaps();
    return true;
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
    clearListMaps();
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



// Carbon's Load*Data (EveSOFDataMgr.cpp:645-665 and the rest): each record under its name; a repeated name is logged
// and fails the load.
function indexNamed(values, target, kind)
{
  const list = Array.isArray(values) ? values : [];
  for (let i = 0; i < list.length; i++)
  {
    const value = list[i];
    if (!value) return false;
    if (target.has(String(value.name)))
    {
      CcpLog.CCP_LOGERR(`Found a duplicate ${kind} name: %s`, value.name);
      return false;
    }
    target.set(String(value.name), value);
  }
  return true;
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
  for (const [key, record] of values)
  {
    if (normalizeCatalogName(key) === requested) return record;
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
      for (let i = 0; i < entries.length; i++)
      {
        const entry = entries[i];
        const key = entry[0], item = entry[1];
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
    const objectKeys = Object.keys(value).sort((left, right) => left.localeCompare(right));
    for (let i = 0; i < objectKeys.length; i++)
    {
      const key = objectKeys[i];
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

// Ours: the maps kept for records' parameter and texture lists (EveSOFDataParameter.getMapByName,
// EveSOFDataTexture.getMapByName). A record given again may have changed any of its lists, so every map goes.
function clearListMaps()
{
  EveSOFDataParameter.clearMaps();
  EveSOFDataTexture.clearMaps();
}

function updateNamed(target, name, value)
{
  if (!value) return false;
  target.set(String(name), value);
  return true;
}


// Native service exposure has no lifecycle interfaces or exposure parent.
