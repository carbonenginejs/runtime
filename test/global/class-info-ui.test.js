import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { meta, type } from "../../src/blue/schema/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { ClassInfoUI } from "../../src/global/blueexposure/ClassInfoUI.js";
import { recompileClassInfo } from "../../src/global/blueexposure/compileRecord.js";
import { VarEntryUI } from "../../src/global/blueexposure/VarEntryUI.js";
import * as graph from "../../src/global/graph/index.js";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { Tr2EffectParameterAnnotation } from "../../src/resource/shader/reflection/Tr2EffectParameterAnnotation.js";
import { Tr2EffectParameterAnnotationType } from "../../src/global/consts/shader/index.js";

/**
 * Defines a class in Stage-3 form: each field's decorators, then the class's define bag.
 *
 * @param {Function} Class The class.
 * @param {object} bag The define bag.
 * @param {Object<string, Function[]>} fields The decorators by JS key.
 * @returns {Function} The class.
 */
function define(Class, bag, fields)
{
  const metadata = {};
  for (const [ name, decorators ] of Object.entries(fields))
  {
    for (const decorator of decorators) decorator(undefined, { kind: "field", name, metadata, addInitializer() {} });
  }
  meta.define(bag)(Class, { kind: "class", metadata });
  return Class;
}

/**
 * The fields a UI record has set.
 *
 * @param {ClassInfoUI|VarEntryUI|null} ui The record.
 * @returns {object|null} Its set fields.
 */
function set(ui)
{
  return ui === null ? null : Object.fromEntries(Object.entries(ui).filter(([ , value ]) => value !== null));
}

/** A class with a member whose JS key is not its exposed name, one without a bag, and one more. */
function host(name)
{
  class Host
  {
    jsKey = 0;
    plain = 0;
    other = "";
  }
  return define(Host, {
    name,
    members: [
      [ meta.ATTR, "exposedName", meta.READWRITE | meta.PERSIST, "jsKey" ],
      [ meta.ATTR, "plain", meta.READWRITE ],
      [ meta.ATTR, "other", meta.READWRITE ]
    ]
  }, {
    jsKey: [ type.float32, meta.ui({ group: "Lighting", description: "Glow strength", min: 0, max: 10 }) ],
    plain: [ type.float32 ],
    other: [ type.string, meta.ui({ widget: "texturepath" }) ]
  });
}

test("the records hold every field at null, the old classes are gone, and the graph exports the new ones", () =>
{
  assert.deepEqual(set(new ClassInfoUI()), {});
  assert.deepEqual(Object.keys(new ClassInfoUI()), [ "label", "description", "icon", "iconColor", "helpUrl", "deprecated" ]);
  assert.deepEqual(Object.keys(new VarEntryUI()), [
    "group", "subGroup", "label", "description", "hidden", "widget", "min", "max", "step", "precision", "components",
    "srgb", "fileFilter", "skipValidation", "icon", "helpUrl", "favorite", "placement", "deprecated"
  ]);
  assert.equal(graph.ClassInfoUI, ClassInfoUI);
  assert.equal(graph.VarEntryUI, VarEntryUI);
  assert.equal(graph.CjsGraphClassUIInfo, undefined);
  assert.equal(CjsGraph.getClassUIInfo, undefined);
  assert.equal(CjsGraph.defineUI, undefined);
  assert.equal(existsSync(fileURLToPath(new URL("../../src/global/graph/CjsGraphClassUIInfo.js", import.meta.url))), false);
  assert.equal(new ClassInfo(class Probe {}, { name: "ClassInfoUIProbe" }).ui, null);
});

