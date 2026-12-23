import assert from "node:assert/strict";
import test from "node:test";

import { blue, BlueClasses } from "../../npm/dist/blue/index.js";
import { type, meta } from "../../npm/dist/blue/exposure/index.js";
import { BeClasses, getRegisteredConstructor } from "../../npm/dist/blue/exposure/registry.js";
import * as CcpLog from "../../npm/dist/global/logging/ccpLog.js";
import * as classRegistry from "../../npm/dist/blue/exposure/registry.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";

const { getClassRegistrationRevision } = classRegistry;

test("QI requires the requested IID's own registration", () =>
{
  class Contract {}
  class Holder {}
  class Late {}
  meta.define(Contract, { name: "QIRegisteredContract" });
  // A listed class not registered under its own name does not compile as a MAP_INTERFACE line.
  assert.throws(() => meta.define(Holder, { name: "QIRegisteredHolder", interfaces: [ Late ] }), /interfaces\[0\] is not a class registered under its own name\./);
  meta.define(Holder, { name: "QIRegisteredHolder", interfaces: [ Contract ] });
  class InheritedName extends Contract {}
  class Spoof { static className = "QIRegisteredContract"; }
  const value = new Holder(), classes = new BlueClasses(), silent = BlueClasses.BLUEQIOPT.BEQI_SILENT;
  assert.equal(classes.QueryThisInterface(value, Contract, Holder, silent), value);
  assert.equal(classes.QueryThisInterface(value, InheritedName, Holder, silent), null);
  assert.equal(classes.QueryThisInterface(value, Spoof, Holder, silent), null);
  assert.equal(classes.QueryThisInterface(value, Late, Holder, silent), null);
  assert.equal(classes.DynamicCast(value, Contract), null, "mapping an IID does not add a native base");

  // A second class defined under the taken name has a record of its own, but is not the interface the table names.
  class Twin {}
  meta.define(Twin, { name: "QIRegisteredContract" });
  assert.notEqual(ClassInfo.getData(Twin), null, "the twin has a record of its own");
  assert.equal(classes.QueryThisInterface(value, Twin, Holder, silent), null, "a same-named second class is refused");
  assert.equal(classes.QueryThisInterface(value, Contract, Holder, silent), value, "the real interface is accepted");

});

test("DynamicCast answers the first base by extends and a second by the record's inherit", () =>
{
  class First {}
  class Second {}
  class Unrelated {}
  class Thing extends First {}
  meta.define(Thing, { name: "DynamicCastThing", inherit: [ First, Second ] });
  class Sub extends Thing {}
  const classes = new BlueClasses(), thing = new Thing(), sub = new Sub();
  assert.equal(classes.DynamicCast(thing, First), thing);
  assert.equal(classes.DynamicCast(thing, Second), thing, "a second C++ base answers from the record");
  assert.equal(classes.DynamicCast(sub, Second), sub, "a class with no define answers with its nearest ancestor's");
  assert.equal(classes.DynamicCast(thing, Unrelated), null);
  assert.equal(classes.DynamicCast(new Unrelated(), Second), null, "a class with no record is no Blue object");
  assert.equal(classes.DynamicCast(null, First), null);
  assert.equal(classes.DynamicCast(undefined, First), null);
  assert.throws(() => classes.DynamicCast(thing, null), /requires a contract class/);
});

test("QI discovers inherited tables without changing an active traversal and observes later table edits", () =>
{
  class First {}
  class Later {}
  class Parent {}
  class Child extends Parent {}
  class Explicit extends Parent {}
  class Root {}
  meta.define(First, { name: "QIDiscoveryFirst" });
  meta.define(Later, { name: "QIDiscoveryLater" });
  meta.define(Parent, { name: "QIDiscoveryParent", interfaces: [ Later, First ] });
  meta.define(Explicit, { name: "QIDiscoveryExplicit", interfaces: [ Explicit ] });
  meta.define({ name: "QIDiscoveryTraversalRoot" })(Root);
  const classes = new BlueClasses(), value = new Child(), explicit = new Explicit(), silent = BlueClasses.BLUEQIOPT.BEQI_SILENT;
  const revision = ClassInfo._revision;
  assert.equal(blue.traversal.Traverse(new Root(), () => {
    assert.equal(classes.QueryThisInterface(value, First, Child, silent), value);
  }), 1);
  const info = ClassInfo.getData(Parent), interfaces = info.compiled.interfaces;
  assert.equal(ClassInfo._revision, revision);
  assert.equal(ClassInfo.getData(Child), null, "the undeclared subclass answers with its parent's record and gets none of its own");
  assert.equal(classes.QueryThisInterface(value, Child, Child, silent), null, "an inherited name is not its own IID");
  assert.equal(classes.QueryThisInterface(value, First, Child, silent), value);
  assert.equal(info.compiled.interfaces, interfaces, "a warm query reuses the published closure");
  assert.equal(classes.QueryThisInterface(explicit, First, Explicit, silent), null);
  assert.equal(BeClasses.DynamicCast(explicit, Parent), explicit);
  assert.equal(classes.QueryThisInterface(explicit, Parent, Explicit, silent), null, "native bases do not bypass the own table");
  assert.equal(classes.QueryThisInterface(explicit, First, Parent, silent), explicit, "the supplied type controls the query");
  assert.equal(classes.QueryThisInterface(value, Later, Child, silent), value);
  assert.equal(classes.QueryThisInterface(explicit, Later, Explicit, silent), null);
});


