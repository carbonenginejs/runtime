import assert from "node:assert/strict";
import test from "node:test";

import { HostBitmap } from "../../npm/dist/resource/imageio/index.js";
import { blue, BlueResMan } from "../../npm/dist/blue/index.js";
import { PixelFormat } from "../../npm/dist/trinityal/consts/index.js";
import { Tr2EffectRes, Tr2RenderContext_GetMainThreadRenderContext, TriDevice, TriGeometryRes, TriTextureRes } from "../../npm/dist/trinity/index.js";
import { RealizeTexture } from "../../npm/dist/trinity/core/Tr2ImageIOHelpers.js";
import { Tr2RenderContextALStub } from "../../npm/dist/trinityal/index.js";
import { CpuDataMode } from "../../npm/dist/trinity/resources/cpuDataMode.js";
import { Tr2ProceduralBuffer } from "../../npm/dist/trinity/core/Tr2ProceduralBuffer.js";
import { Tr2DeviceResourceState } from "../../npm/dist/trinity/core/device/deviceResourceState.js";

const TICKS_PER_SECOND = 10000000;

/** A store holding one loaded effect, geometry and texture, and how often each was asked to load again. */
function setup(t)
{
  const previous = blue.resMan;
  blue.resMan = new BlueResMan();

  const al = new Tr2RenderContextALStub();
  al.CreateDevice({ mode: { width: 64, height: 64 } });
  Tr2RenderContext_GetMainThreadRenderContext().SetRenderContextAL(al);

  const loads = new Map();
  const add = (resource, path) =>
  {
    resource.path = path;
    resource._SetPrepared(true);
    resource._SetGood(true);
    resource.Initialize = name =>
    {
      loads.set(name, (loads.get(name) ?? 0) + 1);
      resource._isLoading = true;
    };
    blue.resMan.motherLode.Insert(path, resource);
    return resource;
  };

  const effect = add(new Tr2EffectRes(), "res:/test/effect.sm_hi");
  const geometry = add(new TriGeometryRes(), "res:/test/ship.gr2");
  const texture = add(new TriTextureRes(), "res:/test/image.dds");
  const bitmap = new HostBitmap();
  assert.equal(bitmap.Create(4, 4, 1, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM), true);
  texture.CreateFromHostBitmap(bitmap);

  t.after(() =>
  {
    blue.resMan.motherLode.Clear();
    blue.resMan = previous;
  });
  return { device: new TriDevice(), effect, geometry, texture, bitmap, loads, context: Tr2RenderContext_GetMainThreadRenderContext() };
}

test("a device change releases stored effects and geometry and loads them again", t =>
{
  const { device, effect, geometry, loads } = setup(t);
  // A shader built for the old device: its handles index the state manager's tables, which the release clears.
  effect._shaders.set(0, { stale: true });

  device.ReleaseDeviceResources();
  assert.equal(effect._shaders.size, 0);
  assert.equal(effect.IsPrepared(), false);
  assert.equal(geometry.IsPrepared(), false);

  device.PrepareDeviceResources();
  assert.equal(loads.get("res:/test/effect.sm_hi"), 1);
  assert.equal(loads.get("res:/test/ship.gr2"), 1);

  device.PrepareDeviceResources();
  assert.equal(loads.get("res:/test/effect.sm_hi"), 1, "one that is loading is not asked again");
});

test("a device change makes a stored texture again from the image it keeps, without a load", t =>
{
  // ALWAYS keeps the image; under ON_REQUEST the texture loads again (texture-cpu-data.test.js).
  const previous = TriTextureRes.textureCpuDataMode;
  TriTextureRes.textureCpuDataMode = CpuDataMode.ALWAYS;
  t.after(() => { TriTextureRes.textureCpuDataMode = previous; });
  const { device, texture, bitmap, loads, context } = setup(t);
  const first = RealizeTexture(texture, context);
  assert.equal(first.IsValid(), true);

  device.ReleaseDeviceResources();
  assert.equal(texture.GetTexture(), null);

  device.PrepareDeviceResources();
  assert.equal(texture.IsGood(), true);
  assert.equal(texture.GetBitmap(), bitmap);
  assert.equal(loads.has("res:/test/image.dds"), false);
  const second = RealizeTexture(texture, context);
  assert.notEqual(second, first);
  assert.equal(second.IsValid(), true);
});

test("the idle purge of device resources never reaches what resMan stores", t =>
{
  const { device, effect, geometry, texture, context } = setup(t);
  device.PrepareDeviceResources();
  const realized = RealizeTexture(texture, context);
  const previous = TriDevice.activeTime;
  t.after(() => { TriDevice.activeTime = previous; });

  TriDevice.activeTime = previous + 600 * TICKS_PER_SECOND;
  TriDevice.resources.PurgeInactive();
  assert.equal(effect.IsPrepared() && geometry.IsPrepared() && texture.IsPrepared(), true);
  assert.equal(texture.GetTexture(), realized);
});

test("the procedural buffer registry reads as prepared again after a device change remade its allocations", t =>
{
  const { device } = setup(t);
  let made = 0;
  new Tr2ProceduralBuffer("device-change-test", () => { made++; return { IsValid: () => made > 1 }; });
  // The registry is a file-private plain object that registers itself (Tr2ProceduralResources.cpp:10-28).
  const registry = TriDevice.GetResourcesRegistered().find(resource => typeof resource.GetResource === "function");

  device.ReleaseDeviceResources();
  device.PrepareDeviceResources();

  assert.equal(made, 2, "the invalid allocation was made again");
  assert.equal(registry._state, Tr2DeviceResourceState.PREPARED);
});
