import { EDITFLAGS, VARTYPE } from "./consts/index.js";
import { blueEnums } from "./enums/CjsBlueEnumRegistry.js";
import { BlueVariable } from "./BlueVariable.js";
import { ClassInfo, DECORATOR_METADATA_KEY } from "./ClassInfo.js";
import { getOwnClassName } from "./className.js";
import { GRAPH_TRAITS } from "./graphTraits.js";
import { VarEntry } from "./VarEntry.js";

// The type vocabulary describes how a member is stored. Each decorator works out its member's VarEntry
// values when it is applied (`memberFacts`) and passes them to ClassInfo as the member's pending input
// (`ClassInfo.setMetaData`), which the class's define sets on the member's rows. It writes no record of its own.

/** Kinds renamed to Carbon's var types: IROOTPTR is rootRef, IROOTWEAKREF is rootWeak. */
const RETIRED_TYPE_KINDS = new Map([ [ "model", "rootRef" ], [ "objectRef", "rootRef" ], [ "weakRef", "rootWeak" ] ]);

/**
 * Field type descriptors. The object-shaped kinds differ in how a
 * value is populated:
 * - `object.ref(className)` is Carbon's IROOTPTR, a registered class held by
 *   reference; `object.weak(className)` is IROOTWEAKREF;
 * - A class's `notOwned` bag marks ref members owned elsewhere without changing their Carbon type.
 *   `object.weak` remains Carbon's IROOTWEAKREF.
 * - each takes one class or a list of accepted classes. The first in a list is
 *   `className`, the class Carbon declares, and `accepts` holds them all;
 * - `object.embed(className)` is Carbon's IROOT, an object embedded in its owner:
 *   the owner creates it, and readers and SetValues populate it in place,
 *   keeping its identity. It is not a binary struct; those are described by
 *   `meta.struct` on the item class;
 * - `rawStruct(nativeType)` is an opaque native payload whose plain values
 *   never construct a model;
 * - `structList(className)` is a list of binary records, each an instance
 *   of a class with a `meta.struct` layout.
 *
 * This vocabulary describes storage. `type.enum` and `type.flags` supply type
 * definitions without declaring Blue exposure.
 */
