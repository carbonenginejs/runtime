import { EDITFLAGS } from "../consts/blue.js";
import { ClassInfoCompile } from "./ClassInfoCompile.js";
import { VarEntry } from "./VarEntry.js";
// Source: blueexposure/include/BlueTypes.h:378-400 (Be::ClassInfo)
// Source: blueexposure/include/BlueExposureMacrosPython.h:20-67 (ExposeToBlue, EXPOSURE_BEGIN_IMP, EXPOSURE_END_IMPL)
//
// One stored record per constructor, shared by declaration producers and consumers.

/**
 * Where a class's decorator metadata lives: `Symbol.metadata`, which Babel's 2023-11 decorators fall back to
 * `Symbol.for("Symbol.metadata")` for.
 */
const DECORATOR_METADATA_KEY = Symbol.metadata ?? Symbol.for("Symbol.metadata");

/** The slot of a class's pending input on its own decorator metadata object (`ClassInfo.setMetaData`). */
const PENDING_INPUT = Symbol("carbonenginejs.classInfo.pendingInput");

/**
 * What a decorator declares about one member, by JS key, for the class's define to read: the factories' inputs under
 * their own names. Each fact is one decorator's: `type` (`@type.*`), `enum` (`type.enum`, `type.flags`), `ui`
 * (`@meta.ui`), `struct` (`@meta.struct.<DATATYPE>`), `binary` (`type.binary`) and `impl` (`meta.noop` on a field).
 *
 * @typedef {object} PendingMember
 * @property {"member"|"property"} role A plain field is a member; a getter, setter or accessor a property.
 */

/**
 * A class's pending input: what its decorators declared before its define, in ClassInfo's shape. `members` holds
 * each decorated member's facts by JS key; the class's own facts sit beside it (`abstract`, `structureSize`, and a
 * class-level marker's namespace).
 *
 * @typedef {object} PendingInput
 * @property {Object<string, PendingMember>} members The members' facts by JS key.
 */

  /**
 * A class's Blue type information: Carbon's `Be::ClassInfo`, which a class's
 * `ExposeToBlue()` builds once from its exposure macros and keeps
 * (`EXPOSURE_BEGIN_IMP`, BlueExposureMacrosPython.h:23-24). Here the macros
 * supply definition data; ClassInfo stores and compiles it independently.
 * `BlueClasses.GetRtti` supplies a `BlueRttiType`
 * view that queries these current rows on demand.
 *
 * Carbon: Be::ClassInfo (blueexposure/include/BlueTypes.h:378-400)
 *
 * @adapted JavaScript definition data replaces native static exposure tables; compilation prepares shared traversal rows.
 */
export class ClassInfo
{
  /**
   * Defines and registers one class identity; the remaining declarations may be supplied before compilation.
   * A class has one record: its define makes it first, and a second construction throws.
   * Carbon: ExposeToBlue (blueexposure/include/BlueExposureMacrosPython.h:20-67), EXPOSURE_BEGIN_IMP through
   *   EXPOSURE_END_IMPL, which fill one static Be::ClassInfo per class.
   * @adapted JavaScript stores the record that Carbon retains in each class's ExposeToBlue function. Names held
   *   here (bases, exposure parent, interfaces, member types) resolve to classes when the record compiles.
   * @param {Function} Constructor The class being described.
   * @param {{name: string, iid?: string}} bag The class's definition or exposure bag: its name, `mClassId`, and its
   *   IID when that differs. The rest of the bag is assigned field by field by the define's compile.
   */
  constructor(Constructor, { name, iid = name })
  {
    if (typeof Constructor !== "function") throw new TypeError("ClassInfo requires a constructor.");
    if (typeof name !== "string" || !name) throw new TypeError("ClassInfo requires a definition with a name.");
    if (ClassInfo._byType.has(Constructor)) throw new TypeError("Class constructor is already defined.");
    this.ctor = Constructor;
    this.classId = name;
    this.iid = iid;
    ClassInfo._byType.set(Constructor, this);
    // Every class has its record; the name finds the first, as Carbon's registry keeps the first (BlueClasses.cpp:266-280).
    if (!ClassInfo._byName.has(name)) ClassInfo._byName.set(name, this);
    // Built on its first lookup, or by `rebuild` (stage 2).
    ClassInfo.unbuilt.add(this);
  }


