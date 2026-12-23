import * as CcpLog from "../../npm/dist/global/logging/ccpLog.js";
import test from "node:test";
import assert from "node:assert/strict";
import { Tr2Controller } from "../../npm/dist/trinity/controllers/Tr2Controller.js";
import { Tr2TimelineController } from "../../npm/dist/trinity/controllers/timeline/Tr2TimelineController.js";
import { Tr2ActionSetExternalControllerVariable } from "../../npm/dist/trinity/controllers/action/Tr2ActionSetExternalControllerVariable.js";
import { EveChildContainer } from "../../npm/dist/trinity/eve/child/EveChildContainer.js";
import { TriCurveSet } from "../../npm/dist/trinity/curves/TriCurveSet.js";
import { BlueScriptCallback } from "../../npm/dist/blue/index.js";
import { TrinityTelemetryCategory } from "../../npm/dist/global/statistics/trinityTelemetryCategory.js";

// Trinity's telemetry category registers, and logs that once, on its first use, which a zone in TriCurveSet.Update can
// be. Registered here, before any test's log sink, so each sink sees only the reports under test.
TrinityTelemetryCategory();

for (const Constructor of [Tr2Controller, Tr2TimelineController])
{
  test(`${Constructor.name} reports failed callbacks and continues matching dispatch`, t =>
  {
    const controller = new Constructor();
    const reports = [], calls = [];
    const sink = (...args) => reports.push(args);
    CcpLog.UnregisterLogEcho(CcpLog.LogToDebugger);
    CcpLog.RegisterLogEcho(sink);
    t.after(() =>
    {
      CcpLog.UnregisterLogEcho(sink);
      CcpLog.RegisterLogEcho(CcpLog.LogToDebugger);
    });
    controller.RegisterCallback("", () =>
    {
      calls.push("first");
      throw null;
    });
    controller.RegisterCallback("", () => calls.push("second"));
    controller.RegisterCallback("other", () => calls.push("wrong"));
    assert.equal(controller.Callback(""), false);
    controller.isPlaying = true;
    assert.equal(controller.Callback(""), true);
    assert.deepEqual(calls, ["first", "second"]);
    assert.equal(reports.length, 1);
    assert.match(reports[0][3], /Controller callback failed.*\(null\)$/);
    controller.isPlaying = false;
    assert.equal(controller.Callback(""), false);
    assert.equal(calls.length, 2);
  });
}

test("callback count is computed and read-only", () =>
{
  const controller = new Tr2Controller();
  assert.equal(controller.callbackCount, 0);
  controller.RegisterCallback("", () =>
  {
  });
  controller.RegisterCallback("", () =>
  {
  });
  assert.equal(controller.callbackCount, 2);
  assert.equal(controller.GetCallbackCount(), 2);
  assert.throws(() =>
  {
    controller.callbackCount = 100;
  }, TypeError);
  controller.ClearCallbacks();
  assert.equal(controller.callbackCount, 0);
});

for (const wrapped of [false, true])
{
  test(`curve-set stop cleans up a throwing ${wrapped ? "BlueScriptCallback" : "function"} and completes playback`, t =>
  {
    const reports = [];
    const sink = (...args) => reports.push(args);
    CcpLog.UnregisterLogEcho(CcpLog.LogToDebugger);
    CcpLog.RegisterLogEcho(sink);
    t.after(() =>
    {
      CcpLog.UnregisterLogEcho(sink);
      CcpLog.RegisterLogEcho(CcpLog.LogToDebugger);
    });
    let calls = 0;
    const callback = () =>
    {
      calls++;
      throw false;
    };
    const argument = wrapped ? new BlueScriptCallback(callback) : callback;
    const value = new TriCurveSet();
    value.PlayFrom(0);
    value.StopAfterWithCallback(1, argument);
    value.Update(30);
    value.Update(32);
    value.Update(33);
    assert.equal(calls, 1);
    assert.equal(value.IsPlaying(), false);
    // The slot is a BlueScriptCallback copy (TriCurveSet.cpp:249): destroying
    // it leaves the caller's own callback valid.
    assert.equal(value._callback.IsValid(), false);
    if (wrapped) assert.equal(argument.IsValid(), true);
    assert.equal(value._stopOnNextFrame, false);
    assert.equal(reports.length, 1);
    assert.equal(reports[0][3], "Curve-set stop callback failed false");
  });
}

