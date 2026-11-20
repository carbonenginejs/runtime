import { EDITFLAGS } from "../consts/blue.js";
import { TriSettingNames } from "../consts/trinity.js";
import { blueEnums } from "../enums/CjsBlueEnumRegistry.js";
import { CjsUnusedMethodError } from "../utils/errors/CjsUnusedMethodError.js";
import { decorateAbstractMethod, installAbstractMethod } from "./abstract.js";
import { ClassInfo } from "./ClassInfo.js";
import { requireRegisteredClassName } from "./className.js";
import { DECORATOR_METADATA, describeDecorator, fieldDecorator, getDecoratorMetadata, isPlainObject } from "./type.js";

// The meta vocabulary (graph plan step 5d C12a): our general decorators, `define` and the exposure bag's row
// constants. A field decorator records into the transient decorator metadata (`context.metadata`), as `type` does;
// a method decorator does the same in decorator syntax.
//
// A bridge, until graph plan step 10 moves _defineType, _record and cast onto ClassInfo: the define's body needs
// compose/interface.js and the graph, which this layer may not import, so it stays in blue/schema/CjsSchema.js and is
// reached through installMetaBridge. What a decorator applies outside decorator syntax (a method, a class marker) goes
// the same way, into the declarations the define compiles (compileRecord.js). The bag's application and the rest of
// today's `meta` (the map rows, chooser, interface, inherit, keyIndex) are still the schema's; it adds them to this
// object.

/**
 * The schema's writers, as the schema installs them.
 *
 * @typedef {object} MetaBridge
 * @property {Function} method Records a method declaration outside decorator syntax.
 * @property {Function} classState Records a class marker outside decorator syntax.
 * @property {Function} abstractClass Records the abstract class marker.
 * @property {Function} structureSize Records a struct layout's size.
 * @property {Function} pendingFields Lands a class's pending field decorator metadata in its declarations
 *   (`decorateField`).
 * @property {Function} define The define's body.
 */

/**
 * The schema's side of the meta vocabulary, installed when it loads: `method`, `classState`, `abstractClass`,
 * `structureSize`, `pendingFields` and `define`. The bridge, until graph plan step 10.
 *
 * @type {MetaBridge|null}
 */
let bridge = null;

/**
 * Connects the schema's writers and its define to the vocabulary. The schema calls it once, at load, before it defines any class.
 *
 * @param {MetaBridge} schemaBridge The schema's writers.
 * @returns {void}
 */
export function installMetaBridge(schemaBridge)
{
    bridge = schemaBridge;
}

/** The list of method declarations a class's decorators recorded into its decorator metadata. */
export const STAGE3_METHOD_METADATA = Symbol("carbonenginejs.schema.stage3Methods");

/**
 * Be::BlueStructureDataType storage used by native BlueStructureDefinition: each data type's value type, width and
 * alignment in bytes.
 */
export const STRUCT_TYPES = {
    UINT32_1: [ "uint32", 4, 4 ],
    FLOAT32_1: [ "float32", 4, 4 ],
    FLOAT32_3: [ "vec3", 12, 4 ],
    FLOAT32_4: [ "vec4", 16, 4 ],
    INT32_1: [ "int32", 4, 4 ],
    SHAREDSTRING_1: [ "string", 8, 8 ],
    USHORT_1: [ "uint16", 2, 2 ],
    UBYTE_1: [ "uint8", 1, 1 ],
    BOOL8_1: [ "boolean", 1, 1 ],
    SHORT_1: [ "int16", 2, 2 ],
    BYTE_1: [ "int8", 1, 1 ]
};

/**
 * Merges a namespace a declaration already holds with a new value: two plain objects merge key by key, and anything
 * else replaces. Carbon exposes one function under several names (several MAP_METHOD* lines): the first stays the
 * exposure and the others are kept as its aliases.
 *
 * @param {*} existing The namespace's value so far.
 * @param {*} value The new value.
 * @returns {*} The merged value.
 */
export function mergeNamespace(existing, value)
{
    if (isPlainObject(existing) && isPlainObject(value))
    {
        if (typeof existing.macro === "string" && typeof value.macro === "string"
            && existing.macro.startsWith("MAP_METHOD") && value.macro.startsWith("MAP_METHOD"))
        {
            if (existing.macro === value.macro && existing.name === value.name) return existing;
            return { ...existing, aliases: [ ...(existing.aliases ?? []), value ] };
        }
        return { ...existing, ...value };
    }
    return value;
}

/**
 * Merges a declaration over the one it inherits. A row is a complete declaration and replaces what it inherits,
 * except a row naming an inherited member (`mapsInherited`), which keeps the inherited type and state and replaces
 * only what the row defines. A new declared type replaces the inherited one, keeping Carbon's `binary` and, for the
 * same value type, `flags`.
 *
 * @param {object} target The inherited declaration, a copy: it is written.
 * @param {object} source The declaration over it.
 * @returns {object} The target.
 */
