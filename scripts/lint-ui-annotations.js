// UI-annotation parity: every `:jessica-*:` annotation Carbon writes in an exposure description, against the
// `meta.ui` bag our source carries for it.
//
// WHERE CARBON'S ANNOTATIONS COME FROM. Carbon keeps a class's editor facts in its EXPOSURE_BEGIN description
// (`ClassInfo::mDescription`, BlueTypes.h:382), a member's in its MAP_* row's (`VarEntry::mDescription`, :329), and a
// method's in its method-table entry (`BlueMethodDefinition::ml_doc`, BlueScriptValue.h:38). tools-core's
// carbon-blue scanner records each of those descriptions; this lint reads its reports from the sibling tools-core
// checkout or CARBON_BLUE_REPORTS, as lint-exposure-bags does, and SKIPS when there is none. The descriptions are
// read by the runtime's own converter (`ClassInfoUI.fromClassDescription`, `fromMemberDescription`), and only the
// annotation facts are compared: the help text moves to data later, and the converter leaves out help links, so a
// description whose only annotation is one has nothing to place.
//
// WHERE OUR BAGS ARE. A bag sits on what our source declares: `@meta.ui({ ... })` on the field or accessor a row lands
// on, on the class, or on the method a method row maps; a row with no member of its own takes a row bag, under its
// exposed name in the define bag's `ui`. Each annotation gets a status:
// - placed: the bag holds Carbon's facts (it may hold more of ours);
// - missing: the row lands on a member its class declares, and that member has no bag;
// - differs: the member's bag lacks a Carbon fact or holds another value;
// - waiting-row: the row has no member of its own in the class (it maps an inherited member, or several rows of
//   one member or method carry different facts), and no row bag is written;
// - waiting-class, waiting-method: the class's or the method's bag is not written yet;
// - unreadable: the runtime's converter refuses the description;
// - no-row: our class has no row of that exposed name;
// - unplaced: we have no class of that name.
//
// Every status but placed is a finding, keyed with its status, so a bag that goes wrong is a new finding. Findings are
// a shrink-only baseline (ui-annotation-baseline.json), which is the list of annotations still to place; `--list`
// prints every annotation with its status as JSON lines.

import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { parse } from "@babel/parser";
import traverseModule from "@babel/traverse";
import { baselineProblems, filesUnder } from "./lib/carbon-source-index.js";
import { isUnshippedSource } from "./lib/unshipped-source.js";
import { readBag } from "./lint-exposure-bags.js";
import { ClassInfoUI } from "../src/blue/exposure/ClassInfoUI.js";

const traverse = traverseModule.default ?? traverseModule;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const baselinePath = path.join(root, "scripts", "ui-annotation-baseline.json");
const defaultReports = path.resolve(root, "..", "tools-core", "scripts", "carbon-blue", "reports");
const REPORT_FILES = [ "latest.json", "trinity-root-latest.json" ];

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
        console.log(`UI annotations SKIPPED: no carbon-blue report in ${reportRoot}. Run \`npm run scan\` and \`npm run scan:trinity\` `
            + "in tools-core against a Carbon checkout, or set CARBON_BLUE_REPORTS.");
        return;
    }
    const carbon = readCarbonAnnotations(reports.map(file => JSON.parse(readFileSync(file, "utf8"))));

    const classes = new Map();
    for (const file of await filesUnder(path.join(root, "src"), [ ".js" ]))
    {
        const relative = path.relative(root, file);
        if (isUnshippedSource(relative)) continue;
        const source = await readFile(file, "utf8");
        if (!source.includes("be.define")) continue;
        for (const entry of readUiClasses(source, relative.replaceAll("\\", "/"))) if (!classes.has(entry.name)) classes.set(entry.name, entry);
    }

    const statuses = annotationStatuses(carbon, classes);
    if (process.argv.includes("--list"))
    {
        for (const status of statuses) console.log(JSON.stringify(status));
        return;
    }

    const findings = new Map();
    const counts = {};
    for (const status of statuses)
    {
        counts[status.status] = (counts[status.status] ?? 0) + 1;
        if (status.status !== "placed") findings.set(`${status.id} ${status.status}`, `${JSON.stringify(status.facts)} (${status.at})`);
    }
    const passed = await baselineProblems(findings, baselinePath, process.argv.includes("--write"));
    console.log(`UI annotations: ${statuses.length} Carbon annotation(s); ${Object.entries(counts).map(([ key, count ]) => `${count} ${key}`).join(", ")}.`);
    if (!passed) process.exitCode = 1;
}

