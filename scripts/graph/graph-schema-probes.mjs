// Registry probes for the schema-removal plan (.agents plan "unified 5e-9", § 8 row 0). Reads no content: every
// registered class of a build, from its ClassInfo rows. Writes one JSON report:
//   notifyNoINotify  classes with a NOTIFY row and no INotify in their interfaces (OnModified would never be told)
//   namesTwice       names a class's exposure chain declares more than once, with the classes that declare them
//   storage          rows whose role disagrees with the storage a new instance has (a member row over an accessor,
//                    a property row over a data field, an element row over no array), per class
//   lookups          per class, the row each name finds three ways: FindEntry (ClassInfo.entries), every row
//                    (compiled.members, first row per name) and PERSIST rows in chain order, as owner.name lists
//   storageRead      per class, for each row: what CjsGraph's _readMember answers on a new instance, by type
//                    (number, string, boolean, null, undefined, object class, array length), for A1's slot change
//   iterator         per class, the PERSIST rows in Carbon's iterator order (memberTable, then parentClassInfo), for A5;
//                    with the port in the build, iteratorMismatch lists classes whose BlueMemberIterator walk differs
//   createFailed     classes a new instance could not be made of (no storage or storageRead for them)
//   node scripts/graph/graph-schema-probes.mjs <distDir> <out.json>
import { writeFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const [ DIST, out ] = process.argv.slice(2);
const load = path => import(pathToFileURL(join(DIST, path)).href);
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

const { ClassInfo } = await load("global/blueexposure/ClassInfo.js");
const { getClassRegistrations } = await load("global/blueexposure/registry.js");
const { CjsGraph } = await load("global/graph/index.js");
const { EDITFLAGS } = await load("global/consts/blue.js");
/** The ported BlueMemberIterator, null in a build from before it. */
const BlueMemberIterator = await load("global/blueexposure/BlueMemberIterator.js").then(module => module.BlueMemberIterator, () => null);
process.on("unhandledRejection", () => {});
console.warn = console.error = console.log = console.info = console.debug = () => {};

// Constructors reading the clock or Math.random are fixed, as dump-schema-answers.js fixes them.
let seed = 1;
Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
Date.now = () => 1767225600000;
performance.now = () => 0;

/** How a value reads in the report. */
function shape(value)
{
  if (value === null) return "null";
  if (value === undefined) return "undefined";
  if (Array.isArray(value)) return `array ${value.length}`;
  if (ArrayBuffer.isView(value)) return `${Object.prototype.toString.call(value).slice(8, -1)} ${value.length}`;
  if (typeof value === "object") return ClassInfo.getData(value.constructor)?.classId ?? `object ${value.constructor?.name ?? "?"}`;
  return typeof value;
}

/** The descriptor a key resolves to along an object's prototype chain. */
function descriptorOf(object, key)
{
  for (let current = object; current !== null && typeof current === "object"; current = Object.getPrototypeOf(current))
  {
    const descriptor = Object.getOwnPropertyDescriptor(current, key);
    if (descriptor) return descriptor;
  }
  return undefined;
}

const report = { notifyNoINotify: [], namesTwice: {}, storage: {}, lookups: {}, storageRead: {}, iterator: {}, createFailed: [] };
const seen = new Set();
for (const { name, type } of [ ...getClassRegistrations() ].sort((x, y) => (x.name < y.name ? -1 : x.name > y.name ? 1 : 0)))
{
  const info = ClassInfo.getData(type);
  if (info === null || seen.has(info)) continue;
  seen.add(info);
  ClassInfo.ready(info);
  if (!info.compiled) continue;
  const id = info.classId;
  const label = row => `${row.owner?.classId ?? "?"}.${row.name}`;

  const members = info.compiled.members;
  if (!info.compiled.interfaces.has("INotify") && members.some(row => (row.flags & EDITFLAGS.NOTIFY) !== 0)) report.notifyNoINotify.push(id);

  const owners = new Map();
  for (const row of members) owners.set(row.name, [ ...(owners.get(row.name) ?? []), row.owner?.classId ?? "?" ]);
  const twice = [ ...owners ].filter(([ , list ]) => list.length > 1);
  if (twice.length) report.namesTwice[id] = Object.fromEntries(twice);

  const firstByName = new Map();
  for (const row of members) if (!firstByName.has(row.name)) firstByName.set(row.name, row);
  report.lookups[id] = {
    findEntry: [ ...info.entries.values() ].map(label),
    withOurs: [ ...info.entriesWithOurs.values() ].map(label),
    every: [ ...firstByName.values() ].map(label)
  };

  const iterated = [], carbonRows = [];
  for (let level = ClassInfo.exposeToBlue(type); level !== null; level = level.parentClassInfo)
  {
    for (const row of level.memberTable)
    {
      if ((row.editFlags & EDITFLAGS.PERSIST) === 0) continue;
      iterated.push(label(row));
      if (row.origin === ClassInfo.Origin.BLUE) carbonRows.push(label(row));
    }
  }
  report.iterator[id] = iterated;

  // The ported iterator, where the build has it: Carbon's rows with PERSIST, in the same order.
  if (BlueMemberIterator !== null)
  {
    const walked = [];
    for (const iterator = BlueMemberIterator.create__ClassInfo(ClassInfo.exposeToBlue(type)); !iterator.Eof(); iterator.Next())
      walked.push(`${iterator.Type().classId}.${iterator.Entry().name}`);
    if (walked.join("\n") !== carbonRows.join("\n")) (report.iteratorMismatch ??= []).push(id);
    report.iteratorClasses = (report.iteratorClasses ?? 0) + 1;
  }

  let instance = null;
  try { instance = info.createFn ? info.createFn() : new type(); }
  catch { instance = null; }
  if (instance === null || typeof instance !== "object") { report.createFailed.push(id); continue; }
  const wrong = [], read = {};
  for (const row of members)
  {
    if (typeof row.key !== "string" || !row.key) continue;
    const descriptor = descriptorOf(instance, row.key);
    const accessor = descriptor !== undefined && !Object.hasOwn(descriptor, "value");
    if (row.role === "member" && accessor) wrong.push(`${label(row)}: member over an accessor`);
    if (row.index >= 0 && descriptor !== undefined && !accessor && !Array.isArray(descriptor.value) && !ArrayBuffer.isView(descriptor.value)) wrong.push(`${label(row)}: element of no array`);
    try { read[`${label(row)}${row.index >= 0 ? `[${row.index}]` : ""}`] = shape(CjsGraph._readMember(instance, row)); }
    catch (error) { read[label(row)] = "threw " + String(error?.message ?? error).slice(0, 80); }
  }
  if (wrong.length) report.storage[id] = wrong;
  report.storageRead[id] = read;
}
writeFileSync(out, JSON.stringify(report, null, 1));
process.stdout.write(`classes ${seen.size}, notifyNoINotify ${report.notifyNoINotify.length}, namesTwice ${Object.keys(report.namesTwice).length}, storage ${Object.keys(report.storage).length}, createFailed ${report.createFailed.length}, iterator ${report.iteratorClasses ?? "absent"} classes, ${(report.iteratorMismatch ?? []).length} differ\n`);
process.exit(0);
