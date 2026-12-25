import assert from "node:assert/strict";
import test from "node:test";
import { Tr2Renderer, TriDevice } from "../../npm/dist/trinity/index.js";

/** Restores the renderer's switches when the test ends. */
function restore(t)
{
  const prior = [ Tr2Renderer.disableGeometryLoad, Tr2Renderer.disableTextureLoad, Tr2Renderer.disableEffectLoad, Tr2Renderer.disableAsyncLoad ];
  t.after(() =>
  {
    [ Tr2Renderer.disableGeometryLoad, Tr2Renderer.disableTextureLoad, Tr2Renderer.disableEffectLoad, Tr2Renderer.disableAsyncLoad ] = prior;
  });
}

test("TriDevice's load switches read and write Tr2Renderer's statics (TriDevice.cpp:410-441)", t =>
{
  restore(t);
  const device = new TriDevice();
  assert.equal(device.disableGeometryLoad, false);
  assert.equal(device.GetEffectLoadDisabled(), false);

  device.disableGeometryLoad = true;
  assert.equal(Tr2Renderer.isGeometryLoadDisabled(), true, "the property goes through SetGeometryLoadDisabled");
  assert.equal(device.GetGeometryLoadDisabled(), true);

  device.SetTextureLoadDisabled(true);
  assert.equal(device.disableTextureLoad, true, "the property reads GetTextureLoadDisabled");

  device.SetEffectLoadDisabled(true);
  assert.equal(Tr2Renderer.isEffectLoadDisabled(), true);

  device.disableAsyncLoad = true;
  assert.equal(Tr2Renderer.isAsyncLoadDisabled(), true, "stored, though nothing reads it (CE-495)");
  assert.equal(device.GetAsyncLoadDisabled(), true);

  assert.equal(new TriDevice().disableGeometryLoad, true, "the switches are the renderer's, not one device's");
});

test("GetMipLevelSkipCount returns mipLevelSkipCount, one value for every device (TriDevice.h:185-191)", t =>
{
  const device = new TriDevice();
  t.after(() => { device.mipLevelSkipCount = 0; });
  assert.equal(device.GetMipLevelSkipCount(), 0);
  device.mipLevelSkipCount = 2;
  assert.equal(device.GetMipLevelSkipCount(), 2);
  assert.equal(new TriDevice().mipLevelSkipCount, 2, "kept beside the device, where TriTextureRes reads it");
});
