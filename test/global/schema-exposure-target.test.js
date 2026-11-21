import assert from "node:assert/strict";
import test from "node:test";
import { transformSync } from "@babel/core";
import decoratorsPlugin from "@babel/plugin-proposal-decorators";
import { IRoot } from "../../src/blue/exposure/IRoot.js";
import { unregisterClass, getClassRegistration, getClassRegistrationRevision } from "../../src/blue/exposure/classes/registry.js";
import { exposure } from "#be";
import { CjsSchema, meta, type } from "../../src/blue/schema/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
import { getRegisteredClassName } from "../../src/global/blueexposure/className.js";
import { getRegisteredConstructor } from "../../src/global/blueexposure/registry.js";
import { hasOwnInterfaceTable, mappedInterfaces } from "../../src/blue/compose/interface.js";
import { BlueClasses } from "../../src/blue/exposure/BlueClasses.js";
import { EDITFLAGS } from "../../src/global/consts/blue.js";
const { memberRows, methodRow, propertyRows, rowsOf } = classRows(ClassInfo, carbonTypeOfEntry);
const be = CjsSchema.exposure;

/** Carbon-stamped legacy decorators; #schema no longer exports them. */

/** A row's facts, without its owner (the fixture classes differ): name, storage, type, flags, origin and edge. */
function comparable(row)
{
    return { name: row.name, key: row.key, index: row.index, type: carbonTypeOfEntry(row), flags: row.flags,
        editFlags: row.editFlags, origin: row.origin, iid: row.iid, edgeKind: row.edgeKind, edgeType: row.edgeType,
        collection: row.collection };
}

test("exposed definitions add self and IRoot; native and own interfaces do not create tables", () =>
{
    class Exposed {}
    class NativeInterface {}
    class OwnInterface {}
    exposure.define("TargetExposed")(Exposed);
    exposure.interface("TargetInterface")(NativeInterface);
    meta.interface("OwnInterface")(OwnInterface);
    assert.deepEqual([...mappedInterfaces(Exposed)], [IRoot, Exposed]);
    assert.equal(hasOwnInterfaceTable(NativeInterface), false);
    assert.equal(hasOwnInterfaceTable(OwnInterface), false);
    assert.equal(ClassInfo.exposeToBlue(NativeInterface).blue, true);
    assert.equal(ClassInfo.exposeToBlue(OwnInterface).blue, false);
    assert.equal(new BlueClasses().CreateInstance("TargetInterface"), null);
    assert.equal(new BlueClasses().CreateInstance("OwnInterface"), null);
    assert.equal(ClassInfo.exposeToBlue(NativeInterface).interface, true);
});

test("complete attributes do not inherit parent flags, and ENUM comes only from the explicit bits", () =>
{
    class Parent { value = 0; }
    class Child extends Parent {}
    CjsSchema.defineEnum({ ZERO: 0 }, { name: "Target.Flags", chooser: [{name:"ZERO",value:0}] });
    meta.decorateField(Parent, "value", be.mapAttribute(be.READWRITE | be.PERSIST), type.int32);
    CjsSchema.exposure.define("TargetParent")(Parent);
    meta.decorateField(Child, "value", exposure.mapAttributeWithChooser(exposure.READ, "Target.Flags"), type.enum("Target.Flags"));
    exposure.define("TargetChild")(Child);
    const own = memberRows(Child).find(m => m.owner.ctor === Child);
    assert.equal(own.flags & (EDITFLAGS.MODMASK | EDITFLAGS.SERMASK), EDITFLAGS.READ);
    assert.equal(((memberRows(Parent)[0].flags & EDITFLAGS.PERSIST) !== 0), true);
    const registry = new BlueClasses();
    assert.equal(registry.GetTypeInfo(new Child())[2].value.editflags, exposure.READ);
});

test("property variants enforce their native contract and readonly ignores an extra JS setter", () =>
{
    class ReadOnly { get value() { return 1; } set value(v) { void v; } }
    meta.decorateField(ReadOnly, "value", exposure.mapPropertyReadOnly("alias"), type.int32);
    exposure.define("TargetReadOnly")(ReadOnly);
    const p = propertyRows(ReadOnly)[0];
    assert.equal(p.name, "alias"); assert.equal(p.setProperty, null);
    assert.equal(p.flags & (EDITFLAGS.MODMASK | EDITFLAGS.SERMASK), EDITFLAGS.READ);
    class Bad { get value() { return 1; } }
    meta.decorateField(Bad, "value", exposure.mapProperty(), type.int32);
    assert.throws(() => exposure.define("TargetBad")(Bad), /requires a setter/);
    class Persisted { get value() { return 1; } set value(v) { void v; } }
    meta.decorateField(Persisted, "value", exposure.mapPropertyPersisted(), type.int32);
    exposure.define("TargetPersisted")(Persisted);
    assert.equal(propertyRows(Persisted)[0].editFlags, 19);
});

