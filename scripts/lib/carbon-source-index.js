import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { classDonorComments } from "./carbon-donor-comments.js";
import { parse } from "@babel/parser";
import { headerTypes, jsClasses, jsProvenance } from "./carbon-header-shape.js";
import { DONOR_SOURCE_DIRS } from "./unshipped-source.js";

/**
 * The source of the resources library as installed, or null in a tree without it. Its classes and enums are ports
 * the runtime imports, so a check of what is ported reads them; what its files cite is that library's own.
 *
 * @param {string} packageRoot The runtime's root.
 * @returns {string|null} The library's `src` folder.
 */
export function resourcesSourceRoot(packageRoot)
{
    const directory = path.join(packageRoot, "node_modules/@carbonenginejs/resources/src");
    return existsSync(directory) ? directory : null;
}

/** Enumerate source files, keeping generated classes but excluding dropped code. */
export async function filesUnder(directory, extensions)
{
    const files = [];
    for (const entry of await readdir(directory, { withFileTypes: true }))
    {
        if ([ ".git", "node_modules", "dropped", "npm", "dist" ].includes(entry.name)) continue;
        const target = path.join(directory, entry.name);
        if (entry.isDirectory() && !DONOR_SOURCE_DIRS.has(entry.name)) for (const file of await filesUnder(target, extensions)) files.push(file);
        else if (entry.isFile() && extensions.includes(path.extname(entry.name))) files.push(target);
    }
    return files.sort();
}


