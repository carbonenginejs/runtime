import { meta, SettingCategory, SettingApplies } from "#schema";
import { blue } from "#blue";
import * as CcpLog from "#logging";
import { EveSOFData } from "./EveSOFData.js";
import { EveSOF } from "./EveSOF.js";
import { EveSOFDNA } from "./EveSOFDNA.js";
import { CjsSOFUpdater } from "./CjsSOFUpdater.js";
import { EveSOFDataFaction } from "./faction/EveSOFDataFaction.js";
import { EveSOFDataGeneric } from "./generic/EveSOFDataGeneric.js";
import { BeClasses } from "#exposure/registry";
import { EveSOFDataHullExtensionBucket } from "./layout/EveSOFDataHullExtensionBucket.js";
import { EveSOFDataHullExtensionPlacement } from "./layout/EveSOFDataHullExtensionPlacement.js";
import { EveSOFDataHullExtensionPlacementGroup } from "./layout/EveSOFDataHullExtensionPlacementGroup.js";


/** The space-object-factory folder: data.black, generic.black and one folder of record files per kind. */
const BASE_PATH = "res:/dx9/model/spaceobjectfactory";

/** A record file as a folder lists it: stored .black, which the remote file system lists as .red (Carbon). */
const RECORD_FILE = /^([^/]+)\.(?:black|red)$/iu;

/** Each record kind: its folder, and the manager's Carbon methods for it (EveSOFDataMgr.h:839-871) and our list. */
const KINDS = {
  hull: { directory: "hulls", has: "HasHullData", update: "UpdateHull", list: "ListHullDataNames" },
  faction: { directory: "factions", has: "HasFactionData", update: "UpdateFaction", list: "ListFactionDataNames" },
  race: { directory: "races", has: "HasRaceData", update: "UpdateRace", list: "ListRaceDataNames" },
  material: { directory: "materials", has: "HasMaterialData", update: "UpdateMaterial", list: "ListMaterialDataNames" },
  pattern: { directory: "patterns", has: "HasPatternData", update: "UpdatePattern", list: "ListPatternDataNames" },
  layout: { directory: "layouts", has: "HasLayoutData", update: "UpdateLayout", list: "ListLayoutDataNames" }
};

/**
 * The SOF's one door: everything that wants something from the SOF asks it, and it is the only async part. It
 * holds an `EveSOF` (`factory`) and calls it; neither the factory nor its `dataMgr` knows the door. Ours: Carbon
 * installs its SOF data whole and builds synchronously, which a browser loading per record cannot.
 *
 * `Initialize` loads nothing: the door is async so that nothing waits on SOF data. `LoadData` is an optional
 * prewarm; without it each door loads what it needs on its first call. Every door's first need is `LoadData`'s, and
 * its data comes one of two ways, chosen by `lazyData` when the door is made:
 * - full: LoadData installs data.black once with SetData. Named fetches read the retained data.black root,
 *   so replacing a record through `Update*` changes the manager but leaves the fetched record unchanged;
 * - lazy: `LoadData` reads generic.black and its generic wreck materials when the manager lacks them, and each door
 *   also reads, before it calls the factory, the records its DNA names that the manager lacks: hulls, faction, race,
 *   materials, pattern, the faction's default pattern and area materials, and each layout's placements, recursively.
 *   Each record is read through resMan and installed with the manager's `Update*` under the file name it was read
 *   by, as Carbon's `Update*(name, data)` keys by the caller's name (EveSOFDataMgr.cpp:365-377).
 *
 * A name that names nothing follows Carbon's nulls; there is no error path of the door's own. resMan's LoadObject
 * logs a file it cannot read and answers null, so nothing is installed; the factory's Setup then logs a missing
 * hull, faction or race and the build answers null, skips a missing layout and finds a missing material absent.
 *
 * Lazy mode lists and keys records by file name; full mode keys them by their own name, as `LoadData` does. A file
 * holding a record of another name (hulls/shoe01_t1.black holds shoe_t1) is a content defect: lazy mode answers it
 * under its file name, and a DNA naming the record's own name finds nothing.
 *
 * Modelled on: EveSOFDataMgr::LoadData (trinity/trinity/Eve/SpaceObjectFactory/EveSOFDataMgr.cpp:592-610)
 */
export class CjsLibrarySOF
{

  /**
   * Whether a new door reads its SOF data per record (lazy) or installs data.black whole (full). Whether the whole
   * file is worth downloading depends on the user's connection.
   * @type {boolean}
   */
  @meta.setting({
    name: "sofLazyData",
    category: SettingCategory.RESOURCES,
    user: true,
    applies: SettingApplies.CREATE
  })
  static lazyData = true;

