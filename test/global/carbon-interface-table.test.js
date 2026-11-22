import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { IRoot as ExposureRoot } from "../../src/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { transformSync } from "@babel/core";
import decorators from "@babel/plugin-proposal-decorators";
import { CjsSchema, type, meta } from "../../src/blue/schema/index.js";
import { classRows } from "../support/classRows.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { EDITFLAGS } from "../../src/global/consts/blue.js";
import { carbonInterfaceDecorator, composedContracts, mappedInterfaces, ownMappedInterfaces } from "../../src/blue/compose/interface.js";
import { Copier } from "../../src/blue/exposure/Copier.js";
import { IInitialize } from "../../src/blue/exposure/IInitialize.js";
import { INotify } from "../../src/blue/exposure/INotify.js";
import { applyReaderMember, finalizeReaderObject } from "../../src/blue/schema/hydration.js";
import { exposure as be } from "../../src/blue/exposure/be.js";
const { memberRows } = classRows(ClassInfo, carbonTypeOfEntry);

test("the own table holds IRoot, the class, then explicit interfaces in Carbon order", () =>
{
  class Mapped {}
  be.define({ name: "InterfaceTableMapped", interfaces: [ INotify, IInitialize ] })(Mapped);
  assert.deepEqual([...mappedInterfaces(Mapped)], [ExposureRoot, Mapped, INotify, IInitialize]);

  class Bare {}
  be.define({ name: "InterfaceTableBare" })(Bare);
  assert.deepEqual([...mappedInterfaces(Bare)], [ExposureRoot, Bare]);

  class Appended {}
  be.define({ name: "InterfaceTableAppended", interfaces: [ IInitialize, INotify, IInitialize ] })(Appended);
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
  be.define({ name: "InterfaceTableOwnTableParent", interfaces: [ IInitialize ] })(Parent);
  class Inheriting extends Parent {}
  assert.deepEqual([...mappedInterfaces(Inheriting)], [ExposureRoot, Parent, IInitialize]);

  class Child extends Parent { static className = "OwnTableChild"; }
  // Its define reads its base list into its record, which cast answers from.
  meta.define({ name: "OwnTableChild", interfaces: [ Parent ], inherit: [ AdditionalBase ] })(Child);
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
  be.define({ name: "InterfaceTableJavaScriptBase", interfaces: [ JavaScriptInterface ] })(JavaScriptBase);
  be.define({ name: "InterfaceTableExposureParent", interfaces: [ IInitialize, LaterInterface ] })(ExposureParent);
  be.define({ name: "InterfaceTableChainedChild", interfaces: [ OwnInterface, OwnInterface ], chainTo: ExposureParent })(Child);
  assert.deepEqual([...mappedInterfaces(Child)], [ExposureRoot, Child, OwnInterface, ExposureParent, IInitialize, LaterInterface]);
  mappedInterfaces(Child).add(JavaScriptInterface);
  assert.equal(mappedInterfaces(Child).has(JavaScriptInterface), false, "the resolved set is a copy");
  assert.deepEqual([...mappedInterfaces(ExposureParent)], [ExposureRoot, ExposureParent, IInitialize, LaterInterface]);
  assert.deepEqual([...mappedInterfaces(JavaScriptBase)], [ExposureRoot, JavaScriptBase, JavaScriptInterface]);
});

test("Stage-3 and imperative declarations share the public Blue exposure facade", async () =>
{
  const source = `
    import { CjsSchema } from ${JSON.stringify(new URL("../../src/blue/schema/index.js", import.meta.url).href)}; const be = CjsSchema.exposure;
    import { INotify } from ${JSON.stringify(new URL("../../src/blue/exposure/INotify.js", import.meta.url).href)};
    @be.define({ name: "InterfaceTableStageParent" })
    export class Parent {}
    @be.define({ name: "InterfaceTableStageDecorated", interfaces: [ INotify ], chainTo: Parent })
    export class Decorated {}
  `;
  const { code } = transformSync(source, {
    babelrc: false,
    configFile: false,
    plugins: [[decorators, { version: "2023-11" }]]
  });
  const { Decorated, Parent } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
  class Explicit {}
  be.define({ name: "InterfaceTableStageExplicit", interfaces: [ INotify ], chainTo: Parent })(Explicit);
  assert.deepEqual([...mappedInterfaces(Decorated)], [ExposureRoot, Decorated, INotify, Parent]);
  assert.deepEqual([...mappedInterfaces(Explicit)], [ExposureRoot, Explicit, INotify, Parent]);
});