export function mergeMemberMetadata(target, source)
{
    if (source.exposure && !source.mapsInherited) for (const key of Object.keys(target)) if (key !== "name") delete target[key];
    for (const [ namespace, value ] of Object.entries(source))
    {
        if (namespace === "name") continue;
        const inherited = target[namespace];
        target[namespace] = source.mapsInherited && value !== null && typeof value === "object" && !Array.isArray(value)
            ? { ...value } : mergeNamespace(target[namespace], value);
        if (namespace === "type" && value?.kind)
        {
            target[namespace] = { ...value };
            if (inherited?.binary === true && !Object.hasOwn(value, "binary")) target[namespace].binary = true;
            if (inherited?.flags === true && inherited.kind === value.kind && !Object.hasOwn(value, "flags")) target[namespace].flags = true;
        }
    }
    return target;
}

/**
 * Whether an exposure record is one of Carbon's attribute or property rows. Our own `meta.mapAttribute` flags merge
 * into the Carbon row instead.
 *
 * @param {object|undefined} exposure The exposure record.
 * @returns {boolean} Whether it is.
 */
export function isRowExposure(exposure)
{
    return Boolean(exposure) && typeof exposure.macro === "string" && /^MAP_(ATTRIBUTE|PROPERTY)/.test(exposure.macro);
}

// ---------------------------------------------------------------------------------------------------------------
// The exposure bag's vocabulary (decorator-upgrade.md § 000a).
// ---------------------------------------------------------------------------------------------------------------

/**
 * Carbon's EDITFLAGS; masks are included for native table comparisons.
 *
 * @returns {object} The flags.
 */
export function exposureConstants()
{
    return { ...EDITFLAGS };
}

/**
 * Row kinds of an exposure bag's `members` (decorator-upgrade.md § 000a), one per Carbon macro family, and the
 * method modes a `METHOD` row takes. Strings, so a row reads in a debugger and never collides with a flag mask.
 *
 * - `[ATTR, name, flags, field?]` - `MAP_ATTRIBUTE`; `field` is the JS member when it differs from the name.
 * - `[ATTR_CHOOSER, name, flags, chooser, field?]` - `MAP_ATTRIBUTE_WITH_CHOOSER`.
 * - `[ATTR_INDEX, name, flags, index, field]` - `MAP_ATTRIBUTE` on one element of an array member.
 * - `[PROP | PROP_RO | PROP_PERSISTED, name, field?]` - `MAP_PROPERTY`, `_READONLY`, `_PERSISTED`; on an accessor when the
 *   class has one under that key, else on the plain field that stores the value.
 * - `[METHOD, name, mode?, method?]` - `MAP_METHOD`, or with `WRAP` or `AS_METHOD` the matching macro;
 *   `method` is the JS method when it differs from the name.
 * - `[METHOD, name, WRAP_OPTIONAL_ARGS, numOptional, method?]` - `MAP_METHOD_AND_WRAP_OPTIONAL_ARGS` with Carbon's
 *   optional-argument count, which is compulsory.
 * - `[ICACHEABLE_METHODS]` - `MAP_ICACHEABLE_METHODS()`.
 *
 * A row's kind says whose it is: `be.ATTR` and the other `be` kinds are Carbon's rows, `meta.ATTR` and the other `meta` kinds
 * ours, in either bag (decorator-upgrade.md § 000a: our rows follow Carbon's in the same bag). The method modes are shared.
 *
 * @param {string} [prefix=""] The kind prefix: empty for Carbon's rows, `OURS_ROW_PREFIX` for ours.
 * @returns {object} The constants.
 */
export function exposureRowConstants(prefix = "")
{
    return {
        ATTR: prefix + "attribute", ATTR_CHOOSER: prefix + "attributeWithChooser", ATTR_INDEX: prefix + "attributeIndex",
        PROP: prefix + "property", PROP_RO: prefix + "propertyReadOnly", PROP_PERSISTED: prefix + "propertyPersisted",
        METHOD: prefix + "method", WRAP: "wrap", WRAP_OPTIONAL_ARGS: "wrapOptionalArgs", AS_METHOD: "asMethod",
        ICACHEABLE_METHODS: prefix + "icacheableMethods"
    };
}

/** The kind prefix of our rows (`meta.ATTR` and so on). */
export const OURS_ROW_PREFIX = "ours.";

/** Carbon's row kinds, which the bag's application reads. */
export const ROW = exposureRowConstants();

/** The macro of each method mode. */
export const METHOD_MACROS = { [ROW.WRAP]: "MAP_METHOD_AND_WRAP", [ROW.WRAP_OPTIONAL_ARGS]: "MAP_METHOD_AND_WRAP_OPTIONAL_ARGS", [ROW.AS_METHOD]: "MAP_METHOD_AS_METHOD" };

/** The macro of each property row kind. */
export const PROPERTY_MACROS = { [ROW.PROP]: "MAP_PROPERTY", [ROW.PROP_RO]: "MAP_PROPERTY_READONLY", [ROW.PROP_PERSISTED]: "MAP_PROPERTY_PERSISTED" };

/**
 * Whether a define argument is an exposure bag (`{ name, members: [ [kind, ...], ... ], ... }`) rather than a class name or a
 * definition whose `members` are declaration records. A definition with no `members` reads the same either way: a bag
 * with no rows registers as that definition does.
 *
 * @param {*} definition The define argument.
 * @returns {boolean} Whether it is a bag.
 */