  /** The data.black full mode installs. */
  static dataPath = `${BASE_PATH}/data.black`;

  /**
   * Whether a value is DNA: a string of at least three `:` parts that is not a `scheme:/` path. Ours: the library's
   * `Fetch` asks it to route a value to this door.
   * @param {string|object} value The value.
   * @returns {boolean} Whether it is DNA.
   */
  static IsDna(value)
  {
    return typeof value === "string" && !/^[a-z][a-z0-9+.-]*:[/\\]/i.test(value) && value.split(":").length >= 3;
  }

  /** This door's mode, read from `CjsLibrarySOF.lazyData` when the door is made; a host may set it before `Initialize`. */
  lazyData = CjsLibrarySOF.lazyData;

  /**
   * The paths service the door lists record folders through: `blue.paths`, unless a service gives it another
   * (tools-core, which serves several builds). Record files are read through resMan, which reads through its own
   * source: `blue.paths`, or a host's.
   * @type {import("../blue/interfaces/IBluePaths.js").IBluePaths}
   */
  paths = blue.paths;

  /** The factory the door calls. */
  factory = new EveSOF();

  /** The live updater, over the same factory. */
  _updater = new CjsSOFUpdater(this.factory);

  /** Full mode retains the single LoadData promise and the installed catalogue it resolves to. */
  _dataLoad = null;

  /**
   * Sets the door up. It loads nothing, so nothing waits on the SOF: `LoadData` prewarms, and otherwise each door
   * loads what it needs on its first call.
   *
   * @returns {Promise<CjsLibrarySOF>} This door.
   */
  async Initialize()
  {
    return this;
  }

  /**
   * Loads the SOF data every door needs first. Full mode installs data.black with Carbon's `LoadData`, once: a call
   * during or after that load answers the same load. Lazy mode reads generic.black and its generic wreck materials
   * when the manager lacks them. Missing data follows Carbon: `LoadData` logs and installs nothing, and an
   * unreadable generic.black leaves the empty generic record, read again by the next call.
   *
   * @adapted browser async I/O: Carbon's EveSOFDataMgr::LoadData (EveSOFDataMgr.cpp:592-610) reads synchronously; here the read is awaited, made once and shared, and lazy mode reads the generic record alone.
   * @returns {Promise<void>}
   */
  async LoadData()
  {
    if (!this.lazyData)
    {
      this._dataLoad ??= this._LoadCatalogue();
      await this._dataLoad;
      return;
    }

    const dataMgr = this.factory.dataMgr;
    if (!dataMgr.HasGenericData()) dataMgr.UpdateGeneric(await this._LoadObject(`${BASE_PATH}/generic.black`));
    const { genericWreckMaterialData } = EveSOFDataGeneric.generateGenericData(dataMgr.GetGenericData());
    await Promise.all(Array.from(genericWreckMaterialData.materialNames.values(),
      name => this._Need("material", name)));
  }

  /**
   * Builds the space object a DNA names, after fetching its records. Needs the whole of Blue, as the factory's
   * `BuildFromDNA` does; `BuildValuesFromDNA` gives the values.
   *
   * @param {string} dnaString The DNA.
   * @param {object} [options={}] The factory's build options.
   * @returns {Promise<?object>} The space object, or null when the DNA builds nothing.
   */
  async BuildFromDNA(dnaString, options = {})
  {
    await this._FetchDna(dnaString);
    return this.factory.BuildFromDNA(dnaString, options);
  }

  /**
   * Builds the model values a DNA names, after fetching its records.
   *
   * @param {string} dnaString The DNA.
   * @param {object} [options={}] The factory's build options.
   * @returns {Promise<?object>} The values, or null when the DNA builds nothing.
   */
  async BuildValuesFromDNA(dnaString, options = {})
  {
    await this._FetchDna(dnaString);
    return this.factory.BuildValuesFromDNA(dnaString, options);
  }

  /**
   * Builds a modular hull into an existing space object, after fetching the hull's records (EveSOF::BuildChild).
   *
   * @param {object} owner The space object.
   * @param {string} dnaString The hull's DNA.
   * @param {number} partTag The part's tag.
   * @param {ArrayLike<number>} scale The part's scale; a negative axis mirrors it.
   * @param {ArrayLike<number>} rotation The part's rotation quaternion.
   * @param {ArrayLike<number>} translation The part's position.
   * @param {object} [options={}] The factory's build options.
   * @returns {Promise<boolean>} Whether the hull was built in.
   */
  async BuildChild(owner, dnaString, partTag, scale, rotation, translation, options = {})
  {
    await this._FetchDna(dnaString);
    return this.factory.BuildChild(owner, dnaString, partTag, scale, rotation, translation, options);
  }

