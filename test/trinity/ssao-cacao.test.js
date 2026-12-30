import test from "node:test";
import assert from "node:assert/strict";

// A focused subpath's consumer loads /trinity first: it hands TriDevice its classes.
import { Tr2SSAO } from "../../npm/dist/trinity/index.js";
import { Tr2GpuResourcePool, Tr2RenderContext, Tr2RenderContext_GetMainThreadRenderContext, Tr2Renderer } from "../../npm/dist/trinity/core/index.js";
import { Tr2BitmapDimensions, Tr2RenderContextALStub } from "../../npm/dist/trinityal/index.js";
import { PixelFormat, Tr2GpuUsage } from "../../npm/dist/trinityal/consts/index.js";
import { FfxCacao } from "../../npm/dist/trinity/postProcess/FfxCacao.js";
import { FFX_CACAO_BufferSizeInfo } from "../../npm/dist/trinity/postProcess/FFX_CACAO_BufferSizeInfo.js";
import { FFX_CACAO_Constants } from "../../npm/dist/trinity/postProcess/FFX_CACAO_Constants.js";
import { FFX_CACAO_Settings } from "../../npm/dist/trinity/postProcess/FFX_CACAO_Settings.js";

const F = Math.fround;

/** A context with the stub backend, which is the device without webgpu or webgl. */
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

/** A 64 x 48 float depth texture borrowed from a pool. */
function depthTexture(pool)
{
  return pool.GetTempTexture("depth",
    Tr2BitmapDimensions.create__WidthHeightMipCountFormat(64, 48, 1, PixelFormat.PIXEL_FORMAT_R32_FLOAT),
    Tr2GpuUsage.RENDER_TARGET | Tr2GpuUsage.SHADER_RESOURCE);
}

/** Records Tr2Renderer.runComputeShader calls as "technique XxYxZ" for one test. */
function recordDispatches(t)
{
  const dispatches = [];
  const runComputeShader = Tr2Renderer.runComputeShader;

  Tr2Renderer.runComputeShader = (effect, technique, x, y, z) =>
  {
    dispatches.push(`${technique} ${x}x${y}x${z}`);
  };
  t.after(() =>
  {
    Tr2Renderer.runComputeShader = runComputeShader;
  });
  return dispatches;
}

test("FFX_CACAO_UpdateBufferSizeInfo halves for native SSAO and quarters for downsampled (ffx_cacao.cpp:48-104)", () =>
{
  const size = new FFX_CACAO_BufferSizeInfo();

  FfxCacao.FFX_CACAO_UpdateBufferSizeInfo(1921, 1081, false, size);
  assert.deepEqual(
    [ size.inputOutputBufferWidth, size.ssaoBufferWidth, size.deinterleavedDepthBufferWidth, size.importanceMapWidth, size.downsampledSsaoBufferWidth ],
    [ 1921, 961, 961, 481, 1 ]);
  assert.deepEqual([ size.ssaoBufferHeight, size.importanceMapHeight ], [ 541, 271 ]);

  FfxCacao.FFX_CACAO_UpdateBufferSizeInfo(1921, 1081, true, size);
  assert.deepEqual(
    [ size.ssaoBufferWidth, size.deinterleavedDepthBufferWidth, size.importanceMapWidth, size.downsampledSsaoBufferWidth ],
    [ 481, 481, 241, 961 ]);
});

test("FFX_CACAO_UpdateConstants fills the 384-byte block at the struct's offsets (ffx_cacao.cpp:106-230)", () =>
{
  const settings = new FFX_CACAO_Settings().Copy(FfxCacao.FFX_CACAO_PRESETS[0].settings);
  settings.radius = 6;
  const size = new FFX_CACAO_BufferSizeInfo();
  FfxCacao.FFX_CACAO_UpdateBufferSizeInfo(64, 48, false, size);
  const proj = new Float32Array(16);
  proj[0] = 2;
  proj[5] = 4;
  proj[10] = 0.001;
  proj[14] = 0.1;
  const normalsToView = new Float32Array([ 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16 ]);
  const consts = new FFX_CACAO_Constants();

  FfxCacao.FFX_CACAO_UpdateConstants(consts, settings, size, proj, normalsToView);

  const block = new DataView(consts.bytes.buffer);
  const float = (offset) => block.getFloat32(offset, true);

  assert.equal(consts.bytes.byteLength, 384);
  // depthLinearizeMul = -proj[3][2]; add = proj[2][2], negated when the product is negative.
  assert.deepEqual([ float(0), float(4) ], [ F(-0.1), F(-0.001) ]);
  // CameraTanHalfFOV, NDCToViewMul and Add, and with a depth buffer the size of the output, the UV mapping alike.
  assert.deepEqual([ float(8), float(12) ], [ 0.5, 0.25 ]);
  assert.deepEqual([ float(16), float(20), float(24), float(28) ], [ 1, -0.5, -0.5, 0.25 ]);
  assert.deepEqual([ float(32), float(36), float(40), float(44) ], [ 1, -0.5, -0.5, 0.25 ]);
  // EffectRadius, EffectShadowStrength (multiplier * 4.3), EffectShadowPow, EffectShadowClamp.
  assert.deepEqual([ float(48), float(52), float(56), float(60) ], [ 6, F(4.3), 1.5, F(0.98) ]);
  // EffectSamplingRadiusNearLimitRec: 1 / (radius * 1.2 / tanHalfFOVY).
  assert.equal(float(76), F(1 / F(F(F(6) * F(1.2)) / 0.25)));
  // LoadCounterAvgDiv over the 16 x 12 importance map.
  assert.equal(float(88), F(9 / F(16 * 12 * 255)));
  // SSAOBufferDimensions and its inverse, then the matrix in the last 64 bytes.
  assert.deepEqual([ float(208), float(212), float(216), float(220) ], [ 32, 24, F(1 / 32), F(1 / 24) ]);
  assert.deepEqual(Array.from({ length: 16 }, (_, index) => float(320 + index * 4)), Array.from(normalsToView));

  settings.generateNormals = true;
  FfxCacao.FFX_CACAO_UpdateConstants(consts, settings, size, proj, normalsToView);
  assert.deepEqual([ float(320), float(324), float(340), float(380) ], [ 1, 0, 1, 1 ]);
});

