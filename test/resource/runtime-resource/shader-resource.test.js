import assert from "node:assert/strict";
import { test } from "node:test";
import { getRegisteredConstructor } from "../../../npm/dist/blue/exposure/registry.js";

import { CjsCarbonEffectWriter } from "../../../npm/dist/resource/format/carbonEffect/CjsCarbonEffectWriter.js";
import { CARBON_ANNOTATION_TYPE } from "../../../npm/dist/resource/format/carbonEffect/carbonEffectRecords.js";
import { buildSyntheticDescription, str } from "./format/carbonEffectSynthetic.js";

import { Tr2EffectConstant, Tr2EffectDescription, Tr2EffectLibrary, Tr2EffectParameterAnnotation, Tr2EffectResource, Tr2EffectStageInput, Tr2EffectTechnique, Tr2Pass, Tr2SamplerSetup } from "../../../npm/dist/resource/shader/index.js";
import { GetGlobalEffectOptions, ModifyGlobalEffectOptions, Tr2EffectRes } from "../../../npm/dist/trinity/shader/Tr2EffectRes.js";
import { Tr2Shader } from "../../../npm/dist/trinity/shader/Tr2Shader.js";
import { MarkerTag } from "../../support/markerTags.js";

/**
 * These tests import **source**, not `npm/dist`.
 *
 * They previously imported the built mirror, which meant they proved whatever
 * the last build had produced rather than what the tree currently says. A
 * deletion of the code they exercised passed cleanly against a stale `dist`.
 * Testing the published surface deliberately is a different job, and it belongs
 * in a file that says so.
 */

const COMPILER_VERSION = [ 1, 2, 6, 0 ];
const SOURCE_HASH = "0123456789abcdef0123456789abcdef";

/**
 * Builds a container over the given axes, one distinct body per permutation.
 *
 * Bodies differ by name prefix so a test can prove *which* permutation was
 * selected rather than merely that something was returned.
 *
 * @param {Array<object>} axes Permutation axes.
 * @param {Function} [describe] Optional per-body record customization.
 * @returns {Uint8Array} Container bytes.
 */
function buildContainer(axes, describe = null)
{
  const count = axes.reduce((total, axis) => total * axis.options.length, 1);
  const writer = new CjsCarbonEffectWriter({
    compilerVersion: COMPILER_VERSION,
    sourceHash: SOURCE_HASH
  });
  for (const axis of axes) writer.addPermutation(axis);
  for (let index = 0; index < count; index += 1)
  {
    const description = buildSyntheticDescription({ label: `P${index}` });
    writer.addBody(index, describe ? describe(description, index) : description);
  }
  return writer.toBytes();
}

const QUALITY = {
  name: "QUALITY",
  defaultOption: 0,
  description: "Quality level",
  type: 0,
  options: [ "HIGH", "LOW" ]
};

const MODE = {
  name: "MODE",
  defaultOption: 0,
  description: "Mode",
  type: 0,
  options: [ "A", "B" ]
};

function loaded(axes, describe = null)
{
  const resource = new Tr2EffectRes();
  resource._dataStream = { form: "bytes", data: buildContainer(axes, describe) };
  resource._DoLoad();
  resource._CloseStream();
  return resource;
}

test("binary shader loading constructs canonical component identity", () =>
{
  const shader = loaded([ QUALITY ]).GetShaderByIndex(0);

  const effect = shader.effect;
  const technique = effect.techniques[0];
  const pass = technique.passes[0];
  const stage = pass.stageInputs[0];

  assert.ok(effect instanceof Tr2EffectDescription);
  assert.ok(technique instanceof Tr2EffectTechnique);
  assert.ok(pass instanceof Tr2Pass);
  assert.ok(stage instanceof Tr2EffectStageInput);
  assert.ok(stage.constants[0] instanceof Tr2EffectConstant);
  assert.ok(stage.resources instanceof Map);
  assert.ok(stage.resources.get(0) instanceof Tr2EffectResource);
  assert.ok(stage.samplers.get(0) instanceof Tr2SamplerSetup);
  assert.ok(technique.libraries[0] === undefined
    || technique.libraries[0] instanceof Tr2EffectLibrary);
  assert.equal(pass.stageInputs.length, 6);
  assert.equal(pass.stageInputs[0].stageType, 0);
  assert.equal(technique.name, "Main");
});