class Unschemed
{
  value = 1;
}



test("blue.classes is a BlueClasses registry", () =>
{
  assert.equal(blue.classes.constructor, BlueClasses);
});

test("an unregistered class is not found, and creating it yields null", () =>
{
  assert.equal(blue.classes.FindClsid("NoSuchClass"), null);
  assert.equal(blue.classes.GetClassRegistration("NoSuchClass"), null);
  assert.equal(blue.classes.CreateInstanceFromName("NoSuchClass"), null);
});

test("RegisterClasses registers under the explicit name, not type.name", () =>
{
  blue.classes.RegisterClasses([ { name: "TestUnschemed", type: Unschemed } ]);

  const registration = blue.classes.GetClassRegistration("TestUnschemed");
  assert.equal(registration.type, Unschemed);
  assert.equal(registration.name, "TestUnschemed");
  assert.equal(registration.flags, 0);
  assert.equal(blue.classes.FindClsid("TestUnschemed"), "TestUnschemed");
  assert.equal(blue.classes.GetClassRegistration("Unschemed"), null);

  const instance = blue.classes.CreateInstanceFromName("TestUnschemed");
  assert.ok(instance instanceof Unschemed);

  blue.classes.UnregisterClasses([ { name: "TestUnschemed" } ]);
  assert.equal(blue.classes.GetClassRegistration("TestUnschemed"), null);
});

test("Blue and ClassInfo share registrations in both directions", () =>
{
  class Schemed {}
  meta.define(Schemed, { name: "TestSchemed" });
  assert.equal(blue.classes.GetClassRegistration("TestSchemed").type, Schemed);

  blue.classes.RegisterClasses([ { name: "TestUnschemed2", type: Unschemed } ]);
  assert.equal(getRegisteredConstructor("TestUnschemed2"), Unschemed);
  blue.classes.UnregisterClasses([ { name: "TestUnschemed2" } ]);
});

test("a second registration under a taken name keeps the first (BlueClasses.cpp:272-276)", () =>
{
  class Other {}
  blue.classes.RegisterClasses([ { name: "TestFirst", type: Unschemed } ]);
  blue.classes.RegisterClasses([ { name: "TestFirst", type: Other } ]);
  assert.equal(blue.classes.GetClassRegistration("TestFirst").type, Unschemed);
  blue.classes.UnregisterClasses([ { name: "TestFirst" } ]);
});

test("a custom createFn and flags are kept", () =>
{
  const made = { made: true };
  blue.classes.RegisterClasses([ { name: "TestCustom", type: Unschemed, createFn: () => made, flags: BlueClasses.Flags.DISABLE_PYTHON_CONSTRUCTION } ]);
  assert.equal(blue.classes.CreateInstanceFromName("TestCustom"), made);
  assert.equal(blue.classes.GetClassRegistration("TestCustom").flags, 1);
  blue.classes.UnregisterClasses([ { name: "TestCustom" } ]);
});

test("duplicates through either facade keep the first whole registration and log the duplicate", () =>
{
  const first = new BlueClasses();
  const second = new BlueClasses();
  const messages = [];
  const echo = (channel, severity, userData, message) => { messages.push({ channel: channel.facility, severity, message }); };
  CcpLog.RegisterLogEcho(echo, CcpLog.LogType.LOGTYPE_ERR);
  class Other {}
  const made = {};
  const factory = () => made;
  try
  {
    first.RegisterClasses([ { name: "AtomicFirst", type: Unschemed, createFn: factory, flags: 1 } ]);
    ClassInfo.registerClassInfo({ name: "AtomicFirst", type: Other });
    second.RegisterClasses([ { name: "AtomicFirst", type: Other, createFn: () => null, flags: 16 } ]);
    assert.equal(getRegisteredConstructor("AtomicFirst"), Unschemed);
    assert.deepEqual(second.GetClassRegistration("AtomicFirst"), { name: "AtomicFirst", type: Unschemed, createFn: factory, flags: 1, classInfo: ClassInfo.exposeToBlue(Unschemed) });
    assert.equal(second.CreateInstance("AtomicFirst"), made);

    ClassInfo.registerClassInfo({ name: "SchemaFirst", type: Unschemed });
    second.RegisterClasses([ { name: "SchemaFirst", type: Other, createFn: factory, flags: 1 } ]);
    assert.equal(first.GetClassRegistration("SchemaFirst").type, Unschemed);
    assert.equal(first.GetClassRegistration("SchemaFirst").flags, 0);
    assert.equal(Object.getPrototypeOf(first.CreateInstance("SchemaFirst")), Unschemed.prototype);
    assert.equal(messages.length, 3);
    assert.ok(messages.every(entry => entry.channel === "blue" && entry.severity === CcpLog.LogType.LOGTYPE_ERR && /already registered/.test(entry.message)));
  }
  finally
  {
    CcpLog.UnregisterLogEcho(echo);
    first.UnregisterClasses([ { name: "AtomicFirst" }, { name: "SchemaFirst" } ]);
  }
});

