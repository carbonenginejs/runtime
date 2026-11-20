// The compile of a class into its Blue type information (Blue plan step 6), at its
// define: ClassInfo with its VarEntry rows, and on first use the readers' table of
// persisted rows. Since graph plan step 5d C12a a define compiles from the class's
// bag and the transient facts its decorators recorded (FACTS_SOURCE); the compile
// from the schema's sealed store (SCHEMA_SOURCE) is bridge B3, which only the dual
// check runs, until C12b deletes it. The records import nothing but global/consts;
// everything that looks things up lives here.
//
// A late change to a registered class - a chain, an interface or a base declared
// at module bottom after define - recompiles it into the same ClassInfo object,
// so whatever holds it sees the change, and so do the classes that chain to it.
//
// CjsSchema imports this file and hands itself over (installClassInfoCompile)
// before it defines its own classes, so the two never import each other.
import { BlueStructureDataType, EDITFLAGS, VARTYPE } from "../../global/consts/blue.js";
import { CJS_CLASS_NAME, getRegisteredClassName } from "../compose/className.js";
import { baseList, exposureChainTo, mappedInterfaces, ownMappedInterfaces, registerGraphType, setExposureChangeListener } from "../compose/interface.js";
import { CjsGraph } from "../../global/graph/CjsGraph.js";
import { ClassRegistrarNullFactory, getRegisteredConstructor, registerClass } from "../exposure/classes/registry.js";
import { STAGE3_FIELD_METADATA } from "../../global/blueexposure/type.js";
import { STAGE3_METHOD_METADATA, STRUCT_TYPES, getSettings, isRowExposure, mergeMemberMetadata, mergeNamespace } from "../../global/blueexposure/meta.js";
import { ClassInfo } from "../../global/blueexposure/ClassInfo.js";
import { VarEntry } from "../../global/blueexposure/VarEntry.js";
import { isTransportedDeclaration } from "../compose/fieldFlags.js";
import { GRAPH_TYPES, GraphMemberFlags } from "../../global/graph/graphTypes.js";
import { blueEnums } from "../../global/enums/CjsBlueEnumRegistry.js";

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
  const names = (type.accepts ?? item?.accepts ?? [ heldClass(type) ]).map(name => typeof name === "function" ? getRegisteredClassName(name) : name);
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
  const name = typeof value === "function" ? getRegisteredClassName(value) : typeof value === "string" ? value : value?.kind === "rootRef" ? value.className : undefined;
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
    if (getRegisteredClassName(type)) return type;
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
  return declared.iid ?? (typeof reference === "function" ? getRegisteredClassName(reference) : reference || null);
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
 * Where a compile reads a class's declarations: the schema's store (`SCHEMA_SOURCE`, the old compile, which the
 * dual check runs) or the bag and the transient facts (`FACTS_SOURCE`, what a define compiles from). Bridge B3:
 * step 5d C12b deletes the store's source.
 *
 * @typedef {object} DeclarationSource
 * @property {(type: Function) => {className: (string|null), members: object[], properties: object[], methods: (object[]|undefined), structureDefinition: (object|undefined), interface: (boolean|undefined), unused: (string[]|undefined)}} declared
 *   The class's declarations: its members and properties, derived class first, its own methods and its layout.
 * @property {(Constructor: Function, key: string) => boolean} isHidden Whether the class hides an inherited key.
 * @property {(Constructor: Function, fields: object[]) => object[]} order The declarations in Carbon's member order.
 * @property {(Constructor: Function) => string[]} capabilities The capabilities the class's own definition declares.
 */

/** @type {DeclarationSource} The schema's store (the old compile). */
const SCHEMA_SOURCE = {
  declared: type => Schema.getDeclaredSchema(type),
  isHidden: (Constructor, key) => Schema.isFieldHidden(Constructor, key),
  order: (Constructor, fields) => Schema.orderByExposureRows(Constructor, fields),
  capabilities: Constructor => Schema.getCapabilities(Constructor)
};