test("method macro variants preserve their alias; notUsed throws", () =>
{
    class Sample { Call() {} Skip() {} Own() {} }
    const kinds = { mapMethod:"MAP_METHOD", mapMethodAndWrap:"MAP_METHOD_AND_WRAP", mapMethodAndWrapOptionalArgs:"MAP_METHOD_AND_WRAP_OPTIONAL_ARGS", mapMethodAsMethod:"MAP_METHOD_AS_METHOD" };
    for (const [key,macro] of Object.entries(kinds))
    {
        class Variant { Call() {} }
        const optional = key === "mapMethodAndWrapOptionalArgs";
        meta.decorateMethod(Variant, "Call", optional ? exposure[key](2, "alias") : exposure[key]("alias"));
        exposure.define(`Target${key}`)(Variant);
        const row = methodRow(Variant,"Call");
        assert.deepEqual({ macro: row.macro, name: row.name, numOptional: row.numOptional }, { macro, name: "alias", numOptional: optional ? 2 : 0 });
        assert.deepEqual(Object.keys(new BlueClasses().GetTypeInfo(new Variant())[3]), ["alias"]);
    }
    meta.decorateMethod(Sample,"Skip",meta.notUsed);
    meta.define("NativeOne")(Sample);
    assert.throws(() => new Sample().Skip(), /Skip/);
});

test("Babel Stage-3 declarations record before instances exist, including class states and generated throws", async () =>
{
    const schemaUrl = new URL("../../src/blue/schema/index.js",import.meta.url).href;
    const targetUrl = new URL("../../src/blue/exposure/be.js",import.meta.url).href;
    const source = `import {meta,type,CjsSchema} from ${JSON.stringify(schemaUrl)};
        import {exposure as target} from ${JSON.stringify(targetUrl)};
        @target.define("TargetStage3")
        export class Sample {
          @target.mapAttributeWithChooser(target.READWRITE | target.PERSIST, null)
          @type.float32
          value = 0;
          @target.mapMethodAndWrap("call") Call() {}
          @meta.notUsed Skip() {}
          @target.abstract Abstract(value) {}
        }`;
    const code = transformSync(source,{configFile:false,babelrc:false,plugins:[[decoratorsPlugin,{version:"2023-11"}]]}).code;
    const {Sample}=await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
    assert.equal(memberRows(Sample)[0].chooserTable,null);
    assert.equal(methodRow(Sample,"Call").name,"call");
    assert.throws(() => new Sample().Skip(),/Skip/);
    assert.throws(() => new Sample().Abstract(1),/Abstract/);
});

test("both target inheritance namespaces retain composition and native method metadata", () =>
{
    class Base { Call() { return 7; } }
    meta.decorateMethod(Base, "Call", meta.noop);
    meta.define("TargetNativeBase")(Base);
    class Exposed {}
    class Native {}
    exposure.inherit(Base)(Exposed);
    meta.inherit(Base)(Native);
    exposure.define("TargetInheritedExposed")(Exposed);
    meta.define("TargetInheritedNative")(Native);
    for (const Constructor of [Exposed, Native])
    {
        assert.equal(new Constructor().Call(), 7);
    }
});

test("notUsed replaces imperative static methods and accessors without running their bodies", () =>
{
    class Unused { static Call() { assert.fail("original static called"); } get value() { assert.fail("original getter called"); } }
    meta.notUsed(Unused, "Call");
    meta.notUsed(Unused.prototype, "value");
    meta.define("TargetUnusedKinds")(Unused);
    assert.throws(() => Unused.Call(), /Call/);
    assert.throws(() => new Unused().value, /value/);
});