export const type = {
    /**
     * Declares array item types; native struct layout belongs to the item class.
     */
    array: (itemType, options) => collectionDecorator("array", itemType, options),
    boolean: valueTypeDecorator("boolean"),
    color: wrappableTypeDecorator("color"),
    int8Array: typedArrayDecorator("Int8Array"),
    uint8Array: typedArrayDecorator("Uint8Array"),
    uint8ClampedArray: typedArrayDecorator("Uint8ClampedArray"),
    int16Array: typedArrayDecorator("Int16Array"),
    uint16Array: typedArrayDecorator("Uint16Array"),
    int32Array: typedArrayDecorator("Int32Array"),
    uint32Array: typedArrayDecorator("Uint32Array"),
    float32Array: typedArrayDecorator("Float32Array"),
    float64Array: typedArrayDecorator("Float64Array"),
    bigInt64Array: typedArrayDecorator("BigInt64Array"),
    bigUint64Array: typedArrayDecorator("BigUint64Array"),
    // A bitmask: uint32 storage whose values combine (Carbon's FLAGS bit, 0x100).
    flags: values =>
    {
        const enumType = normalizeEnumDefinition(values).enumType ?? null;
        return memberFactDecorator(key => ({ ...memberFacts({ kind: "uint32", flags: true }, key), enumType, flags: EDITFLAGS.FLAGS | EDITFLAGS.ENUM }));
    },
    expression: fieldDecorator("type", { kind: "expression", js: "string" }),
    float32: valueTypeDecorator("float32"),
    float64: valueTypeDecorator("float64"),
    int8: valueTypeDecorator("int8"),
    int16: valueTypeDecorator("int16"),
    int32: valueTypeDecorator("int32"),
    int64: valueTypeDecorator("int64"),
    /**
     * Declares a list member: its item type, whose class owns any struct layout, and `listOps`, Carbon's `ops`
     * template argument, the `LISTOPS` flags (IList.h:16-25), 0 when not given as `BlueList<T, long ops = 0>`
     * (BlueListUtil.h:455-458). Each new BlueList the field makes is told its owner's class and key: see `listDecorator`.
     */
    list: (itemType, listOps = 0) => listDecorator(itemType, listOps),
    mat3: valueTypeDecorator("mat3"),
    mat4: wrappableTypeDecorator("mat4"),
    /**
     * Carbon's IROOTPTR: a pointer to an object of the class; the same kind
     * as `object.ref`.
     */
    rootRef: className => objectTypeDecorator("rootRef", className),
    /**
     * Declares a live resource edge: a pointer to the class, as Carbon's EveTurretSet.geometryResource is. Its row does
     * not persist (READ), so values, persistence and copying leave it out; traversal follows it.
     */
    resource: className => fieldDecorator("type", { kind: "rootRef", className }),
    /**
     * A path, and what it may name. `path()` accepts any file. Entries
     * narrow it, and a path is accepted when any one entry accepts it:
     * - a registered class name, e.g. `"TriTextureRes"`: a path the resource
     *   manager turns into that class, in any format registered for it;
     * - `"object"`: a graph `LoadObject` builds (`.black`, `.red`);
     * - a file type, e.g. `".vta"`: a file of that type, read as a raw
     *   stream (Tr2TextureAnimation's volume animations).
     *
     * Ours: Carbon's Blue types have no path kind. The entries are for tools
     * such as the editor, which offer only files a field can use; the
     * runtime does not enforce them.
     *
     * Bare `@type.path` still means any file: see `pathDecorator`.
     */
    path: pathDecorator("path"),
    /**
     * A path held in a wide string (`std::wstring`): `path`'s meaning and
     * entries, stored as Carbon's STDWSTRING, so readers use the wide
     * string table.
     */
    wpath: pathDecorator("wpath"),
    quat: wrappableTypeDecorator("quat"),
    rawStruct: className => fieldDecorator("type", { kind: "rawStruct", className }),
    /**
     * Carbon's SCRIPTCALLBACK: a `BlueScriptCallback`
     * (`BLUE_DEFINE_TYPE_TRAIT( BlueScriptCallback, Be::SCRIPTCALLBACK )`,
     * BlueTypeTraits.h:92). It describes the member only; no reader,
     * writer or values handler reads one.
     */
    scriptCallback: fieldDecorator("type", { kind: "scriptCallback" }),
    /** Carbon's SHAREDSTRING: a `BlueSharedString` member (BlueTypeTraits.h:93). Read and written as `string` is. */
    sharedString: valueTypeDecorator("sharedString"),
    /** Carbon's SHAREDSTRINGW: a `BlueSharedStringW` member (BlueTypeTraits.h:94). Read and written as `wstring` is. */
    sharedStringW: valueTypeDecorator("sharedStringW"),
    string: valueTypeDecorator("string"),
    wstring: valueTypeDecorator("wstring"),
    /** Object storage spellings retain Carbon's native type; ownership is a separate row fact. */
    object: {
        embed: objectTypeNamespace("root"),
        ref: objectTypeNamespace("rootRef"),
        weak: objectTypeNamespace("rootWeak")
    },
    /**
     * Declares Carbon's BlueStructureList: packed records whose layout the
     * item class declares with `meta.struct`. Each record is an instance of
     * that class, held by value.
     */
    structList: className => fieldDecorator("type", { kind: "structList", className: requireClassName(className) }),
    typedArray: arrayType => fieldDecorator("type", { kind: "typedArray", arrayType }),
    uint8: valueTypeDecorator("uint8"),
    uint16: valueTypeDecorator("uint16"),
    uint32: valueTypeDecorator("uint32"),
    uint64: valueTypeDecorator("uint64"),
    unknown: fieldDecorator("type", { kind: "unknown" }),
    vec2: valueTypeDecorator("vec2"),
    vec3: wrappableTypeDecorator("vec3"),
    vec2d: valueTypeDecorator("vec2d"),
    vec3d: valueTypeDecorator("vec3d"),
    vec4d: valueTypeDecorator("vec4d"),
    vec4: valueTypeDecorator("vec4"),

    // An enum names the vocabulary a field's values are drawn from, which
    // is part of its type - it belongs here beside int32 and string rather
    // than under a separate namespace.
    enum: values =>
    {
        const enumType = normalizeEnumDefinition(values).enumType ?? null;
        return memberFactDecorator(() => ({ enumType, flags: EDITFLAGS.ENUM }));
    }
};

/**
 * A field decorator that declares one fact of the member's pending input under its own name (`ui`, `struct`), or,
 * for `type`, the member's VarEntry values its declared type gives (`memberFacts`), worked out when the decorator is
 * applied, with the member's key. A type with a retired kind is refused here, where it is written.
 *
 * @param {string} namespace The fact's name.
 * @param {*} value The fact, or the declared type.
 * @returns {Function} The decorator.
 * @throws {TypeError} For a type with a retired kind.
 */
export function fieldDecorator(namespace, value)
{
    if (namespace !== "type") return memberFactDecorator(() => ({ [namespace]: value }));
    RejectRetiredTypeKinds(value);
    return memberFactDecorator(key => memberFacts(value, key));
}

/**
 * Refuses a retired kind anywhere in a type descriptor, so a stale spelling
 * fails where its class is declared rather than reading as an unknown kind.
 *
 * @param {*} type A type descriptor, or a collection's item or value type.
 * @throws {TypeError} When a retired kind is used.
 */
