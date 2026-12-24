import { BeClasses } from "../../npm/dist/blue/exposure/registry.js";
import { IRoot as ExposureRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import test from "node:test";
import { Copier } from "../../npm/dist/blue/exposure/Copier.js";
import { DictReader } from "../../npm/dist/blue/formats/graph/DictReader.js";

import { INotify } from "../../npm/dist/blue/exposure/interfaces/INotify.js";
import { exposedInterfaces } from "../support/exposedInterfaces.js";
import { getRegisteredClassName } from "../../npm/dist/blue/exposure/className.js";
import { ExecuteMainThreadActions } from "../../npm/dist/trinity/core/continueOnMainThread.js";
import { Tr2Controller } from "../../npm/dist/trinity/controllers/Tr2Controller.js";
import { Tr2ControllerFloatVariable } from "../../npm/dist/trinity/controllers/expression/Tr2ControllerFloatVariable.js";
import { Tr2StateMachine } from "../../npm/dist/trinity/controllers/state/Tr2StateMachine.js";
import { Tr2StateMachineState } from "../../npm/dist/trinity/controllers/state/Tr2StateMachineState.js";
import { Tr2StateMachineTransition } from "../../npm/dist/trinity/controllers/state/Tr2StateMachineTransition.js";
import { MarkerTag } from "../support/markerTags.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { VarEntry } from "../../npm/dist/blue/exposure/VarEntry.js";
import { EDITFLAGS } from "../../npm/dist/blue/exposure/consts/index.js";
import { classRows } from "../support/classRows.js";
const { memberRows, methodRow, propertyRows } = classRows(ClassInfo);

const Type = Tr2StateMachineTransition;

function State(name)
{
  const state = new Tr2StateMachineState();
  state.name = name;
  return state;
}

/** Real linked classes expose notification effects without replacing the evaluator. */
function LinkedTransition(t)
{
  const controller = new Tr2Controller();
  for (const name of ["alpha", "beta"])
  {
    const variable = new Tr2ControllerFloatVariable();
    variable.name = name;
    variable.defaultValue = 1;
    variable.Initialize();
    assert.equal(controller.variables.Append(variable), true);
  }
  controller.Link({});
  const source = State("source"), first = State("first"), second = State("second");
  const machine = new Tr2StateMachine();
  for (const state of [source, first, second]) assert.equal(machine.states.Append(state), true);
  machine.Link(controller);
  t.after(() => { machine.Unlink(); controller.Unlink(); ExecuteMainThreadActions(); });
  const transition = new Type();
  transition.name = "first";
  transition.condition = "alpha > 0";
  assert.equal(source.transitions.Append(transition), true);
  assert.equal(transition.GetSource(), source);
  assert.equal(transition.GetDestination(), first);
  // The uint64 mask is a kept { lo, hi } record of 32-bit halves.
  assert.deepEqual(source._transitionVariableMask, { lo: 1, hi: 0 });
  return { controller, machine, source, first, second, transition };
}

/** Record the concrete OnModified result without invoking a lazy getter. */
function ObserveNotifications(transition, source)
{
  const calls = [], original = transition.OnModified;
  transition.OnModified = function(name)
  {
    const result = original.call(this, name);
    calls.push({ receiver: this, name, destination: this._destination, condition: this.condition,
      programSource: this._evaluator.program.source, mask: { ...source._transitionVariableMask }, source: this._source });
    return result;
  };
  return calls;
}

test("model-free Transition retains its exact query contract and native stored-member/property declarations", () =>
{
  const transition = new Type();
  assert.deepEqual([...exposedInterfaces(Type)], [ExposureRoot, Type, INotify]);
  assert.equal(BeClasses.DynamicCast(transition, INotify), transition);
  assert.equal(Object.getPrototypeOf(Type.prototype), INotify.prototype);
  assert.equal(transition.UpdateValues, undefined);
  const members = memberRows(Type).filter(field => field.owner.ctor === Type);
  const properties = propertyRows(Type).filter(field => field.owner.ctor === Type);
  assert.deepEqual(members.map(field => field.name), ["name", "condition"]);
  assert.deepEqual(properties.map(field => field.name), ["isConditionValid"]);
  for (const member of members)
  {
    assert.equal(member.role, "member");
    assert.equal(VarEntry.typeNameOf(member), "string");
    for (const flag of ["read", "write", "persist", "notify"]) assert.equal(((member.editFlags & EDITFLAGS[flag === "persistOnly" ? "PERSISTONLY" : flag.toUpperCase()]) !== 0), true);
    assert.equal(transition[member.name], "");
  }
  const property = properties[0];
  assert.equal(property.role, "property");
  assert.equal(property.key, "isConditionValid");
  assert.equal(VarEntry.typeNameOf(property), "boolean");
  assert.equal(((property.editFlags & EDITFLAGS.READ) !== 0), true);
  for (const flag of ["write", "persist", "persistOnly", "rpersist", "notify"])
    assert.notEqual(((property.editFlags & EDITFLAGS[flag === "persistOnly" ? "PERSISTONLY" : flag.toUpperCase()]) !== 0), true, flag);
  assert.equal(MarkerTag(getRegisteredClassName(Type), "isConditionValid"), "implemented");
});

test("isConditionValid is a live getter over the evaluator that Link and condition edits set", t =>
{
  const descriptor = Object.getOwnPropertyDescriptor(Type.prototype, "isConditionValid");
  assert.equal(typeof descriptor.get, "function");
  assert.equal(descriptor.set, undefined);
  const unlinked = new Type(), original = unlinked.IsConditionValid;
  let calls = 0;
  unlinked.IsConditionValid = function() { calls++; return original.call(this); };
  unlinked.condition = "1";
  // m_evaluator compiles m_condition only in Link and OnModified (Tr2StateMachineTransition.cpp:17-49).
  assert.equal(unlinked.isConditionValid, false);
  assert.equal(calls, 1);
  const { transition } = LinkedTransition(t);
  assert.equal(transition.isConditionValid, true);
  transition.condition = "(";
  assert.equal(transition.isConditionValid, true, "assignment alone does not recompile");
  transition.OnModified("condition");
  assert.equal(transition.isConditionValid, false);
  transition.condition = "   ";
  transition.OnModified("condition");
  assert.equal(transition.isConditionValid, false);
  transition.condition = "2 > 1";
  transition.OnModified("condition");
  assert.equal(transition.isConditionValid, true);
  assert.equal(Object.hasOwn(transition, "isConditionValid"), false);
});

test("IsExpressionValid accepts its ignored attribute argument and retains no-argument calls", t =>
{
  const { transition } = LinkedTransition(t);
  assert.equal(Type.prototype.IsExpressionValid.length, 1);
  const ignored = { toString() { assert.fail("attribute argument must not be read or coerced"); } };
  for (const [condition, expected] of [["1", true], ["(", false], ["", false]])
  {
    transition.condition = condition;
    transition.OnModified("condition");
    assert.equal(transition.IsExpressionValid(), expected);
    assert.equal(transition.IsExpressionValid("condition"), expected);
    assert.equal(transition.IsExpressionValid(ignored), expected);
  }
});

test("the READ-only property has no assignment route and dictionary input refuses it before destination access", () =>
{
  const transition = new Type();
  transition.condition = "1";
  assert.equal(Reflect.set(transition, "isConditionValid", false), false);
  assert.throws(() => { transition.isConditionValid = false; }, TypeError);
  assert.equal(Object.hasOwn(transition, "isConditionValid"), false);
  let destinationReads = 0, notifications = 0;
  Object.defineProperty(transition, "isConditionValid", {
    configurable: true,
    get() { destinationReads++; throw new Error("READ-only destination getter must not run during input"); }
  });
  transition.OnModified = () => { notifications++; throw new Error("READ-only input must not notify"); };
  // MAP_PROPERTY_READONLY is not PERSIST, so DictReader::FindEntry never matches it (DictReader.cpp:706).
  assert.throws(() => new DictReader().ReadIRoot(transition, { isConditionValid: false }), /Invalid attribute/);
  assert.equal(destinationReads, 0);
  assert.equal(notifications, 0);
  assert.equal(transition.condition, "1");
  assert.equal(transition._evaluator.program, null);
  assert.throws(() => new DictReader().CreateObject({ name: "from", condition: "1", isConditionValid: false }, Type), /Invalid attribute/);
  const created = new DictReader().CreateObject({ name: "from", condition: "1" }, Type);
  assert.equal(created.name, "from");
  // Unlinked, m_evaluator holds no program (Tr2StateMachineTransition.cpp:39-49, 101-104).
  assert.equal(created.isConditionValid, false);
  assert.equal(Object.hasOwn(created, "isConditionValid"), false);
});

test("unrestricted values carry the stored declarations but not the unpersisted computed bool", () =>
{
  const transition = new Type();
  transition.name = "values";
  transition.condition = "1";
  const values = transition.GetValues();
  // Only a persisted property is written (BlueMemberIterator.cpp:150-177).
  assert.equal(Object.hasOwn(values, "isConditionValid"), false);
  assert.equal(values.name, "values");
  assert.equal(values.condition, "1");
  assert.equal(transition._evaluator.program, null);
  assert.equal(transition.isConditionValid, false);
});

test("values omit the computed property before reading its getter", () =>
{
  const transition = new Type();
  transition.name = "persisted";
  transition.condition = "1";
  let reads = 0;
  Object.defineProperty(transition, "isConditionValid", {
    get() { reads++; throw new Error("filtered property getter must not run"); }
  });
  const values = transition.GetValues();
  assert.equal(values.name, "persisted");
  assert.equal(values.condition, "1");
  assert.equal(Object.hasOwn(values, "isConditionValid"), false);
  assert.equal(reads, 0);
  assert.equal(transition._evaluator.program, null);
});

test("Copier copies the two stored values without reading or writing live validity properties", () =>
{
  const source = new Type(), destination = new Type();
  source.name = "copy";
  source.condition = "1";
  destination.name = "old";
  destination.condition = "2";
  let reads = 0, writes = 0;
  for (const object of [source, destination]) Object.defineProperty(object, "isConditionValid", {
    get() { reads++; throw new Error("Copier must not read a live property"); },
    set() { writes++; throw new Error("Copier must not write a live property"); }
  });
  assert.equal(new Copier().CopyTo(source, destination), destination);
  assert.equal(destination.name, "copy");
  assert.equal(destination.condition, "1");
  assert.equal(reads, 0);
  assert.equal(writes, 0);
  assert.equal(source._evaluator.program, null);
  assert.equal(destination._evaluator.program, null);
});

test("linked Copier notifies name before condition and leaves destination, source and program consistent", t =>
{
  const { source, first, second, transition } = LinkedTransition(t);
  const originalProgram = transition._evaluator.program;
  const edited = new Type();
  edited.name = "second";
  edited.condition = "beta > 0";
  const calls = ObserveNotifications(transition, source);
  assert.equal(new Copier().CopyTo(edited, transition), transition);
  assert.deepEqual(calls.map(call => call.name), ["name", "condition"]);
  for (const call of calls)
  {
    assert.equal(call.receiver, transition);
    assert.equal(call.source, source);
  }
  assert.equal(calls[0].destination, second);
  assert.notEqual(calls[0].destination, first);
  assert.equal(calls[0].condition, "alpha > 0");
  assert.equal(calls[0].programSource, "alpha > 0");
  assert.deepEqual(calls[0].mask, { lo: 1, hi: 0 });
  assert.equal(calls[1].destination, second);
  assert.equal(calls[1].condition, "beta > 0");
  assert.equal(calls[1].programSource, "beta > 0");
  assert.deepEqual(calls[1].mask, { lo: 2, hi: 0 });
  assert.notEqual(transition._evaluator.program, originalProgram);
  assert.equal(transition.GetDestination(), second);
  assert.equal(transition.GetSource(), source);
  assert.deepEqual(source._transitionVariableMask, { lo: 2, hi: 0 });
  assert.equal(transition.CanActivate(2, 0), true);
  assert.equal(transition.CanActivate(1, 0), false);
  assert.equal(edited.GetSource(), null);
  assert.equal(edited._evaluator.program, null);
});

test("metadata marks the renamed native UpdateDestination and the GetState wrapper", t =>
{
  const update = methodRow(Type, "_UpdateDestination");
  assert.equal(MarkerTag(getRegisteredClassName(Type), "_UpdateDestination"), "adapted");
  assert.equal(MarkerTag(getRegisteredClassName(Type), "GetState"), "adapted");
  const { source, transition } = LinkedTransition(t);
  assert.equal(transition.GetState(), source);
  assert.equal(transition.GetSource(), source);
});

test("present malformed sources cannot silently omit required GetStateMachine calls", t =>
{
  const { source, transition } = LinkedTransition(t);
  source.GetStateMachine = undefined;
  // CanActivate and GetVariableMask read only m_evaluator (Tr2StateMachineTransition.cpp:72-94).
  assert.deepEqual(transition.GetVariableMask(), { lo: 1, hi: 0 });
  assert.equal(transition.CanActivate(1, 0), true);
  for (const [method, args] of [["EvaluateExpression", ["1"]], ["GetExpressionTermInfo", []]])
  {
    assert.throws(() => transition[method](...args), { name: "TypeError", message: /GetStateMachine/ }, method);
  }
});

test("a present controller must provide GetVariableView when the condition compiles", t =>
{
  const { controller, source, transition } = LinkedTransition(t);
  controller.GetVariableView = undefined;
  // CreateParser reads the view before it parses (Tr2ControllerExpression.cpp:546).
  assert.throws(() => transition.Link(source), { name: "TypeError", message: /GetVariableView/ });
});

test("a present controller must provide GetExpressionTermInfo for transition term queries", t =>
{
  const { controller, transition } = LinkedTransition(t);
  controller.GetExpressionTermInfo = undefined;
  assert.throws(() => transition.GetExpressionTermInfo(), { name: "TypeError", message: /GetExpressionTermInfo/ });
});

test("null source, machine and controller give Carbon's answers, or CE-445's fixed ones", t =>
{
  const transition = new Type();
  transition.condition = "1";
  assert.equal(transition.CanActivate(0, 0), false);
  assert.deepEqual(transition.GetVariableMask(), { lo: 0, hi: 0 });
  // Carbon refuses without a source: "controller needs to be running when evaluating expressions" (cpp:130-133).
  assert.throws(() => transition.EvaluateExpression("2 + 3"),
    { name: "CjsControllerExpressionEvaluateError", message: /controller needs to be running when evaluating expressions/ });
  assert.ok(Array.isArray(transition.GetExpressionTermInfo()));
  const source = State("source");
  // CE-445, fixed: Carbon compiles against the machine untested (cpp:44-48); ours leaves the condition empty.
  transition.Link(source);
  assert.equal(transition.CanActivate(0, 0), false);
  assert.equal(transition.GetSource(), source);
  assert.equal(transition.GetDestination(), null);
  assert.equal(source.GetStateMachine(), null);
  // Carbon dereferences the source's machine once a source exists (cpp:116-118); EvaluateExpression refuses (CE-445).
  assert.throws(() => transition.GetExpressionTermInfo(), TypeError);
  assert.throws(() => transition.EvaluateExpression("2 + 3"),
    { name: "CjsControllerExpressionEvaluateError", message: /controller needs to be running when evaluating expressions/ });
  const machine = new Tr2StateMachine(), destination = State("target");
  machine.states.Append(source);
  machine.states.Append(destination);
  source.Link(machine);
  transition.name = "target";
  // ... and without the machine's controller (Tr2ControllerExpression.cpp:546), fixed as CE-445.
  transition.Link(source);
  t.after(() => { transition.Unlink(); source.Unlink(); ExecuteMainThreadActions(); });
  assert.equal(machine.GetController(), null);
  assert.equal(transition.GetDestination(), destination);
  assert.equal(transition.CanActivate(0, 0), false);
  assert.throws(() => transition.EvaluateExpression("2 + 3"),
    { name: "CjsControllerExpressionEvaluateError", message: /controller needs to be running when evaluating expressions/ });
  assert.throws(() => transition.GetExpressionTermInfo(), TypeError);
  transition.Unlink();
  assert.equal(transition.GetSource(), null);
  assert.equal(transition.GetDestination(), null);
  assert.equal(transition.CanActivate(0, 0), false);
});

test("EvaluateExpression compiles in a local evaluator and throws Carbon's error results", t =>
{
  const { transition } = LinkedTransition(t);
  // Tr2StateMachineTransition.cpp:134-146: a local Tr2ControllerExpression bound to the source's state machine.
  assert.equal(transition.EvaluateExpression("alpha + beta"), 2);
  // BLUE_STD_RESULT_VALUE_ERROR with SetExpr's text, the empty expression included (parser/tests/basic.cpp:26).
  for (const expression of ["(", ""])
  {
    assert.throws(() => transition.EvaluateExpression(expression), { name: "CjsControllerExpressionEvaluateError" }, expression);
  }
  assert.deepEqual(transition.GetVariableMask(), { lo: 1, hi: 0 }, "the transition's own evaluator is untouched");
});
