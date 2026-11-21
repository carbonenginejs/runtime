import assert from "node:assert/strict";
import test from "node:test";
import { transformSync } from "@babel/core";
import decoratorsPlugin from "@babel/plugin-proposal-decorators";
import { exposure as be } from "#be";
import { CjsSchema, meta, type } from "../../src/blue/schema/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { EDITFLAGS } from "../../src/global/consts/blue.js";
import { classRows } from "../support/classRows.js";
import { BlueClasses } from "../../src/blue/exposure/BlueClasses.js";
import { getClassRegistration } from "../../src/blue/exposure/classes/registry.js";
const { memberRows, methodRow, propertyRows } = classRows(ClassInfo, carbonTypeOfEntry);

// decorator-upgrade.md § 00 "Inherited members mapped by a subclass": every be.map* decorator also works above a class, naming a member
// the class inherits. The row lands in the subclass's own table, the base's table keeps what it had, and the name is required.
// Every row runs before the class registers, so it sits below `@be.define` (nearest the class): its define builds the tables once.

const beUrl = new URL("../../src/blue/exposure/be.js", import.meta.url).href;
const schemaUrl = new URL("../../src/blue/schema/index.js", import.meta.url).href;
async function load(source)
{
    const header = `import { exposure as be } from ${JSON.stringify(beUrl)}; import { meta, type } from ${JSON.stringify(schemaUrl)};\n`;
    const code = transformSync(header + source, { configFile: false, babelrc: false, plugins: [ [ decoratorsPlugin, { version: "2023-11" } ] ] }).code;
    return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}

test("a method mapped above a subclass lands in the subclass's own table, not the base's", async () =>
{
    const { Base, Sub, Other } = await load(`
      @meta.define("InhBase")
      export class Base { @meta.noop Rebuild() { return 1; } @meta.noop Other() { return 2; } }
      @be.define("InhSub")
      @be.mapMethodAndWrap("Rebuild")
      export class Sub extends Base {}
      @be.define("InhOther")
      export class Other extends Base {}`);
    const row = methodRow(Sub, "Rebuild");
    assert.equal(row.macro, "MAP_METHOD_AND_WRAP");
    assert.equal(methodRow(Base, "Rebuild"), null);
    assert.equal(methodRow(Other, "Rebuild"), null);
    assert.equal(new Sub().Rebuild(), 1, "no override is written");
    const info = BlueClasses._typeInfo(Sub, 0)[3];
    assert.ok("Rebuild" in info);
});

test("methods take an array of names, and every method macro kind records its own macro", async () =>
{
    const { Sub } = await load(`
      export class Base { A() {} B() {} C() {} D() {} }
      @be.define("InhArrSub")
      @be.mapMethod("D")
      @be.mapMethodAsMethod("C")
      @be.mapMethodAndWrapOptionalArgs(2, "B")
      @be.mapMethodAndWrap(["A"])
      export class Sub extends Base {}`);
    const macros = Object.fromEntries(ClassInfo.exposeToBlue(Sub).pyMethodTable.map(m => [ m.name, m.macro ]));
    assert.deepEqual(macros, { A: "MAP_METHOD_AND_WRAP", B: "MAP_METHOD_AND_WRAP_OPTIONAL_ARGS", C: "MAP_METHOD_AS_METHOD", D: "MAP_METHOD" });
    assert.equal(ClassInfo.exposeToBlue(Sub).pyMethodTable.find(m => m.name === "B").numOptional, 2);
    const two = await load(`
      export class Base { A() {} B() {} }
      @be.define("InhTwoSub")
      @be.mapMethodAndWrap(["A", "B"])
      export class Sub extends Base {}`);
    assert.deepEqual(ClassInfo.exposeToBlue(two.Sub).pyMethodTable.map(m => m.name).sort(), [ "A", "B" ]);
});

test("an inherited property is mapped by the subclass with its own flags", async () =>
{
    const { Base, Sub } = await load(`
      @meta.define("InhPropBase")
      export class Base {
        get partTag() { return 3; }
        get both() { return 1; }
        set both(value) {}
        get saved() { return 1; }
        set saved(value) {}
      }
      @be.define("InhPropSub")
      @be.mapPropertyPersisted("saved")
      @be.mapProperty("both")
      @be.mapPropertyReadOnly("partTag")
      export class Sub extends Base {}`);
    // Each macro by the row it writes: Carbon's flags and whether it has a setter.
    const rows = Object.fromEntries(propertyRows(Sub).map(p => [ p.name, [ p.editFlags, p.setProperty !== null ] ]));
    assert.deepEqual(rows, { partTag: [ be.READ, false ], both: [ be.READWRITE, true ], saved: [ be.READWRITE | be.PERSIST, true ] });
    assert.equal(((propertyRows(Sub).find(p => p.name === "partTag").flags & EDITFLAGS.WRITE) !== 0), false);
    assert.equal(((propertyRows(Sub).find(p => p.name === "saved").flags & EDITFLAGS.PERSIST) !== 0), true);
    assert.equal(ClassInfo.getData(Base).memberTable.length, 0, "the base exposes nothing");
    assert.equal(new Sub().partTag, 3);
});

