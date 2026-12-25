import assert from "node:assert/strict";
import test from "node:test";
import "../../npm/dist/blue/index.js";
import { CjsShaderAnnotationsUI, Tr2Effect, Tr2Shader, Tr2Vector4Parameter } from "../../npm/dist/trinity/shader/index.js";
import { Tr2EffectParameterAnnotation } from "../../npm/dist/resource/shader/reflection/Tr2EffectParameterAnnotation.js";

const Type = Tr2EffectParameterAnnotation.Type;

/**
 * One annotation as the effect reader builds it: its type and the member of that type.
 *
 * @param {string} name The annotation's name.
 * @param {number} type Its `Tr2EffectParameterAnnotation.Type`.
 * @param {string} member The member holding its value.
 * @param {*} value The value.
 * @returns {Tr2EffectParameterAnnotation} The annotation.
 */
function annotation(name, type, member, value)
{
  const result = new Tr2EffectParameterAnnotation();
  result.name = name;
  result.type = type;
  result[member] = value;
  return result;
}

/** An effect whose shader annotates OutlineSettings as selectionoutline.fx does, and Plain with nothing. */
function outlineEffect()
{
  const shader = new Tr2Shader();
  shader.effect.annotations.set("OutlineSettings", [
    annotation("SasUiVisible", Type.BOOL, "boolValue", true),
    annotation("Group", Type.STRING, "stringValue", "Outline"),
    annotation("Component1", Type.STRING, "stringValue", "Brightness"),
    annotation("BindlessHandleType", Type.INT, "intValue", 2),
    annotation("Scale", Type.FLOAT, "floatValue", 0.5)
  ]);
  const effect = new Tr2Effect();
  effect.shader = shader;
  return effect;
}

test("GetParameterAnnotations gives each annotation's typed value by name, as Carbon's glue does (Tr2Effect_Blue.cpp:17-89)", () =>
{
  const effect = outlineEffect();
  const expected = { SasUiVisible: true, Group: "Outline", Component1: "Brightness", BindlessHandleType: 2, Scale: 0.5 };
  assert.deepEqual(effect.GetParameterAnnotations("OutlineSettings"), expected);

  const parameter = new Tr2Vector4Parameter();
  parameter.name = "OutlineSettings";
  assert.deepEqual(effect.GetParameterAnnotations(parameter), expected, "an effect parameter is looked up by its name");

  assert.equal(effect.GetParameterAnnotations("Plain"), null, "a name the shader annotates nothing for");
  assert.equal(effect.GetParameterAnnotations({ name: "OutlineSettings" }), null, "anything but a name or a parameter");
  assert.equal(effect.GetParameterAnnotations(null), null);
  assert.equal(new Tr2Effect().GetParameterAnnotations("OutlineSettings"), null, "no shader");
});

test("an inspector's facts for a parameter come through the same door", () =>
{
  const effect = outlineEffect();
  const ui = CjsShaderAnnotationsUI.toVarEntryUI(effect.GetParameterAnnotations("OutlineSettings"));
  assert.equal(ui.group, "Outline");
  assert.deepEqual(ui.components, { x: { name: "Brightness" } });
  assert.equal(ui.hidden, null, "SasUiVisible shows it");
  assert.equal(CjsShaderAnnotationsUI.toVarEntryUI(effect.GetParameterAnnotations("Plain")).hidden, true);
});

test("getBool reads the first annotation of the name, and only as a BOOL (Tr2Effect.cpp:1668-1684, :1698-1703)", () =>
{
  const shader = new Tr2Shader();
  shader.effect.annotations.set("Typed", [
    annotation("IsBlendable", Type.INT, "intValue", 1),
    annotation("IsBlendable", Type.BOOL, "boolValue", true),
    annotation("SasUiVisible", Type.BOOL, "boolValue", true)
  ]);
  assert.equal(Tr2Effect.getBool(shader, "Typed", "SasUiVisible"), true);
  assert.equal(Tr2Effect.getBool(shader, "Typed", "IsBlendable", false), false, "the first of the name is an INT");
  assert.equal(Tr2Effect.getBool(shader, "Typed", "Missing", true), true, "the default for a name it lacks");
  assert.equal(Tr2Effect.getBool(shader, "Unknown", "SasUiVisible", true), true, "the default for an unannotated parameter");
  assert.equal(Tr2Effect.getBool(null, "Typed", "SasUiVisible", true), true, "the default without a shader");
});
