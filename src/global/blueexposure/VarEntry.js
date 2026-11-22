// Source: blueexposure/include/BlueTypes.h:321-375 (Be::VarEntry)
// Source: blueexposure/include/BlueExposureMacros.h:141-169 (MAP_MEMBER, MAP_ATTRIBUTE, MAP_ATTRIBUTE_WITH_CHOOSER)
// Source: blueexposure/include/BlueExposureMacrosPython.h:182-230 (MAP_PROPERTY, _READONLY, _PERSISTED)
import { EDITFLAGS, VARTYPE } from "../consts/blue.js";
import { blueEnums } from "../enums/CjsBlueEnumRegistry.js";
import { BlueVariable } from "./BlueVariable.js";
import { ClassInfo } from "./ClassInfo.js";
import { ClassInfoCompile } from "./ClassInfoCompile.js";
import { getRegisteredClassName } from "./className.js";
import { GRAPH_TYPES, GraphMemberFlags } from "./graphTypes.js";
import { getRegisteredConstructor } from "./registry.js";
import { OURS_ROW_PREFIX, PROPERTY_MACROS, ROW, STRUCT_TYPES, exposureName } from "./meta.js";
import { normalizeEnumDefinition } from "./type.js";

// The helpers below are VarEntry.create__Member's: they turn a declared type into a row's type facts, and only it
// (and the statics that expose its parts) reads them.

/** The bits of a bag row's flags its row's graph flags keep: Carbon's access and serialization bits and the editor's. */
const ROW_FLAG_BITS = EDITFLAGS.READ | EDITFLAGS.WRITE | EDITFLAGS.NOTIFY | EDITFLAGS.HIDDEN | EDITFLAGS.PERSIST | EDITFLAGS.RPERSIST | EDITFLAGS.EDMASK;

/** Float vector types whose components are float32, for an element row on one of them. */
const FLOAT_VECTOR_TYPES = new Set([ "vec2", "vec3", "vec4", "quat", "color" ]);

/** The VARTYPEs that hold an object. A trait with one is an object member, which `declaredMemberType` works out itself. */
const OBJECT_STORAGE = new Set([ VARTYPE.IROOT, VARTYPE.IROOTPTR, VARTYPE.IROOTWEAKREF ]);

/**
 * A declared container's interface, the member's IID in Carbon (BlueTypeTraits.h:376-389), which Carbon's reader
 * casts the member to (IRootReader.cpp:161-188). A std::vector or std::set member has no Blue interface.
 */
const CONTAINER_IIDS = Object.freeze({ list: "IList", set: null, map: "IBlueDict" });

/** The graph type of a std::vector's item row, by the edge that holds its objects. */
const VECTOR_ITEM_TYPES = Object.freeze({ embed: "root", ref: "rootRef", refWeak: "rootRef", weak: "rootWeak" });

/** How each object type holds its object on the graph. `type.object.ref.weak` is a rootRef on the edge `refWeak`. */
const KIND_EDGES = Object.freeze({ rootRef: "ref", rootWeak: "weak", root: "embed", rawStruct: "embed", list: "ref", array: "ref", set: "ref", structList: "embed" });

/** The object types an array's item may be: `type.object.embed`, `ref` (and `ref.weak`) and `weak`. */
const OBJECT_ITEMS = new Set([ "root", "rootRef", "rootWeak" ]);

/**
 * Whether the type table names a type.
 *
 * @param {*} name A type name.
 * @returns {boolean} Whether it does.
 */
function isTypeName(name)
{
  return Object.hasOwn(GRAPH_TYPES, name);
}

/**
 * The class a declared object type holds: a reference's or embed's class, a container's item or value class.
 *
 * @param {object} type The declared type.
 * @returns {string|Function|null} The class or its registered name, or null.
 */
function heldClass(type)
{
  const item = type.kind === "list" || type.kind === "array" || type.kind === "set" ? type.itemType : type.kind === "map" ? type.valueType : undefined;
  if (item === undefined) return type.className ?? null;
  // A type name is no class: `type.array("rootRef")` holds any object, `type.array("uint32")` none.
  if (typeof item === "string") return isTypeName(item) ? null : item;
  return typeof item === "function" ? item : item?.className ?? null;
}

/**
 * The classes a map of objects holds, or undefined when the member is not a map of objects. A value named by its
 * object type (`type.map("rootRef")`, `{ kind: "rootRef" }` with no class) holds any object: no names.
 *
 * @param {object} type The declared type.
 * @returns {string[]|undefined} The class names.
 */
function mapValueClasses(type)
{
  if (type.kind !== "map") return undefined;
  const value = type.valueType;
  if (value === "rootRef" || (value?.kind === "rootRef" && !value.className)) return [];
  // A constructor names its class, as `heldClass` and `declaredTypes` read one.
  const name = typeof value === "function" ? getRegisteredClassName(value) : typeof value === "string" ? value : value?.kind === "rootRef" ? value.className : undefined;
  return name === undefined || isTypeName(name) ? undefined : [ name ];
}

/**
 * What a map or list of plain values holds on the graph: a type name, or a nested list of one.
 *
 * @param {string|object|undefined} item The declared item.
 * @returns {string|object|undefined} The graph's item, or undefined when it is not plain.
 */
function plainItem(item)
{
  if (typeof item === "string") return isTypeName(item) && !KIND_EDGES[item] ? item : undefined;
  if (item?.kind !== "list" && item?.kind !== "array") return undefined;
  const nested = plainItem(item.itemType);
  return nested === undefined ? undefined : { type: item.kind === "array" ? "array" : "values", item: nested, collection: item.kind };
}

/**
 * The item type name of a list or array of plain values, or null for any other member.
 *
 * @param {object} type The declared type.
 * @returns {string|object|null} The item type, including a nested collection.
 */
function valuesItem(type)
{
  if (type.kind !== "list" && type.kind !== "array") return null;
  const nested = plainItem(type.itemType);
  if (nested !== undefined) return nested;
  const item = typeof type.itemType === "string" ? type.itemType : type.itemType?.kind;
  return isTypeName(item) && !KIND_EDGES[item] ? item : null;
}

/**
 * How a member holds its objects on the graph, or undefined for a value. A private field cannot be walked, and an
 * array of plain values is not an object list. An array whose item is an object type (`type.object.embed.array("X")`,
 * or `type.array("rootRef")` by its name) holds each item as that type does.
 *
 * @param {object} type The declared type.
 * @param {string|symbol|undefined} key The member's key.
 * @returns {string|undefined} The edge: embed, ref, refWeak or weak.
 */
