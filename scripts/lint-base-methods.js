import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { matchingImportEntry } from "./layering.js";
import { inventoryRuntime } from "./lib/decorator-target-inventory.js";

const PLATFORM_BASES = new Set([ "Array", "Error", "TypeError", "RangeError", "Map", "Set", "Object" ]);
const LIFETIME_HOOKS = new Set([ "constructor", "_Destructor", "OnDestruct" ]);

/**
 * Checks declared base obligations against actual methods and the JavaScript prototype chain.
 * Bag bases supply obligations and cast facts; they never supply implementations.
 * Constructors and lifetime hooks follow their separate construction/teardown contracts.
 * @param {object[]} classes Parsed class records from inventoryRuntime.
 * @param {(module: string) => boolean} [isExternalModule] Whether an import specifier names another package, whose
 *   classes are not in the inventory: a base imported from one is not followed.
 * @returns {object[]} Missing methods and unresolved or cyclic base references.
 */
export function auditBaseMethods(classes, isExternalModule = () => false)
{
    const byName = new Map(), issues = [], actualCache = new Map(), requiredCache = new Map();
    for (const record of classes)
    {
        const list = byName.get(record.name) ?? [];
        list.push(record);
        byName.set(record.name, list);
    }

    /** Resolves the inventory's local import name without importing runtime source. */
    function resolve(record, name)
    {
        if (!name) return null;
        const imported = record.imports.flatMap(item => item.specifiers.map(specifier => ({ ...specifier, module: item.module })))
            .find(item => item.local === name);
        if (imported && isExternalModule(imported.module)) return null;
        const candidates = byName.get(imported?.imported ?? name) ?? [];
        if (!imported && !candidates.length && PLATFORM_BASES.has(name)) return null;
        const local = candidates.find(item => item.source === record.source);
        if (local) return local;
        if (candidates.length === 1) return candidates[0];
        issues.push({ source: record.source, class: record.name, base: name, reason: "unresolved base" });
        return null;
    }

    /** Reads only literal base lists from supported class definitions. */
    function bases(record)
    {
        const bags = [ ...record.definitions.map(item => item.value), ...record.decorators.map(item => item.args?.[0]) ];
        const bag = bags.find(item => item && Object.hasOwn(item, "inherit"));
        if (!bag) return [];
        if (!Array.isArray(bag.inherit))
        {
            issues.push({ source: record.source, class: record.name, reason: "unresolved base list" });
            return [];
        }
        return bag.inherit.map(item => item.$expr ?? item);
    }

    /** Actual declarations, including explicit abstract bodies and installed unused-method throwers. */
    function own(record)
    {
        const methods = new Set(record.members.filter(member => !member.static
            && [ "method", "get", "set" ].includes(member.kind)
            && !LIFETIME_HOOKS.has(member.name)).map(member => member.name));
        const definitions = [ ...record.definitions.map(item => item.value), ...record.decorators.map(item => item.args?.[0]) ];
        for (const definition of definitions)
            for (const name of definition?.unused ?? []) methods.add(name);
        return methods;
    }

    /** Follows only extends for implementations, or also declared bases for obligations. */
    function collect(record, obligations, visiting = new Set())
    {
        if (!record) return new Set();
        const cache = obligations ? requiredCache : actualCache;
        if (cache.has(record)) return cache.get(record);
        if (visiting.has(record))
        {
            issues.push({ source: record.source, class: record.name, reason: "cyclic base chain" });
            return new Set();
        }
        visiting.add(record);
        const result = own(record);
        const parents = obligations ? [ record.extends, ...bases(record) ] : [ record.extends ];
        for (const name of parents)
            for (const method of collect(resolve(record, name), obligations, visiting)) result.add(method);
        visiting.delete(record);
        cache.set(record, result);
        return result;
    }

    for (const record of classes)
    {
        const provided = collect(record, false);
        for (const base of bases(record))
            for (const method of collect(resolve(record, base), true))
                if (!provided.has(method)) issues.push({ source: record.source, class: record.name, base, method, reason: "missing explicit method" });
    }
    return [ ...new Map(issues.map(issue => [ JSON.stringify(issue), issue ])).values() ];
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
{
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    const inventory = inventoryRuntime(root);
    const { imports } = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    /** Whether a specifier is a package's name, or a "#" import package.json maps to one. */
    const isExternalModule = module =>
    {
        if (!module.startsWith("#")) return !module.startsWith(".");
        const entry = matchingImportEntry(module, imports);
        return entry !== null && !entry[1].startsWith("./");
    };
    const classes = inventory.classes.filter(record => !record.dropped);
    const issues = [ ...inventory.diagnostics.filter(item => item.kind === "parse-error"), ...auditBaseMethods(classes, isExternalModule) ];
    for (const issue of issues) console.error(JSON.stringify(issue));
    console.log(`Base methods: ${classes.length} classes, ${issues.length} findings.`);
    if (issues.length) process.exitCode = 1;
}
