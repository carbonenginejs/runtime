import assert from "node:assert/strict";
import test from "node:test";
import { transformSync } from "@babel/core";
import decoratorsPlugin from "@babel/plugin-proposal-decorators";
import { exposure as be } from "#be";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { EDITFLAGS } from "../../src/global/consts/blue.js";
import { classRows } from "../support/classRows.js";
import { BlueClasses } from "../../src/blue/exposure/BlueClasses.js";
import { mappedInterfaces } from "../../src/blue/compose/interface.js";
import { IRoot } from "../../src/blue/exposure/IRoot.js";
import { blueEnums } from "../../src/global/enums/CjsBlueEnumRegistry.js";
const { memberRows, propertyRows, rowsOf } = classRows(ClassInfo, carbonTypeOfEntry);

blueEnums.RegisterEnum("test.BagProbeEnum", { NONE: 0, ONE: 1 }, { chooser: [ { name: "NONE", value: 0 }, { name: "ONE", value: 1 } ] });

// decorator-upgrade.md § 000a: be.define(bag) declares a class's whole exposure block once, in Carbon's order: its rows, its
// MAP_INTERFACE list, its C++ bases and its EXPOSURE_CHAINTO.

const beUrl = new URL("../../src/blue/exposure/be.js", import.meta.url).href;
const schemaUrl = new URL("../../src/blue/schema/index.js", import.meta.url).href;
async function load(source)
{
    const header = `import { exposure as be } from ${JSON.stringify(beUrl)}; import { meta, type } from ${JSON.stringify(schemaUrl)};\n`;
    const code = transformSync(header + source, { configFile: false, babelrc: false, plugins: [ [ decoratorsPlugin, { version: "2023-11" } ] ] }).code;
    return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}

// The class body. Fields sit in "our" layout order (public, then private), not Carbon's.
const BODY = `
    @type.uint32 count = 0;
    @type.float32 speed = 0;
    @type.int32 mode = 0;
    @type.object.ref("BagProbeTarget") _target = null;
    @type.float32 shown = 0;
    values = new Float32Array(3);
    get stored() { return this._stored; }
    set stored(value) { this._stored = value; }
    _stored = 0;
    get readOnly() { return 1; }
    Rebuild() {}
    Plain() {}
    ResolvePathW() {}`;

const BAG = `
  export class Interface1 {}
  export class Interface2 {}
  @be.define("BagProbeParent")
  export class Parent {}
  @be.define({
    name: "BagProbeBag",
    inherit: [ Interface1 ],
    interfaces: [ Interface1, Interface2 ],
    members: [
      [ be.ATTR_INDEX, "first", be.READWRITE, 0, "values" ],
      [ be.PROP_PERSISTED, "stored" ],
      [ be.ATTR, "target", be.PERSISTONLY, "_target" ],
      [ be.METHOD, "Plain" ],
      [ be.ATTR, "speed", be.READ ],
      [ be.ATTR_CHOOSER, "mode", be.READWRITE | be.PERSIST | be.ENUM, "test.BagProbeEnum" ],
      [ be.PROP, "shown" ],
      [ be.PROP_RO, "readOnlyValue", "readOnly" ],
      [ be.METHOD, "Rebuild", be.WRAP ],
      [ be.ATTR, "count", be.READWRITE | be.PERSIST ],
      [ be.METHOD, "ResolvePath", be.AS_METHOD, "ResolvePathW" ]
    ],
    chainTo: Parent
  })
  export class BagProbeBag
  {${BODY}
  }`;

/** A function's name, for a row's accessors; null for none. */
const fn = value => value === null ? null : `fn:${value.name}`;

/** A row's facts without what differs by construction, its owner: name, storage, type, flags, enum and accessors. */
function comparable(row)
{
    return { name: row.name, key: row.key, index: row.index, role: row.role, type: carbonTypeOfEntry(row), flags: row.flags,
        editFlags: row.editFlags, origin: row.origin, enumType: row.enumType, chooser: row.chooserTable,
        getProperty: fn(row.getProperty), setProperty: fn(row.setProperty) };
}