function edgeKindOf(type, key)
{
  if (typeof key === "string" && key.startsWith("#")) return undefined;
  const kind = type.kind;
  const declared = kind === "array" ? type.itemType : null;
  const item = typeof declared === "string" && OBJECT_ITEMS.has(declared) ? { kind: declared } : declared;
  if (typeof item === "object" && item !== null && OBJECT_ITEMS.has(item.kind)) return item.owned === false ? "refWeak" : KIND_EDGES[item.kind];
  const held = heldClass(type);
  if (kind === "array" && (!held || held === "unknown" || isTypeName(held))) return undefined;
  return type.owned === false ? "refWeak" : KIND_EDGES[kind];
}

/**
 * A declared type as the graph's definition takes it: the graph type name, a values item, the edge that holds its
 * objects, the count and a path's accepted files. A type the table does not name stays Invalid, which throws when
 * used.
 *
 * @param {object} type The declared type.
 * @param {string|symbol|undefined} key The member's key.
 * @returns {{type: (string|undefined), item: *, collection: (string|undefined), length: (number|undefined), options: (object|undefined), edge: ({kind: string, collection: (string|null), type: string[]}|null)}} The graph member's type facts.
 */
function graphMemberOf(type, key)
{
  const kind = type.kind;
  const mapClasses = mapValueClasses(type);
  if (mapClasses !== undefined) return { type: "map", edge: { kind: "ref", collection: "map", type: mapClasses } };
  if (kind === "map")
  {
    const item = plainItem(type.valueType);
    if (item !== undefined) return { type: "valuesMap", item, edge: null };
  }
  const item = valuesItem(type);
  // A ported std::vector is the graph's `array`, of values or objects; its item row says which.
  if (item !== null) return { type: kind === "array" ? "array" : "values", item, collection: kind, length: type.length, edge: null };

  const edge = edgeKindOf(type, key);
  // A typed array is named for its constructor (`Float32Array` is `float32Array`); one declared without it has none.
  const name = kind === "typedArray" ? (typeof type.arrayType === "string" ? type.arrayType.charAt(0).toLowerCase() + type.arrayType.slice(1) : undefined) : kind;
  return {
    type: isTypeName(name) && (edge || (name !== "map" && name !== "list" && name !== "array")) ? name : undefined,
    // A std::vector's objects are each held as an object member of its edge is.
    item: kind === "array" && edge ? { type: VECTOR_ITEM_TYPES[edge], edge: { kind: edge, type: VarEntry.declaredTypes(type) } } : undefined,
    length: type.length,
    options: kind === "path" || kind === "wpath" ? { accepts: type.accepts ?? [] } : undefined,
    edge: edge ? {
      kind: edge,
      collection: kind === "structList" ? "list" : kind === "list" || kind === "array" || kind === "set" ? kind : null,
      type: VarEntry.declaredTypes(type)
    } : null
  };
}

/**
 * Whether a declared item names a value type (`type.vec4.array()` holds `vec4`), not a class.
 *
 * @param {object|string|Function|undefined} itemType The declared item.
 * @returns {boolean} Whether its trait stores a value.
 */
function isValueItem(itemType)
{
  const kind = typeof itemType === "string" ? itemType : typeof itemType === "object" && itemType !== null ? itemType.kind : undefined;
  return typeof kind === "string" && isTypeName(kind) && !OBJECT_STORAGE.has(GRAPH_TYPES[kind].storage);
}

/**
 * The accessor descriptor for a key, wherever it is on the prototype chain.
 *
 * @param {object} prototype The class prototype.
 * @param {string} key The property key.
 * @returns {PropertyDescriptor|null} The descriptor, or null.
 */
function findDescriptor(prototype, key)
{
  for (let target = prototype; target; target = Object.getPrototypeOf(target))
  {
    const descriptor = Object.getOwnPropertyDescriptor(target, key);
    if (descriptor) return descriptor;
  }
  return null;
}

/**
 * One row of a class's member table: Carbon's `Be::VarEntry`, which
 * `MAP_ATTRIBUTE` and `MAP_PROPERTY*` push into the table `EXPOSURE_BEGIN`
 * starts (BlueExposureMacrosPython.h:35). Filled by `create__Member` when its
 * class is defined (`ClassInfo.define`).
 *
 * Adapted: Carbon's `mOffset` and `mSize` locate the member's bytes in the
 * object; a JavaScript member is located by its property key, so `key` stands
 * in for both. Carbon's table holds only Blue rows; ours also holds the rows
 * our own classes declare with `meta.map*`, and `origin` says which a row is
 * (`be` is `meta` plus Blue, decorator-upgrade.md § 6.8).
 *
 * Ours, on the same row: what Carbon reads from the C++ member type and a
 * JavaScript property cannot say - the element index, the sign, the float
 * count, what an IROOT member is, and the classes it may hold. The readers read
 * them here; names the compile cannot resolve yet resolve on first read. And what
 * the graph's value operations and walks need: its BlueVariable (`variable`) and
 * how the member holds another object. A row belongs to one class; every table
 * built from rows lists the same objects.
 *
 * Carbon: Be::VarEntry (blueexposure/include/BlueTypes.h:321-375)
 *
 * @adapted `key` stands in for `mOffset` and `mSize`, and the table also carries our own `meta.map*` rows, told apart by `origin`.
 */
export class VarEntry
{

  /**
   * `mName`: the exposed name.
   *
   * @implemented
   */
  name = "";

  /**
   * `mType`: the member's VARTYPE, from its declared type; INVALID for a type with none.
   *
   * @implemented
   */
  type = VARTYPE.INVALID;

  /**
   * The member's JavaScript key.
   *
   * Stands in for mOffset: a JavaScript member is found by its key, not a byte offset.
   */
  key = "";

  /**
   * Whose row this is, a `ClassInfo.Origin` value: BLUE when Carbon's exposure macro wrote it,
   * BLUE_IMPOSTER when ours (`meta.map*`) did. CJS on an unexposed typed member. Null until its declaration assigns an origin.
   *
   * Carbon's table holds only Carbon's rows.
   *
   * @type {string|null}
   */
  origin = null;

  /**
   * `mIID`: the interface or class a reference member holds, the interface a container member is (`IList`,
   * `IBlueDict`, `IBlueStructureList`), or the Blue math wrapper a wrapped member is persisted as, by registered
   * name; or the IID of a value member's type, Carbon's `Rotation`, `Color` and `Matrix` (BlueTypeTraits.h:432-457)
   * and our `Path` and `Expression` (graph plan § 2.2); or null.
   *
   * @implemented
   */
  iid = null;

  /**
   * `mDescription`: Carbon's doc string. Ours live in JSDoc, so it is empty unless the row's `ui` gives a
   * `description` (`ClassInfoUI.setData`).
   *
   * @implemented
   */
  description = "";

