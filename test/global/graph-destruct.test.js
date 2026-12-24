import assert from "node:assert/strict";
import { test } from "node:test";
import { ICjsGraphRoot } from "../../npm/dist/blue/exposure/graph/ICjsGraphRoot.js";
import { CjsGraphState } from "../../npm/dist/blue/exposure/graph/CjsGraphState.js";
import { meta, type } from "../../npm/dist/blue/exposure/index.js";
import { blue } from "../../npm/dist/blue/index.js";

test("Destruct calls the most derived OnDestruct, which reaches its parents through super last, arguments intact", () =>
{
  const calls = [], argument = new Set();
  class Base extends ICjsGraphRoot
  {
    values = [ 1, 2 ];
    OnDestruct(value) { calls.push([ "base", this.values.length, value ]); }
  }
  class Middle extends Base
  {
    OnDestruct(value) { calls.push([ "middle", this.values.length, value ]); super.OnDestruct(value); }
  }
  class Derived extends Middle
  {
    OnDestruct(value) { calls.push([ "derived", this.values.length, value ]); super.OnDestruct(value); }
  }
  meta.define({ name: "DestructBase" })(Base);
  meta.define({ name: "DestructMiddle", inherit: [ Base ] })(Middle);
  meta.define({ name: "DestructDerived", inherit: [ Middle ] })(Derived);
  const object = new Derived();
  object.Destruct(argument);
  assert.deepEqual(calls, [ [ "derived", 2, argument ], [ "middle", 2, argument ], [ "base", 2, argument ] ]);
  assert.deepEqual(object.values, [ 1, 2 ]);
  assert.equal(object.IsDestructed(), true);
  assert.equal("OnDestruct" in ICjsGraphRoot.prototype, false, "the root defines none");
});

test("Destruct runs once: it answers true, moves the state, and a second call answers false", () =>
{
  const calls = [], seen = [];
  class Owner extends ICjsGraphRoot
  {
    OnDestruct(options) { calls.push([ "OnDestruct", options ]); seen.push(this.IsDestructed()); }
  }
  Owner.prototype._Destructor = function () { calls.push("~Owner"); seen.push(this.__cjs.state); };
  meta.define({ name: "OnceOwner" })(Owner);
  const object = new Owner(), options = { reason: "test" };
  assert.equal(object.Destruct(options), true);
  assert.deepEqual(calls, [ [ "OnDestruct", options ], "~Owner" ]);
  assert.deepEqual(seen, [ false, CjsGraphState.State.DESTRUCTED ], "alive while OnDestruct runs, DESTRUCTED while the destructors run");
  assert.equal(object.__cjs.state, CjsGraphState.State.DESTRUCTED);
  assert.equal(object.IsDestructed(), true);

  assert.equal(object.Destruct(options), false);
  assert.equal(blue.desMan.FinalDelete(object), false);
  assert.equal(calls.length, 2, "nothing runs again");
});

test("Destruct reads no answer from OnDestruct: one that returns false still ends", () =>
{
  let destructed = 0;
  class Shared extends ICjsGraphRoot { OnDestruct() { return false; } }
  Shared.prototype._Destructor = function () { destructed++; };
  meta.define({ name: "AnsweringShared" })(Shared);
  const object = new Shared();
  assert.equal(object.Destruct(), true);
  assert.equal(object.IsDestructed(), true);
  assert.equal(destructed, 1);
  assert.equal(object.Destruct(), false);
});

test("an OnDestruct that throws leaves the object alive; a destructor that throws leaves it DESTRUCTED and rethrows", () =>
{
  let fail = true, destructed = 0;
  class Fragile extends ICjsGraphRoot { OnDestruct() { if (fail) throw new Error("hook failure"); } }
  Fragile.prototype._Destructor = function () { destructed++; };
  meta.define({ name: "FragileOwner" })(Fragile);
  const object = new Fragile();
  assert.throws(() => object.Destruct(), /hook failure/);
  assert.equal(object.IsDestructed(), false);
  assert.equal(destructed, 0);
  fail = false;
  assert.equal(object.Destruct(), true, "it can be destructed once the hook succeeds");

  class Broken extends ICjsGraphRoot {}
  Broken.prototype._Destructor = function () { throw new Error("destructor failure"); };
  meta.define({ name: "BrokenOwner" })(Broken);
  const broken = new Broken();
  assert.throws(() => broken.Destruct(), /destructor failure/);
  assert.equal(broken.__cjs.state, CjsGraphState.State.DESTRUCTED, "never left half-destroyed");
  assert.equal(broken.IsDestructed(), true);
  assert.equal(broken.Destruct(), false, "a retry answers false");
});

