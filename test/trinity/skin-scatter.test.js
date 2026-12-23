// CjsSkinScatter, the main view's second skin scattering option, modelled on Tr2SSSSS (Tr2SSSSS.cpp:66-185): the same
// specular, targets and recombine, our filter in place of its blur, and the recombine alone with the filter off.
import { composeStubResMan } from "../support/stubResMan.js";

composeStubResMan();

import test from "node:test";
import assert from "node:assert/strict";

import { CjsSkinScatter } from "../../npm/dist/trinity/index.js";
import { Tr2GpuResourcePool, Tr2RenderContext, Tr2RenderContext_GetMainThreadRenderContext, Tr2Renderer } from "../../npm/dist/trinity/core/index.js";
import { Tr2RenderContextALStub } from "../../npm/dist/trinityal/index.js";
import { PixelFormat, Tr2GpuUsage } from "../../npm/dist/trinityal/consts/index.js";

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

/** A pool, the scene colour bound, an opaque copy and a depth, and the draws recorded by target and source. */
function frame(t, scatter)
{
  const context = stubContext();
  const pool = new Tr2GpuResourcePool();
  const usage = Tr2GpuUsage.RENDER_TARGET | Tr2GpuUsage.SHADER_RESOURCE;
  const color = pool.GetTempTexture__WidthHeight("colour", 64, 32, PixelFormat.PIXEL_FORMAT_R16G16B16A16_FLOAT, usage);
  const opaque = pool.GetTempTexture__WidthHeight("opaque", 64, 32, PixelFormat.PIXEL_FORMAT_R16G16B16A16_FLOAT, usage);
  const depth = pool.GetTempTexture__WidthHeight("depth", 64, 32, PixelFormat.PIXEL_FORMAT_D32_FLOAT, usage);
  context.GetEffectStateManager().SetRenderTarget(0, color.Get());

  const calls = [];
  const name = texture => texture.Equals(color.Get()) ? "colour" : texture.Equals(opaque.Get()) ? "opaque" : "other";
  t.mock.method(context, "RenderBatches", (_accumulator, technique) =>
  {
    calls.push([ "specular", technique, context.GetRenderTarget(0).GetFormat() ]);
    return true;
  });
  t.mock.method(Tr2Renderer, "drawScreenQuad", (_context, effect) =>
  {
    const target = name(context.GetRenderTarget(0));
    if (effect === scatter._blurEffect)
    {
      const value = parameter => effect.parameters.find(p => p.name === parameter).value;
      const blit = effect.GetResourceByName("BlitCurrent").GetTextureProvider().GetTexture();
      calls.push([ "blur", Array.from(value("ScatterDirection")).slice(0, 2), target, name(blit), value("ScatterWidth"), Array.from(value("ScatterStrength")) ]);
    }
    else
    {
      calls.push([ "recombine", target ]);
    }
  });
  return { context, pool, color, opaque, depth, calls };
}

test("without an SSSSS technique in the batches the pass does nothing", t =>
{
  const scatter = new CjsSkinScatter();
  const { context, pool } = frame(t, scatter);
  t.mock.method(Tr2Renderer, "drawScreenQuad", () => assert.fail("no draw"));
  const held = pool.GetHeldCount();

  scatter.SetupScreenSpaceSubSurfaceScattering(context, accumulator(false), null, null, null, pool);
  assert.equal(scatter.hasSSSSSInScene, false);
  assert.equal(pool.GetHeldCount(), held);
});

test("with the filter: the specular, our blur in x into the scene colour and in y into the opaque copy, then Tr2SSSSS's recombine", t =>
{
  const scatter = new CjsSkinScatter();
  scatter.width = 0.004;
  scatter.subSurfaceFrontScatterColor.set([ 1, 0.5, 0.25, 1 ]);
  const { context, pool, color, opaque, depth, calls } = frame(t, scatter);
  const held = pool.GetHeldCount();

  scatter.SetupScreenSpaceSubSurfaceScattering(context, accumulator(true), color.Get(), opaque.Get(), depth.Get(), pool);

  assert.equal(scatter.hasSSSSSInScene, true);
  const strength = [ 1, 0.5, 0.25, 1 ];
  assert.deepEqual(calls, [
    [ "specular", "SSSSS", PixelFormat.PIXEL_FORMAT_R16G16B16A16_FLOAT ],
    [ "blur", [ 1, 0 ], "colour", "opaque", Math.fround(0.004), strength ],
    [ "blur", [ 0, 1 ], "opaque", "colour", Math.fround(0.004), strength ],
    [ "recombine", "colour" ]
  ]);
  assert.equal(scatter._blurEffect.effectFilePath, "res:/graphics/effect/cjs/postprocess/skinscatter.fx");
  assert.equal(scatter._recombineEffect.effectFilePath, "res:/Graphics/Effect/Managed/Space/SpaceObject/V5/PBR/Global/SSSSSRecombine.fx");
  for (const parameter of [ "BlitCurrent", "DepthMap", "SeprableSpecularMap" ])
  {
    assert.equal(scatter._blurEffect.GetResourceByName(parameter).GetTextureProvider().GetTexture().IsValid(), false, `blur ${parameter} reset`);
  }
  assert.equal(context.GetRenderTarget(0).Equals(color.Get()), true, "the scene colour is bound again");
  assert.equal(pool.GetHeldCount(), held, "the specular target went back to the pool");
});

test("without the filter (the main view's none) the specular is drawn and recombined, and nothing is blurred", t =>
{
  const scatter = new CjsSkinScatter();
  scatter.filter = false;
  const { context, pool, color, opaque, depth, calls } = frame(t, scatter);
  const held = pool.GetHeldCount();

  scatter.SetupScreenSpaceSubSurfaceScattering(context, accumulator(true), color.Get(), opaque.Get(), depth.Get(), pool);

  assert.deepEqual(calls, [
    [ "specular", "SSSSS", PixelFormat.PIXEL_FORMAT_R16G16B16A16_FLOAT ],
    [ "recombine", "colour" ]
  ]);
  assert.equal(scatter._blurEffect, null, "the blur is never made");
  assert.equal(pool.GetHeldCount(), held);
});