  /**
   * Ours: the member's editor facts (`meta.ui`, `ClassInfoUI.setData`), or null when it has none. Carbon writes them
   * as `:jessica-*:` lines in `mDescription` (BlueTypes.h:329); ours are VarEntryUI's fields. Set once.
   *
   * @type {import("./VarEntryUI.js").VarEntryUI|null}
   */
  ui = null;

  /**
   * `mEditFlags`: `Be::EDITFLAGS` bits.
   *
   * @implemented
   */
  editFlags = 0;

  /**
   * The element of an array member this row names, or -1 for the whole member.
   *
   * Carbon's row is a byte offset, so an element is just another offset.
   */
  index = -1;

  /**
   * Ours: the key of the member's value in the holder `beMapMemberOffset` returns (blueUtil.js): `index` for an
   * element row, else `key`.
   *
   * Carbon's `mOffset` locates the value in one step; JavaScript needs the holder and a key in it.
   *
   * @returns {string|number} The key in the holder.
   */
  get slot()
  {
    return this.index < 0 ? this.key : this.index;
  }

  /**
   * Whether an integer member is signed.
   *
   * Carbon reads the sign from the C++ member type (IRootReader.cpp:131-139).
   */
  signed = false;

  /**
   * Whether a null item stays in the member's collection.
   *
   * Ours only: Carbon always drops a null list item (BlackReader.cpp:498-503).
   */
  keepsNulls = false;

  /**
   * A structure list's item class, or its registered name, or null.
   *
   * Carbon's list object answers GetStructureDefinition() itself (BlackReader.cpp:547).
   */
  structClass = null;

  /**
   * Whether the row is an attribute or a property.
   *
   * Carbon tells them apart by mGetProperty and mSetProperty; the graph's tables ask before either is set.
   *
   * @type {"attribute"|"property"}
   */
  role = "attribute";

  /**
   * The member's `BlueVariable` (BlueVariable.js): its VARTYPE's AreEqual, conversions and Copy, resolved once when
   * the row compiles, so a call is `entry.variable.AreEqual(entry, a, b)` with no table lookup.
   *
   * Carbon looks it up per call (`GetBlueVariableFromVarType(entry->mType)`, BlueMemberIterator.cpp:146).
   *
   * @type {import("./BlueVariable.js").BlueVariable|null}
   */
  variable = null;

  /**
   * Whether a value operation may assign the value with no handler call.
   *
   * A JavaScript primitive needs no copy; Carbon copies mSize bytes either way.
   *
   * @type {boolean}
   */
  direct = false;

  /**
   * An array member's element count, 0 for any length. Carbon's GetFloatArraySize, GetDoubleArraySize and
   * GetIntArraySize read it.
   *
   * Carbon divides mSize; a JavaScript member has no byte size.
   *
   * @type {number}
   */
  length = 0;

  /**
   * An integer member's width in bits.
   *
   * Carbon has mSize.
   *
   * @type {number}
   */
  bits = 0;

  /**
   * The typed-array class an array member stores, or null.
   *
   * Carbon's member is a C++ array of a known element type.
   *
   * @type {Function|null}
   */
  ctor = null;

  /**
   * A check a value must pass, or null.
   *
   * C++ refuses a wrongly typed value at compile time; a JavaScript member takes anything.
   *
   * @type {((value: *) => boolean)|null}
   */
  check = null;

  /**
   * The compiled row for the items of a values list or of a ported std::vector (values or objects), or null.
   *
   * Carbon's list knows its own item type.
   *
   * @type {VarEntry|null}
   */
  item = null;

  /**
   * The member's Be::EDITFLAGS with ours merged in, and the graph's own bits (GraphMemberFlags).
   *
   * `editFlags` above keeps what Carbon's macro wrote.
   *
   * @type {number}
   */
  flags = 0;

  /**
   * Anything rare the member's definition carries, or null.
   *
   * Ours only: a slot, so a rare fact does not widen every row.
   *
   * @type {object|null}
   */
  options = null;

  /**
   * How the member holds another object: "embed", "ref", "refWeak", "weak", or null for a value.
   *
   * Carbon reads it from the member's C++ type: a value member, a smart pointer or a weak one.
   *
   * @type {string|null}
   */
  edgeKind = null;

  /**
   * The class names an object member may hold, the declared one first; empty means any, and a value member
   * holds none. Null only on a row `create__Member` did not fill.
   *
   * Carbon's row has one mIID; ours may accept several.
   *
   * @type {string[]|null}
   */
  edgeType = null;

  /**
   * How JavaScript stores a container member: "list" (a BlueList or a plain array, and a structure list's
   * records), "array" (a ported std::vector), "set", "map", or null.
   *
   * Carbon casts the live member to find out (IRootReader.cpp:161-188); a plain JavaScript array cannot be cast, so the row says.
   *
   * @type {string|null}
   */
  collection = null;

  /**
   * The class record that declares this row; null on an item row.
   *
   * Carbon's row sits in its class's own table and needs no pointer back.
   *
   * @type {import("./ClassInfo.js").ClassInfo|null}
   */
  owner = null;

  /** The structure layout, once asked for. */
  _structure = undefined;

  /**
   * Whether `mEditFlags` has NOTIFY.
   *
   * @returns {boolean} True when it has.
   */
  get notify()
  {
    return (this.editFlags & EDITFLAGS.NOTIFY) !== 0;
  }

  /**
   * Whether an accessor takes the value.
   *
   * @returns {boolean} True when the row has a getter or a setter.
   */
  get isProperty()
  {
    return this.getProperty !== null || this.setProperty !== null;
  }

  /**
   * Carbon: VarEntry::GetFloatArraySize (blueexposure/include/BlueTypes.h:339-349)
   *
   * @adapted Carbon divides mSize by sizeof(float); ours returns the element count the row holds.
   * @returns {number} The float count of a FLOATARRAY member, else 1.
   */
  GetFloatArraySize()
  {
    return this.type === VARTYPE.FLOATARRAY ? this.length : 1;
  }

  /**
   * Carbon: VarEntry::GetDoubleArraySize (blueexposure/include/BlueTypes.h:351-361)
   *
   * @adapted Carbon divides mSize by sizeof(double); ours returns the element count the row holds.
   * @returns {number} The double count of a DOUBLEARRAY member, else 1.
   */
  GetDoubleArraySize()
  {
    return this.type === VARTYPE.DOUBLEARRAY ? this.length : 1;
  }

  /**
   * Carbon: VarEntry::GetIntArraySize (blueexposure/include/BlueTypes.h:363-373)
   *
   * @adapted Carbon divides mSize by sizeof(int); ours returns the element count the row holds.
   * @returns {number} The int count of an INTARRAY member, else 1.
   */
  GetIntArraySize()
  {
    return this.type === VARTYPE.INTARRAY ? this.length : 1;
  }

