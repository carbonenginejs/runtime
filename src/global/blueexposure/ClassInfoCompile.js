// Ours: what a class's ClassInfo compiles to for JavaScript (stage 3 of the class's build, ClassInfo._build), and the
// lifetime facts the teardown compiles from.
import { BlueStructureDataType, EDITFLAGS } from "../consts/blue.js";
import { ClassInfo } from "./ClassInfo.js";
import { CJS_CLASS_NAME, getRegisteredClassName } from "./className.js";
import { GraphMemberFlags } from "./graphTypes.js";
import { STRUCT_TYPES } from "./meta.js";
import { getRegisteredConstructor } from "./registry.js";
import { memberFacts } from "./type.js";
import { VarEntry } from "./VarEntry.js";

/**
 * Ours: a class's compiled information, `ClassInfo.compiled`: the rows the graph's walks and value operations read
 * along the exposure chain, the cast closures (every base, every interface reached) and the teardown. Built once, when
 * the record is built (`ClassInfo._build`), from the record's facts and its dependencies'.
 *
 * Carbon walks its static tables on each lookup, casts with C++ RTTI and ends an object with its C++ destructor
 * chain; JavaScript has none of those, so they are compiled once here.
 */
export class ClassInfoCompile
{
  /**
   * The class's own rows as the graph reads them: its member table's rows that values carry (a property row only when
   * it persists), a name once, then the define's CJS rows (`ClassInfo._typedFields`).
   *
   * Carbon has a row only for what a macro exposes, and reads a property through its accessors.
   *
   * @type {import("./VarEntry.js").VarEntry[]}
   */
  ownMembers = [];

  /**
   * Every row along the exposure chain, each record's `ownMembers`, derived class first, a name as often as the chain
   * declares it: the row itself, never a copy, so every table lists the same objects.
   *
   * Carbon's FindEntry walks mParentClassInfo on every lookup (IRootReader.cpp:304-318).
   *
   * @type {import("./VarEntry.js").VarEntry[]}
   */
  members = [];

  /**
   * The exposure chain's records, the class first, which a walk reads per object to admit a subclass in a slot typed as
   * its chain parent.
   *
   * @type {ClassInfo[]}
   */
  chain = [];

  /**
   * The graph's per-operation member tables, filled on first use (CjsGraph._getMemberTable): they measure about twice
   * as fast as deriving them.
   *
   * @type {Array}
   */
  tables = [];

  /**
   * The graph's values of a pristine instance, captured on first use, or null.
   *
   * @type {object|null}
   */
  defaults = null;

  /**
   * Every native and declared base, transitively, as constructor identities, native ancestry first: what
   * `CjsGraph.cast` answers.
   *
   * JavaScript has no multiple-inheritance RTTI.
   *
   * @type {Function[]}
   */
  bases = [];

  /**
   * The registered IIDs reached through the class's exposure table and its exposure parents'; a class without a table
   * answers with its JavaScript parent's.
   *
   * Carbon: BlueClasses::QueryThisInterface (blueexposure/BlueClasses.cpp:388-400), which walks the tables each call.
   *
   * @type {Set<string>}
   */
  interfaces = new Set();

  /**
   * What ends an instance: whether any level declares `destruct`, whether the class has an `OnDestruct`, and every
   * level's `_Destructor`, most derived first; null for a class with no lifetime.
   *
   * Carbon's C++ destructor chain runs on its own.
   *
   * @type {{destruct: boolean, onDestruct: boolean, destructors: Function[]}|null}
   */
  teardown = null;

  /**
   * Compiles a record from its facts and those of its dependencies, which `ClassInfo._build` built first.
   *
   * @param {ClassInfo} info The record.
   * @returns {ClassInfoCompile} Its compiled information.
   * @throws {TypeError} For a cycle in the chain or the bases.
   */
  static compile(info)
  {
    const compiled = new ClassInfoCompile();
    compiled.chain = ClassInfoCompile.getExposureChain(info);
    compiled.ownMembers = ClassInfoCompile._compileOwnMembers(info);
    // The chain's parents are built first (ClassInfo._build).
    for (const owner of compiled.chain) for (const member of (owner === info ? compiled : owner.compiled).ownMembers) compiled.members.push(member);
    compiled.bases = ClassInfoCompile._compileBases(info);
    compiled.interfaces = ClassInfoCompile._compileInterfaces(info);
    compiled.teardown = info.lifetime ? ClassInfoCompile.compileTeardown(info) : null;
    return compiled;
  }

