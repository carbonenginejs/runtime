// Ours: what a class's ClassInfo compiles to for JavaScript (stage 3 of the class's build, ClassInfo._build), and the
// lifetime facts the teardown compiles from.
import { BlueStructureDataType } from "./consts/index.js";
import { ClassInfo } from "./ClassInfo.js";
import { CJS_CLASS_NAME, getRegisteredClassName } from "./className.js";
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
   * The class's own rows: its member table as declared, every row, then the define's CJS rows
   * (`ClassInfo._typedFields`).
   *
   * Carbon has a row only for what a macro exposes, and reads a property through its accessors.
   *
   * @type {import("./VarEntry.js").VarEntry[]}
   */
  ownMembers = [];

  /**
   * The exposure chain's records, the class first, which a walk reads per object to admit a subclass in a slot typed as
   * its chain parent.
   *
   * @type {ClassInfo[]}
   */
  chain = [];

  /**
   * Every native and declared base, transitively, as constructor identities, native ancestry first: what
   * `BeClasses.DynamicCast` answers.
   *
   * JavaScript has no multiple-inheritance RTTI.
   *
   * @type {Function[]}
   */
  bases = [];

  /**
   * The registered IIDs reached through the class's exposure table and its exposure parents'; none for a class
   * without a table.
   *
   * Carbon: BlueClasses::QueryThisInterface (blueexposure/BlueClasses.cpp:388-400), which walks the tables each call.
   *
   * @type {Set<string>}
   */
  interfaces = new Set();

  /**
   * What ends an instance: whether the class has an `OnDestruct`, every level's `_Destructor`, most derived first,
   * and whether ending it does nothing (`endsEmpty`); null for a class with no lifetime.
   *
   * Carbon's C++ destructor chain runs on its own.
   *
   * @type {{onDestruct: boolean, endsEmpty: boolean, destructors: Function[], levels: object[]}|null}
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
    compiled.bases = ClassInfoCompile._compileBases(info);
    compiled.interfaces = ClassInfoCompile._compileInterfaces(info);
    compiled.teardown = info.lifetime ? ClassInfoCompile.compileTeardown(info) : null;
    return compiled;
  }

  /**
   * The class's own rows (`ownMembers`): its member table as the bag declares it, every row in declaration order, as
   * Carbon's `s_attributes` keeps every MAP_* line (BlueExposureMacrosPython.h:34, :174-228); then the define's CJS rows
   * (`ClassInfo._typedFields`). Nothing is left out or regrouped here: the walks select rows by origin and edit flags
   * (`ClassInfo.GetEntries`).
   *
   * @param {ClassInfo} info The record.
   * @returns {import("./VarEntry.js").VarEntry[]} The rows.
   */
  static _compileOwnMembers(info)
  {
    return [ ...info.memberTable, ...info._typedFields ];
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
    const layout = info === null ? undefined : ClassInfoCompile._structureLayouts.get(info);
    if (layout !== undefined) return layout;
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
    const compiled = { size: info.structureSize, boundaries, Item, fields };
    ClassInfoCompile._structureLayouts.set(info, compiled);
    return compiled;
  }

  /** Each item class's compiled layout by its record, built once: every list of the class reads it. */
  static _structureLayouts = new WeakMap();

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
      const own = record === null ? [] : record.exposed ? record.baseList : record.lifetime === null ? [] : record.lifetime.bases;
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
   * Own IID names and the exposure chain's: each record's interface table, then its exposure parent's. A class whose
   * define declares no exposure (no rows, interfaces or chain, so no table) answers with its nearest JavaScript
   * ancestor's that has a table, or with IRoot when that ancestor is IRoot itself: a C++ class without EXPOSURE_BEGIN
   * inherits its parent's ClassType, and every exposed table holds IRoot (BlueExposureMacrosPython.h:31-42). A plain
   * struct, which is no IRoot, answers with none.
   *
   * Carbon: BlueClasses::QueryThisInterface (blueexposure/BlueClasses.cpp:376-400), which walks the class's table and
   *   each `mParentClassInfo`, never a C++ base.
   *
   * @adapted every native interface offset is the same object; membership is compiled once.
   * @param {ClassInfo} info The class whose exposed interfaces are built.
   * @returns {Set<string>} Registered IID names, without importing mapped classes' tables or base ancestry.
   * @throws {TypeError} For a cycle.
   */
  static _compileInterfaces(info)
  {
    if (info.interfaceTable.length === 0 && !info.interface)
    {
      for (let type = Object.getPrototypeOf(info.ctor); typeof type === "function" && type !== Function.prototype; type = Object.getPrototypeOf(type))
      {
        const parent = ClassInfo.getData(type);
        if (parent === null) continue;
        if (parent.interfaceTable.length !== 0) return ClassInfo.ready(parent).compiled.interfaces;
        if (parent.classId === "IRoot") return new Set([ "IRoot" ]);
      }
      return new Set();
    }

    const interfaces = new Set();
    for (const record of ClassInfoCompile.getExposureChain(info))
      for (const name of record.interfaceTable) interfaces.add(name);
    return interfaces;
  }

  /**
   * The destructor order along the lifetime bases, most derived first, without constructing an instance.
   *
   * Carbon: the C++ destructor chain, most derived body first.
   *
   * `endsEmpty` is the class part of an ending that does nothing: no level has a `_Destructor`, no class in its chain
   * defines `OnDestruct`, no level owns an object member, and no base is `IBlueAsyncResNotifyTarget`, so it holds no resource
   * link. The desMan adds the object part (no weak reference or wrapper) and ends such a child at once.
   *
   * @param {ClassInfo} info A record with a lifetime.
   * @returns {{onDestruct: boolean, endsEmpty: boolean, destructors: Function[], levels: object[]}} The teardown,
   *   including each level's body and reverse-declaration storage members before its bases.
   * @throws {TypeError} For a cycle, or a base named but not defined.
   */
  static compileTeardown(info)
  {
    const seen = new Set(), active = new Set(), destructors = [], levels = [];
    // Looked up by name: it is defined above this layer.
    const notifyTarget = ClassInfo.getData("IBlueAsyncResNotifyTarget");
    let resourceLink = false;
    const visit = owner =>
    {
      if (active.has(owner)) throw new TypeError("Cyclic graph ancestry.");
      if (seen.has(owner)) return;
      active.add(owner);
      for (const base of owner.lifetime.bases)
      {
        const parent = ClassInfo.getData(base);
        if (typeof base === "string" && !parent) throw new TypeError(`Unknown graph base: ${base}, a base of ${owner.lifetime.name}`);
        if (parent !== null && parent === notifyTarget) resourceLink = true;
        if (parent !== null && parent.lifetime !== null) visit(parent);
      }
      active.delete(owner);
      seen.add(owner);
      if (owner.lifetime.destructor) destructors.push(owner.lifetime.destructor);
      levels.push({ owner, destructor: owner.lifetime.destructor, members: owner.storageMembers.slice().reverse() });
    };
    visit(info);

    // The prototype whose OnDestruct the class runs, or null.
    let definer = info.ctor.prototype;
    while (definer !== null && !Object.hasOwn(definer, "OnDestruct")) definer = Object.getPrototypeOf(definer);
    const onDestruct = definer !== null;
    const ownsObjects = levels.some(level =>
      level.members.some(row => ClassInfo._HoldsObjects(row) && row.edgeKind !== "weak" && !row.notOwned));
    const endsEmpty = destructors.length === 0 && !onDestruct && !ownsObjects && !resourceLink;
    return { onDestruct, endsEmpty, destructors: destructors.reverse(), levels: levels.reverse() };
  }

  /**
   * Records a class's lifetime facts at its define: its base list and its own `_Destructor`, each base's first. A
   * class known only by its JavaScript parent (no definition, no declared base list) keeps the lifetime it was given.
   *
   * Carbon: the C++ destructor chain, which needs no record.
   *
   * @param {Function} Constructor The class being defined.
   * @param {Set<Function>} [visited] The classes this registration has reached.
   * @returns {void}
   * @throws {TypeError} If an already compiled record's lifetime changes.
   */
  static registerLifetime(Constructor, visited = new Set())
  {
    if (visited.has(Constructor)) return;
    visited.add(Constructor);
    const parent = Object.getPrototypeOf(Constructor);
    // The class's C++ base list, from its record (ClassInfo.baseList); a class with no define has none.
    const record = ClassInfo.getData(Constructor);
    const baseList = record === null ? [] : record.baseList;
    // The JavaScript parent first; a bag's base list names Carbon's first base too, usually that same parent, once.
    const bases = parent === Function.prototype || parent === Object || parent === null
      ? baseList : [ parent, ...baseList.filter(base => base !== parent) ];
    for (const base of bases) ClassInfoCompile.registerLifetime(base, visited);

    // Only the class's own name, the one its define stamped: an inherited one names its parent. An unnamed class
    // registers when it is defined.
    if (!Object.hasOwn(Constructor, CJS_CLASS_NAME)) return;
    const name = Constructor[CJS_CLASS_NAME];
    const previous = record === null ? null : record.lifetime;
    const destructor = Object.getOwnPropertyDescriptor(Constructor.prototype, "_Destructor");
    const lifetime = { name, bases: bases.slice(), destructor: destructor ? destructor.value : null };
    const same = previous !== null && previous.destructor === lifetime.destructor && previous.name === name
      && previous.bases.length === bases.length && previous.bases.every((base, i) => base === bases[i]);
    if (same) return;
    // A lifetime is a stage-1 fact, filled before the record is built: a built record's dependants would not see it.
    if (record !== null && !ClassInfo.unbuilt.has(record)) throw new TypeError(`${name}: its lifetime changed after its record was built.`);
    (record ?? new ClassInfo(Constructor, { name })).lifetime = lifetime;
  }

  /** Stable class identity. */
  static className = "ClassInfoCompile";
}