  /**
   * The classes in `edgeType`; only an explicitly untyped edge returns an empty list.
   * Resolve names on each access so declarations can precede registration and observe removal or replacement.
   *
   * @returns {Function[]} The declared classes.
   * @throws {TypeError} When a declared edge type is not registered at access time.
   */
  get iids()
  {
    const found = [];
    for (const accepted of this.edgeType ?? [])
    {
      const Class = typeof accepted === "function" ? accepted : getRegisteredConstructor(accepted);
      if (!Class) throw new TypeError(`Graph edge type '${accepted}' is not registered.`);
      found.push(Class);
    }
    return found;
  }

  /**
   * A structure list's layout: the item class's `meta.struct` record, each
   * field as an entry the handlers read as a member, or null.
   *
   * @returns {{size: number, boundaries: number[], Item: Function, fields: object[], definition: object}|null} The layout.
   * @throws {TypeError} When the item class is unregistered or declares no structure.
   */
  get structure()
  {
    if (this._structure !== undefined) return this._structure;
    this._structure = this.structClass ? ClassInfoCompile.structureLayout(this.structClass) : null;
    return this._structure;
  }

  /**
   * `mChooserTable`: `[name, value, description]` rows, or null. A chooser that
   * names its enum is resolved on first read: the enum may register after the class.
   *
   * @implemented
   * @returns {Array<Array<*>>|null} The rows.
   */
  get chooserTable()
  {
    if (this._chooserSource !== null)
    {
      const { entries, enumType, required } = this._chooserSource;
      const resolved = entries ?? (enumType === null ? null : VarEntry._enumChooser(enumType, required));
      this._chooserTable = resolved ? resolved.map(item => [ item.name, item.value, item.description || "" ]) : null;
      this._chooserSource = null;
    }
    return this._chooserTable;
  }

  set chooserTable(rows)
  {
    this._chooserTable = rows;
    this._chooserSource = null;
  }

  /**
   * Ours: the rows, once resolved.
   *
   * @type {Array<Array<*>>|null}
   */
  _chooserTable = null;

  /**
   * Ours: where the rows come from until first read: given entries, or an enum by name.
   *
   * @type {{entries: (object[]|null), enumType: (string|null), required: boolean}|null}
   */
  _chooserSource = null;

  /**
   * Ours: records where `chooserTable` comes from, resolved on its first read.
   *
   * @param {object[]|null} entries The chooser's `{ name, value, description }` entries, when declared inline.
   * @param {string|null} enumType Otherwise the registered enum that supplies them.
   * @param {boolean} required Whether that enum must register a chooser.
   */
  setChooserSource(entries, enumType, required)
  {
    this._chooserSource = { entries, enumType, required };
  }

  /**
   * Ours: the enum a `type.enum` member names, as declared: a registered enum's qualified name, or the name of a
   * static of the declaring class. Null for a member with no enum. It leaves `chooserTable` alone, which only a
   * chooser declaration fills, as only `MAP_ATTRIBUTE_WITH_CHOOSER` fills `mChooserTable` (BlueExposureMacros.h:163-167).
   *
   * Carbon's row has the ENUM edit flag and its chooser table, and no enum name.
   *
   * @type {string|null}
   */
  enumType = null;

  /**
   * Ours: a registered enum's chooser entries, which `chooserTable` turns into rows on its first read. Carbon's
   * choosers are `BLUE_REGISTER_ENUM_EX` tables, so the registry holds them.
   *
   * Carbon's macro takes the table itself (BlueExposureMacros.h:163-169); ours names the enum, which may register after
   * the class.
   *
   * @param {string} enumType The enum's registered name.
   * @param {boolean} required Whether a missing chooser is an error, as for a `chooser` declaration.
   * @returns {object[]|null} The `{ name, value, description }` entries, or null.
   * @throws {TypeError} When a required chooser is not registered.
   */
  static _enumChooser(enumType, required)
  {
    const info = blueEnums.GetEnumInfo(enumType);
    if (info.chooser === undefined)
    {
      if (required) throw new TypeError(`Enum ${enumType} registers no chooser.`);
      return null;
    }
    return info.chooser;
  }

  /**
   * Ours: the readable type name of a row, derived from its VARTYPE, iid, sign and length. A row stores no type name
   * (graph plan § 2.2): an object member is named by its VARTYPE, a container by the interface Carbon's member has
   * (`IList`, `IBlueDict`, `IBlueStructureList`), a member persisted through a Blue math wrapper (an IROOT with
   * any other iid and a count) by the float type of that count, and a value member by the first type name whose
   * VARTYPE, sign and count agree, the one whose iid is the row's first. A row whose iid no name holds (a
   * reference's class) takes a name that holds none. Where two names agree on all four, the first is returned
   * (the type table's order, graphTypes.js).
   *
   * Carbon switches on mType and needs no name. The sign is ours: Carbon reads it from the C++ member type.
   *
   * @param {VarEntry} row A compiled row.
   * @returns {string} The type name, or "invalid" when no name agrees.
   */
  static typeNameOf(row)
  {
    const { type, iid, length, signed } = row;
    if (type === VARTYPE.IROOT && iid !== null)
    {
      if (Object.hasOwn(VarEntry._containerIids, iid)) return VarEntry._containerIids[iid];
      // The wrapper's iid is not the value's: any float type of that count, the first if several.
      if (length > 0) return VarEntry._firstTypeName(VARTYPE.FLOATARRAY, length, undefined, false);
    }
    return VarEntry._firstTypeName(type, length, iid, signed);
  }

  /**
   * Ours: the type name a container's interface gives its row; the interfaces the compile gives a container
   * member (BlueTypeTraits.h:376-389) and a structure list.
   *
   * @type {Object<string, string>}
   */
  static _containerIids = { IList: "list", IBlueDict: "map", IBlueStructureList: "structList" };

  /**
   * Ours: the first type name with this VARTYPE and sign whose iid and count agree. A name with the row's iid comes
   * before one with none, and a name with the row's count before one with no fixed count, which takes any.
   *
   * @param {number} type A VARTYPE.
   * @param {number} length The row's count.
   * @param {string|null|undefined} iid The row's iid; undefined takes a name with any iid.
   * @param {boolean} signed The row's sign.
   * @returns {string} The name, or "invalid".
   */
  static _firstTypeName(type, length, iid, signed)
  {
    let found = "invalid", rank = 4;
    for (const name in GRAPH_TYPES)
    {
      const trait = GRAPH_TYPES[name];
      if (trait.storage !== type || (trait.signed === true) !== signed) continue;

      const traitIid = trait.iid ?? null, fixed = trait.length ?? 0;
      const sameIid = iid === undefined || traitIid === iid;
      if ((!sameIid && traitIid !== null) || (fixed !== 0 && fixed !== length)) continue;

      // 0: iid and count agree; 1: iid agrees, any count; 2: the name has no iid; 3: no iid, any count.
      const at = (sameIid ? 0 : 2) + (fixed === length ? 0 : 1);
      if (at < rank)
      {
        found = name;
        rank = at;
      }
    }
    return found;
  }

