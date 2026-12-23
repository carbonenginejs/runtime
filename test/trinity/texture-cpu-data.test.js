// TriTextureRes.textureCpuDataMode (ours; Carbon keeps m_loadedBitmap, TriTextureRes.cpp:606). Under ON_REQUEST a
// texture with a path lets go of its bitmap at the first GetTexture that finds its GPU texture, GetBitmap loads it
// again for a CPU reader, and the bitmap then stays until the texture shuts down. ALWAYS keeps it.
import assert from "node:assert/strict";
import test from "node:test";
import { HostBitmap } from "../../npm/dist/resource/imageio/index.js";
import { blue, BlueResMan } from "../../npm/dist/blue/index.js";
import { MotherLode } from "../../npm/dist/blue/resman/MotherLode.js";
import { PixelFormat } from "../../npm/dist/trinityal/consts/index.js";
import { Tr2RenderContext_GetMainThreadRenderContext, TriDevice, TriTextureRes } from "../../npm/dist/trinity/index.js";
import { RealizeTexture } from "../../npm/dist/trinity/core/Tr2ImageIOHelpers.js";
import { CpuDataMode } from "../../npm/dist/trinity/resources/cpuDataMode.js";
import { Tr2RenderContextALStub } from "../../npm/dist/trinityal/index.js";
import { configureResourceManager } from "../support/configuredResMan.js";
import "../support/frameLoop.js";

/** The stub AL on the main-thread context, put back after the test. */
function stubContext(t)
{
  const context = Tr2RenderContext_GetMainThreadRenderContext(), previous = context.GetRenderContextAL();
  const al = new Tr2RenderContextALStub();
  al.CreateDevice({ mode: { width: 64, height: 64 } });
  context.SetRenderContextAL(al);
  t.after(() => context.SetRenderContextAL(previous));
  return context;
}

/** Sets textureCpuDataMode for one test. */
function mode(t, value)
{
  const previous = TriTextureRes.textureCpuDataMode;
  TriTextureRes.textureCpuDataMode = value;
  t.after(() => { TriTextureRes.textureCpuDataMode = previous; });
}

/** A prepared texture holding a 4x4 bitmap; `Initialize` counts the loads it is asked for instead of loading. */
function prepared(path)
{
  const texture = new TriTextureRes();
  texture.path = path;
  const bitmap = new HostBitmap();
  assert.equal(bitmap.Create(4, 4, 1, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM), true);
  texture.CreateFromHostBitmap(bitmap);
  const loads = [];
  texture.Initialize = name =>
  {
    loads.push(name);
    texture._isGood = texture._isPrepared = false;
    texture._isLoading = true;
  };
  return { texture, bitmap, loads };
}

/** A 2x1 BGRA DDS with the legacy header. */
function legacyDds()
{
  const bytes = new Uint8Array(128 + 8);
  const v = new DataView(bytes.buffer);
  v.setUint32(0, 0x20534444, true);
  v.setUint32(4, 124, true);
  v.setUint32(8, 0x1007, true);
  v.setUint32(12, 1, true);
  v.setUint32(16, 2, true);
  v.setUint32(28, 1, true);
  v.setUint32(76, 32, true);
  v.setUint32(80, 0x41, true);
  v.setUint32(88, 32, true);
  [ 0xFF0000, 0xFF00, 0xFF, 0xFF000000 ].forEach((mask, i) => v.setUint32(92 + i * 4, mask, true));
  v.setUint32(108, 0x1000, true);
  bytes.set([ 1, 2, 3, 255, 4, 5, 6, 255 ], 128);
  return bytes;
}

test("the setting defaults to ON_REQUEST", () =>
{
  assert.equal(TriTextureRes.textureCpuDataMode, CpuDataMode.ON_REQUEST);
});

test("ON_REQUEST: the realized texture lets go of its bitmap, and GetBitmap loads it again once", t =>
{
  mode(t, CpuDataMode.ON_REQUEST);
  const context = stubContext(t);
  const { texture, loads } = prepared("res:/test/image.dds");

  const realized = RealizeTexture(texture, context);
  assert.equal(realized.IsValid(), true);
  assert.equal(texture.loadedBitmap, null, "the GPU copy exists, so the CPU copy goes");
  assert.equal(RealizeTexture(texture, context), realized, "draws keep the GPU texture");
  assert.equal(texture.GetMipCount(), 1);
  texture.GetOriginalMemoryUsage();
  assert.deepEqual(loads, [], "reads that are not CPU readers start no load");

  assert.equal(texture.GetBitmap(), null, "a reader gets nothing yet");
  assert.deepEqual(loads, [ "res:/test/image.dds" ], "and the file is loaded again (TriTextureRes::OnPrepareResources)");
  assert.equal(texture.IsGood(), false, "the reader waits on IsGood");
  assert.equal(RealizeTexture(texture, context), realized, "the old GPU texture draws while it loads");
  assert.equal(texture.GetBitmap(), null);
  assert.equal(loads.length, 1, "asking again during the load starts no second load");
});