test("own complete attributes keep explicit flags and aliases without Carbon origin or inherited flags", () =>
{
    class Parent { value = 0; }
    class Child extends Parent {}
    CjsSchema.defineEnum({ ZERO: 0 }, { name: "Goal3.OwnEnum", chooser: [{name:"ZERO",value:0}] });
    meta.decorateField(Parent, "value", meta.mapAttribute(meta.READWRITE | meta.PERSIST), type.int32);
    meta.define("Goal3OwnParent")(Parent);
    meta.decorateField(Child, "value", meta.mapAttribute(meta.READ, "alias"), type.enum("Goal3.OwnEnum"));
    meta.define("Goal3OwnChild")(Child);
    const member = memberRows(Child).find(m => m.name === "alias");
    assert.equal(member.flags & (EDITFLAGS.MODMASK | EDITFLAGS.SERMASK), EDITFLAGS.READ);
    assert.equal(member.editFlags, meta.READ);
    // Ours: the row says so, and is not part of the Carbon-style type info (TypeInfo.cpp:118-148).
    assert.equal(member.origin, ClassInfo.Origin.BLUE_IMPOSTER);
    assert.equal(new BlueClasses().GetTypeInfo(new Child())[2].alias, undefined);
    assert.equal(memberRows(Parent)[0].editFlags, 19);
    for (const invalid of [-1, 1.5, NaN, Infinity, 0x100000000]) assert.throws(() => meta.mapAttribute(invalid), /flags/);
    assert.throws(() => meta.mapAttribute(meta.READ, ""), /non-empty/);
    assert.equal(meta.EDIT_FORCELONG, exposure.EDIT_FORCELONG);
});

test("legacy named/indexed own attributes coexist with zero-mask target declarations", () =>
{
    class Sample { value = 0; other = 0; }
    meta.decorateField(Sample, "value", meta.mapAttribute(meta.NONE, "legacy"), meta.mapAttribute(meta.READWRITE), type.float32);
    meta.decorateField(Sample, "other", meta.mapAttribute(meta.NONE), type.int32);
    meta.define("Goal3LegacyAttribute")(Sample);
    const members=memberRows(Sample);
    assert.equal(members.find(m=>m.name==="legacy").key,"value");
    assert.equal(members.find(m=>m.name==="legacy").origin,ClassInfo.Origin.BLUE_IMPOSTER);
    assert.equal(members.find(m=>m.name==="other").flags & (EDITFLAGS.MODMASK | EDITFLAGS.SERMASK), 0);
});

test("object ownership aliases preserve complete legacy class information and Blue type view", () =>
{
    class Item {}
    meta.define("Goal3ObjectItem")(Item);
    const pairs=[["rootRef","ref"]];
    for(const [oldName,newName] of pairs) for(const argument of ["Goal3ObjectItem",Item])
    {
        class Old { value = null; }
        class New { value = null; }
        meta.decorateField(Old,"value",type[oldName](argument),meta.mapAttribute(meta.READWRITE));
        meta.decorateField(New,"value",type.object[newName](argument),meta.mapAttribute(meta.READWRITE));
        const suffix=typeof argument==="string"?"Name":"Class";
        meta.define(`Goal3Old${oldName}${suffix}`)(Old);
        meta.define(`Goal3New${oldName}${suffix}`)(New);
        assert.deepEqual(memberRows(New).map(comparable),memberRows(Old).map(comparable));
        assert.deepEqual(new BlueClasses().GetTypeInfo(new New())[2],new BlueClasses().GetTypeInfo(new Old())[2]);
        assert.equal(memberRows(New)[0].lifecycle,undefined);
    }
});

test("Stage-3 own attributes and all object aliases register before construction", async () =>
{
    const schemaUrl=new URL("../../src/blue/schema/index.js",import.meta.url).href;
    const source=`import {meta,type} from ${JSON.stringify(schemaUrl)};
      @meta.define("Goal3StageOwn") export class Sample {
        @meta.mapAttribute(meta.READ | meta.PERSIST, "alias") @type.float32 value=2;
        @type.object.embed("Goal3ObjectItem") embedded=null;
        @type.object.ref("Goal3ObjectItem") counted=null;
        @type.object.weak("Goal3ObjectItem") weak=null;
      }`;
    const code=transformSync(source,{configFile:false,babelrc:false,plugins:[[decoratorsPlugin,{version:"2023-11"}]]}).code;
    const {Sample}=await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
    const members=memberRows(Sample);
    assert.equal(members.find(m=>m.name==="alias").editFlags,17);
    assert.deepEqual(members.filter(m=>m.name!=="alias").map(m=>carbonTypeOfEntry(m).kind),["root","rootRef","rootWeak"]);
    assert.equal(new Sample().value,2);
});

