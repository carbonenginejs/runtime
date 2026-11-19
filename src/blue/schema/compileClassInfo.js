// The one compile of a class into its Blue type information (Blue plan step 6).
// It reads the schema's sealed record once, at registration, and fills the base
// records (blue/base): ClassInfo with its VarEntry rows, and on first use the
// readers' table of persisted rows. The records import nothing
// but global/consts; everything that looks things up lives here.
//
// A late change to a registered class - a chain, an interface or a base declared
// at module bottom after define - recompiles it into the same ClassInfo object,
// so whatever holds it sees the change, and so do the classes that chain to it.
//
// CjsSchema imports this file and hands itself over (installClassInfoCompile)
// before it defines its own classes, so the two never import each other.
import { EDITFLAGS, VARTYPE } from "../../global/consts/blue.js";
import { CJS_CLASS_NAME } from "../compose/className.js";
import { baseList, exposureChainTo, mappedInterfaces, ownMappedInterfaces, registerGraphType, setExposureChangeListener } from "../compose/interface.js";
import { CjsGraph } from "../../global/graph/CjsGraph.js";
import { getRegisteredConstructor, registerClass } from "../exposure/classes/registry.js";
import { ClassInfo } from "../../global/blueexposure/ClassInfo.js";
import { VarEntry } from "../../global/blueexposure/VarEntry.js";
import { isTransportedDeclaration } from "../compose/fieldFlags.js";
import { GRAPH_TYPES, GraphMemberFlags } from "../../global/graph/graphTypes.js";
import { blueEnums } from "../enums/CjsBlueEnumRegistry.js";

/** The schema, from `installClassInfoCompile`. @type {typeof import("./CjsSchema.js").CjsSchema} */
let Schema = null;

/** Ownership of the graph view on the existing record; explicit standalone definitions carry no mark. */
const SCHEMA_DEFINITION = Symbol("schema graph definition");

/** Every class compiled so far, for a late change to a base class to reach its subclasses. */
const COMPILED = new Set();

/** Be::EDITFLAGS bits, keyed by the schema's edit flag names. */
const EDIT_FLAG_BITS = [
  [ "read", EDITFLAGS.READ ], [ "write", EDITFLAGS.WRITE ], [ "notify", EDITFLAGS.NOTIFY ], [ "hidden", EDITFLAGS.HIDDEN ],
  [ "persist", EDITFLAGS.PERSIST ], [ "rpersist", EDITFLAGS.RPERSIST ]
];

/**
 * The bits a member's values path honours: its edit flags, Carbon's row with any of ours merged
 * in, and a Carbon row's editor bits, or what the type adds. @meta.mapAttribute(meta.PERSIST) on a
 * Carbon READ row is PERSIST here.
 *
 * @param {object} member Declared member.
 * @returns {number} Be::EDITFLAGS bits.
 */
export function getDeclaredEditFlags(member)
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
 * A member's `mEditFlags` as Carbon's table holds them: the bits its exposure macro wrote. A
 * member without exposure is not in the table; for it this reports what it declares.
 *
 * @param {object} member Declared member.
 * @returns {number} Be::EDITFLAGS bits.
 */
export function getEditFlags(member)
{
  return member.exposure ? member.exposure.flags : getDeclaredEditFlags(member);
}

/** The VARTYPEs that hold an object. A trait with one is an object member, which `declaredMemberType` works out itself. */
const OBJECT_STORAGE = new Set([ VARTYPE.IROOT, VARTYPE.IROOTPTR, VARTYPE.IROOTWEAKREF ]);

/**
 * A declared container's interface, the member's IID in Carbon (BlueTypeTraits.h:376-389), which Carbon's reader
 * casts the member to (IRootReader.cpp:161-188). A std::vector or std::set member has no Blue interface.
 */
const CONTAINER_IIDS = Object.freeze({ list: "IList", set: null, map: "IBlueDict" });

/** Be::BlueStructureDataType bits (blueexposure/include/IBlueStructureList.h:17-31). */
const DT_INT8 = 0, DT_INT16 = 1, DT_INT32 = 2, DT_FLOAT16 = 3, DT_FLOAT32 = 4, DT_SHAREDSTRING = 5, DT_FLOAT32x4 = 6,
  DT_BOOL8 = 7, DT_UNSIGNED_BIT = 1 << 3, DT_SIZE_OFFSET = 5;
const DT_SIZE_1 = 0 << DT_SIZE_OFFSET, DT_SIZE_2 = 1 << DT_SIZE_OFFSET, DT_SIZE_3 = 2 << DT_SIZE_OFFSET, DT_SIZE_4 = 3 << DT_SIZE_OFFSET;

