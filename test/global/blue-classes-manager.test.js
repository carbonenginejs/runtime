import assert from "node:assert/strict";
import test from "node:test";
import { CjsSchema } from "../../src/blue/schema/CjsSchema.js";
import { meta } from "../../src/blue/schema/index.js";
import { type } from "../../src/blue/schema/index.js";
import { blue } from "../../src/blue/index.js";
import { MarkerTag } from "../support/markerTags.js";
import { exposure as be } from "#be";

class Effect
{
  name = "";
}
CjsSchema.be.define(Effect, {
  name: "BlueClassesManagerEffect",
  fields: {
    name: [ be.mapAttribute(be.READWRITE | be.PERSIST), type.string ]
  }
});

class SpecialEffect extends Effect {}
meta.define(SpecialEffect, { name: "BlueClassesManagerSpecialEffect" });
CjsSchema.be.chainTo(Effect)(SpecialEffect);

class Holder
{
  name = "";
  persisted = null;
  transient = null;
  items = [];
}
CjsSchema.be.define(Holder, {
  name: "BlueClassesManagerHolder",
  fields: {
    name: [ be.mapAttribute(be.READWRITE | be.PERSIST), type.string ],
    persisted: [ be.mapAttribute(be.READWRITE | be.PERSIST), type.rootRef("IRoot") ],
    transient: [ be.mapAttribute(be.READWRITE), type.rootRef("IRoot") ],
    items: [ be.mapAttribute(be.READ | be.PERSIST), type.list("IRoot") ]
  }
});

function make(name, Type = Effect)
{
  const value = new Type();
  value.name = name;
  return value;
}

test("Find walks persisted members only and matches the class or its exposure chain (Find.cpp:147-246)", () =>
{
  const root = make("root", Holder);
  root.persisted = make("persisted");
  root.transient = make("transient");
  root.items = [ make("special", SpecialEffect), make("plain") ];
  const names = blue.classes.Find(root, "anymodule.BlueClassesManagerEffect").map(value => value.name).sort();
  assert.deepEqual(names, [ "persisted", "plain", "special" ], "the non-persisted member is not followed");
  assert.deepEqual(blue.classes.Find(root, [ "x.BlueClassesManagerSpecialEffect" ]).map(value => value.name), [ "special" ]);
  assert.deepEqual(blue.classes.Find(root, "x.BlueClassesManagerEffect", 0), [], "maxLevel 0 inspects only the root");
  assert.deepEqual(blue.classes.Find(root, "x.BlueClassesManagerHolder", -1, true), [ root ], "prune stops below a match");
  assert.throws(() => blue.classes.Find(root, "NoModule"), /valid class id/);
  assert.throws(() => blue.classes.Find(null, "x.Y"), TypeError);
});

test("Copy copies through the existing Copier and reports failures as Carbon does (BlueClasses_Blue.cpp:219-240)", () =>
{
  const source = make("original");
  const copy = blue.classes.Copy(source);
  assert.notEqual(copy, source);
  assert.equal(CjsSchema.getClassName(copy.constructor), "BlueClassesManagerEffect");
  assert.equal(copy.name, "original");
  assert.throws(() => blue.classes.Copy(null), /Value is not a Blue object/);
});

test("GetTypeInfo returns class, interface, member and method records (TypeInfo.cpp:66-190)", () =>
{
  const [ classInfo, interfaces, members, methods ] = blue.classes.GetTypeInfo(make("x", SpecialEffect));
  assert.equal(classInfo.classname, "BlueClassesManagerSpecialEffect");
  assert.equal(classInfo.module, "");
  assert.equal(classInfo.autovar, 0);
  assert.equal(typeof interfaces, "object");
  assert.equal(interfaces.IRoot, 0, "native type information includes the implicit root interface");
  // Be::EDITFLAGS: READ 0x1 | WRITE 0x2 | PERSIST 0x10.
  assert.equal(members.name.editflags, 0x13);
  assert.equal(members.name.type, "string");
  assert.deepEqual(methods, {});
  assert.throws(() => blue.classes.GetTypeInfo(undefined), /Value is not a Blue object/);
});