test("separate Stage-3 interface maps preserve native row order while imperative maps append", async () =>
{
    const exposureUrl = new URL("../../src/blue/exposure/be.js", import.meta.url).href;
    const source = `import { exposure } from ${JSON.stringify(exposureUrl)};
      export class First {} export class Second {}
      @exposure.define("Goal4bOrderedStage")
      @exposure.mapInterface(First)
      @exposure.mapInterface(Second)
      export class Sample {}`;
    const code = transformSync(source, { configFile: false, babelrc: false,
        plugins: [[decoratorsPlugin, {version: "2023-11"}]] }).code;
    const { Sample, First, Second } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
    assert.deepEqual([...mappedInterfaces(Sample)], [IRoot, Sample, First, Second]);

    class Imperative {}
    exposure.mapInterface(First)(Imperative);
    exposure.mapInterface(Second)(Imperative);
    exposure.define("Goal4bOrderedImperative")(Imperative);
    assert.deepEqual([...mappedInterfaces(Imperative)], [IRoot, Imperative, First, Second]);

    class Legacy {}
    CjsSchema.exposure.mapInterface(First, Second)(Legacy);
    meta.define("Goal4bOrderedLegacy")(Legacy);
    assert.deepEqual([...mappedInterfaces(Legacy)], [IRoot, Legacy, First, Second]);
    for (const Constructor of [Sample, Imperative, Legacy]) unregisterClass(getRegisteredClassName(Constructor));
});

test("class donor comments leave registration, rows and factory policy unchanged", () =>
{
    /** Carbon: NativeDonor (native/Donor.h:1) */
    class Sample { Run() {} }
    meta.decorateMethod(Sample, "Run", exposure.mapMethod());
    exposure.define("CommentDonorExplicit")(Sample);
    const record = ClassInfo.exposeToBlue(Sample);
    assert.equal(getRegisteredConstructor("CommentDonorExplicit"), Sample);
    assert.equal(getRegisteredConstructor("NativeDonor"), null);
    for (const key of ["carbon", "donors", "modelledOn"]) assert.equal(Object.hasOwn(record, key), false);
    assert.deepEqual([...mappedInterfaces(Sample)], [IRoot, Sample]);
    assert.equal(getClassRegistration("CommentDonorExplicit").createFn().constructor, Sample);
});

test("Stage-3 donor comments coexist with exposure without registering donor identities", async () =>
{
    const schemaUrl = new URL("../../src/blue/schema/index.js", import.meta.url).href;
    const targetUrl = new URL("../../src/blue/exposure/be.js", import.meta.url).href;
    const source = `import { meta, type } from ${JSON.stringify(schemaUrl)};
        import { exposure } from ${JSON.stringify(targetUrl)};
        /**
         * Carbon: CommentNativeDonor (native/Donor.h:1-3)
         * Modelled on: ShapeDonor (native/Shape.h:2)
         */
        @exposure.define("CommentDonorStage3")
        export class Sample {
            @exposure.mapAttribute(exposure.READWRITE) @type.float32 value = 2;
            @exposure.mapMethod() Run() { return this.value; }
        }`;
    const code = transformSync(source, { configFile: false, babelrc: false,
        plugins: [[decoratorsPlugin, { version: "2023-11" }]] }).code;
    const revision = getClassRegistrationRevision();
    const { Sample } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
    assert.equal(getClassRegistrationRevision(), revision + 1);
    assert.equal(getRegisteredConstructor("CommentDonorStage3"), Sample);
    assert.equal(getRegisteredConstructor("CommentNativeDonor"), null);
    const record = ClassInfo.exposeToBlue(Sample);
    for (const key of ["carbon", "donors", "modelledOn"]) assert.equal(Object.hasOwn(record, key), false);
    assert.equal(memberRows(Sample)[0].name, "value");
    assert.deepEqual([...mappedInterfaces(Sample)], [IRoot, Sample]);
    assert.equal(new Sample().Run(), 2);
});

