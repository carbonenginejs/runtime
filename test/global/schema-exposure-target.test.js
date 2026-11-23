import assert from "node:assert/strict";
import test from "node:test";
import { transformSync } from "@babel/core";
import decoratorsPlugin from "@babel/plugin-proposal-decorators";
import { IRoot } from "../../src/blue/exposure/IRoot.js";
import { unregisterClass, getClassRegistration, getClassRegistrationRevision } from "../../src/blue/exposure/classes/registry.js";
import { exposure } from "#be";
import { be, meta, type } from "../../src/blue/schema/index.js";
import { blueEnums } from "../../src/global/enums/CjsBlueEnumRegistry.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
import { getRegisteredClassName } from "../../src/global/blueexposure/className.js";
import { getRegisteredConstructor } from "../../src/global/blueexposure/registry.js";
import { exposedInterfacesOf } from "../support/exposedInterfacesOf.js";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { BlueClasses } from "../../src/blue/exposure/BlueClasses.js";
import { EDITFLAGS } from "../../src/global/consts/blue.js";
const { memberRows, methodRow, propertyRows, rowsOf } = classRows(ClassInfo, carbonTypeOfEntry);
const exposedInterfaces = exposedInterfacesOf(CjsGraph, ClassInfo);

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
    assert.deepEqual([...exposedInterfaces(Exposed)], [IRoot, Exposed]);
    assert.deepEqual(ClassInfo.getData(NativeInterface).interfaceTable, []);
    assert.deepEqual(ClassInfo.getData(OwnInterface).interfaceTable, []);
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
    blueEnums.Register("Target.Flags", { ZERO: 0 }, { chooser: [{name:"ZERO",value:0}] });
    meta.decorateField(Parent, "value", type.int32);
    be.define({ name: "TargetParent", members: [ [ be.ATTR, "value", be.READWRITE | be.PERSIST ] ] })(Parent);
    meta.decorateField(Child, "value", type.int32, type.enum("Target.Flags"));
    exposure.define({ name: "TargetChild", members: [ [ exposure.ATTR_CHOOSER, "value", exposure.READ, "Target.Flags" ] ] })(Child);
    const own = memberRows(Child).find(m => m.owner.ctor === Child);
    assert.equal(own.flags & (EDITFLAGS.MODMASK | EDITFLAGS.SERMASK), EDITFLAGS.READ);
    assert.equal(((memberRows(Parent)[0].flags & EDITFLAGS.PERSIST) !== 0), true);
    const registry = new BlueClasses();
    assert.equal(registry.GetTypeInfo(new Child())[2].value.editflags, exposure.READ);
});

test("property variants enforce their native contract and readonly ignores an extra JS setter", () =>
{
    class ReadOnly { get value() { return 1; } set value(v) { void v; } }
    meta.decorateField(ReadOnly, "value", type.int32);
    exposure.define({ name: "TargetReadOnly", members: [ [ exposure.PROP_RO, "alias", "value" ] ] })(ReadOnly);
    const p = propertyRows(ReadOnly)[0];
    assert.equal(p.name, "alias"); assert.equal(p.setProperty, null);
    assert.equal(p.flags & (EDITFLAGS.MODMASK | EDITFLAGS.SERMASK), EDITFLAGS.READ);
    class Bad { get value() { return 1; } }
    meta.decorateField(Bad, "value", type.int32);
    assert.throws(() => exposure.define({ name: "TargetBad", members: [ [ exposure.PROP, "value" ] ] })(Bad), /requires a setter/);
    class Persisted { get value() { return 1; } set value(v) { void v; } }
    meta.decorateField(Persisted, "value", type.int32);
    exposure.define({ name: "TargetPersisted", members: [ [ exposure.PROP_PERSISTED, "value" ] ] })(Persisted);
    assert.equal(propertyRows(Persisted)[0].editFlags, 19);
});