/**
 * Be::BlueStructureDataType (blueexposure/include/IBlueStructureList.h:49-110): the code a structure member's
 * BlueStructureDefinition::m_dataType holds (IBlueStructureList.h:119), which the YAML struct list writes
 * (blue/src/YamlWriter.cpp:465), keyed by its enumerator name as `meta.struct` declares it.
 */
export const BlueStructureDataType = {
  BYTE_1: DT_INT8 | DT_SIZE_1, BYTE_2: DT_INT8 | DT_SIZE_2, BYTE_3: DT_INT8 | DT_SIZE_3, BYTE_4: DT_INT8 | DT_SIZE_4,
  UBYTE_1: DT_INT8 | DT_SIZE_1 | DT_UNSIGNED_BIT, UBYTE_2: DT_INT8 | DT_SIZE_2 | DT_UNSIGNED_BIT,
  UBYTE_3: DT_INT8 | DT_SIZE_3 | DT_UNSIGNED_BIT, UBYTE_4: DT_INT8 | DT_SIZE_4 | DT_UNSIGNED_BIT,
  SHORT_1: DT_INT16 | DT_SIZE_1, SHORT_2: DT_INT16 | DT_SIZE_2, SHORT_3: DT_INT16 | DT_SIZE_3, SHORT_4: DT_INT16 | DT_SIZE_4,
  USHORT_1: DT_INT16 | DT_SIZE_1 | DT_UNSIGNED_BIT, USHORT_2: DT_INT16 | DT_SIZE_2 | DT_UNSIGNED_BIT,
  USHORT_3: DT_INT16 | DT_SIZE_3 | DT_UNSIGNED_BIT, USHORT_4: DT_INT16 | DT_SIZE_4 | DT_UNSIGNED_BIT,
  INT32_1: DT_INT32 | DT_SIZE_1, INT32_2: DT_INT32 | DT_SIZE_2, INT32_3: DT_INT32 | DT_SIZE_3, INT32_4: DT_INT32 | DT_SIZE_4,
  UINT32_1: DT_INT32 | DT_SIZE_1 | DT_UNSIGNED_BIT, UINT32_2: DT_INT32 | DT_SIZE_2 | DT_UNSIGNED_BIT,
  UINT32_3: DT_INT32 | DT_SIZE_3 | DT_UNSIGNED_BIT, UINT32_4: DT_INT32 | DT_SIZE_4 | DT_UNSIGNED_BIT,
  FLOAT16_1: DT_FLOAT16 | DT_SIZE_1, FLOAT16_2: DT_FLOAT16 | DT_SIZE_2, FLOAT16_3: DT_FLOAT16 | DT_SIZE_3, FLOAT16_4: DT_FLOAT16 | DT_SIZE_4,
  UFLOAT16_1: DT_FLOAT16 | DT_SIZE_1 | DT_UNSIGNED_BIT, UFLOAT16_2: DT_FLOAT16 | DT_SIZE_2 | DT_UNSIGNED_BIT,
  UFLOAT16_3: DT_FLOAT16 | DT_SIZE_3 | DT_UNSIGNED_BIT, UFLOAT16_4: DT_FLOAT16 | DT_SIZE_4 | DT_UNSIGNED_BIT,
  FLOAT32_1: DT_FLOAT32 | DT_SIZE_1, FLOAT32_2: DT_FLOAT32 | DT_SIZE_2, FLOAT32_3: DT_FLOAT32 | DT_SIZE_3, FLOAT32_4: DT_FLOAT32 | DT_SIZE_4,
  UFLOAT32_1: DT_FLOAT32 | DT_SIZE_1 | DT_UNSIGNED_BIT, UFLOAT32_2: DT_FLOAT32 | DT_SIZE_2 | DT_UNSIGNED_BIT,
  UFLOAT32_3: DT_FLOAT32 | DT_SIZE_3 | DT_UNSIGNED_BIT, UFLOAT32_4: DT_FLOAT32 | DT_SIZE_4 | DT_UNSIGNED_BIT,
  BOOL8_1: DT_BOOL8 | DT_SIZE_1, BOOL8_2: DT_BOOL8 | DT_SIZE_2, BOOL8_3: DT_BOOL8 | DT_SIZE_3, BOOL8_4: DT_BOOL8 | DT_SIZE_4,
  SHAREDSTRING_1: DT_SHAREDSTRING | DT_SIZE_1, SHAREDSTRING_2: DT_SHAREDSTRING | DT_SIZE_2,
  SHAREDSTRING_3: DT_SHAREDSTRING | DT_SIZE_3, SHAREDSTRING_4: DT_SHAREDSTRING | DT_SIZE_4,
  MATRIX32_4x4: DT_FLOAT32x4 | DT_SIZE_4
};

