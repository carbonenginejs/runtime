import { CjsGraph } from "../../global/graph/CjsGraph.js";
import { CJS_CLASS_NAME } from "./className.js";

// Source: blueexposure MAP_INTERFACE (BlueExposureMacros.h:171) - Carbon's multiple-inheritance declaration,
// e.g. `BLUE_CLASS( Tr2RenderContext ) : public Tr2RenderContextBase,
// public Tr2RenderContextAL` (Tr2RenderContext.h:85-87).
//
// C++ spends multiple inheritance freely; JavaScript has ONE `extends` slot.
// The shape this replaces is the mixin tower - `withIEveTransform(
// withIEveSpaceObject2(withITr2BoundingBox(Tr2Transform)))` - where every
// wrapper mints a distinct anonymous intermediate class, so two towers over the
// same base produced two unrelated constructors and needed hand-written
// `Symbol.hasInstance` brands to answer a cast. Both are gone.
//
// A class takes its PRIMARY Carbon base with ordinary `extends`, and declares
// each ADDITIONAL base with this decorator:
//
//   @be.inherit(Tr2RenderContextAL)
//   class Tr2RenderContext extends Tr2RenderContextBase { }
//
// The primary base uses the prototype chain; additional declared bases supply
// their members without replacing the class's own implementation.
//
// NO BRAND IS INSTALLED, here or anywhere: no contract declares a
// `Symbol.hasInstance`. `cast` answers from the composed record and the
// `extends` chain, and is the only place that asks.

// This module imports neither Blue nor schema. CjsSchema installs these
// decorators and supplies the registration lookup, so imports would cycle or
// reverse the dependency direction. Member decoration is also injected;
// see `onInstalled`.

/**
 * Publishes only own type facts, even before the schema installs its change listener.
 * @cjs JavaScript records secondary bases and exposure separately from value/lifetime definitions.
 * @param {Function} Constructor The declared class.
 * @returns {object} The shared class record.
 */
export function registerGraphType(Constructor)
{
    const name = Object.hasOwn(Constructor, CJS_CLASS_NAME) ? Constructor[CJS_CLASS_NAME]
        : Object.hasOwn(Constructor, "className") && typeof Constructor.className === "string" ? Constructor.className : null;
    const own = hasOwnInterfaceTable(Constructor);
    return CjsGraph._defineType(Constructor, {
        name,
        bases: baseList(Constructor),
        interfaces: own ? [ "IRoot", ...ownMappedInterfaces(Constructor) ] : null,
        chainTo: own ? exposureChainTo(Constructor) : null
    });
}

/** Publish added direct bases before installing members; a rejected closure leaves the declaration intact. @cjs */
function DeclareBases(Constructor, bases)
{
    const previous = Object.getOwnPropertyDescriptor(Constructor, BASES);
    Object.defineProperty(Constructor, BASES, { value: [ ...baseList(Constructor), ...bases ], configurable: true });
    try { registerGraphType(Constructor); }
    catch (error)
    {
        if (previous) Object.defineProperty(Constructor, BASES, previous);
        else delete Constructor[BASES];
        throw error;
    }
}

/**
 * Installs one secondary base and publishes its declaration, independently of schema registration.
 * @cjs JavaScript has no native multiple inheritance.
 * @param {Function} Constructor The receiver.
 * @param {Function} Contract The additional base.
 * @param {Function|null} onInstalled Optional member metadata installer.
 * @returns {Function} The receiver.
 */
export function installInterface(Constructor, Contract, onInstalled = null)
{
    if (typeof Constructor !== "function") throw new TypeError("carbon.inherit requires a class constructor.");
    if (typeof Contract !== "function" || !Contract.prototype) throw new TypeError("carbon.inherit requires a base class.");
    DeclareBases(Constructor, [ Contract ]);
    InstallMembers(Constructor, Contract, onInstalled);
    exposureChanged(Constructor);
    return Constructor;
}