  /**
   * `mClassId`: the registered class name (a class id is its name, see BlueClasses).
   *
   * @implemented
   */
  classId = "";

  /**
   * `mIID`: the class's own interface id, its registered name.
   *
   * @implemented
   */
  iid = "";

  /**
   * `mDescription`: Carbon's doc string. Ours live in JSDoc, so it is empty unless the class's `ui` gives a
   * `description` (`ClassInfoUI.setData`).
   *
   * @implemented
   */
  description = "";

  /**
   * `mInterfaceTable`: the class's own `MAP_INTERFACE` entries, in order.
   *
   * @implemented
   */
  interfaceTable = [];

  /**
   * `mMemberTable`: the class's own rows.
   *
   * @implemented
   */
  memberTable = [];

  /**
   * `mPyMethodTable`: `{ name, key, blue }` for every exposed method, the class's and its parents'.
   *
   * @implemented
   */
  pyMethodTable = [];

  /**
   * `mParentClassInfo`: the parent's class info along `EXPOSURE_CHAINTO`, or null.
   *
   * @implemented
   */
  parentClassInfo = null;

  /**
   * `mRtti`: built by `BlueClasses.GetRtti` on first request.
   *
   * @implemented
   */
  rtti = null;

  /**
   * `ClassRegistration::mCreateFn`: makes an instance, or answers null to refuse (ClassRegistrarNullFactory).
   * It is the factory of the class's first live registration, as the registry keeps the first of a name; null
   * while the class has none.
   *
   * Carbon keeps it on the ClassRegistration that points at this record (BlueTypes.h:409-413); ours has one record per class.
   *
   * @type {(() => (object|null))|null}
   */
  createFn = null;

  /**
   * `ClassRegistration::mFlags`: `ClassRegistration::Flags` bits (DISABLE_PYTHON_CONSTRUCTION is 1).
   *
   * Kept here for the reason `createFn` is.
   *
   * @type {number}
   */
  flags = 0;

  /**
   * Ours: the class's settings (`meta.setting`, `be.setting`, `TriSettingsRegistrar`), as the global records
   * (`SettingRecord`, meta.js), in the order they registered. `sequence` is the setting's place in the registration order
   * across every class, which the records' own order does not give. Carbon registers each with
   * `TRI_REGISTER_SETTING` at file scope (TriSettingsRegistrar.h:13-24) and keeps no list on the class.
   *
   * @type {object[]}
   */
  settings = [];

  /**
   * Ours: the class's editor facts (`ClassInfoUI.setData`), or null when it has none; each member's are on its row
   * (`VarEntry.ui`). Carbon writes them as `:jessica-*:` lines in `mDescription` (BlueTypes.h:382); ours are
   * ClassInfoUI's fields.
   *
   * @type {import("./ClassInfoUI.js").ClassInfoUI|null}
   */
  ui = null;

  /**
   * Ours: whether the class is an interface (`be.interface`), which has no instances of its own. Carbon's interface is
   * a C++ abstract struct with a `ClassInfo` and no factory.
   *
   * @type {boolean}
   */
  interface = false;

  /**
   * Ours: whether the class is Carbon's exposure (`be.define`, `be.interface`) rather than ours (`meta.define`).
   * lint-exposure-chains reads it, to hold a Carbon class's chain to Carbon's EXPOSURE_CHAINTO.
   *
   * Carbon exposes only its own classes.
   *
   * @type {boolean}
   */
  blue = false;

