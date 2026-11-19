import { ClassInfo } from "../../global/blueexposure/ClassInfo.js";
import { CcpLogChannel_t } from "../../global/logging/CcpLogChannel_t.js";
import {
    cloneCarbonValue,
    coerceCarbonMathInto,
    coerceCarbonTypedArrayInto,
    defaultValueForCarbonField,
    exportCarbonValue,
    getCarbonTypeDefinition,
    inferCarbonTypeFromCpp,
    normalizeCarbonValue
} from "./types/carbonTypes.js";
import { claimAbstractMethods, decorateAbstractMethod, installAbstractMethod, isAbstractMethod } from "../compose/abstract.js";
import { CJS_CLASS_NAME, getRegisteredClassName, requireRegisteredClassName } from "../compose/className.js";
import { carbonInheritDecorator, carbonInterfaceDecorator, carbonChainToDecorator, cast, exposureChainTo, mappedInterfaces, setInterfaceClassResolver } from "../compose/interface.js";
import { composeValuesDecorator, createValuesTransport } from "../compose/values.js";
import { isExportableField, isTransportedDeclaration, isWritableField } from "../compose/fieldFlags.js";
import { blueEnums, CjsBlueEnumRegistry } from "../enums/CjsBlueEnumRegistry.js";
import { EDITFLAGS } from "../../global/consts/blue.js";
import { ResourceHandlerMode } from "../../global/consts/resourceHandlerMode.js";
import { requireWrapperHolds } from "../../global/graph/blueMathWrappers.js";
import { TriSettingNames } from "../../global/consts/trinity.js";
import { CjsUnusedMethodError } from "../../global/utils/errors/CjsUnusedMethodError.js";
import { unregisterClass, getRegisteredConstructor, getClassRegistrationRevision, ClassRegistrarNullFactory } from "../exposure/classes/registry.js";
import { classInfoOf, compileClassInfo, installClassInfoCompile, recompileClassInfo, registerClassInfo } from "./compileClassInfo.js";


// Compose stays below Blue; supply the existing registration lookup for lazy IRoot entries.
setInterfaceClassResolver(getRegisteredConstructor);

const CLASS_SCHEMA = new WeakMap();
/** What getCapabilities answers for a class that declares none. */
const NO_CAPABILITIES = [];

// Exported schemas, memoized per class. SCHEMA_GENERATION is bumped by every
// metadata definition (see getOrCreateClassSchema), which is what makes a stale
// memo detectable without tracking which subclasses a base class change reaches.
// Blue class-registration revisions independently invalidate name-dependent
// buckets, regardless of which facade changed the registration. Defaults are
// built once per class and never invalidated.
const SCHEMA_EXPORTS = new WeakMap();
const DEFAULT_EXPORTS = new WeakMap();
const VALUES_DECLARATIONS = new WeakMap();
/** The existing dictionary selection, shared by readers, writers and lazy graph presentation. */
const DICTIONARY_DECLARATIONS = new WeakMap();
/** A class's exposure levels (getExposedDeclarations), kept with the schema they were read from. */
const EXPOSED_DECLARATIONS = new WeakMap();
let SCHEMA_GENERATION = 0;

// Statics described by meta.setting, in definition order (see getSettings).
// Declared before the class body, which reads SETTING_DECORATOR.
const SETTINGS = [];
const CARBON_SETTING_NAMES = new Set(TriSettingNames);
const SETTING_APPLIES = Object.freeze({ ALWAYS: "always", CREATE: "create", LOAD: "load" });
const SETTING_DECORATOR = Object.assign(
    (name, options) => settingDecorator(name, options),
    SETTING_APPLIES
);
const STAGE3_FIELD_METADATA = Symbol("carbonenginejs.schema.stage3Fields");
const STAGE3_METHOD_METADATA = Symbol("carbonenginejs.schema.stage3Methods");

// Where a class's decorator metadata lives: `Symbol.metadata`, which Babel's
// 2023-11 decorators fall back to `Symbol.for("Symbol.metadata")` for.
const DECORATOR_METADATA_KEY = Symbol.metadata ?? Symbol.for("Symbol.metadata");

// Decorator metadata objects already replayed into a class schema.
const CONSUMED_DECORATOR_METADATA = new WeakSet();

// Declared here rather than beside describeDecorator: the CjsSchema class body
// builds every decorator namespace in its static initializer, which runs before
// any const declared after the class is initialized.
const DECORATOR_METADATA = Symbol("carbonenginejs.schema.decoratorMetadata");


/**
 * Cross-copy carrier for a declared class name.
 *
 * Schema metadata lives in a `WeakMap` keyed by constructor, which is private
 * to whichever copy of this file created it. Applications can install or
 * bundle multiple runtime copies, so a class declared by another copy is
 * invisible to `getClassName` here — it returns null for a perfectly
 * well-declared class.
 *
 * That null is not inert. `_type` is emitted only when a class name is known,
 * so a cross-copy model exports with no type tag and the values graph silently
 * stops being able to rebuild it. Stamping the name on the constructor under a
 * global-registry symbol makes the identity survive the boundary, exactly as
 * `carbonenginejs.model` does for instances.
 */
export { CJS_CLASS_NAME };


// Be::BlueStructureDataType storage used by native BlueStructureDefinition.
const STRUCT_TYPES = {
    UINT32_1: ["uint32", 4, 4],
    FLOAT32_1: ["float32", 4, 4],
    FLOAT32_3: ["vec3", 12, 4],
    FLOAT32_4: ["vec4", 16, 4],
    INT32_1: ["int32", 4, 4],
    SHAREDSTRING_1: ["string", 8, 8],
    USHORT_1: ["uint16", 2, 2],
    UBYTE_1: ["uint8", 1, 1],
    BOOL8_1: ["boolean", 1, 1],
    SHORT_1: ["int16", 2, 2],
    BYTE_1: ["int8", 1, 1]
};

/**
 * Reusable schema/decorator metadata surface.
 *
 * Decorators are namespace-scoped so consumers can export only the parts they
 * understand. The functions support stage-3 field decorators and direct tool
 * registration through decorateField().
 */
export class CjsSchema
{
    /**
     * Registers complete reviewed schema metadata for a constructor.
     * An own `abstract: true` declaration registers this definition's names with
     * Carbon's refusal factory and DISABLE_PYTHON_CONSTRUCTION flag. It leaves
     * the constructor callable and does not make subclasses abstract. Existing
     * registrations keep their original factory under the first-wins rule.
     * This option is shared by meta.define/type.define; it does not govern
     * readers or other callers that construct directly from the type identity.
     */
    static define(Constructor, definition = {})
    {
        defineClassMetadata(Constructor, normalizeClassDefinition(Constructor, definition));
        return this;
    }

    /**
     * Creates a field decorator that binds the field to a registered enum
     * identity.
     *
     * A name containing a dot resolves only through the Blue enum registry,
     * when field or schema metadata is read: a missing registration throws, and
     * the failure is not cached, so registering later and reading again works.
     * Any other name resolves the declaring class's (or an ancestor's)
     * PascalCase static; a missing static skips enum validation.
     */
    static enum(values)
    {
        return fieldDecorator("enum", normalizeEnumDefinition(values));
    }

    /** Registers enum identity, members, and optional source metadata. */
    static defineEnum(values, definition = {})
    {
        defineEnumMetadata(values, normalizeEnumSchema(values, definition));
        return this;
    }

    /** Applies field schema metadata without requiring decorator syntax. */
    static decorateField(Constructor, fieldName, ...decorators)
    {
        for (const decorator of decorators)
        {
            decorator(Constructor.prototype, fieldName);
        }
        return Constructor;
    }

    /** Applies method provenance metadata without requiring decorator syntax. */
    /**
     * Carbon's `dynamic_cast`: returns the value when it implements the
     * contract, otherwise null. See `compose/interface.js` for why this exists
     * and what it deliberately does not do.
     *
     * @param {*} value
     * @param {Function} Contract
     * @returns {*} `value` or `null`.
     */
    static cast(value, Contract)
    {
        return cast(value, Contract);
    }

    /**
     * Applies method decorators imperatively, for code built without decorator syntax.
     *
     * @param {Function} Constructor The class owning the method.
     * @param {string} methodName The method's name.
     * @param {...Function} decorators The decorators, applied in order.
     * @returns {Function} `Constructor`.
     */
    static decorateMethod(Constructor, methodName, ...decorators)
    {
        // A static method lives on the constructor, not the prototype: the decorator then takes the constructor as its target.
        const isStatic = typeof Constructor.prototype?.[methodName] !== "function"
            && typeof Object.getOwnPropertyDescriptor(Constructor, methodName)?.value === "function";
        const target = isStatic ? Constructor : Constructor.prototype;
        for (const decorator of decorators)
        {
            decorator(target, methodName);
        }
        return Constructor;
    }

    /**
     * Puts a class's declarations in Carbon's member order where its exposure is a bag (decorator-upgrade.md § 000a): derived
     * class first, then each parent, as `BlueMemberIterator` walks (blue/src/BlueMemberIterator.cpp:59-118), and within a class
     * that declares rows, its rows' order; declarations a bag does not list follow its rows in their given order. When no class
     * in the chain declares rows the list comes back unchanged, so a class on per-member decorators keeps today's order.
     *
     * @param {Function} Constructor The class whose declarations these are.
     * @param {object[]} fields Its declarations, as a walker would visit them today.
     * @returns {object[]} The same declarations, in walk order.
     */
    static orderByExposureRows(Constructor, fields)
    {
        let any = false;
        for (let owner = Constructor; typeof owner === "function" && !any; owner = Object.getPrototypeOf(owner))
            any = CLASS_SCHEMA.get(owner)?.exposureRows !== undefined;
        if (!any) return fields;
        const result = [];
        const placed = new Set();
        for (let owner = Constructor; typeof owner === "function"; owner = Object.getPrototypeOf(owner))
        {
            const own = fields.filter(field => field.declaringClass === owner);
            const rows = CLASS_SCHEMA.get(owner)?.exposureRows;
            if (rows)
            {
                const rank = new Map(rows.map((row, index) => [ row.name, index ]));
                own.sort((a, b) => (rank.get(a.name) ?? rows.length) - (rank.get(b.name) ?? rows.length));
            }
            for (const field of own) { result.push(field); placed.add(field); }
        }
        // Declarations owned outside the prototype chain (none today) keep their place at the end.
        for (const field of fields) if (!placed.has(field)) result.push(field);
        return result;
    }

    /** Registers one field definition on a constructor's schema. */
    static defineField(Constructor, fieldName, namespace, value)
    {
        defineFieldMetadata(Constructor, fieldName, namespace, value);
        return this;
    }

    /** Registers one method definition on a constructor's schema. */
    static defineMethod(Constructor, methodName, namespace, value)
    {
        defineMethodMetadata(Constructor, methodName, namespace, value);
        return this;
    }

    /**
     * Every static described by `meta.setting`, in definition order, as
     * `{ name, owner, key, applies, enum, values, carbon, category }`. The list only grows.
     *
     * @returns {ReadonlyArray<object>} The described settings.
     */
    /**
     * Whether values may write a field: a writer's edit-flag rule, which the
     * values transport and Blue's reader share.
     *
     * @param {object} field A field record.
     * @returns {boolean} True when writable.
     */
    static isFieldWritable(field)
    {
        return isWritableField(field);
    }

    /**
     * Whether an export writes a field under the given options (`persistOnly`).
     *
     * @param {object} field A field record.
     * @param {object} [options] Export options.
     * @returns {boolean} True when exported.
     */
    static isFieldExported(field, options = {})
    {
        return isExportableField(field, options);
    }

    /** Returns the shared schema settings object without copying it. */
    static getSettings()
    {
        return SETTINGS;
    }

    /**
     * Returns resolved schema metadata for a named field.
     *
     * The record is the class's own table entry, built once at registration
     * and shared by every lookup; it must not be written to.
     */
    static getField(Constructor, fieldName)
    {
        const schema = CLASS_SCHEMA.get(Constructor);
        const field = schema?.registered
            ? schema.effectiveFieldsByName.get(fieldName)
            : computeEffectiveFields(Constructor).find(candidate => candidate.name === fieldName);
        return field ? enrichEnumField(field, Constructor) : null;
    }

    /**
     * Omits inherited declarations without changing ordinary JS properties.
     * Names match JS keys first. If no key matches, an exposed name selects all
     * inherited keys with that name. The resolved keys stay omitted in descendants;
     * there is no unhide. Both canonical roles and the legacy fields view agree.
     * Unknown-input handling belongs to the consumer: the current DictReader
     * rejects omitted keys, while the optional values transport skips them.
     */
    static hideInherited(fieldNames)
    {
        return hiddenInheritedFieldsDecorator(normalizeHiddenInheritedFields(fieldNames));
    }

    /**
     * Checks whether a field is hidden from a class by its inheritance chain.
     */
    static isFieldHidden(Constructor, fieldName)
    {
        return getHiddenInheritedFieldNames(Constructor).has(fieldName);
    }

    /**
     * The member and property declarations a class's exposure holds, level by level along its
     * exposure chain, derived first: Carbon's walk up `mParentClassInfo`, which only
     * `EXPOSURE_CHAINTO` sets (IRootReaderBase::FindEntry, BlueMemberIterator, Copier). Each level
     * holds what its class declares itself, and what unregistered helper classes between it and
     * its nearest registered JS ancestor declare, as `ClassInfo` counts a class's own rows. A
     * declaration the asking class hides with `hideInherited` is left out.
     *
     * The JS facts about a field (its declaration, type, default and hydration) stay along
     * `extends`, the class's C++ bases.
     *
     * @cjs Carbon generates one member table per class; ours are read from decorator metadata.
     * @param {Function} Constructor The class.
     * @returns {Array<{type: Function, members: object[], properties: object[]}>} The levels, the class first.
     */
    static getExposedDeclarations(Constructor)
    {
        const schema = CjsSchema.getSchema(Constructor);
        const chain = [];
        for (let type = Constructor; typeof type === "function" && !chain.includes(type); type = exposureChainTo(type)) chain.push(type);

        // A chain declared after a first lookup changes no schema, so the cache compares the chain too.
        const cached = EXPOSED_DECLARATIONS.get(Constructor);
        if (cached && cached.schema === schema && cached.chain.length === chain.length && cached.chain.every((type, i) => type === chain[i])) return cached.levels;

        const hidden = getHiddenInheritedFieldNames(Constructor);
        const levels = [];
        for (const type of chain)
        {
            const own = new Set([ type ]);
            for (let helper = Object.getPrototypeOf(type); typeof helper === "function" && helper !== Function.prototype && !getRegisteredClassName(helper); helper = Object.getPrototypeOf(helper)) own.add(helper);

            const typeSchema = type === Constructor ? schema : CjsSchema.getSchema(type);
            const isOwn = field => own.has(field.declaringClass) && (type === Constructor || !hidden.has(field.key ?? field.name));
            levels.push({ type, members: typeSchema.members.filter(isOwn), properties: typeSchema.properties.filter(isOwn) });
        }

        EXPOSED_DECLARATIONS.set(Constructor, { schema, chain, levels });
        return levels;
    }

    /** Returns resolved provenance metadata for a named method. */
    static getMethod(Constructor, methodName)
    {
        const schema = CLASS_SCHEMA.get(Constructor);
        if (schema?.registered) return schema.effectiveMethodsByName.get(methodName) || null;
        return schema?.methodsByName.get(methodName) || null;
    }

    /**
     * The capabilities a class's own definition declares (CjsGraph.Capability names), not its bases'.
     *
     * @param {Function} Constructor The class.
     * @returns {string[]} The declared list, empty when the class declares none or is not defined.
     */
    static getCapabilities(Constructor)
    {
        return CLASS_SCHEMA.get(Constructor)?.capabilities ?? NO_CAPABILITIES;
    }

    /** Returns the explicit stable serialized name registered for a constructor. */
    static getClassName(Constructor)
    {
        // `define` stamps the name it registers, so the constructor alone
        // answers; compose/className.js is the one reader.
        return getRegisteredClassName(Constructor);
    }

    /**
     * Every declared class name on a constructor's chain, nearest first.
     *
     * Read per level from local metadata where this copy has it and from the
     * cross-copy stamp where it does not, so the ancestry of a class registered
     * by a sibling package is still readable. Unnamed levels are skipped rather
     * than ending the walk: an intermediate class with no schema declaration is
     * ordinary, and its named ancestors still apply.
     *
     * @param {Function} Constructor Class to inspect.
     * @returns {string[]} Declared names from the class up to its root.
     */
    static getClassNames(Constructor)
    {
        const names = [];
        let current = Constructor;
        while (typeof current === "function")
        {
            const local = CLASS_SCHEMA.get(current);
            const className = local
                ? (local.className || null)
                : (Object.hasOwn(current, CJS_CLASS_NAME) ? current[CJS_CLASS_NAME] : null);
            if (className && !names.includes(className)) names.push(className);
            current = Object.getPrototypeOf(current);
        }
        return names;
    }

    /**
     * Reports whether a value is an instance of the class declared as `name`,
     * or of any class descending from it — across package copies.
     *
     * This is the cross-copy replacement for `value instanceof SomeClass`, and
     * the reason it is worth having is that the obvious implementation is wrong.
     * Resolving the name through getConstructor and testing `instanceof` against
     * the result reintroduces the identity comparison this exists to avoid: the
     * registry may hold a sibling's constructor, and then a perfectly good local
     * instance fails. So the check never compares constructor identity at all.
     * It reads the declared names up the value's own prototype chain, which are
     * stamped rather than derived and therefore survive the copy boundary.
     *
     * A consequence worth relying on: this does not consult the constructor
     * registry, so it is unaffected by the flat-map collision where two families
     * register the same class name and the later one wins.
     *
     * @param {string} name Declared class name to test against.
     * @param {*} value Candidate value.
     * @returns {boolean} True when the value descends from that declared class.
     */
    static isInstanceOf(name, value)
    {
        if (typeof name !== "string" || !name.trim()) return false;
        if (!value || typeof value !== "object") return false;
        return this.getClassNames(value.constructor).includes(name.trim());
    }

    /**
     * Registers a constructor under an explicit serialized class name.
     * Blue owns the complete registration. The first registration of each name
     * wins; replace it by deleting that name before registering again. A class
     * has one name. Metadata may still be declared for a constructor whose name
     * collided, but lookup continues to return the first entry.
     */
    static setConstructor(name, Constructor)
    {
        registerClassInfo({ name, type: Constructor });
        return this;
    }

    /** Removes one registered name without erasing sealed metadata. */
    static deleteConstructor(name)
    {
        return unregisterClass(name);
    }

    /** Returns the constructor registered for a serialized class name, or null. */
    static getConstructor(name)
    {
        return getRegisteredConstructor(name);
    }

    /**
     * The installed values-transport implementation.
     *
     * The transport API lives HERE - everything is called through the schema
     * - while the implementation currently
     * still lives in the model layer, which registers itself at load. Layering
     * forbids the reverse import (schema never imports model), so this is a
     * composition seam: the physical relocation of the transport bodies is the
     * facade migration's work, and changes nothing for callers of these
     * statics.
     */
    static _valuesService = null;

    /**
     * Installs the values-transport implementation.
     *
     * Called once by the model layer at module load. A second registration
     * replaces the first, which only module duplication could cause.
     *
     * @param {{getValues: Function, setValues: Function, From: Function}} service
     * @returns {typeof CjsSchema}
     */
    static registerValuesService(service)
    {
        if (!service || typeof service.getValues !== "function" || typeof service.setValues !== "function" || typeof service.from !== "function")
        {
            throw new TypeError("CjsSchema.registerValuesService requires getValues, setValues and from functions.");
        }
        CjsSchema._valuesService = service;
        return this;
    }

    /**
     * The registered values service, or a thrown explanation of what to import.
     *
     * @param {string} method The calling method's name, for the message.
     * @returns {object} The values service.
     */
    static _requireValuesService(method)
    {
        if (!CjsSchema._valuesService)
        {
            throw new Error(`CjsSchema.${method} requires the values service; import the Blue values service before calling it.`);
        }
        return CjsSchema._valuesService;
    }

    /**
     * Exports a target's schema fields to a plain object.
     *
     * @param {object} target A schema-backed instance.
     * @param {object} [out={}] Caller-owned output object.
     * @param {object} [options={}] Export options (refs, typeTags, ...).
     * @returns {object} The exported values.
     */
    static getValues(target, out = {}, options = {})
    {
        // Without the model layer the state-free transport still answers for a
        // decorated class, which is what lets a reader work with only the
        // schema layer loaded - hydration.js states that as its whole reason
        // for calling SetValues directly rather than through here.
        const service = CjsSchema._valuesService;
        return service
            ? service.getValues(target, out, options)
            : CjsSchema.getValuesFromSchema(target, out, options);
    }