/** Publish an edited own exposure table, restoring its declaration if closure validation rejects it. @cjs */
function EditInterfaceTable(Constructor, decoratorName, edit)
{
    if (typeof Constructor !== "function" || !Constructor.prototype)
        throw new TypeError(`carbon.${decoratorName} requires a class constructor.`);
    const previous = Object.getOwnPropertyDescriptor(Constructor, MAPPED);
    const table = OwnInterfaceTable(Constructor, decoratorName);
    const interfaces = [ ...table.interfaces ], chainTo = table.chainTo;
    try
    {
        edit(table);
        registerGraphType(Constructor);
    }
    catch (error)
    {
        table.interfaces.clear();
        for (const Interface of interfaces) table.interfaces.add(Interface);
        table.chainTo = chainTo;
        if (previous) Object.defineProperty(Constructor, MAPPED, previous);
        else delete Constructor[MAPPED];
        throw error;
    }
    exposureChanged(Constructor);
}

let resolveInterfaceClass = () => null;

/**
 * Supplies the canonical registration lookup from the schema's existing leaf
 * dependency. Compose cannot import Blue; table access resolves IRoot lazily
 * because declarations can precede its registration.
 *
 * @param {function(string): (Function|null)} resolveClass Registered constructor lookup.
 * @returns {void}
 */
export function setInterfaceClassResolver(resolveClass)
{
    resolveInterfaceClass = resolveClass;
}

let exposureChanged = () => {};

/**
 * Supplies the schema's recompile, called with a class whose bases, mapped
 * interfaces or chain a decorator has just changed. Compose cannot import the
 * schema; a change after registration (a module-bottom call) must still reach
 * the class's compiled ClassInfo.
 *
 * @param {function(Function): void} listener Called with the changed class.
 * @returns {void}
 */
export function setExposureChangeListener(listener)
{
    exposureChanged = listener;
}

/** Members every class already answers, which a contract must never overwrite. */
const OBJECT_MEMBERS = new Set(Object.getOwnPropertyNames(Object.prototype));


/**
 * The composed-contract record, held on the CONSTRUCTOR.
 *
 * Class statics inherit, so a subclass that is never itself decorated still
 * finds its parent's record in one lookup - no constructor-chain walk. A
 * subclass that IS decorated copies the inherited set before adding to it, so
 * declaring a contract on a subclass never reaches back into its parent.
 */
const COMPOSED = Symbol.for("carbonenginejs.compose.interfaces");


/**
 * Every contract composed onto a class, including those it inherits.
 *
 * @param {Function} Constructor
 * @returns {Set<Function>} Empty when nothing was composed. Do not mutate.
 */
export function composedContracts(Constructor)
{
    return (typeof Constructor === "function" && Constructor[COMPOSED]) || new Set();
}


/**
 * Records a contract and ITS OWN BASES against a class, copying an inherited
 * record first.
 *
 * THE WHOLE CHAIN, NOT THE NAMED BASE ALONE, because `cast` ports
 * `dynamic_cast` and C++ walks the base chain: something deriving from
 * `ITriEffectTextureParameter` casts to `ITriEffectResourceParameter` and to
 * `ITriEffectParameter` too, and Carbon does exactly that at different sites
 * (`Tr2Effect.cpp:914-925`, `:1930`). `CollectMembers` already walks the chain
 * for members, so recording only the leaf made a class that HAD every
 * inherited member answer null when asked about any of them but the last -
 * silently, which is the failure mode that matters.
 *
 * Declaring each level at the call site would also work and is rejected: the
 * donor names one base and means the chain, so a base list that had to spell
 * out its own ancestors would stop matching the header it is transcribed from.
 *
 * @param {Function} Constructor
 * @param {Function} Contract
 */
function RecordContract(Constructor, Contract)
{
    if (!Object.hasOwn(Constructor, COMPOSED))
    {
        Object.defineProperty(Constructor, COMPOSED, {
            value: new Set(Constructor[COMPOSED] ?? []),
            configurable: true
        });
    }

    for (
        let base = Contract;
        typeof base === "function" && base.prototype && base !== Object;
        base = Object.getPrototypeOf(base)
    )
    {
        Constructor[COMPOSED].add(base);
    }
}


/**
 * Collects a contract's instance members, nearest declaration winning.
 *
 * Walks the prototype chain so a contract that itself extends another contract
 * contributes both, which is what a C++ base list does.
 *
 * @param {Function} Contract
 * @returns {Map<String, PropertyDescriptor>}
 */
