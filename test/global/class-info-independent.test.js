import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { VarEntry } from "../../src/global/blueexposure/VarEntry.js";
import { EDITFLAGS } from "../../src/global/consts/blue.js";

test("ClassInfo owns direct data assignment and compiles shared rows without constructing instances", () =>
{
  class Parent { constructor() { throw new Error("must not instantiate"); } }
  class Child extends Parent {}
  class IParent {}
  class IChild {}
  new ClassInfo(IParent, { classId: "IParent" });
  new ClassInfo(IChild, { classId: "IChild" });
  const method = () => 42;
  assert.equal(ClassInfo.hasData(Parent), false);
  assert.equal(ClassInfo.getData(Parent), null);
  assert.throws(() => ClassInfo.setData(Parent, { classId: "NotCreated" }), /existing class definition/);
  assert.equal(ClassInfo.hasData(Parent), false, "a rejected update does not create a record");
  const row = Object.assign(new VarEntry(), {
    name: "amount", key: "amount", origin: ClassInfo.Origin.BLUE,
    editFlags: EDITFLAGS.READWRITE | EDITFLAGS.PERSIST
  });
  const parent = new ClassInfo(Parent, { classId: "StandaloneParent" });
  ClassInfo.setData(Parent, { memberTable: [ row ], interfaceTable: [ "IParent" ], pyMethodTable: [ { name: "Read", method } ] });
  const child = new ClassInfo(Child, { classId: "StandaloneChild" });
  ClassInfo.setData(Child, { parentClassInfo: parent });
  assert.equal(ClassInfo.setData(Parent, { description: "Complete definition" }), parent);
  assert.equal(parent.description, "Complete definition");
  assert.equal(ClassInfo.getData(Parent), parent);
  assert.equal(ClassInfo.hasData(Parent), true);
  assert.equal(parent.pyMethodTable[0].method, method);
  // Explicit rows are complete class data, even without Graph's values declaration.
  ClassInfo.compile();
  assert.deepEqual(parent.compiled.members, [ row ]);
  assert.deepEqual(child.compiled.members, [ row ]);
  assert.deepEqual(child.bases, [ Parent ]);
  assert.deepEqual([ ...child.interfaces ], [ "IParent" ]);
  ClassInfo.setData(Child, { interfaceTable: [ "IChild" ] });
  ClassInfo.compile();
  assert.deepEqual([ ...child.interfaces ], [ "IChild", "IParent" ]);
  assert.equal(child.entries.get("amount"), row);
  const next = Object.assign(new VarEntry(), { name: "next", key: "next", flags: EDITFLAGS.PERSIST });
  assert.equal(ClassInfo.setData(Parent, { memberTable: [ next ] }), parent);
  ClassInfo.compile();
  assert.deepEqual(child.compiled.members, [ next ]);
  assert.equal(parent.entriesWithOurs.get("next"), next);
});

test("ClassInfo can populate and compile with imports of Schema and Graph forbidden", () =>
{
  const moduleURL = new URL("../../src/global/blueexposure/ClassInfo.js", import.meta.url).href;
  const loader = `export async function resolve(specifier, context, next) {
    const resolved = await next(specifier, context);
    if (/CjsGraph|CjsSchema|compileClassInfo/.test(resolved.url)) throw new Error('forbidden dependency: ' + resolved.url);
    return resolved;
  }`;
  const bootstrap = `import { register } from 'node:module'; register(${JSON.stringify("data:text/javascript," + encodeURIComponent(loader))});`;
  const source = `const { ClassInfo } = await import(${JSON.stringify(moduleURL)});
    class Example {}
    const method = () => 7;
    const info = new ClassInfo(Example, { classId: 'IndependentExample' });
    ClassInfo.setData(Example, { memberTable: [{ name: 'value', key: 'value' }], pyMethodTable: [{ method }] });
    ClassInfo.compile();
    if (ClassInfo.getData(Example) !== info || info.compiled.members[0].name !== 'value' || info.pyMethodTable[0].method !== method) throw new Error('record changed');`;
  const result = spawnSync(process.execPath, [ "--import", "data:text/javascript," + encodeURIComponent(bootstrap), "--input-type=module", "--eval", source ], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
});

test("class identity cannot be duplicated or updated after definition", async () =>
{
  const { CjsGraph } = await import("../../src/global/graph/CjsGraph.js");
  class Registered {}
  class Direct {}
  CjsGraph.define(Registered, { name: "ClassInfoStoreRegistered" });
  const held = CjsGraph.getClassInfo(Registered);
  assert.throws(() => new ClassInfo(Registered, { classId: "AnotherClassId" }), /constructor is already defined/);
  // A second class under a taken name keeps the first, as BlueClasses::RegisterSingleClass does (BlueClasses.cpp:266-280).
  new ClassInfo(Direct, { classId: "ClassInfoStoreRegistered" });
  class Unnamed {}
  assert.throws(() => new ClassInfo(Unnamed, {}), /definition with a classId/);
  assert.equal(ClassInfo.getData(Unnamed), null);
  for (const data of [ { classId: "AnotherClassId" }, { iid: "AnotherIID" }, { ctor: Direct } ])
    assert.throws(() => ClassInfo.setData(Registered, data), /identity is established/);
  assert.equal(CjsGraph.getClassInfo("ClassInfoStoreRegistered"), held);
  assert.equal(ClassInfo.getData("ClassInfoStoreRegistered"), held);
  assert.equal(held.ctor, Registered);
  assert.equal(held.classId, "ClassInfoStoreRegistered");
  assert.equal(held.iid, "ClassInfoStoreRegistered");
  const revision = CjsGraph._revision;
  ClassInfo.compile();
  assert.ok(CjsGraph._revision > revision, "Graph selections see central compilation changes");
  assert.equal(ClassInfo.getData(Registered), held);
});

test("an unrecorded native ancestor and a registered interface name pass through compilation", () =>
{
  // A class Blue never declares, such as a reader base, is ordinary JS ancestry: its record-less
  // ancestor is kept as a base, and an interface is held as its registered name.
  class NativeBase {}
  class Owner extends NativeBase {}
  const info = new ClassInfo(Owner, { classId: "PassThroughOwner" });
  ClassInfo.setData(Owner, { interfaceTable: [ "PassThroughInterface" ] });
  ClassInfo.compile();
  assert.deepEqual(info.bases, [ NativeBase ]);
  assert.deepEqual([ ...info.interfaces ], [ "PassThroughInterface" ]);
  assert.equal(ClassInfo.getData(NativeBase), null, "compiling makes no record for the ancestor");
});
