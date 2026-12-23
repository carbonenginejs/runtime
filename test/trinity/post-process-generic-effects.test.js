import { composeStubResMan } from "../support/stubResMan.js";

composeStubResMan();

import test from "node:test";
import assert from "node:assert/strict";

import { Tr2Effect } from "../../npm/dist/trinity/index.js";
import { Tr2GpuResourcePool, Tr2RenderContext, Tr2RenderContext_GetMainThreadRenderContext, Tr2Renderer } from "../../npm/dist/trinity/core/index.js";
import {
  GenericEffectInstance,
  Tr2AccumulatedGenericEffects,
  Tr2PPFogEffect,
  Tr2PPGenericEffect,
  Tr2PostProcess2,
  Tr2PostProcessAttributes,
  Tr2PostProcessRenderer
} from "../../npm/dist/trinity/postProcess/index.js";
import { Tr2Shader, Tr2Vector2Parameter, Tr2Vector4Parameter } from "../../npm/dist/trinity/shader/index.js";
import {
  Tr2EffectConstant,
  Tr2EffectParameterAnnotation,
  Tr2EffectResource,
  Tr2EffectStageInput,
  Tr2EffectTechnique,
  Tr2Pass
} from "../../npm/dist/resource/shader/index.js";
import { Tr2RenderContextALStub } from "../../npm/dist/trinityal/index.js";
import { PixelFormat, Tr2GpuUsage } from "../../npm/dist/trinityal/consts/index.js";

/**
 * A shader with one stage whose constants are `constants` ([name, dimension, defaults, blendable]), packed one per
 * 16 bytes, and a Blit texture when `blit` is set.
 */
function shaderWith(constants, { blit = false } = {})
{
  const shader = new Tr2Shader();
  const stage = new Tr2EffectStageInput();
  const values = new Float32Array(constants.length * 4);

  constants.forEach(([ name, dimension, defaults, blendable ], index) =>
  {
    const constant = new Tr2EffectConstant();
    constant.name = name;
    constant.type = Tr2EffectConstant.Type.FLOAT;
    constant.dimension = dimension;
    constant.elements = 1;
    constant.offset = index * 16;
    values.set(defaults, index * 4);
    stage.constants.push(constant);

    if (blendable)
    {
      const annotation = new Tr2EffectParameterAnnotation();
      annotation.name = "IsBlendable";
      annotation.type = Tr2EffectParameterAnnotation.Type.BOOL;
      annotation.boolValue = true;
      shader.effect.annotations.set(name, [ annotation ]);
    }
  });
  stage.constantValues = new Uint8Array(values.buffer);

  if (blit)
  {
    const resource = new Tr2EffectResource();
    resource.name = "Blit";
    stage.resources.set(0, resource);
  }

  const pass = new Tr2Pass();
  pass.stageInputs.push(stage);
  const technique = new Tr2EffectTechnique();
  technique.passes.push(pass);
  shader.effect.techniques.push(technique);
  return shader;
}

/** A generic effect over `shader`, its float parameters set from `floats`. */
function genericWith(shader, floats = {}, configure = () => {})
{
  const effect = new Tr2Effect();
  effect.shader = shader;
  for (const [ name, value ] of Object.entries(floats))
  {
    effect.SetParameter(name, value);
  }
  const generic = new Tr2PPGenericEffect();
  generic.effect = effect;
  configure(generic);
  return generic;
}

/** A post-process source holding `effects`. */
function source(priority, intensity, ...effects)
{
  const attributes = new Tr2PostProcessAttributes();
  attributes.priority = priority;
  attributes.intensity = intensity;
  for (const effect of effects)
  {
    attributes.genericEffects.push(effect);
  }
  return attributes;
}

const blendShader = () => shaderWith([
  [ "Strength", 1, [ 1 ], true ],
  [ "Amount", 1, [ 0.5 ], true ],
  [ "Fixed", 1, [ 2 ], false ],
  [ "Tint", 4, [ 0.25, 0.5, 0.75, 1 ], true ]
]);

test("UpdateEffectParameters collects the IsBlendable float to float4 constants by name, with the shader's defaults (Tr2PPGenericEffect.cpp:143-194)", () =>
{
  const generic = genericWith(blendShader(), { Amount: 0.8 });

  generic.UpdateEffectParameters();

  assert.deepEqual(generic.blendableFloatParameters.map(p => [ p.parameter.name, p.defaultValue ]), [ [ "Amount", 0.5 ], [ "Strength", 1 ] ]);
  assert.equal(generic.blendableFloatParameters[0].parameter, generic.effect.FindParameterByName("Amount"), "the authored parameter");
  assert.equal(generic.effect.FindParameterByName("Strength").GetValue(), 1, "a missing one is made at its default (cpp:228-231)");
  assert.equal(generic.effect.FindParameterByName("Fixed"), null, "not blendable, not made");
  assert.equal(generic.blendableVector4Parameters.length, 1);
  assert.deepEqual(Array.from(generic.blendableVector4Parameters[0].defaultValue), [ 0.25, 0.5, 0.75, 1 ]);
  assert.equal(generic.RequiresSourceTexture(), false);
  assert.equal(generic.IsValid(), true);
});

