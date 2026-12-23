import { composeStubResMan } from "../support/stubResMan.js";

composeStubResMan();

import test from "node:test";
import assert from "node:assert/strict";

import { EveSpaceScene, EveSpaceSceneRenderDriver, Tr2SSSSS } from "../../npm/dist/trinity/index.js";
import { Tr2GpuResourcePool, Tr2GpuStructuredBuffer, Tr2RenderContext, Tr2RenderContext_GetMainThreadRenderContext, Tr2Renderer } from "../../npm/dist/trinity/core/index.js";
import { Tr2RenderContextALStub } from "../../npm/dist/trinityal/index.js";
import { PixelFormat, Tr2GpuUsage } from "../../npm/dist/trinityal/consts/index.js";
import { withMethods } from "../support/withMethods.js";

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

/** An accumulator whose batches draw with a shader that has, or lacks, an SSSSS technique with one pass. */
function accumulator(withTechnique)
{
  const shader = {
    GetTechniqueIndex: name => (withTechnique && name === "SSSSS" ? 2 : -1),
    GetPassCount: () => 1
  };
  return { GetGdprBatches: () => [], GetBatches: () => [ { shader } ] };
}

/** Gives the SSSSS a front scatter buffer whose mapping is a plain 25-entry array, and returns that array. */
function mappedKernel(t, sssss, context)
{
  const buffer = new Tr2GpuStructuredBuffer();
  const data = new Uint8Array(25 * 16).fill(0xff);
  withMethods(t, buffer, { GetGpuBuffer: () => ({ MapForWriting: () => ({ result: 0, data }), UnmapForWriting() {} }) });
  sssss._subSurfaceFrontScatterColorBuffer = buffer;
  sssss.UpdateSubSurfaceFrontScatterData(context);
  return new Float32Array(data.buffer);
}

test("EveSpaceScene makes its Tr2SSSSS with Carbon's defaults (EveSpaceScene.cpp:292; Tr2SSSSS.cpp:58-64)", () =>
{
  const sssss = new EveSpaceScene().subSurfaceScattering;
  assert.ok(sssss instanceof Tr2SSSSS);
  assert.equal(sssss.enabled, true);
  assert.equal(sssss.hasSSSSSInScene, true);
  assert.ok(Math.abs(sssss.subSurfaceScatteringWidth - 0.1277) < 1e-6);
  assert.deepEqual(Array.from(sssss.subSurfaceFrontScatterColor), [ 1, 1, 1, 1 ]);
});

test("the front scatter kernel puts offset 0 first, normalizes each channel and zeroes the 8 slots past it (Tr2SSSSS.cpp:187-267, CE-238)", t =>
{
  const sssss = new Tr2SSSSS();
  const kernel = mappedKernel(t, sssss, stubContext());

  assert.equal(kernel[3], 0, "the centre tap first");
  const offsets = Array.from({ length: 17 }, (_, i) => kernel[i * 4 + 3]);
  assert.ok(Math.abs(offsets[1] + 2) < 1e-6 && Math.abs(offsets[16] - 2) < 1e-6, "offsets span -2 to 2 (RANGE 2 for 17 samples)");
  for (let channel = 0; channel < 3; channel++)
  {
    let sum = 0;
    for (let i = 0; i < 17; i++) sum += kernel[i * 4 + channel];
    assert.ok(Math.abs(sum - 1) < 1e-5, `channel ${channel} sums to one at full strength`);
  }
  assert.ok(kernel[0] < kernel[1] && kernel[1] < kernel[2], "the narrower falloffs (green 0.37, blue 0.3) keep more weight in the centre tap");
  assert.ok(kernel[4] > kernel[6], "red's wide falloff keeps the most in the outermost tap");
  assert.ok(Math.abs(offsets[2] + 1.53125) < 1e-6, "offsets are RANGE * sign * o^2 / RANGE^2");
  assert.deepEqual(Array.from(kernel.subarray(17 * 4)), new Array(32).fill(0), "the slots past the kernel");

  // At zero strength the centre tap is one and the others zero.
  sssss.subSurfaceFrontScatterColor.set([ 0, 0, 0, 1 ]);
  const off = mappedKernel(t, sssss, stubContext());
  assert.deepEqual(Array.from(off.subarray(0, 3)), [ 1, 1, 1 ]);
  for (let i = 1; i < 17; i++) assert.deepEqual(Array.from(off.subarray(i * 4, i * 4 + 3)), [ 0, 0, 0 ]);
});

test("without an SSSSS technique in the opaque batches the pass does nothing (Tr2SSSSS.cpp:70-81)", t =>
{
  const context = stubContext();
  const pool = new Tr2GpuResourcePool();
  const sssss = new Tr2SSSSS();
  t.mock.method(Tr2Renderer, "drawScreenQuad", () => assert.fail("no draw"));
  const held = pool.GetHeldCount();

  sssss.SetupScreenSpaceSubSurfaceScattering(context, accumulator(false), null, null, null, pool);
  assert.equal(sssss.hasSSSSSInScene, false);
  assert.equal(pool.GetHeldCount(), held);

  sssss.enabled = false;
  sssss.SetupScreenSpaceSubSurfaceScattering(context, accumulator(true), null, null, null, pool);
  assert.equal(sssss.hasSSSSSInScene, false, "disabled: not even checked");
});

