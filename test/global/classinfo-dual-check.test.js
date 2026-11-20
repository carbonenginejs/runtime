import assert from "node:assert/strict";
import { test } from "node:test";
import { ImportAllDistModules, ImportDist } from "../support/allDistClasses.js";

// Graph plan step 5d C12a, bridge B3 (test only; step 5d C12b deletes it with the old compile). A define builds its
// class's record from the bag and the transient member facts its decorators recorded. The old compile, which reads the
// schema's store, still exists, and for every defined class of the built runtime both must give the same record, field
// by field. Each class is compiled from its facts, described, compiled from the store into the same record, and
// described again; a function is described by its identity.

await ImportAllDistModules();
const { ClassInfo } = await ImportDist("global/blueexposure/ClassInfo.js");
const { VarEntry } = await ImportDist("global/blueexposure/VarEntry.js");
const { compileClassInfo, compiledClasses, recompileClassInfo } = await ImportDist("blue/schema/compileClassInfo.js");

/** Each function met, by the order it was first met: the same function has the same name in both descriptions. */
const functions = new Map();

/**
 * A function's name in a description.
 *
 * @param {Function} fn The function.
 * @returns {string} Its name.
 */
function functionName(fn)
{
  if (!functions.has(fn)) functions.set(fn, functions.size);
  return `<fn ${functions.get(fn)} ${ClassInfo.getData(fn)?.classId ?? ""}>`;
}

/**
 * A value as plain data: a record by its class name, a row field by field, a function by its identity.
 *
 * @param {*} value The value.
 * @param {Set<object>} [seen] The objects on the path, so a cycle is described once.
 * @returns {*} The description.
 */
function describe(value, seen = new Set())
{
  if (value === null || typeof value !== "object" && typeof value !== "function") return value;
  if (typeof value === "function") return functionName(value);
  if (value instanceof ClassInfo) return `<ClassInfo ${value.classId}>`;
  if (seen.has(value)) return "<cycle>";
  seen.add(value);
  try
  {
    if (value instanceof VarEntry) return describeRow(value, seen);
    if (value instanceof Set) return [ ...value ].map(item => describe(item, seen)).sort();
    if (value instanceof Map) return [ ...value ].map(([ key, item ]) => [ describe(key, seen), describe(item, seen) ]);
    if (Array.isArray(value)) return value.map(item => describe(item, seen));
    if (value.constructor?.name?.startsWith("CjsGraphType")) return `<handler ${value.constructor.name}>`;
    const result = {};
    for (const key of Object.keys(value)) result[key] = describe(value[key], seen);
    return result;
  }
  finally { seen.delete(value); }
}

/**
 * A row field by field, its chooser table resolved.
 *
 * @param {VarEntry} row The row.
 * @param {Set<object>} seen The objects on the path.
 * @returns {object} The description.
 */
function describeRow(row, seen)
{
  const result = {};
  for (const key of Object.keys(row))
  {
    if (key === "_chooserTable" || key === "_chooserSource" || key === "_structure") continue;
    result[key] = describe(row[key], seen);
  }
  try { result.chooserTable = describe(row.chooserTable, seen); }
  catch (error) { result.chooserTable = `<throws ${error.message}>`; }
  return result;
}

/**
 * Everything a compile writes on a record, and what the record derives from it.
 *
 * @param {ClassInfo} info The record.
 * @returns {object} The description.
 */
function describeRecord(info)
{
  ClassInfo.ready(info);
  const declared = info.declared;
  return describe({
    classId: info.classId, iid: info.iid, flags: info.flags, createFn: info.createFn, exposed: info.exposed,
    interfaceTable: info.interfaceTable, parentClassInfo: info.parentClassInfo, memberTable: info.memberTable,
    pyMethodTable: info.pyMethodTable, hiddenInherited: info.hiddenInherited, settings: info.settings, ui: info.ui,
    interface: info.interface, unused: info.unused, lifetime: info.lifetime, teardown: info.teardown,
    declarations: info.memberTable.map(row => info.declarationOf(row)),
    declared: declared === null ? null : { ...declared, ui: declared.ui?.() ?? null },
    interfaces: info.interfaces, bases: info.bases,
    compiled: info.compiled?.members ?? null,
    entries: [ ...info.entries.keys() ], entriesWithOurs: [ ...info.entriesWithOurs.keys() ]
  });
}

/**
 * The paths where two descriptions differ.
 *
 * @param {*} left One.
 * @param {*} right The other.
 * @param {string} path Where they are.
 * @param {string[]} out The differences found.
 * @returns {string[]} `out`.
 */
function differences(left, right, path, out)
{
  if (Object.is(left, right)) return out;
  if (left === null || right === null || typeof left !== "object" || typeof right !== "object" || Array.isArray(left) !== Array.isArray(right))
  {
    out.push(`${path}: from facts ${JSON.stringify(left)}, from the store ${JSON.stringify(right)}`);
    return out;
  }
  const keys = new Set([ ...Object.keys(left), ...Object.keys(right) ]);
  for (const key of keys) differences(left[key], right[key], `${path}.${key}`, out);
  return out;
}

test("every defined class's record is the same from its bag and transient facts as from the schema's store (bridge B3)", t =>
{
  const classes = compiledClasses();
  const found = [];
  for (const Constructor of classes)
  {
    const info = ClassInfo.getData(Constructor);
    recompileClassInfo(Constructor);
    const fromFacts = describeRecord(info);
    compileClassInfo(Constructor);
    const fromStore = describeRecord(info);
    differences(fromFacts, fromStore, info.classId, found);
  }
  t.diagnostic(`${classes.length} classes compared`);
  assert.ok(classes.length > 1000, `only ${classes.length} defined classes were found`);
  assert.deepEqual(found.slice(0, 200), [], `${found.length} differences`);
});