  /**
   * The class's own rows as the graph reads them (`ownMembers`). A property row (MAP_PROPERTY*, with an accessor) is
   * carried only when it persists or is runtime-only: DictReader::FindEntry matches a property only on PERSIST
   * (blue/src/DictReader.cpp:707), and a runtime-only row still claims its exposed name. Every row of a name is kept,
   * as Carbon's table keeps every MAP_* line: the rows of a name stand together in its first row's place, the one
   * FindEntry finds first (IRootReader.cpp:304-320), its first row with PERSIST, else its first. A table that takes a
   * name once takes it after its own filter (CjsGraph._getMemberTable: origins, PERSIST), so two rows on one member,
   * Carbon's READ row and our PERSIST row, persist through ours, and a table of Carbon's rows alone keeps Carbon's. The
   * define's CJS rows (`ClassInfo._typedFields`) follow.
   *
   * @param {ClassInfo} info The record.
   * @returns {import("./VarEntry.js").VarEntry[]} The rows.
   */
  static _compileOwnMembers(info)
  {
    const names = new Map();
    for (const row of info.memberTable)
    {
      if (row.role === "property" && row.isProperty && (row.editFlags & EDITFLAGS.PERSIST) === 0 && (row.flags & GraphMemberFlags.RUNTIMEONLY) === 0) continue;
      const rows = names.get(row.name);
      if (rows === undefined) names.set(row.name, [ row ]);
      else if ((rows[0].editFlags & EDITFLAGS.PERSIST) === 0 && (row.editFlags & EDITFLAGS.PERSIST) !== 0) rows.unshift(row);
      else rows.push(row);
    }

    const rows = [];
    for (const named of names.values()) for (const row of named) rows.push(row);
    for (const row of info._typedFields) rows.push(row);
    return rows;
  }

  /**
   * A structure list's layout: the item class's BlueStructureDefinition array and record size from its record
   * (`ClassInfo.structureDefinition`, `structureSize`), each field as an entry the handlers read as a member, with the
   * field as BlueStructureDefinition holds it (IBlueStructureList.h:116-122): `m_name`, `m_dataType` as its
   * Be::BlueStructureDataType code (`dataType`) and `m_offset`; `typeName` is the type name of the item's row of that
   * name, which the YAML item write reads, and `boundaries` each field's end (offset plus the data type's width).
   *
   * @param {string|Function} itemClass The item class, or its registered name.
   * @returns {{size: number, boundaries: number[], Item: Function, fields: object[]}} The layout.
   * @throws {TypeError} When the item class is unregistered or declares no structure.
   */
  static structureLayout(itemClass)
  {
    const Item = typeof itemClass === "function" ? itemClass : getRegisteredConstructor(itemClass);
    if (!Item) throw new TypeError(`Black struct item class ${itemClass} is not registered (import its package)`);
    const info = ClassInfo.getData(Item);
    if (info === null || info.structureDefinition === null) throw new TypeError(`Black struct ${getRegisteredClassName(Item)} has no structureDefinition`);
    const rows = new Map();
    for (const row of [ ...info.memberTable, ...info._typedFields ]) if (!rows.has(row.name)) rows.set(row.name, row);
    const dataTypeNames = new Map(Object.keys(STRUCT_TYPES).map(name => [ BlueStructureDataType[name], name ]));
    const boundaries = [];
    const fields = info.structureDefinition.map(field =>
    {
      const row = rows.get(field.name);
      const typeName = VarEntry.typeNameOf(row);
      const type = memberFacts({ kind: typeName }, field.name);
      boundaries.push(field.offset + STRUCT_TYPES[dataTypeNames.get(field.dataType)][1]);
      return {
        name: field.name, key: row.key, index: row.index, type: type.type, notify: false, isProperty: false,
        signed: type.signed, length: type.length, iids: [], iid: type.iid, collection: type.collection, keepsNulls: false,
        structure: null, offset: field.offset, dataType: field.dataType, typeName,
        // The row's value conversion, for a reader of values (DictReader).
        variable: row.variable, bits: row.bits, ctor: row.ctor, check: row.check
      };
    });
    return { size: info.structureSize, boundaries, Item, fields };
  }

  /**
   * The exposure chain's records, the class first: each `mParentClassInfo`.
   *
   * Carbon: ClassInfo::mParentClassInfo, set by EXPOSURE_CHAINTO (blueexposure/include/BlueExposureMacros.h:136-138).
   *
   * @param {ClassInfo} info The record.
   * @returns {ClassInfo[]} The chain.
   * @throws {TypeError} For a cycle.
   */
  static getExposureChain(info)
  {
    const chain = [];
    for (let owner = info; owner !== null; owner = owner.parentClassInfo)
    {
      if (chain.includes(owner)) throw new TypeError("Cyclic class exposure chain.");
      chain.push(owner);
    }
    return chain;
  }