function RejectRetiredTypeKinds(type)
{
    if (type === null || type === undefined) return;

    const kind = typeof type === "string" ? type : type.kind;
    const replacement = RETIRED_TYPE_KINDS.get(kind);
    if (replacement) throw new TypeError(`type kind "${kind}" is retired; Carbon's name is "${replacement}".`);
    if (typeof type !== "object") return;
    if (Object.hasOwn(type, "owned")) throw new TypeError("Type ownership is retired; list the member in its class define bag under notOwned.");
    RejectRetiredTypeKinds(type.itemType);
}

/**
 * A field decorator that passes the facts `factsOf` gives for the decorated member's key to ClassInfo as that member's
 * (`ClassInfo.setMetaData`), with the member's role. In decorator syntax the context's `metadata` keys the pending
 * input; applied to `Constructor.prototype` and a key, the class does, and an accessor the class owns at the key is a
 * property.
 *
 * @param {(key: (string|symbol)) => object} factsOf The member's facts it declares, by its key.
 * @returns {Function} The decorator.
 */
function memberFactDecorator(factsOf)
{
    return function schemaFieldDecorator(targetOrValue, contextOrFieldName)
    {
        if (contextOrFieldName && typeof contextOrFieldName === "object")
        {
            const context = contextOrFieldName;
            // A getter, setter or accessor declares a live property; it is declared like a field.
            if (![ "field", "getter", "setter", "accessor" ].includes(context.kind)) throw new TypeError("Field decorators only support class fields and accessors.");
            const role = context.kind === "field" ? "member" : "property";
            ClassInfo.setMetaData(context.metadata, { members: { [context.name]: { role, ...joinFlags(context.metadata, context.name, factsOf(context.name)) } } });
            return undefined;
        }

        const Constructor = targetOrValue.constructor;
        if (!Constructor || !contextOrFieldName)
        {
            throw new TypeError("Field decorators require a class field target.");
        }

        const descriptor = Object.getOwnPropertyDescriptor(Constructor.prototype, contextOrFieldName);
        const role = descriptor && (descriptor.get || descriptor.set) ? "property" : "member";
        const metadata = ClassInfo.metadataOf(Constructor);
        ClassInfo.setMetaData(metadata, { members: { [contextOrFieldName]: { role, ...joinFlags(metadata, contextOrFieldName, factsOf(contextOrFieldName)) } } });
    };
}

/**
 * A member's facts with its `flags` joined to the bits its other decorators set: flags are bits, so each decorator adds
 * its own (ENUM, FLAGS) and clears none, where every other fact replaces (set-values).
 *
 * @param {object} metadata The class's own decorator metadata object.
 * @param {string|symbol} key The member's key.
 * @param {object} facts The decorator's facts.
 * @returns {object} The facts, `flags` joined.
 */
function joinFlags(metadata, key, facts)
{
    if (facts.flags === undefined) return facts;
    const input = ClassInfo.getMetaData(metadata);
    const member = input === null ? undefined : input.members[key];
    return { ...facts, flags: facts.flags | (member === undefined ? 0 : member.flags ?? 0) };
}

/** Declares object storage; ownership is separate class metadata. */
function objectTypeDecorator(kind, className)
{
    return fieldDecorator("type", { kind, ...objectTypeTarget(className) });
}

/**
 * One object type of `type.object`: `type.object.embed("X")`, and `type.object.embed.array("X", length)` for a
 * ported std::vector (or a fixed C array) of items held the same way, `length` of them when given, any number when
 * not. `type.object.embed.array("X")` is `std::vector<X>`, `type.object.ref.array("X")` a vector of counted
 * pointers, `type.object.weak.array("X")` a vector of raw pointers. The declaration is an array whose item is the
 * object type. The call comes last because a decorator may end in only one call.
 *
 * @param {string} kind The storage kind: `root`, `rootRef` or `rootWeak`.
 * @returns {Function} The type, with `array(className, length)`.
 */
function objectTypeNamespace(kind)
{
    const declare = className => objectTypeDecorator(kind, className);
    declare.array = (className, length) =>
    {
        if (length !== undefined && typeof length !== "number") throw new TypeError(`An object type's array takes a class and a count: write .array(className) or .array(className, length), not a count of ${typeof length}.`);
        const itemType = { kind, ...objectTypeTarget(className) };
        return fieldDecorator("type", length === undefined ? { kind: "array", itemType } : { kind: "array", itemType, length: requireCount(length) });
    };
    return declare;
}

/**
 * What an object type holds: one class, or a list of accepted classes. Consumers
 * that name one class read `className`, the first; a check reads `accepts`.
 *
 * @param {string|Function|Array<string|Function>} [className] The class or classes.
 * @returns {{className: *, accepts?: Array<string|Function>}} The type's fields.
 * @throws {TypeError} When a list is empty or holds something that is not a class.
 */