    /**
     * The top-level values rule for from/set: a plain object, or null for "no
     * values".
     *
     * SetValues and from exist for hydration and dehydration, so what arrives
     * at the top is data. A live object there is refused rather than read as
     * a bag: measured before this rule, `X.constructor.from(X)` built a new
     * object that aliased X's children and flattened its Map-held models.
     * Child fields are different - a non-plain value there is a reference, and
     * the field's declared type decides that. The one rule lives here so every
     * entry point asks the same question in the same place.
     *
     * @param {*} values Incoming top-level values.
     * @param {string} label Entry point named in the error.
     * @returns {boolean} False for null (nothing to apply), true for a plain bag.
     * @throws {TypeError} For anything that is not a plain object or null.
     */
    static assertValues(values, label)
    {
        if (values === null) return false;
        if (!isPlainObject(values))
        {
            throw new TypeError(`${label} requires a plain values object; received ${describeValuesInput(values)}.`);
        }
        return true;
    }

    /**
     * Copies a source's values into a target - the explicit copy helper.
     *
     * The top-level from/set rule refuses a live object as values, so copying
     * one says so here instead: a plain source already IS values, anything
     * else is exported first. Both then go through the target's validated
     * setter, so the target keeps its own identity and in-place buffers. This
     * is a value copy, not Carbon's Copier: no topology is preserved and
     * reference fields carry the source's references across as references.
     *
     * @param {object} target The object receiving the values.
     * @param {object} source A live object or a plain values object.
     * @param {object} [options={}] Population options.
     * @returns {Set<string>|boolean} Changed fields, or a boolean result.
     */
    static copy(target, source, options = {})
    {
        const values = isPlainObject(source) ? source : CjsSchema.getValues(source, {}, options);
        return CjsSchema.setValues(target, values, options);
    }

    /**
     * Applies a plain value bag to a target through its validated setter.
     *
     * @param {object} target A schema-backed instance.
     * @param {object} [values={}] Incoming values.
     * @param {object} [options={}] Population options.
     * @returns {Set<string>|boolean} Changed fields, or a boolean result.
     */
    static setValues(target, values = {}, options = {})
    {
        if (!CjsSchema.assertValues(values, "CjsSchema.setValues")) return false;
        const service = CjsSchema._valuesService;
        return service
            ? service.setValues(target, values, options)
            : CjsSchema.setValuesFromSchema(target, values, options);
    }

    /**
     * The state-free transport, for a decorated class carrying no SetValues.
     *
     * Coercion, the writability gate and a changed set - the reader's half.
     * The dirty flag, the settle loop, the modified event and child mutation
     * are the EDITING contract and stay with the model path.
     *
     * Registered as the values service's third arm, which threw by name until
     * this existed. Also what `@compose.values` installs.
     */
    static _statelessTransport = createValuesTransport({
        GetFields: Constructor => {
            const info = CjsSchema.getSchema(Constructor);
            return CjsSchema.orderByExposureRows(Constructor, [ ...info.members, ...info.properties ]).filter(field =>
                field === findValuesDeclaration(Constructor, field.name) && field.type?.runtimeOnly !== true);
        },
        Export: (value, field) => exportCarbonValue(value, getRuntimeValueField, field.type),
        Import: (value, field) => importDeclaredValue(value, field),
        CoerceInto: (current, incoming, field) =>
            coerceCarbonMathInto(current, incoming, field.type)
            ?? coerceCarbonTypedArrayInto(current, incoming, field.type),
        IsEquivalent: (a, b) => a === b
    });

    /** Reads declared fields off any decorated class, without a model base. */
    static getValuesFromSchema(target, out = {}, options = {})
    {
        return CjsSchema._statelessTransport.getValues(target, out, options);
    }

    /** Writes declared fields onto any decorated class, without a model base. */
    static setValuesFromSchema(target, values = {}, options = {})
    {
        // Keyed by incoming value names, so a null-prototype dictionary.
        const canonical = Object.create(null);
        for (const [name, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(values)))
        {
            const field = findValuesDeclaration(target.constructor, name);
            const externalName = field ? field.name : name;
            if (name !== externalName && Object.hasOwn(values, externalName)) continue;
            Object.defineProperty(canonical, externalName, { ...descriptor, configurable: true });
        }
        return CjsSchema._statelessTransport.setValues(target, canonical, options);
    }

    /**
     * Constructs a registered class from a plain values bag.
     *
     * The deserializer: resolves the class by name, builds it, applies the
     * values, and calls the class-owned Initialize when one exists.
     *
     * @param {string} className The registered class name.
     * @param {object} [values={}] Values to apply.
     * @param {object} [options={}] Population options.
     * @returns {object} The constructed instance.
     */
    static from(className, values = {}, options = {})
    {
        if (!CjsSchema.assertValues(values, "CjsSchema.from")) values = {};
        return CjsSchema._requireValuesService("from").from(className, values, options);
    }

    /** Returns the stable registered name for an enum object. */
    static getEnumName(values)
    {
        if (typeof values === "string") return values;
        return values && typeof values === "object"
            ? blueEnums.GetEnumName(values) || blueEnums.GetEnumName(values.Type) || values.Source?.name || values.name || null
            : null;
    }

    /** Returns registered enum metadata by name or enum object. */
    static getEnum(values)
    {
        const name = CjsSchema.getEnumName(values);
        return name && blueEnums.HasEnum(name) ? blueEnums.GetEnumInfo(name) : null;
    }

    /**
     * Return the exported schema for a class.
     *
     * `members` and `properties` retain every declaration in derived-to-base
     * class order, preserving name, JS key, optional index, and declaring class.
     * Core readers and traversal use these tables. The compatibility `fields`
     * view instead merges by JS key in base-first order. Tables are fixed at
     * registration; exports are memoized until metadata or Blue registration changes.
     *
     * Namespace-filtered exports are not memoized: they are a projection of the
     * full schema requested by tooling, not the hot read path.
     *
     * The result is shared, not copied - treat it as read-only. It is not
     * frozen: deep-cloning and freezing every field on the way out cost far
     * more than the mistakes it guarded against.
     *
     * @param {Function} Constructor
     * @param {object} [options={}]
     * @param {string|Array<string>} [options.namespaces] Restricts exported metadata namespaces.
     * @returns {CjsClassInfo} Shared per-class record.
     */
    /**
     * The class's export as `getSchema` gives it, with each enum and chooser left as
     * the name it declares: ClassInfo's compile reads it at registration, when a
     * class-static enum set at module bottom has not registered yet. The compiled
     * row resolves the name on first read (VarEntry.chooserTable).
     *
     * @param {Function} Constructor A registered class.
     * @returns {object} Its export, enums unresolved.
     */
    static getDeclaredSchema(Constructor)
    {
        return buildClassInfo(Constructor, null, false);
    }

    /**
     * Selects the JavaScript dictionary values view, not native persistence.
     * Derived owners claim exposed names first; within one owner stored members
     * precede live properties. A property takes part only when it is persisted
     * (`isTransportedDeclaration`). Filters run after selection, without falling back
     * to a shadowed declaration; a decorated redeclaration already carries the
     * metadata it inherits, resolved by the schema. This keeps export/import
     * addressing identical, including the unrestricted all-fields values view.
     * @param {Function} Constructor Declared class.
     * @returns {object} Selected fields and their exact-name lookup map.
     */
    static getDictionaryDeclarations(Constructor)
    {
        const schema = CjsSchema.getSchema(Constructor);
        const levels = CjsSchema.getExposedDeclarations(Constructor);
        const previous = DICTIONARY_DECLARATIONS.get(Constructor);
        // getSchema invalidates its identity on schema and registration revisions; the levels change with the chain.
        if (previous?.schema === schema && previous.levels === levels) return previous;

        const fields = [];
        const byName = new Map();
        // FindEntry walks mParentClassInfo, which only EXPOSURE_CHAINTO sets (IRootReaderBase.cpp).
        for (const level of levels)
        {
            for (const declarations of [level.members, level.properties])
            {
                for (const field of declarations)
                {
                    if (byName.has(field.name) || !isTransportedDeclaration(field)) continue;
                    byName.set(field.name, field);
                    fields.push(field);
                }
            }
        }

        // A class whose exposure is a bag walks in Carbon's member order (CjsSchema.orderByExposureRows); others keep this order.
        const view = { schema, levels, fields: CjsSchema.orderByExposureRows(Constructor, fields), byName };
        DICTIONARY_DECLARATIONS.set(Constructor, view);
        return view;
    }

    static getSchema(Constructor, options = {})
    {
        const namespaces = normalizeNamespaces(options.namespaces);
        if (namespaces) return buildClassInfo(Constructor, namespaces);

        const memo = SCHEMA_EXPORTS.get(Constructor);
        if (memo && memo.generation === SCHEMA_GENERATION
            && memo.registrationRevision === getClassRegistrationRevision()) return memo.schema;

        const schema = buildClassInfo(Constructor, null);
        SCHEMA_EXPORTS.set(Constructor, { generation: SCHEMA_GENERATION, registrationRevision: getClassRegistrationRevision(), schema });
        return schema;
    }

    /**
     * Returns a fresh plain-values copy of one schema class's defaults: the
     * values a new instance holds. The class is constructed once with zero
     * arguments and read; this never calls SetValues, Initialize, UpdateValues
     * or another lifecycle hook.
     *
     * The template is cached by constructor and kept immutable. A caller
     * always receives a copy so it cannot poison later expansions.
     *
     * @param {Function|string} ConstructorOrName Constructor or registered class name.
     * @returns {object} A self-describing plain model-values template.
     */
    static getDefaults(ConstructorOrName)
    {
        return cloneDefaultValue(getDefaultsTemplate(ConstructorOrName));
    }

    /**
     * Expands a sparse, self-describing model-values graph with schema defaults.
     *
     * Authored values win. Authored collections replace default collections;
     * structs merge recursively; `_id` and `_ref` pass through unchanged. The
     * operation is plain-data-only after each class's lazy default template has
     * been captured and never constructs or initializes the authored graph.
     *
     * @param {object} values Sparse self-describing model values.
     * @returns {object} A new default-expanded plain-values graph.
     * @throws {TypeError} When any `_type` names an unregistered class.
     */
    static applyDefaults(values)
    {
        if (!isPlainObject(values))
        {
            throw new TypeError("CjsSchema.applyDefaults requires a plain model-values object.");
        }
        if (typeof values._type !== "string" || !values._type.trim())
        {
            throw new TypeError("CjsSchema.applyDefaults requires a root _type.");
        }
        return expandDefaultValue(values, null, undefined, "$root");
    }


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
     */
    static #type = {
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
        define: definition => classDefinitionDecorator(definition),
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
        // than under a separate namespace. define and hideInherited show this
        // namespace already carries class decorators as well as field ones.
        enum: values => fieldDecorator("enum", normalizeEnumDefinition(values)),

