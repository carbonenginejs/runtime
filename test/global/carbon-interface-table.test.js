import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { IRoot as ExposureRoot } from "../../src/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { transformSync } from "@babel/core";
import decorators from "@babel/plugin-proposal-decorators";
import { CjsSchema, type } from "../../src/blue/schema/index.js";
import { composedContracts, mappedInterfaces, ownMappedInterfaces } from "../../src/blue/compose/interface.js";
import { Copier } from "../../src/blue/exposure/Copier.js";
import { IInitialize } from "../../src/blue/exposure/IInitialize.js";
import { INotify } from "../../src/blue/exposure/INotify.js";
import { applyReaderMember, finalizeReaderObject } from "../../src/blue/schema/hydration.js";
import { exposure as be } from "../../src/blue/exposure/be.js";

/** Carbon-stamped legacy decorators; #schema no longer exports them. */
const blue = CjsSchema.be;

test("the own table holds IRoot, the class, then explicit interfaces in Carbon order", () =>
{
  class Mapped {}
  blue.interface(INotify, IInitialize)(Mapped);
  assert.deepEqual([...mappedInterfaces(Mapped)], [ExposureRoot, Mapped, INotify, IInitialize]);

  class Bare {}
  blue.interface()(Bare);
  assert.deepEqual([...mappedInterfaces(Bare)], [ExposureRoot, Bare]);

  class Appended {}
  blue.interface(IInitialize)(Appended);
  blue.interface(INotify, IInitialize)(Appended);
  assert.deepEqual([...mappedInterfaces(Appended)], [ExposureRoot, Appended, IInitialize, INotify], "later lines append; repeats collapse");

  assert.deepEqual([...mappedInterfaces(null)], []);
  assert.deepEqual([...ownMappedInterfaces(Bare)], [ExposureRoot, Bare]);
  assert.deepEqual([...mappedInterfaces(ExposureRoot)], [ExposureRoot], "the root self-entry collapses to one identity");
});

test("tables declared before IRoot registration resolve its identity on later access", () =>
{
  const compose = new URL("../../src/blue/compose/interface.js", import.meta.url).href;
  const root = new URL("../../src/blue/exposure/IRoot.js", import.meta.url).href;
  execFileSync(process.execPath, ["--input-type=module", "--eval", `
    import assert from "node:assert/strict";
    import { carbonInterfaceDecorator, mappedInterfaces, ownMappedInterfaces } from ${JSON.stringify(compose)};
    class Early {}
    carbonInterfaceDecorator([])(Early);
    assert.deepEqual([...ownMappedInterfaces(Early)], [Early]);
    const { IRoot } = await import(${JSON.stringify(root)});
    assert.deepEqual([...ownMappedInterfaces(Early)], [IRoot, Early]);
    assert.deepEqual([...mappedInterfaces(Early)], [IRoot, Early]);
    carbonInterfaceDecorator([IRoot])(Early);
    assert.deepEqual([...ownMappedInterfaces(Early)], [IRoot, Early]);
  `], { encoding: "utf8", timeout: 30000, windowsHide: true });
});

test("without its own table a class answers with its JS parent's; its own table ends that", () =>
{
  class Parent
  {
    Initialize() { return true; }
  }
  class AdditionalBase
  {
    Ping() { return "composed"; }
  }
  blue.interface(IInitialize)(Parent);
  class Inheriting extends Parent {}
  assert.deepEqual([...mappedInterfaces(Inheriting)], [ExposureRoot, Parent, IInitialize]);

  class Child extends Parent {}
  blue.inherit(AdditionalBase)(Child);
  blue.interface(Parent)(Child);
  const child = new Child();
  assert.deepEqual([...mappedInterfaces(Child)], [ExposureRoot, Child, Parent]);
  assert.equal(mappedInterfaces(Child).has(IInitialize), false, "a listed class is one IID, not an exposure parent");
  assert.equal(child.Initialize(), true, "ordinary method inheritance remains intact");
  assert.equal(child.Ping(), "composed");
  assert.equal(CjsGraph.cast(child, Parent), child);
  assert.equal(CjsGraph.cast(child, AdditionalBase), child);
  assert.deepEqual([...composedContracts(Child)], [AdditionalBase]);
  assert.deepEqual([...mappedInterfaces(Parent)], [ExposureRoot, Parent, IInitialize]);
});

