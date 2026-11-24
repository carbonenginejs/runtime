import { CjsGraph } from "../../npm/dist/global/graph/CjsGraph.js";
import assert from "node:assert/strict";
import test from "node:test";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../npm/dist/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
import { EDITFLAGS } from "../../npm/dist/global/consts/blue.js";
import { getRegisteredConstructor } from "../../npm/dist/global/blueexposure/registry.js";
import { exposedInterfaces } from "../support/exposedInterfaces.js";
import { Copier, DictReader, IInitialize, IRoot } from "../../npm/dist/blue/index.js";
import { GetResources } from "../../npm/dist/blue/getResources.js";
import { ResourceHandlerMode } from "../../npm/dist/global/consts/resourceHandlerMode.js";
import { Tr2ExpressionTermInfo, TriFloat, TriVariable, Tr2VariableStore } from "../../npm/dist/trinity/index.js";
import { ITr2EffectValue, ResourceFlags } from "../../npm/dist/trinity/shader/index.js";
import { TriVariableContentType } from "../../npm/dist/trinity/generated/trinityCore/enums.js";
const { fieldRow, fieldType, memberRows } = classRows(ClassInfo, carbonTypeOfEntry);

test("variable records remove model behavior and retain exact native base/query distinctions", () =>
{
  for (const Type of [Tr2ExpressionTermInfo, TriFloat])
    assert.equal(Object.getPrototypeOf(Type.prototype), IRoot.prototype);
  assert.equal(Object.getPrototypeOf(TriVariable.prototype), ITr2EffectValue.prototype);
  for (const Type of [Tr2ExpressionTermInfo, TriFloat, TriVariable])
  {
    assert.deepEqual([...exposedInterfaces(Type)], [IRoot, Type]);
    assert.equal(CjsGraph.cast(new Type(), IInitialize), null);
    for (const method of ["SetValues", "UpdateValues", "OnEvent", "Traverse", "GetResources"])
      assert.equal(method in new Type(), false, Type.name + "." + method);
  }
  const variable = new TriVariable();
  assert.equal(CjsGraph.cast(variable, ITr2EffectValue), variable);
  assert.equal(exposedInterfaces(TriVariable).has(ITr2EffectValue), false);
});

test("canonical effect-value interface preserves native inert defaults and resource flags", () =>
{
  const value = new ITr2EffectValue(), bytes = [1, 2], resources = {};
  assert.equal(getRegisteredConstructor("ITr2EffectValue"), ITr2EffectValue);
  assert.equal(value.CopyValueToEffect(0, bytes, 8, {}), undefined);
  assert.deepEqual(bytes, [1, 2]);
  assert.equal(value.CopyToResourceSet(resources, 0, 1, 0), false);
  assert.equal(value.ApplyUav(resources, 0, 1), false);
  assert.equal(value.AddUsedTexture(resources), undefined);
  assert.deepEqual(resources, {});
  assert.deepEqual(ResourceFlags, { RESOURCE_FLAG_NONE: 0, RESOURCE_FLAG_SRGB: 1 });
});

test("term and float declarations retain native order and persistence flags", () =>
{
  const members = memberRows(Tr2ExpressionTermInfo);
  assert.deepEqual(members.map(field => field.name), ["type", "category", "name", "description"]);
  for (const member of members)
  {
    assert.equal(((member.flags & EDITFLAGS.READ) !== 0), true);
    assert.equal(((member.flags & EDITFLAGS.WRITE) !== 0), true);
    assert.notEqual(((member.flags & EDITFLAGS.PERSIST) !== 0), true);
  }
  assert.equal(fieldType(TriFloat, "value").kind, "float32");
  assert.equal(((fieldRow(TriFloat, "value").flags & EDITFLAGS.PERSIST) !== 0), true);
  assert.equal(new TriFloat().value, 0);
  assert.deepEqual(Tr2ExpressionTermInfo.TermType, { VARIABLE: 0, FUNCTION: 1, STRING_FUNCTION: 2 });
});

