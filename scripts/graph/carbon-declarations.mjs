// Read-only check of every registered class's declarations against Carbon's own source text.
// For each class whose registered name Carbon declares, compares:
//   bases:  Carbon's C++ base list (the header's `BLUE_CLASS( X ) : ...`, `BLUE_INTERFACE( X ) : ...`, `class X : ...`)
//           with ours: the `extends` chain plus each level's `be.inherit` list, walked transitively as the cast walks them;
//   table:  Carbon's `_Blue.cpp` exposure table (`EXPOSURE_BEGIN ... MAP_INTERFACE ... EXPOSURE_END/EXPOSURE_CHAINTO`)
//           with ours: the class's own `be.mapInterface` entries and its `be.exposureChainTo`.
// Each section prints one row per mismatch. Reads source text and the built package; changes nothing.
//   CARBON_ROOT=<Carbon checkout> node scripts/graph/carbon-declarations.mjs
// Reads the package named by CJS_GRAPH_DIST (relative to this folder, or absolute; default ../../npm) as cast-equality.mjs
// does, so hold BUILD.lock around a run against the shared npm/dist. CARBON_DECL_PROBE=A,B prints Carbon's parse for
// those names and stops before loading the package.
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { requireCarbonRoot } from "../lib/carbon-root.js";

const here = dirname(fileURLToPath(import.meta.url));
const DIST = resolve(here, process.env.CJS_GRAPH_DIST ?? "../../npm", "dist");
const ROOT = requireCarbonRoot();
const load = path => import(pathToFileURL(join(DIST, path)).href);

const log = console.log;
console.warn = console.error = console.info = console.debug = () => {};

// ---- Carbon: headers and exposure tables, from source text.

/** Every .h/.hpp/.cpp under the root, skipping .git and vendored trees. */
function* sources(dir)
{
  for (const entry of readdirSync(dir, { withFileTypes: true }))
  {
    if (entry.name === ".git" || entry.name === "node_modules" || entry.name === "vcpkg-registry") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) yield* sources(full);
    else if (/\.(h|hpp|cpp)$/.test(entry.name)) yield full;
  }
}

const lineOf = (text, index) => text.slice(0, index).split("\n").length;
const stripComments = text => text.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, " ")).replace(/\/\/[^\n]*/g, m => " ".repeat(m.length));

