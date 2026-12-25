import assert from "node:assert/strict";
import test from "node:test";
import { Tr2Renderer, TriDevice } from "../../npm/dist/trinity/index.js";
import { TriTextureRes } from "../../npm/dist/trinity/resources/index.js";
import { BlueAsyncRes } from "../../npm/dist/blue/resman/BlueAsyncRes.js";

/** A texture initialized on `path` without starting a load: BlueAsyncRes's Initialize is stubbed for the test. */
function initialized(t, path)
{
  t.mock.method(Object.getPrototypeOf(TriTextureRes.prototype), "Initialize", function () { return this; });
  return new TriTextureRes().Initialize(path, "");
}

/** Restores the switches, the exclusions and the device's mip-level skip. */
function restore(t)
{
  const disabled = Tr2Renderer.disableTextureLoad, dirs = Tr2Renderer._dirsToExclude.slice();
  t.after(() =>
  {
    Tr2Renderer.disableTextureLoad = disabled;
    Tr2Renderer._dirsToExclude.length = 0;
    Tr2Renderer._dirsToExclude.push(...dirs);
    new TriDevice().mipLevelSkipCount = 0;
  });
}

test("Initialize records Tr2Renderer's texture switch, and DoLoad then fails (TriTextureRes.cpp:264-266, :580-583)", async t =>
{
  restore(t);
  assert.equal(initialized(t, "res:/dx9/a.dds")._isTextureLoadDisabled, false);

  Tr2Renderer.disableTextureLoad = true;
  const texture = new TriTextureRes().Initialize("res:/dx9/b.dds", "");
  assert.equal(texture._isTextureLoadDisabled, true);
  assert.equal(await texture._DoLoad(), BlueAsyncRes.LoadingResult.LR_FAILED);

  Tr2Renderer.disableTextureLoad = false;
  assert.equal(texture._isTextureLoadDisabled, true, "the switch as Initialize found it");
});

test("ComputeMipSkipCount gives the device's skip to a resizable texture and 0 under an excluded directory (cpp:170-178)", t =>
{
  restore(t);
  new TriDevice().mipLevelSkipCount = 2;
  assert.equal(initialized(t, "res:/dx9/model/a.dds").ComputeMipSkipCount(), 2);

  Tr2Renderer.addMipLevelSkipExclusionDirectory("res:/ui/");
  const excluded = new TriTextureRes().Initialize("res:/UI/icon.dds", "");
  assert.equal(excluded._isTextureResizable, false);
  assert.equal(excluded.ComputeMipSkipCount(), 0);
});
