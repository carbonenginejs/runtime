import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { ClassInfoCompile } from "../../src/global/blueexposure/ClassInfoCompile.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { CjsGraph, ICjsGraphRoot, CjsGraphState } from "../../src/global/graph/index.js";
import { meta, type } from "../../src/blue/schema/index.js";

test("Destruct calls the most derived OnDestruct, which reaches its parents through super, arguments intact", () =>
{
  const calls = [], argument = new Set();
  class Base extends ICjsGraphRoot
  {
    values = [ 1, 2 ];
    OnDestruct(value) { calls.push([ "base", this.values.length, value ]); return super.OnDestruct(value); }
  }
  class Middle extends Base
  {
    OnDestruct(value) { calls.push([ "middle", this.values.length, value ]); return super.OnDestruct(value); }
  }
  class Derived extends Middle
  {
    OnDestruct(value) { calls.push([ "derived", this.values.length, value ]); return super.OnDestruct(value); }
  }
  meta.define({ name: "DestructBase", capabilities: [ "destruct" ] })(Base);
  meta.define({ name: "DestructMiddle", capabilities: [ "destruct" ], inherit: [ Base ] })(Middle);
  meta.define({ name: "DestructDerived", capabilities: [ "destruct" ], inherit: [ Middle ] })(Derived);
  const object = new Derived();
  object.Destruct(argument);
  assert.deepEqual(calls, [ [ "derived", 2, argument ], [ "middle", 2, argument ], [ "base", 2, argument ] ]);
  assert.deepEqual(object.values, [ 1, 2 ]);
  assert.equal(object.IsDestructed(), true);
  assert.equal(new Base().OnDestruct(), true, "the root's own OnDestruct answers true");
});

test("Destruct runs once: it answers true, moves the state, and a second call answers false", () =>
{
  const calls = [], seen = [];
  class Owner extends ICjsGraphRoot
  {
    OnDestruct(options) { calls.push([ "OnDestruct", options ]); seen.push(this.IsDestructed()); return super.OnDestruct(options); }
  }
  Owner.prototype._Destructor = function () { calls.push("~Owner"); seen.push(this.__cjs.state); };
  meta.define({ name: "OnceOwner", capabilities: [ "destruct" ] })(Owner);
  const object = new Owner(), options = { reason: "test" };
  assert.equal(object.Destruct(options), true);
  assert.deepEqual(calls, [ [ "OnDestruct", options ], "~Owner" ]);
  assert.deepEqual(seen, [ false, CjsGraphState.State.DESTRUCTING ], "alive while OnDestruct runs, DESTRUCTING while the destructors run");
  assert.equal(object.__cjs.state, CjsGraphState.State.DESTRUCTED);
  assert.equal(object.IsDestructed(), true);

  assert.equal(object.Destruct(options), false);
  assert.equal(CjsGraph.destruct(object), false);
  assert.equal(calls.length, 2, "nothing runs again");
});

test("an OnDestruct that answers false refuses: no state changes and no destructor runs", () =>
{
  let destructed = 0, refuse = true;
  class Shared extends ICjsGraphRoot { OnDestruct(options) { return refuse ? false : super.OnDestruct(options); } }
  Shared.prototype._Destructor = function () { destructed++; };
  meta.define({ name: "RefusingShared", capabilities: [ "destruct" ] })(Shared);
  const object = new Shared();
  assert.equal(object.Destruct(), false);
  assert.equal(object.Destruct(), false);
  assert.equal(object.__cjs, null, "a refusal creates no state");
  assert.equal(object.IsDestructed(), false);
  assert.equal(destructed, 0);

  // Its manager still ends it through the runner, and the graph does once nothing refuses.
  CjsGraph.finalDelete(object);
  assert.equal(destructed, 1);
  refuse = false;
  assert.equal(object.Destruct(), true);
  assert.equal(destructed, 2);
});

test("only an answer of exactly false refuses", () =>
{
  let destructed = 0;
  class Quiet extends ICjsGraphRoot { OnDestruct() {} }
  Quiet.prototype._Destructor = function () { destructed++; };
  meta.define({ name: "QuietOwner", capabilities: [ "destruct" ] })(Quiet);
  assert.equal(new Quiet().Destruct(), true);
  assert.equal(destructed, 1);
});