  /**
   * Updates a live object built from DNA to another DNA in place, after fetching the records of both. Ours: the
   * live updater, `CjsSOFUpdater.UpdateFromDNA`.
   *
   * @param {object} object The live object, holding its DNA.
   * @param {string} newDna The DNA to update it to.
   * @param {object} [options={}] The original build options.
   * @param {Function} [isCurrent] The caller's check that the object still wants the update.
   * @returns {Promise<boolean|null>} As `CjsSOFUpdater.UpdateFromDNA`: true when a member changed, false for no
   *   changes or superseded work, null when the caller must rebuild.
   */
  async UpdateFromDNA(object, newDna, options = {}, isCurrent = () => true)
  {
    await Promise.all([ this._FetchDna(object.dna), this._FetchDna(newDna) ]);
    return this._updater.UpdateFromDNA(object, newDna, options, isCurrent);
  }

  /**
   * Carbon's slow DNA validation (EveSOF::ValidateDNA), after fetching the DNA's records.
   *
   * @param {string} dnaString The DNA.
   * @returns {Promise<boolean>} Whether the DNA is valid.
   */
  async ValidateDNA(dnaString)
  {
    await this._FetchDna(dnaString);
    return this.factory.ValidateDNA(dnaString);
  }

  /**
   * Applies the turret material a DNA's faction gives (EveSOF::SetupTurretMaterialFromDNA), after fetching the
   * DNA's records.
   *
   * @param {object} turretSet The turret set.
   * @param {string} dnaString The parent's DNA.
   * @returns {Promise<void>}
   */
  async SetupTurretMaterialFromDNA(turretSet, dnaString)
  {
    await this._FetchDna(dnaString);
    await this.factory.SetupTurretMaterialFromDNA(turretSet, dnaString);
  }

  /**
   * Applies a faction's turret material (EveSOF::SetupTurretMaterialFromFaction), after fetching the faction.
   *
   * @param {object} turretSet The turret set.
   * @param {string} factionName The faction's name.
   * @returns {Promise<void>}
   */
  async SetupTurretMaterialFromFaction(turretSet, factionName)
  {
    await this._FetchFaction(factionName);
    await this.factory.SetupTurretMaterialFromFaction(turretSet, factionName);
  }

  /**
   * Applies a faction's turret material to a child turret (EveSOF::SetupChildTurretMaterialFromFaction), after
   * fetching the faction.
   *
   * @param {object} childTurret The child turret.
   * @param {string} factionName The faction's name.
   * @returns {Promise<void>}
   */
  async SetupChildTurretMaterialFromFaction(childTurret, factionName)
  {
    await this._FetchFaction(factionName);
    await this.factory.SetupChildTurretMaterialFromFaction(childTurret, factionName);
  }

  /**
   * Returns the generic record installed by LoadData, or null when it could not be read.
   *
   * @param {import("#exposure/CjsBlueClassesGraph").CjsBlueClassesGraphOptions} [options={}] As `FetchHull`.
   * @returns {Promise<?object>} Generic values with the caller's GetValues options, or null.
   */
  async FetchGeneric(options = {})
  {
    await this.LoadData();
    const dataMgr = this.factory.dataMgr;
    if (!dataMgr.HasGenericData()) return null;
    return dataMgr.GetGenericData().GetValues({ skipGUIDs: true, ...options });
  }

  /**
   * Returns hull values from data.black or, in lazy mode, from the requested file.
   *
   * @param {string} name The catalogue key in full mode or the file name in lazy mode.
   * @param {import("#exposure/CjsBlueClassesGraph").CjsBlueClassesGraphOptions} [options={}] GetValues
   *   options; `skipGUIDs` defaults to true.
   * @returns {Promise<?object>} The record's values, or null if unavailable.
   */
  FetchHull(name, options = {})
  {
    return this._FetchValues("hull", name, options);
  }

  /**
   * Returns faction values from data.black or, in lazy mode, from the requested file.
   *
   * @param {string} name The catalogue key in full mode or the file name in lazy mode.
   * @param {import("#exposure/CjsBlueClassesGraph").CjsBlueClassesGraphOptions} [options={}] As `FetchHull`.
   * @returns {Promise<?object>} The record's values, or null if unavailable.
   */
  FetchFaction(name, options = {})
  {
    return this._FetchValues("faction", name, options);
  }

