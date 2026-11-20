import { blueEnums } from "../enums/CjsBlueEnumRegistry.js";
import { requireWrapperHolds } from "./blueMathWrappers.js";

// The type vocabulary (graph plan step 5d): how a member is stored. Each decorator only records what it declares
// into the transient decorator metadata (`context.metadata`), in the stage-3 field list the schema reads when the
// class is defined. It writes no record of its own.

/**
 * Where a decorator keeps the namespace and value it installs (describeDecorator), so the same decorator can be
 * read as data in a definition table.
 */
export const DECORATOR_METADATA = Symbol("carbonenginejs.schema.decoratorMetadata");

/** The list of field declarations a class's decorators recorded into its decorator metadata. */
export const STAGE3_FIELD_METADATA = Symbol("carbonenginejs.schema.stage3Fields");

/**
 * Field declarations recorded by a decorator applied outside decorator syntax (`decorator(Class.prototype, key)`,
 * as `CjsSchema.decorateField` does), per class, until the schema takes them (takePendingFieldMetadata).
 */
const PENDING_FIELD_METADATA = new WeakMap();

/**
 * Field type descriptors. The object-shaped kinds differ in how a
 * value is populated:
 * - `object.ref(className)` is Carbon's IROOTPTR, a registered class held by
 *   reference; `object.weak(className)` is IROOTWEAKREF;
 * - `object.ref.weak(className)` is also IROOTPTR, and stores, reads, writes,
 *   copies and serialises exactly as `object.ref`. It only records that this
 *   member keeps its target alive without owning it (`owned: false`, the graph's
 *   `refWeak` edge), so Destruct stops there. `object.weak` is a different thing, Carbon's real
 *   weak reference;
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
 * The shared type vocabulary (ruling 2026-10-15): how a member is stored.
 * It claims nothing about Carbon; `type.enum` and `type.flags` are type
 * definitions only.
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
    flags: values => combinedFieldDecorator({ type: { kind: "uint32", flags: true }, enum: normalizeEnumDefinition(values) }),
    /**
     * Carbon's BINARYBLOCK (`MAP_ATTRIBUTE_AS_CUSTOM_BINARY_BLOCK`,
     * BlueExposureMacros.h:157-161): how the member is stored. Readers move
     * the block's bytes only; the class decodes them through its
     * ICustomPersist methods. It implies nothing else: the member also
     * declares the value it holds (`uint32Array`, ...) and
     * `be.mapAttribute(be.PERSISTONLY)`, and `define` refuses it without either, or
     * on a class that does not map ICustomPersist.
     */
    binary: fieldDecorator("type", { binary: true }),
    expression: fieldDecorator("type", { kind: "expression", js: "string" }),
    float32: valueTypeDecorator("float32"),
    float64: valueTypeDecorator("float64"),
    int8: valueTypeDecorator("int8"),
    int16: valueTypeDecorator("int16"),
    int32: valueTypeDecorator("int32"),
    int64: valueTypeDecorator("int64"),
    /**
     * Declares list item types; native struct layout belongs to the item class.
     */
    list: (itemType, options) => collectionDecorator("list", itemType, options),
    mat3: valueTypeDecorator("mat3"),
    mat4: wrappableTypeDecorator("mat4"),
    map: valueType => fieldDecorator("type", { kind: "map", valueType }),
    /**
     * Carbon's IROOTPTR: a pointer to an object of the class; the same kind
     * as `object.ref`.
     */
    rootRef: className => objectTypeDecorator("rootRef", className),
    /** Declares a live resource edge that values, persistence and copying must omit. */
    resource: className => fieldDecorator("type", { kind: "rootRef", className, runtimeOnly: true }),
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
     * Bare `@type.path` (or `path: type.path` in a define table)
     * still means any file: see `pathDecorator`.
     */
    path: pathDecorator("path"),
    /**
     * A path held in a wide string (`std::wstring`): `path`'s meaning and
     * entries, stored as Carbon's STDWSTRING, so readers use the wide
     * string table.
     */
    wpath: pathDecorator("wpath"),
    /**
     * Carbon's PYOBJECTPTR (`BlueTypeTraits.h:76`): a script object (`PyObject*`), such as BlueOS's
     * frame clock (`BlueOS.h:56`). It describes the member only; no reader,
     * writer or values handler reads one.
     */
    pyObject: fieldDecorator("type", { kind: "pyObject" }),
    quat: wrappableTypeDecorator("quat"),
    rawStruct: className => fieldDecorator("type", { kind: "rawStruct", className }),
    /**
     * Carbon's SCRIPTCALLBACK: a `BlueScriptCallback`
     * (`BLUE_DEFINE_TYPE_TRAIT( BlueScriptCallback, Be::SCRIPTCALLBACK )`,
     * BlueTypeTraits.h:92). It describes the member only; no reader,
     * writer or values handler reads one.
     */
    scriptCallback: fieldDecorator("type", { kind: "scriptCallback" }),
    set: itemType => fieldDecorator("type", { kind: "set", itemType }),
    string: valueTypeDecorator("string"),
    wstring: valueTypeDecorator("wstring"),
    /** Target ownership spellings retain the existing reader/storage class information. */
    object: {
        embed: objectTypeNamespace("root"),
        ref: Object.assign(objectTypeNamespace("rootRef"), { weak: objectTypeNamespace("rootRef", { owned: false }) }),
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
    enum: values => fieldDecorator("enum", normalizeEnumDefinition(values))
};