export function isExposureBag(definition)
{
    return definition !== null && typeof definition === "object" && !Array.isArray(definition)
        && Object.hasOwn(definition, "name")
        && (definition.members === undefined || (Array.isArray(definition.members) && definition.members.every(Array.isArray)));
}

/**
 * Validates literal identity without depending on Function.name after minification.
 *
 * @param {*} name The name.
 * @returns {string} The trimmed name.
 * @throws {TypeError} When it is not a non-empty string.
 */
export function exposureName(name)
{
    if (typeof name !== "string" || !name.trim()) throw new TypeError("Exposure requires a non-empty literal name.");
    return name.trim();
}

/**
 * Checks Carbon's optional-argument count of a MAP_METHOD_AND_WRAP_OPTIONAL_ARGS row.
 *
 * @param {*} numOptional The count.
 * @param {string} where The decorator or row, for the message.
 * @returns {number} The count.
 * @throws {TypeError} When the count is missing or not a nonnegative integer.
 */
export function requireOptionalArgCount(numOptional, where)
{
    if (!Number.isSafeInteger(numOptional) || numOptional < 0)
        throw new TypeError(`${where} requires Carbon's optional-argument count (MAP_METHOD_AND_WRAP_OPTIONAL_ARGS numOptional), got ${String(numOptional)}.`);
    return numOptional;
}

/**
 * Converts explicit native bits to the declaration's edit flags without inferring ENUM/FLAGS from a type.
 *
 * @param {number} flags Be::EDITFLAGS bits.
 * @returns {object} The edit flags.
 * @throws {TypeError} When the flags are not an unsigned 32-bit mask.
 */
export function exposureEditFlags(flags)
{
    if (!Number.isInteger(flags) || flags < 0 || flags > 0xFFFFFFFF)
        throw new TypeError("Attribute flags must be an unsigned 32-bit mask.");
    const edit = {};
    for (const [ key, mask ] of Object.entries({ read: 1, write: 2, notify: 4, hidden: 8, persist: 16, rpersist: 32 }))
        if (flags & mask) edit[key] = true;
    if ((flags & 24) === 24) edit.persistOnly = true;
    return edit;
}

/**
 * The exposure record of one row. Carbon's (`blue` set) names its macro; ours says `origin: "ours"` and carries no macro, so nothing
 * reads it as Carbon's exposure.
 *
 * @param {string} macro Carbon's macro.
 * @param {object} rest The row's flags, and for a chooser row the chooser's enum type.
 * @param {boolean} blue Whether the row is Carbon's exposure.
 * @returns {object} The exposure record.
 */
export function exposureRecord(macro, rest, blue)
{
    return blue ? { macro, ...rest } : { origin: "ours", ...rest };
}

// ---------------------------------------------------------------------------------------------------------------
// Method and member decorators.
// ---------------------------------------------------------------------------------------------------------------

/**
 * Records one method declaration into the transient decorator metadata: the stage-3 method list the define reads.
 *
 * @param {{name: (string|symbol), static: boolean, metadata: object}} context The decorator context.
 * @param {string} namespace The namespace the declaration installs into.
 * @param {*} value The value it installs.
 * @returns {void}
 */
function recordStage3MethodMetadata(context, namespace, value)
{
    const metadata = context?.metadata;
    if (!metadata || typeof metadata !== "object") return;
    if (!Object.hasOwn(metadata, STAGE3_METHOD_METADATA))
    {
        Object.defineProperty(metadata, STAGE3_METHOD_METADATA, { configurable: false, enumerable: false, value: [], writable: false });
    }
    metadata[STAGE3_METHOD_METADATA].push({ name: context.name, isStatic: context.static, namespace, value });
}

/**
 * A method decorator that records `namespace` and `value`: into the decorator metadata in decorator syntax, through
 * the schema's bridge when applied to a class's prototype (or the class, for a static) and a name.
 *
 * @param {string} namespace The namespace it installs into.
 * @param {*} value The value it installs.
 * @returns {Function} The decorator.
 */
export function methodDecorator(namespace, value)
{
    return describeDecorator(function schemaMethodDecorator(targetOrValue, contextOrMethodName)
    {
        if (contextOrMethodName && typeof contextOrMethodName === "object")
        {
            if (contextOrMethodName.kind !== "method") throw new TypeError("CjsSchema method decorators only support class methods.");
            recordStage3MethodMetadata(contextOrMethodName, namespace, value);
            return;
        }
        const Constructor = typeof targetOrValue === "function" ? targetOrValue : targetOrValue?.constructor;
        if (!Constructor || !contextOrMethodName) throw new TypeError("CjsSchema method decorators require a class method target.");
        bridge.method(Constructor, contextOrMethodName, namespace, value);
    }, namespace, value);
}

/**
 * The accessor or value descriptor for a key, wherever it is on the prototype chain, without evaluating it.
 *
 * @param {object} target The object to start from.
 * @param {string|symbol} key The key.
 * @returns {PropertyDescriptor|null} The descriptor, or null.
 */
function findPropertyDescriptor(target, key)
{
    for (let current = target; current; current = Object.getPrototypeOf(current))
    {
        const descriptor = Object.getOwnPropertyDescriptor(current, key);
        if (descriptor) return descriptor;
    }
    return null;
}