        /**
         * Hides named inherited fields from a subclass's schema, for a subclass
         * that genuinely does not carry part of its parent's shape.
         */
        hideInherited: fieldNames => hiddenInheritedFieldsDecorator(normalizeHiddenInheritedFields(fieldNames))
    };

    // Composition decorators: type/edit/carbon/impl/jessica DESCRIBE, compose
    // INSTALLS (design record, direction item 11). The abstract installer is
    // not here: `meta.abstract` and `blue.abstract` both describe and install
    // (`abstractDecorator`, ruling 2026-10-17).
    static #compose = {
        values: composeValuesDecorator(CjsSchema._statelessTransport)
    };

    /**
     * Editor-facing presentation hints: `group(name)`, `description(text)`,
     * `hidden`, `widget(name)` and the rest of Carbon's `:jessica-*:` keys, with `label`, `step` and
     * `precision`, which Carbon lacks. They change no persistence, validation or
     * mutation: `jessica.hidden` is not `hideInherited`. Editability is Blue's
     * WRITE flag; Carbon has no read-only annotation.
     */
    static #jessica = {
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

    // impl decorators apply to methods AND fields: a promoted/diverging field
    // (e.g. a Carbon-hidden authored value exposed for values interchange) is
    // an implementation decision, so it carries an implementation status.
    // Adaptation rationale belongs in the member's JSDoc; native exposure
    // metadata remains separate.
    static #impl = {
        abstract: memberDecorator("impl", { abstract: true, status: "abstract" }),
        adapted: memberDecorator("impl", { adapted: true, status: "adapted" }),
        implemented: memberDecorator("impl", { implemented: true, status: "implemented" }),
        noop: memberDecorator("impl", { noop: true, status: "noop" }),
        notImplemented: memberDecorator("impl", { notImplemented: true, status: "notImplemented" }),
        notSupported: memberDecorator("impl", { notSupported: true, status: "notSupported" }),
        // Audit-only: names the state members invalidated by this field/method.
        // The owning class retains all dirty-state, rebuild and timing behavior.
        invalidates: (...members) => memberDecorator("impl", { invalidates: members }),
        note: text => memberDecorator("impl", { note: String(text) })
    };

    /**
     * What an installed interface member should be marked as on its consumer.
     *
     * CARBON'S INTERFACES ARE NOT UNIFORM, and that is the whole reason this
     * exists. Some methods are pure virtual, and a consumer inheriting one
     * without implementing it is genuinely unimplemented. Others are declared
     * with an EMPTY BODY on purpose, so an implementer overrides only the half
     * it cares about - `IBlueResManNotifications` has both callbacks empty in
     * the donor. Marking that second kind `impl.abstract` on every consumer
     * writes a divergence that does not exist, onto dozens of classes at once.
     *
     * So the interface's own declaration is carried across. Only the statuses a
     * decorator still records travel this way (abstract, notUsed, noop); the
     * others are JSDoc tags since decorator-upgrade.md § 00 (2026-10-30) and
     * stay on the interface's source. A member the interface records nothing
     * about is marked `impl.abstract` only when the installed function is a
     * generated abstract thrower. The chain is walked because
     * `CollectMembers` does: a member may be declared on an ancestor of the
     * contract named here.
     *
     * @param {Function} Contract The interface the member was installed from.
     * @param {String} name The member.
     * @returns {Array<Function>} Decorators for `decorateMethod`.
     */
    static _inheritedImplDecorators(Contract, name)
    {
        let declared = null;
        let installed = null;
        for (
            let base = Contract;
            typeof base === "function" && base.prototype && base !== Object;
            base = Object.getPrototypeOf(base)
        )
        {
            installed ??= Object.getOwnPropertyDescriptor(base.prototype, name)?.value ?? null;
            declared = CjsSchema.getMethod(base, name)?.impl ?? null;
            if (declared) break;
        }

        const status = declared?.status;
        const decorator = status ? CjsSchema.#impl[status] : null;
        const decorators = typeof decorator === "function" ? [ decorator ]
            : isAbstractMethod(installed) ? [ CjsSchema.#impl.abstract ] : [];

        if (declared?.note) decorators.push(CjsSchema.#impl.note(declared.note));

        return decorators;
    }

    static #carbon = {
        // Carbon's base list and Carbon's exposure table: two different facts,
        // two decorators, both factual and so both here rather than in
        // `compose`. See compose/interface.js for the black-reader branch that
        // proves they cannot be collapsed into one.
        // Bases as separate arguments or one ordered array (`inherit([A, B])`).
        inherit: (...Bases) => carbonInheritDecorator(
            Bases.flat(),
            (Constructor, name, Contract) => CjsSchema.decorateMethod(
                Constructor, name, ...CjsSchema._inheritedImplDecorators(Contract, name))),
        interface: (...Interfaces) => carbonInterfaceDecorator(Interfaces.flat()),
        chainTo: Parent => carbonChainToDecorator(Parent),
        method: methodDecorator("carbon", { method: true }),
        /**
         * Marks a method that takes, as its first argument, the context standing
         * in for Carbon renderer or process globals; the decorator throws when the
         * method takes no argument. The marker does not go on the owner that
         * constructs and stamps that context (`EveSpaceScene.Update`). When the
         * method also writes into caller-owned output storage, that argument
         * stays last.
         */
        contextual: tiers => {
            const list = Array.isArray(tiers) ? tiers : [tiers];
            const normalized = [];
            for (const tier of list)
            {
                if (typeof tier !== "string" || !tier.trim())
                {
                    continue;
                }
                normalized.push(tier.trim());
            }
            if (!normalized.length)
            {
                throw new TypeError("CjsSchema.carbon.contextual requires at least one context tier name.");
            }
            const base = methodDecorator("carbon", {
                method: true,
                contextual: true,
                contextTiers: normalized
            });
            const described = getDecoratorMetadata(base);
            return describeDecorator(function contextualMethodDecorator(targetOrValue, contextOrMethodName)
            {
                // Contextual methods are validated context-first at decoration
                // time: the first declared parameter must be the frame context.
                if (contextOrMethodName && typeof contextOrMethodName === "object")
                {
                    assertContextFirstMethod(targetOrValue, contextOrMethodName.name);
                }
                else if (targetOrValue && contextOrMethodName)
                {
                    assertContextFirstMethod(targetOrValue[contextOrMethodName], contextOrMethodName);
                }
                return base(targetOrValue, contextOrMethodName);
            }, described.namespace, described.value);
        }
    };

    /**
     * Public grouping; these aliases share the existing implementations.
     * The `map*` family is our own exposure rows, the same decorators as
     * `be`'s without the Blue flag (`createMapNamespace`). Edit flags and
     * properties are declared only through those rows (`meta.mapAttribute`,
     * `meta.mapProperty*`).
     * Explicit `members`/`properties` arrays use { name, key, index?, ...metadata }
     * and retain multiple indexed routes on one key. Legacy `fields` inputs and
     * decorator arrays remain JS-keyed and also populate the compatibility view.
     */
    static meta = {
        ...exposureConstants(),
        ...exposureRowConstants(oursRowPrefix()),
        ui: { ...this.#jessica, components: createComponentsNamespace() },
        // No `ours`: a member or method without the blue stamp is ours (ruling 2026-10-15).
        // The status-only markers (implemented, adapted, notImplemented, notSupported, renamed, cjs) are JSDoc tags
        // (decorator-upgrade.md § 00, 2026-10-30); what stays here installs behaviour or is parked (noop).
        noop: this.#impl.noop,
        invalidates: this.#impl.invalidates,
        note: this.#impl.note,
        // Status `abstract` AND the generated throwing body (ruling 2026-10-17);
        // `#impl.abstract` stays the status alone, for `_inheritedImplDecorators`.
        abstract: abstractDecorator(abstractParts(false)),
        // New origin facts coexist with the legacy stamps until the migration.
        carbon: names => isExposureBag(names)
            ? exposureBagDecorator({ ...names, carbon: exposureName(names.name) }, false)
            : carbonClassDecorator(names),
        notUsed: unusedMethodDecorator(),
        interface: nameOrBag => isExposureBag(nameOrBag) ? exposureBagDecorator(nameOrBag, false, true) : exposureClassDecorator(nameOrBag, true, false),
        inherit: (...Bases) => this.be.inherit(...Bases),
        keyIndex: index => {
            if (!Number.isSafeInteger(index) || index < 0) throw new TypeError("meta.keyIndex requires a nonnegative safe integer.");
            return fieldDecorator("keyIndex", index);
        },
        values: this.#compose.values,
        /**
         * Marks a static field as the value behind a named engine setting,
         * Carbon's `TRI_REGISTER_SETTING` or one of ours. It only describes:
         * the renderer's settings read the described statics from
         * `CjsSchema.getSettings()`, and each entry records whether the name
         * is one Carbon registers.
         *
         * `applies` is when a change takes effect: `meta.setting.ALWAYS` (read
         * every frame), `CREATE` (copied when an object is made) or `LOAD`
         * (read while something is built or loaded). `enum` is the enum a
         * numeric setting takes its values from, as the enum object or its
         * registered name; `values` lists the values any other setting takes.
         * `category` (ours, menu-only; Carbon records none) names the part of
         * the engine a setting belongs to, as one string or several, such as
         * "webgpu", "webgl2" or "video"; a menu may hide categories that do not
         * apply. A setting with no category always applies.
         */
        setting: SETTING_DECORATOR,
        struct: createStructNamespace(),
        ...createMapNamespace(false),
        chooser: values => chooserDecorator(values),
        define: (definitionOrConstructor, definition) => defineEntry(definitionOrConstructor, definition, false),
        hideInherited: this.hideInherited
    };

    /**
     * The shared type vocabulary (ruling 2026-10-15): how a member is stored.
     * It claims nothing about Carbon; `type.enum` and `type.flags` are type
     * definitions only.
     */
    static type = Object.fromEntries(Object.entries(this.#type).filter(([name]) => !["define", "hideInherited"].includes(name)));

    /**
     * The Carbon-stamped decorators (ruling 2026-10-15): each is the `meta`
     * decorator of the same name, and also records that the member, method or
     * class is Carbon's. Edit flags and properties are exposure rows
     * (`be.mapAttribute`, `be.mapProperty*`, from `#be`), not decorators here. `interface`, `inherit` and `chainTo` exist only here.
     * `define` takes a class name, a definition object or, for a class without
     * decorators, the constructor and its definition. Extra donors live in class JSDoc.
     */
    static be = {
        ...this.#carbon,
        // Carbon's `MAP_ATTRIBUTE_WITH_CHOOSER` chooser table: `meta.chooser` stamped as Carbon's member.
        chooser: values =>
        {
            const { namespace, value } = getDecoratorMetadata(chooserDecorator(values));
            return combinedFieldDecorator({ [namespace]: value, carbon: { member: true } });
        },
        // A Carbon pure virtual: `meta.abstract` stamped as Carbon's method.
        abstract: abstractDecorator(abstractParts(true)),
        define: (definitionOrConstructor, definition) => defineEntry(definitionOrConstructor, definition, true)
    };

    /** Isolated target vocabulary, exported by #be as exposure until the service swap. */
    static exposure = createExposureNamespace(this.be);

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

/**
 * Describes native struct offsets without installing instance behavior.
 * Apply struct.define before class registration (below meta.define in source).
 * @impl custom JavaScript holds BlueStructureDefinition on its class info.
 */
function createStructNamespace()
{
    const result = {
        define: ({ size } = {}) => function defineStruct(Constructor)
        {
            RejectAfterRegistration(Constructor, "structure size");
            getOrCreateClassSchema(Constructor).structureSize = size;
        }
    };
    for (const dataType of Object.keys(STRUCT_TYPES))
    {
        result[dataType] = offset => fieldDecorator("struct", { dataType, offset });
    }
    return result;
}

/**
 * Builds the one canonical native layout during class registration.
 * Carbon binds static BlueStructureDefinition arrays to list instances
 * (blueexposure/include/IBlueStructureList.h:116). JavaScript instead stores
 * this description on CjsClassInfo so the resource reader needs no domain import.
 * @impl custom Class-owned layout metadata is a JavaScript extension.
 */
function buildStructureDefinition(schema)
{
    const members = [];
    const className = schema.className;
    for (const { entry } of schema.declarations)
    {
        if (entry.type?.structure !== undefined)
        {
            throw new TypeError(className + "." + entry.name + ": inline structure layouts are removed");
        }
        if (!entry.struct) continue;
        const { dataType, offset } = entry.struct;
        const storage = STRUCT_TYPES[dataType];
        const fail = reason => { throw new TypeError(className + "." + entry.name + ": " + reason); };
        if (!storage) fail("unsupported structure data type " + dataType);
        const [kind, width, alignment] = storage;
        if (!Number.isSafeInteger(offset) || offset < 0) fail("struct offset must be a non-negative integer");
        if (!Number.isSafeInteger(schema.structureSize) || schema.structureSize <= 0) fail("struct requires a positive integer size");
        if (offset % alignment) fail("misaligned struct offset for " + dataType);
        if (offset + width > schema.structureSize) fail("struct member ends outside size");
        if (entry.role !== "member") fail("struct storage must be a member");
        if (entry.type && !(dataType === "FLOAT32_4" && ["color", "quat"].includes(entry.type.kind)))
        {
            fail("incompatible or repeated schema type " + entry.type.kind + " for " + dataType);
        }
        if (entry.enum && !["uint32", "int32", "uint16", "int16", "uint8", "int8"].includes(kind))
        {
            fail("enum requires integer struct storage");
        }
        entry.type ||= { kind };
        members.push({ name: entry.name, offset, dataType, type: entry.type.kind, width });
    }
    if (!members.length)
    {
        if (Object.hasOwn(schema, "structureSize")) throw new TypeError(className + ".<struct>: struct requires members");
        return;
    }
    members.sort((left, right) => left.offset - right.offset);
    let end = 0;
    for (const member of members)
    {
        if (member.offset < end) throw new TypeError(className + "." + member.name + ": overlapping struct members");
        end = member.offset + member.width;
    }
    schema.structureDefinition = {
        name: className, size: schema.structureSize,
        members: members.map(({ width, ...member }) => member),
        boundaries: members.map(member => member.offset + member.width)
    };
    refreshLegacyFields(schema);
}

function getDefaultsTemplate(ConstructorOrName)
{
    const Constructor = resolveDefaultsConstructor(ConstructorOrName);
    // Defaults are what a pristine instance holds: built once per class, on
    // first request, and kept; classes do not change after Blue boots. A bare
    // constructor runs JavaScript field/constructor setup only; Initialize and
    // the readers are not involved.
    const memo = DEFAULT_EXPORTS.get(Constructor);
    if (memo) return memo;

    let instance;
    try
    {
        instance = new Constructor();
    }
    catch (err)
    {
        const className = CjsSchema.getClassName(Constructor) || "<unregistered>";
        throw new TypeError(
            `CjsSchema.getDefaults could not construct ${className} with zero arguments: ` +
            `${err instanceof Error ? err.message : String(err)}`,
            { cause: err }
        );
    }
    const fields = getEffectiveFields(Constructor).filter(field => field.type?.runtimeOnly !== true
        && findValuesDeclaration(Constructor, field.name)?.type?.runtimeOnly !== true);

    const className = CjsSchema.getClassName(Constructor);
    if (!className)
    {
        throw new TypeError("CjsSchema.getDefaults requires a constructor with an explicit className.");
    }

    const defaults = { _type: className };
    for (const field of fields)
    {
        let value = snapshotSchemaDefault(instance[field.name], new WeakSet(), field.type);
        // Directly registered schema accessors are explicit declarations
        // too. Their getter is the only authoritative default source even
        // though the property lives on the prototype rather than as an own
        // field (for example two Blue names sharing one color buffer).
        if (!(field.name in instance))
        {
            value = snapshotSchemaDefault(defaultValueForCarbonField(field), new WeakSet(), field.type);
        }
        defaults[field.name] = value;
    }

    const frozen = deepFreezeDefaultValue(defaults);
    DEFAULT_EXPORTS.set(Constructor, frozen);
    return frozen;
}

function resolveDefaultsConstructor(ConstructorOrName)
{
    if (typeof ConstructorOrName === "function") return ConstructorOrName;
    if (typeof ConstructorOrName !== "string" || !ConstructorOrName.trim())
    {
        throw new TypeError("CjsSchema.getDefaults requires a constructor or registered class name.");
    }

    const className = ConstructorOrName.trim();
    const Constructor = CjsSchema.getConstructor(className);
    if (!Constructor)
    {
        throw new TypeError(`No CjsSchema constructor is registered for _type "${className}".`);
    }
    return Constructor;
}

function snapshotSchemaDefault(value, active = new WeakSet(), type = null)
{
    if (value === null || value === undefined) return value;
    if (typeof value === "bigint") return value.toString();
    if (typeof value !== "object") return value;
    if (ArrayBuffer.isView(value))
    {
        return Array.from(value, item => typeof item === "bigint" ? item.toString() : item);
    }
    if (active.has(value))
    {
        throw new TypeError("cyclic class defaults are not JSON-compatible");
    }

    active.add(value);
    try
    {
        if (Array.isArray(value))
        {
            return value.map(item => snapshotSchemaDefault(item, active, type?.itemType));
        }
        if (value instanceof Map)
        {
            return Object.fromEntries(Array.from(value.entries(), ([key, item]) => [
                String(key),
                snapshotSchemaDefault(item, active, type?.valueType)
            ]));
        }
        if (value instanceof Set)
        {
            return Array.from(value, item => snapshotSchemaDefault(item, active, type?.itemType));
        }

        const Constructor = value.constructor;
        const className = typeof Constructor === "function"
            ? CjsSchema.getClassName(Constructor)
            : null;
        if (className)
        {
            const result = { _type: className };
            for (const field of getEffectiveFields(Constructor))
            {
                if (field.type?.runtimeOnly === true || findValuesDeclaration(Constructor, field.name)?.type?.runtimeOnly === true) continue;
                let fieldValue = value[field.name];
                if (fieldValue === undefined)
                {
                    fieldValue = defaultValueForCarbonField(field);
                }
                result[field.name] = snapshotSchemaDefault(fieldValue, active, field.type);
            }
            return result;
        }

        const result = {};
        for (const key of Object.keys(value))
        {
            const field = getRuntimeValueField(value, key, type);
            if (field?.type?.runtimeOnly === true) continue;
            result[key] = snapshotSchemaDefault(value[key], active, field?.type ?? (type?.kind === "map" ? type.valueType : null));
        }
        return result;
    }
    finally
    {
        active.delete(value);
    }
}

function expandDefaultValue(value, declaredType, defaultValue, path)
{
    if (value === null || value === undefined) return value;
    if (typeof value === "bigint") return value.toString();
    if (typeof value !== "object") return value;
    if (ArrayBuffer.isView(value))
    {
        return Array.from(value, item => typeof item === "bigint" ? item.toString() : item);
    }

    const kind = declaredType?.kind || null;
    const itemType = declaredType?.itemType || null;
    if (Array.isArray(value))
    {
        return value.map((item, index) => expandDefaultValue(
            item,
            kind === "list" || kind === "array" || kind === "set" ? itemType : null,
            undefined,
            `${path}[${index}]`
        ));
    }
    if (value instanceof Set)
    {
        return Array.from(value, (item, index) => expandDefaultValue(
            item,
            itemType,
            undefined,
            `${path}[${index}]`
        ));
    }
    if (value instanceof Map)
    {
        const result = {};
        for (const [key, item] of value)
        {
            result[String(key)] = expandDefaultValue(
                item,
                declaredType?.valueType || null,
                undefined,
                `${path}.${String(key)}`
            );
        }
        return result;
    }

    if (Object.hasOwn(value, "_ref"))
    {
        return cloneDefaultValue(value);
    }

    if (typeof value._type === "string" && value._type.trim())
    {
        const Constructor = CjsSchema.getConstructor(value._type.trim());
        if (!Constructor)
        {
            throw new TypeError(`${path} names unknown _type "${value._type.trim()}".`);
        }
        return expandSchemaObject(value, Constructor, path);
    }

    if ((kind === "list" || kind === "array" || kind === "set") && isPlainObject(value))
    {
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [
            key,
            expandDefaultValue(item, itemType, undefined, `${path}.${key}`)
        ]));
    }
    if (kind === "map" && isPlainObject(value))
    {
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [
            key,
            expandDefaultValue(item, declaredType?.valueType || null, undefined, `${path}.${key}`)
        ]));
    }

    const declaredClass = resolveDeclaredConstructor(declaredType);
    if (declaredClass)
    {
        return expandSchemaObject(value, declaredClass, path);
    }

    if (isPlainObject(defaultValue))
    {
        return mergePlainDefaults(defaultValue, value, path);
    }

    const result = {};
    for (const [key, item] of Object.entries(value))
    {
        result[key] = expandDefaultValue(item, null, undefined, `${path}.${key}`);
    }
    return result;
}

function expandSchemaObject(values, Constructor, path)
{
    if (!isPlainObject(values))
    {
        throw new TypeError(`${path} must be a plain object.`);
    }

    const result = cloneDefaultValue(getDefaultsTemplate(Constructor));
    const schema = CjsSchema.getSchema(Constructor);
    for (const key of Object.keys(values))
    {
        const field = findValuesDeclaration(Constructor, key, true) || schema.byName.get(key);
        if (field?.type?.runtimeOnly === true) continue;
        const item = values[key];
        if (key === "_type" || key === "_id" || key === "_ref")
        {
            result[key] = cloneDefaultValue(item);
            continue;
        }

        result[key] = expandDefaultValue(
            item,
            field?.type || null,
            result[key],
            `${path}.${key}`
        );
    }
    return result;
}

function resolveDeclaredConstructor(type)
{
    if (typeof type === "function") return type;
    let className = null;
    if (typeof type === "string")
    {
        className = type;
    }
    else if (type && typeof type === "object")
    {
        if (["rootRef", "root"].includes(type.kind))
        {
            className = type.className || null;
        }
    }
    return typeof className === "function" ? className : className ? CjsSchema.getConstructor(className) : null;
}

function mergePlainDefaults(defaults, values, path)
{
    const result = cloneDefaultValue(defaults);
    for (const [key, item] of Object.entries(values))
    {
        result[key] = expandDefaultValue(item, null, result[key], `${path}.${key}`);
    }
    return result;
}

function cloneDefaultValue(value)
{
    if (value === null || value === undefined) return value;
    if (Array.isArray(value)) return value.map(cloneDefaultValue);
    if (value && typeof value === "object")
    {
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [
            key,
            cloneDefaultValue(item)
        ]));
    }
    return value;
}

function deepFreezeDefaultValue(value, seen = new WeakSet())
{
    if (!value || typeof value !== "object" || seen.has(value)) return value;
    seen.add(value);
    for (const item of Object.values(value)) deepFreezeDefaultValue(item, seen);
    return value;
}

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
function describeDecorator(decorator, namespace, value)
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
function getDecoratorMetadata(candidate)
{
    return typeof candidate === "function" ? candidate[DECORATOR_METADATA] || null : null;
}

function settingDecorator(name, { applies = SETTING_APPLIES.ALWAYS, enum: enumType = null, values = null, category = null } = {})
{
    if (typeof name !== "string" || !name)
    {
        throw new TypeError("meta.setting requires a setting name.");
    }
    if (!Object.values(SETTING_APPLIES).includes(applies))
    {
        throw new TypeError(`meta.setting "${name}": applies must be meta.setting.ALWAYS, CREATE or LOAD.`);
    }
    if (enumType !== null && values !== null)
    {
        throw new TypeError(`meta.setting "${name}": give enum or values, not both.`);
    }
    if (values !== null && !Array.isArray(values))
    {
        throw new TypeError(`meta.setting "${name}": values must be an array.`);
    }
    if (category !== null)
    {
        category = typeof category === "string" ? [ category ] : category;
        if (!Array.isArray(category) || !category.length || category.some(entry => typeof entry !== "string" || !entry))
        {
            throw new TypeError(`meta.setting "${name}": category must be a non-empty string or array of strings.`);
        }
        category = Object.freeze([ ...category ]);
    }
    const carbon = CARBON_SETTING_NAMES.has(name);
    const value = { name, applies, enum: enumType, values, carbon, category };

    return describeDecorator(function schemaSettingDecorator(_, context)
    {
        if (context?.kind !== "field" || !context.static)
        {
            throw new TypeError(`meta.setting "${name}" only describes a static class field.`);
        }

        // A static field's returned initializer runs once, at class
        // definition, with the class as `this`.
        return function initializeSetting(initialValue)
        {
            // The same class loaded twice (two bundles) describes it again;
            // the later copy is the one in use. A second field is a mistake.
            const entry = { name, owner: this, key: context.name, applies, enum: enumType, values, carbon, category };
            const index = SETTINGS.findIndex(existing => existing.name === name);
            if (index >= 0 && SETTINGS[index].key !== entry.key)
            {
                throw new TypeError(`meta.setting "${name}" is described on two fields.`);
            }
            if (index >= 0) SETTINGS[index] = entry;
            else SETTINGS.push(entry);
            getOrCreateClassSchema(this).settings.push(entry);
            return initialValue;
        };
    }, "setting", value);
}

/** A struct list names its item class by its registered name, resolved at read time. */
function requireClassName(name)
{
    if (typeof name !== "string" || !name.trim()) throw new TypeError("type.structList requires a registered class name.");
    return name.trim();
}

/** Retains all namespaces in both Stage-3 and imperative field declarations. */
function combinedFieldDecorator(definition)
{
    const parts = Object.entries(definition).map(([namespace, value]) => ({ namespace, value }));
    // An attribute or property row applies as one unit, exposure first, behind a marker that says how many parts it holds: a second
    // row on the same member then registers its own exposed name instead of replacing the first (decorator-upgrade.md § 00).
    const applied = isRowExposure(definition.exposure)
        ? [ { namespace: "row", value: { count: parts.length, index: definition.declaration?.index !== undefined } }, ...parts.filter(part => part.namespace === "exposure"), ...parts.filter(part => part.namespace !== "exposure") ]
        : parts;
    const decorators = applied.map(({namespace, value}) => fieldDecorator(namespace, value));
    const combined = (target, context) =>
    {
        const initializers = decorators.map(decorator => decorator(target, context)).filter(value => typeof value === "function");
        if (initializers.length) return function (value)
        {
            for (const initialize of initializers) value = initialize.call(this, value);
            return value;
        };
    };
    Object.defineProperty(combined, DECORATOR_METADATA, { value: { parts } });
    return combined;
}

function fieldDecorator(namespace, value)
{
    return describeDecorator(function schemaFieldDecorator(targetOrValue, contextOrFieldName)
    {
        if (contextOrFieldName && typeof contextOrFieldName === "object")
        {
            const context = contextOrFieldName;

            // A getter, setter or accessor declares a live property. Its metadata is
            // recorded at definition like a field's, and it has no initial value
            // to capture.
            if (context.kind === "getter" || context.kind === "setter" || context.kind === "accessor")
            {
                if (namespace === "edit" && hasStage3Namespace(context, "property")) RejectPropertyFlags(context.name);
                recordStage3FieldMetadata(context, namespace, value);
                return undefined;
            }
            if (context.kind !== "field") throw new TypeError("CjsSchema decorators only support class fields and accessors.");
            // Recorded once, here; registration (`define`) replays it. A
            // decorator costs nothing per instance: no initializer is returned.
            recordStage3FieldMetadata(context, namespace, value);
            return undefined;
        }

        const Constructor = targetOrValue?.constructor;
        if (!Constructor || !contextOrFieldName)
        {
            throw new TypeError("CjsSchema field decorators require a class field target.");
        }

        defineFieldMetadata(Constructor, contextOrFieldName, namespace, value);
    }, namespace, value);
}

/**
 * meta.define / blue.define: a decorator for a class name or definition, or -
 * given a constructor - the explicit registration for a class without
 * decorators. `blue` stamps the class as Carbon's. Unexposed Carbon identity
 * remains in `carbon`; extra and modelled-on donors live in class JSDoc.
 *
 * @param {Function|string|object} definitionOrConstructor Constructor, class name or definition.
 * @param {string|object} [definition] The definition, with a constructor.
 * @param {boolean} carbon Whether the class is Carbon's.
 * @returns {Function|typeof CjsSchema} A class decorator, or CjsSchema after an explicit registration.
 */
function defineEntry(definitionOrConstructor, definition, carbon)
{
    // An exposure bag (decorator-upgrade.md § 000a): `meta.define(bag)` is ours, the Carbon form is `be.define(bag)`.
    if (isExposureBag(definitionOrConstructor)) return exposureBagDecorator(definitionOrConstructor, carbon);
    if (typeof definitionOrConstructor === "function")
    {
        const Constructor = definitionOrConstructor;
        // The class first, for a class written without decorator syntax: its bag applies as the decorator would.
        if (isExposureBag(definition) && (definition.members?.length || definition.interfaces || definition.inherit || definition.chainTo))
        {
            exposureBagDecorator(definition, carbon)(Constructor);
            return CjsSchema;
        }
        defineClassMetadata(Constructor, normalizeClassDefinition(Constructor, withCarbonStamp(definition, carbon)));
        return CjsSchema;
    }
    return classDefinitionDecorator(withCarbonStamp(definitionOrConstructor, carbon));
}

/** Adds the legacy Carbon stamp without storing tooling-only donor comments. */
function withCarbonStamp(definition, carbon)
{
    const result = typeof definition === "string" ? { name: definition } : { ...(definition || {}) };
    if (carbon) result.blue = true;
    return result;
}

function classDefinitionDecorator(definition)
{
    return function schemaClassDefinitionDecorator(value, context)
    {
        if (context && typeof context === "object")
        {
            if (context.kind !== "class") throw new TypeError("CjsSchema type.define only supports classes.");
            const normalized = normalizeClassDefinition(value, definition);
            registerStage3FieldMetadata(value, context.metadata);
            defineClassMetadata(value, normalized);
            return;
        }

        if (typeof value !== "function")
        {
            throw new TypeError("CjsSchema type.define requires a class constructor.");
        }

        defineClassMetadata(value, normalizeClassDefinition(value, definition));
    };
}

