import { Tr2EffectRes } from "../../npm/dist/trinity/shader/index.js";
import { ITriEffectParameter } from "../../npm/dist/trinity/shader/parameter/ITriEffectParameter.js";
import "../../npm/dist/blue/index.js";
import { composeStubResMan } from "../support/stubResMan.js";

// blue.resMan throws until something composes a manager, so a test that
// builds an object with a res path composes one. It answers null, which is
// what these tests already asserted - previously by accident, because
// nothing in src ever filled the old static slot.
//
// Import declarations are hoisted, so this runs after every import above
// has been evaluated, whatever order it is written in.
composeStubResMan();

import test from "node:test";
import { readFile, readdir } from "node:fs/promises";
import { deepEqual } from "node:assert/strict";
import { Tr2VariableStore, Tr2Effect, Tr2EffectConstant, Tr2EffectDefine, Tr2EffectDescription, Tr2EffectLibrary, Tr2EffectLibraryParameters, Tr2EffectParameterAnnotation, Tr2EffectPassParameters, Tr2EffectResource, Tr2EffectStageInput, Tr2EffectTechnique, Tr2EffectTechniqueInputs, Tr2FloatParameter, Tr2GeometryBufferParameter, Tr2Material, Tr2MaterialStageInput, Tr2Matrix4Parameter, Tr2Pass, Tr2RuntimeTextureParameter, Tr2SamplerOverride, Tr2SamplerSetup, Tr2Shader, Tr2ShaderBuffer, Tr2TextureAnimationParameter, Tr2Vector2Parameter, Tr2Vector3Parameter, Tr2Vector4Parameter, TriFloatArrayParameter, TriTextureParameter, TriTransformParameter, TriVariableParameter, TriVector4 } from "../../npm/dist/trinity/index.js";
import { mat4 } from "../../npm/dist/global/math/mat4.js";
import { vec2 } from "../../npm/dist/global/math/vec2.js";
import { vec3 } from "../../npm/dist/global/math/vec3.js";
import { vec4 } from "../../npm/dist/global/math/vec4.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { VarEntry } from "../../npm/dist/blue/exposure/VarEntry.js";
import { classRows } from "../support/classRows.js";
import { EDITFLAGS } from "../../npm/dist/blue/exposure/consts/index.js";
import { getRegisteredClassName } from "../../npm/dist/blue/exposure/className.js";
import { getRegisteredConstructor } from "../../npm/dist/blue/exposure/registry.js";
import { blue } from "../../npm/dist/blue/index.js";
import * as ResourceShader from "../../npm/dist/resource/shader/index.js";
import { CjsCarbonEffectReader } from "../../npm/dist/resource/format/carbonEffect/CjsCarbonEffectReader.js";
import { CjsCarbonEffectFormat } from "../../npm/dist/resource/formats/carbonEffect/index.js";
import { Tr2ConstantBufferAL, Tr2RenderContextALStub, Tr2SamplerStateALStub, ALResult } from "../../npm/dist/trinityal/index.js";
import { ResourceFlags } from "../../npm/dist/trinity/shader/index.js";
import { Tr2ColorSpace } from "../../npm/dist/trinityal/consts/index.js";
import { Tr2RenderContext } from "../../npm/dist/trinity/core/index.js";
import { TriTextureRes } from "../../npm/dist/trinity/resources/index.js";
import { TriVariableContentType } from "../../npm/dist/trinity/generated/trinityCore/enums.js";
import { MarkerTag } from "../support/markerTags.js";
const { fieldRow, methodRow, propertyRows } = classRows(ClassInfo);


function assert(condition, message = "assertion failed")
{
  if (!condition)
  {
    throw new Error(message);
  }
}
function assertEquals(actual, expected, message)
{
  if (actual !== expected)
  {
    throw new Error(message || `expected ${String(expected)}, got ${String(actual)}`);
  }
}
function assertAlmostEquals(actual, expected, epsilon = 1e-6)
{
  if (Math.abs(actual - expected) > epsilon)
  {
    throw new Error(`expected ${expected}, got ${actual}`);
  }
}

function shaderReflection({ constants = [], resources = [] } = {})
{
  const stage = new Tr2EffectStageInput();
  stage.constants = constants.map(value => Object.assign(new Tr2EffectConstant(), value));
  stage.resources = new Map(resources.map((value, index) => [
    index,
    Object.assign(new Tr2EffectResource(), value)
  ]));
  const pass = new Tr2Pass();
  pass.stageInputs = [stage];
  const technique = new Tr2EffectTechnique();
  technique.name = "Main";
  technique.passes = [pass];
  const shader = new Tr2Shader();
  shader.effect.techniques = [technique];
  return shader;
}

test("Trinity shares plain reflection without resource-owned runtime exports", () =>
{
  assertEquals(ResourceShader.Tr2Shader, undefined);
  assertEquals(ResourceShader.Tr2EffectRes, undefined);
  assertEquals(Tr2EffectDescription, ResourceShader.Tr2EffectDescription);
  assertEquals(Tr2EffectTechnique, ResourceShader.Tr2EffectTechnique);
  assertEquals(Tr2Pass, ResourceShader.Tr2Pass);
  assertEquals(Tr2EffectStageInput, ResourceShader.Tr2EffectStageInput);
  assertEquals(Tr2EffectConstant, ResourceShader.Tr2EffectConstant);
  assertEquals(Tr2EffectResource, ResourceShader.Tr2EffectResource);
  assertEquals(Tr2EffectDefine, ResourceShader.Tr2EffectDefine);
  assertEquals(Tr2EffectLibrary, ResourceShader.Tr2EffectLibrary);
  assertEquals(Tr2SamplerSetup, ResourceShader.Tr2SamplerSetup);
  assertEquals(
    Tr2EffectParameterAnnotation,
    ResourceShader.Tr2EffectParameterAnnotation
  );
});

test("TriTextureParameter exposes each element of m_uvDensityScale under its own row (TriTextureParameter_Blue.cpp:47-51)", () =>
{
  const rows = ClassInfo.exposeToBlue(TriTextureParameter).GetEntries(ClassInfo.allEditFlags, ClassInfo.RowMask.BLUE)
    .filter(row => row.name === "positionScale" || row.name.startsWith("uvDensityScale"));
  deepEqual(rows.map(row => [ row.name, row.key, row.index ]), [
    [ "positionScale", "uvDensityScale", 0 ], [ "uvDensityScale0", "uvDensityScale", 1 ], [ "uvDensityScale1", "uvDensityScale", 2 ],
    [ "uvDensityScale2", "uvDensityScale", 3 ], [ "uvDensityScale3", "uvDensityScale", 4 ]
  ]);
  const parameter = new TriTextureParameter();
  parameter.EnableTextureLoding([ 1, 2, 3, 4, 5 ]);
  deepEqual(parameter.uvDensityScale, [ 1, 2, 3, 4, 5 ]);
});

