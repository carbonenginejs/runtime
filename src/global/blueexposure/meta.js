import { EDITFLAGS } from "../consts/blue.js";
import { TriSettingNames } from "../consts/trinity.js";
import { blueEnums } from "../enums/CjsBlueEnumRegistry.js";
import { CjsUnusedMethodError } from "../utils/errors/CjsUnusedMethodError.js";
import { decorateAbstractMethod, installAbstractMethod } from "./abstract.js";
import { ClassInfo } from "./ClassInfo.js";
import { requireRegisteredClassName } from "./className.js";
import { fieldDecorator } from "./type.js";

// The meta vocabulary (graph plan step 5d C12a): our general decorators and the exposure bag's row constants. A field
// decorator passes its fact to ClassInfo as the member's pending input (`ClassInfo.setMetaData`), as `type` does. A
// method decorator installs what it installs (an abstract or unused body) and records nothing: the method table is the
// bag's METHOD rows. A class marker passes its fact to ClassInfo, as a field decorator does. `define`, `interface` and
// `inherit` need compose (blue/compose/interface.js), which this layer may not import: the schema adds them to this
// object when it loads.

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
 * - `[ATTR_BINARY, name, field?]` - `MAP_ATTRIBUTE_AS_CUSTOM_BINARY_BLOCK`: a BINARYBLOCK row, PERSISTONLY, which the macro
 *   fixes (BlueExposureMacros.h:157-161); the class reads and writes the bytes through its ICustomPersist.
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
        ATTR_BINARY: prefix + "attributeAsCustomBinaryBlock",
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

// ---------------------------------------------------------------------------------------------------------------
// Method and member decorators.
// ---------------------------------------------------------------------------------------------------------------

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
 * `meta.abstract` / `be.abstract`: installs the generated throwing body (abstract.js) in the method's place, as a
 * method decorator or applied to a prototype and a name. Above a class it marks the class abstract: Blue refuses to
 * construct it (BLUE_REGISTER_ABSTRACT_CLASS), so it sits below the class's identity decorator.
 *
 * @returns {Function} The decorator.
 */
export function abstractDecorator()
{
    const decorator = function schemaAbstractDecorator(targetOrValue, contextOrMethodName)
    {
        // Above a class, the class's fact; in decorator syntax the context's metadata keys it, as Babel puts the class's
        // own metadata on it only after its class decorators.
        if (contextOrMethodName && typeof contextOrMethodName === "object" && contextOrMethodName.kind === "class")
        {
            ClassInfo.setMetaData(contextOrMethodName.metadata, { abstract: true });
            return;
        }
        if (contextOrMethodName === undefined && typeof targetOrValue === "function")
        {
            ClassInfo.setMetaData(ClassInfo.metadataOf(targetOrValue), { abstract: true });
            return;
        }
        if (contextOrMethodName && typeof contextOrMethodName === "object")
        {
            return decorateAbstractMethod(targetOrValue, contextOrMethodName);
        }
        installAbstractMethod(targetOrValue, contextOrMethodName);
    };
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
 * `meta.notUsed`: a Carbon method or property the class does not use. It installs the unused-method error without
 * calling the original; on a class or a field it installs nothing.
 *
 * @returns {Function} The decorator.
 */
export function unusedMethodDecorator()
{
    const decorator = (target, context) =>
    {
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
        if (typeof target === "function" && context === undefined) return;
        installUnusedMember(target, context);
    };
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
    return function schemaSettingDecorator(_, context)
    {
        if (context?.kind !== "field" || !context.static) throw new TypeError(`${carbon ? "be" : "meta"}.setting "${bag.name}" only describes a static class field.`);

        context.addInitializer(function registerStaticSetting()
        {
            registerSetting(this, context.name, bag, carbon);
        });
    };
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

// ---------------------------------------------------------------------------------------------------------------
// Editor facts (`meta.ui`) and structure layouts (`meta.struct`).
// ---------------------------------------------------------------------------------------------------------------

/**
 * Describes native struct offsets without installing instance behaviour: `meta.struct.define({ size })` above the
 * class, below its define, and `meta.struct.<DATATYPE>(offset)` on each member. Carbon binds static
 * BlueStructureDefinition arrays to list instances (IBlueStructureList.h:116); ours is the item class's record.
 *
 * @returns {object} The namespace.
 */
function createStructNamespace()
{
    const result = {
        define: ({ size } = {}) => function defineStruct(Constructor, context)
        {
            ClassInfo.setMetaData(context === undefined ? ClassInfo.metadataOf(Constructor) : context.metadata, { structureSize: size });
        }
    };
    for (const dataType of Object.keys(STRUCT_TYPES)) result[dataType] = offset => fieldDecorator("struct", { dataType, offset });
    return result;
}

// ---------------------------------------------------------------------------------------------------------------
// The vocabulary.
// ---------------------------------------------------------------------------------------------------------------

/**
 * Our general decorators (ruling 2026-10-15). `be` is `meta` plus Blue. `meta.define` takes a class name or an
 * exposure bag, or, for a class without decorators, the constructor and its bag.
 *
 * The schema adds `define`, `interface`, `inherit`, `mapInterface` and `exposureChainTo` when it loads.
 */
export const meta = {
    ...exposureConstants(),
    ...exposureRowConstants(OURS_ROW_PREFIX),
    /**
     * Our editor facts for a field, in one bag, one key per line: `@meta.ui({ group, description, ... })`. The keys
     * are VarEntryUI's fields; the class's define hands the bag to `ClassInfoUI.setData`, which puts it on the field's
     * row (`VarEntry.ui`) and throws for a key that is not a field. They change no persistence, validation or
     * mutation. Editability is Blue's WRITE flag; Carbon has no read-only annotation.
     *
     * @param {Partial<import("./VarEntryUI.js").VarEntryUI>} bag The field's editor facts.
     * @returns {Function} The field decorator.
     */
    ui: bag => fieldDecorator("ui", bag),
    // The status-only markers (implemented, adapted, notImplemented, notSupported, renamed, cjs) are JSDoc tags
    // (decorator-upgrade.md § 00, 2026-10-30); what stays here installs behaviour or is parked (noop).
    // meta.noop is parked: it installs nothing and records nothing.
    noop: () => undefined,
    // The generated throwing body (ruling 2026-10-17).
    abstract: abstractDecorator(),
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
     */
    setting: bag => settingDecorator(bag, false),
    struct: createStructNamespace(),
    decorateField,
    decorateMethod
};

/**
 * Applies field decorators to a class written without decorator syntax, in the order given. Each passes its fact to
 * ClassInfo for the class (`ClassInfo.setMetaData`), the same store a field decorator in decorator syntax writes, which
 * the class's define reads.
 *
 * @param {Function} Constructor The class owning the field.
 * @param {string} fieldName The field's JS key.
 * @param {...Function} decorators The field decorators (`type.*`, `meta.ui`, `meta.struct.*`).
 * @returns {Function} `Constructor`.
 */
function decorateField(Constructor, fieldName, ...decorators)
{
    for (const decorator of decorators) decorator(Constructor.prototype, fieldName);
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