test("type information omits unresolved IIDs and reports them after registration", () =>
{
  class Late {}
  class LateHolder {}
  CjsSchema.be.define(LateHolder, { name: "TypeInfoLateHolder" });
  CjsSchema.be.interface(Late)(LateHolder);
  const value = new LateHolder();
  const before = blue.classes.GetTypeInfo(value)[1];
  const listedBefore = blue.classes.GetClassTypes().find(([ info ]) => info.classname === "TypeInfoLateHolder")[1];

  meta.define(Late, { name: "TypeInfoLateContract" });
  const after = blue.classes.GetTypeInfo(value)[1];
  const listedAfter = blue.classes.GetClassTypes().find(([ info ]) => info.classname === "TypeInfoLateHolder")[1];
  assert.deepEqual(after, { IRoot: 0, TypeInfoLateHolder: 0, TypeInfoLateContract: 0 });
  assert.deepEqual(listedAfter, after);
  assert.deepEqual(before, { IRoot: 0, TypeInfoLateHolder: 0 }, "an unresolved constructor is not an IID named null");
  assert.deepEqual(listedBefore, before);
});

test("type information does not advertise a registered IID from an unregistered name collision", () =>
{
  class Contract {}
  class Spoof { static className = "TypeInfoRegisteredContract"; }
  class SpoofHolder {}
  meta.define(Contract, { name: "TypeInfoRegisteredContract" });
  CjsSchema.be.define(SpoofHolder, { name: "TypeInfoSpoofHolder" });
  CjsSchema.be.interface(Spoof)(SpoofHolder);
  const expected = { IRoot: 0, TypeInfoSpoofHolder: 0 };
  assert.deepEqual(blue.classes.GetTypeInfo(new SpoofHolder())[1], expected);
  assert.deepEqual(blue.classes.GetClassTypes().find(([ info ]) => info.classname === "TypeInfoSpoofHolder")[1], expected);
});

test("type information preserves inherited tables, explicit chains and own-table boundaries", () =>
{
  class Contract {}
  class Parent {}
  class Inherited extends Parent {}
  class Chained extends Parent {}
  class Isolated extends Parent {}
  meta.define(Contract, { name: "TypeInfoChainContract" });
  CjsSchema.be.define(Parent, { name: "TypeInfoChainParent" });
  CjsSchema.be.interface(Contract)(Parent);
  CjsSchema.be.define(Chained, { name: "TypeInfoChained" });
  CjsSchema.be.chainTo(Parent)(Chained);
  CjsSchema.be.define(Isolated, { name: "TypeInfoIsolated" });
  CjsSchema.be.interface()(Isolated);
  assert.deepEqual(blue.classes.GetTypeInfo(new Parent())[1], { IRoot: 0, TypeInfoChainParent: 0, TypeInfoChainContract: 0 });
  assert.deepEqual(blue.classes.GetTypeInfo(new Inherited())[1], { IRoot: 0, TypeInfoChainParent: 0, TypeInfoChainContract: 0 });
  assert.deepEqual(blue.classes.GetTypeInfo(new Chained())[1], {
    IRoot: 0, TypeInfoChained: 0, TypeInfoChainParent: 0, TypeInfoChainContract: 0
  });
  assert.deepEqual(blue.classes.GetTypeInfo(new Isolated())[1], { IRoot: 0, TypeInfoIsolated: 0 });
});

test("GetClassTypes lists every registration and refuses a module filter it cannot apply", () =>
{
  const types = blue.classes.GetClassTypes();
  assert.ok(types.some(([ info ]) => info.classname === "BlueClassesManagerHolder"));
  assert.throws(() => blue.classes.GetClassTypes("trinity"), TypeError);
});

test("GetPersistedClassesReport lists persisted members per class, sorted (BlueClasses.cpp:607-669)", () =>
{
  const report = blue.classes.GetPersistedClassesReport();
  const at = report.indexOf("BlueClassesManagerHolder:\n");
  assert.ok(at >= 0);
  const section = report.slice(at, report.indexOf("\n", report.indexOf("-   items:", at) + 12) + 1);
  assert.match(section, /-   name:\n    -   string\n/);
  assert.match(section, /-   persisted:\n/);
  assert.doesNotMatch(section, /transient/);
  assert.ok(report.indexOf("BlueClassesManagerEffect:\n") < at, "classes are sorted by name");
});

test("counts JavaScript does not keep and the unbuilt wrapper list are refused; pending deletes are a no-op", () =>
{
  const expected = { LiveCount: "notSupported", LockCount: "notSupported", GetWrapperList: "notImplemented", LiveList: "notUsed" };
  for (const name of [ "LiveCount", "LockCount", "GetWrapperList", "LiveList" ])
  {
    assert.throws(() => blue.classes[name](), Error, name);
    assert.equal(MarkerTag("BlueClasses", name), expected[name]);
  }
  assert.equal(blue.classes.ProcessAllPendingDeletes(), undefined);
  assert.equal(CjsSchema.getMethod(blue.classes.constructor, "ProcessAllPendingDeletes").impl.status, "noop");
});