test("an inherited field is mapped as an attribute, with a chooser, or as a field property", async () =>
{
    const { Sub, Base } = await load(`
      @meta.define("InhAttrBase")
      export class Base { @type.int32 plain = 0; @type.int32 chosen = 0; @type.uint32 owner = 0; }
      @be.define("InhAttrSub")
      @be.mapPropertyReadOnly__Field("owner")
      @be.mapAttributeWithChooser(be.READWRITE | be.PERSIST | be.ENUM, null, "chosen")
      @be.mapAttribute(be.READ, "plain")
      export class Sub extends Base {}`);
    // The schema lists inherited declarations beside the class's own, as it does for any redeclared member; the subclass's row is the one it declares.
    const own = name => memberRows(Sub).find(m => m.name === name && m.owner.ctor === Sub);
    // Each macro by the row it writes: its role and Carbon's flags (a __Field property is a plain field's row).
    const members = Object.fromEntries([ "plain", "chosen", "owner" ].map(name => [ name, [ own(name).role, own(name).editFlags ] ]));
    assert.deepEqual(members, { plain: [ "member", be.READ ], chosen: [ "member", be.READWRITE | be.PERSIST | be.ENUM ], owner: [ "member", be.READ ] });
    assert.equal(carbonTypeOfEntry(own("plain")).kind, "int32", "the inherited type is kept");
    assert.equal(carbonTypeOfEntry(own("owner")).kind, "uint32");
    assert.equal(ClassInfo.getData(Base).memberTable.length, 0, "the base exposes nothing");
});

test("above a class the name is required, a single string for non-methods, and must name a member for methods and properties", () =>
{
    class Base { Go() {} get prop() { return 1; } }
    for (const name of [ "mapMethod", "mapMethodAndWrap", "mapMethodAsMethod",
        "mapProperty", "mapPropertyReadOnly", "mapPropertyPersisted", "mapProperty__Field", "mapPropertyReadOnly__Field", "mapPropertyPersisted__Field" ])
        assert.throws(() => { class Sub extends Base {} be[name]()(Sub); }, /requires the name of the inherited member/, name);
    assert.throws(() => { class Sub extends Base {} be.mapMethodAndWrapOptionalArgs(1)(Sub); }, /requires the name of the inherited member/);
    // Carbon always writes the optional-argument count (BlueExposureMacrosPython.h:140).
    assert.throws(() => be.mapMethodAndWrapOptionalArgs("Go"), /optional-argument count/);
    assert.throws(() => be.mapMethodAndWrapOptionalArgs(), /optional-argument count/);
    assert.throws(() => { class Sub extends Base {} be.mapAttribute(be.READ)(Sub); }, /requires the name of the inherited member/);
    assert.throws(() => { class Sub extends Base {} be.mapAttributeWithChooser(be.READ, null)(Sub); }, /requires the name of the inherited member/);
    assert.throws(() => { class Sub extends Base {} be.mapMethodAndWrap([])(Sub); }, /requires the name/);
    assert.throws(() => { class Sub extends Base {} be.mapMethodAndWrap([ "Go", "" ])(Sub); }, /requires the name/);
    assert.throws(() => { class Sub extends Base {} be.mapProperty([ "prop" ])(Sub); }, /only methods take an array/);
    assert.throws(() => { class Sub extends Base {} be.mapAttribute(be.READ, [ "x" ])(Sub); }, /only methods take an array/);
    assert.throws(() => { class Sub extends Base {} be.mapMethodAndWrap("Missing")(Sub); }, /does not have or inherit/);
    assert.throws(() => { class Sub extends Base {} be.mapPropertyReadOnly("missing")(Sub); }, /does not have or inherit/);
});

test("below a member the name stays the optional exposed name and an array is refused", () =>
{
    class Base { Go() {} }
    assert.throws(() => be.mapMethodAndWrap([ "A" ])(Base.prototype, "Go"), /array of names only above a class/);
    class Own { Go() {} }
    be.mapMethodAndWrap("go")(Own.prototype, "Go");
    meta.define("InhOwn")(Own);
    assert.equal(ClassInfo.exposeToBlue(Own).pyMethodTable.find(m => m.key === "Go").name, "go");
});

test("the subclass's row is Carbon's complete row: its flags replace the base's instead of overlaying them", async () =>
{
    const { Base, Sub } = await load(`
      @meta.define("InhFlagBase")
      export class Base { @be.mapAttribute(be.READWRITE | be.PERSIST | be.NOTIFY) @type.boolean display = true; }
      @be.define("InhFlagSub")
      @be.mapAttribute(be.READWRITE | be.PERSIST, "display")
      export class Sub extends Base {}`);
    const own = memberRows(Sub).find(m => m.name === "display" && m.owner.ctor === Sub);
    assert.equal(((own.flags & EDITFLAGS.NOTIFY) !== 0), false, "the base's NOTIFY does not survive");
    assert.equal(((own.flags & EDITFLAGS.WRITE) !== 0), true);
    assert.equal(((own.flags & EDITFLAGS.PERSIST) !== 0), true);
    assert.equal(own.editFlags, be.READWRITE | be.PERSIST);
    assert.equal(carbonTypeOfEntry(own).kind, "boolean", "what the row does not define stays inherited");
    const base = memberRows(Base).find(m => m.name === "display");
    assert.equal(((base.flags & EDITFLAGS.NOTIFY) !== 0), true, "the base keeps its own flags");
    assert.equal(base.editFlags, be.READWRITE | be.PERSIST | be.NOTIFY);
});

test("be.abstract and meta.abstract above a class mark it abstract, below the identity decorator", async () =>
{
    const { Plain, Marked, Ours } = await load(`
      @be.define("AbstractPlain") export class Plain {}
      @be.define("AbstractMarked") @be.abstract export class Marked {}
      @meta.define("AbstractOurs") @meta.abstract export class Ours {}`);
    assert.equal(getClassRegistration("AbstractMarked").flags, 1, "Blue refuses to construct it");
    assert.equal(getClassRegistration("AbstractPlain").flags, 0);
    assert.equal(getClassRegistration("AbstractOurs").flags, 1);
    class Late2 {}
    be.define("AbstractLate")(Late2);
    assert.throws(() => be.abstract(Late2), /added to AbstractLate after it registered/);
});
