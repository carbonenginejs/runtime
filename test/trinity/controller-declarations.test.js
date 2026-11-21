import { CjsGraph } from "../../npm/dist/global/graph/CjsGraph.js";
import assert from "node:assert/strict";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import test from "node:test";
import { BlueList } from "../../npm/dist/blue/exposure/BlueList.js";
import { IInitialize } from "../../npm/dist/blue/exposure/IInitialize.js";
import { IListNotify } from "../../npm/dist/blue/exposure/IListNotify.js";
import { INotify } from "../../npm/dist/blue/exposure/INotify.js";
import { mappedInterfaces } from "../../npm/dist/blue/compose/interface.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../npm/dist/blue/schema/types/index.js";
import { EDITFLAGS } from "../../npm/dist/global/consts/blue.js";
import { classRows } from "../support/classRows.js";
import { Tr2Controller } from "../../npm/dist/trinity/controllers/Tr2Controller.js";
import { ITr2ActionController } from "../../npm/dist/trinity/controllers/ITr2Controller/ITr2ActionController.js";
import { ITr2Controller } from "../../npm/dist/trinity/controllers/ITr2Controller/ITr2Controller.js";
import { EveThrottleable } from "../../npm/dist/trinity/eve/EveThrottleable.js";
const { memberRows, propertyRows } = classRows(ClassInfo, carbonTypeOfEntry);

test("controller callbackCount is a live READ uint64 property before construction", () =>
{
    const property = propertyRows(Tr2Controller).find(entry => entry.name === "callbackCount");
  assert.ok(property);
  assert.equal(property.key, "callbackCount");
  assert.equal(property.role, "property");
  assert.equal(carbonTypeOfEntry(property).kind, "uint64");
  assert.equal(((property.flags & EDITFLAGS.READ) !== 0), true);
  assert.equal(((property.flags & EDITFLAGS.WRITE) !== 0), false);
  assert.equal(((property.flags & EDITFLAGS.PERSIST) !== 0), false);
  assert.equal(((property.flags & EDITFLAGS.NOTIFY) !== 0), false);
  assert.equal(memberRows(Tr2Controller).some(entry => entry.name === "callbackCount"), false);
});

test("controller callbackCount remains computed, getter-only and numeric", () =>
{
  const controller = new Tr2Controller();
  const descriptor = Object.getOwnPropertyDescriptor(Tr2Controller.prototype, "callbackCount");
  assert.equal(typeof descriptor.get, "function");
  assert.equal(descriptor.set, undefined);
  assert.equal(Object.hasOwn(controller, "callbackCount"), false);
  assert.equal(controller.callbackCount, 0);
  controller.RegisterCallback("first", () => {});
  controller.RegisterCallback("second", () => {});
  assert.equal(controller.callbackCount, 2);
  assert.equal(controller.GetCallbackCount(), 2);
  assert.equal(typeof controller.callbackCount, "number");
  assert.throws(() => { controller.callbackCount = 19; }, TypeError);
  controller.ClearCallbacks();
  assert.equal(controller.callbackCount, 0);
});

test("controller composes the native observer without replacing its own handler", () =>
{
  const controller = new Tr2Controller();
  assert.equal(CjsGraph.cast(controller, IListNotify), controller);
  assert.equal(CjsGraph.cast(controller, ITr2ActionController), controller);
  assert.equal(CjsGraph.cast(controller, EveThrottleable), controller);
  assert.equal(Object.hasOwn(Tr2Controller.prototype, "OnListModified"), true);
  assert.notEqual(controller.OnListModified, IListNotify.prototype.OnListModified);

  // This separate empty list checks observer admission, not controller list migration.
  const list = new BlueList(ITr2Controller);
  list.SetNotify(controller);
  const info = {};
  list.GetInfo(info);
  assert.equal(info.notify, controller);
  list.SetNotify(null);
});

test("controller exposes its exact supported own table without invented lifecycle interfaces", () =>
{
  const expected = new Set([IRoot, Tr2Controller, ITr2Controller, ITr2ActionController, IListNotify]);
  for (const Interface of mappedInterfaces(EveThrottleable)) expected.add(Interface);
  assert.deepEqual([...mappedInterfaces(Tr2Controller)], [...expected]);
  assert.equal(mappedInterfaces(Tr2Controller).has(IInitialize), false);
  assert.equal(mappedInterfaces(Tr2Controller).has(INotify), false);
});

test("controller exposure follows its explicit EveThrottleable parent table", () =>
{
  // EXPOSURE_CHAINTO( EveThrottleable ) (Tr2Controller_Blue.cpp:65): QueryInterface reads the controller's own table,
  // then its parent's (blueexposure/BlueClasses.cpp:388-400). The parent's table is the one its bag declares.
  const record = ClassInfo.exposeToBlue(Tr2Controller);
  assert.equal(record.parentClassInfo, ClassInfo.exposeToBlue(EveThrottleable));
  const parentTable = [...mappedInterfaces(EveThrottleable)];
  assert.ok(parentTable.includes(EveThrottleable));
  const controller = new Tr2Controller();
  for (const Interface of parentTable)
  {
    assert.equal(mappedInterfaces(Tr2Controller).has(Interface), true, Interface.name);
    assert.equal(CjsGraph.cast(controller, Interface), controller, Interface.name);
  }
});

test("controller declarations retain independent owned typed lists", () =>
{
  const first = new Tr2Controller(), second = new Tr2Controller();
  for (const name of ["stateMachines", "variables", "eventHandlers"])
  {
    assert.equal(Object.getPrototypeOf(first[name]), BlueList.prototype);
    const info = {};
    first[name].GetInfo(info);
    assert.equal(info.notify, first);
    assert.notEqual(first[name], second[name]);
    const member = memberRows(Tr2Controller).find(entry => entry.name === name);
    assert.equal(carbonTypeOfEntry(member).kind, "list");
    assert.equal(((member.flags & EDITFLAGS.READ) !== 0), true);
    assert.equal(((member.flags & EDITFLAGS.PERSIST) !== 0), true);
  }
});
