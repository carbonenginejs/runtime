import { meta } from "#schema";
import { normalizeResourcePath } from "#utils/path";
import { isPlainObject } from "#exposure/type";
import { EveSOFData } from "./EveSOFData.js";
import { EveSOFDataFaction } from "./faction/EveSOFDataFaction.js";
import { EveSOFDataGeneric } from "./generic/EveSOFDataGeneric.js";
import { EveSOFDataHull } from "./hull/EveSOFDataHull.js";
import { EveSOFDataLayout } from "./layout/EveSOFDataLayout.js";
import { EveSOFDataPattern } from "./pattern/EveSOFDataPattern.js";
import { EveSOFDataRace } from "./race/EveSOFDataRace.js";
import { EveSOFDataMaterial } from "./shared/EveSOFDataMaterial.js";
import * as CcpLog from "#logging";
import { blue } from "#blue";


const DEFAULT_BASE_PATH = "res:/dx9/model/spaceobjectfactory";
const GENERIC_FILE_NAME = "generic.black";
const NONE = "none";
const OPTIONAL_LAYOUT = Symbol("optional layout catalog");
// A record file as a folder lists it: stored .black, which the remote file system lists as .red (Carbon).
const RECORD_FILE = /^([^/]+)\.(?:black|red)$/iu;
const CATALOGS = {
  hull: {
    directory: "hulls",
    has: "HasHullData",
    update: "UpdateHull",
    type: EveSOFDataHull
  },
  faction: {
    directory: "factions",
    has: "HasFactionData",
    update: "UpdateFaction",
    type: EveSOFDataFaction
  },
  race: {
    directory: "races",
    has: "HasRaceData",
    update: "UpdateRace",
    type: EveSOFDataRace
  },
  material: {
    directory: "materials",
    has: "HasMaterialData",
    update: "UpdateMaterial",
    type: EveSOFDataMaterial
  },
  pattern: {
    directory: "patterns",
    has: "HasPatternData",
    update: "UpdatePattern",
    type: EveSOFDataPattern
  },
  layout: {
    directory: "layouts",
    has: "HasLayoutData",
    update: "UpdateLayout",
    type: EveSOFDataLayout
  }
};

/**
 * How a record is loaded.
 *
 * @typedef {object} CjsSofLoadOptions
 * @property {boolean} [force=false] Fetch the record again and replace the one installed.
 * @property {?AbortSignal} [signal=null] Passed to the source with the read.
 */

/**
 * A record fetch's options: how the record is loaded, and the GetValues options its values are written with
 * (`skipGUIDs` defaults to true).
 *
 * @typedef {CjsSofLoadOptions & import("#exposure/CjsBlueClassesGraph").CjsBlueClassesGraphOptions} CjsSofFetchOptions
 */

/**
 * Builds and grows one serializable partial SOF catalog from individual Black
 * records, publishing each decoded record into an EveSOFDataMgr.
 *
 * It reads each file through resMan (`blue.resMan.LoadObject`), as Carbon's EveSOFDataMgr::LoadData reads
 * data.black (EveSOFDataMgr.cpp:592-605), unless it is given its own `source` (tools-core, which serves
 * several builds). It boots `generic.black` (and the generic wreck materials) once, then
 * fetches only the records a DNA string needs: hulls, faction, race,
 * materials, patterns, the faction's default pattern and materials, and the
 * nested layout closure. Each record reaches the manager through its Carbon
 * `Update*` method and is kept in `data`, which `GetData` hands out to be saved.
 * The `Fetch[Kind]` methods answer a record's values; the records stay inside.
 * Concurrent requests for one named record share a single in-flight
 * operation; `{ force: true }` fetches and replaces a record already
 * installed. A failed or rejected record rejects the request; no guessed or
 * empty value is installed in its place.
 *
 * SOF DATA THE FILE INDEX DOES NOT LIST is absent, not an error. Carbon reads
 * all its SOF data from the monolithic data.black and asks for each object by
 * name, and an unknown name is simply nullptr (EveSOFDataMgr::GetHullData and
 * its siblings, EveSOFDataMgr.cpp:201-333). Shipped SOF data names objects
 * that do not exist: the faction `lavatiger` names the material
 * `rock_lightgray_sand` (the file is `rock_lightgrey_sand`), and a layout can
 * name a hull its build lacks (`deathless_hangar` names `mmipr_xl_01a`).
 * Reading per file, such a name would be a failed fetch. So with an `exists`
 * probe (the host's file index: BePaths FileExists) SOF data the index lacks
 * resolves to null without a read, logged once per name. A listed object
 * whose fetch fails still rejects, and without a probe nothing changes. The
 * probe may be asynchronous, like EveSOF resources.exists. The once-per-name
 * warning is a custom lazy-fetch diagnostic; Carbon's lookups are silent.
 *
 * A FILE CAN HOLD A RECORD OF ANOTHER NAME (hulls/shoe01_t1.black holds
 * shoe_t1). Carbon keys each record by its own name (EveSOFDataMgr::
 * LoadHullData and the rest key m_hullData by m_name), so asked for the file's
 * name the record publishes under its own name, the file's name answers null as
 * an unknown name does, and the folder listing names the record from then on.
 * A record whose file has not been read is not known by its own name. A file
 * resMan cannot read (LoadObject's null) is an unknown name too: null.
 */