test("meta.ui is one bag and lands on the row by exposed name at define", () =>
{
  assert.equal(typeof meta.ui, "function");
  for (const removed of [ "group", "description", "hidden", "widget", "numericRange", "components" ]) assert.equal(Object.hasOwn(meta.ui, removed), false, removed);

  const Host = host("ClassInfoUIHost");
  const info = ClassInfo.getData(Host);
  const rows = new Map(info.memberTable.map(row => [ row.name, row ]));
  assert.deepEqual(set(rows.get("exposedName").ui), { group: "Lighting", description: "Glow strength", min: 0, max: 10 });
  assert.equal(rows.get("exposedName").description, "Glow strength", "mDescription is the bag's description");
  assert.equal(rows.get("plain").ui, null);
  assert.equal(rows.get("plain").description, "");
  assert.deepEqual(set(rows.get("other").ui), { widget: "texturepath" });
  assert.equal(info.ui, null);

  const data = ClassInfoUI.getData(Host);
  assert.equal(data.ui, null);
  assert.deepEqual(data.members.map(member => member.name), [ "exposedName", "plain", "other" ]);
  assert.equal(data.members[0].ui, rows.get("exposedName").ui);
  assert.equal(ClassInfoUI.getData("ClassInfoUIHost").members.length, 3, "by registered name as well");
});

test("a bag that is not a record's field, or a bag on a field with no row, throws at define", () =>
{
  class Unknown { value = 0; }
  assert.throws(() => define(Unknown, { name: "ClassInfoUIUnknownKey", members: [ [ meta.ATTR, "value", meta.READWRITE ] ] }, {
    value: [ type.float32, meta.ui({ tupleType: "linearcolor" }) ]
  }), /ClassInfoUIUnknownKey\.value: "tupleType" is not a VarEntryUI field/);

  class Unexposed { value = 0; }
  assert.throws(() => define(Unexposed, { name: "ClassInfoUIUnexposed" }, {
    value: [ type.float32, meta.ui({ description: "Nowhere" }) ]
  }), /ClassInfoUIUnexposed\.value: meta\.ui on a field with no row/);

  // An unregistered helper's fields are the defined class's own declarations, so its bag is checked there.
  class Helper { helped = 0; }
  meta.decorateField(Helper, "helped", type.float32, meta.ui({ description: "On a helper" }));
  class Helped extends Helper { value = 0; }
  assert.throws(() => define(Helped, { name: "ClassInfoUIHelped", members: [ [ meta.ATTR, "value", meta.READWRITE ] ] }, {
    value: [ type.float32 ]
  }), /ClassInfoUIHelped\.helped: meta\.ui on a field with no row/);
});

test("setData patches: a value sets, null resets, an omitted key stays", () =>
{
  const Host = host("ClassInfoUIPatch");
  const row = ClassInfo.getData(Host).memberTable[0];

  ClassInfoUI.setData(Host, {
    ui: { label: "Patched", description: "A host", icon: "fa-map-pin", iconColor: [ 192, 17, 0 ] },
    members: { exposedName: { group: null, step: 0.5, components: [ "r", "g", "b" ] }, plain: { hidden: true } }
  });
  assert.deepEqual(set(row.ui), {
    description: "Glow strength", min: 0, max: 10, step: 0.5,
    components: { x: { name: "r" }, y: { name: "g" }, z: { name: "b" } }
  });
  const info = ClassInfo.getData(Host);
  assert.deepEqual(set(info.ui), { label: "Patched", description: "A host", icon: "fa-map-pin", iconColor: [ 192, 17, 0 ] });
  assert.equal(info.description, "A host", "the class's mDescription is its bag's");
  assert.deepEqual(set(info.memberTable[1].ui), { hidden: true });

  ClassInfoUI.setData(Host, { members: { exposedName: { description: null, min: [ 0, 0, 0 ], max: [ 1, 2, 3 ] } } });
  assert.equal(row.description, "", "a reset description empties mDescription");
  assert.deepEqual(row.ui.min, [ 0, 0, 0 ]);
  assert.deepEqual(row.ui.max, [ 1, 2, 3 ]);

  for (const [ data, message ] of [
    [ { members: { jsKey: { group: "x" } } }, /has no member "jsKey"/ ],
    [ { members: { plain: { iconColor: [ 1, 2, 3 ] } } }, /"iconColor" is not a VarEntryUI field/ ],
    [ { ui: { group: "General" } }, /"group" is not a ClassInfoUI field/ ],
    [ { members: { plain: { hidden: "True" } } }, /hidden must be a boolean/ ],
    [ { members: { plain: { srgb: 0 } } }, /srgb must be a boolean/ ],
    [ { members: { plain: { step: "1" } } }, /step must be a number/ ],
    [ { members: { plain: { min: "0" } } }, /min must be a number or an array of numbers/ ],
    [ { members: { plain: { max: [ 1, "2" ] } } }, /max must be a number or an array of numbers/ ],
    [ { members: { plain: { choices: [ 1 ] } } }, /"choices" is not a VarEntryUI field/ ],
    [ { members: { plain: { group: 1 } } }, /group must be a string/ ],
    [ { members: { plain: { deprecated: false } } }, /deprecated must be true or the reason/ ],
    [ { members: { plain: { components: [ "a", "b", "c", "d", "e" ] } } }, /four string labels/ ],
    [ { ui: { iconColor: [ 1, 2 ] } }, /iconColor must be \[r, g, b\]/ ],
    [ { members: { plain: "Glow" } }, /a UI bag must be a plain object/ ]
  ]) assert.throws(() => ClassInfoUI.setData(Host, data), message);

  // Every bag is checked before any is written: a bad later bag leaves the earlier ones unapplied.
  const before = set(row.ui), description = row.description;
  assert.throws(() => ClassInfoUI.setData(Host, {
    ui: { label: "Not applied" },
    members: { exposedName: { group: "Not applied" }, plain: { step: "bad" } }
  }), /step must be a number/);
  assert.deepEqual(set(row.ui), before);
  assert.equal(row.description, description);
  assert.equal(info.ui.label, "Patched");

  assert.throws(() => ClassInfoUI.getData(class Never {}), /has no ClassInfo/);
});