  /**
   * Ours: the Carbon methods the class declares it does not use (`define({ unused })`), which throw when called.
   *
   * Carbon has every method it declares.
   *
   * @type {string[]}
   */
  unused = [];

  /**
   * Ours: the class this information describes. Carbon's `ClassInfo` is the
   * class's own static; here it is compiled from the class.
   *
   * @type {Function|null}
   */
  ctor = null;

  /**
   * Whether an exposure definition has been supplied for this record (`define`): the record is then a class the graph
   * walks. Creating a record alone (a lifetime) does not.
   *
   * @type {boolean}
   */
  exposed = false;

  /**
   * Ours: the class's own C++ base list beside its JavaScript parent (`inherit`), as its define read it.
   *
   * Carbon's ClassInfo has no base list: C++ RTTI holds it.
   *
   * @type {Function[]}
   */
  baseList = [];

  /**
   * Ours: the class's own typed fields that no row maps, as their `@type` declarations (name, key, index, role, type
   * and enum), in the class's member order, from which the compile builds the CJS rows (`ClassInfoCompile.ownMembers`).
   * Filled by the define.
   *
   * Carbon has a row only for what a macro exposes.
   *
   * @type {object[]}
   */
  _typedFields = [];

  /**
   * Ours: what the record compiles to for JavaScript (`ClassInfoCompile`): the rows along the exposure chain, the
   * cast closures and the teardown; null until the record is built.
   *
   * Carbon walks its static tables on each lookup and casts with C++ RTTI.
   *
   * @type {import("./ClassInfoCompile.js").ClassInfoCompile|null}
   */
  compiled = null;

  /**
   * Ours: what ends an instance: the class's base list, its own `_Destructor` and its declared capabilities.
   * Null for a class with nothing to end.
   *
   * @type {{name: (string|null), bases: Array, destructor: (Function|null), capabilities: string[]}|null}
   */
  lifetime = null;

  /**
   * Ours: each own row's declaration, for the record `meta` builds.
   *
   * @type {Map<import("./VarEntry.js").VarEntry, object>}
   */
  _declarations = new Map();

  /**
   * Ours, transient: the class's collected declarations (compileRecord.js), which its define keeps here. Read only by
   * the CjsSchema view; removed at step 8b. Until then the compile reads them too, for a recompile and for a
   * subclass's inherited rows. Null for a class that was never defined.
   *
   * @type {object|null}
   */
  _schemaDeclarations = null;

  /**
   * Ours, built on first use and cleared when the class or a parent recompiles:
   * the persisted rows by exposed name, found as `IRootReaderBase::FindEntry`
   * finds them (IRootReader.cpp:304-320). Null until a reader asks.
   *
   * Carbon keeps no such table: FindEntry walks the chain on every lookup.
   *
   * @type {Map<string, import("./VarEntry.js").VarEntry>|null}
   */
  _entries = null;

  /**
   * Ours, built with `_entries`: the persisted rows by name including our own (`meta.mapAttribute`), which a reader
   * finds only when its `allowedOrigins` include BLUE_IMPOSTER.
   *
   * Carbon's table holds only its own rows.
   *
   * @type {Map<string, import("./VarEntry.js").VarEntry>|null}
   */
  _entriesWithOurs = null;

  /**
   * The persisted rows by exposed name.
   *
   * The lazy face of `_entries`: built on the first ask after a compile.
   *
   * @returns {Map<string, import("./VarEntry.js").VarEntry>} The rows.
   */
  get entries()
  {
    if (this._entries === null) ClassInfo._buildReaderEntries(this);
    return this._entries;
  }

  /**
   * The persisted rows by exposed name, our own rows as well as Blue's.
   *
   * The lazy face of `_entriesWithOurs`, built with `entries`.
   *
   * @returns {Map<string, import("./VarEntry.js").VarEntry>} The rows.
   */
  get entriesWithOurs()
  {
    if (this._entries === null) ClassInfo._buildReaderEntries(this);
    return this._entriesWithOurs;
  }