/**
 * A decorator for a field, a method or the class itself, recording `namespace` and `value` on whichever it decorates.
 *
 * @param {string} namespace The namespace it installs into.
 * @param {*} value The value it installs.
 * @returns {Function} The decorator.
 */
export function memberDecorator(namespace, value)
{
    const forMethods = methodDecorator(namespace, value);
    const forFields = fieldDecorator(namespace, value);
    return describeDecorator(function schemaMemberDecorator(targetOrValue, contextOrMemberName)
    {
        if (contextOrMemberName && typeof contextOrMemberName === "object")
        {
            if (contextOrMemberName.kind === "class")
            {
                bridge.classState(targetOrValue, namespace, value);
                return;
            }
            return [ "field", "getter", "setter", "accessor" ].includes(contextOrMemberName.kind)
                ? forFields(targetOrValue, contextOrMemberName)
                : forMethods(targetOrValue, contextOrMemberName);
        }
        if (typeof targetOrValue === "function" && contextOrMemberName === undefined)
        {
            bridge.classState(targetOrValue, namespace, value);
            return;
        }
        // Outside decorator syntax a method target resolves to a function on the prototype; anything else is a field.
        return targetOrValue && contextOrMemberName && typeof findPropertyDescriptor(targetOrValue, contextOrMemberName)?.value === "function"
            ? forMethods(targetOrValue, contextOrMemberName)
            : forFields(targetOrValue, contextOrMemberName);
    }, namespace, value);
}

/**
 * The status a pure virtual records: `meta.abstract`, and with `blue` set Carbon's method stamp as well (`be.abstract`).
 *
 * @param {boolean} blue Whether the method is Carbon's.
 * @returns {Array<{namespace: string, value: object}>} The metadata parts.
 */
export function abstractParts(blue)
{
    const parts = [ { namespace: "impl", value: { abstract: true, status: "abstract" } } ];
    if (blue) parts.push({ namespace: "carbon", value: { method: true } });
    return parts;
}

/**
 * `meta.abstract` / `be.abstract`: describes the method with `parts` and installs the generated throwing body
 * (abstract.js) in its place. Usable as a method decorator, applied to a prototype and a name, and as data in a
 * `define({ methods })` entry, where the define installs the body. Above a class it marks the class abstract: Blue
 * refuses to construct it (BLUE_REGISTER_ABSTRACT_CLASS), so it sits below the class's identity decorator.
 *
 * @param {Array<{namespace: string, value: object}>} parts The metadata it records.
 * @returns {Function} The decorator.
 */
export function abstractDecorator(parts)
{
    const describers = parts.map(({ namespace, value }) => methodDecorator(namespace, value));
    const decorator = function schemaAbstractDecorator(targetOrValue, contextOrMethodName)
    {
        if ((contextOrMethodName && typeof contextOrMethodName === "object" && contextOrMethodName.kind === "class")
            || (contextOrMethodName === undefined && typeof targetOrValue === "function"))
        {
            bridge.abstractClass(targetOrValue);
            return;
        }
        if (contextOrMethodName && typeof contextOrMethodName === "object")
        {
            const thrower = decorateAbstractMethod(targetOrValue, contextOrMethodName);
            for (const describe of describers) describe(targetOrValue, contextOrMethodName);
            return thrower;
        }
        installAbstractMethod(targetOrValue, contextOrMethodName);
        for (const describe of describers) describe(targetOrValue, contextOrMethodName);
    };
    Object.defineProperty(decorator, DECORATOR_METADATA, { value: { parts } });
    return decorator;
}

/**
 * Replaces a member a class already holds with the unused-method error, at class definition.
 *
 * @param {Function|Function["prototype"]} target The class, for a static member, or its prototype.
 * @param {string} key The member's name.
 * @returns {void}
 */
function installUnusedMember(target, key)
{
    const descriptor = findPropertyDescriptor(target, key);
    if (!descriptor) return;
    const thrower = function unusedCarbonMember()
    {
        const Constructor = typeof target === "function" ? target : this.constructor;
        throw new CjsUnusedMethodError(requireRegisteredClassName(Constructor), String(key));
    };
    Object.defineProperty(target, key, descriptor.get || descriptor.set
        ? { ...descriptor, ...(descriptor.get ? { get: thrower } : {}), ...(descriptor.set ? { set: thrower } : {}) }
        : { ...descriptor, value: thrower });
}

/**
 * `meta.notUsed`: a Carbon method or property the class does not use. It records the status and installs the
 * unused-method error without calling the original.
 *
 * @returns {Function} The decorator.
 */
export function unusedMethodDecorator()
{
    const status = memberDecorator("impl", { notUsed: true, status: "notUsed" });
    const decorator = (target, context) =>
    {
        status(target, context);
        if (context && typeof context === "object")
        {
            if (context.kind === "class" || context.kind === "field") return;
            if (![ "method", "getter", "setter" ].includes(context.kind)) throw new TypeError("notUsed requires a method or property.");
            return function unusedCarbonMember()
            {
                const Constructor = context.static ? this : this.constructor;
                throw new CjsUnusedMethodError(requireRegisteredClassName(Constructor), String(context.name));
            };
        }
        installUnusedMember(target, context);
    };
    Object.defineProperty(decorator, DECORATOR_METADATA, { value: getDecoratorMetadata(status) });
    return decorator;
}