/**
 * Records one field declaration into the transient decorator metadata: the stage-3 field list the schema replays
 * when the class is defined.
 *
 * @param {{name: (string|symbol), kind: string, metadata: object}} context The decorator context.
 * @param {string} namespace The namespace the declaration installs into.
 * @param {*} value The value it installs.
 */
export function recordStage3FieldMetadata(context, namespace, value)
{
    const metadata = context?.metadata;
    if (!metadata || typeof metadata !== "object") return;

    let fields;
    if (Object.prototype.hasOwnProperty.call(metadata, STAGE3_FIELD_METADATA))
    {
        fields = metadata[STAGE3_FIELD_METADATA];
    }
    else
    {
        fields = [];
        Object.defineProperty(metadata, STAGE3_FIELD_METADATA, {
            configurable: false,
            enumerable: false,
            value: fields,
            writable: false
        });
    }

    fields.push({
        name: context.name,
        kind: context.kind,
        namespace,
        value
    });
}

/**
 * Takes the field declarations type decorators recorded for a class outside decorator syntax, and forgets them: the
 * schema replays them straight away, so each lands where the decorator was applied.
 *
 * @param {Function} Constructor The decorated class.
 * @returns {object|null} The transient decorator metadata, or null when nothing is pending.
 */
export function takePendingFieldMetadata(Constructor)
{
    const metadata = PENDING_FIELD_METADATA.get(Constructor) ?? null;
    if (metadata) PENDING_FIELD_METADATA.delete(Constructor);
    return metadata;
}

/**
 * The decorator context for a type decorator applied outside decorator syntax, to `Constructor.prototype` and a
 * key: its transient metadata is the class's pending list. An accessor the class owns at the key declares a
 * property, as the schema decides for a key decorated this way.
 *
 * @param {Function} Constructor The decorated class.
 * @param {string|symbol} key The decorated key.
 * @returns {{name: (string|symbol), kind: string, metadata: object}} The context.
 */
function pendingFieldContext(Constructor, key)
{
    let metadata = PENDING_FIELD_METADATA.get(Constructor);
    if (!metadata) PENDING_FIELD_METADATA.set(Constructor, metadata = {});
    const descriptor = Object.getOwnPropertyDescriptor(Constructor.prototype, key);
    const kind = descriptor && (descriptor.get || descriptor.set) ? (descriptor.get ? "getter" : "setter") : "field";
    return { name: key, kind, metadata };
}

/**
 * A field decorator that records `namespace` and `value` for the decorated field or accessor.
 *
 * @param {string} namespace The namespace it installs into.
 * @param {*} value The value it installs.
 * @returns {Function} The decorator.
 */
export function fieldDecorator(namespace, value)
{
    return describeDecorator(function schemaFieldDecorator(targetOrValue, contextOrFieldName)
    {
        if (contextOrFieldName && typeof contextOrFieldName === "object")
        {
            const context = contextOrFieldName;
            // A getter, setter or accessor declares a live property; it is recorded like a field.
            if (![ "field", "getter", "setter", "accessor" ].includes(context.kind)) throw new TypeError("CjsSchema decorators only support class fields and accessors.");
            recordStage3FieldMetadata(context, namespace, value);
            return undefined;
        }

        const Constructor = targetOrValue?.constructor;
        if (!Constructor || !contextOrFieldName)
        {
            throw new TypeError("CjsSchema field decorators require a class field target.");
        }

        recordStage3FieldMetadata(pendingFieldContext(Constructor, contextOrFieldName), namespace, value);
    }, namespace, value);
}

/**
 * Several namespaces recorded as one decorator, in order (`type.flags`: its type and its enum).
 *
 * @param {object} definition Namespace to value.
 * @returns {Function} The decorator, readable as data through its parts.
 */
function combinedFieldDecorator(definition)
{
    const parts = Object.entries(definition).map(([namespace, value]) => ({ namespace, value }));
    const decorators = parts.map(({ namespace, value }) => fieldDecorator(namespace, value));
    const combined = (target, context) =>
    {
        for (const decorator of decorators) decorator(target, context);
    };
    Object.defineProperty(combined, DECORATOR_METADATA, { value: { parts } });
    return combined;
}

/** Both ownership vocabularies describe the same storage kind; no lifecycle policy is inferred. */
function objectTypeDecorator(kind, className, extra = undefined)
{
    return fieldDecorator("type", { kind, ...objectTypeTarget(className), ...extra });
}

/**
 * One object type of `type.object`: `type.object.embed("X")`, and `type.object.embed.array("X", length)` for a
 * ported std::vector (or a fixed C array) of items held the same way, `length` of them when given, any number when
 * not. `type.object.embed.array("X")` is `std::vector<X>`, `type.object.ref.array("X")` a vector of counted
 * pointers, `type.object.weak.array("X")` a vector of raw pointers. The declaration is an array whose item is the
 * object type. The call comes last because a decorator may end in only one call.
 *
 * @param {string} kind The storage kind: `root`, `rootRef` or `rootWeak`.
 * @param {object} [extra] More of the type, such as `owned: false`.
 * @returns {Function} The type, with `array(className, length)`.
 */
