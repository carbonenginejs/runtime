import { BlueStructureDataType, EDITFLAGS } from "../consts/blue.js";
import { ClassInfoCompile } from "./ClassInfoCompile.js";
import { GraphMemberFlags } from "./graphTypes.js";
import { getRegisteredConstructor, registerClass } from "./registry.js";
import { BlueStructureDefinition } from "./BlueStructureDefinition.js";
import { ClassInfoUI } from "./ClassInfoUI.js";
import { getOwnClassName } from "./className.js";
import { METHOD_MACROS, OURS_ROW_PREFIX, ROW, STRUCT_TYPES, exposureName, getSettings, requireOptionalArgCount } from "./meta.js";
import { VarEntry } from "./VarEntry.js";
// Source: blueexposure/include/BlueTypes.h:378-400 (Be::ClassInfo)
// Source: blueexposure/include/BlueExposureMacrosPython.h:20-67 (ExposeToBlue, EXPOSURE_BEGIN_IMP, EXPOSURE_END_IMPL)
//
// One stored record per constructor, shared by declaration producers and consumers.

/**
 * Where a class's decorator metadata lives: `Symbol.metadata`, which Babel's 2023-11 decorators fall back to
 * `Symbol.for("Symbol.metadata")` for.
 */
export const DECORATOR_METADATA_KEY = Symbol.metadata ?? Symbol.for("Symbol.metadata");

/** The slot of a class's pending input on its own decorator metadata object (`ClassInfo.setMetaData`). */
const PENDING_INPUT = Symbol("carbonenginejs.classInfo.pendingInput");

/** The facts of a class's pending input besides its members': `meta.struct.define`'s size. */
const INPUT_FACTS = [ "members", "structureSize" ];

/** A member's facts besides its rows' type facts (VarEntry._memberFacts): its role, its own flag bits, `meta.ui` and `meta.struct`. */
const MEMBER_FACTS = [ "role", "flags", "ui", "struct" ];

/** The slot the define leaves on a class's own metadata once it has read the input: the class's registered name. */
const DEFINED = Symbol("carbonenginejs.classInfo.defined");

/**
 * What a decorator declares about one member, by JS key, for the class's define to read. Each fact is one decorator's
 * value: `type` (`@type.*`), `enum` (`type.enum`, `type.flags`), `ui` (`@meta.ui`) and `struct`
 * (`@meta.struct.<DATATYPE>`).
 *
 * @typedef {object} PendingMember
 * @property {"member"|"property"} role A plain field is a member; a getter, setter or accessor a property.
 */

/**
 * A class's pending input: what its decorators declared before its define. `members` holds each decorated member's
 * facts by JS key; the class's own facts sit beside it (`structureSize`).
 *
 * @typedef {object} PendingInput
 * @property {Object<string, PendingMember>} members The members' facts by JS key.
 */

/**
 * Sets each value on a record: a value replaces, null deletes, nothing merges.
 *
 * @param {object} record The record.
 * @param {object} values The values by key.
 * @returns {void}
 */