@meta.define("CjsSofLibraryBuilder")
export class CjsSofLibraryBuilder
{

  /** The EveSOFDataMgr the built records go into, set at construction. */
  _dataMgr = null;

  /** Reads a record file by resource path: the source given at construction, or resMan's LoadObject. */
  _readObject = null;

  /** The record reads in flight, keyed `kind:name`, so a second request shares the first. */
  _pending = new Map();

  /** Failed source reads, keyed by their resource paths; cleared on successful retry. */
  _loadErrors = new Map();

  /**
   * Returns resource failures without changing the source resource's error state.
   *
   * @returns {Array<{path: string, error: *}>} One entry per failed read on record: its res path and its error.
   */
  GetLoadErrors()
  {
    return Array.from(this._loadErrors, ([path, error]) => ({ path, error }));
  }

  /** The boot in flight or done (the generic record and its materials), or null before the first. */
  _bootOperation = null;

  /** True only after the generic record and its dependent materials are ready. */
  _bootComplete = false;

  /** Replacing a catalog invalidates publication from older asynchronous reads. */
  _dataRevision = 0;

  /** Failed forced generic/material refreshes remain required until readiness succeeds. */
  _forceGenericRefresh = false;

  /** The host's file-existence probe, or null (no absence rule). */
  _exists = null;

  /** SOF data already reported absent, keyed `kind:name`, so each name is logged once. */
  _absentReported = new Set();

  /** The paths service ListRecordNames lists through, or null for `blue.paths`. */
  _paths = null;

  /** Record names learned from files that hold another name, keyed `kind:fileName`. */
  _recordNames = new Map();

  /**
   * Creates a lazy catalog around one exact manager.
   *
   * @param {object} options
   * @param {EveSOFDataMgr} options.dataMgr The manager receiving each record.
   * @param {object|null} [options.data=null] A partial catalogue to start from.
   * @param {Function|null} [options.source=null] `(path, context) => Promise<object>` answering the object a file
   *   holds, or its plain values, which are built through the record's class; null reads through
   *   `blue.resMan.LoadObject`.
   * @param {string} [options.basePath] The space-object-factory folder.
   * @param {Function|null} [options.exists=null] The SOF data existence probe (see the class comment).
   * @param {object|null} [options.paths=null] The paths service ListRecordNames lists folders through; null is `blue.paths`.
   */
  constructor({
    dataMgr,
    data = null,
    source = null,
    basePath = DEFAULT_BASE_PATH,
    exists = null,
    paths = null
  } = {})
  {
    if (source !== null && typeof source !== "function")
    {
      throw new TypeError("CjsSofLibraryBuilder source must be a function returning the object a file holds, or null for resMan.");
    }

    this._dataMgr = dataMgr;
    this.basePath = normalizeResourcePath(basePath).replace(/\/+$/u, "");
    if (!this.basePath)
    {
      throw new TypeError("CjsSofLibraryBuilder basePath must be a non-empty resource path.");
    }
    if (exists !== null && typeof exists !== "function")
    {
      throw new TypeError("CjsSofLibraryBuilder exists must be a function (path) => boolean or Promise<boolean>, or null.");
    }
    this._exists = exists;
    this._paths = paths;
    this.data = new EveSOFData();
    this._readObject = source ?? (path => blue.resMan.LoadObject(path));
    if (data !== null) this.SetData(data);
  }

  /** Space-object-factory resource directory containing generic and named catalogs. */
  basePath = DEFAULT_BASE_PATH;

  /** The mutable partial source catalog: installed by SetData, handed out by GetData. */
  data = null;

  /**
   * Returns the exact manager receiving normalized catalog updates.
   *
   * @returns {EveSOFDataMgr} The manager given at construction.
   */
  GetDataManager()
  {
    return this._dataMgr;
  }

