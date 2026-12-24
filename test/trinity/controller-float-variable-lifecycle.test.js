import assert from "node:assert/strict";
import test from "node:test";
import { IInitialize } from "../../npm/dist/blue/exposure/interfaces/IInitialize.js";
import { INotify } from "../../npm/dist/blue/exposure/interfaces/INotify.js";
import { exposedInterfaces } from "../support/exposedInterfaces.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { VarEntry } from "../../npm/dist/blue/exposure/VarEntry.js";
import { classRows } from "../support/classRows.js";
import { getRegisteredClassName } from "../../npm/dist/blue/exposure/className.js";
import { Tr2Controller } from "../../npm/dist/trinity/controllers/Tr2Controller.js";
import { Tr2ControllerFloatVariable } from "../../npm/dist/trinity/controllers/expression/Tr2ControllerFloatVariable.js";
import { Tr2TimelineController } from "../../npm/dist/trinity/controllers/timeline/Tr2TimelineController.js";
const { fieldRow } = classRows(ClassInfo);

test("controller float variable declares its native lifecycle interfaces", () =>
{
  const interfaces = exposedInterfaces(Tr2ControllerFloatVariable);
  assert.ok(interfaces.has(IInitialize));
  assert.ok(interfaces.has(INotify));
  assert.equal(VarEntry.typeNameOf(fieldRow(Tr2ControllerFloatVariable, "value")), "float32");
});

test("controller float variable lifecycle does not call values helpers or emit events", () =>
{
  const variable = new Tr2ControllerFloatVariable();
  variable.SetValues = () => { throw new Error("unexpected values transport"); };
  variable.UpdateValues = () => { throw new Error("unexpected values settle"); };
  assert.equal("OnEvent" in variable, false);
  variable.EmitEvent = () => { throw new Error("unexpected model event"); };
  const calls = [];
  // The uint64 dirty mask is a { lo, hi } holder of 32-bit halves.
  const dirty = { lo: 0, hi: 0 };
  variable.SetDestinationBuffer(value => calls.push(value));
  variable.SetDirtyMask(dirty, 8, 0);
  calls.length = 0;

  // Native Initialize only assigns m_value (Tr2ControllerFloatVariable.cpp:17-20).
  variable.defaultValue = 7;
  assert.equal(variable.Initialize(), true);
  assert.equal(variable.GetValue(), 7);
  assert.deepEqual(calls, []);
  assert.deepEqual(dirty, { lo: 0, hi: 0 });

  assert.equal(variable.SetValue(7), undefined);
  assert.deepEqual(calls, [7]);
  assert.deepEqual(dirty, { lo: 8, hi: 0 });
  dirty.lo = 0;
  assert.equal(variable.SetValue(7), undefined);
  assert.deepEqual(calls, [7, 7], "equal native writes still publish");
  assert.deepEqual(dirty, { lo: 8, hi: 0 });

  dirty.lo = 0;
  variable.value = 3;
  assert.equal(variable.OnModified("value"), true);
  assert.deepEqual(calls, [7, 7, 3]);
  assert.deepEqual(dirty, { lo: 8, hi: 0 });
});

for (const Constructor of [Tr2Controller, Tr2TimelineController])
{
  test(`${getRegisteredClassName(Constructor)} links an initialized variable into its expression buffer`, () =>
  {
    const variable = new Tr2ControllerFloatVariable();
    variable.name = "speed";
    variable.defaultValue = 7;
    variable.value = 2;
    assert.equal(variable.Initialize(), true);

    const controller = new Constructor();
    controller.variables.push(variable);
    controller.Link({});
    assert.equal(controller.GetVariableBuffer()[0], 7);
    assert.equal(variable.SetValue(9), undefined);
    assert.equal(controller.GetVariableBuffer()[0], 9);

    variable.defaultValue = 4;
    assert.equal(variable.Initialize(), true);
    assert.equal(variable.GetValue(), 4);
    assert.equal(controller.GetVariableBuffer()[0], 9,
      "initialization after Link does not republish the expression buffer");
    controller.Unlink();
  });
}