// ---------------------------------------------------------------------------------------------------------------
// Settings.
// ---------------------------------------------------------------------------------------------------------------

/**
 * Ours: the part of the engine a setting belongs to, one per setting. A settings menu groups by it; the values are
 * the menu's labels. Carbon records none (TriSettings.h:21-26). Not registered, as the two below (meta.setting says why).
 */
export const SettingCategory = Object.freeze({
    AUDIO: "audio",
    CHARACTERS: "characters",
    CONTROLLERS: "controllers",
    DEBUGGING: "debugging",
    DEVICE: "device",
    LIGHTING: "lighting",
    PARTICLES: "particles",
    PICKING: "picking",
    POST_PROCESSING: "post-processing",
    RESOURCES: "resources",
    SCENE_DETAIL: "scene detail",
    TEXTURES: "textures",
    TRAILS: "trails",
    UI: "ui",
    VIDEO: "video"
});

/** Ours: the render backend a setting applies to; a setting with none applies to every backend. */
export const SettingBackend = Object.freeze({
    WEBGPU: "webgpu",
    WEBGL2: "webgl2"
});

/**
 * Ours: when a change to a setting takes effect. `ALWAYS`: the owner reads it every time it uses it. `CREATE`: it is
 * read when an object is made. `LOAD`: it is read while something is built or loaded.
 */
export const SettingApplies = Object.freeze({
    ALWAYS: "always",
    CREATE: "create",
    LOAD: "load"
});

/**
 * One setting's description, as `meta.setting`, `be.setting` and `TriSettingsRegistrar` take it.
 *
 * @typedef {object} SettingBag
 * @property {string} name The setting's name.
 * @property {string} category A `SettingCategory` value.
 * @property {string|null} [backend=null] A `SettingBackend` value, or null for every backend.
 * @property {boolean} [user=false] Whether a user may change it; false is developer-only.
 * @property {string} [applies=SettingApplies.ALWAYS] A `SettingApplies` value.
 * @property {object} [enum] The enum the setting's value comes from, registered with `blueEnums`.
 * @property {Array<*>} [values] The values the setting takes, where it has no enum.
 */

/**
 * One registered setting, in the global list (`getSettings`).
 *
 * @typedef {object} SettingRecord
 * @property {string} name The setting's name.
 * @property {object|Function} owner The object holding the value.
 * @property {string} key The owner's property holding the value.
 * @property {boolean} carbon Whether the name is one Carbon registers (`TriSettingNames`).
 * @property {string} category A `SettingCategory` value.
 * @property {string|null} backend A `SettingBackend` value, or null.
 * @property {boolean} user Whether a user may change it.
 * @property {string} applies A `SettingApplies` value.
 * @property {object|null} enum The registered enum, or null.
 * @property {Array<*>|null} values The values it takes, or null.
 * @property {*} default The value it held when it registered.
 * @property {number} sequence Its place in the registration order across every owner.
 */

/** Every registered setting, in registration order (getSettings). */
const SETTINGS = [];

/** The next setting's place in the global registration order, written on its record (`sequence`). */
let settingSequence = 0;

/** Carbon's setting names (TRI_REGISTER_SETTING). */
const CARBON_SETTING_NAMES = new Set(TriSettingNames);

/** The keys a setting bag may hold. */
const SETTING_BAG_KEYS = new Set([ "name", "category", "backend", "user", "applies", "enum", "values" ]);

/**
 * Every registered setting, in registration order: a later registration of a name already listed takes the earlier
 * one's place. The list only grows.
 *
 * @returns {ReadonlyArray<SettingRecord>} The shared list, not a copy.
 */
export function getSettings()
{
    return SETTINGS;
}

/**
 * Registers one setting: checks its bag and adds its record to the global list and to the owner's class record.
 * The one door for `meta.setting`, `be.setting` and `TriSettingsRegistrar`; Carbon's is the registrar's constructor
 * (TriSettingsRegistrar.h:19-23), which records only the name and the value's address.
 *
 * The same owner loaded twice (two bundles) registers again; the later copy is the one in use and takes the earlier
 * one's place. One name on two keys is a mistake.
 *
 * @param {object|Function} owner The object holding the value.
 * @param {string} key The owner's property holding the value.
 * @param {SettingBag} bag The setting's description.
 * @param {boolean} carbon Whether the caller describes a Carbon setting (`be.setting`); it must agree with Carbon's
 *   name list.
 * @returns {SettingRecord} The record.
 * @throws {TypeError} For a malformed bag, an unregistered enum, a name on two keys, or a name Carbon's list
 *   contradicts.
 */
