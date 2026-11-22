import { ClassInfo } from "../../global/blueexposure/ClassInfo.js";
import { ClassInfoCompile } from "../../global/blueexposure/ClassInfoCompile.js";
import { CcpLogChannel_t } from "../../global/logging/CcpLogChannel_t.js";
import { claimAbstractMethods } from "../../global/blueexposure/abstract.js";
import { CJS_CLASS_NAME, getOwnClassName } from "../compose/className.js";
import {
    baseList,
    carbonInheritDecorator,
    carbonInterfaceDecorator,
    carbonChainToDecorator,
    cast,
    exposureChainTo,
    hasOwnInterfaceTable,
    ownMappedInterfaces,
    setInterfaceClassResolver
} from "../compose/interface.js";
import { blueEnums, CjsBlueEnumRegistry } from "../../global/enums/CjsBlueEnumRegistry.js";
import { getEnumName, type as typeVocabulary } from "../../global/blueexposure/type.js";
import {
    OURS_ROW_PREFIX,
    abstractDecorator,
    exposureConstants,
    exposureName,
    exposureRowConstants,
    getSettings,
    isExposureBag,
    meta as metaVocabulary
} from "../../global/blueexposure/meta.js";
import { CjsUnusedMethodError } from "../../global/utils/errors/CjsUnusedMethodError.js";
import { ClassRegistrarNullFactory, getRegisteredConstructor } from "../exposure/classes/registry.js";


// Compose stays below Blue; supply the existing registration lookup for lazy IRoot entries.
setInterfaceClassResolver(getRegisteredConstructor);


/**
 * Cross-copy carrier for a declared class name.
 *
 * Schema metadata lives in a `WeakMap` keyed by constructor, which is private
 * to whichever copy of this file created it. Applications can install or
 * bundle multiple runtime copies, so a class declared by another copy is
 * invisible to `getRegisteredClassName` here — it returns null for a perfectly
 * well-declared class.
 *
 * That null is not inert. `_type` is emitted only when a class name is known,
 * so a cross-copy model exports with no type tag and the values graph silently
 * stops being able to rebuild it. Stamping the name on the constructor under a
 * global-registry symbol makes the identity survive the boundary, exactly as
 * `carbonenginejs.model` does for instances.
 */
export { CJS_CLASS_NAME };

/**
 * Reusable schema/decorator metadata surface.
 *
 * Decorators are namespace-scoped so consumers can export only the parts they
 * understand. A class's exposure is one bag (`be.define`, `meta.define`), whose
 * define reads the class's own decorators' facts (its pending input).
 *
 * It has no readers: a class's facts are read from its record and rows
 * (ClassInfo, VarEntry), its name and class from className.js and the
 * registry. The statics are the writers and the schema's own machinery.
 */
export class CjsSchema
{
    /**
     * Defines a class written without decorator syntax from its bag, as `meta.define(Constructor, bag)` does. An own
     * `abstract: true` registers the class with Carbon's refusal factory and DISABLE_PYTHON_CONSTRUCTION flag. It
     * leaves the constructor callable and does not make subclasses abstract. Existing registrations keep their
     * original factory under the first-wins rule.
     *
     * @param {Function} Constructor The class.
     * @param {string|object} bag Its bag, or its name.
     * @returns {typeof CjsSchema} CjsSchema.
     */
    static define(Constructor, bag)
    {
        exposureBagDecorator(asBag(bag), false)(Constructor);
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
        return typeVocabulary.enum(values);
    }

    /** Registers enum identity, members, and optional source metadata. */
    static defineEnum(values, definition = {})
    {
        defineEnumMetadata(values, normalizeEnumSchema(values, definition));
        return this;
    }

    /**
     * `meta.decorateField`, kept here for callers outside this package.
     *
     * @param {Function} Constructor The class owning the field.
     * @param {string} fieldName The field's JS key.
     * @param {...Function} decorators The field decorators, applied in order.
     * @returns {Function} `Constructor`.
     */
    static decorateField(Constructor, fieldName, ...decorators)
    {
        return metaVocabulary.decorateField(Constructor, fieldName, ...decorators);
    }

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
     * `meta.decorateMethod`, kept here for callers outside this package.
     *
     * @param {Function} Constructor The class owning the method.
     * @param {string} methodName The method's name.
     * @param {...Function} decorators The decorators, applied in order.
     * @returns {Function} `Constructor`.
     */
    static decorateMethod(Constructor, methodName, ...decorators)
    {
        return metaVocabulary.decorateMethod(Constructor, methodName, ...decorators);
    }


