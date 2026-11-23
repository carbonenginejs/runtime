// Inheritance census (read only). For every class in runtime/src that has a define bag, prints one Markdown row:
// its `extends`, its bag's `inherit`, and flags. The facts are by source text and class name; they are a starting
// point for checking against Carbon, not a verdict.
//
// Usage (from runtime): node scripts/graph/inherit-census.mjs <outFile> <folder under src> [<folder> ...]
// Flags:
//   OK   the bag's first base is the class's `extends`
//   E1   the bag lists exactly one base and the class does not extend it
//   E2   the bag lists several bases and the class does not extend the first
//   EX   the class extends a class that is not in its bag's `inherit` at all
//   NI   the bag has no `inherit` (or an empty one)
//   CT   the would-be `extends` (first base) has a constructor somewhere on its own chain (IRoot excluded)
//   FD   the would-be `extends` (first base) has instance fields on its own chain (IRoot excluded)
//   IR   switching `extends` to the first base would drop IRoot from the chain (it reaches IRoot today, not after)
//   MF   a second base (in `inherit`, not on the `extends` chain) has instance fields the class chain does not declare
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../src", import.meta.url)).replaceAll("\\", "/").replace(/\/$/, "");
const [ outFile, ...folders ] = process.argv.slice(2);
if (!outFile || !folders.length) throw new Error("usage: node scripts/graph/inherit-census.mjs <outFile> <folder> [...]");

const all = [];
(function walk(d) { for (const n of readdirSync(d)) { const p = join(d, n); statSync(p).isDirectory() ? walk(p) : p.endsWith(".js") && all.push(p); } })(ROOT);