test("explicit deletion and schema re-registration discard former factory extras", () =>
{
  const first = new BlueClasses();
  const second = new BlueClasses();
  const oldValue = {};
  class Replacement { value = 7; }
  first.RegisterClasses([ { name: "ReplaceAfterDelete", type: Unschemed, createFn: () => oldValue, flags: 1 } ]);
  assert.equal(classRegistry.unregisterClass("ReplaceAfterDelete"), true);
  assert.equal(ClassInfo.registerClassInfo({ name: "ReplaceAfterDelete", type: Replacement }), true);
  try
  {
    const registration = second.GetClassRegistration("ReplaceAfterDelete");
    assert.equal(registration.type, Replacement);
    assert.equal(registration.flags, 0);
    const fresh = first.CreateInstance("ReplaceAfterDelete");
    assert.equal(Object.getPrototypeOf(fresh), Replacement.prototype);
    assert.equal(fresh.value, 7);
    assert.notEqual(fresh, oldValue);
  }
  finally
  {
    second.UnregisterClasses([ { name: "ReplaceAfterDelete" } ]);
  }
  assert.equal(classRegistry.unregisterClass("ReplaceAfterDelete"), false);
});

test("a class definition names one Carbon class it stands for with replaces; naming aliases fails", () =>
{
  class Aliased {}
  assert.throws(() => meta.define(Aliased, { name: "OneNameOnly", aliases: [ "SecondName" ] }), /replaces/);
  assert.equal(getRegisteredConstructor("SecondName"), null);
});

test("registration uses explicit names without inspecting Function.name and preserves validation", () =>
{
  class HiddenName {}
  Object.defineProperty(HiddenName, "name", { get() { throw new Error("Function.name was read"); } });
  const registry = new BlueClasses();
  assert.throws(() => registry.RegisterClasses([ { name: "InvalidConstructor", type: {} } ]), /must be a function/);
  assert.equal(getRegisteredConstructor("InvalidConstructor"), null);
  registry.RegisterClasses([ { name: "StableIdentity", type: HiddenName } ]);
  try
  {
    assert.equal(getRegisteredConstructor("StableIdentity"), HiddenName);
    assert.equal(Object.getPrototypeOf(registry.CreateInstanceFromName("StableIdentity")), HiddenName.prototype);
  }
  finally
  {
    registry.UnregisterClasses([ { name: "StableIdentity" } ]);
  }
});


test("QueryThisInterface walks the exposure table and chain, logging a miss unless silent", (t) =>
{
  class IThing {}
  meta.define(IThing, { name: "IThing" });
  class Parent {}
  meta.define(Parent, { name: "QtiParent", interfaces: [ IThing ] });
  class Child extends Parent {}
  meta.define(Child, { name: "QtiChild", interfaces: [ Child ], chainTo: Parent });
  class Unrelated {}
  meta.define(Unrelated, { name: "QtiUnrelated" });

  const errors = [];
  const sink = (_channel, _type, _userData, message) => errors.push(message);
  CcpLog.UnregisterLogEcho(CcpLog.LogToDebugger);
  CcpLog.RegisterLogEcho(sink, CcpLog.LogType.LOGTYPE_ERR);
  t.after(() =>
  {
    CcpLog.UnregisterLogEcho(sink);
    CcpLog.RegisterLogEcho(CcpLog.LogToDebugger);
  });

  const classes = new BlueClasses();
  const child = new Child();
  assert.equal(classes.QueryThisInterface(child, Child, child.constructor), child);
  assert.equal(classes.QueryThisInterface(child, Parent, child.constructor), child);
  assert.equal(classes.QueryThisInterface(child, IThing, child.constructor), child);
  assert.deepEqual(errors, []);

  assert.equal(classes.QueryThisInterface(child, IThing, null), null);
  assert.deepEqual(errors, [], "a missing type does not log, as in Carbon");
  assert.equal(classes.QueryThisInterface(child, Unrelated, child.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT), null);
  assert.deepEqual(errors, []);
  assert.equal(classes.QueryThisInterface(child, Unrelated, child.constructor), null);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /Interface QtiUnrelated not found on class QtiChild/);
});