/** A class's rows by table: its members, properties, all rows and its method table. */
const tables = Class => ({ members: memberRows(Class), properties: propertyRows(Class), fields: rowsOf(Class),
    methods: ClassInfo.exposeToBlue(Class).pyMethodTable });

function byName(list)
{
    return Object.fromEntries(list.map(entry => [ entry.name, comparable(entry) ]));
}

test("a bag registers its members, properties, methods and interfaces in Carbon's order", async () =>
{
    const { BagProbeBag, Interface1, Interface2, Parent } = await load(BAG);
    const right = tables(BagProbeBag);

    assert.deepEqual([ ...mappedInterfaces(BagProbeBag) ], [ IRoot, BagProbeBag, Interface1, Interface2, Parent ],
        "the interface table, in Carbon's order, then the chained parent's");

    assert.deepEqual(ClassInfo.exposeToBlue(BagProbeBag).memberTable.map(row => row.name), [
        "first", "stored", "target", "speed", "mode", "shown", "readOnlyValue", "count"
    ], "the bag keeps its row order");
    assert.deepEqual(right.methods.map(row => row.name), [ "Plain", "Rebuild", "ResolvePath" ], "and its method rows' order");
    assert.deepEqual(right.methods.map(row => [ row.key, row.macro ]), [
        [ "Plain", "MAP_METHOD" ], [ "Rebuild", "MAP_METHOD_AND_WRAP" ], [ "ResolvePathW", "MAP_METHOD_AS_METHOD" ]
    ], "each method row's JS method and macro");

    const rows = byName(right.fields);
    assert.deepEqual([ rows.first.key, rows.first.index ], [ "values", 0 ]);
    assert.deepEqual([ rows.target.key, rows.readOnlyValue.key ], [ "_target", "readOnly" ]);
    assert.deepEqual([ rows.stored.role, rows.readOnlyValue.role, rows.shown.role ], [ "property", "property", "member" ],
        "a PROP row on an accessor is a property, on a plain field a member");
    assert.equal(rows.readOnlyValue.setProperty, null, "MAP_PROPERTY_READONLY takes no setter");
    assert.deepEqual(rows.mode.chooser, [ [ "NONE", 0, "" ], [ "ONE", 1, "" ] ], "the chooser row takes its enum's chooser");
});

test("meta.define(bag) declares ours: the same rows without Carbon's stamp", async () =>
{
    const { OursBag } = await load(`
      @meta.define({ name: "BagProbeOurs", members: [ [ meta.ATTR, "count", meta.READWRITE | meta.PERSIST ] ] })
      export class OursBag { @type.uint32 count = 0; }`);
    const [ member ] = memberRows(OursBag);
    assert.equal(member.name, "count");
    assert.equal(member.origin, ClassInfo.Origin.BLUE_IMPOSTER);
});

test("a bag with a Carbon row after one of our rows throws; Carbon's rows first do not", async () =>
{
    await assert.rejects(load(`
      @meta.define({ name: "BagProbeRowOrderBad", members: [ [ meta.ATTR, "ours", meta.READWRITE ], [ be.ATTR, "carbon", be.READWRITE ] ] })
      export class RowOrderBad { @type.int32 ours = 0; @type.int32 carbon = 0; }`), /follows our row/);
    const { RowOrderGood } = await load(`
      @meta.define({ name: "BagProbeRowOrderGood", members: [ [ be.ATTR, "carbon", be.READWRITE ], [ meta.ATTR, "ours", meta.READWRITE ] ] })
      export class RowOrderGood { @type.int32 ours = 0; @type.int32 carbon = 0; }`);
    assert.deepEqual(ClassInfo.exposeToBlue(RowOrderGood).memberTable.map(row => row.name), [ "carbon", "ours" ]);
});

test("a row naming a method the class lacks, or an unknown kind, fails at class definition", async () =>
{
    await assert.rejects(load(`@be.define({ name: "BagProbeNoMethod", members: [ [ be.METHOD, "Missing", be.WRAP ] ] }) export class A {}`), /no method "Missing"/);
    await assert.rejects(load(`@be.define({ name: "BagProbeBadKind", members: [ [ "nonsense", "x" ] ] }) export class B { x = 0; }`), /unknown row kind/);
});