test("chainTo resolves its named parent after the own entries, not the JS parent", () =>
{
  class JavaScriptInterface {}
  class OwnInterface {}
  class LaterInterface {}
  class JavaScriptBase {}
  class ExposureParent {}
  class Child extends JavaScriptBase {}
  blue.interface(JavaScriptInterface)(JavaScriptBase);
  blue.interface(IInitialize)(ExposureParent);
  blue.interface(OwnInterface, OwnInterface)(Child);
  blue.chainTo(ExposureParent)(Child);
  assert.deepEqual([...mappedInterfaces(Child)], [ExposureRoot, Child, OwnInterface, ExposureParent, IInitialize]);
  mappedInterfaces(Child).add(JavaScriptInterface);
  assert.equal(mappedInterfaces(Child).has(JavaScriptInterface), false, "the resolved set is a copy");
  blue.interface(LaterInterface)(ExposureParent);
  assert.deepEqual([...mappedInterfaces(Child)], [ExposureRoot, Child, OwnInterface, ExposureParent, IInitialize, LaterInterface]);
  assert.deepEqual([...mappedInterfaces(ExposureParent)], [ExposureRoot, ExposureParent, IInitialize, LaterInterface]);
  assert.deepEqual([...mappedInterfaces(JavaScriptBase)], [ExposureRoot, JavaScriptBase, JavaScriptInterface]);
});

test("Stage-3 and imperative declarations share the public Blue exposure facade", async () =>
{
  const source = `
    import { CjsSchema } from ${JSON.stringify(new URL("../../src/blue/schema/index.js", import.meta.url).href)}; const blue = CjsSchema.be;
    import { INotify } from ${JSON.stringify(new URL("../../src/blue/exposure/INotify.js", import.meta.url).href)};
    @blue.interface()
    export class Parent {}
    @blue.interface(INotify)
    @blue.chainTo(Parent)
    export class Decorated {}
  `;
  const { code } = transformSync(source, {
    babelrc: false,
    configFile: false,
    plugins: [[decorators, { version: "2023-11" }]]
  });
  const { Decorated, Parent } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
  class Explicit {}
  blue.interface(INotify)(Explicit);
  blue.chainTo(Parent)(Explicit);
  assert.equal(blue, CjsSchema.be);
  assert.deepEqual([...mappedInterfaces(Decorated)], [ExposureRoot, Decorated, INotify, Parent]);
  assert.deepEqual([...mappedInterfaces(Explicit)], [ExposureRoot, Explicit, INotify, Parent]);
});

test("declaring chainTo twice on one class throws and keeps the first chain", () =>
{
  class First {}
  class Second {}
  class Target {}
  blue.interface()(First);
  blue.chainTo(First)(Target);
  assert.throws(() => blue.chainTo(Second)(Target), /once per class/);
  assert.deepEqual([...mappedInterfaces(Target)], [ExposureRoot, Target, First]);
});

test("invalid interfaces, parents and decorator targets are rejected", () =>
{
  for (const value of [null, {}, () => {}])
  {
    assert.throws(() => blue.interface(value), TypeError);
    assert.throws(() => blue.chainTo(value), TypeError);
  }
  class Parent {}
  for (const decorate of [blue.interface(INotify), blue.chainTo(Parent)])
  {
    class Target {}
    for (const kind of ["field", "method", "getter", "setter", "accessor"])
      assert.throws(() => decorate(Target, { kind }), /only supports classes/);
    for (const value of [null, {}, () => {}])
      assert.throws(() => decorate(value), /class constructor/);
  }
});

test("exposure cycles are rejected", () =>
{
  class Parent {}
  class Child extends Parent {}
  blue.interface(INotify)(Parent);
  assert.throws(() => blue.chainTo(Parent)(Parent), /cycle/);
  assert.throws(() => blue.chainTo(Child)(Parent), /cycle/,
    "a child without its own table answers with the pending parent table");
  assert.deepEqual([...mappedInterfaces(Parent)], [ExposureRoot, Parent, INotify]);
  assert.deepEqual([...mappedInterfaces(Child)], [ExposureRoot, Parent, INotify]);

  class First {}
  class Second {}
  blue.interface(INotify)(Second);
  blue.interface(IInitialize)(First);
  blue.chainTo(Second)(First);
  assert.throws(() => blue.chainTo(First)(Second), /cycle/);
  assert.deepEqual([...mappedInterfaces(Second)], [ExposureRoot, Second, INotify]);
  assert.deepEqual([...mappedInterfaces(First)], [ExposureRoot, First, IInitialize, Second, INotify]);
});

