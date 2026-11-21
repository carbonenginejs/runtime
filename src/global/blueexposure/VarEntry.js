// Source: blueexposure/include/BlueTypes.h:321-375 (Be::VarEntry)
// Source: blueexposure/include/BlueExposureMacros.h:141-169 (MAP_MEMBER, MAP_ATTRIBUTE, MAP_ATTRIBUTE_WITH_CHOOSER)
// Source: blueexposure/include/BlueExposureMacrosPython.h:182-230 (MAP_PROPERTY, _READONLY, _PERSISTED)
import { EDITFLAGS, VARTYPE } from "../consts/blue.js";
import { blueEnums } from "../enums/CjsBlueEnumRegistry.js";
import { BlueVariable } from "./BlueVariable.js";
import { ClassInfo } from "./ClassInfo.js";
import { getRegisteredClassName } from "./className.js";
import { getRegisteredConstructor } from "./registry.js";

// The helpers below are VarEntry.create__Member's: they turn a declared type into a row's type facts, and only it
// (and the statics that expose its parts) reads them.

/** Be::EDITFLAGS bits, keyed by the declaration's edit flag names. */
const EDIT_FLAG_BITS = [
  [ "read", EDITFLAGS.READ ], [ "write", EDITFLAGS.WRITE ], [ "notify", EDITFLAGS.NOTIFY ], [ "hidden", EDITFLAGS.HIDDEN ],
  [ "persist", EDITFLAGS.PERSIST ], [ "rpersist", EDITFLAGS.RPERSIST ]
];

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
  return Object.hasOwn(VarEntry.typeNames, name);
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
  return typeof kind === "string" && isTypeName(kind) && !OBJECT_STORAGE.has(VarEntry.typeNames[kind].storage);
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
 * the graph's value operations and walks need: the type name, its handler, and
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
   * as `:jessica-*:` lines in `mDescription` (BlueTypes.h:329); ours are VarEntryUI's fields. A recompile keeps them,
   * as it keeps the row.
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
   * The graph handler for the member's storage kind, or null on a row no value operation reads.
   *
   * Carbon's readers switch on mType; a handler is that switch's case, found once.
   *
   * @type {object|null}
   */
  handler = null;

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
   * holds none. The schema's compile writes it and the graph's writes it again; null only on a row neither
   * compiled.
   *
   * Carbon's row has one mIID; ours may accept several.
   *
   * @type {string[]|null}
   */
  edgeType = null;

  /**
   * How JavaScript stores a container member: "list" (a BlueList or a plain array, and a structure list's
   * records), "array" (a ported std::vector), "set", "map", or null. The schema's compile writes it, and the
   * graph's compile writes it again when it compiles the row, which it does last. For every persisted row the two
   * agree (graph-definitions-match-black.test.js).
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
   * The compile's structure-list layout for an item class, or null before the schema loads.
   *
   * @type {((item: string|Function) => object)|null}
   */
  static structureResolver = null;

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
    this._structure = this.structClass ? VarEntry.structureResolver(this.structClass) : null;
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
   * Ours: the type names a row's VARTYPE, iid, sign and length are read back to: each name with its `storage`
   * VARTYPE, its `iid`, whether it is `signed` and its fixed `length`, in the order the first of two names that agree
   * is returned. The graph's type table, handed in when the schema loads, since this layer imports nothing of the
   * graph. Null before.
   *
   * @type {Object<string, {storage: number, iid?: string, signed?: boolean, length?: number}>|null}
   */
  static typeNames = null;

  /**
   * Ours: the readable type name of a row, derived from its VARTYPE, iid, sign and length. A row stores no type name
   * (graph plan § 2.2): an object member is named by its VARTYPE, a container by the interface Carbon's member has
   * (`IList`, `IBlueDict`, `IBlueStructureList`), a member persisted through a Blue math wrapper (an IROOT with
   * any other iid and a count) by the float type of that count, and a value member by the first type name whose
   * VARTYPE, sign and count agree, the one whose iid is the row's first. A row whose iid no name holds (a
   * reference's class) takes a name that holds none. Where two names agree on all four, the first is returned.
   *
   * Carbon switches on mType and needs no name. The sign is ours: Carbon reads it from the C++ member type.
   *
   * @param {VarEntry} row A compiled row.
   * @returns {string} The type name, or "invalid" when no name agrees.
   * @throws {TypeError} Before the type names are handed in.
   */
  static typeNameOf(row)
  {
    if (VarEntry.typeNames === null) throw new TypeError("VarEntry.typeNameOf: the type names are not loaded.");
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
    for (const name in VarEntry.typeNames)
    {
      const trait = VarEntry.typeNames[name];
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
   * Fills one row of a class's member table from one member's declaration: its bag row (exposed name, JS key, element
   * index, macro and flags) with its field's declared type, enum and chooser. Carbon's exposure macros build the row
   * from their arguments and the C++ member type; ours reads the type from the field's `type.*` declaration.
   *
   * Carbon: MAP_MEMBER (blueexposure/include/BlueExposureMacros.h:141-143), which MAP_ATTRIBUTE (:149-155) and
   *   MAP_ATTRIBUTE_WITH_CHOOSER (:163-169) fill; MAP_PROPERTY, MAP_PROPERTY_READONLY and MAP_PROPERTY_PERSISTED
   *   (BlueExposureMacrosPython.h:182-230), which also take the accessors.
   *
   * @adapted the C++ member type is the field's declared type, and the row also carries what a JavaScript property
   *   cannot say (index, sign, count, edge facts); a row of ours (`meta.*`, no macro) is BLUE_IMPOSTER.
   * @param {Function} Constructor The class, for a property's accessors.
   * @param {object} member The member's declaration.
   * @param {VarEntry} [entry] The row to fill: a new one, or the member's own from before a recompile.
   * @returns {VarEntry} The row.
   * @throws {TypeError} When the element index is not an integer.
   */
  static create__Member(Constructor, member, entry = new VarEntry())
  {
    const type = member.type;
    entry.name = member.name;
    entry.key = member.key ?? member.name;
    const declared = VarEntry.declaredMemberType(type, member.key);
    entry.type = declared.type;
    entry.variable = BlueVariable.getBlueVariableFromVarType(entry.type);

    // Ours, beside Carbon's: what the readers need that a JavaScript property cannot say.
    entry.index = member.index ?? -1;
    // Checked once here, where Carbon's offset is fixed at compile time; beMapMemberOffset trusts it.
    if (!Number.isInteger(entry.index)) throw new TypeError(`Member ${entry.name} has an invalid storage index.`);
    entry.signed = declared.signed;
    // The one count field; the graph's define writes the same value when it loads (Blue alone must still read).
    entry.length = declared.length;
    entry.collection = declared.collection;
    entry.keepsNulls = type?.kind === "array";
    // How the member holds objects, as the graph's compile writes it: a reader tells a vector of objects from one of
    // values by it.
    entry.edgeKind = declared.graph.edge !== null ? declared.graph.edge.kind : null;
    entry.edgeType = declared.edgeType;
    entry.structClass = declared.structClass;
    entry.iid = VarEntry.rowIid(type, declared);

    // Carbon's mDescription text is the member's UI description; a recompiled row keeps its ui.
    entry.description = entry.ui !== null && entry.ui.description !== null ? entry.ui.description : "";
    // Blue's stamp comes only from Carbon's exposure (`be`, which names its macro); ours (no macro) is in the table but
    // not Blue's.
    entry.origin = typeof member.exposure?.macro === "string" ? ClassInfo.Origin.BLUE : ClassInfo.Origin.BLUE_IMPOSTER;
    entry.editFlags = VarEntry.getEditFlags(member);

    // A chooser names its enum, which may register after the class: the row resolves it on first read.
    const chooser = member.exposure ? (member.exposure.chooser ? member.chooser : null) : member.chooser ?? null;
    if (chooser) entry.setChooserSource(chooser.entries ?? null, chooser.enumType ?? null, true);
    else if (!member.exposure && member.enum?.enumType?.includes(".")) entry.setChooserSource(null, member.enum.enumType, false);
    // Every type.enum member keeps the enum it names; the chooser table stays the chooser declaration's.
    entry.enumType = member.enum?.enumType ?? null;

    // Only a MAP_PROPERTY* macro writes accessors into Carbon's row; MAP_ATTRIBUTE writes it through MAP_MEMBER, whose
    // getter and setter are nullptr (BlueExposureMacros.h:142-155). An attribute over a JavaScript accessor is still
    // reached through `key`. Our own rows have no macro and follow their declared role.
    const macro = member.exposure?.macro;
    if (typeof macro === "string" ? macro.startsWith("MAP_PROPERTY") : member.role === "property" || member.property)
    {
      const descriptor = findDescriptor(Constructor.prototype, entry.key);
      entry.getProperty = descriptor?.get ?? null;
      entry.setProperty = descriptor?.set ?? null;
    }
    return entry;
  }

  /**
   * Ours: the bits a member's values path honours: its edit flags, Carbon's row with any of ours merged in, and a
   * Carbon row's editor bits, or what the type adds. `meta.mapAttribute(meta.PERSIST)` on a Carbon READ row is
   * PERSIST here.
   *
   * Carbon's row holds only the macro's flags.
   *
   * @param {object} member The member's declaration.
   * @returns {number} Be::EDITFLAGS bits.
   */
  static getDeclaredEditFlags(member)
  {
    let flags = EDITFLAGS.NONE;
    if (member.edit !== undefined)
    {
      for (const [ flag, bit ] of EDIT_FLAG_BITS) if (member.edit[flag] === true) flags |= bit;
    }
    if (member.exposure) return flags | (member.exposure.flags & EDITFLAGS.EDMASK);
    if (member.type?.flags === true) flags |= EDITFLAGS.FLAGS;
    if (member.enum) flags |= EDITFLAGS.ENUM;
    return flags;
  }

  /**
   * A member's `mEditFlags` as Carbon's table holds them: the bits its exposure macro wrote. A member without exposure
   * is not in the table; for it this reports what it declares.
   *
   * Carbon: VarEntry::mEditFlags, the macro's `_flags` argument (blueexposure/include/BlueExposureMacros.h:149-155).
   *
   * @param {object} member The member's declaration.
   * @returns {number} Be::EDITFLAGS bits.
   */
  static getEditFlags(member)
  {
    return member.exposure ? member.exposure.flags : VarEntry.getDeclaredEditFlags(member);
  }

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
      result.length = isTypeName(type.kind) ? VarEntry.typeNames[type.kind].length ?? 0 : 0;
      return result;
    }

    // A value type: its trait gives the VARTYPE, sign and element count; so does a ported std::vector, whose trait is
    // `array` (STD_VECTOR) whatever it holds. Object members are worked out below.
    // A typed array's trait is named for its constructor (`Float32Array` is `float32Array`), as the graph names it.
    const kind = type.kind === "typedArray" ? (typeof type.arrayType === "string" ? type.arrayType.charAt(0).toLowerCase() + type.arrayType.slice(1) : undefined) : type.kind;
    const trait = isTypeName(kind) ? VarEntry.typeNames[kind] : undefined;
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
        if (graph.type === "values" || graph.type === "valuesMap") result.type = VarEntry.typeNames[graph.type].storage;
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
