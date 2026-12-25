// Exposure-bag parity: every `@be.define({ name, interfaces, members, chainTo })`
// bag against the exposure block Carbon writes
// for that class, row by row.
//
// WHERE CARBON'S ROWS COME FROM. tools-core's carbon-blue scanner reads every
// _Blue.cpp and records each class's exposure macros in source order
// (`blue.rows`). Its reports are scan output, not source, so they are
// gitignored; this lint reads them from the sibling tools-core checkout, or
// from CARBON_BLUE_REPORTS, the way lint-native-method-parity reads
// tools-core's schema build. With no report it SKIPS and says how to make one,
// like the lints that read CARBON_ROOT. Its tests use fixtures and never need
// Carbon.
//
// WHAT IS COMPARED, per bag:
// - the bag's name names a Carbon exposure block;
// - each member row's kind (macro, method mode included), exposed name and
//   flags (as Carbon's EDITFLAGS values, so READ | WRITE is READWRITE);
// - the JS key a row lands on: for an attribute, its exposed name (no m_);
//   `_` plus its name only for a member private in Blue (HIDDEN); an index
//   row on its array member's name; for a method, the C++ method it maps
//   (`_` first when private), or, where that method is Python glue (PyX, _PyX,
//   XFromScript, XPython), its exposed name, or also the glue's own name when
//   a C++ method of the exposed name exists; or an overload variant of any of
//   them (`Name__Suffix`).
//   A property is checked by exposed name only: it sits on an accessor or on
//   the plain field that stores it under that name;
// - the order of the member rows;
// - interfaces and chainTo, as sets. Carbon's MAP_INTERFACE of IRoot or of
//   the class itself is implied by the bag, which may list its own class.
// A MAPFLOATARRAYSIZE row, or a MAP_ATTRIBUTE over one field of an array
// element (m_x[i].field), is satisfied by a property row on a getter under its
// exposed name: PROP_RO for READ, PROP_PERSISTED for READWRITE | PERSIST.
// MAP_FUNCTION rows are skipped: they register module functions
// (BlueRegistration.h:226-230), not members of the enclosing class.
// Python construction rows (the exposed name `__init__`, or a row mapping
// `__init__`, `Py__init__` or `py__init__`) are not expected: construction has
// no JavaScript method, so its row goes with the method, and a bag that still
// carries one is a finding.
//
// Classes with no bag are not read. Findings are a shrink-only baseline
// (exposure-bag-baseline.json): a new one fails, and one that is fixed must be
// written out with --write.

import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { parse } from "@babel/parser";
import traverseModule from "@babel/traverse";
import { baselineProblems, filesUnder } from "./lib/carbon-source-index.js";
import { isUnshippedSource } from "./lib/unshipped-source.js";

const traverse = traverseModule.default ?? traverseModule;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const baselinePath = path.join(root, "scripts", "exposure-bag-baseline.json");
const defaultReports = path.resolve(root, "..", "tools-core", "scripts", "carbon-blue", "reports");
const REPORT_FILES = [ "latest.json", "trinity-root-latest.json" ];

/**
 * A Python glue method's name: PyX or _PyX, X in either case (MotherLode's Pyitems and PynWeak, MotherLode_Blue.cpp:60,
 * 75; py__init__ too, TriStepClear_Blue.cpp:80-82), XFromScript, or XPython (Tr2HostBitmap's CopyFromRenderTargetPython,
 * Tr2HostBitmap_Blue.cpp:476-478).
 */
export const GLUE_METHOD = /^_?[Pp]y(?=[A-Za-z_])|FromScript$|Python$/;

/** The C++ methods Python construction maps (AudEmitter_Blue.cpp:52-55, TriStepClear_Blue.cpp:80-82, Tr2GpuBuffer.h:74). */
const PYTHON_CONSTRUCTION = new Set([ "__init__", "Py__init__", "py__init__" ]);

/**
 * Whether a method row is Python construction: exposed as `__init__`, or mapping one of construction's C++ methods.
 *
 * @param {string} name The exposed name.
 * @param {string|null|undefined} method The C++ method or JS key the row maps.
 * @returns {boolean} True for a construction row, which no bag is expected to carry.
 */