  /**
   * Replaces the partial source catalog and rebuilds the manager from it.
   * Custom: async readiness is rechecked because a partial source may omit
   * materials referenced by generic data.
   *
   * @param {object} data An EveSOFData-shaped catalogue: an array per record kind and a `generic` record. A record
   *   given as plain values is built through its class.
   * @returns {this} This builder.
   */
  SetData(data)
  {
    if (!data || typeof data !== "object" || Array.isArray(data))
    {
      throw new TypeError("CjsSofLibraryBuilder data must be an EveSOFData-shaped object.");
    }

    const catalog = new EveSOFData();
    const kinds = Object.keys(CATALOGS);
    for (let i = 0; i < kinds.length; i++)
    {
      const kind = kinds[i];
      const values = data[kind] ?? [];
      if (!Array.isArray(values))
      {
        throw new TypeError(`CjsSofLibraryBuilder data.${kind} must be an array.`);
      }
      catalog[kind] = values.map(value => buildRecord(CATALOGS[kind].type, value));
    }
    catalog.generic = data.generic ? buildRecord(EveSOFDataGeneric, data.generic) : null;
    if (!catalog.generic)
    {
      throw new TypeError("CjsSofLibraryBuilder data requires generic SOF data.");
    }
    // The manager clears its tables before validating replacement entries.
    // Invalidate readiness first, even if that replacement is rejected.
    this._dataRevision++;
    this._pending.clear();
    this._loadErrors.clear();
    this._bootOperation = null;
    this._bootComplete = false;
    this._forceGenericRefresh = false;
    if (!this._dataMgr.SetData(catalog))
    {
      throw new TypeError("CjsSofLibraryBuilder could not install the supplied SOF catalog.");
    }
    this.data = catalog;
    return this;
  }

  /**
   * Returns the catalog this builder holds, for caching or caller-managed transport: its GetValues, every object
   * with its `_type`, which is what lets the saved data build it again. Session guids are left out unless the
   * caller passes `skipGUIDs: false`.
   *
   * @adapted Carbon's GetData returns the data an object holds (trinity/shadercompiler/EffectData.h:182); this returns a detached copy as plain data, so a caller cannot change the catalog through it.
   * @param {import("#exposure/CjsBlueClassesGraph").CjsBlueClassesGraphOptions} [options={}] GetValues options; `skipGUIDs` defaults to true.
   * @returns {object} The catalog as plain data, which SetData takes back once built into an EveSOFData.
   */
  GetData(options = {})
  {
    return this.data.GetValues({ skipGUIDs: true, ...options });
  }

  /**
   * Loads generic.black once and publishes it as the manager's generic data, with its material dependencies
   * (`EnsureGeneric`).
   *
   * @param {CjsSofLoadOptions} [options={}] How the generic record is loaded.
   * @returns {Promise<this>} This builder, once generic data is ready.
   */
  async InitializeAsync(options = {})
  {
    await this.EnsureGeneric(options);
    return this;
  }

  /**
   * Ensures generic.black and its material dependencies are ready together.
   * Custom: Carbon loads one monolithic catalog; per-file JS acquisition must
   * join the complete dependency operation and retry failed material reads.
   *
   * @param {CjsSofLoadOptions} [options={}] How the generic record is loaded; `force` reads it again.
   * @returns {Promise<object>} The generic record, once it and its materials are ready.
   */
  EnsureGeneric(options = {})
  {
    const force = requireForceOption(options) || this._forceGenericRefresh;
    // Publishing generic data precedes its material fetches. Every external
    // caller must join that whole operation, including during forced refresh.
    if (this._bootOperation && (!force || !this._bootComplete)) return this._bootOperation;

    const revision = this._dataRevision;
    const path = `${this.basePath}/${GENERIC_FILE_NAME}`;
    const reuse = !force && this._dataMgr.HasGenericData();
    this._bootComplete = false;
    if (force) this._forceGenericRefresh = true;
    const operation = (reuse
      ? Promise.resolve(this.data.generic ?? this._dataMgr.GetGenericData())
      : this._Read(path, {
        kind: "generic",
        name: "generic",
        role: "sofCatalog",
        signal: options.signal ?? null
      })).then(async value =>
    {
      if (revision !== this._dataRevision) throw new Error(`SOF catalog replaced while loading: ${path}`);
      if (!value || typeof value !== "object" || Array.isArray(value))
      {
        throw new TypeError(`SOF generic catalog did not contain an object: ${path}`);
      }
      if (!reuse && !this._dataMgr.UpdateGeneric(value))
      {
        throw new TypeError(`SOF manager rejected generic catalog data: ${path}`);
      }
      this.data.generic = value;
      await this._EnsureGenericDependencies({ ...options, force: this._forceGenericRefresh });
      if (revision !== this._dataRevision) throw new Error(`SOF catalog replaced while loading: ${path}`);
      if (this._bootOperation === operation)
      {
        this._bootComplete = true;
        this._forceGenericRefresh = false;
      }
      return value;
    });
    this._bootOperation = operation;
    operation.catch(() =>
    {
      if (this._bootOperation === operation) this._bootOperation = null;
    });
    return operation;
  }

