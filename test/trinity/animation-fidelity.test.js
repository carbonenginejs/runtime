import { ITr2CurveSetOwner } from "../../npm/dist/trinity/curves/ITr2CurveSetOwner.js";
import { TriCurveSetTime } from "../../npm/dist/trinity/curves/TriCurveSetTime.js";
import { ITr2ControllerAction } from "../../npm/dist/trinity/controllers/action/ITr2ControllerAction.js";
import { DictReader } from "../../npm/dist/blue/formats/graph/DictReader.js";
import test from "node:test";
import assert from "node:assert/strict";
import { blue } from "../../npm/dist/blue/index.js";
import { Tr2GrannyAnimation } from "../../npm/dist/trinity/core/animation/Tr2GrannyAnimation.js";
import { EveSpaceObject2 } from "../../npm/dist/trinity/eve/spaceObject/EveSpaceObject2.js";
import { Tr2ControllerReference, Tr2SyncToAnimation, Tr2TimelineController, Tr2StateMachineTransition, Tr2StateMachineState, Tr2StateMachine, Tr2Controller, Tr2ActionPlayCurveSet, TriCurveSet, TriRigidOrientation, TriTorque } from "../../npm/dist/trinity/index.js";

test("animation finalizer preserves the native remaining-time comparison", () =>
{
  let remaining = 1;
  const finalizer = new Tr2SyncToAnimation();
  const layer = { GetAnimationRemainingTime: () => remaining };
  // The finalizer casts its owner to ITr2GrannyAnimationOwner, which EveSpaceObject2 declares in its bag; its updater
  // answers the test's layer.
  const animation = new Tr2GrannyAnimation();
  animation.GetAnimationLayer = () => layer;
  const owner = new EveSpaceObject2();
  owner.animationUpdater = animation;
  const controller = { GetOwner: () => owner };
  for (const value of [NaN, Infinity, 1])
  {
    remaining = value;
    assert.equal(finalizer.CanTransition(controller), false);
  }
  for (const value of [-Infinity, -1, 0])
  {
    remaining = value;
    assert.equal(finalizer.CanTransition(controller), true);
  }
});

test("timeline links the appended action before appending its entry", () =>
{
  const timeline = new Tr2TimelineController();
  timeline.Link({});
  let observed;
  timeline.AddAction({ Link(controller)
  {
    observed = [controller.actions.length, controller.entries.length];
  } }, 0, 1);
  assert.deepEqual(observed, [1, 0]);
  assert.equal(timeline.entries.length, 1);
});

test("removing an active unowned timeline action does not stop or unlink it", () =>
{
  const timeline = new Tr2TimelineController();
  const calls = [];
  class StubAction extends ITr2ControllerAction
  {
    Start() {}
    Stop() { calls.push("stop"); }
    Unlink() { calls.push("unlink"); }
  }
  timeline.AddAction(new StubAction(), 0, 1);
  timeline.Start();
  assert.equal(timeline.RemoveAction(0), undefined);
  assert.deepEqual(calls, []);
});

test("rigid orientation resets its cursor after replacing sorted keys", () =>
{
  const curve = new TriRigidOrientation();
  const key = time =>
  {
    const value = new TriTorque();
    value.time = time;
    return value;
  };
  curve.states = [key(0), key(1), key(2), key(3)];
  curve.Sort();
  curve.Seek(4);
  curve.states = [key(0), key(1)];
  curve.Sort();
  assert.equal(curve.Seek(0.5), 0);
});

test("rigid orientation participates in curve-set updates", () =>
{
  const key = new TriTorque();
  key.omega0[2] = 1;
  const curve = new TriRigidOrientation();
  curve.states = [key];
  const set = new TriCurveSet();
  set.curves.push(curve);
  set.ApplyTime(1);
  assert.ok(Math.abs(curve.value[2] - Math.sin(1 - Math.exp(-1))) < 1e-6);
});

test("zero-width looping ranges collapse to the range start (WrapTimeIntoRange, trinity eb6f0f15)", () =>
{
  const curve = new TriCurveSet();
  curve.SetTimeRange(2, 2, true);
  curve.PlayFrom(3);
  curve.Update(0);
  assert.equal(curve.scaledTime, 2);
  curve.SetTimeRange(2, 2, false);
  curve.PlayFrom(3);
  curve.Update(0);
  assert.equal(curve.scaledTime, 2);
});

