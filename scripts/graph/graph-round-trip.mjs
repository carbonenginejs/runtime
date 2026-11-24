// The object-operations round trip: every .black file through the readers, writers, copies and value doors, per
// file, as hashes of what each writes, plus the probes the schema-removal plan gates on. A gate tool: two builds are
// compared with scripts/graph/compare-round-trip.mjs.
//   node scripts/graph/graph-round-trip.mjs <distDir> <target> <shard> <shards> <out.jsonl>
// Each .black file (shaders excluded) is read by BlackReader with no Initialize; then, each as a hash or "threw ...":
//   yaml        YamlWriter text                      red         YamlReader of that text, written again
//   dict        DictWriter bag (typeTags)            dictP       DictWriter persisted bag
//   back        DictReader (no Initialize) of the persisted bag, the members Carbon's FindEntry finds, into a new
//               object, written as YAML
//   copy        Copier.CopyTo(root, null), as YAML   clone       CjsGraph.clone(root), as YAML
//   values      CjsGraph.get(root)                   valuesP     CjsGraph.get(root, { persistOnly: false })
//   valuesFull  CjsGraph.get(root, { full: true })   fromValues  CjsGraph.from(null, values), as YAML
// Probes, per file: idem (CjsGraph.set(root, get(root)): its result and the notifies it sent, which should be false
// and none), diff (CjsGraph.diff(root, get(root))), refused (bag keys Carbon's FindEntry would not find:
// ClassInfo.entries, by class.key) and embedRef (an embedded member given a _ref, by class.key). ms holds the time per
// column. The SOF's data.black is read and written but not read back (red, back, copy, clone, fromValues).
// Needs tools-core on 5510. Writes res: paths, class and member names, hashes and counts only.
import { createHash } from "node:crypto";
import { appendFileSync, writeFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const [ DIST, target, shardText, shardsText, out ] = process.argv.slice(2);
const shard = Number(shardText), shards = Number(shardsText);
const load = path => import(pathToFileURL(join(DIST, path)).href);

/** Every module of the build, as the dumps load them, so every class is registered. */
function walk(dir, files = [])
{
  for (const entry of readdirSync(dir, { withFileTypes: true }))
  {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) { if (entry.name !== "workers") walk(full, files); }
    else if (entry.name.endsWith(".js") && !/worker|\.min\.|bundle/i.test(entry.name)) files.push(full);
  }
  return files;
}
for (const file of walk(DIST).sort()) await import(pathToFileURL(file).href);

const { BlackReader } = await load("blue/formats/black/BlackReader.js");
const { YamlWriter } = await load("blue/formats/yaml/YamlWriter.js");
const { YamlReader } = await load("blue/formats/yaml/YamlReader.js");
const { DictWriter } = await load("blue/formats/graph/DictWriter.js");
const { DictReader } = await load("blue/formats/graph/DictReader.js");
const { Copier } = await load("blue/exposure/Copier.js");
const { BeObjectMetadata } = await load("blue/services/BlueObjectMetadata.js");
const { CjsGraph } = await load("global/graph/index.js");
const { ClassInfo } = await load("global/blueexposure/ClassInfo.js");
const { getClassRegistrations, getRegisteredConstructor } = await load("global/blueexposure/registry.js");
CjsGraph.setMetadataStore(BeObjectMetadata);
process.on("unhandledRejection", () => {});
process.on("uncaughtException", () => {});
const log = console.log;
console.warn = console.error = console.log = console.info = console.debug = () => {};

// Notifies sent while counting: each class's own Initialize, OnModified and OnListModified, counted and run.
let counting = false, notifies = 0;
const wrapped = new Set();
for (const { type } of getClassRegistrations())
{
  for (let proto = type.prototype; proto && proto !== Object.prototype; proto = Object.getPrototypeOf(proto))
  {
    for (const method of [ "Initialize", "OnModified", "OnListModified" ])
    {
      const descriptor = Object.getOwnPropertyDescriptor(proto, method);
      if (!descriptor || typeof descriptor.value !== "function" || wrapped.has(descriptor.value)) continue;
      const original = descriptor.value;
      const counted = function(...args)
      {
        if (counting) notifies++;
        return original.apply(this, args);
      };
      wrapped.add(counted);
      Object.defineProperty(proto, method, { ...descriptor, value: counted });
    }
  }
}

const base = `http://localhost:5510/${target}/latest/`;
async function ask(url)
{
  for (let attempt = 0; attempt < 20; attempt++)
  {
    try { return await fetch(url, { signal: AbortSignal.timeout(120000) }); }
    catch { await new Promise(done => setTimeout(done, 5000)); }
  }
  throw new Error("tools-core did not answer");
}

const hash = text => createHash("sha256").update(text).digest("hex").slice(0, 16);
const json = value => JSON.stringify(value, (k, v) => typeof v === "bigint" ? v.toString() + "n" : ArrayBuffer.isView(v) ? { [Object.prototype.toString.call(v)]: Array.from(v, x => typeof x === "bigint" ? x.toString() : Object.is(x, -0) ? "-0" : Number.isNaN(x) ? "NaN" : x) } : typeof v === "number" && !Number.isFinite(v) ? String(v) : v);
const yamlOf = object => hash(new YamlWriter().WriteObjectToString(object));

/** One column: its hash or the start of what it threw, and its time added to the record's. */
function column(record, name, run)
{
  const started = performance.now();
  try { record[name] = run(); }
  catch (error) { record[name] = "threw " + String(error?.message ?? error).slice(0, 120); }
  record.ms[name] = Math.round(performance.now() - started);
}