test("an object with no __cjs field gains no state from FinalDelete, and a re-entrant FinalDelete answers false", () =>
{
  const answers = [];
  class Plain { value = 1; }
  Plain.prototype._Destructor = function () { answers.push(blue.desMan.FinalDelete(this)); };
  meta.define({ name: "StatelessPlain" })(Plain);
  const object = new Plain();
  assert.equal(Object.hasOwn(object, "__cjs"), false);
  assert.equal(blue.desMan.FinalDelete(object), true);
  assert.deepEqual(answers, [ false ]);
  assert.equal(Object.hasOwn(object, "__cjs"), false);
  assert.equal(blue.desMan.FinalDelete(object), false);
});

test("a root has no state until the graph is asked, and IsDestructed reads it without creating one", () =>
{
  class Rooted extends ICjsGraphRoot {}
  meta.define({ name: "DestructStateRooted" })(Rooted);
  const object = new Rooted();
  assert.equal(Object.hasOwn(object, "__cjs"), true);
  assert.equal(object.__cjs, null);
  assert.equal(object.IsDestructed(), false);
  assert.equal(object.__cjs, null);

  const state = object.__cjs ??= new CjsGraphState();
  assert.equal(state.constructor, CjsGraphState);
  assert.equal(object.__cjs, state);
  assert.deepEqual({ ...state }, { state: CjsGraphState.State.ACTIVE, prepared: false, guid: 0, weak: null, wrapper: null, resourceLinks: null, walkCost: 0, pendingIndex: -1 });
  object.GetGuid();
  assert.equal(object.__cjs, state, "one state per object");
  assert.deepEqual(CjsGraphState.State, { INDESTRUCTIBLE: -1, ACTIVE: 0, PENDING: 1, DESTRUCTED: 2 });
  assert.equal(object.IsDestructed(), false);

  state.prepared = true;
  assert.equal(object.IsDestructed(), false, "prepared is apart from the state");
  state.state = CjsGraphState.State.PENDING;
  assert.equal(object.IsDestructed(), false, "a pending object may still be claimed");
  state.state = CjsGraphState.State.INDESTRUCTIBLE;
  assert.equal(object.IsDestructed(), false);
  state.state = CjsGraphState.State.DESTRUCTED;
  assert.equal(object.IsDestructed(), true);
});

test("the runner calls each level's destructor once, derived first, and no OnDestruct", () =>
{
  const calls = [];
  class A {} class B {} class C {}
  class D extends ICjsGraphRoot { OnDestruct() { calls.push("D.OnDestruct"); } }
  A.prototype._Destructor = function (...args) { calls.push([ "~A", this.constructor, args.length ]); };
  meta.define({ name: "RunnerA" })(A);
  meta.define({ name: "RunnerB", inherit: [ A ] })(B);
  C.prototype._Destructor = function () { calls.push("~C"); };
  meta.define({ name: "RunnerC", inherit: [ A ] })(C);
  D.prototype._Destructor = function () { calls.push("~D"); };
  meta.define({ name: "RunnerD", inherit: [ B, C ] })(D);

  const object = new D();
  blue.desMan.FinalDelete(object);
  assert.deepEqual(calls, [ "~D", "~C", [ "~A", D, 0 ] ]);
  assert.equal(object.__cjs.state, CjsGraphState.State.DESTRUCTED);
  assert.equal(object.IsDestructed(), true);

  assert.equal(blue.desMan.FinalDelete(object), false);
  assert.equal(calls.length, 3, "the runner runs once");
});

test("Destruct runs OnDestruct once with the arguments, then every level's destructor with none", () =>
{
  const calls = [];
  class Base extends ICjsGraphRoot { OnDestruct(value) { calls.push([ "Base.OnDestruct", value ]); } }
  class Middle extends Base {}
  class Derived extends Middle { OnDestruct(value) { calls.push([ "Derived.OnDestruct", value ]); super.OnDestruct(value); } }
  Base.prototype._Destructor = function (...args) { calls.push([ "~Base", args.length ]); };
  meta.define({ name: "ChainBase" })(Base);
  meta.define({ name: "ChainMiddle", inherit: [ Base ] })(Middle);
  Derived.prototype._Destructor = function (...args) { calls.push([ "~Derived", args.length ]); };
  meta.define({ name: "ChainDerived", inherit: [ Middle ] })(Derived);
  new Derived().Destruct(7);
  assert.deepEqual(calls, [ [ "Derived.OnDestruct", 7 ], [ "Base.OnDestruct", 7 ], [ "~Derived", 0 ], [ "~Base", 0 ] ]);

  // A class with no OnDestruct anywhere is asked for none.
  class Plain {}
  Plain.prototype._Destructor = function () { calls.push("~Plain"); };
  meta.define({ name: "ChainPlain" })(Plain);
  calls.length = 0;
  blue.desMan._End(new Plain(), 7);
  assert.deepEqual(calls, [ "~Plain" ]);
});