test("an OnDestruct that throws leaves the object alive; a destructor that throws leaves it DESTRUCTED and rethrows", () =>
{
  let fail = true, destructed = 0;
  class Fragile extends ICjsGraphRoot { OnDestruct(options) { if (fail) throw new Error("hook failure"); return super.OnDestruct(options); } }
  Fragile.prototype._Destructor = function () { destructed++; };
  meta.define({ name: "FragileOwner", capabilities: [ "destruct" ] })(Fragile);
  const object = new Fragile();
  assert.throws(() => object.Destruct(), /hook failure/);
  assert.equal(object.IsDestructed(), false);
  assert.equal(destructed, 0);
  fail = false;
  assert.equal(object.Destruct(), true, "it can be destructed once the hook succeeds");

  class Broken extends ICjsGraphRoot {}
  Broken.prototype._Destructor = function () { throw new Error("destructor failure"); };
  meta.define({ name: "BrokenOwner", capabilities: [ "destruct" ] })(Broken);
  const broken = new Broken();
  assert.throws(() => broken.Destruct(), /destructor failure/);
  assert.equal(broken.__cjs.state, CjsGraphState.State.DESTRUCTED, "never left half-destroyed");
  assert.equal(broken.IsDestructed(), true);
  assert.equal(broken.Destruct(), false, "a retry answers false");
});

test("an object with no __cjs field gains its state on Destruct, and a re-entrant Destruct answers false", () =>
{
  const answers = [];
  class Plain { value = 1; }
  Plain.prototype._Destructor = function () { answers.push(CjsGraph.destruct(this)); };
  meta.define({ name: "StatelessPlain", capabilities: [ "destruct" ] })(Plain);
  const object = new Plain();
  assert.equal(Object.hasOwn(object, "__cjs"), false);
  assert.equal(CjsGraph.destruct(object), true);
  assert.deepEqual(answers, [ false ]);
  assert.equal(object.__cjs.state, CjsGraphState.State.DESTRUCTED);
  assert.equal(CjsGraph.destruct(object), false);
});

test("a root has no state until the graph is asked, and IsDestructed reads it without creating one", () =>
{
  class Rooted extends ICjsGraphRoot {}
  meta.define({ name: "DestructStateRooted", capabilities: [ "destruct" ] })(Rooted);
  const object = new Rooted();
  assert.equal(Object.hasOwn(object, "__cjs"), true);
  assert.equal(object.__cjs, null);
  assert.equal(object.IsDestructed(), false);
  assert.equal(object.__cjs, null);

  const state = CjsGraph.getState(object);
  assert.equal(state.constructor, CjsGraphState);
  assert.equal(object.__cjs, state);
  assert.equal(CjsGraph.getState(object), state, "one state per object");
  assert.deepEqual({ ...state }, { state: CjsGraphState.State.ALIVE, prepared: false, guid: 0, weak: null, wrapper: null });
  assert.deepEqual(CjsGraphState.State, { ALIVE: 0, DESTRUCTING: 1, DESTRUCTED: 2 });
  assert.equal(object.IsDestructed(), false);

  state.prepared = true;
  assert.equal(object.IsDestructed(), false, "prepared is apart from the state");
  state.state = CjsGraphState.State.DESTRUCTING;
  assert.equal(object.IsDestructed(), true);
  state.state = CjsGraphState.State.DESTRUCTED;
  assert.equal(object.IsDestructed(), true);
});

test("the runner calls each level's destructor once, derived first, and no OnDestruct", () =>
{
  const calls = [];
  class A {} class B {} class C {}
  class D extends ICjsGraphRoot { OnDestruct(options) { calls.push("D.OnDestruct"); return super.OnDestruct(options); } }
  A.prototype._Destructor = function (...args) { calls.push([ "~A", this.constructor, args.length ]); };
  meta.define({ name: "RunnerA", capabilities: [ "destruct" ] })(A);
  meta.define({ name: "RunnerB", capabilities: [ "destruct" ], inherit: [ A ] })(B);
  C.prototype._Destructor = function () { calls.push("~C"); };
  meta.define({ name: "RunnerC", capabilities: [ "destruct" ], inherit: [ A ] })(C);
  D.prototype._Destructor = function () { calls.push("~D"); };
  meta.define({ name: "RunnerD", capabilities: [ "destruct" ], inherit: [ B, C ] })(D);

  const object = new D();
  CjsGraph.finalDelete(object);
  assert.deepEqual(calls, [ "~D", "~C", [ "~A", D, 0 ] ]);
  assert.equal(object.__cjs, null, "the runner creates and sets no state");
  assert.equal(object.IsDestructed(), false);

  CjsGraph.finalDelete(object);
  assert.equal(calls.length, 6, "the runner keeps no record of having run");
  assert.doesNotThrow(() => CjsGraph.finalDelete({}), "an object whose class has no record has no destructor to run");
});

