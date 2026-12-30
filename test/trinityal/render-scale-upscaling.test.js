// The upscaling contexts and the render-scale technique (CjsRenderScaleUpscalingTechnique), against Carbon's Tr2UpscalingAL
// (trinityal/src/upscaling/Tr2UpscalingAL.cpp) and the primary context's upscaling (Tr2PrimaryRenderContextDx11.cpp:720-812).
import test from "node:test";
import assert from "node:assert/strict";
import { CjsRenderScaleUpscalingContext, ConvertDisplaySizeToRenderSize, Tr2RenderContextAL } from "../../npm/dist/trinityal/index.js";
import { INVALID_UPSCALING_CONTEXT_ID, UpscalingResult, UpscalingSetting, UpscalingTechnique } from "../../npm/dist/trinityal/consts/index.js";
import { EveSpaceScene } from "../../npm/dist/trinity/index.js";

/** A render context that records resamples, with the primary context's upscaling bodies. */
class RecordingContext extends Tr2RenderContextAL
{
  resamples = [];
  ResampleTexture(source, destination) { this.resamples.push([ source, destination ]); }
}

const params = context => ({ displayWidth: 1280, displayHeight: 720, sourceFormat: 1, depthFormat: 2, allowFramegen: true, renderContext: context });

function withScale(scale, body)
{
  const previous = CjsRenderScaleUpscalingContext.renderScale;
  CjsRenderScaleUpscalingContext.renderScale = scale;
  try { body(); } finally { CjsRenderScaleUpscalingContext.renderScale = previous; }
}

test("render sizes keep the display size's parity, as Carbon's ConvertDisplaySizeToRenderSize", () =>
{
  assert.equal(ConvertDisplaySizeToRenderSize(1280, 0.5), 2560);
  assert.equal(ConvertDisplaySizeToRenderSize(1281, 0.5), 2563);
  assert.equal(ConvertDisplaySizeToRenderSize(1280, 2), 640);
  assert.equal(ConvertDisplaySizeToRenderSize(1281, 2), 641);
});

test("at scale 2 the context renders twice the display size, with Carbon's mip bias and no sharpening", () =>
{
  withScale(2, () =>
  {
    const al = new RecordingContext();
    assert.equal(al.EnableUpscaling(UpscalingTechnique.CJS_RENDER_SCALE, UpscalingSetting.NATIVE, false), UpscalingResult.OK);
    const context = al.CreateUpscalingContext(params(al), INVALID_UPSCALING_CONTEXT_ID);
    assert.deepEqual(context.GetRenderDimensions(), { width: 2560, height: 1440 });
    assert.deepEqual(context.GetDisplayDimensions(), { width: 1280, height: 720 });
    assert.equal(context.GetUpscalingAmount(), 0.5);
    assert.equal(context.GetMipLevelBias(false), 1);
    assert.equal(context.HasSharpening(), false);

    const info = al.GetUpscalingInfo(context.GetID());
    assert.equal(info.technique, UpscalingTechnique.CJS_RENDER_SCALE);
    assert.equal(info.temporal, false);
    assert.equal(info.renderWidth, 2560);
    assert.equal(info.displayHeight, 720);
    assert.equal(info.mipLevelBias, 1);

    const input = {}, output = {};
    assert.equal(context.Dispatch({ input, output, depth: null, velocity: null, opaqueOnly: null, reactive: null }), UpscalingResult.OK);
    assert.deepEqual(al.resamples, [ [ input, output ] ]);
    assert.equal(context.Dispatch({ input: null, output, depth: null, velocity: null, opaqueOnly: null, reactive: null }), UpscalingResult.INCORRECT_INPUT);
  });
});

test("scale 2 keeps a full two by two footprint for odd display dimensions", () =>
{
  withScale(2, () =>
  {
    const al = new RecordingContext();
    al.EnableUpscaling(UpscalingTechnique.CJS_RENDER_SCALE, UpscalingSetting.NATIVE, false);
    const display = params(al);
    display.displayWidth = 1281;
    display.displayHeight = 845;
    const context = al.CreateUpscalingContext(display, INVALID_UPSCALING_CONTEXT_ID);
    assert.deepEqual(context.GetRenderDimensions(), { width: 2562, height: 1690 });
    assert.deepEqual(context.GetDisplayDimensions(), { width: 1281, height: 845 });
    const info = al.GetUpscalingInfo(context.GetID());
    assert.equal(info.renderWidth, 2562);
    assert.equal(info.renderHeight, 1690);
  });
});