test("method macro variants preserve their alias; notUsed throws", () =>
{
    class Sample { Call() {} Skip() {} Own() {} }
    const modes = { MAP_METHOD:[ undefined ], MAP_METHOD_AND_WRAP:[ exposure.WRAP ], MAP_METHOD_AND_WRAP_OPTIONAL_ARGS:[ exposure.WRAP_OPTIONAL_ARGS, 2 ], MAP_METHOD_AS_METHOD:[ exposure.AS_METHOD ] };
    for (const [macro,mode] of Object.entries(modes))
    {
        class Variant { Call() {} }
        const optional = macro === "MAP_METHOD_AND_WRAP_OPTIONAL_ARGS";
        exposure.define({ name: `Target${macro}`, members: [ [ exposure.METHOD, "alias", ...mode, "Call" ] ] })(Variant);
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
    const targetUrl = new URL("../../src/global/blueexposure/be.js",import.meta.url).href;
    const source = `import {meta,type} from ${JSON.stringify(schemaUrl)};
        import {exposure as target} from ${JSON.stringify(targetUrl)};
        @target.define({ name: "TargetStage3", members: [
          [ target.ATTR_CHOOSER, "value", target.READWRITE | target.PERSIST, null ],
          [ target.METHOD, "call", target.WRAP, "Call" ]
        ] })
        export class Sample {
          @type.float32
          value = 0;
          Call() {}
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
    exposure.define({ name: "TargetInheritedExposed", inherit: [ Base ] })(Exposed);
    meta.define({ name: "TargetInheritedNative", inherit: [ Base ] })(Native);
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
    blueEnums.Register("Goal3.OwnEnum", { ZERO: 0 }, { chooser: [{name:"ZERO",value:0}] });
    meta.decorateField(Parent, "value", type.int32);
    meta.define({ name: "Goal3OwnParent", members: [ [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ] ] })(Parent);
    meta.decorateField(Child, "value", type.int32, type.enum("Goal3.OwnEnum"));
    meta.define({ name: "Goal3OwnChild", members: [ [ meta.ATTR, "alias", meta.READ, "value" ] ] })(Child);
    const member = memberRows(Child).find(m => m.name === "alias");
    assert.equal(member.flags & (EDITFLAGS.MODMASK | EDITFLAGS.SERMASK), EDITFLAGS.READ);
    assert.equal(member.editFlags, meta.READ);
    // Ours: the row says so, and is not part of the Carbon-style type info (TypeInfo.cpp:118-148).
    assert.equal(member.origin, ClassInfo.Origin.BLUE_IMPOSTER);
    assert.equal(new BlueClasses().GetTypeInfo(new Child())[2].alias, undefined);
    assert.equal(memberRows(Parent)[0].editFlags, 19);
    let serial = 0;
    const defineRow = row => { class Invalid { value = 0; } meta.define({ name: `Goal3OwnInvalid${serial++}`, members: [ row ] })(Invalid); };
    for (const invalid of [-1, 1.5, NaN, Infinity, 0x100000000]) assert.throws(() => defineRow([ meta.ATTR, "value", invalid ]), /flags/);
    assert.throws(() => defineRow([ meta.ATTR, "", meta.READ, "value" ]), /non-empty/);
    assert.equal(meta.EDIT_FORCELONG, exposure.EDIT_FORCELONG);
});

test("legacy named/indexed own attributes coexist with zero-mask target declarations", () =>
{
    class Sample { value = 0; other = 0; }
    meta.decorateField(Sample, "value", type.float32);
    meta.decorateField(Sample, "other", type.int32);
    meta.define({ name: "Goal3LegacyAttribute", members: [
        [ meta.ATTR, "legacy", meta.NONE, "value" ],
        [ meta.ATTR, "value", meta.READWRITE ],
        [ meta.ATTR, "other", meta.NONE ]
    ] })(Sample);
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
        meta.decorateField(Old,"value",type[oldName](argument));
        meta.decorateField(New,"value",type.object[newName](argument));
        const suffix=typeof argument==="string"?"Name":"Class";
        const members=[ [ meta.ATTR, "value", meta.READWRITE ] ];
        meta.define({ name: `Goal3Old${oldName}${suffix}`, members })(Old);
        meta.define({ name: `Goal3New${oldName}${suffix}`, members })(New);
        assert.deepEqual(memberRows(New).map(comparable),memberRows(Old).map(comparable));
        assert.deepEqual(new BlueClasses().GetTypeInfo(new New())[2],new BlueClasses().GetTypeInfo(new Old())[2]);
        assert.equal(memberRows(New)[0].lifecycle,undefined);
    }
});

test("Stage-3 own attributes and all object aliases register before construction", async () =>
{
    const schemaUrl=new URL("../../src/blue/schema/index.js",import.meta.url).href;
    const source=`import {meta,type} from ${JSON.stringify(schemaUrl)};
      @meta.define({ name: "Goal3StageOwn", members: [ [ meta.ATTR, "alias", meta.READ | meta.PERSIST, "value" ] ] }) export class Sample {
        @type.float32 value=2;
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

test("Stage-3 and functional interface lists keep their order after IRoot and the class", async () =>
{
    const exposureUrl = new URL("../../src/global/blueexposure/be.js", import.meta.url).href;
    const source = `import { exposure } from ${JSON.stringify(exposureUrl)};
      export class First {} export class Second {}
      exposure.interface("Goal4bOrderedFirst")(First); exposure.interface("Goal4bOrderedSecond")(Second);
      @exposure.define({ name: "Goal4bOrderedStage", interfaces: [ First, Second ] })
      export class Sample {}`;
    const code = transformSync(source, { configFile: false, babelrc: false,
        plugins: [[decoratorsPlugin, {version: "2023-11"}]] }).code;
    const { Sample, First, Second } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
    assert.deepEqual([...exposedInterfaces(Sample)], [IRoot, Sample, First, Second]);

    class Imperative {}
    exposure.define({ name: "Goal4bOrderedImperative", interfaces: [ First, Second ] })(Imperative);
    assert.deepEqual([...exposedInterfaces(Imperative)], [IRoot, Imperative, First, Second]);

    class Legacy {}
    meta.define({ name: "Goal4bOrderedLegacy", interfaces: [ First, Second ] })(Legacy);
    assert.deepEqual([...exposedInterfaces(Legacy)], [IRoot, Legacy, First, Second]);
    for (const Constructor of [Sample, Imperative, Legacy]) unregisterClass(getRegisteredClassName(Constructor));
});

test("class donor comments leave registration, rows and factory policy unchanged", () =>
{
    /** Carbon: NativeDonor (native/Donor.h:1) */
    class Sample { Run() {} }
    exposure.define({ name: "CommentDonorExplicit", members: [ [ exposure.METHOD, "Run" ] ] })(Sample);
    const record = ClassInfo.exposeToBlue(Sample);
    assert.equal(getRegisteredConstructor("CommentDonorExplicit"), Sample);
    assert.equal(getRegisteredConstructor("NativeDonor"), null);
    for (const key of ["carbon", "donors", "modelledOn"]) assert.equal(Object.hasOwn(record, key), false);
    assert.deepEqual([...exposedInterfaces(Sample)], [IRoot, Sample]);
    assert.equal(getClassRegistration("CommentDonorExplicit").createFn().constructor, Sample);
});

test("Stage-3 donor comments coexist with exposure without registering donor identities", async () =>
{
    const schemaUrl = new URL("../../src/blue/schema/index.js", import.meta.url).href;
    const targetUrl = new URL("../../src/global/blueexposure/be.js", import.meta.url).href;
    const source = `import { meta, type } from ${JSON.stringify(schemaUrl)};
        import { exposure } from ${JSON.stringify(targetUrl)};
        /**
         * Carbon: CommentNativeDonor (native/Donor.h:1-3)
         * Modelled on: ShapeDonor (native/Shape.h:2)
         */
        @exposure.define({ name: "CommentDonorStage3", members: [
            [ exposure.ATTR, "value", exposure.READWRITE ],
            [ exposure.METHOD, "Run" ]
        ] })
        export class Sample {
            @type.float32 value = 2;
            Run() { return this.value; }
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
    assert.deepEqual([...exposedInterfaces(Sample)], [IRoot, Sample]);
    assert.equal(new Sample().Run(), 2);
});

test("a function exposed under two names keeps the second MAP_METHOD line as an alias (CE-214)", async () =>
{
    const schemaUrl = new URL("../../src/blue/schema/index.js", import.meta.url).href;
    const targetUrl = new URL("../../src/global/blueexposure/be.js", import.meta.url).href;
    const source = `import { meta } from ${JSON.stringify(schemaUrl)};
        import { exposure } from ${JSON.stringify(targetUrl)};
        @exposure.define({ name: "TwoNamesStage3", members: [
            [ exposure.METHOD, "Right", exposure.WRAP ],
            [ exposure.METHOD, "Wrong", exposure.WRAP, "Right" ],
            [ exposure.METHOD, "Once" ],
            [ exposure.METHOD, "Once" ]
        ] })
        export class Sample {
            Right() {}
            Once() {}
        }`;
    const code = transformSync(source, { configFile: false, babelrc: false,
        plugins: [[decoratorsPlugin, { version: "2023-11" }]] }).code;
    const { Sample } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
    const methods = key => ClassInfo.exposeToBlue(Sample).pyMethodTable.filter(row => row.key === key).map(row => [ row.name, row.macro ]);
    assert.deepEqual(methods("Right"), [ [ "Right", "MAP_METHOD_AND_WRAP" ], [ "Wrong", "MAP_METHOD_AND_WRAP" ] ]);
    assert.deepEqual(methods("Once"), [ [ "Once", "MAP_METHOD" ] ]);
    unregisterClass("TwoNamesStage3");
});

test("a PROP row on a plain field carries the macro's flags and no accessor pair", async () =>
{
    const schemaUrl = new URL("../../src/blue/schema/index.js", import.meta.url).href;
    const targetUrl = new URL("../../src/global/blueexposure/be.js", import.meta.url).href;
    const source = `import { type } from ${JSON.stringify(schemaUrl)};
        import { exposure } from ${JSON.stringify(targetUrl)};
        @exposure.define({ name: "PropertyOnFieldStage3", members: [
            [ exposure.PROP_RO, "width" ],
            [ exposure.PROP, "depth", "depthValue" ],
            [ exposure.PROP_PERSISTED, "title" ]
        ] })
        export class Sample {
            @type.uint32 width = 3;
            @type.float32 depthValue = 1;
            @type.string title = "";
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
    assert.deepEqual(ClassInfo.getData(Sample).interfaceTable, []);
});