test("Destruct runs OnDestruct once with the arguments, then every level's destructor with none", () =>
{
  const calls = [];
  class Base extends ICjsGraphRoot { OnDestruct(value) { calls.push([ "Base.OnDestruct", value ]); return super.OnDestruct(value); } }
  class Middle extends Base {}
  class Derived extends Middle { OnDestruct(value) { calls.push([ "Derived.OnDestruct", value ]); return super.OnDestruct(value); } }
  Base.prototype._Destructor = function (...args) { calls.push([ "~Base", args.length ]); };
  meta.define({ name: "ChainBase", capabilities: [ "destruct" ] })(Base);
  meta.define({ name: "ChainMiddle", capabilities: [ "destruct" ], inherit: [ Base ] })(Middle);
  Derived.prototype._Destructor = function (...args) { calls.push([ "~Derived", args.length ]); };
  meta.define({ name: "ChainDerived", capabilities: [ "destruct" ], inherit: [ Middle ] })(Derived);
  new Derived().Destruct(7);
  assert.deepEqual(calls, [ [ "Derived.OnDestruct", 7 ], [ "Base.OnDestruct", 7 ], [ "~Derived", 0 ], [ "~Base", 0 ] ]);

  // A class with no OnDestruct anywhere is asked for none.
  class Plain {}
  Plain.prototype._Destructor = function () { calls.push("~Plain"); };
  meta.define({ name: "ChainPlain", capabilities: [ "destruct" ] })(Plain);
  calls.length = 0;
  CjsGraph.destruct(new Plain(), 7);
  assert.deepEqual(calls, [ "~Plain" ]);
});

test("a destructor is a function or null, and a lifetime record keeps it", () =>
{
  const calls = [];
  class Owner {} class Late {}
  assert.throws(() => CjsGraph.defineLifetime(Owner, { name: "DestructorOwner", destructor: true }), /destructor must be a function or null/);

  const destructor = function() { calls.push("~Owner"); };
  const info = CjsGraph.defineLifetime(Owner, { name: "DestructorOwner", destructor });
  assert.equal(CjsGraph.defineLifetime(Owner, { name: "DestructorOwner", destructor }), info);
  CjsGraph.finalDelete(new Owner());

  // A destructor that arrives later replaces the cached levels.
  CjsGraph.defineLifetime(Late, { name: "DestructorLate" });
  const late = new Late();
  CjsGraph.finalDelete(late);
  CjsGraph.defineLifetime(Late, { name: "DestructorLate", bases: [ Owner ], destructor() { calls.push("~Late"); } });
  CjsGraph.finalDelete(late);
  assert.deepEqual(calls, [ "~Owner", "~Late", "~Owner" ]);
});

test("an object with no __cjs field is not destructed, and asking adds nothing to it", () =>
{
  const plain = Object.seal({ value: 1 });
  assert.equal(CjsGraph.isDestructed(plain), false);
  assert.equal(Object.hasOwn(plain, "__cjs"), false);
});

test("diamond and repeated base declarations put every derived hook before shared ancestors", () =>
{
  const calls = [];
  class A {} class B {} class C {} class D {}
  A.prototype._Destructor = function () { calls.push("A"); };
  meta.define({ name: "DestructDiamondA", capabilities: [ "destruct" ] })(A);
  B.prototype._Destructor = function () { calls.push("B"); };
  meta.define({ name: "DestructDiamondB", capabilities: [ "destruct" ], inherit: [ A ] })(B);
  C.prototype._Destructor = function () { calls.push("C"); };
  meta.define({ name: "DestructDiamondC", capabilities: [ "destruct" ], inherit: [ A ] })(C);
  D.prototype._Destructor = function () { calls.push("D"); };
  meta.define({ name: "DestructDiamondD", capabilities: [ "destruct" ], inherit: [ B, C, B ] })(D);
  CjsGraph.destruct(new D());
  assert.deepEqual(calls, [ "D", "C", "B", "A" ]);
});