test("declaring chainTo twice on one class throws and keeps the first chain", () =>
{
  class First {}
  class Second {}
  class Target {}
  be.mapInterface()(First);
  be.exposureChainTo(First)(Target);
  assert.throws(() => be.exposureChainTo(Second)(Target), /once per class/);
  assert.deepEqual([...mappedInterfaces(Target)], [ExposureRoot, Target, First]);
});

test("invalid interfaces, parents and decorator targets are rejected", () =>
{
  for (const value of [null, {}, () => {}])
  {
    assert.throws(() => be.mapInterface(value), TypeError);
    assert.throws(() => be.exposureChainTo(value), TypeError);
  }
  class Parent {}
  for (const decorate of [be.mapInterface(INotify), be.exposureChainTo(Parent)])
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
  be.mapInterface(INotify)(Parent);
  assert.throws(() => be.exposureChainTo(Parent)(Parent), /cycle/);
  assert.throws(() => be.exposureChainTo(Child)(Parent), /cycle/,
    "a child without its own table answers with the pending parent table");
  assert.deepEqual([...mappedInterfaces(Parent)], [ExposureRoot, Parent, INotify]);
  assert.deepEqual([...mappedInterfaces(Child)], [ExposureRoot, Parent, INotify]);

  class First {}
  class Second {}
  be.mapInterface(INotify)(Second);
  be.mapInterface(IInitialize)(First);
  be.exposureChainTo(Second)(First);
  assert.throws(() => be.exposureChainTo(First)(Second), /cycle/);
  assert.deepEqual([...mappedInterfaces(Second)], [ExposureRoot, Second, INotify]);
  assert.deepEqual([...mappedInterfaces(First)], [ExposureRoot, First, IInitialize, Second, INotify]);
});

test("Copier throws on an unnamed listed interface and skips an unnamed class carrying its own table", () =>
{
  class UnnamedInterface {}
  class ListsUnnamed { value = 1; }
  meta.define(ListsUnnamed, { name: "InterfaceTableListsUnnamed", interfaces: [ UnnamedInterface ] });
  assert.throws(() => new Copier().CopyTo(new ListsUnnamed()), /declared class identity/);

  class UnnamedTemplate {}
  // Only compose gives a class its own table without a name: a define always names the class.
  carbonInterfaceDecorator([])(UnnamedTemplate);
  class ListsTemplate { value = 2; }
  meta.define(ListsTemplate, { name: "InterfaceTableListsTemplate", interfaces: [ UnnamedTemplate ] });
  assert.ok(new Copier().CopyTo(new ListsTemplate()));
});

class InterfaceLifecycleParent
{
  value = 0;
  calls = [];
  Initialize() { this.calls.push(["initialize", this.value]); return true; }
  OnModified(name) { this.calls.push(["notify", name, this.value]); return true; }
}
meta.decorateField(InterfaceLifecycleParent, "value", type.int32);
be.define({ name: "InterfaceTableLifecycleParent", interfaces: [ IInitialize, INotify ], members: [
    [ be.ATTR, "value", be.NOTIFY | be.PERSIST ]
  ] })(InterfaceLifecycleParent);

// Its table ends, so nothing of the parent's is exposed: it maps value again itself, as Carbon's would have to.
class InterfaceLifecycleEnded extends InterfaceLifecycleParent {}
meta.decorateField(InterfaceLifecycleEnded, "value", type.int32);
be.define({ name: "InterfaceTableLifecycleEnded", interfaces: [ INotify, InterfaceLifecycleParent ], members: [
    [ be.ATTR, "value", be.NOTIFY | be.PERSIST ]
  ] })(InterfaceLifecycleEnded);