function objectTypeTarget(className)
{
    if (!Array.isArray(className)) return { className };
    if (!className.length) throw new TypeError("type.object accepts at least one class.");
    const accepts = [];
    for (const entry of className)
    {
        if (typeof entry !== "string" && typeof entry !== "function")
        {
            throw new TypeError(`type.object accepts a class or its name, not ${JSON.stringify(entry)}`);
        }
        if (!accepts.includes(entry)) accepts.push(entry);
    }
    return { className: accepts[0], accepts };
}

/**
 * `type.list`: declares the member, and in decorator syntax gives each new BlueList the field makes the class that
 * declares the field and its key (`BlueList.SetMember`), so the list finds its member row: the declaring class's define
 * holds that row, and a subclass whose define does not chain to it has none (EveChildExplosion's `objects`, declared by
 * EveChildContainer). A field decorator's initializer runs as the owner is made, with the owner as `this`; the
 * declaring class is the one in the owner's class chain whose decorator metadata is this field's, found once. A list
 * member that holds a plain array takes nothing: 172 `@type.list` members still hold one, and the skip goes once they
 * are BlueLists. A declaration applied to a class after the fact (`meta.decorateField`) has no initializer, so its
 * lists are not told.
 *
 * Ours: Carbon's list has its facts from its template, and takes its owner but ignores it (BlueListUtil.h:455-469).
 *
 * @param {*} itemType The item type.
 * @param {number} listOps The `LISTOPS` flags.
 * @returns {Function} The decorator.
 */
function listDecorator(itemType, listOps)
{
    const declare = fieldDecorator("type", { kind: "list", itemType, listOps });
    return function listFieldDecorator(targetOrValue, contextOrFieldName)
    {
        declare(targetOrValue, contextOrFieldName);
        if (typeof contextOrFieldName !== "object" || contextOrFieldName.kind !== "field") return undefined;

        const { name: key, metadata } = contextOrFieldName;
        let declaringClass = null;
        return function setListMember(list)
        {
            if (list.constructor === Array) return list;
            if (declaringClass === null)
            {
                declaringClass = this.constructor;
                while (!Object.hasOwn(declaringClass, DECORATOR_METADATA_KEY) || declaringClass[DECORATOR_METADATA_KEY] !== metadata)
                    declaringClass = Object.getPrototypeOf(declaringClass);
            }
            list.SetMember(declaringClass, key);
            return list;
        };
    };
}

/** Collection layouts are owned by the registered item class. */
function collectionDecorator(kind, itemType, options)
{
    if (options && Object.hasOwn(options, "structure"))
    {
        throw new TypeError("Inline structure layouts are removed; use meta.struct on the item class.");
    }
    return fieldDecorator("type", { kind, itemType });
}

/**
 * A value-type decorator that also offers `.array(length)`: a list of that value, `length` of them when given
 * (`@type.vec3.array(3)` is three vec3), any number when not. The list is declared as `type.array(kind)` was, with
 * its count, so the graph reads it as a values list and its row's `length` holds the count.
 *
 * @param {string} kind The value type.
 * @returns {Function} The decorator, with `array(length)`.
 */
function valueTypeDecorator(kind)
{
    const decorator = fieldDecorator("type", { kind });
    decorator.array = (length, context) =>
    {
        if (context !== undefined) throw new TypeError(`type.${kind}.array is used without a call: write type.${kind}.array() or type.${kind}.array(length).`);
        return fieldDecorator("type", length === undefined ? { kind: "array", itemType: kind } : { kind: "array", itemType: kind, length: requireCount(length) });
    };
    return decorator;
}

/**
 * A typed-array decorator, bare (`@type.float32Array`, any length) or counted (`@type.float32Array(6 * 16)`, one
 * flat array of that many elements; the row's `length` holds it).
 *
 * Decorator syntax gives the two forms one name, so the first argument tells them apart: a number is the count,
 * anything else is the decorated field.
 *
 * @param {string} arrayType The typed array's constructor name.
 * @returns {Function} The decorator.
 */
function typedArrayDecorator(arrayType)
{
    const declared = { kind: "typedArray", arrayType };
    const bare = fieldDecorator("type", declared);
    return function typedArrayFieldDecorator(targetOrCount, context)
    {
        if (typeof targetOrCount === "number" && context === undefined) return fieldDecorator("type", { ...declared, length: requireCount(targetOrCount) });
        return bare(targetOrCount, context);
    };
}

/**
 * A declared count: a positive integer.
 *
 * @param {number} length The count.
 * @returns {number} The count.
 * @throws {TypeError} When it is not a positive integer.
 */