/**
 * Compiles a class into its ClassInfo from the schema's store, or recompiles it into the one it already has: the
 * old compile, which the dual check runs beside the define's (bridge B3, deleted in step 5d C12b).
 *
 * @param {Function} Constructor The class.
 * @returns {ClassInfo} Its information, stored for `ClassInfo.exposeToBlue`.
 */
export function compileClassInfo(Constructor)
{
  return compileRecord(Constructor, SCHEMA_SOURCE);
}

/**
 * Compiles a class into its ClassInfo, or recompiles it into the one it already has.
 *
 * The class's own rows are what it declares, and what unregistered helper classes
 * between it and its nearest registered JS ancestor declare. `parentClassInfo`
 * follows `EXPOSURE_CHAINTO`, never `extends`, as Carbon's does; the method table
 * walks the same chain, as PyGetTypeInfo does.
 *
 * @param {Function} Constructor The class.
 * @param {DeclarationSource} source Where its declarations are read.
 * @returns {ClassInfo} Its information, stored for `ClassInfo.exposeToBlue`.
 */
function compileRecord(Constructor, source)
{
  registerGraphType(Constructor);
  registerGraphLifetime(Constructor, source);
  const schema = source.declared(Constructor);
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
  ci.settings = getSettings().filter(entry => entry.owner === Constructor);
  ci.ui = declaredUI(Constructor, source);
  ci._declarations = new Map();
  ci._entries = null;
  ci._entriesWithOurs = null;
  ci.rtti = null;

  for (const Interface of ownMappedInterfaces(Constructor)) ci.interfaceTable.push(getRegisteredClassName(Interface));
  // EXPOSURE_BEGIN_IMP puts IRoot first (BlueExposureMacrosPython.h:31). Compose inserts it once IRoot registers,
  // which a class defined before IRoot (the schema's own) precedes, so the table names it.
  if (ci.interfaceTable.length && ci.interfaceTable[0] !== "IRoot") ci.interfaceTable.unshift("IRoot");

  const Chained = exposureChainTo(Constructor);
  ci.parentClassInfo = Chained ? ClassInfo.getData(Chained) : null;
  if (previousParent && previousParent !== Chained) CHAINED_FROM.get(previousParent)?.delete(Constructor);
  if (Chained) (CHAINED_FROM.get(Chained) ?? CHAINED_FROM.set(Chained, new Set()).get(Chained)).add(Constructor);
  for (let parent = ci.parentClassInfo; parent; parent = parent.parentClassInfo)
  {
    for (const entry of parent.memberTable) if (source.isHidden(Constructor, entry.key)) ci.hiddenInherited.add(entry.key);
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
      throw new Error(`${getRegisteredClassName(Constructor)}.${member.name}: edit flags without exposure: use be.mapAttribute or meta.mapAttribute`);
    }
  }

  const graphRows = new Map();
  const rows = source.order(Constructor, declared.filter(member => member.exposure));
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
    for (const method of source.declared(type).methods || [])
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
    publishGraphDefinition(Constructor, schema.className, schema, ci, graphRows, source);

  // The classes chaining to this one see its new rows through parentClassInfo; their own derived state
  // (hidden keys, method tables, persisted members) is rebuilt.
  for (const Child of CHAINED_FROM.get(Constructor) ?? []) if (ClassInfo._byType.get(Child)?.exposed) compileRecord(Child, source);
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
 * @param {DeclarationSource} source Where the declarations were read.
 * @returns {ClassInfo} The shared record.
 */
function publishGraphDefinition(Constructor, name, schema, ci, rows, source)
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
  const ordered = source.order(Constructor, fields);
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
    chainTo: chained === null ? null : getRegisteredClassName(chained),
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
 * @param {DeclarationSource} source Where the declarations are read.
 * @returns {{members: Object<string, object>}} The facts by exposed name, in the values view's order.
 */
