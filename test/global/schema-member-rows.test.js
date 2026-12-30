import assert from "node:assert/strict";
import test from "node:test";
import { transformSync } from "@babel/core";
import decoratorsPlugin from "@babel/plugin-proposal-decorators";
import { exposure as be } from "#be";
import { type, meta } from "../../src/blue/exposure/index.js";
import { ClassInfo } from "../../src/blue/exposure/ClassInfo.js";
import { VarEntry } from "../../src/blue/exposure/VarEntry.js";
import { EDITFLAGS } from "../../src/blue/exposure/consts/index.js";
import { classRows } from "../support/classRows.js";
import { BlueClasses } from "../../src/blue/exposure/BlueClasses.js";
const { memberRows, propertyRows, rowsOf } = classRows(ClassInfo);

// One member under two Carbon names: each row of the bag on a member registers its own exposed name over
// the same key with its own flags, in the bag's order.

const beUrl = new URL("../../src/blue/exposure/be.js", import.meta.url).href;
const schemaUrl = new URL("../../src/blue/exposure/index.js", import.meta.url).href;
async function load(source)
{
    const header = `import { exposure as be } from ${JSON.stringify(beUrl)}; import { meta, type } from ${JSON.stringify(schemaUrl)};\n`;
    const code = transformSync(header + source, { configFile: false, babelrc: false, plugins: [ [ decoratorsPlugin, { version: "2023-11" } ] ] }).code;
    return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}

const TWO_NAMES = `
  @be.define({ name: "RowsTwoNames", members: [
    [ be.ATTR, "currentValue", be.READ, "value" ],
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ]
  ] })
  export class RowsTwoNames
  {
    @type.float32
    value = 1;
  }`;

test("a second attribute row adds its own exposed name with its own flags", async () =>
{
    const { RowsTwoNames } = await load(TWO_NAMES);
    const members = Object.fromEntries(memberRows(RowsTwoNames).map(member => [ member.name, member ]));
    assert.deepEqual(Object.keys(members), [ "currentValue", "value" ], "the bag's order, the order of Carbon's rows");
    assert.equal(members.value.key, "value");
    assert.equal(members.currentValue.key, "value");
    assert.equal(members.value.editFlags & (EDITFLAGS.MODMASK | EDITFLAGS.SERMASK), EDITFLAGS.READ | EDITFLAGS.WRITE | EDITFLAGS.PERSIST);
    assert.equal(members.currentValue.editFlags & (EDITFLAGS.MODMASK | EDITFLAGS.SERMASK), EDITFLAGS.READ);
    assert.equal(members.value.editFlags, 19);
    assert.equal(members.currentValue.editFlags, 1);
    assert.equal(VarEntry.typeNameOf(members.currentValue), "float32", "the alias shares the member's type");
    assert.equal(rowsOf(RowsTwoNames).filter(field => field.name === "value").length, 1, "one storage, one field");
});

test("the READ name refuses a script write and the persisted name reads from a file bag", async () =>
{
    const { RowsTwoNames } = await load(TWO_NAMES);
    const members = Object.fromEntries(memberRows(RowsTwoNames).map(member => [ member.name, member ]));
    assert.equal((members.currentValue.editFlags & EDITFLAGS.WRITE) !== 0, false, "READ-only: a script write is refused");
    assert.equal((members.value.editFlags & EDITFLAGS.WRITE) !== 0, true);
    assert.equal(((members.value.editFlags & EDITFLAGS.PERSIST) !== 0), true, "the persisted name is read from and written to files");
    assert.equal(((members.currentValue.editFlags & EDITFLAGS.PERSIST) !== 0), false, "the READ name is not persisted");
});

test("type information lists both names, each with its own flags", async () =>
{
    const { RowsTwoNames } = await load(TWO_NAMES);
    const info = BlueClasses._typeInfo(RowsTwoNames, 0);
    const members = info.find(section => section && typeof section === "object" && "value" in section && "currentValue" in section);
    assert.ok(members, "both names are in the type information");
});

test("property rows also keep a second name", async () =>
{
    const { RowsProp } = await load(`
      @be.define({ name: "RowsProp", members: [
        [ be.PROP_RO, "level", "amount" ],
        [ be.PROP, "amount" ]
      ] })
      export class RowsProp
      {
        get amount() { return 1; }
        set amount(value) {}
      }`);
    const props = Object.fromEntries(propertyRows(RowsProp).map(property => [ property.name, property ]));
    assert.deepEqual(Object.keys(props).sort(), [ "amount", "level" ]);
    // MAP_PROPERTY has a setter and READWRITE; MAP_PROPERTY_READONLY no setter and READ.
    assert.deepEqual([ props.amount.setProperty !== null, props.amount.editFlags ], [ true, 3 ]);
    assert.deepEqual([ props.level.setProperty !== null, props.level.editFlags ], [ false, 1 ]);
});

test("the functional define registers the same rows", () =>
{
    class RowsCalled { value = 1; }
    meta.decorateField(RowsCalled, "value", type.float32);
    be.define({ name: "RowsCalled", members: [
        [ be.ATTR, "value", be.READWRITE | be.PERSIST ],
        [ be.ATTR, "currentValue", be.READ, "value" ]
    ] })(RowsCalled);
    const names = memberRows(RowsCalled).map(member => member.name).sort();
    assert.deepEqual(names, [ "currentValue", "value" ]);
});

