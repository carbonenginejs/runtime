// Compares two runs of the gate (scripts/graph/graph-round-trip.mjs, graph-corpus-proof.mjs, graph-character-proof.mjs)
// and prints one JSON report: files whose round-trip hashes differ, by column, with the first 30; throws per column
// on each side; probe totals (refused keys, embedded _ref, idem and diff not false) on each side; whether the corpus
// proof shards and the character proof are byte-identical; and the summed time per column.
//   node scripts/graph/compare-round-trip.mjs <dir> <beforeTag> <afterTag>
// <dir> holds rt-<tag>-<i>.jsonl, corpus-<mode>-<tag>-<i>.json (i 0..15, as many shards as ran) and char-<tag>.json.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

const [ dir, before, after ] = process.argv.slice(2);
const COLUMNS = [ "yaml", "red", "dict", "dictP", "back", "copy", "clone", "values", "valuesP", "valuesFull", "fromValues", "diff", "idem" ];
const sha = text => createHash("sha256").update(text).digest("hex").slice(0, 16);
const threw = value => typeof value === "string" && value.startsWith("threw");

/** One run's round-trip records by path. */
function rows(tag)
{
  const map = new Map();
  for (let i = 0; i < 4; i++)
  {
    const file = `${dir}/rt-${tag}-${i}.jsonl`;
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, "utf8").split("\n")) if (line) { const r = JSON.parse(line); map.set(r.path, r); }
  }
  return map;
}

/** Probe and time totals for one run. */
function totals(map)
{
  const sum = { threw: {}, refusedKeys: 0, refusedFiles: 0, embedRef: 0, idemNotFalse: 0, diffNotFalse: 0, ms: {} };
  for (const r of map.values())
  {
    for (const c of COLUMNS) if (threw(r[c])) sum.threw[c] = (sum.threw[c] ?? 0) + 1;
    if (r.refused) { sum.refusedFiles++; for (const n of Object.values(r.refused)) sum.refusedKeys += n; }
    if (r.embedRef) for (const n of Object.values(r.embedRef)) sum.embedRef += n;
    if (r.idem !== undefined && r.idem !== false && !threw(r.idem)) sum.idemNotFalse++;
    if (r.diff !== undefined && r.diff !== false && !threw(r.diff)) sum.diffNotFalse++;
    for (const [ c, ms ] of Object.entries(r.ms ?? {})) sum.ms[c] = (sum.ms[c] ?? 0) + ms;
  }
  return sum;
}

const a = rows(before), b = rows(after);
const report = { files: { before: a.size, after: b.size }, same: 0, differ: 0, onlyOne: 0, unreadable: 0, byColumn: {}, first: [] };
for (const [ path, x ] of a)
{
  const y = b.get(path);
  if (!y) { report.onlyOne++; continue; }
  if (x.unreadable || x.notServed) { report.unreadable++; if (!(y.unreadable || y.notServed)) report.first.push(`${path} unreadable only before`); continue; }
  let same = true;
  for (const c of [ ...COLUMNS, "refused", "embedRef" ])
  {
    const p = JSON.stringify(x[c]), q = JSON.stringify(y[c]);
    if (p === q) continue;
    same = false;
    report.byColumn[c] = (report.byColumn[c] ?? 0) + 1;
    if (report.first.length < 30) report.first.push(`${path} ${c}: ${p} | ${q}`);
  }
  if (same) report.same++; else report.differ++;
}
report.before = totals(a);
report.after = totals(b);
for (const mode of [ "events", "scan" ])
{
  const join = tag => Array.from({ length: 16 }, (_, i) => i).map(i => { const f = `${dir}/corpus-${mode}-${tag}-${i}.json`; return existsSync(f) ? readFileSync(f, "utf8") : ""; }).join("\n");
  const p = join(before), q = join(after);
  report[`corpus-${mode}`] = { equal: p === q, before: sha(p), after: sha(q) };
}
const character = tag => { const f = `${dir}/char-${tag}.json`; return existsSync(f) ? sha(readFileSync(f, "utf8")) : "missing"; };
report.char = { before: character(before), after: character(after) };
report.char.equal = report.char.before === report.char.after && report.char.before !== "missing";
console.log(JSON.stringify(report, null, 1));
