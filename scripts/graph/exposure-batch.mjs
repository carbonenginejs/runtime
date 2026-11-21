// Strict, explicit-class exposure evidence. Use a coordinator-confirmed build and hold BUILD.lock for dist reads.
// Legacy declarations have separate member and method tables; only bags declare their interleaving.
// Donor parity uses lint-exposure-bags' comparator. This tool never writes or widens its baseline.
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parse } from "@babel/parser";
import traverseModule from "@babel/traverse";
import { compareBag, readBags, readCarbonExposures, readOptionalArgCounts } from "../lint-exposure-bags.js";
import { loadQualifiedReports, refreshReports } from "../lib/exposure-report-provenance.js";

const traverse = traverseModule.default ?? traverseModule;
const runtimeRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const modes = { MAP_METHOD: null, MAP_METHOD_AND_WRAP: "WRAP", MAP_METHOD_AND_WRAP_OPTIONAL_ARGS: "WRAP_OPTIONAL_ARGS", MAP_METHOD_AS_METHOD: "AS_METHOD" };
const properties = { MAP_PROPERTY: "PROP", MAP_PROPERTY_READONLY: "PROP_RO", MAP_PROPERTY_PERSISTED: "PROP_PERSISTED" };
/** The macro of each bag row kind, and of each method mode (`readRow`'s spellings). */
const ROW_MACROS = { ATTR: "MAP_ATTRIBUTE", ATTR_INDEX: "MAP_ATTRIBUTE", ATTR_CHOOSER: "MAP_ATTRIBUTE_WITH_CHOOSER", PROP: "MAP_PROPERTY", PROP_RO: "MAP_PROPERTY_READONLY", PROP_PERSISTED: "MAP_PROPERTY_PERSISTED" };
const METHOD_MACROS = Object.fromEntries(Object.entries(modes).map(([ macro, mode ]) => [ mode, macro ]));
const hash = value => createHash("sha256").update(value).digest("hex");
const json = file => JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Find exactly one supported decorator declaration for the requested registered name; never infer coverage from a file scan. */
export function readBatchDeclaration(source, name)
{
    const ast = parse(source, { sourceType: "module", plugins: [ "decorators" ] });
    const declarations = [];
    traverse(ast, { Class(classPath)
    {
        for (const decorator of classPath.node.decorators ?? [])
        {
            const call = decorator.expression;
            if (call.type !== "CallExpression" || call.callee.type !== "MemberExpression"
                || call.callee.object.name !== "be" || call.callee.property.name !== "define") continue;
            const argument = call.arguments[0];
            const nameNode = argument?.type === "ObjectExpression"
                ? argument.properties.find(p => p.type === "ObjectProperty" && (p.key.name ?? p.key.value) === "name")?.value : argument;
            if (nameNode?.type !== "StringLiteral" || nameNode.value !== name) continue;
            const form = argument.type === "ObjectExpression" ? "bag" : "legacy";
            if (form === "bag")
            {
                const decorators = [ ...(classPath.node.decorators ?? []), ...classPath.node.body.body.flatMap(m => m.decorators ?? []) ];
                if (decorators.some(d => d.expression.callee?.object?.name === "be" && /^map|^exposureChainTo$/.test(d.expression.callee?.property?.name ?? "")))
                    throw new Error(`${name}: mixed bag and legacy exposure decorators require separate inspection`);
            }
            declarations.push({ form, className: classPath.node.id?.name, bag: form === "bag" ? readBags(source).find(b => b.name === name) : null });
        }
    } });
    if (declarations.length !== 1) throw new Error(`${name}: expected exactly one supported be.define declaration; found ${declarations.length}`);
    return declarations[0];
}

/** Normalize an actual runtime exposure record, retaining payloads the existing donor comparator does not compare. */
export function normalizeExposure(name, key, exposure, index = -1)
{
    if (!exposure?.macro) throw new Error(`${name}: no Carbon exposure macro`);
    const { macro } = exposure;
    let kind;
    if (macro === "MAP_ATTRIBUTE") kind = index >= 0 ? "ATTR_INDEX" : "ATTR";
    else if (macro === "MAP_ATTRIBUTE_WITH_CHOOSER") kind = "ATTR_CHOOSER";
    else if (macro in properties) kind = properties[macro];
    else if (macro in modes) kind = "METHOD";
    else throw new Error(`${name}: unsupported runtime macro ${macro}`);
    if (macro === "MAP_METHOD_AND_WRAP_OPTIONAL_ARGS" && !Number.isSafeInteger(exposure.numOptional))
        throw new Error(`${name}: missing optional-argument count`);
    return {
        kind, name, key, macro,
        ...(exposure.flags === undefined ? {} : { flags: exposure.flags }),
        ...(kind === "METHOD" ? { mode: modes[macro] } : {}),
        ...(exposure.numOptional === undefined ? {} : { numOptional: exposure.numOptional }),
        ...(index >= 0 ? { index } : {}),
        ...(Object.hasOwn(exposure, "chooser") ? { chooser: exposure.chooser } : {})
    };
}