  /**
   * Ours: the declaration an own row was compiled from.
   *
   * @param {import("./VarEntry.js").VarEntry} row A row of `memberTable`.
   * @returns {object} The schema's member or property record.
   */
  declarationOf(row)
  {
    return this._declarations.get(row);
  }

  /**
   * The one store, a record per constructor. Registrations and consumers reference these same objects.
   *
   * A Map allows compilation to iterate every stored record. It holds every class it is asked about for the life of the process, so a class made at runtime is never collected; classes are module-level.
   *
   * @type {Map<Function, ClassInfo>}
   */
  static _byType = new Map();

  /** Named definitions share the constructor's record. */
  static _byName = new Map();

  /**
   * Counts definitions (`define`, `setData`), for the graph: a walk or selection that started before one is rebuilt or
   * refused.
   *
   * Carbon builds its tables once.
   *
   * @type {number}
   */
  static _revision = 0;

  /**
   * The records not built yet: each new record, and one whose facts `setData` changed. A lookup builds one
   * (`ready`), and `rebuild` builds them all.
   *
   * Carbon builds a class's ClassInfo once, on its first ExposeToBlue (BlueExposureMacrosPython.h:23-24).
   *
   * @type {Set<ClassInfo>}
   */
  static unbuilt = new Set();

  /**
   * The records built so far: every record not in `unbuilt`.
   *
   * @returns {ClassInfo[]} The records, in the order they were made.
   */
  static get built()
  {
    const built = [];
    for (const info of this._byType.values()) if (!this.unbuilt.has(info)) built.push(info);
    return built;
  }

  /** Returns existing class data without creating a record. */
  static getData(Constructor)
  {
    return (typeof Constructor === "string" ? this._byName.get(Constructor) : this._byType.get(Constructor)) ?? null;
  }

  /** Whether the constructor has a class record. */
  static hasData(Constructor)
  {
    return this.getData(Constructor) !== null;
  }

  /**
   * Ours: records what a decorator declares for a class whose define has not read it yet, as the class's pending
   * input (`PendingInput`), on the class's OWN decorator metadata object. A field decorator in decorator syntax has no
   * reference to its class, only the context's `metadata`, so that object is the key; outside decorator syntax the
   * class is, and its own metadata object is made when it has none. A subclass's metadata has its parent's as its
   * prototype (Babel `applyDecs2311`), so the slot is read and written own only.
   *
   * Set-values rules, one level down for `members`: a value replaces, `null` deletes, nothing merges. `facts` of null
   * deletes the whole pending input.
   *
   * Carbon's macros fill the ClassInfo directly (BlueExposureMacrosPython.h:23-70); a JS decorator runs before its
   * class's define can.
   *
   * @param {object|Function} target The decorator context's `metadata`, or the class outside decorator syntax.
   * @param {PendingInput|object|null} facts The facts to set: `members` by JS key, then each class fact.
   * @returns {void}
   * @throws {TypeError} When the target is neither, or the class's define has already built its record.
   */
  static setMetaData(target, facts)
  {
    if (facts === null)
    {
      const metadata = ClassInfo._ownMetadata(target, false);
      if (metadata !== null) delete metadata[PENDING_INPUT];
      return;
    }

    // A pending input exists only before the define reads it: Carbon builds the ClassInfo once.
    const defined = typeof target === "function" ? ClassInfo._byType.get(target) : undefined;
    if (defined !== undefined && defined.exposed)
      throw new TypeError(`ClassInfo.setMetaData: a declaration added to ${defined.classId} after it registered; declare it before the class's define.`);

    const metadata = ClassInfo._ownMetadata(target, true);
    let pending = Object.hasOwn(metadata, PENDING_INPUT) ? metadata[PENDING_INPUT] : null;
    if (pending === null)
    {
      pending = { members: Object.create(null) };
      Object.defineProperty(metadata, PENDING_INPUT, { configurable: true, value: pending });
    }

    for (const field of Reflect.ownKeys(facts))
    {
      const value = facts[field];
      if (field !== "members")
      {
        if (value === null) delete pending[field];
        else pending[field] = value;
        continue;
      }
      if (value === null)
      {
        pending.members = Object.create(null);
        continue;
      }
      for (const key of Reflect.ownKeys(value))
      {
        const member = value[key];
        if (member === null)
        {
          delete pending.members[key];
          continue;
        }
        const entry = pending.members[key] ?? (pending.members[key] = Object.create(null));
        for (const name of Reflect.ownKeys(member))
        {
          if (member[name] === null) delete entry[name];
          else entry[name] = member[name];
        }
      }
    }
  }