/**
 * Walks a values bag with the class each level names: counts keys Carbon's FindEntry would refuse (not in
 * ClassInfo.entries) and embedded members given a _ref.
 */
function probeBag(bag, declared, refused, embedRef)
{
  if (bag === null || typeof bag !== "object") return;
  if (Array.isArray(bag)) { for (const item of bag) probeBag(item, declared, refused, embedRef); return; }
  const ctor = typeof bag._type === "string" ? getRegisteredConstructor(bag._type) : declared;
  const info = ctor ? ClassInfo.getData(ctor) ?? (() => { try { return ClassInfo.exposeToBlue(ctor); } catch { return null; } })() : null;
  const name = info?.classId ?? "?";
  const entries = info?.compiled ? ClassInfo.ready(info).entries : null;
  const members = info?.compiled?.members ?? [];
  for (const key of Object.keys(bag))
  {
    if (key === "_type" || key === "_id" || key === "_ref" || key === "__bluemetadata__") continue;
    if (entries !== null && !entries.has(key)) refused[`${name}.${key}`] = (refused[`${name}.${key}`] ?? 0) + 1;
    const row = members.find(member => member.name === key) ?? null;
    const value = bag[key];
    if (row?.edgeKind === "embed" && row.collection === null && value !== null && typeof value === "object" && typeof value._ref === "string")
      embedRef[`${name}.${key}`] = (embedRef[`${name}.${key}`] ?? 0) + 1;
    const item = row?.edgeType?.[0] ?? null;
    probeBag(value, typeof item === "function" ? item : null, refused, embedRef);
  }
}

const all = await (await ask(base + "resfiles")).json();
// CJS_RT_ONLY, a regular expression, keeps only the paths it matches (to rerun a few files).
const only = process.env.CJS_RT_ONLY ? new RegExp(process.env.CJS_RT_ONLY, "iu") : null;
const wanted = all.filter(path => /\.black$/iu.test(path) && !path.includes("/shaders/") && (only === null || only.test(path))).sort();
writeFileSync(out, "");
let files = 0;
for (let index = shard; index < wanted.length; index += shards)
{
  const path = wanted[index];
  const record = { path, ms: {} };
  let root = null;
  try
  {
    const response = await ask(base + "res/" + path.replace(/^res:\//u, ""));
    if (!response.ok) { record.notServed = true; appendFileSync(out, JSON.stringify(record) + "\n"); continue; }
    const reader = new BlackReader(); reader.SetDoInitialize(false);
    root = reader.ReadFromStream(new Uint8Array(await response.arrayBuffer()));
    if (root === null) throw new Error(reader.GetErrorMessage());
  }
  catch (error) { record.unreadable = String(error?.message ?? error).slice(0, 120); appendFileSync(out, JSON.stringify(record) + "\n"); continue; }
  files++;
  const big = /spaceobjectfactory\/data\.black$/iu.test(path);

  let text = null, bag = null, values = null;
  column(record, "yaml", () => { text = new YamlWriter().WriteObjectToString(root); return hash(text); });
  if (text !== null && !big) column(record, "red", () => yamlOf(new YamlReader().CreateObjectFromString(text)));
  column(record, "dict", () => { bag = new DictWriter().WriteObject(root, {}, { typeTags: true }); return hash(json(bag)); });
  let bagP = null;
  column(record, "dictP", () => { bagP = new DictWriter().WriteObject(root, {}, { persistOnly: true, typeTags: true }); return hash(json(bagP)); });
  if (bagP !== null && !big) column(record, "back", () => yamlOf(DictReader.convertOptionsToCarbon({ skipInitialize: true }).CreateObject(bagP, root.constructor)));
  if (!big) column(record, "copy", () => yamlOf(new Copier().CopyTo(root, null)));
  if (!big) column(record, "clone", () => yamlOf(CjsGraph.clone(root, { initialize: false })));
  column(record, "values", () => { values = CjsGraph.get(root, { typeTags: true }); return hash(json(values)); });
  column(record, "valuesP", () => hash(json(CjsGraph.get(root, { persistOnly: false, typeTags: true }))));
  column(record, "valuesFull", () => hash(json(CjsGraph.get(root, { full: true, typeTags: true }))));
  if (values !== null && !big) column(record, "fromValues", () => yamlOf(CjsGraph.from(root.constructor, values, { initialize: false })));

  if (values !== null)
  {
    const refused = {}, embedRef = {};
    column(record, "probeBag", () => { probeBag(values, root.constructor, refused, embedRef); return "ok"; });
    if (Object.keys(refused).length) record.refused = refused;
    if (Object.keys(embedRef).length) record.embedRef = embedRef;
    if (!big)
    {
      column(record, "diff", () => { const changes = CjsGraph.diff(root, CjsGraph.get(root, { typeTags: true })); return changes === false ? false : hash(json(changes)); });
      column(record, "idem", () =>
      {
        const again = CjsGraph.get(root, { typeTags: true });
        notifies = 0;
        counting = true;
        let changes;
        try { changes = CjsGraph.set(root, again); }
        finally { counting = false; }
        return changes === false && notifies === 0 ? false : `changed ${changes === false ? "no" : hash(json(changes))} notifies ${notifies}`;
      });
    }
  }
  appendFileSync(out, JSON.stringify(record) + "\n");
  if (files % 200 === 0) log(`files ${files} rss ${Math.round(process.memoryUsage().rss / 1048576)} MB heap ${Math.round(process.memoryUsage().heapUsed / 1048576)} MB`);
}
log(`done ${target} ${shard}/${shards} files ${files}`);
process.exit(0);