// The text of a call's argument list, from the "(" at `open` to its matching ")"; strings and comments are skipped.
function argumentsAt(src, open)
{
    let depth = 0;
    for (let i = open; i < src.length; i++)
    {
        const ch = src[i];
        if (ch === "/" && src[i + 1] === "/") { i = src.indexOf("\n", i); if (i < 0) break; continue; }
        if (ch === "/" && src[i + 1] === "*") { i = src.indexOf("*/", i + 2) + 1; continue; }
        if (ch === "\"" || ch === "'" || ch === "`") { for (i++; i < src.length && src[i] !== ch; i++) if (src[i] === "\\") i++; continue; }
        if (ch === "(" || ch === "[" || ch === "{") depth++;
        else if (ch === ")" || ch === "]" || ch === "}") { depth--; if (depth === 0) return { text: src.slice(open + 1, i), end: i }; }
    }
    return null;
}
function inheritOf(bagText)
{
    const m = /\binherit\s*:\s*\[/.exec(bagText);
    if (!m) return [];
    const args = argumentsAt(bagText, m.index + m[0].length - 1);
    return args ? split(args.text.replace(/\/\/[^\n]*/g, "")) : [];
}
function split(text) { return text.split(",").map(s => s.trim()).filter(Boolean); }

// Every class in src, with its parent, fields, constructor and bag.
const classes = new Map();
for (const file of all)
{
    const src = readFileSync(file, "utf8");
    const heads = [ ...src.matchAll(/^export (?:default )?class (\w+)(?:\s+extends\s+([\w.]+))?/gm) ];
    // Every bag in the file: decorator bags attach to the next class head; imperative bags name their class.
    const bags = [];
    for (const m of src.matchAll(/(@?)(be|meta)\.(define|interface)\(/g))
    {
        const args = argumentsAt(src, m.index + m[0].length - 1);
        if (!args || !args.text.trimStart().startsWith("{") && !/^\s*["']/.test(args.text)) continue;
        const after = src.slice(args.end + 1, args.end + 80);
        const named = /^\s*\(\s*(\w+)\s*\)/.exec(after);
        bags.push({ at: m.index, decorator: m[1] === "@", kind: `${m[2]}.${m[3]}`, text: args.text, target: named ? named[1] : null });
    }
    for (let i = 0; i < heads.length; i++)
    {
        const name = heads[i][1];
        const start = heads[i].index, end = i + 1 < heads.length ? heads[i + 1].index : src.length;
        const body = src.slice(start, end);
        const fields = [ ...body.matchAll(/^  (?!static\b|get\b|set\b|async\b)(_*[A-Za-z]\w*)\s*(=|;)/gm) ].map(m => m[1]);
        const ctor = /^  constructor\s*\(/m.test(body);
        const prevHead = i ? heads[i - 1].index : -1;
        const bag = bags.filter(b => b.decorator && b.at > prevHead && b.at < start).pop() ?? bags.find(b => !b.decorator && b.target === name);
        const line = src.slice(0, start).split("\n").length;
        if (!classes.has(name)) classes.set(name, {
            name, file, line, parent: heads[i][2] ?? null, fields, ctor,
            bagKind: bag ? bag.kind : null, inherit: bag ? inheritOf(bag.text) : null
        });
    }
}

const chain = name => { const out = []; for (let n = name, g = 0; n && g < 50; n = classes.get(n)?.parent, g++) out.push(n); return out; };
const ownChainFacts = name => {
    let ctor = false; const fields = new Set();
    for (const n of chain(name)) { if (n === "IRoot") break; const c = classes.get(n); if (!c) break; if (c.ctor) ctor = true; for (const f of c.fields) fields.add(f); }
    return { ctor, fields };
};
const declaredOnChain = name => { const s = new Set(); for (const n of chain(name)) { const c = classes.get(n); if (c) for (const f of c.fields) s.add(f); } return s; };

const rows = [], counts = {};
for (const c of classes.values())
{
    if (!c.bagKind) continue;
    const rel = relative(ROOT, c.file).replaceAll("\\", "/");
    if (!folders.some(f => rel.startsWith(f.replace(/\/?$/, "/")))) continue;
    const flags = [];
    const inh = c.inherit ?? [];
    const ext = c.parent ?? "(none)";
    const onChain = new Set(chain(c.name).slice(1));
    if (!inh.length) flags.push("NI");
    else if (inh[0] === c.parent) flags.push("OK");
    else
    {
        flags.push(inh.length === 1 ? "E1" : "E2");
        if (c.parent && !inh.includes(c.parent)) flags.push("EX");
        const first = inh[0], facts = ownChainFacts(first);
        if (facts.ctor) flags.push("CT");
        if (facts.fields.size) flags.push("FD");
        if (onChain.has("IRoot") && !chain(first).includes("IRoot")) flags.push("IR");
    }
    if (inh.length && inh[0] === c.parent && c.parent && !inh.includes(c.parent)) flags.push("EX");
    const mine = declaredOnChain(c.name);
    const missing = [];
    for (const b of inh)
    {
        if (onChain.has(b) || !classes.has(b)) continue;
        const want = ownChainFacts(b).fields;
        const miss = [ ...want ].filter(f => !mine.has(f));
        if (miss.length) missing.push(`${b}: ${miss.join(" ")}`);
    }
    if (missing.length) flags.push("MF");
    for (const f of flags) counts[f] = (counts[f] ?? 0) + 1;
    rows.push(`| ${c.name} | ${rel}:${c.line} | ${c.bagKind} | ${ext} | ${inh.join(", ") || "-"} | ${flags.join(" ")} | ${missing.join("; ")} |`);
}
rows.sort();
const head = [
    `# Inheritance census: ${folders.join(", ")}`,
    "",
    `Generated by scripts/graph/inherit-census.mjs from runtime/src. ${rows.length} classes with a bag. Flag counts: ${JSON.stringify(counts)}.`,
    "",
    "| class | file | bag | extends | inherit | flags | missing second-base fields |",
    "|---|---|---|---|---|---|---|"
];
writeFileSync(outFile, head.concat(rows).join("\n") + "\n");
console.log(outFile, rows.length, JSON.stringify(counts));