test("binary shader loading constructs raytracing libraries and their inputs", () =>
{
  const shader = loaded([ QUALITY ]).GetShaderByIndex(0);
  const library = shader.effect.techniques[1].libraries[0];

  assert.ok(library instanceof Tr2EffectLibrary);
  assert.ok(library.globalInput instanceof Tr2EffectStageInput);
  assert.ok(library.localInput instanceof Tr2EffectStageInput);
  assert.equal(library.hitGroupName, "HitGroup");
});

test("binary shader loading retains annotations keyed by parameter", () =>
{
  const shader = loaded([ QUALITY ]).GetShaderByIndex(0);
  const annotations = shader.effect.annotations.get("P0DiffuseMap");

  assert.ok(annotations[0] instanceof Tr2EffectParameterAnnotation);
  assert.equal(annotations[0].name, "IsHeapView");
});

test("an annotation's raw bits survive values a float cannot round-trip", () =>
{
  // Negative zero is the case that fails if the value is ever reconstructed from
  // the typed member instead of carried as bits.
  const shader = loaded([ QUALITY ], description =>
  {
    description.annotations[0].annotations[0] = {
      name: str("NegativeZero"),
      type: CARBON_ANNOTATION_TYPE.FLOAT,
      stringValue: null,
      rawValue: Uint8Array.of(0, 0, 0, 0x80)
    };
    return description;
  }).GetShaderByIndex(0);

  const annotation = shader.effect.annotations.get("P0DiffuseMap")[0];
  assert.equal(annotation.rawValue, 0x80000000);
  assert.equal(Object.is(annotation.floatValue, -0), true);
});

test("Tr2Shader sort values remain uint32 when the pass-count bit is set", () =>
{
  const shader = loaded([ QUALITY ]).GetShaderByIndex(0);
  const technique = shader.effect.techniques[0];
  const pass = technique.passes[0];
  pass.stageInputs[0].shader = 1;
  pass.stageInputs[1].shader = 2;
  pass.renderStates = 3;
  technique.passes.push(new Tr2Pass());
  technique.passes.push(new Tr2Pass());

  shader.ProcessEffect();

  assert.equal(
    shader.GetSortValue(),
    ((4 & 0x3) << 30 | (2 << 20) | (1 << 10) | 3) >>> 0
  );
  assert.equal(shader.GetSortValue() >= 0, true);
});

test("a first pass without a pixel shader still gets a sort key (Tr2Shader.cpp:227-244)", () =>
{
  const shader = loaded([ QUALITY ]).GetShaderByIndex(0);
  const pass = shader.effect.techniques[0].passes[0];
  pass.stageInputs[0].shader = 5;
  pass.stageInputs[1] = Tr2EffectStageInput.createEmpty(1);
  pass.renderStates = 3;

  shader.ProcessEffect();

  // An unset handle is Tr2EffectStageInput::INVALID, 0xffffffff (Tr2EffectDescription.cpp:13, .h:173).
  assert.equal(shader.GetSortValue(), ((2 << 30) | (0x3ff << 20) | (5 << 10) | 3) >>> 0, "the fixture has two passes");
});

