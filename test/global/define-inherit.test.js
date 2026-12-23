import assert from "node:assert/strict";
import { test } from "node:test";

import { meta, be } from "../../npm/dist/blue/exposure/index.js";
import { blue } from "../../npm/dist/blue/index.js";
import { BeClasses, getClassRegistrationRevision } from "../../npm/dist/blue/exposure/registry.js";
import "../../npm/dist/blue/exposure/BlueClasses.js"; // BlueClasses.initialize sets BeClasses.
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { isAbstractMethod } from "../../npm/dist/blue/exposure/abstract.js";

// A bag's `inherit` is Carbon's C++ base list: the define records it on the class's record, which BeClasses.DynamicCast
// answers from. A bag adds no behavior: JavaScript extends and explicit methods supply it.
// These tests keep the cast record separate from the actual prototype contract.

test("cast follows the bag's bases transitively while its interfaces stay distinct", () =>
{
  class Leaf {}
  class Middle {}
  class MappedOnly {}
  class Concrete {}
  meta.interface("LiveCastMappedOnly")(MappedOnly);
  meta.define({ name: "LiveCastMiddle", inherit: [ Leaf ] })(Middle);
  meta.define({ name: "LiveCastConcrete", inherit: [ Middle ], interfaces: [ MappedOnly ] })(Concrete);
  const value = new Concrete();
  assert.equal(BeClasses.DynamicCast(value, Leaf), value);
  assert.equal(BeClasses.DynamicCast(value, MappedOnly), null);
  assert.deepEqual(ClassInfo.getData(Concrete).interfaceTable, [ "IRoot", "LiveCastConcrete", "LiveCastMappedOnly" ]);
});

test("casting during a walk preserves its revision, but a definition invalidates it", () =>
{
  class Root {}
  class Parent {}
  class Child extends Parent {}
  class First {}
  class Other {}
  meta.define({ name: "LiveCastTraversalRoot" })(Root);
  meta.define({ name: "LiveCastTraversalParent", inherit: [ First ] })(Parent);
  const child = new Child(), root = new Root(), revision = ClassInfo._revision, registrations = getClassRegistrationRevision();
  assert.equal(blue.traversal.Traverse(root, () => { assert.equal(BeClasses.DynamicCast(child, First), child); }), 1);
  assert.equal(ClassInfo._revision, revision);
  assert.equal(ClassInfo.getData(Child), null, "a lookup never makes a record for the undeclared subclass");
  meta.define({ name: "LiveCastTraversalOther" })(Other);
  assert.equal(ClassInfo._revision, revision, "a new class changes no built record");
  assert.ok(getClassRegistrationRevision() > registrations, "its registration moves the registry's revision, which plans read");
});

class Contract
{
  Ping() { return "contract-ping"; }

  Shared() { return "contract-shared"; }

  get Value() { return "contract-value"; }
}

class DerivedContract extends Contract
{
  Extra() { return "derived-extra"; }
}

class Base
{
  Shared() { return "base-shared"; }

  Own() { return "base-own"; }
}

test("a bag records bases without adding their methods or accessors", () =>
{
  class Thing extends Base {}
  const own = Object.getOwnPropertyDescriptors(Thing.prototype);
  meta.define({ name: "InheritRecordsOnly", inherit: [ Contract ] })(Thing);
  assert.deepEqual(Object.getOwnPropertyDescriptors(Thing.prototype), own);
  assert.equal("Ping" in Thing.prototype, false);
  assert.equal("Value" in Thing.prototype, false);
  assert.equal(BeClasses.DynamicCast(new Thing(), Contract).constructor, Thing);
});

test("the extends chain keeps its own member", () =>
{
  class Thing extends Base {}
  meta.define({ name: "InheritExtendsWins", inherit: [ Contract ] })(Thing);

  const thing = new Thing();
  assert.equal(thing.Shared(), "base-shared", "a member the base answers keeps its own");
  assert.equal(thing.Own(), "base-own", "the base is otherwise untouched");
});

test("the class keeps its own member", () =>
{
  class Thing extends Base
  {
    Ping() { return "own-ping"; }
  }
  meta.define({ name: "InheritOwnWins", inherit: [ Contract ] })(Thing);

  assert.equal(new Thing().Ping(), "own-ping");
});

test("the extends slot is not consumed and no intermediate class is minted", () =>
{
  class Thing extends Base {}
  meta.define({ name: "InheritNoIntermediate", inherit: [ Contract ] })(Thing);

  const thing = new Thing();
  assert.ok(thing instanceof Base, "the real base survives");
  assert.equal(Object.getPrototypeOf(Thing), Base, "no anonymous intermediate constructor");
});

test("an explicit delegation selects its base and preserves receiver, arguments and result", () =>
{
  const result = {};
  class First
  {
    Ping(...args) { assert.equal(this, thing); assert.deepEqual(args, [ 0, null ]); return result; }
  }
  class Second { Ping() { throw new Error("Wrong base"); } }
  class Thing extends Base
  {
    Ping(first, second) { return First.prototype.Ping.call(this, first, second); }
  }
  meta.define({ name: "ExplicitBaseSelection", inherit: [ Second, First ] })(Thing);
  const thing = new Thing();
  assert.equal(thing.Ping(0, null), result);
  assert.equal(BeClasses.DynamicCast(thing, First), thing);
  assert.equal(BeClasses.DynamicCast(thing, Second), thing);
});