  /**
   * `mGetProperty`: the property's getter, or null for an attribute.
   *
   * @implemented
   */
  getProperty = null;

  /**
   * `mSetProperty`: the property's setter, or null for an attribute or a read-only property.
   *
   * @implemented
   */
  setProperty = null;

  /**
   * Fills one row of a class's member table from one line of its bag: Carbon's MAP_* macro, which builds the row from
   * its arguments (exposed name, member, flags) and the C++ member's type. The row reads its member's facts by its
   * target JS key, the row's last entry (by default its own name), so two rows may name one member and both read its
   * facts. A member the class declares itself has its facts in the class's pending input; a member it does not takes
   * the facts of the row of that key on a record its bag relates it to (`_findRelatedRow`: chainTo, then interfaces
   * and inherit, the C++ base list), never along `extends`; one with neither is its accessor or method, with no type.
   * A row on a key the class neither has nor inherits is refused, as a MAP_* line naming a missing member does not
   * compile.
   *
   * The bag row (meta.js `exposureRowConstants`): `[ATTR, name, flags, key?]`, `[ATTR_CHOOSER, name, flags, chooser,
   * key?]`, `[ATTR_INDEX, name, flags, index, key]`, `[ATTR_BINARY, name, key?]` and `[PROP | PROP_RO |
   * PROP_PERSISTED, name, key?]`; a `meta` kind is ours (BLUE_IMPOSTER), with no macro.
   *
   * Carbon: MAP_MEMBER (blueexposure/include/BlueExposureMacros.h:141-143), which MAP_ATTRIBUTE (:149-155),
   *   MAP_ATTRIBUTE_AS_CUSTOM_BINARY_BLOCK (:157-161) and MAP_ATTRIBUTE_WITH_CHOOSER (:163-169) fill; MAP_PROPERTY,
   *   MAP_PROPERTY_READONLY and MAP_PROPERTY_PERSISTED (BlueExposureMacrosPython.h:182-230), which also take the
   *   accessors.
   *
   * @adapted the C++ member type is the member's declared facts (its `type.*` decorators), an element row on a
   *   float vector is a float32, and the row also carries what a JavaScript property cannot say (index, sign, count,
   *   edge facts) and the graph's facts; a row of ours (`meta.*`, no macro) is BLUE_IMPOSTER.
   * @param {Function} Constructor The class.
   * @param {Array} bagRow The bag's line.
   * @param {Object<string, object>} members The class's own pending input's members, by JS key.
   * @param {import("./ClassInfo.js").ClassInfo} ci The class's record, its bag's relations set.
   * @returns {VarEntry} The row.
   * @throws {TypeError} For a malformed line, a key the class neither has nor inherits, or a property without the
   *   accessors its macro takes.
   */
  static create__Member(Constructor, bagRow, members, ci)
  {
    const blue = !bagRow[0].startsWith(OURS_ROW_PREFIX);
    const kind = blue ? bagRow[0] : bagRow[0].slice(OURS_ROW_PREFIX.length);
    const entry = new VarEntry();
    entry.name = exposureName(bagRow[1]);
    entry.origin = blue ? ClassInfo.Origin.BLUE : ClassInfo.Origin.BLUE_IMPOSTER;

    // The macro's arguments.
    let macro = "MAP_ATTRIBUTE", chooser = null;
    switch (kind)
    {
      case ROW.ATTR:
        entry.editFlags = VarEntry._requireFlags(bagRow[2]);
        entry.key = bagRow[3] ?? entry.name;
        break;
      case ROW.ATTR_CHOOSER:
        macro = "MAP_ATTRIBUTE_WITH_CHOOSER";
        entry.editFlags = VarEntry._requireFlags(bagRow[2]);
        chooser = VarEntry._chooserEnum(bagRow[3]);
        entry.key = bagRow[4] ?? entry.name;
        break;
      case ROW.ATTR_INDEX:
        entry.editFlags = VarEntry._requireFlags(bagRow[2]);
        entry.index = bagRow[3];
        entry.key = bagRow[4];
        if (typeof entry.key !== "string" || !entry.key) throw new TypeError(`Exposure row ${entry.name}: ATTR_INDEX needs the array field.`);
        if (!Number.isSafeInteger(entry.index) || entry.index < 0) throw new TypeError(`Exposure row ${entry.name}: ATTR_INDEX requires the element index.`);
        break;
      case ROW.ATTR_BINARY:
        macro = "MAP_ATTRIBUTE_AS_CUSTOM_BINARY_BLOCK";
        entry.editFlags = EDITFLAGS.PERSISTONLY;
        entry.key = bagRow[2] ?? entry.name;
        break;
      case ROW.PROP:
      case ROW.PROP_RO:
      case ROW.PROP_PERSISTED:
        macro = PROPERTY_MACROS[kind];
        entry.editFlags = kind === ROW.PROP_RO ? EDITFLAGS.READ : kind === ROW.PROP_PERSISTED ? EDITFLAGS.READWRITE | EDITFLAGS.PERSIST : EDITFLAGS.READWRITE;
        entry.key = bagRow[2] ?? entry.name;
        break;
      default:
        throw new TypeError(`Exposure row ${entry.name}: unknown row kind ${String(kind)}.`);
    }

    // The member's facts: the class's own, else the row of its key on a related record, else none for a property's
    // accessor.
    const own = Object.hasOwn(members, entry.key) ? members[entry.key] : null;
    const ownDescriptor = Object.getOwnPropertyDescriptor(Constructor.prototype, entry.key);
    const inherited = own === null && ownDescriptor === undefined ? VarEntry._findRelatedRow(ci, entry.key, new Set([ ci ])) : null;
    // An attribute names a member, whose facts the class or a related record holds; a property names the accessors
    // MAP_PROPERTY* takes, which the class may inherit with no facts.
    const property = macro.startsWith("MAP_PROPERTY");
    if (own === null && ownDescriptor === undefined && inherited === null && !(property && entry.key in Constructor.prototype))
      throw new TypeError(`${getRegisteredClassName(Constructor)}: exposure row "${entry.name}" names "${entry.key}", which the class does not have or inherit.`);

    const descriptor = ownDescriptor ?? findDescriptor(Constructor.prototype, entry.key);
    const accessor = descriptor !== null && (descriptor.get !== undefined || descriptor.set !== undefined);
    // A property row's role is its accessor's; an attribute's the decorated member's, or the related row's, else the
    // accessor it names.
    entry.role = property ? (accessor ? "property" : "member") : own !== null ? own.role : inherited !== null ? inherited.role : accessor ? "property" : "member";

    let memberFlags;
    if (inherited !== null) memberFlags = VarEntry._copyMemberFacts(entry, inherited);
    else
    {
      let type = own === null ? undefined : VarEntry._memberType(own);
      // An element row's type is its array's item type, or float32 for a float vector's component.
      if (entry.index >= 0) type = type?.itemType ?? (FLOAT_VECTOR_TYPES.has(type?.kind) ? { kind: "float32" } : type);
      // MAP_ATTRIBUTE_AS_CUSTOM_BINARY_BLOCK's member is a BINARYBLOCK, whatever value it holds.
      if (macro === "MAP_ATTRIBUTE_AS_CUSTOM_BINARY_BLOCK") type = { ...type, binary: true };
      memberFlags = VarEntry._setMemberType(entry, type, entry.key);
      entry.enumType = own?.enum?.enumType ?? null;
    }
    if (chooser !== null) entry.setChooserSource(null, chooser, true);

    // Only a MAP_PROPERTY* macro writes accessors into Carbon's row; MAP_ATTRIBUTE writes it through MAP_MEMBER, whose
    // getter and setter are nullptr (BlueExposureMacros.h:142-155). An attribute over a JavaScript accessor is still
    // reached through `key`. Our own rows have no macro and follow their role.
    let propertyFlags = EDITFLAGS.NONE;
    if (blue ? property : entry.role === "property")
    {
      entry.getProperty = descriptor?.get ?? null;
      // MAP_PROPERTY_READONLY writes no setter, whatever the class defines (BlueExposureMacrosPython.h:198-212).
      entry.setProperty = blue && macro === "MAP_PROPERTY_READONLY" ? null : descriptor?.set ?? null;
    }
    if (property && accessor)
    {
      // A property row on an accessor: MAP_PROPERTY* takes the class's getter and setter (BlueExposureMacrosPython.h:182-230),
      // so it needs them, and its flags are the macro's: READ, WRITE with a setter, PERSIST when persisted.
      const where = `${getRegisteredClassName(Constructor) || "<unregistered>"}.${String(entry.key)}`;
      if (typeof entry.getProperty !== "function") throw new TypeError(`${where}: a property needs a getter.`);
      if (kind === ROW.PROP_PERSISTED && typeof descriptor.set !== "function")
        throw new TypeError(`${where}: MAP_PROPERTY_PERSISTED takes a setter; a getter alone is READ only.`);
      if (blue && kind !== ROW.PROP_RO && typeof descriptor.set !== "function") throw new TypeError(`${where}: ${macro} requires a setter.`);
      propertyFlags = EDITFLAGS.READ | (entry.setProperty !== null ? EDITFLAGS.WRITE : 0) | (kind === ROW.PROP_PERSISTED ? EDITFLAGS.PERSIST : 0);
    }

    // The graph's flags: the row's edit bits (a property row on an accessor: the accessors'), and the member's.
    entry.flags = (property && accessor ? propertyFlags : entry.editFlags & ROW_FLAG_BITS) | memberFlags
      | (macro === "MAP_ATTRIBUTE_AS_CUSTOM_BINARY_BLOCK" ? GraphMemberFlags.BINARY : 0);
    return entry;
  }