test("destructors follow the base list, never the exposure chain or method lookup", () =>
{
  let calls = 0;
  class Parent { _Destructor() { calls++; } }
  class Child extends Parent {}
  class ExposureOnly {}
  ExposureOnly.prototype._Destructor = function () { throw new Error("not ancestry"); };
  meta.define({ name: "DestructExposureOnly", capabilities: [ "destruct" ] })(ExposureOnly);
  meta.define({ name: "DestructParent", capabilities: [ "destruct" ] })(Parent);
  meta.define({ name: "DestructChild", capabilities: [ "destruct" ], inherit: [ Parent ], chainTo: ExposureOnly })(Child);
  CjsGraph.destruct(new Child());
  assert.equal(calls, 1, "Child inherits the method but has no destructor of its own");
});

test("malformed ancestry fails when the record compiles; malformed definitions fail where they are written", () =>
{
  class A {} class B {}
  const onDestruct = () => assert.fail("partial teardown");

  // A base may be defined after the class that lists it; a cycle fails when the record compiles.
  A.prototype._Destructor = onDestruct;
  meta.define({ name: "DestructCycleA", capabilities: [ "destruct" ], inherit: [ B ] })(A);
  meta.define({ name: "DestructCycleB", capabilities: [ "destruct" ], inherit: [ A ] })(B);
  assert.throws(() => CjsGraph.destruct(new A()), /cycle/i);
  assert.throws(() => CjsGraph.destruct(new B()), /cycle/i);

  assert.throws(() => CjsGraph.defineLifetime(B, { onDestruct: null }), /not a definition key/);
});

test("destruct is a declared capability: it passes down the base list and nowhere else", () =>
{
  const calls = [];
  class Root {} class Below extends Root {} class Beside {} class Chained {}
  meta.define({ name: "CapabilityRoot", capabilities: [ "destruct" ] })(Root);
  Below.prototype._Destructor = function () { calls.push("~Below"); };
  meta.define({ name: "CapabilityBelow", inherit: [ Root ] })(Below);
  Beside.prototype._Destructor = function () { calls.push("~Beside"); };
  meta.define({ name: "CapabilityBeside" })(Beside);
  Chained.prototype._Destructor = function () { calls.push("~Chained"); };
  meta.define({ name: "CapabilityChained", chainTo: Root })(Chained);

  assert.equal(CjsGraph.destruct(new Below()), true, "a class below the declaring one has it");
  assert.throws(() => CjsGraph.destruct(new Beside()), /CapabilityBeside does not declare the destruct capability/);
  assert.throws(() => CjsGraph.destruct(new Chained()), /CapabilityChained does not declare/, "the exposure chain passes no destruct");
  assert.throws(() => CjsGraph.destruct({}), /does not declare the destruct capability/, "nor does an object with no record");
  assert.deepEqual(calls, [ "~Below" ], "a refused call runs nothing");

  // The runner checks no capability.
  CjsGraph.finalDelete(new Beside());
  assert.deepEqual(calls, [ "~Below", "~Beside" ]);

  class Bad {} class NotAList {} class Unknown {} class Twice {}
  assert.throws(() => meta.define({ name: "CapabilityNotAList", capabilities: "destruct" })(NotAList), /capabilities is a list/);
  assert.throws(() => meta.define({ name: "CapabilityUnknown", capabilities: [ "fly" ] })(Unknown), /unknown capability fly/);
  assert.throws(() => meta.define({ name: "CapabilityTwice", capabilities: [ "destruct", "destruct" ] })(Twice), /listed twice/);
  assert.throws(() => CjsGraph.defineLifetime(Bad, { capabilities: [ "fly" ] }), /unknown capability fly/);
  assert.deepEqual(Object.values(ClassInfoCompile.Capability), [ "destruct" ], "values and events were read by nothing, and went");
});

test("hook errors propagate without introducing automatic member release", () =>
{
  class Broken { held = { value: 1 }; }
  Broken.prototype._Destructor = function () { throw new Error("hook failure"); };
  meta.define({ name: "DestructBroken", capabilities: [ "destruct" ] })(Broken);
  const object = new Broken();
  assert.throws(() => CjsGraph.destruct(object), /hook failure/);
  assert.deepEqual(object.held, { value: 1 });
});

test("a lifetime-only record is no class the graph walks", () =>
{
  const calls = [];
  class Owner { value = 3; }
  CjsGraph.defineLifetime(Owner, { name: "LifetimeOnly", destructor() { calls.push(this.value); } });
  assert.equal(CjsGraph.isDefined(Owner), false);
  assert.throws(() => CjsGraph.getClassInfo(Owner), /Unknown graph class/);
  CjsGraph.finalDelete(new Owner());
  assert.deepEqual(calls, [ 3 ]);
});