test("an explicit delegation can reach a secondary base's existing ancestor", () =>
{
  class Thing extends Base
  {
    Ping() { return DerivedContract.prototype.Ping.call(this); }
    Extra() { return DerivedContract.prototype.Extra.call(this); }
  }
  meta.define({ name: "ExplicitBaseChain", inherit: [ DerivedContract ] })(Thing);
  assert.equal(new Thing().Extra(), "derived-extra");
  assert.equal(new Thing().Ping(), "contract-ping");
});

test("the define preserves an explicitly declared accessor", () =>
{
  class Thing extends Base
  {
    get Value() { return Reflect.get(Contract.prototype, "Value", this); }
  }
  const descriptor = Object.getOwnPropertyDescriptor(Thing.prototype, "Value");
  meta.define({ name: "ExplicitBaseAccessor", inherit: [ Contract ] })(Thing);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Thing.prototype, "Value"), descriptor);
  assert.equal(new Thing().Value, "contract-value");
});

test("Object.prototype members and the constructor are never copied", () =>
{
  class Thing extends Base {}
  meta.define({ name: "InheritObjectMembers", inherit: [ Contract ] })(Thing);

  for (const name of [ "toString", "hasOwnProperty", "valueOf" ])
    assert.equal(Object.hasOwn(Thing.prototype, name), false, `${name} must not be copied`);
  assert.equal(Thing.prototype.constructor, Thing, "the constructor is never rebound");
});

test("no brand is installed", () =>
{
  class Thing extends Base {}
  meta.define({ name: "InheritNoBrand", inherit: [ Contract ] })(Thing);

  assert.equal(Object.getOwnPropertySymbols(Thing.prototype).length, 0);
  assert.equal(new Thing() instanceof Contract, false);
});

test("a base's teardown hooks are not copied", () =>
{
  class Second
  {
    _Destructor() {}

    OnDestruct() {}

    Other() { return "second-other"; }
  }

  class Thing {}
  meta.define({ name: "InheritTeardown", inherit: [ Second ] })(Thing);

  assert.equal("Other" in Thing.prototype, false);
  assert.equal("_Destructor" in Thing.prototype, false);
  assert.equal("OnDestruct" in Thing.prototype, false);
});

test("the define refuses a base that is not a class, and keeps no record", () =>
{
  for (const value of [ null, {}, () => {} ])
  {
    class Thing {}
    assert.throws(() => meta.define({ name: "InheritRefused", inherit: [ Contract, value ] })(Thing),
      /InheritRefused: inherit\[1\] is not a class\./);
    assert.equal(ClassInfo.getData(Thing), null);
  }

  class Target {}
  assert.throws(() => be.define({ name: "InheritRefusedTarget", inherit: [ Contract ] })(() => {}, { kind: "method" }),
    /An exposure bag decorates a class/);
  assert.equal(ClassInfo.getData(Target), null);
});

test("an explicit abstract declaration keeps its installed thrower", () =>
{
  class IThing { Noopy() {} Pure() {} }
  meta.decorateMethod(IThing, "Pure", meta.abstract);
  class Impl
  {
    Noopy() { return IThing.prototype.Noopy.call(this); }
    Pure() {}
  }
  meta.decorateMethod(Impl, "Pure", meta.abstract);
  const pure = Impl.prototype.Pure;
  be.define({ name: "ExplicitAbstractImpl", inherit: [ IThing ] })(Impl);
  assert.equal(Impl.prototype.Pure, pure);
  assert.equal(isAbstractMethod(pure), true);
  assert.throws(() => new Impl().Pure(), /must be implemented/);
  assert.equal(isAbstractMethod(Impl.prototype.Noopy), false);
  assert.equal(new Impl().Noopy(), undefined);
});

test("cast answers for a class whose bag names the base", () =>
{
  class Thing extends Base {}
  meta.define({ name: "CastComposedThing", inherit: [ Contract ] })(Thing);

  const thing = new Thing();
  assert.equal(BeClasses.DynamicCast(thing, Contract), thing);
});

test("cast returns null for a base the bag does not name", () =>
{
  class Other { Nope() {} }
  class Thing extends Base {}
  meta.define({ name: "CastNotComposedThing", inherit: [ Contract ] })(Thing);

  assert.equal(BeClasses.DynamicCast(new Thing(), Other), null);
});

test("cast answers for a subclass that has no define of its own", () =>
{
  class Thing extends Base {}
  meta.define({ name: "CastSubclassThing", inherit: [ Contract ] })(Thing);
  class Sub extends Thing {}

  const sub = new Sub();
  assert.equal(BeClasses.DynamicCast(sub, Contract), sub, "the nearest record answers");
});