function CollectMembers(Contract)
{
    const members = new Map();

    for (let proto = Contract.prototype; proto && proto !== Object.prototype;
        proto = Object.getPrototypeOf(proto))
    {
        for (const name of Object.getOwnPropertyNames(proto))
        {
            // Teardown belongs to its declaring level; the graph dispatches every base body.
            if (name === "constructor" || name === "OnDestruct" || name === "_Destructor" || OBJECT_MEMBERS.has(name)) continue;
            if (members.has(name)) continue;

            const descriptor = Object.getOwnPropertyDescriptor(proto, name);
            if (descriptor) members.set(name, descriptor);
        }
    }

    return members;
}


/**
 * Installs a contract's members onto a class's prototype, install-if-absent.
 *
 * Install-if-absent is the same rule the `@compose.values` installer follows: a member the
 * class or its `extends` chain already answers keeps its own, so declaring a
 * contract never silently replaces a real implementation. That is also why the
 * decorator can be applied to a class that already satisfies part of its
 * contract.
 *
 * Members arriving from the contract are reported to `onInstalled` ALONG WITH
 * THE CONTRACT THEY CAME FROM, so the schema can carry across what the
 * interface already declared about each one. That matters because Carbon's
 * interfaces are not uniform: some methods are pure virtual and some have an
 * empty body, and marking the second kind `impl.abstract` on every consumer
 * would write "Carbon leaves this unimplemented" onto methods Carbon in fact
 * implements - a false entry in the divergence ledger, which is the one thing
 * `@impl` exists to keep honest.
 *
 * @param {Function} Constructor The class receiving the contract.
 * @param {Function} Contract The additional base.
 * @param {Function} [onInstalled] Called as
 *   `(Constructor, methodName, Contract)` for each method actually installed.
 *   Injected rather than imported; see the note at the top of this file.
 * @returns {Function} The same constructor.
 */
function InstallMembers(Constructor, Contract, onInstalled = null)
{
    if (typeof Constructor !== "function")
    {
        throw new TypeError("carbon.inherit requires a class constructor.");
    }
    if (typeof Contract !== "function" || !Contract.prototype)
    {
        throw new TypeError("carbon.inherit requires a base class.");
    }

    const installed = [];

    for (const [ name, descriptor ] of CollectMembers(Contract))
    {
        if (name in Constructor.prototype) continue;

        Object.defineProperty(Constructor.prototype, name, {
            ...descriptor,
            configurable: true
        });

        if (typeof descriptor.value === "function") installed.push(name);
    }

    RecordContract(Constructor, Contract);

    if (typeof onInstalled === "function")
    {
        for (const name of installed) onInstalled(Constructor, name, Contract);
    }

    return Constructor;
}


/**
 * Carbon's `dynamic_cast` / `BlueCastPtr`, as far as JavaScript can carry it.
 *
 * Carbon branches on runtime type constantly - 143 `dynamic_cast` sites in
 * trinity, of which ~116 target an INTERFACE and ask "does this object
 * implement this optional contract?". That is contract semantics, and it is
 * the one legitimate reason to test an object's type. This is that operation:
 *
 *     const owner = cast( child, IEveInheritPropertiesOwner );
 *     if( owner ) owner.SetInheritProperties( colorSet );
 *
 * against Carbon's
 *
 *     if( auto tmp = dynamic_cast<ITr2DebugRenderable*>( m_sourceEmitter.p ) )
 *
 * C++ gets a retyped pointer the compiler then enforces; JavaScript has no
 * type to change, so this does the checking half only and returns the same
 * object. The value is that HOW the question is answered lives in one place:
 * the composed record of declared bases, then the `extends` chain, with no
 * call site touched if either changes.
 *
 * This is an INVENTION - Carbon needs no predicate because the cast doubles as
 * one. A deliberate non-Carbon extension.
 *
 * @param {*} value The object to test.
 * @param {Function} Contract The contract to test against.
 * @returns {*} `value` when it implements the contract, otherwise `null`.
 */
