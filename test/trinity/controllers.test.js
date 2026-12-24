import { ITr2CurveSetOwner } from "../../npm/dist/trinity/curves/ITr2CurveSetOwner.js";
import test from "node:test";
import { Tr2CameraFollowCurveKey } from "../../npm/dist/trinity/curves/key/Tr2CameraFollowCurveKey.js";
import { EveTransform } from "../../npm/dist/trinity/eve/spaceObject/EveTransform.js";
import { CjsControllerExpressionProgram, ExecuteMainThreadActions, EveChildUpdateParams, ITr2ControllerAction, ITr2GenericEmitterUpdateArguments, ITr2StateMachineStateFinalizer, Tr2ActionAnimateCurveSet, Tr2ActionAnimateValue, Tr2ActionBindRTPC, Tr2ActionCallback, Tr2ActionChildEffect, Tr2ActionOverlay, Tr2ActionPlayCurveSet, Tr2ActionPlayMeshAnimation, Tr2ActionPlaySound, Tr2ActionResetClipSphereCenter, Tr2ActionSetAttenuationScaling, Tr2ActionSetAudioEmitterPrefix, Tr2ActionSetAudioSwitch, Tr2ActionSetExternalControllerVariable, Tr2ActionSetShaderOption, Tr2ActionSetValue, Tr2ActionSpawnParticles, Tr2BindingPoint, Tr2Controller, Tr2ControllerEventHandler, Tr2ControllerExpression, Tr2ControllerFloatVariable, Tr2ControllerReference, Tr2StateMachine, Tr2StateMachineState, Tr2StateMachineTransition, Tr2SyncToAnimation, Tr2TimelineController, PlayAction, ResetBehavior, StopAction, Type } from "../../npm/dist/trinity/index.js";
import { BLUELISTEVENT } from "../../npm/dist/blue/exposure/consts/index.js";
import { meta } from "../../npm/dist/blue/exposure/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { VarEntry } from "../../npm/dist/blue/exposure/VarEntry.js";
import { classRows } from "../support/classRows.js";
import { EDITFLAGS } from "../../npm/dist/blue/exposure/consts/index.js";
import { getRegisteredClassName } from "../../npm/dist/blue/exposure/className.js";
import { getRegisteredConstructor } from "../../npm/dist/blue/exposure/registry.js";
import { blue, BlueResManQueue, DictReader, IBlueCallbackMan, INotify } from "../../npm/dist/blue/index.js";
import { EveSpaceObject2 } from "../../npm/dist/trinity/eve/spaceObject/EveSpaceObject2.js";
import { EveChildContainer } from "../../npm/dist/trinity/eve/child/EveChildContainer.js";
import { EveMultiEffect } from "../../npm/dist/trinity/eve/effect/multiEffect/EveMultiEffect.js";
import { EveMultiEffectParameter } from "../../npm/dist/trinity/eve/effect/multiEffect/EveMultiEffectParameter.js";
import { MarkerTag } from "../support/markerTags.js";
const { fieldRow, memberRows, methodRow, rowsOf } = classRows(ClassInfo);

/** Carbon-stamped legacy decorators; #schema no longer exports them. */


