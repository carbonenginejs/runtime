import { EDITFLAGS } from "./consts/index.js";
import { blueEnums } from "./enums/CjsBlueEnumRegistry.js";
import { CjsUnusedMethodError } from "./CjsUnusedMethodError.js";
import { decorateAbstractMethod, installAbstractMethod } from "./abstract.js";
import { ClassInfo } from "./ClassInfo.js";
import { ClassInfoUI } from "./ClassInfoUI.js";
import { requireRegisteredClassName } from "./className.js";
import { fieldDecorator } from "./type.js";

// The meta vocabulary: our general decorators and the exposure bag's row constants. A field
// decorator passes its fact to ClassInfo as the member's pending input (`ClassInfo.setMetaData`), as `type` does. A
// method decorator installs what it installs (an abstract or unused body) and records nothing: the method table is the
// bag's METHOD rows. A class marker passes its fact to ClassInfo, as a field decorator does. The schema adds `define`
// and `interface` to this object when it loads.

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
// The exposure bag's row kinds and method modes.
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
 * Row kinds of an exposure bag's `members`, one per Carbon macro family, and the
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
 * ours, in either bag. Our rows follow Carbon's in the same bag. The method modes are shared.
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
 * method decorator or applied to a prototype and a name. A class is abstract by its bag (`abstract: true`,
 * BLUE_DEFINE_ABSTRACT), never by this decorator, which refuses a class.
 *
 * @returns {Function} The decorator.
 */
