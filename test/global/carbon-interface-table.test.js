import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { IRoot as ExposureRoot } from "../../src/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { transformSync } from "@babel/core";
import decorators from "@babel/plugin-proposal-decorators";
import { type, meta } from "../../src/blue/schema/index.js";
import { classRows } from "../support/classRows.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { EDITFLAGS } from "../../src/global/consts/blue.js";
import { getRegisteredConstructor } from "../../src/global/blueexposure/registry.js";
import { exposedInterfacesOf } from "../support/exposedInterfacesOf.js";
import { Copier } from "../../src/blue/exposure/Copier.js";
import { IInitialize } from "../../src/blue/exposure/IInitialize.js";
import { INotify } from "../../src/blue/exposure/INotify.js";
import { applyReaderMember, finalizeReaderObject } from "../../src/blue/schema/hydration.js";
import { exposure as be } from "#be";

const exposedInterfaces = exposedInterfacesOf(CjsGraph, ClassInfo);
const { memberRows } = classRows(ClassInfo, carbonTypeOfEntry);

test("the own table holds IRoot, the class, then each MAP_INTERFACE line, repeats kept", () =>
{
  class Mapped {}
  be.define({ name: "InterfaceTableMapped", interfaces: [ INotify, IInitialize ] })(Mapped);
  assert.deepEqual(ClassInfo.getData(Mapped).interfaceTable, [ "IRoot", "InterfaceTableMapped", "INotify", "IInitialize" ]);
  assert.deepEqual([...exposedInterfaces(Mapped)], [ExposureRoot, Mapped, INotify, IInitialize]);

  class Bare {}
  be.define({ name: "InterfaceTableBare" })(Bare);
  assert.deepEqual(ClassInfo.getData(Bare).interfaceTable, [ "IRoot", "InterfaceTableBare" ]);

  // EXPOSURE_BEGIN_IMP pushes IRoot and the class, and MAP_INTERFACE pushes unchecked (BlueExposureMacrosPython.h:39-42,
  // BlueExposureMacros.h:171-175), as EveTurretSet_Blue.cpp:51-56 maps EveEntity twice.
  class Appended {}
  be.define({ name: "InterfaceTableAppended", interfaces: [ IInitialize, INotify, IInitialize, ExposureRoot ] })(Appended);
  assert.deepEqual(ClassInfo.getData(Appended).interfaceTable,
    [ "IRoot", "InterfaceTableAppended", "IInitialize", "INotify", "IInitialize", "IRoot" ]);
  assert.deepEqual([...exposedInterfaces(Appended)], [ExposureRoot, Appended, IInitialize, INotify], "a query finds each once");

  class Interface {}
  be.interface("InterfaceTableInterface")(Interface);
  assert.deepEqual(ClassInfo.getData(Interface).interfaceTable, [], "an interface has no table of its own");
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
  assert.deepEqual([...exposedInterfaces(Inheriting)], [ExposureRoot, Parent, IInitialize]);

  class Child extends Parent {}
  // Its define reads its base list into its record, which cast answers from.
  meta.define({ name: "OwnTableChild", interfaces: [ Parent ], inherit: [ AdditionalBase ] })(Child);
  const child = new Child();
  assert.deepEqual([...exposedInterfaces(Child)], [ExposureRoot, Child, Parent]);
  assert.equal(exposedInterfaces(Child).has(IInitialize), false, "a listed class is one IID, not an exposure parent");
  assert.equal(child.Initialize(), true, "ordinary method inheritance remains intact");
  assert.equal(child.Ping(), "composed");
  assert.equal(CjsGraph.cast(child, Parent), child);
  assert.equal(CjsGraph.cast(child, AdditionalBase), child);
  assert.deepEqual([...exposedInterfaces(Parent)], [ExposureRoot, Parent, IInitialize]);
});

test("chainTo resolves its named parent after the own entries, not the JS parent", () =>
{
  class JavaScriptInterface {}
  class OwnInterface {}
  class LaterInterface {}
  class JavaScriptBase {}
  class ExposureParent {}
  class Child extends JavaScriptBase {}
  meta.interface("InterfaceTableJavaScriptInterface")(JavaScriptInterface);
  meta.interface("InterfaceTableOwnInterface")(OwnInterface);
  meta.interface("InterfaceTableLaterInterface")(LaterInterface);
  be.define({ name: "InterfaceTableJavaScriptBase", interfaces: [ JavaScriptInterface ] })(JavaScriptBase);
  be.define({ name: "InterfaceTableExposureParent", interfaces: [ IInitialize, LaterInterface ] })(ExposureParent);
  be.define({ name: "InterfaceTableChainedChild", interfaces: [ OwnInterface, OwnInterface ], chainTo: ExposureParent })(Child);
  assert.deepEqual(ClassInfo.getData(Child).interfaceTable,
    [ "IRoot", "InterfaceTableChainedChild", "InterfaceTableOwnInterface", "InterfaceTableOwnInterface" ]);
  assert.equal(ClassInfo.getData(Child).parentClassInfo, ClassInfo.getData(ExposureParent));
  assert.deepEqual([...exposedInterfaces(Child)], [ExposureRoot, Child, OwnInterface, ExposureParent, IInitialize, LaterInterface]);
  assert.deepEqual([...exposedInterfaces(ExposureParent)], [ExposureRoot, ExposureParent, IInitialize, LaterInterface]);
  assert.deepEqual([...exposedInterfaces(JavaScriptBase)], [ExposureRoot, JavaScriptBase, JavaScriptInterface]);
});