export function isPythonConstruction(name, method)
{
    return name === "__init__" || (typeof method === "string" && PYTHON_CONSTRUCTION.has(method.split("::").pop()));
}

/** Carbon's EDITFLAGS (blueexposure/include/BlueTypes.h:283-311). */
export const EDIT_FLAGS = {
    NONE: 0x000, READ: 0x001, WRITE: 0x002, READWRITE: 0x003, NOTIFY: 0x004, HIDDEN: 0x008, MODMASK: 0x00F,
    PERSIST: 0x010, RPERSIST: 0x020, SERMASK: 0x0F0, FLAGS: 0x100, ENUM: 0x200, EDMASK: 0xF00, PERSISTONLY: 0x018
};

/** The bag's row kinds and method modes, by the `be` constant a row is written with. */
const ROW_KINDS = new Set([ "ATTR", "ATTR_CHOOSER", "ATTR_INDEX", "ATTR_BINARY", "PROP", "PROP_RO", "PROP_PERSISTED", "METHOD", "ICACHEABLE_METHODS" ]);
const METHOD_MODES = { WRAP: "MAP_METHOD_AND_WRAP", WRAP_OPTIONAL_ARGS: "MAP_METHOD_AND_WRAP_OPTIONAL_ARGS", AS_METHOD: "MAP_METHOD_AS_METHOD" };
const PROPERTY_MACROS = { PROP: "MAP_PROPERTY", PROP_RO: "MAP_PROPERTY_READONLY", PROP_PERSISTED: "MAP_PROPERTY_PERSISTED" };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
{
    await main();
}

async function main()
{
    const reportRoot = path.resolve(process.env.CARBON_BLUE_REPORTS ?? defaultReports);
    const reports = REPORT_FILES.map(file => path.join(reportRoot, file)).filter(file => existsSync(file));
    if (!reports.length)
    {
        console.log(`Exposure bags SKIPPED: no carbon-blue report in ${reportRoot}. Run \`npm run scan\` and \`npm run scan:trinity\` `
            + "in tools-core against a Carbon checkout, or set CARBON_BLUE_REPORTS.");
        return;
    }
    const parsed = reports.map(file => JSON.parse(readFileSync(file, "utf8")));
    const carbon = readCarbonExposures(parsed);
    const methods = readCarbonMethods(parsed);
    readOptionalArgCounts(carbon, process.env.CARBON_ROOT ?? parsed[0].carbonRoot);

    const findings = new Map();
    let bagCount = 0;
    for (const file of await filesUnder(path.join(root, "src"), [ ".js" ]))
    {
        if (isUnshippedSource(path.relative(root, file))) continue;
        const source = await readFile(file, "utf8");
        if (!source.includes("be.define")) continue;
        for (const bag of readBags(source, file))
        {
            bagCount++;
            for (const finding of compareBag(bag, carbon.get(bag.replaces ?? bag.name), methods.get(bag.replaces ?? bag.name)))
                findings.set(`${bag.name}#${finding.key}`, finding.detail);
        }
    }

    const passed = await baselineProblems(findings, baselinePath, process.argv.includes("--write"));
    console.log(`Exposure bags: ${bagCount} bag(s) against Carbon's exposure blocks, ${findings.size} finding(s) recorded.`);
    if (!passed) process.exitCode = 1;
}

/**
 * Carbon's exposure block per class from carbon-blue reports: the record holding the class's EXPOSURE_BEGIN, the first report
 * that has one winning (the full scan before the trinity-root scan).
 *
 * @param {object[]} reports carbon-blue reports.
 * @returns {Map<string, object[]>} Each exposed class's rows, in Carbon's source order.
 */
export function readCarbonExposures(reports)
{
    const exposures = new Map();
    for (const report of reports)
    {
        for (const record of report.classes)
        {
            const blue = record.blue;
            if (!blue || !blue.exposures || !blue.exposures.length || exposures.has(record.name)) continue;
            if (!Array.isArray(blue.rows)) throw new Error(`carbon-blue report predates exposure rows (${record.name}): regenerate it in tools-core.`);
            exposures.set(record.name, blue.rows);
        }
    }
    return exposures;
}

