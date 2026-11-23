// The define: `be.define(bag)` and `meta.define(bag)`, a class's whole exposure block in one place, as Carbon's is one
// EXPOSURE_BEGIN ... EXPOSURE_END block that ExposeToBlue runs (blueexposure/include/BlueExposureMacrosPython.h:20-70).
// It makes the class's record (ClassInfo.define) from its bag and its decorators' pending input, names the class,
// registers it and records its lifetime. `be` (be.js) is built on it, and it adds `define` and `interface` to `meta`
// when it loads.
import { ClassInfo } from "./ClassInfo.js";
import { ClassInfoCompile } from "./ClassInfoCompile.js";
import { claimAbstractMethods } from "./abstract.js";
import { CJS_CLASS_NAME } from "./className.js";
import { OURS_ROW_PREFIX, exposureName, isExposureBag, meta } from "./meta.js";
import { ClassRegistrarNullFactory } from "./registry.js";
import { CcpLogChannel_t } from "../logging/CcpLogChannel_t.js";
import { CjsBlueEnumRegistry } from "../enums/CjsBlueEnumRegistry.js";
import { CjsUnusedMethodError } from "../utils/errors/CjsUnusedMethodError.js";


/**
 * `meta.define`: the class decorator of a bag or a class name, or - given a constructor - the define of a class written
 * without decorator syntax. Carbon's exposure is `be.define(bag)`.
 *
 * @param {Function|string|object} bagOrConstructor The bag or name, or the constructor.
 * @param {string|object} [bag] The bag or name, with a constructor.
 * @returns {Function|undefined} A class decorator, or nothing after the define.
 */
