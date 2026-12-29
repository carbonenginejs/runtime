import assert from "node:assert/strict";
import test from "node:test";

import { TriTextureParameter } from "../../npm/dist/trinity/index.js";
import { Tr2RenderTarget, Tr2TextureReference } from "../../npm/dist/trinity/core/index.js";
import { TriTextureRes } from "../../npm/dist/trinity/resources/texture/TriTextureRes.js";
import { CreateTextureFromBitmap } from "../../npm/dist/trinity/core/Tr2ImageIOHelpers.js";
import { DestroyDeviceResources } from "../../npm/dist/trinityal/index.js";
import { HostBitmap } from "@carbonenginejs/resources/imageio";
import { PixelFormat } from "../../npm/dist/trinityal/consts/index.js";
import { TriStorageFlags } from "../../npm/dist/global/consts/graphics/index.js";
import { MainStubContext } from "../support/stubContext.js";
import { composeStubResMan } from "../support/stubResMan.js";

// Carbon's slot keeps a copy of its GPU texture (m_cachedTexture, TriTextureParameter.cpp:367-381) and registers with
// the texture-change event to refresh it (:225, :235, :258). Ours keeps no copy and does not listen, so each kind of
// swap must reach the next bind on its own.

const RGBA8 = PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM;

/** A 2D image of the given size, which tells one GPU texture from the next. */
function bitmap(size)
{
  const image = new HostBitmap();
  image.Create(size, size, 1, RGBA8);
  return image;
}

/** A slot over a provider, and what its next bind hands the abstraction layer. */
function slot(t, provider)
{
  const manager = composeStubResMan();
  t.after(() => manager.restore());

  const context = MainStubContext(), parameter = new TriTextureParameter();
  let bound = null;
  context.SetSrv__TextureAL = (_stage, _register, texture) => { bound = texture; return 0; };
  parameter.SetResource(provider);

  const bind = () => { parameter.SetSrv(1, 0, 0, context); return bound; };
  return { bind, context, parameter };
}

/** The bind hands over the provider's own current texture, valid and of the given size. */
function assertCurrent(texture, provider, size)
{
  assert.ok(texture.IsValid());
  assert.equal(texture.GetWidth(), size);
  assert.ok(texture.Equals(provider.GetTexture()));
}

test("a slot registers no listener with its texture, and its texture keeps the event for others", t =>
{
  const first = new TriTextureRes(), second = new TriTextureRes();
  const { parameter } = slot(t, first);

  parameter.SetResource(second);
  assert.equal(first.OnTextureChange().listeners.length, 0);
  assert.equal(second.OnTextureChange().listeners.length, 0);

  const listener = { heard: 0, Changed() { this.heard++; } };
  second.OnTextureChange().RegisterListener(listener, listener.Changed);
  second.CreateFromHostBitmap(bitmap(4));
  assert.equal(listener.heard, 1);
});

test("a late image, a reload, and a purge followed by a reload each reach the next bind", t =>
{
  const resource = new TriTextureRes(), { bind } = slot(t, resource);
  assert.equal(bind(), null, "nothing is loaded");

  resource.CreateFromHostBitmap(bitmap(4));
  assertCurrent(bind(), resource, 4);

  resource.CreateFromHostBitmap(bitmap(8));
  assertCurrent(bind(), resource, 8);

  resource.Shutdown();
  assert.equal(bind(), null, "a purge drops the texture");

  resource.CreateFromHostBitmap(bitmap(16));
  assertCurrent(bind(), resource, 16);
});

test("a LOD change reaches the next bind", t =>
{
  // Carbon makes the new mip chain's texture, replaces m_ownTexture and calls SetTexture (TriTextureRes.cpp:787-800).
  const resource = new TriTextureRes(), { bind, context } = slot(t, resource);
  resource.CreateFromHostBitmap(bitmap(16));
  bind();

  const smaller = CreateTextureFromBitmap(bitmap(8), context);
  resource._ownTexture.Destroy();
  resource._ownTexture = smaller;
  resource.SetTexture(smaller);
  assertCurrent(bind(), resource, 8);
});

test("a wrapped render target that is recreated, resized or released reaches the next bind", t =>
{
  const wrapper = new TriTextureRes(), { bind } = slot(t, wrapper), target = new Tr2RenderTarget();
  target.Create(8, 8, 1, RGBA8, 1, 0, 0, 0);
  wrapper.SetTextureFromRT(target);
  assertCurrent(bind(), target, 8);

  // Create announces nothing, in Carbon (Tr2RenderTarget.cpp:76-128) or here.
  target.Create(16, 16, 1, RGBA8, 1, 0, 0, 0);
  assertCurrent(bind(), target, 16);

  target.ReleaseResources(TriStorageFlags.TRISTORAGE_ALL);
  assert.equal(bind(), null);

  target._OnPrepareResources();
  assertCurrent(bind(), target, 16);
});

test("storage destroyed with the device is remade at the next bind", t =>
{
  const resource = new TriTextureRes(), { bind } = slot(t, resource);
  resource.CreateFromHostBitmap(bitmap(4));
  const lost = bind();

  DestroyDeviceResources(TriStorageFlags.TRISTORAGE_ALL);
  assert.equal(lost.IsValid(), false);
  assertCurrent(bind(), resource, 4);
});

test("another provider, and a reference given another texture, reach the next bind", t =>
{
  const resource = new TriTextureRes(), { bind, parameter } = slot(t, resource);
  resource.CreateFromHostBitmap(bitmap(4));
  assertCurrent(bind(), resource, 4);

  const target = new Tr2RenderTarget(), reference = new Tr2TextureReference();
  target.Create(8, 8, 1, RGBA8, 1, 0, 0, 0);
  parameter.SetResource(target);
  assertCurrent(bind(), target, 8);

  reference.SetTexture(target.GetRenderTarget());
  parameter.SetResource(reference);
  assertCurrent(bind(), reference, 8);

  reference.SetTexture(resource.GetTexture());
  assertCurrent(bind(), reference, 4);
});