test("a Blit texture makes the effect read its source (cpp:183-186)", () =>
{
  const generic = genericWith(shaderWith([], { blit: true }));

  generic.UpdateEffectParameters();

  assert.equal(generic.RequiresSourceTexture(), true);
});

test("CE-382: a float2 blendable constant without an authored parameter leaves a Vector4 parameter and never blends (cpp:219-242)", () =>
{
  const shader = shaderWith([ [ "Offset", 2, [ 3, 4 ], true ] ]);
  const generic = genericWith(shader);

  generic.UpdateEffectParameters();

  assert.equal(generic.blendableVector2Parameters.length, 0);
  const left = generic.effect.FindParameterByName("Offset");
  assert.ok(left instanceof Tr2Vector4Parameter, "SetParameter padded it to a Vector4 parameter (Tr2Effect.cpp:2172-2175)");
  assert.deepEqual(Array.from(left.value), [ 3, 4, 0, 0 ]);

  // An authored Tr2Vector2Parameter blends.
  const authored = genericWith(shaderWith([ [ "Offset", 2, [ 3, 4 ], true ] ]));
  const parameter = new Tr2Vector2Parameter();
  parameter.name = "Offset";
  authored.effect.parameters.push(parameter);
  authored.UpdateEffectParameters();
  assert.equal(authored.blendableVector2Parameters.length, 1);
  assert.equal(authored.blendableVector2Parameters[0].parameter, parameter);
});

test("GetNonBlendableHashValue ignores blendable values only (Tr2Effect.cpp:1549-1580)", () =>
{
  const shader = blendShader();
  const a = genericWith(shader, { Amount: 0.1, Fixed: 2 }).effect;
  const b = genericWith(shader, { Amount: 0.9, Fixed: 2 }).effect;
  const c = genericWith(shader, { Amount: 0.1, Fixed: 3 }).effect;

  assert.notEqual(a.GetHashValue(), b.GetHashValue());
  assert.equal(a.GetNonBlendableHashValue(), b.GetNonBlendableHashValue());
  assert.notEqual(a.GetNonBlendableHashValue(), c.GetNonBlendableHashValue());
});

test("effects that can be merged blend by priority, the higher one using up its intensity first (cpp:299-346)", () =>
{
  const shader = blendShader();
  const high = genericWith(shader, { Amount: 1.0 });
  const low = genericWith(shader, { Amount: 0.0 });
  const graph = new Tr2PostProcess2();

  Tr2AccumulatedGenericEffects.accumulateGenericEffects(graph, [ source(3, 0.6, high), source(1, 1.0, low) ]);

  const [ instance ] = graph.genericEffects.effects[Tr2PPGenericEffect.ExecutionSlot.BEFORE_UPSCALING];
  assert.equal(graph.genericEffects.effects[Tr2PPGenericEffect.ExecutionSlot.BEFORE_UPSCALING].length, 1, "one draw");
  assert.equal(instance.effect, high, "the bucket draws its first effect");
  // Amount: 0.5 + 0.6 * (1 - 0.5) + 0.4 * (0 - 0.5); Strength stays at its default.
  assert.ok(Math.abs(instance.floatValues[0] - 0.6) < 1e-6, String(instance.floatValues[0]));
  assert.equal(instance.floatValues[1], 1);
});

test("sources of one priority share the weight in proportion to their intensities (cpp:320-337)", () =>
{
  const shader = blendShader();
  const graph = new Tr2PostProcess2();

  Tr2AccumulatedGenericEffects.accumulateGenericEffects(graph, [
    source(2, 1.0, genericWith(shader, { Amount: 1.0 })),
    source(2, 3.0, genericWith(shader, { Amount: 0.0 }))
  ]);

  // Normalised by max(4, 1): 0.25 of +0.5 and 0.75 of -0.5 around the 0.5 default.
  const [ instance ] = graph.genericEffects.effects[0];
  assert.ok(Math.abs(instance.floatValues[0] - 0.25) < 1e-6, String(instance.floatValues[0]));
});

test("slots and order: each slot lists its buckets by order, and unmergeable effects draw apart (cpp:201-212, 348-362)", () =>
{
  const shader = blendShader();
  const graph = new Tr2PostProcess2();
  const late = genericWith(shader, {}, g => { g.executionSlot = Tr2PPGenericEffect.ExecutionSlot.AFTER_TONEMAP; g.order = 2; });
  const early = genericWith(blendShader(), {}, g => { g.executionSlot = Tr2PPGenericEffect.ExecutionSlot.AFTER_TONEMAP; g.order = 1; });
  const other = genericWith(shader, { Fixed: 5 });
  const skipped = genericWith(shader, {}, g => { g.display = false; });

  Tr2AccumulatedGenericEffects.accumulateGenericEffects(graph, [ source(2, 1, late, early, other, skipped), source(1, 0, genericWith(shader)) ]);

  const after = graph.genericEffects.effects[Tr2PPGenericEffect.ExecutionSlot.AFTER_TONEMAP];
  assert.deepEqual(after.map(instance => instance.effect), [ early, late ], "a different shader does not merge; sorted by order");
  assert.deepEqual(graph.genericEffects.effects[Tr2PPGenericEffect.ExecutionSlot.BEFORE_UPSCALING].map(instance => instance.effect), [ other ],
    "inactive effects and zero-intensity sources are skipped");
});