export function registerSetting(owner, key, bag, carbon)
{
    const { name, category, backend = null, user = false, applies = SettingApplies.ALWAYS, enum: enumType = null, values = null } = bag;
    const where = `${carbon ? "be" : "meta"}.setting "${name}"`;

    for (const bagKey of Object.keys(bag)) if (!SETTING_BAG_KEYS.has(bagKey)) throw new TypeError(`${where}: unknown key "${bagKey}".`);
    if (typeof name !== "string" || !name) throw new TypeError("A setting requires a name.");
    if (!Object.values(SettingCategory).includes(category)) throw new TypeError(`${where}: category must be a SettingCategory value.`);
    if (backend !== null && !Object.values(SettingBackend).includes(backend)) throw new TypeError(`${where}: backend must be null or a SettingBackend value.`);
    if (typeof user !== "boolean") throw new TypeError(`${where}: user must be a boolean.`);
    if (!Object.values(SettingApplies).includes(applies)) throw new TypeError(`${where}: applies must be a SettingApplies value.`);
    if (enumType !== null && values !== null) throw new TypeError(`${where}: give enum or values, not both.`);
    if (enumType !== null && blueEnums.GetEnumName(enumType) === null) throw new TypeError(`${where}: its enum is not registered with blueEnums.`);
    if (values !== null && !Array.isArray(values)) throw new TypeError(`${where}: values must be an array.`);

    // Carbon's 68 names are the ones TRI_REGISTER_SETTING registers; be.setting says the name is one of them.
    if (carbon !== CARBON_SETTING_NAMES.has(name))
        throw new TypeError(carbon ? `${where}: Carbon registers no setting by this name; use meta.setting.` : `${where}: the name is Carbon's; use be.setting.`);

    const record = { name, owner, key, carbon, category, backend, user, applies, enum: enumType, values, default: owner[key], sequence: 0 };

    const index = SETTINGS.findIndex(existing => existing.name === name);
    if (index >= 0 && SETTINGS[index].key !== key) throw new TypeError(`${where} is registered on two keys.`);

    if (index >= 0)
    {
        // The later copy takes the earlier one's place in the order, and the earlier copy's class record drops it.
        const earlier = SETTINGS[index];
        record.sequence = earlier.sequence;
        const stale = ClassInfo.getData(earlier.owner)?.settings;
        if (stale && stale.includes(earlier)) stale.splice(stale.indexOf(earlier), 1);
        SETTINGS[index] = record;
    }
    else
    {
        record.sequence = settingSequence++;
        SETTINGS.push(record);
    }

    // A class record compiled before its statics initialised (a decorated define) takes the setting now; a later
    // compile reads the list again.
    ClassInfo.getData(owner)?.settings.push(record);
    return record;
}

/**
 * The static field decorator behind `meta.setting(bag)` and `be.setting(bag)`. It registers once the field holds its
 * initial value, which is the setting's default: a static field's added initializer runs straight after the field is
 * defined, with the class as `this`.
 *
 * @param {SettingBag} bag The setting's description.
 * @param {boolean} carbon Whether it describes a Carbon setting.
 * @returns {Function} The static field decorator.
 * @throws {TypeError} When it decorates anything but a static field.
 */
function settingDecorator(bag, carbon)
{
    return describeDecorator(function schemaSettingDecorator(_, context)
    {
        if (context?.kind !== "field" || !context.static) throw new TypeError(`${carbon ? "be" : "meta"}.setting "${bag.name}" only describes a static class field.`);

        context.addInitializer(function registerStaticSetting()
        {
            registerSetting(this, context.name, bag, carbon);
        });
    }, "setting", { ...bag, carbon });
}

/**
 * `be.setting(bag)`: the static field decorator for a Carbon `TRI_REGISTER_SETTING` (TriSettingsRegistrar.h:13-14),
 * with `meta.setting`'s bag. The name must be one of Carbon's.
 *
 * @param {SettingBag} bag The setting's description.
 * @returns {Function} The static field decorator.
 */
export function carbonSettingDecorator(bag)
{
    return settingDecorator(bag, true);
}

// Old positional form, kept only for CjsAvatarController.js until its conversion; removed in that commit.
/**
 * `meta.setting(name, { applies, enum, values, category })`, as the bag: a "webgpu" or "webgl2" category entry is
 * the backend, the other entry the category.
 *
 * @adapted Old positional form, kept only for CjsAvatarController.js until its conversion; removed in that commit.
 * @param {string} name The setting's name.
 * @param {{applies?: string, enum?: object, values?: Array<*>, category?: string|string[]}} [options] Its facts.
 * @returns {Function} The static field decorator.
 */
function positionalSettingDecorator(name, { category, ...facts } = {})
{
    const bag = { name, ...facts };
    for (const entry of [ category ].flat()) bag[Object.values(SettingBackend).includes(entry) ? "backend" : "category"] = entry;
    return settingDecorator(bag, CARBON_SETTING_NAMES.has(name));
}

// ---------------------------------------------------------------------------------------------------------------
// Editor facts (`meta.ui`) and structure layouts (`meta.struct`).
// ---------------------------------------------------------------------------------------------------------------

/**
 * Editor-facing presentation hints: `group(name)`, `description(text)`, `hidden`, `widget(name)` and the rest of
 * Carbon's `:jessica-*:` keys, with `label`, `step` and `precision`, which Carbon lacks. They change no persistence,
 * validation or mutation. Editability is Blue's WRITE flag; Carbon has no read-only annotation.
 */