/**
 * Each class's C++ method names, its own and its bases' as the reports record them, so a glue row can tell whether
 * its exposed name is already a method's.
 *
 * @param {object[]} reports carbon-blue reports.
 * @returns {Map<string, Set<string>>} Method names by class.
 */
export function readCarbonMethods(reports)
{
    const records = new Map();
    for (const report of reports)
    {
        for (const record of report.classes)
        {
            if (!records.has(record.name)) records.set(record.name, { methods: new Set(), bases: [] });
            const entry = records.get(record.name);
            for (const method of record.methods || []) entry.methods.add(method.name);
            for (const base of record.bases || []) if (!entry.bases.includes(base)) entry.bases.push(base);
        }
    }
    const collect = (name, into, seen) =>
    {
        const entry = records.get(name.split("<")[0].split("::").pop());
        if (entry === undefined || seen.has(entry)) return into;
        seen.add(entry);
        for (const method of entry.methods) into.add(method);
        for (const base of entry.bases) collect(base, into, seen);
        return into;
    };
    return new Map([ ...records.keys() ].map(name => [ name, collect(name, new Set(), new Set()) ]));
}

/**
 * Adds Carbon's optional-argument count to each MAP_METHOD_AND_WRAP_OPTIONAL_ARGS row, read from the macro's third argument at the
 * `_Blue.cpp` line the report cites (the scanner does not record it). Rows whose source is not under `carbonRoot` are left alone.
 *
 * @param {Map<string, object[]>} exposures Carbon's rows by class, from readCarbonExposures.
 * @param {string|undefined} carbonRoot The Carbon checkout the reports were scanned from.
 */
export function readOptionalArgCounts(exposures, carbonRoot)
{
    if (!carbonRoot || !existsSync(carbonRoot)) return;
    const files = new Map();
    for (const rows of exposures.values())
    {
        for (const row of rows)
        {
            if (row.macro !== "MAP_METHOD_AND_WRAP_OPTIONAL_ARGS" || !row.source || !row.line) continue;
            const file = path.join(carbonRoot, row.source);
            if (!files.has(file)) files.set(file, existsSync(file) ? readFileSync(file, "utf8").split(/\r?\n/) : null);
            const lines = files.get(file);
            if (!lines) continue;
            const text = lines.slice(row.line - 1, row.line + 30).join("\n");
            const count = macroArgument(text, text.indexOf("MAP_METHOD_AND_WRAP_OPTIONAL_ARGS"), 2);
            if (count !== null && /^\d+$/.test(count)) row.numOptional = Number(count);
        }
    }
}

/** The `index`th top-level argument of the macro call starting at `at`, or null. */
function macroArgument(text, at, index)
{
    if (at < 0) return null;
    let i = text.indexOf("(", at) + 1, depth = 0, arg = 0, start = i, inString = false;
    for (; i < text.length; i++)
    {
        const c = text[i];
        if (inString) { if (c === "\\") i++; else if (c === "\"") inString = false; continue; }
        if (c === "\"") inString = true;
        else if (c === "(") depth++;
        else if (c === ")") { if (depth === 0) break; depth--; }
        else if (c === "," && depth === 0) { if (arg === index) return text.slice(start, i).trim(); arg++; start = i + 1; }
    }
    return arg === index ? text.slice(start, i).trim() : null;
}

/**
 * The `be.define` exposure bags written in one source file: as a class decorator (`@be.define({...})`) or called on
 * the class (`be.define({...})(Class)`).
 *
 * @param {string} source The module source.
 * @param {string} [file] Its path, for messages.
 * @returns {Array<{name: string, file: string, line: number, interfaces: string[], chainTo: string|null, members: object[], problems: string[]}>}
 *   Each bag, its rows read from the AST.
 */