  /**
   * Ours: the CJS row of a typed member no bag row maps, which the class's compile adds to its own rows
   * (`ClassInfoCompile.ownMembers`) for our own walks: no exposure, so no edit flags; its type's editor bits.
   *
   * Carbon has a row only for what a macro exposes.
   *
   * @param {Function} Constructor The class, for an accessor's getter and setter.
   * @param {string} key The member's JS key, which names the row.
   * @param {object} member The member's facts in the class's pending input.
   * @returns {VarEntry} The row.
   */
  static create__TypedMember(Constructor, key, member)
  {
    const entry = new VarEntry();
    entry.name = key;
    entry.key = key;
    entry.origin = ClassInfo.Origin.CJS;
    entry.role = member.role;
    const type = VarEntry._memberType(member);
    const memberFlags = VarEntry._setMemberType(entry, type, key);
    entry.enumType = member.enum?.enumType ?? null;
    if (member.enum?.enumType?.includes(".")) entry.setChooserSource(null, member.enum.enumType, false);
    if (entry.role === "property")
    {
      const descriptor = findDescriptor(Constructor.prototype, key);
      entry.getProperty = descriptor?.get ?? null;
      entry.setProperty = descriptor?.set ?? null;
    }
    entry.flags = (type?.flags === true ? EDITFLAGS.FLAGS : 0) | (member.enum ? EDITFLAGS.ENUM : 0) | memberFlags;
    return entry;
  }

  /**
   * Ours: a member's declared type, or the value type of its struct layout's data type when it declares only that:
   * BlueStructureDefinition's m_dataType is its type (IBlueStructureList.h:116-122).
   *
   * @param {object} member The member's facts.
   * @returns {object|undefined} The type.
   */
  static _memberType(member)
  {
    return member.type ?? (member.struct === undefined ? undefined : { kind: STRUCT_TYPES[member.struct.dataType][0] });
  }

  /**
   * Ours: sets a row's type facts from its member's declared type (`declaredMemberType`): Carbon's VARTYPE, sign and
   * IID, and the graph's (`_setGraphType`).
   *
   * @param {VarEntry} entry The row.
   * @param {object|string|Function|undefined} type The member's declared type.
   * @param {string} key The member's key: a private field holds no graph edge.
   * @returns {number} The member's own flag bits (GraphMemberFlags).
   */
  static _setMemberType(entry, type, key)
  {
    const declared = VarEntry.declaredMemberType(type, key);
    entry.type = declared.type;
    entry.signed = declared.signed;
    entry.keepsNulls = type?.kind === "array";
    entry.structClass = declared.structClass;
    entry.iid = VarEntry.rowIid(type, declared);
    VarEntry._setGraphType(entry, declared.graph);
    return (type?.binary === true ? GraphMemberFlags.BINARY : 0) | (type?.runtimeOnly === true ? GraphMemberFlags.RUNTIMEONLY : 0)
      | (type?.nullable === true ? GraphMemberFlags.NULLABLE : 0);
  }