function defineEntry(bagOrConstructor, bag)
{
    if (typeof bagOrConstructor !== "function") return exposureBagDecorator(asBag(bagOrConstructor), false);
    exposureBagDecorator(asBag(bag), false)(bagOrConstructor);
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
export function asBag(bag)
{
    if (typeof bag === "string") return { name: bag };
    if (!isExposureBag(bag)) throw new TypeError("A define takes a bag, { name, members: [ [ kind, name, ... ], ... ], ... }, or a class name.");
    for (const key of [ "fields", "properties", "methods" ])
        if (Object.hasOwn(bag, key)) throw new TypeError(`${String(bag.name)}: the define table "${key}" is retired; a member is a line of the bag's members, and its type its own decorator.`);
    return bag;
}

/**
 * Makes a class's record, the first thing its define does: Carbon's ExposeToBlue builds the class's one
 * ClassInfo (BlueExposureMacrosPython.h:20-24), and the define, the registration and the graph's definition then
 * write into it. A record made before the define (graph plan step 5d, R14) throws here.
 *
 * @param {Function} Constructor The class being defined.
 * @param {{name: string}} bag Its normalized bag.
 * @returns {ClassInfo} The record.
 * @throws {TypeError} When the class is already defined, or already has a record.
 */
function openClassInfo(Constructor, bag)
{
    if (ClassInfo.getData(Constructor)?.exposed === true) throw new TypeError(`define: ${ClassInfo.getData(Constructor).classId} is already registered.`);
    return new ClassInfo(Constructor, bag);
}

/**
 * The define's body: the class's record (`ClassInfo.define`), from its bag, its relations as written, and its
 * own pending input (its decorators' facts, on its own metadata only: `context.metadata` in decorator syntax, the
 * class's own outside it), and its unused methods; then that input taken and closed, so a later declaration throws;
 * its name stamped; its abstract throwers; its registration and lifetime. A refused line or unused name throws before
 * any of the second half and removes the record, so the class is left undefined, its input pending, and a corrected
 * define can follow: a MAP_* line C++ refuses does not compile, so no ClassInfo or registration exists.
 *
 * @param {Function} Constructor The class.
 * @param {object} definition Its normalized bag.
 * @param {{inherit: Function[], interfaces: Function[], chainTo: (Function|undefined)}} relations The bag's relations.
 * @param {Array[]} members The bag's lines.
 * @param {object|undefined} context The class decorator's context, in decorator syntax.
 * @returns {void}
 * @throws {TypeError} When a line or a declaration is refused.
 */
function defineClass(Constructor, definition, relations, members, context)
{
    const metadata = context === undefined ? ClassInfo.metadataOf(Constructor) : context.metadata;
    const input = ClassInfo.getMetaData(metadata);

    try
    {
        ClassInfo.define(Constructor, { ...definition, ...relations, members }, input);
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
    // Before a class whose bag inherits this one copies them, this class's own abstract throwers learn that it declares
    // them.
    claimAbstractMethods(Constructor);

    // BLUE_REGISTER_ABSTRACT_CLASS gives a callable refusal factory and DISABLE_PYTHON_CONSTRUCTION (1)
    // (BlueRegistration.h:173-174, BlueRegistration.cpp:94-97, BlueTypes.h:417); an interface identity has no factory
    // either. A class is abstract by its own bag (BLUE_DEFINE_ABSTRACT, BlueExposureMacros.h:69-72).
    // `skipRegistration` is an exposure no BLUE_REGISTER_* names, as BlueList_Impl's (BlueListUtil.h:236-242): the
    // record is built and nothing is registered.
    const refuses = definition.abstract === true || definition.interface === true;
    if (definition.skipRegistration !== true)
    {
        ClassInfo.registerClassInfo({
            name: definition.name, type: Constructor, createFn: refuses ? ClassRegistrarNullFactory : undefined,
            flags: refuses ? 1 : 0, classInfo: ClassInfo.getData(Constructor)
        });
    }

    // A class's capabilities are its bag's; a base's are on its record's lifetime, made by its own define.
    const capabilitiesOf = type => type === Constructor ? definition.capabilities ?? [] : ClassInfo.getData(type)?.lifetime?.capabilities ?? [];
    ClassInfoCompile.registerLifetime(Constructor, capabilitiesOf);
}

/**
 * The keys of a define besides its lines and relations (inherit, interfaces, chainTo, members): `blue` and
 * `interface` are set by be.define and the interface defines.
 */
const DEFINITION_KEYS = [ "name", "abstract", "skipRegistration", "unused", "capabilities", "carbon", "iid", "blue", "interface" ];

/**
 * Checks a define's keys and normalizes them: its name trimmed, its Carbon identities named, its unused list checked.
 *
 * @param {object} definition The bag without its lines and relations.
 * @returns {object} The normalized definition.
 * @throws {TypeError} For a retired or unknown key, or a malformed value.
 */
function normalizeClassDefinition(definition)
{
    const result = { ...definition };
    // A definition names its class with `name`, as an exposure bag does (graph plan step 22).
    if (Object.hasOwn(result, "className")) throw new TypeError("A define takes name, not className.");
    if (typeof result.name !== "string" || !result.name.trim())
    {
        throw new TypeError("A define requires an explicit non-empty name.");
    }
    result.name = result.name.trim();
    for (const key of [ "abstract", "skipRegistration" ])
    {
        if (Object.hasOwn(result, key) && typeof result[key] !== "boolean")
            throw new TypeError(`A define's ${key} must be a boolean when provided.`);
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
    if (!Array.isArray(unused)) throw new TypeError("A define's unused must be an array of Carbon method names.");
    const names = [];
    for (const name of unused)
    {
        if (typeof name !== "string" || !name.trim())
            throw new TypeError("A define's unused entries must be non-empty Carbon method names.");
        if (names.includes(name.trim())) throw new TypeError(`A define's unused lists "${name.trim()}" twice.`);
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
            throw new TypeError(`A define lists ${className}.${name} as unused, but the class also declares it.`);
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

// `meta.define` and `meta.interface`, ours (the `be` ones are be.js's).
Object.assign(meta, {
    define: (bagOrConstructor, bag) => defineEntry(bagOrConstructor, bag),
    interface: nameOrBag => exposureBagDecorator(asBag(nameOrBag), false, true)
});

// Two classes whose layers may not import this one (global/enums imports nothing, global/logging only constants) are
// defined here: the enum registry, which Blue and the define both need while their modules load, and CcpLog's channel.
meta.define(CjsBlueEnumRegistry, { name: "CjsBlueEnumRegistry" });

meta.define("CcpLogChannel_t")(CcpLogChannel_t);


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
export function exposureBagDecorator(bag, blue, identityOnly = false)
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
        if (typeof Constructor !== "function") throw new TypeError("A define requires a class constructor.");
        // The record first, once the definition is known to be valid: a refused definition leaves no record, and a
        // refused relation or line removes it (defineClass).
        const normalized = normalizeClassDefinition(definition);
        openClassInfo(Constructor, normalized);
        defineClass(Constructor, normalized, { inherit: inherit ?? [], interfaces: interfaces ?? [], chainTo }, members, context);
    };
}
