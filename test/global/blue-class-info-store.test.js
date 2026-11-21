import assert from "node:assert/strict";
import { test } from "node:test";
import { ImportAllDistModules, ImportDist } from "../support/allDistClasses.js";

// Blue's class-info store (ClassInfo.exposeToBlue, BlueClasses.GetRtti) sits beside the schema's class record and is
// built from the same decorator metadata (decorator-upgrade.md § 5 step 2). For every registered class it must answer
// what the schema answers, and its Blue view must be what PyGetTypeInfo reports.

await ImportAllDistModules();
const { CjsSchema } = await ImportDist("blue/schema/CjsSchema.js");
const { getClassRegistrations, unregisterClass } = await ImportDist("global/blueexposure/registry.js");
const { ClassInfo, BlueClasses, BlueRttiValue } = await ImportDist("blue/index.js");
const { getCarbonTypeDefinition } = await ImportDist("blue/schema/types/carbonTypes.js");
const { VarEntry } = await ImportDist("global/blueexposure/VarEntry.js");
const { registerClassInfo } = await ImportDist("global/blueexposure/compileRecord.js");
const { declaredMemberType, getEditFlags } = (await ImportDist("global/blueexposure/VarEntry.js")).VarEntry;

const classes = new BlueClasses();
const registrations = getClassRegistrations();

/** Be::HIDDEN (BlueTypes.h:292). */
const HIDDEN = 0x008;

test("a class's record holds the factory and flags of its first registration", () =>
{
  const first = new Map();
  for (const registration of registrations) if (!first.has(registration.type)) first.set(registration.type, registration);

  const problems = [];
  for (const [ type, entry ] of first)
  {
    const ci = ClassInfo.exposeToBlue(type);
    if (entry.createFn !== ci.createFn || entry.flags !== ci.flags) problems.push(entry.name);
  }
  assert.deepEqual(problems.slice(0, 20), [], `${problems.length} records disagree with their first registration`);
});

test("the record's factory follows the class's first live registration as names come and go", () =>
{
  class FactoryProbe {}
  const refuse = () => null, make = () => new FactoryProbe();
  const ci = new ClassInfo(FactoryProbe, { name: "FactoryProbeFirst" });
  ClassInfo.setData(FactoryProbe, { exposed: true });
  assert.equal(ci.createFn, null);

  assert.equal(registerClassInfo({ name: "FactoryProbeFirst", type: FactoryProbe, createFn: refuse, flags: 1, classInfo: ci }), true);
  assert.equal(registerClassInfo({ name: "FactoryProbeAlias", type: FactoryProbe, createFn: make, classInfo: ci }), true);
  assert.equal(ci.createFn, refuse);
  assert.equal(ci.flags, 1);

  assert.equal(unregisterClass("FactoryProbeFirst"), true);
  assert.equal(ci.createFn, make);
  assert.equal(ci.flags, 0);

  assert.equal(unregisterClass("FactoryProbeAlias"), true);
  assert.equal(ci.createFn, null);
  assert.equal(ci.flags, 0);
});

test("a PyObject* member is Be::PYOBJECTPTR, as Carbon's type trait says", () =>
{
  // BLUE_DEFINE_TYPE_TRAIT( PyObject*, Be::PYOBJECTPTR ) (BlueTypeTraits.h:76); PYOBJECTPTR is 11 (BlueTypes.h:230).
  assert.equal(declaredMemberType({ kind: "pyObject" }).type, 11);
  const frameClock = ClassInfo.exposeToBlue(CjsSchema.getConstructor("BlueOS")).memberTable.find(row => row.name === "frameClock");
  assert.equal(frameClock.type, 11);
});

test("the store is built once per class and its RTTI once per class info", () =>
{
  assert.ok(registrations.length > 1000, `expected the whole runtime registered, got ${registrations.length} classes`);
  for (const { type } of registrations)
  {
    const ci = ClassInfo.exposeToBlue(type);
    assert.equal(ClassInfo.exposeToBlue(type), ci);
    assert.equal(classes.GetRtti(ci), classes.GetRtti(ci));
  }
});