  /**
   * Ours: a class's pending input (`setMetaData`), read from its own decorator metadata only; null when it has none.
   *
   * @param {object|Function} target The decorator context's `metadata`, or the class.
   * @returns {PendingInput|null} The pending input.
   */
  static getMetaData(target)
  {
    const metadata = ClassInfo._ownMetadata(target, false);
    return metadata !== null && Object.hasOwn(metadata, PENDING_INPUT) ? metadata[PENDING_INPUT] : null;
  }

  /**
   * A class's own decorator metadata object: the target itself when it is one, else the class's own
   * `Symbol.metadata`, made (as Babel's `defineMetadata` makes it) when asked to and the class has none of its own.
   *
   * @param {object|Function} target The metadata object, or the class.
   * @param {boolean} create Whether to make a class's metadata object when it has none.
   * @returns {object|null} The metadata object, or null when the class has none and none was made.
   * @throws {TypeError} When the target is neither an object nor a class.
   */
  static _ownMetadata(target, create)
  {
    if (typeof target === "function")
    {
      if (Object.hasOwn(target, DECORATOR_METADATA_KEY)) return target[DECORATOR_METADATA_KEY];
      if (!create) return null;
      const metadata = Object.create(null);
      Object.defineProperty(target, DECORATOR_METADATA_KEY, { configurable: true, enumerable: true, value: metadata });
      return metadata;
    }
    if (target === null || typeof target !== "object") throw new TypeError("ClassInfo's pending input is keyed by a class or its decorator metadata.");
    return target;
  }

  /** Assigns declarations to an existing record without changing its identity; the record is built again on its next lookup. */
  static setData(type, data)
  {
    const info = this.getData(type);
    if (info === null) throw new TypeError("ClassInfo.setData requires an existing class definition.");
    if (Object.hasOwn(data, "classId") || Object.hasOwn(data, "ctor") || Object.hasOwn(data, "iid"))
      throw new TypeError("ClassInfo identity is established by its constructor.");
    Object.assign(info, data);
    if ("interfaceTable" in data) info.exposed = true;
    info._entries = null;
    info._entriesWithOurs = null;
    this.unbuilt.add(info);
    this._revision++;
    return info;
  }

  /**
   * A record, built: the lookup of a class's information builds it the first time, its dependencies first.
   *
   * Carbon: ExposeToBlue (blueexposure/include/BlueExposureMacrosPython.h:23-24), which builds the ClassInfo on its
   *   first call and returns it from then on.
   *
   * @param {ClassInfo} info The record.
   * @returns {ClassInfo} The record.
   */
  static ready(info)
  {
    if (this.unbuilt.has(info)) this._build(info, new Set());
    return info;
  }

  /**
   * Builds every record not built yet (stage 2), each one's dependencies first. Nothing to build returns at once.
   *
   * Carbon builds each class on its first ExposeToBlue, so it has no whole-registry build.
   *
   * @returns {void}
   * @throws {TypeError} When a record's exposure parent is not defined, or the chain has a cycle.
   */
  static rebuild()
  {
    for (const info of this.unbuilt) this._build(info, new Set());
  }