function hiddenInheritedFieldsDecorator(fieldNames)
{
    return function schemaHiddenInheritedFieldsDecorator(value, context)
    {
        if (context && typeof context === "object")
        {
            if (context.kind !== "class") throw new TypeError("CjsSchema.hideInherited only supports classes.");
            registerStage3FieldMetadata(value, context.metadata);
        }
        else if (typeof value !== "function")
        {
            throw new TypeError("CjsSchema.hideInherited requires a class constructor.");
        }

        defineHiddenInheritedFields(value, fieldNames);
    };
}

function assertContextFirstMethod(fn, methodName)
{
    if (typeof fn !== "function")
    {
        return;
    }

    // Arity is the contract and holds in any build: a contextual method that
    // takes nothing cannot have been given a context.
    if (fn.length < 1)
    {
        throw new TypeError(
            `CjsSchema.carbon.contextual method "${String(methodName)}" must take a context as its first parameter.`
        );
    }

    // Parameter spelling is checked by lint_source_style against authored
    // source. Runtime reflection cannot distinguish a renamed parameter from
    // an incorrectly authored one, including minified names longer than two
    // letters or defaults which still contain readable property names.

}

function methodDecorator(namespace, value)
{
    return describeDecorator(function schemaMethodDecorator(targetOrValue, contextOrMethodName)
    {
        if (contextOrMethodName && typeof contextOrMethodName === "object")
        {
            const context = contextOrMethodName;
            if (context.kind !== "method") throw new TypeError("CjsSchema method decorators only support class methods.");

            // As for fields: recorded once, replayed by registration.
            recordStage3MethodMetadata(context, namespace, value);
            return;
        }

        const Constructor = typeof targetOrValue === "function" ? targetOrValue : targetOrValue?.constructor;
        if (!Constructor || !contextOrMethodName)
        {
            throw new TypeError("CjsSchema method decorators require a class method target.");
        }

        defineMethodMetadata(Constructor, contextOrMethodName, namespace, value);
    }, namespace, value);
}

/**
 * `meta.abstract` / `blue.abstract`: describes the method with `parts` and
 * installs the generated throwing body (compose/abstract.js) in its place.
 * Usable as a 2022-03 method decorator, through `CjsSchema.decorateMethod`,
 * and as data in a `define({ methods })` entry, where registration installs
 * the body (`defineClassMetadata`).
 *
 * @param {Array<{namespace: string, value: object}>} parts The metadata it records.
 * @returns {Function} The decorator.
 */