test("Stage-3 and imperative declarations share the public Blue exposure facade", async () =>
{
  const source = `
    import { be } from ${JSON.stringify(new URL("../../src/blue/schema/index.js", import.meta.url).href)};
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
  assert.deepEqual([...exposedInterfaces(Decorated)], [ExposureRoot, Decorated, INotify, Parent]);
  assert.deepEqual([...exposedInterfaces(Explicit)], [ExposureRoot, Explicit, INotify, Parent]);
});

test("a relation that does not compile in C++ is refused at the define, which keeps no record", () =>
{
  class Parent {}
  be.define({ name: "InterfaceTableRefusedParent" })(Parent);
  class Unnamed {}
  for (const [ bag, message ] of [
    [ { interfaces: [ INotify, null ] }, /interfaces\[1\] is not a class\./ ],
    [ { interfaces: [ {} ] }, /interfaces\[0\] is not a class\./ ],
    [ { interfaces: [ () => {} ] }, /interfaces\[0\] is not a class\./ ],
    [ { inherit: [ "Parent" ] }, /inherit\[0\] is not a class\./ ],
    [ { chainTo: null }, /chainTo is not a class\./ ],
    [ { chainTo: {} }, /chainTo is not a class\./ ],
    [ { interfaces: [ Unnamed ] }, /interfaces\[0\] is not a class registered under its own name\./ ]
  ])
  {
    class Target {}
    assert.throws(() => be.define({ name: "InterfaceTableRefused", ...bag })(Target), message);
    assert.equal(ClassInfo.getData(Target), null);
    assert.equal(getRegisteredConstructor("InterfaceTableRefused"), null);
  }

  class Target {}
  for (const kind of [ "field", "method", "getter", "setter", "accessor" ])
    assert.throws(() => be.define({ name: "InterfaceTableRefusedKind", chainTo: Parent })(Target, { kind }), /decorates a class/);
});

test("a chain to the class itself is refused at the define; a chain needs its parent defined first", () =>
{
  class Self {}
  assert.throws(() => be.define({ name: "InterfaceTableSelfChain", chainTo: Self })(Self), /chainTo names the class itself\./);
  assert.equal(ClassInfo.getData(Self), null);

  // EXPOSURE_CHAINTO names a class already exposed (BlueExposureMacros.h:136-138), so two classes cannot chain to each
  // other.
  class Later {}
  class Early {}
  assert.throws(() => be.define({ name: "InterfaceTableEarly", chainTo: Later })(Early), /its exposure parent is not defined/);
  assert.equal(ClassInfo.getData(Early), null);
});

test("a listed interface is the class registered under its own name, so Copier and the readers query it", () =>
{
  class Named {}
  meta.interface("InterfaceTableNamedListed")(Named);
  class ListsNamed { value = 1; }
  meta.define(ListsNamed, { name: "InterfaceTableListsNamed", interfaces: [ Named ] });
  assert.ok(new Copier().CopyTo(new ListsNamed()));
  assert.deepEqual(ClassInfo.getData(ListsNamed).interfaceTable, [ "IRoot", "InterfaceTableListsNamed", "InterfaceTableNamedListed" ]);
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

test("flat interface membership inherits an absent own table but stops at an explicit own table", () =>
{
  class Contract {}
  class Parent {}
  class Inherited extends Parent {}
  class Explicit extends Parent {}
  meta.define({ name: "ClosureAbsentContract" })(Contract);
  meta.define({ name: "ClosureAbsentParent", interfaces: [ Contract ] })(Parent);
  meta.define({ name: "ClosureAbsentInherited" })(Inherited);
  be.define({ name: "ClosureAbsentExplicit" })(Explicit);
  const inherited = ClassInfo.ready(ClassInfo.getData(Inherited)), explicit = ClassInfo.ready(ClassInfo.getData(Explicit));
  assert.ok(inherited.compiled.interfaces.has("ClosureAbsentContract"));
  assert.ok(inherited.compiled.interfaces.has("ClosureAbsentParent"));
  assert.equal(inherited.compiled.interfaces.has("ClosureAbsentInherited"), false);
  assert.deepEqual([ ...explicit.compiled.interfaces ], [ "IRoot", "ClosureAbsentExplicit" ]);
});

test("the define publishes names and closures before the values adapter loads", () =>
{
  const schema = new URL("../../src/blue/schema/index.js", import.meta.url).href;
  const classInfo = new URL("../../src/global/blueexposure/ClassInfo.js", import.meta.url).href;
  execFileSync(process.execPath, [ "--input-type=module", "--eval", `
    import assert from "node:assert/strict";
    import { be } from ${JSON.stringify(schema)};
    import { ClassInfo } from ${JSON.stringify(classInfo)};
    class Interface {}
    class Early {}
    be.define("CompileEarlyInterface")(Interface);
    be.define({ name: "CompileEarlyReceiver", inherit: [Interface], interfaces: [Interface] })(Early);
    const info = ClassInfo.ready(ClassInfo.getData(Early));
    assert.equal(info.classId, "CompileEarlyReceiver");
    assert.ok(info.compiled.bases.includes(Interface));
    assert.ok(info.compiled.interfaces.has("CompileEarlyReceiver"));
    assert.ok(info.compiled.interfaces.has("CompileEarlyInterface"));
  ` ], { stdio: "pipe" });
});
