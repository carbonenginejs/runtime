#!/usr/bin/env node
// D1, the record dump: every ClassInfo record of the built runtime as JSON, for a before/after comparison of a change
// to the class records (graph-plan row 5d). Pair it with scripts/dump-schema-answers.js and compare two dumps with
// scripts/compare-class-dumps.js.
//
// Usage: node scripts/dump-class-info.js <out.json>
// Reads npm/dist, or the build named by CJS_DIST (test/support/allDistClasses.js), so hold BUILD.lock for npm/dist.
// Every module is imported, as dump-decorator-metadata.js does. Records are sorted by classId; a classId held by two
// records is written a second time as `<classId>#2`. A row is written whole: its handler by class name, its item as a
// row, its chooser table resolved, and its owner, like every record it names, as `<ClassInfo classId>`.
import { writeFileSync } from "node:fs";
import { ImportAllDistModules, ImportDist } from "../test/support/allDistClasses.js";
import { ToJson, Attempt } from "./lib/dump-json.js";

const out = process.argv[2];
if (!out)
{
  console.error("Usage: node scripts/dump-class-info.js <out.json>");
  process.exit(2);
}

const modules = await ImportAllDistModules();
const { ClassInfo } = await ImportDist("global/blueexposure/ClassInfo.js");
const { getClassRegistration } = await ImportDist("global/blueexposure/registry.js");
const { structureLayout } = await ImportDist("global/blueexposure/compileRecord.js");

/** A structure item class's layout as a struct-list row reads it (VarEntry.structure), else null. */
function layoutOf(info)
{
  let layout;
  try { layout = structureLayout(info.ctor); }
  catch { return null; }
  const fields = layout.fields.map(({ name, key, offset, dataType, typeName, type, signed, length }) => ({ name, key, offset, dataType, typeName, type, signed, length }));
  return { size: layout.size, boundaries: layout.boundaries, fields };
}

/** Names a class by its record, else by its JS name. */
const nameOf = fn => ClassInfo.getData(fn)?.classId ?? fn.name ?? "?";

/** The replacements every dump makes: records, handlers and functions by name; rows with their chooser table. */
function replace(value)
{
  if (value instanceof ClassInfo) return "<ClassInfo " + value.classId + ">";
  if (typeof value === "function") return "<fn " + nameOf(value) + ">";
  if (value.constructor?.name?.startsWith("CjsGraphType")) return "<handler " + value.constructor.name + ">";
  if (value.constructor?.name === "VarEntry")
  {
    const row = {};
    for (const key of Object.keys(value)) if (key !== "_chooserTable" && key !== "_structure") row[key] = value[key];
    row.chooserTable = Attempt(() => value.chooserTable);
    return ToJson(row, replace);
  }
  return undefined;
}

const records = [ ...ClassInfo._byType.values() ].sort((a, b) => a.classId < b.classId ? -1 : a.classId > b.classId ? 1 : 0);
const classes = {};
for (const info of records)
{
  let key = info.classId;
  for (let n = 2; Object.hasOwn(classes, key); n++) key = info.classId + "#" + n;
  classes[key] = Attempt(() =>
  {
    ClassInfo.ready(info);
    return ToJson({
      classId: info.classId,
      iid: info.iid,
      ctor: info.ctor,
      registered: getClassRegistration(info.classId)?.type === info.ctor,
      flags: info.flags,
      exposed: info.exposed,
      interfaceTable: info.interfaceTable,
      interfaces: [ ...info.compiled.interfaces ].sort(),
      bases: info.compiled.bases,
      parentClassInfo: info.parentClassInfo?.classId ?? null,
      memberTable: info.memberTable,
      pyMethodTable: info.pyMethodTable,
      lifetime: info.lifetime,
      teardown: info.compiled.teardown,
      layout: layoutOf(info),
      settings: info.settings,
      ui: info.ui,
      interface: info.interface,
      unused: info.unused,
      entries: [ ...info.entries.keys() ],
      entriesWithOurs: [ ...info.entriesWithOurs.keys() ],
      compiled: info.compiled.members.map(row => [ row.owner?.classId ?? null, row.name, row.origin ])
    }, replace);
  });
}
writeFileSync(out, JSON.stringify({ modules, classes }, null, 1));
console.log("modules", modules, "records", records.length);