test("a member is found by exposed name along the chain, the class's own row first", () =>
{
  const Base = host("ClassInfoUIChainBase");
  class Derived extends Base { extra = 0; }
  define(Derived, { name: "ClassInfoUIChainDerived", members: [ [ meta.ATTR, "extra", meta.READWRITE ] ], chainTo: Base }, { extra: [ type.float32 ] });

  ClassInfoUI.setData(Derived, { members: { extra: { label: "Extra" }, plain: { label: "Inherited" } } });
  assert.equal(ClassInfo.getData(Derived).memberTable[0].ui.label, "Extra");
  assert.equal(ClassInfo.getData(Base).memberTable[1].ui.label, "Inherited", "FindEntry walks to the base's row");
  assert.deepEqual(ClassInfoUI.getData(Derived).members.map(member => member.name), [ "extra" ], "getData lists the class's own table");
});

test("a recompile keeps the row, its ui and its description", () =>
{
  const Host = host("ClassInfoUIRecompile");
  const info = ClassInfo.getData(Host), row = info.memberTable[0];
  ClassInfoUI.setData(Host, { members: { plain: { label: "Kept" } } });
  const plain = info.memberTable[1], plainUI = plain.ui;

  recompileClassInfo(Host);
  assert.equal(info.memberTable[0], row, "the same row");
  assert.equal(row.description, "Glow strength");
  assert.equal(row.ui.group, "Lighting");
  assert.equal(info.memberTable[1].ui, plainUI);
  assert.equal(info.memberTable[1].ui.label, "Kept");

  ClassInfo.compile();
  assert.equal(info.memberTable[0].ui.description, "Glow strength");
});