export function readBags(source, file = "input.js")
{
    const ast = parse(source, { sourceType: "module", plugins: [ "decorators" ], sourceFilename: file });
    const bags = [];
    // The class's own getters: a MAPFLOATARRAYSIZE row is realised as an accessor under its exposed name.
    const accessors = classNode => new Set(classNode.body.body.filter(member => member.kind === "get" && member.key.type === "Identifier").map(member => member.key.name));
    const bagArgument = call => (call.type === "CallExpression" && isMember(call.callee, "be", "define") && call.arguments.length
        && call.arguments[0].type === "ObjectExpression" && property(call.arguments[0], "name") ? call.arguments[0] : null);
    const classes = new Map();
    const called = [];
    const visit = classPath =>
    {
        if (classPath.node.id) classes.set(classPath.node.id.name, classPath.node);
        for (const decorator of classPath.node.decorators || [])
        {
            const argument = bagArgument(decorator.expression);
            if (argument === null) continue;
            const bag = readBag(argument, file);
            bag.accessors = accessors(classPath.node);
            bags.push(bag);
        }
    };
    traverse(ast, {
        ClassDeclaration: visit,
        ClassExpression: visit,
        CallExpression(callPath)
        {
            const argument = bagArgument(callPath.node.callee);
            if (argument !== null) called.push([ argument, callPath.node.arguments[0] ]);
        }
    });
    for (const [ argument, target ] of called)
    {
        const bag = readBag(argument, file);
        const classNode = target && target.type === "Identifier" ? classes.get(target.name) : undefined;
        bag.accessors = classNode === undefined ? new Set() : accessors(classNode);
        bags.push(bag);
    }
    return bags;
}

/**
 * One `be.define` bag's object, read from the AST: its name, the class it stands for, interfaces, chain and rows.
 *
 * @param {object} node The bag's ObjectExpression.
 * @param {string} file Its path, for messages.
 * @returns {{name: string|null, replaces: string|null, file: string, line: number, interfaces: string[], chainTo: string|null, members: object[], problems: string[]}}
 *   The bag.
 */
export function readBag(node, file)
{
    const problems = [];
    const nameNode = property(node, "name");
    const name = nameNode.type === "StringLiteral" ? nameNode.value : null;
    if (name === null) problems.push("name: not a string literal");
    const interfacesNode = property(node, "interfaces");
    const interfaces = (interfacesNode === undefined ? [] : interfacesNode.elements).map(element => referenceName(element));
    const chainToNode = property(node, "chainTo");
    // A class that stands for a Carbon class (`replaces`) is compared with that class's block.
    const replacesNode = property(node, "replaces");
    const replaces = replacesNode !== undefined && replacesNode.type === "StringLiteral" ? replacesNode.value : null;
    const members = [];
    const membersNode = property(node, "members");
    for (const [ index, rowNode ] of (membersNode === undefined ? [] : membersNode.elements).entries())
    {
        const row = readRow(rowNode);
        if (row === null) continue;
        if (typeof row === "string") problems.push(`row ${index}: ${row}`);
        else members.push(row);
    }
    return { name, replaces, file, line: node.loc.start.line, interfaces, chainTo: chainToNode ? referenceName(chainToNode) : null, members, problems };
}

/**
 * One member row as `{ kind, name, flags?, mode?, key }`; null for one of ours (`meta.ATTR` and the other meta kinds,
 * src/blue/exposure/meta.js:65-67), which stands for no line in Carbon's block and so is left out of the comparison; or a
 * string saying why it cannot be read.
 */