/**
 * Carbon's annotated descriptions per class from carbon-blue reports, from the record holding the class's
 * EXPOSURE_BEGIN (the first report that has one, as lint-exposure-bags reads them).
 *
 * @param {object[]} reports carbon-blue reports.
 * @returns {Map<string, {class: object|null, rows: object[], methods: object[]}>} Each class's annotated class
 *   description, rows and methods, each `{ name, description, at }`.
 */
export function readCarbonAnnotations(reports)
{
    const classes = new Map();
    const annotated = item => typeof item.description === "string" && item.description.includes(":jessica-");
    const entry = item => ({ name: item.name, description: item.description, at: `${item.source}:${item.line}` });
    for (const report of reports)
    {
        for (const record of report.classes)
        {
            const blue = record.blue;
            if (!blue || !blue.exposures || !blue.exposures.length || classes.has(record.name)) continue;
            classes.set(record.name, {
                class: annotated(blue.exposures[0]) ? entry(blue.exposures[0]) : null,
                rows: [ ...blue.attributes, ...blue.properties ].filter(annotated).map(entry),
                methods: blue.methods.filter(annotated).map(entry)
            });
        }
    }
    return classes;
}

/**
 * The classes a module declares with a `be.define` bag: the bag's rows, the class's own members by name and the
 * `meta.ui` bags written on the class and its members. A class takes its bag as a decorator, or, for a resource,
 * which takes no decorators, as `be.define({ ... })(Class)` with its members' facts in `meta.decorateField(Class,
 * key, ...)` calls.
 *
 * @param {string} source The module source.
 * @param {string} [file] Its path, for messages.
 * @returns {Array<{name: string, file: string, rows: object[], ui: object|null, members: Map<string, {ui: object|null, line: number}>}>}
 *   Each class, by the Carbon name its bag gives.
 */
export function readUiClasses(source, file = "input.js")
{
    const ast = parse(source, { sourceType: "module", plugins: [ "decorators" ], sourceFilename: file });
    const bagArgument = call => (call.type === "CallExpression" && isMember(call.callee, "be", "define") && call.arguments.length
        && call.arguments[0].type === "ObjectExpression" ? call.arguments[0] : null);
    const classNodes = new Map();
    const decorated = [];
    const called = [];
    const fieldFacts = [];
    const visit = classPath =>
    {
        const node = classPath.node;
        if (node.id) classNodes.set(node.id.name, node);
        for (const decorator of node.decorators || [])
        {
            const argument = bagArgument(decorator.expression);
            if (argument !== null) decorated.push([ argument, node ]);
        }
    };
    traverse(ast, {
        ClassDeclaration: visit,
        ClassExpression: visit,
        CallExpression(callPath)
        {
            const node = callPath.node;
            const argument = bagArgument(node.callee);
            if (argument !== null && node.arguments.length && node.arguments[0].type === "Identifier") called.push([ argument, node.arguments[0].name ]);
            if (isMember(node.callee, "meta", "decorateField") && node.arguments.length > 2
                && node.arguments[0].type === "Identifier" && node.arguments[1].type === "StringLiteral")
                fieldFacts.push({ target: node.arguments[0].name, key: node.arguments[1].value, ui: uiBag(node.arguments.slice(2)), line: node.loc.start.line });
        }
    });

    const classes = [];
    const add = (argument, node) =>
    {
        const bag = readBag(argument, file);
        if (bag.name === null || node === undefined) return;
        const members = new Map();
        const declare = (key, ui, line, kind) =>
        {
            const known = members.get(key);
            if (known === undefined) members.set(key, { ui, line, kind });
            else if (known.ui === null && ui !== null) known.ui = ui;
        };
        for (const member of node.body.body)
        {
            if (!member.key || member.key.type !== "Identifier") continue;
            if (member.type !== "ClassProperty" && member.type !== "ClassAccessorProperty" && member.type !== "ClassMethod") continue;
            declare(member.key.name, uiBag((member.decorators || []).map(decorator => decorator.expression)), member.loc.start.line, member.kind ?? "field");
        }
        for (const facts of fieldFacts) if (node.id && facts.target === node.id.name) declare(facts.key, facts.ui, facts.line, "decorateField");
        // The define bag's row bags, by exposed name.
        const rowBags = new Map();
        const uiProperty = argument.properties.find(property => property.type === "ObjectProperty" && property.key.type === "Identifier" && property.key.name === "ui");
        if (uiProperty !== undefined && uiProperty.value.type === "ObjectExpression")
            for (const entry of uiProperty.value.properties)
                if (entry.type === "ObjectProperty") rowBags.set(entry.key.type === "Identifier" ? entry.key.name : entry.key.value, literalBag(entry.value));
        classes.push({ name: bag.replaces ?? bag.name, file, line: node.loc.start.line, rows: bag.members, ui: uiBag((node.decorators || []).map(decorator => decorator.expression)), members, rowBags });
    };
    for (const [ argument, node ] of decorated) add(argument, node);
    for (const [ argument, target ] of called) add(argument, classNodes.get(target));
    return classes;
}