/** The graph type of a std::vector's item row, by the edge that holds its objects. */
const VECTOR_ITEM_TYPES = Object.freeze({ embed: "root", ref: "rootRef", refWeak: "rootRef", weak: "rootWeak" });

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
  if (typeof item === "string") return Object.hasOwn(GRAPH_TYPES, item) ? null : item;
  return typeof item === "function" ? item : item?.className ?? null;
}

/**
 * The class names an object member may hold, the declared one first, as declared: whether each is registered is
 * asked when the member is used, so a class may name classes registered after it. Empty when any is held: no
 * class declared, or `unknown` (`type.unknown`). The graph's compile writes the same list.
 *
 * @param {object} type The declared type.
 * @returns {string[]} The class names.
 */
export function declaredTypes(type)
{
  const item = type.itemType !== null && typeof type.itemType === "object" ? type.itemType : null;
  const names = (type.accepts ?? item?.accepts ?? [ heldClass(type) ]).map(name => typeof name === "function" ? Schema.getClassName(name) : name);
  return names.every(name => name && name !== "unknown") ? names : [];
}

/** How each object type holds its object on the graph. `type.object.ref.weak` is a rootRef on the edge `refWeak`. */
const KIND_EDGES = Object.freeze({ rootRef: "ref", rootWeak: "weak", root: "embed", rawStruct: "embed", list: "ref", array: "ref", set: "ref", structList: "embed" });

/** The object types an array's item may be: `type.object.embed`, `ref` (and `ref.weak`) and `weak`. */
const OBJECT_ITEMS = new Set([ "root", "rootRef", "rootWeak" ]);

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
  const name = typeof value === "function" ? Schema.getClassName(value) : typeof value === "string" ? value : value?.kind === "rootRef" ? value.className : undefined;
  return name === undefined || Object.hasOwn(GRAPH_TYPES, name) ? undefined : [ name ];
}

/**
 * What a map or list of plain values holds on the graph: a type name, or a nested list of one.
 *
 * @param {string|object|undefined} item The declared item.
 * @returns {string|object|undefined} The graph's item, or undefined when it is not plain.
 */