function declaredUI(Constructor, source)
{
  const chain = [];
  for (let type = Constructor; typeof type === "function" && !chain.includes(type); type = exposureChainTo(type)) chain.push(type);
  const fields = [], names = new Set();
  for (const type of chain)
  {
    const own = new Set([ type ]);
    for (let helper = Object.getPrototypeOf(type); typeof helper === "function" && helper !== Function.prototype && !getRegisteredClassName(helper); helper = Object.getPrototypeOf(helper)) own.add(helper);
    const schema = source.declared(type);
    for (const declarations of [ schema.members, schema.properties ])
    {
      for (const field of declarations)
      {
        if (!own.has(field.declaringClass) || (type !== Constructor && source.isHidden(Constructor, field.key ?? field.name))) continue;
        if (names.has(field.name) || !isTransportedDeclaration(field)) continue;
        names.add(field.name);
        fields.push(field);
      }
    }
  }
  const members = {};
  for (const field of source.order(Constructor, fields)) if (field.jessica) members[field.name] = field.jessica;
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
 * @param {DeclarationSource} source Where a class's declared capabilities are read.
 * @param {Set<Function>} [visited] Current ancestry, including repeated/multiple bases.
 * @returns {void}
 */
function registerGraphLifetime(Constructor, source, visited = new Set())
{
  if (visited.has(Constructor)) return;
  visited.add(Constructor);
  const parent = Object.getPrototypeOf(Constructor);
  const bases = parent === Function.prototype || parent === Object || parent === null
    ? baseList(Constructor) : [ parent, ...baseList(Constructor) ];
  for (const base of bases) registerGraphLifetime(base, source, visited);
  // Only the class's own name: an inherited one names its parent. An unnamed class registers when it is defined.
  if (!Object.hasOwn(Constructor, CJS_CLASS_NAME) && !Object.hasOwn(Constructor, "className")) return;
  const name = getRegisteredClassName(Constructor);
  if (!Object.hasOwn(Constructor, CJS_CLASS_NAME) && !baseList(Constructor).length && CjsGraph.hasLifetime(Constructor)) return;
  const destructor = Object.getOwnPropertyDescriptor(Constructor.prototype, "_Destructor");
  const capabilities = CjsGraph.checkCapabilities(source.capabilities(Constructor), name);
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
  const Item = typeof itemClass === "function" ? itemClass : getRegisteredConstructor(itemClass);
  if (!Item) throw new TypeError(`Black struct item class ${itemClass} is not registered (import its package)`);
  const definition = Schema.getSchema(Item).structureDefinition;
  if (!definition) throw new TypeError(`Black struct ${getRegisteredClassName(Item)} has no structureDefinition`);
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

/**
 * Recompiles a class whose ClassInfo has been compiled, into the same object, from its bag and its transient facts
 * read again (a method row mapped after its define); nothing for one that has not.
 *
 * @param {Function} Constructor The class.
 * @returns {void}
 */
export function recompileClassInfo(Constructor)
{
  if (!COMPILED.has(Constructor)) return;
  COLLECTED.set(Constructor, collectDeclarations(Constructor));
  compileRecord(Constructor, FACTS_SOURCE);
}

/**
 * Every class compiled so far, in the order each was first compiled.
 *
 * @returns {Function[]} The classes.
 */
export function compiledClasses()
{
  return [ ...COMPILED ];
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
  registerGraphLifetime(Changed, FACTS_SOURCE);
  for (const Constructor of COMPILED)
  {
    for (let type = Constructor; type && type !== Function.prototype; type = Object.getPrototypeOf(type))
    {
      if (type !== Changed) continue;
      compileRecord(Constructor, FACTS_SOURCE);
      break;
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The define's compile (graph plan step 5d C12a): a class's record built from its bag and the transient member
// facts its decorators recorded, never from the schema's store. Bridge B3: the store is still written beside it,
// for the read-only view and for the old compile the dual check runs; step 5d C12b deletes both.
// ---------------------------------------------------------------------------------------------------------------

/**
 * Each class's transient facts, in the order its decorators applied them: a decorator applied outside decorator
 * syntax (`{ on: "field" }`, `{ on: "method" }`, a bag's rows among them), the point where its decorator metadata was
 * read (`{ on: "syntax", metadata }`, whose lists are read from the metadata itself), the define (`{ on: "define",
 * definition }`, whose tables are read from the definition), the bag's row names (`{ on: "rows" }`) and the class
 * markers (`hide`, `abstract`, `structSize`). Bridge B3: step 5d C12b writes them into the class's own decorator
 * metadata instead.
 *
 * @type {WeakMap<Function, object[]>}
 */
const FACTS = new WeakMap();

/** Whether the schema is replaying facts already recorded (decorator metadata, a define's tables). */
let factsPaused = false;

/**
 * Records one transient fact about a class, unless the schema is replaying facts already recorded.
 *
 * @param {Function} Constructor The class.
 * @param {object} fact The fact.
 * @returns {void}
 */
export function recordDeclarationFact(Constructor, fact)
{
  if (factsPaused) return;
  const facts = FACTS.get(Constructor);
  if (facts) facts.push(fact);
  else FACTS.set(Constructor, [ fact ]);
}

/**
 * Runs a replay of facts already recorded (a class's decorator metadata, a define's tables) without recording them
 * again.
 *
 * @param {Function} replay The replay.
 * @returns {void}
 */
export function replayDeclarationFacts(replay)
{
  const was = factsPaused;
  factsPaused = true;
  try { replay(); }
  finally { factsPaused = was; }
}

/** Each defined class's declarations, collected from its facts: read by its subclasses' inherited rows and its chain's UI. */
const COLLECTED = new WeakMap();

/** What a class with no definition declares. */
const NO_CAPABILITIES = [];

/** @type {DeclarationSource} The bag and the transient facts (the define's compile). */
const FACTS_SOURCE = {
  declared: declaredFromFacts,
  isHidden: (Constructor, key) => hiddenKeys(Constructor).has(key),
  order: orderByRows,
  capabilities: Constructor => COLLECTED.get(Constructor)?.definition?.capabilities ?? NO_CAPABILITIES
};

/**
 * Builds a defined class's record from its bag and its transient facts: its declarations, its registration (Carbon's
 * `ClassRegistration`, whose `mType` is the record, BlueTypes.h:409-419), then every field the compile assigns. The
 * record itself was made first, by the define (`new ClassInfo(Class, bag)`).
 *
 * @param {Function} Constructor The class, defined.
 * @returns {ClassInfo} Its record.
 */
export function defineClassInfo(Constructor)
{
  const own = collectDeclarations(Constructor);
  COLLECTED.set(Constructor, own);
  // BLUE_REGISTER_ABSTRACT_CLASS gives a callable refusal factory and DISABLE_PYTHON_CONSTRUCTION (1); an interface
  // identity has no factory either.
  const refuses = own.abstract === true || own.definition.interface === true;
  registerClassInfo({
    name: own.definition.name, type: Constructor, createFn: refuses ? ClassRegistrarNullFactory : undefined,
    flags: refuses ? 1 : 0, classInfo: classInfoOf(Constructor)
  });
  return compileRecord(Constructor, FACTS_SOURCE);
}

/**
 * A class's declarations from its facts, in the order its decorators applied them.
 *
 * @param {Function} Constructor The class.
 * @returns {object} `{ definition, records, byKey, methods, hidden, rowNames, abstract, structureDefinition }`.
 */
function collectDeclarations(Constructor)
{
  const own = {
    definition: null, records: [], byKey: new Map(), methods: [], methodsByName: new Map(), hidden: new Set(),
    rowState: null, rowNames: null, abstract: undefined, structureSize: undefined, structureDefinition: undefined, declared: null
  };
  for (const fact of FACTS.get(Constructor) ?? []) applyFact(Constructor, own, fact);
  completeProperties(Constructor, own);
  own.structureDefinition = structureDefinitionOf(own);
  return own;
}

/**
 * Applies one fact to a class's declarations.
 *
 * @param {Function} Constructor The class.
 * @param {object} own Its declarations.
 * @param {object} fact The fact.
 * @returns {void}
 */
function applyFact(Constructor, own, fact)
{
  switch (fact.on)
  {
    case "field":
      applyFieldFact(Constructor, own, fact.key, fact.namespace, fact.value, fact.kind, fact.sourceOrder);
      return;
    case "method":
      applyMethodFact(own, fact.name, fact.namespace, fact.value);
      return;
    case "syntax":
    {
      for (const method of Object.hasOwn(fact.metadata, STAGE3_METHOD_METADATA) ? fact.metadata[STAGE3_METHOD_METADATA] : [])
        applyMethodFact(own, method.name, method.namespace, method.value);
      for (const field of Object.hasOwn(fact.metadata, STAGE3_FIELD_METADATA) ? fact.metadata[STAGE3_FIELD_METADATA] : [])
        applyFieldFact(Constructor, own, field.name, field.namespace, field.value, field.kind, false);
      return;
    }
    case "define":
    {
      const definition = own.definition = fact.definition;
      if (definition.struct) own.structureSize = definition.struct.size;
      if (Object.hasOwn(definition, "abstract")) own.abstract = definition.abstract;
      for (const { name, ...namespaces } of definition.fields)
        for (const namespace in namespaces) applyFieldFact(Constructor, own, name, namespace, namespaces[namespace], undefined, false);
      for (const member of definition.members) applyCanonicalFact(Constructor, own, member, "member");
      for (const property of definition.properties) applyCanonicalFact(Constructor, own, property, "property");
      for (const { name, ...namespaces } of definition.methods)
        for (const namespace in namespaces) applyMethodFact(own, name, namespace, namespaces[namespace]);
      return;
    }
    case "rows":
      own.rowNames = fact.names;
      return;
    case "hide":
      for (const key of hiddenKeysNamed(Constructor, fact.names)) own.hidden.add(key);
      return;
    case "abstract":
      own.abstract = true;
      return;
    case "structSize":
      own.structureSize = fact.size;
      return;
    default:
      throw new TypeError(`Unknown declaration fact ${String(fact.on)}.`);
  }
}

/**
 * One namespace of a field's declaration. A row marker (`row`) opens a row of several parts; a second row on a key
 * that already has one becomes a declaration of its own (an alias), as do indexed rows.
 *
 * @param {Function} Constructor The class.
 * @param {object} own Its declarations.
 * @param {string} key The member's JavaScript key.
 * @param {string} namespace The namespace.
 * @param {*} value Its value.
 * @param {string|undefined} kind The decorator context's kind, when there was one.
 * @param {boolean} sourceOrder Whether rows land in source order (a bag's rows do).
 * @returns {void}
 */
function applyFieldFact(Constructor, own, key, namespace, value, kind, sourceOrder)
{
  if (namespace === "row")
  {
    own.rowState = { key, remaining: value.count, alias: null, index: Boolean(value.index) };
    return;
  }
  if (applyRowFact(Constructor, own, key, namespace, value, sourceOrder)) return;
  let record = own.byKey.get(key);
  const entry = record ? { ...record.entry } : { name: key, key, role: declarationRole(Constructor, key, kind), declaringClass: Constructor };
  applyNamespace(entry, namespace, value);
  if (record)
  {
    record.entry = entry;
    return;
  }
  record = { entry, legacy: true, isAlias: false, aliasOf: null };
  own.records.push(record);
  own.byKey.set(key, record);
}

/**
 * A part of a second row on a key that already has a row, or of an indexed row: it goes to that row's own declaration.
 *
 * @param {Function} Constructor The class.
 * @param {object} own Its declarations.
 * @param {string} key The member's JavaScript key.
 * @param {string} namespace The namespace.
 * @param {*} value Its value.
 * @param {boolean} sourceOrder Whether rows land in source order.
 * @returns {boolean} Whether the part belonged to such a row.
 */
function applyRowFact(Constructor, own, key, namespace, value, sourceOrder)
{
  const row = own.rowState;
  if (row === null || row.remaining <= 0 || row.key !== key) return false;
  row.remaining -= 1;
  if (namespace === "exposure" && row.alias === null)
  {
    const base = own.byKey.get(key);
    if (row.index || (base && isRowExposure(base.entry.exposure)))
      row.alias = { entry: { name: key, key, role: base?.entry.role ?? "member", declaringClass: Constructor }, aliasOf: base ?? null };
  }
  if (row.alias === null) return false;
  applyNamespace(row.alias.entry, namespace, value);
  if (row.remaining !== 0) return true;

  const record = { entry: row.alias.entry, legacy: false, isAlias: true, aliasOf: row.alias.aliasOf };
  // A bag's rows land in source order, after the member's earlier rows; stacked decorators run nearest-first, so a row
  // written above the member lands before it and before the rows between.
  const sameKey = candidate => candidate === record.aliasOf || (candidate.isAlias && candidate.entry.key === key);
  const first = own.records.find(candidate => candidate.isAlias && candidate.entry.key === key) ?? record.aliasOf;
  const at = sourceOrder ? own.records.findLastIndex(sameKey) : own.records.indexOf(first);
  if (at < 0) own.records.push(record);
  else own.records.splice(sourceOrder ? at + 1 : at, 0, record);
  own.rowState = null;
  return true;
}

/**
 * A declaration written whole by a define table (`members`, `properties`): never merged with another.
 *
 * @param {Function} Constructor The class.
 * @param {object} own Its declarations.
 * @param {{name: string, key: string, index?: number, metadata: object}} definition The table entry.
 * @param {"member"|"property"} role Its table.
 * @returns {void}
 */
function applyCanonicalFact(Constructor, own, definition, role)
{
  const entry = { name: definition.name, key: definition.key, role, declaringClass: Constructor, ...(Object.hasOwn(definition, "index") ? { index: definition.index } : {}) };
  for (const namespace in definition.metadata) applyNamespace(entry, namespace, definition.metadata[namespace]);
  own.records.push({ entry, legacy: false, isAlias: false, aliasOf: null });
}

/**
 * One namespace of a method's declaration.
 *
 * @param {object} own The class's declarations.
 * @param {string} name The method.
 * @param {string} namespace The namespace.
 * @param {*} value Its value.
 * @returns {void}
 */
function applyMethodFact(own, name, namespace, value)
{
  let method = own.methodsByName.get(name);
  if (method === undefined)
  {
    method = { name };
    own.methods.push(method);
    own.methodsByName.set(name, method);
  }
  method[namespace] = mergeNamespace(method[namespace], value);
}

/**
 * Writes one namespace into a declaration: `declaration` gives its exposed name, role and index; our own exposure
 * flags merge into Carbon's row without replacing Carbon's flags, whichever came first.
 *
 * @param {object} entry The declaration.
 * @param {string} namespace The namespace.
 * @param {*} value Its value.
 * @returns {void}
 */
function applyNamespace(entry, namespace, value)
{
  if (namespace === "declaration")
  {
    for (const key of [ "name", "role", "index" ]) if (Object.hasOwn(value, key)) entry[key] = value[key];
  }
  else if (namespace === "exposure" && value?.origin === "ours" && typeof entry.exposure?.macro === "string")
    entry.exposure = { ...mergeNamespace(entry.exposure, value), flags: entry.exposure.flags };
  else entry[namespace] = mergeNamespace(entry[namespace], value);

  // A row with Carbon's macro stays Carbon's when our flags merge into it.
  if (namespace === "exposure" && typeof entry.exposure?.macro === "string" && Object.hasOwn(entry.exposure, "origin"))
  {
    const { origin, ...carbon } = entry.exposure;
    void origin;
    entry.exposure = carbon;
  }
}

/**
 * A key's role when a decorator first names it: a property for an accessor, else a member. A decorator applied
 * outside syntax has no context: an accessor the class owns at the key makes it a property.
 *
 * @param {Function} Constructor The class.
 * @param {string} key The key.
 * @param {string|undefined} kind The decorator context's kind.
 * @returns {"member"|"property"} The role.
 */
function declarationRole(Constructor, key, kind)
{
  if (kind) return kind === "getter" || kind === "setter" || kind === "accessor" ? "property" : "member";
  const descriptor = Object.getOwnPropertyDescriptor(Constructor.prototype, key);
  return descriptor && (descriptor.get || descriptor.set) ? "property" : "member";
}

/**
 * Completes each property row with its getter and setter and the flags its macro fixes: READ, WRITE with a setter
 * (none for MAP_PROPERTY_READONLY), PERSIST for MAP_PROPERTY_PERSISTED (BlueExposureMacrosPython.h:182-230).
 *
 * @param {Function} Constructor The class.
 * @param {object} own Its declarations.
 * @returns {void}
 */
function completeProperties(Constructor, own)
{
  for (const { entry } of own.records)
  {
    if (entry.role !== "property" || !entry.property) continue;
    const descriptor = findDescriptor(Constructor.prototype, entry.key);
    const setter = entry.exposure?.macro === "MAP_PROPERTY_READONLY" ? null : descriptor.set || null;
    entry.property = { ...entry.property, getter: descriptor.get, setter };
    entry.edit = { read: true, ...(setter ? { write: true } : {}), ...(entry.property.persisted ? { persist: true } : {}) };
  }
}

/**
 * The class's structure layout from its `meta.struct` members, BlueStructureDefinition (IBlueStructureList.h:116-122):
 * each member's name, offset, data type and type, sorted by offset, and where each ends. A struct member with no type
 * takes its storage's.
 *
 * @param {object} own The class's declarations.
 * @returns {object|undefined} The layout, or undefined when the class declares none.
 */
function structureDefinitionOf(own)
{
  const members = [];
  for (const { entry } of own.records)
  {
    if (!entry.struct) continue;
    const { dataType, offset } = entry.struct;
    const [ kind, width ] = STRUCT_TYPES[dataType];
    entry.type ||= { kind };
    members.push({ name: entry.name, offset, dataType, type: entry.type.kind, width });
  }
  if (!members.length) return undefined;
  members.sort((left, right) => left.offset - right.offset);
  return {
    name: own.definition.name, size: own.structureSize,
    members: members.map(({ width, ...member }) => member),
    boundaries: members.map(member => member.offset + member.width)
  };
}

/**
 * The keys `hideInherited` names: a JS key of an inherited declaration, or else every inherited key with that
 * exposed name.
 *
 * @param {Function} Constructor The class.
 * @param {string[]} names The names it hides.
 * @returns {string[]} The keys.
 */
function hiddenKeysNamed(Constructor, names)
{
  const Parent = Object.getPrototypeOf(Constructor);
  const hidden = hiddenKeys(Parent), inherited = [];
  for (let type = Parent; typeof type === "function"; type = Object.getPrototypeOf(type))
  {
    const own = COLLECTED.get(type);
    if (own === undefined) continue;
    for (const record of own.records)
      if (!hidden.has(record.entry.key) && !isIndexHostRecord(own, record)) inherited.push(resolveRecord(type, own, record));
  }
  const keys = [];
  for (const name of names)
  {
    if (inherited.some(entry => entry.key === name)) keys.push(name);
    else for (const entry of inherited) if (entry.name === name) keys.push(entry.key);
  }
  return keys;
}

/**
 * The keys a class and its ancestors hide.
 *
 * @param {Function} Constructor The class.
 * @returns {Set<string>} The keys.
 */
function hiddenKeys(Constructor)
{
  const hidden = new Set();
  for (let type = Constructor; typeof type === "function"; type = Object.getPrototypeOf(type))
    for (const key of COLLECTED.get(type)?.hidden ?? []) hidden.add(key);
  return hidden;
}

/**
 * Whether a record only hosts the indexed rows of its array: it declares nothing itself.
 *
 * @param {object} own The class's declarations.
 * @param {object} record The record.
 * @returns {boolean} Whether it does.
 */
function isIndexHostRecord(own, record)
{
  const { entry } = record;
  return record.legacy && !entry.exposure && !entry.edit
    && own.records.some(other => other.isAlias && other.entry.index !== undefined && other.entry.key === entry.key);
}

/** The namespaces an indexed or second row keeps its own; it takes the rest from its member's declaration. */
const ROW_OWN_NAMESPACES = new Set([ "name", "key", "role", "index", "declaringClass", "edit", "carbon", "exposure", "property", "impl", "mapsInherited" ]);

/** Float vector types whose components are float32, for an indexed row on one of them. */
const FLOAT_VECTOR_TYPES = new Set([ "vec2", "vec3", "vec4", "quat", "color" ]);

/**
 * A declaration as the compile reads it. A second or indexed row takes its member's type and facts (an indexed row's
 * type is its array's item type, or float32 for a float vector's component). A row naming an inherited member (one
 * above the class, or a bag row on a key a base declares) takes the base's declaration with its own row over it.
 *
 * @param {Function} Owner The class that declared the record.
 * @param {object} own Its declarations.
 * @param {object} record The record.
 * @returns {object} The declaration.
 */
function resolveRecord(Owner, own, record)
{
  const { entry } = record;
  if (record.isAlias)
  {
    const host = record.aliasOf ?? own.byKey.get(entry.key);
    const base = host ? resolveRecord(Owner, own, host) : {};
    const shared = {};
    for (const namespace in base) if (!ROW_OWN_NAMESPACES.has(namespace)) shared[namespace] = base[namespace];
    if (entry.index !== undefined && shared.type?.itemType !== undefined) shared.type = shared.type.itemType;
    else if (entry.index !== undefined && FLOAT_VECTOR_TYPES.has(shared.type?.kind)) shared.type = { kind: "float32" };
    return { ...shared, ...entry };
  }
  if (!record.legacy || (entry.exposure && !entry.mapsInherited)) return entry;
  for (let Parent = Object.getPrototypeOf(Owner); typeof Parent === "function"; Parent = Object.getPrototypeOf(Parent))
  {
    const parent = COLLECTED.get(Parent);
    if (parent === undefined) continue;
    const inherited = parent.records.find(({ entry: candidate }) =>
      candidate.key === entry.key && candidate.role === entry.role && candidate.index === entry.index);
    if (inherited === undefined) continue;
    const merged = mergeMemberMetadata({ ...resolveRecord(Parent, parent, inherited) }, entry);
    merged.name = entry.name;
    return merged;
  }
  return entry;
}

/**
 * A class's declarations as the compile reads them: its members and properties, less the keys it hides and the
 * records that only host indexed rows, its own methods and its layout. A class with no definition declares nothing.
 *
 * @param {Function} type The class.
 * @returns {object} The declarations.
 */
function declaredFromFacts(type)
{
  const own = COLLECTED.get(type);
  const className = getRegisteredClassName(type);
  if (own === undefined) return { className, members: [], properties: [], methods: [] };
  if (own.declared !== null) return own.declared;
  const hidden = hiddenKeys(type);
  const resolved = role => own.records
    .filter(record => record.entry.role === role && !hidden.has(record.entry.key) && !isIndexHostRecord(own, record))
    .map(record => resolveRecord(type, own, record));
  own.declared = {
    className, members: resolved("member"), properties: resolved("property"), methods: own.methods,
    structureDefinition: own.structureDefinition, interface: own.definition.interface === true, unused: own.definition.unused ?? undefined
  };
  return own.declared;
}

/**
 * Declarations in Carbon's member order where a class declares an exposure bag: derived class first, then each
 * parent along `extends` (BlueMemberIterator.cpp:59-118), each class's in its bag's row order, the declarations its
 * bag does not list after its rows. Unchanged when no class on the chain has a bag with rows.
 *
 * @param {Function} Constructor The class.
 * @param {object[]} fields Its declarations.
 * @returns {object[]} The same declarations, in that order.
 */
function orderByRows(Constructor, fields)
{
  let any = false;
  for (let owner = Constructor; typeof owner === "function" && !any; owner = Object.getPrototypeOf(owner))
    any = (COLLECTED.get(owner)?.rowNames ?? null) !== null;
  if (!any) return fields;
  const result = [], placed = new Set();
  for (let owner = Constructor; typeof owner === "function"; owner = Object.getPrototypeOf(owner))
  {
    const own = fields.filter(field => field.declaringClass === owner);
    const names = COLLECTED.get(owner)?.rowNames ?? null;
    if (names !== null)
    {
      const rank = new Map(names.map((name, index) => [ name, index ]));
      own.sort((a, b) => (rank.get(a.name) ?? names.length) - (rank.get(b.name) ?? names.length));
    }
    for (const field of own)
    {
      result.push(field);
      placed.add(field);
    }
  }
  for (const field of fields) if (!placed.has(field)) result.push(field);
  return result;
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
  VarEntry.classResolver = name => getRegisteredConstructor(name);
  VarEntry.structureResolver = structureLayout;
  VarEntry.typeNames = GRAPH_TYPES;
}