test("sampler overrides preserve Carbon structure and AddSamplerOverride defaults", () =>
{
  const defaults = new Tr2SamplerOverride();
  assertEquals(defaults.addressU, 1);
  assertEquals(defaults.addressV, 1);
  assertEquals(defaults.addressW, 1);
  assertEquals(defaults.filter, 2);
  assertEquals(defaults.mipFilter, 2);
  assertEquals(defaults.lodBias, 0);
  assertEquals(defaults.maxMipLevel, 0);
  assertEquals(defaults.maxAnisotropy, 4);
  assertEquals(VarEntry.typeNameOf(fieldRow(Tr2SamplerOverride, "filter")), "uint32");
  assertEquals(fieldRow(Tr2SamplerOverride, "sampler"), null);

  const effect = new Tr2Effect();
  assertEquals(effect.AddSamplerOverride("DiffuseMap", 3, 4), true);
  assertEquals(effect.AddSamplerOverride("DiffuseMap", 1, 1), false);
  assertEquals(effect.AddSamplerOverride("diffuseMap", 2, 2), true);
  const override = effect.samplerOverrides[0];
  assert(override instanceof Tr2SamplerOverride);
  assertEquals(override.addressU, 3);
  assertEquals(override.addressV, 4);
  assertEquals(override.addressW, 1);
  assertEquals(override.filter, 3);
  assertEquals(override.mipFilter, 2);
  assertEquals(override.maxAnisotropy, 4);
});