/** Native identities and class Carbon lines count as ported; Modelled on lines do not. */
function declaredDonors(source)
{
    const donors = [];
    // Retain the identity of unexposed Carbon classes and dropped records.
    for (const [ , donor ] of source.matchAll(/\bcarbon:\s*"([\w:]+)"/g)) donors.push(donor);
    try {
        for (const c of classDonorComments(source)) for (const entry of c.entries)
            if (!entry.error && entry.kind === "Carbon") donors.push(entry.name);
    } catch { /* The existing syntax reader below also handles parse failures. */ }
    // Read annotations as syntax, so comments, strings and unrelated calls cannot
    // claim a port. Only class decorators and top-level applications to a class
    // declared in this module, tagged @carbon, are declarations.
    let ast;
    try { ast = parse(source, { sourceType: "module", plugins: ["decorators"] }); }
    catch { return donors; }
    const classes = ast.program.body.map(node => node.declaration ?? node)
        .filter(node => node.type === "ClassDeclaration" && node.id);
    const namespaces = new Set(["meta"]);
    for (const node of ast.program.body)
    {
        if (node.type !== "ImportDeclaration"
            || !/^(?:#schema|@carbonenginejs\/runtime\/schema)$|\/schema(?:\/index)?\.js$/.test(node.source.value)) continue;
        for (const specifier of node.specifiers)
            if (specifier.type === "ImportSpecifier" && specifier.imported.name === "meta")
                namespaces.add(specifier.local.name);
    }
    // A class whose JSDoc carries `@carbon` is an unexposed Carbon class: its define names it.
    const tagged = new Set();
    const blocks = (ast.comments ?? []).filter(x => x.type === "CommentBlock" && x.value.startsWith("*"));
    for (const statement of ast.program.body)
    {
        const node = statement.declaration ?? statement;
        if (node.type !== "ClassDeclaration" || !node.id) continue;
        const start = Math.min(statement.start, node.start, ...(node.decorators ?? []).map(d => d.start));
        let jsDoc = null;
        for (const x of blocks) if (x.end <= start && (!jsDoc || x.end > jsDoc.end)) jsDoc = x;
        if (jsDoc && !source.slice(jsDoc.end, start).trim() && /^[ \t]*\*?[ \t]*@carbon\b/m.test(jsDoc.value)) tagged.add(node.id.name);
    }
    const defines = [];
    for (const node of classes)
        for (const decorator of node.decorators ?? []) if (tagged.has(node.id.name)) defines.push(decorator.expression);
    for (const node of ast.program.body)
    {
        const call = node.type === "ExpressionStatement" ? node.expression : null;
        if (call?.type === "CallExpression" && call.arguments.length === 1
            && call.arguments[0].type === "Identifier" && tagged.has(call.arguments[0].name))
            defines.push(call.callee);
    }
    for (const expression of defines)
    {
        if (expression?.type !== "CallExpression" || expression.arguments.length !== 1) continue;
        const callee = expression.callee, owner = callee.object;
        if (callee.type !== "MemberExpression" || callee.computed || callee.property.name !== "define"
            || owner.type !== "Identifier" || !namespaces.has(owner.name)) continue;
        const argument = expression.arguments[0];
        const name = argument.type === "StringLiteral" ? argument
            : argument.type === "ObjectExpression"
                ? argument.properties.find(p => p.type === "ObjectProperty" && (p.key.name ?? p.key.value) === "name")?.value
                : null;
        if (name?.type === "StringLiteral" && name.value.trim()) donors.push(name.value.trim());
    }
    return donors;
}

/** Enumerate the dropped trees, which filesUnder deliberately skips. */
async function droppedFiles(root)
{
    const found = [];
    const walk = async (directory) =>
    {
        for (const entry of await readdir(directory, { withFileTypes: true }))
        {
            if ([ ".git", "node_modules", "npm", "dist" ].includes(entry.name)) continue;
            const target = path.join(directory, entry.name);
            if (!entry.isDirectory() || DONOR_SOURCE_DIRS.has(entry.name)) continue;
            if (entry.name === "dropped") for (const file of await filesUnder(target, [ ".js" ])) found.push(file);
            else await walk(target);
        }
    };
    await walk(root);
    return found.sort();
}

/** Index cited headers against the live donor; ambiguous paths remain findings. */
export async function sourceIndex(packageRoot, carbonRoot)
{
    const headers = await filesUnder(carbonRoot, [ ".h", ".hpp" ]);
    const relativeHeaders = new Map(headers.map(file => [ path.relative(carbonRoot, file).replaceAll("\\", "/"), file ]));
    const byBase = new Map();
    for (const [ relative, file ] of relativeHeaders)
    {
        const base = path.posix.basename(relative);
        if (!byBase.has(base)) byBase.set(base, []);
        byBase.get(base).push([ relative, file ]);
    }
    const classes = new Map();
    const cited = new Set();
    const problems = new Map();
    const sources = new Map();
    for (const file of await filesUnder(path.join(packageRoot, "src"), [ ".js" ]))
    {
        const relative = path.relative(packageRoot, file).replaceAll("\\", "/");
        const source = await readFile(file, "utf8");
        for (const node of jsClasses(source))
        {
            if (!classes.has(node.id.name)) classes.set(node.id.name, []);
            classes.get(node.id.name).push({ file: relative, node });
        }
        // A class may declare the donor it ports under a different name. That
        // declaration is the author's, and it is the only thing tying a
        // deliberately renamed port back to its donor - BlueScriptCallback to
        // BlueScriptCallback, or every Tr2*ALStub to the one Tr2*AL name Carbon
        // gives all backends. Without it a renamed port reads here as a missing one.
        for (const donor of declaredDonors(source))
        {
            if (!classes.has(donor)) classes.set(donor, []);
            classes.get(donor).push({ file: relative, node: null, declared: true });
        }
        if (relative.split("/").includes("generated")) continue;
        const head = jsProvenance(source);
        if (!head.includes("Source:")) continue;
        for (const match of head.matchAll(/(?:Source:\s*|^\/\/\s+)([\w./\\-]+\.h(?:pp)?)(?=[\s:+(),]|$)/gm))
        {
            const citation = match[1].replaceAll("\\", "/");
            let target = relativeHeaders.has(citation) ? citation : null;
            if (!target)
            {
                const candidates = byBase.get(path.posix.basename(citation)) ?? [];
                // Historical shortened provenance is accepted only if unambiguous.
                if (candidates.length === 1) target = candidates[0][0];
                else problems.set(`citation:${citation}`, `${relative}: ${candidates.length ? "ambiguous" : "unresolved"} donor header ${citation}`);
            }
            if (target) cited.add(target);
        }
    }
    const resourcesRoot = resourcesSourceRoot(packageRoot);
    for (const file of resourcesRoot ? await filesUnder(resourcesRoot, [ ".js" ]) : [])
    {
        const relative = path.relative(packageRoot, file).replaceAll("\\", "/");
        const source = await readFile(file, "utf8");
        for (const node of jsClasses(source))
        {
            if (!classes.has(node.id.name)) classes.set(node.id.name, []);
            classes.get(node.id.name).push({ file: relative, node });
        }
        for (const donor of declaredDonors(source))
        {
            if (!classes.has(donor)) classes.set(donor, []);
            classes.get(donor).push({ file: relative, node: null, declared: true });
        }
    }
    // Dropped classes are WRITTEN, deliberately not live: each carries its
    // `// Source:` line and the reason it was dropped. filesUnder skips the
    // dropped trees, so without this pass a recorded decision is
    // indistinguishable from a missing port. They are registered separately so
    // a caller can tell the two apart.
    for (const file of await droppedFiles(path.join(packageRoot, "src")))
    {
        const relative = path.relative(packageRoot, file).replaceAll("\\", "/");
        const source = await readFile(file, "utf8");
        for (const node of jsClasses(source))
        {
            if (!classes.has(node.id.name)) classes.set(node.id.name, []);
            classes.get(node.id.name).push({ file: relative, node, dropped: true });
        }
        for (const donor of declaredDonors(source))
        {
            if (!classes.has(donor)) classes.set(donor, []);
            classes.get(donor).push({ file: relative, node: null, declared: true, dropped: true });
        }
    }
    for (const relative of cited)
    {
        const source = await readFile(relativeHeaders.get(relative), "utf8");
        sources.set(relative, { source, types: headerTypes(source) });
    }
    return { classes, sources, problems };
}

/**
 * Ratchet known findings: new and stale entries both fail. Writing adds the new findings and drops the stale ones;
 * an entry already recorded keeps its value, which is often a reason written by hand.
 */
export async function baselineProblems(findings, baselinePath, write)
{
    const { writeFile } = await import("node:fs/promises");
    if (write)
    {
        const recorded = await readFile(baselinePath, "utf8").then(text => JSON.parse(text), () => ({}));
        const entries = [ ...findings ].map(([ key, detail ]) => [ key, Object.hasOwn(recorded, key) ? recorded[key] : detail ]);
        await writeFile(baselinePath, JSON.stringify(Object.fromEntries(entries.sort()), null, 2) + "\n");
        console.log(`Recorded ${findings.size} existing findings in ${path.basename(baselinePath)}.`);
        return true;
    }
    const baseline = JSON.parse(await readFile(baselinePath, "utf8"));
    const fresh = [ ...findings ].filter(([ key ]) => !Object.hasOwn(baseline, key));
    const stale = Object.keys(baseline).filter(key => !findings.has(key));
    for (const [ key, detail ] of fresh) console.error(`${key}: ${detail}`);
    for (const key of stale) console.error(`Stale baseline entry: ${key}`);
    if (fresh.length || stale.length) console.error("Review new findings; remove resolved entries with --write.");
    return !fresh.length && !stale.length;
}