function assert(condition, message = "assertion failed")
{
  if (!condition)
  {
    throw new Error(message);
  }
}
function assertEquals(actual, expected, message)
{
  if (actual !== expected)
  {
    throw new Error(message || `expected ${String(expected)}, got ${String(actual)}`);
  }
}
function assertAlmostEquals(actual, expected, epsilon = 1e-6)
{
  if (Math.abs(actual - expected) > epsilon)
  {
    throw new Error(`expected ${expected}, got ${actual}`);
  }
}
function assertThrows(fn, messageIncludes)
{
  try
  {
    fn();
  }
  catch (error)
  {
    if (error instanceof Error && error.message.includes(messageIncludes))
    {
      return;
    }
    throw error;
  }
  throw new Error("expected function to throw");
}
test("controller methods expose source-backed Carbon metadata", () =>
{
  new Tr2Controller();
  new Tr2ControllerEventHandler();
  new Tr2ControllerFloatVariable();
  new Tr2StateMachine();
  new Tr2StateMachineState();
  new Tr2StateMachineTransition();
  new Tr2ActionSetExternalControllerVariable();
  new Tr2BindingPoint();
  new Tr2ControllerExpression();
  const sourceBackedMethods = [[Tr2Controller, "OnListModified", "adapted"], [Tr2Controller, "Link", "adapted"], [Tr2Controller, "Unlink", "implemented"], [Tr2Controller, "ReLink", "implemented"], [Tr2Controller, "IsLinked", "implemented"], [Tr2Controller, "Start", "adapted"], [Tr2Controller, "Stop", "implemented"], [Tr2Controller, "Update", "adapted"], [Tr2Controller, "SetVariable", "implemented"], [Tr2Controller, "HandleEvent", "implemented"], [Tr2Controller, "GetOwner", "implemented"], [Tr2Controller, "GetVariableByName", "implemented"], [Tr2Controller, "GetFloatVariableByName", "adapted"], [Tr2Controller, "GetExpressionTermInfo", "adapted"], [Tr2Controller, "GetVariables", "implemented"], [Tr2Controller, "GetVariableView", "adapted"], [Tr2Controller, "GetVariableBuffer", "adapted"], [Tr2Controller, "EnsureTempArenaSize", "adapted"], [Tr2Controller, "GetTempArena", "adapted"], [Tr2Controller, "GetBindingPathRoots", "adapted"], [Tr2Controller, "RegisterUpdateable", "implemented"], [Tr2Controller, "UnRegisterUpdateable", "implemented"], [Tr2Controller, "Callback", "adapted"], [Tr2Controller, "RegisterCallback", "adapted"], [Tr2Controller, "ClearCallbacks", "implemented"], [Tr2ControllerEventHandler, "OnListModified", "implemented"], [Tr2ControllerEventHandler, "Link", "implemented"], [Tr2ControllerEventHandler, "Unlink", "implemented"], [Tr2ControllerEventHandler, "GetName", "implemented"], [Tr2ControllerEventHandler, "Execute", "implemented"], [Tr2ControllerFloatVariable, "Initialize", "implemented"], [Tr2ControllerFloatVariable, "_OnNotifyMember", "adapted"], [Tr2ControllerFloatVariable, "GetName", "implemented"], [Tr2ControllerFloatVariable, "GetValue", "implemented"], [Tr2ControllerFloatVariable, "SetValue", "implemented"], [Tr2ControllerFloatVariable, "SetDestinationBuffer", "adapted"], [Tr2ControllerFloatVariable, "SetDirtyMask", "adapted"], [Tr2StateMachine, "OnListModified", "adapted"], [Tr2StateMachine, "_OnNotifyMember", "adapted"], [Tr2StateMachine, "OnSimClockRebase", "implemented"], [Tr2StateMachine, "Link", "implemented"], [Tr2StateMachine, "Unlink", "implemented"], [Tr2StateMachine, "Start", "adapted"], [Tr2StateMachine, "Stop", "implemented"], [Tr2StateMachine, "Update", "adapted"], [Tr2StateMachine, "GetController", "implemented"], [Tr2StateMachine, "GetStateByName", "implemented"], [Tr2StateMachine, "GetMachineRunTime", "implemented"], [Tr2StateMachine, "GetStateRunTime", "implemented"], [Tr2StateMachineState, "_OnNotifyMember", "adapted"], [Tr2StateMachineState, "OnListModified", "adapted"], [Tr2StateMachineState, "Link", "adapted"], [Tr2StateMachineState, "Unlink", "adapted"], [Tr2StateMachineState, "Start", "adapted"], [Tr2StateMachineState, "Stop", "adapted"], [Tr2StateMachineState, "Update", "adapted"], [Tr2StateMachineState, "RebaseSimTime", "implemented"], [Tr2StateMachineState, "GetStateMachine", "implemented"], [Tr2StateMachineState, "GetName", "implemented"], [Tr2StateMachineState, "UpdateVariableMask", "adapted"], [Tr2StateMachineTransition, "_OnNotifyMember", "adapted"], [Tr2StateMachineTransition, "Link", "adapted"], [Tr2StateMachineTransition, "Unlink", "implemented"], [Tr2StateMachineTransition, "CanActivate", "adapted"], [Tr2StateMachineTransition, "GetVariableMask", "adapted"], [Tr2StateMachineTransition, "GetDestination", "implemented"], [Tr2StateMachineTransition, "GetSource", "adapted"], [Tr2StateMachineTransition, "GetState", "adapted"], [Tr2StateMachineTransition, "IsConditionValid", "implemented"], [Tr2StateMachineTransition, "IsExpressionValid", "implemented"], [Tr2StateMachineTransition, "EvaluateExpression", "adapted"], [Tr2StateMachineTransition, "GetExpressionTermInfo", "adapted"]];
  for (const [ctor, methodName, status] of sourceBackedMethods)
  {
    assertCarbonMethod(ctor, methodName, status);
  }
  // Carbon-private ports carry Carbon's name after `_` and no Blue exposure.
  for (const [ctor, methodName, status] of [[Tr2StateMachine, "_FollowTransitions", "adapted"], [Tr2StateMachineState, "_GetNextState", "adapted"], [Tr2StateMachineTransition, "_UpdateDestination", "adapted"]])
  {
    assertEquals(MarkerTag(getRegisteredClassName(ctor), methodName), status, `${ctor.name}.${methodName} should be marked ${status}`);
  }
  for (const name of ["GetTime", "GetVariableValue", "SetVariableValue", "GetExpressionContext"])
  {
    const method = methodRow(Tr2Controller, name);
  }
  for (const name of ["GetCurrentState", "GetState", "GetStateTime"])
  {
    const method = methodRow(Tr2StateMachine, name);
  }
  const stateConvenience = methodRow(Tr2StateMachineState, "CanTransition");
  assertEquals(VarEntry.typeNameOf(fieldRow(Tr2ActionSetExternalControllerVariable, "destination")), "rootWeak");
  assertEquals(fieldRow(Tr2ControllerExpression, "OWNER_BUFFER_INDEX"), null);
  assertEquals(Tr2ControllerExpression.OWNER_BUFFER_INDEX, 1);
  assertEquals(Tr2ControllerExpression.STATE_MACHINE_BUFFER_INDEX, 2);
  assertEquals(Tr2ControllerExpression.EXTRA_BUFFER_INDEX, 3);
});
test("promoted controller families expose source-backed Carbon metadata", () =>
{
  const constructors = [Tr2ActionAnimateCurveSet, Tr2ActionAnimateValue, Tr2ActionBindRTPC, Tr2ActionCallback, Tr2ActionChildEffect, Tr2ActionOverlay, Tr2ActionPlayCurveSet, Tr2ActionPlayMeshAnimation, Tr2ActionPlaySound, Tr2ActionResetClipSphereCenter, Tr2ActionSetAttenuationScaling, Tr2ActionSetAudioEmitterPrefix, Tr2ActionSetAudioSwitch, Tr2ActionSetExternalControllerVariable, Tr2ActionSetShaderOption, Tr2ActionSetValue, Tr2ActionSpawnParticles, Tr2BindingPoint, Tr2ControllerExpression, Tr2ControllerReference, Tr2SyncToAnimation, Tr2TimelineController];
  for (const ctor of constructors)
  {
    new ctor();
  }
  assertEquals(getRegisteredConstructor("Tr2Controller"), Tr2Controller);
  const sourceBackedMethods = [[Tr2ActionAnimateCurveSet, "Link", "adapted"], [Tr2ActionAnimateCurveSet, "Unlink", "adapted"], [Tr2ActionAnimateCurveSet, "Start", "adapted"], [Tr2ActionAnimateCurveSet, "Stop", "adapted"], [Tr2ActionAnimateCurveSet, "RebaseSimTime", "implemented"], [Tr2ActionAnimateCurveSet, "Update", "adapted"], [Tr2ActionAnimateCurveSet, "_OnNotifyMember", "adapted"], [Tr2ActionAnimateCurveSet, "IsExpressionValid", "adapted"], [Tr2ActionAnimateCurveSet, "GetExpressionTermInfo", "adapted"], [Tr2ActionAnimateCurveSet, "EvaluateExpression", "adapted"], [Tr2ActionAnimateValue, "Link", "adapted"], [Tr2ActionAnimateValue, "Unlink", "adapted"], [Tr2ActionAnimateValue, "Start", "adapted"], [Tr2ActionAnimateValue, "Stop", "adapted"], [Tr2ActionAnimateValue, "RebaseSimTime", "implemented"], [Tr2ActionAnimateValue, "Update", "adapted"], [Tr2ActionAnimateValue, "_OnNotifyMember", "adapted"], [Tr2ActionAnimateValue, "IsBindingValid", "implemented"], [Tr2ActionAnimateValue, "IsExpressionValid", "adapted"], [Tr2ActionAnimateValue, "GetCurveValue", "adapted"], [Tr2ActionAnimateValue, "GetDestination", "implemented"], [Tr2ActionAnimateValue, "GetExpressionTermInfo", "adapted"], [Tr2ActionAnimateValue, "EvaluateExpression", "adapted"], [Tr2ActionBindRTPC, "Link", "adapted"], [Tr2ActionBindRTPC, "Unlink", "adapted"], [Tr2ActionBindRTPC, "Start", "adapted"], [Tr2ActionBindRTPC, "StartWithController", "adapted"], [Tr2ActionBindRTPC, "Stop", "adapted"], [Tr2ActionBindRTPC, "StopWithController", "adapted"], [Tr2ActionBindRTPC, "Update", "adapted"], [Tr2ActionBindRTPC, "_OnNotifyMember", "adapted"], [Tr2ActionBindRTPC, "IsExpressionValid", "adapted"], [Tr2ActionBindRTPC, "GetCurveValue", "implemented"], [Tr2ActionBindRTPC, "GetExpressionTermInfo", "adapted"], [Tr2ActionBindRTPC, "EvaluateExpression", "adapted"], [Tr2ActionCallback, "Start", "implemented"], [Tr2ActionChildEffect, "Link", "implemented"], [Tr2ActionChildEffect, "Start", "adapted"], [Tr2ActionChildEffect, "Stop", "adapted"], [Tr2ActionOverlay, "Start", "adapted"], [Tr2ActionOverlay, "Stop", "adapted"], [Tr2ActionPlayCurveSet, "Start", "implemented"], [Tr2ActionPlayCurveSet, "Stop", "implemented"], [Tr2ActionPlayCurveSet, "RebaseSimTime", "implemented"], [Tr2ActionPlayCurveSet, "CanTransition", "implemented"], [Tr2ActionPlayCurveSet, "Update", "implemented"], [Tr2ActionPlayMeshAnimation, "Link", "adapted"], [Tr2ActionPlayMeshAnimation, "Unlink", "implemented"], [Tr2ActionPlayMeshAnimation, "Start", "adapted"], [Tr2ActionPlayMeshAnimation, "Stop", "adapted"], [Tr2ActionPlayMeshAnimation, "_OnNotifyMember", "adapted"], [Tr2ActionPlayMeshAnimation, "IsBindingValid", "adapted"], [Tr2ActionPlayMeshAnimation, "GetDestination", "adapted"], [Tr2ActionPlaySound, "Start", "implemented"], [Tr2ActionPlaySound, "StartWithController", "adapted"], [Tr2ActionResetClipSphereCenter, "Start", "implemented"], [Tr2ActionSetAttenuationScaling, "Link", "implemented"], [Tr2ActionSetAttenuationScaling, "Unlink", "implemented"], [Tr2ActionSetAttenuationScaling, "Start", "implemented"], [Tr2ActionSetAttenuationScaling, "StartWithController", "adapted"], [Tr2ActionSetAttenuationScaling, "GetScalingFactor", "adapted"], [Tr2ActionSetAudioEmitterPrefix, "Start", "implemented"], [Tr2ActionSetAudioEmitterPrefix, "StartWithController", "adapted"], [Tr2ActionSetAudioSwitch, "Start", "implemented"], [Tr2ActionSetAudioSwitch, "StartWithController", "adapted"], [Tr2ActionSetExternalControllerVariable, "Link", "implemented"], [Tr2ActionSetExternalControllerVariable, "Unlink", "implemented"], [Tr2ActionSetExternalControllerVariable, "Start", "implemented"], [Tr2ActionSetExternalControllerVariable, "_OnNotifyMember", "adapted"], [Tr2ActionSetExternalControllerVariable, "IsDestinationValid", "adapted"], [Tr2ActionSetShaderOption, "Start", "implemented"], [Tr2ActionSetValue, "Link", "adapted"], [Tr2ActionSetValue, "Unlink", "adapted"], [Tr2ActionSetValue, "Start", "adapted"], [Tr2ActionSetValue, "_OnNotifyMember", "adapted"], [Tr2ActionSetValue, "IsBindingValid", "implemented"], [Tr2ActionSetValue, "IsExpressionValid", "implemented"], [Tr2ActionSetValue, "GetDestination", "implemented"], [Tr2ActionSetValue, "GetExpressionTermInfo", "adapted"], [Tr2ActionSetValue, "EvaluateExpression", "adapted"], [Tr2ActionSpawnParticles, "Start", "adapted"], [Tr2BindingPoint, "Link", "implemented"], [Tr2BindingPoint, "Unlink", "implemented"], [Tr2BindingPoint, "IsValid", "implemented"], [Tr2BindingPoint, "SetValue", "adapted"], [Tr2BindingPoint, "GetValue", "adapted"], [Tr2BindingPoint, "GetBoundObject", "implemented"], [Tr2BindingPoint, "SetDestination", "implemented"], [Tr2ControllerExpression, "SetExpr", "adapted"], [Tr2ControllerExpression, "Eval", "adapted"], [Tr2ControllerExpression, "Clear", "adapted"], [Tr2ControllerExpression, "IsExpressionValid", "implemented"], [Tr2ControllerExpression, "GetVariableMask", "adapted"], [Tr2ControllerExpression, "GetExpressionTermInfo", "adapted"], [Tr2ControllerReference, "Initialize", "adapted"], [Tr2ControllerReference, "_OnNotifyMember", "adapted"], [Tr2ControllerReference, "Link", "adapted"], [Tr2ControllerReference, "Unlink", "adapted"], [Tr2ControllerReference, "IsLinked", "implemented"], [Tr2ControllerReference, "Start", "adapted"], [Tr2ControllerReference, "Stop", "adapted"], [Tr2ControllerReference, "Update", "implemented"], [Tr2ControllerReference, "SetVariable", "adapted"], [Tr2ControllerReference, "HandleEvent", "implemented"], [Tr2ControllerReference, "GetOwner", "implemented"], [Tr2SyncToAnimation, "CanTransition", "adapted"], [Tr2TimelineController, "Link", "adapted"], [Tr2TimelineController, "Unlink", "implemented"], [Tr2TimelineController, "IsLinked", "implemented"], [Tr2TimelineController, "Start", "adapted"], [Tr2TimelineController, "Stop", "adapted"], [Tr2TimelineController, "Update", "adapted"], [Tr2TimelineController, "SetVariable", "implemented"], [Tr2TimelineController, "HandleEvent", "implemented"], [Tr2TimelineController, "GetOwner", "implemented"], [Tr2TimelineController, "Callback", "adapted"], [Tr2TimelineController, "RegisterUpdateable", "implemented"], [Tr2TimelineController, "UnRegisterUpdateable", "implemented"], [Tr2TimelineController, "GetBindingPathRoots", "adapted"], [Tr2TimelineController, "GetFloatVariableByName", "implemented"], [Tr2TimelineController, "GetExpressionTermInfo", "implemented"], [Tr2TimelineController, "GetVariableView", "implemented"], [Tr2TimelineController, "GetVariableBuffer", "implemented"], [Tr2TimelineController, "EnsureTempArenaSize", "implemented"], [Tr2TimelineController, "GetTempArena", "implemented"], [Tr2TimelineController, "OnSimClockRebase", "adapted"], [Tr2TimelineController, "GetActionCount", "implemented"], [Tr2TimelineController, "GetAction", "adapted"], [Tr2TimelineController, "GetActionStartTime", "adapted"], [Tr2TimelineController, "GetActionEndTime", "adapted"], [Tr2TimelineController, "GetActionTrackID", "adapted"], [Tr2TimelineController, "SetActionStartTime", "adapted"], [Tr2TimelineController, "SetActionEndTime", "adapted"], [Tr2TimelineController, "SetActionTrackID", "adapted"], [Tr2TimelineController, "AddAction", "adapted"], [Tr2TimelineController, "RemoveAction", "adapted"], [Tr2TimelineController, "IsActionEnabled", "implemented"], [Tr2TimelineController, "IsTrackEnabled", "implemented"], [Tr2TimelineController, "EnableTrack", "adapted"], [Tr2TimelineController, "RegisterCallback", "implemented"], [Tr2TimelineController, "ClearCallbacks", "implemented"], [Tr2TimelineController, "GetTime", "implemented"], [Tr2TimelineController, "SetTime", "adapted"], [Tr2TimelineController, "Pause", "implemented"], [Tr2TimelineController, "Resume", "implemented"], [Tr2TimelineController, "ReLink", "implemented"]];
  for (const [ctor, methodName, status] of sourceBackedMethods)
  {
    assertCarbonMethod(ctor, methodName, status);
  }
  assertCarbonMethod(Tr2ActionOverlay, "LoadOverlay", "adapted");
  assertCarbonMethod(Tr2ActionSetExternalControllerVariable, "IsVariableValid", "adapted");
  const jsOnlyMethods = [[Tr2ActionAnimateCurveSet, "CompileExpression"], [Tr2ActionAnimateValue, "CompileExpression"], [Tr2ActionBindRTPC, "CompileExpression"], [Tr2ActionPlayMeshAnimation, "ResolveDestination"], [Tr2ActionPlayMeshAnimation, "IsDestinationValid"], [Tr2ActionSetExternalControllerVariable, "LinkToDestinationOwner"], [Tr2ActionSetValue, "CompileExpression"]];
  for (const [ctor, methodName] of jsOnlyMethods)
  {
  }
});
function assertCarbonMethod(ctor, methodName, status)
{
  // An unexposed Carbon class declares its origin with the @carbon JSDoc tag, which the decorator-target lint checks.
  assertEquals(Boolean(ClassInfo.exposeToBlue(ctor).blue || getRegisteredClassName(ctor)), true, `${ctor.name} must be registered`);
  assertEquals(MarkerTag(getRegisteredClassName(ctor), methodName), status, `${ctor.name}.${methodName} should be marked ${status}`);
}
test("expression min and max fold as Carbon's std::min and std::max, non-finite arguments included", () =>
{
  const evaluate = source => CjsControllerExpressionProgram.Compile(source).Evaluate(CjsControllerExpressionProgram.createContext());
  assertEquals(evaluate("min(3, 1, 2)"), 1);
  assertEquals(evaluate("max(3, 1, 2)"), 3);
  assertEquals(evaluate("max(-1, 10 ^ 400)"), Infinity, "an infinite argument compares as itself");
  assertEquals(evaluate("min(1, (0 - 10) ^ 401)"), -Infinity);
  assertEquals(evaluate("min(3, (-1) ^ 0.5)"), 3, "a later NaN never replaces the result");
  assertEquals(Number.isNaN(evaluate("min((-1) ^ 0.5, 3)")), true, "a first NaN stays");
  assertEquals(Object.is(evaluate("min(0, -0)"), 0), true, "of equal values the earlier stays");
  assertEquals(Object.is(evaluate("max(-0, 0)"), -0), true);
});