test("promoted shader parameters expose source-backed Carbon metadata", () =>
{
  const constructors = [Tr2FloatParameter, Tr2Vector2Parameter, Tr2Vector3Parameter, Tr2Vector4Parameter, Tr2Matrix4Parameter, Tr2RuntimeTextureParameter, TriTextureParameter, TriVector4, TriFloatArrayParameter];
  for (const ctor of constructors)
  {
    new ctor();
  }
  assertEquals(getRegisteredConstructor("Tr2FloatParameter"), Tr2FloatParameter);
  assertEquals(getRegisteredConstructor("Tr2RuntimeTextureParameter"), Tr2RuntimeTextureParameter);
  assertEquals(getRegisteredConstructor("TriTextureParameter"), TriTextureParameter);
  assertEquals(getRegisteredConstructor("TriVector4"), TriVector4);
  assertEquals(getRegisteredConstructor("TriFloatArrayParameter"), TriFloatArrayParameter);
  assertEquals(getRegisteredConstructor("CjsParameter"), null);
  assertEquals(Object.getPrototypeOf(Tr2FloatParameter), ITriEffectParameter);
  // The persisted row is an attribute over the _value accessor, which the schema keeps as a property record.
  const floatRow = propertyRows(Tr2FloatParameter).find(p => p.name === "value" && p.key === "_value");
  assertEquals((floatRow && VarEntry.typeNameOf(floatRow)), "float32");
  assertEquals(((floatRow.editFlags & EDITFLAGS.PERSISTONLY) === EDITFLAGS.PERSISTONLY), true);
  assertEquals(propertyRows(Tr2FloatParameter).some(p => p.name === "value"), true);
  assertEquals(VarEntry.typeNameOf(fieldRow(Tr2Vector4Parameter, "value")), "vec4");
  assertEquals(VarEntry.typeNameOf(fieldRow(Tr2Matrix4Parameter, "value")), "mat4");
  assertEquals(VarEntry.typeNameOf(fieldRow(TriTextureParameter, "resourcePath")), "path");
  assertEquals((fieldRow(Tr2RuntimeTextureParameter, "texture").structClass ?? fieldRow(Tr2RuntimeTextureParameter, "texture").edgeType?.[0] ?? null), "ITr2TextureProvider");
  assertEquals(VarEntry.typeNameOf(fieldRow(TriVector4, "data")), "vec4");
  assertEquals(VarEntry.typeNameOf(fieldRow(TriFloatArrayParameter, "value")), "list");
  const sourceBackedMethods = [[Tr2FloatParameter, "GetParameterName", "implemented"], [Tr2FloatParameter, "GetValue", "implemented"], [Tr2FloatParameter, "SetValue", "implemented"], [Tr2FloatParameter, "IsRerouted", "implemented"], [Tr2FloatParameter, "SetDestination", "adapted"], [Tr2FloatParameter, "GetDestination", "adapted"], [Tr2FloatParameter, "RegisterBinding", "adapted"], [Tr2FloatParameter, "UnregisterBinding", "adapted"], [Tr2FloatParameter, "RebuildEffectHandles", "adapted"], [Tr2FloatParameter, "Initialize", "implemented"], [Tr2FloatParameter, "CopyValueToEffect", "adapted"], [Tr2Vector2Parameter, "GetValue", "adapted"], [Tr2Vector3Parameter, "GetValue", "adapted"], [Tr2Vector4Parameter, "RebuildEffectHandles", "adapted"], [Tr2Matrix4Parameter, "SetDestination", "adapted"], [Tr2RuntimeTextureParameter, "__init__", "adapted"], [Tr2RuntimeTextureParameter, "Create", "implemented"], [Tr2RuntimeTextureParameter, "GetParameterName", "implemented"], [Tr2RuntimeTextureParameter, "OnModified", "adapted"], [Tr2RuntimeTextureParameter, "RebuildEffectHandles", "notImplemented"], [Tr2RuntimeTextureParameter, "SetTextureProvider", "implemented"], [Tr2RuntimeTextureParameter, "GetTextureProvider", "implemented"], [Tr2RuntimeTextureParameter, "SetUavMipLevel", "implemented"], [TriTextureParameter, "GetResourcePath", "implemented"], [TriTextureParameter, "SetResource", "adapted"], [TriTextureParameter, "SupportsDirtyNotification", "implemented"], [TriTextureParameter, "UsedWithScreenSize", "adapted"], [TriTextureParameter, "OnTextureChanged", "adapted"], [TriFloatArrayParameter, "GetParameterName", "implemented"], [TriFloatArrayParameter, "Initialize", "implemented"], [TriFloatArrayParameter, "OnModified", "adapted"], [TriFloatArrayParameter, "RebuildEffectHandles", "adapted"], [TriFloatArrayParameter, "CopyValueToEffect", "adapted"]];
  for (const [ctor, methodName, status] of sourceBackedMethods)
  {
    assertCarbonMethod(ctor, methodName, status);
  }
});
test("shader TriFloatArrayParameter copies vector4 rows as graph data", () =>
{
  const parameter = new TriFloatArrayParameter();
  parameter.name = "LightProbe";
  parameter.value = [Object.assign(new TriVector4(), {
    data: vec4.fromValues(1, 2, 3, 4)
  }), Object.assign(new TriVector4(), {
    data: vec4.fromValues(5, 6, 7, 8)
  })];
  assertEquals(parameter.GetParameterName(), "LightProbe");
  assert(parameter.Initialize());
  const fullCopy = new Float32Array(8);
  parameter.CopyValueToEffect(null, fullCopy, 32);
  assertAlmostEquals(fullCopy[0], 1);
  assertAlmostEquals(fullCopy[3], 4);
  assertAlmostEquals(fullCopy[4], 5);
  assertAlmostEquals(fullCopy[7], 8);
  const shortCopy = new Float32Array(5);
  parameter.CopyValueToEffect(null, shortCopy, 20);
  assertAlmostEquals(shortCopy[0], 1);
  assertAlmostEquals(shortCopy[4], 5);
  parameter.RebuildEffectHandles(shaderReflection({
    constants: [{ name: "LightProbe" }]
  }));
  assert(parameter.usedByCurrentEffect);
  parameter.name = "Missing";
  parameter._OnNotifyMember();
  assert(!parameter.usedByCurrentEffect);
});
test("promoted shader classes are skipped by generated shader barrels", async () =>
{
  const resourceOwnedClassNames = ["Tr2EffectConstant", "Tr2EffectDefine", "Tr2EffectDescription", "Tr2EffectLibrary", "Tr2EffectParameterAnnotation", "Tr2EffectResource", "Tr2EffectStageInput", "Tr2EffectTechnique", "Tr2Pass", "Tr2SamplerSetup", "Tr2Shader"];
  const trinityOwnedClassNames = ["Tr2ConstantEffectParameter", "Tr2DataTextureManager", "Tr2Effect", "Tr2EffectLibraryParameters", "Tr2EffectParam", "Tr2EffectPassParameters", "Tr2EffectStateManager", "Tr2EffectTechniqueInputs", "Tr2FloatParameter", "Tr2GeometryBufferParameter", "Tr2Material", "Tr2MaterialStageInput", "Tr2Matrix4Parameter", "Tr2RuntimeTextureParameter", "Tr2SamplerOverride", "Tr2SamplerOverrideData", "Tr2ShaderBuffer", "Tr2ShaderOption", "Tr2SharedConstantBuffers", "Tr2TextureAnimationParameter", "Tr2Vector2Parameter", "Tr2Vector3Parameter", "Tr2Vector4Parameter", "TriFloatArrayParameter", "TriTextureParameter", "TriTransformParameter", "TriVariableParameter", "TriVector4"];
  const classNames = [...trinityOwnedClassNames, ...resourceOwnedClassNames];
  const summary = JSON.parse(await readFile("src/trinity/generated/summary.json", "utf8"));
  const skipped = new Set((summary.skipped || []).map(item => `${item.family}/${item.className}`));
  const generationSkipped = new Map((summary.generation?.skipped || []).map(item => [`${item.family}/${item.className}`, item]));
  const generatedShaderBarrel = await readFile("src/trinity/generated/shader/index.js", "utf8");
  for (const className of trinityOwnedClassNames)
  {
    assert(skipped.has(`shader/${className}`), `${className} should be skipped by generated output`);
  }
  for (const className of resourceOwnedClassNames)
  {
    const item = generationSkipped.get(`shader/${className}`);
    assert(item, `${className} should be externally owned by runtime-resource`);
    assertEquals(item.schema, `shader/${className}.json`);
    assertEquals(item.reason, "owned by runtime-resource");
  }
  for (const className of classNames)
  {
    assert(!generatedShaderBarrel.includes(`./${className}.js`), `${className} should not be exported from generated shader barrel`);
  }
});
test("shader reflection graph follows Carbon lookup and sort behavior", () =>
{
  const constant = Object.assign(new Tr2EffectConstant(), {
    name: "Tint",
    dimension: 4
  });
  const resource = Object.assign(new Tr2EffectResource(), {
    name: "DiffuseMap",
    type: "TEXTURE_2D"
  });
  const annotation = Object.assign(new Tr2EffectParameterAnnotation(), {
    name: "SasUiVisible",
    boolValue: true
  });
  const vertexStage = Object.assign(new Tr2EffectStageInput(), {
    shader: 5,
    constants: [constant]
  });
  const pixelStage = Object.assign(new Tr2EffectStageInput(), {
    shader: 7,
    resources: new Map([[0, resource]])
  });
  const pass = Object.assign(new Tr2Pass(), {
    renderStates: 9,
    stageInputs: [vertexStage, pixelStage]
  });
  const technique = Object.assign(new Tr2EffectTechnique(), {
    name: "Main",
    shaderTypeMask: 3,
    passes: [pass]
  });
  const shader = new Tr2Shader();
  shader.effect.techniques = [technique];
  shader.effect.annotations = new Map([ [ "Tint", [annotation] ], [ "DiffuseMap", [annotation] ] ]);
  assertEquals(shader.GetTechniqueIndex("Main"), 0);
  assertEquals(shader.GetPassCount(0), 1);
  assertEquals(shader.GetConstant("Tint"), constant);
  assertEquals(shader.GetResource("DiffuseMap"), resource);
  assertEquals(shader.GetParameterAnnotations("Tint")[0], annotation);
  shader.ProcessEffect();
  assertEquals(shader.GetSortValue(), (1 << 30) | (7 << 20) | (5 << 10) | 9);
});
test("plain shader reflection structures retain Carbon defaults", () =>
{
  const constant = new Tr2EffectConstant();
  const description = new Tr2EffectDescription();
  const technique = new Tr2EffectTechnique();
  const stage = new Tr2EffectStageInput();
  const define = new Tr2EffectDefine();
  const annotation = new Tr2EffectParameterAnnotation();
  const resource = new Tr2EffectResource();
  assertEquals(constant.offset, 0);
  assertEquals(description.techniques.length, 0);
  assertEquals(technique.passes.length, 0);
  assertEquals(stage.shader, 0xffffffff);
  assert(stage.constantValues instanceof Uint8Array);
  assertEquals(new Tr2Pass().stageInputs.length, 0);
  assertEquals(define.name, "");
  assertEquals(annotation.stringValue, "");
  assertEquals(resource.BINDLESS_SAMPLER, undefined);
  assertEquals(Tr2EffectResource.BINDLESS_SAMPLER, 100);
});
test("Tr2Effect populates and prunes shader parameters from reflection data", () =>
{
  const shader = new Tr2Shader();
  const stage = new Tr2EffectStageInput();
  stage.constants = [Object.assign(new Tr2EffectConstant(), {
    name: "Tint",
    dimension: 4
  })];
  stage.resources = new Map([[0, Object.assign(new Tr2EffectResource(), {
    name: "DiffuseMap",
    type: "TEXTURE_2D"
  })]]);
  shader.effect.techniques = [Object.assign(new Tr2EffectTechnique(), {
    name: "Main",
    passes: [Object.assign(new Tr2Pass(), {
      stageInputs: [stage]
    })]
  })];
  shader.effect.annotations = new Map([
    [ "Tint", [{ name: "SasUiVisible", boolValue: true }] ],
    [ "DiffuseMap", [{ name: "SasUiVisible", boolValue: true }] ]
  ]);
  const effect = new Tr2Effect();
  effect.shader = shader;
  assert(effect.PopulateParameters());
  assert(effect.GetParameterByName("Tint") instanceof Tr2Vector4Parameter);
  assert(effect.GetResourceByName("DiffuseMap") instanceof TriTextureParameter);
  effect.SetOption("QUALITY", "HIGH");
  assertEquals(effect.GetOption("QUALITY"), "HIGH");
  effect.ResetOption("QUALITY");
  assertEquals(effect.GetOption("QUALITY"), "");
  shader.effect.annotations.get("Tint")[0].boolValue = false;
  effect.PruneParameters();
  assertEquals(effect.FindParameterByName("Tint"), null);
});
test("SetEffectPathName always initializes; equal values-door writes do not", () =>
{
  const effect = new Tr2Effect();
  let initializeCount = 0;
  const initialize = effect.Initialize.bind(effect);
  effect.Initialize = () =>
  {
    initializeCount++;
    return initialize();
  };

  // Carbon's setter stores and initializes on every call (Tr2Effect.cpp).
  effect.SetEffectPathName("res:/effect/test.sm_hi");
  effect.SetEffectPathName("res:/effect/test.sm_hi");
  assertEquals(initializeCount, 2);
  // The values door skips an equal write.
  effect.SetValues({ effectFilePath: "res:/effect/other.sm_hi" });
  effect.SetValues({ effectFilePath: "res:/effect/other.sm_hi" });
  assertEquals(initializeCount, 3);
  assertEquals(((fieldRow(Tr2Effect, "effectFilePath")?.editFlags & EDITFLAGS.NOTIFY) !== 0), true);
  effect.effectFilePath = "res:\\effect\\Ship\\main.sm_hi";
  class TestEffectRes extends Tr2EffectRes
  {
    AddNotifyTarget()
    {
      throw new Error("a hand-assigned effect resource must not be re-registered");
    }
  }
  effect.effectResource = new TestEffectRes();
  effect.Initialize();
  // Lowercased, because Carbon's ConvertEffectPath lowercases before it
  // substitutes (Tr2Effect.cpp:309-370) and resource routing is
  // case-insensitive. Already carrying a shader-model suffix, this path needs
  // no platform substitution and so resolves without a committed backend.
  assertEquals(effect.actualEffectFilePath, "res:/effect/ship/main.sm_hi");
});