test("every exposed schema row is found by its exposed name with its flags and key, and nothing else is", () =>
{
  const problems = [];
  for (const { name, type } of registrations)
  {
    const ci = ClassInfo.exposeToBlue(type);
    const rtti = classes.GetRtti(ci);
    // The rows its exposure holds along the chain; the schema's own lineage follows extends, the bases. A typed member
    // without exposure is private and stays out of the table.
    const levels = CjsSchema.getExposedDeclarations(type);
    const byName = new Map();
    for (const row of [ ...levels.flatMap(level => level.members), ...levels.flatMap(level => level.properties) ].filter(row => row.exposure))
    {
      const list = byName.get(row.name) ?? [];
      list.push(row);
      byName.set(row.name, list);
    }
    for (const [ rowName, list ] of byName)
    {
      // The row Carbon's RTTI takes for a name is its first that is not hidden.
      const value = rtti.FindAttribute(rowName);
      const row = list.find(entry => !(getEditFlags(entry) & HIDDEN));
      if (!row)
      {
        if (value) problems.push(`${name}.${rowName}: hidden, but found`);
        continue;
      }
      if (!value)
      {
        problems.push(`${name}.${rowName}: missing`);
        continue;
      }
      const flags = getEditFlags(row);
      const entry = value.type === BlueRttiValue.Type.pyproperty ? value.pyProperty : value.var;
      if (entry.editFlags !== flags) problems.push(`${name}.${rowName}: flags ${entry.editFlags}, schema ${flags}`);
      if (entry.key !== (row.key ?? row.name)) problems.push(`${name}.${rowName}: key ${entry.key}, schema ${row.key}`);
    }
    for (let owner = ci; owner; owner = owner.parentClassInfo)
    {
      for (const row of owner.memberTable)
      {
        if (rtti.FindAttribute(row.name) && !byName.has(row.name)) problems.push(`${name}.${row.name}: not in the schema`);
      }
    }
  }
  assert.deepEqual(problems, []);
});

test("the Blue view is PyGetTypeInfo's members and methods", () =>
{
  const problems = [];
  for (const { name, type } of registrations)
  {
    const ci = ClassInfo.exposeToBlue(type);
    const [ , , members, methods ] = BlueClasses._typeInfo(type, 0);
    const blueRows = new Map();
    const rowLevels = new Map();
    const rowCount = new Map();
    for (let level = ci; level; level = level.parentClassInfo)
    {
      for (const entry of level.memberTable)
      {
        if (entry.origin !== ClassInfo.Origin.BLUE) continue;
        rowCount.set(entry.name, (rowCount.get(entry.name) ?? 0) + 1);
        if (!blueRows.has(entry.name)) { blueRows.set(entry.name, entry); rowLevels.set(entry, level); }
      }
    }
    for (const [ memberName, info ] of Object.entries(members))
    {
      const entry = blueRows.get(memberName);
      if (!entry)
      {
        problems.push(`${name}.${memberName}: missing from the Blue view`);
        continue;
      }
      // PyGetTypeInfo keeps one row per name; where Carbon maps a name twice the flags of either may be reported.
      if (rowCount.get(memberName) === 1 && entry.editFlags !== info.editflags) problems.push(`${name}.${memberName}: flags ${entry.editFlags}, typeinfo ${info.editflags}`);
      // mType is the VARTYPE; PyGetTypeInfo reports the declaration's carbon type kind.
      const declared = rowLevels.get(entry).declarationOf(entry).type;
      if (entry.type !== declaredMemberType(declared).type) problems.push(`${name}.${memberName}: type ${entry.type}, declared ${declaredMemberType(declared).type}`);
      // The count Blue writes alone must be the one the graph writes when it loads.
      if (entry.length !== declaredMemberType(declared).length) problems.push(`${name}.${memberName}: length ${entry.length}, declared ${declaredMemberType(declared).length}`);
      // PyGetTypeInfo reports the row's readable type name, derived from its VARTYPE, iid, sign and length.
      if (getCarbonTypeDefinition(VarEntry.typeNameOf(entry)).kind !== info.type) problems.push(`${name}.${memberName}: row type ${VarEntry.typeNameOf(entry)}, typeinfo ${info.type}`);
      if ((entry.iid ?? "") !== info.iid_name) problems.push(`${name}.${memberName}: iid ${entry.iid}, typeinfo ${info.iid_name}`);
      if (JSON.stringify(entry.chooserTable) !== JSON.stringify(info.choosers)) problems.push(`${name}.${memberName}: chooser differs`);
    }
    for (const memberName of blueRows.keys()) if (!(memberName in members)) problems.push(`${name}.${memberName}: not in typeinfo`);
    const blueMethods = new Set(ci.pyMethodTable.filter(method => method.origin === ClassInfo.Origin.BLUE).map(method => method.name));
    for (const methodName of Object.keys(methods)) if (!blueMethods.has(methodName)) problems.push(`${name}.${methodName}(): missing from the Blue view`);
    for (const methodName of blueMethods) if (!(methodName in methods)) problems.push(`${name}.${methodName}(): not in typeinfo`);
  }
  assert.deepEqual(problems, []);
});

test("our own map rows are in the store and left out of the Blue view", () =>
{
  const { meta, type: storage } = CjsSchema;
  class OwnStoreProbe
  {
    speed = 0;
  }
  meta.decorateField(OwnStoreProbe, "speed", meta.mapAttribute(meta.READWRITE | meta.PERSIST), storage.float32);
  meta.define("OwnStoreProbe")(OwnStoreProbe);
  const ci = ClassInfo.exposeToBlue(OwnStoreProbe);
  const value = classes.GetRtti(ci).FindAttribute("speed");
  assert.ok(value instanceof BlueRttiValue);
  assert.equal(value.type, BlueRttiValue.Type.var);
  assert.equal(value.var.editFlags, 0x013);
  assert.equal(value.var.origin, ClassInfo.Origin.BLUE_IMPOSTER);
});