test("expression unary minus negates a non-finite operand as itself, as Carbon's FLOAT_NEG does", () =>
{
  const evaluate = source => CjsControllerExpressionProgram.Compile(source).Evaluate(CjsControllerExpressionProgram.createContext());
  assertEquals(evaluate("-(10 ^ 400)"), -Infinity);
  assertEquals(evaluate("-((0 - 10) ^ 401)"), Infinity);
  assertEquals(Number.isNaN(evaluate("-((-1) ^ 0.5)")), true);
  assertEquals(evaluate("min(1, -(10 ^ 400))"), -Infinity);
  assertEquals(evaluate("-(2 + 3)"), -5, "a finite operand negates as before");
});

test("expression operators keep a non-finite operand, as Carbon's float ops do", () =>
{
  const evaluate = source => CjsControllerExpressionProgram.Compile(source).Evaluate(CjsControllerExpressionProgram.createContext());
  const inf = "(10 ^ 400)", nan = "((-1) ^ 0.5)";
  // [ source, expected, the value ToNumber's 0 used to give ]
  const table = [
    [ `+${inf}`, Infinity, 0 ],
    [ `${inf} + 1`, Infinity, 1 ],
    [ `1 - ${inf}`, -Infinity, 1 ],
    [ `${inf} * 2`, Infinity, 0 ],
    [ `${inf} * 0`, NaN, 0 ],
    [ `${inf} / 2`, Infinity, 0 ],
    [ `${inf} % 2`, NaN, 0 ],
    [ `5 % ${inf}`, 5, 0 ],
    [ `${inf} ^ 2`, Infinity, 0 ],
    [ `1 ^ ${nan}`, 1, 1 ],
    [ `(0 - 1) ^ ${inf}`, 1, 1 ],
    [ `${nan} + 1`, NaN, 1 ],
    [ `${inf} > 1`, 1, 0 ],
    [ `${inf} < 1`, 0, 1 ],
    [ `1 <= ${inf}`, 1, 0 ],
    [ `${inf} >= ${inf}`, 1, 1 ],
    [ `${nan} < 1`, 0, 1 ],
    [ `${nan} >= 1`, 0, 0 ]
  ];
  for (let i = 0; i < table.length; i++)
  {
    const [ source, expected ] = table[i];
    assertEquals(Object.is(evaluate(source), expected), true, `${source} gives ${expected}`);
  }
  assertEquals(evaluate("6 / 0"), 0, "a zero divisor still gives 0");
  assertEquals(evaluate("2 + 3 * 4 - 1 > 12"), 1, "finite operands are unchanged");
});

test("Tr2ControllerFloatVariable writes destinations and dirty masks", () =>
{
  const variable = new Tr2ControllerFloatVariable();
  variable.name = "throttle";
  variable.defaultValue = 4.5;
  assertEquals(variable.variableType, Type.FLOAT);
  assert(variable.Initialize());
  assertEquals(variable.GetName(), "throttle");
  assertAlmostEquals(variable.GetValue(), 4.5);
  const destination = new Float32Array(3);
  variable.SetDestinationBuffer(destination, 1);
  assertAlmostEquals(destination[1], 4.5);
  // The uint64 dirty mask is held as its low and high 32-bit halves.
  const dirty = {
    lo: 0,
    hi: 0
  };
  variable.SetDirtyMask(dirty, 0x10, 0);
  assertEquals(variable.SetValue(7.25), undefined);
  dirty.lo = 0;
  assertEquals(variable.SetValue(7.25), undefined);
  assertAlmostEquals(destination[1], 7.25);
  assertEquals(dirty.lo, 0x10);
  assertEquals(dirty.hi, 0);
  dirty.lo = 0;
  variable.defaultValue = 6.5;
  assert(variable.Initialize());
  assertAlmostEquals(variable.GetValue(), 6.5);
  assertAlmostEquals(destination[1], 7.25, "Initialize does not publish to the bound destination");
  assertEquals(dirty.lo, 0);
  variable.value = 2.5;
  assert(variable.OnModified("value"));
  assertAlmostEquals(destination[1], 2.5);
  assertEquals(dirty.lo, 0x10);
  // A high bit lands in the high half, unsigned, and existing bits stay set.
  const highDirty = {
    lo: 1,
    hi: 0
  };
  variable.SetDirtyMask(highDirty, 0, 0x80000000);
  assert(variable.OnModified("value"));
  assertEquals(highDirty.lo, 1);
  assertEquals(highDirty.hi, 0x80000000);
  assertEquals(VarEntry.typeNameOf(fieldRow(Tr2ControllerFloatVariable, "variableType")), "int32");
  assertEquals(VarEntry.typeNameOf(fieldRow(Tr2ControllerFloatVariable, "value")), "float32");
});

/**
 * A destination whose members are Carbon rows, which Carbon's FindEntry finds (Tr2BindingPoint.cpp:9-29):
 * Tr2CameraFollowCurveKey's time (FLOAT), enabled (BOOL), offset (a float array of 3) and interpolation (an int32).
 * It is an INotify; its own OnModified records each member name.
 */
function BindingTestTarget()
{
  const target = new Tr2CameraFollowCurveKey();
  target.time = 1;
  target.enabled = false;
  target.offset.set([ 1, 2, 3 ]);
  target.modified = [];
  target.OnModified = function(name)
  {
    this.modified.push(name);
    return true;
  };
  return target;
}

/** A path node whose members are Carbon rows: EveTransform's name, mesh (an IROOT), children (a list) and a float. */
function PathTestNode(name)
{
  const node = new EveTransform();
  node.name = name;
  return node;
}