test("Tr2Effect rejects broken effect-resource shader identities", () =>
{
  class BrokenEffectRes extends Tr2EffectRes
  {
    GetShader()
    {
      return { GetTechniqueIndex() { return 0; } };
    }
  }
  const effect = new Tr2Effect();
  effect.effectResource = new BrokenEffectRes();
  let error = null;
  try { effect.RebuildCachedData(); }
  catch (caught) { error = caught; }
  assert(error instanceof TypeError);
  assert(/must return a Tr2Shader or null/u.test(error.message));
});
test("promoted shader graph containers track dirty resources", () =>
{
  const material = new Tr2Material();
  const pass = new Tr2EffectPassParameters();
  const library = new Tr2EffectLibraryParameters();
  material.parametersForPasses = [{ passes: [pass], libraries: [library] }];
  pass.stageInput[0].shaderParametersWithNotification.push({});
  library.globalInput.shaderParametersWithNotification.push({});
  material.MarkConstantBuffersDirty();
  assert(pass.stageInput[0].constantBufferDirty);
  assert(library.globalInput.constantBufferDirty);
  assert(!pass.stageInput[1].constantBufferDirty);
  assert(!library.localInput.constantBufferDirty);

  pass.usedTexturesDirty = false;
  library.usedTexturesDirty = false;
  material.ResourceChanged();
  assert(pass.usedTexturesDirty);
  assert(library.usedTexturesDirty);

  const stage = new Tr2MaterialStageInput();
  const backendConstantBuffer = {};
  stage.constantBuffer = backendConstantBuffer;
  stage.AllocateConstants(17);
  assertEquals(stage.constantMirror.byteLength, 32);
  assertEquals(stage.constantBuffer, backendConstantBuffer);
  stage.GetSharedConstantBuffer(new Uint8Array([1, 2, 3]), 3);
  assertEquals(stage.constantMirror[2], 3);
  assertEquals(stage.constantBuffer, backendConstantBuffer);
});
test("material teardown releases pass and library static entries and leaves the borrowed AL live", () =>
{
  const material = new Tr2Material();
  const technique = new Tr2EffectTechniqueInputs();
  const pass = new Tr2EffectPassParameters();
  const library = new Tr2EffectLibraryParameters();
  technique.passes.push(pass);
  technique.libraries.push(library);
  material.parametersForPasses.push(technique);

  const al = new Tr2RenderContextALStub();
  al.CreateDevice();
  pass.staticBindingsContext = al;
  const passBindings = pass.staticBindings, libraryBindings = library.globalStaticBindings;
  assert(passBindings.SetSrvHeapView(1, 3));
  assert(libraryBindings.SetUavHeapView(5, 5));

  try
  {
    blue.desMan.FinalDelete(material);
    assert(passBindings.IsEmpty());
    assert(libraryBindings.IsEmpty());
    assertEquals(pass.staticBindingsContext, null);
    assert(al.IsValid(), "the factory belongs to the caller");
  }
  finally
  {
    al.Destroy();
  }
});
test("resource parameters bind direct SRVs and UAVs through their native branches", () =>
{
  const shader = new Tr2Shader();
  shader.effect.techniques = [Object.assign(new Tr2EffectTechnique(), {
    passes: [Object.assign(new Tr2Pass(), {
      stageInputs: [Object.assign(new Tr2EffectStageInput(), {
        resources: new Map([[0, Object.assign(new Tr2EffectResource(), {
          name: "Geometry",
          type: "BUFFER"
        })]])
      })]
    })]
  })];
  const geometry = new Tr2GeometryBufferParameter();
  geometry.name = "Geometry";
  geometry.resourcePath = "res:/geometry/test.cmf";
  geometry.Initialize({
    GetResource()
    {
      throw new Error("runtime-trinity must not resolve GPU buffers");
    }
  });
  geometry.SetGpuBuffer({
    GetGpuBuffer(index)
    {
      return `buffer:${index}`;
    }
  });
  geometry.meshIndex = 3;
  geometry.RebuildEffectHandles(shader);
  assert(geometry.usedByCurrentEffect);
  assert(geometry.IsValid());
  const srvCalls = [];
  const uavCalls = [];
  const bufferContext = {
    SetSrv__BufferAL: (...args) => { srvCalls.push(args); return ALResult.S_OK; },
    SetUav__BufferAL: (...args) => { uavCalls.push(args); return ALResult.S_OK; }
  };
  assertEquals(geometry.SetSrv(1, 2, 0, bufferContext), undefined);
  assertEquals(geometry.SetUav(5, 4, bufferContext), undefined);

  const unbound = new Tr2GeometryBufferParameter();
  unbound.SetSrv(1, 3, 0, bufferContext);
  unbound.SetUav(5, 6, bufferContext);
  deepEqual(srvCalls, [[1, 2, "buffer:3"]]);
  deepEqual(uavCalls, [[5, 4, "buffer:3"], [5, 6, null]]);

  const textureAnimation = new Tr2TextureAnimationParameter();
  textureAnimation.animation = {
    GetTexture(channel)
    {
      return `texture:${channel}`;
    }
  };
  textureAnimation.channel = "Main";
  assertEquals(textureAnimation.GetTexture(), "texture:Main");
  const bound = [];
  const textureContext = {
    SetSrv__TextureAL: (...args) => { bound.push(args); return ALResult.S_OK; },
    SetUav__TextureAL: () => { throw new Error("animated texture must leave UAVs alone"); }
  };
  textureAnimation.SetSrv(1, 2, ResourceFlags.RESOURCE_FLAG_SRGB, textureContext);
  textureAnimation.SetSrv(1, 2, 0, textureContext);
  textureAnimation.SetUav(5, 3, textureContext);
  deepEqual(bound, [
    [1, 2, "texture:Main", Tr2ColorSpace.COLOR_SPACE_SRGB],
    [1, 2, "texture:Main", Tr2ColorSpace.COLOR_SPACE_LINEAR]
  ]);

  const notifications = [];
  textureAnimation.OnAddedToMaterial({ ResourceChanged: () => notifications.push("animation") });
  textureAnimation.OnModified("animation");
  deepEqual(notifications, ["animation"]);
});
test("promoted variable, transform, and shader buffer classes expose graph behavior", () =>
{
  const previousStore = Tr2VariableStore.globalStore();
  const globalStore = Tr2VariableStore.setGlobalStore(new Tr2VariableStore());
  globalStore.RegisterVariableInternal("EnvMapTransform", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, {
    GetTexture()
    {
      return null;
    }
  });
  const variable = new TriVariableParameter();
  variable.name = "Env";
  variable.variableName = "EnvMapTransform";
  const explicitStore = new Tr2VariableStore();
  explicitStore.RegisterVariableInternal("EnvMapTransform", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, {
    GetVariable()
    {
      throw new Error("a stored value must not be re-searched as a store");
    },
    GetTexture()
    {
      return null;
    }
  });
  variable.Initialize(explicitStore);
  const modifiedOrder = [];
  const initialize = variable.Initialize.bind(variable);
  const rebuildEffectHandles = variable.RebuildEffectHandles.bind(variable);
  variable.Initialize = (...args) =>
  {
    modifiedOrder.push("variableName");
    return initialize(...args);
  };
  variable.RebuildEffectHandles = (...args) =>
  {
    modifiedOrder.push("name");
    return rebuildEffectHandles(...args);
  };
  variable.OnModified("name");
  variable.OnModified("variableName");
  assertEquals(modifiedOrder.join(","), "name,variableName");
  const shader = new Tr2Shader();
  shader.effect.techniques = [Object.assign(new Tr2EffectTechnique(), {
    passes: [Object.assign(new Tr2Pass(), {
      stageInputs: [Object.assign(new Tr2EffectStageInput(), {
        resources: new Map([[0, Object.assign(new Tr2EffectResource(), {
          name: "Env",
          type: "TEXTURE_2D"
        })]])
      })]
    })]
  })];
  variable.RebuildEffectHandles(shader);
  assert(variable.usedByCurrentEffect);
  const effect = new Tr2Effect();
  effect.shader = shader;
  effect.parameters = [Object.assign(new TriVariableParameter(), {
    name: "Env",
    variableName: "EnvMapTransform"
  })];
  effect.RebuildCachedDataInternal();
  assert(effect.parameters[0].variable);
  assert(effect.parameters[0].usedByCurrentEffect);
  Tr2VariableStore.setGlobalStore(previousStore);
  const transform = new TriTransformParameter();
  transform.translation = vec3.fromValues(1, 2, 3);
  const copied = new Float32Array(16);
  transform.CopyValueToEffect(0, copied, 64);
  assertAlmostEquals(copied[3], 1);
  assertAlmostEquals(copied[7], 2);
  assertAlmostEquals(copied[11], 3);

  // Carbon's 6-arg TransformationMatrix (math Matrix.cpp:66-143) scales about
  // the TRUE origin and rotates about m_rotationCenter: translation bytes are
  // t + rc - R*rc with rc UNSCALED. gl's fromRotationTranslationScaleOrigin
  // (which scales the center too: t + rc - R*(S*rc)) must NOT be used. With
  // R = 90deg about Z, rc = (1,0,0), s = (2,3,4), t = 0: Carbon gives
  // (1,-1,0); the wrong helper gives (1,-2,0).
  const pivoted = new TriTransformParameter();
  pivoted.rotationCenter = vec3.fromValues(1, 0, 0);
  pivoted.scaling = vec3.fromValues(2, 3, 4);
  pivoted.rotation[2] = Math.SQRT1_2;
  pivoted.rotation[3] = Math.SQRT1_2;
  const pivotedCopy = new Float32Array(16);
  pivoted.CopyValueToEffect(0, pivotedCopy, 64);
  assertAlmostEquals(pivotedCopy[3], 1);
  assertAlmostEquals(pivotedCopy[7], -1);
  assertAlmostEquals(pivotedCopy[11], 0);
  const buffer = new Tr2ShaderBuffer();
  buffer.SetData(new Uint8Array([1, 2, 3, 4]));
  assertEquals(buffer.size, 4);
  assertEquals(buffer.data[2], 3);
  const constants = new Tr2ConstantBufferAL();
  const al = new Tr2RenderContextALStub();
  al.CreateDevice();
  const bindings = [];
  const context = {
    IsValid: () => true,
    GetRenderContextAL: () => al,
    GetConstantBuffer: () => constants,
    SetConstants: (value, stage, register) => bindings.push([value, stage, register])
  };
  assertEquals(buffer.ApplyBuffer(context), true);
  assertEquals(bindings[0][0], constants);
  assertEquals(bindings[0][1], 1, "pixel stage");
  assertEquals(bindings[0][2], 4, "pixel per-object register");
  assertEquals(Array.from(constants.Lock().data).join(","), "1,2,3,4");
  buffer.SetShaderType(0);
  assertEquals(buffer.ApplyBuffer(context), true);
  assertEquals(bindings[1][1], 0, "vertex stage");
  assertEquals(bindings[1][2], 3, "vertex per-object register");
  buffer.SetData(null, 0);
  assertEquals(buffer.ApplyBuffer(context), true, "empty data rebinds an existing stage buffer");
  assertEquals(Array.from(constants.Lock().data).join(","), "1,2,3,4", "a zero-byte copy preserves the prior payload");
  constants.Destroy();
});
test("shader Tr2RuntimeTextureParameter stays graph-only", () =>
{
  const parameter = new Tr2RuntimeTextureParameter();
  const texture = {
    label: "reflection"
  };
  parameter.__init__("ReflectionProbe", texture, 3);
  assertEquals(parameter.name, "ReflectionProbe");
  assertEquals(parameter.GetParameterName(), "ReflectionProbe");
  assertEquals(parameter.GetTextureProvider(), texture);
  assertEquals(parameter.uavMipLevel, 3);
  const invalidations = [];
  const material = Object.assign(new Tr2Material(), {
    ResourceChanged()
    {
      invalidations.push("invalidate");
    }
  });
  parameter.OnAddedToMaterial(material);
  parameter.SetTextureProvider({
    label: "replacement"
  });
  parameter.OnModified("texture");
  assertEquals(invalidations.join(","), "invalidate,invalidate");
  parameter.OnRemovedFromMaterial(material);
  parameter.SetTextureProvider(texture);
  assertEquals(invalidations.length, 2);
  parameter.SetUavMipLevel(7);
  assertEquals(parameter.uavMipLevel, 7);
  parameter.RebuildEffectHandles(new Tr2Shader());
});
test("Tr2FloatParameter reroutes values and rebuilds effect usage", () =>
{
  const parameter = new Tr2FloatParameter();
  parameter.name = "Glow";
  parameter.SetValue(2.5);
  const destination = new Float32Array(1);
  const reroutes = [];
  parameter.RegisterBinding({
    RerouteDestination(destination)
    {
      reroutes.push(destination);
    }
  });
  parameter.SetDestination(destination, 4);
  assert(parameter.IsRerouted());
  assertAlmostEquals(destination[0], 2.5);
  assertEquals(reroutes.length, 1);
  destination[0] = 9;
  assertAlmostEquals(parameter.GetValue(), 9);
  parameter.SetValue(4);
  assertAlmostEquals(destination[0], 4);
  const copy = new Float32Array(1);
  parameter.CopyValueToEffect(null, copy);
  assertAlmostEquals(copy[0], 4);
  parameter.RebuildEffectHandles(shaderReflection({
    constants: [{ name: "Glow" }]
  }));
  assert(parameter.usedByCurrentEffect);
  parameter.RebuildEffectHandles(null);
  assert(!parameter.IsRerouted());
  assert(!parameter.usedByCurrentEffect);
});
test("vector and matrix shader parameters mirror rerouted destinations", () =>
{
  const vector2 = new Tr2Vector2Parameter();
  vector2.SetValue(vec2.fromValues(3, 4));
  const destination2 = new Float32Array(2);
  vector2.SetDestination(destination2, 8);
  assertAlmostEquals(destination2[0], 3);
  destination2[1] = 8;
  const out2 = vec2.create();
  vector2.GetValue(out2);
  assertAlmostEquals(out2[1], 8);
  const vector3 = new Tr2Vector3Parameter();
  vector3.SetValue(vec3.fromValues(1, 2, 3));
  const destination3 = new Float32Array(3);
  vector3.SetDestination(destination3, 12);
  vector3.SetValue(vec3.fromValues(4, 5, 6));
  assertAlmostEquals(destination3[2], 6);
  vector3.Initialize();
  assertAlmostEquals(destination3[0], 4);
  const matrix = new Tr2Matrix4Parameter();
  const value = mat4.create();
  value[12] = 7;
  value[13] = 8;
  matrix.SetValue(value);
  const destinationMatrix = new Float32Array(16);
  matrix.SetDestination(destinationMatrix, 64);
  assertAlmostEquals(destinationMatrix[12], 7);
  destinationMatrix[13] = 11;
  const outMatrix = mat4.create();
  matrix.GetValue(outMatrix);
  assertAlmostEquals(outMatrix[13], 11);
  const worldShader = shaderReflection({
    constants: [{ name: "World" }]
  });
  matrix.RebuildEffectHandles(worldShader);
  assert(!matrix.usedByCurrentEffect);
  matrix.name = "World";
  matrix.RebuildEffectHandles(worldShader);
  assert(matrix.usedByCurrentEffect);
});
test("Tr2Vector4Parameter handles Carbon sRGB reroute rules", () =>
{
  const parameter = new Tr2Vector4Parameter();
  parameter.name = "Tint";
  parameter.SetValue(vec4.fromValues(0.5, 0.25, 0.75, 0.8));
  const destination = new Float32Array(4);
  parameter.SetDestination(destination, 16);
  assert(parameter.IsRerouted());
  parameter.RebuildEffectHandles(shaderReflection({
    constants: [{ name: "Tint", isSRGB: true }]
  }));
  assert(parameter.isSrgb);
  assert(!parameter.IsRerouted());
  assert(parameter.usedByCurrentEffect);
  const copied = vec4.create();
  parameter.CopyValueToEffect(null, copied);
  assert(copied[0] < parameter.value[0]);
  assert(copied[1] < parameter.value[1]);
  assert(copied[2] < parameter.value[2]);
  assertAlmostEquals(copied[3], 0.8);
});
test("TriTextureParameter stays graph-owned and backend-free", () =>
{
  const parameter = new TriTextureParameter();
  parameter.name = "DiffuseMap";
  parameter.SetResourcePath("res:/texture/diffuse.dds");
  assertEquals(parameter.resourcePath, "res:/texture/diffuse.dds");
  assertEquals(parameter.GetResourcePath(), "res:/texture/diffuse.dds");
  assert(parameter.SupportsDirtyNotification());
  // A real TriTextureRes: Carbon reads LOD through m_textureRes, the
  // resource cast to TriTextureRes (TriTextureParameter.cpp:237).
  const runtime = new TriTextureRes().Initialize("res:/runtime.dds");
  runtime.originalResolution = 1024;
  parameter.SetResource(runtime);
  assertEquals(parameter.GetResourcePath(), "res:/runtime.dds");
  parameter.EnableTextureLoding([2, 4, 0, 0, 0]);
  const lod = parameter.UsedWithScreenSize(512, 64, [2]);
  assertEquals(lod, 4);
  assertEquals(runtime.requestedMip, 4);
  assert(runtime.HadLodRequests());
  const materialEvents = [];
  const material = {
    ResourceChanged()
    {
      materialEvents.push("resource");
    },
    MarkConstantBuffersDirty()
    {
      materialEvents.push("dirty");
    }
  };
  parameter.OnAddedToMaterial(material);
  parameter.OnTextureChanged();
  assertEquals(materialEvents.join(","), "resource,dirty");
  parameter.OnRemovedFromMaterial(material);
  parameter.RebuildEffectHandles(shaderReflection({
    resources: [{ name: "DiffuseMap" }]
  }));
  assert(parameter.usedByCurrentEffect);
});
test("promoted shader graph files do not import backend APIs", async () =>
{
  const files = await collectJsFiles("src/trinity/shader");
  for (const file of files)
  {
    const source = await readFile(file, "utf8");
    // THE FIRST ASSERTION IS THE REAL RULE and it stays: no backend API, no
    // device object, in Trinity.
    //
    // IT SCANS CODE, NOT PROSE. It used to scan the raw file, so a COMMENT
    // naming a backend failed it - a false positive with a bad incentive
    // attached, because the comments most likely to name one are those
    // explaining where a layering boundary falls and why the work happens on
    // the other side of it. Stripping comments can only reduce what matches,
    // so the rule over code is exactly as strict as it was.
    assert(!/(WebGPU|WebGL|GPUDevice|GPUTexture|GPUBuffer|navigator\.gpu)/.test(withoutComments(source)), `${file} should remain runtime graph code, not engine backend code`);

    // The graph binds through TrinityAL; that is distinct from a backend API call.
  }
});
/** Source with block and line comments removed, so a rule scans code only. */
function withoutComments(source)
{
  return source.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/[^\n]*/g, " ");
}