function requireCount(length)
{
    if (!Number.isInteger(length) || length < 1) throw new TypeError(`A declared length is a positive integer, not ${length}.`);
    return length;
}

/**
 * A value-type decorator that also offers `.wrapped(className)`: the same value
 * held by a Carbon Blue math wrapper member (`PTriMatrix`, `PTriVector`,
 * `PTriQuaternion`, `PTriColor`). The value type is the JavaScript storage and the
 * class is Carbon's type: on the wire the member is an embedded object of that class,
 * which its static `readWrapped` and `writeWrapped` translate to and from the storage,
 * e.g. `@type.mat4.wrapped("TriMatrix")`.
 *
 * @param {string} kind The value type.
 * @returns {Function} The decorator, with `array(length)` and `wrapped(className)`.
 */
function wrappableTypeDecorator(kind)
{
    const decorator = valueTypeDecorator(kind);
    decorator.wrapped = className => fieldDecorator("type", { kind, wrapped: className });
    return decorator;
}

/** A struct list names its item class by its registered name, resolved at read time. */
function requireClassName(name)
{
    if (typeof name !== "string" || !name.trim()) throw new TypeError("type.structList requires a registered class name.");
    return name.trim();
}

/**
 * `type.path`: a factory that is also usable bare.
 *
 * Called with entries - `path("TriTextureRes")`, `path([ ... ])` or
 * `path()` - it returns the field decorator. Used bare, the runtime applies
 * it as the decorator itself, with (value, context) or (target, fieldName):
 * two arguments, where an entry list is one, so the two are told apart by
 * arity, not by guessing at a value's shape.
 *
 * @param {"path"|"wpath"} kind The narrow or wide path kind.
 * @returns {Function} The path decorator factory.
 */
function pathDecorator(kind)
{
    const any = fieldDecorator("type", { kind, accepts: [] });
    return (...args) => (args.length >= 2
        ? any(...args)
        : fieldDecorator("type", { kind, accepts: normalizePathAccepts(args[0]) }));
}

/**
 * Validate `type.path` entries when the class is defined, so a typo
 * fails loudly instead of quietly accepting nothing. Class names are checked
 * for shape here; whether each names a registered class is checked by test,
 * because classes register in import order.
 *
 * @param {string|string[]|undefined} accepts Entries as written.
 * @returns {string[]} A new list; empty means any file.
 */
function normalizePathAccepts(accepts)
{
    if (accepts === undefined) return [];
    const entries = Array.isArray(accepts) ? accepts : [ accepts ];
    const out = [];
    for (const entry of entries)
    {
        if (typeof entry !== "string"
            || !(entry === "object" || /^\.[a-z0-9]+$/.test(entry) || /^[A-Z][A-Za-z0-9_]*$/.test(entry)))
        {
            throw new TypeError(`type.path accepts a class name, "object" or a ".ext" file type, not ${JSON.stringify(entry)}.`);
        }
        if (!out.includes(entry)) out.push(entry);
    }
    return out;
}

/**
 * An enum's registered name: the string given, or the name the shared registry holds for the values object (or
 * its `Type`), else the object's own `name`.
 *
 * @param {string|object} values Enum name or values.
 * @returns {string|null} The name, or null.
 */
export function getEnumName(values)
{
    if (typeof values === "string") return values;
    return values && typeof values === "object"
        ? blueEnums.GetEnumName(values) || blueEnums.GetEnumName(values.Type) || values.name || null
        : null;
}

/**
 * The enum a declaration names: `{ enumType }` for a registered name, `{ values, enumType? }` for a values object.
 *
 * @param {string|object} values Enum name or values.
 * @returns {object} The enum declaration.
 */
export function normalizeEnumDefinition(values)
{
    if (typeof values === "string")
    {
        return { enumType: values };
    }

    const type = values.Type || (isPlainObject(values) ? values : null);
    if (type && typeof type === "object")
    {
        const result = {
            values: type
        };
        const enumType = getEnumName(values);
        if (enumType) result.enumType = enumType;
        return result;
    }

    return { values };
}

/**
 * Whether a value is a plain object: one whose prototype is an
 * `Object.prototype`. Any realm's counts. An editor in one window hands values
 * to a runtime in another (Graphene's renderer iframe), and a literal built
 * there is still data, not a live object.
 *
 * @param {*} value The value to test.
 * @returns {boolean}
 */
export function isPlainObject(value)
{
    if (!value || typeof value !== "object") return false;
    const prototype = Object.getPrototypeOf(value);
    // A null-prototype data dictionary (a reader's payload) is a plain bag.
    if (prototype === Object.prototype || prototype === null) return true;
    // Another realm's Object.prototype is the root of its chain and is itself
    // an ordinary object; a class instance's prototype is never the root.
    return prototype !== null
        && Object.getPrototypeOf(prototype) === null
        && Object.prototype.toString.call(value) === "[object Object]";
}