/**
 * Capture compiled order, aliases and dispatch separately; no instance construction. The table holds one row per member
 * row of the bag, in its order, so each row's macro and flags as written come from the bag's row (`readBags`); a class with
 * no bag has no rows. The methods are the bag's method rows, in its order.
 */
export function captureRuntime(Constructor, ClassInfo, baseList, nameOf, bag)
{
    const ci = ClassInfo.exposeToBlue(Constructor);
    const authored = (bag?.members ?? []).filter(row => row.kind in ROW_MACROS);
    if (authored.length !== ci.memberTable.length) throw new Error(`${ci.classId}: ${ci.memberTable.length} table rows, ${authored.length} bag rows`);
    const members = ci.memberTable.map((row, i) =>
    {
        if (authored[i].name !== row.name) throw new Error(`${row.name}: the bag's row ${i} is ${authored[i].name}`);
        const exposure = { macro: ROW_MACROS[authored[i].kind], flags: authored[i].flags, ...(authored[i].kind === "ATTR_CHOOSER" ? { chooser: authored[i].chooser } : {}) };
        const member = normalizeExposure(row.name, row.key, exposure, row.index);
        if (!Number.isSafeInteger(row.editFlags)) throw new Error(`${row.name}: unreadable compiled edit flags`);
        return { ...member, flags: row.editFlags, declarationFlags: exposure.flags };
    });
    const methods = [];
    for (const row of bag?.members ?? [])
    {
        if (row.kind !== "METHOD") continue;
        methods.push(normalizeExposure(row.name, row.key, { macro: METHOD_MACROS[row.mode ?? null], ...(row.numOptional === undefined ? {} : { numOptional: row.numOptional }) }));
    }
    const accessors = Object.entries(Object.getOwnPropertyDescriptors(Constructor.prototype)).filter(([, d]) => d.get).map(([ key ]) => key);
    return {
        members, methods, interfaces: ci.interfaceTable.slice(), chainTo: ci.parentClassInfo?.classId ?? null,
        bases: baseList(Constructor).map(Base => nameOf(Base)),
        pyMethods: ci.pyMethodTable.map(row => ({ name: row.name, key: row.key, origin: row.origin })), accessors
    };
}

/** Require one unambiguous donor block across the qualified report pair; overlapping copies must be identical. */
export function donorRowsFor(reports, name)
{
    const candidates = reports.flatMap(r => r.classes.filter(c => c.name === name && c.blue?.exposures?.length).map(c => c.blue));
    if (!candidates.length) throw new Error(`${name}: no scanned Carbon exposure`);
    if (candidates.some(c => c.exposures.length !== 1 || !Array.isArray(c.rows))) throw new Error(`${name}: ambiguous or unreadable Carbon exposure`);
    if (candidates.some(c => !same(c.rows, candidates[0].rows) || !same(c.exposures, candidates[0].exposures)))
        throw new Error(`${name}: conflicting donor blocks across reports`);
    return readCarbonExposures(reports).get(name);
}

