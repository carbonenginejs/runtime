import test from "node:test";
import assert from "node:assert/strict";

// A focused subpath's consumer loads /trinity first: it hands TriDevice its classes.
import "../../npm/dist/trinity/index.js";
import { Tr2Denoiser, Tr2GpuResourcePool, Tr2RenderContext, Tr2RenderContext_GetMainThreadRenderContext, Tr2Renderer } from "../../npm/dist/trinity/core/index.js";
import { Tr2RenderContextALStub, Tr2TextureAL } from "../../npm/dist/trinityal/index.js";
import { blue } from "../../npm/dist/blue/index.js";
import { Tr2Effect } from "../../npm/dist/trinity/shader/index.js";
import { float32ToBits } from "../../node_modules/@carbonenginejs/resources/src/format/bytes.js";
import { PixelFormat, TextureType, Tr2GpuUsage } from "../../npm/dist/trinityal/consts/index.js";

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

/** A real R8 texture of the given size, borrowed from a pool. */
function surface(pool, name, size = 64)
{
  return pool.GetTempTexture__WidthHeight(name, size, size, PixelFormat.PIXEL_FORMAT_R8_UNORM,
    Tr2GpuUsage.RENDER_TARGET | Tr2GpuUsage.SHADER_RESOURCE);
}


/** No normals: an uncreated texture, as Carbon's callers pass `{}` (Tr2ShadowMap.cpp:298). */
const NO_NORMALS = new Tr2TextureAL();

test("the denoiser carries Carbon's authored defaults", () =>
{
  // Tr2Denoiser.cpp:10-17. These are what a scene inherits when nothing sets
  // them, so a wrong one is a silently different image rather than an error.
  const denoiser = new Tr2Denoiser();

  assert.equal(denoiser.radius, 5);
  assert.equal(denoiser.stepSize, 1);
  assert.equal(denoiser.depthWeight, 100);
  assert.equal(denoiser.normalWeight, 1.5);
  assert.equal(denoiser.planeWeight, 0);
  assert.equal(denoiser.bypass, false);
});

test("an invalid source or depth returns nothing rather than borrowing four targets", () =>
{
  // Carbon's first two lines (cpp:61-64). The cost of getting this wrong is not
  // a crash, it is four pool allocations per frame producing nothing.
  const context = stubContext();
  const pool = new Tr2GpuResourcePool();
  const renderer = new Tr2Renderer();
  const denoiser = new Tr2Denoiser();

  Tr2Renderer.prepareDeviceResources(context);

  const source = surface(pool, "source");
  const depth = surface(pool, "depth").Get();

  assert.equal(denoiser.Apply({ IsValid: () => false, Get: () => null }, depth, NO_NORMALS, [], 1, pool, context, renderer), null);
  assert.equal(denoiser.Apply(source, { IsValid: () => false }, NO_NORMALS, [], 1, pool, context, renderer), null);
});

test("Apply runs four passes and returns a borrowed result", () =>
{
  const context = stubContext();
  const pool = new Tr2GpuResourcePool();
  const renderer = new Tr2Renderer();
  const denoiser = new Tr2Denoiser();

  Tr2Renderer.prepareDeviceResources(context);

  const source = surface(pool, "source");
  const depth = surface(pool, "depth").Get();
  const projection = new Array(16).fill(0);

  const result = denoiser.Apply(source, depth, NO_NORMALS, projection, 1, pool, context, renderer);

  assert.notEqual(result, null);
  assert.equal(result.IsValid(), true);
  assert.equal(result.GetName(), "Tr2Denoiser Result");
});

test("the pass bracket is balanced however Apply leaves", () =>
{
  // Carbon pops through ON_BLOCK_EXIT, which runs on the failure path too. A
  // leaked push would leave the next pass drawing into the denoiser's target.
  const context = stubContext();
  const pool = new Tr2GpuResourcePool();
  const renderer = new Tr2Renderer();
  const denoiser = new Tr2Denoiser();

  Tr2Renderer.prepareDeviceResources(context);

  const before = [ context.GetStackSizeRT(), context.GetStackSizeDS() ];
  const source = surface(pool, "source");

  denoiser.Apply(source, surface(pool, "depth").Get(), NO_NORMALS, new Array(16).fill(0), 1, pool, context, renderer);

  assert.deepEqual([ context.GetStackSizeRT(), context.GetStackSizeDS() ], before);

  // And on the refusal path, which returns before pushing anything.
  denoiser.Apply({ IsValid: () => false, Get: () => null }, { IsValid: () => false }, NO_NORMALS, [], 1, pool, context, renderer);

  assert.deepEqual([ context.GetStackSizeRT(), context.GetStackSizeDS() ], before);
});

