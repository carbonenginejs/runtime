import assert from "node:assert/strict";
import { test } from "node:test";

import { meta, be } from "#schema";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { isAbstractMethod } from "../../src/global/blueexposure/abstract.js";

// A bag's `inherit` is Carbon's C++ base list: the define records it on the class's record, which CjsGraph.cast
// answers from, and copies each base's members onto the class (ClassInfo.inheritMembers). JavaScript has one `extends`
// slot, so these pin what a second base gives.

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
  assert.equal(CjsGraph.cast(value, Leaf), value);
  assert.equal(CjsGraph.cast(value, MappedOnly), null);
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
  const child = new Child(), root = new Root(), revision = CjsGraph._revision;
  assert.equal(CjsGraph.traverse(root, () => { assert.equal(CjsGraph.cast(child, First), child); }), 1);
  assert.equal(CjsGraph._revision, revision);
  assert.equal(ClassInfo.getData(Child), null, "a lookup never makes a record for the undeclared subclass");
  assert.throws(() => CjsGraph.traverse(root, () => {
    meta.define({ name: "LiveCastTraversalOther" })(Other);
  }), /Graph declarations changed during traversal/);
  assert.ok(CjsGraph._revision > revision);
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

test("a base's members are copied onto the prototype", () =>
{
  class Thing extends Base {}
  meta.define({ name: "InheritCopiesMembers", inherit: [ Contract ] })(Thing);

  assert.equal(new Thing().Ping(), "contract-ping");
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

test("two bases give their members in the bag's order, the first winning", () =>
{
  class Other
  {
    Ping() { return "other-ping"; }

    Only() { return "other-only"; }
  }

  class Thing extends Base {}
  meta.define({ name: "InheritTwoBases", inherit: [ Contract, Other ] })(Thing);

  const thing = new Thing();
  assert.equal(thing.Ping(), "contract-ping", "the first base wins");
  assert.equal(thing.Only(), "other-only", "the second still gives what is absent");
});

test("a base's own base gives its members too, as a C++ base list does", () =>
{
  class Thing extends Base {}
  meta.define({ name: "InheritBaseChain", inherit: [ DerivedContract ] })(Thing);

  const thing = new Thing();
  assert.equal(thing.Extra(), "derived-extra");
  assert.equal(thing.Ping(), "contract-ping", "from the base's own base");
});

test("accessors are copied as accessors, not as their resolved value", () =>
{
  class Thing extends Base {}
  meta.define({ name: "InheritAccessors", inherit: [ Contract ] })(Thing);

  const descriptor = Object.getOwnPropertyDescriptor(Thing.prototype, "Value");
  assert.equal(typeof descriptor.get, "function");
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

    OnDestruct() { return true; }

    Other() { return "second-other"; }
  }

  class Thing {}
  meta.define({ name: "InheritTeardown", inherit: [ Second ] })(Thing);

  assert.equal(new Thing().Other(), "second-other");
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

test("a copied member keeps what the base declared about it", () =>
{
  // Carbon's interfaces are not uniform: IBlueResManNotifications declares
  // both callbacks with an EMPTY BODY (IBlueResMan.h:28,31) while other
  // interfaces leave methods pure virtual. A member is abstract on the class
  // only when its body is the generated thrower.
  class IThing { Noopy() {} Pure() {} Undeclared() {} }
  meta.decorateMethod(IThing, "Noopy", meta.noop);
  meta.decorateMethod(IThing, "Pure", meta.abstract);

  class Impl {}
  be.define({ name: "ComposeKeepsStatusImpl", inherit: [ IThing ] })(Impl);

  assert.equal(isAbstractMethod(Impl.prototype["Pure"]), true);
  assert.equal(isAbstractMethod(Impl.prototype["Noopy"]), false);
  assert.equal(isAbstractMethod(Impl.prototype["Undeclared"]), false, "an empty body Carbon implements is not abstract");
});

test("cast answers for a class whose bag names the base", () =>
{
  class Thing extends Base {}
  meta.define({ name: "CastComposedThing", inherit: [ Contract ] })(Thing);

  const thing = new Thing();
  assert.equal(CjsGraph.cast(thing, Contract), thing);
});

test("cast returns null for a base the bag does not name", () =>
{
  class Other { Nope() {} }
  class Thing extends Base {}
  meta.define({ name: "CastNotComposedThing", inherit: [ Contract ] })(Thing);

  assert.equal(CjsGraph.cast(new Thing(), Other), null);
});

test("cast answers for a subclass that has no define of its own", () =>
{
  class Thing extends Base {}
  meta.define({ name: "CastSubclassThing", inherit: [ Contract ] })(Thing);
  class Sub extends Thing {}

  const sub = new Sub();
  assert.equal(CjsGraph.cast(sub, Contract), sub, "the nearest record answers");
});

test("a subclass's bases do not reach back into its parent", () =>
{
  class Other { Only() { return "other-only"; } }

  class Parent extends Base {}
  meta.define({ name: "CastReachParent", inherit: [ Contract ] })(Parent);

  class Child extends Parent {}
  meta.define({ name: "CastReachChild", inherit: [ Other ] })(Child);

  assert.ok(CjsGraph.cast(new Child(), Other), "the child has both");
  assert.ok(CjsGraph.cast(new Child(), Contract), "including the inherited one");
  assert.equal(CjsGraph.cast(new Parent(), Other), null, "the parent is unchanged");
});

test("cast falls back to instanceof, so brand contracts still answer", () =>
{
  const BRAND = Symbol("brand");

  class Branded
  {
    static [Symbol.hasInstance](value) { return value?.[BRAND] === true; }
  }

  const branded = { [BRAND]: true };
  assert.equal(CjsGraph.cast(branded, Branded), branded);
});

test("cast falls back to ordinary extends lineage", () =>
{
  class Thing extends Base {}
  const thing = new Thing();

  assert.equal(CjsGraph.cast(thing, Base), thing);
});

test("cast is null-safe and refuses a non-contract", () =>
{
  assert.equal(CjsGraph.cast(null, Contract), null);
  assert.equal(CjsGraph.cast(undefined, Contract), null);
  assert.throws(() => CjsGraph.cast({}, null), TypeError);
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

  assert.equal(typeof impl.Alpha, "function", "members came from the whole chain");
  assert.equal(typeof impl.Beta, "function");
  assert.equal(typeof impl.Gamma, "function");

  assert.equal(CjsGraph.cast(impl, ILeaf), impl);
  assert.equal(CjsGraph.cast(impl, IMid), impl, "the middle base answers");
  assert.equal(CjsGraph.cast(impl, IBase), impl, "and so does the root");

  // The walk stops before Object, so an unrelated class is still refused.
  class Unrelated {}
  assert.equal(CjsGraph.cast(impl, Unrelated), null);
});

test("a CONCRETE ancestor of a base casts too, because Carbon really derives that way", () =>
{
  // IEveSpaceObjectAttachment, IEveSpaceObjectChild and IEveFiringEffectElement
  // extend EveEntity; ITr2FroxelFogSettings and IEveLineSetPath extend
  // EveChildTransform; IEveSmartLightGroupAttributeModifier extends
  // EveSmartLightBaseAttributeModifier. `dynamic_cast<EveEntity*>` really
  // succeeds, so the walk does not stop at the first non-interface.
  class ConcreteBase { Heavy() {} }
  class IFace extends ConcreteBase { Verb() {} }
  class Impl {}

  meta.define({ name: "ConcreteAncestorImpl", inherit: [ IFace ] })(Impl);

  const impl = new Impl();
  assert.equal(typeof impl.Heavy, "function", "the concrete base's members arrive");
  assert.equal(typeof impl.Verb, "function");

  assert.equal(CjsGraph.cast(impl, IFace), impl);
  assert.equal(CjsGraph.cast(impl, ConcreteBase), impl, "and it is castable to the concrete base");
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
  assert.equal(info.lifetime, null);
});

test("a base cycle fails when the record compiles", () =>
{
  class First { FirstOnly() {} }
  class Second { SecondOnly() {} }
  meta.define({ name: "CycleFirst", inherit: [ Second ] })(First);
  meta.define({ name: "CycleSecond", inherit: [ First ] })(Second);
  assert.throws(() => CjsGraph.cast(new Second(), First), /cycl/i);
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