  /**
   * Builds one record: first what it depends on (its exposure parent, and the defined classes of its interface table),
   * then the parent's methods in its method table, then what it compiles to (`ClassInfoCompile.compile`).
   *
   * Carbon: EXPOSURE_CHAINTO (blueexposure/include/BlueExposureMacros.h:136-138), whose `_parentclass::ClassType_()`
   *   builds the parent first; BlueRegisterPyMethodDefs (blueexposure/BlueUtil.cpp:323-330), which then appends the
   *   parent's methods.
   *
   * @adapted a method's name enters the table once (Carbon appends the parent's table whole), and the compiled
   *   tables, bases and interfaces are ours.
   * @param {ClassInfo} info The record.
   * @param {Set<ClassInfo>} building The records being built further down this build, for a cycle.
   * @returns {void}
   * @throws {TypeError} When the chain has a cycle.
   */
  static _build(info, building)
  {
    if (!this.unbuilt.has(info)) return;
    if (building.has(info)) throw new TypeError("Cyclic class exposure chain.");
    building.add(info);

    if (info.parentClassInfo !== null) this._build(info.parentClassInfo, building);
    // An interface record appends nothing into this class, so a cycle through interface tables is skipped, not refused.
    for (const name of info.interfaceTable)
    {
      const record = this._byName.get(name) ?? null;
      if (record !== null && !building.has(record)) this._build(record, building);
    }

    // BlueRegisterPyMethodDefs: the class's own MAP_METHOD* rows (the define's), then the parent's along the chain.
    if (info.parentClassInfo !== null)
    {
      const names = new Set();
      for (const method of info.pyMethodTable) names.add(method.name);
      for (const method of info.parentClassInfo.pyMethodTable)
      {
        if (names.has(method.name)) continue;
        names.add(method.name);
        info.pyMethodTable.push(method);
      }
    }

    // Built only once the compile succeeds: one that throws leaves the record unbuilt, for the next lookup to report.
    info.compiled = ClassInfoCompile.compile(info);
    info._entries = null;
    info._entriesWithOurs = null;
    this.unbuilt.delete(info);
    building.delete(info);
  }

  /**
   * Ours: whose a member row or a method is. BLUE is Carbon's and exposed (a `be.*` row). BLUE_IMPOSTER is ours,
   * exposed as Blue is (a `meta.*` row): values carry it beside BLUE, Blue's files do not. CJS is a typed member
   * with no row, which only our own walks enter. A class has no origin of its own.
   *
   * Carbon has one origin, itself.
   *
   * @enum {string}
   */
  static Origin = Object.freeze({ BLUE: "BLUE", BLUE_IMPOSTER: "BLUE_IMPOSTER", CJS: "CJS" });

  /**
   * Ours: the default `allowedOrigins` of Blue's readers, writers and walk, Carbon's rows only.
   * Shared and never written.
   *
   * Carbon has one origin.
   *
   * @type {string[]}
   */
  static blueOrigins = [ ClassInfo.Origin.BLUE ];

  /**
   * `allowedOrigins` that include our exposed rows (BLUE_IMPOSTER) for value operations. A
   * reader or writer given them reads or writes a file our tools wrote. Shared and never written.
   *
   * Carbon has one origin.
   *
   * @type {string[]}
   */
  static valuesOrigins = [ ClassInfo.Origin.BLUE, ClassInfo.Origin.BLUE_IMPOSTER ];

  /**
   * Ours: `allowedOrigins` that take every typed member, exposed or not, for a walk of ours (GetResources, the
   * audio walks). Shared and never written.
   *
   * Carbon has one origin.
   *
   * @type {string[]}
   */
  static typedOrigins = [ ClassInfo.Origin.BLUE, ClassInfo.Origin.BLUE_IMPOSTER, ClassInfo.Origin.CJS ];