test("an ATTR_INDEX row names one element of an array member and leaves the array without a declaration of its own", async () =>
{
    const { RowsIndexed } = await load(`
      @be.define({ name: "RowsIndexed", members: [
        [ be.ATTR_INDEX, "First", be.READWRITE | be.PERSIST, 0, "slots" ],
        [ be.ATTR_INDEX, "Second", be.READ, 1, "slots" ]
      ] })
      export class RowsIndexed
      {
        @type.array({ kind: "color" })
        slots = [ [ 1, 1, 1, 1 ], [ 0, 0, 0, 1 ] ];
      }`);
        assert.deepEqual(memberRows(RowsIndexed).map(member => [ member.name, member.key, member.index ]), [ [ "First", "slots", 0 ], [ "Second", "slots", 1 ] ]);
    assert.deepEqual(memberRows(RowsIndexed).map(member => VarEntry.typeNameOf(member)), [ "color", "color" ], "each slot has the element type");
    assert.deepEqual(memberRows(RowsIndexed).map(member => member.editFlags), [ 19, 1 ]);
    assert.equal(rowsOf(RowsIndexed).some(field => field.name === "slots"), false, "the array hosts rows and declares nothing itself");
});

test("an indexed row needs its flags, a name and an index", () =>
{
    let serial = 0;
    const define = row =>
    {
        class RowsIndexedBad { slots = [ [ 1, 1, 1, 1 ], [ 0, 0, 0, 1 ] ]; }
        meta.decorateField(RowsIndexedBad, "slots", type.array({ kind: "color" }));
        be.define({ name: `RowsIndexedBad${serial++}`, members: [ row ] })(RowsIndexedBad);
    };
    assert.throws(() => define([ be.ATTR_INDEX, "First", undefined, 0, "slots" ]), /flags/);
    assert.throws(() => define([ be.ATTR_INDEX, undefined, be.READ, 0, "slots" ]), /non-empty/);
    assert.throws(() => define([ be.ATTR_INDEX, "First", be.READ, undefined, "slots" ]), /element index/);
});

// Carbon keeps every MAP_ATTRIBUTE line, so two lines under one name are two rows (Tr2FontMeasurer_Blue.cpp:27-31 and
// :89-93 map letterSpace twice); the refusal of a repeated name is gone with it.
test("two rows with one exposed name are both kept, identical or not, each with its own flags", () =>
{
    let serial = 0;
    const define = rows =>
    {
        class RowsDup { value = 1; }
        meta.decorateField(RowsDup, "value", type.float32);
        be.define({ name: `RowsDup${serial++}`, members: rows })(RowsDup);
        return ClassInfo.getData(RowsDup).memberTable.map(row => [ row.name, row.key, row.editFlags ]);
    };
    assert.deepEqual(define([ [ be.ATTR, "value", be.READWRITE ], [ be.ATTR, "value", be.READWRITE ] ]), [ [ "value", "value", be.READWRITE ], [ "value", "value", be.READWRITE ] ]);
    assert.deepEqual(define([ [ be.ATTR, "value", be.READ ], [ be.ATTR, "value", be.READWRITE ] ]), [ [ "value", "value", be.READ ], [ "value", "value", be.READWRITE ] ]);
    assert.deepEqual(define([ [ be.ATTR, "same", be.READ, "value" ], [ be.ATTR, "same", be.READWRITE, "value" ] ]), [ [ "same", "value", be.READ ], [ "same", "value", be.READWRITE ] ]);
});

test("two indexed rows with one exposed name are both kept", () =>
{
    class RowsIndexedDup { slots = [ [ 1, 1, 1, 1 ], [ 0, 0, 0, 1 ] ]; }
    meta.decorateField(RowsIndexedDup, "slots", type.array({ kind: "color" }));
    be.define({ name: "RowsIndexedDup", members: [
        [ be.ATTR_INDEX, "Same", be.READ, 0, "slots" ],
        [ be.ATTR_INDEX, "Same", be.READ, 1, "slots" ]
    ] })(RowsIndexedDup);
    assert.deepEqual(ClassInfo.getData(RowsIndexedDup).memberTable.map(row => [ row.name, row.index ]), [ [ "Same", 0 ], [ "Same", 1 ] ]);
});

test("a scalar float field starts at float precision without changing a property, double or list", async () =>
{
    const { StoredFloats } = await load(`
      export class StoredFloats
      {
        @type.float32
        @meta.ui({ group: "Angle" })
        angle = Math.PI / 2;

        @type.float32
        zero = -0;

        @type.float64
        scale = 0.1;

        @type.float32.array(2)
        pair = [0.1, 0.2];

        @type.float32
        get amount() { return this.angle; }
      }`);
    const value = new StoredFloats();
    assert.equal(value.angle, Math.fround(Math.PI / 2));
    assert.equal(value.amount, value.angle);
    assert.equal(value.zero, -0);
    assert.equal(value.scale, 0.1);
    assert.deepEqual(value.pair, [0.1, 0.2]);
});