    /** Returns the shared schema settings object without copying it (global/blueexposure/meta.js holds it). */
    static getSettings()
    {
        return getSettings();
    }


    /**
     * Registers a constructor under an explicit serialized class name.
     * Blue owns the complete registration. The first registration of each name
     * wins; replace it by removing that name (the registry's `unregisterClass`)
     * before registering again. A class has one name. Metadata may still be
     * declared for a constructor whose name collided, but lookup continues to
     * return the first entry.
     */
    static setConstructor(name, Constructor)
    {
        ClassInfo.registerClassInfo({ name, type: Constructor });
        return this;
    }


    /** Returns the stable registered name for an enum object. */
    static getEnumName(values)
    {
        return getEnumName(values);
    }

    /** Returns registered enum metadata by name or enum object. */
    static getEnum(values)
    {
        const name = CjsSchema.getEnumName(values);
        return name && blueEnums.HasEnum(name) ? blueEnums.GetEnumInfo(name) : null;
    }


    /**
     * The meta vocabulary, global/blueexposure/meta.js (graph plan step 5d C12a), with what the schema still owns
     * added to it: `define`, `interface`, `inherit`, `mapInterface` and `exposureChainTo`, whose bodies need compose (blue/compose/interface.js), which
     * global/blueexposure may not import.
     */
    static meta = Object.assign(metaVocabulary, {
        define: (bagOrConstructor, bag) => defineEntry(bagOrConstructor, bag),
        interface: nameOrBag => exposureBagDecorator(asBag(nameOrBag), false, true),
        inherit: (...Bases) => carbonInherit(...Bases),
        mapInterface: (...Interfaces) => carbonInterfaceDecorator(Interfaces.flat(), true),
        exposureChainTo: Parent => carbonChainToDecorator(Parent)
    });

    /**
     * The shared type vocabulary (ruling 2026-10-15): how a member is stored.
     * It claims nothing about Carbon; `type.enum` and `type.flags` are type
     * definitions only.
     */
    static type = typeVocabulary;

    /** Carbon's exposure vocabulary, exported by #be as `exposure`. */
    static exposure = createExposureNamespace();

}


/**
 * `meta.define`: the class decorator of a bag or a class name, or - given a constructor - the define of a class written
 * without decorator syntax. Carbon's exposure is `be.define(bag)`.
 *
 * @param {Function|string|object} bagOrConstructor The bag or name, or the constructor.
 * @param {string|object} [bag] The bag or name, with a constructor.
 * @returns {Function|typeof CjsSchema} A class decorator, or CjsSchema after the define.
 */
function defineEntry(bagOrConstructor, bag)
{
    if (typeof bagOrConstructor !== "function") return exposureBagDecorator(asBag(bagOrConstructor), false);
    exposureBagDecorator(asBag(bag), false)(bagOrConstructor);
    return CjsSchema;
}

/**
 * A define's argument as a bag: a class name is the bag `{ name }`. The definition tables (`fields`, `properties`,
 * `methods`, `members` as declaration objects) are retired: a class's exposure is its bag's lines, and its members'
 * types are their own decorators.
 *
 * @param {string|object} bag The bag or name.
 * @returns {object} The bag.
 * @throws {TypeError} For anything but a bag.
 */
function asBag(bag)
{
    if (typeof bag === "string") return { name: bag };
    if (!isExposureBag(bag)) throw new TypeError("A define takes a bag, { name, members: [ [ kind, name, ... ], ... ], ... }, or a class name.");
    for (const key of [ "fields", "properties", "methods" ])
        if (Object.hasOwn(bag, key)) throw new TypeError(`${String(bag.name)}: the define table "${key}" is retired; a member is a line of the bag's members, and its type its own decorator.`);
    return bag;
}