test("fractional render scales keep the display parity for odd dimensions", () =>
{
  for (const scale of [ 0.5, 0.75 ])
  {
    withScale(scale, () =>
    {
      const al = new RecordingContext();
      al.EnableUpscaling(UpscalingTechnique.CJS_RENDER_SCALE, UpscalingSetting.NATIVE, false);
      const display = params(al);
      display.displayWidth = 1281;
      display.displayHeight = 845;
      const context = al.CreateUpscalingContext(display, INVALID_UPSCALING_CONTEXT_ID);
      assert.deepEqual(context.GetRenderDimensions(), scale === 0.5 ? { width: 641, height: 423 } : { width: 961, height: 633 });
    });
  }
});

test("at scale 1 no context is made, so the view renders as with no technique", () =>
{
  withScale(1, () =>
  {
    const al = new RecordingContext();
    al.EnableUpscaling(UpscalingTechnique.CJS_RENDER_SCALE, UpscalingSetting.NATIVE, false);
    assert.equal(al.CreateUpscalingContext(params(al), INVALID_UPSCALING_CONTEXT_ID), null);
    const info = al.GetUpscalingInfo(INVALID_UPSCALING_CONTEXT_ID);
    assert.equal(info.technique, UpscalingTechnique.NONE);
    assert.equal(info.upscalingAmount, 1);
  });
});

test("a context is reused for the same params and scale, and made again for another scale", () =>
{
  const al = new RecordingContext();
  al.EnableUpscaling(UpscalingTechnique.CJS_RENDER_SCALE, UpscalingSetting.NATIVE, false);
  withScale(2, () =>
  {
    const first = al.CreateUpscalingContext(params(al), INVALID_UPSCALING_CONTEXT_ID);
    assert.equal(al.CreateUpscalingContext(params(al), first.GetID()), first);
    CjsRenderScaleUpscalingContext.renderScale = 0.5;
    const second = al.CreateUpscalingContext(params(al), first.GetID());
    assert.notEqual(second, first);
    assert.deepEqual(second.GetRenderDimensions(), { width: 640, height: 360 });
    assert.equal(al.GetUpscalingContext(first.GetID()), null);
    CjsRenderScaleUpscalingContext.renderScale = 1;
    assert.equal(al.CreateUpscalingContext(params(al), second.GetID()), null);
    assert.equal(al.GetUpscalingContext(second.GetID()), null);
  });
});

test("a technique the backends lack is refused, and NONE leaves no technique", () =>
{
  const al = new RecordingContext();
  assert.equal(al.EnableUpscaling(UpscalingTechnique.FSR1, UpscalingSetting.QUALITY, false), UpscalingResult.TECHNIQUE_NOT_SUPPORTED);
  assert.equal(al.GetUpscalingSetup().technique, UpscalingTechnique.NONE);
  assert.equal(al.EnableUpscaling(UpscalingTechnique.NONE, UpscalingSetting.NATIVE, false), UpscalingResult.OK);
  assert.equal(al.CreateUpscalingContext(params(al), INVALID_UPSCALING_CONTEXT_ID), null);
});

test("EveSpaceScene.ApplyUpscalingToPerFrameData puts the display size in both per-frame blocks and binds them", t =>
{
  const scene = new EveSpaceScene();
  const apply = t.mock.method(scene, "ApplyPerFrameData", () => {});
  const context = {};
  scene.ApplyUpscalingToPerFrameData(1536, 768, context);
  for (const block of [ scene.GetPerFrameVSData(), scene.GetPerFramePSData() ])
  {
    assert.deepEqual(Array.from(block.Get("TargetResolution")), [ 1536, 768 ]);
    assert.deepEqual(Array.from(block.Get("ViewportSize")), [ 1536, 768 ]);
  }
  assert.equal(apply.mock.callCount(), 1);
  assert.equal(apply.mock.calls[0].arguments[0], context);
});