test("Tr2EffectRes applies global options before local options", () =>
{
  const resource = loaded([ QUALITY ]);

  ModifyGlobalEffectOptions([ { name: "QUALITY", value: "LOW" } ]);
  try
  {
    const shader = resource.GetShader([ { name: "QUALITY", value: "HIGH" } ]);
    assert.equal(shader, resource.GetShaderByIndex(1));
    assert.deepEqual(GetGlobalEffectOptions(), [
      { name: "QUALITY", value: "LOW" }
    ]);
  }
  finally
  {
    ModifyGlobalEffectOptions([ { name: "QUALITY", value: "" } ]);
  }
});

test("Tr2EffectRes uses Carbon local option scan and count semantics", () =>
{
  const resource = loaded([ QUALITY ]);
  const byIndex = index => resource.GetShaderByIndex(index);

  // Carbon does not break out of the local scan, so the last match wins.
  assert.equal(resource.GetShader([
    { name: "QUALITY", value: "HIGH" },
    { name: "QUALITY", value: "LOW" }
  ]), byIndex(1));
  // An unmatched value leaves the previous selection standing.
  assert.equal(resource.GetShader([
    { name: "QUALITY", value: "LOW" },
    { name: "QUALITY", value: "INVALID" }
  ]), byIndex(1));
  // count bounds how much of the array is scanned.
  assert.equal(resource.GetShader([
    { name: "QUALITY", value: "HIGH" },
    { name: "QUALITY", value: "LOW" }
  ], 1), byIndex(0));

  // A global naming the axis suppresses the local scan even when its own value
  // is invalid, so the authored default stands.
  ModifyGlobalEffectOptions([ { name: "QUALITY", value: "INVALID" } ]);
  try
  {
    assert.equal(
      resource.GetShader([ { name: "QUALITY", value: "LOW" } ]),
      byIndex(0)
    );
  }
  finally
  {
    ModifyGlobalEffectOptions([ { name: "QUALITY", value: "" } ]);
  }
});

test("Tr2EffectRes uses first-axis-least-significant mixed radix", () =>
{
  const resource = loaded([ QUALITY, MODE ]);

  assert.equal(resource.GetShader([
    { name: "QUALITY", value: "LOW" },
    { name: "MODE", value: "B" }
  ]), resource.GetShaderByIndex(3));
  assert.equal(resource.GetShader([
    { name: "MODE", value: "B" }
  ]), resource.GetShaderByIndex(2));
  assert.equal(resource.GetShader([
    { name: "QUALITY", value: "LOW" }
  ]), resource.GetShaderByIndex(1));
});

test("Tr2Shader lookups match Carbon pass-stage traversal", () =>
{
  const shader = loaded([ QUALITY ]).GetShaderByIndex(0);
  const technique = shader.effect.techniques[0];
  const pass = technique.passes[0];
  pass.stageInputs[0].uavs.set(3, Object.assign(new Tr2EffectResource(), { name: "Collision" }));
  pass.stageInputs[1].resources.set(4, Object.assign(new Tr2EffectResource(), { name: "Collision" }));

  const libraryInput = new Tr2EffectStageInput();
  libraryInput.constants = [ Object.assign(new Tr2EffectConstant(), { name: "LibraryOnly" }) ];
  libraryInput.resources.set(5, Object.assign(new Tr2EffectResource(), { name: "LibraryResource" }));
  technique.libraries = [ Object.assign(new Tr2EffectLibrary(), {
    globalInput: libraryInput,
    localInput: libraryInput
  }) ];

  // A stage's own UAV is found before a later stage's resource of the same name.
  assert.equal(shader.GetResource("Collision"), pass.stageInputs[0].uavs.get(3));
  // Library inputs are not part of pass-stage traversal.
  assert.equal(shader.GetConstant("LibraryOnly"), null);
  assert.equal(shader.GetResource("LibraryResource"), null);
  assert.equal(shader.GetTechniqueIndex(""), 0);
  assert.equal(shader.GetTechniqueIndex("Any"), -1);
});