async function collectJsFiles(dir)
{
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries)
  {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory())
    {
      files.push(...await collectJsFiles(path));
    }
    else if (entry.isFile() && entry.name.endsWith(".js"))
    {
      files.push(path);
    }
  }
  return files;
}
function assertCarbonMethod(ctor, methodName, status)
{
  // An unexposed Carbon class declares its origin with the @carbon JSDoc tag, which the decorator-target lint checks.
  assertEquals(Boolean(ClassInfo.exposeToBlue(ctor).blue || getRegisteredClassName(ctor)), true, `${ctor.name} must be registered`);
  assertEquals(MarkerTag(getRegisteredClassName(ctor), methodName), status, `${ctor.name}.${methodName} should be marked ${status}`);
}

test("effect SetParameters accepts a unique-name map with class-claimed inference", () =>
{
  const effect = new Tr2Effect();
  effect.effectFilePath = "res:/fx/ship.fx";
  assert(effect.SetParameters({
    Gloss: 0.5,
    UvOffset: [1, 2],
    Tint: [1, 2, 3],
    DiffuseColor: [0, 0, 0, 1],
    WorldMatrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
    PaintMaskMap: "res:/paint.dds"
  }));
  assertEquals(effect.effectFilePath, "res:/fx/ship.fx");

  assert(Array.isArray(effect.parameters), "parameters must stay a Carbon list");
  assertEquals(effect.parameters.length, 5);
  const byName = name => effect.parameters.find(parameter => parameter.name === name);
  assert(byName("Gloss") instanceof Tr2FloatParameter);
  assertEquals(byName("Gloss").value, 0.5);
  assert(byName("UvOffset") instanceof Tr2Vector2Parameter);
  assert(byName("Tint") instanceof Tr2Vector3Parameter);
  assert(byName("DiffuseColor") instanceof Tr2Vector4Parameter);
  assert(byName("WorldMatrix") instanceof Tr2Matrix4Parameter);

  assertEquals(effect.resources.length, 1);
  const paint = effect.resources.find(resource => resource.name === "PaintMaskMap");
  assert(paint instanceof TriTextureParameter);
  assertEquals(paint.resourcePath, "res:/paint.dds");

  // unique names update in place instead of duplicating
  effect.SetParameters({ Gloss: 0.75, DiffuseColor: [1, 1, 1, 1] });
  assertEquals(effect.parameters.length, 5);
  assertEquals(byName("Gloss").value, 0.75);
  assertEquals(byName("DiffuseColor").value[0], 1);

  // null removes by name across the routed collections
  effect.SetParameters({ Gloss: null, PaintMaskMap: null });
  assertEquals(effect.parameters.length, 4);
  assertEquals(effect.resources.length, 0);

  // a value shape change replaces the parameter class in place
  effect.SetParameters({ UvOffset: [1, 2, 3, 4] });
  assert(byName("UvOffset") instanceof Tr2Vector4Parameter);
  assertEquals(effect.parameters.length, 4);

  // explicit descriptors force a class; unknown shapes throw instead of corrupting
  effect.SetParameters({ Forced: { type: "Tr2Vector4Parameter", value: [9, 8, 7, 6] } });
  assert(byName("Forced") instanceof Tr2Vector4Parameter);
  let threw = false;
  try
  {
    effect.SetParameters({ Bad: [1, 2, 3, 4, 5] });
  }
  catch (error)
  {
    threw = error instanceof TypeError;
  }
  assert(threw, "uninferrable values must throw");
  assert(Array.isArray(effect.parameters), "failed input must not corrupt the list");

  // canonical array input flows through the values service
  const kept = effect.parameters.slice();
  effect.SetValues({ parameters: kept.map(parameter => ({ _type: ClassInfo.exposeToBlue(parameter.constructor).classId, _guid: parameter.GetGuid() })) });
  assertEquals(effect.parameters.length, kept.length);
  assert(effect.parameters[0] === kept[0]);
});

