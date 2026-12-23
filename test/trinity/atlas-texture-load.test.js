// Tr2AtlasTexture's load path (trinity/trinity/Tr2AtlasTexture.cpp:148-268) and the six resource extensions it
// registers (Tr2AtlasTexture_Blue.cpp:17-22), loaded through resMan as Tr2Sprite2dTexture.SetResPath requests them
// (Sprite2d/Tr2Sprite2dTexture.cpp:62-80). Expected values are written from the Carbon source.
import assert from "node:assert/strict";
import { test } from "node:test";
import "../../npm/dist/trinity/index.js";
import { DefaultConfiguration } from "../../npm/dist/core/index.js";
import { BlueResMan, blue } from "../../npm/dist/blue/index.js";
import { Tr2AtlasTexture } from "../../npm/dist/trinity/core/index.js";
import { Tr2Sprite2dTexture } from "../../npm/dist/trinity/index.js";
import { CjsPngFormat } from "../../npm/dist/resource/formats/png/index.js";
import { ImageIO } from "../../npm/dist/resource/imageio/index.js";
import { PixelFormat } from "../../npm/dist/trinityal/consts/index.js";
import { MainStubContext } from "../support/stubContext.js";
import "../support/frameLoop.js";

/** A resMan answering one PNG for every path, routed as the library configuration routes atlas textures. */
async function withPng(t, width, height)
{
  ImageIO.registerImageHandler(CjsPngFormat);
  const png = await CjsPngFormat.writeAsync({ width, height, data: new Uint8Array(width * height * 4).fill(200) });
  const resMan = new BlueResMan({ source: { Read: () => png } });
  for (const [ extension, Handler ] of Object.entries(DefaultConfiguration.extensions))
  {
    if (Handler === Tr2AtlasTexture) resMan.RegisterExtension(extension, Handler);
  }
  const previous = blue.resMan;
  blue.resMan = resMan;
  t.after(() => { blue.resMan = previous; });
  return resMan;
}

test("the library configuration routes Carbon's atlas extensions that have an image handler", () =>
{
  for (const extension of [ "ddsatlas", "pngatlas", "jpgatlas", "jpegatlas" ])
  {
    assert.equal(DefaultConfiguration.extensions[extension], Tr2AtlasTexture, extension);
  }
  for (const extension of [ "sddatlas", "ecsatlas" ])
  {
    assert.equal(Object.hasOwn(DefaultConfiguration.extensions, extension), false, extension);
  }
});

test("an atlas texture with no atlas of its format gets a texture of its own, converted to BGRA", async t =>
{
  MainStubContext();
  const resMan = await withPng(t, 5, 3);

  const texture = await resMan.FetchResource("res:/ui/icon.png", { ex: "atlas" });

  assert.equal(texture.constructor, Tr2AtlasTexture);
  assert.equal(texture.IsGood(), true);
  assert.equal(texture.GetWidth(), 5);
  assert.equal(texture.GetHeight(), 3);
  assert.equal(texture.GetTextureWidth(), 5);
  assert.equal(texture.GetX(), 0);
  assert.equal(texture.GetTexture().IsValid(), true);
  assert.equal(texture.GetTexture().GetFormat(), PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM);
  assert.equal(texture._loadedBitmap, null, "DoPrepare drops the bitmap (cpp:265)");
  assert.equal(texture.GetMemoryUsage(), 5 * 3 * 4);
});

test("CE-448: an own texture's memory usage is its own size, however often it reloads", async t =>
{
  MainStubContext();
  const resMan = await withPng(t, 4, 2);
  const texture = await resMan.FetchResource("res:/ui/again.png", { ex: "atlas" });
  assert.equal(texture.GetMemoryUsage(), 32);

  texture.Reload();
  await resMan.Ready(texture);

  assert.equal(texture.IsGood(), true);
  assert.equal(texture.GetMemoryUsage(), 32, "Carbon's Create2DTexture would add again (Tr2ImageIOHelpers.cpp:124)");
});

test("SetResPath asks resMan for the atlas texture and listens to it", async t =>
{
  MainStubContext();
  await withPng(t, 2, 2);
  const sprite = new Tr2Sprite2dTexture();

  sprite.SetResPath("res:/ui/sprite.png");
  const first = sprite.atlasTexture;
  assert.equal(first.constructor, Tr2AtlasTexture);
  assert.equal(first.GetPath(), "res:/ui/sprite.png");
  assert.equal(first._changeListeners.has(sprite), true);

  sprite.SetResPath("res:/ui/sprite.sdd");
  assert.equal(sprite.resPath, "res:/ui/sprite.sdd");
  assert.equal(sprite.atlasTexture, null, "sddatlas has no factory, so resMan answers none");
  assert.equal(first._changeListeners.has(sprite), false);

  sprite.SetResPath("");
  assert.equal(sprite.atlasTexture, null, "resMan answers none for an empty path (BlueResMan.cpp:171-174)");
  sprite.Destruct();
});
