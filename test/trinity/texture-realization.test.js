import { prepareResourceFixture } from "../support/resourceFixtures.js";
import { CjsTextureArrayBridge } from "../../npm/dist/trinity/shader/parameter/CjsTextureArrayBridge.js";
import { composeStubResMan } from "../support/stubResMan.js";
import { HostBitmap } from "../../npm/dist/resource/imageio/index.js";
import assert from "node:assert/strict";
import test from "node:test";

import { CreateTexture, CreateTextureFromBitmap, RealizeTexture } from "../../npm/dist/trinity/core/Tr2ImageIOHelpers.js";
import { Tr2RenderContext, Tr2RenderContext_GetMainThreadRenderContext } from "../../npm/dist/trinity/core/index.js";
import { TriTextureParameter, Tr2Effect } from "../../npm/dist/trinity/index.js";
import { withMethods } from "../support/withMethods.js";
import { ResourceFlags } from "../../npm/dist/trinity/shader/index.js";
import { TriTextureRes } from "../../npm/dist/trinity/resources/texture/TriTextureRes.js";
import { Tr2RenderContextALStub, Tr2TextureAL, Tr2TextureALStub } from "../../npm/dist/trinityal/index.js";
import { PixelFormat, Tr2ColorSpace, Tr2CpuUsage } from "../../npm/dist/trinityal/consts/index.js";

// Carbon's TriTextureRes creates its Tr2TextureAL in DoPrepare from the decoded
// bitmap (TriTextureRes.cpp:662-705) through Tr2ImageIOHelpers::CreateTexture,
// one Tr2SubresourceData per (mip, layer) indexed mip + layer * mipCount
// (Tr2ImageIOHelpers.cpp:104-128), and stores it with SetTexture. Ours makes it
// in CreateFromHostBitmap through the main-thread context while resources may be
// created (TriTextureRes.cpp:960-978), and otherwise at first bind.

/** The same image as a HostBitmap, which is what a resource holds. */
function bc1Bitmap()
{
  const bitmap = new HostBitmap();

  bitmap.Create(8, 8, 2, PixelFormat.PIXEL_FORMAT_BC1_UNORM_SRGB);
  bitmap.GetMipRawData(0).fill(1);
  bitmap.GetMipRawData(1).fill(2);

  return bitmap;
}

test("a volume texture is created without CPU access, every other type with CPU read (Tr2ImageIOHelpers.cpp:87, :114)", () =>
{
  const usages = [];
  const context = { CreateTexture: (_desc, options) => { usages.push(options.cpuUsage); return null; } };
  const volume = new HostBitmap();
  volume.CreateVolume(4, 4, 4, 1, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM);

  CreateTextureFromBitmap(bc1Bitmap(), context);
  CreateTextureFromBitmap(volume, context);
  assert.deepEqual(usages, [ Tr2CpuUsage.READ, Tr2CpuUsage.NONE ]);
});

test("RealizeTexture makes the resource's texture once it is prepared, and stores it on the resource", () =>
{
  // Carbon's textures are made through a context whose device exists.
  const context = new Tr2RenderContext();

  context.GetRenderContextAL().CreateDevice();
  const resource = new TriTextureRes();

  assert.equal(RealizeTexture(resource, context), null, "nothing before the payload arrives");
  assert.equal(resource.GetTexture(), null);

  resource.CreateFromHostBitmap(bc1Bitmap());
  prepareResourceFixture(resource);

  const texture = RealizeTexture(resource, context);

  assert.ok(texture.constructor === Tr2TextureAL && texture.TrinityALImpl_GetObject().constructor === Tr2TextureALStub, "the applying context's kind of texture");
  assert.equal(resource.GetTexture(), texture, "Carbon's m_texture");
  assert.equal(RealizeTexture(resource, context), texture, "made once");
  assert.equal(texture.GetFormat(), PixelFormat.PIXEL_FORMAT_BC1_UNORM_SRGB);
  assert.equal(texture.GetMipCount(), 2);

  // Dropping the payload drops the texture made from it.
  resource.Shutdown();
  assert.equal(resource.GetTexture(), null);
  assert.equal(CreateTexture(new TriTextureRes(), context), null);
});