// Removed: "GetValues keyed lists round-trip..." - keyed lists have no Blue counterpart and no production caller, and were dropped with the move to Blue's values engine.

test("vector parameters never hand out their own value array", () =>
{
  // Carbon returns a const reference, which the compiler stops a caller
  // writing through. JavaScript cannot express that, so the value must be
  // copied out: a stray write through a returned array would change the
  // parameter without marking it dirty or reaching a reroute destination.
  for (const [ctor, length] of [[Tr2Vector2Parameter, 2], [Tr2Vector3Parameter, 3], [Tr2Vector4Parameter, 4], [Tr2Matrix4Parameter, 16]])
  {
    const parameter = new ctor();
    const returned = parameter.GetValue(new Float32Array(length));

    assertEquals(returned === parameter.value, false, `${ctor.name}.GetValue returned its own value array`);
    assertEquals(returned.length, length);

    returned[0] = 123.5;
    assertEquals(parameter.value[0] === 123.5, false, `${ctor.name} was mutated through the returned array`);

    const caller = new Array(length).fill(0);
    assertEquals(parameter.GetValue(caller), caller, `${ctor.name} did not write into the caller's buffer`);
  }
});

test("a vector parameter still refreshes from its reroute destination on read", () =>
{
  const parameter = new Tr2Vector4Parameter();
  const destination = new Float32Array(4);

  // SetDestination seeds the destination FROM the parameter; afterwards the
  // destination is the live value and reads pull it back.
  parameter.SetDestination(destination);
  destination[1] = 42;

  assertEquals(parameter.GetValue(new Float32Array(4))[1], 42, "GetValue refreshes from the reroute");
  assertEquals(parameter.y, 42, "and so does a component getter");
});