  /**
   * Returns race values from data.black or, in lazy mode, from the requested file.
   *
   * @param {string} name The catalogue key in full mode or the file name in lazy mode.
   * @param {import("#exposure/CjsBlueClassesGraph").CjsBlueClassesGraphOptions} [options={}] As `FetchHull`.
   * @returns {Promise<?object>} The record's values, or null if unavailable.
   */
  FetchRace(name, options = {})
  {
    return this._FetchValues("race", name, options);
  }

  /**
   * Returns material values from data.black or, in lazy mode, from the requested file.
   *
   * @param {string} name The catalogue key in full mode or the file name in lazy mode.
   * @param {import("#exposure/CjsBlueClassesGraph").CjsBlueClassesGraphOptions} [options={}] As `FetchHull`.
   * @returns {Promise<?object>} The record's values, or null if unavailable.
   */
  FetchMaterial(name, options = {})
  {
    return this._FetchValues("material", name, options);
  }

  /**
   * Returns pattern values from data.black or, in lazy mode, from the requested file.
   *
   * @param {string} name The catalogue key in full mode or the file name in lazy mode.
   * @param {import("#exposure/CjsBlueClassesGraph").CjsBlueClassesGraphOptions} [options={}] As `FetchHull`.
   * @returns {Promise<?object>} The record's values, or null if unavailable.
   */
  FetchPattern(name, options = {})
  {
    return this._FetchValues("pattern", name, options);
  }

  /**
   * Returns layout values from data.black or, in lazy mode, from the requested file.
   *
   * @param {string} name The catalogue key in full mode or the file name in lazy mode.
   * @param {import("#exposure/CjsBlueClassesGraph").CjsBlueClassesGraphOptions} [options={}] As `FetchHull`.
   * @returns {Promise<?object>} The record's values, or null if unavailable.
   */
  FetchLayout(name, options = {})
  {
    return this._FetchValues("layout", name, options);
  }

  /**
   * The hull names: in full mode the manager's, in lazy mode the hull folder's.
   *
   * @returns {Promise<string[]>} The names, sorted.
   */
  FetchHullNames()
  {
    return this._FetchNames("hull");
  }

  /**
   * The faction names: in full mode the manager's, in lazy mode the faction folder's.
   *
   * @returns {Promise<string[]>} The names, sorted.
   */
  FetchFactionNames()
  {
    return this._FetchNames("faction");
  }

  /**
   * The race names: in full mode the manager's, in lazy mode the race folder's.
   *
   * @returns {Promise<string[]>} The names, sorted.
   */
  FetchRaceNames()
  {
    return this._FetchNames("race");
  }

  /**
   * The material names: in full mode the manager's, in lazy mode the material folder's.
   *
   * @returns {Promise<string[]>} The names, sorted.
   */
  FetchMaterialNames()
  {
    return this._FetchNames("material");
  }

  /**
   * The pattern names: in full mode the manager's, in lazy mode the pattern folder's.
   *
   * @returns {Promise<string[]>} The names, sorted.
   */
  FetchPatternNames()
  {
    return this._FetchNames("pattern");
  }

  /**
   * The layout names: in full mode the manager's, in lazy mode the layout folder's.
   *
   * @returns {Promise<string[]>} The names, sorted.
   */
  FetchLayoutNames()
  {
    return this._FetchNames("layout");
  }

  /**
   * Installs data.black once and retains the same root for authored values. A second LoadObject
   * could reuse the reader but would build the whole graph again (BlueResMan.cpp:722-786).
   *
   * @adapted The door keeps the object passed to SetData (EveSOFDataMgr.cpp:592-610) for full-mode lookups.
   * @returns {Promise<?EveSOFData>} The installed catalogue, or null if it could not be loaded.
   */
  async _LoadCatalogue()
  {
    CcpLog.CCP_LOGNOTICE("SOF: start loading data from: %s", CjsLibrarySOF.dataPath);
    const data = BeClasses.DynamicCast(await this._LoadObject(CjsLibrarySOF.dataPath), EveSOFData);
    if (!data)
    {
      CcpLog.CCP_LOGERR("Couldn't find SOF db data resource file %s or it is not of correct type!", CjsLibrarySOF.dataPath);
      return null;
    }
    if (!this.factory.dataMgr.SetData(data))
    {
      CcpLog.CCP_LOGERR("resource set SOF db data resource file: %s", CjsLibrarySOF.dataPath);
      return null;
    }
    return data;
  }