test("FFX_CACAO_UpdatePerPassConstants writes the pass index as an int and rotates each sub-pass pattern (ffx_cacao.cpp:232-263)", () =>
{
  const settings = new FFX_CACAO_Settings();
  const size = new FFX_CACAO_BufferSizeInfo();
  FfxCacao.FFX_CACAO_UpdateBufferSizeInfo(64, 48, false, size);
  const consts = new FFX_CACAO_Constants();

  FfxCacao.FFX_CACAO_UpdatePerPassConstants(consts, settings, size, 3);

  const block = new DataView(consts.bytes.buffer);
  assert.equal(block.getInt32(100, true), 3);
  // PerPassFullResUVOffset: (pass % 2, pass / 2) over the SSAO buffer.
  assert.deepEqual([ block.getFloat32(248, true), block.getFloat32(252, true) ], [ F(1 / 32), F(1 / 24) ]);

  // Sub-pass 0 of pass 3: angle 3 * pi / 2, scale 1 + (3 - 1.5 + (0 - 2) / 5) * 0.07.
  const scale = 1 + (1.5 - 0.4) * 0.07;
  const pattern = Array.from({ length: 4 }, (_, index) => block.getFloat32(112 + index * 4, true));
  const expected = [ scale * Math.cos(1.5 * Math.PI), -scale * Math.sin(1.5 * Math.PI), -scale * Math.sin(1.5 * Math.PI), -scale * Math.cos(1.5 * Math.PI) ];
  pattern.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < 1e-6, `${index}: ${value} against ${expected[index]}`));
});

test("FFX_CACAO_UpdatePerPassConstants orders the sub-pass patterns 0, 1, 4, 3, 2 (ffx_cacao.cpp:247-248)", () =>
{
  const settings = new FFX_CACAO_Settings();
  const size = new FFX_CACAO_BufferSizeInfo();
  FfxCacao.FFX_CACAO_UpdateBufferSizeInfo(64, 48, false, size);
  const consts = new FFX_CACAO_Constants();

  FfxCacao.FFX_CACAO_UpdatePerPassConstants(consts, settings, size, 1);

  // ffx_cacao.cpp:251-261 in floats, for pass a and pattern b.
  const pattern = (a, b) =>
  {
    const angle0 = F(F(F(F(a) + F(F(b) / 5)) * F(Math.PI)) * 0.5);
    const ca = F(Math.cos(angle0));
    const sa = F(Math.sin(angle0));
    const scale = F(1 + F(F(F(a) - 1.5 + F(F(F(b) - 2) / 5)) * F(0.07)));
    return [ F(scale * ca), F(scale * -sa), F(-scale * sa), F(-scale * ca) ];
  };
  const order = [ 0, 1, 4, 3, 2 ];
  for (let subPass = 0; subPass < 5; subPass++)
  {
    assert.deepEqual(Array.from(consts.PatternRotScaleMatrices[subPass]), pattern(1, order[subPass]), `sub-pass ${subPass}`);
  }
  assert.notDeepEqual(pattern(1, 4), pattern(1, 2));
});