/**
 * Makes a class's record, the first thing its define does: Carbon's ExposeToBlue builds the class's one
 * ClassInfo (BlueExposureMacrosPython.h:20-24), and the compose decorators, the registration and the graph's
 * definition then write into it. A record made before the define (graph plan step 5d, R14) throws here.
 *
 * @param {Function} Constructor The class being defined.
 * @param {{name: string}} bag Its normalized bag.
 * @returns {ClassInfo} The record.
 * @throws {TypeError} When the class is already defined, or already has a record.
 */
function openClassInfo(Constructor, bag)
{
    if (ClassInfo.getData(Constructor)?.exposed === true) throw new TypeError(`CjsSchema.define: ${ClassInfo.getData(Constructor).classId} is already registered.`);
    return new ClassInfo(Constructor, bag);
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
            `be.contextual method "${String(methodName)}" must take a context as its first parameter.`
        );
    }

    // Parameter spelling is checked by lint_source_style against authored
    // source. Runtime reflection cannot distinguish a renamed parameter from
    // an incorrectly authored one, including minified names longer than two
    // letters or defaults which still contain readable property names.

}

/**
 * The define's body, after the bag's compose installs: the class's record (`ClassInfo.define`), from its bag and its
 * own pending input (its decorators' facts, on its own metadata only: `context.metadata` in decorator syntax, the
 * class's own outside it), and its unused methods; then that input taken and closed, so a later declaration throws;
 * its name stamped; its abstract throwers; its registration and lifetime. A refused line or unused name throws before
 * any of the second half and removes the record, so the class is left undefined, its input pending, and a corrected
 * define can follow: a MAP_* line C++ refuses does not compile, so no ClassInfo or registration exists.
 *
 * @param {Function} Constructor The class.
 * @param {object} definition Its normalized bag.
 * @param {Array[]} members The bag's lines.
 * @param {object|undefined} context The class decorator's context, in decorator syntax.
 * @returns {void}
 * @throws {TypeError} When a line or a declaration is refused.
 */
function defineClass(Constructor, definition, members, context)
{
    const metadata = context === undefined ? ClassInfo.metadataOf(Constructor) : context.metadata;
    const input = ClassInfo.getMetaData(metadata);

    // The own MAP_INTERFACE table as compose holds it; the define puts IRoot first when compose, defined before IRoot
    // registers, has not. A spelling alone is no IID: a mapped class is entered only as the class registered under its
    // name, as MAP_INTERFACE takes the interface's own IID (BlueExposureMacros.h:171-175). The class itself is named by
    // its bag: its name is stamped below, once its lines are accepted. Only the class's own table: one with none of its
    // own (a meta.define with no interfaces and no chainTo) maps nothing and chains to nothing, whatever its JavaScript
    // parent maps (agent-rules.md rule 8).
    const ownTable = hasOwnInterfaceTable(Constructor);
    const interfaces = [];
    for (const Interface of ownTable ? ownMappedInterfaces(Constructor) : [])
    {
        if (Interface === Constructor) interfaces.push(definition.name);
        else
        {
            const name = getOwnClassName(Interface);
            if (name !== null && getRegisteredConstructor(name) === Interface) interfaces.push(name);
        }
    }

    try
    {
        ClassInfo.define(Constructor, { ...definition, interfaces, chainTo: ownTable ? exposureChainTo(Constructor) : null, inherit: baseList(Constructor), members }, input);
        if (definition.unused) installUnusedMethods(Constructor, definition);
    }
    catch (error)
    {
        ClassInfo.discard(Constructor);
        throw error;
    }

    ClassInfo.takeMetaData(metadata);
    ClassInfo.closeMetaData(metadata, definition.name);
    // Non-enumerable and own-property, so it neither pollutes exported values nor is mistaken for an inherited name
    // further down the chain.
    Object.defineProperty(Constructor, CJS_CLASS_NAME, { value: definition.name, configurable: true });
    // Before any consumer can copy them (`blue.inherit`), this class's own abstract throwers learn that it declares them.
    claimAbstractMethods(Constructor);

    // BLUE_REGISTER_ABSTRACT_CLASS gives a callable refusal factory and DISABLE_PYTHON_CONSTRUCTION (1); an interface
    // identity has no factory either. The bag's `abstract` is the class's, before the class marker's (its input's).
    // `skipRegistration` is an exposure no BLUE_REGISTER_* names, as BlueList_Impl's (BlueListUtil.h:236-242): the
    // record is built and nothing is registered.
    const abstract = Object.hasOwn(definition, "abstract") ? definition.abstract : input !== null && input.abstract === true;
    const refuses = abstract === true || definition.interface === true;
    if (definition.skipRegistration !== true)
    {
        ClassInfo.registerClassInfo({
            name: definition.name, type: Constructor, createFn: refuses ? ClassRegistrarNullFactory : undefined,
            flags: refuses ? 1 : 0, classInfo: ClassInfo.getData(Constructor)
        });
    }

    // A class's capabilities are its bag's; a base's are on its record's lifetime, made by its own define.
    const capabilitiesOf = type => type === Constructor ? definition.capabilities ?? [] : ClassInfo.getData(type)?.lifetime?.capabilities ?? [];
    ClassInfoCompile.registerLifetime(Constructor, baseList, capabilitiesOf);
}