test("ALWAYS keeps the bitmap after realization, as Carbon does", t =>
{
  mode(t, CpuDataMode.ALWAYS);
  const { texture, bitmap, loads } = prepared("res:/test/image.dds");
  RealizeTexture(texture, stubContext(t));
  assert.equal(texture.GetBitmap(), bitmap);
  assert.deepEqual(loads, []);
});

test("a texture without a path keeps its bitmap: nothing could load it again", t =>
{
  mode(t, CpuDataMode.ON_REQUEST);
  const { texture, bitmap, loads } = prepared("");
  RealizeTexture(texture, stubContext(t));
  assert.equal(texture.GetBitmap(), bitmap);
  assert.deepEqual(loads, []);
});

test("a device change loads a texture without its bitmap again, as Carbon's OnPrepareResources does", t =>
{
  mode(t, CpuDataMode.ON_REQUEST);
  const context = stubContext(t);
  const previous = blue.resMan;
  blue.resMan = new BlueResMan();
  t.after(() => { blue.resMan.motherLode.Clear(); blue.resMan = previous; });
  const { texture, loads } = prepared("res:/test/image.dds");
  texture._SetPrepared(true);
  texture._SetGood(true);
  blue.resMan.motherLode.Insert(texture.GetPath(), texture);
  RealizeTexture(texture, context);
  const device = new TriDevice();

  device.ReleaseDeviceResources();
  assert.equal(texture.GetTexture(), null);
  device.PrepareDeviceResources();
  assert.deepEqual(loads, [ "res:/test/image.dds" ]);
  assert.equal(texture.GetBitmap(), null);
  assert.equal(loads.length, 1, "a reader asking during that load starts no second one");
  assert.equal(texture._cpuDataRequested, true, "and the bitmap that load brings stays for it");
});

test("a load makes the texture in resMan's prepare, a bind makes none, and a device change makes it again (TriTextureRes.cpp:960-978)", async t =>
{
  mode(t, CpuDataMode.ON_REQUEST);
  const context = stubContext(t);
  const created = t.mock.method(context, "CreateTexture");
  const previous = blue.resMan;
  const resMan = new BlueResMan();
  blue.resMan = resMan;
  t.after(() => { resMan.motherLode.Clear(); blue.resMan = previous; });
  resMan.Register({ source: { Read: () => Promise.resolve(legacyDds()) } });
  await configureResourceManager(resMan);

  const texture = resMan.GetResource("res:/test/prepare.dds");
  await resMan.Ready(texture);
  const made = texture.texture;
  assert.equal(created.mock.callCount(), 1, "the load made the texture");
  assert.equal(made.IsValid(), true);
  assert.notEqual(texture.loadedBitmap, null, "and kept the bitmap until the texture is used");

  assert.equal(RealizeTexture(texture, context), made, "a bind uses that texture");
  assert.equal(created.mock.callCount(), 1, "and makes none");
  assert.equal(texture.loadedBitmap, null, "the first use lets the bitmap go");

  const device = new TriDevice();
  device.ReleaseDeviceResources();
  assert.equal(texture.GetTexture(), null);
  device.PrepareDeviceResources();
  await resMan.Ready(texture);
  assert.equal(created.mock.callCount(), 2, "the reload a device change starts makes the texture in its prepare");
  assert.equal(texture.texture.IsValid(), true);
});

test("a real load: drop, request, reload, the requested bitmap kept, and the purge letting go of it", async t =>
{
  mode(t, CpuDataMode.ON_REQUEST);
  const context = stubContext(t);
  const reads = [];
  const resMan = new BlueResMan();
  blue.resMan = resMan;
  resMan.Register({ source: { Read: path => { reads.push(path); return Promise.resolve(legacyDds()); } } });
  await configureResourceManager(resMan);

  const texture = resMan.GetResource("res:/test/cpu.dds");
  await resMan.Ready(texture);
  const first = texture.GetBitmap();
  assert.equal(first.GetWidth(), 2);
  RealizeTexture(texture, context);
  assert.equal(texture.loadedBitmap, null);

  assert.equal(texture.GetBitmap(), null);
  await resMan.Ready(texture);
  const again = texture.GetBitmap();
  assert.equal(again.GetWidth(), 2, "the reader gets the bitmap back");
  assert.equal(reads.length, 2, "by reading the file again");
  const remade = RealizeTexture(texture, context);
  assert.equal(remade.IsValid(), true);
  assert.equal(texture.GetBitmap(), again, "a requested bitmap stays after the next realization");

  // resMan's purge shuts the texture down (texture-release.test.js); the next load drops its bitmap again.
  const lode = new MotherLode({ now: () => 0, cacheSize: 0 });
  lode.Insert(texture.GetPath(), texture, { time: 0 });
  assert.equal(lode.PurgeInactive({ time: 10, maxIdleMilliseconds: 5 }).purged, 1);
  assert.equal(texture.loadedBitmap, null);
  assert.equal(texture._cpuDataRequested, false);
  assert.equal(texture._bitmapDropped, false);
});