test("curve stop releases a replacement callback installed during invocation", () =>
{
  const value = new TriCurveSet();
  let invoked = 0;
  const replacement = () =>
  {
    invoked++;
  };
  value.PlayFrom(0);
  value.StopAfterWithCallback(1, () =>
  {
    value.StopAfterWithCallback(10, replacement);
  });
  value.Update(30);
  value.Update(32);
  // TriCurveSet.cpp:146-147 destroys the CURRENT slot after the call, which
  // is the replacement.
  assert.equal(invoked, 0);
  assert.equal(value._callback.IsValid(), false);
  assert.equal(value.IsPlaying(), false);
});

test("curve-set callback slot is always a BlueScriptCallback, so Destroy is always valid", () =>
{
  const value = new TriCurveSet();
  assert.equal(value._callback.IsValid(), false);
  value.DestroyStopCallback();
  // PlayFrom destroys unconditionally (TriCurveSet.cpp:228), valid or not.
  value.PlayFrom(0);
  value.StopAfterWithCallback(1, null);
  assert.equal(value._callback.IsValid(), false);
  value.StopAfterWithCallback(1, () => {});
  assert.equal(value._callback.IsValid(), true);
  value.PlayFrom(0);
  assert.equal(value._callback.IsValid(), false);
  // A value that is not a callback is refused where it enters, not later in Update.
  assert.throws(() => value.StopAfterWithCallback(1, { CallVoid() {} }), TypeError);
});

test("external variable action starts before sampling and forwards empty variable names", () =>
{
  const events = [];
  let source = 1;
  const destination = Object.assign(new EveChildContainer(), {
    StartControllers()
    {
      events.push("start");
      source = 7;
    },
    SetControllerVariable(name, value)
    {
      events.push([name, value]);
    }
  });
  const controller = {
    GetOwner()
    {
      return Object.assign(new EveChildContainer(), { GetBindingRoots: out => Object.assign(out, { Child: destination }) });
    },
    GetFloatVariableByName()
    {
      events.push("read");
      return source;
    }
  };
  const action = new Tr2ActionSetExternalControllerVariable();
  action.destinationOwner = "child";
  action.startControllers = true;
  action.sourceVariable = "input";
  action.value = 5;
  action.Link(controller);
  action.Start();
  assert.deepEqual(events, ["start", "read", ["", 7]]);
  action.startControllers = false;
  for (source of [undefined, 0, Infinity, NaN])
  {
    events.length = 0;
    action.Start();
    assert.deepEqual(events, ["read", ["", source ?? 5]]);
  }
});

test("an ended destination reads as none, and Start links the destination owner again, as Carbon's cleared weak ref", () =>
{
  const events = [];
  const make = name => Object.assign(new EveChildContainer(), {
    ended: false,
    IsDestructed() { return this.ended; },
    StartControllers() {},
    SetControllerVariable(variable, value) { events.push([ name, variable, value ]); }
  });
  const first = make("first"), second = make("second");
  let current = first;
  const controller = {
    GetOwner: () => Object.assign(new EveChildContainer(), { GetBindingRoots: out => Object.assign(out, { Child: current }) }),
    GetFloatVariableByName: () => undefined
  };
  const action = new Tr2ActionSetExternalControllerVariable();
  action.destinationOwner = "child";
  action.variable = "docked";
  action.value = 2;
  action.Link(controller);
  action.Start();

  first.ended = true;
  current = second;
  assert.equal(action.IsDestinationValid(), false);
  action.Start();
  assert.deepEqual(events, [ [ "first", "docked", 2 ], [ "second", "docked", 2 ] ]);
});