test("Copier throws on an unnamed listed interface and skips an unnamed class carrying its own table", () =>
{
  class UnnamedInterface {}
  class ListsUnnamed { value = 1; }
  CjsSchema.define(ListsUnnamed, { name: "InterfaceTableListsUnnamed", fields: {} });
  blue.interface(UnnamedInterface)(ListsUnnamed);
  assert.throws(() => new Copier().CopyTo(new ListsUnnamed()), /declared class identity/);

  class UnnamedTemplate {}
  blue.interface()(UnnamedTemplate);
  class ListsTemplate { value = 2; }
  CjsSchema.define(ListsTemplate, { name: "InterfaceTableListsTemplate", fields: {} });
  blue.interface(UnnamedTemplate)(ListsTemplate);
  assert.ok(new Copier().CopyTo(new ListsTemplate()));
});

class InterfaceLifecycleParent
{
  value = 0;
  calls = [];
  Initialize() { this.calls.push(["initialize", this.value]); return true; }
  OnModified(name) { this.calls.push(["notify", name, this.value]); return true; }
}
CjsSchema.be.define(InterfaceLifecycleParent, {
  name: "InterfaceTableLifecycleParent",
  fields: { value: [ type.int32, be.mapAttribute(be.NOTIFY | be.PERSIST) ] }
});
blue.interface(IInitialize, INotify)(InterfaceLifecycleParent);

// Its table ends, so nothing of the parent's is exposed: it maps value again itself, as Carbon's would have to.
class InterfaceLifecycleEnded extends InterfaceLifecycleParent {}
CjsSchema.be.define(InterfaceLifecycleEnded, {
  name: "InterfaceTableLifecycleEnded",
  fields: { value: [ type.int32, be.mapAttribute(be.NOTIFY | be.PERSIST) ] }
});
blue.interface(INotify, InterfaceLifecycleParent)(InterfaceLifecycleEnded);

class InterfaceLifecycleChained extends InterfaceLifecycleParent {}
CjsSchema.define(InterfaceLifecycleChained, { name: "InterfaceTableLifecycleChained" });
blue.chainTo(InterfaceLifecycleParent)(InterfaceLifecycleChained);

test("Copier selects notification or initialization from the exposure boundary", () =>
{
  const copier = new Copier();
  const ended = copier.CopyTo(Object.assign(new InterfaceLifecycleEnded(), { value: 7 }));
  assert.ok(ended);
  assert.deepEqual(ended.calls, [["notify", "value", 7]]);
  const chained = copier.CopyTo(Object.assign(new InterfaceLifecycleChained(), { value: 9 }));
  assert.ok(chained);
  assert.deepEqual(chained.calls, [["initialize", 9]]);
});

test("canonical reader completion honors the same table without changing member inheritance", () =>
{
  for (const [Constructor, expected] of [
    [InterfaceLifecycleEnded, [["notify", "value", 5]]],
    [InterfaceLifecycleChained, [["initialize", 5]]]
  ])
  {
    const target = new Constructor();
    const member = CjsSchema.getSchema(Constructor).members.find(entry => entry.key === "value");
    assert.ok(member, "interface exposure does not alter stored-member lineage");
    applyReaderMember(target, member, 5);
    finalizeReaderObject(target);
    assert.deepEqual(target.calls, expected);
  }
  const suppressed = new InterfaceLifecycleChained();
  const member = CjsSchema.getSchema(InterfaceLifecycleChained).members.find(entry => entry.key === "value");
  applyReaderMember(suppressed, member, 3);
  finalizeReaderObject(suppressed, { initialize: false });
  assert.deepEqual(suppressed.calls, [], "mapped IInitialize still suppresses notify when initialization is disabled");
});