  /**
   * Looks up an authored record in the installed catalogue by its exact name.
   *
   * @param {string} kind One of the six named record kinds.
   * @param {string} name Exact record name.
   * @returns {Promise<?object>} The matching record, or null.
   */
  async _FetchPublished(kind, name)
  {
    const data = await this._dataLoad;
    if (!data) return null;
    for (const record of data[kind])
    {
      if (record.name === name) return record;
    }
    return null;
  }

  /**
   * Full mode finds the named record in data.black. Lazy mode reads and installs the named file.
   *
   * @param {string} kind A record kind (`KINDS`).
   * @param {string} name The catalogue key in full mode or the file name in lazy mode.
   * @param {object} options GetValues options.
   * @returns {Promise<?object>} The values, or null.
   */
  async _FetchValues(kind, name, options)
  {
    await this.LoadData();
    const record = this.lazyData ? await this._Fetch(kind, name) : await this._FetchPublished(kind, name);
    return record === null ? null : record.GetValues({ skipGUIDs: true, ...options });
  }

  /**
   * One kind's names, after `LoadData`. Full mode answers the manager's names. Lazy mode lists the kind's folder
   * through `paths` without reading a file: each file stem with its case preserved, as installed by `_Fetch`.
   * Async, as names from later sources need not come from `paths`.
   *
   * @param {string} kind A record kind (`KINDS`).
   * @returns {Promise<string[]>} The names, sorted.
   */
  async _FetchNames(kind)
  {
    await this.LoadData();
    if (!this.lazyData) return this.factory.dataMgr[KINDS[kind].list]();

    const names = [];
    for (const entry of this.paths.GetDirectoryContents(`${BASE_PATH}/${KINDS[kind].directory}`))
    {
      const match = RECORD_FILE.exec(entry);
      if (match === null) continue;
      names.push(match[1]);
    }
    return names.sort((left, right) => left.localeCompare(right));
  }

  /**
   * Fetches what a DNA request needs: `LoadData`'s data, and in lazy mode what the DNA names that the manager lacks:
   * hulls, faction (with what it names), race, the `material` command's materials, the `pattern` command's pattern
   * and materials, and each layout. The names come from `EveSOFDNA.parse`, the grammar the factory's Setup reads them
   * with; a DNA that does not parse names nothing.
   *
   * @param {string} dnaString The DNA.
   * @returns {Promise<void>}
   */
  async _FetchDna(dnaString)
  {
    if (!this.lazyData) return this.LoadData();
    const parsed = EveSOFDNA.parse(dnaString);
    if (parsed.parseError !== null) return;

    const pattern = parsed.commands.get("pattern") ?? [];
    const visited = new Set();
    await Promise.all([
      this.LoadData(),
      ...parsed.hullNames.map(name => this._Need("hull", name)),
      this._NeedFaction(parsed.factionName),
      this._Need("race", parsed.raceName),
      ...(parsed.commands.get("material") ?? []).map(name => this._Need("material", name)),
      ...pattern.slice(0, 1).map(name => this._Need("pattern", name)),
      ...pattern.slice(1).map(name => this._Need("material", name)),
      ...(parsed.commands.get("layout") ?? []).map(name =>
        this._NeedLayout(name, parsed.factionName, parsed.raceName, visited))
    ]);
  }

  /**
   * Fetches what a faction request needs: `LoadData`'s data, and in lazy mode the faction as `_NeedFaction` does.
   *
   * @param {string} name The faction's name.
   * @returns {Promise<void>}
   */
  async _FetchFaction(name)
  {
    if (!this.lazyData) return this.LoadData();
    await Promise.all([ this.LoadData(), this._NeedFaction(name) ]);
  }

  /**
   * Fetches a faction the manager lacks, then what the build reads through it: its default pattern, its default
   * pattern materials and its area materials (EveSOFDNA.cpp:1296-1316, :1343-1349, :1521).
   *
   * @param {string} name The faction's name.
   * @returns {Promise<void>}
   */
  async _NeedFaction(name)
  {
    await this._Need("faction", name);
    const faction = this.factory.dataMgr.GetFactionData(name);
    if (faction === null) return;

    const { areaMaterials } = EveSOFDataFaction.generateFactionData(faction);
    await Promise.all([
      this._Need("pattern", faction.defaultPatternName),
      this._Need("material", faction.defaultPatternLayer1MaterialName),
      this._Need("material", faction.defaultPatternLayer2MaterialName),
      ...Array.from(areaMaterials.materialNames.values(), material => this._Need("material", material))
    ]);
  }