test("with an SSSSS technique: the specular, blur in x into the scene colour, blur in y into the opaque copy, then the recombine (Tr2SSSSS.cpp:83-184)", t =>
{
  const context = stubContext();
  const pool = new Tr2GpuResourcePool();
  const sssss = new Tr2SSSSS();
  const usage = Tr2GpuUsage.RENDER_TARGET | Tr2GpuUsage.SHADER_RESOURCE;
  const color = pool.GetTempTexture__WidthHeight("colour", 64, 32, PixelFormat.PIXEL_FORMAT_R16G16B16A16_FLOAT, usage);
  const opaque = pool.GetTempTexture__WidthHeight("opaque", 64, 32, PixelFormat.PIXEL_FORMAT_R16G16B16A16_FLOAT, usage);
  const depth = pool.GetTempTexture__WidthHeight("depth", 64, 32, PixelFormat.PIXEL_FORMAT_D32_FLOAT, usage);
  const esm = context.GetEffectStateManager();
  esm.SetRenderTarget(0, color.Get());

  const calls = [];
  const batches = accumulator(true);
  t.mock.method(context, "RenderBatches", (accumulator, technique) =>
  {
    calls.push([ "specular", technique, accumulator === batches, context.GetRenderTarget(0).GetFormat() ]);
    return true;
  });
  t.mock.method(Tr2Renderer, "drawScreenQuad", (_context, effect) =>
  {
    const target = context.GetRenderTarget(0);
    if (effect === sssss._screenSpaceSubSurfaceScatteringEffect)
    {
      const direction = Array.from(effect.parameters.find(p => p.name === "SSSDirection").value).slice(0, 2);
      const blit = effect.GetResourceByName("BlitCurrent").GetTextureProvider().GetTexture();
      calls.push([ "blur", direction, target.Equals(color.Get()) ? "colour" : target.Equals(opaque.Get()) ? "opaque" : "other",
        blit.Equals(opaque.Get()) ? "opaque" : blit.Equals(color.Get()) ? "colour" : "other" ]);
    }
    else
    {
      calls.push([ "recombine", target.Equals(color.Get()) ? "colour" : "other" ]);
    }
  });
  const held = pool.GetHeldCount();

  sssss.SetupScreenSpaceSubSurfaceScattering(context, batches, color.Get(), opaque.Get(), depth.Get(), pool);

  assert.equal(sssss.hasSSSSSInScene, true);
  assert.deepEqual(calls, [
    [ "specular", "SSSSS", true, PixelFormat.PIXEL_FORMAT_R16G16B16A16_FLOAT ],
    [ "blur", [ 1, 0 ], "colour", "opaque" ],
    [ "blur", [ 0, 1 ], "opaque", "colour" ],
    [ "recombine", "colour" ]
  ]);
  assert.equal(sssss._screenSpaceSubSurfaceScatteringEffect.effectFilePath, "res:/Graphics/Effect/Managed/Space/SpaceObject/V5/PBR/Global/SSSSSBlur.fx");
  assert.equal(sssss._specularRecombineEffect.effectFilePath, "res:/Graphics/Effect/Managed/Space/SpaceObject/V5/PBR/Global/SSSSSRecombine.fx");
  for (const name of [ "BlitCurrent", "DepthMap", "SeprableSpecularMap" ])
  {
    assert.equal(sssss._screenSpaceSubSurfaceScatteringEffect.GetResourceByName(name).GetTextureProvider().GetTexture().IsValid(), false, `blur ${name} reset`);
  }
  assert.equal(context.GetRenderTarget(0).Equals(color.Get()), true, "the scene colour is bound again");
  assert.equal(pool.GetHeldCount(), held, "the specular target went back to the pool");
});

test("the driver keeps an opaque copy for SSSSS batches when nothing else needs one (EveSpaceSceneRenderDriver.cpp:702-723)", () =>
{
  const driver = new EveSpaceSceneRenderDriver();
  driver.antiAliasingQuality = EveSpaceSceneRenderDriver.AntiAliasingQuality.Disabled;
  const requested = [];
  driver._TempTexture = name => { requested.push(name); return { name }; };

  assert.equal(driver._GetOpaqueColorMapIfNeeded({ width: 4, height: 4 }, accumulator(false)), null);
  assert.equal(driver._GetOpaqueColorMapIfNeeded({ width: 4, height: 4 }, null), null, "nothing gathered");
  assert.deepEqual(driver._GetOpaqueColorMapIfNeeded({ width: 4, height: 4 }, accumulator(true)), { name: "opaqueBackBuffer" });
  assert.deepEqual(requested, [ "opaqueBackBuffer" ]);
});
