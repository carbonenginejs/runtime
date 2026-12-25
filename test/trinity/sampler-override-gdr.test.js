import assert from "node:assert/strict";
import test from "node:test";
import { Tr2Effect } from "../../npm/dist/trinity/index.js";
import { FindSamplerByName, Tr2EffectStageInput, Tr2SamplerSetup } from "../../npm/dist/resource/shader/index.js";

/** A sampler setup. */
function sampler(name, isDynamic)
{
  const setup = new Tr2SamplerSetup();
  setup.name = name;
  setup.isDynamic = isDynamic;
  return setup;
}

/** An effect whose one pass has a pixel stage with these samplers, by register. */
function effectWith(samplers)
{
  const vertex = Tr2EffectStageInput.createEmpty(0), pixel = Tr2EffectStageInput.createEmpty(1);
  pixel.exists = true;
  for (const [ register, setup ] of samplers) pixel.samplers.set(register, setup);
  const effect = new Tr2Effect();
  effect.shader = { GetEffect: () => ({ techniques: [ { passes: [ { stageInputs: [ vertex, pixel ] } ] } ] }) };
  return effect;
}

test("FindSamplerByName finds the lowest-register dynamic sampler of that name (Tr2EffectDescription.cpp:815-819)", () =>
{
  const samplers = new Map([ [ 3, sampler("Mask", true) ], [ 1, sampler("Mask", true) ], [ 0, sampler("Static", false) ] ]);
  assert.equal(FindSamplerByName(samplers, "Mask")[0], 1);
  assert.equal(FindSamplerByName(samplers, "Static"), null, "a non-dynamic sampler cannot be overridden");
  assert.equal(FindSamplerByName(samplers, "None"), null);
});

test("an override that reaches a sampler clears GDR compatibility in the rebuild AddSamplerOverride runs, before any draw (Tr2Effect.cpp:614-655, :794)", () =>
{
  const effect = effectWith([ [ 0, sampler("PatternMask1MapSampler", true) ] ]);
  effect.AddSamplerOverride("PatternMask1MapSampler");
  assert.equal(effect.parametersForPasses[0].passes[0].compatibleWithGdr, false);
  assert.equal(effect.CompatibleWithGdr(), false, "the first collection sees the effect as not GDR-compatible");
});

test("an override that reaches no dynamic sampler leaves GDR compatibility as it was", () =>
{
  const effect = effectWith([ [ 0, sampler("PatternMask1MapSampler", false) ] ]);
  effect.AddSamplerOverride("PatternMask1MapSampler");
  effect.AddSamplerOverride("Elsewhere");
  assert.equal(effect.parametersForPasses[0].passes[0].compatibleWithGdr, true);
});