export function cast(value, Contract)
{
    if (value === null || value === undefined) return null;

    if (typeof Contract !== "function" || !Contract.prototype)
    {
        throw new TypeError("CjsSchema.cast requires a contract class.");
    }

    const Constructor = value.constructor;

    if (typeof Constructor === "function" && Constructor[COMPOSED]?.has(Contract))
    {
        return value;
    }

    // The primary base: ordinary `extends` lineage. The cast is the one place
    // `instanceof` is used; everywhere else asks through the cast.
    return value instanceof Contract ? value : null;
}


/**
 * The bases a class names in its own `@be.inherit`, in Carbon's order, held on the CONSTRUCTOR.
 * Unlike `composedContracts` this is one level, as the header declares it.
 */
const BASES = Symbol.for("carbonenginejs.carbon.baseList");


/**
 * The base list a class declares itself.
 *
 * @param {Function} Constructor The class to ask about.
 * @returns {Function[]} Its own `@be.inherit` bases. Do not mutate.
 */
export function baseList(Constructor)
{
    return Object.hasOwn(Constructor, BASES) ? Constructor[BASES] : [];
}


/**
 * The `@carbon.inherit(X, Y, ...)` class decorator.
 *
 * Takes the additional bases and returns the decorator, so the declaration
 * reads as Carbon's base list rather than as a wrapper call. Several at once
 * because Carbon declares several at once - `TriDevice` has three
 * (`TriDevice.h:33-36`) - and one decorator per base would read as three
 * unrelated facts rather than one base list.
 *
 * ORDER IS CARBON'S BASE ORDER AND IT MATTERS. Installation is if-absent, so
 * the first base declaring a member is the one that supplies it, exactly as
 * C++ resolves an unqualified name against the base list left to right.
 *
 * INHERITING IS NOT MAPPING, and `@be.mapInterface` below is the other
 * half. This one is Carbon's base list: it decides which members a class has
 * and what `dynamic_cast` accepts. Mapping is the separate `_Blue.cpp`
 * exposure that `BlueCastPtr` reads, and it decides real behaviour - see that
 * decorator for the case that proves the two cannot be collapsed.
 *
 * @param {...Function} Contracts The additional bases, in Carbon's order. The
 *   schema injects its decoration hook as the last argument.
 * @returns {Function} A stage-3 class decorator.
 */
export function carbonInheritDecorator(Contracts, onInstalled = null)
{
    const bases = Array.isArray(Contracts) ? Contracts : [ Contracts ];

    if (!bases.length)
    {
        throw new TypeError("carbon.inherit requires at least one base class.");
    }

    for (const Contract of bases)
    {
        if (typeof Contract !== "function" || !Contract.prototype)
        {
            throw new TypeError("carbon.inherit requires a base class.");
        }
    }

    return function (Constructor, context)
    {
        if (context && typeof context === "object" && context.kind !== "class")
        {
            throw new TypeError("carbon.inherit only supports classes.");
        }

        DeclareBases(Constructor, bases);

        for (const Contract of bases) InstallMembers(Constructor, Contract, onInstalled);
        exposureChanged(Constructor);
    };
}


/**
 * The classes `_Blue.cpp` maps for a given class, held on the CONSTRUCTOR.
 *
 * Separate from the composed-base record above because the two answer
 * different questions - see `carbonInterfaceDecorator`.
 */
const MAPPED = Symbol.for("carbonenginejs.carbon.mappedInterfaces");


/**
 * Every interface the class exposes: its own entries, then each `chainTo`
 * parent's, the order `BlueClasses::QueryThisInterface` walks them. A class with
 * no own table answers with its nearest JS ancestor's. Listing a concrete class
 * as an interface never traverses that class's table.
 *
 * @param {Function} Constructor The class to ask about.
 * @returns {Set<Function>} Empty when nothing is mapped. Do not mutate.
 */
export function mappedInterfaces(Constructor)
{
    return ResolveInterfaceTable(Constructor);
}


/**
 * Only the class's own `MAP_INTERFACE` entries - its `ClassInfo::mInterfaceTable`
 * - without following `chainTo`. A class with no own table answers with its
 * nearest JS ancestor's, as `mappedInterfaces` does. Carbon's Find helpers
 * test this table alone (`blueexposure/Find.cpp:159-173`).
 *
 * @param {Function} Constructor The class to ask about.
 * @returns {Set<Function>} Empty when nothing is mapped. Do not mutate.
 */