  /**
   * Ensures the complete named-catalog closure required by one DNA string: generic data, the DNA's hulls,
   * faction, race, materials and pattern, the faction's materials and default pattern, then each layout the DNA
   * names with every record its placements name.
   *
   * @param {string} dnaString The SOF DNA string.
   * @param {CjsSofLoadOptions} [options={}] How the records are loaded.
   * @returns {Promise<this>} This builder, once every record is fetched.
   */
  async EnsureFromDNA(dnaString, options = {})
  {
    await this.EnsureGeneric(options);
    const requirements = CjsSofLibraryBuilder.ParseDnaRequirements(dnaString);
    await Promise.all([
      Promise.all(requirements.hulls.map(name => this._FetchNamed("hull", name, options))),
      this._FetchNamed("faction", requirements.faction, options),
      this._FetchNamed("race", requirements.race, options),
      Promise.all(requirements.materials.map(name => this._FetchNamed("material", name, options))),
      Promise.all(requirements.patterns.map(name => this._FetchNamed("pattern", name, options)))
    ]);
    await this._EnsureFactionDependencies(requirements.faction, options);

    const layoutContext = {
      faction: requirements.faction,
      race: requirements.race
    };
    const visitedLayouts = new Set();
    await Promise.all(requirements.layouts.map(name =>
      this._EnsureLayout(name, layoutContext, visitedLayouts, options)));
    return this;
  }

  /**
   * Fetches one hull record, unless it is installed, and answers its values.
   *
   * @param {string} nameOrPath The record's name, exactly as it is keyed, or its file's res path.
   * @param {CjsSofFetchOptions} [options={}] Load and GetValues options.
   * @returns {Promise<object|null>} The hull's values, or null: an unknown name, or one only the manager holds.
   */
  FetchHull(nameOrPath, options = {})
  {
    return this._FetchValues("hull", nameOrPath, options);
  }

  /**
   * Fetches one faction record, unless it is installed, and answers its values.
   *
   * @param {string} nameOrPath The record's name, exactly as it is keyed, or its file's res path.
   * @param {CjsSofFetchOptions} [options={}] Load and GetValues options.
   * @returns {Promise<object|null>} The faction's values, or null: an unknown name, or one only the manager holds.
   */
  FetchFaction(nameOrPath, options = {})
  {
    return this._FetchValues("faction", nameOrPath, options);
  }

  /**
   * Fetches one race record, unless it is installed, and answers its values.
   *
   * @param {string} nameOrPath The record's name, exactly as it is keyed, or its file's res path.
   * @param {CjsSofFetchOptions} [options={}] Load and GetValues options.
   * @returns {Promise<object|null>} The race's values, or null: an unknown name, or one only the manager holds.
   */
  FetchRace(nameOrPath, options = {})
  {
    return this._FetchValues("race", nameOrPath, options);
  }

  /**
   * Fetches one material record, unless it is installed, and answers its values.
   *
   * @param {string} nameOrPath The record's name, exactly as it is keyed, or its file's res path.
   * @param {CjsSofFetchOptions} [options={}] Load and GetValues options.
   * @returns {Promise<object|null>} The material's values, or null: an unknown or absent name, or one only the manager holds.
   */
  FetchMaterial(nameOrPath, options = {})
  {
    return this._FetchValues("material", nameOrPath, options);
  }

  /**
   * Fetches one pattern record, unless it is installed, and answers its values.
   *
   * @param {string} nameOrPath The record's name, exactly as it is keyed, or its file's res path.
   * @param {CjsSofFetchOptions} [options={}] Load and GetValues options.
   * @returns {Promise<object|null>} The pattern's values, or null: an unknown name, or one only the manager holds.
   */
  FetchPattern(nameOrPath, options = {})
  {
    return this._FetchValues("pattern", nameOrPath, options);
  }

  /**
   * Fetches one layout record, unless it is installed, and answers its values.
   *
   * @param {string} nameOrPath The record's name, exactly as it is keyed, or its file's res path.
   * @param {CjsSofFetchOptions} [options={}] Load and GetValues options.
   * @returns {Promise<object|null>} The layout's values, or null: an unknown name, or one only the manager holds.
   */
  FetchLayout(nameOrPath, options = {})
  {
    return this._FetchValues("layout", nameOrPath, options);
  }