test("the post process's own generic effect is the first bucket, at the scene default priority (cpp:74-84)", () =>
{
  const shader = blendShader();
  const graph = new Tr2PostProcess2();
  const own = genericWith(shader, { Amount: 1.0 });
  const volume = genericWith(shader, { Amount: 0.0 });

  graph.SetGenericEffect(own);
  Tr2AccumulatedGenericEffects.accumulateGenericEffects(graph, [ source(2, 0.5, volume) ]);

  const [ instance ] = graph.genericEffects.effects[0];
  assert.equal(instance.effect, own);
  // The volume (MEDIUM) first: 0.5 of -0.5; then the scene default gets the remaining 0.5 of +0.5.
  assert.ok(Math.abs(instance.floatValues[0] - 0.5) < 1e-6, String(instance.floatValues[0]));
});

test("SetParameters swaps the blended values in and RestoreParameters swaps them back (cpp:263-294)", () =>
{
  const generic = genericWith(blendShader(), { Amount: 0.8 });
  generic.UpdateEffectParameters();
  const instance = new GenericEffectInstance();
  instance.effect = generic;
  instance.floatValues = [ 0.3, 1 ];
  instance.vector4Values = [ new Float32Array([ 1, 1, 1, 1 ]) ];

  instance.SetParameters();
  assert.ok(Math.abs(generic.effect.FindParameterByName("Amount").GetValue() - 0.3) < 1e-6);
  instance.RestoreParameters();
  assert.ok(Math.abs(generic.effect.FindParameterByName("Amount").GetValue() - 0.8) < 1e-6);
  assert.ok(Math.abs(instance.floatValues[0] - 0.3) < 1e-6);
});

/** A context with the stub backend. */
function stubContext()
{
  const al = new Tr2RenderContextALStub();
  al.CreateDevice({ mode: { width: 256, height: 256 } });
  const context = new Tr2RenderContext();
  context.SetRenderContextAL(al);
  // The pool creates on the main-thread context, as Carbon's does (Tr2GpuResourcePool.cpp:127).
  Tr2RenderContext_GetMainThreadRenderContext().SetRenderContextAL(al);
  return context;
}

function colour(pool, name, format = PixelFormat.PIXEL_FORMAT_R16G16B16A16_FLOAT)
{
  return pool.GetTempTexture__WidthHeight(name, 64, 32, format, Tr2GpuUsage.RENDER_TARGET | Tr2GpuUsage.SHADER_RESOURCE);
}

test("Execute draws the generic effects after fog and after the tonemap, and frees what they borrowed (Tr2PostProcessRenderer.cpp:709-724, 869-886)", () =>
{
  const context = stubContext();
  const pool = new Tr2GpuResourcePool();
  const renderer = new Tr2Renderer();
  const postProcess = new Tr2PostProcessRenderer();
  const graph = new Tr2PostProcess2();
  const calls = [];

  Tr2Renderer.prepareDeviceResources(context);

  const fog = new Tr2PPFogEffect();
  fog.intensity = 1;
  graph.SetFog(fog);
  postProcess.RenderFog = () => calls.push("fog");
  const tonemapping = postProcess.RenderTonemapping.bind(postProcess);
  postProcess.RenderTonemapping = (...args) => { calls.push("tonemap"); return tonemapping(...args); };

  const instance = name =>
  {
    const generic = genericWith(shaderWith([], { blit: true }));
    generic.UpdateEffectParameters();
    const each = new GenericEffectInstance();
    each.effect = generic;
    each.SetParameters = () => calls.push(name);
    each.RestoreParameters = () => {};
    return each;
  };
  graph.genericEffects.effects[Tr2PPGenericEffect.ExecutionSlot.BEFORE_UPSCALING].push(instance("before"));
  graph.genericEffects.effects[Tr2PPGenericEffect.ExecutionSlot.AFTER_TONEMAP].push(instance("after"));

  const destination = colour(pool, "destination", PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM);
  const depth = colour(pool, "depthBuffer", PixelFormat.PIXEL_FORMAT_D32_FLOAT);
  const held = pool.GetHeldCount();

  context.GetEffectStateManager().SetRenderTarget(0, destination.Get());
  postProcess.Execute(destination.Get(), colour(pool, "customBackBuffer"), depth, null, null, { GetPostProcess: () => graph }, null, pool, context, renderer);

  assert.deepEqual(calls, [ "fog", "before", "tonemap", "after" ]);
  assert.equal(pool.GetHeldCount(), held - 1, "no pool handle leaked");
});