  /**
   * Every native and declared base, once, without reading previously compiled closures: each class's JavaScript parent
   * and its own base list (`ClassInfo.baseList`; a record with no define has its lifetime's).
   *
   * @param {ClassInfo} info The class whose bases are built.
   * @returns {Function[]} Every base, with native ancestry visited first. Lifetime order stays separate.
   * @throws {TypeError} For a cycle.
   */
  static _compileBases(info)
  {
    const bases = [], visited = new Set(), visiting = new Set();
    const visit = ctor =>
    {
      if (visiting.has(ctor)) throw new TypeError("Graph base ancestry contains a cycle.");
      if (visited.has(ctor)) return;
      visiting.add(ctor);
      const record = ClassInfo.getData(ctor);
      const own = record === null ? [] : record.exposed ? record.baseList : record.lifetime?.bases ?? [];
      const native = Object.getPrototypeOf(ctor);
      const direct = typeof native === "function" && native !== Function.prototype ? [ native, ...own ] : own;
      for (const parent of direct)
      {
        if (visiting.has(parent)) throw new TypeError("Graph base ancestry contains a cycle.");
        if (!visited.has(parent))
        {
          bases.push(parent);
          visit(parent);
        }
      }
      visiting.delete(ctor);
      visited.add(ctor);
    };
    visit(info.ctor);
    return bases;
  }

  /**
   * Own IID names and the exposure chain's: each record's interface table, then its exposure parent's; a class with
   * no table answers with its exposure parent's, else its JavaScript parent's.
   *
   * Carbon: BlueClasses::QueryThisInterface (blueexposure/BlueClasses.cpp:388-400).
   *
   * @adapted every native interface offset is the same object; membership is compiled once.
   * @param {ClassInfo} info The class whose exposed interfaces are built.
   * @returns {Set<string>} Registered IID names, without importing mapped classes' tables or base ancestry.
   * @throws {TypeError} For a cycle.
   */
  static _compileInterfaces(info)
  {
    const interfaces = new Set(), visiting = new Set();
    const visit = ctor =>
    {
      if (typeof ctor !== "function" || ctor === Function.prototype) return;
      if (visiting.has(ctor)) throw new TypeError("Graph exposure chain contains a cycle.");
      visiting.add(ctor);
      const record = ClassInfo.getData(ctor);
      if (record === null || !record.exposed || record.interfaceTable.length === 0) visit(record?.parentClassInfo?.ctor ?? Object.getPrototypeOf(ctor));
      else
      {
        for (const name of record.interfaceTable) interfaces.add(name);
        if (record.parentClassInfo !== null) visit(record.parentClassInfo.ctor);
      }
      visiting.delete(ctor);
    };
    visit(info.ctor);
    return interfaces;
  }

  /**
   * The destructor order along the lifetime bases, most derived first, without constructing an instance.
   *
   * Carbon: the C++ destructor chain, most derived body first.
   *
   * @param {ClassInfo} info A record with a lifetime.
   * @returns {{destruct: boolean, onDestruct: boolean, destructors: Function[]}} The teardown.
   * @throws {TypeError} For a cycle, or a base named but not defined.
   */
  static compileTeardown(info)
  {
    const seen = new Set(), active = new Set(), destructors = [];
    let destruct = false;
    const visit = owner =>
    {
      if (active.has(owner)) throw new TypeError("Cyclic graph ancestry.");
      if (seen.has(owner)) return;
      active.add(owner);
      for (const base of owner.lifetime.bases)
      {
        const parent = ClassInfo.getData(base);
        if (typeof base === "string" && !parent) throw new TypeError(`Unknown graph base: ${base}, a base of ${owner.lifetime.name}`);
        if (parent?.lifetime) visit(parent);
      }
      active.delete(owner);
      seen.add(owner);
      if (owner.lifetime.capabilities.includes(ClassInfoCompile.Capability.DESTRUCT)) destruct = true;
      if (owner.lifetime.destructor) destructors.push(owner.lifetime.destructor);
    };
    visit(info);
    return { destruct, onDestruct: "OnDestruct" in info.ctor.prototype, destructors: destructors.reverse() };
  }