  /**
   * Ours: whether `allowedOrigins` take our exposed rows (BLUE_IMPOSTER) as well as Carbon's.
   *
   * An operation picks its rows by origin; Carbon has one.
   *
   * @param {string[]} allowedOrigins The origins an operation allows, of ClassInfo.Origin.
   * @returns {boolean} True when they include BLUE_IMPOSTER.
   * @throws {TypeError} When allowedOrigins is not an array.
   */
  static allowsImposters(allowedOrigins)
  {
    if (!Array.isArray(allowedOrigins)) throw new TypeError("allowedOrigins must be an array of ClassInfo.Origin.");
    return allowedOrigins.includes(ClassInfo.Origin.BLUE_IMPOSTER);
  }

  /**
   * Ours: whether `allowedOrigins` take typed members with no exposure (CJS), which only a walk of ours enters.
   *
   * An operation picks its rows by origin; Carbon has one.
   *
   * @param {string[]} allowedOrigins The origins an operation allows, of ClassInfo.Origin.
   * @returns {boolean} True when they include CJS.
   * @throws {TypeError} When allowedOrigins is not an array.
   */
  static allowsUnexposed(allowedOrigins)
  {
    if (!Array.isArray(allowedOrigins)) throw new TypeError("allowedOrigins must be an array of ClassInfo.Origin.");
    return allowedOrigins.includes(ClassInfo.Origin.CJS);
  }


  /**
   * Builds a class's Blue facts from its exposure (stage 1), into the record its define made: the class's own interface
   * table (IRoot, then the class, then each MAP_INTERFACE), its own rows in its bag's order, its exposure parent and
   * its own methods; and ours beside them, its C++ base list and its typed fields no row maps. Each row is one
   * `VarEntry.create__Member`. What depends on another class is built on the record's first lookup (`_build`), and the
   * record joins `unbuilt`.
   *
   * Carbon: EXPOSURE_BEGIN_IMP through EXPOSURE_END_IMPL, the body of ExposeToBlue
   *   (blueexposure/include/BlueExposureMacrosPython.h:23-70).
   *
   * @adapted the exposure is the class's declarations, read into the record its define made, with the base list and
   *   typed fields C++ keeps in its type.
   * @param {Function} Constructor The class.
   * @param {{interfaces: string[], chainTo: (Function|null), inherit: Function[], members: object[], typed: object[], methods: object[]}} definition
   *   The class's own MAP_INTERFACE names (IRoot and the class first, IRoot put first when missing; empty for a class
   *   with no table), its EXPOSURE_CHAINTO class or null, its C++ bases beside its JavaScript parent, its exposed
   *   member and property declarations in table order, its typed field declarations no row maps, in member order, and
   *   its own method declarations.
   * @returns {ClassInfo} The record.
   */
  static define(Constructor, { interfaces, chainTo, inherit, members, typed, methods })
  {
    const ci = ClassInfo.getData(Constructor);
    ci.exposed = true;

    // EXPOSURE_BEGIN_IMP pushes IRoot, then the class (BlueExposureMacrosPython.h:31-42); MAP_INTERFACE follows.
    ci.interfaceTable = interfaces.slice();
    if (ci.interfaceTable.length && ci.interfaceTable[0] !== "IRoot") ci.interfaceTable.unshift("IRoot");
    ci.parentClassInfo = chainTo === null ? null : ClassInfo.getData(chainTo);
    // EXPOSURE_CHAINTO names a class that is already exposed (BlueExposureMacros.h:136-138).
    if (chainTo !== null && ci.parentClassInfo === null) throw new TypeError(`${ci.classId}: its exposure parent is not defined; define it first.`);
    ci.baseList = inherit.slice();
    ci._typedFields = typed.slice();

    // One row per MAP_* line, in the table's order. Two rows under one name are both kept, as both are in Carbon's.
    ci.memberTable = [];
    ci._declarations = new Map();
    for (const member of members)
    {
      const row = VarEntry.create__Member(Constructor, member);
      row.owner = ci;
      ci.memberTable.push(row);
      ci._declarations.set(row, member);
    }

    // The MAP_METHOD* rows, each name with its macro and MAP_METHOD_AND_WRAP_OPTIONAL_ARGS's count, which Carbon puts in
    // the method's signature (BlueExposureMacrosPython.h:140-145); 0 for the other macros. The build appends the
    // parent's (`_build`).
    ci.pyMethodTable = [];
    const names = new Set();
    for (const method of methods)
    {
      if (!method.exposure) continue;
      const origin = typeof method.exposure.macro === "string" ? ClassInfo.Origin.BLUE : ClassInfo.Origin.BLUE_IMPOSTER;
      for (const exposure of [ method.exposure, ...(method.exposure.aliases ?? []) ])
      {
        const name = exposure.name ?? method.name;
        if (names.has(name)) continue;
        names.add(name);
        ci.pyMethodTable.push({ name, key: method.name, origin, macro: exposure.macro ?? null, numOptional: exposure.numOptional ?? 0 });
      }
    }

    ci._entries = null;
    ci._entriesWithOurs = null;
    ci.rtti = null;
    ClassInfo.unbuilt.add(ci);
    ClassInfo._revision++;
    return ci;
  }