  /**
   * One record's values: the record as `_FetchNamed` fetches it, then its GetValues, every object with its `_type`
   * and JavaScript member keys. Session guids are left out unless the caller passes `skipGUIDs: false`. The values
   * are a detached copy: changing them leaves the record.
   *
   * @param {string} kind A catalogue kind: hull, faction, race, material, pattern or layout.
   * @param {string} nameOrPath The record's name or its file's res path.
   * @param {CjsSofFetchOptions} options Load and GetValues options.
   * @returns {Promise<object|null>} The values, or null: an unknown name, or one only the manager holds.
   */
  async _FetchValues(kind, nameOrPath, options)
  {
    const record = await this._FetchNamed(kind, nameOrPath, options);
    return record === null ? null : record.GetValues({ skipGUIDs: true, ...options });
  }

  /**
   * The record names one section's folder holds, listed through the paths service without reading a file: each
   * record file's name, lowercase, or the record's own name once its file has been read and named it otherwise
   * (`_PublishNamed`). A name not read yet is a candidate: asked for, a file holding another record answers null.
   * Ours: Carbon installs its catalogue whole.
   *
   * @param {string} kind A catalogue kind: hull, faction, race, material, pattern or layout.
   * @returns {string[]} The names, in the folder's order.
   */
  ListRecordNames(kind)
  {
    const paths = this._paths ?? blue.paths;
    const names = [];
    for (const entry of paths.GetDirectoryContents(`${this.basePath}/${CATALOGS[kind].directory}`))
    {
      const match = RECORD_FILE.exec(entry);
      if (!match) continue;
      const file = match[1].toLowerCase();
      names.push(this._recordNames.get(`${kind}:${file}`) ?? file);
    }
    return names;
  }

  /**
   * Parses catalog names from DNA without requiring any catalog to be loaded. The DNA is trimmed and lowercased;
   * a DNA without a hull, faction and race, or with a malformed command, throws.
   *
   * @param {string} dnaString The SOF DNA string.
   * @returns {object} `{ dna, hulls, faction, race, materials, patterns, layouts }`: the lowercased DNA, then the
   *   names it needs. `materials` holds the `material` command's names and the `pattern` command's material
   *   names, `patterns` the pattern command's first name; every list drops empty names, `none` and repeats.
   */
  static ParseDnaRequirements(dnaString)
  {
    const dna = String(dnaString ?? "").trim().toLowerCase();
    const parts = splitCarbon(dna, ":");
    if (parts.length < 3 || !parts[0] || !parts[1] || !parts[2])
    {
      throw new TypeError("SOF lazy loading requires a DNA hull, faction, and race.");
    }

    const commands = new Map();
    for (let index = 3; index < parts.length; index++)
    {
      const command = splitCarbon(parts[index], "?");
      if (command.length !== 2 || !command[0])
      {
        throw new TypeError(`SOF lazy loading received a malformed DNA command: ${parts[index]}`);
      }
      commands.set(command[0], splitCarbon(command[1], ";"));
    }

    const patternArgs = commands.get("pattern") ?? [];
    return {
      dna,
      hulls: freezeNames(splitCarbon(parts[0], ";")),
      faction: normalizeCatalogName(parts[1], "faction"),
      race: normalizeCatalogName(parts[2], "race"),
      materials: freezeNames([
        ...(commands.get("material") ?? []),
        ...patternArgs.slice(1)
      ]),
      patterns: freezeNames(patternArgs.slice(0, 1)),
      layouts: freezeNames(commands.get("layout") ?? [])
    };
  }