function readRow(node)
{
    if (!node || node.type !== "ArrayExpression") return "not an array";
    const [ kindNode, nameNode, ...rest ] = node.elements;
    if (kindNode && isMember(kindNode, "meta") && ROW_KINDS.has(kindNode.property.name)) return null;
    const kind = kindNode && kindNode.type === "MemberExpression" && isMember(kindNode, "be") ? kindNode.property.name : null;
    if (!ROW_KINDS.has(kind)) return "kind is not a be row constant";
    if (kind === "ICACHEABLE_METHODS") return { kind, name: null, key: null };
    if (!nameNode || nameNode.type !== "StringLiteral") return "name is not a string literal";
    const name = nameNode.value;
    const literal = value => value && value.type === "StringLiteral" ? value.value : undefined;
    switch (kind)
    {
        case "ATTR":
            return { kind, name, flags: flagValue(rest[0]), key: literal(rest[1]) ?? name };
        case "ATTR_CHOOSER":
            return { kind, name, flags: flagValue(rest[0]), chooser: rest[1] !== undefined && rest[1] !== null && rest[1].type === "NullLiteral" ? null : literal(rest[1]), key: literal(rest[2]) ?? name };
        case "ATTR_INDEX":
            return { kind, name, flags: flagValue(rest[0]), key: literal(rest[2]) ?? null };
        case "ATTR_BINARY":
            // MAP_ATTRIBUTE_AS_CUSTOM_BINARY_BLOCK takes no flags (src/blue/exposure/meta.js:55).
            return { kind, name, key: literal(rest[0]) ?? name };
        case "METHOD":
        {
            // No mode, or `undefined` before an explicit method, is plain MAP_METHOD.
            const noMode = !rest[0] || (rest[0].type === "Identifier" && rest[0].name === "undefined");
            const mode = !noMode && isMember(rest[0], "be") ? rest[0].property.name : null;
            if (!noMode && !(mode in METHOD_MODES)) return "method mode is not a be mode constant";
            // WRAP_OPTIONAL_ARGS carries Carbon's optional-argument count before the JS method.
            if (mode === "WRAP_OPTIONAL_ARGS")
            {
                const count = rest[1] && rest[1].type === "NumericLiteral" ? rest[1].value : null;
                return { kind, name, mode, numOptional: count, key: literal(rest[2]) ?? name };
            }
            return { kind, name, mode, key: literal(rest[1]) ?? name };
        }
        default:
            return { kind, name, key: literal(rest[0]) ?? name };
    }
}

/** A flag expression of `be.X` constants, `|` and numbers, as a number; null when it is anything else. */
function flagValue(node)
{
    if (!node) return null;
    if (node.type === "NumericLiteral") return node.value;
    if (node.type === "MemberExpression" && isMember(node, "be") && node.property.name in EDIT_FLAGS) return EDIT_FLAGS[node.property.name];
    if (node.type === "BinaryExpression" && node.operator === "|")
    {
        const left = flagValue(node.left), right = flagValue(node.right);
        return left === null || right === null ? null : left | right;
    }
    return null;
}

/**
 * The findings for one bag against Carbon's rows for the class.
 *
 * @param {{name: string, interfaces: string[], chainTo: string|null, members: object[], problems: string[]}} bag A bag from readBags.
 * @param {object[]|undefined} rows Carbon's rows for the class (readCarbonExposures), or undefined when Carbon exposes no such class.
 * @returns {Array<{key: string, detail: string}>} Each difference: `key` is stable across Carbon line moves, `detail` cites the line.
 */