function setValues(record, values)
{
  for (const key in values)
  {
    if (values[key] === null) delete record[key];
    else record[key] = values[key];
  }
}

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
   * Ours: a structure item class's layout, Carbon's BlueStructureDefinition array (IBlueStructureList.h:116-122), one
   * entry per `@meta.struct.<DATATYPE>(offset)` member in offset order, or null for a class with none. A list owner
   * hands it to its list (BlueStructureList.SetStructureDefinition); the record reader reads it here.
   *
   * Carbon keeps the array at file scope beside the list's owner (EveLocatorSets.cpp:32-39).
   *
   * @type {BlueStructureDefinition[]|null}
   */
  structureDefinition = null;

  /**
   * Ours: a structure item's record size in bytes (`@meta.struct.define({ size })`), or 0.
   *
   * Carbon's list answers `sizeof( T )` (BlueStructureList.h, GetStructureSize).
   *
   * @type {number}
   */
  structureSize = 0;

  /**
   * Ours: the CJS rows, one for each typed member of the class's pending input that no row maps, made by the define;
   * the compile appends them to the class's own rows (`ClassInfoCompile.ownMembers`).
   *
   * Carbon has a row only for what a macro exposes.
   *
   * @type {import("./VarEntry.js").VarEntry[]}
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
   * Ours: sets what a decorator declares for a class whose define has not read it yet: the class's pending input
   * (`PendingInput`) on its own decorator metadata object, `context.metadata` in decorator syntax and
   * `ClassInfo.metadataOf(Class)` outside it. The class's facts and, under `members`, each member's by JS key take
   * set-values: a value replaces, null deletes, nothing merges.
   *
   * Carbon's macros fill the ClassInfo directly (BlueExposureMacrosPython.h:23-70); a JS decorator runs before its
   * class's define can.
   *
   * @param {object} metadata The class's own decorator metadata object.
   * @param {object} facts `members` by JS key, and the class's own facts.
   * @returns {void}
   * @throws {TypeError} When the class's define has already read its input (`closeMetaData`).
   */
  static setMetaData(metadata, facts)
  {
    if (Object.hasOwn(metadata, DEFINED))
      throw new TypeError(`ClassInfo.setMetaData: a declaration added to ${metadata[DEFINED]} after it registered; declare it before the class's define.`);
    // The members by JS key with no prototype behind them, so a key such as `__proto__` is a member like any other.
    if (!Object.hasOwn(metadata, PENDING_INPUT)) metadata[PENDING_INPUT] = { members: Object.create(null) };
    const pending = metadata[PENDING_INPUT];

    const { members, ...classFacts } = facts;
    setValues(pending, classFacts);
    for (const key in members)
    {
      if (!Object.hasOwn(pending.members, key)) pending.members[key] = {};
      setValues(pending.members[key], members[key]);
    }
  }

  /**
   * Ours: a class's pending input on its own decorator metadata object, or null when it has none.
   *
   * @param {object} metadata The class's own decorator metadata object.
   * @returns {PendingInput|null} The pending input.
   */
  static getMetaData(metadata)
  {
    return Object.hasOwn(metadata, PENDING_INPUT) ? metadata[PENDING_INPUT] : null;
  }

  /**
   * Ours: a class's pending input, removed from its metadata object, as the define reads it; null when it has none.
   *
   * @param {object} metadata The class's own decorator metadata object.
   * @returns {PendingInput|null} The pending input.
   */
  static takeMetaData(metadata)
  {
    const pending = ClassInfo.getMetaData(metadata);
    delete metadata[PENDING_INPUT];
    return pending;
  }

  /**
   * Ours: marks a class's own metadata object as read by its define, so a later `setMetaData` throws, keyed by the
   * class or by `context.metadata` alike.
   *
   * @param {object} metadata The class's own decorator metadata object.
   * @param {string} classId The class's registered name, for the refusal.
   * @returns {void}
   */
  static closeMetaData(metadata, classId)
  {
    metadata[DEFINED] = classId;
  }

  /**
   * Ours: a class's own decorator metadata object, made with a null prototype when the class has none of its own (a
   * class written without decorator syntax). Babel's makes `Object.create(parent[Symbol.metadata])`; every read here
   * is own-only, so either serves.
   *
   * @param {Function} Class The class.
   * @returns {object} Its own metadata object.
   */
  static metadataOf(Class)
  {
    if (!Object.hasOwn(Class, DECORATOR_METADATA_KEY))
      Object.defineProperty(Class, DECORATOR_METADATA_KEY, { configurable: true, enumerable: true, value: Object.create(null) });
    return Class[DECORATOR_METADATA_KEY];
  }

  /**
   * Ours: removes the record of a class whose define refused a line, so the class is undefined and may be defined
   * again. The name keeps the record it found first, if that is another class's.
   *
   * Carbon has no refused definition at run time: a MAP_* line C++ refuses does not compile, so no ClassInfo exists.
   *
   * @param {Function} Constructor The class.
   * @returns {void}
   */
  static discard(Constructor)
  {
    const info = ClassInfo.getData(Constructor);
    ClassInfo._byType.delete(Constructor);
    if (ClassInfo._byName.get(info.classId) === info) ClassInfo._byName.delete(info.classId);
    ClassInfo.unbuilt.delete(info);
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
    ClassInfo._rejectUnreadInput(info);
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

    for (const row of info.memberTable) ClassInfo._nameRowClasses(row);
    for (const row of info._typedFields) ClassInfo._nameRowClasses(row);

    // Built only once the compile and its checks succeed: one that throws leaves the record unbuilt, for the next lookup
    // to report.
    const compiled = ClassInfoCompile.compile(info);
    ClassInfo._rejectInvalidBinaryRows(info, compiled);
    info.compiled = compiled;
    info._entries = null;
    info._entriesWithOurs = null;
    this.unbuilt.delete(info);
    building.delete(info);
  }

  /**
   * Ours: names, by its own registered name, each class a row holds by constructor (its `iid`, its `edgeType`, and its
   * item row's): a type decorator applied before that class's define (a class naming itself, or one defined later)
   * could not name it. Carbon's mIID is the class's IID (GetBlueIID, BlueTypeTraits.h:391-411). Run at the build, after
   * the defines it follows; a class still unnamed stays its constructor, which `VarEntry.iids` takes.
   *
   * Carbon's member type names its class when it compiles.
   *
   * @param {VarEntry} row The row.
   * @returns {void}
   */
  static _nameRowClasses(row)
  {
    // A row supplied whole through `setData` may be a plain object with no edge type or item.
    if (typeof row.iid === "function") row.iid = getOwnClassName(row.iid) ?? row.iid;
    if (Array.isArray(row.edgeType) && row.edgeType.some(Class => typeof Class === "function"))
      row.edgeType = row.edgeType.map(Class => typeof Class === "function" ? getOwnClassName(Class) ?? Class : Class);
    if (row.item !== undefined && row.item !== null) ClassInfo._nameRowClasses(row.item);
  }

  /**
   * Ours: refuses a pending input that no define reads: one on the record's own class (a class with no define), or on
   * a JavaScript base between it and the next record (a JS-only helper base, which declares nothing: the class whose
   * bag maps a member declares it, with `meta.decorateField(Subclass, key, ...)` when the field lives on the helper). A
   * definition comes only from the class itself and its bag's relations, never from `extends` (agent-rules.md rule 8).
   *
   * Carbon's C++ type carries every member; a JavaScript decorator's fact lands on the class it decorates.
   *
   * @param {ClassInfo} info The record.
   * @returns {void}
   * @throws {TypeError} When a pending input is left.
   */
  static _rejectUnreadInput(info)
  {
    for (let type = info.ctor; typeof type === "function" && type !== Function.prototype; type = Object.getPrototypeOf(type))
    {
      if (type !== info.ctor && ClassInfo.getData(type) !== null) return;
      const pending = Object.hasOwn(type, DECORATOR_METADATA_KEY) ? ClassInfo.getMetaData(type[DECORATOR_METADATA_KEY]) : null;
      if (pending !== null)
        throw new TypeError(`${info.classId}: declarations of ${Object.keys(pending.members).join(", ") || "the class"} on ${type === info.ctor ? "the class" : "a JavaScript base with no define"} were never read by a define; declare them on the class whose bag maps them (meta.decorateField).`);
    }
  }

  /**
   * Ours: refuses a binary-block row on a class without ICustomPersist: Carbon's readers and writers reach the bytes only
   * through the instance's ICustomPersist (IRootReader.cpp:78-89, IRootWriter.cpp:56-67). Run at the build, where the
   * interface table along the chain is known. The row's PERSISTONLY is the macro's (BlueExposureMacros.h:157-161).
   *
   * @param {ClassInfo} info The record.
   * @param {import("./ClassInfoCompile.js").ClassInfoCompile} compiled What it compiled to.
   * @returns {void}
   * @throws {TypeError} When the class does not map ICustomPersist.
   */
  static _rejectInvalidBinaryRows(info, compiled)
  {
    let binary = false;
    for (const row of [ ...info.memberTable, ...info._typedFields ])
    {
      if ((row.flags & GraphMemberFlags.BINARY) === 0) continue;
      binary = true;
    }
    if (binary && !compiled.interfaces.has("ICustomPersist"))
      throw new TypeError(`${info.classId}: a binary-block row requires the class to map ICustomPersist.`);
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
   * Builds a class's Blue facts from its bag and its own pending input (stage 1), into the record its define made: its
   * relations checked (`_checkRelations`), its own facts (`interface`, `blue`, `unused`, its settings), its
   * interface table (IRoot, then the class, then each MAP_INTERFACE), its exposure parent, its C++ base list and their
   * members (`inheritMembers`), its rows in its bag's order (each bag line one
   * `VarEntry.create__Member`, or a method of its method table), its typed members no row maps, its structure layout and
   * its members' editor facts. What depends on another class is built on the record's first lookup (`_build`), and the
   * record joins `unbuilt`.
   *
   * Carbon: EXPOSURE_BEGIN_IMP through EXPOSURE_END_IMPL, the body of ExposeToBlue
   *   (blueexposure/include/BlueExposureMacrosPython.h:23-70).
   *
   * @adapted the macros are the bag's lines; each member's C++ type is its decorators' facts (the class's pending
   *   input), and the base list, typed members and layout C++ keeps in its types are ours.
   * @param {Function} Constructor The class.
   * @param {{interfaces: Function[], chainTo: (Function|undefined), inherit: Function[], members: Array[], interface?: boolean, blue?: boolean, unused?: (string[]|null)}} bag
   *   The class's bag: its MAP_INTERFACE classes, its EXPOSURE_CHAINTO class (none for EXPOSURE_END), its C++ bases
   *   beside its JavaScript parent, its lines, and its own facts.
   * @param {import("./ClassInfo.js").PendingInput|null} input The class's own pending input, taken from its metadata.
   * @returns {ClassInfo} The record.
   * @throws {TypeError} For a refused relation, an undefined exposure parent, a refused line, an accessor with facts and
   *   no row, a refused structure layout, or a `meta.ui` on a member with no row.
   */
  static define(Constructor, bag, input)
  {
    const ci = ClassInfo.getData(Constructor);
    ClassInfo._checkRelations(ci, bag);
    ci.exposed = true;
    ci.interface = bag.interface === true;
    ci.blue = bag.blue === true;
    ci.unused = bag.unused ? [ ...bag.unused ] : [];
    // A setting registers when its static initialises, which may follow the define; meta's setting adds a later one.
    ci.settings = getSettings().filter(entry => entry.owner === Constructor);

    // EXPOSURE_BEGIN_IMP pushes IRoot, then the class (BlueExposureMacrosPython.h:39-42); each MAP_INTERFACE pushes its
    // interface's IID, a repeat included (BlueExposureMacros.h:171-175). A class with no exposure block of its own (an
    // interface, or ours with no interfaces and no chain) has no table.
    const chainTo = bag.chainTo ?? null;
    const hasTable = (bag.blue === true && bag.interface !== true) || bag.interfaces.length > 0 || chainTo !== null;
    ci.interfaceTable = hasTable ? [ "IRoot", ci.classId ] : [];
    for (const Interface of bag.interfaces) ci.interfaceTable.push(Interface === Constructor ? ci.classId : getOwnClassName(Interface));
    ci.parentClassInfo = chainTo === null ? null : ClassInfo.getData(chainTo);
    // EXPOSURE_CHAINTO names a class that is already exposed (BlueExposureMacros.h:136-138).
    if (chainTo !== null && ci.parentClassInfo === null) throw new TypeError(`${ci.classId}: its exposure parent is not defined; define it first.`);
    ci.baseList = bag.inherit.slice();
    // The bases' members before the rows, which find a method on the prototype.
    ClassInfo.inheritMembers(Constructor, ci.baseList);

    // One row per MAP_* line, in the bag's order; two lines on one member are both kept, as both are in Carbon's. The
    // MAP_METHOD* lines fill the method table, a name once; the build appends the parent's (`_build`).
    const members = input === null ? {} : input.members;
    // A fact the define does not read is refused where it reads the input, not ignored, as ClassInfoUI.setData refuses
    // a key its record lacks: a class's input holds its members and its structure size; a member's,
    // the type facts its rows take (VarEntry._memberFacts), its role, its own flag bits, its ui and its structure layout.
    if (input !== null) for (const fact in input) if (!INPUT_FACTS.includes(fact)) throw new TypeError(`${ci.classId}: "${fact}" is not a fact a define reads.`);
    for (const key in members)
      for (const fact in members[key])
        if (!MEMBER_FACTS.includes(fact) && !VarEntry._memberFacts.includes(fact)) throw new TypeError(`${ci.classId}.${key}: "${fact}" is not a fact a define reads.`);
    ci.memberTable = [];
    ci.pyMethodTable = [];
    for (const line of bag.members)
    {
      if (!Array.isArray(line) || typeof line[0] !== "string") throw new TypeError("An exposure row is [ kind, name, ... ].");
      const kind = line[0].startsWith(OURS_ROW_PREFIX) ? line[0].slice(OURS_ROW_PREFIX.length) : line[0];
      if (kind === ROW.METHOD || kind === ROW.ICACHEABLE_METHODS) ClassInfo._addMethodRow(ci, kind, line);
      else
      {
        const row = VarEntry.create__Member(Constructor, line, members, ci);
        row.owner = ci;
        ci.memberTable.push(row);
      }
    }

    // The CJS rows: each typed member no row maps (by key or by exposed name), its members before its properties, in
    // the order declared.
    const mapped = new Set();
    for (const row of ci.memberTable) mapped.add(row.key).add(row.name);
    ci._typedFields = [];
    for (const role of [ "member", "property" ])
    {
      for (const key in members)
      {
        const member = members[key];
        if (member.role !== role || mapped.has(key)) continue;
        // An accessor no row maps may carry only its role: its other facts would describe a row it does not have.
        const facts = Object.keys(member).filter(fact => fact !== "role");
        if (role === "property" && facts.length)
          throw new TypeError(`${ci.classId}.${key} is an accessor with ${facts.join(", ")} metadata; add a PROP row to the class's bag, or map it as an attribute.`);
        const row = VarEntry.create__TypedMember(Constructor, key, member);
        row.owner = ci;
        ci._typedFields.push(row);
      }
    }

    ClassInfo._setStructureDefinition(ci, input);

    // The members' editor facts, by the exposed name of each row on the member: a member's ui goes to each of its rows
    // (two names on one member, an element row).
    const ui = {};
    for (const row of ci.memberTable) if (Object.hasOwn(members, row.key) && members[row.key].ui !== undefined) ui[row.name] = members[row.key].ui;
    for (const key in members)
      if (members[key].ui !== undefined && !ci.memberTable.some(row => row.key === key)) throw new TypeError(`${ci.classId}.${key}: meta.ui on a field with no row; expose it, or drop the bag.`);
    ClassInfoUI.setData(Constructor, { members: ui });

    ci._entries = null;
    ci._entriesWithOurs = null;
    ci.rtti = null;
    ClassInfo.unbuilt.add(ci);
    ClassInfo._revision++;
    return ci;
  }

  /**
   * Refuses a relation of a class's bag that C++ would not compile, before the define writes anything: an `inherit` or
   * `interfaces` entry, or a `chainTo`, that is not a class; a listed interface that is not the class registered
   * under its own name, as MAP_INTERFACE takes the interface's own IID (`Get##_iface##IID()`,
   * BlueExposureMacros.h:171-175); and a chain to the class itself.
   *
   * Carbon's compiler refuses these; nothing checks them at run time.
   *
   * @param {ClassInfo} ci The class's record.
   * @param {{interfaces: Function[], chainTo: (Function|undefined), inherit: Function[]}} bag The class's bag.
   * @returns {void}
   * @throws {TypeError} For a refused relation.
   */
  static _checkRelations(ci, bag)
  {
    const isClass = value => typeof value === "function" && value.prototype !== undefined;
    for (const key of [ "inherit", "interfaces" ])
      for (let i = 0; i < bag[key].length; i++)
        if (!isClass(bag[key][i])) throw new TypeError(`${ci.classId}: ${key}[${i}] is not a class.`);
    if (bag.chainTo !== undefined && !isClass(bag.chainTo)) throw new TypeError(`${ci.classId}: chainTo is not a class.`);
    if (bag.chainTo === ci.ctor) throw new TypeError(`${ci.classId}: chainTo names the class itself.`);

    for (let i = 0; i < bag.interfaces.length; i++)
    {
      const Interface = bag.interfaces[i];
      if (Interface === ci.ctor) continue;
      const name = getOwnClassName(Interface);
      if (name === null || getRegisteredConstructor(name) !== Interface)
        throw new TypeError(`${ci.classId}: interfaces[${i}] is not a class registered under its own name.`);
    }
  }

  /**
   * Copies each C++ base's members onto the class's prototype, the bases in the bag's order, each base's own before
   * its ancestors': a member the class already answers keeps its own, as C++ finds a name on the class before its
   * bases, left to right. It runs no base constructor and copies no field: the class declares a second base's fields.
   * A base's `_Destructor` and `OnDestruct` are not copied (source-style.md, Teardown hooks): the graph runs each
   * level's `_Destructor`, and a second base's `OnDestruct` is not the class's.
   *
   * @adapted JavaScript has one `extends` slot; C++ gets the members from its base list.
   * @param {Function} Constructor The class.
   * @param {Function[]} bases Its C++ base list.
   * @returns {void}
   */
  static inheritMembers(Constructor, bases)
  {
    const prototype = Constructor.prototype;
    for (const Base of bases)
    {
      for (let source = Base.prototype; source !== null && source !== Object.prototype; source = Object.getPrototypeOf(source))
      {
        for (const name of Object.getOwnPropertyNames(source))
        {
          if (name === "_Destructor" || name === "OnDestruct" || name in prototype) continue;
          Object.defineProperty(prototype, name, { ...Object.getOwnPropertyDescriptor(source, name), configurable: true });
        }
      }
    }
  }

  /**
   * One MAP_METHOD* line into a record's method table, a name once: `[METHOD, name, mode?, method?]`, or
   * `[METHOD, name, WRAP_OPTIONAL_ARGS, numOptional, method?]` with MAP_METHOD_AND_WRAP_OPTIONAL_ARGS's count, which
   * Carbon puts in the method's signature (BlueExposureMacrosPython.h:140-145); `[ICACHEABLE_METHODS]` is
   * MAP_ICACHEABLE_METHODS(), ICacheable's two methods, MAP_METHOD_AND_WRAP (ICacheable.h:21-25).
   *
   * Carbon: MAP_METHOD, MAP_METHOD_AND_WRAP, MAP_METHOD_AND_WRAP_OPTIONAL_ARGS, MAP_METHOD_AS_METHOD
   *   (blueexposure/include/BlueExposureMacrosPython.h:120-160).
   *
   * @adapted a method is named by its JS key on the prototype, where Carbon's macro takes the member function.
   * @param {ClassInfo} ci The record.
   * @param {string} kind The line's kind, without our prefix.
   * @param {Array} line The bag's line.
   * @returns {void}
   * @throws {TypeError} For an unknown mode, a missing count, or a method the class does not have.
   */
  static _addMethodRow(ci, kind, line)
  {
    const blue = !line[0].startsWith(OURS_ROW_PREFIX);
    const origin = blue ? ClassInfo.Origin.BLUE : ClassInfo.Origin.BLUE_IMPOSTER;
    const prototype = ci.ctor.prototype;
    if (kind === ROW.ICACHEABLE_METHODS)
    {
      for (const key of [ "IsMemoryUsageKnown", "GetMemoryUsage" ])
        if (!(key in prototype)) throw new TypeError(`${blue ? "be" : "meta"}.ICACHEABLE_METHODS on a class without the ICacheable method "${key}".`);
      for (const key of [ "IsMemoryUsageKnown", "GetMemoryUsage" ])
        ClassInfo._pushMethod(ci, { name: key, key, origin, macro: blue ? "MAP_METHOD_AND_WRAP" : null, numOptional: 0 });
      return;
    }

    const name = exposureName(line[1]);
    const mode = line[2];
    const macro = mode === undefined ? "MAP_METHOD" : METHOD_MACROS[mode];
    if (!macro) throw new TypeError(`Exposure row ${name}: unknown method mode ${String(mode)}.`);
    const optional = mode === ROW.WRAP_OPTIONAL_ARGS;
    const numOptional = optional ? requireOptionalArgCount(line[3], `Exposure row ${name}`) : 0;
    const key = (optional ? line[4] : line[3]) ?? name;
    if (!(key in prototype)) throw new TypeError(`Exposure row ${name}: the class has no method "${key}".`);
    ClassInfo._pushMethod(ci, { name, key, origin, macro: blue ? macro : null, numOptional });
  }

  /**
   * Adds a method to a record's method table unless its name is already there.
   *
   * @param {ClassInfo} ci The record.
   * @param {{name: string, key: string, origin: string, macro: (string|null), numOptional: number}} method The method.
   * @returns {void}
   */
  static _pushMethod(ci, method)
  {
    if (!ci.pyMethodTable.some(entry => entry.name === method.name)) ci.pyMethodTable.push(method);
  }

  /**
   * A structure item's layout (BlueStructureDefinition, IBlueStructureList.h:116-122), from the class's own pending
   * input: each `@meta.struct.<DATATYPE>(offset)` member in offset order, under the exposed name of the row on it, else
   * its key, and the record size (`@meta.struct.define({ size })`). Checked as a layout C++ would compile: each data
   * type a Be::BlueStructureDataType, each offset aligned and inside the size, no overlap, and a member of a type its
   * data type can hold.
   *
   * Carbon writes the array by hand beside the list's owner (EveLocatorSets.cpp:32-39), which the compiler checks
   * against the item's C++ struct.
   *
   * @param {ClassInfo} ci The record, its rows made.
   * @param {import("./ClassInfo.js").PendingInput|null} input The class's own pending input.
   * @returns {void}
   * @throws {TypeError} For a layout C++ would not compile.
   */
  static _setStructureDefinition(ci, input)
  {
    ci.structureDefinition = null;
    ci.structureSize = input !== null && input.structureSize !== undefined ? input.structureSize : 0;
    if (input === null) return;

    const fields = [];
    for (const key in input.members)
    {
      const member = input.members[key];
      if (member.struct === undefined) continue;
      const row = ci.memberTable.find(entry => entry.key === key && entry.index === -1);
      const name = row === undefined ? key : row.name;
      const { dataType, offset } = member.struct;
      const fail = reason => { throw new TypeError(`${ci.classId}.${name}: ${reason}`); };
      if (!Object.hasOwn(STRUCT_TYPES, dataType)) fail(`unsupported structure data type ${dataType}`);
      const [ kind, width, alignment ] = STRUCT_TYPES[dataType];
      if (!Number.isSafeInteger(offset) || offset < 0) fail("struct offset must be a non-negative integer");
      if (!Number.isSafeInteger(input.structureSize) || input.structureSize <= 0) fail("struct requires a positive integer size");
      if (offset % alignment) fail(`misaligned struct offset for ${dataType}`);
      if (offset + width > input.structureSize) fail("struct member ends outside size");
      if (member.role !== "member") fail("struct storage must be a member");
      // FLOAT32_4 holds a Color or a Rotation (BlueTypeTraits.h:432-457) as well as its Vector4.
      if (member.type !== undefined && !(dataType === "FLOAT32_4" && (member.iid === "Color" || member.iid === "Rotation"))) fail(`incompatible or repeated schema type ${VarEntry.typeNameOf(member)} for ${dataType}`);
      if ((member.flags & EDITFLAGS.ENUM) !== 0 && ![ "uint32", "int32", "uint16", "int16", "uint8", "int8" ].includes(kind)) fail("enum requires integer struct storage");
      fields.push({ name, offset, dataType, width });
    }
    if (!fields.length)
    {
      if (input.structureSize !== undefined) throw new TypeError(`${ci.classId}.<struct>: struct requires members`);
      return;
    }

    fields.sort((a, b) => a.offset - b.offset);
    let end = 0;
    for (const field of fields)
    {
      if (field.offset < end) throw new TypeError(`${ci.classId}.${field.name}: overlapping struct members`);
      end = field.offset + field.width;
    }
    ci.structureDefinition = fields.map(field => BlueStructureDefinition.create__AllFields(field.name, BlueStructureDataType[field.dataType], field.offset));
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

  /**
   * Registers one class, Carbon's `ClassRegistration`, whose `mType` is the
   * class's ClassInfo (BlueTypes.h:409-419). The schema's define, `setConstructor`
   * and `BlueClasses._RegisterSingleClass` all register through here.
   *
   * @param {{name: string, type: Function, createFn?: Function, flags?: number, classInfo?: ClassInfo}} registration The entry.
   *   Without `classInfo`, the class's own record is used, or made under the registration's name. The record holds the
   *   factory and flags too, since ours has one record per class where Carbon has a registration beside its ClassInfo.
   * @returns {boolean} True when registered; a duplicate logs and returns false.
   */
  static registerClassInfo(registration)
  {
    // registerClass rejects a non-constructor; compiling one first would fail on its missing prototype instead.
    const isConstructor = typeof registration.type === "function";
    let classInfo = registration.classInfo ?? (isConstructor ? ClassInfo.getData(registration.type) : null);
    // A registration names its class: the first registration of a class with no record makes it under that name.
    if (classInfo === null && isConstructor)
      classInfo = new ClassInfo(registration.type, { name: registration.name });
    // The registry's own default, made here so the record and the registration hold one function.
    const createFn = registration.createFn ?? (isConstructor ? () => new registration.type() : undefined);
    if (!registerClass({ ...registration, createFn, classInfo })) return false;
    // The first registration's, as the registry keeps the first of a name; unregisterClass moves it on.
    if (classInfo.createFn === null)
    {
      classInfo.createFn = createFn;
      classInfo.flags = registration.flags ?? 0;
    }
    return true;
  }

  /** Stable class identity. */
  static className = "ClassInfo";

}