test("lowercamel term factories retain argument isolation and native categories", () =>
{
  const variable = Tr2ExpressionTermInfo.variable("Math", "Time", "Clock");
  const fn = Tr2ExpressionTermInfo.function("Math", "Clamp", "x", "min", "max", "Clamp value");
  const string = Tr2ExpressionTermInfo.stringFunction("Object", "Find", "name", "Find by name");
  assert.equal(variable.type, Tr2ExpressionTermInfo.TermType.VARIABLE);
  assert.equal(fn.type, Tr2ExpressionTermInfo.TermType.FUNCTION);
  assert.equal(string.type, Tr2ExpressionTermInfo.TermType.STRING_FUNCTION);
  assert.deepEqual(variable.GetArguments(), []);
  assert.deepEqual(fn.GetArguments(), ["x", "min", "max"]);
  fn.GetArguments().push("caller change");
  assert.deepEqual(fn.GetArguments(), ["x", "min", "max"]);
  assert.deepEqual(string.GetArguments(), ["name"]);
  assert.equal(Tr2ExpressionTermInfo.Function, undefined);
  assert.equal(Tr2ExpressionTermInfo.Variable, undefined);
  assert.equal(Tr2ExpressionTermInfo.StringFunction, undefined);
});

test("declared reader populates term metadata without inventing persisted arguments", () =>
{
  const term = DictReader.convertOptionsToCarbon({ skipPersistedAttributesOnly: true }).CreateObject({ _type: "Tr2ExpressionTermInfo", name: "Sample", category: "Math", type: 1, description: "Help" });
  assert.equal(term.name, "Sample");
  assert.equal(term.type, 1);
  assert.deepEqual(term.GetArguments(), []);
  const authored = Tr2ExpressionTermInfo.function("Math", "Fn", "a", "help");
  const copy = new Copier().CopyTo(authored);
  assert.equal(copy.name, "");
  assert.deepEqual(copy.GetArguments(), []);
});

test("float reader and Copier keep scalar storage independent", () =>
{
  const source = DictReader.convertOptionsToCarbon({ skipPersistedAttributesOnly: true }).CreateObject({ _type: "TriFloat", value: 12 });
  const copy = new Copier().CopyTo(source);
  assert.equal(CjsGraph.cast(copy, TriFloat), copy);
  assert.equal(copy.value, 12);
  copy.value = 20;
  assert.equal(source.value, 12);
  assert.deepEqual(GetResources(copy, []), []);
});

test("real variable store retains model-free local value behavior and native value size", () =>
{
  const store = new Tr2VariableStore();
  const variable = store.RegisterVariableInternal("phase2LocalFloat", TriVariableContentType.TRIVARIABLE_FLOAT, 2.5);
  assert.equal(CjsGraph.cast(variable, TriVariable), variable);
  assert.equal(variable.GetValue(), 2.5);
  assert.equal(variable.GetType(), TriVariable.ContentType.TRIVARIABLE_FLOAT);
  assert.equal(variable.GetValueSize(), 4);
  assert.equal(variable.GetValueSize(), variable.GetTypeSize());
  variable.SetValue(8);
  assert.equal(variable.GetValue(), 8);
  assert.equal(variable.GetType(), TriVariable.ContentType.TRIVARIABLE_FLOAT);
  variable.Clear();
  assert.equal(variable.GetValue(), 0);
  variable.Invalidate();
  assert.equal(variable.GetValue(), null);
  assert.equal(variable.GetValueSize(), 64);
});

test("variable constant copying preserves matrix transposition and byte limits", () =>
{
  const variable = new TriVariable();
  variable.contentType = TriVariable.ContentType.TRIVARIABLE_FLOAT4X4;
  variable.SetValue(Array.from({ length: 16 }, (_, index) => index + 1));
  const destination = [0, 0, 0, 0, 0, 0];
  assert.equal(variable.CopyValueToEffect(0, destination, 16), true);
  assert.deepEqual(destination, [1, 5, 9, 13, 0, 0]);
  assert.equal(TriVariable.getTypeName(variable.GetType()), "TRIVARIABLE_FLOAT4X4");
  assert.equal(TriVariable.getTypeSize(variable.GetType()), 64);
  assert.equal(TriVariable.GetTypeSize, undefined);
});

test("variable resource adapter preserves binding while its discovery gap remains explicit", () =>
{
  class Provider { static resourceHandlerMode = ResourceHandlerMode.RESOURCE; GetTexture() { return texture; } }
  const variable = new TriVariable(), texture = {}, provider = new Provider();
  variable.contentType = TriVariable.ContentType.TRIVARIABLE_TEXTURE_RES;
  variable.SetValue(provider);
  const calls = [], resourceDesc = { SetSrv__TextureAL: (...args) => { calls.push(args); return true; } };
  assert.equal(variable.CopyToResourceSet(resourceDesc, 1, 2, 0), true);
  assert.equal(calls[0][2], texture);
  assert.deepEqual(GetResources(variable, []), [], "held mixed-slot discovery gap; no false conditional descriptor");
  const copy = new Copier().CopyTo(variable);
  assert.equal(copy.value, null);
  variable.Clear();
  assert.equal(variable.value, null);
});