  /**
   * The class's information, built on its first lookup (`ready`), as Carbon's ExposeToBlue builds it on its first call.
   * Carbon: ExposeToBlue (blueexposure/include/BlueExposureMacrosPython.h:20-67)
   *
   * @adapted one static takes the class, where Carbon generates one `ExposeToBlue` per class from its macros. A C++
   *   subclass that declares no exposure inherits its parent's static, so a class with no record of its own answers
   *   with its nearest ancestor's.
   * @param {Function} Constructor A class.
   * @returns {ClassInfo} Its class information.
   */
  static exposeToBlue(Constructor)
  {
    for (let type = Constructor; typeof type === "function" && type !== Function.prototype; type = Object.getPrototypeOf(type))
    {
      const info = ClassInfo.getData(type);
      if (info !== null) return ClassInfo.ready(info);
    }
    throw new TypeError("Missing class definition.");
  }

  /**
   * Fills what the readers ask a class for: its persisted members by name, walked as Carbon's
   * `IRootReaderBase::FindEntry` does (IRootReader.cpp:304-320) - the class's
   * table, then each parent's, a row with PERSIST, first name wins. Ours also reads a member Carbon exposes READ that
   * our values path persists (non-carbon-extensions.md). `entries` holds what Carbon's FindEntry finds: its own rows
   * (origin BLUE) with its own PERSIST bit, first name wins among those alone; `entriesWithOurs` adds ours and that
   * values extension, for a reader told to read them.
   *
   * @adapted JavaScript caches persisted row lookups, including the optional values extension.
   * @param {ClassInfo} ci The class information.
   * @returns {void}
   */
  static _buildReaderEntries(ci)
  {
    const entries = new Map(), entriesWithOurs = new Map();
    for (let type = ci; type; type = type.parentClassInfo)
    {
      for (const row of type.memberTable)
      {
        // Carbon's FindEntry: a row of its own table with PERSIST, walked up the chain (IRootReader.cpp:304-318).
        if (row.origin === ClassInfo.Origin.BLUE && (row.editFlags & EDITFLAGS.PERSIST) !== 0 && !entries.has(row.name)) entries.set(row.name, row);
        if (entriesWithOurs.has(row.name)) continue;
        if (!((row.editFlags | row.flags) & EDITFLAGS.PERSIST)) continue;
        entriesWithOurs.set(row.name, row);
      }
    }
    ci._entries = entries;
    ci._entriesWithOurs = entriesWithOurs;
  }

  /** Stable class identity. */
  static className = "ClassInfo";

}