test("an index row on a float vector member reads as its float component", async () =>
{
    const { BagProbeSphere } = await load(`
      @be.define({ name: "BagProbeSphere", members: [ [ be.ATTR_INDEX, "radius", be.READ, 3, "sphere" ] ] })
      export class BagProbeSphere { @type.vec4 sphere = new Float32Array([ 1, 2, 3, 4 ]); }`);
    const radius = Class => memberRows(Class).find(member => member.name === "radius");
    assert.deepEqual([ radius(BagProbeSphere).key, radius(BagProbeSphere).index, carbonTypeOfEntry(radius(BagProbeSphere)).kind ], [ "sphere", 3, "float32" ]);
    const { IRootReaderBase } = await import("../../src/blue/format/IRootReaderBase.js");
    const readDictionaryValue = IRootReaderBase.readDictionaryValue;
    assert.equal(readDictionaryValue(new BagProbeSphere(), radius(BagProbeSphere)), 4);
});

test("a bag row on an inherited member takes the base's type and the subclass's own flags", async () =>
{
    const { InheritedBag } = await load(`
      @be.define({ name: "BagProbeInheritBase", members: [ [ be.ATTR, "useSRT", be.READ ] ] })
      class Base
      {
        @type.boolean useSRT = false;
        get live() { return 1; }
        Rebuild() {}
      }
      @be.define({ name: "BagProbeInheritedBag", members: [
        [ be.ATTR, "useSRT", be.READWRITE | be.PERSIST ],
        [ be.METHOD, "Rebuild", be.WRAP ]
      ] })
      export class InheritedBag extends Base {}`);
    const useSRT = memberRows(InheritedBag).find(member => member.name === "useSRT" && member.owner.ctor === InheritedBag);
    assert.equal(carbonTypeOfEntry(useSRT).kind, "boolean", "the base member's type");
    assert.equal(((useSRT.flags & EDITFLAGS.PERSIST) !== 0), true, "the subclass's own flags");
    assert.deepEqual(ClassInfo.exposeToBlue(InheritedBag).pyMethodTable.map(row => [ row.name, row.key, row.macro ]),
        [ [ "Rebuild", "Rebuild", "MAP_METHOD_AND_WRAP" ] ], "an inherited method's row names it");
    const methods = Class => Object.keys(BlueClasses._typeInfo(Class, 0)[3]).sort();
    assert.deepEqual(methods(InheritedBag), [ "Rebuild" ]);
});

test("several index rows on one member register in the bag's order", async () =>
{
    const { IndexBag } = await load(`
      @be.define({ name: "BagProbeIndexBag", members: [
        [ be.ATTR_INDEX, "first", be.READ, 0, "v" ],
        [ be.ATTR_INDEX, "second", be.READ, 1, "v" ],
        [ be.ATTR_INDEX, "third", be.READ, 2, "v" ]
      ] })
      export class IndexBag { @type.vec3 v = new Float32Array(3); }`);
    const names = Class => memberRows(Class).map(member => member.name);
    assert.deepEqual(names(IndexBag), [ "first", "second", "third" ]);
});

test("our ATTR row on the member and name of a Carbon row adds its flags and keeps Carbon's", async () =>
{
    const { OursOnBag } = await load(`
      @be.define({ name: "BagProbeOursOnBag", members: [ [ be.ATTR, "origin", be.READ ], [ meta.ATTR, "origin", meta.PERSIST ] ] })
      export class OursOnBag { @type.int32 origin = 0; }`);
    const origin = Class => comparable(memberRows(Class).find(member => member.name === "origin"));
    assert.equal(memberRows(OursOnBag).filter(member => member.name === "origin").length, 1, "one row");
    assert.equal(origin(OursOnBag).editFlags, be.READ, "Carbon's flags");
    assert.equal(((origin(OursOnBag).flags & EDITFLAGS.PERSIST) !== 0), true, "our persist");
});
