import { ICjsGraphRoot } from "../../npm/dist/blue/exposure/graph/ICjsGraphRoot.js";
import { BeClasses } from "../../npm/dist/blue/exposure/registry.js";
import assert from "node:assert/strict";
import test from "node:test";
import { IRoot, BlueClasses, ClassInfo } from "../../npm/dist/blue/index.js";
import { meta, be, type } from "../../npm/dist/blue/exposure/index.js";

import { classRows } from "../support/classRows.js";
const { fieldRow } = classRows(ClassInfo);

/** Carbon-stamped legacy decorators; #schema no longer exports them. */

class RootTestObject extends IRoot
{
  value = 7;
}
meta.decorateField(RootTestObject, "value", type.float32);
meta.define(RootTestObject, {
  name: "IRootTestObject", interfaces: [ RootTestObject ], chainTo: IRoot, members: [
    [ be.ATTR, "value", 19 ]
  ]
});

class RootTestChild extends RootTestObject {}
meta.define(RootTestChild, { name: "IRootTestChild", interfaces: [ RootTestChild ], chainTo: RootTestObject });

const classes = new BlueClasses();

test("IRoot inherits the graph ingress while retaining its native exposure", () =>
{
  assert.equal(Object.getPrototypeOf(IRoot.prototype), ICjsGraphRoot.prototype);
  assert.equal(Object.getPrototypeOf(IRoot), ICjsGraphRoot);
  const value = new RootTestChild();
  assert.equal(value.__cjs, null);
  assert.equal("OnDestruct" in value, false, "the root defines no OnDestruct");
  for (const name of [ "Destruct", "IsDestructed", "IsPendingDestruct", "GetGuid", "GetValues", "SetValues", "Traverse" ])
  {
    assert.equal(Object.hasOwn(IRoot.prototype, name), false, name);
    assert.equal(value[name], ICjsGraphRoot.prototype[name], name);
  }
  const identity = value.GetGuid();
  assert.ok(identity > 0);
  assert.equal(value.GetGuid(), identity);
  assert.equal(value.ClassType().classId, "IRootTestChild");
  assert.equal(value.QueryInterface(IRoot), value);
  assert.equal(RootTestChild.from({ value: 11 }).constructor, RootTestChild);
});

test("IRoot exposes root identity and shared concrete class metadata", () =>
{
  // Carbon declares IRoot as an interface with no exposure block (BlueTypes.h:481): every exposed class names it.
  assert.equal(ClassInfo.getData(IRoot).interface, true);
  for (const Type of [RootTestObject, RootTestChild])
  {
    const value = new Type();
    const info = ClassInfo.exposeToBlue(Type);
    assert.equal(value.ClassType(), info);
    assert.equal(new Type().ClassType(), info);
    assert.notEqual(info, Type);
    assert.equal(value.GetRootObject(), value);
    assert.equal(BeClasses.DynamicCast(value, IRoot), value);
    assert.equal(value.QueryInterface(IRoot), value);
    assert.equal(classes.QueryThisInterface(value, IRoot, value.constructor), value);
    assert.equal(value.QueryInterface(Type), value);
  }
  assert.notEqual(new RootTestObject().ClassType(), new RootTestChild().ClassType());
  assert.equal(new RootTestObject().ClassType().classId, "IRootTestObject");
});

test("instance and service queries honor explicit exposure instead of method inheritance", () =>
{
  class Hidden {}
  class Child extends RootTestObject {}
  meta.define(Child, { name: "IRootExplicitChild", interfaces: [ IRoot ] });
  const value = new Child();
  assert.equal(value.QueryInterface(Child), value);
  assert.equal(value.QueryInterface(IRoot), value);
  assert.equal(value.QueryInterface(RootTestObject, 1), null);
  assert.equal(classes.QueryThisInterface(value, RootTestObject, value.constructor, 1), null);
  assert.equal(value.QueryInterface(Hidden, 1), null);
  assert.equal(classes.QueryThisInterface(value, Hidden, value.constructor, 1), null);
  // Existing classes have not yet migrated to extends IRoot.
  class Legacy {}
  meta.define(Legacy, { name: "IRootLegacySelf", interfaces: [ Legacy ] });
  const legacy = new Legacy();
  assert.equal(classes.QueryThisInterface(legacy, Legacy, legacy.constructor), legacy);
  assert.equal(classes.QueryThisInterface(legacy, IRoot, legacy.constructor, 1), legacy,
    "EXPOSURE_BEGIN_IMP adds IRoot even when the JS class has no IRoot method inheritance");
});

test("IRoot lock operations are deferred no-ops and introspection stays refused without serialized state", () =>
{
  // Carbon's IRoot declares Lock, Unlock, GetFlags, GetRefCount and FinalDelete (BlueTypes.h:483-510); garbage
  // collection does not reproduce native counts. Lock/Unlock remain no-ops until lifetime policy is implemented.
  // They live on ICjsGraphRoot, which owns destruction, so every graphable class has them, as a BlueList needs.
  assert.equal(IRoot.prototype.Lock, ICjsGraphRoot.prototype.Lock);
  assert.equal(IRoot.prototype.Unlock, ICjsGraphRoot.prototype.Unlock);
  const value = new RootTestObject();
  const before = value.GetValues();
  const state = value.__cjs;
  for (const name of ["Lock", "Unlock"])
  {
    for (let repeat = 0; repeat < 3; repeat++) assert.equal(value[name](), undefined, name);
    assert.equal(value.__cjs, state, "no lifetime bookkeeping is created by a deferred operation");
    assert.equal(value.IsDestructed(), false);
  }
  for (const name of ["GetRefCount", "GetFlags", "_FinalDelete"])
  {
    assert.equal(typeof value[name], "function", name);
    assert.throws(() => value[name](), /garbage collection/, name);
  }
  // Serialized state is what the writer writes, not the object's own keys: an IRoot also holds the graph's
  // runtime state field, which is no member and is never written.
  assert.deepEqual(Object.keys(value.GetValues()), ["_type", "value"]);
  // And no stray own field: apart from the graph's, the object holds its member and nothing else.
  assert.deepEqual(Object.keys(value).filter(key => key !== "__cjs"), ["value"]);
  assert.deepEqual(value.GetValues(), before);
  value.SetValues({ value: 12 });
  assert.equal(value.value, 12);
  assert.equal(fieldRow(RootTestObject, "value").name, "value");
});