function abstractDecorator(parts)
{
    const describers = parts.map(({ namespace, value }) => methodDecorator(namespace, value));
    const decorator = function schemaAbstractDecorator(targetOrValue, contextOrMethodName)
    {
        // Above a class it marks the class abstract: Blue refuses to construct it (BLUE_REGISTER_ABSTRACT_CLASS). The registry entry is
        // chosen when the class registers, so this sits below the class's identity decorator, like attribute and property rows.
        if ((contextOrMethodName && typeof contextOrMethodName === "object" && contextOrMethodName.kind === "class")
            || (contextOrMethodName === undefined && typeof targetOrValue === "function"))
        {
            RejectAfterRegistration(targetOrValue, "abstract class marker");
            getOrCreateClassSchema(targetOrValue).abstract = true;
            SCHEMA_GENERATION += 1;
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

function memberDecorator(namespace, value)
{
    const forMethods = methodDecorator(namespace, value);
    const forFields = fieldDecorator(namespace, value);
    return describeDecorator(function schemaMemberDecorator(targetOrValue, contextOrMemberName)
    {
        if (contextOrMemberName && typeof contextOrMemberName === "object")
        {
            if (contextOrMemberName.kind === "class")
            {
                classStateMetadata(targetOrValue, namespace, value);
                return;
            }
            return [ "field", "getter", "setter", "accessor" ].includes(contextOrMemberName.kind)
                ? forFields(targetOrValue, contextOrMemberName)
                : forMethods(targetOrValue, contextOrMemberName);
        }

        if (typeof targetOrValue === "function" && contextOrMemberName === undefined)
        {
            classStateMetadata(targetOrValue, namespace, value);
            return;
        }

        // Legacy (non-2023-11) path: a method target resolves to a function
        // on the prototype; anything else is treated as a field.
        return targetOrValue && contextOrMemberName && typeof findPropertyDescriptor(targetOrValue, contextOrMemberName)?.value === "function"
            ? forMethods(targetOrValue, contextOrMemberName)
            : forFields(targetOrValue, contextOrMemberName);
    }, namespace, value);
}

/** Finds an accessor without evaluating it. */
function findPropertyDescriptor(target, key)
{
    for (let current = target; current; current = Object.getPrototypeOf(current))
    {
        const descriptor = Object.getOwnPropertyDescriptor(current, key);
        if (descriptor) return descriptor;
    }
    return null;
}

function declarationDecorator(role, name, options = {})
{
    const declaration = { role };
    if (name !== undefined) declaration.name = name;
    if (Object.hasOwn(options, "index")) declaration.index = options.index;
    validateDeclaration({ name: name === undefined ? "<field>" : name, key: "<field>", ...declaration });
    return fieldDecorator("declaration", declaration);
}

/**
 * The record behind `be.mapProperty*` / `meta.mapProperty*`: Carbon's `MAP_PROPERTY`,
 * `MAP_PROPERTY_READONLY` and `MAP_PROPERTY_PERSISTED`
 * (blueexposure/include/BlueExposureMacrosPython.h:182-230). Each builds a
 * `VarEntry` with no storage (offset and size 0), the getter and setter
 * pointers, and flags the macro fixes (BlueTypes.h:321-337).
 *
 * It decorates the getter of a get/set pair whose bodies call the class's
 * Get/Set methods. The exposed name defaults to the accessor key; the type is
 * declared with `type.*` (C++ infers it from the getter's return type, JS
 * cannot). The flags are never written: a pair is READWRITE, a getter alone
 * READ, and `persisted` adds PERSIST. `registerDeclaredProperties` derives
 * them when the class registers, and the flag decorators refuse a property.
 *
 * @param {string} [name] Exposed name, when it differs from the accessor key.
 * @param {{persisted?: boolean}} [options] `persisted`: `MAP_PROPERTY_PERSISTED`.
 * @param {boolean} carbon Whether the row is Carbon's (`be.mapProperty*`).
 * @returns {Function} The getter decorator.
 */
function propertyDecorator(name, options = {}, carbon)
{
    if (!options || typeof options !== "object") throw new TypeError("property options must be an object.");
    for (const option of Object.keys(options))
    {
        if (option !== "persisted") throw new TypeError(`property takes only { persisted }, not "${option}".`);
    }
    if (Object.hasOwn(options, "persisted") && typeof options.persisted !== "boolean")
    {
        throw new TypeError("property persisted must be a boolean.");
    }

    const definition = {
        declaration: getDecoratorMetadata(declarationDecorator("property", name)).value,
        property: { persisted: options.persisted === true }
    };
    if (carbon) definition.carbon = { member: true };
    const combined = combinedFieldDecorator(definition);

    // Stage-3 decorators see the getter; `decorateField` and `define({ fields })`
    // name an accessor key, and `registerDeclaredProperties` checks it has a getter.
    const decorator = function schemaPropertyDecorator(target, context)
    {
        if (context && typeof context === "object" && context.kind !== "getter")
        {
            throw new TypeError("property decorates a getter; a writable property also has a setter.");
        }
        if (context && typeof context === "object" && hasStage3Namespace(context, "edit")) RejectPropertyFlags(context.name);
        return combined(target, context);
    };
    Object.defineProperty(decorator, DECORATOR_METADATA, { value: getDecoratorMetadata(combined) });
    return decorator;
}

/**
 * A property's flags come from its accessors and `persisted`
 * (BlueExposureMacrosPython.h:182-230 fixes them per macro), so a separate
 * flag decorator on one is refused where it is written. An accessor with
 * flags and no property declaration is an attribute whose storage is the
 * accessor path (Tr2SkinnedObject's m_lod members), which keeps its flags.
 *
 * @param {string|symbol} key Accessor key.
 * @throws {TypeError} Always.
 */
function RejectPropertyFlags(key)
{
    throw new TypeError(
        `"${String(key)}" is a property: its flags are derived. Declare it with be.mapProperty* or ` +
        "meta.mapProperty* alone (mapProperty is READWRITE, ReadOnly READ, Persisted adds PERSIST)."
    );
}

/** Whether this class's decorators already recorded `namespace` for the decorated key. */
function hasStage3Namespace(context, namespace)
{
    const metadata = context?.metadata;
    if (!metadata || !Object.prototype.hasOwnProperty.call(metadata, STAGE3_FIELD_METADATA)) return false;
    return metadata[STAGE3_FIELD_METADATA].some(field => field.name === context.name && field.namespace === namespace);
}

/**
 * Completes a class's own property declarations when it registers: records
 * the getter and setter, as `VarEntry::mGetProperty`/`mSetProperty` do
 * (BlueTypes.h:335-337), and derives the macro's flags from them - READWRITE
 * for a pair, READ for a getter alone, PERSIST added by `persisted`
 * (BlueExposureMacrosPython.h:182-230). Flags written on a property are
 * refused. An accessor with flags and no property declaration is an attribute
 * over the accessor path and keeps them; one with other metadata and neither
 * must be declared.
 *
 * @param {Function} Constructor Class whose own declarations are completed.
 * @throws {TypeError} For an undeclared exposed accessor, a missing getter, or a persisted getter alone.
 */
function registerDeclaredProperties(Constructor)
{
    const schema = CLASS_SCHEMA.get(Constructor);
    if (!schema) return;

    for (const record of schema.declarations)
    {
        const { entry } = record;
        if (entry.role !== "property" || entry.declaringClass !== Constructor) continue;
        const where = `${schema.className || "<unregistered>"}.${String(entry.key)}`;

        if (!entry.property)
        {
            if (entry.edit !== undefined) continue;
            const exposed = Object.keys(entry).filter(namespace =>
                ![ "name", "key", "role", "index", "declaringClass", "impl" ].includes(namespace));
            if (!exposed.length) continue;
            throw new TypeError(`${where} is an accessor with ${exposed.join(", ")} metadata; declare it with be.mapProperty* or meta.mapProperty*, or map it as an attribute.`);
        }

        // The getter is recorded by the first pass; flags present before it were written.
        if (!entry.property.getter && entry.edit !== undefined) RejectPropertyFlags(entry.key);

        // The accessor may be inherited: a subclass's own table can map a base's property (be.mapProperty* above the class).
        const descriptor = findPropertyDescriptor(Constructor.prototype, entry.key);
        if (!descriptor || typeof descriptor.get !== "function") throw new TypeError(`${where}: a property needs a getter.`);
        if (entry.property.persisted && typeof descriptor.set !== "function")
        {
            throw new TypeError(`${where}: MAP_PROPERTY_PERSISTED takes a setter; a getter alone is READ only.`);
        }
        if (Object.hasOwn(entry, "index")) throw new TypeError(`${where}: a property has no storage index.`);

        const macro = entry.exposure?.macro;
        if (macro && macro !== "MAP_PROPERTY_READONLY" && typeof descriptor.set !== "function")
            throw new TypeError(`${where}: ${macro} requires a setter.`);
        const setter = macro === "MAP_PROPERTY_READONLY" ? null : descriptor.set || null;
        entry.property = { ...entry.property, getter: descriptor.get, setter };
        entry.edit = { read: true, ...(setter ? { write: true } : {}), ...(entry.property.persisted ? { persist: true } : {}) };
    }
    refreshLegacyFields(schema);
}

function validateDeclaration(entry)
{
    for (const key of [ "name", "key" ])
    {
        if (typeof entry[key] !== "string" || !entry[key].trim())
        {
            throw new TypeError(`CjsSchema declaration ${key} must be a non-empty string.`);
        }
    }
    if (entry.role !== "member" && entry.role !== "property")
    {
        throw new TypeError('CjsSchema declaration role must be "member" or "property".');
    }
    if (Object.hasOwn(entry, "index") && (!Number.isSafeInteger(entry.index) || entry.index < 0))
    {
        throw new TypeError("CjsSchema declaration index must be a nonnegative safe integer.");
    }
    return entry;
}

function inferredDeclarationRole(Constructor, key, kind)
{
    if (kind) return [ "getter", "setter", "accessor" ].includes(kind) ? "property" : "member";
    // A class field may shadow an inherited accessor. Only an accessor owned
    // by this class establishes its role without an explicit declaration.
    const descriptor = Object.getOwnPropertyDescriptor(Constructor.prototype, key);
    return descriptor && (descriptor.get || descriptor.set) ? "property" : "member";
}

function declarationIdentity(entry)
{
    return JSON.stringify([ entry.key, entry.name, Object.hasOwn(entry, "index") ? entry.index : null ]);
}

function declarationMap(schema, role)
{
    return role === "member" ? schema.membersByIdentity : schema.propertiesByIdentity;
}

function applyDeclarationNamespace(entry, namespace, value)
{
    if (namespace === "type") RejectRetiredTypeKinds(value);
    if (namespace === "declaration")
    {
        for (const key of [ "name", "role", "index" ])
        {
            if (Object.hasOwn(value, key)) entry[key] = value[key];
        }
    }
    else if (namespace === "exposure" && value?.origin === "ours" && typeof entry.exposure?.macro === "string")
    {
        // Our flags merge into Carbon's row without replacing Carbon's own, whichever was applied first.
        entry.exposure = { ...mergeNamespace(entry.exposure, value), flags: entry.exposure.flags };
    }
    else
    {
        entry[namespace] = mergeNamespace(entry[namespace], value);
    }

    // A row with Carbon's macro stays Carbon's when our flags merge into it, in either order.
    if (namespace === "exposure" && typeof entry.exposure?.macro === "string" && Object.hasOwn(entry.exposure, "origin"))
    {
        const { origin, ...carbon } = entry.exposure;
        entry.exposure = carbon;
    }
    return validateDeclaration(entry);
}

/** Kinds renamed to Carbon's var types: IROOTPTR is rootRef, IROOTWEAKREF is rootWeak. */
const RETIRED_TYPE_KINDS = new Map([ [ "model", "rootRef" ], [ "objectRef", "rootRef" ], [ "weakRef", "rootWeak" ] ]);

/**
 * Refuses a retired kind anywhere in a type descriptor, so a stale spelling
 * fails where its class is declared rather than reading as an unknown kind.
 *
 * @param {*} type A type descriptor, or a collection's item or value type.
 * @throws {TypeError} When a retired kind is used.
 */
function RejectRetiredTypeKinds(type)
{
    const kind = typeof type === "string" ? type : type?.kind;
    const replacement = RETIRED_TYPE_KINDS.get(kind);
    if (replacement) throw new TypeError(`type kind "${kind}" is retired; Carbon's name is "${replacement}".`);
    if (!type || typeof type !== "object") return;
    RejectRetiredTypeKinds(type.itemType);
    RejectRetiredTypeKinds(type.valueType);
}

/** An array that only hosts indexed rows has no declaration of its own: its elements do. */
function isIndexHostOnly(schema, record)
{
    return record.legacy && !record.entry.exposure && !record.entry.edit
        && schema.declarations.some(other => other.isAlias && other.entry.index !== undefined && other.entry.key === record.entry.key);
}

/** The compatibility view retains JS-key lookup and never serves native readers. */
function refreshLegacyFields(schema)
{
    schema.fields = schema.declarations.filter(record => record.legacy && !isIndexHostOnly(schema, record)).map(({ entry }) =>
    {
        const field = { name: entry.key };
        for (const [ namespace, value ] of Object.entries(entry))
        {
            if ([ "name", "key", "role", "index", "declaringClass" ].includes(namespace)) continue;
            field[namespace] = value;
        }
        return field;
    });
    schema.fieldsByName = new Map(schema.fields.map(field => [ field.name, field ]));
}

/** Whether an exposure record is one of Carbon's attribute or property rows. Our own `meta.mapAttribute` flags merge into the Carbon row instead. */
function isRowExposure(exposure)
{
    return Boolean(exposure) && typeof exposure.macro === "string" && /^MAP_(ATTRIBUTE|PROPERTY)/.test(exposure.macro);
}

/**
 * A second row on a member that already has one registers its own declaration: the same key under its own exposed name, with its own
 * flags and exposure. Type, enum and ui come from the member's first row when the class is sealed. The parts of the row follow its marker.
 *
 * @param {object} schema The class schema.
 * @param {string} fieldName The member's JS key.
 * @param {string} namespace The part's namespace.
 * @param {*} value The part's value.
 * @returns {boolean} True when the part belonged to a second row and was applied to it.
 */
function applyRowPart(schema, Constructor, fieldName, namespace, value)
{
    const row = schema.rowState;
    if (!row || row.remaining <= 0 || row.key !== fieldName) return false;
    row.remaining -= 1;
    if (namespace === "exposure" && row.alias === null)
    {
        const base = schema.legacyDeclarationsByKey.get(fieldName);
        // An indexed row is always its own declaration: it names one element of the member's array.
        if (row.index || (base && isRowExposure(base.entry.exposure)))
        {
            row.alias = { entry: { name: fieldName, key: fieldName, role: base?.entry.role ?? "member", declaringClass: Constructor }, aliasOf: base ?? null };
        }
    }
    if (!row.alias) return false;
    applyDeclarationNamespace(row.alias.entry, namespace, value);
    if (row.remaining === 0)
    {
        const { entry, aliasOf } = row.alias;
        const identity = declarationIdentity(entry);
        const map = declarationMap(schema, entry.role);
        if (map.has(identity)) throw new TypeError(`CjsSchema has duplicate ${entry.role} declaration "${entry.name}" for ${entry.key}.`);
        const record = { entry, legacy: false, aliasOf, isAlias: true };
        // Stacked decorators run nearest-first, so a row written above the member lands before it, and before the rows between. A bag
        // applies its rows in its own order, so a later row lands after the member's earlier ones. Both are source order, which is the
        // order of Carbon's rows.
        const sameKey = candidate => candidate === aliasOf || (candidate.isAlias && candidate.entry.key === entry.key);
        if (schema.rowsInSourceOrder)
        {
            const last = schema.declarations.findLastIndex(sameKey);
            if (last < 0) schema.declarations.push(record);
            else schema.declarations.splice(last + 1, 0, record);
        }
        else
        {
            const first = schema.declarations.find(candidate => candidate.isAlias && candidate.entry.key === entry.key) ?? aliasOf;
            const at = first ? schema.declarations.indexOf(first) : -1;
            if (at < 0) schema.declarations.push(record);
            else schema.declarations.splice(at, 0, record);
        }
        map.set(identity, record);
        schema.rowState = null;
        refreshLegacyFields(schema);
        SCHEMA_GENERATION += 1;
    }
    return true;
}

function defineFieldMetadata(Constructor, fieldName, namespace, value, options = {})
{
    RejectAfterRegistration(Constructor, `field "${String(fieldName)}"`);
    const schema = getOrCreateClassSchema(Constructor);
    if (namespace === "row")
    {
        schema.rowState = { key: fieldName, remaining: value.count, alias: null, index: Boolean(value.index) };
        return;
    }
    if (applyRowPart(schema, Constructor, fieldName, namespace, value)) return;
    let record = schema.legacyDeclarationsByKey.get(fieldName);
    const before = record?.entry;
    const entry = before ? { ...before } : {
        name: fieldName,
        key: fieldName,
        role: inferredDeclarationRole(Constructor, fieldName, options.kind),
        declaringClass: Constructor
    };
    applyDeclarationNamespace(entry, namespace, value);
    const identity = declarationIdentity(entry);
    const targetMap = declarationMap(schema, entry.role);
    const collision = targetMap.get(identity);
    if (collision && collision !== record)
    {
        throw new TypeError(`CjsSchema has duplicate ${entry.role} declaration "${entry.name}" for ${entry.key}.`);
    }
    if (record)
    {
        declarationMap(schema, before.role).delete(declarationIdentity(before));
        record.entry = entry;
    }
    else
    {
        record = { entry, legacy: true };
        schema.declarations.push(record);
        schema.legacyDeclarationsByKey.set(fieldName, record);
    }
    targetMap.set(identity, record);
    refreshLegacyFields(schema);
    SCHEMA_GENERATION += 1;
}

/** Complete native declarations do not invent a lossy JS-keyed legacy field. */
function defineCanonicalDeclaration(Constructor, definition, role)
{
    RejectAfterRegistration(Constructor, `${role} "${definition.name}"`);
    const schema = getOrCreateClassSchema(Constructor);
    const entry = {
        name: definition.name,
        key: definition.key,
        role,
        declaringClass: Constructor,
        ...(Object.hasOwn(definition, "index") ? { index: definition.index } : {})
    };
    for (const [ namespace, value ] of Object.entries(definition.metadata))
    {
        if ([ "name", "key", "role", "index", "declaringClass" ].includes(namespace))
        {
            throw new TypeError(`CjsSchema ${namespace} is reserved declaration identity, not a metadata namespace.`);
        }
        applyDeclarationNamespace(entry, namespace, value);
    }
    validateDeclaration(entry);
    if (entry.role !== role) throw new TypeError(`CjsSchema ${role} input cannot declare a ${entry.role}.`);
    const map = declarationMap(schema, role);
    const identity = declarationIdentity(entry);
    if (map.has(identity))
    {
        throw new TypeError(`CjsSchema has duplicate ${role} declaration "${entry.name}" for ${entry.key}.`);
    }
    const record = { entry, legacy: false };
    schema.declarations.push(record);
    map.set(identity, record);
    SCHEMA_GENERATION += 1;
}

/** All native occurrences, derived class first; no cross-owner/name merging. */
function getCanonicalDeclarations(Constructor, role)
{
    const schema = CLASS_SCHEMA.get(Constructor);
    if (schema?.registered) return role === "member" ? schema.effectiveMembers : schema.effectiveProperties;
    const hidden = computeHiddenInheritedFieldNames(Constructor);
    const declarations = [];
    for (const current of getSchemaLineage(Constructor).reverse())
    {
        for (const record of CLASS_SCHEMA.get(current).declarations)
        {
            const { entry } = record;
            if (entry.role !== role || hidden.has(entry.key) || isIndexHostOnly(CLASS_SCHEMA.get(current), record)) continue;
            declarations.push(resolveInheritedDeclaration(current, record));
        }
    }
    return declarations;
}

/**
 * A decorated redeclaration of an inherited member starts from the inherited
 * record: each namespace merges key by key (`mergeMemberMetadata`, the rule
 * the legacy fields view already uses), so a subclass restating only
 * `meta.ui.description` keeps the parent's Blue flags, type and group.
 * Identity (name, key, role, index, declaring class) stays the subclass's.
 * Explicit `members`/`properties` declarations are complete and never merge,
 * and the walk takes only the nearest inherited declaration, itself resolved.
 *
 * @param {Function} Owner Class that declared the record.
 * @param {object} record Declaration record `{ entry, legacy }`.
 * @returns {object} The effective declaration.
 */
/** Float vector kinds whose components are float32, for an indexed row on one of them. */
const FLOAT_VECTOR_KINDS = new Set([ "vec2", "vec3", "vec4", "quat", "color" ]);

function resolveInheritedDeclaration(Owner, record)
{
    const { entry } = record;
    if (record.isAlias)
    {
        const host = record.aliasOf ?? CLASS_SCHEMA.get(Owner).legacyDeclarationsByKey.get(entry.key);
        const base = host ? resolveInheritedDeclaration(Owner, host) : {};
        const shared = Object.fromEntries(Object.entries(base).filter(([ namespace ]) =>
            ![ "name", "key", "role", "index", "declaringClass", "edit", "carbon", "exposure", "property", "impl", "mapsInherited" ].includes(namespace)));
        // An indexed row's type is the element type of the array it names; one component of a float vector is a float.
        if (entry.index !== undefined && shared.type?.itemType !== undefined) shared.type = shared.type.itemType;
        else if (entry.index !== undefined && FLOAT_VECTOR_KINDS.has(shared.type?.kind)) shared.type = { kind: "float32" };
        return { ...shared, ...entry };
    }
    if (!record.legacy || (entry.exposure && !entry.mapsInherited)) return entry;
    for (const Parent of getSchemaLineage(Object.getPrototypeOf(Owner)).reverse())
    {
        const inherited = CLASS_SCHEMA.get(Parent).declarations.find(({ entry: candidate }) =>
            candidate.key === entry.key && candidate.role === entry.role && candidate.index === entry.index);
        if (!inherited) continue;
        const merged = mergeMemberMetadata({ ...resolveInheritedDeclaration(Parent, inherited) }, entry);
        merged.name = entry.name;
        return merged;
    }
    return entry;
}

function defineClassMetadata(Constructor, definition)
{
    if (isRegisteredClass(Constructor))
    {
        throw new TypeError(`CjsSchema.define: ${CLASS_SCHEMA.get(Constructor).className} is already registered.`);
    }

    // The decorators recorded this class's members, and those of any ancestor
    // that never registers itself, on the classes' decorator metadata.
    // Consumed here, so the table built below is complete.
    if (!ClassInfo.hasData(Constructor)) new ClassInfo(Constructor, { classId: definition.name });
    const lineage = consumeLineageDecoratorMetadata(Constructor);

    const schema = getOrCreateClassSchema(Constructor);
    if (definition.name)
    {
        schema.className = definition.name;
        // Non-enumerable and own-property, so it neither pollutes exported
        // values nor is mistaken for an inherited name further down the chain.
        Object.defineProperty(Constructor, CJS_CLASS_NAME, {
            value: definition.name,
            configurable: true
        });
    }
    if (definition.struct) schema.structureSize = definition.struct.size;
    if (definition.carbon) schema.carbon = definition.carbon;
    if (definition.blue) schema.blue = true;
    if (definition.interface) schema.interface = true;
    if (Object.hasOwn(definition, "abstract")) schema.abstract = definition.abstract;
    // Ours, not Blue's: what instances can do (CjsGraph.Capability). compileClassInfo hands it to the graph, which checks it.
    if (definition.capabilities !== undefined) schema.capabilities = definition.capabilities;
    if (definition.unused) installUnusedMethods(Constructor, definition, schema);

    for (const field of definition.fields || [])
    {
        defineManualMemberMetadata(Constructor, "fields", field);
    }

    for (const member of definition.members || []) defineCanonicalDeclaration(Constructor, member, "member");
    for (const property of definition.properties || []) defineCanonicalDeclaration(Constructor, property, "property");

    for (const method of definition.methods || [])
    {
        defineManualMemberMetadata(Constructor, "methods", method);
        if (method.impl?.status === "abstract") installAbstractMethod(Constructor.prototype, method.name);
        if (method.impl?.status === "notUsed") unusedMethodDecorator()(Constructor.prototype, method.name);
    }

    // Every declaration is in: the properties among them get their getter,
    // setter and derived flags, here and on unregistered ancestors.
    for (const Class of lineage) registerDeclaredProperties(Class);

    // Before any consumer can copy them (`blue.inherit`), this class's own
    // abstract throwers learn that it declares them.
    claimAbstractMethods(Constructor);

    buildStructureDefinition(schema);
    registerClassMetadata(Constructor, schema);
    sealClassSchema(Constructor, schema);
    // The one compile of the class's ClassInfo, into the object its registration carries.
    compileClassInfo(Constructor);
}

/**
 * Builds a registered class's flattened member table, once: Carbon's
 * `BlueRttiType`, built from the class's `ClassInfo` and cached on it
 * (`blueexposure/BlueClasses.cpp:586-593`). Every later lookup reads it, and
 * any later change to the class's members is an error (`defineMemberMetadata`).
 * The base class registered first, because the subclass's module imports it.
 */
function sealClassSchema(Constructor, schema)
{
    RejectDuplicateExposedNames(Constructor, schema);
    const fields = computeEffectiveFields(Constructor);

    schema.effectiveMembers = getCanonicalDeclarations(Constructor, "member");
    schema.effectiveProperties = getCanonicalDeclarations(Constructor, "property");
    schema.effectiveFields = fields;
    schema.effectiveFieldsByName = new Map(fields.map(field => [ field.name, field ]));
    schema.effectiveMethodsByName = computeEffectiveMethods(Constructor);
    schema.hiddenInheritedAll = computeHiddenInheritedFieldNames(Constructor);
    RejectInvalidBinaryMembers(Constructor, schema);
    schema.registered = true;
    SCHEMA_GENERATION += 1;
}

/**
 * Two attribute rows, or two property rows, under one exposed name on a class are an error, identical or not. An attribute and a property may
 * share a name: Carbon maps both (Tr2FloatParameter `value`, BlueObjectProxy `object`), and that pair is not decided yet.
 *
 * @param {Function} Constructor The class being registered.
 * @param {object} schema Its schema.
 * @throws {TypeError} When two of the class's own declarations share an exposed name.
 */
function RejectDuplicateExposedNames(Constructor, schema)
{
    const seen = new Set();
    // Rows only: a decorated member or property, or a second name on one. Declarations given whole by a define table are not rows.
    for (const { entry, legacy, isAlias } of schema.declarations)
    {
        if (!legacy && !isAlias) continue;
        const macro = entry.exposure?.macro ?? "";
        const identity = `${/^MAP_PROPERTY/.test(macro) ? "property" : /^MAP_ATTRIBUTE/.test(macro) ? "attribute" : entry.role}:${entry.name}`;
        if (seen.has(identity))
        {
            throw new TypeError(`CjsSchema has two rows named "${entry.name}" on ${schema.className}; each exposed name is registered once per class.`);
        }
        seen.add(identity);
    }
}

/**
 * Refuses a `type.binary` member Carbon could not have. Carbon's only
 * binary-block macro always gives PERSISTONLY (BlueExposureMacros.h:157-161),
 * and its readers and writers reach the bytes only through the instance's
 * ICustomPersist (IRootReader.cpp:78-89, IRootWriter.cpp:56-67).
 *
 * @param {Function} Constructor The class being registered.
 * @param {object} schema Its schema, with effective members and fields built.
 * @throws {TypeError} When a binary member is not persistOnly, or the class does not map ICustomPersist.
 */
function RejectInvalidBinaryMembers(Constructor, schema)
{
    const binary = [ ...schema.effectiveMembers, ...schema.effectiveFields ].filter(member => member.type?.binary === true);
    if (!binary.length) return;
    for (const member of binary)
    {
        if (member.edit?.persistOnly !== true)
        {
            throw new TypeError(`${schema.className}.${member.name}: type.binary requires be.mapAttribute(be.PERSISTONLY).`);
        }
    }
    const mapsCustomPersist = [ ...mappedInterfaces(Constructor) ].some(Interface => getRegisteredClassName(Interface) === "ICustomPersist");
    if (!mapsCustomPersist)
    {
        throw new TypeError(`${schema.className}: type.binary requires the class to map ICustomPersist.`);
    }
}

/**
 * A class's method provenance by name, its own merged over its ancestors':
 * an inherited method reports the provenance of the class that declares it.
 *
 * An inherited `abstract` status describes the base's generated thrower. Where
 * the function this class reaches is a real body, the class implements it, as a
 * C++ override of a pure virtual does, so the status is not carried; the
 * override's own state is its JSDoc tag (decorator-upgrade.md § 00).
 */
function computeEffectiveMethods(Constructor)
{
    const byName = new Map();

    for (const current of getSchemaLineage(Constructor))
    {
        for (const method of CLASS_SCHEMA.get(current)?.methods || [])
        {
            const existing = byName.get(method.name);
            byName.set(method.name, mergeMemberMetadata(existing ? { ...existing } : { name: method.name }, method));
        }
    }

    for (const [ name, method ] of byName)
    {
        if (method.impl?.status !== "abstract") continue;
        const value = findPropertyDescriptor(Constructor.prototype, name)?.value ?? Object.getOwnPropertyDescriptor(Constructor, name)?.value;
        if (typeof value !== "function" || isAbstractMethod(value)) continue;
        const { abstract, status, ...impl } = method.impl;
        void abstract; void status;
        if (Object.keys(impl).length) method.impl = impl;
        else delete method.impl;
    }

    return byName;
}

/** Whether a class has registered, which fixes its member table. */
function isRegisteredClass(Constructor)
{
    return CLASS_SCHEMA.get(Constructor)?.registered === true;
}

function defineManualMemberMetadata(Constructor, memberType, definition)
{
    const define = memberType === "methods" ? defineMethodMetadata : defineFieldMetadata;
    for (const [namespace, value] of Object.entries(definition))
    {
        if (namespace === "name") continue;
        define(Constructor, definition.name, namespace, value);
    }
}

function defineMethodMetadata(Constructor, methodName, namespace, value)
{
    defineMemberMetadata(Constructor, "methods", "methodsByName", methodName, namespace, value);
}

function defineMemberMetadata(Constructor, listKey, mapKey, name, namespace, value)
{
    // Fields are flattened into the table registration built, so a late field
    // is refused. Method provenance is not flattened: `getMethod` reads the
    // class's own map, so a late one (an interface's `decorateMethod` calls
    // after its `define`) changes nothing already built.
    if (listKey === "fields") RejectAfterRegistration(Constructor, `field "${String(name)}"`);
    SCHEMA_GENERATION += 1;

    const schema = getOrCreateClassSchema(Constructor);
    let item = schema[mapKey].get(name);

    if (!item)
    {
        item = { name };
        schema[listKey].push(item);
        schema[mapKey].set(name, item);
    }

    item[namespace] = mergeNamespace(item[namespace], value);

    // A method arriving after registration also reaches the class's
    // flattened provenance map (subclasses registered since do not see it).
    if (listKey === "methods" && schema.registered)
    {
        const effective = schema.effectiveMethodsByName.get(name);
        schema.effectiveMethodsByName.set(name, mergeMemberMetadata(effective ? { ...effective } : { name }, item));
        // A method row mapped after define (one above `@be.define`, or an interface's decorateMethod call) enters mPyMethodTable.
        recompileClassInfo(Constructor);
    }
}

function defineHiddenInheritedFields(Constructor, fieldNames)
{
    if (typeof Constructor !== "function")
    {
        throw new TypeError("CjsSchema.hideInherited requires a class constructor.");
    }

    RejectAfterRegistration(Constructor, "hidden inherited fields");
    SCHEMA_GENERATION += 1;

    const Parent = Object.getPrototypeOf(Constructor);
    const inherited = [ ...getCanonicalDeclarations(Parent, "member"), ...getCanonicalDeclarations(Parent, "property") ];
    const inheritedFields = new Set(getEffectiveFields(Parent).map(field => field.name));
    for (const entry of inherited) inheritedFields.add(entry.key);
    const resolvedKeys = new Set();
    // Declared name only: Constructor.name does not survive minification, and a
    // mangled name in an error reads as a real one and sends you chasing it.
    const className = CLASS_SCHEMA.get(Constructor)?.className || "<undeclared>";

    for (const fieldName of fieldNames)
    {
        // Existing callers name JS keys. An exposed name is an alias only when
        // it is not itself a JS key, and then selects every matching key.
        const keys = inheritedFields.has(fieldName)
            ? [ fieldName ]
            : inherited.filter(entry => entry.name === fieldName).map(entry => entry.key);
        if (!keys.length)
        {
            throw new TypeError(
                `CjsSchema.hideInherited cannot hide "${fieldName}" on ${className}: ` +
                "the parent schema does not expose that field."
            );
        }
        for (const key of keys) resolvedKeys.add(key);
    }

    const schema = getOrCreateClassSchema(Constructor);
    for (const key of resolvedKeys) schema.hiddenInherited.add(key);
}

// The state-free transport's import. A declared REFERENCE field - a
// rootRef, or a list or Map of them - treats a non-plain object as the
// reference itself and assigns it, Carbon's IRoot* member.
// The DECLARED TYPE decides that the field holds references; the
// value's class is never inspected. Plain bags, and every other field kind,
// import by value exactly as before.
function importDeclaredValue(value, field)
{
    const type = field.type;
    value = omitRuntimeValues(value, type);
    switch (type?.kind)
    {
        case "rootRef":
            if (isObjectReference(value)) return value;
            break;
        case "list":
        case "array":
            if (Array.isArray(value) && isReferenceType(type.itemType))
            {
                return value.map(item => isObjectReference(item) ? item : cloneCarbonValue(item));
            }
            break;
        case "map":
            if (value instanceof Map && isReferenceType(type.valueType))
            {
                return new Map(Array.from(value, ([ key, item ]) =>
                    [ key, isObjectReference(item) ? item : cloneCarbonValue(item) ]));
            }
            break;
    }
    return normalizeCarbonValue(value, type);
}

// Values select a declaration before applying its runtime-only exclusion.
// Keep this schema-local: schema transports cannot depend on Blue readers.
// A property is selected only when persisted, as IRootReaderBase.getDictionaryDeclarations does.
function findValuesDeclaration(Constructor, name, storage = false)
{
    if (typeof Constructor !== "function") return null;
    const levels = CjsSchema.getExposedDeclarations(Constructor);
    let selected = VALUES_DECLARATIONS.get(levels);
    if (!selected)
    {
        selected = new Map();
        // Along the exposure chain, as the readers select (CjsSchema.getExposedDeclarations).
        for (const level of levels)
        {
            for (const fields of [level.members, level.properties])
            {
                for (const field of fields)
                {
                    if (selected.has(field.name) || !isTransportedDeclaration(field)) continue;
                    selected.set(field.name, field);
                }
            }
        }
        VALUES_DECLARATIONS.set(levels, selected);
    }
    if (selected.has(name)) return selected.get(name);
    if (storage)
    {
        for (const field of selected.values())
        {
            if (field.key === name && field.index === undefined) return field;
        }
    }
    return null;
}

function getRuntimeValueField(value, key, type)
{
    const Constructor = isPlainObject(value)
        ? (typeof value._type === "string" && CjsSchema.getConstructor(value._type)) || resolveDeclaredConstructor(type)
        : value.constructor;
    return findValuesDeclaration(Constructor, key, true);
}

/**
 * Internal reader helper: removes declared runtime fields from plain values.
 * Leaves scalar coercion, live references and unchanged containers untouched.
 * @param {*} value Incoming value.
 * @param {*} type Declared field type.
 * @returns {*} The original value, or a copy with runtime fields omitted.
 */
export function omitRuntimeValues(value, type)
{
    const kind = type?.kind;
    const declared = resolveDeclaredConstructor(type);
    if (!declared && !["array", "list", "map", "set"].includes(kind)) return value;
    if (["array", "list", "set"].includes(kind) && (Array.isArray(value) || value instanceof Set))
    {
        let changed = false;
        const entries = Array.from(value, item => {
            const next = omitRuntimeValues(item, type.itemType);
            changed ||= next !== item;
            return next;
        });
        return changed ? value instanceof Set ? new Set(entries) : entries : value;
    }
    if (kind === "map" && value instanceof Map)
    {
        let changed = false;
        const entries = Array.from(value, ([key, item]) => {
            const next = omitRuntimeValues(item, type.valueType);
            changed ||= next !== item;
            return [key, next];
        });
        return changed ? new Map(entries) : value;
    }
    if (!isPlainObject(value)) return value;
    // cloneCarbonValue treats opaque source-shaped carriers as references.
    if (typeof value._sourceClassName === "string") return value;
    const Constructor = (typeof value._type === "string" && CjsSchema.getConstructor(value._type)) || declared;
    let descriptors = null;
    for (const key of Object.keys(value))
    {
        const field = findValuesDeclaration(Constructor, key, true);
        if (field?.type?.runtimeOnly === true)
        {
            descriptors ||= Object.getOwnPropertyDescriptors(value);
            delete descriptors[key];
            continue;
        }
        const childType = field?.type ?? (kind === "map" ? type.valueType : null);
        if (!hasRuntimeValuesType(childType)) continue;
        const item = value[key];
        const next = omitRuntimeValues(item, childType);
        if (next === item) continue;
        descriptors ||= Object.getOwnPropertyDescriptors(value);
        descriptors[key] = { value: next, writable: true, enumerable: true, configurable: true };
    }
    return descriptors ? Object.create(Object.getPrototypeOf(value), descriptors) : value;
}

function hasRuntimeValuesType(type, seen = new Set())
{
    if (type?.runtimeOnly === true) return true;
    if (["array", "list", "set", "map"].includes(type?.kind))
    {
        return hasRuntimeValuesType(type.valueType ?? type.itemType, seen);
    }
    const Constructor = resolveDeclaredConstructor(type);
    if (!Constructor || seen.has(Constructor)) return false;
    seen.add(Constructor);
    const info = CjsSchema.getSchema(Constructor);
    return [...info.members, ...info.properties].some(field =>
        findValuesDeclaration(Constructor, field.name) === field && hasRuntimeValuesType(field.type, seen));
}

// A declared item type that holds references: a rootRef
// descriptor, or a bare name registered as a class. "string" and "unknown"
// are not registered, so they stay values.
function isReferenceType(type)
{
    if (typeof type === "string") return CjsSchema.getConstructor(type) !== null;
    return type?.kind === "rootRef";
}

// Not a values bag: an object that is neither plain, an array nor a typed
// array. Asks only what the value is made of, never which class built it.
function isObjectReference(value)
{
    return value !== null && typeof value === "object" && !isPlainObject(value)
        && !Array.isArray(value) && !ArrayBuffer.isView(value);
}

/**
 * A class's flattened field records, base first: the table registration built,
 * or for a class that never registered, the lineage merged now.
 */
function getEffectiveFields(Constructor)
{
    const schema = CLASS_SCHEMA.get(Constructor);
    return schema?.registered ? schema.effectiveFields : computeEffectiveFields(Constructor);
}

/** The lineage walk and merge a registered class does once, at `sealClassSchema`. */
function computeEffectiveFields(Constructor)
{
    const ordered = [];
    const byName = new Map();
    const hidden = new Set();

    for (const current of getSchemaLineage(Constructor))
    {
        const schema = CLASS_SCHEMA.get(current);
        for (const field of schema?.fields || [])
        {
            const existing = byName.get(field.name);
            if (existing)
            {
                mergeMemberMetadata(existing, field);
            }
            else
            {
                const merged = mergeMemberMetadata({ name: field.name }, field);
                ordered.push(merged);
                byName.set(field.name, merged);
            }
        }

        for (const fieldName of schema?.hiddenInherited || [])
        {
            hidden.add(fieldName);
        }
    }
    return ordered.filter(field => !hidden.has(field.name));
}

function getHiddenInheritedFieldNames(Constructor)
{
    const schema = CLASS_SCHEMA.get(Constructor);
    return schema?.registered ? schema.hiddenInheritedAll : computeHiddenInheritedFieldNames(Constructor);
}

function computeHiddenInheritedFieldNames(Constructor)
{
    const hidden = new Set();
    for (const current of getSchemaLineage(Constructor))
    {
        for (const fieldName of CLASS_SCHEMA.get(current)?.hiddenInherited || [])
        {
            hidden.add(fieldName);
        }
    }
    return hidden;
}

function getSchemaLineage(Constructor)
{
    const lineage = [];
    let current = Constructor;
    while (typeof current === "function")
    {
        if (CLASS_SCHEMA.has(current)) lineage.push(current);
        current = Object.getPrototypeOf(current);
    }
    return lineage.reverse();
}

function mergeMemberMetadata(target, source)
{
    // New macro rows are complete declarations; legacy decorators still merge. A row above a class (be.map* naming an inherited member) only
    // adds the subclass's exposure to what the member already is, so it keeps the inherited type, state and flags.
    if (source.exposure && !source.mapsInherited) for (const key of Object.keys(target)) if (key !== "name") delete target[key];
    for (const [namespace, value] of Object.entries(source))
    {
        if (namespace === "name") continue;
        const inherited = target[namespace];
        // The subclass's class-level row is Carbon's complete row for what it defines (edit flags, exposure, declaration): it replaces the
        // inherited value instead of overlaying it. What the row does not define (type, state) stays inherited.
        target[namespace] = source.mapsInherited && value !== null && typeof value === "object" && !Array.isArray(value)
            ? { ...value } : mergeNamespace(target[namespace], value);
        // A new declared type replaces the inherited one: its class, items, wrapper, count, nullability, ownership,
        // resource and path facts all belong to the declaration. Two facts of Carbon's exposure row live here too and
        // stay unless restated: `binary`, and `flags` while the value type is the same. Edit-only overrides continue to
        // inherit their original type and its markers.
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
 * The per-class record `getSchema()` returns - the `Be::ClassInfo` analog,
 * named CjsClassInfo (audit ruling 8, 2026-09-05). A typedef rather than an
 * exported class: the record is shared read-only data consumed by tooling as
 * plain JSON; promote to a real class only if facade-era accessors earn it.
 *
 * @typedef {object} CjsClassInfo
 * @property {string|null} className Registered serialized class name.
 * @property {Array<object>} fields Compatibility metadata merged by JS key, base class first.
 * @property {Array<object>} members Stored declarations, derived class first, without name merging.
 * @property {Array<object>} properties Live declarations, derived class first, without name merging.
 * @property {Array<object>} [methods] Method provenance metadata.
 * @property {object} [structureDefinition] Native struct offsets and stride. @impl JavaScript class-info extension.
 * @property {boolean} [abstract] This class's explicit registration policy, never inherited. Existing name registrations may retain another factory.
 */
function buildClassInfo(Constructor, namespaces, resolveEnums = true)
{
    const enrich = resolveEnums ? enrichEnumField : exported => exported;
    const schema = CLASS_SCHEMA.get(Constructor);
    const fields = [];
    const methods = [];

    for (const field of getEffectiveFields(Constructor))
    {
        fields.push(enrich(exportField(field, namespaces), Constructor));
    }

    // Methods are exported from this class only, while fields resolve through
    // the whole lineage above: a subclass's export lists the methods it
    // declares, not those it inherits. Registration consumes each class's own
    // decorator metadata, so the list is the same before and after any instance
    // exists. `getMethod` answers for inherited methods too, from the
    // flattened map registration builds (`computeEffectiveMethods`).
    //
    // Left own-only deliberately: nothing reads .methods off a runtime schema
    // today (tools-core classTool parses source documents, not these), and
    // flattening here changes exported schemas for every decorator-using class
    // in the org.
    for (const method of schema?.methods || [])
    {
        methods.push(exportField(method, namespaces));
    }

    const result = {
        className: CjsSchema.getClassName(Constructor),
        fields,
        members: getCanonicalDeclarations(Constructor, "member").map(entry =>
            enrich(exportCanonicalDeclaration(entry, namespaces), entry.declaringClass)),
        properties: getCanonicalDeclarations(Constructor, "property").map(entry =>
            enrich(exportCanonicalDeclaration(entry, namespaces), entry.declaringClass))
    };

    if (schema?.structureDefinition) result.structureDefinition = schema.structureDefinition;
    // The exposure bag's rows of this class's own level, in Carbon's order (decorator-upgrade.md § 000a).
    if (schema?.exposureRows) result.exposureRows = schema.exposureRows;


    if (schema?.carbon)
    {
        result.carbon = schema.carbon;
    }

    if (schema?.blue)
    {
        result.blue = true;
    }

    if (schema?.unused?.length)
    {
        result.unused = [ ...schema.unused ];
    }

    if (typeof schema?.abstract === "boolean") result.abstract = schema.abstract;
    if (schema?.impl) result.impl = { ...schema.impl };
    if (schema?.interface) result.interface = true;

    if (methods.length) result.methods = methods;

    addSchemaBuckets(result);
    return result;
}


// Kinds that hold many values rather than one. `map` and `set` are included
// because they are iterable collections of the referenced class, same as a list.
const MANY_KINDS = new Set([ "list", "array", "set", "map" ]);

// Kinds that can hold a child model. Bucketing on the KIND rather than on a
// resolvable class reference keeps traversal conservative: `type.object.embed(Class)`
// drops the reference during normalization, and a raw defineField may omit the
// item type, so requiring a reference would silently stop visiting those.
// Scalar and math kinds are excluded, which is where the saving comes from.
const MODEL_KINDS = new Set([
    "root", "rootRef", "rawStruct", "unknown",
    "list", "array", "set", "map"
]);


/**
 * Precompute the answers consumers would otherwise recompute per traversal.
 *
 * Graph walks ask the same two questions of every node - which fields hold
 * child models, which hold resources - and answering them by scanning the field
 * list and type-testing each value costs more than the walk itself. The class
 * cannot change without rebuilding its schema, so this is solved once.
 */
function addSchemaBuckets(schema)
{
    const byName = new Map();
    const children = [];
    const resources = [];

    for (const field of schema.fields)
    {
        byName.set(field.name, field);

        const type = field.type;
        // An undeclared field could hold anything, so it stays traversable.
        const kind = type?.kind;
        if (kind && !MODEL_KINDS.has(kind)) continue;
        // A collection of values (strings, numbers, vectors, matrices) holds no
        // model; an instance-transform array would otherwise cost a visit per
        // matrix. Items naming a class, or an interface nothing registers,
        // stay traversable.
        if (MANY_KINDS.has(kind) && isValueItemType(type.itemType)) continue;

        const entry = { name: field.name, many: MANY_KINDS.has(kind) };

        if (type && resolveFieldClass(type)?.resourceHandlerMode === ResourceHandlerMode.RESOURCE)
        {
            resources.push(entry);
            continue;
        }

        children.push(entry);
    }

    schema.byName = byName;
    schema.children = children;
    schema.resources = resources;
}


// Kinds an item may resolve to that hold no model: every Carbon kind except
// the object-bearing ones and "unknown".
const NON_VALUE_KINDS = new Set([ ...MODEL_KINDS, "unknown", "enum" ]);

/**
 * Whether a collection's declared item type is a value, not an object: a
 * Carbon kind by name ("uint32", "mat4") or a C++ spelling of one
 * ("std::string", "uint32_t"). An unresolved name is not a value - it is
 * usually an interface ("ITr2ValueBinding") whose items are objects.
 */
function isValueItemType(itemType)
{
    if (!itemType) return false;
    if (typeof itemType === "object") return !NON_VALUE_KINDS.has(itemType.kind);
    if (typeof itemType !== "string" || getRegisteredConstructor(itemType)) return false;
    return !NON_VALUE_KINDS.has(getCarbonTypeDefinition(itemType).kind)
        || !NON_VALUE_KINDS.has(inferCarbonTypeFromCpp(itemType).kind);
}


// Only string references survive normalization - type.object.embed(SomeClass) drops
// the reference entirely - so a field can only be bucketed when it names a
// class. The one field in the tree that named nothing was a missing
// declaration, not a deliberate escape.
function resolveFieldClass(type)
{
    const ref = type.className || type.itemType || type.valueType;
    return typeof ref === "string" && ref ? getRegisteredConstructor(ref) : null;
}


function getOrCreateClassSchema(Constructor)
{
    let schema = CLASS_SCHEMA.get(Constructor);
    if (!schema)
    {
        schema = {
            className: null,
            carbon: null,
            unused: null,
            fields: [],
            fieldsByName: new Map(),
            declarations: [],
            legacyDeclarationsByKey: new Map(),
            membersByIdentity: new Map(),
            propertiesByIdentity: new Map(),
            hiddenInherited: new Set(),
            methods: [],
            methodsByName: new Map(),
            settings: []
        };
        CLASS_SCHEMA.set(Constructor, schema);
    }
    return schema;
}

function normalizeHiddenInheritedFields(fieldNames)
{
    if (!Array.isArray(fieldNames) || !fieldNames.length)
    {
        throw new TypeError("CjsSchema.hideInherited requires a non-empty array of field names.");
    }

    const normalized = fieldNames.map((fieldName, index) =>
    {
        if (typeof fieldName !== "string" || !fieldName.trim())
        {
            throw new TypeError(`CjsSchema.hideInherited fieldNames[${index}] must be a non-empty string.`);
        }
        return fieldName.trim();
    });

    return [...new Set(normalized)];
}

function recordStage3FieldMetadata(context, namespace, value)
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
 * Refuses a change to a registered class's members. Registration built the
 * class's table and every subclass's table copied it, so a late change would
 * leave them disagreeing; it must be declared before `define`.
 */
function RejectAfterRegistration(Constructor, what)
{
    const schema = CLASS_SCHEMA.get(Constructor);
    if (!schema?.registered) return;

    throw new TypeError(
        `CjsSchema: ${what} added to ${schema.className} after it registered. ` +
        "Declare members before CjsSchema.define / @type.define runs."
    );
}

function recordStage3MethodMetadata(context, namespace, value)
{
    const metadata = context?.metadata;
    if (!metadata || typeof metadata !== "object") return;

    if (!Object.prototype.hasOwnProperty.call(metadata, STAGE3_METHOD_METADATA))
    {
        Object.defineProperty(metadata, STAGE3_METHOD_METADATA, {
            configurable: false,
            enumerable: false,
            value: [],
            writable: false
        });
    }

    metadata[STAGE3_METHOD_METADATA].push({ name: context.name, isStatic: context.static, namespace, value });
}

/**
 * Consumes the decorator metadata of a class and of every ancestor that has
 * not registered, base first, so a class registering below an unregistered
 * base still carries the base's members.
 *
 * @param {Function} Constructor The class being defined.
 * @returns {Array<Function>} The class and its consumed ancestors, base first.
 */
function consumeLineageDecoratorMetadata(Constructor)
{
    const pending = [];
    let current = Constructor;

    while (typeof current === "function" && current !== Function.prototype)
    {
        if (current !== Constructor && isRegisteredClass(current)) break;
        pending.push(current);
        current = Object.getPrototypeOf(current);
    }

    for (const Class of pending.reverse())
    {
        const metadata = Object.prototype.hasOwnProperty.call(Class, DECORATOR_METADATA_KEY) ? Class[DECORATOR_METADATA_KEY] : null;
        registerStage3FieldMetadata(Class, metadata);
    }
    return pending;
}

function registerStage3FieldMetadata(Constructor, metadata)
{
    if (!metadata || typeof metadata !== "object") return;
    if (CONSUMED_DECORATOR_METADATA.has(metadata)) return;
    CONSUMED_DECORATOR_METADATA.add(metadata);

    if (Object.prototype.hasOwnProperty.call(metadata, STAGE3_METHOD_METADATA))
    {
        for (const method of metadata[STAGE3_METHOD_METADATA])
        {
            defineMethodMetadata(Constructor, method.name, method.namespace, method.value);
        }
    }

    if (!Object.prototype.hasOwnProperty.call(metadata, STAGE3_FIELD_METADATA)) return;

    for (const field of metadata[STAGE3_FIELD_METADATA])
    {
        defineFieldMetadata(Constructor, field.name, field.namespace, field.value, { kind: field.kind });
    }
}

function normalizeClassDefinition(Constructor, definition)
{
    if (typeof definition === "string")
    {
        definition = { name: definition };
    }

    const result = { ...(definition || {}) };
    // A definition names its class with `name`, as an exposure bag does (graph plan step 22).
    if (Object.hasOwn(result, "className")) throw new TypeError("CjsSchema.define takes name, not className.");
    if (typeof result.name !== "string" || !result.name.trim())
    {
        throw new TypeError("CjsSchema.define requires an explicit non-empty name.");
    }
    result.name = result.name.trim();
    if (Object.hasOwn(result, "abstract") && typeof result.abstract !== "boolean")
    {
        throw new TypeError("CjsSchema.define abstract must be a boolean when provided.");
    }
    // A class family and a source class were inventions; nothing reads them.
    if (Object.hasOwn(result, "sourceClass")) throw new TypeError("Class sourceClass is retired; remove it from the define options.");
    if (Object.hasOwn(result, "family")) throw new TypeError("Class family is retired; remove it from the define options.");
    // A class's purpose is prose: it lives in the class JSDoc.
    if (Object.hasOwn(result, "purpose")) throw new TypeError("Class purpose is retired; write it in the class JSDoc.");
    // Native identity is runtime metadata; donors are checked from class JSDoc.
    if (Object.hasOwn(result, "donors") || Object.hasOwn(result, "modelledOn"))
        throw new TypeError("Class donors and modelledOn are retired; use Carbon: or Modelled on: class JSDoc lines.");
    if (result.carbon !== undefined && result.carbon !== null)
    {
        if (Array.isArray(result.carbon))
        {
            if (!result.carbon.length) throw new TypeError("Carbon identities cannot be empty.");
            result.carbon = result.carbon.map(exposureName);
        }
        else result.carbon = exposureName(result.carbon);
    }

    // A class has one name, as a Blue class registers once (BlueClasses.cpp:266-280).
    if (result.aliases !== undefined || result.alias !== undefined) throw new TypeError(`${result.name}: a class has one name; aliases are not a definition key.`);
    result.unused = normalizeUnused(result.unused);
    result.fields = normalizeManualMembers(result.fields, "fields");
    result.members = normalizeCanonicalDeclarations(result.members, "member");
    result.properties = normalizeCanonicalDeclarations(result.properties, "property");
    result.methods = normalizeManualMembers(result.methods, "methods");
    return result;
}

/**
 * `define({ unused })`: Carbon method names the class deliberately does not use.
 *
 * @param {*} unused The declared list.
 * @returns {string[]|null} Trimmed, de-duplicated names, or null.
 */
function normalizeUnused(unused)
{
    if (unused === undefined || unused === null) return null;
    if (!Array.isArray(unused)) throw new TypeError("CjsSchema.define unused must be an array of Carbon method names.");
    const names = [];
    for (const name of unused)
    {
        if (typeof name !== "string" || !name.trim())
            throw new TypeError("CjsSchema.define unused entries must be non-empty Carbon method names.");
        if (names.includes(name.trim())) throw new TypeError(`CjsSchema.define unused lists "${name.trim()}" twice.`);
        names.push(name.trim());
    }
    return names.length ? names : null;
}

/**
 * Installs a thrower for each `unused` name. An unused method is not exposed
 * and has no method metadata, so a name the class also declares or defines is
 * a contradiction and is refused.
 *
 * @param {Function} Constructor The class being defined.
 * @param {object} definition The normalized definition.
 * @param {object} schema The class schema.
 */
function installUnusedMethods(Constructor, definition, schema)
{
    const declared = new Set([
        ...(definition.methods || []).map(method => method.name),
        ...(definition.fields || []).map(field => field.name)
    ]);
    const className = definition.name || schema.className || "<undeclared>";
    for (const name of definition.unused)
    {
        if (declared.has(name) || Object.hasOwn(Constructor.prototype, name))
            throw new TypeError(`CjsSchema.define lists ${className}.${name} as unused, but the class also declares it.`);
        Object.defineProperty(Constructor.prototype, name, {
            value: function unusedCarbonMethod() { throw new CjsUnusedMethodError(className, name); },
            writable: true,
            configurable: true
        });
    }
    schema.unused = [ ...definition.unused ];
}

/**
 * Normalize a definition's `fields`/`methods` into internal member records.
 *
 * Two spellings are accepted. A name-keyed object is the one to write:
 * declaration order is key order, which is what drives GetValues() export
 * order, and the name appears once rather than as a property of its own record.
 * The array of `{name, ...}` records predates it and still parses, because it
 * is what the internal schema stores.
 *
 * @param {object|Array<object>|null} members Declared members.
 * @param {string} memberType Either "fields" or "methods", for messages.
 * @returns {Array<object>} Internal member records.
 */
function normalizeManualMembers(members, memberType)
{
    if (members === undefined || members === null) return [];

    if (Array.isArray(members))
    {
        return members.map((member, index) =>
        {
            if (!isPlainObject(member) || typeof member.name !== "string" || !member.name.trim())
            {
                throw new TypeError(`CjsSchema.define ${memberType}[${index}] requires a non-empty name.`);
            }
            const { name, ...namespaces } = member;
            return normalizeManualMember(name.trim(), namespaces, memberType);
        });
    }

    if (!isPlainObject(members))
    {
        throw new TypeError(
            `CjsSchema.define ${memberType} must be a name-keyed object or an array of named records.`
        );
    }

    return Object.entries(members).map(([ name, definition ]) =>
    {
        if (!name.trim())
        {
            throw new TypeError(`CjsSchema.define ${memberType} requires a non-empty name.`);
        }
        return normalizeManualMember(name.trim(), definition, memberType);
    });
}

/** Canonical arrays retain exposed names independently of JS keys and indexes. */
function normalizeCanonicalDeclarations(definitions, role)
{
    if (definitions === undefined || definitions === null) return [];
    const entries = Array.isArray(definitions)
        ? definitions.map(definition => {
            if (!isPlainObject(definition)) throw new TypeError(`CjsSchema ${role} declarations must be objects.`);
            const { name, key = name, index, role: declaredRole, ...metadata } = definition;
            if (declaredRole !== undefined && declaredRole !== role)
                throw new TypeError(`CjsSchema ${role} input cannot declare a ${declaredRole}.`);
            return { name, key, ...(Object.hasOwn(definition, "index") ? { index } : {}), metadata };
        })
        : isPlainObject(definitions)
            ? Object.entries(definitions).map(([ key, metadata ]) => ({ name: key, key, metadata }))
            : null;
    if (!entries) throw new TypeError(`CjsSchema ${role} declarations require an array or a JS-keyed object.`);
    return entries.map(entry => {
        validateDeclaration({ ...entry, role });
        const metadata = normalizeManualMember(entry.key, entry.metadata, "fields");
        delete metadata.name;
        return { ...entry, metadata };
    });
}

/**
 * Collapse one member's declaration into a namespace map.
 *
 * A declaration is a decorator, a namespace object, or an array mixing both.
 * Decorators are accepted as data so the object form reuses the vocabulary the
 * decorators already define rather than restating it: `impl.adapted` written
 * twice in two spellings is two things that can disagree.
 *
 * @param {string} name Member name.
 * @param {*} definition Declared metadata.
 * @param {string} memberType Either "fields" or "methods", for messages.
 * @returns {object} Internal member record.
 * @throws {TypeError} For a declaration that is not one of these, or a wrapper that cannot hold the member's value type.
 */
function normalizeManualMember(name, definition, memberType)
{
    const member = { name };

    for (const entry of Array.isArray(definition) ? definition : [ definition ])
    {
        if (entry === undefined || entry === null) continue;

        const decorator = getDecoratorMetadata(entry);
        if (decorator)
        {
            for (const part of decorator.parts ?? [decorator])
            {
                member[part.namespace] = mergeNamespace(member[part.namespace], part.value);
            }
            continue;
        }

        if (!isPlainObject(entry))
        {
            throw new TypeError(
                `CjsSchema.define ${memberType} "${name}" accepts schema decorators, ` +
                "namespace objects, or an array of them."
            );
        }

        for (const [ namespace, value ] of Object.entries(entry))
        {
            member[namespace] = mergeNamespace(member[namespace], value);
        }
    }
    // A data-form wrapped member meets the check `.wrapped(className)` makes.
    // The same test the Blue compile makes for a wrapped member.
    if (isPlainObject(member.type) && member.type.wrapped) requireWrapperHolds(member.type.wrapped, member.type.kind);

    return member;
}

function registerClassMetadata(Constructor, schema)
{
    if (!Constructor || !schema?.className) return;

    // BLUE_REGISTER_ABSTRACT_CLASS supplies a callable refusal factory, not
    // a null factory pointer. Flag 1 is DISABLE_PYTHON_CONSTRUCTION; the factory
    // determines Blue creation. Only this class's own definition selects it.
    // Identity-only interfaces have no native class factory either. Keep the
    // shared name lookup, but refuse Blue construction without calling them abstract.
    const refusesConstruction = schema.abstract === true || schema.interface === true;
    const createFn = refusesConstruction ? ClassRegistrarNullFactory : undefined;
    const flags = refusesConstruction ? 1 : 0;
    // ClassRegistration::mType: the class's ClassInfo, filled once the schema is sealed (defineClassMetadata).
    const classInfo = classInfoOf(Constructor);
    registerClassInfo({ name: schema.className, type: Constructor, createFn, flags, classInfo });
}

function defineEnumMetadata(values, schema)
{
    if (!values || typeof values !== "object" || !schema?.name) return;
    blueEnums.Register(schema.name, schema.type, schema);
}

function normalizeEnumSchema(values, definition)
{
    const type = values?.Type || values;
    const members = Array.isArray(definition.members)
        ? definition.members.map(member => ({ ...member }))
        : [];
    const result = {
        name: definition.name || blueEnums.GetEnumName(values) || values?.Source?.name || values?.name || null,
        type,
        members
    };

    if (definition.exposure !== undefined) result.exposure = definition.exposure;
    if (definition.exposedName !== undefined) result.exposedName = definition.exposedName;
    if (definition.chooser !== undefined) result.chooser = definition.chooser;

    return result;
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
 * `meta.chooser` / `blue.chooser`: the member's chooser table, Carbon's
 * `VarEntry::mChooserTable` (blueexposure/include/BlueTypes.h:333), which
 * `MAP_ATTRIBUTE_WITH_CHOOSER` fills from its `_chooser` argument
 * (BlueExposureMacros.h:163-169) and `MAP_ATTRIBUTE` leaves NULL (:149-155).
 *
 * The macro sets no edit flag: ENUM (0x200) and FLAGS (0x100) are whatever
 * the row passes in `_flags`. So a chooser is declared apart from the type.
 * `type.enum` already carries its registered enum's chooser and the ENUM bit;
 * this is for a row that names a chooser without ENUM, such as the lights'
 * `flags` (Tr2PointLight_Blue.cpp:18). Carbon's choosers are
 * `BLUE_REGISTER_ENUM_EX` tables, so the argument is a registered enum - its
 * qualified name or object - whose registration carries the chooser; it
 * resolves when schema metadata is read, as `type.enum` names do.
 *
 * @param {string|object} values Registered enum name or object.
 * @returns {Function} The field decorator.
 */
function chooserDecorator(values)
{
    const definition = normalizeEnumDefinition(values);
    if (typeof definition.enumType !== "string" || !definition.enumType.includes("."))
    {
        throw new TypeError("chooser requires a registered enum's qualified name or object.");
    }
    return fieldDecorator("chooser", { enumType: definition.enumType });
}

/**
 * Resolves a `chooser` declaration to its registered table: identity and the
 * ordered `{ name, value, description }` entries. A registration without a
 * chooser has no table to report, and throws.
 */
function enrichChooserField(exported)
{
    const enumType = exported?.chooser?.enumType;
    if (!enumType) return exported;
    const info = blueEnums.GetEnumInfo(enumType);
    if (info.chooser === undefined) throw new TypeError(`Enum ${enumType} registers no chooser.`);
    return { ...exported, chooser: { ...exported.chooser, identity: info.name, entries: info.chooser } };
}

function normalizeEnumDefinition(values)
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
        const enumType = CjsSchema.getEnumName(values);
        if (enumType) result.enumType = enumType;
        return result;
    }

    return { values };
}

function normalizeComponentDefinition(definition)
{
    if (Array.isArray(definition))
    {
        if (definition.length > 4 || definition.some(label => typeof label !== "string"))
            throw new TypeError("meta.ui.components requires up to four string labels.");
        definition = Object.fromEntries(definition.map((label, index) => ["xyzw"[index], label]));
    }
    if (!isPlainObject(definition))
    {
        throw new TypeError("CjsSchema.components requires a plain object definition.");
    }

    return Object.fromEntries(Object.entries(definition).map(([swizzle, value]) => [
        normalizeSwizzle(swizzle),
        normalizeComponentEntry(value)
    ]));
}

function normalizeComponentEntry(value)
{
    if (typeof value === "string") return { name: value };
    if (isPlainObject(value)) return cloneSchemaValue(value);
    return value;
}

function getComponentValue(value, swizzle)
{
    const indices = getComponentIndices(swizzle);
    if (indices.length === 1) return value?.[indices[0]];
    return indices.map(index => value?.[index]);
}

function setComponentValue(target, swizzle, value)
{
    if (!target)
    {
        throw new TypeError("CjsSchema.components.set requires a target vector.");
    }

    const indices = getComponentIndices(swizzle);
    if (indices.length === 1)
    {
        target[indices[0]] = value;
        return target;
    }

    if (!value || typeof value[Symbol.iterator] !== "function")
    {
        throw new TypeError(`CjsSchema.components.set requires an iterable value for '${swizzle}'.`);
    }

    let offset = 0;
    for (const item of value)
    {
        if (offset >= indices.length) break;
        target[indices[offset++]] = item;
    }

    if (offset !== indices.length)
    {
        throw new RangeError(`CjsSchema.components.set expected ${indices.length} values for '${swizzle}' but received ${offset}.`);
    }

    return target;
}

function getComponentIndices(swizzle)
{
    return [...normalizeSwizzle(swizzle)].map(componentIndex);
}

function normalizeSwizzle(swizzle)
{
    const text = String(swizzle || "").trim().toLowerCase();
    if (!text)
    {
        throw new TypeError("Component swizzle cannot be empty.");
    }

    for (const char of text)
    {
        componentIndex(char);
    }

    return text;
}

function componentIndex(char)
{
    switch (char)
    {
        case "x":
        case "r":
        case "0":
            return 0;
        case "y":
        case "g":
        case "1":
            return 1;
        case "z":
        case "b":
        case "2":
            return 2;
        case "w":
        case "a":
        case "3":
            return 3;
        default:
            throw new RangeError(`Unsupported component '${char}'.`);
    }
}

function mergeNamespace(existing, value)
{
    if (isPlainObject(existing) && isPlainObject(value))
    {
        // Carbon exposes one function under several names (several MAP_METHOD* lines): the first stays the exposure, the
        // others are kept as aliases instead of replacing it.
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

// Resolves a field's `enum` and `chooser` declarations for export.
function enrichEnumField(exported, Constructor)
{
    return enrichChooserField(enrichEnumRecord(exported, Constructor));
}

// Resolves @schema.enum("X") through the owning class's PascalCase static so
// exported schemas are self-describing: adds the class-scoped identity and a
// reference to the frozen member map when the static resolves.
function enrichEnumRecord(exported, Constructor)
{
    const enumType = exported?.enum?.enumType;
    if (!enumType) return exported;
    if (enumType.includes("."))
    {
        const info = blueEnums.GetEnumInfo(enumType);
        return { ...exported, enum: {
            ...exported.enum, identity: info.name, members: info.type,
            ...(info.chooser === undefined ? {} : { chooser: info.chooser })
        } };
    }
    const members = Constructor?.[enumType];
    if (!members || typeof members !== "object") return exported;

    let owner = Constructor;
    let current = Constructor;
    while (typeof current === "function")
    {
        if (Object.prototype.hasOwnProperty.call(current, enumType))
        {
            owner = current;
            break;
        }
        current = Object.getPrototypeOf(current);
    }

    return {
        ...exported,
        enum: {
            ...exported.enum,
            identity: `${requireRegisteredClassName(owner)}.${enumType}`,
            members
        }
    };
}

/** Structural identity is never removed by a namespace projection. */
function exportCanonicalDeclaration(entry, namespaces)
{
    const result = { name: entry.name, key: entry.key, role: entry.role, declaringClass: entry.declaringClass };
    if (Object.hasOwn(entry, "index")) result.index = entry.index;
    for (const [ namespace, value ] of Object.entries(entry))
    {
        if ([ "name", "key", "role", "index", "declaringClass" ].includes(namespace)) continue;
        if (namespaces && !namespaces.has(namespace)) continue;
        result[namespace] = value;
    }
    return result;
}

function exportField(field, namespaces)
{
    const result = {
        name: field.name
    };

    for (const [key, value] of Object.entries(field))
    {
        if (key === "name") continue;
        if (namespaces && !namespaces.has(key)) continue;
        result[key] = value;
    }

    return result;
}

function normalizeNamespaces(namespaces)
{
    if (!namespaces) return null;
    return new Set(Array.isArray(namespaces) ? namespaces : [namespaces]);
}

function cloneSchemaValue(value)
{
    if (Array.isArray(value)) return value.map(cloneSchemaValue);
    if (isPlainObject(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, cloneSchemaValue(item)]));
    return value;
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
function isPlainObject(value)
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

// Names what arrived where a values bag was required, for assertValues' error.
function describeValuesInput(value)
{
    if (value === undefined) return "undefined";
    if (Array.isArray(value)) return "an array";
    if (typeof value !== "object") return `a ${typeof value}`;
    // Invalid arbitrary input is already rejected by assertValues. Describe an
    // undeclared class generically; never infer its identity from Function.name.
    const name = value.constructor ? getRegisteredClassName(value.constructor) : null;
    return name ? `an instance of ${name}` : "an object without Object.prototype";
}

// The ClassInfo compile reads the schema; it must have it before the first define below.
installClassInfoCompile(CjsSchema);

// Install provenance here, after the schema exists. The registry core cannot
// import schema: both Blue and schema need its storage during module loading.
CjsSchema.meta.define(CjsBlueEnumRegistry, {
    name: "CjsBlueEnumRegistry",
    fields: {},
    methods: Object.fromEntries([
        "Create", "Register", "Get", "Set", "GetValueName", "GetValueNameAsBitMask", "_Register",
        "RegisterEnum", "HasEnum", "GetEnum", "GetEnumInfo", "GetEnumName",
        "GetNameFromValue", "GetNameFromBitmask"
    ].map(name => [name, [CjsSchema.meta.adapted]]))
});

CjsSchema.meta.carbon("CcpLogChannel_t")(CcpLogChannel_t);

CjsSchema.meta.define("CjsSchema")(CjsSchema);



/** Carbon's EDITFLAGS; masks are included for native table comparisons. */
function exposureConstants()
{
    return { ...EDITFLAGS };
}

/**
 * The status a pure virtual records: `meta.abstract`, and with `blue` set Carbon's method stamp as well (`be.abstract`).
 *
 * @param {boolean} blue Whether the method is Carbon's.
 * @returns {Array<{namespace: string, value: object}>} The metadata parts.
 */
function abstractParts(blue)
{
    const parts = [ { namespace: "impl", value: { abstract: true, status: "abstract" } } ];
    if (blue) parts.push({ namespace: "carbon", value: { method: true } });
    return parts;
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
 * @param {string} [prefix=""] The kind prefix: empty for Carbon's rows, `oursRowPrefix()` for ours.
 * @returns {object} The constants.
 */
function exposureRowConstants(prefix = "")
{
    return {
        ATTR: prefix + "attribute", ATTR_CHOOSER: prefix + "attributeWithChooser", ATTR_INDEX: prefix + "attributeIndex",
        PROP: prefix + "property", PROP_RO: prefix + "propertyReadOnly", PROP_PERSISTED: prefix + "propertyPersisted",
        METHOD: prefix + "method", WRAP: "wrap", WRAP_OPTIONAL_ARGS: "wrapOptionalArgs", AS_METHOD: "asMethod",
        ICACHEABLE_METHODS: prefix + "icacheableMethods"
    };
}

/**
 * The kind prefix of our rows (`meta.ATTR` and so on). A function, so `CjsSchema.meta`'s static initializer can reach it.
 *
 * @returns {string} The prefix.
 */
function oursRowPrefix()
{
    return "ours.";
}

const ROW = exposureRowConstants();
const METHOD_MACROS = { [ROW.WRAP]: "MAP_METHOD_AND_WRAP", [ROW.WRAP_OPTIONAL_ARGS]: "MAP_METHOD_AND_WRAP_OPTIONAL_ARGS", [ROW.AS_METHOD]: "MAP_METHOD_AS_METHOD" };
const PROPERTY_MACROS = { [ROW.PROP]: "MAP_PROPERTY", [ROW.PROP_RO]: "MAP_PROPERTY_READONLY", [ROW.PROP_PERSISTED]: "MAP_PROPERTY_PERSISTED" };

/**
 * Whether a define argument is an exposure bag (`{ name, members: [ [kind, ...], ... ], ... }`) rather than a class name or a
 * definition whose `members` are declaration records. A definition with no `members` reads the same either way: a bag
 * with no rows registers as that definition does.
 *
 * @param {*} definition The define argument.
 * @returns {boolean} Whether it is a bag.
 */
function isExposureBag(definition)
{
    return definition !== null && typeof definition === "object" && !Array.isArray(definition)
        && Object.hasOwn(definition, "name")
        && (definition.members === undefined || (Array.isArray(definition.members) && definition.members.every(Array.isArray)));
}

/**
 * One exposure row of a bag, applied to the class by its JS key with the same metadata the per-member `map*` decorator
 * records, so the registered class info is identical either way.
 *
 * @param {Function} Constructor The class.
 * @param {Array} row The row.
 * @param {boolean} blue Whether the rows are Carbon's exposure (`be`) or ours (`meta`).
 * @returns {object|object[]}
 *   The row as the class records it (`exposureRows` on the class info): its kind, JS key, exposed name, Carbon macro, and the
 *   flags, chooser or index it was written with; for `ICACHEABLE_METHODS`, its two method rows.
 */
function applyExposureRow(Constructor, row, context)
{
    if (!Array.isArray(row) || typeof row[0] !== "string") throw new TypeError("An exposure row is [ kind, name, ... ].");
    // The row's own kind says whose it is (exposureRowConstants), whichever bag holds it.
    const prefix = oursRowPrefix();
    const blue = !row[0].startsWith(prefix);
    const kind = blue ? row[0] : row[0].slice(prefix.length);
    const rawName = row[1];
    if (kind === ROW.ICACHEABLE_METHODS)
    {
        icacheableMethodsDecorator(blue)(Constructor);
        return [ "IsMemoryUsageKnown", "GetMemoryUsage" ].map(key => ({ kind: ROW.METHOD, role: "method", key, name: key, macro: "MAP_METHOD_AND_WRAP" }));
    }
    const name = exposureName(rawName);
    const optionalName = key => key === name ? undefined : name;
    // An accessor on the class or a base (a row may map an inherited accessor).
    const fieldKind = key =>
    {
        const descriptor = findPropertyDescriptor(Constructor.prototype, key);
        return descriptor && (descriptor.get || descriptor.set) ? "getter" : "field";
    };
    // A row on a member the class inherits lands in the class's own table, as the class-level be.map* row does (inheritedAware): marked
    // inherited, so the declaration resolves the base's type and metadata. Own members: declared in this class body (its stage-3 field
    // metadata, or already in its schema when decorated functionally), or an own accessor or method.
    // Decorator metadata inherits the parent's through its prototype, so only the class's own list counts. A key counts as inherited
    // only when a base declares it, since an undecorated field of the class body is not visible before construction.
    const metadata = context?.metadata;
    const stage3 = metadata && Object.prototype.hasOwnProperty.call(metadata, STAGE3_FIELD_METADATA) ? metadata[STAGE3_FIELD_METADATA] : null;
    const ownSchema = CLASS_SCHEMA.get(Constructor);
    const declaredByBase = key => getSchemaLineage(Object.getPrototypeOf(Constructor)).some(Base =>
        CLASS_SCHEMA.get(Base).declarations.some(record => record.entry.key === key));
    const isOwn = key => Object.getOwnPropertyDescriptor(Constructor.prototype, key) !== undefined
        || (Array.isArray(stage3) && stage3.some(field => field.name === key))
        || Boolean(ownSchema?.legacyDeclarationsByKey.has(key))
        || Boolean(ownSchema?.declarations.some(record => record.entry.key === key))
        || !declaredByBase(key);
    // Own: the functional form a decorator takes outside decorator syntax (CjsSchema.decorateField), applied as one unit.
    const defineField = (key, decorator) =>
    {
        if (isOwn(key)) return decorator(Constructor.prototype, key);
        const kind = fieldKind(key);
        for (const part of [ { namespace: "mapsInherited", value: { inherited: true } }, ...getDecoratorMetadata(decorator).parts ])
            defineFieldMetadata(Constructor, key, part.namespace, part.value, { kind });
    };
    switch (kind)
    {
        case ROW.ATTR:
        {
            const [ , , flags, field ] = row;
            const key = field ?? name;
            defineField(key, exposureAttributeDecorator("MAP_ATTRIBUTE", flags, undefined, optionalName(key), blue));
            return { kind, role: "member", key, name, macro: "MAP_ATTRIBUTE", flags };
        }
        case ROW.ATTR_CHOOSER:
        {
            const [ , , flags, chooser, field ] = row;
            const key = field ?? name;
            defineField(key, exposureAttributeDecorator("MAP_ATTRIBUTE_WITH_CHOOSER", flags, chooser, optionalName(key), blue));
            return { kind, role: "member", key, name, macro: "MAP_ATTRIBUTE_WITH_CHOOSER", flags, chooser };
        }
        case ROW.ATTR_INDEX:
        {
            const [ , , flags, index, field ] = row;
            if (typeof field !== "string" || !field) throw new TypeError(`Exposure row ${name}: ATTR_INDEX needs the array field.`);
            defineField(field, exposureIndexDecorator(flags, name, index, blue));
            return { kind, role: "member", key: field, name, macro: "MAP_ATTRIBUTE", flags, index };
        }
        case ROW.PROP:
        case ROW.PROP_RO:
        case ROW.PROP_PERSISTED:
        {
            const key = row[2] ?? name;
            const accessor = fieldKind(key) === "getter";
            defineField(key, exposurePropertyDecorator(PROPERTY_MACROS[kind], optionalName(key), !accessor, blue));
            return { kind, role: accessor ? "property" : "member", key, name, macro: PROPERTY_MACROS[kind] };
        }
        case ROW.METHOD:
        {
            const [ , , mode ] = row;
            const macro = mode === undefined ? "MAP_METHOD" : METHOD_MACROS[mode];
            if (!macro) throw new TypeError(`Exposure row ${name}: unknown method mode ${String(mode)}.`);

            // WRAP_OPTIONAL_ARGS carries Carbon's optional-argument count before the JS method.
            const optional = mode === ROW.WRAP_OPTIONAL_ARGS;
            const numOptional = optional ? requireOptionalArgCount(row[3], `Exposure row ${name}`) : undefined;
            const method = optional ? row[4] : row[3];
            const key = method ?? name;
            if (!(key in Constructor.prototype)) throw new TypeError(`Exposure row ${name}: the class has no method "${key}".`);

            // An inherited method's row names it, as the class-level be.mapMethod* does (inheritedAware).
            const own = Object.hasOwn(Constructor.prototype, key);
            const decorator = exposureMethodDecorator(macro, own ? optionalName(key) : name, blue, numOptional);
            if (own) decorator(Constructor.prototype, key);
            else for (const part of [ { namespace: "mapsInherited", value: { inherited: true } }, ...getDecoratorMetadata(decorator).parts ])
                defineMethodMetadata(Constructor, key, part.namespace, part.value);
            return { kind, role: "method", key, name, macro, ...(optional ? { numOptional } : {}) };
        }
        default:
            throw new TypeError(`Exposure row ${name}: unknown row kind ${String(kind)}.`);
    }
}

/**
 * `be.define(bag)` and `meta.define(bag)`: a class's whole exposure block in one place, in Carbon's order
 * (decorator-upgrade.md § 000a). `be.define(bag)` is `meta.define({ blue: true, ...bag })`. The bag declares its own level only;
 * parents are reached through `inherit` and `chainTo`. Its rows are applied with the per-member decorators' metadata, in the
 * order a stacked declaration applies them, and the row order is kept on the class (`exposureRows`) for the walkers.
 *
 * @param {{name: string, inherit?: Function[], interfaces?: Function[], members?: Array[], chainTo?: Function}} bag The bag.
 * @param {boolean} blue Whether the class is Carbon's exposure.
 * @param {boolean} [identityOnly=false] Whether this is an interface identity (`be.interface`, `meta.interface`), which has no
 *   interface table of its own.
 * @returns {Function} The class decorator.
 */
function exposureBagDecorator(bag, blue, identityOnly = false)
{
    const { name, inherit, interfaces, members = [], chainTo, ...rest } = bag;
    const className = exposureName(name);
    if (!Array.isArray(members)) throw new TypeError(`${className}: exposure members are an array of rows.`);
    for (const list of [ inherit, interfaces ])
        if (list !== undefined && !Array.isArray(list)) throw new TypeError(`${className}: inherit and interfaces are arrays of classes.`);
    const define = classDefinitionDecorator({ name: className, ...(blue ? { blue: true } : {}), ...(identityOnly ? { interface: true } : {}), ...rest });
    return function exposureBagClassDecorator(Constructor, context)
    {
        if (context && context.kind !== "class") throw new TypeError("An exposure bag decorates a class.");
        // As a stacked declaration applies them: the chain, the interfaces, the C++ bases, then the identity.
        if (chainTo !== undefined) carbonChainToDecorator(chainTo)(Constructor, context);
        if (interfaces?.length) carbonInterfaceDecorator(interfaces, true)(Constructor, context);
        if (inherit?.length) CjsSchema.be.inherit(...inherit)(Constructor, context);
        const rows = [];
        const schema = getOrCreateClassSchema(Constructor);
        schema.rowsInSourceOrder = true;
        try
        {
            for (const row of members)
            {
                const recorded = applyExposureRow(Constructor, row, context);
                if (Array.isArray(recorded)) rows.push(recorded[0], recorded[1]);
                else rows.push(recorded);
            }
        }
        finally { delete schema.rowsInSourceOrder; }
        RejectAfterRegistration(Constructor, "exposure rows");
        // A bag with no rows records none, so it compiles as the same class declared without a bag would.
        if (rows.length) getOrCreateClassSchema(Constructor).exposureRows = rows;
        if (blue && !identityOnly) carbonInterfaceDecorator([])(Constructor, context);
        define(Constructor, context);
    };
}

/** The target API is isolated until the namespace swap; old declarations keep working. */
function createExposureNamespace(legacy)
{
    return {
        ...exposureConstants(),
        ...exposureRowConstants(),
        define: nameOrBag => isExposureBag(nameOrBag) ? exposureBagDecorator(nameOrBag, true) : exposureClassDecorator(nameOrBag, false, true),
        interface: nameOrBag => isExposureBag(nameOrBag) ? exposureBagDecorator(nameOrBag, true, true) : exposureClassDecorator(nameOrBag, true, true),
        inherit: (...Bases) => CjsSchema.be.inherit(...Bases),
        abstract: legacy.abstract,
        // A Carbon method that takes its context tier first (CjsSchema.carbon.contextual).
        contextual: legacy.contextual,
        ...createMapNamespace(true)
    };
}

/**
 * The `map*` family, once for `meta` and once for `be`: `be` is `meta` plus Blue (decorator-upgrade.md § 6.8). With `blue` set,
 * each row is Carbon's exposure: it carries the macro and Carbon's member or method stamp. Without it, the row is ours: the same
 * arguments, flags and exposed name, with `origin: "ours"` in place of the macro and no Carbon stamp. Our attribute row then merges into
 * a Carbon row on the same member (`isRowExposure`), and Blue's class info leaves it out.
 *
 * @param {boolean} blue Whether the rows are Carbon's exposure (`be`) or ours (`meta`).
 * @returns {object} The decorators.
 */
function createMapNamespace(blue)
{
    const ns = blue ? "be" : "meta";
    return {
        // One MAP_INTERFACE line, or several as one ordered array (`mapInterface([A, B])`), registered in that order. The interface
        // table and the chain record no Blue flag in either namespace: whether the class is Carbon's exposure is its identity's fact.
        mapInterface: (...Interfaces) => carbonInterfaceDecorator(Interfaces.flat(), true),
        exposureChainTo: Parent => carbonChainToDecorator(Parent),
        mapAttribute: (flags, name) => inheritedAware(ns, "mapAttribute", "member", name, key => exposureAttributeDecorator("MAP_ATTRIBUTE", flags, undefined, key, blue)),
        // Carbon's `MAP_ATTRIBUTE( name, member[index], ... )` for one element of an array member: the row sits on the array field.
        mapAttribute__Index: (flags, name, index) => exposureIndexDecorator(flags, name, index, blue),
        mapAttributeWithChooser: (flags, chooser, name) => inheritedAware(ns, "mapAttributeWithChooser", "member", name, key => exposureAttributeDecorator("MAP_ATTRIBUTE_WITH_CHOOSER", flags, chooser, key, blue)),
        mapProperty: name => inheritedAware(ns, "mapProperty", "property", name, key => exposurePropertyDecorator("MAP_PROPERTY", key, false, blue)),
        mapPropertyReadOnly: name => inheritedAware(ns, "mapPropertyReadOnly", "property", name, key => exposurePropertyDecorator("MAP_PROPERTY_READONLY", key, false, blue)),
        mapPropertyPersisted: name => inheritedAware(ns, "mapPropertyPersisted", "property", name, key => exposurePropertyDecorator("MAP_PROPERTY_PERSISTED", key, false, blue)),
        // The same Carbon lines realised as a plain field under the exposed name (the lint checks Carbon's accessors only read and write it).
        mapProperty__Field: name => inheritedAware(ns, "mapProperty__Field", "member", name, key => exposurePropertyDecorator("MAP_PROPERTY", key, true, blue)),
        mapPropertyReadOnly__Field: name => inheritedAware(ns, "mapPropertyReadOnly__Field", "member", name, key => exposurePropertyDecorator("MAP_PROPERTY_READONLY", key, true, blue)),
        mapPropertyPersisted__Field: name => inheritedAware(ns, "mapPropertyPersisted__Field", "member", name, key => exposurePropertyDecorator("MAP_PROPERTY_PERSISTED", key, true, blue)),
        mapMethod: name => inheritedAware(ns, "mapMethod", "method", name, key => exposureMethodDecorator("MAP_METHOD", key, blue)),
        mapMethodAndWrap: name => inheritedAware(ns, "mapMethodAndWrap", "method", name, key => exposureMethodDecorator("MAP_METHOD_AND_WRAP", key, blue)),
        // Carbon's MAP_METHOD_AND_WRAP_OPTIONAL_ARGS( name, function, numOptional, doc ) always gives the count (BlueExposureMacrosPython.h:140).
        mapMethodAndWrapOptionalArgs: (numOptional, name) =>
        {
            requireOptionalArgCount(numOptional, `${ns}.mapMethodAndWrapOptionalArgs`);
            return inheritedAware(ns, "mapMethodAndWrapOptionalArgs", "method", name, key => exposureMethodDecorator("MAP_METHOD_AND_WRAP_OPTIONAL_ARGS", key, blue, numOptional));
        },
        mapMethodAsMethod: name => inheritedAware(ns, "mapMethodAsMethod", "method", name, key => exposureMethodDecorator("MAP_METHOD_AS_METHOD", key, blue)),
        // Carbon's `MAP_ICACHEABLE_METHODS()` (ICacheable.h:21): both ICacheable rows, one line in the class's exposure block.
        mapICacheableMethods: () => icacheableMethodsDecorator(blue)
    };
}

/**
 * Carbon's `MAP_ICACHEABLE_METHODS()` (ICacheable.h:21-25), which expands to `MAP_METHOD_AND_WRAP` rows for `IsMemoryUsageKnown` and
 * `GetMemoryUsage`. Placed on the class that calls the macro; both methods must be the class's own or inherited.
 *
 * @param {boolean} blue Whether the rows are Carbon's exposure (`be`) or ours (`meta`).
 * @returns {Function} The class decorator.
 */
function icacheableMethodsDecorator(blue)
{
    return target =>
    {
        for (const key of [ "IsMemoryUsageKnown", "GetMemoryUsage" ])
        {
            if (typeof target !== "function" || !(key in target.prototype))
                throw new TypeError(`${blue ? "be" : "meta"}.mapICacheableMethods on ${target?.name || "a class"} needs the ICacheable method "${key}".`);
            for (const part of getDecoratorMetadata(exposureMethodDecorator("MAP_METHOD_AND_WRAP", key, blue)).parts)
                defineMethodMetadata(target, key, part.namespace, part.value);
        }
    };
}

/**
 * A `be.map*` decorator that also works above a class, naming a member the class inherits: Carbon's subclass `EXPOSURE_BEGIN` block maps
 * a base's member with its own line (`RebuildLocalTransform` is declared on EveChildTransform and mapped in eight subclasses). The row lands in
 * the subclass's own table; the base is untouched. Above a class the name is the inherited member's key and is required, and methods also take
 * an array of names. Below a member the name stays the optional exposed name and an array is refused.
 *
 * Attribute and property rows must be placed below the class's identity decorator so they run before it registers; method rows may sit anywhere.
 *
 * @param {"be"|"meta"} ns The decorator's namespace, for error messages.
 * @param {string} macroName Decorator name, for error messages.
 * @param {"member"|"property"|"method"} role Which table the row lands in.
 * @param {string|string[]|undefined} name Exposed name on a member, the inherited member's key above a class.
 * @param {Function} build Builds the member-level decorator for one name.
 * @returns {Function} The decorator.
 */
function inheritedAware(ns, macroName, role, name, build)
{
    // An array of names is only meaningful above a class, so no member-level decorator is built for it.
    const own = Array.isArray(name) ? null : build(name);
    const decorator = (target, context) =>
    {
        const aboveClass = (context && typeof context === "object" && context.kind === "class") || (context === undefined && typeof target === "function");
        if (!aboveClass)
        {
            if (!own) throw new TypeError(`${ns}.${macroName} takes an array of names only above a class.`);
            return own(target, context);
        }
        const names = Array.isArray(name) ? name : [ name ];
        if (role !== "method" && Array.isArray(name)) throw new TypeError(`${ns}.${macroName} above a class takes one inherited member name; only methods take an array.`);
        if (!names.length || names.some(entry => typeof entry !== "string" || !entry.trim()))
            throw new TypeError(`${ns}.${macroName} above a class requires the name of the inherited member it maps${typeof target === "function" ? ` (${target.name || "anonymous class"})` : ""}.`);
        for (const entry of names)
        {
            const key = entry.trim();
            if (role !== "member" && !(key in target.prototype))
                throw new TypeError(`${ns}.${macroName} above ${target.name || "a class"} names "${key}", which the class does not have or inherit.`);
            const parts = [ { namespace: "mapsInherited", value: { inherited: true } }, ...getDecoratorMetadata(build(key)).parts ];
            for (const part of parts)
            {
                if (role === "method") defineMethodMetadata(target, key, part.namespace, part.value);
                else defineFieldMetadata(target, key, part.namespace, part.value, { kind: role === "property" ? "getter" : "field" });
            }
        }
    };
    Object.defineProperty(decorator, DECORATOR_METADATA, { value: own ? getDecoratorMetadata(own) : { parts: [] } });
    return decorator;
}

/** Validates literal identity without depending on Function.name after minification. */
function exposureName(name)
{
    if (typeof name !== "string" || !name.trim()) throw new TypeError("Exposure requires a non-empty literal name.");
    return name.trim();
}

/**
 * A class identity by literal name: `meta.interface`, and with `blue` set `be.define` and `be.interface`. Carbon's `EXPOSURE_BEGIN`
 * creates the class's own interface table, including itself and the lazy IRoot entry; an interface identity does not.
 *
 * @param {string} name The registered name.
 * @param {boolean} identityOnly Whether this is an interface identity, which has no table of its own.
 * @param {boolean} blue Whether the class is Carbon's exposure.
 * @returns {Function} The class decorator.
 */
function exposureClassDecorator(name, identityOnly, blue)
{
    name = exposureName(name);
    const define = classDefinitionDecorator({ name, ...(blue ? { blue: true } : {}), ...(identityOnly ? { interface: true } : {}) });
    if (!blue) return define;
    return function (Constructor, context)
    {
        if (context && context.kind !== "class") throw new TypeError("Exposure identity decorates a class.");
        if (!identityOnly) carbonInterfaceDecorator([])(Constructor, context);
        define(Constructor, context);
    };
}

/** Registers an unexposed native class identity; extra donors belong in class JSDoc. */
function carbonClassDecorator(names)
{
    const identities = (Array.isArray(names) ? names : [ names ]).map(exposureName);
    if (!identities.length) throw new TypeError("meta.carbon requires at least one native name.");
    return classDefinitionDecorator({ name: identities[0], carbon: Array.isArray(names) ? identities : identities[0] });
}

/** Converts explicit native bits to the legacy flags without inferring ENUM/FLAGS from a type. */
function exposureEditFlags(flags)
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
function exposureRecord(macro, rest, blue)
{
    return blue ? { macro, ...rest } : { origin: "ours", ...rest };
}

/** One element of an array member under its own exposed name: the `{ key, index }` reroute the readers follow. */
function exposureIndexDecorator(flags, name, index, blue)
{
    if (typeof flags !== "number") throw new TypeError("mapAttribute__Index requires the Carbon flags first.");
    if (typeof name !== "string" || !name.trim()) throw new TypeError("mapAttribute__Index requires the exposed name.");
    if (!Number.isSafeInteger(index) || index < 0) throw new TypeError("mapAttribute__Index requires the element index.");
    return combinedFieldDecorator({
        edit: exposureEditFlags(flags),
        ...(blue ? { carbon: { member: true } } : {}),
        exposure: exposureRecord("MAP_ATTRIBUTE", { flags }, blue),
        declaration: { name: exposureName(name), index }
    });
}

/** One complete attribute row; chooser identity and literal flags are independent. */
function exposureAttributeDecorator(macro, flags, chooser, name, blue)
{
    const definition = { edit: exposureEditFlags(flags), ...(blue ? { carbon: { member: true } } : {}), exposure: exposureRecord(macro, { flags }, blue) };
    if (name !== undefined) definition.declaration = { name: exposureName(name) };
    if (macro === "MAP_ATTRIBUTE_WITH_CHOOSER")
    {
        if (chooser === undefined) throw new TypeError("mapAttributeWithChooser requires a chooser or null.");
        definition.exposure.chooser = chooser === null ? null : normalizeEnumDefinition(chooser).enumType;
        if (chooser !== null) definition.chooser = getDecoratorMetadata(chooserDecorator(chooser)).value;
    }
    return combinedFieldDecorator(definition);
}

/** The explicit property macro fixes read/write/persist bits, independently of other JS accessors. */
function exposurePropertyDecorator(macro, name, asField, blue)
{
    const legacy = propertyDecorator(name, { persisted: macro === "MAP_PROPERTY_PERSISTED" }, blue);
    const definition = Object.fromEntries(getDecoratorMetadata(legacy).parts.map(part => [ part.namespace, part.value ]));
    definition.exposure = exposureRecord(macro, { flags: macro === "MAP_PROPERTY_READONLY" ? 1 : macro === "MAP_PROPERTY_PERSISTED" ? 19 : 3 }, blue);
    const combined = combinedFieldDecorator(definition);
    // Where our class stores the value in a plain field under the exposed name, the line sits on the field: the member then carries the
    // macro's own flags and no accessor pair (the lint checks Carbon's getter and setter only read and write that one member).
    const fieldDefinition = { edit: exposureEditFlags(definition.exposure.flags), ...(blue ? { carbon: { member: true } } : {}), exposure: definition.exposure };
    if (name !== undefined) fieldDefinition.declaration = { name: exposureName(name) };
    const fieldCombined = combinedFieldDecorator(fieldDefinition);
    const decorator = (target, context) =>
    {
        if (asField)
        {
            if (context && typeof context === "object" && context.kind !== "field")
                throw new TypeError("mapProperty__Field decorates a plain field; use the bare form on an accessor.");
            // decorateField(Class, "key", ...): the prototype shows whether the key is an accessor.
            const descriptor = typeof context !== "object" && target && Object.getOwnPropertyDescriptor(target, context);
            if (descriptor && (descriptor.get || descriptor.set))
                throw new TypeError(`mapProperty__Field decorates a plain field, but "${String(context)}" is an accessor.`);
            return fieldCombined(target, context);
        }
        if (context && typeof context === "object" && context.kind !== "getter")
            throw new TypeError("Property maps decorate a getter; a plain field takes the __Field form.");
        if (context && typeof context === "object" && hasStage3Namespace(context, "edit")) RejectPropertyFlags(context.name);
        return combined(target, context);
    };
    Object.defineProperty(decorator, DECORATOR_METADATA, { value: getDecoratorMetadata(asField ? fieldCombined : combined) });
    return decorator;
}

/**
 * Checks Carbon's optional-argument count of a MAP_METHOD_AND_WRAP_OPTIONAL_ARGS row.
 *
 * @param {*} numOptional The count.
 * @param {string} where The decorator or row, for the message.
 * @returns {number} The count.
 * @throws {TypeError} When the count is missing or not a nonnegative integer.
 */
function requireOptionalArgCount(numOptional, where)
{
    if (!Number.isSafeInteger(numOptional) || numOptional < 0)
        throw new TypeError(`${where} requires Carbon's optional-argument count (MAP_METHOD_AND_WRAP_OPTIONAL_ARGS numOptional), got ${String(numOptional)}.`);
    return numOptional;
}

/**
 * Keeps the native method stamp for old consumers and records the exact exposure macro, alias and, for
 * MAP_METHOD_AND_WRAP_OPTIONAL_ARGS, Carbon's optional-argument count; ours records no stamp.
 *
 * @param {string} macro Carbon's macro.
 * @param {string|undefined} name The exposed name when it differs from the JS key.
 * @param {boolean} blue Whether the row is Carbon's exposure.
 * @param {number} [numOptional] Carbon's optional-argument count.
 * @returns {Function} The method decorator.
 */
function exposureMethodDecorator(macro, name, blue, numOptional)
{
    if (name !== undefined) name = exposureName(name);
    const rest = { ...(name === undefined ? {} : { name }), ...(numOptional === undefined ? {} : { numOptional }) };
    const parts = [ ...(blue ? [ { namespace: "carbon", value: { method: true } } ] : []),
        { namespace: "exposure", value: exposureRecord(macro, rest, blue) } ];
    const decorator = (target, context) =>
    {
        for (const part of parts) methodDecorator(part.namespace, part.value)(target, context);
    };
    Object.defineProperty(decorator, DECORATOR_METADATA, { value: { parts } });
    return decorator;
}

/** Records a class-level state whether it is placed above or below its identity decorator. */
function classStateMetadata(Constructor, namespace, value)
{
    const schema = getOrCreateClassSchema(Constructor);
    schema[namespace] = mergeNamespace(schema[namespace], value);
    SCHEMA_GENERATION += 1;
}

/**
 * Replaces a member a class already holds with the unused-method error, at class definition.
 * @param {Function|Function["prototype"]} target The class, for a static member, or its prototype.
 * @param {string} key The member's name.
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

/** Installs the existing unused-method error without invoking the original implementation. */
function unusedMethodDecorator()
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