const JESSICA = {
    group: name => fieldDecorator("jessica", { group: name }),
    description: text => fieldDecorator("jessica", { description: String(text) }),
    hidden: fieldDecorator("jessica", { hidden: true }),
    widget: name => fieldDecorator("jessica", { widget: name }),
    numericRange: (min, max) => fieldDecorator("jessica", { min, max }),
    fileFilter: filter => fieldDecorator("jessica", { fileFilter: String(filter) }),
    icon: name => fieldDecorator("jessica", { icon: name }),
    iconColor: (r, g, b) => fieldDecorator("jessica", { iconColor: [ r, g, b ] }),
    placement: name => fieldDecorator("jessica", { placement: name }),
    deprecated: fieldDecorator("jessica", { deprecated: true }),
    favorite: fieldDecorator("jessica", { favorite: true }),
    tupleType: name => fieldDecorator("jessica", { tupleType: name }),
    helpUrl: url => fieldDecorator("jessica", { helpUrl: String(url) }),
    skipValidation: fieldDecorator("jessica", { skipValidation: true }),
    choices: list => fieldDecorator("jessica", { choices: list }),
    // Not Carbon's: an editor's label and number control.
    label: text => fieldDecorator("jessica", { label: String(text) }),
    step: value => fieldDecorator("jessica", { step: value }),
    precision: value => fieldDecorator("jessica", { precision: value })
};

/**
 * `meta.ui.components(definition)`: names for a vector's components, with `get`, `set` and `indices` helpers for a
 * swizzle.
 *
 * @returns {Function} The decorator factory.
 */
function createComponentsNamespace()
{
    const components = definition => fieldDecorator("components", normalizeComponentDefinition(definition));
    Object.defineProperties(components, {
        get: { value: getComponentValue },
        indices: { value: getComponentIndices },
        set: { value: setComponentValue }
    });
    return components;
}

/**
 * A component definition by swizzle: an array of up to four labels, or an object of swizzle to label or record.
 *
 * @param {Array<string>|object} definition The definition.
 * @returns {object} Each swizzle with its `{ name, ... }` record.
 * @throws {TypeError} For a malformed definition.
 */
function normalizeComponentDefinition(definition)
{
    if (Array.isArray(definition))
    {
        if (definition.length > 4 || definition.some(label => typeof label !== "string"))
            throw new TypeError("meta.ui.components requires up to four string labels.");
        definition = Object.fromEntries(definition.map((label, index) => [ "xyzw"[index], label ]));
    }
    if (!isPlainObject(definition)) throw new TypeError("CjsSchema.components requires a plain object definition.");
    return Object.fromEntries(Object.entries(definition).map(([ swizzle, value ]) => [ normalizeSwizzle(swizzle), normalizeComponentEntry(value) ]));
}

/**
 * One component's record: a label alone names it.
 *
 * @param {*} value The label or record.
 * @returns {*} The record.
 */
function normalizeComponentEntry(value)
{
    if (typeof value === "string") return { name: value };
    if (isPlainObject(value)) return cloneValue(value);
    return value;
}

/**
 * A deep copy of plain data.
 *
 * @param {*} value The value.
 * @returns {*} The copy.
 */
function cloneValue(value)
{
    if (Array.isArray(value)) return value.map(cloneValue);
    if (isPlainObject(value)) return Object.fromEntries(Object.entries(value).map(([ key, item ]) => [ key, cloneValue(item) ]));
    return value;
}

/**
 * The components a swizzle names, one value or a list.
 *
 * @param {ArrayLike<*>} value The vector.
 * @param {string} swizzle The swizzle.
 * @returns {*} The component, or the components.
 */
function getComponentValue(value, swizzle)
{
    const indices = getComponentIndices(swizzle);
    if (indices.length === 1) return value?.[indices[0]];
    return indices.map(index => value?.[index]);
}

/**
 * Writes the components a swizzle names.
 *
 * @param {Array<*>} target The vector.
 * @param {string} swizzle The swizzle.
 * @param {*} value One value, or an iterable of as many as the swizzle names.
 * @returns {Array<*>} The vector.
 * @throws {TypeError|RangeError} For no target, or the wrong number of values.
 */
function setComponentValue(target, swizzle, value)
{
    if (!target) throw new TypeError("CjsSchema.components.set requires a target vector.");
    const indices = getComponentIndices(swizzle);
    if (indices.length === 1)
    {
        target[indices[0]] = value;
        return target;
    }
    if (!value || typeof value[Symbol.iterator] !== "function")
        throw new TypeError(`CjsSchema.components.set requires an iterable value for '${swizzle}'.`);
    let offset = 0;
    for (const item of value)
    {
        if (offset >= indices.length) break;
        target[indices[offset++]] = item;
    }
    if (offset !== indices.length)
        throw new RangeError(`CjsSchema.components.set expected ${indices.length} values for '${swizzle}' but received ${offset}.`);
    return target;
}

/**
 * The component indices a swizzle names.
 *
 * @param {string} swizzle The swizzle.
 * @returns {number[]} The indices.
 */
function getComponentIndices(swizzle)
{
    return [ ...normalizeSwizzle(swizzle) ].map(componentIndex);
}

/**
 * A swizzle, trimmed and lower case.
 *
 * @param {*} swizzle The swizzle.
 * @returns {string} It, checked.
 * @throws {TypeError|RangeError} For an empty swizzle or an unknown component.
 */
function normalizeSwizzle(swizzle)
{
    const text = String(swizzle || "").trim().toLowerCase();
    if (!text) throw new TypeError("Component swizzle cannot be empty.");
    for (const char of text) componentIndex(char);
    return text;
}