// ---------------------------------------------------------------------------------------------------------------
// What a declared type is as a row's values: each type decorator works them out when it is applied (memberFacts).
// ---------------------------------------------------------------------------------------------------------------

/** The VARTYPEs that hold an object. A trait with one is an object member, which `declaredMemberType` works out itself. */
const OBJECT_STORAGE = new Set([ VARTYPE.IROOT, VARTYPE.IROOTPTR, VARTYPE.IROOTWEAKREF ]);

/**
 * A declared container's interface, the member's IID in Carbon (BlueTypeTraits.h:376-389), which Carbon's reader
 * casts the member to (IRootReader.cpp:161-188). A std::vector or std::set member has no Blue interface.
 */
const CONTAINER_IIDS = Object.freeze({ list: "IList" });

/** The graph type of a std::vector's item row, by the edge that holds its objects. */
const VECTOR_ITEM_TYPES = Object.freeze({ embed: "root", ref: "rootRef", weak: "rootWeak" });

/** Object storage edges; a row's notOwned flag is independent of these Carbon type facts. */
const KIND_EDGES = Object.freeze({ rootRef: "ref", rootWeak: "weak", root: "embed", rawStruct: "embed", list: "ref", array: "ref", structList: "embed" });

/** The object types an array's item may be: `type.object.embed`, `ref` and `weak`. */
const OBJECT_ITEMS = new Set([ "root", "rootRef", "rootWeak" ]);

/**
 * Whether the type table names a type.
 *
 * @param {*} name A type name.
 * @returns {boolean} Whether it does.
 */
function isTypeName(name)
{
  return Object.hasOwn(GRAPH_TRAITS, name);
}

/**
 * The class a declared object type holds: a reference's or embed's class, a container's item class.
 *
 * @param {object} type The declared type.
 * @returns {string|Function|null} The class or its registered name, or null.
 */
function heldClass(type)
{
  const item = type.kind === "list" || type.kind === "array" ? type.itemType : undefined;
  if (item === undefined) return type.className ?? null;
  // A type name is no class: `type.array("rootRef")` holds any object, `type.array("uint32")` none.
  if (typeof item === "string") return isTypeName(item) ? null : item;
  if (typeof item === "function") return item;
  return item === null ? null : item.className ?? null;
}

/**
 * What a list of plain values holds on the graph: a type name, or a nested list of one.
 *
 * @param {string|object|undefined} item The declared item.
 * @returns {string|object|undefined} The graph's item, or undefined when it is not plain.
 */
function plainItem(item)
{
  if (typeof item === "string") return isTypeName(item) && !KIND_EDGES[item] ? item : undefined;
  if (item === null || item === undefined || (item.kind !== "list" && item.kind !== "array")) return undefined;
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
  const { itemType } = type;
  const item = itemType !== null && typeof itemType === "object" ? itemType.kind : itemType;
  return typeof item === "string" && isTypeName(item) && !KIND_EDGES[item] ? item : null;
}

/**
 * How a member holds its objects on the graph, or undefined for a value. A private field cannot be walked, and an
 * array of plain values is not an object list. An array whose item is an object type (`type.object.embed.array("X")`,
 * or `type.array("rootRef")` by its name) holds each item as that type does; an array of raw structs holds them
 * by value, as Carbon's `std::vector` of a struct does.
 *
 * @param {object} type The declared type.
 * @param {string|symbol|undefined} key The member's key.
 * @returns {string|undefined} The edge: embed, ref or weak.
 */