test("a Carbon member description converts each :jessica-*: format", () =>
{
  const member = text => set(ClassInfoUI.fromMemberDescription(text));
  // EveSpaceScene_Blue.cpp:335 and Tr2PPDynamicExposureEffect_Blue.cpp:19 forms.
  assert.deepEqual(member("Depth at which fogging starts.\n:jessica-group: Fog"), { group: "Fog", description: "Depth at which fogging starts." });
  assert.deepEqual(member("Exposure influence \n:jessica-numeric-range: 0.0, 1.0\n"), { min: 0, max: 1, description: "Exposure influence" });
  assert.deepEqual(member(":jessica-numeric-range: (0.1,10.0)"), { min: 0.1, max: 10 });
  assert.deepEqual(member(":jessica-numeric-range: (1, 16)"), { min: 1, max: 16 });
  assert.deepEqual(member("First line\nSecond line\n:jessica-group: Lighting"), { group: "Lighting", description: "First line\nSecond line" });
  assert.deepEqual(member("Plain text"), { description: "Plain text" });
  assert.deepEqual(member(""), {});
  assert.ok(ClassInfoUI.fromMemberDescription("") instanceof VarEntryUI);

  assert.deepEqual(member(":jessica-hidden: True"), { hidden: true });
  assert.deepEqual(member(":jessica-hidden: true"), { hidden: true });
  assert.throws(() => member(":jessica-hidden: maybe"), /is not True/);

  assert.deepEqual(member(":jessica-deprecated: True"), { deprecated: true });
  assert.deepEqual(member(":jessica-deprecated:"), { deprecated: true });
  assert.deepEqual(member(":jessica-deprecated: use HasFocus"), { deprecated: "use HasFocus" });

  assert.deepEqual(member(":jessica-sub-group: WIP\n:jessica-group:"), { subGroup: "WIP", group: "" });
  assert.deepEqual(member(":jessica-favorite:\n:jessica-placement: TOOLBAR"), { favorite: true, placement: "TOOLBAR" });
  assert.deepEqual(member(":jessica-placement:"), { placement: "" });
  assert.deepEqual(member(":jessica-skip-validation:"), { skipValidation: true });
  assert.deepEqual(member(":jessica-file-filter: Texture animations (*.vta)|*.vta"), { fileFilter: "Texture animations (*.vta)|*.vta" });
  assert.deepEqual(member(":jessica-widget: boneindex"), { widget: "boneindex" });

  assert.throws(() => member(":jessica-numeric-range: (0.0)"), /is not \(min, max\)/);
  assert.throws(() => member(":jessica-numeric-range: (a, 1)"), /is not a list of numbers/);
  // Carbon's colours held linear (EveSpaceScene_Blue.cpp:334): not component names.
  assert.deepEqual(member(":jessica-group: Fog\n:jessica-tuple-type: linearcolor"), { group: "Fog", srgb: false });
  assert.throws(() => member(":jessica-tuple-type: vector"), /:jessica-tuple-type: "vector" has no UI field/);
  // Carbon's one choices line (the display-only Tr2TextureArray.format) is ignored.
  assert.deepEqual(member(":jessica-choices: trinity.PixelFormat"), {});
  // A row's icon and help link (EveChildSmartLightSet_Blue.cpp:23); the icon's colour is the class's only.
  assert.deepEqual(member("distributionMethod for entities\n:jessica-icon: map-location-dot\n:jessica-help-url: https://example.invalid/x\n"),
    { description: "distributionMethod for entities", icon: "map-location-dot", helpUrl: "https://example.invalid/x" });
  assert.throws(() => member(":jessica-icon-color: (1, 2, 3)"), /"iconColor" is not a VarEntryUI field/);
});

test("a Carbon class description converts into the class's record", () =>
{
  const ui = ClassInfoUI.fromClassDescription("A ship.\n:jessica-icon-color: (192, 17, 0)\n:jessica-icon: fa-map-pin\n:jessica-help-url: https://example.invalid/ship\n:jessica-deprecated: True");
  assert.ok(ui instanceof ClassInfoUI);
  assert.deepEqual(set(ui), { iconColor: [ 192, 17, 0 ], icon: "fa-map-pin", helpUrl: "https://example.invalid/ship", deprecated: true, description: "A ship." });
  assert.throws(() => ClassInfoUI.fromClassDescription(":jessica-group: Fog"), /"group" is not a ClassInfoUI field/);
});

/**
 * One annotation as the effect reader builds it: only the member of its type is set.
 *
 * @param {string} name The annotation name.
 * @param {string|boolean|number} value Its value; the JS type picks the annotation type.
 * @returns {Tr2EffectParameterAnnotation} The annotation.
 */
function annotation(name, value)
{
  const result = new Tr2EffectParameterAnnotation();
  result.name = name;
  if (typeof value === "string")
  {
    result.type = Tr2EffectParameterAnnotation.Type.STRING;
    result.stringValue = value;
  }
  else if (typeof value === "boolean")
  {
    result.type = Tr2EffectParameterAnnotation.Type.BOOL;
    result.boolValue = value;
  }
  else
  {
    result.type = Tr2EffectParameterAnnotation.Type.INT;
    result.intValue = value;
  }
  return result;
}

