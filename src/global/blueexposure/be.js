// `be`, Carbon's exposure vocabulary, from #be: the EXPOSURE_BEGIN/MAP_* macros as one `be.define({ name, inherit,
// interfaces, members, chainTo })` bag per class (define.js), interface identities, Carbon's pure virtuals, contextual
// methods and `setting`, Carbon's TRI_REGISTER_SETTING (TriSettingsRegistrar.h:13-14) with `meta.setting`'s bag.
import { asBag, exposureBagDecorator } from "./define.js";
import { abstractDecorator, carbonSettingDecorator, exposureConstants, exposureRowConstants } from "./meta.js";


/**
 * Carbon's exposure vocabulary (`be`): the define bag, interface identities, Carbon's pure virtuals and
 * contextual methods, each stamped as Carbon's.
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

/**
 * Checks a `be.contextual` method takes its context first.
 *
 * @param {Function} fn The method.
 * @param {string} methodName Its name, for the message.
 * @returns {void}
 * @throws {TypeError} When it takes no argument.
 */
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

/** Carbon's exposure vocabulary, with `setting`. */
export const exposure = { ...createExposureNamespace(), setting: carbonSettingDecorator };