  /**
   * Fetches a layout the manager lacks, then what each of its placements names. A layout is walked once per
   * faction and race it is built with.
   *
   * @param {string} name The layout's name.
   * @param {string} factionName The faction its placements inherit.
   * @param {string} raceName The race its placements inherit.
   * @param {Set<string>} visited The layouts this request has walked, keyed `name:faction:race`.
   * @returns {Promise<void>}
   */
  async _NeedLayout(name, factionName, raceName, visited)
  {
    const key = `${name}:${factionName}:${raceName}`;
    if (name === "" || visited.has(key)) return;
    visited.add(key);

    await this._Need("layout", name);
    const layout = this.factory.dataMgr.GetLayoutData(name);
    if (layout === null) return;
    await this._NeedPlacements(layout.placements, factionName, raceName, visited);
  }

  /**
   * Fetches what each placement's descriptor names, through groups, as Carbon's Setup reads a descriptor
   * (EveSOFDNA.cpp:339-450): its hulls, its faction and race or the parent's when empty, its materials, its
   * pattern and its nested layout.
   *
   * @param {ArrayLike<object>} placements The layout record's placements.
   * @param {string} factionName The parent's faction.
   * @param {string} raceName The parent's race.
   * @param {Set<string>} visited As `_NeedLayout`.
   * @returns {Promise<void>}
   */
  async _NeedPlacements(placements, factionName, raceName, visited)
  {
    await Promise.all(Array.from(placements, async placement =>
    {
      // A group, or a bucket, which the layout unpacks as one (EveSOFDataLayout.generateLayoutData, CE-358).
      if (BeClasses.DynamicCast(placement, EveSOFDataHullExtensionPlacementGroup) !== null
        || BeClasses.DynamicCast(placement, EveSOFDataHullExtensionBucket) !== null)
      {
        await this._NeedPlacements(placement.placements, factionName, raceName, visited);
        return;
      }

      // A placement without a descriptor names nothing.
      if (BeClasses.DynamicCast(placement, EveSOFDataHullExtensionPlacement) === null) return;
      const descriptor = placement.descriptor;
      if (descriptor === null) return;
      const faction = descriptor.faction || factionName;
      const race = descriptor.race || raceName;
      await Promise.all([
        ...descriptor.hull.split(";").map(name => this._Need("hull", name)),
        this._NeedFaction(faction),
        this._Need("race", race),
        this._Need("material", descriptor.material1),
        this._Need("material", descriptor.material2),
        this._Need("material", descriptor.material3),
        this._Need("material", descriptor.material4),
        this._Need("pattern", descriptor.pattern)
      ]);
      await this._NeedLayout(descriptor.layout, faction, race, visited);
    }));
  }

  /**
   * Fetches a record the manager lacks. An empty name and Carbon's "none" (EveSOFDNA.cpp:125-128) name nothing.
   *
   * @param {string} kind A record kind (`KINDS`).
   * @param {string} name The record's name.
   * @returns {Promise<void>}
   */
  async _Need(kind, name)
  {
    if (name === "" || name === "none" || this.factory.dataMgr[KINDS[kind].has](name)) return;
    await this._Fetch(kind, name);
  }

  /**
   * Reads one record file through resMan and installs the record with the manager's `Update*` under the file name it
   * was read by, as Carbon's `Update*(name, data)` keys by the caller's name (EveSOFDataMgr.cpp:363-512). The file is
   * the exact name in the kind's folder. Path normalization does not change the manager's key.
   *
   * @param {string} kind A record kind (`KINDS`).
   * @param {string} name Exact file stem in the record folder.
   * @returns {Promise<?object>} The record, or null for a file resMan cannot read.
   */
  async _Fetch(kind, name)
  {
    const record = await this._LoadObject(`${BASE_PATH}/${KINDS[kind].directory}/${name}.black`);
    if (record === null) return null;

    this.factory.dataMgr[KINDS[kind].update](name, record);
    return record;
  }

  /**
   * One file's object through resMan's LoadObject, as Carbon's EveSOFDataMgr::LoadData reads its file
   * (EveSOFDataMgr.cpp:592-605).
   *
   * @param {string} path The file's res path.
   * @returns {Promise<?object>} The object, or null for a file resMan cannot read.
   */
  _LoadObject(path)
  {
    return blue.resMan.LoadObject(path);
  }

}