function objectTypeNamespace(kind, extra = undefined)
{
    const declare = className => objectTypeDecorator(kind, className, extra);
    declare.array = (className, length) =>
    {
        if (length !== undefined && typeof length !== "number") throw new TypeError(`An object type's array takes a class and a count: write .array(className) or .array(className, length), not a count of ${typeof length}.`);
        const itemType = { kind, ...objectTypeTarget(className), ...extra };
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

/** Collection layouts are owned by the registered item class. */
function collectionDecorator(kind, itemType, options)
{
    if (options && Object.hasOwn(options, "structure"))
    {
        throw new TypeError("Inline structure layouts are removed; use meta.struct on the item class.");
    }
    return fieldDecorator("type", { kind, itemType });
}

// Every decorator carries the namespace and value it would install. That is
// what lets one vocabulary serve both forms: `type.uint32` applied as a
// decorator, and `type.uint32` written as data in a CjsSchema.define() member.
// Without it the object form would need its own spelling of every namespace
// value, and two spellings of `impl.adapted` will eventually disagree.
/**
 * A value-type decorator that also offers `.array(length)`: a list of that value, `length` of them when given
 * (`@type.vec3.array(3)` is three vec3), any number when not. The list is declared as `type.array(kind)` was, with
 * its count, so the graph reads it as a values list and its row's `length` holds the count. `.nullable` is the
 * same value that may also hold null; its row carries GraphMemberFlags.NULLABLE. Graph plan 2.2 lets only object
 * members hold null otherwise; `set` and `from` do not refuse it yet.
 *
 * @param {string} kind The value type.
 * @returns {Function} The decorator, with `array(length)` and `nullable`.
 */
function valueTypeDecorator(kind)
{
    const decorator = fieldDecorator("type", { kind });
    decorator.nullable = fieldDecorator("type", { kind, nullable: true });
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
    return describeDecorator(function typedArrayFieldDecorator(targetOrCount, context)
    {
        if (typeof targetOrCount === "number" && context === undefined) return fieldDecorator("type", { ...declared, length: requireCount(targetOrCount) });
        return bare(targetOrCount, context);
    }, "type", declared);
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
 * `PTriQuaternion`, `PTriColor`). On the wire that member is an embedded
 * TriMatrix/TriVector/TriQuaternion/TriColor object; readers decode its elements
 * into the plain value, e.g. `@type.mat4.wrapped("TriMatrix")`.
 *
 * @param {string} kind The value type.
 * @returns {Function} The decorator, with `array(length)` and `wrapped(className)`, which throws when the class is
 *   not a Blue math wrapper or does not hold this value type.
 */
function wrappableTypeDecorator(kind)
{
    const decorator = valueTypeDecorator(kind);
    decorator.wrapped = className =>
    {
        requireWrapperHolds(className, kind);
        return fieldDecorator("type", { kind, wrapped: className });
    };
    return decorator;
}

/**
 * Stamps a decorator function with the namespace and value it installs, so the
 * same decorator can be read as data (getDecoratorMetadata).
 *
 * @param {Function} decorator The decorator function.
 * @param {string} namespace The namespace it installs into.
 * @param {*} value The value it installs.
 * @returns {Function} The same decorator.
 */
export function describeDecorator(decorator, namespace, value)
{
    Object.defineProperty(decorator, DECORATOR_METADATA, {
        value: { namespace, value }
    });
    return decorator;
}

/**
 * The namespace/value a decorator installs, or null when it is not one.
 *
 * @param {*} candidate Possible decorator.
 * @returns {{namespace:string, value:*}|null} Installed metadata.
 */
export function getDecoratorMetadata(candidate)
{
    return typeof candidate === "function" ? candidate[DECORATOR_METADATA] || null : null;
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
 * arity, not by guessing at a value's shape. A define table reads the same
 * "any file" metadata from the function.
 *
 * @param {"path"|"wpath"} kind The narrow or wide path kind.
 * @returns {Function} The path decorator factory.
 */
function pathDecorator(kind)
{
    const any = fieldDecorator("type", { kind, accepts: [] });
    const path = (...args) => (args.length >= 2
        ? any(...args)
        : fieldDecorator("type", { kind, accepts: normalizePathAccepts(args[0]) }));
    return describeDecorator(path, "type", { kind, accepts: [] });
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
 * its `Type`), else the object's own `Source.name` or `name`.
 *
 * @param {string|object} values Enum name or values.
 * @returns {string|null} The name, or null.
 */
export function getEnumName(values)
{
    if (typeof values === "string") return values;
    return values && typeof values === "object"
        ? blueEnums.GetEnumName(values) || blueEnums.GetEnumName(values.Type) || values.Source?.name || values.name || null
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

    const type = values?.Type || (isPlainObject(values) ? values : null);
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
