import assert from "node:assert/strict";
import { test } from "node:test";

import { Tr2PostProcessRenderer } from "../../npm/dist/trinity/postProcess/Tr2PostProcessRenderer.js";

/** A sampler setup in the reflected shape (Tr2SamplerSetup.sampler). */
function setup(minFilter, magFilter, mipFilter)
{
  return { isDynamic: false, name: null, sampler: { minFilter, magFilter, mipFilter, addressU: 3, addressV: 3, addressW: 3 } };
}

/** A one-technique, one-pass effect description with the shipped bokeh's two static samplers on its pixel stage. */
function bokehEffect()
{
  const coc = setup(1, 1, 1);
  const colour = setup(2, 1, 2);
  const samplers = new Map([ [ 0, coc ], [ 1, colour ] ]);
  const description = { techniques: [ { passes: [ { stageInputs: [ { samplers: new Map() }, { samplers } ] } ] } ] };
  return { effect: { shader: { GetEffect: () => description } }, coc, colour };
}

test("the bokeh colour sampler magnifies linearly; the point CoC sampler is untouched", () =>
{
  const renderer = { _bokehSamplerFixed: new WeakSet() };
  const { effect, coc, colour } = bokehEffect();

  Tr2PostProcessRenderer.prototype._FixBokehColourSampler.call(renderer, effect);

  assert.equal(colour.sampler.magFilter, 2);
  assert.equal(colour.sampler.minFilter, 2);
  assert.equal(colour.sampler.mipFilter, 2);
  assert.equal(coc.sampler.magFilter, 1);
  assert.equal(coc.sampler.minFilter, 1);
});

test("a description is fixed once, and an effect without a shader is left alone", () =>
{
  const renderer = { _bokehSamplerFixed: new WeakSet() };
  const { effect, colour } = bokehEffect();

  Tr2PostProcessRenderer.prototype._FixBokehColourSampler.call(renderer, effect);
  colour.sampler.magFilter = 1;
  Tr2PostProcessRenderer.prototype._FixBokehColourSampler.call(renderer, effect);
  assert.equal(colour.sampler.magFilter, 1);

  Tr2PostProcessRenderer.prototype._FixBokehColourSampler.call(renderer, { shader: null });
});