export function abstractDecorator()
{
    const decorator = function schemaAbstractDecorator(targetOrValue, contextOrMethodName)
    {
        if (typeof targetOrValue === "function" && (contextOrMethodName === undefined || contextOrMethodName.kind === "class"))
            throw new TypeError("meta.abstract marks a method; a class is abstract by its bag's abstract: true.");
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
 * Ours: the part of the engine a setting belongs to, one per setting. The values are keys: they group the
 * configuration's JSON (`CjsSettings.SetValues`, `GetValues`) and stand in for a menu's grouping until the UI's is
 * worked out. Carbon records none (TriSettings.h:21-26). Not registered, as the two below (meta.setting says why).
 */
export const SettingCategory = Object.freeze({
    AUDIO: "audio",
    CHARACTERS: "characters",
    CONTROLLERS: "controllers",
    DEBUGGING: "debugging",
    DEVICE: "device",
    GRAPHICS: "graphics",
    LIGHTING: "lighting",
    PARTICLES: "particles",
    PICKING: "picking",
    POST_PROCESSING: "postProcessing",
    RESOURCES: "resources",
    SCENE_DETAIL: "sceneDetail",
    TEXTURES: "textures",
    TRAILS: "trails",
    UI: "ui",
    VIDEO: "video"
});

/** Browser backend identities; GPU_FREE selects the live stub without graphics APIs. */
export const Backend = Object.freeze({
    WEBGPU: "webgpu",
    WEBGL2: "webgl2",
    GPU_FREE: "stub"
});

/** Display labels for settings that require a specific backend. */
export const BACKEND_CATEGORIES = Object.freeze({
    [Backend.WEBGPU]: "WebGPU",
    [Backend.WEBGL2]: "WebGL2",
    [Backend.GPU_FREE]: "GPU-free"
});

/** Settings and startup share backend identities; null still means every backend. */
export const SettingBackend = Backend;

/**
 * Ours: when a change to a setting takes effect. `ALWAYS`: the owner reads it every time it uses it. `CREATE`: it is
 * read when an object is made. `LOAD`: it is read while something is built or loaded. `START`: it is read when the
 * library starts.
 */
export const SettingApplies = Object.freeze({
    ALWAYS: "always",
    CREATE: "create",
    LOAD: "load",
    START: "start"
});

/**
 * One setting's description, as `meta.setting`, `be.setting` and `registerSetting` take it.
 *
 * @typedef {object} SettingBag
 * @property {string} name The setting's name.
 * @property {string} category A `SettingCategory` value.
 * @property {string|null} [backend=null] A `SettingBackend` value, or null for every backend.
 * @property {boolean} [user=false] Whether a user may change it; false is developer-only.
 * @property {string} [applies=SettingApplies.ALWAYS] A `SettingApplies` value.
 * @property {object} [enum] The enum the setting's value comes from, registered with `blueEnums`.
 * @property {Array<*>} [values] The values the setting takes; beside an enum, the only members of it the setting takes.
 */

/**
 * One registered setting, in the global list (`getSettings`).
 *
 * @typedef {object} SettingRecord
 * @property {string} name The setting's name.
 * @property {object|Function} owner The object holding the value.
 * @property {string} key The owner's property holding the value.
 * @property {boolean} carbon Whether the name is one Carbon registers, as `be.setting` says; lint:setting-names
 *   checks it against Carbon's list (`TriSettingNames`).
 * @property {string} category A `SettingCategory` value.
 * @property {string|null} backend A `SettingBackend` value, or null.
 * @property {boolean} user Whether a user may change it.
 * @property {string} applies A `SettingApplies` value.
 * @property {object|null} enum The registered enum, or null.
 * @property {Array<*>|null} values The values it takes, or null: any, or any of its enum's.
 * @property {*} default The value it held when it registered.
 * @property {number} sequence Its place in the registration order across every owner.
 */

/** Every registered setting, in registration order (getSettings). */
const SETTINGS = [];

/** The value owner supplied once by its registrar; metadata registration never imports that owner. */
let settingsOwner = null;

/** The next setting's place in the global registration order, written on its record (`sequence`). */
let settingSequence = 0;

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
 * Connects the value owner and delivers records made before it, in registration order. Called once by Blue when it
 * makes its settings (`CjsBlue`); later records are delivered directly.
 *
 * @adapted JavaScript modules register before or after the value owner exists, without a Trinity import here.
 * @param {{RegisterSettingInfo: function(SettingRecord): *}} settings The existing value owner.
 * @returns {void}
 */
export function initializeSettings(settings)
{
    settingsOwner = settings;
    for (const record of SETTINGS) settingsOwner.RegisterSettingInfo(record);
}

/**
 * Writes one setting through its value owner's `SetValue`, as `blue.settings.SetValue` does. It exists for a class the
 * Blue holder imports, such as BlueClasses, which cannot import the holder without a cycle: a row such a class exposes
 * records the user's wish in the setting, whose owner applies it.
 *
 * @param {string} name The setting's name.
 * @param {*} value The value.
 * @returns {void}
 * @throws {TypeError} When the value is not of the setting's type.
 */
export function setSettingValue(name, value)
{
    settingsOwner.SetValue(name, value);
}

/**
 * Registers one setting in the metadata views, then delivers it to the value owner when that owner exists.
 * The one door for `meta.setting` and `be.setting`; Carbon's is TriSettingsRegistrar's constructor
 * (TriSettingsRegistrar.h:19-23), which records only the name and the value's address.
 *
 * The same owner loaded twice (two bundles) registers again; the later copy is the one in use and takes the earlier
 * one's place. One name on two keys is a mistake.
 *
 * @param {object|Function} owner The object holding the value.
 * @param {string} key The owner's property holding the value.
 * @param {SettingBag} bag The setting's description.
 * @param {boolean} carbon Whether the caller describes a Carbon setting (`be.setting`).
 * @returns {SettingRecord} The record.
 * @throws {TypeError} For a malformed bag, an unregistered enum, a name on two keys, or a value the settings owner
 *   refuses.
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
    if (enumType !== null && blueEnums.GetEnumName(enumType) === null) throw new TypeError(`${where}: its enum is not registered with blueEnums.`);
    if (values !== null && !Array.isArray(values)) throw new TypeError(`${where}: values must be an array.`);
    if (enumType !== null && values !== null && values.some(value => !Object.values(enumType).includes(value)))
        throw new TypeError(`${where}: values must be members of its enum.`);

    const record = { name, owner, key, carbon, category, backend, user, applies, enum: enumType, values, default: owner[key], sequence: 0 };

    const index = SETTINGS.findIndex(existing => existing.name === name);
    if (index >= 0 && SETTINGS[index].key !== key) throw new TypeError(`${where} is registered on two keys.`);

    if (index >= 0)
    {
        // The later copy takes the earlier one's place in the order, and the earlier copy's class record drops it.
        const earlier = SETTINGS[index];
        record.sequence = earlier.sequence;
        const earlierInfo = ClassInfo.getData(earlier.owner);
        if (earlierInfo !== null && earlierInfo.settings.includes(earlier)) earlierInfo.settings.splice(earlierInfo.settings.indexOf(earlier), 1);
        SETTINGS[index] = record;
    }
    else
    {
        record.sequence = settingSequence++;
        SETTINGS.push(record);
    }

    // A class record compiled before its statics initialised (a decorated define) takes the setting now; a later
    // compile reads the list again.
    const info = ClassInfo.getData(owner);
    if (info !== null) info.settings.push(record);
    if (settingsOwner !== null) settingsOwner.RegisterSettingInfo(record);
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
        if (context.kind !== "field" || !context.static) throw new TypeError(`${carbon ? "be" : "meta"}.setting "${bag.name}" only describes a static class field.`);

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
 * class, below its define, and `meta.struct.<DATATYPE>(offset, name)` on each member, `name` the definition's
 * `m_name` where it is not the member's key. Carbon binds static BlueStructureDefinition arrays to list instances
 * (IBlueStructureList.h:116); ours is the item class's record.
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
    for (const dataType of Object.keys(STRUCT_TYPES)) result[dataType] = (offset, name) => fieldDecorator("struct", { dataType, offset, name });
    return result;
}

// ---------------------------------------------------------------------------------------------------------------
// The vocabulary.
// ---------------------------------------------------------------------------------------------------------------

/**
 * General-purpose decorators. `be` is `meta` plus Blue. `meta.define` takes a class name or an
 * exposure bag, or, for a class without decorators, the constructor and its bag.
 *
 * The schema adds `define` and `interface` when it loads.
 */
export const meta = {
    ...exposureConstants(),
    ...exposureRowConstants(OURS_ROW_PREFIX),
    /**
     * Editor facts in one bag, one key per line: `@meta.ui({ group, description, ... })`, as Carbon writes its
     * `:jessica-*:` lines in a description. On a field, accessor or method the keys are VarEntryUI's: the class's
     * define hands the bag to `ClassInfoUI.setData`, which puts it on each row the member lands on (`VarEntry.ui`) or
     * on the method's entry (Carbon's `ml_doc`, BlueScriptValue.h:38). On a class the keys are ClassInfoUI's and go
     * on its record (`ClassInfo.ui`) once its define has run. A key that is not a field of its record throws. They
     * change no persistence, validation or mutation. Editability is Blue's WRITE flag; Carbon has no read-only
     * annotation.
     *
     * @param {Partial<import("./VarEntryUI.js").VarEntryUI>|Partial<import("./ClassInfoUI.js").ClassInfoUI>} bag The
     *   editor facts.
     * @returns {Function} The decorator.
     */
    ui: bag => uiDecorator(bag),
    // Implementation status is recorded in JSDoc. meta.noop installs nothing and records nothing.
    noop: () => undefined,
    // Installs a throwing body for an abstract method.
    abstract: abstractDecorator(),
    notUsed: unusedMethodDecorator(),
    /**
     * Marks a static field as the value behind one of our engine settings, in one bag, one key per line:
     * `@meta.setting({ name, category, backend, user, applies, enum | values })`. Carbon's `TRI_REGISTER_SETTING`
     * names use `be.setting`, which takes the same bag; lint:setting-names refuses a Carbon name here. The field's initial value is the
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
 * `meta.ui`'s decorator: a class's bag goes on its record after its define, a method's is the method's member fact,
 * and a field's or accessor's is its member fact, as `fieldDecorator` records it.
 *
 * @param {object} bag The editor facts.
 * @returns {Function} The decorator.
 */
function uiDecorator(bag)
{
    const onField = fieldDecorator("ui", bag);
    return function metaUi(target, context)
    {
        if (typeof context === "object" && context.kind === "class")
        {
            context.addInitializer(function addClassUi() { ClassInfoUI.setData(this, { ui: bag }); });
            return undefined;
        }
        if (typeof context === "object" && context.kind === "method")
        {
            ClassInfo.setMetaData(context.metadata, { members: { [context.name]: { role: "method", ui: bag } } });
            return undefined;
        }
        return onField(target, context);
    };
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
    const own = Object.getOwnPropertyDescriptor(Constructor, methodName);
    const isStatic = typeof Constructor.prototype[methodName] !== "function"
        && own !== undefined && typeof own.value === "function";
    const target = isStatic ? Constructor : Constructor.prototype;
    for (const decorator of decorators) decorator(target, methodName);
    return Constructor;
}