export function ownMappedInterfaces(Constructor)
{
    if (typeof Constructor !== "function") return new Set();
    const table = Constructor[MAPPED];
    return table ? table.interfaces : new Set();
}


/**
 * The class a class's exposure chains to: Carbon's `ClassInfo::mParentClassInfo`,
 * set by `EXPOSURE_CHAINTO` (BlueExposureMacros.h:136-138). A class with no own
 * table answers with its nearest JS ancestor's, as `mappedInterfaces` does.
 *
 * @param {Function} Constructor The class to ask about.
 * @returns {Function|null} The chained class, or null at the end of the chain.
 */
export function exposureChainTo(Constructor)
{
    if (typeof Constructor !== "function") return null;
    const table = Constructor[MAPPED];
    return table ? table.chainTo : null;
}


/** Resolves an exposure table, optionally validating an unpublished replacement. */
function ResolveInterfaceTable(Constructor, visiting = null, replacement = null)
{
    if (typeof Constructor !== "function") return new Set();
    let table;
    if (replacement)
    {
        // A child with no own record would inherit the replacement too. Walking
        // the lookup here detects a chain back through such a child before the
        // new record is published.
        for (let current = Constructor; current; current = Object.getPrototypeOf(current))
        {
            if (current === replacement.Constructor)
            {
                table = replacement.table;
                break;
            }
            if (Object.hasOwn(current, MAPPED))
            {
                table = current[MAPPED];
                break;
            }
        }
    }
    else table = Constructor[MAPPED];

    if (!table) return new Set();
    visiting ??= new Set();
    if (visiting.has(table)) throw new TypeError("carbon.chainTo exposure chain contains a cycle.");
    visiting.add(table);
    const result = new Set(table.interfaces);
    if (table.chainTo)
    {
        for (const Interface of ResolveInterfaceTable(table.chainTo, visiting, replacement)) result.add(Interface);
    }
    visiting.delete(table);
    return result;
}


/**
 * Whether a class declares its own exposure table (`interface`/`chainTo`), as
 * every exposed class does, rather than being a listed interface.
 *
 * @param {Function} Constructor The class to ask about.
 * @returns {boolean} True when the class carries its own table.
 */
export function hasOwnInterfaceTable(Constructor)
{
    return typeof Constructor === "function" && Object.hasOwn(Constructor, MAPPED);
}


/**
 * The class's own exposure table: EXPOSURE_BEGIN_IMP inserts IRoot, then the
 * class, before MAP_INTERFACE (BlueExposureMacrosPython.h:31,39-42).
 *
 * Adapted: IRoot is resolved lazily through the schema-supplied registration
 * lookup when entries are read, avoiding a Blue dependency or import cycle. Tables
 * declared before IRoot registers receive its entry on their next access.
 * Unregistered IRoot is never represented by a fabricated class or null entry.
 *
 * @param {Function} Constructor The class being declared.
 * @param {string} decoratorName For the error message.
 * @returns {{interfaces: Set<Function>, chainTo: Function|null}} The own table.
 */
function OwnInterfaceTable(Constructor, decoratorName)
{
    if (typeof Constructor !== "function" || !Constructor.prototype)
        throw new TypeError(`carbon.${decoratorName} requires a class constructor.`);
    if (Object.hasOwn(Constructor, MAPPED)) return Constructor[MAPPED];
    const interfaces = new Set([ Constructor ]);
    const table = {
        get interfaces()
        {
            const root = resolveInterfaceClass("IRoot");
            if (root && interfaces.values().next().value !== root)
            {
                const entries = new Set(interfaces);
                interfaces.clear();
                interfaces.add(root);
                for (const entry of entries) interfaces.add(entry);
            }
            return interfaces;
        },
        chainTo: null
    };
    Object.defineProperty(Constructor, MAPPED, { value: table, configurable: true });
    return table;
}