test("a subclass's bases do not reach back into its parent", () =>
{
  class Other { Only() { return "other-only"; } }

  class Parent extends Base {}
  meta.define({ name: "CastReachParent", inherit: [ Contract ] })(Parent);

  class Child extends Parent {}
  meta.define({ name: "CastReachChild", inherit: [ Other ] })(Child);

  assert.ok(BeClasses.DynamicCast(new Child(), Other), "the child has both");
  assert.ok(BeClasses.DynamicCast(new Child(), Contract), "including the inherited one");
  assert.equal(BeClasses.DynamicCast(new Parent(), Other), null, "the parent is unchanged");
});

test("cast falls back to instanceof, so brand contracts still answer", () =>
{
  const BRAND = Symbol("brand");

  class Branded
  {
    static [Symbol.hasInstance](value) { return value !== null && value !== undefined && value[BRAND] === true; }
  }

  const branded = { [BRAND]: true };
  assert.equal(BeClasses.DynamicCast(branded, Branded), branded);
});

test("cast falls back to ordinary extends lineage", () =>
{
  class Thing extends Base {}
  const thing = new Thing();

  assert.equal(BeClasses.DynamicCast(thing, Base), thing);
});

test("cast is null-safe and refuses a non-contract", () =>
{
  assert.equal(BeClasses.DynamicCast(null, Contract), null);
  assert.equal(BeClasses.DynamicCast(undefined, Contract), null);
  assert.throws(() => BeClasses.DynamicCast({}, null), TypeError);
});

test("a named base casts through its own bases, as dynamic_cast walks them", () =>
{
  // Carbon names one base and means the chain: something deriving from
  // ITriEffectTextureParameter casts to ITriEffectResourceParameter and to
  // ITriEffectParameter as well (Tr2Effect.cpp:914-925, :1930).
  class IBase { Alpha() {} }
  class IMid extends IBase { Beta() {} }
  class ILeaf extends IMid { Gamma() {} }
  class Impl {}

  meta.define({ name: "DeclaredBaseImpl", inherit: [ ILeaf ] })(Impl);

  const impl = new Impl();

  assert.equal("Alpha" in impl, false, "casts do not install behavior");
  assert.equal("Beta" in impl, false);
  assert.equal("Gamma" in impl, false);

  assert.equal(BeClasses.DynamicCast(impl, ILeaf), impl);
  assert.equal(BeClasses.DynamicCast(impl, IMid), impl, "the middle base answers");
  assert.equal(BeClasses.DynamicCast(impl, IBase), impl, "and so does the root");

  // The walk stops before Object, so an unrelated class is still refused.
  class Unrelated {}
  assert.equal(BeClasses.DynamicCast(impl, Unrelated), null);
});

test("a CONCRETE ancestor of a base casts too, because Carbon really derives that way", () =>
{
  // A base's own parent may be concrete: EveChildExplosion derives from
  // EveChildContainer (EveChildExplosion.h:18-19), which derives from
  // EveSpaceObjectChild (EveChildContainer.h:33-34), so
  // `dynamic_cast<EveSpaceObjectChild*>` on an explosion really succeeds and
  // the walk does not stop at the first non-interface.
  class ConcreteBase { Heavy() {} }
  class IFace extends ConcreteBase { Verb() {} }
  class Impl {}

  meta.define({ name: "ConcreteAncestorImpl", inherit: [ IFace ] })(Impl);

  const impl = new Impl();
  assert.equal("Heavy" in impl, false, "a concrete base in the bag installs no methods");
  assert.equal("Verb" in impl, false);

  assert.equal(BeClasses.DynamicCast(impl, IFace), impl);
  assert.equal(BeClasses.DynamicCast(impl, ConcreteBase), impl, "and it is castable to the concrete base");
});

test("a define's base list reaches its bases' own, with no destructor", () =>
{
  class Leaf {}
  class Middle {}
  class Concrete {}
  meta.define({ name: "DirectCompositionMiddle", inherit: [ Leaf ] })(Middle);
  meta.define({ name: "DirectCompositionConcrete", inherit: [ Middle ] })(Concrete);
  const info = ClassInfo.ready(ClassInfo.getData(Concrete));
  assert.ok(info.compiled.bases.includes(Middle));
  assert.ok(info.compiled.bases.includes(Leaf));
  // Every defined class has a lifetime, which carries its member release; this one has no destructor of its own.
  assert.equal(info.lifetime.destructor, null);
});

test("a base cycle fails when the record compiles", () =>
{
  class First { FirstOnly() {} }
  class Second { SecondOnly() {} }
  meta.define({ name: "CycleFirst", inherit: [ Second ] })(First);
  meta.define({ name: "CycleSecond", inherit: [ First ] })(Second);
  assert.throws(() => BeClasses.DynamicCast(new Second(), First), /cycl/i);
});

test("a bag's inherit gives the transitive base facts", () =>
{
  class Leaf {}
  class Middle {}
  class Bag {}
  meta.define({ name: "ComposeClosureMiddle", inherit: [ Leaf ] })(Middle);
  be.define({ name: "ComposeClosureBag", inherit: [ Middle ] })(Bag);
  const bag = ClassInfo.ready(ClassInfo.getData(Bag));
  assert.deepEqual(bag.compiled.bases, [ Middle, Leaf ]);
});