  /**
   * Loads, normalizes, and publishes one named catalog record.
   * Custom: per-file async loading and its once-per-name absence warning replace
   * a monolithic catalog; Carbon EveSOFDataMgr.cpp:201-333 returns null silently.
   * Missing SOF data stays absent: a material falls back to the effect's own parameters, and a layout placement
   * whose hull is absent is skipped (EveSOF.cpp:3896-3900).
   * A name the manager holds but this builder does not (installed by `LoadData` or an `Update*` call of its own)
   * is not read again and answers null: the builder answers only its own records.
   *
   * @param {string} kind A catalogue kind: hull, faction, race, material, pattern or layout.
   * @param {string} nameOrPath The record's name, exactly as it is keyed, or its file's res path.
   * @param {CjsSofLoadOptions} options How the record is loaded.
   * @param {boolean} [ensureGeneric=true] Whether to join generic readiness first; false only for the generic
   *   wreck materials, which that readiness itself fetches.
   * @returns {Promise<object|null>} The builder's record, or null.
   */
  async _FetchNamed(kind, nameOrPath, options, ensureGeneric = true)
  {
    const force = requireForceOption(options);
    if (ensureGeneric) await this.EnsureGeneric({ signal: options.signal ?? null });
    const request = normalizeNamedRequest(kind, nameOrPath, this.basePath);
    const config = CATALOGS[kind];
    if (!force && this._dataMgr[config.has](request.name)) return findNamedRecord(this.data[kind], request.name);
    // A file already read holds a record of another name, published under that name.
    const learned = request.isPath ? undefined : this._recordNames.get(`${kind}:${request.name}`);
    if (!force && learned !== undefined && learned !== request.name) return null;

    const revision = this._dataRevision;
    const key = `${kind}:${request.name}`;
    const existing = this._pending.get(key);
    if (existing) return this._ResolveNamedOperation(existing, request.path, options);

    const operation = (async () =>
    {
      // Carbon's Get*Data nullptr: SOF data the index does not list.
      if (this._exists !== null && !await this._exists(request.path))
      {
        if (!this._absentReported.has(key))
        {
          this._absentReported.add(key);
          CcpLog.CCP_LOGWARN_CH(CcpLog.GetModuleChannel("trinity"), "SOF %s %s is not in the file index; it is absent", kind, request.name);
        }
        return null;
      }

      const value = await this._Read(request.path, {
        kind,
        name: request.name,
        role: "sofCatalog",
        signal: options.signal ?? null
      });
      if (revision !== this._dataRevision) throw new Error(`SOF catalog replaced while loading: ${request.path}`);
      return value === null ? null : this._PublishNamed(kind, request, value);
    })();
    this._pending.set(key, operation);
    const clear = () =>
    {
      if (this._pending.get(key) === operation) this._pending.delete(key);
    };
    operation.then(clear, clear);
    return this._ResolveNamedOperation(operation, request.path, options);
  }