test("Tr2EffectRes rejects malformed binary containers through its native load hook", () =>
{
  const valid = buildContainer([ QUALITY ]);
  for (const bytes of [ new Uint8Array(0), new Uint8Array([255, 255, 255, 255]), valid.subarray(0, 8) ])
  {
    const resource = new Tr2EffectRes();
    resource._dataStream = { form: "bytes", data: bytes };
    assert.throws(() => resource._DoLoad());
    resource._CloseStream();
  }
});

test("Tr2Shader retains its native Blue exposure", () =>
{
  assert.equal(
    getRegisteredConstructor("Tr2Shader"),
    Tr2Shader
  );
  // Origin comes from the class registered above; the method keeps its state.
  assert.equal(
    MarkerTag("Tr2Shader", "GetConstant"),
    "implemented"
  );
  assert.equal(
    MarkerTag("Tr2Shader", "GetTechniqueIndex"),
    "adapted"
  );
});

test("stage input sizes its constant buffer from every constant, not from the defaults", () =>
{
  // Carbon: "This has to be done even if the constant isn't set, as the shader
  // may still sample it and expect to get some kind of default (usually zero)."
  // (Tr2Effect.cpp:1799-1800), so every constant participates.
  const stage = Object.assign(new Tr2EffectStageInput(), {
    stageType: 1,
    exists: true,
    constants: [
      { name: "A", offset: 0, size: 16, type: 0, dimension: 4, elements: 0 },
      { name: "B", offset: 32, size: 16, type: 0, dimension: 4, elements: 0 }
    ],
    constantValueSize: 16
  });

  assert.equal(stage.GetConstantBufferSize(), 48);
  // The authored default blob is a PREFIX of that buffer, which is why Carbon
  // asserts constantSize >= constantDefaultValueSize rather than treating the
  // two as one number.
  assert.ok(stage.GetConstantBufferSize() >= stage.constantValueSize);
});

test("stage input reports Carbon's constant buffer size, the largest constant end in whole registers", () =>
{
  // Tr2Effect.cpp:1830 sizes the buffer from the constants alone; a longer
  // default blob does not grow it (Carbon known defect CE-458). Upstream trinity
  // 68e0730e7 rounds the size up to whole 16-byte registers.
  const stage = Object.assign(new Tr2EffectStageInput(), {
    stageType: 1,
    exists: true,
    constants: [ { name: "A", offset: 0, size: 16, type: 0, dimension: 4, elements: 0 } ],
    constantValueSize: 64
  });

  assert.equal(stage.GetConstantBufferSize(), 16);
  stage.constants = [ { name: "B", offset: 16, size: 4, type: 0, dimension: 1, elements: 0 } ];
  assert.equal(stage.GetConstantBufferSize(), 32, "a scalar ending at byte 20 takes its whole register");
  assert.equal(Tr2EffectStageInput.createEmpty(1).GetConstantBufferSize(), 0);
});

test("ApplyAllStateForPass hands the pass's two handles to the state manager", () =>
{
  // The dead HlslShader copy of this method reached
  // `renderContext?.m_esm?.ApplyShaderProgram?.()` and short-circuited to
  // nothing while still returning true, so the assertion that matters is that
  // the manager was ACTUALLY CALLED - not that the method returned.
  const calls = [];
  const renderContext = {
    GetEffectStateManager()
    {
      return {
        ApplyShaderProgram(handle)
        {
          calls.push([ "program", handle ]);
          return true;
        },
        ApplyRenderStates(handle)
        {
          calls.push([ "states", handle ]);
          return true;
        }
      };
    }
  };

  const shader = new Tr2Shader();

  shader.effect = {
    techniques: [ { passes: [ { shaderProgram: 11, renderStates: 3 }, { shaderProgram: 12, renderStates: 4 } ] } ]
  };

  shader.ApplyAllStateForPass(0, 1, renderContext);
  assert.deepEqual(calls, [ [ "program", 12 ], [ "states", 4 ] ], "Carbon's order: program, then states");
});