function plainItem(item)
{
  if (typeof item === "string") return Object.hasOwn(GRAPH_TYPES, item) && !KIND_EDGES[item] ? item : undefined;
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
  return Object.hasOwn(GRAPH_TYPES, item) && !KIND_EDGES[item] ? item : null;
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
  if (kind === "array" && (!held || held === "unknown" || Object.hasOwn(GRAPH_TYPES, held))) return undefined;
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
    type: Object.hasOwn(GRAPH_TYPES, name) && (edge || (name !== "map" && name !== "list" && name !== "array")) ? name : undefined,
    // A std::vector's objects are each held as an object member of its edge is.
    item: kind === "array" && edge ? { type: VECTOR_ITEM_TYPES[edge], edge: { kind: edge, type: declaredTypes(type) } } : undefined,
    length: type.length,
    options: kind === "path" || kind === "wpath" ? { accepts: type.accepts ?? [] } : undefined,
    edge: edge ? {
      kind: edge,
      collection: kind === "structList" ? "list" : kind === "list" || kind === "array" || kind === "set" ? kind : null,
      type: declaredTypes(type)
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
  return typeof kind === "string" && Object.hasOwn(GRAPH_TYPES, kind) && !OBJECT_STORAGE.has(GRAPH_TYPES[kind].storage);
}

/**
 * A declared type as a row holds it: Carbon's member type (VARTYPE, sign, element count, and for an IROOT member
 * what it holds) and the graph's (`graph`, its definition's type facts). The one translation of a declared type:
 * the schema's compile and the graph's both read it, so the fields both write agree. A type with no VARTYPE gives
 * INVALID, so reading it gives Carbon's "Invalid attribute type".
 *
 * `collection` is how JavaScript stores a container member ("list", "array", "set", "map"), and `edgeType` the
 * classes an object member may hold, both as the graph holds them; `iid` is the interface Carbon's member has, or
 * the wrapper class of a wrapped member.
 *
 * @param {object|string|Function|undefined} declared The member's declared type.
 * @param {string|symbol} [key] The member's key: a private field holds no graph edge.
 * @returns {{type: number, signed: boolean, length: number, collection: (string|null), edgeType: string[], iid: (string|null), structClass: (string|Function|null), graph: object}} The member type.
 */
export function declaredMemberType(declared, key = undefined)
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
    result.length = Object.hasOwn(GRAPH_TYPES, type.kind) ? GRAPH_TYPES[type.kind].length ?? 0 : 0;
    return result;
  }

  // A value type: its trait gives the VARTYPE, sign and element count; so does a ported std::vector, whose trait is
  // `array` (STD_VECTOR) whatever it holds. Object members are worked out below.
  // A typed array's trait is named for its constructor (`Float32Array` is `float32Array`), as the graph names it.
  const kind = type.kind === "typedArray" ? (typeof type.arrayType === "string" ? type.arrayType.charAt(0).toLowerCase() + type.arrayType.slice(1) : undefined) : type.kind;
  const trait = Object.hasOwn(GRAPH_TYPES, kind) ? GRAPH_TYPES[kind] : undefined;
  if (trait !== undefined && !OBJECT_STORAGE.has(trait.storage))
  {
    result.type = trait.storage;
    result.signed = trait.signed === true;
    result.length = type.length ?? trait.length ?? 0;
    // The IID Carbon's MAP_ATTRIBUTE writes for the member type, or ours (GRAPH_TYPES).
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
 * The nearest superclass with a registered name, where a class's own rows end.
 *
 * @param {Function} Constructor The class.
 * @returns {Function|null} The parent class, or null.
 */
function registeredParent(Constructor)
{
  for (let type = Object.getPrototypeOf(Constructor); type && type !== Function.prototype; type = Object.getPrototypeOf(type))
  {
    if (Schema.getClassName(type)) return type;
  }
  return null;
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
 * The row a member already has in the table a recompile replaces, taken out of it, or a new row.
 * A member is the same one by exposed name, key and index. The graph's definition lists these rows,
 * so a recompile fills them again and never swaps them. What the graph wrote on one stays as it was
 * until the class is defined again, even if the member's declaration changed.
 *
 * @param {VarEntry[]} previous The class's rows before this compile; a taken row is removed.
 * @param {object} member The schema's member or property record.
 * @returns {VarEntry} The row to fill.
 */
function rowFor(previous, member)
{
  const key = member.key ?? member.name, index = member.index ?? -1;
  const at = previous.findIndex(row => row.name === member.name && row.key === key && row.index === index);
  if (at < 0) return new VarEntry();

  const row = previous[at];
  previous.splice(at, 1);
  // What varEntryOf sets only for some members, and what the row resolved on a first read.
  // The setter clears the chooser's source as well as its rows.
  row.chooserTable = null;
  row.getProperty = null;
  row.setProperty = null;
  row._structure = undefined;
  return row;
}

/**
 * A row's `mIID`: what `declaredMemberType` gives (a container's interface, a wrapper, the type's own IID), else the
 * class a reference member holds, by registered name, else null. Both the schema's rows and the graph's take it.
 *
 * @param {object|string|Function|undefined} type The member's declared type.
 * @param {{iid: (string|null)}} declared The member type `declaredMemberType` gave.
 * @returns {string|null} The IID name.
 */
function rowIid(type, declared)
{
  const reference = type && (type.kind === "rootRef" || type.kind === "rootWeak") ? type.className : null;
  return declared.iid ?? (typeof reference === "function" ? Schema.getClassName(reference) : reference || null);
}

/**
 * One exposed member or property row as a `VarEntry`, with the flags its exposure macro wrote.
 *
 * @param {Function} Constructor The class, for the property's accessors.
 * @param {object} member The schema's member or property record.
 * @param {VarEntry} entry The row to fill: a new one, or the member's own from before a recompile.
 * @returns {VarEntry} The row.
 */
function varEntryOf(Constructor, member, entry)
{
  const type = member.type;
  entry.name = member.name;
  entry.key = member.key ?? member.name;
  const declared = declaredMemberType(type, member.key);
  entry.type = declared.type;
  // Ours, beside Carbon's: what the readers need that a JavaScript property cannot say.
  entry.index = member.index ?? -1;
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
  entry.iid = rowIid(type, declared);
  entry.description = member.jessica && member.jessica.description ? member.jessica.description : "";
  // Blue's stamp comes only from Carbon's exposure (`be`, which names its macro); ours (`meta.mapAttribute`, no macro) is
  // in the table but not Blue's.
  entry.origin = typeof member.exposure?.macro === "string" ? ClassInfo.Origin.BLUE : ClassInfo.Origin.BLUE_IMPOSTER;
  entry.editFlags = getEditFlags(member);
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

/** The classes whose ClassInfo chains to each class's, so a recompile reaches them. */
const CHAINED_FROM = new WeakMap();

/**
 * Compiles a class into its ClassInfo, or recompiles it into the one it already has.
 *
 * The class's own rows are what it declares, and what unregistered helper classes
 * between it and its nearest registered JS ancestor declare. `parentClassInfo`
 * follows `EXPOSURE_CHAINTO`, never `extends`, as Carbon's does; the method table
 * walks the same chain, as PyGetTypeInfo does.
 *
 * @param {Function} Constructor The class.
 * @returns {ClassInfo} Its information, stored for `ClassInfo.exposeToBlue`.
 */
export function compileClassInfo(Constructor)
{
  registerGraphType(Constructor);
  registerGraphLifetime(Constructor);
  const schema = Schema.getDeclaredSchema(Constructor);
  const ci = classInfoOf(Constructor);
  COMPILED.add(Constructor);
  const previousParent = ci.parentClassInfo?.ctor ?? null;

  ci.interfaceTable = [];
  const previous = ci.memberTable;
  ci.memberTable = [];
  ci.pyMethodTable = [];
  ci.hiddenInherited = new Set();
  // The class's own facts beside its rows (bridge B1: what the schema record held, until the compile moves into ClassInfo).
  ci.interface = schema.interface === true;
  ci.unused = schema.unused ? [ ...schema.unused ] : [];
  // A setting registers when its static initialises, which may follow the define; CjsSchema's setting adds a later one.
  ci.settings = Schema.getSettings().filter(entry => entry.owner === Constructor);
  ci.ui = declaredUI(Constructor);
  ci._declarations = new Map();
  ci._entries = null;
  ci._entriesWithOurs = null;
  ci.rtti = null;

  for (const Interface of ownMappedInterfaces(Constructor)) ci.interfaceTable.push(Schema.getClassName(Interface));
  // EXPOSURE_BEGIN_IMP puts IRoot first (BlueExposureMacrosPython.h:31). Compose inserts it once IRoot registers,
  // which a class defined before IRoot (the schema's own) precedes, so the table names it.
  if (ci.interfaceTable.length && ci.interfaceTable[0] !== "IRoot") ci.interfaceTable.unshift("IRoot");

  const Chained = exposureChainTo(Constructor);
  ci.parentClassInfo = Chained ? ClassInfo.getData(Chained) : null;
  if (previousParent && previousParent !== Chained) CHAINED_FROM.get(previousParent)?.delete(Constructor);
  if (Chained) (CHAINED_FROM.get(Chained) ?? CHAINED_FROM.set(Chained, new Set()).get(Chained)).add(Constructor);
  for (let parent = ci.parentClassInfo; parent; parent = parent.parentClassInfo)
  {
    for (const entry of parent.memberTable) if (Schema.isFieldHidden(Constructor, entry.key)) ci.hiddenInherited.add(entry.key);
  }

  const Parent = registeredParent(Constructor);
  const own = new Set();
  for (let type = Constructor; type && type !== Parent; type = Object.getPrototypeOf(type)) own.add(type);
  // Carbon's member-table order where the class declares an exposure bag (CjsSchema.orderByExposureRows).
  // Only exposed members enter the table, as only Carbon's MAP_* macros fill mMemberTable (BlueExposureMacros.h:149-155):
  // Carbon's exposure (`be`) and ours (`meta.mapAttribute`). A typed or edit-flagged field without exposure is private and
  // stays out.
  const declared = [ ...schema.members, ...schema.properties ];

  // Edit flags are what an exposure macro writes; on a stored member with no exposure they would be dropped silently. A
  // property's flags are read from its accessors (CjsSchema), not declared, so only members are checked.
  for (const member of schema.members)
  {
    if (!member.exposure && own.has(member.declaringClass) && (getDeclaredEditFlags(member) & (EDITFLAGS.MODMASK | EDITFLAGS.SERMASK)) !== 0)
    {
      throw new Error(`${Schema.getClassName(Constructor)}.${member.name}: edit flags without exposure: use be.mapAttribute or meta.mapAttribute`);
    }
  }

  const graphRows = new Map();
  const rows = Schema.orderByExposureRows(Constructor, declared.filter(member => member.exposure));
  for (const member of rows)
  {
    if (!own.has(member.declaringClass)) continue;
    // Two rows under one name are both kept, as both are in Carbon's table.
    const row = varEntryOf(Constructor, member, rowFor(previous, member));
    row.owner = ci;
    ci.memberTable.push(row);
    ci._declarations.set(row, member);
    graphRows.set(member, row);
  }

  // mPyMethodTable holds the class's methods and its parents' along the exposure chain. Only a method with an
  // exposure record (a `map*` row) is in it.
  const methodNames = new Set();
  for (let type = Constructor; type; type = exposureChainTo(type))
  {
    for (const method of Schema.getDeclaredSchema(type).methods || [])
    {
      if (!method.exposure) continue;
      const origin = typeof method.exposure.macro === "string" ? ClassInfo.Origin.BLUE : ClassInfo.Origin.BLUE_IMPOSTER;
      // Each name with the macro that mapped it, and MAP_METHOD_AND_WRAP_OPTIONAL_ARGS's count, which Carbon puts in the
      // method's signature (BlueExposureMacrosPython.h:140-145); 0 for the other macros.
      for (const exposure of [ method.exposure, ...(method.exposure.aliases ?? []) ])
      {
        const name = exposure.name ?? method.name;
        if (methodNames.has(name)) continue;
        methodNames.add(name);
        ci.pyMethodTable.push({ name, key: method.name, origin, macro: exposure.macro ?? null, numOptional: exposure.numOptional ?? 0 });
      }
    }
  }

  // The class is declared: the graph holds its definition from here, and again after each recompile.
  if (getRegisteredConstructor(schema.className) === Constructor
    && (ci.declared === null || ci.declared[SCHEMA_DEFINITION] === true))
    publishGraphDefinition(Constructor, schema.className, schema, ci, graphRows);

  // The classes chaining to this one see its new rows through parentClassInfo; their own derived state
  // (hidden keys, method tables, persisted members) is rebuilt.
  for (const Child of CHAINED_FROM.get(Constructor) ?? []) if (ClassInfo._byType.get(Child)?.exposed) compileClassInfo(Child);
  return ci;
}

/**
 * Publishes the graph's view of this compile's declarations and actual rows.
 *
 * Temporary selection and row associations are discarded; ClassInfo owns the resulting rows.
 *
 * @param {Function} Constructor The class.
 * @param {string} name Its graph name.
 * @param {object} schema The declaration export already read by this compile.
 * @param {ClassInfo} ci The shared record.
 * @param {Map<object, VarEntry>} rows This compile's declaration-to-row associations.
 * @returns {ClassInfo} The shared record.
 */
function publishGraphDefinition(Constructor, name, schema, ci, rows)
{
  const own = new Set(), Parent = registeredParent(Constructor);
  for (let type = Constructor; type && type !== Parent; type = Object.getPrototypeOf(type)) own.add(type);
  const fields = [], names = new Set();
  for (const declarations of [ schema.members, schema.properties ])
  {
    for (const field of declarations)
    {
      if (!own.has(field.declaringClass) || names.has(field.name) || !isTransportedDeclaration(field)) continue;
      names.add(field.name);
      fields.push(field);
    }
  }
  const ordered = Schema.orderByExposureRows(Constructor, fields);
  const carried = new Set(ordered.map(field => rows.get(field)));
  for (const row of ci.memberTable)
  {
    if (!carried.has(row)) CjsGraph.compileMember({ ...graphMember(ci.declarationOf(row)), row });
  }

  const mapped = mappedInterfaces(Constructor), parent = Object.getPrototypeOf(Constructor);
  const chained = exposureChainTo(Constructor), definition = schema.structureDefinition;
  let layout = null;
  if (definition)
  {
    const keys = new Map(schema.members.map(member => [ member.name, member.key ]));
    layout = {
      size: definition.size, boundaries: definition.boundaries ?? [],
      // Each field as BlueStructureDefinition holds it (IBlueStructureList.h:116-122): m_name, m_dataType as its
      // Be::BlueStructureDataType code, m_offset. typeName is the schema type name the YAML item write reads;
      // type, signed and length are the field's type as a row holds it, as structureLayout reads it.
      fields: definition.members.map(({ name: field, offset, dataType, type }) =>
      {
        const code = Object.hasOwn(BlueStructureDataType, dataType) ? BlueStructureDataType[dataType] : undefined;
        if (code === undefined) throw new TypeError(`${name}.${field}: ${dataType} is not a Be::BlueStructureDataType`);
        const declared = declaredMemberType({ kind: type });
        return { name: field, key: keys.get(field), offset, dataType: code, typeName: type, type: declared.type, signed: declared.signed, length: declared.length };
      })
    };
  }
  return CjsGraph.define(Constructor, {
    [SCHEMA_DEFINITION]: true,
    name,
    customPersist: mapped.has(getRegisteredConstructor("ICustomPersist")),
    list: mapped.has(getRegisteredConstructor("IList")),
    proxy: mapped.has(getRegisteredConstructor("IBlueObjectProxy")),
    layout,
    ui: () => ci.ui,
    ownValues: Constructor.ownValues === true,
    // The own table as registerGraphType published it; names resolve when the record compiles.
    interfaces: ci._typeDeclaration?.interfaces?.slice() ?? [],
    bases: parent === Function.prototype ? baseList(Constructor).slice() : [ parent, ...baseList(Constructor) ],
    chainTo: chained === null ? null : Schema.getClassName(chained),
    members: ordered.map(field =>
    {
      const member = graphMember(field), row = rows.get(field);
      if (row !== undefined) member.row = row;
      return member;
    })
  });
}

/**
 * The graph fields of one declaration; Carbon's row fields remain on the supplied VarEntry.
 *
 * Uses the same type translation as the native member table.
 *
 * @param {object} field The declaration.
 * @returns {object} Graph member input.
 */
function graphMember(field)
{
  const declared = declaredMemberType(field.type, field.key);
  return {
    name: field.name, key: field.key, index: field.index, role: field.role,
    // The IID a row the graph makes holds; a row the compile made has it already.
    iid: rowIid(field.type, declared),
    // The enum a row the graph makes keeps; a row the compile made has it already.
    enumType: field.enum?.enumType ?? null,
    flags: getDeclaredEditFlags(field)
      | (field.type?.binary === true ? GraphMemberFlags.BINARY : 0)
      | (field.type?.runtimeOnly === true ? GraphMemberFlags.RUNTIMEONLY : 0)
      | (field.type?.nullable === true ? GraphMemberFlags.NULLABLE : 0),
    ...declared.graph
  };
}

/**
 * A class's editor facts by member name: the `meta.ui` of each declaration the values view selects
 * (`CjsSchema.getDictionaryDeclarations`), read at compile from the declarations with their enums left unresolved,
 * since a class's own enum may register after its define. Each level of the exposure chain holds what its class and
 * its unregistered helper ancestors declare, the derived level first; a name is claimed once, members before
 * properties within a level, and only a transported declaration takes part. A parent's member the class hides is
 * left out.
 *
 * @param {Function} Constructor The class.
 * @returns {{members: Object<string, object>}} The facts by exposed name, in the values view's order.
 */
function declaredUI(Constructor)
{
  const chain = [];
  for (let type = Constructor; typeof type === "function" && !chain.includes(type); type = exposureChainTo(type)) chain.push(type);
  const fields = [], names = new Set();
  for (const type of chain)
  {
    const own = new Set([ type ]);
    for (let helper = Object.getPrototypeOf(type); typeof helper === "function" && helper !== Function.prototype && !Schema.getClassName(helper); helper = Object.getPrototypeOf(helper)) own.add(helper);
    const schema = Schema.getDeclaredSchema(type);
    for (const declarations of [ schema.members, schema.properties ])
    {
      for (const field of declarations)
      {
        if (!own.has(field.declaringClass) || (type !== Constructor && Schema.isFieldHidden(Constructor, field.key ?? field.name))) continue;
        if (names.has(field.name) || !isTransportedDeclaration(field)) continue;
        names.add(field.name);
        fields.push(field);
      }
    }
  }
  const members = {};
  for (const field of Schema.orderByExposureRows(Constructor, fields)) if (field.jessica) members[field.name] = field.jessica;
  return { members };
}

/**
 * Supplies own teardown facts at class registration, independently of graph value registration:
 * the base list, the class's own _Destructor and its declared capabilities. OnDestruct is found by
 * ordinary dispatch. A class with nothing to end gets no record here (its definition gives the graph one
 * that ends nothing): one that declares no capability,
 * has no _Destructor of its own, and has no base with a record. A class Blue knows only by its
 * JavaScript parent (no definition, no declared base list) keeps the record it gave the graph itself.
 *
 * Constructor identities carry native base lists without loading readers or compiling values.
 *
 * @param {Function} Constructor The class being compiled.
 * @param {Set<Function>} [visited] Current ancestry, including repeated/multiple bases.
 * @returns {void}
 */
function registerGraphLifetime(Constructor, visited = new Set())
{
  if (visited.has(Constructor)) return;
  visited.add(Constructor);
  const parent = Object.getPrototypeOf(Constructor);
  const bases = parent === Function.prototype || parent === Object || parent === null
    ? baseList(Constructor) : [ parent, ...baseList(Constructor) ];
  for (const base of bases) registerGraphLifetime(base, visited);
  // Only the class's own name: an inherited one names its parent. An unnamed class registers when it is defined.
  if (!Object.hasOwn(Constructor, CJS_CLASS_NAME) && !Object.hasOwn(Constructor, "className")) return;
  const name = Schema.getClassName(Constructor);
  if (!Object.hasOwn(Constructor, CJS_CLASS_NAME) && !baseList(Constructor).length && CjsGraph.hasLifetime(Constructor)) return;
  const destructor = Object.getOwnPropertyDescriptor(Constructor.prototype, "_Destructor");
  const capabilities = CjsGraph.checkCapabilities(Schema.getCapabilities(Constructor), name);
  if (!destructor && !capabilities.length && !CjsGraph.hasLifetime(Constructor) && !bases.some(base => CjsGraph.hasLifetime(base))) return;
  CjsGraph.defineLifetime(Constructor, { name, bases, destructor: destructor ? destructor.value : null, capabilities });
}



/**
 * A structure list's layout: the item class's `meta.struct` record, each field as
 * an entry the handlers read as a member.
 *
 * @param {string|Function} itemClass The item class, or its registered name.
 * @returns {{size: number, boundaries: number[], Item: Function, fields: object[], definition: object}} The layout.
 * @throws {TypeError} When the item class is unregistered or declares no structure.
 */
export function structureLayout(itemClass)
{
  const Item = typeof itemClass === "function" ? itemClass : Schema.getConstructor(itemClass);
  if (!Item) throw new TypeError(`Black struct item class ${itemClass} is not registered (import its package)`);
  const definition = Schema.getSchema(Item).structureDefinition;
  if (!definition) throw new TypeError(`Black struct ${Schema.getClassName(Item)} has no structureDefinition`);
  const declarations = new Map();
  for (const member of Schema.getSchema(Item).members)
  {
    if (member.role === "member" && !declarations.has(member.name)) declarations.set(member.name, member);
  }
  const fields = definition.members.map(field =>
  {
    const declaration = declarations.get(field.name);
    const type = declaredMemberType({ kind: field.type });
    return {
      name: field.name, key: declaration.key, index: declaration.index ?? -1, type: type.type, notify: false, isProperty: false,
      signed: type.signed, length: type.length, iids: [], iid: type.iid, collection: type.collection, keepsNulls: false,
      structure: null, offset: field.offset
    };
  });
  return { size: definition.size, boundaries: definition.boundaries ?? [], Item, fields, definition };
}

/**
 * An enum's chooser entries, by registered name: what the schema's export adds
 * to an enum or chooser declaration (CjsSchema enrichEnumRecord, enrichChooserField).
 *
 * @param {string} enumType The enum's registered name.
 * @param {boolean} required Whether a missing chooser is an error, as for a `chooser` declaration.
 * @returns {object[]|null} The entries, or null.
 * @throws {TypeError} When a required chooser is not registered.
 */
function blueEnumChooser(enumType, required)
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
 * A class's ClassInfo object, created empty and stored if it has none yet. The
 * registration carries it before the class's schema is sealed; the compile fills it.
 *
 * @param {Function} Constructor The class.
 * @returns {ClassInfo} Its one ClassInfo.
 */
export function classInfoOf(Constructor)
{
  const ci = ClassInfo.getData(Constructor);
  ci.exposed = true;
  return ci;
}

/**
 * Registers one class, Carbon's `ClassRegistration`, whose `mType` is the
 * class's ClassInfo (BlueTypes.h:409-419). The schema's define, `setConstructor`
 * and `BlueClasses._RegisterSingleClass` all register through here.
 *
 * @param {{name: string, type: Function, createFn?: Function, flags?: number, classInfo?: ClassInfo}} registration The entry.
 *   Without `classInfo`, the class's own is compiled now. The record holds the factory and flags too, since ours
 *   has one record per class where Carbon has a registration beside its ClassInfo.
 * @returns {boolean} True when registered; a duplicate logs and returns false.
 */
export function registerClassInfo(registration)
{
  // registerClass rejects a non-constructor; compiling one first would fail on its missing prototype instead.
  const isConstructor = typeof registration.type === "function";
  let classInfo = registration.classInfo ?? (isConstructor ? ClassInfo.getData(registration.type) : null);
  // A registration names its class: the first registration of a class with no record makes it under that name.
  if (classInfo === null && isConstructor)
    classInfo = new ClassInfo(registration.type, { classId: registration.name });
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

/**
 * Recompiles a class whose ClassInfo has been compiled, into the same object; nothing for one that has not.
 *
 * @param {Function} Constructor The class.
 */
export function recompileClassInfo(Constructor)
{
  if (COMPILED.has(Constructor)) compileClassInfo(Constructor);
}

/**
 * A decorator changed a class's bases, interfaces or chain: recompile it and
 * every compiled subclass, which may read its tables. Lifetime bases register
 * even for unexposed infrastructure; value ClassInfo still waits for define.
 *
 * @param {Function} Changed The class.
 */
function onExposureChanged(Changed)
{
  // Unexposed infrastructure can compose native bases without ever defining a Blue class.
  registerGraphLifetime(Changed);
  for (const Constructor of COMPILED)
  {
    for (let type = Constructor; type && type !== Function.prototype; type = Object.getPrototypeOf(type))
    {
      if (type !== Changed) continue;
      compileClassInfo(Constructor);
      break;
    }
  }
}

/**
 * Connects the base records and compose to this compile. CjsSchema calls it
 * once, at load, before it defines any class.
 *
 * @param {typeof import("./CjsSchema.js").CjsSchema} schema The schema.
 */
export function installClassInfoCompile(schema)
{
  Schema = schema;
  setExposureChangeListener(onExposureChanged);
  VarEntry.chooserResolver = blueEnumChooser;
  VarEntry.classResolver = name => Schema.getConstructor(name);
  VarEntry.structureResolver = structureLayout;
  VarEntry.typeNames = GRAPH_TYPES;
}
