import assert from "node:assert/strict";
import { test } from "node:test";

import { CjsSchema, meta } from "#schema";
import { cast, composedContracts, installInterface, mappedInterfaces } from "../../src/blue/compose/interface.js";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { isAbstractMethod } from "../../src/global/blueexposure/abstract.js";

test("live cast follows secondary bases transitively while interface mappings stay distinct", () =>
{
  class Leaf {}
  class Middle { static className = "LiveCastMiddle"; }
  class MappedOnly {}
  class Concrete { static className = "LiveCastConcrete"; }
  installInterface(Middle, Leaf);
  installInterface(Concrete, Middle);
  CjsSchema.exposure.mapInterface(MappedOnly)(Concrete);
  meta.define({ name: "LiveCastMiddle" })(Middle);
  meta.define({ name: "LiveCastConcrete" })(Concrete);
  const value = new Concrete();
  assert.equal(CjsGraph.cast(value, Leaf), value);
  assert.equal(cast(value, Leaf), value);
  assert.equal(CjsGraph.cast(value, MappedOnly), null);
  assert.equal(mappedInterfaces(Concrete).has(Leaf), false);
  assert.equal(mappedInterfaces(Concrete).has(MappedOnly), true);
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

// Carbon declares additional bases with MAP_INTERFACE; JS has one `extends`
// slot. These pin the behaviour the mixin towers had, so the 33 sites that
// genuinely need a second base can move without changing meaning.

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

test("installs contract members onto the prototype", () =>
{
  class Thing extends Base {}
  installInterface(Thing, Contract);

  assert.equal(new Thing().Ping(), "contract-ping");
});

test("install-if-absent: the extends chain wins over the contract", () =>
{
  class Thing extends Base {}
  installInterface(Thing, Contract);

  const thing = new Thing();
  assert.equal(thing.Shared(), "base-shared", "a member the base answers keeps its own");
  assert.equal(thing.Own(), "base-own", "the base is otherwise untouched");
});

test("install-if-absent: the class's own member wins over the contract", () =>
{
  class Thing extends Base
  {
    Ping() { return "own-ping"; }
  }
  installInterface(Thing, Contract);

  assert.equal(new Thing().Ping(), "own-ping");
});

test("the extends slot is not consumed and no intermediate class is minted", () =>
{
  class Thing extends Base {}
  installInterface(Thing, Contract);

  const thing = new Thing();
  assert.ok(thing instanceof Base, "the real base survives");
  assert.equal(Object.getPrototypeOf(Thing), Base, "no anonymous intermediate constructor");
});

test("two contracts compose onto one class, first declared winning", () =>
{
  class Other
  {
    Ping() { return "other-ping"; }

    Only() { return "other-only"; }
  }

  class Thing extends Base {}
  installInterface(Thing, Contract);
  installInterface(Thing, Other);

  const thing = new Thing();
  assert.equal(thing.Ping(), "contract-ping", "the first contract installed wins");
  assert.equal(thing.Only(), "other-only", "the second still contributes what is absent");
});

test("a contract's own base contributes too, as a C++ base list does", () =>
{
  class Thing extends Base {}
  installInterface(Thing, DerivedContract);

  const thing = new Thing();
  assert.equal(thing.Extra(), "derived-extra");
  assert.equal(thing.Ping(), "contract-ping", "inherited from the contract's own base");
});

test("accessors install as accessors, not as their resolved value", () =>
{
  class Thing extends Base {}
  installInterface(Thing, Contract);

  const descriptor = Object.getOwnPropertyDescriptor(Thing.prototype, "Value");
  assert.equal(typeof descriptor.get, "function");
  assert.equal(new Thing().Value, "contract-value");
});

test("Object.prototype members are never copied", () =>
{
  class Thing extends Base {}
  installInterface(Thing, Contract);

  for (const name of [ "toString", "hasOwnProperty", "valueOf" ])
  {
    assert.equal(
      Object.hasOwn(Thing.prototype, name), false,
      `${name} must not be installed`);
  }

  assert.equal(Thing.prototype.constructor, Thing, "the constructor is never rebound");
});

test("no brand is installed - capability discovery is never a reason for one", () =>
{
  class Thing extends Base {}
  installInterface(Thing, Contract);

  assert.equal(Object.getOwnPropertySymbols(Thing.prototype).length, 0);
  assert.equal(new Thing() instanceof Contract, false);
});

test("installed methods are reported to the decoration hook, and only those", () =>
{
  class Thing extends Base
  {
    Ping() { return "own-ping"; }
  }

  const seen = [];
  installInterface(Thing, DerivedContract, (_Constructor, name) => seen.push(name));

  assert.deepEqual(seen, [ "Extra" ], "only members actually installed are reported");
  assert.equal(seen.includes("Ping"), false, "the class already answers Ping");
  assert.equal(seen.includes("Shared"), false, "the base already answers Shared");
  assert.equal(seen.includes("Value"), false, "accessors are not methods");
});

test("the decorator refuses a non-class", () =>
{
  assert.throws(() => CjsSchema.exposure.inherit(null), TypeError);
  assert.throws(() => CjsSchema.exposure.inherit({}), TypeError);

  const decorate = CjsSchema.exposure.inherit(Contract);
  assert.throws(() => decorate(() => {}, { kind: "method" }), TypeError);
});

test("through the namespace, installed members carry impl.abstract", () =>
{
  class Thing extends Base {}
  CjsSchema.exposure.inherit(Contract)(Thing, { kind: "class" });

  assert.equal(new Thing().Ping(), "contract-ping");

  const schema = CjsSchema.getSchema(Thing);
  assert.ok(schema, "the class has a schema record after decoration");
});

// --- the composed record and CjsGraph.cast ---------------------------------

test("cast returns the value when the contract was composed", () =>
{
  class Thing extends Base { static className = "CastComposedThing"; }
  installInterface(Thing, Contract);
  meta.define({ name: "CastComposedThing" })(Thing);

  const thing = new Thing();
  assert.equal(CjsGraph.cast(thing, Contract), thing);
});

test("cast returns null when the contract was not composed", () =>
{
  class Other { Nope() {} }
  class Thing extends Base {}
  installInterface(Thing, Contract);

  assert.equal(CjsGraph.cast(new Thing(), Other), null);
});

test("cast answers for a subclass that was never itself decorated", () =>
{
  class Thing extends Base { static className = "CastSubclassThing"; }
  installInterface(Thing, Contract);
  meta.define({ name: "CastSubclassThing" })(Thing);
  class Sub extends Thing {}

  const sub = new Sub();
  assert.equal(CjsGraph.cast(sub, Contract), sub, "statics inherit, so one lookup finds it");
});

test("declaring a contract on a subclass does not reach back into the parent", () =>
{
  class Other { Only() { return "other-only"; } }

  class Parent extends Base { static className = "CastReachParent"; }
  installInterface(Parent, Contract);
  meta.define({ name: "CastReachParent" })(Parent);

  class Child extends Parent { static className = "CastReachChild"; }
  installInterface(Child, Other);
  meta.define({ name: "CastReachChild" })(Child);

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

test("composedContracts reports what was declared, inherited included", () =>
{
  class Other { Only() {} }

  class Parent extends Base {}
  installInterface(Parent, Contract);
  class Child extends Parent {}
  installInterface(Child, Other);

  assert.deepEqual([ ...composedContracts(Parent) ], [ Contract ]);
  assert.deepEqual([ ...composedContracts(Child) ], [ Contract, Other ]);
  assert.deepEqual([ ...composedContracts(Base) ], []);
});

test("a declared base records its own bases, as dynamic_cast walks them", () =>
{
  // Carbon names one base and means the chain: something deriving from
  // ITriEffectTextureParameter casts to ITriEffectResourceParameter and to
  // ITriEffectParameter as well, and Tr2Effect.cpp does exactly that at
  // :914-925 and :1930. Recording only the leaf left a class holding every
  // inherited member while answering null when asked about any but the last.
  class IBase { Alpha() {} }
  class IMid extends IBase { Beta() {} }
  class ILeaf extends IMid { Gamma() {} }
  class Impl { static className = "DeclaredBaseImpl"; }

  CjsSchema.exposure.inherit(ILeaf)(Impl, { kind: "class" });
  meta.define({ name: "DeclaredBaseImpl" })(Impl);

  const impl = new Impl();

  assert.equal(typeof impl.Alpha, "function", "members already came from the whole chain");
  assert.equal(typeof impl.Beta, "function");
  assert.equal(typeof impl.Gamma, "function");

  assert.equal(CjsGraph.cast(impl, ILeaf), impl);
  assert.equal(CjsGraph.cast(impl, IMid), impl, "the middle base answers");
  assert.equal(CjsGraph.cast(impl, IBase), impl, "and so does the root");

  assert.deepEqual([ ...composedContracts(Impl) ], [ ILeaf, IMid, IBase ]);

  // The walk stops before Object, so an unrelated class is still refused.
  class Unrelated {}
  assert.equal(CjsGraph.cast(impl, Unrelated), null);
});

test("a CONCRETE ancestor is recorded too, because Carbon really derives that way", () =>
{
  // Six live interfaces extend a concrete Carbon class rather than another
  // interface: IEveSpaceObjectAttachment, IEveSpaceObjectChild and
  // IEveFiringEffectElement extend EveEntity, ITr2FroxelFogSettings and
  // IEveLineSetPath extend EveChildTransform, and
  // IEveSmartLightGroupAttributeModifier extends
  // EveSmartLightBaseAttributeModifier. Those are faithful - the donor derives
  // them that way and `dynamic_cast<EveEntity*>` really succeeds - so the chain
  // walk must NOT stop at the first non-interface. Restricting it to interfaces
  // would be the opposite bug to the one the walk fixed, and just as quiet.
  class ConcreteBase { Heavy() {} }
  class IFace extends ConcreteBase { Verb() {} }
  class Impl { static className = "ConcreteAncestorImpl"; }

  CjsSchema.exposure.inherit(IFace)(Impl, { kind: "class" });
  meta.define({ name: "ConcreteAncestorImpl" })(Impl);

  const impl = new Impl();
  assert.equal(typeof impl.Heavy, "function", "the concrete base's members arrive");
  assert.equal(typeof impl.Verb, "function");

  assert.equal(CjsGraph.cast(impl, IFace), impl);
  assert.equal(CjsGraph.cast(impl, ConcreteBase), impl, "and it is castable to the concrete base");

  assert.deepEqual([ ...composedContracts(Impl) ], [ IFace, ConcreteBase ]);
});

test("an installed member keeps what the interface declared about it", () =>
{
  // Carbon's interfaces are not uniform: IBlueResManNotifications declares
  // both callbacks with an EMPTY BODY (IBlueResMan.h:28,31) while other
  // interfaces leave methods pure virtual. Marking every installed member
  // impl.abstract on its consumer writes "Carbon leaves this unimplemented"
  // onto methods Carbon implements - a false entry in the divergence ledger,
  // and across the controller tower that would have been ~43 classes at once.
  // Only the statuses a decorator still records travel (abstract, notUsed, noop); the others are JSDoc tags on the
  // interface's source (decorator-upgrade.md § 00). A member with no recorded status is abstract only when its body
  // is the generated thrower.
  class IThing { Noopy() {} Pure() {} Undeclared() {} }
  meta.decorateMethod(IThing, "Noopy", meta.noop);
  meta.decorateMethod(IThing, "Pure", meta.abstract);

  class Impl {}
  CjsSchema.exposure.inherit(IThing)(Impl, { kind: "class" });

  assert.equal(CjsSchema.getMethod(Impl, "Noopy").impl.status, "noop");
  assert.equal(isAbstractMethod(Impl.prototype["Pure"]), true);
  assert.equal(CjsSchema.getMethod(Impl, "Undeclared")?.impl?.status, undefined, "an empty body Carbon implements is not abstract");
});


test("a declaration on an ANCESTOR of the named base is carried too", () =>
{
  // CollectMembers walks the chain, so an installed member may have been
  // declared further up than the base named at the call site. Looking only at
  // that base would silently fall back to abstract for exactly those.
  class IRoot { FromRoot() {} }
  meta.decorateMethod(IRoot, "FromRoot", meta.noop);
  class ILeaf extends IRoot { Own() {} }

  class Impl {}
  CjsSchema.exposure.inherit(ILeaf)(Impl, { kind: "class" });

  assert.equal(CjsSchema.getMethod(Impl, "FromRoot").impl.status, "noop");
  assert.equal(CjsSchema.getMethod(Impl, "Own")?.impl?.status, undefined, "a real body is not abstract");
});

test("a define's base list reaches its bases' own, with no destructor", () =>
{
  class Leaf {}
  class Middle { static className = "DirectCompositionMiddle"; }
  class Concrete { static className = "DirectCompositionConcrete"; }
  installInterface(Middle, Leaf);
  meta.define({ name: "DirectCompositionMiddle" })(Middle);
  installInterface(Concrete, Middle);
  meta.define({ name: "DirectCompositionConcrete" })(Concrete);
  const info = ClassInfo.ready(ClassInfo.getData(Concrete));
  assert.ok(info.compiled.bases.includes(Middle));
  assert.ok(info.compiled.bases.includes(Leaf));
  assert.equal(info.lifetime, null);
});

test("a secondary-base cycle fails when the record compiles", () =>
{
  class First { static className = "CycleFirst"; FirstOnly() {} }
  class Second { static className = "CycleSecond"; SecondOnly() {} }
  installInterface(First, Second);
  installInterface(Second, First);
  meta.define({ name: "CycleFirst" })(First);
  meta.define({ name: "CycleSecond" })(Second);
  assert.throws(() => CjsGraph.cast(new Second(), First), /cycl/i);
});

test("legacy and bag inheritance give the same transitive base facts", () =>
{
  class Leaf {}
  class Middle { static className = "ComposeClosureMiddle"; }
  class Legacy {}
  class Bag {}
  installInterface(Middle, Leaf);
  meta.define({ name: "ComposeClosureMiddle" })(Middle);
  CjsSchema.exposure.inherit(Middle)(Legacy);
  CjsSchema.exposure.define("ComposeClosureLegacy")(Legacy);
  CjsSchema.exposure.define({ name: "ComposeClosureBag", inherit: [ Middle ] })(Bag);
  const legacy = ClassInfo.ready(ClassInfo.getData(Legacy)), bag = ClassInfo.ready(ClassInfo.getData(Bag));
  assert.deepEqual(legacy.compiled.bases, bag.compiled.bases);
  assert.ok(bag.compiled.bases.includes(Leaf));
});