class InterfaceLifecycleChained extends InterfaceLifecycleParent {}
meta.define(InterfaceLifecycleChained, { name: "InterfaceTableLifecycleChained", chainTo: InterfaceLifecycleParent });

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
  // applyReaderMember takes a reader declaration (role, key, name, type, edit), as schema-reader-members builds them;
  // here each is built from the class's row.
  const readerMember = Constructor =>
  {
    const row = memberRows(Constructor).find(entry => entry.key === "value");
    assert.ok(row, "interface exposure does not alter stored-member lineage");
    return { role: row.role, key: row.key, name: row.name, type: carbonTypeOfEntry(row),
      edit: { persist: (row.flags & EDITFLAGS.PERSIST) !== 0, notify: (row.flags & EDITFLAGS.NOTIFY) !== 0 } };
  };
  for (const [Constructor, expected] of [
    [InterfaceLifecycleEnded, [["notify", "value", 5]]],
    [InterfaceLifecycleChained, [["initialize", 5]]]
  ])
  {
    const target = new Constructor();
    applyReaderMember(target, readerMember(Constructor), 5);
    finalizeReaderObject(target);
    assert.deepEqual(target.calls, expected);
  }
  const suppressed = new InterfaceLifecycleChained();
  applyReaderMember(suppressed, readerMember(InterfaceLifecycleChained), 3);
  finalizeReaderObject(suppressed, { initialize: false });
  assert.deepEqual(suppressed.calls, [], "mapped IInitialize still suppresses notify when initialization is disabled");
});

test("flat interface membership inherits an absent own table but stops at an explicit own table", async () =>
{
  const { ClassInfo } = await import("../../src/global/blueexposure/ClassInfo.js");
  const { carbonInterfaceDecorator } = await import("../../src/blue/compose/interface.js");
  class Contract {}
  class Parent {}
  class Inherited extends Parent {}
  class Explicit extends Parent {}
  meta.define({ name: "ClosureAbsentContract" })(Contract);
  meta.define({ name: "ClosureAbsentParent", interfaces: [ Contract ] })(Parent);
  meta.define({ name: "ClosureAbsentInherited" })(Inherited);
  carbonInterfaceDecorator([])(Explicit);
  meta.define({ name: "ClosureAbsentExplicit" })(Explicit);
  const inherited = ClassInfo.ready(ClassInfo.getData(Inherited)), explicit = ClassInfo.ready(ClassInfo.getData(Explicit));
  assert.ok(inherited.compiled.interfaces.has("ClosureAbsentContract"));
  assert.ok(inherited.compiled.interfaces.has("ClosureAbsentParent"));
  assert.equal(inherited.compiled.interfaces.has("ClosureAbsentInherited"), false);
  assert.deepEqual([ ...explicit.compiled.interfaces ], [ "IRoot", "ClosureAbsentExplicit" ]);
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
    const info = ClassInfo.ready(ClassInfo.getData(Early));
    assert.equal(info.classId, "CompileEarlyReceiver");
    assert.ok(info.compiled.bases.includes(Interface));
    assert.ok(info.compiled.interfaces.has("CompileEarlyReceiver"));
    assert.ok(info.compiled.interfaces.has("CompileEarlyInterface"));
  ` ], { stdio: "pipe" });
});

test("a rejected exposure cycle leaves the class with no own table", async () =>
{
  const { carbonChainToDecorator, hasOwnInterfaceTable } = await import("../../src/blue/compose/interface.js");
  class Parent { static className = "ClosureCycleParent"; }
  class Child extends Parent {}
  assert.throws(() => carbonChainToDecorator(Child)(Parent), /cycle/i);
  assert.equal(hasOwnInterfaceTable(Parent), false);
});