test("while resources may not be created, CreateFromHostBitmap keeps the bitmap and the first bind makes the texture", t =>
{
  // Carbon's CreateFromHostBitmap creates nothing then (TriTextureRes.cpp:964); ours keeps the bitmap for the bind.
  const main = Tr2RenderContext_GetMainThreadRenderContext(), previous = main.GetRenderContextAL();
  main.SetRenderContextAL(new Tr2RenderContextALStub());
  t.after(() => main.SetRenderContextAL(previous));
  const resource = new TriTextureRes();
  const bitmap = bc1Bitmap();

  assert.equal(resource.CreateFromHostBitmap(bitmap), true);
  assert.equal(resource.GetTexture(), null, "no texture without a device");
  assert.equal(resource.GetBitmap(), bitmap, "the bitmap is kept for it");

  const context = new Tr2RenderContext();
  context.GetRenderContextAL().CreateDevice();
  const texture = RealizeTexture(resource, context);
  assert.equal(texture.IsValid(), true, "the first bind makes it");
  assert.equal(resource.GetTexture(), texture);
});

test("a texture parameter replaces its empty SRV with the prepared texture on the applying context", () =>
{
  // Carbon's textures are made through a context whose device exists.
  const context = new Tr2RenderContext();

  context.GetRenderContextAL().CreateDevice();
  const resource = new TriTextureRes();
  const parameter = new TriTextureParameter();
  const bindings = [];
  context.SetSrv__TextureAL = (stage, register, texture, colorSpace) => { bindings.push({ stage, register, texture, colorSpace }); return 0; };

  parameter.SetResource(resource);

  // Not ready: an empty AL texture selects the backend fallback.
  parameter.SetSrv(1, 3, 0, context);
  assert.deepEqual(bindings[0], { stage: 1, register: 3, texture: null, colorSpace: Tr2ColorSpace.COLOR_SPACE_LINEAR });

  resource.CreateFromHostBitmap(bc1Bitmap());
  prepareResourceFixture(resource);

  parameter.SetSrv(1, 3, ResourceFlags.RESOURCE_FLAG_SRGB, context);

  const bound = bindings[1];

  assert.ok(bound.texture.constructor === Tr2TextureAL && bound.texture.TrinityALImpl_GetObject().constructor === Tr2TextureALStub);
  assert.deepEqual(bound, { stage: 1, register: 3, texture: resource.GetTexture(), colorSpace: Tr2ColorSpace.COLOR_SPACE_SRGB });
  parameter.SetSrv(1, 3, ResourceFlags.RESOURCE_FLAG_SRGB, context);
  assert.deepEqual(bindings[2], bound, "the ready resource supplies the same realized handle");
});


test("merged texture parameters bind a fallback while pending, then a shared AL texture", async t =>
{
  const manager = composeStubResMan();
  const context = new Tr2RenderContext();
  context.GetRenderContextAL().CreateDevice();
  let changed = 0;
  const effect = withMethods(t, new Tr2Effect(), {
    GetResourceByName: name => ({ resourcePath: "res:/" + name + ".dds" }),
    ResourceChanged() { changed++; }
  });
  try
  {
    for (const packed of [false, true])
    {
      const bridge = new CjsTextureArrayBridge(effect, ["first", "second"], packed);
      const bindings = [];
      context.SetSrv__TextureAL = (stage, register, texture, colorSpace) => { bindings.push({ stage, register, texture, colorSpace }); return 0; };
      bridge.SetSrv(1, 3, ResourceFlags.RESOURCE_FLAG_SRGB, context);
      assert.deepEqual(bindings[0], { stage: 1, register: 3, texture: null, colorSpace: Tr2ColorSpace.COLOR_SPACE_SRGB });

      const resource = bridge.GetResource();
      const before = changed;
      resource.CreateFromHostBitmap(bc1Bitmap());
      prepareResourceFixture(resource);
      await Promise.resolve();
      assert.equal(changed, before + 1, "completion notifies the owning effect");
      bridge.SetSrv(1, 3, ResourceFlags.RESOURCE_FLAG_SRGB, context);
      assert.equal(resource.GetTexture().IsValid(), true);
      assert.deepEqual(bindings[1], { stage: 1, register: 3, texture: resource.GetTexture(), colorSpace: Tr2ColorSpace.COLOR_SPACE_SRGB });
      bridge.SetSrv(1, 3, ResourceFlags.RESOURCE_FLAG_SRGB, context);
      assert.deepEqual(bindings[2], bindings[1], "the completed texture stays shared");
      resource.Shutdown();
    }
  }
  finally { manager.restore(); }
});