test("Tr2BindingPoint writes Carbon's admitted members and notifies through INotify", () =>
{
  const target = new BindingTestTarget();
  // SetDestination is protected in Carbon and runs only inside Link (cpp:281-293).
  const bind = (object, attribute) =>
  {
    const binding = new Tr2BindingPoint();
    binding.object = object;
    binding.attribute = attribute;
    binding.Link([]);
    return binding;
  };

  // Tr2BindingPoint.cpp:310-360: a float write, then OnModified on the INotify.
  const scalar = bind(target, "time");
  assert(scalar.IsValid());
  scalar.SetValue(0.1);
  assertEquals(target.time, Math.fround(0.1));
  assertEquals(target.modified.join(","), "time");

  const flag = bind(target, "enabled");
  assert(flag.IsValid());
  flag.SetValue(2);
  assertEquals(target.enabled, true);

  // A swizzle writes one component; no swizzle writes every component.
  const swizzle = bind(target, "offset.y");
  assert(swizzle.IsValid());
  swizzle.SetValue(8);
  assertEquals(Array.from(target.offset).join(","), "1,8,3");
  const vector = bind(target, "offset");
  assert(vector.IsValid());
  vector.SetValue(5);
  assertEquals(Array.from(target.offset).join(","), "5,5,5");
  assertEquals(vector.GetValue(), 5);

  // cpp:403-470: only FLOAT, DOUBLE, BOOL and float arrays, a swizzle only inside an array.
  for (const attribute of [ "interpolation", "time.x", "offset.w", "offset.q", "missing" ])
  {
    assert(!bind(target, attribute).IsValid());
  }
  const refused = bind({ value: 1 }, "value");
  assert(!refused.IsValid());
  assertEquals(refused.GetValue(), null);

  const alwaysTarget = new Tr2ControllerFloatVariable();
  alwaysTarget.value = 3;
  const alwaysCalls = [], alwaysDirty = { lo: 0, hi: 0 };
  alwaysTarget.SetDestinationBuffer(value => alwaysCalls.push(value));
  alwaysTarget.SetDirtyMask(alwaysDirty, 4, 0);
  alwaysCalls.length = 0;
  let alwaysNotified = 0;
  const originalOnModified = alwaysTarget.OnModified;
  alwaysTarget.OnModified = function(name) { alwaysNotified++; return originalOnModified.call(this, name); };
  const alwaysBinding = bind(alwaysTarget, "value");
  assert(alwaysBinding.IsValid());
  alwaysBinding.SetValue(3);
  assertEquals(alwaysNotified, 1);
  assertEquals(alwaysCalls.length, 1);
  assertEquals(alwaysCalls[0], 3);
  assertEquals(alwaysDirty.lo, 4);
  assertEquals(alwaysDirty.hi, 0);
});
test("Tr2BindingPoint resolves Carbon root, property, index, and name paths", () =>
{
  const first = PathTestNode("first");
  const target = PathTestNode("target");
  target.sortValueMultiplier = 2;
  const root = PathTestNode("root");
  root.mesh = target;
  root.children.Append(first);
  root.children.Append(target);
  const roots = [["Root", root]];

  // Tr2BindingPoint.cpp:213-267.
  assertEquals(Tr2BindingPoint.ResolvePath("Root", roots), root);
  assertEquals(Tr2BindingPoint.ResolvePath("Root.mesh", roots), target);
  assertEquals(Tr2BindingPoint.ResolvePath("Root.children[1]", roots), target);
  assertEquals(Tr2BindingPoint.ResolvePath("Root.children[-1]", roots), target);
  assertEquals(Tr2BindingPoint.ResolvePath('Root.children["target"]', roots), target);
  // std::atoi reads "[]" as index 0.
  assertEquals(Tr2BindingPoint.ResolvePath("Root.children[]", roots), first);
  // A name index applies only to a list; Root is not one.
  assertEquals(Tr2BindingPoint.ResolvePath('Root["target"]', roots), null);
  // A path step passes only through object members.
  assertEquals(Tr2BindingPoint.ResolvePath("Root.sortValueMultiplier", roots), null);
  assertEquals(Tr2BindingPoint.ResolvePath("Root.children[4]", roots), null);
  assertEquals(Tr2BindingPoint.ResolvePath("Root.children[target]", roots), null);
  assertEquals(Tr2BindingPoint.ResolvePath("Missing", roots), null);

  const binding = new Tr2BindingPoint();
  binding.path = 'Root.children["target"]';
  binding.attribute = "sortValueMultiplier";
  binding.Link(roots);
  assert(binding.IsValid());
  assertEquals(binding.GetBoundObject(), target);
  assertEquals(binding.GetValue(), 2);

  // An empty path binds the authored object.
  const direct = new Tr2BindingPoint();
  direct.object = first;
  direct.attribute = "sortValueMultiplier";
  direct.Link([]);
  assert(direct.IsValid());
  assertEquals(direct.GetBoundObject(), first);
});
test("registered controller actions update with sim time", t =>
{
  const frameTime = 133000000000000000;
  t.mock.method(blue.os, "GetCurrentFrameTime", () => frameTime);
  const updateables = [];
  const appliedTimes = [];
  const controller = {
    GetOwner()
    {
      return null;
    },
    GetTime()
    {
      return 10;
    },
    RegisterUpdateable(value)
    {
      updateables.push(value);
    }
  };
  const action = new Tr2ActionAnimateCurveSet();
  action.curveSet = {
    ApplyTime(time)
    {
      appliedTimes.push(time);
    }
  };
  action.value = "StateTime()";
  action.Link(controller);
  action.Start(controller);
  const registered = updateables[0];
  assert(registered);
  // Update receives Blue ticks; StateTime is TimeAsFloat(simTime - start).
  registered.Update(20, frameTime + 40000000);
  assertEquals(appliedTimes.at(-1), 4);
});
test("controller expression actions expose Carbon local term info", () =>
{
  const controller = {
    GetOwner()
    {
      return {};
    },
    GetBindingPathRoots()
    {
      return [];
    },
    GetExpressionTermInfo(out)
    {
      out.push({
        group: "Variables",
        name: "speed",
        kind: "variable"
      });
    }
  };
  const curveSet = new Tr2ActionAnimateCurveSet();
  curveSet.Link(controller);
  const curveSetTerms = new Set(curveSet.GetExpressionTermInfo().map(term => term.name));
  assert(curveSetTerms.has("StateTime"));
  assert(curveSetTerms.has("Random"));
  assert(curveSetTerms.has("ServerYear"));
  assert(curveSetTerms.has("speed"));
  assert(!curveSetTerms.has("Curve"));
  assert(curveSet.GetExpressionTermInfo().some(term => term.group === "GraphicSettings" && term.name === "ShaderQuality"));
  const animateValue = new Tr2ActionAnimateValue();
  animateValue.Link(controller);
  const animateTerms = new Set(animateValue.GetExpressionTermInfo().map(term => term.name));
  assert(animateTerms.has("StateTime"));
  assert(animateTerms.has("ServerTimeGreaterThan"));
  assert(animateTerms.has("Curve"));
  const bind = new Tr2ActionBindRTPC();
  bind.Link(controller);
  const bindTerms = new Set(bind.GetExpressionTermInfo().map(term => term.name));
  assert(bindTerms.has("StateTime"));
  assert(bindTerms.has("Curve"));
  const setValue = new Tr2ActionSetValue();
  setValue.Link(controller);
  const setTerms = new Set(setValue.GetExpressionTermInfo().map(term => term.name));
  assert(setTerms.has("StateTime"));
  assert(!setTerms.has("Curve"));
  // Tr2ControllerExpression.cpp:597-627: every call pushes all 25 terms, with Carbon's argument names.
  const expressionTerms = new Tr2ControllerExpression().GetExpressionTermInfo([]);
  assertEquals(new Tr2ControllerExpression().GetExpressionTermInfo(expressionTerms).length, 50);
  assertEquals(expressionTerms.find(term => term.name === "Random").parameters, "min, max");
  assertEquals(expressionTerms.find(term => term.name === "AnimationTime").kind, "stringFunction");
});
test("Tr2ControllerEventHandler links and executes controller actions", () =>
{
  const events = [];
  const controller = {};
  const first = makeAction("first", events, controller);
  const second = makeAction("second", events, controller);
  const handler = new Tr2ControllerEventHandler();
  handler.name = "activate";
  for (const action of [first, second])
  {
    meta.define({ name: action.constructor.className, interfaces: [ ITr2ControllerAction ] })(action.constructor);
    handler.actions.Append(action);
  }
  assertEquals(handler.GetName(), "activate");
  handler.Link(controller);
  assertEquals(events.join(","), "first:link,second:link");
  handler.Execute(controller);
  assertEquals(events.join(","), "first:link,second:link,first:start,second:start,first:stop,second:stop");
  const inserted = makeAction("inserted", events, controller);
  meta.define({ name: inserted.constructor.className, interfaces: [ ITr2ControllerAction ] })(inserted.constructor);
  handler.actions.Append(inserted);
  assertEquals(events.at(-1), "inserted:link");
  handler.actions.Remove(2);
  assertEquals(events.at(-1), "inserted:unlink");
  const unrelated = makeAction("unrelated", events, controller);
  handler.OnListModified(BLUELISTEVENT.BELIST_INSERTED, 0, 0, unrelated, []);
  assertEquals(events.at(-1), "inserted:unlink");
  assertEquals(VarEntry.typeNameOf(fieldRow(Tr2ControllerEventHandler, "actions")), "list");
});
test("Tr2Controller links variables, events, callbacks, and updateables", () =>
{
  const events = [];
  const dirtyMasks = [];
  const controller = new Tr2Controller();
  controller.updateThrottle = false;
  const variable = new Tr2ControllerFloatVariable();
  variable.name = "speed";
  variable.defaultValue = 2;
  assert(variable.Initialize());
  const action = makeAction("ignite", events, controller);
  const handler = new Tr2ControllerEventHandler();
  handler.name = "ignite";
  meta.define({ name: action.constructor.className, interfaces: [ ITr2ControllerAction ] })(action.constructor);
  handler.actions.Append(action);
  const stateMachine = {
    Link(value)
    {
      assertEquals(value, controller);
      events.push("machine:link");
    },
    Start()
    {
      events.push("machine:start");
    },
    Update(dirtyLo, dirtyHi)
    {
      dirtyMasks.push([ dirtyLo, dirtyHi ]);
      events.push("machine:update");
    },
    Stop()
    {
      events.push("machine:stop");
    },
    Unlink()
    {
      events.push("machine:unlink");
    }
  };
  controller.variables = [variable];
  controller.eventHandlers = [handler];
  controller.stateMachines = [stateMachine];
  const owner = {
    name: "owner"
  };
  controller.Link(owner);
  assert(controller.IsLinked());
  assertEquals(controller.GetOwner(), owner);
  assertEquals(events.join(","), "machine:link,ignite:link");
  assertEquals(controller.GetVariableBuffer()[0], 2);
  assertEquals(controller.GetVariableView()[0].name, "speed");
  assertEquals(controller.GetBindingPathRoots()[0][1], owner);
  controller.SetVariable("speed", 5);
  assertEquals(variable.GetValue(), 5);
  assertEquals(controller.GetVariableBuffer()[0], 5);
  assertEquals(controller.GetFloatVariableByName("speed"), 5);
  let updateRealTime = 0;
  const updateSimTimes = [];
  controller.RegisterUpdateable({
    Update(realTime, simTime)
    {
      updateRealTime = realTime;
      updateSimTimes.push(simTime);
      events.push("updateable:update");
    }
  });
  let callbackCount = 0;
  controller.RegisterCallback("done", () =>
  {
    callbackCount++;
    events.push("callback:done");
  });
  ExecuteMainThreadActions();
  controller.Start();
  controller.Update(1);
  assertEquals(dirtyMasks[0].join(","), "4294967295,4294967295");
  // Carbon queues updateable Updates (Tr2Controller.cpp:263-267); they run at the drain.
  assertEquals(updateSimTimes.length, 0);
  ExecuteMainThreadActions();
  assert(updateRealTime > 0);
  assert(updateSimTimes[0] > 0);
  assertEquals(updateSimTimes[0], blue.os.GetCurrentFrameTime());
  controller.SetVariable("speed", 8);
  controller.Update(1);
  ExecuteMainThreadActions();
  assertEquals(dirtyMasks[1].join(","), "1,0");
  assert(updateSimTimes[1] >= updateSimTimes[0]);
  controller.HandleEvent("ignite");
  assertEquals(events.at(-2), "ignite:start");
  assertEquals(events.at(-1), "ignite:stop");
  controller.Callback("done");
  assertEquals(callbackCount, 1);
  controller.Stop();
  assert(!controller.isPlaying);
  controller.Unlink();
  assert(!controller.IsLinked());
  assertEquals(VarEntry.typeNameOf(fieldRow(Tr2Controller, "stateMachines")), "list");
  assertEquals(VarEntry.typeNameOf(fieldRow(Tr2Controller, "isPlaying")), "boolean");
  assertEquals(((fieldRow(Tr2Controller, "updateThrottle")?.editFlags & EDITFLAGS.PERSIST) !== 0), true);
  const defaults = new Tr2Controller();
  assertEquals(defaults.currentUpdateFrequency, 10);
  assertEquals(defaults.updateThrottle, true);
  assertEquals(defaults.maxUpdateFrequency, 20);
  assertEquals(defaults.minUpdateFrequency, 2);
  assertEquals(controller.currentUpdateFrequency, 10);
});
test("Tr2Controller applies Carbon EveThrottleable update gating", () =>
{
  let updateCount = 0;
  const controller = new Tr2Controller();
  const stateMachine = new (class extends Tr2StateMachine
  {
    Start()
    {}
    Update()
    {
      updateCount++;
    }
    Stop()
    {
    }
  })();
  controller.stateMachines = [stateMachine];
  controller.Link({});
  controller.Start();
  controller.Update(1);
  controller.Update(1);
  assertEquals(updateCount, 1);
  assertEquals(controller.currentUpdateFrequency, 20);
  controller.updateThrottle = false;
  controller.Update(1);
  assertEquals(updateCount, 2);
});
test("CjsControllerExpressionProgram evaluates a safe parser subset without eval", () =>
{
  const program = CjsControllerExpressionProgram.Compile("speed > 5 ? max(speed, rint(2.5)) + 1 ^ 2 ^ 3 : 0");
  assert(program.IsValid());
  assertEquals(program.GetVariableNames().join(","), "speed");
  const functions = new Set(program.GetFunctionNames());
  assert(functions.has("max"));
  assert(functions.has("rint"));
  assertEquals(program.Evaluate({
    variables: {
      speed: 6
    }
  }), 7);
  assertEquals(program.Evaluate({
    variables: {
      speed: 4
    }
  }), 0);
  assertEquals(CjsControllerExpressionProgram.Compile("1 ^ 2 * 3").Evaluate(), 3);
  assertEquals(CjsControllerExpressionProgram.Compile("1 ^ 2 ^ 3").Evaluate(), 1);
  const unsafe = CjsControllerExpressionProgram.Compile("eval(1)");
  assert(!unsafe.IsValid());
});
test("controller expression program exposes Carbon controller DateTime functions", async t =>
{
  // The server time is the controllerServerTime setting while overriding, in UTC
  // parts (Tr2ControllerExpression.cpp:241-292); Saturday 2026-07-04 12:34:56 UTC.
  const { Tr2ControllerExpression } = await import("../../npm/dist/trinity/controllers/expression/Tr2ControllerExpression.js");
  const { CcpTime } = await import("../../npm/dist/blue/index.js");
  const saved = [ Tr2ControllerExpression.controllerFunctionOverrideEnabled, Tr2ControllerExpression.controllerServerTime ];
  t.after(() => { [ Tr2ControllerExpression.controllerFunctionOverrideEnabled, Tr2ControllerExpression.controllerServerTime ] = saved; });
  Tr2ControllerExpression.controllerFunctionOverrideEnabled = true;
  Tr2ControllerExpression.controllerServerTime = CcpTime.timeFromDouble((Date.UTC(2026, 6, 4, 12, 34, 56) - CcpTime.BLUE_EPOCH_UNIX_MS) / 1000);
  const context = {};
  assertEquals(CjsControllerExpressionProgram.Compile("ServerYear()").Evaluate(context), 2026);
  assertEquals(CjsControllerExpressionProgram.Compile("ServerMonth()").Evaluate(context), 7);
  assertEquals(CjsControllerExpressionProgram.Compile("ServerDayOfWeek()").Evaluate(context), 6);
  assertEquals(CjsControllerExpressionProgram.Compile("IsWeekend()").Evaluate(context), 1);
  assertEquals(CjsControllerExpressionProgram.Compile("ServerTimeGreaterThan(2026, 7, 4, 12, 34, 55)").Evaluate(context), 1);
  assertEquals(CjsControllerExpressionProgram.Compile("ServerTimeLessThanOrEqual(2026, 7, 4, 12, 34, 56)").Evaluate(context), 1);
  assertEquals(CjsControllerExpressionProgram.Compile("ServerTimeEqual(2026, 7, 4, 12, 34, 56)").Evaluate(context), 1);
});
test("controller expression dirty masks respect Carbon function purity", () =>
{
  const controller = {
    GetOwner()
    {
      return {};
    },
    GetVariableView()
    {
      return [{
        name: "speed",
        index: 0
      }];
    }
  };
  // The uint64 mask is a { lo, hi } record of 32-bit halves.
  const maskOf = value => `${value.lo},${value.hi}`;
  const expression = new Tr2ControllerExpression();
  assertEquals(expression.SetExpr("sin(speed)", controller), "");
  assertEquals(maskOf(expression.GetVariableMask()), "1,0");
  assertEquals(expression.SetExpr("speed + StateTime()", controller), "");
  assertEquals(maskOf(expression.GetVariableMask()), "0,0");
  assertEquals(expression.SetExpr("speed + ServerSecond()", controller), "");
  assertEquals(maskOf(expression.GetVariableMask()), "0,0");
  let sourceMaskUpdates = 0;
  const transition = new Tr2StateMachineTransition();
  const machine = new Tr2StateMachine();
  machine.Link(controller);
  const source = {
    GetStateMachine()
    {
      return machine;
    },
    UpdateVariableMask()
    {
      sourceMaskUpdates++;
    }
  };
  transition.Link(source);
  // m_evaluator compiles the condition in Link and OnModified only (Tr2StateMachineTransition.cpp:17-49).
  transition.condition = "sin(speed) > 0";
  assertEquals(maskOf(transition.GetVariableMask()), "0,0");
  transition.OnModified("condition");
  assertEquals(maskOf(transition.GetVariableMask()), "1,0");
  transition.condition = "speed + StateTime() > 0";
  transition.OnModified("condition");
  assertEquals(maskOf(transition.GetVariableMask()), "0,0");
  assertEquals(sourceMaskUpdates, 2);
});
test("Tr2StateMachineTransition evaluates live expression state", () =>
{
  const events = [];
  const controller = new Tr2Controller();
  controller.updateThrottle = false;
  const speed = new Tr2ControllerFloatVariable();
  speed.name = "speed";
  speed.value = 0;
  const idle = new Tr2StateMachineState();
  idle.name = "idle";
  idle.actions = [makeAction("idle", events, controller)];
  const active = new Tr2StateMachineState();
  active.name = "active";
  active.actions = [makeAction("active", events, controller)];
  const transition = new Tr2StateMachineTransition();
  transition.name = "active";
  transition.condition = "speed > 5 && IsAnimationPlaying('gate') == 0";
  idle.transitions = [transition];
  const machine = new Tr2StateMachine();
  machine.startState = idle;
  machine.states = [idle, active];
  controller.variables = [speed];
  controller.stateMachines = [machine];
  controller.Link({
    IsAnimationPlaying(_name)
    {
      return 0;
    }
  });
  ExecuteMainThreadActions();
  controller.Start();
  ExecuteMainThreadActions();
  assertEquals(machine.currentState, idle);
  controller.Update(0.1);
  ExecuteMainThreadActions();
  assertEquals(machine.currentState, idle);
  controller.SetVariable("speed", 6);
  controller.Update(0.1);
  ExecuteMainThreadActions();
  assertEquals(machine.currentState, active);
  assert(events.includes("idle:stop"));
  assert(events.includes("active:start"));
  assertEquals(events.filter(event => event === "idle:stop").length, 1);
  assert(transition.IsExpressionValid());
  assertEquals(VarEntry.typeNameOf(fieldRow(Tr2StateMachineTransition, "condition")), "string");
  assertEquals(VarEntry.typeNameOf(fieldRow(Tr2StateMachineState, "transitions")), "list");
  assertEquals(VarEntry.typeNameOf(fieldRow(Tr2StateMachine, "startState")), "rootRef");
  const transitionTerms = new Set(transition.GetExpressionTermInfo().map(term => term.name));
  assert(transitionTerms.has("StateTime"));
  assert(transitionTerms.has("ServerYear"));
  assert(transitionTerms.has("speed"));
});
test("Tr2StateMachineTransition refreshes source dirty masks on condition edits", () =>
{
  const events = [];
  const controller = new Tr2Controller();
  const a = new Tr2ControllerFloatVariable();
  a.name = "a";
  a.value = 0;
  const b = new Tr2ControllerFloatVariable();
  b.name = "b";
  b.value = 0;
  const source = new Tr2StateMachineState();
  source.name = "source";
  source.actions = [makeAction("source", events, controller)];
  const destination = new Tr2StateMachineState();
  destination.name = "destination";
  destination.actions = [makeAction("destination", events, controller)];
  const transition = new Tr2StateMachineTransition();
  transition.name = "destination";
  transition.condition = "a > 0";
  source.transitions = [transition];
  const machine = new Tr2StateMachine();
  machine.startState = source;
  machine.states = [source, destination];
  controller.variables = [a, b];
  controller.stateMachines = [machine];
  controller.Link({});
  controller.Start();
  assertEquals(machine.currentState, source);
  transition.condition = "b > 0";
  transition.OnModified("condition");
  controller.SetVariable("b", 1);
  controller.Update(1);
  assertEquals(machine.currentState, destination);
  ExecuteMainThreadActions();
  assertEquals(events.slice(-2).join(","), "source:stop,destination:start");
});
test("Tr2StateMachine requires an explicit Carbon startState", () =>
{
  const events = [];
  const controller = new Tr2Controller();
  const state = new Tr2StateMachineState();
  state.name = "only";
  state.actions = [makeAction("only", events, controller)];
  const machine = new Tr2StateMachine();
  machine.states = [state];
  controller.stateMachines = [machine];
  controller.Link({});
  controller.Start();
  assertEquals(machine.currentState, null);
  assertEquals(events.join(","), "only:link");
  assertEquals(machine.GetStateByName("only"), state);
});
test("Tr2StateMachineState finalizer gates after actions stop", () =>
{
  const events = [];
  let canFinalize = false;
  let transitionActive = false;
  const controller = new Tr2Controller();
  controller.updateThrottle = false;
  const source = new Tr2StateMachineState();
  source.name = "source";
  source.actions = [makeAction("source", events, controller)];
  const destination = new Tr2StateMachineState();
  destination.name = "destination";
  destination.actions = [makeAction("destination", events, controller)];
  source.transitions = [new (class extends Tr2StateMachineTransition
  {
    CanActivate()
    {
      return transitionActive;
    }
    GetDestination()
    {
      return destination;
    }
    GetVariableMask()
    {
      return { lo: 0, hi: 0 };
    }
  })()];
  source.finalizer = new (class extends ITr2StateMachineStateFinalizer
  {
    CanTransition()
    {
      return canFinalize;
    }
  })();
  const machine = new Tr2StateMachine();
  machine.startState = source;
  machine.states = [source, destination];
  controller.stateMachines = [machine];
  controller.Link({});
  ExecuteMainThreadActions();
  controller.Start();
  assertEquals(machine.currentState, source);
  assertEquals(events.at(-1), "source:start");
  transitionActive = true;

  // Fixes CE-198: Carbon queues these since trinity 85a2b621; ours runs the
  // actions directly, so they stop before the finalizer is asked.
  controller.Update(0.1);
  assertEquals(machine.currentState, source);
  assertEquals(events.at(-1), "source:stop");
  canFinalize = true;

  controller.Update(0.1);
  assertEquals(machine.currentState, destination);
  assertEquals(events.at(-1), "destination:start");
  assertEquals(events.filter(event => event === "source:stop").length, 1);
});
test("Tr2StateMachineState ignores timeline-style disabled action flags", () =>
{
  const controller = new Tr2Controller();
  controller.updateThrottle = false;
  let startCount = 0;
  let stopCount = 0;
  let transitionChecks = 0;
  let canTransition = false;
  const source = new Tr2StateMachineState();
  source.name = "source";
  source.actions = [new (class extends ITr2ControllerAction
  {
    isDisabled = true;
    Start()
    {
      startCount++;
    }
    Stop()
    {
      stopCount++;
    }
    CanTransition()
    {
      transitionChecks++;
      return canTransition;
    }
  })()];
  const destination = new Tr2StateMachineState();
  destination.name = "destination";
  source.transitions = [new (class extends Tr2StateMachineTransition
  {
    CanActivate()
    {
      return true;
    }
    GetDestination()
    {
      return destination;
    }
    GetVariableMask()
    {
      return { lo: 0, hi: 0 };
    }
  })()];
  const machine = new Tr2StateMachine();
  machine.startState = source;
  machine.states = [source, destination];
  controller.stateMachines = [machine];
  controller.Link({});
  ExecuteMainThreadActions();
  controller.Start();
  // Fixes CE-198: actions start directly, not on the main-thread queue.
  assertEquals(startCount, 1);
  controller.Update(0.1);
  ExecuteMainThreadActions();
  assertEquals(machine.currentState, source);
  assert(transitionChecks > 0);
  const stopsAfterVeto = stopCount;
  const checksAfterVeto = transitionChecks;
  canTransition = true;

  controller.Update(0.1);
  ExecuteMainThreadActions();
  assertEquals(machine.currentState, destination);
  assert(transitionChecks > checksAfterVeto);
  assert(stopCount > stopsAfterVeto);
});
test("Tr2TimelineController follows Carbon active range edits", () =>
{
  const events = [];
  const rebaseDiffs = [];
  const timeline = new Tr2TimelineController();
  const action = new (class extends ITr2ControllerAction
  {
    Link(controller)
    {
      assertEquals(controller, timeline);
      events.push("link");
    }
    Start(controller)
    {
      assertEquals(controller, timeline);
      events.push("start");
    }
    Stop(controller)
    {
      assertEquals(controller, timeline);
      events.push("stop");
    }
    RebaseSimTime(diff)
    {
      rebaseDiffs.push(diff);
    }
  })();
  timeline.AddAction(action, 5, 10, 1);
  timeline.Link({});
  assertEquals(events.join(","), "link");
  timeline.SetTime(6);
  assertEquals(timeline.GetTime(), 0);
  assertEquals(events.join(","), "link");
  timeline.Start();
  timeline.SetTime(6);
  assertEquals(timeline.GetTime(), 6);
  assertEquals(events.join(","), "link,start");
  assertEquals(timeline.SetActionEndTime(0, 5), undefined);
  assertEquals(events.at(-1), "stop");
  assertEquals(timeline.SetActionEndTime(0, 10), undefined);
  assertEquals(events.at(-1), "start");
  timeline.EnableTrack(2, false);
  assertEquals(timeline.SetActionTrackID(0, 2), undefined);
  assertEquals(events.at(-1), "stop");
  assertEquals(timeline.SetActionTrackID(0, 1), undefined);
  assertEquals(events.at(-1), "start");
  assertEquals(timeline.SetActionStartTime(0, 7), undefined);
  assertEquals(events.at(-1), "stop");
  assertEquals(timeline.SetActionStartTime(0, 5), undefined);
  assertEquals(events.at(-1), "start");
  timeline.OnSimClockRebase(12, 15);
  assertEquals(rebaseDiffs.at(-1), 3);
});
test("Tr2TimelineController keeps Carbon action bounds and owner gates", () =>
{
  const timeline = new Tr2TimelineController();
  for (const method of ["GetAction", "GetActionStartTime", "GetActionEndTime", "GetActionTrackID", "RemoveAction"])
  {
    assertThrows(() => timeline[method](0), "Index out of range");
    assertThrows(() => timeline[method](-1), "Index out of range");
  }
  for (const method of ["SetActionStartTime", "SetActionEndTime", "SetActionTrackID"])
  {
    assertThrows(() => timeline[method](0, 1), "Index out of range");
  }
  assertEquals(timeline.entries.length, 0);
  timeline.AddAction(null, 1, 2);
  assertEquals(timeline.GetActionCount(), 0);
  const events = [];
  const action = new (class extends ITr2ControllerAction
  {
    Unlink()
    {
      events.push("unlink");
    }
  })();
  timeline.AddAction(action, 1, 2);
  assertEquals(timeline.RemoveAction(0), undefined);
  assertEquals(timeline.GetActionCount(), 0);
  assertEquals(events.join(","), "");
});
test("Tr2TimelineController applies Carbon EveThrottleable update gating", () =>
{
  let updateCount = 0;
  const timeline = new Tr2TimelineController();
  timeline.RegisterUpdateable({
    Update(realTime, simTime)
    {
      assert(realTime > 0);
      assert(simTime > 0);
      updateCount++;
    }
  });
  timeline.Link({});
  timeline.Start();
  timeline.Update(1);
  timeline.Update(1);
  assertEquals(timeline.time, timeline.GetTime());
  assertEquals(updateCount, 1);
  assertEquals(timeline.currentUpdateFrequency, 20);
  timeline.updateThrottle = false;
  timeline.Update(1);
  assertEquals(updateCount, 2);
  const defaults = new Tr2TimelineController();
  assertEquals(defaults.currentUpdateFrequency, 10);
  assertEquals(defaults.updateThrottle, true);
  assertEquals(defaults.maxUpdateFrequency, 20);
  assertEquals(defaults.minUpdateFrequency, 2);
});
test("Tr2ActionPlayCurveSet accepts Carbon void owner methods", () =>
{
  const events = [];
  const updateables = [];
  const owner = {
    PlayCurveSet(name, rangeName)
    {
      events.push(`play:${name}:${rangeName}`);
    },
    StopCurveSet(name)
    {
      events.push(`stop:${name}`);
    },
    GetRangeDuration(name, rangeName)
    {
      events.push(`duration:${name}:${rangeName}`);
      return 2;
    }
  };
  Object.setPrototypeOf(owner, ITr2CurveSetOwner.prototype);
  const controller = {
    GetOwner()
    {
      return owner;
    },
    RegisterUpdateable(updateable)
    {
      updateables.push(updateable);
    },
    UnRegisterUpdateable(updateable)
    {
      const index = updateables.indexOf(updateable);
      if (index !== -1)
      {
        updateables.splice(index, 1);
      }
    }
  };
  const action = new Tr2ActionPlayCurveSet();
  action.curveSetName = "warp";
  action.rangeName = "intro";
  action.syncToRange = true;
  action.Start(controller);
  assertEquals(events.join(","), "play:warp:intro,duration:warp:intro");
  assertEquals(updateables.length, 1);
  action.Stop(controller);
  assertEquals(events.at(-1), "stop:warp");
  assertEquals(updateables.length, 0);
});
test("Tr2ActionPlayCurveSet sync probes do not consume transition windows", () =>
{
  const updateables = [];
  const owner = {
    PlayCurveSet()
    {},
    StopCurveSet()
    {},
    GetRangeDuration()
    {
      return 0;
    }
  };
  Object.setPrototypeOf(owner, ITr2CurveSetOwner.prototype);
  const controller = {
    GetOwner()
    {
      return owner;
    },
    RegisterUpdateable(updateable)
    {
      updateables.push(updateable);
    }
  };
  const action = new Tr2ActionPlayCurveSet();
  action.syncToRange = true;
  action.rangeName = "zero";
  action.Start(controller);
  assertEquals(updateables.length, 1);
  assert(action.CanTransition());
  assert(action.CanTransition());
});
test("Tr2ActionSpawnParticles calls the Carbon emitter shape once", () =>
{
  const calls = [];
  const action = new Tr2ActionSpawnParticles();
  action.rate = 4;
  action.emitter = {
    SpawnParticles(...args)
    {
      calls.push(args);
    }
  };
  action.Start();
  assertEquals(calls.length, 1);
  assertEquals(calls[0].length, 4);
  assertEquals(calls[0][0].emitCountFactor, 1);
  assertEquals(calls[0][3], 4);
  action.Start();
  assertEquals(calls.length, 2);
  assert(calls[0][0] !== calls[1][0]);
  assertEquals(calls[1][0].emitCountFactor, 1);
  action.emitter = {};
  assertThrows(() => action.Start(), "SpawnParticles");
  assertEquals(calls.length, 2);
});
test("generated context packets keep Carbon constructor defaults", () =>
{
  const childParams = new EveChildUpdateParams();
  assertEquals(childParams.activationStrength, 1);
  assertEquals(childParams.controllerUpdateFrequency, 0.5);
  assertEquals(childParams.isVisible, true);
  const emitterArgs = new ITr2GenericEmitterUpdateArguments();
  assertEquals(emitterArgs.emitCountFactor, 1);
});
test("Tr2ActionPlayMeshAnimation uses Carbon animation layer calls", () =>
{
  const events = [];
  const layer = {
    ClearAnimations()
    {
      events.push("clear");
    },
    EndAnimation()
    {
      events.push("end");
    }
  };
  const animationController = {
    AddAnimationLayerWithTrackMask(layerName, maskName)
    {
      events.push(`add:${layerName}:${maskName}`);
    },
    PlayLayerAnimationByName(layerName, animationName, playImmediately, loops, delay, speed, unknownFlag)
    {
      events.push(`play:${layerName}:${animationName}:${playImmediately}:${loops}:${delay}:${speed}:${unknownFlag}`);
    },
    GetAnimationLayer(layerName)
    {
      events.push(`layer:${layerName}`);
      return layer;
    },
    Play()
    {
      events.push("legacy:play");
    },
    Stop()
    {
      events.push("legacy:stop");
    }
  };
  const controller = {
    GetOwner()
    {
      return Object.assign(new EveSpaceObject2(), {
        GetAnimationController()
        {
          return animationController;
        }
      });
    }
  };
  const action = new Tr2ActionPlayMeshAnimation();
  action.animation = "WarpIn";
  action.mask = "body";
  action.playAction = PlayAction.PLAY;
  action.loops = -1;
  action.delay = 0.25;
  action.speed = 2;
  action.Start(controller);
  assertEquals(events.join(","), "add:body:body,play:body:WarpIn:true:0:0.25:2:false");
  action.stopAction = StopAction.ENQUEUE_STOP;
  action.Stop(controller);
  assertEquals(events.at(-2), "layer:body");
  assertEquals(events.at(-1), "end");
  action.stopAction = StopAction.STOP;
  action.Stop(controller);
  assertEquals(events.at(-2), "layer:body");
  assertEquals(events.at(-1), "clear");
  assert(!events.includes("legacy:play"));
  assert(!events.includes("legacy:stop"));
});
test("Tr2ActionOverlay follows Carbon's overlay lifecycle on a space object", async () =>
{
    assertEquals(rowsOf(Tr2ActionOverlay).map(field => field.name).join(","), "path,overlayName,targetAnotherOwner,addOnStart,removeOnStop");
  assertEquals(VarEntry.typeNameOf(fieldRow(Tr2ActionOverlay, "path")), "path");
  const { EveMeshOverlayEffect, EveMultiEffect, EveMultiEffectParameter } = await import("../../npm/dist/trinity/index.js");
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const events = [];
  const loadObject = blue.resMan.LoadObject;
  blue.resMan.LoadObject = async path =>
  {
    events.push(`load:${path}`);
    if (path.includes("plain_file")) return { name: "plain" };
    const overlay = new EveMeshOverlayEffect();
    overlay.StartControllers = () => events.push("start");
    return overlay;
  };
  try
  {
    const ship = makeOverlayShip(events, true);
    const controller = { GetOwner: () => ship };
    const action = new Tr2ActionOverlay();
    action.overlayName = "glow";
    action.path = "RES:/Effect.red";
    // Carbon cpp:123-163: lower-case, "_skinned" before the last ".red" for an
    // animated owner, then name, add and start the loaded overlay.
    action.Start(controller);
    await settle();
    assertEquals(events.join(","), "load:res:/effect_skinned.red,add:glow,start");
    action.Stop(controller);
    assertEquals(events.at(-1), "remove:glow");

    // An overlay of that name already on the owner is reused, not loaded.
    events.length = 0;
    const existing = new EveMeshOverlayEffect();
    existing.name = "glow";
    ship.overlayEffects.push(existing);
    action.path = "";
    action.Start(controller);
    await settle();
    action.Stop(controller);
    assertEquals(events.join(","), "remove:glow");

    // A static owner loses the first "_skinned"; without removeOnStop the
    // overlay stays.
    events.length = 0;
    const staticShip = makeOverlayShip(events, false);
    const staticController = { GetOwner: () => staticShip };
    action.path = "res:/plain_skinned.red";
    action.removeOnStop = false;
    action.Start(staticController);
    await settle();
    action.Stop(staticController);
    action.Stop(staticController);
    assertEquals(events.join(","), "load:res:/plain.red,add:glow,start");
    assertEquals(staticShip.overlayEffects.length, 1);

    // A file that is not an EveMeshOverlayEffect adds nothing.
    events.length = 0;
    const plainShip = makeOverlayShip(events, false);
    action.path = "res:/plain_file.red";
    action.removeOnStop = true;
    action.Start({ GetOwner: () => plainShip });
    await settle();
    assertEquals(events.join(","), "load:res:/plain_file.red");
    assertEquals(plainShip.overlayEffects.length, 0);

    // Carbon cpp:25-52, :64-74: a multi-effect parameter's space object takes
    // the overlay, and the multi-effect is rebound.
    events.length = 0;
    const parameterShip = makeOverlayShip(events, false);
    const parameterRoot = new EveMultiEffect();
    const parameter = new EveMultiEffectParameter();
    parameter.name = "overlayTarget";
    parameter.object = parameterShip;
    parameterRoot.parameters.push(parameter);
    parameterRoot.Rebind = value => events.push(`rebind:${value}`);
    const parameterController = { GetOwner: () => parameterRoot };
    action.targetAnotherOwner = "overlayTarget";
    action.path = "res:/param.red";
    action.Start(parameterController);
    await settle();
    assertEquals(events.join(","), "load:res:/param.red,add:glow,start,rebind:true");

    // A target the multi-effect does not have resolves no owner.
    events.length = 0;
    action.targetAnotherOwner = "missing";
    action.Start(parameterController);
    await settle();
    assertEquals(events.join(","), "");

    // A Stop before the file arrives discards the load.
    action.targetAnotherOwner = "";
    action.path = "res:/late.red";
    action.Start(controller);
    action.Stop(controller);
    await settle();
    assertEquals(events.join(","), "load:res:/late_skinned.red");
  }
  finally
  {
    blue.resMan.LoadObject = loadObject;
  }
});