  /**
   * Records a class's lifetime facts at its define: its base list, its own `_Destructor` and its declared
   * capabilities, each base's first. A class with nothing to end gets none here (a graph definition gives it one that
   * ends nothing): one that declares no capability, has no `_Destructor` of its own, and has no base with a lifetime. A
   * class known only by its JavaScript parent (no definition, no declared base list) keeps the lifetime it was given.
   *
   * Carbon: the C++ destructor chain, which needs no record.
   *
   * @param {Function} Constructor The class being defined.
   * @param {(Constructor: Function) => string[]} capabilitiesOf Each class's declared capabilities.
   * @param {Set<Function>} [visited] The classes this registration has reached.
   * @returns {void}
   * @throws {TypeError} For an unknown or repeated capability.
   */
  static registerLifetime(Constructor, capabilitiesOf, visited = new Set())
  {
    if (visited.has(Constructor)) return;
    visited.add(Constructor);
    const parent = Object.getPrototypeOf(Constructor);
    // The class's C++ base list, from its record (ClassInfo.baseList); a class with no define has none.
    const baseList = ClassInfo.getData(Constructor)?.baseList ?? [];
    // The JavaScript parent first; a bag's base list names Carbon's first base too, usually that same parent, once.
    const bases = parent === Function.prototype || parent === Object || parent === null
      ? baseList : [ parent, ...baseList.filter(base => base !== parent) ];
    for (const base of bases) ClassInfoCompile.registerLifetime(base, capabilitiesOf, visited);

    // Only the class's own name: an inherited one names its parent. An unnamed class registers when it is defined.
    if (!Object.hasOwn(Constructor, CJS_CLASS_NAME) && !Object.hasOwn(Constructor, "className")) return;
    const name = getRegisteredClassName(Constructor);
    const record = ClassInfo.getData(Constructor);
    const hasLifetime = ctor => ClassInfo.getData(ctor)?.lifetime != null;
    if (!Object.hasOwn(Constructor, CJS_CLASS_NAME) && !baseList.length && hasLifetime(Constructor)) return;
    const destructor = Object.getOwnPropertyDescriptor(Constructor.prototype, "_Destructor");
    const capabilities = ClassInfoCompile.checkCapabilities(capabilitiesOf(Constructor), name);
    if (!destructor && !capabilities.length && !hasLifetime(Constructor) && !bases.some(hasLifetime)) return;

    const lifetime = { name, bases: bases.slice(), destructor: destructor ? destructor.value : null, capabilities: capabilities.slice() };
    const previous = record?.lifetime ?? null;
    const same = previous !== null && previous.destructor === lifetime.destructor && previous.name === name
      && previous.bases.length === bases.length && previous.bases.every((base, i) => base === bases[i])
      && previous.capabilities.length === capabilities.length && previous.capabilities.every((capability, i) => capability === capabilities[i]);
    if (same) return;
    // A lifetime is a stage-1 fact, filled before the record is built: a built record's dependants would not see it.
    if (record !== null && !ClassInfo.unbuilt.has(record)) throw new TypeError(`${name}: its lifetime changed after its record was built.`);
    (record ?? new ClassInfo(Constructor, { name })).lifetime = lifetime;
  }

  /**
   * Checks a declared capability list: an array of `ClassInfoCompile.Capability` names, each once.
   *
   * The one place the names are checked, for a define's and the graph's own definitions.
   *
   * @param {*} capabilities The declared list.
   * @param {string} name The declaring class, for the message.
   * @returns {string[]} The same list.
   * @throws {TypeError} For a list that is not an array, an unknown name or a repeated one.
   */
  static checkCapabilities(capabilities, name)
  {
    if (!Array.isArray(capabilities)) throw new TypeError(`${name}: capabilities is a list of capability names.`);
    const known = Object.values(ClassInfoCompile.Capability);
    for (let i = 0; i < capabilities.length; i++)
    {
      if (!known.includes(capabilities[i])) throw new TypeError(`${name}: unknown capability ${String(capabilities[i])}; the names are ${known.join(", ")}.`);
      if (capabilities.indexOf(capabilities[i]) !== i) throw new TypeError(`${name}: capability ${capabilities[i]} is listed twice.`);
    }
    return capabilities;
  }

  /**
   * Ours: what instances of a class can do, which the class declares (`define({ capabilities })`) and a door checks.
   * `DESTRUCT`: an instance may be ended with `Destruct`; it reaches every class below along the base list.
   *
   * @enum {string}
   */
  static Capability = Object.freeze({ DESTRUCT: "destruct" });

  /** Stable class identity. */
  static className = "ClassInfoCompile";
}
