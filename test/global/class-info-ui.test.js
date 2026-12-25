import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { meta, type } from "../../src/blue/exposure/index.js";
import { ClassInfo } from "../../src/blue/exposure/ClassInfo.js";
import { ClassInfoUI } from "../../src/blue/exposure/ClassInfoUI.js";
import { VarEntryUI } from "../../src/blue/exposure/VarEntryUI.js";
import { CjsShaderAnnotationsUI } from "../../src/trinity/shader/CjsShaderAnnotationsUI.js";
import * as graph from "../../src/blue/exposure/graph/index.js";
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
  assert.equal(existsSync(fileURLToPath(new URL("../../src/blue/exposure/graph/CjsGraphClassUIInfo.js", import.meta.url))), false);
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
  }), /ClassInfoUIUnexposed\.value: meta\.ui on a member with no row/);

  // An unregistered helper's declarations are never read: the define reads only the class's own,
  // and the build reports the helper's.
  class Helper { helped = 0; }
  meta.decorateField(Helper, "helped", type.float32, meta.ui({ description: "On a helper" }));
  class Helped extends Helper { value = 0; }
  define(Helped, { name: "ClassInfoUIHelped", members: [ [ meta.ATTR, "value", meta.READWRITE ] ] }, { value: [ type.float32 ] });
  assert.throws(() => ClassInfo.exposeToBlue(Helped), /ClassInfoUIHelped: declarations of helped on a JavaScript base with no define were never read/);
});

test("meta.ui on a class puts its facts on the class's record once its define has run", () =>
{
  class Iconic { value = 0; }
  const metadata = {}, initializers = [];
  meta.ui({ icon: "fa-map-pin", iconColor: [ 1, 0.5, 0 ] })(Iconic, { kind: "class", metadata, addInitializer: initializer => initializers.push(initializer) });
  type.float32(undefined, { kind: "field", name: "value", metadata, addInitializer() {} });
  meta.define({ name: "ClassInfoUIIconic", members: [ [ meta.ATTR, "value", meta.READWRITE ] ] })(Iconic, { kind: "class", metadata });
  assert.equal(ClassInfo.getData(Iconic).ui, null, "the facts wait for the class's initializers");
  for (const initializer of initializers) initializer.call(Iconic);
  assert.deepEqual(set(ClassInfo.getData(Iconic).ui), { icon: "fa-map-pin", iconColor: [ 1, 0.5, 0 ] });

  class Misnamed {}
  const misnamed = [];
  meta.ui({ group: "Lighting" })(Misnamed, { kind: "class", metadata: {}, addInitializer: initializer => misnamed.push(initializer) });
  meta.define({ name: "ClassInfoUIMisnamed" })(Misnamed, { kind: "class", metadata: {} });
  assert.throws(() => misnamed[0].call(Misnamed), /"group" is not a ClassInfoUI field/);
});

test("meta.ui on a method puts its facts on the method's entry, as Carbon's ml_doc holds them", () =>
{
  class Player { Play() {} Stop() {} }
  const metadata = {};
  meta.ui({ icon: "play.png", placement: "TOOLBAR" })(Player.prototype.Play, { kind: "method", name: "Play", metadata, addInitializer() {} });
  meta.define({ name: "ClassInfoUIPlayer", members: [ [ meta.METHOD, "Play" ], [ meta.METHOD, "Halt", undefined, "Stop" ] ] })(Player, { kind: "class", metadata });
  const methods = Object.fromEntries(ClassInfoUI.getData(Player).methods.map(method => [ method.name, method.ui ]));
  assert.deepEqual(set(methods.Play), { icon: "play.png", placement: "TOOLBAR" });
  assert.equal(methods.Halt, null);

  class Orphan { Lost() {} }
  const orphan = {};
  meta.ui({ hidden: true })(Orphan.prototype.Lost, { kind: "method", name: "Lost", metadata: orphan, addInitializer() {} });
  assert.throws(() => meta.define({ name: "ClassInfoUIOrphan", members: [] })(Orphan, { kind: "class", metadata: orphan }),
    /ClassInfoUIOrphan\.Lost: meta\.ui on a member with no row/);
});