/**
 * Each Carbon annotation with its status against our classes.
 *
 * @param {Map<string, {class: object|null, rows: object[], methods: object[]}>} carbon readCarbonAnnotations' result.
 * @param {Map<string, object>} classes readUiClasses' entries by name.
 * @returns {Array<{id: string, className: string, where: string, name: string|null, status: string, facts: object, at: string, file?: string, key?: string, line?: number, error?: string}>}
 *   One status per annotated description.
 */
export function annotationStatuses(carbon, classes)
{
    const statuses = [];
    for (const [ className, annotations ] of [ ...carbon ].sort(([ a ], [ b ]) => a.localeCompare(b)))
    {
        const ours = classes.get(className);
        const push = (where, item, status, extra = {}) => statuses.push({
            id: where === "class" ? `${className} (class)` : where === "method" ? `${className}.${item.name}()` : `${className}.${item.name}`,
            className, where, name: where === "class" ? null : item.name, status, facts: extra.facts ?? {}, at: item.at,
            ...(ours ? { file: ours.file } : {}), ...extra
        });
        const factsOf = (where, item) =>
        {
            try
            {
                return annotationFacts(where === "class" ? ClassInfoUI.fromClassDescription(item.description) : ClassInfoUI.fromMemberDescription(item.description));
            }
            catch (error)
            {
                push(where, item, "unreadable", { error: error.message });
                return null;
            }
        };

        const entries = [];
        if (annotations.class !== null) entries.push([ "class", annotations.class ]);
        for (const row of annotations.rows) entries.push([ "row", row ]);
        for (const method of annotations.methods) entries.push([ "method", method ]);

        const prepared = [];
        const factsByName = new Map();
        for (const [ where, item ] of entries)
        {
            const facts = factsOf(where, item);
            if (facts === null || Object.keys(facts).length === 0) continue;
            if (!ours) { push(where, item, "unplaced", { facts }); continue; }
            prepared.push([ where, item, facts ]);
            if (where !== "class") factsByName.set(item.name, JSON.stringify(facts));
        }
        // A member's or method's bag goes to every row that lands on it, so one bag serves a key only when all its rows
        // carry the same facts, a row with none counting as empty.
        const oneBag = (key, methods) => new Set(ours.rows.filter(row => row.key === key && (row.kind === "METHOD") === methods)
            .map(row => factsByName.get(row.name) ?? "{}")).size === 1;

        for (const [ where, item, facts ] of prepared)
        {
            if (where === "class")
            {
                push(where, item, ours.ui === null ? "waiting-class" : compareFacts(facts, ours.ui), { facts, line: ours.line });
                continue;
            }
            if (where === "method")
            {
                const row = ours.rows.find(candidate => candidate.name === item.name && candidate.kind === "METHOD");
                if (row === undefined) { push(where, item, "no-row", { facts }); continue; }
                const member = ours.members.get(row.key);
                if (ours.rowBags.has(item.name)) push(where, item, compareFacts(facts, ours.rowBags.get(item.name)), { facts, key: row.key });
                else if (!oneBag(row.key, true)) push(where, item, "waiting-row", { facts, key: row.key });
                else push(where, item, member === undefined || member.ui === null ? "waiting-method" : compareFacts(facts, member.ui), { facts, key: row.key, line: member === undefined ? undefined : member.line });
                continue;
            }

            const row = ours.rows.find(candidate => candidate.name === item.name && candidate.kind !== "METHOD");
            if (row === undefined) { push(where, item, "no-row", { facts }); continue; }
            if (ours.rowBags.has(item.name))
            {
                push(where, item, compareFacts(facts, ours.rowBags.get(item.name)), { facts, key: row.key });
                continue;
            }
            const member = row.key === null ? undefined : ours.members.get(row.key);
            if (member === undefined || !oneBag(row.key, false))
            {
                push(where, item, "waiting-row", { facts, key: row.key });
                continue;
            }
            push(where, item, member.ui === null ? "missing" : compareFacts(facts, member.ui), { facts, key: row.key, line: member.line });
        }
    }
    return statuses;
}