test("a function exposed under two names keeps the second MAP_METHOD line as an alias (CE-214)", async () =>
{
    const schemaUrl = new URL("../../src/blue/schema/index.js", import.meta.url).href;
    const targetUrl = new URL("../../src/blue/exposure/be.js", import.meta.url).href;
    const source = `import { meta } from ${JSON.stringify(schemaUrl)};
        import { exposure } from ${JSON.stringify(targetUrl)};
        @exposure.define("TwoNamesStage3")
        export class Sample {
            @exposure.mapMethodAndWrap("Wrong") @exposure.mapMethodAndWrap() Right() {}
            @exposure.mapMethod() @exposure.mapMethod() Once() {}
        }`;
    const code = transformSync(source, { configFile: false, babelrc: false,
        plugins: [[decoratorsPlugin, { version: "2023-11" }]] }).code;
    const { Sample } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
    const methods = key => ClassInfo.exposeToBlue(Sample).pyMethodTable.filter(row => row.key === key).map(row => [ row.name, row.macro ]);
    assert.deepEqual(methods("Right"), [ [ "Right", "MAP_METHOD_AND_WRAP" ], [ "Wrong", "MAP_METHOD_AND_WRAP" ] ]);
    assert.deepEqual(methods("Once"), [ [ "Once", "MAP_METHOD" ] ]);
    unregisterClass("TwoNamesStage3");
});

test("mapProperty__Field* on a plain field carries the macro's flags and no accessor pair; the bare forms refuse a field", async () =>
{
    const schemaUrl = new URL("../../src/blue/schema/index.js", import.meta.url).href;
    const targetUrl = new URL("../../src/blue/exposure/be.js", import.meta.url).href;
    const source = `import { type } from ${JSON.stringify(schemaUrl)};
        import { exposure } from ${JSON.stringify(targetUrl)};
        @exposure.define("PropertyOnFieldStage3")
        export class Sample {
            @exposure.mapPropertyReadOnly__Field() @type.uint32 width = 3;
            @exposure.mapProperty__Field("depth") @type.float32 depthValue = 1;
            @exposure.mapPropertyPersisted__Field() @type.string title = "";
        }`;
    const code = transformSync(source, { configFile: false, babelrc: false,
        plugins: [[decoratorsPlugin, { version: "2023-11" }]] }).code;
    const { Sample } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
    const fields = new Map(memberRows(Sample).map(m => [m.name, m]));
    assert.equal(fields.get("width").editFlags, 1);
    assert.equal(fields.get("width").flags & (EDITFLAGS.MODMASK | EDITFLAGS.SERMASK), EDITFLAGS.READ);
    assert.equal(fields.get("depth").editFlags, 3);
    assert.equal(fields.get("depth").flags & (EDITFLAGS.MODMASK | EDITFLAGS.SERMASK), EDITFLAGS.READ | EDITFLAGS.WRITE);
    assert.equal(fields.get("title").flags & (EDITFLAGS.MODMASK | EDITFLAGS.SERMASK), EDITFLAGS.READ | EDITFLAGS.WRITE | EDITFLAGS.PERSIST);
    assert.equal(propertyRows(Sample).length, 0);
    assert.equal(new Sample().width, 3);
    unregisterClass("PropertyOnFieldStage3");
    const bare = transformSync(`import { exposure } from ${JSON.stringify(targetUrl)};
        export class Refused { @exposure.mapProperty() value = 1; }`, { configFile: false, babelrc: false,
        plugins: [[decoratorsPlugin, { version: "2023-11" }]] }).code;
    await assert.rejects(import(`data:text/javascript;base64,${Buffer.from(bare).toString("base64")}`), /decorate a getter/);
});

test("standalone Stage-3 native identity still registers before its module is consumed", async () =>
{
    const schemaUrl = new URL("../../src/blue/schema/index.js", import.meta.url).href;
    const source = `import { meta, type } from ${JSON.stringify(schemaUrl)};
        @meta.define("StandaloneNativeDonor")
        export class Sample { @type.float32 value = 4; }`;
    const code = transformSync(source, { configFile: false, babelrc: false,
        plugins: [[decoratorsPlugin, { version: "2023-11" }]] }).code;
    const revision = getClassRegistrationRevision();
    const { Sample } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
    assert.equal(getClassRegistrationRevision(), revision + 1);
    assert.equal(getRegisteredConstructor("StandaloneNativeDonor"), Sample);
    assert.equal(rowsOf(Sample)[0].name, "value");
    assert.equal(hasOwnInterfaceTable(Sample), false);
});