test("Tr2ActionPlaySound follows Carbon emitter dispatch", () =>
{
  const action = new Tr2ActionPlaySound();
    assertEquals(rowsOf(Tr2ActionPlaySound).map(field => field.name).join(","), "emitter,event,target,bypassPrefix");
  const events = [];
  const emitter = {
    SendEvent(eventName, bypassPrefix)
    {
      events.push(`send:${eventName}:${bypassPrefix}`);
    },
    PlayEvent()
    {
      events.push("bad:play-event");
    },
    PlaySound()
    {
      events.push("bad:play-sound");
    }
  };
  const owner = Object.assign(new EveSpaceObject2(), {
    FindSoundEmitter(name)
    {
      events.push(`find:${name}`);
      return emitter;
    },
    GetSoundEmitter()
    {
      events.push("bad:get-sound-emitter");
      return emitter;
    }
  });
  const controller = {
    GetOwner()
    {
      return owner;
    }
  };
  action.emitter = "main";
  action.event = "ship_start";
  action.bypassPrefix = true;
  action.Start(controller);
  assertEquals(events.join(","), "find:main,send:ship_start:true");
  assertThrows(() => action.StartWithController(null), "StartWithController expects a Tr2Controller");
  events.length = 0;
  const targetOwner = Object.assign(new EveSpaceObject2(), {
    FindSoundEmitter(name)
    {
      events.push(`target-find:${name}`);
      return emitter;
    }
  });
  const parameterRoot = Object.assign(new EveMultiEffect(), {
    GetParameterByName(name)
    {
      return name === "speaker" ? Object.assign(new EveMultiEffectParameter(), {
        GetParameterObject()
        {
          return targetOwner;
        }
      }) : null;
    }
  });
  action.target = "speaker";
  action.Start({
    GetOwner()
    {
      return parameterRoot;
    }
  });
  assertEquals(events.join(","), "target-find:main,send:ship_start:true");
  events.length = 0;
  const childRoot = Object.assign(new EveSpaceObject2(), {
    FindSoundEmitter()
    {
      events.push("bad:root-find");
      return emitter;
    },
    GetEffectChildByName()
    {
      return null;
    }
  });
  action.target = "missing";
  action.Start({
    GetOwner()
    {
      return childRoot;
    }
  });
  assertEquals(events.join(","), "");
});
test("Tr2ActionSetValue leaves destination unchanged on failed eval", () =>
{
  const destination = new BindingTestTarget();
  destination.time = 5;
  const controller = {
    GetOwner()
    {
      return {};
    },
    GetBindingPathRoots()
    {
      return [];
    }
  };
  const action = new Tr2ActionSetValue();
  action.destination = destination;
  action.attribute = "time";
  action.value = "eval(1)";
  action.Link(controller);
  action.Start(controller);
  assertEquals(destination.time, 5);
  new DictReader().ReadIRoot(action, { value: "0" });
  action.Start(controller);
  assertEquals(destination.time, 0);
  action.Unlink();
  assert(!action.IsBindingValid());
});
test("Tr2ActionBindRTPC caches Carbon emitter and expression state", t =>
{
  // Carbon reads BeOS->GetCurrentFrameTime at Start (Tr2ActionBindRTPC.cpp:63); times are Blue ticks.
  const SECOND = 10000000;
  t.mock.method(blue.os, "GetCurrentFrameTime", () => 10 * SECOND);
  const action = new Tr2ActionBindRTPC();
    assertEquals(memberRows(Tr2ActionBindRTPC).map(field => field.name).join(","), "value,emitter,rtpcName,curve");
  const events = [];
  const updateables = [];
  const emitter = {
    SetRTPC(name, value)
    {
      events.push(`set:${name}:${value}`);
    },
    SetRtpc()
    {
      events.push("bad:set-rtpc-alias");
    }
  };
  const lateEmitter = {
    SetRTPC()
    {
      events.push("bad:late-emitter");
    }
  };
  let resolvedEmitter = emitter;
  const owner = Object.assign(new EveSpaceObject2(), {
    FindSoundEmitter(name)
    {
      events.push(`find:${name}`);
      return resolvedEmitter;
    },
    GetSoundEmitter()
    {
      events.push("bad:get-sound-emitter");
      return lateEmitter;
    }
  });
  const controller = {
    GetOwner()
    {
      return owner;
    },
    GetTime()
    {
      return 10;
    },
    RegisterUpdateable(updateable)
    {
      updateables.push(updateable);
    },
    UnRegisterUpdateable(updateable)
    {
      const index = updateables.indexOf(updateable);
      if (index !== -1)
      {
        updateables.splice(index, 1);
      }
    }
  };
  action.value = "StateTime()";
  action.emitter = "main";
  action.rtpcName = "thrust";
  action.Link(controller);
  action.Start(controller);
  resolvedEmitter = lateEmitter;

  updateables[0].Update(20 * SECOND, 14 * SECOND);
  assertEquals(events.join(","), "find:main,set:thrust:4");
  assertEquals(action.EvaluateExpression("StateTime()"), 4);
  assert(action.RebaseSimTime === ITr2ControllerAction.prototype.RebaseSimTime, "BindRTPC must inherit the contract's no-op RebaseSimTime, not override it");
  assertThrows(() => action.StopWithController(null), "StopWithController expects a Tr2Controller");
  action.Stop(controller);
  assertEquals(updateables.length, 0);
});
test("Tr2ActionSetExternalControllerVariable only relinks destination owner edits", () =>
{
  const firstDestination = Object.assign(new EveChildContainer(), {
    SetControllerVariable()
    {
    }
  });
  const secondDestination = Object.assign(new EveChildContainer(), {
    SetControllerVariable()
    {
    }
  });
  let roots = { Child: firstDestination };
  const owner = Object.assign(new EveSpaceObject2(), {
    GetBindingRoots(out)
    {
      return Object.assign(out, roots);
    }
  });
  const controller = {
    GetOwner()
    {
      return owner;
    }
  };
  const action = new Tr2ActionSetExternalControllerVariable();
  action.destinationOwner = "child";
  action.Link(controller);
  assertEquals(action.destination, firstDestination);
  roots = { Child: secondDestination, Backup: secondDestination };

  // A value-only settle keeps the cached link even though the roots moved.
  new DictReader().ReadIRoot(action, { value: 4 });
  assertEquals(action.destination, firstDestination);
  // Changing the owner name relinks against the current roots.
  new DictReader().ReadIRoot(action, { destinationOwner: "backup" });
  assertEquals(action.destination, secondDestination);
  assertEquals(methodRow(Tr2ActionSetExternalControllerVariable, "LinkToDestinationOwner"), null);
});
test("audio controller actions use Carbon emitter APIs only", () =>
{
  const events = [];
  const emitter = {
    SetPrefix(prefix)
    {
      events.push(`prefix:${prefix}`);
    },
    SetAudioPrefix()
    {
      events.push("bad:audio-prefix");
    },
    SetSwitch(group, state)
    {
      events.push(`switch:${group}:${state}`);
    },
    SetAudioSwitch()
    {
      events.push("bad:audio-switch");
    },
    SetAttenuationScalingFactor(value)
    {
      events.push(`attenuation:${value}`);
    },
    SetAttenuationScaling()
    {
      events.push("bad:attenuation-alias");
    }
  };
  const owner = Object.assign(new EveChildContainer(), {
    FindSoundEmitter(name)
    {
      events.push(`find:${name}`);
      return emitter;
    },
    GetSoundEmitter()
    {
      events.push("bad:get-sound-emitter");
      return emitter;
    }
  });
  const controller = {
    GetOwner()
    {
      return owner;
    },
    GetFloatVariableByName(name)
    {
      return name === "scale" ? 2 : undefined;
    }
  };
  const prefix = new Tr2ActionSetAudioEmitterPrefix();
  prefix.emitter = "main";
  prefix.prefix = "ship";
  prefix.Start(controller);
  assertThrows(() => prefix.StartWithController(null), "StartWithController expects a Tr2Controller");
  const audioSwitch = new Tr2ActionSetAudioSwitch();
  audioSwitch.emitter = "main";
  audioSwitch.switchGroup = "mode";
  audioSwitch.switchState = "warp";
  audioSwitch.Start(controller);
  assertThrows(() => audioSwitch.StartWithController(null), "StartWithController expects a Tr2Controller");
  const attenuation = new Tr2ActionSetAttenuationScaling();
  attenuation.emitter = "main";
  attenuation.scalingFactor = 3;
  attenuation.controllerVariable = "scale";
  attenuation.Link(controller);
  attenuation.Start(controller);
  assertThrows(() => attenuation.StartWithController(null), "StartWithController expects a Tr2Controller");
  assertEquals(events.join(","), "find:main,prefix:ship,find:main,switch:mode:warp,find:main,attenuation:6");
});
test("Tr2ActionChildEffect loads its child as Carbon does and adds it only on success", async () =>
{
  const pathField = fieldRow(Tr2ActionChildEffect, "path");
  assertEquals((pathField && VarEntry.typeNameOf(pathField)), "path");
  const { EveChildContainer, EveMultiEffect, EveMultiEffectParameter } = await import("../../npm/dist/trinity/index.js");
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const events = [];
  const makeChild = () =>
  {
    const child = new EveChildContainer();
    child.StartControllers = () => events.push("start");
    return child;
  };
  const loads = new Map([
    [ "res:/spark.red", makeChild ],
    [ "res:/beam.red", makeChild ],
    // LoadObject answers a Blue object; this one is not an Eve child, so the cast fails.
    [ "res:/plain.red", () => new EveMultiEffectParameter() ]
  ]);
  const loadObject = blue.resMan.LoadObject;
  blue.resMan.LoadObject = async path =>
  {
    events.push(`load:${path}`);
    return loads.get(path)();
  };
  try
  {
    const targetOwner = makeChildOwner("target", events, EveChildContainer);
    const rootOwner = new EveChildContainer();
    rootOwner.objects.push(targetOwner);
    const controller = { GetOwner: () => rootOwner };
    const action = new Tr2ActionChildEffect();
    action.targetAnotherOwner = "target";
    action.childName = "spark";
    action.path = "res:/spark.red";
    // Carbon cpp:115-126: load, then name, add and start the child.
    action.Start(controller);
    await settle();
    assertEquals(events.join(","), "load:res:/spark.red,add:spark,start");
    action.Stop(controller);
    assertEquals(events.join(","), "load:res:/spark.red,add:spark,start,remove");

    // An existing child of that name is reused, not loaded.
    events.length = 0;
    const existing = new EveChildContainer();
    existing.name = "spark";
    targetOwner.objects.splice(0, targetOwner.objects.length, existing);
    action.Start(controller);
    await settle();
    assertEquals(events.join(","), "");
    action.Stop(controller);
    assertEquals(events.join(","), "remove");

    // A missing redirect owner does nothing.
    events.length = 0;
    action.targetAnotherOwner = "missing";
    action.Start(controller);
    await settle();
    assertEquals(events.join(","), "");

    // A file that is not an Eve child adds nothing (no placeholder).
    targetOwner.objects.length = 0;
    action.targetAnotherOwner = "target";
    action.childName = "plain";
    action.path = "res:/plain.red";
    action.Start(controller);
    await settle();
    assertEquals(events.join(","), "load:res:/plain.red");
    assertEquals(targetOwner.objects.length, 0);

    // A Stop before the file arrives discards the load.
    events.length = 0;
    action.childName = "late";
    action.path = "res:/spark.red";
    action.Start(controller);
    action.Stop(controller);
    await settle();
    assertEquals(events.join(","), "load:res:/spark.red");
    assertEquals(targetOwner.objects.length, 0);

    // A parameter owner rebinds the controller owner after the add.
    events.length = 0;
    const parameterOwner = makeChildOwner("parameterOwner", events, EveChildContainer);
    const parameterRoot = new EveMultiEffect();
    const parameter = new EveMultiEffectParameter();
    parameter.name = "paramOwner";
    parameter.object = parameterOwner;
    parameterRoot.parameters.push(parameter);
    parameterRoot.Rebind = value => events.push(`rebind:${value}`);
    action.targetAnotherOwner = "paramOwner";
    action.childName = "beam";
    action.path = "res:/beam.red";
    action.Start({ GetOwner: () => parameterRoot });
    await settle();
    assertEquals(events.join(","), "load:res:/beam.red,add:beam,start,rebind:true");
  }
  finally
  {
    blue.resMan.LoadObject = loadObject;
  }
});
test("Tr2ActionChildEffect.Link fetches a child's file once, urgently, unless it is here (Tr2ActionChildEffect.cpp:36-65)", async () =>
{
  const addToQueue = blue.resMan.AddToQueue, existsLocally = blue.paths.FileExistsLocally, getStream = blue.paths.GetStreamFromPath;
  const queued = [], read = [];
  blue.resMan.AddToQueue = (queue, callback, context, flags) => queued.push({ queue, callback, context, flags });
  blue.paths.FileExistsLocally = path => path === "res:/here.red";
  blue.paths.GetStreamFromPath = async path => { read.push(path); };
  try
  {
    for (const path of [ "res:/link_child.red", "res:/link_child.red", "res:/here.red", "" ])
    {
      const action = new Tr2ActionChildEffect();
      action.path = path;
      action.Link({ GetOwner: () => ({}) });
    }
    assertEquals(queued.length, 1);
    assertEquals(queued[0].queue, BlueResManQueue.BRMQ_BACKGROUND);
    assertEquals(queued[0].flags, IBlueCallbackMan.BCBF_URGENT);
    await queued[0].callback(queued[0].context);
    assertEquals(read.join(","), "res:/link_child.red");
  }
  finally
  {
    blue.resMan.AddToQueue = addToQueue;
    blue.paths.FileExistsLocally = existsLocally;
    blue.paths.GetStreamFromPath = getStream;
  }
});
test("controller actions match Carbon reset and attenuation edge cases", () =>
{
  const shaderEvents = [];
  const shaderAction = new Tr2ActionSetShaderOption();
  shaderAction.key = "SPACE_OBJECT_CLIPPING";
  shaderAction.value = "SOC_ENABLED";
  shaderAction.Start({
    GetOwner()
    {
      return Object.assign(new EveSpaceObject2(), {
        SetShaderOption(name, value)
        {
          shaderEvents.push(`${name}:${value}`);
        }
      });
    }
  });
  assertEquals(shaderEvents.join(","), "SPACE_OBJECT_CLIPPING:SOC_ENABLED");
  const resetCalls = [];
  let locatorCenter = null;
  const resetOwner = Object.assign(new EveSpaceObject2(), {
    ResetClipSphereCenter()
    {
      resetCalls.push("object");
    },
    GetLastDamageLocatorHit()
    {
      return 1;
    },
    GetLocatorsForSet(name)
    {
      assertEquals(name, "damage");
      return [{
        position: [1, 2, 3]
      }, {
        position: [4, 5, 6]
      }];
    },
    ResetClipSphereCenterToPos(value)
    {
      locatorCenter = value;
      resetCalls.push("locator");
    }
  });
  const resetController = {
    GetOwner()
    {
      return resetOwner;
    }
  };
  const reset = new Tr2ActionResetClipSphereCenter();
  reset.resetBehavior = ResetBehavior.OBJECT_CENTER;
  reset.Start(resetController);
  reset.resetBehavior = ResetBehavior.LAST_DAMAGELOCATOR_HIT;
  reset.Start(resetController);
  assertEquals(resetCalls.join(","), "object,locator");
  assertEquals(locatorCenter?.[0], 4);
  let attenuation = 0;
  const emitter = {
    SetAttenuationScalingFactor(value)
    {
      attenuation = value;
    }
  };
  const attenuationController = {
    GetOwner()
    {
      return Object.assign(new EveChildContainer(), {
        FindSoundEmitter()
        {
          return emitter;
        }
      });
    },
    GetFloatVariableByName(name)
    {
      return name === "boost" ? 3 : 0;
    }
  };
  const scale = new Tr2ActionSetAttenuationScaling();
  scale.scalingFactor = 2;
  scale.controllerVariable = "zero";
  scale.Link(attenuationController);
  assertEquals(scale.GetScalingFactor(), 2);
  scale.Start(attenuationController);
  assertEquals(attenuation, 2);
  scale.controllerVariable = "boost";
  assertEquals(scale.GetScalingFactor(), 6);
  const order = [];
  const destination = Object.assign(new EveChildContainer(), {
    StartControllers()
    {
      order.push("start");
    },
    SetControllerVariable(name, value)
    {
      order.push(`${name}:${value}`);
    }
  });
  const externalController = {
    GetOwner()
    {
      return Object.assign(new EveSpaceObject2(), {
        GetBindingRoots(out)
        {
          return Object.assign(out, { Child: destination });
        }
      });
    },
    GetFloatVariableByName(name)
    {
      return name === "source" ? 7 : undefined;
    }
  };
  const external = new Tr2ActionSetExternalControllerVariable();
  external.destinationOwner = "child";
  external.variable = "target";
  external.value = 2;
  external.sourceVariable = "source";
  external.startControllers = true;
  external.Link(externalController);
  assert(external.IsDestinationValid());
  external.Start(externalController);
  assertEquals(order.join(","), "start,target:7");
  new DictReader().ReadIRoot(external, { destinationOwner: "" });
  assert(!external.IsDestinationValid());
});
function makeAction(name, events, expectedController)
{
  return new (class extends ITr2ControllerAction
  {
    static className = `TestAction${name}`;

    Link(controller)
    {
      assertEquals(controller, expectedController);
      events.push(`${name}:link`);
    }
    Unlink()
    {
      events.push(`${name}:unlink`);
    }
    Start(controller)
    {
      assertEquals(controller, expectedController);
      events.push(`${name}:start`);
    }
    Stop(controller)
    {
      assertEquals(controller, expectedController);
      events.push(`${name}:stop`);
    }
  })();
}
/** A real EveChildContainer (an IEveEffectChildrenOwner) whose add and remove calls are recorded. */
function makeChildOwner(name, events, EveChildContainer)
{
  const owner = new EveChildContainer();
  owner.name = name;
  const add = owner.AddToEffectChildrenList.bind(owner);
  const remove = owner.RemoveFromEffectChildrenList.bind(owner);
  owner.AddToEffectChildrenList = child => { events.push(`add:${child.name}`); add(child); };
  owner.RemoveFromEffectChildrenList = child => { events.push("remove"); remove(child); };
  return owner;
}
/** A real EveSpaceObject2 whose overlay add and remove calls are recorded. */
function makeOverlayShip(events, animated)
{
  const ship = new EveSpaceObject2();
  ship.SetIsAnimated(animated);
  const add = ship.AddOverlayEffect.bind(ship);
  const remove = ship.RemoveOverlayEffect.bind(ship);
  ship.AddOverlayEffect = overlay =>
  {
    events.push(`add:${overlay.name}`);
    add(overlay);
  };
  ship.RemoveOverlayEffect = overlay =>
  {
    events.push(`remove:${overlay.name}`);
    remove(overlay);
  };
  return ship;
}


test("equal controller writes still publish the native value and dirty mask", () =>
{
  const variable = new Tr2ControllerFloatVariable();
  variable.value = 4;
  const destination = new Float32Array(1);
  const mask = { lo: 0, hi: 0 };
  variable.SetDestinationBuffer(destination);
  variable.SetDirtyMask(mask, 8, 0);
  destination[0] = -1;
  assertEquals(variable.SetValue(4), undefined);
  assertEquals(destination[0], 4);
  assertEquals(mask.lo, 8);
  assertEquals(mask.hi, 0);
});