export function compareBag(bag, rows, methods = new Set())
{
    const findings = bag.problems.map(problem => ({ key: `unreadable ${problem}`, detail: `the bag cannot be read: ${problem}` }));
    if (!rows)
    {
        findings.push({ key: "no Carbon exposure", detail: `Carbon has no EXPOSURE_BEGIN( ${bag.replaces ?? bag.name} ) in the scanned files.` });
        return findings;
    }
    const at = row => `${row.source}:${row.line}${row.condition ? ` (under #if ${row.condition})` : ""}`;

    // Interfaces and chainTo, as sets. EXPOSURE_BEGIN already pushes IRoot and the class itself (BlueExposureMacrosPython.h:31,39-42),
    // so a MAP_INTERFACE of either (TriVariable.cpp:21) is implied.
    const carbonInterfaces = rows.filter(row => row.kind === "INTERFACE" && row.name !== "IRoot" && row.name !== (bag.replaces ?? bag.name));
    for (const row of carbonInterfaces)
        if (!bag.interfaces.includes(row.name)) findings.push({ key: `interface ${row.name} missing`, detail: `Carbon maps ${row.name} (${at(row)}); the bag does not.` });
    // A bag called on its class may list the class itself, as Carbon's MAP_INTERFACE( BlackReader ) does: implied, as above.
    for (const name of bag.interfaces.filter(name => name !== "IRoot" && name !== (bag.replaces ?? bag.name)))
        if (!carbonInterfaces.some(row => row.name === name)) findings.push({ key: `interface ${name} extra`, detail: `the bag lists ${name}; Carbon does not map it.` });
    const chain = rows.filter(row => row.kind === "CHAINTO");
    for (const row of chain)
        if (bag.chainTo !== row.name) findings.push({ key: `chainTo ${row.name} missing`, detail: `Carbon chains to ${row.name} (${at(row)}); the bag ${bag.chainTo ? `chains to ${bag.chainTo}` : "has no chainTo"}.` });
    if (bag.chainTo && !chain.some(row => row.name === bag.chainTo))
        findings.push({ key: `chainTo ${bag.chainTo} extra`, detail: `the bag chains to ${bag.chainTo}; Carbon does not.` });

    // Member rows, paired by family and exposed name, in order of occurrence.
    const carbonMembers = rows
        .filter(row => [ "ATTR", "PROP", "METHOD", "ICACHEABLE" ].includes(row.kind) && !(row.kind === "METHOD" && isPythonConstruction(row.name, row.target)))
        .map(row => ({ ...carbonRow(row, methods), row }));
    for (const carbon of carbonMembers) if (carbon.family === "ATTR") carbon.keys = attributeKeys(carbon);
    // One member under a second exposed name (EveChildSpherePin m_pinColor as "pinColor", then "color": _Blue.cpp:17-18) lands on the
    // key of the member's first row.
    for (const [ index, carbon ] of carbonMembers.entries())
    {
        // The member is its name, or its whole path for a field of a struct member (m_info.subSystemID, CE-247).
        const first = carbonMembers.slice(0, index).find(other => other.family === "ATTR" && !other.indexed && other.path && other.path === carbon.path);
        if (carbon.family === "ATTR" && !carbon.indexed && first && carbon.keys) carbon.keys = [ ...new Set([ ...carbon.keys, ...(first.keys ?? []) ]) ];
    }
    const unpaired = carbonMembers.slice();
    const pairs = [];
    for (const member of bag.members)
    {
        if (member.kind === "METHOD" && isPythonConstruction(member.name, member.key))
        {
            findings.push({ key: `${label(member)} construction`, detail: `${label(member)} is Python construction, which has no JavaScript method; the row goes with it.` });
            continue;
        }
        const index = unpaired.findIndex(carbon => carbon.family === family(member.kind) && carbon.name === member.name);
        if (index === -1)
        {
            findings.push({ key: `${label(member)} extra`, detail: `the bag maps ${label(member)}; Carbon's block for ${bag.name} does not.` });
            continue;
        }
        const [ carbon ] = unpaired.splice(index, 1);
        pairs.push({ member, carbon });
    }
    for (const carbon of unpaired)
        findings.push({ key: `${carbon.label} missing`, detail: `Carbon maps ${carbon.label} (${at(carbon.row)}); the bag does not.` });

    for (const { member, carbon } of pairs)
    {
        const where = at(carbon.row);
        // A vector component realised as an index row on its member (see carbonRow) is Carbon's row.
        const asComponent = Boolean(carbon.component) && member.kind === "ATTR_INDEX" && member.key === carbon.component.member;
        if (carbon.kind === null) findings.push({ key: `${carbon.label} no bag kind`, detail: `${carbon.row.macro} (${where}) has no bag row kind yet.` });
        else if (!asComponent && (carbon.kind !== member.kind || (carbon.mode ?? null) !== (member.mode ?? null)))
            findings.push({ key: `${carbon.label} kind`, detail: `Carbon writes ${carbon.row.macro} (${where}); the bag writes ${label(member)}.` });
        if (carbon.flags !== undefined && member.flags !== undefined && carbon.flags !== member.flags)
            findings.push({ key: `${carbon.label} flags`, detail: `Carbon's flags are ${carbon.row.flags.join(" | ")} (${where}); the bag's evaluate to ${member.flags === null ? "an expression it cannot read" : `0x${member.flags.toString(16)}`}.` });
        if (carbon.accessor && !(bag.accessors ?? new Set()).has(member.key))
            findings.push({ key: `${carbon.label} accessor`, detail: `${carbon.row.macro} over ${carbon.row.member} (${where}) is realised as an accessor "${member.key}"; the class has no such getter.` });
        if (carbon.numOptional !== undefined && member.mode === "WRAP_OPTIONAL_ARGS" && member.numOptional !== carbon.numOptional)
            findings.push({ key: `${carbon.label} numOptional`, detail: `Carbon's optional-argument count is ${carbon.numOptional} (${where}); the bag gives ${member.numOptional ?? "none"}.` });
        // An overload split (`Name__Discriminator`) carries the row on the variant the macro binds. A key that is Carbon's own name
        // is kept whole, since Carbon names can contain `__` themselves (AudEmitter's __init__, AudEmitter_Blue.cpp:52-55).
        const split = carbon.family === "METHOD" && member.key && !(carbon.keys ?? []).includes(member.key);
        const key = split ? member.key.replace(/__\w+$/, "") : member.key;
        if (carbon.keys && !asComponent && !carbon.keys.includes(key))
            findings.push({ key: `${carbon.label} key`, detail: `${carbon.label} lands on "${member.key}"; the key is ${carbon.keys.map(key => `"${key}"`).join(" or ")} (${carbon.source}, ${where}).` });
    }

    // Order: the paired rows in the bag's order against Carbon's.
    const bagOrder = pairs.map(pair => pair.carbon);
    const carbonOrder = bagOrder.slice().sort((a, b) => a.row.order - b.row.order);
    const first = bagOrder.findIndex((carbon, index) => carbon !== carbonOrder[index]);
    if (first !== -1)
        findings.push({ key: "order", detail: `member ${first} is ${bagOrder[first].label}; Carbon writes ${carbonOrder[first].label} there (${at(carbonOrder[first].row)}).` });

    return findings;
}

/**
 * A scanned Carbon row as the bag would write it: its family, bag kind (null when the bag has none), flags and acceptable
 * JS keys.
 *
 * @param {object} row The scanned row.
 * @param {Set<string>} [methods] The class's C++ method names, its bases' included (readCarbonMethods).
 * @returns {object} The row as the bag would write it.
 */
export function carbonRow(row, methods = new Set())
{
    if (row.kind === "ICACHEABLE") return { family: "ICACHEABLE", kind: "ICACHEABLE_METHODS", name: null, label: "ICACHEABLE_METHODS" };
    if (row.kind === "PROP")
    {
        const kind = Object.keys(PROPERTY_MACROS).find(key => PROPERTY_MACROS[key] === row.macro) ?? null;
        return { family: "PROP", kind, name: row.name, label: `property ${row.name}` };
    }
    if (row.kind === "METHOD")
    {
        const mode = row.macro === "MAP_METHOD" ? null : Object.keys(METHOD_MODES).find(key => METHOD_MODES[key] === row.macro);
        // A method lands on the C++ method Carbon's row maps, under its Carbon name (SetPosition for "SetPlacement",
        // AudEmitter_Blue.cpp:88-91), `_` first for a private one (Tr2HostBitmap.h:54-72). Python glue takes the exposed name
        // instead: RegisterResource for PyRegisterResource (TriDevice_Blue.cpp:353-355). Where another C++ method of the class or a
        // base already has that name, the glue keeps its Py name when the two convert between forms that differ in JavaScript
        // (BlueStructureList's PyAppend beside Append), and is that method otherwise (BlueResMan's GetResource): either key.
        const target = row.target ? row.target.split("::").pop() : null;
        const glue = target !== null && GLUE_METHOD.test(target);
        const keepsPyName = glue && methods.has(row.name);
        return {
            family: "METHOD", kind: mode === undefined ? null : "METHOD", mode: mode ?? null, name: row.name, label: `method ${row.name}`,
            keys: target === null ? undefined : !glue ? [ target, `_${target}` ] : keepsPyName ? [ target, `_${target}`, row.name ] : [ row.name ],
            source: !glue ? `method ${target}` : keepsPyName ? `glue method ${target}, or the method ${row.name}`
                : `the exposed name, for glue method ${target}`,
            numOptional: row.numOptional
        };
    }
    const flags = (row.flags ?? []).reduce((value, flag) => value | (EDIT_FLAGS[flag] ?? NaN), 0);
    // A float view over the member (MAPFLOATARRAYSIZE), or a MAP_ATTRIBUTE over one field of an array element (m_x[i].field), is an
    // accessor property under the exposed name: read-only for READ, persisted for READWRITE | PERSIST.
    // Any other flags give no kind.
    if (row.macro === "MAPFLOATARRAYSIZE" || (row.macro === "MAP_ATTRIBUTE" && /\]\s*\.\s*\w+\s*$/.test(row.member ?? "")))
    {
        const kind = flags === EDIT_FLAGS.READ ? "PROP_RO" : flags === (EDIT_FLAGS.READWRITE | EDIT_FLAGS.PERSIST) ? "PROP_PERSISTED" : null;
        return { family: "PROP", kind, name: row.name, label: `property ${row.name}`, accessor: true };
    }
    const indexed = /\[/.test(row.member ?? "");
    const kind = row.macro === "MAP_ATTRIBUTE_WITH_CHOOSER" ? "ATTR_CHOOSER"
        : row.macro === "MAP_ATTRIBUTE_AS_CUSTOM_BINARY_BLOCK" ? "ATTR_BINARY"
        : row.macro === "MAP_ATTRIBUTE" ? (indexed ? "ATTR_INDEX" : "ATTR") : null;
    const member = (row.member ?? "").replace(/\[.*$/, "").trim();
    const plain = /^m_(\w+)$/.exec(member);
    // One component of a vector member (`m_translation.x`, Tr2Sprite2dScene_Blue.cpp:90) is a field under its exposed name, or an
    // index row on the vector member; compareBag accepts either.
    const component = /^m_(\w+)\s*\.\s*([xyzw])$/.exec(member);
    // The acceptable keys depend on the rest of the block, so compareBag derives them (attributeKeys).
    return {
        family: "ATTR", kind, name: row.name, label: `attribute ${row.name}`, flags, indexed, member: plain ? plain[1] : null, path: member || null,
        source: `member ${member}`,
        ...(component ? { component: { member: component[1], index: "xyzw".indexOf(component[2]) } } : {})
    };
}

/**
 * The JS keys an attribute row may land on: its exposed name (without a leading m_), with no last element. The only rename is a member
 * private in Blue (HIDDEN), which may be `_` plus its name. An index row lands on its array member's name.
 *
 * @param {object} carbon An attribute row from carbonRow.
 * @returns {string[]|undefined} The keys, or undefined when an index row's member is not a plain `m_` name.
 */
export function attributeKeys(carbon)
{
    // The only rename is a member private in Blue (HIDDEN): `_` plus its name.
    const hidden = (carbon.flags & EDIT_FLAGS.HIDDEN) !== 0;
    if (carbon.indexed) return carbon.member ? [ carbon.member, ...(hidden ? [ `_${carbon.member}` ] : []) ] : undefined;
    // We never put m_ into a JS name: an exposed name that starts with it (EveVirtualCameraBehaviourVector3Damping
    // "m_dampingRatio", TriStepToggleCubemap "m_showCubemap") is keyed without it, and the row keeps the exposed name.
    const exposed = carbon.name.replace(/^m_/, "");
    if (!hidden) return [ exposed ];
    return [ ...new Set([ exposed, `_${exposed}`, ...(carbon.member ? [ `_${carbon.member}` ] : []) ]) ];
}

function family(kind)
{
    if (kind.startsWith("ATTR")) return "ATTR";
    if (kind.startsWith("PROP")) return "PROP";
    return kind === "ICACHEABLE_METHODS" ? "ICACHEABLE" : kind;
}

function label(member)
{
    if (member.kind === "ICACHEABLE_METHODS") return "ICACHEABLE_METHODS";
    return `${{ ATTR: "attribute", PROP: "property", METHOD: "method" }[family(member.kind)]} ${member.name}`;
}

function isMember(node, object, name)
{
    return node.type === "MemberExpression" && node.object.type === "Identifier" && node.object.name === object
        && node.property.type === "Identifier" && (name === undefined || node.property.name === name);
}

function property(objectNode, name)
{
    const found = objectNode.properties.find(entry => entry.type === "ObjectProperty" && (entry.key.name ?? entry.key.value) === name);
    return found ? found.value : undefined;
}

function referenceName(node)
{
    if (node.type === "Identifier") return node.name;
    if (node.type === "MemberExpression" && node.property.type === "Identifier") return node.property.name;
    if (node.type === "StringLiteral") return node.value;
    return null;
}
