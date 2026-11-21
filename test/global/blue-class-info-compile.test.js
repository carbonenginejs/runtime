import assert from "node:assert/strict";
import { test } from "node:test";
import { ImportDist } from "../support/allDistClasses.js";

// ClassInfo is compiled once per class at registration (global/blueexposure/compileRecord.js), into the object the
// registration carries. A late chain or interface recompiles into that same object, and an enum named by a
// member resolves on first read, as it may register after the class.

const { type, meta } = await ImportDist("blue/schema/index.js");
const { exposure: be } = await ImportDist("blue/exposure/be.js");
const { getClassRegistration } = await ImportDist("global/blueexposure/registry.js");
const { ClassInfo, blue } = await ImportDist("blue/index.js");
const { EDITFLAGS } = await ImportDist("global/consts/blue.js");

test("the registration carries the class's ClassInfo, compiled at define", () =>
{
  class CompiledProbe
  {
    speed = 0;
  }
  meta.decorateField(CompiledProbe, "speed", be.mapAttribute(be.READWRITE | be.PERSIST), type.float32);
  be.define("CompiledProbe")(CompiledProbe);

  const registration = getClassRegistration("CompiledProbe");
  assert.equal(registration.classInfo, ClassInfo.exposeToBlue(CompiledProbe));
  assert.equal(registration.classInfo, blue.classes.GetInfo("CompiledProbe"));
  assert.deepEqual(registration.classInfo.memberTable.map(row => row.name), [ "speed" ]);
  assert.equal(registration.classInfo.memberTable[0].editFlags, EDITFLAGS.READWRITE | EDITFLAGS.PERSIST);
});

test("a chain or interface declared after the class's define is refused: the define built the record once", () =>
{
  class LateChainBase
  {
    size = 0;
  }
  meta.decorateField(LateChainBase, "size", be.mapAttribute(be.READWRITE | be.PERSIST), type.float32);
  be.define("LateChainBase")(LateChainBase);

  class LateChainChild
  {
    name = "";
  }
  meta.decorateField(LateChainChild, "name", be.mapAttribute(be.READWRITE | be.PERSIST), type.string);
  be.define("LateChainChild")(LateChainChild);

  const held = ClassInfo.exposeToBlue(LateChainChild);
  const notify = blue.classes.GetClassRegistration("INotify").type;
  assert.throws(() => be.exposureChainTo(LateChainBase)(LateChainChild), /LateChainChild: its chainTo declared after the class's define/);
  assert.throws(() => be.mapInterface(notify)(LateChainChild), /LateChainChild: its interface declared after the class's define/);
  assert.equal(ClassInfo.exposeToBlue(LateChainChild), held);
  assert.equal(held.parentClassInfo, null);
  assert.equal(held.interfaceTable.includes("INotify"), false);
});

test("an enum that registers after its class resolves on first read", () =>
{
  class LateEnumHost
  {
    mode = 0;
  }
  meta.decorateField(LateEnumHost, "mode", be.mapAttributeWithChooser(be.READWRITE | be.PERSIST | be.ENUM, "step6.LateChooser"), type.int32);
  be.define("LateEnumHost")(LateEnumHost);
  const row = ClassInfo.exposeToBlue(LateEnumHost).memberTable[0];

  blue.enums.RegisterEnum("step6.LateChooser", { OFF: 0, ON: 1 }, { chooser: [ { name: "Off", value: 0 }, { name: "On", value: 1 } ] });
  assert.deepEqual(row.chooserTable, [ [ "Off", 0, "" ], [ "On", 1, "" ] ]);
});