/** Compare the two actual legacy tables separately, plus effective interface membership and the exposure chain. */
export function compareRuntime(name, snapshot, rows)
{
    const findings = [];
    for (const member of snapshot.members)
        if (member.declarationFlags !== undefined && member.flags !== member.declarationFlags)
            findings.push({ key: `members:${member.name} compiled flags`, detail: `Declaration flags ${member.declarationFlags}; compiled table flags ${member.flags}.` });
    for (const [ table, kinds ] of [ [ "members", [ "ATTR", "PROP" ] ], [ "methods", [ "METHOD", "ICACHEABLE" ] ] ])
    {
        // ICACHEABLE expands to two methods. Its authored macro cannot be recovered from runtime metadata.
        if (rows.some(row => row.kind === "ICACHEABLE")) throw new Error(`${name}: ICACHEABLE runtime expansion needs explicit qualification`);
        const bag = { name, members: snapshot[table], interfaces: [], chainTo: null, problems: [], accessors: new Set(snapshot.accessors) };
        for (const finding of compareBag(bag, rows.filter(row => kinds.includes(row.kind))))
            findings.push({ ...finding, key: `${table}:${finding.key}` });
    }
    // EXPOSURE_BEGIN_IMP generates IRoot and self before explicit MAP_INTERFACE rows (BlueExposureMacrosPython.h:23-42).
    const expected = new Set([ "IRoot", name, ...rows.filter(row => row.kind === "INTERFACE").map(row => row.name) ]);
    const actual = new Set(snapshot.interfaces);
    for (const item of expected) if (!actual.has(item)) findings.push({ key: `runtime interface ${item} missing`, detail: `The compiled table lacks ${item}.` });
    for (const item of actual) if (!expected.has(item)) findings.push({ key: `runtime interface ${item} extra`, detail: `The compiled table additionally maps ${item}.` });
    const chains = rows.filter(row => row.kind === "CHAINTO");
    if (chains.length > 1) throw new Error(`${name}: multiple donor chains need explicit qualification`);
    if (snapshot.chainTo !== (chains[0]?.name ?? null)) findings.push({ key: "runtime chainTo", detail: `Runtime ${snapshot.chainTo}; Carbon ${chains[0]?.name ?? null}.` });
    return findings;
}

/** A before/after inventory, preserving every row and payload change for review rather than accepting a finding count. */
export function compareSnapshots(before, after)
{
    if (!before.complete || !after.complete) throw new Error("Cannot compare incomplete batch coverage");
    if (!same(before.reportHashes, after.reportHashes)) throw new Error("Before/after donor reports differ");
    const identity = report => report.classes.map(c => `${c.name}#${c.file}`).sort();
    if (!same(identity(before), identity(after))) throw new Error("Before/after class coverage differs");
    return after.classes.map(current =>
    {
        const previous = before.classes.find(c => c.name === current.name);
        const oldKeys = new Set(previous.findings.map(f => f.key));
        const newKeys = new Set(current.findings.map(f => f.key));
        return {
            name: current.name,
            changedTables: Object.keys(current.runtime).filter(key => !same(previous.runtime[key], current.runtime[key])),
            addedFindings: [ ...newKeys ].filter(key => !oldKeys.has(key)),
            resolvedFindings: [ ...oldKeys ].filter(key => !newKeys.has(key)),
            retainedFindings: [ ...newKeys ].filter(key => oldKeys.has(key))
        };
    });
}

/** Unreviewed runtime changes require review even when donor row parity has no findings. */
export function batchStatus(result)
{
    if (!result.complete) return "unresolved";
    return result.classes.some(c => c.findings.length) || result.delta?.some(change => change.changedTables.length)
        ? "differences" : "clean";
}