test("with CORTAO off, Filter runs CACAO's kernels in Carbon's order at the highest quality (Tr2SSAO.cpp:310-495)", (t) =>
{
  const context = stubContext();
  const pool = new Tr2GpuResourcePool();
  Tr2Renderer.prepareDeviceResources(context);
  const dispatches = recordDispatches(t);
  const depth = depthTexture(pool);
  const ssao = new Tr2SSAO();
  ssao.cortaoEnabled = false;

  const result = ssao.Filter(depth.Get(), null, pool, context, false);

  assert.equal(result.IsValid(), true);
  assert.equal(result.GetName(), "ssao_output");
  // No normal buffer: CACAO makes normals from depth. 64 x 48 deinterleaves to four 32 x 24 passes, an importance map
  // of 16 x 12, and the default two blur passes.
  assert.deepEqual(dispatches, [
    "ClearLoadCounter 1x1x1",
    "PrepareNativeDepths 4x3x1",
    "PrepareNativeNormals 4x3x1",
    "GenerateQ3Base 4x3x1", "GenerateQ3Base 4x3x1", "GenerateQ3Base 4x3x1", "GenerateQ3Base 4x3x1",
    "PostprocessImportanceMap 2x2x1",
    "GenerateQ3 4x3x1", "GenerateQ3 4x3x1", "GenerateQ3 4x3x1", "GenerateQ3 4x3x1",
    "EdgeSensitiveBlur2 1x1x1", "EdgeSensitiveBlur2 1x1x1", "EdgeSensitiveBlur2 1x1x1", "EdgeSensitiveBlur2 1x1x1",
    "Apply 8x6x1"
  ]);
  // Each pass's constants carry their index; the last buffer holds the shared ones.
  assert.deepEqual(ssao._cacaoConstsPP.map((consts) => consts.PassIndex), [ 0, 1, 2, 3, 0 ]);
  assert.equal(ssao._constBuffers.every((buffer) => buffer.IsValid()), true);
  pool.Free(result);
});

test("lowest downsampled CACAO runs the half-depth prepare, the sparse kernel, two of four blurs and the half upscale", (t) =>
{
  const context = stubContext();
  const pool = new Tr2GpuResourcePool();
  Tr2Renderer.prepareDeviceResources(context);
  const dispatches = recordDispatches(t);
  const depth = depthTexture(pool);
  const ssao = new Tr2SSAO();
  ssao.cortaoEnabled = false;
  ssao.SetQuality(Tr2SSAO.SSAOQuality.LOWEST, true);

  const result = ssao.PerformPass(depth.Get(), null, false, pool, context);

  assert.equal(result.IsValid(), true);
  // Quarter resolution: 16 x 12 passes. The sparse kernel covers five columns per group, over five layers. The lowest
  // preset blurs six times, skipping passes 1 and 2.
  assert.deepEqual(dispatches, [
    "PrepareDownsampledDepthsHalf 2x2x1",
    "PrepareDownsampledNormals 2x2x1",
    "GenerateQ0 1x1x5", "GenerateQ0 1x1x5", "GenerateQ0 1x1x5", "GenerateQ0 1x1x5",
    "EdgeSensitiveBlur6 1x1x1", "EdgeSensitiveBlur6 1x1x1",
    "UpscaleBilateral5x5Half 4x3x1"
  ]);
  pool.Free(result);
});

// The pool returns an empty handle on creation failure (Tr2GpuResourcePool.cpp:127-137).
// It never acquired a lock. Only the valid locals have a claim to release.
for (const failed of [ "cortao_packed", "cortao_output", "cortao_blur", null ])
{
  test(`CORTAO preserves ownership on ${failed ? failed + " failure" : "success"}`, (t) =>
  {
    const context = stubContext();
    const pool = new Tr2GpuResourcePool();
    Tr2Renderer.prepareDeviceResources(context);
    const dispatches = recordDispatches(t);
    const depth = depthTexture(pool);
    const ssao = new Tr2SSAO();

    const create = pool._CreateTexture;
    const attempts = [];
    t.mock.method(pool, "_CreateTexture", function(name, ...args)
    {
      attempts.push(name);
      return name === failed ? null : create.call(this, name, ...args);
    });

    const result = ssao.Filter(depth.Get(), null, pool, context, false);
    const names = [ "cortao_packed", "cortao_output", "cortao_blur" ];
    assert.deepEqual(attempts, names);
    assert.equal(result.IsValid(), failed !== "cortao_output");
    assert.deepEqual(dispatches.map((entry) => entry.split(" ")[0]),
      [ "Pack", "MainPass", "Blur", "Blur" ]);
    if (result.IsValid())
    {
      assert.equal(result.GetName(), "cortao_output");
      pool.Free(result);
      assert.throws(() => pool.Free(result), /freed twice/);
    }
    else
    {
      assert.equal(result.Get().GetWidth(), 0);
      assert.equal(pool.Free(result), false);
    }
    assert.equal(depth.IsValid(), true);
    pool.Free(depth);
    assert.equal(pool._tempTextures.every((record) => record.lockCount === 0), true);
    ssao.Destruct();
  });
}