test("a shader parameter's annotations convert into a member's record", () =>
{
  // selectionoutline.fx's OutlineSettings.
  const ui = VarEntryUI.fromShaderAnnotations([
    annotation("SasUiVisible", true),
    annotation("Group", "Outline"),
    annotation("SasUiDescription", "Outline settings"),
    annotation("UIWidget", "VectorMixed"),
    annotation("Component1", "Brightness"),
    annotation("Component2", "Width in pixels"),
    annotation("Component3", "Animated (0 = off, 1 = on)"),
    annotation("Component4", "unused"),
    annotation("BindlessHandleType", 2)
  ]);
  assert.ok(ui instanceof VarEntryUI);
  assert.deepEqual(set(ui), {
    group: "Outline",
    description: "Outline settings",
    widget: "VectorMixed",
    components: { x: { name: "Brightness" }, y: { name: "Width in pixels" }, z: { name: "Animated (0 = off, 1 = on)" }, w: { name: "unused" } }
  });

  assert.deepEqual(set(VarEntryUI.fromShaderAnnotations([ annotation("SasUiVisible", false) ])), { hidden: true });
  // A mistyped SasUiVisible reads false, and a missing one is not shown either: Carbon's GetBool checks the type and
  // defaults to false (Tr2Effect.cpp:31, 1677-1681, 1089).
  assert.deepEqual(set(VarEntryUI.fromShaderAnnotations([ annotation("SasUiVisible", 1) ])), { hidden: true });
  assert.deepEqual(set(VarEntryUI.fromShaderAnnotations([ annotation("Group", "Outline") ])), { group: "Outline", hidden: true });
  assert.deepEqual(set(VarEntryUI.fromShaderAnnotations([])), { hidden: true });
  assert.deepEqual(set(VarEntryUI.fromShaderAnnotations(null)), { hidden: true });

  const visible = annotation("SasUiVisible", true);
  assert.deepEqual(set(VarEntryUI.fromShaderAnnotations([ visible, annotation("Component3", "Dirt") ])), { components: { z: { name: "Dirt" } } });
  // Tr2sRGB only as a BOOL, as TriTextureParameter reads it (TriTextureParameter.cpp:357); another type leaves srgb null.
  assert.deepEqual(set(VarEntryUI.fromShaderAnnotations([ visible, annotation("Tr2sRGB", true) ])), { srgb: true });
  assert.deepEqual(set(VarEntryUI.fromShaderAnnotations([ visible, annotation("Tr2sRGB", false) ])), { srgb: false });
  assert.deepEqual(set(VarEntryUI.fromShaderAnnotations([ visible, annotation("Tr2sRGB", 1) ])), {});
  // A string is read only from a STRING annotation.
  assert.deepEqual(set(VarEntryUI.fromShaderAnnotations([ visible, annotation("Group", 3), annotation("UIWidget", true) ])), {});
  // The effect projection's shape sets boolValue from the raw bits whatever the type (effectProjection.js:52-64).
  const projected = { name: "SasUiVisible", type: Tr2EffectParameterAnnotation.Type.STRING, boolValue: true, stringValue: "yes" };
  assert.deepEqual(set(VarEntryUI.fromShaderAnnotations([ projected ])), { hidden: true });
  assert.equal(Tr2EffectParameterAnnotation.Type, Tr2EffectParameterAnnotationType, "one declaration of Carbon's Type");
});

test("components take up to four labels or a swizzle object, and the swizzle helpers read and write them", () =>
{
  assert.deepEqual(VarEntryUI.normalizeComponents([ "speed", "size" ]), { x: { name: "speed" }, y: { name: "size" } });
  assert.deepEqual(VarEntryUI.normalizeComponents({ XYZ: "position", w: { name: "radius" } }), { xyz: { name: "position" }, w: { name: "radius" } });
  assert.throws(() => VarEntryUI.normalizeComponents({ q: "nope" }), /Unsupported component 'q'/);

  const values = [ 2, 3, 5, 7 ];
  assert.deepEqual(VarEntryUI.getComponentIndices("rgb"), [ 0, 1, 2 ]);
  assert.equal(VarEntryUI.getComponentValue(values, "w"), 7);
  assert.deepEqual(VarEntryUI.setComponentValue(values, "xz", [ 11, 13 ]), [ 11, 3, 13, 7 ]);
  assert.throws(() => VarEntryUI.setComponentValue(values, "xy", [ 1 ]), /expected 2 values/);
});