test("looped time ranges wrap negative times in from the end (TriCurveSetTime.h:12-26)", () =>
{
  // Update clamps to rangeMin before wrapping (TriCurveSet.cpp:119-127), so a negative offset reaches the wrap
  // through a binding's shifted time.
  assert.equal(TriCurveSetTime.wrapTimeIntoRange(-1, 0, 4), 3);
  assert.equal(TriCurveSetTime.wrapTimeIntoRange(-9, 0, 4), 3);
  assert.equal(TriCurveSetTime.wrapTimeIntoRange(5, 0, 4), 1);
  const time = new TriCurveSetTime();
  time.time = 1;
  time.rangeMax = 4;
  time.looped = true;
  assert.equal(time.Shifted(2), 3);
  time.looped = false;
  assert.equal(time.Shifted(2), -1);
});

test("transition activation requires linking and name edits refresh the destination", () =>
{
  const transition = new Tr2StateMachineTransition();
  transition.condition = "1";
  assert.equal(transition.CanActivate(), false);
  const source = new Tr2StateMachineState();
  source.name = "source";
  const first = new Tr2StateMachineState();
  first.name = "first";
  const second = new Tr2StateMachineState();
  second.name = "second";
  transition.name = "first";
  source.transitions = [transition];
  const machine = new Tr2StateMachine();
  machine.states = [source, first, second];
  const controller = new Tr2Controller();
  controller.stateMachines = [machine];
  controller.Link({});
  assert.equal(transition.GetDestination(), first);
  new DictReader().ReadIRoot(transition, { name: "second" });
  assert.equal(transition.GetDestination(), second);
  transition.Unlink();
  assert.equal(transition.CanActivate(), false);
});

test("range playback uses one frame clock and truncates negative iterations", t =>
{
  // Blue frame time in 100ns ticks, as Tr2ActionPlayCurveSet.cpp:31,59 read it.
  const start = 133000000000000000;
  let ticks = start;
  t.mock.method(blue.os, "GetCurrentFrameTime", () => ticks);
  const owner = Object.setPrototypeOf({ PlayCurveSet() {}, GetRangeDuration: () => 2 }, ITr2CurveSetOwner.prototype);
  const controller = { GetOwner: () => owner, GetTime: () => 999, RegisterUpdateable() {} };
  const action = new Tr2ActionPlayCurveSet();
  action.syncToRange = true;
  action.rangeName = "range";
  action.Start(controller);
  assert.equal(action.CanTransition(), true);
  ticks = start - 10000000;
  assert.equal(action.CanTransition(), false);
  ticks = start + 20000000;
  assert.equal(action.CanTransition(), true);
  action.Update(300, 500);
  assert.equal(action.CanTransition(), false);
});

test("controller references preserve empty-path assignments and clear owners before unlinking", () =>
{
  const reference = new Tr2ControllerReference();
  let observed;
  const delegate = { Link() {}, Unlink()
  {
    observed = [reference.IsLinked(), reference.GetOwner()];
  } };
  reference.controller = delegate;
  reference.Initialize();
  assert.equal(reference.controller, delegate);
  reference.Link({});
  reference.Unlink();
  assert.deepEqual(observed, [false, null]);
});

test("missing transition destinations stay cached until linking or a name notification", () =>
{
  const transition = new Tr2StateMachineTransition();
  transition.name = "later";
  // Link compiles the condition against the machine's controller (Tr2StateMachineTransition.cpp:44-48).
  const source = new Tr2StateMachineState();
  source.transitions = [transition];
  const machine = new Tr2StateMachine();
  machine.states = [source];
  const controller = new Tr2Controller();
  controller.stateMachines = [machine];
  controller.Link({});
  assert.equal(transition.GetDestination(), null);
  const destination = new Tr2StateMachineState();
  destination.name = "later";
  machine.states.push(destination);
  assert.equal(transition.GetDestination(), null);
  transition.OnModified("name");
  assert.equal(transition.GetDestination(), destination);
});
