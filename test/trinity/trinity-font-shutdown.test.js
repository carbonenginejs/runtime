import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../npm/dist/blue/index.js";
import { trinity } from "../../npm/dist/trinity/CjsTrinity.js";
import { Tr2FontManager } from "../../npm/dist/trinity/font/Tr2FontManager.js";
import { Tr2Renderer } from "../../npm/dist/trinity/core/Tr2Renderer.js";
import { cjs } from "../../npm/dist/core/CjsLibrary.js";
import { TriStorageFlags } from "../../npm/dist/global/consts/graphics/index.js";

test("Trinity shutdown ends its font singleton and leaves other font managers alone", t =>
{
  t.mock.method(Tr2Renderer, "initialize", () => {});
  const peer = Tr2FontManager.initialize();
  const glyph = { sbit: {}, lastFrameUsed: 0, memoryUsage: 4 };
  peer._glyphs.set("peer", glyph);
  const released = [];
  const device = {
    InitD3DDevice()
    {
    },
    PrepareDeviceResources()
    {
    },
    ReleaseDeviceResources(mask)
    {
      released.push(mask);
    }
  };
  const store = trinity.variableStore;
  trinity.Initialize();
  trinity.SetDevice(device);
  const owner = trinity.fontManager;
  owner._glyphs.set("owner", glyph);
  owner.totalGlyphsCachedSize = 4;
  try
  {
    assert.equal(blue.os.IsRegisteredForTicks(owner), true);
    assert.equal(blue.os.IsRegisteredForTicks(peer), true);
    assert.equal(trinity.Shutdown(), trinity);
    assert.equal(blue.os.IsRegisteredForTicks(owner), false);
    assert.equal(blue.os.IsRegisteredForTicks(trinity), false);
    assert.equal(blue.os.IsRegisteredForTicks(peer), true);
    assert.equal(owner._glyphs.size, 0);
    assert.equal(owner.totalGlyphsCachedSize, 0);
    assert.equal(peer._glyphs.get("peer"), glyph);
    assert.equal(trinity.fontManager, null);
    assert.equal(trinity.device, null);
    assert.equal(trinity.variableStore, store);
    assert.deepEqual(released, [ TriStorageFlags.TRISTORAGE_ALL ]);
    trinity.Shutdown();
    assert.deepEqual(released, [ TriStorageFlags.TRISTORAGE_ALL ]);
  }
  finally
  {
    owner.Destruct();
    peer.Destruct();
    trinity.Shutdown();
  }
});

test("Library shutdown delegates font ownership to Trinity", async t =>
{
  const fontShutdown = t.mock.method(Tr2FontManager, "shutdown", () =>
  {
  });
  const trinityShutdown = t.mock.method(trinity, "Shutdown", () => trinity);
  await cjs.Shutdown();
  assert.equal(trinityShutdown.mock.callCount(), 1);
  assert.equal(fontShutdown.mock.callCount(), 0);
});