test("Radius goes through the uint32 overload: its bits, not a float", () =>
{
  // Tr2Effect.cpp:2103-2120 stores a uint32 by reinterpreting its bits, and
  // Denoise1D loops from -Radius to +Radius on those bits read as an int. As
  // the float 5.0 it read 1084227584, and the loop hung the GPU.
  const context = stubContext();
  const pool = new Tr2GpuResourcePool();
  const renderer = new Tr2Renderer();
  const denoiser = new Tr2Denoiser();
  const radii = [];
  const original = Tr2Effect.prototype.SetParameter__UInt32;

  Tr2Renderer.prepareDeviceResources(context);
  Tr2Effect.prototype.SetParameter__UInt32 = function (name, value)
  {
    if (name === "Radius") radii.push(value);
    return original.call(this, name, value);
  };

  try
  {
    denoiser.Apply(surface(pool, "source"), surface(pool, "depth").Get(), NO_NORMALS, new Array(16).fill(0), 1, pool, context, renderer);
  }
  finally
  {
    Tr2Effect.prototype.SetParameter__UInt32 = original;
  }

  assert.ok(radii.length > 0, "the blur passes were given a radius");
  assert.deepEqual(radii, radii.map(() => 5), "Carbon's default m_radius, through the uint32 overload");

  const effect = new Tr2Effect();
  effect.SetParameter__UInt32("Radius", 5);
  assert.equal(float32ToBits(effect.FindParameterByName("Radius").value), 5, "stored as the integer's bits");
});

test("SetRadius and OnModified both re-arm the parameter send", () =>
{
  // m_parametersDirty is the one thing this class caches, and Carbon clears it
  // at the end of Apply (cpp:160). Both entry points set it again.
  const denoiser = new Tr2Denoiser();

  denoiser.SetRadius(9);

  assert.equal(denoiser.radius, 9);
  assert.equal(denoiser._OnNotifyMember(), true);
});

test("repeated denoising returns all local handles to the pool", () =>
{
  const context = stubContext();
  const pool = new Tr2GpuResourcePool();
  const renderer = { DrawScreenQuad() {} };
  const denoiser = new Tr2Denoiser();
  const depth = surface(pool, "depth");
  const baseline = pool.GetHeldCount();
  try
  {
    for (let frame = 0; frame < 100; frame++)
    {
      const source = surface(pool, "source");
      const result = denoiser.Apply(source, depth.Get(), NO_NORMALS, new Array(16).fill(0), 1, pool, context, renderer);
      assert.equal(source.IsValid(), false, "Apply consumes the input handle");
      assert.equal(pool.GetHeldCount(), baseline + 1, "only the result escapes Apply");
      pool.Free(result);
      assert.equal(pool.GetHeldCount(), baseline);
    }
    assert.equal(pool.DebugGetAllTempTextures().length, 6, "subsequent frames reuse the same surfaces");
  }
  finally
  {
    pool.Free(depth);
    blue.desMan.FinalDelete(pool);
  }
});

test("each interrupted denoiser pass releases its local handles and restores stacks", () =>
{
  for (let failAt = 1; failAt <= 4; failAt++)
  {
    const context = stubContext();
    const pool = new Tr2GpuResourcePool();
    const denoiser = new Tr2Denoiser();
    const depth = surface(pool, "depth");
    const baseline = pool.GetHeldCount();
    const stacks = [ context.GetStackSizeRT(), context.GetStackSizeDS() ];
    let draws = 0;
    const renderer = Tr2Renderer;
    const originalDraw = Tr2Renderer.drawScreenQuad;
    Tr2Renderer.drawScreenQuad = () => { if (++draws === failAt) throw new Error("draw interrupted"); };
    try
    {
      for (let frame = 0; frame < 5; frame++)
      {
        draws = 0;
        const source = surface(pool, "source");
        assert.throws(() => denoiser.Apply(source, depth.Get(), NO_NORMALS, new Array(16).fill(0), 1, pool, context, renderer), /draw interrupted/);
        assert.equal(source.IsValid(), false);
        assert.equal(pool.GetHeldCount(), baseline);
        assert.deepEqual([ context.GetStackSizeRT(), context.GetStackSizeDS() ], stacks);
      }
    }
    finally
    {
      Tr2Renderer.drawScreenQuad = originalDraw;
      pool.Free(depth);
      blue.desMan.FinalDelete(pool);
    }
  }
});

test("invalid depth still releases the source passed by value", () =>
{
  const context = stubContext();
  const pool = new Tr2GpuResourcePool();
  const denoiser = new Tr2Denoiser();
  const source = surface(pool, "source");
  assert.equal(denoiser.Apply(source, { IsValid: () => false }, NO_NORMALS, [], 1, pool, context, {}), null);
  assert.equal(source.IsValid(), false);
  assert.equal(pool.GetHeldCount(), 0);
  blue.desMan.FinalDelete(pool);
});