test("diamond and repeated base declarations put every derived hook before shared ancestors", () =>
{
  const calls = [];
  class A {} class B {} class C {} class D {}
  A.prototype._Destructor = function () { calls.push("A"); };
  meta.define({ name: "DestructDiamondA" })(A);
  B.prototype._Destructor = function () { calls.push("B"); };
  meta.define({ name: "DestructDiamondB", inherit: [ A ] })(B);
  C.prototype._Destructor = function () { calls.push("C"); };
  meta.define({ name: "DestructDiamondC", inherit: [ A ] })(C);
  D.prototype._Destructor = function () { calls.push("D"); };
  meta.define({ name: "DestructDiamondD", inherit: [ B, C, B ] })(D);
  blue.desMan.FinalDelete(new D());
  assert.deepEqual(calls, [ "D", "C", "B", "A" ]);
});

test("destructors follow the base list, never the exposure chain or method lookup", () =>
{
  let calls = 0;
  class Parent { _Destructor() { calls++; } }
  class Child extends Parent {}
  class ExposureOnly {}
  ExposureOnly.prototype._Destructor = function () { throw new Error("not ancestry"); };
  meta.define({ name: "DestructExposureOnly" })(ExposureOnly);
  meta.define({ name: "DestructParent" })(Parent);
  meta.define({ name: "DestructItem", inherit: [ Parent ], chainTo: ExposureOnly })(Child);
  blue.desMan.FinalDelete(new Child());
  assert.equal(calls, 1, "Child inherits the method but has no destructor of its own");
});

test("malformed ancestry fails when the record compiles; malformed definitions fail where they are written", () =>
{
  class A {} class B {}
  const onDestruct = () => assert.fail("partial teardown");

  // A base may be defined after the class that lists it; a cycle fails when the record compiles.
  A.prototype._Destructor = onDestruct;
  meta.define({ name: "DestructCycleA", inherit: [ B ] })(A);
  meta.define({ name: "DestructCycleB", inherit: [ A ] })(B);
  assert.throws(() => blue.desMan.FinalDelete(new A()), /cycle/i);
  assert.throws(() => blue.desMan.FinalDelete(new B()), /cycle/i);
});

test("hook errors propagate without releasing an undeclared field", () =>
{
  class Broken { held = { value: 1 }; }
  Broken.prototype._Destructor = function () { throw new Error("hook failure"); };
  meta.define({ name: "DestructBroken" })(Broken);
  const object = new Broken();
  assert.throws(() => blue.desMan.FinalDelete(object), /hook failure/);
  assert.deepEqual(object.held, { value: 1 });
});

test("Destruct leaves an INDESTRUCTIBLE object alone and ends a PENDING one", () =>
{
  const calls = [];
  class Held extends ICjsGraphRoot { OnDestruct() { calls.push("OnDestruct"); } }
  Held.prototype._Destructor = function () { calls.push("~Held"); };
  meta.define({ name: "DestructStateHeld" })(Held);
  class Holder { held = null; }
  meta.decorateField(Holder, "held", type.rootRef(Held));
  meta.define({ name: "DestructStateHolder" })(Holder);

  const kept = new Held();
  blue.desMan.SetIndestructible(kept);
  assert.equal(kept.Destruct(), false);
  assert.equal(kept.__cjs.state, CjsGraphState.State.INDESTRUCTIBLE);
  assert.deepEqual(calls, []);

  const pending = new Held(), holder = new Holder();
  holder.held = pending;
  blue.desMan.DestructItem({ parent: holder, member: "held", item: pending });
  assert.equal(pending.__cjs.state, CjsGraphState.State.PENDING);
  assert.equal(pending.Destruct(), true);
  assert.equal(pending.__cjs.state, CjsGraphState.State.DESTRUCTED);
  assert.deepEqual(calls, [ "OnDestruct", "~Held" ]);
});