async function main(argv)
{
    const options = {};
    for (let i = 0; i < argv.length; i += 2)
    {
        if (!argv[i].startsWith("--") || !argv[i + 1] || argv[i + 1].startsWith("--")) throw new Error(`Expected a value for ${argv[i]}`);
        options[argv[i].slice(2)] = argv[i + 1];
    }
    if (options["refresh-reports"])
    {
        if (!options["carbon-root"] || !options["tools-root"]) throw new Error("Refresh requires --carbon-root and --tools-root");
        await refreshReports({ carbonRoot: path.resolve(options["carbon-root"]), toolsRoot: path.resolve(options["tools-root"]), reportRoot: path.resolve(options["refresh-reports"]) });
        console.log(`Qualified reports: ${path.resolve(options["refresh-reports"])}`);
        return;
    }
    for (const key of [ "batch", "reports", "build", "output" ]) if (!options[key]) throw new Error(`Missing --${key}`);
    if (!/^[a-f0-9]{40}$/.test(options.build)) throw new Error("--build must be the coordinator-confirmed full build commit");
    const batch = json(options.batch);
    if (!Array.isArray(batch) || !batch.length || new Set(batch.map(c => c.name)).size !== batch.length) throw new Error("Batch must name unique expected classes");
    const { reports, provenance } = await loadQualifiedReports(path.resolve(options.reports));
    const dist = path.resolve(runtimeRoot, options.dist ?? "npm/dist");
    const load = file => import(pathToFileURL(path.join(dist, file)).href);
    await load("blue/index.js");
    const { getRegisteredClassName } = await load("global/blueexposure/className.js");
    const { ClassInfo } = await load("global/blueexposure/ClassInfo.js");
    const { baseList } = await load("blue/compose/interface.js");
    const result = {
        version: 1, generatedAt: new Date().toISOString(), build: options.build, dist, reportHashes: provenance.reportHashes, provenance,
        expected: batch.map(c => c.name), complete: true, classes: [],
        limitations: [ "Legacy has no authored cross-table interleaving; member and own-method sequences are compared separately.",
            "Runtime membership cannot prove redundant explicit IRoot/self mappings; bag syntax is checked separately.",
            "Index and chooser payloads are preserved in snapshots and deltas; the donor comparator does not prove their semantic equivalence.",
            "Property row parity does not prove getter behavior. Run the class behavior tests and carbon-declarations gate too.",
            "Build identity is supplied by the coordinator; source files are checked against that commit, and loaded module hashes are recorded." ]
    };
    for (const entry of batch)
    {
        const item = { name: entry.name, file: entry.file, examined: false, findings: [] };
        result.classes.push(item);
        try
        {
            if (typeof entry.file !== "string" || !/^src\/.+\.js$/.test(entry.file) || entry.file.split("/").includes("..")) throw new Error("Expected a relative src/*.js file");
            const file = path.join(runtimeRoot, entry.file);
            const source = readFileSync(file, "utf8");
            const committed = execFileSync("git", [ "-C", runtimeRoot, "show", `${options.build}:${entry.file}` ], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
            if (source.replace(/\r\n/g, "\n") !== committed.replace(/\r\n/g, "\n")) throw new Error("Source does not match the supplied build commit");
            const declaration = readBatchDeclaration(source, entry.name);
            item.form = declaration.form;
            item.sourceHash = hash(source);
            const moduleFile = entry.file.slice(4);
            item.distHash = hash(readFileSync(path.join(dist, moduleFile)));
            const module = await load(moduleFile);
            const Constructor = module[entry.export ?? declaration.className];
            if (typeof Constructor !== "function" || getRegisteredClassName(Constructor) !== entry.name) throw new Error("Requested class is not exported and registered under its expected name");
            const rows = donorRowsFor(reports, entry.name);
            readOptionalArgCounts(new Map([ [ entry.name, rows ] ]), provenance.carbonRoot);
            if (rows.some(row => row.macro === "MAP_METHOD_AND_WRAP_OPTIONAL_ARGS" && !Number.isSafeInteger(row.numOptional))) throw new Error("Unresolved donor optional-argument count");
            item.donorRows = rows;
            item.runtime = captureRuntime(Constructor, ClassInfo, baseList, getRegisteredClassName, declaration.bag);
            item.findings = compareRuntime(entry.name, item.runtime, rows);
            if (declaration.bag)
            {
                if (declaration.bag.problems.length) throw new Error(`Unreadable bag: ${declaration.bag.problems.join("; ")}`);
                for (const finding of compareBag(declaration.bag, rows)) item.findings.push({ ...finding, key: `bag:${finding.key}` });
                item.authoredRows = declaration.bag.members;
            }
            item.examined = true;
        }
        catch (error)
        {
            item.unresolved = error.message;
            result.complete = false;
        }
    }
    // Freshness also holds at the end, including donor files used to enrich optional counts.
    await loadQualifiedReports(path.resolve(options.reports));
    if (options.before) result.delta = compareSnapshots(json(options.before), result);
    result.status = batchStatus(result);
    writeFileSync(options.output, JSON.stringify(result, null, 2) + "\n", { flag: "wx" });
    for (const item of result.classes) console.log(`${item.name}: ${item.examined ? `${item.form}, ${item.findings.length} difference(s)` : `UNRESOLVED: ${item.unresolved}`}`);
    console.log(`Coverage ${result.classes.filter(c => c.examined).length}/${batch.length}; ${result.status}. Evidence: ${options.output}`);
    process.exitCode = result.complete ? (result.status === "clean" ? 0 : 1) : 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
{
    try { await main(process.argv.slice(2)); }
    catch (error) { console.error(error.message); process.exitCode = 2; }
}