/**
 * The `@be.mapInterface(X, Y, ...)` class decorator: Carbon's
 * `MAP_INTERFACE` lines (BlueExposureMacros.h:171-175). IRoot and the class
 * precede the explicit entries, as `EXPOSURE_BEGIN` adds both.
 * Without `exposureChainTo` the table ends here, as `EXPOSURE_END()` does. Called with
 * no interfaces it declares a table holding IRoot and the class itself.
 *
 * WHY THIS IS NOT THE SAME FACT AS THE BASE LIST, with the case that settles
 * it. `MAP_INTERFACE` pushes an `InterfaceEntry` of IID and offset onto
 * `s_interfaces` (`BlueExposureMacros.h:171-175`) - a QueryInterface table -
 * and `BlueCastPtr` reads that table. It is NOT script-only; `blue/src` uses
 * it throughout. The black-file reader branches on it:
 *
 *     IInitializePtr init( BlueCastPtr( instance ) );
 *     if( !init ) { notify = BlueCastPtr( instance ); }
 *                                       // BlackReader.cpp:411-422
 *
 * A class that MAPS `IInitialize` is hydrated by reading every member and
 * then calling `Initialize()` once, with NO per-property notification. One
 * that does not map it gets `OnModified` per property instead. Inheriting
 * `IInitialize` does not put it in that table, so a class can implement
 * `Initialize` and still take the notify branch - which is why method
 * presence is the wrong test and this record is the right one.
 *
 * IT DESCRIBES AND DOES NOT INSTALL. Nothing is added to the prototype, and
 * `cast` deliberately does not read it: `cast` ports `dynamic_cast`, which
 * answers to the base list. Exposure is asked through
 * `blue.classes.QueryThisInterface`, so the two casts can never be confused.
 *
 * @param {Function[]} Interfaces The mapped interfaces, in `_Blue.cpp` order.
 * @param {boolean} [sourceOrder=false] Preserve source order for separate Stage-3 map decorators.
 * @returns {Function} A Stage-3 or imperative class decorator.
 */
export function carbonInterfaceDecorator(Interfaces, sourceOrder = false)
{
    const mapped = Array.isArray(Interfaces) ? Interfaces : [ Interfaces ];
    for (const Interface of mapped)
    {
        if (typeof Interface !== "function" || !Interface.prototype)
            throw new TypeError("carbon.interface requires interface classes.");
    }
    return function (value, context)
    {
        if (context && typeof context === "object" && context.kind !== "class")
            throw new TypeError("carbon.interface only supports classes.");
        EditInterfaceTable(value, "interface", table =>
        {
            if (sourceOrder && context)
            {
                // Stage-3 applies class decorators bottom-up. Insert each source row
                // after the implicit self entry so the native query order stays top-down.
                const entries = [ ...table.interfaces ];
                let index = entries.indexOf(value) + 1;
                for (const Interface of mapped)
                {
                    if (!entries.includes(Interface)) entries.splice(index++, 0, Interface);
                }
                table.interfaces.clear();
                for (const Interface of entries) table.interfaces.add(Interface);
            }
            else
            {
                for (const Interface of mapped) table.interfaces.add(Interface);
            }
        });
    };
}


/**
 * The `@be.exposureChainTo(Parent)` class decorator: Carbon's
 * `EXPOSURE_CHAINTO( Parent )` (BlueExposureMacros.h:136-138). After the
 * class's own entries, QueryInterface continues into `Parent`'s table
 * (BlueClasses.cpp:388-400). The chain is declared, not taken from `extends`.
 *
 * @param {Function} Parent The class whose table follows this one.
 * @returns {Function} A Stage-3 or imperative class decorator.
 */
export function carbonChainToDecorator(Parent)
{
    if (typeof Parent !== "function" || !Parent.prototype)
        throw new TypeError("carbon.chainTo requires a class constructor.");
    return function (value, context)
    {
        if (context && typeof context === "object" && context.kind !== "class")
            throw new TypeError("carbon.chainTo only supports classes.");
        EditInterfaceTable(value, "chainTo", table =>
        {
            if (table.chainTo) throw new TypeError("carbon.chainTo may be declared once per class.");
            ResolveInterfaceTable(value, new Set(), { Constructor: value, table: { interfaces: table.interfaces, chainTo: Parent } });
            table.chainTo = Parent;
        });
    };
}