  /**
   * Applies optionality per caller, never to the shared pending source read: for an optional layout request
   * whose source read of `path` failed, and was not aborted, it logs the error and answers null; any other
   * failure is rethrown.
   *
   * @param {Promise<object|null>} operation The shared fetch.
   * @param {string} path The record file's res path.
   * @param {CjsSofLoadOptions} options The caller's load options.
   * @returns {Promise<object|null>} The fetched record, or null.
   */
  async _ResolveNamedOperation(operation, path, options)
  {
    try
    {
      return await operation;
    }
    catch (error)
    {
      if (!options[OPTIONAL_LAYOUT] || (options.signal && options.signal.aborted) || error.name === "AbortError"
        || this._loadErrors.get(path) !== error) throw error;
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"),
        "SOF layout resource %s failed to load: %s", path, String(error));
      return null;
    }
  }

  /**
   * Validates one fetched named record and updates the source and manager, under the record's own name.
   * Asked for a file's name that holds another record, it answers null and remembers the record's name.
   *
   * @param {string} kind A catalogue kind: hull, faction, race, material, pattern or layout.
   * @param {{name: string, path: string, isPath: boolean}} request The name asked for, the file's res path, and
   *   whether the request was a path.
   * @param {object} value The record the file holds.
   * @returns {object|null} The record; null when a name was asked for and the record carries another.
   */
  _PublishNamed(kind, request, value)
  {
    if (!value || typeof value !== "object" || Array.isArray(value))
    {
      throw new TypeError(`SOF ${kind} catalog did not contain an object: ${request.path}`);
    }
    // Carbon keys a record by its own name, exactly (EveSOFDataMgr.cpp:377, :664).
    normalizeCatalogName(value.name, `${kind} object name`);
    const name = String(value.name);

    const config = CATALOGS[kind];
    if (!this._dataMgr[config.update](name, value))
    {
      throw new TypeError(`SOF manager rejected ${kind} catalog data: ${request.path}`);
    }
    replaceNamedRecord(this.data[kind], name, value);

    // The folder lists the file by its record's name from now on.
    const file = request.path.slice(request.path.lastIndexOf("/") + 1).replace(/\.black$/iu, "");
    if (name !== file) this._recordNames.set(`${kind}:${file}`, name);
    return request.isPath || name === request.name ? value : null;
  }

  /**
   * Loads every material and default pattern referenced by one faction the manager holds, however it was installed.
   *
   * @param {string} name The faction's name, exactly as it is keyed.
   * @param {CjsSofLoadOptions} options How the records are loaded.
   * @returns {Promise<void>} Resolves once they are fetched; at once for a faction the manager lacks.
   */
  async _EnsureFactionDependencies(name, options)
  {
    const faction = this._dataMgr.GetFactionData(name);
    if (faction === null) return;
    await this._EnsureFactionProjectionDependencies(EveSOFDataFaction.generateFactionData(faction), options);
  }

  /**
   * Acquires dependencies of the exact FactionData passed to turret assembly.
   * Custom: callers can supply edited FactionData independently of the catalog.
   *
   * @param {import("./faction/EveSOFDataFaction.js").FactionData} managedFaction A faction's FactionData
   *   (`EveSOFDataFaction.generateFactionData`).
   * @param {CjsSofLoadOptions} options How the records are loaded.
   * @returns {Promise<void>} Resolves once its materials and default pattern are fetched.
   */
  async _EnsureFactionProjectionDependencies(managedFaction, options)
  {
    await Promise.all([
      ...freezeNames([
        managedFaction.defaultPatternLayer1MaterialName,
        managedFaction.defaultPatternLayer2MaterialName,
        ...managedFaction.areaMaterials.materialNames.values()
      ]).map(name => this._FetchNamed("material", name, options)),
      ...freezeNames([managedFaction.defaultPatternName])
        .map(name => this._FetchNamed("pattern", name, options))
    ]);
  }

  /**
   * Loads generic wreck materials after publishing the generic record. This
   * internal fetch bypasses the generic readiness join to avoid waiting on
   * its own operation; external named fetches always join the complete boot.
   * Custom: per-file acquisition replaces Carbon's monolithic catalog read.
   *
   * @param {CjsSofLoadOptions} options How the materials are loaded.
   * @returns {Promise<void>} Resolves once the materials are fetched.
   */
  async _EnsureGenericDependencies(options)
  {
    const { genericWreckMaterialData } = EveSOFDataGeneric.generateGenericData(this._dataMgr.GetGenericData());
    await Promise.all(freezeNames([
      ...genericWreckMaterialData.materialNames.values()
    ]).map(name => this._FetchNamed("material", name, options, false)));
  }

  /**
   * Loads optional layout catalogs independently. A failed source read remains
   * an error on its own path, while the planner skips invalid extension DNA
   * and retains available siblings. Root requirements never use this policy.
   * Custom: Carbon's monolithic catalog needs no asynchronous per-file boundary.
   *
   * @param {string} layoutName The layout's name.
   * @param {{faction: string, race: string}} context The faction and race a placement uses when it names none.
   * @param {Set<string>} visited Layouts already walked, keyed `layout:faction:race`; a repeat is skipped.
   * @param {CjsSofLoadOptions} options How the records are loaded.
   * @returns {Promise<void>} Resolves once the layout and every record its placements name are fetched.
   */
  async _EnsureLayout(layoutName, context, visited, options)
  {
    const name = normalizeCatalogName(layoutName, "layout");
    const key = `${name}:${context.faction}:${context.race}`;
    if (visited.has(key)) return;
    visited.add(key);

    options = { ...options, [OPTIONAL_LAYOUT]: true };
    // The manager's layout, however it was installed, as the faction's dependencies read the manager's faction.
    await this._FetchNamed("layout", name, options);
    const layout = this._dataMgr.GetLayoutData(name);
    const descriptors = layout === null ? [] : collectLayoutDescriptors(layout.placements);
    for (let i = 0; i < descriptors.length; i++)
    {
      const descriptor = descriptors[i];
      const factionName = optionalCatalogName(descriptor.faction) || context.faction;
      const raceName = optionalCatalogName(descriptor.race) || context.race;
      await Promise.all([
        Promise.all(freezeNames(splitCarbon(String(descriptor.hull ?? "").toLowerCase(), ";"))
          .map(hull => this._FetchNamed("hull", hull, options))),
        this._FetchNamed("faction", factionName, options),
        this._FetchNamed("race", raceName, options),
        Promise.all(freezeNames([
          descriptor.material1,
          descriptor.material2,
          descriptor.material3,
          descriptor.material4
        ]).map(material => this._FetchNamed("material", material, options))),
        Promise.all(freezeNames([descriptor.pattern])
          .map(pattern => this._FetchNamed("pattern", pattern, options)))
      ]);
      await this._EnsureFactionDependencies(factionName, options);
      const nestedLayout = optionalCatalogName(descriptor.layout);
      if (nestedLayout)
      {
        await this._EnsureLayout(nestedLayout, {
          faction: factionName,
          race: raceName
        }, visited, options);
      }
    }
  }

  /**
   * Reads one file through the source and checks what it gave (`normalizeSofObject`): an object, or null for a
   * file it could not read; bytes are refused. A failure is recorded under the path (`GetLoadErrors`) and a
   * success clears it, unless the catalogue was replaced meanwhile.
   *
   * @param {string} path The file's res path.
   * @param {object} context Passed to the source with the read: kind, name, role and abort signal.
   * @returns {Promise<object|null>} The object the file holds, or null.
   */
  async _Read(path, context)
  {
    const revision = this._dataRevision;
    try
    {
      const value = await normalizeSofObject(await this._readObject(path, context), path);
      if (revision !== this._dataRevision) throw new Error(`SOF catalog replaced while loading: ${path}`);
      this._loadErrors.delete(path);
      if (value === null) return null;
      return buildRecord(context.kind === "generic" ? EveSOFDataGeneric : CATALOGS[context.kind].type, value);
    }
    catch (error)
    {
      if (revision === this._dataRevision) this._loadErrors.set(path, error);
      throw error;
    }
  }

}