/**
 * The facts a converted description sets, its help text left out.
 *
 * @param {object} ui A ClassInfoUI or VarEntryUI.
 * @returns {object} Each set field but `description`.
 */
function annotationFacts(ui)
{
    const facts = {};
    for (const key of Object.keys(ui)) if (ui[key] !== null && key !== "description") facts[key] = ui[key];
    return facts;
}

/**
 * Whether a bag holds Carbon's facts.
 *
 * @param {object} facts Carbon's facts.
 * @param {object} bag The bag, as literal values.
 * @returns {"placed"|"differs"} The status.
 */
function compareFacts(facts, bag)
{
    for (const key of Object.keys(facts)) if (JSON.stringify(bag[key]) !== JSON.stringify(facts[key])) return "differs";
    return "placed";
}

/**
 * The literal bag of a `meta.ui({ ... })` call among decorator expressions, or null when there is none. A value that is
 * not a literal reads as undefined, so it differs from any Carbon fact.
 *
 * @param {object[]} calls Babel expressions: a member's or class's decorators, or decorateField's arguments.
 * @returns {object|null} The bag.
 */
function uiBag(calls)
{
    for (const call of calls)
    {
        if (call.type === "CallExpression" && isMember(call.callee, "meta", "ui")) return literalBag(call.arguments[0]);
    }
    return null;
}

/**
 * An object literal's keys and literal values; a value that is not a literal reads as undefined.
 *
 * @param {object|undefined} object A Babel ObjectExpression.
 * @returns {object} The bag.
 */
function literalBag(object)
{
    const bag = {};
    if (object && object.type === "ObjectExpression")
        for (const property of object.properties)
            if (property.type === "ObjectProperty" && property.key.type === "Identifier") bag[property.key.name] = literal(property.value);
    return bag;
}

/** A literal's value: strings, numbers, booleans, null, negative numbers and arrays of them; undefined otherwise. */
function literal(node)
{
    switch (node.type)
    {
        case "StringLiteral":
        case "NumericLiteral":
        case "BooleanLiteral":
            return node.value;
        case "NullLiteral":
            return null;
        case "UnaryExpression":
            return node.operator === "-" && node.argument.type === "NumericLiteral" ? -node.argument.value : undefined;
        case "ArrayExpression":
            return node.elements.map(element => element === null ? undefined : literal(element));
        default:
            return undefined;
    }
}

function isMember(node, object, name)
{
    return node.type === "MemberExpression" && node.object.type === "Identifier" && node.object.name === object
        && node.property.type === "Identifier" && node.property.name === name;
}
