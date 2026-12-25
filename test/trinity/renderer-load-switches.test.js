import assert from "node:assert/strict";
import test from "node:test";
import { Tr2Renderer } from "../../npm/dist/trinity/index.js";

/** Restores every switch and the exclusion list a test changed. */
function restore(t)
{
  const prior = [ Tr2Renderer.disableGeometryLoad, Tr2Renderer.disableTextureLoad, Tr2Renderer.disableEffectLoad, Tr2Renderer.disableAsyncLoad ];
  const dirs = Tr2Renderer._dirsToExclude.slice();
  t.after(() =>
  {
    [ Tr2Renderer.disableGeometryLoad, Tr2Renderer.disableTextureLoad, Tr2Renderer.disableEffectLoad, Tr2Renderer.disableAsyncLoad ] = prior;
    Tr2Renderer._dirsToExclude.length = 0;
    Tr2Renderer._dirsToExclude.push(...dirs);
  });
}

test("the load switches start off and DisableResourceLoad sets all but the asynchronous one (Tr2Renderer.h:83-102)", t =>
{
  restore(t);
  assert.equal(Tr2Renderer.isGeometryLoadDisabled(), false);
  assert.equal(Tr2Renderer.isTextureLoadDisabled(), false);
  assert.equal(Tr2Renderer.isEffectLoadDisabled(), false);
  assert.equal(Tr2Renderer.isAsyncLoadDisabled(), false);

  Tr2Renderer.disableResourceLoad(true);
  assert.equal(Tr2Renderer.isGeometryLoadDisabled(), true);
  assert.equal(Tr2Renderer.isTextureLoadDisabled(), true);
  assert.equal(Tr2Renderer.isEffectLoadDisabled(), true);
  assert.equal(Tr2Renderer.isAsyncLoadDisabled(), false, "DisableResourceLoad leaves the asynchronous switch");

  Tr2Renderer.disableResourceLoad(false);
  assert.equal(Tr2Renderer.isGeometryLoadDisabled() || Tr2Renderer.isTextureLoadDisabled() || Tr2Renderer.isEffectLoadDisabled(), false);
});

test("a texture under an excluded directory is not resized, compared upper-cased by prefix (Tr2Renderer.cpp:1171-1193)", t =>
{
  restore(t);
  assert.equal(Tr2Renderer.isTextureToResize("res:/ui/texture/icon.dds"), true, "nothing is excluded at first");

  Tr2Renderer.addMipLevelSkipExclusionDirectory("res:/ui/");
  assert.equal(Tr2Renderer.isTextureToResize("res:/UI/Texture/icon.dds"), false);
  assert.equal(Tr2Renderer.isTextureToResize("res:/ui/texture/icon.dds"), false);
  assert.equal(Tr2Renderer.isTextureToResize("res:/dx9/model/ship/a.dds"), true);
  assert.equal(Tr2Renderer.isTextureToResize("res:/uix/texture/icon.dds"), true, "the prefix includes its slash");
});