/**
 * One swizzle character's index: x/r/0 to w/a/3.
 *
 * @param {string} char The character.
 * @returns {number} The index.
 * @throws {RangeError} For another character.
 */
function componentIndex(char)
{
    switch (char)
    {
        case "x": case "r": case "0": return 0;
        case "y": case "g": case "1": return 1;
        case "z": case "b": case "2": return 2;
        case "w": case "a": case "3": return 3;
        default: throw new RangeError(`Unsupported component '${char}'.`);
    }
}

/**
 * Describes native struct offsets without installing instance behaviour: `meta.struct.define({ size })` above the
 * class, below its define, and `meta.struct.<DATATYPE>(offset)` on each member. Carbon binds static
 * BlueStructureDefinition arrays to list instances (IBlueStructureList.h:116); ours is the item class's record.
 *
 * @returns {object} The namespace.
 */
function createStructNamespace()
{
    const result = { define: ({ size } = {}) => function defineStruct(Constructor) { bridge.structureSize(Constructor, size); } };
    for (const dataType of Object.keys(STRUCT_TYPES)) result[dataType] = offset => fieldDecorator("struct", { dataType, offset });
    return result;
}

// ---------------------------------------------------------------------------------------------------------------
// The vocabulary.
// ---------------------------------------------------------------------------------------------------------------

/**
 * Our general decorators (ruling 2026-10-15). `be` is `meta` plus Blue. `meta.define` takes a class name, a
 * definition or an exposure bag, or, for a class without decorators, the constructor and its definition.
 *
 * The schema adds the rest of today's `meta` when it loads: the map rows, `chooser`, `interface`, `inherit` and
 * `keyIndex`.
 */
export const meta = {
    ...exposureConstants(),
    ...exposureRowConstants(OURS_ROW_PREFIX),
    ui: { ...JESSICA, components: createComponentsNamespace() },
    // The status-only markers (implemented, adapted, notImplemented, notSupported, renamed, cjs) are JSDoc tags
    // (decorator-upgrade.md § 00, 2026-10-30); what stays here installs behaviour or is parked (noop).
    noop: memberDecorator("impl", { noop: true, status: "noop" }),
    // Status `abstract` AND the generated throwing body (ruling 2026-10-17).
    abstract: abstractDecorator(abstractParts(false)),
    notUsed: unusedMethodDecorator(),
    /**
     * Marks a static field as the value behind one of our engine settings, in one bag, one key per line:
     * `@meta.setting({ name, category, backend, user, applies, enum | values })`. Carbon's `TRI_REGISTER_SETTING`
     * names use `be.setting`, which takes the same bag; a Carbon name here throws. The field's initial value is the
     * setting's default. The keys are `SettingBag`'s; `registerSetting` checks them.
     *
     * An `enum` (the values a setting takes) must be registered with `blueEnums`, as Carbon's are with
     * BLUE_REGISTER_ENUM. `SettingCategory`, `SettingBackend` and `SettingApplies` describe a setting rather than
     * hold its value; they have string values, which the registry does not take, so they are plain frozen objects.
     *
     * @adapted Old positional form, kept only for CjsAvatarController.js until its conversion; removed in that commit.
     */
    // Old positional form, kept only for CjsAvatarController.js until its conversion; removed in that commit: a name
    // first, and ALWAYS/CREATE/LOAD as aliases of SettingApplies.
    setting: Object.assign((bag, options) => typeof bag === "string" ? positionalSettingDecorator(bag, options) : settingDecorator(bag, false), SettingApplies),
    struct: createStructNamespace(),
    define: (definitionOrConstructor, definition) => bridge.define(definitionOrConstructor, definition),
    decorateField,
    decorateMethod
};

/**
 * Applies field decorators to a class written without decorator syntax, in the order given. Each decorator records
 * into the transient decorator metadata, and that lands in the class's declarations straight after it, as a field
 * decorator's does at its class's define.
 *
 * @param {Function} Constructor The class owning the field.
 * @param {string} fieldName The field's JS key.
 * @param {...Function} decorators The field decorators (`type.*`, `meta.ui.*`, `meta.struct.*`).
 * @returns {Function} `Constructor`.
 */
function decorateField(Constructor, fieldName, ...decorators)
{
    for (const decorator of decorators)
    {
        decorator(Constructor.prototype, fieldName);
        bridge.pendingFields(Constructor.prototype.constructor);
    }
    return Constructor;
}

/**
 * Applies method decorators to a class written without decorator syntax, in the order given. A static method lives
 * on the constructor, not the prototype, so the decorator then takes the constructor as its target.
 *
 * @param {Function} Constructor The class owning the method.
 * @param {string} methodName The method's name.
 * @param {...Function} decorators The method decorators.
 * @returns {Function} `Constructor`.
 */
function decorateMethod(Constructor, methodName, ...decorators)
{
    const isStatic = typeof Constructor.prototype?.[methodName] !== "function"
        && typeof Object.getOwnPropertyDescriptor(Constructor, methodName)?.value === "function";
    const target = isStatic ? Constructor : Constructor.prototype;
    for (const decorator of decorators) decorator(target, methodName);
    return Constructor;
}