test("compose publishes before the schema hook and late own names update mapped dependents", () =>
{
  const compose = new URL("../../src/blue/compose/interface.js", import.meta.url).href;
  const classInfo = new URL("../../src/global/blueexposure/ClassInfo.js", import.meta.url).href;
  const names = new URL("../../src/blue/compose/className.js", import.meta.url).href;
  execFileSync(process.execPath, [ "--input-type=module", "--eval", `
    import assert from "node:assert/strict";
    import { carbonInterfaceDecorator, installInterface, registerGraphType, setInterfaceClassResolver } from ${JSON.stringify(compose)};
    import { ClassInfo } from ${JSON.stringify(classInfo)};
    import { CJS_CLASS_NAME } from ${JSON.stringify(names)};
    class Other { static className = "EarlyOther"; }
    class NamedBase { static className = "EarlyNamedBase"; }
    class Unnamed extends NamedBase {}
    class Early { static className = "EarlyReceiver"; }
    const registrations = new Map([["EarlyOther", Other], ["EarlyNamedBase", NamedBase], ["EarlyReceiver", Early]]);
    setInterfaceClassResolver(name => registrations.get(name) ?? null);
    registerGraphType(Other);
    registerGraphType(NamedBase);
    carbonInterfaceDecorator([Other])(Unnamed);
    carbonInterfaceDecorator([Unnamed])(Early);
    const info = ClassInfo.getData(Early);
    assert.deepEqual([...info.interfaces], ["IRoot", "EarlyReceiver"]);
    assert.equal(info.declared, null);
    assert.equal(info.lifetime, null);
    Object.defineProperty(Unnamed, CJS_CLASS_NAME, {value:"EarlyOwnName"});
    registrations.set("EarlyOwnName", Unnamed);
    registerGraphType(Unnamed);
    assert.ok(info.interfaces.has("EarlyOwnName"));
    assert.equal(info.interfaces.has("EarlyNamedBase"), false);
    assert.equal(info.interfaces.has("EarlyOther"), false, "mapping does not import a contract's exposure table");
    class Leaf {}
    class Middle {}
    class Concrete {}
    installInterface(Middle, Leaf);
    installInterface(Concrete, Middle);
    assert.ok(ClassInfo.getData(Concrete).bases.includes(Leaf));
  ` ], { stdio: "pipe" });
});

test("flat interface membership inherits an absent own table but stops at an explicit own table", async () =>
{
  const { ClassInfo } = await import("../../src/global/blueexposure/ClassInfo.js");
  const { carbonInterfaceDecorator, registerGraphType } = await import("../../src/blue/compose/interface.js");
  class Contract { static className = "ClosureAbsentContract"; }
  class Parent { static className = "ClosureAbsentParent"; }
  class Inherited extends Parent { static className = "ClosureAbsentInherited"; }
  class Explicit extends Parent { static className = "ClosureAbsentExplicit"; }
  const { registerClass } = await import("../../src/blue/exposure/classes/registry.js");
  for (const Constructor of [ Contract, Parent, Inherited, Explicit ]) registerClass({ name: Constructor.className, type: Constructor });
  registerGraphType(Contract);
  carbonInterfaceDecorator([ Contract ])(Parent);
  registerGraphType(Inherited);
  carbonInterfaceDecorator([])(Explicit);
  assert.ok(ClassInfo.getData(Inherited).interfaces.has("ClosureAbsentContract"));
  assert.ok(ClassInfo.getData(Inherited).interfaces.has("ClosureAbsentParent"));
  assert.equal(ClassInfo.getData(Inherited).interfaces.has("ClosureAbsentInherited"), false);
  assert.deepEqual([ ...ClassInfo.getData(Explicit).interfaces ], [ "IRoot", "ClosureAbsentExplicit" ]);
});

test("schema compilation publishes names and closures before the values adapter loads", () =>
{
  const schema = new URL("../../src/blue/schema/CjsSchema.js", import.meta.url).href;
  const classInfo = new URL("../../src/global/blueexposure/ClassInfo.js", import.meta.url).href;
  execFileSync(process.execPath, [ "--input-type=module", "--eval", `
    import assert from "node:assert/strict";
    import { CjsSchema } from ${JSON.stringify(schema)};
    import { ClassInfo } from ${JSON.stringify(classInfo)};
    class Interface {}
    class Early {}
    CjsSchema.exposure.define("CompileEarlyInterface")(Interface);
    CjsSchema.exposure.define({ name: "CompileEarlyReceiver", inherit: [Interface], interfaces: [Interface] })(Early);
    const info = ClassInfo.getData(Early);
    assert.equal(info.declared.name, "CompileEarlyReceiver", "schema compilation publishes values without an adapter");
    assert.ok(info.bases.includes(Interface));
    assert.ok(info.interfaces.has("CompileEarlyReceiver"));
    assert.ok(info.interfaces.has("CompileEarlyInterface"));
  ` ], { stdio: "pipe" });
});

test("rejected exposure cycle preserves the own-table distinction and published closure", async () =>
{
  const { ClassInfo } = await import("../../src/global/blueexposure/ClassInfo.js");
  const { carbonChainToDecorator, hasOwnInterfaceTable, registerGraphType } = await import("../../src/blue/compose/interface.js");
  class Parent { static className = "ClosureCycleParent"; }
  class Child extends Parent {}
  registerGraphType(Parent);
  const before = ClassInfo.getData(Parent).interfaces;
  assert.throws(() => carbonChainToDecorator(Child)(Parent), /cycle/i);
  assert.equal(hasOwnInterfaceTable(Parent), false);
  assert.equal(ClassInfo.getData(Parent).interfaces, before);
});