  /**
   * Ours: the row of a key on a record a class's bag relates it to, the nearest first: its EXPOSURE_CHAINTO parent,
   * then its MAP_INTERFACE records, then its C++ bases (the bag's `inherit`, Carbon's base list, first base included);
   * each record's own rows (a member table's row of the whole member, else a CJS row), then that record's relations.
   * Never along `extends` (agent-rules.md rule 8).
   *
   * Carbon's subclass MAP_* line names a base's member, whose C++ type comes with the base.
   *
   * @param {import("./ClassInfo.js").ClassInfo} info The record whose relations are searched.
   * @param {string} key The member's key.
   * @param {Set<import("./ClassInfo.js").ClassInfo>} visited The records searched so far.
   * @returns {VarEntry|null} The row, or null.
   */
  static _findRelatedRow(info, key, visited)
  {
    const related = [];
    if (info.parentClassInfo !== null) related.push(info.parentClassInfo);
    for (const name of info.interfaceTable) related.push(ClassInfo.getData(name));
    for (const base of info.baseList) related.push(ClassInfo.getData(base));

    const next = [];
    for (const record of related)
    {
      if (record === null || visited.has(record)) continue;
      visited.add(record);
      next.push(record);
      for (const row of record.memberTable) if (row.key === key && row.index === -1) return row;
      for (const row of record._typedFields) if (row.key === key) return row;
    }
    for (const record of next)
    {
      const row = VarEntry._findRelatedRow(record, key, visited);
      if (row !== null) return row;
    }
    return null;
  }

  /**
   * Ours: sets a row's type facts from a row of its member on a related record: the same member, so the same
   * facts. An element row takes the member's item row's, or float32's for a float vector's component.
   *
   * @param {VarEntry} entry The row.
   * @param {VarEntry} from The member's row.
   * @returns {number} The member's own flag bits (GraphMemberFlags).
   */
  static _copyMemberFacts(entry, from)
  {
    if (entry.index >= 0)
    {
      if (from.item !== null) from = from.item;
      else if (from.type === VARTYPE.FLOATARRAY) return VarEntry._setMemberType(entry, { kind: "float32" }, entry.key);
    }
    for (const field of VarEntry._memberFacts) entry[field] = from[field];
    return from.flags & (GraphMemberFlags.BINARY | GraphMemberFlags.RUNTIMEONLY | GraphMemberFlags.NULLABLE);
  }

  /** Ours: the fields a row takes from its member's type, which two rows on one member share. */
  static _memberFacts = [ "type", "signed", "keepsNulls", "structClass", "iid", "variable", "direct", "length", "bits", "ctor",
    "check", "item", "options", "edgeKind", "edgeType", "collection", "enumType" ];

  /**
   * Ours: a bag row's flags, checked: an unsigned 32-bit Be::EDITFLAGS mask.
   *
   * @param {*} flags The flags.
   * @returns {number} The flags.
   * @throws {TypeError} When they are not.
   */
  static _requireFlags(flags)
  {
    if (!Number.isInteger(flags) || flags < 0 || flags > 0xFFFFFFFF) throw new TypeError("Attribute flags must be an unsigned 32-bit mask.");
    return flags;
  }

  /**
   * Ours: the registered enum a MAP_ATTRIBUTE_WITH_CHOOSER row names for its chooser table, or null for none. Carbon's
   * choosers are BLUE_REGISTER_ENUM_EX tables, so the argument is a registered enum: its qualified name or object.
   *
   * @param {string|object|null|undefined} chooser The row's chooser.
   * @returns {string|null} The enum's qualified name.
   * @throws {TypeError} When the row has none, or it is not a registered enum's.
   */
  static _chooserEnum(chooser)
  {
    if (chooser === undefined) throw new TypeError("ATTR_CHOOSER requires a chooser or null.");
    if (chooser === null) return null;
    const { enumType } = normalizeEnumDefinition(chooser);
    if (typeof enumType !== "string" || !enumType.includes(".")) throw new TypeError("chooser requires a registered enum's qualified name or object.");
    return enumType;
  }

  /**
   * Ours: what the graph reads from a row's type, from the graph type its declaration names (`declaredMemberType`'s
   * `graph`): the value conversion, whether a value is assigned with no copy, the count, width, typed-array class and
   * check, the item row, the rare options and how it holds objects. The row's VARTYPE is set before.
   *
   * Carbon reads all of these from the C++ member type.
   *
   * @param {VarEntry} entry The row.
   * @param {{type: (string|undefined), item: *, collection: (string|undefined), length: (number|undefined), options: (object|undefined), edge: ({kind: string, collection: (string|null), type: string[]}|null)}} graph
   *   The graph type facts.
   * @returns {void}
   */
  static _setGraphType(entry, graph)
  {
    const trait = GRAPH_TYPES[graph.type ?? "invalid"];
    // A value Carbon persists through a Blue math wrapper (an IROOT row whose type stores a value) is held as that value:
    // its variable is the value's type's.
    entry.variable = BlueVariable.getBlueVariableFromVarType(entry.type === VARTYPE.IROOT && trait.storage !== VARTYPE.IROOT ? trait.storage : entry.type);
    entry.direct = trait.direct === true;
    entry.length = graph.length ?? trait.length ?? 0;
    entry.bits = trait.bits ?? 0;
    entry.ctor = trait.ctor ?? null;
    entry.check = trait.check ?? null;
    entry.item = graph.item === undefined ? null : VarEntry._createItem(entry.name, graph.item);
    entry.options = graph.options ?? null;
    entry.edgeKind = graph.edge === null ? null : graph.edge.kind;
    entry.edgeType = graph.edge === null ? VarEntry._noTypes : graph.edge.type;
    entry.collection = graph.edge === null ? graph.collection ?? null : graph.edge.collection;
  }

  /**
   * Ours: the row of a container member's items, which `item` holds: a values list's item type name, a nested list
   * (`{ type, item, collection }`) or a std::vector's object item (`{ type, edge }`), in graph type names. It has no
   * owner and no exposure, and takes READWRITE | PERSIST.
   *
   * Carbon's container knows its own item type.
   *
   * @param {string} name The member's exposed name, which the item row takes.
   * @param {string|{type: string, item?: *, collection?: string, edge?: {kind: string, type: string[]}}} item The item.
   * @returns {VarEntry} The item row.
   */
  static _createItem(name, item)
  {
    const spec = typeof item === "string" ? { type: item } : item;
    const trait = GRAPH_TYPES[spec.type];
    const entry = new VarEntry();
    entry.origin = ClassInfo.Origin.CJS;
    entry.name = name;
    entry.key = name;
    entry.type = trait.storage;
    entry.signed = trait.signed === true;
    entry.iid = trait.iid ?? null;
    entry.flags = EDITFLAGS.READWRITE | EDITFLAGS.PERSIST;
    VarEntry._setGraphType(entry, {
      type: spec.type, item: spec.item, collection: spec.collection,
      edge: spec.edge === undefined ? null : { kind: spec.edge.kind, collection: null, type: spec.edge.type }
    });
    return entry;
  }