test("applying reflected material data binds static state before stage constants, SRVs and UAVs", () =>
{
  const VERTEX = 0;
  const PIXEL = 1;
  const shader = shaderReflection();
  const technique = shader.effect.techniques[0];
  const reflected = technique.passes[0];
  technique.shaderTypeMask = (1 << VERTEX) | (1 << PIXEL);
  reflected.stageOrder = [PIXEL, VERTEX];
  reflected.shaderProgram = 7;
  const vertex = new Tr2EffectStageInput();
  const pixel = new Tr2EffectStageInput();
  reflected.stageInputs = [vertex, pixel];
  for (const [index, stage] of reflected.stageInputs.entries())
  {
    stage.exists = true;
    stage.stageType = index;
    stage.constants.push(Object.assign(new Tr2EffectConstant(), { name: "Tint", dimension: 4, size: 16 }));
  }
  vertex.resources.set(2, Object.assign(new Tr2EffectResource(), { name: "InputBuffer" }));
  pixel.resources.set(3, Object.assign(new Tr2EffectResource(), { name: "Diffuse", isSRGB: true }));
  pixel.uavs.set(4, Object.assign(new Tr2EffectResource(), { name: "OutputBuffer" }));
  pixel.samplers.set(5, authoredSampler("Sampler", false));

  const input = new Tr2GeometryBufferParameter();
  input.name = "InputBuffer";
  const firstBuffer = {};
  const secondBuffer = {};
  input.SetGpuBuffer({ GetGpuBuffer: () => firstBuffer });
  const output = new Tr2GeometryBufferParameter();
  output.name = "OutputBuffer";
  const texture = new TriTextureParameter();
  texture.name = "Diffuse";
  texture.SetResource(new TriTextureRes());
  const effect = new Tr2Effect();
  effect.shader = shader;
  effect.resources.push(input, output, texture);
  effect.RebuildCachedDataInternal();

  const calls = [];
  const context = new Tr2RenderContext();
  context.GetRenderContextAL().CreateDevice();
  context.GetEffectStateManager = () => ({
    ApplyShaderProgram: handle => calls.push(["pipeline", handle]),
    ApplyRenderStates: () => {}
  });
  context.SetSampler = (stage, register) => { calls.push(["sampler", stage, register]); return ALResult.S_OK; };
  context.SetConstants = (_handle, stage) => { calls.push(["constant", stage]); return ALResult.S_OK; };
  context.SetSrv__BufferAL = (...args) => { calls.push(["buffer SRV", ...args]); return ALResult.S_OK; };
  context.SetSrv__TextureAL = (...args) => { calls.push(["texture SRV", ...args]); return ALResult.S_OK; };
  context.SetUav__BufferAL = (...args) => { calls.push(["buffer UAV", ...args]); return ALResult.S_OK; };

  function drawWith(buffer)
  {
    calls.length = 0;
    shader.ApplyAllStateForPass(0, 0, context);
    assertEquals(effect.ApplyMaterialDataForPass(0, 0, context), undefined);
    deepEqual(calls, [
      ["pipeline", 7], ["sampler", PIXEL, 5], ["constant", VERTEX], ["buffer SRV", VERTEX, 2, buffer],
      ["constant", PIXEL], ["texture SRV", PIXEL, 3, null, Tr2ColorSpace.COLOR_SPACE_SRGB], ["buffer UAV", PIXEL, 4, null]
    ]);
    assertEquals(calls[3][3], buffer);
  }

  drawWith(firstBuffer);
  input.SetGpuBuffer({ GetGpuBuffer: () => secondBuffer });
  drawWith(secondBuffer);
});

test("a material with no shader applies nothing", () =>
{
  const material = new Tr2Material();
  assertEquals(material.ApplyMaterialDataForPass(0, 0, {
    SetSampler: () => { throw new Error("must not reach the context without a shader"); },
    SetConstants: () => { throw new Error("must not reach the context without a shader"); }
  }), undefined);
});

function authoredSampler(name, isDynamic)
{
  return Object.assign(new Tr2SamplerSetup(), {
    name, hasName: true, isDynamic,
    sampler: { minFilter: 2, magFilter: 2, mipFilter: 2, addressU: 1, addressV: 1, addressW: 1, maxAnisotropy: 1 }
  });
}