function edgeKindOf(type, key)
{
  if (typeof key === "string" && key.startsWith("#")) return undefined;
  const kind = type.kind;
  const declared = kind === "array" ? type.itemType : null;
  const item = typeof declared === "string" && OBJECT_ITEMS.has(declared) ? { kind: declared } : declared;
  if (typeof item === "object" && item !== null && (OBJECT_ITEMS.has(item.kind) || item.kind === "rawStruct")) return KIND_EDGES[item.kind];
  const held = heldClass(type);
  if (kind === "array" && (!held || held === "unknown" || isTypeName(held))) return undefined;
  return KIND_EDGES[kind];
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
  const item = valuesItem(type);
  // A ported std::vector is the graph's `array`, of values or objects; its item row says which.
  if (item !== null) return { type: kind === "array" ? "array" : "values", item, collection: kind, length: type.length, edge: null };

  const edge = edgeKindOf(type, key);
  // A typed array is named for its constructor (`Float32Array` is `float32Array`); one declared without it has none.
  const name = kind === "typedArray" ? (typeof type.arrayType === "string" ? type.arrayType.charAt(0).toLowerCase() + type.arrayType.slice(1) : undefined) : kind;
  return {
    type: isTypeName(name) && (edge || (name !== "list" && name !== "array")) ? name : undefined,
    // A std::vector's objects are each held as an object member of its edge is; a raw struct item stays a raw struct, so
    // the item row says it is opaque (Tr2LightManager's records).
    item: kind === "array" && edge
      ? { type: type.itemType !== null && typeof type.itemType === "object" && type.itemType.kind === "rawStruct" ? "rawStruct" : VECTOR_ITEM_TYPES[edge],
        edge: { kind: edge, type: declaredTypes(type) } }
      : undefined,
    length: type.length,
    options: kind === "path" || kind === "wpath" ? { accepts: type.accepts ?? [] } : undefined,
    edge: edge ? {
      kind: edge,
      collection: kind === "structList" ? "list" : kind === "list" || kind === "array" ? kind : null,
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
  return typeof kind === "string" && isTypeName(kind) && !OBJECT_STORAGE.has(GRAPH_TRAITS[kind].storage);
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
function setGraphType(entry, graph)
{
  const trait = GRAPH_TRAITS[graph.type ?? "invalid"];
  // A value Carbon persists through a Blue math wrapper (an IROOT row whose type stores a value) is held as that value:
  // it converts and copies as the value's type, and compares as Carbon's embedded object.
  entry.variable = entry.type === VARTYPE.IROOT && trait.storage !== VARTYPE.IROOT
    ? BlueVariable.getWrappedVariable(trait.storage)
    : BlueVariable.getBlueVariableFromVarType(entry.type);
  entry.direct = trait.direct === true;
  entry.length = graph.length ?? trait.length ?? 0;
  entry.bits = trait.bits ?? 0;
  entry.ctor = trait.ctor ?? null;
  entry.check = trait.check ?? null;
  entry.item = graph.item === undefined ? null : createItem(entry.name, graph.item);
  entry.options = graph.options ?? null;
  entry.edgeKind = graph.edge === null ? null : graph.edge.kind;
  entry.edgeType = graph.edge === null ? NO_TYPES : graph.edge.type;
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
function createItem(name, item)
{
  const spec = typeof item === "string" ? { type: item } : item;
  const trait = GRAPH_TRAITS[spec.type];
  const entry = new VarEntry();
  entry.origin = ClassInfo.Origin.CJS;
  entry.name = name;
  entry.key = name;
  entry.type = trait.storage;
  entry.signed = trait.signed === true;
  entry.iid = trait.iid ?? null;
  entry.editFlags = EDITFLAGS.READWRITE | EDITFLAGS.PERSIST;
  setGraphType(entry, {
    type: spec.type, item: spec.item, collection: spec.collection,
    edge: spec.edge === undefined ? null : { kind: spec.edge.kind, collection: null, type: spec.edge.type }
  });
  return entry;
}

/** The edgeType of a member that holds no object. */
const NO_TYPES = [];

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
function declaredTypes(type)
{
  const item = type.itemType !== null && typeof type.itemType === "object" ? type.itemType : null;
  // By its own name only: a class its define has not named yet (itself, or one defined later) stays its constructor,
  // which the build names (ClassInfo._nameRowClasses).
  const accepts = type.accepts ?? (item === null ? undefined : item.accepts) ?? [ heldClass(type) ];
  const names = accepts.map(name => typeof name === "function" ? getOwnClassName(name) ?? name : name);
  return names.every(name => name && name !== "unknown") ? names : [];
}

/**
 * A declared type as a row holds it: Carbon's member type (VARTYPE, sign, element count, and for an IROOT member
 * what it holds) and the graph's (`graph`, its definition's type facts). The one translation of a declared type. A
 * type with no VARTYPE gives INVALID, so reading it gives Carbon's "Invalid attribute type".
 *
 * `collection` is how JavaScript stores a container member ("list", "array"), and `edgeType` the
 * classes an object member may hold, both as the graph holds them; `iid` is the interface Carbon's member has, or
 * the wrapper class of a wrapped member, which `wrappedClass` names too.
 *
 * Carbon: VarTypeForVariable and GetBlueIID of the C++ member type (blueexposure/include/BlueTypeTraits.h:64-74,
 *   376-411), which MAP_ATTRIBUTE passes to MAP_MEMBER (BlueExposureMacros.h:153).
 *
 * @adapted the type is the field's `type.*` declaration, not a C++ type.
 * @param {object|string|Function|undefined} declared The member's declared type.
 * @param {string|symbol} [key] The member's key: a private field holds no graph edge.
 * @returns {{type: number, signed: boolean, length: number, collection: (string|null), edgeType: string[], iid: (string|null), structClass: (string|Function|null), wrappedClass: (string|null), graph: object}} The member type.
 */
function declaredMemberType(declared, key = undefined)
{
  let type = declared;
  if (typeof type === "function") type = { kind: "rootRef", className: type };
  if (typeof type === "string") type = { kind: type };
  const graph = graphMemberOf(type ?? {}, key);
  const result = {
    type: VARTYPE.INVALID, signed: false, length: 0,
    collection: graph.edge !== null ? graph.edge.collection : graph.collection ?? null,
    edgeType: graph.edge !== null ? graph.edge.type : [],
    iid: null, structClass: null, wrappedClass: null, graph
  };
  if (!type) return result;

  // type.binary is Carbon's BINARYBLOCK, whatever value the member holds.
  if (type.binary === true)
  {
    result.type = VARTYPE.BINARYBLOCK;
    return result;
  }
  // type.mat4.wrapped("TriMatrix") etc.: Carbon's member is an embedded object of the wrapper class, whose statics
  // translate it to and from the declared value.
  if (type.wrapped)
  {
    result.type = VARTYPE.IROOT;
    // Carbon's member is a P-class of the wrapper, whose IID is the wrapper's (GetBlueIID, BlueTypeTraits.h:391-411).
    result.iid = type.wrapped;
    result.wrappedClass = type.wrapped;
    // The count of the value the member holds, which the graph writes too.
    result.length = isTypeName(type.kind) ? GRAPH_TRAITS[type.kind].length ?? 0 : 0;
    return result;
  }

  // A value type: its trait gives the VARTYPE, sign and element count; so does a ported std::vector, whose trait is
  // `array` (STD_VECTOR) whatever it holds. Object members are worked out below.
  // A typed array's trait is named for its constructor (`Float32Array` is `float32Array`), as the graph names it.
  const kind = type.kind === "typedArray" ? (typeof type.arrayType === "string" ? type.arrayType.charAt(0).toLowerCase() + type.arrayType.slice(1) : undefined) : type.kind;
  const trait = isTypeName(kind) ? GRAPH_TRAITS[kind] : undefined;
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
    let itemType = type.itemType;
    // A container of values (`type.vec4.list()`) has a VARTYPE of ours, its graph type's: Carbon exposes no
    // container of values. A set of values has none.
    if (isValueItem(itemType))
    {
      if (graph.type === "values") result.type = GRAPH_TRAITS[graph.type].storage;
      result.length = type.length ?? 0;
      return result;
    }
    // A string item names a class, except `unknown`, which has no VARTYPE.
    if (typeof itemType === "function" || (typeof itemType === "string" && itemType !== "unknown")) itemType = { kind: "rootRef" };
    if (itemType && OBJECT_ITEMS.has(itemType.kind))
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
 * class a reference member holds, by its own registered name, else null. A class its define has not named yet stays
 * its constructor, which the build names (ClassInfo._nameRowClasses).
 *
 * Carbon: GetBlueIID of the member type (blueexposure/include/BlueTypeTraits.h:376-411).
 *
 * @adapted read from the declared type.
 * @param {object|string|Function|undefined} type The member's declared type.
 * @param {{iid: (string|null)}} declared The member type `declaredMemberType` gave.
 * @returns {string|Function|null} The IID name, or the class not named yet.
 */
function rowIid(type, declared)
{
  const reference = type && (type.kind === "rootRef" || type.kind === "rootWeak") ? type.className : null;
  return declared.iid ?? (typeof reference === "function" ? getOwnClassName(reference) ?? reference : reference || null);
}


/**
 * A member's VarEntry values from its declared type, worked out when its decorator is applied: Carbon's member type
 * (VARTYPE, sign, IID, what an IROOT holds) and the graph's (the value conversion, count, width, typed-array class,
 * check, item row, options, edge and collection), with FLAGS in `flags` for `type.flags` and a list's `listOps`. The
 * key matters only for a
 * private field, which holds no graph edge, and names an item row.
 *
 * Carbon reads all of these from the C++ member type (BlueTypeTraits.h:64-74, 376-411).
 *
 * @param {object|string|Function|undefined} declared The declared type.
 * @param {string|symbol} key The member's key.
 * @returns {object} The values, by VarEntry field.
 */
export function memberFacts(declared, key)
{
    // A member may declare no type: an accessor the class gives only `meta.ui`.
    let type = declared ?? {};
    if (typeof type === "function") type = { kind: "rootRef", className: type };
    if (typeof type === "string") type = { kind: type };
    const member = declaredMemberType(type, key);
    const facts = { type: member.type, signed: member.signed, keepsNulls: type.kind === "array", structClass: member.structClass,
        wrappedClass: member.wrappedClass, iid: rowIid(type, member), name: key };
    setGraphType(facts, member.graph);
    delete facts.name;
    if (type.flags === true) facts.flags = EDITFLAGS.FLAGS;
    if (type.kind === "list") facts.listOps = type.listOps;
    return facts;
}