/**
 * One catalog file as its source gave it: the object resMan built from it, as
 * Carbon's EveSOFDataMgr takes its data from BeResMan->LoadObject
 * (EveSOFDataMgr.cpp:592-610), or null for a file it could not read, as
 * LoadObject answers. SOF never decodes bytes; a source that returns them is
 * refused.
 *
 * @param {*} value What the source returned.
 * @param {string} path The file's res path.
 * @returns {object|null} The catalog object, or null.
 * @throws {TypeError} When the source returned bytes or something that is not an object.
 */
async function normalizeSofObject(value, path)
{
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value) || (value && typeof value.arrayBuffer === "function"))
  {
    throw new TypeError(`SOF catalog source returned bytes for ${path}; load the file through resMan (LoadObject), which reads it into EveSOFData`);
  }
  if (value === null || value === undefined) return null;
  if (typeof value !== "object")
  {
    throw new TypeError(`SOF catalog source returned no object for ${path}`);
  }
  return value;
}

/**
 * A record as SOF keeps it. Plain values, as a source or a caller hands them in, are built through the record's class,
 * so the fields they leave out keep the class's defaults, as resMan's LoadObject builds a record from its file
 * (EveSOFDataMgr.cpp:592-610). A built record is kept as it is.
 *
 * @param {Function} type The record's class.
 * @param {object} value The record, or its plain values.
 * @returns {object} The record.
 */
function buildRecord(type, value)
{
  return isPlainObject(value) ? type.from(value) : value;
}

function normalizeNamedRequest(kind, nameOrPath, basePath)
{
  const text = String(nameOrPath ?? "").trim();
  if (!text) throw new TypeError(`SOF ${kind} name or path must be non-empty.`);
  const isPath = text.includes("/") || /\.black$/iu.test(text);
  const normalizedPath = isPath ? normalizeResourcePath(text) : "";
  const leaf = isPath
    ? normalizedPath.slice(normalizedPath.lastIndexOf("/") + 1).replace(/\.black$/iu, "")
    : text;
  // The record is asked for by name exactly, as Carbon's map is keyed (EveSOFDataMgr.cpp:377, :664); the
  // index names its files lowercase.
  normalizeCatalogName(leaf, kind);
  const name = leaf;
  return {
    name,
    path: isPath
      ? normalizedPath
      : `${basePath}/${CATALOGS[kind].directory}/${name.toLowerCase()}.black`,
    isPath
  };
}

function normalizeCatalogName(value, label)
{
  const name = String(value ?? "").trim().toLowerCase();
  if (!name || name === NONE)
  {
    throw new TypeError(`SOF ${label} must be a non-empty catalog name.`);
  }
  return name;
}

function optionalCatalogName(value)
{
  const name = String(value ?? "").trim().toLowerCase();
  return !name || name === NONE ? "" : name;
}

function freezeNames(values)
{
  return [...new Set((values ?? [])
    .map(optionalCatalogName)
    .filter(Boolean))];
}

function findNamedRecord(values, name)
{
  return values.find(value => value && String(value.name) === name) ?? null;
}

function replaceNamedRecord(values, name, value)
{
  const index = values.findIndex(item => item && String(item.name) === name);
  if (index === -1) values.push(value);
  else values[index] = value;
}

function collectLayoutDescriptors(placements, result = [], visited = new Set())
{
  const list = Array.isArray(placements) ? placements : [];
  for (let i = 0; i < list.length; i++)
  {
    const placement = list[i];
    if (!placement || typeof placement !== "object" || visited.has(placement)) continue;
    visited.add(placement);
    if (placement.descriptor && typeof placement.descriptor === "object")
    {
      result.push(placement.descriptor);
    }
    collectLayoutDescriptors(placement.placements, result, visited);
  }
  return result;
}

function requireForceOption(options)
{
  if (!options || typeof options !== "object" || Array.isArray(options))
  {
    throw new TypeError("SOF catalog load options must be an object.");
  }
  if (options.force !== undefined && typeof options.force !== "boolean")
  {
    throw new TypeError("SOF catalog force option must be a boolean.");
  }
  return options.force === true;
}

function splitCarbon(value, separator)
{
  if (value === "") return [];
  const result = String(value).split(separator);
  if (result[result.length - 1] === "") result.pop();
  return result;
}