  /** The edgeType of a member that holds no object. */
  static _noTypes = [];

  /**
   * Ours: the class names an object member may hold, the declared one first, as declared: whether each is registered
   * is asked when the member is used, so a class may name classes registered after it. Empty when any is held: no
   * class declared, or `unknown` (`type.unknown`).
   *
   * Carbon's row has one mIID; ours may accept several.
   *
   * @param {object} type The declared type.
   * @returns {string[]} The class names.
   */
  static declaredTypes(type)
  {
    const item = type.itemType !== null && typeof type.itemType === "object" ? type.itemType : null;
    const names = (type.accepts ?? item?.accepts ?? [ heldClass(type) ]).map(name => typeof name === "function" ? getRegisteredClassName(name) : name);
    return names.every(name => name && name !== "unknown") ? names : [];
  }

  /**
   * A declared type as a row holds it: Carbon's member type (VARTYPE, sign, element count, and for an IROOT member
   * what it holds) and the graph's (`graph`, its definition's type facts). The one translation of a declared type. A
   * type with no VARTYPE gives INVALID, so reading it gives Carbon's "Invalid attribute type".
   *
   * `collection` is how JavaScript stores a container member ("list", "array", "set", "map"), and `edgeType` the
   * classes an object member may hold, both as the graph holds them; `iid` is the interface Carbon's member has, or
   * the wrapper class of a wrapped member.
   *
   * Carbon: VarTypeForVariable and GetBlueIID of the C++ member type (blueexposure/include/BlueTypeTraits.h:64-74,
   *   376-411), which MAP_ATTRIBUTE passes to MAP_MEMBER (BlueExposureMacros.h:153).
   *
   * @adapted the type is the field's `type.*` declaration, not a C++ type.
   * @param {object|string|Function|undefined} declared The member's declared type.
   * @param {string|symbol} [key] The member's key: a private field holds no graph edge.
   * @returns {{type: number, signed: boolean, length: number, collection: (string|null), edgeType: string[], iid: (string|null), structClass: (string|Function|null), graph: object}} The member type.
   */
  static declaredMemberType(declared, key = undefined)
  {
    let type = declared;
    if (typeof type === "function") type = { kind: "rootRef", className: type };
    if (typeof type === "string") type = { kind: type };
    const graph = graphMemberOf(type ?? {}, key);
    const result = {
      type: VARTYPE.INVALID, signed: false, length: 0,
      collection: graph.edge !== null ? graph.edge.collection : graph.collection ?? null,
      edgeType: graph.edge !== null ? graph.edge.type : [],
      iid: null, structClass: null, graph
    };
    if (!type || type.runtimeOnly === true) return result;

    // type.binary is Carbon's BINARYBLOCK, whatever value the member holds.
    if (type.binary === true)
    {
      result.type = VARTYPE.BINARYBLOCK;
      return result;
    }
    // type.mat4.wrapped("TriMatrix") etc.: an embedded Blue math wrapper read into the declared value.
    if (type.wrapped)
    {
      result.type = VARTYPE.IROOT;
      // Carbon's member is a P-class of the wrapper, whose IID is the wrapper's (GetBlueIID, BlueTypeTraits.h:391-411).
      result.iid = type.wrapped;
      // The count of the value the member holds, which the graph writes too.
      result.length = isTypeName(type.kind) ? GRAPH_TYPES[type.kind].length ?? 0 : 0;
      return result;
    }

    // A value type: its trait gives the VARTYPE, sign and element count; so does a ported std::vector, whose trait is
    // `array` (STD_VECTOR) whatever it holds. Object members are worked out below.
    // A typed array's trait is named for its constructor (`Float32Array` is `float32Array`), as the graph names it.
    const kind = type.kind === "typedArray" ? (typeof type.arrayType === "string" ? type.arrayType.charAt(0).toLowerCase() + type.arrayType.slice(1) : undefined) : type.kind;
    const trait = isTypeName(kind) ? GRAPH_TYPES[kind] : undefined;
    if (trait !== undefined && !OBJECT_STORAGE.has(trait.storage))
    {
      result.type = trait.storage;
      result.signed = trait.signed === true;
      result.length = type.length ?? trait.length ?? 0;
      // The IID Carbon's MAP_ATTRIBUTE writes for the member type, or ours (the type table).
      result.iid = trait.iid ?? null;
      return result;
    }
    if (kind === "rootRef") result.type = VARTYPE.IROOTPTR;
    else if (kind === "rootWeak") result.type = VARTYPE.IROOTWEAKREF;
    else if (kind === "root") result.type = VARTYPE.IROOT;
    else if (kind === "structList")
    {
      result.type = VARTYPE.IROOT;
      result.iid = "IBlueStructureList";
      result.structClass = type.className;
    }
    else if (Object.hasOwn(CONTAINER_IIDS, kind))
    {
      // A ported std::vector never reaches here: its trait (`array`, STD_VECTOR) answers above, whatever it holds.
      let itemType = kind === "map" ? type.valueType : type.itemType;
      // A container of values (`type.vec4.list()`) has a VARTYPE of ours, its graph type's: Carbon exposes no
      // container of values. A set of values has none.
      if (isValueItem(itemType))
      {
        if (graph.type === "values" || graph.type === "valuesMap") result.type = GRAPH_TYPES[graph.type].storage;
        result.length = type.length ?? 0;
        return result;
      }
      // A string item names a class, except `unknown`, which has no VARTYPE.
      if (typeof itemType === "function" || (typeof itemType === "string" && itemType !== "unknown")) itemType = { kind: "rootRef" };
      if (itemType?.kind === "root" || itemType?.kind === "rootRef" || itemType?.kind === "rootWeak")
      {
        result.type = VARTYPE.IROOT;
        result.iid = CONTAINER_IIDS[kind];
        result.length = type.length ?? 0;
      }
    }
    return result;
  }

  /**
   * A row's `mIID`: what `declaredMemberType` gives (a container's interface, a wrapper, the type's own IID), else the
   * class a reference member holds, by registered name, else null.
   *
   * Carbon: GetBlueIID of the member type (blueexposure/include/BlueTypeTraits.h:376-411).
   *
   * @adapted read from the declared type.
   * @param {object|string|Function|undefined} type The member's declared type.
   * @param {{iid: (string|null)}} declared The member type `declaredMemberType` gave.
   * @returns {string|null} The IID name.
   */
  static rowIid(type, declared)
  {
    const reference = type && (type.kind === "rootRef" || type.kind === "rootWeak") ? type.className : null;
    return declared.iid ?? (typeof reference === "function" ? getRegisteredClassName(reference) : reference || null);
  }

  /**
   * Ours: the registered name, which minification cannot change.
   *
   * @implemented
   */
  static className = "VarEntry";

}