test("the define's ui holds a bag per exposed name, for a row with no member of its own or a method", () =>
{
  class Paced { speed = 0; Go() {} }
  define(Paced, {
    name: "ClassInfoUIPaced",
    members: [
      [ meta.ATTR, "speed", meta.READWRITE ],
      [ meta.PROP, "pace", "speed" ],
      [ meta.METHOD, "Go" ]
    ],
    ui: {
      pace: { group: "Motion" },
      Go: { icon: "go.png" }
    }
  }, { speed: [ type.float32 ] });
  const data = ClassInfoUI.getData(Paced);
  assert.deepEqual(data.members.map(row => [ row.name, set(row.ui) ]), [ [ "speed", null ], [ "pace", { group: "Motion" } ] ]);
  assert.deepEqual(set(data.methods[0].ui), { icon: "go.png" });

  class Stray { value = 0; }
  assert.throws(() => define(Stray, { name: "ClassInfoUIStray", members: [ [ meta.ATTR, "value", meta.READWRITE ] ], ui: { missing: { group: "x" } } },
    { value: [ type.float32 ] }), /ClassInfoUIStray has no member "missing"/);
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

test("a Carbon member description converts each :jessica-*: format", () =>
{
  const member = text => set(ClassInfoUI.fromMemberDescription(text));
  // EveSpaceScene_Blue.cpp:335 and Tr2PPDynamicExposureEffect_Blue.cpp:19 forms.
  assert.deepEqual(member("Depth at which fogging starts.\n:jessica-group: Fog"), { group: "Fog", description: "Depth at which fogging starts." });
  assert.deepEqual(member("Exposure influence \n:jessica-numeric-range: 0.0, 1.0\n"), { min: 0, max: 1, description: "Exposure influence" });
  assert.deepEqual(member(":jessica-numeric-range: (0.1,10.0)"), { min: 0.1, max: 10 });
  assert.deepEqual(member(":jessica-numeric-range: (1, 16)"), { min: 1, max: 16 });
  assert.deepEqual(member("First line\nSecond line\n:jessica-group: Lighting"), { group: "Lighting", description: "First line\nSecond line" });
  // EveChildSocket_Blue.cpp and EveSocketParameter_Blue.cpp:33 write an annotation after the text on its line.
  assert.deepEqual(member("Start all controllers:jessica-hidden: True\n"), { hidden: true, description: "Start all controllers" });
  assert.deepEqual(member("Reset the value.:jessica-placement:\n"), { placement: "", description: "Reset the value." });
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
  const ui = CjsShaderAnnotationsUI.toVarEntryUI([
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

  assert.deepEqual(set(CjsShaderAnnotationsUI.toVarEntryUI([ annotation("SasUiVisible", false) ])), { hidden: true });
  // A mistyped SasUiVisible reads false, and a missing one is not shown either: Carbon's GetBool checks the type and
  // defaults to false (Tr2Effect.cpp:31, 1677-1681, 1089).
  assert.deepEqual(set(CjsShaderAnnotationsUI.toVarEntryUI([ annotation("SasUiVisible", 1) ])), { hidden: true });
  assert.deepEqual(set(CjsShaderAnnotationsUI.toVarEntryUI([ annotation("Group", "Outline") ])), { group: "Outline", hidden: true });
  assert.deepEqual(set(CjsShaderAnnotationsUI.toVarEntryUI([])), { hidden: true });
  assert.deepEqual(set(CjsShaderAnnotationsUI.toVarEntryUI(null)), { hidden: true });

  const visible = annotation("SasUiVisible", true);
  assert.deepEqual(set(CjsShaderAnnotationsUI.toVarEntryUI([ visible, annotation("Component3", "Dirt") ])), { components: { z: { name: "Dirt" } } });
  // Tr2sRGB only as a BOOL, as TriTextureParameter reads it (TriTextureParameter.cpp:357); another type leaves srgb null.
  assert.deepEqual(set(CjsShaderAnnotationsUI.toVarEntryUI([ visible, annotation("Tr2sRGB", true) ])), { srgb: true });
  assert.deepEqual(set(CjsShaderAnnotationsUI.toVarEntryUI([ visible, annotation("Tr2sRGB", false) ])), { srgb: false });
  assert.deepEqual(set(CjsShaderAnnotationsUI.toVarEntryUI([ visible, annotation("Tr2sRGB", 1) ])), {});
  // A string is read only from a STRING annotation.
  assert.deepEqual(set(CjsShaderAnnotationsUI.toVarEntryUI([ visible, annotation("Group", 3), annotation("UIWidget", true) ])), {});
  // The effect projection's shape sets boolValue from the raw bits whatever the type (effectProjection.js:52-64).
  const projected = { name: "SasUiVisible", type: Tr2EffectParameterAnnotation.Type.STRING, boolValue: true, stringValue: "yes" };
  assert.deepEqual(set(CjsShaderAnnotationsUI.toVarEntryUI([ projected ])), { hidden: true });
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