/** Splits a base-list text at top-level commas and returns each base's class name (template arguments dropped). */
function parseBases(text)
{
  text = text.replace(/^[ \t]*#.*$/gm, "");
  const parts = [];
  let depth = 0, current = "";
  for (const ch of text)
  {
    if (ch === "<" || ch === "(") depth++;
    else if (ch === ">" || ch === ")") depth--;
    if (ch === "," && depth === 0) { parts.push(current); current = ""; }
    else current += ch;
  }
  parts.push(current);
  return parts.map(part => part.replace(/\b(public|protected|private|virtual)\b/g, "").replace(/<[\s\S]*$/, "").trim().split("::").pop())
    .filter(Boolean);
}

/** name -> [{file, line, bases, blue}] */
const headers = new Map();
/** name -> {file, line, maps, chain} */
const tables = new Map();
const DECL = /(?:^|[\n;}])[ \t]*(?:template\s*<[^>]*>\s*)?(?:(BLUE_CLASS(?:_IMPL)?|BLUE_INTERFACE(?:_EXPORT)?)\(\s*(\w+)\s*\)|(?:class|struct)\s+(?:[A-Z][A-Z0-9_]+\s+)*(\w+))\s*(?:final\s*)?(?::(?!:)([^{;]*))?\{/g;
const EXPOSURE = /EXPOSURE_BEGIN(?:_IMP)?\(\s*([\w:]+)([\s\S]*?)(EXPOSURE_END(?:_IMPL)?\s*\([^)]*\)|EXPOSURE_CHAINTO\s*\(\s*([\w:]+)\s*\))/g;

for (const file of sources(ROOT))
{
  const raw = readFileSync(file, "utf8");
  if (!/class|struct|BLUE_INTERFACE|EXPOSURE_BEGIN/i.test(raw)) continue;
  const text = stripComments(raw);
  const rel = relative(ROOT, file).replaceAll("\\", "/");
  if (!file.endsWith(".cpp") || /BLUE_CLASS|BLUE_INTERFACE/.test(text))
  {
    for (const m of text.matchAll(DECL))
    {
      const name = m[2] ?? m[3];
      if (!name || name === "BLUE_NOVTABLE") continue;
      const bases = m[4] ? parseBases(m[4]) : [];
      const list = headers.get(name) ?? headers.set(name, []).get(name);
      list.push({ file: rel, line: lineOf(text, m.index + m[0].indexOf(name)), bases, blue: Boolean(m[1]) });
    }
  }
  for (const m of text.matchAll(EXPOSURE))
  {
    const name = m[1].split("::").pop();
    // MAP_INTERFACE lines and entries a table pushes by hand (`InterfaceEntry entry = { &GetITriFunctionIID(), ... }`), in order.
    const maps = [ ...m[2].matchAll(/MAP_INTERFACE\(\s*([\w:]+)\s*\)|InterfaceEntry\s+\w+\s*=\s*\{\s*&\s*Get(\w+)IID\s*\(\s*\)/g) ]
      .map(x => (x[1] ?? x[2]).split("::").pop());
    tables.set(name, { file: rel, line: lineOf(text, m.index), maps, chain: m[4] ? m[4].split("::").pop() : null });
  }
}

/** One header declaration per name: the Blue one when there is one, and only if every Blue (or plain) copy agrees. */
function header(name)
{
  const all = headers.get(name);
  if (!all) return null;
  const pool = all.some(d => d.blue) ? all.filter(d => d.blue) : all;
  const keys = new Set(pool.map(d => d.bases.join(",")));
  return keys.size === 1 ? pool[0] : { ambiguous: pool };
}

/** Carbon's transitive base closure of a class, by name. */
function carbonClosure(name, seen = new Set())
{
  const decl = header(name);
  if (!decl || decl.ambiguous) return seen;
  for (const base of decl.bases)
  {
    if (seen.has(base)) continue;
    seen.add(base);
    carbonClosure(base, seen);
  }
  return seen;
}

if (process.env.CARBON_DECL_PROBE)
{
  for (const name of process.env.CARBON_DECL_PROBE.split(","))
    log(name, JSON.stringify(headers.get(name) ?? null), JSON.stringify(tables.get(name) ?? null), [ ...carbonClosure(name) ].join(" "));
  process.exit(0);
}

// ---- Ours: the built package.

await load("index.js");
for (const entry of [ "trinity/index.js", "sof/index.js", "audio/index.js", "character/index.js" ]) await load(entry);
await load("blue/index.js");
const { getRegisteredClassName } = await load("global/blueexposure/className.js");
const { CjsGraph } = await load("global/graph/index.js");
const { BeObjectMetadata } = await load("blue/services/BlueObjectMetadata.js");
const { getClassRegistrations, getRegisteredConstructor } = await load("global/blueexposure/registry.js");
const { baseList, hasOwnInterfaceTable, ownMappedInterfaces, exposureChainTo } = await load("blue/compose/interface.js");
CjsGraph.setMetadataStore(BeObjectMetadata);
console.log = () => {};

const nameOf = K => (typeof K === "function" && getRegisteredClassName(K)) || (K && K.name) || "<anonymous>";
function* lineage(C)
{
  for (let type = C; typeof type === "function" && type !== Function.prototype; type = Object.getPrototypeOf(type)) yield type;
}

const reachMemo = new Map();
/** The new cast's answer: K on B's extends chain, or reached through any level's own base list, transitively. */
function reaches(B, K, visiting = new Set())
{
  let row = reachMemo.get(B);
  if (!row) reachMemo.set(B, row = new Map());
  if (row.has(K)) return row.get(K);
  let found = B === K || B.prototype instanceof K;
  if (!found && !visiting.has(B))
  {
    visiting.add(B);
    found = [ ...lineage(B) ].some(level => baseList(level).some(base => reaches(base, K, visiting)));
    visiting.delete(B);
  }
  row.set(K, found);
  return found;
}

const classes = new Map();
for (const { name, type } of getClassRegistrations())
  if (typeof type === "function" && !classes.has(name)) classes.set(name, type);

const rows = { missingBase: [], unportedBase: [], extraBase: [], duplicateBase: [], baseOrder: [], extendsFirst: [], ambiguous: [],
  noTable: [], missingMap: [], extraMap: [], chain: [], mapOrder: [], nonBlueTable: [] };
const cite = d => `${d.file}:${d.line}`;

for (const [ name, C ] of [ ...classes ].sort(([ a ], [ b ]) => a.localeCompare(b)))
{
  if (getRegisteredConstructor(name) !== C) continue;
  const decl = header(name);
  const parent = Object.getPrototypeOf(C);
  const own = baseList(C);
  const ourDirect = [ ...(typeof parent === "function" && parent !== Function.prototype ? [ parent ] : []), ...own ];

  if (decl?.ambiguous) rows.ambiguous.push(`${name}: ${decl.ambiguous.map(d => `${cite(d)} [${d.bases.join(", ")}]`).join(" | ")}`);
  else if (decl)
  {
    for (const base of decl.bases)
    {
      const K = getRegisteredConstructor(base);
      if (!K) { rows.unportedBase.push(`${name} : ${base}  (${cite(decl)}; no class registered as ${base})`); continue; }
      if (!reaches(C, K)) rows.missingBase.push(`${name} : ${base}  (${cite(decl)})`);
    }
    const parentName = typeof parent === "function" && parent !== Function.prototype ? nameOf(parent) : "nothing";
    if (decl.bases.length && parentName !== decl.bases[0])
      rows.extendsFirst.push(`${name} extends ${parentName}; Carbon's first base is ${decl.bases[0]}  (${cite(decl)})`);
    const closure = carbonClosure(name);
    for (const B of ourDirect)
    {
      const bName = nameOf(B);
      if (bName === "IRoot" || closure.has(bName)) continue;
      rows.extraBase.push(`${name} ${B === parent ? "extends" : "inherits"} ${bName}, not a Carbon base  (${cite(decl)})`);
    }
    const ownNames = own.map(nameOf);
    const dupes = ownNames.filter((n, i) => ownNames.indexOf(n) !== i);
    if (dupes.length) rows.duplicateBase.push(`${name}: inherit lists ${[ ...new Set(dupes) ].join(", ")} twice`);
    const shared = ownNames.filter(n => decl.bases.includes(n));
    const carbonOrder = decl.bases.filter(n => shared.includes(n));
    if ([ ...new Set(shared) ].join() !== carbonOrder.join()) rows.baseOrder.push(`${name}: ours [${[ ...new Set(shared) ].join(", ")}], Carbon [${carbonOrder.join(", ")}]  (${cite(decl)})`);
  }

  const table = tables.get(name);
  const ownTable = hasOwnInterfaceTable(C);
  if (table)
  {
    if (!ownTable) { rows.noTable.push(`${name}  (${table.file}:${table.line})`); continue; }
    const carbonMaps = table.maps.filter(n => n !== name && n !== "IRoot");
    const ourMaps = [ ...ownMappedInterfaces(C) ].map(nameOf).filter(n => n !== name && n !== "IRoot");
    for (const n of carbonMaps) if (!ourMaps.includes(n)) rows.missingMap.push(`${name} maps ${n}  (${table.file}:${table.line})`);
    for (const n of ourMaps) if (!carbonMaps.includes(n)) rows.extraMap.push(`${name} maps ${n}, Carbon does not  (${table.file}:${table.line})`);
    const chain = exposureChainTo(C);
    const ourChain = chain ? nameOf(chain) : null;
    if (ourChain !== table.chain) rows.chain.push(`${name}: ours ${ourChain ?? "EXPOSURE_END"}, Carbon ${table.chain ?? "EXPOSURE_END"}  (${table.file}:${table.line})`);
    const sharedMaps = ourMaps.filter(n => carbonMaps.includes(n));
    const carbonMapOrder = carbonMaps.filter(n => sharedMaps.includes(n));
    if (sharedMaps.join() !== carbonMapOrder.join()) rows.mapOrder.push(`${name}: ours [${sharedMaps.join(", ")}], Carbon [${carbonMapOrder.join(", ")}]  (${table.file}:${table.line})`);
  }
  else if (ownTable && decl && !decl.ambiguous)
  {
    const chain = exposureChainTo(C);
    rows.nonBlueTable.push(`${name}${chain ? ` chains to ${nameOf(chain)}` : ""}  (Carbon declares it at ${cite(decl)}, exposes no table)`);
  }
}

const titles = {
  missingBase: "Carbon base our cast does not reach",
  unportedBase: "Carbon base with no registered class",
  extraBase: "our direct base that is not in Carbon's base closure",
  duplicateBase: "base named twice in one inherit list",
  baseOrder: "inherit order differs from Carbon's base order",
  extendsFirst: "extends is not Carbon's first base (information: hoisted and implementation bases are deliberate)",
  ambiguous: "Carbon declares the name with differing base lists (not checked)",
  noTable: "Carbon exposes the class; ours has no own table",
  missingMap: "MAP_INTERFACE ours lacks",
  extraMap: "mapping Carbon lacks",
  chain: "EXPOSURE_CHAINTO differs",
  mapOrder: "mapInterface order differs from Carbon's",
  nonBlueTable: "our table on a Carbon class Carbon does not expose"
};
log(`Carbon: ${headers.size} declared names, ${tables.size} exposure tables; ours: ${classes.size} registered names`);
for (const key of Object.keys(titles)) log(`${key} ${rows[key].length}`);
for (const [ key, title ] of Object.entries(titles))
{
  log(`\n## ${title} (${rows[key].length})`);
  for (const row of rows[key]) log(`- ${row}`);
}