/** The keys of a define besides its lines and relations (inherit, interfaces, chainTo, members): `blue` and `interface` are set by be.define and the interface defines. */
const DEFINITION_KEYS = [ "name", "abstract", "skipRegistration", "unused", "capabilities", "carbon", "iid", "blue", "interface" ];

function normalizeClassDefinition(definition)
{
    const result = { ...definition };
    // A definition names its class with `name`, as an exposure bag does (graph plan step 22).
    if (Object.hasOwn(result, "className")) throw new TypeError("CjsSchema.define takes name, not className.");
    if (typeof result.name !== "string" || !result.name.trim())
    {
        throw new TypeError("CjsSchema.define requires an explicit non-empty name.");
    }
    result.name = result.name.trim();
    for (const key of [ "abstract", "skipRegistration" ])
    {
        if (Object.hasOwn(result, key) && typeof result[key] !== "boolean")
            throw new TypeError(`CjsSchema.define ${key} must be a boolean when provided.`);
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
    // A key the define does not have is refused where it is written, not ignored: a misspelt `chainto` would drop the
    // chain without a word.
    for (const key of Object.keys(result))
        if (!DEFINITION_KEYS.includes(key)) throw new TypeError(`${result.name}: "${key}" is not a define key; a bag takes name, inherit, interfaces, chainTo, members, ${DEFINITION_KEYS.slice(1).join(", ")}.`);
    result.unused = normalizeUnused(result.unused);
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
 * Installs a thrower for each `unused` name. An unused method is not exposed, so a name the class also defines is a
 * contradiction and is refused.
 *
 * @param {Function} Constructor The class being defined.
 * @param {object} definition The normalized definition.
 */
function installUnusedMethods(Constructor, definition)
{
    const className = definition.name;
    // Every name checked before any is installed, so a refusal leaves the prototype as it was.
    for (const name of definition.unused)
    {
        if (Object.hasOwn(Constructor.prototype, name))
            throw new TypeError(`CjsSchema.define lists ${className}.${name} as unused, but the class also declares it.`);
    }
    for (const name of definition.unused)
    {
        Object.defineProperty(Constructor.prototype, name, {
            value: function unusedCarbonMethod() { throw new CjsUnusedMethodError(className, name); },
            writable: true,
            configurable: true
        });
    }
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


// Install provenance here, after the schema exists. The registry core cannot
// import schema: both Blue and schema need its storage during module loading.
metaVocabulary.define(CjsBlueEnumRegistry, { name: "CjsBlueEnumRegistry" });

metaVocabulary.define("CcpLogChannel_t")(CcpLogChannel_t);

metaVocabulary.define("CjsSchema")(CjsSchema);


/**
 * `be.define(bag)` and `meta.define(bag)`: a class's whole exposure block in one place, in Carbon's order
 * (decorator-upgrade.md § 000a). `be.define(bag)` is `meta.define({ blue: true, ...bag })`. The bag declares its own level only;
 * parents are reached through `inherit` and `chainTo`. Its lines go to the class's define as they are
 * (`ClassInfo.define`), which makes one row of each.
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
    // Ours come after Carbon's (graph plan § 2.1): a Carbon row after one of ours would move Carbon's member table.
    const firstOurs = members.findIndex(row => Array.isArray(row) && typeof row[0] === "string" && row[0].startsWith(OURS_ROW_PREFIX));
    if (firstOurs !== -1)
    {
        const late = members.findIndex((row, index) => index > firstOurs && Array.isArray(row) && typeof row[0] === "string"
            && !row[0].startsWith(OURS_ROW_PREFIX));
        if (late !== -1) throw new TypeError(`${className}: Carbon's row "${members[late][1]}" follows our row "${members[firstOurs][1]}"; ours come after Carbon's.`);
    }
    const definition = { name: className, ...(blue ? { blue: true } : {}), ...(identityOnly ? { interface: true } : {}), ...rest };
    return function exposureBagClassDecorator(Constructor, context)
    {
        if (context && context.kind !== "class") throw new TypeError("An exposure bag decorates a class.");
        if (typeof Constructor !== "function") throw new TypeError("CjsSchema type.define requires a class constructor.");
        // The record first, so the chain, the interfaces and the bases below write into it (R14), once the definition is
        // known to be valid: a refused definition leaves no record, and a refused line removes it (defineClass).
        const normalized = normalizeClassDefinition(definition);
        openClassInfo(Constructor, normalized);
        // As a stacked declaration applies them: the chain, the interfaces, the C++ bases, then the identity.
        if (chainTo !== undefined) carbonChainToDecorator(chainTo)(Constructor, context);
        if (interfaces?.length) carbonInterfaceDecorator(interfaces, true)(Constructor, context);
        if (inherit?.length) carbonInherit(...inherit)(Constructor, context);
        if (blue && !identityOnly) carbonInterfaceDecorator([])(Constructor, context);
        defineClass(Constructor, normalized, members, context);
    };
}

/**
 * Carbon's C++ base list (`be.inherit`): the bases as separate arguments or one ordered array (`inherit([A, B])`).
 * A member installed from a base keeps what its function is: an abstract thrower stays one (isAbstractMethod).
 *
 * @param {...(Function|Function[])} Bases The bases.
 * @returns {Function} The class decorator.
 */
function carbonInherit(...Bases)
{
    return carbonInheritDecorator(Bases.flat());
}

/**
 * Carbon's exposure vocabulary (`be`, from #be): the define bag, interface identities, C++ bases, the class's own
 * interface table and chain, Carbon's pure virtuals and contextual methods, each stamped as Carbon's.
 *
 * @returns {object} The decorators and the row constants.
 */
function createExposureNamespace()
{
    return {
        ...exposureConstants(),
        ...exposureRowConstants(),
        define: nameOrBag => exposureBagDecorator(asBag(nameOrBag), true),
        interface: nameOrBag => exposureBagDecorator(asBag(nameOrBag), true, true),
        inherit: (...Bases) => carbonInherit(...Bases),
        // One MAP_INTERFACE line, or several as one ordered array (`mapInterface([A, B])`), registered in that order.
        mapInterface: (...Interfaces) => carbonInterfaceDecorator(Interfaces.flat(), true),
        exposureChainTo: Parent => carbonChainToDecorator(Parent),
        // A Carbon pure virtual: `meta.abstract` stamped as Carbon's method.
        abstract: abstractDecorator(),
        contextual: tiers => contextualDecorator(tiers)
    };
}

/**
 * Marks a method that takes, as its first argument, the context standing in for Carbon renderer or process globals;
 * the decorator throws when the method takes no argument. The marker does not go on the owner that constructs and
 * stamps that context (`EveSpaceScene.Update`). When the method also writes into caller-owned output storage, that
 * argument stays last.
 *
 * @param {string|string[]} tiers The context tier names.
 * @returns {Function} The method decorator.
 */
function contextualDecorator(tiers)
{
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
        throw new TypeError("be.contextual requires at least one context tier name.");
    }
    return function contextualMethodDecorator(targetOrValue, contextOrMethodName)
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
    };
}