test("first apply realizes static samplers and annotated heaps, skips register 100, and applies dynamic overrides by name", () =>
{
  const PIXEL = 1;
  const shader = shaderReflection();
  const technique = shader.effect.techniques[0];
  technique.shaderTypeMask = 1 << PIXEL;
  const stage = new Tr2EffectStageInput();
  stage.stageType = PIXEL;
  stage.exists = true;
  stage.samplers = new Map([
    [2, authoredSampler("DiffuseSampler", false)],
    [100, authoredSampler("BindlessHandle", true)],
    [5, authoredSampler("PatternSampler", true)],
    [6, authoredSampler("HeapSampler", true)],
    [8, authoredSampler("PatternSampler", true)]
  ]);
  const heapNames = ["ColorHeap", "RejectedByFirst", "RejectedByType"];
  for (const [index, name] of heapNames.entries())
  {
    stage.resources.set(7 + index, Object.assign(new Tr2EffectResource(), { name }));
  }
  stage.resources.set(12, Object.assign(new Tr2EffectResource(), { name: "SecondColorHeap" }));
  stage.uavs.set(10, Object.assign(new Tr2EffectResource(), { name: "OutputHeap" }));
  stage.uavs.set(11, Object.assign(new Tr2EffectResource(), { name: "SecondOutputHeap" }));

  const bool = boolValue => Object.assign(new Tr2EffectParameterAnnotation(), {
    name: "IsHeapView", type: Tr2EffectParameterAnnotation.Type.BOOL, boolValue, rawValue: Number(boolValue)
  });
  const unrelated = Object.assign(new Tr2EffectParameterAnnotation(), { name: "Unrelated" });
  const int = Object.assign(new Tr2EffectParameterAnnotation(), { name: "IsHeapView", type: Tr2EffectParameterAnnotation.Type.INT, intValue: 1, rawValue: 1 });
  shader.effect.annotations = new Map([
    ["ColorHeap", [unrelated, bool(true)]], ["SecondColorHeap", [bool(true)]],
    ["OutputHeap", [bool(true)]], ["SecondOutputHeap", [bool(true)]], ["HeapSampler", [bool(true)]],
    ["RejectedByFirst", [bool(false), bool(true)]], ["RejectedByType", [int]]
  ]);
  technique.passes[0].stageInputs[PIXEL] = stage;

  const description = shader.effect.toCarbonBinary();
  const wireStage = description.techniques[0].passes[0].stages[0];
  wireStage.samplers.reverse();
  wireStage.textures.reverse();
  wireStage.uavs.reverse();
  const bytes = CjsCarbonEffectFormat.write({ bodies: [{ index: 0, description }] });
  const decoded = Tr2Shader.fromCarbonBinary(new CjsCarbonEffectReader(bytes), 0);
  const decodedStage = decoded.GetEffect().techniques[0].passes[0].stageInputs[PIXEL];
  deepEqual(Array.from(decodedStage.samplers.keys()), [100, 8, 6, 5, 2]);
  deepEqual(Array.from(decodedStage.resources.keys()), [12, 9, 8, 7]);
  deepEqual(Array.from(decodedStage.uavs.keys()), [11, 10]);

  const context = new Tr2RenderContext();
  const calls = [];
  const created = [];
  const al = context.GetRenderContextAL();
  al.CreateDevice();
  const createSampler = al.CreateSamplerState.bind(al);
  al.CreateSamplerState = (...args) => { created.push(args[0]); return createSampler(...args); };
  context.SetSampler = (s, r, sampler) =>
  {
    calls.push(["sampler", s, r, sampler.TrinityALImpl_GetObject()]);
    return r === 100 ? ALResult.E_INVALIDARG : ALResult.S_OK;
  };
  context.SetSrvHeapView = (s, r) => { calls.push(["srv heap", s, r]); return ALResult.S_OK; };
  context.SetUavHeapView = (s, r) => { calls.push(["uav heap", s, r]); return ALResult.S_OK; };
  context.SetSamplerHeapView = (s, r) => { calls.push(["sampler heap", s, r]); return ALResult.S_OK; };

  const effect = new Tr2Effect();
  effect.shader = decoded;
  effect.RebuildCachedDataInternal();
  assertEquals(created.length, 0, "rebuild leaves device realization to the applying context");

  effect.ApplyMaterialDataForPass(0, 0, context);
  const expected = [
    ["sampler", PIXEL, 2], ["sampler", PIXEL, 5], ["sampler heap", PIXEL, 6], ["sampler", PIXEL, 8],
    ["srv heap", PIXEL, 7], ["srv heap", PIXEL, 12], ["uav heap", PIXEL, 10], ["uav heap", PIXEL, 11]
  ];
  deepEqual(calls.map(call => call.slice(0, 3)), expected);
  const diffuse = calls[0][3];
  assert(diffuse instanceof Tr2SamplerStateALStub);
  assertEquals(diffuse.GetDescription().addressU, 1);
  assertEquals(calls[1][3], diffuse, "the applying context interns equal sampler descriptions");
  const firstCreateCount = created.length;

  calls.length = 0;
  effect.ApplyMaterialDataForPass(0, 0, context);
  deepEqual(calls.map(call => call.slice(0, 3)), expected);
  assertEquals(created.length, firstCreateCount, "subsequent applications reuse the static sampler states");

  effect.AddSamplerOverride("PatternSampler", 4, 4);
  effect.AddSamplerOverride("DiffuseSampler", 4, 4);
  calls.length = 0;
  effect.ApplyMaterialDataForPass(0, 0, context);
  deepEqual(calls.map(call => call.slice(0, 3)), expected);
  assertEquals(calls[0][3], diffuse, "a non-dynamic sampler retains its authored state");
  const overridden = calls[1][3].GetDescription();
  assertEquals(overridden.addressU, 4);
  assertEquals(overridden.addressV, 4);
  assertEquals(calls[3][3], diffuse, "the second same-name register stays authored");
  assertEquals(effect.CompatibleWithGdr__TechniqueName("Main"), false);

  const replacement = new Tr2RenderContextALStub();
  replacement.CreateDevice();
  context.SetRenderContextAL(replacement);
  calls.length = 0;
  effect.ApplyMaterialDataForPass(0, 0, context);
  deepEqual(calls.map(call => call.slice(0, 3)), expected);
  const replacementDiffuse = calls[0][3];
  assert(replacementDiffuse instanceof Tr2SamplerStateALStub);
  assert(replacementDiffuse !== diffuse, "replacing the AL on the same facade uses the new backend factory");
  assertEquals(calls[1][3].GetDescription().addressU, 4);
  calls.length = 0;
  effect.ApplyMaterialDataForPass(0, 0, context);
  assertEquals(calls[0][3], replacementDiffuse, "the replacement AL reuses its own state on the next apply");
});

test("effect explicit parameter descriptors use native creation and initialize once", context =>
{
  const initialize = context.mock.method(Tr2Vector4Parameter.prototype, "Initialize", function () {
    assertEquals(this.value[0], 9);
    return true;
  });
  for (const typeKey of ["type", "Type", "_type"])
  {
    const descriptor = { [typeKey]: "Tr2Vector4Parameter", name: "Authored", value: [9, 8, 7, 6] };
    const parameter = Tr2Effect.createParameterFromValue("Fallback", descriptor);
    assertEquals(parameter.constructor, Tr2Vector4Parameter);
    assertEquals(parameter.name, "Authored");
    assertEquals(parameter.GetValue(vec4.create())[3], 6);
    assertEquals(descriptor.value[0], 9);
    parameter.value[0] = 99;
    assertEquals(descriptor.value[0], 9);
  }
  assertEquals(initialize.mock.callCount(), 3);
  const fallback = Tr2Effect.createParameterFromValue("Fallback", { Type: Tr2Vector4Parameter, value: [9, 1, 2, 3] });
  assertEquals(fallback.name, "Fallback");
  assertEquals(initialize.mock.callCount(), 4);
});
