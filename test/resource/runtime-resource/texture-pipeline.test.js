import assert from "node:assert/strict";
import { test } from "node:test";
import { PixelFormat } from "#consts/render-context";
import { HostBitmap } from "../../../npm/dist/global/imageio/index.js";
// ExecuteFromScript makes its bitmaps through Blue's class registry (Carbon's CreateInstance), so the class must be defined.
import "../../../npm/dist/trinity/core/Tr2HostBitmap.js";
import {
  Tr2TextureLodManager,
  Tr2TexturePackChannel,
  Tr2TexturePipeline,
  Tr2TexturePipelineStepCompress,
  Tr2TexturePipelineStepLimitSize,
  Tr2TexturePipelineStepGenerateMips,
  Tr2TexturePipelineStepLoad,
  Tr2TexturePipelineStepPack,
  TriTextureRes
} from "../../../npm/dist/resource/index.js";
import { MarkerTag } from "../../support/markerTags.js";
import { BeCallbackMan } from "../../../npm/dist/blue/services/BlueCallbackMan.js";
import { CONVERT_BITMAP_CALLBACK, IMAGE_DECODE_CALLBACK_MODULES } from "../../../npm/dist/resource/imageio/imageDecodeCallbacks.js";
import { ClassInfo } from "../../../npm/dist/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../../npm/dist/blue/schema/types/index.js";
import { classRows } from "../../support/classRows.js";
const { methodRow } = classRows(ClassInfo, carbonTypeOfEntry);

test("Tr2TextureLodManager mirrors Carbon registration and removal order", async () =>
{
  const manager = new Tr2TextureLodManager();
  const first = new TriTextureRes();
  const second = new TriTextureRes();

  manager.RegisterTexture(first).RegisterTexture(second).RegisterTexture(first);
  const snapshot = manager.GetManagedTextures();

  assert.deepEqual(snapshot, [ first, second, first ]);
  snapshot.length = 0;
  assert.deepEqual(manager.GetManagedTextures(), [ first, second, first ]);
  assert.equal(manager.UnregisterTexture(first), manager);
  assert.deepEqual(manager.GetManagedTextures(), [ second ]);
  assert.equal(
    MarkerTag("Tr2TextureLodManager", "GetManagedTextures"),
    "implemented"
  );
});

test("Tr2TexturePipeline collects sorted unique Carbon step dependencies", async () =>
{
  const load = new Tr2TexturePipelineStepLoad();
  load.path = "res:/z.png";
  const pack = new Tr2TexturePipelineStepPack();
  pack.r = Object.assign(new Tr2TexturePackChannel(), { path: "res:/a.png" });
  pack.g = Object.assign(new Tr2TexturePackChannel(), { path: "res:/z.png" });
  const pipeline = new Tr2TexturePipeline();
  pipeline.steps.push(load, pack);

  assert.deepEqual(pipeline.GetResourceDependencies(), [ "res:/a.png", "res:/z.png" ]);
  assert.equal(
    MarkerTag("Tr2TexturePipeline", "GetResourceDependencies"),
    "adapted"
  );
});

test("Tr2TexturePipeline runs Carbon's steps against one HostBitmap", async () =>
{
  const load = new Tr2TexturePipelineStepLoad();
  load.path = "res:/source.png";
  const limit = new Tr2TexturePipelineStepLimitSize();
  limit.maxWidth = 1;
  const pipeline = new Tr2TexturePipeline();
  pipeline.steps.push(load, limit);

  // 2x2 BGRA; each pixel's blue channel is 0, 20, 40, 60.
  const source = Bgra(2, 2, [
    0, 10, 20, 255,
    20, 30, 40, 255,
    40, 50, 60, 255,
    60, 70, 80, 255
  ]);
  const result = new HostBitmap();

  assert.equal(await pipeline.Execute(result, new Map([[ load.path, source ]])), true);
  assert.equal(result.GetWidth(), 1);
  assert.equal(result.GetHeight(), 1);
  // The box filter of the four source pixels, not a zeroed level (Carbon issue 1).
  assert.deepEqual([ ...result.GetMipRawData(0) ], [ 30, 40, 50, 255 ]);
  assert.equal(source.GetWidth(), 2, "the input bitmap is not consumed");
  assert.equal(
    MarkerTag("Tr2TexturePipeline", "Execute"),
    "adapted"
  );
});

test("a failed step stops the pipeline (diverged from Carbon, issue 19)", async () =>
{
  const load = new Tr2TexturePipelineStepLoad();
  load.path = "res:/missing.png";
  const mips = new Tr2TexturePipelineStepGenerateMips();
  const pipeline = new Tr2TexturePipeline();
  pipeline.steps.push(load, mips);
  const result = new HostBitmap();

  assert.equal(await pipeline.Execute(result, new Map()), false);
  assert.equal(result.IsValid(), false);
});

test("Tr2TexturePipeline packs channels from independent inputs", async () =>
{
  const pack = new Tr2TexturePipelineStepPack();
  pack.format = PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM;
  pack.r = Object.assign(new Tr2TexturePackChannel(), { path: "res:/r.png", channel: 2 });
  pack.g = Object.assign(new Tr2TexturePackChannel(), { fill: 7 });
  pack.b = Object.assign(new Tr2TexturePackChannel(), { path: "res:/b.png", channel: 0 });
  pack.a = Object.assign(new Tr2TexturePackChannel(), { fill: 255 });
  const pipeline = new Tr2TexturePipeline();
  pipeline.steps.push(pack);
  const result = new HostBitmap();

  const inputs = new Map([
    [ "res:/r.png", Bgra(1, 1, [ 11, 22, 33, 44 ]) ],
    [ "res:/b.png", Bgra(1, 1, [ 55, 66, 77, 88 ]) ]
  ]);

  assert.equal(await pipeline.Execute(result, inputs), true);
  assert.equal(result.GetFormat(), PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM);
  // b from b.png's channel 0 (byte 2), g filled, r from r.png's channel 2 (byte 0), a filled.
  assert.deepEqual([ ...result.GetMipRawData(0) ], [ 77, 7, 11, 255 ]);
});

test("an R8 pack writes one byte per pixel (diverged from Carbon, issue 2)", async () =>
{
  const pack = new Tr2TexturePipelineStepPack();
  pack.format = PixelFormat.PIXEL_FORMAT_R8_UNORM;
  pack.r = Object.assign(new Tr2TexturePackChannel(), { path: "res:/r.png", channel: 0 });
  const pipeline = new Tr2TexturePipeline();
  pipeline.steps.push(pack);
  const result = new HostBitmap();

  assert.equal(await pipeline.Execute(result, new Map([[ "res:/r.png", Bgra(2, 1, [ 1, 2, 3, 4, 5, 6, 7, 8 ]) ]])), true);
  assert.equal(result.GetFormat(), PixelFormat.PIXEL_FORMAT_R8_UNORM);
  // Red is byte 2 of each BGRA pixel; Carbon's switch never reaches this arm.
  assert.deepEqual([ ...result.GetMipRawData(0) ], [ 3, 7 ]);
});

test("a BGRX pack leaves the X byte alone (diverged from Carbon, issue 2)", async () =>
{
  const pack = new Tr2TexturePipelineStepPack();
  pack.format = PixelFormat.PIXEL_FORMAT_B8G8R8X8_UNORM;
  pack.b = Object.assign(new Tr2TexturePackChannel(), { path: "res:/x.png", channel: 2 });
  pack.g = Object.assign(new Tr2TexturePackChannel(), { fill: 9 });
  pack.r = Object.assign(new Tr2TexturePackChannel(), { fill: 8 });
  const pipeline = new Tr2TexturePipeline();
  pipeline.steps.push(pack);
  const result = new HostBitmap();

  assert.equal(await pipeline.Execute(result, new Map([[ "res:/x.png", Bgra(2, 1, [ 1, 2, 3, 4, 5, 6, 7, 8 ]) ]])), true);
  // Carbon writes three bytes per pixel into four-byte pixels, shifting pixel 2.
  assert.deepEqual([ ...result.GetMipRawData(0) ], [ 1, 9, 8, 0, 5, 9, 8, 0 ]);
});

test("the compress step refuses rather than passing data off as compressed", async () =>
{
  const bitmap = Bgra(4, 4, new Array(4 * 4 * 4).fill(1));
  const compress = new Tr2TexturePipelineStepCompress();
  compress.format = PixelFormat.PIXEL_FORMAT_BC1_UNORM;

  assert.equal(await compress.Execute(bitmap), false);
  compress.format = PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM;
  assert.equal(await compress.Execute(bitmap), true);
});

/** A BGRA HostBitmap holding the supplied bytes. */
function Bgra(width, height, data)
{
  const bitmap = new HostBitmap();
  bitmap.Create(width, height, 1, PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM);
  bitmap.GetRawData().set(new Uint8Array(data));
  return bitmap;
}

test("our Convert and Resize steps let Pack join a compressed source and a differently sized one", async t =>
{
  BeCallbackMan.RegisterCallbackModule(CONVERT_BITMAP_CALLBACK, IMAGE_DECODE_CALLBACK_MODULES[CONVERT_BITMAP_CALLBACK]);
  BeCallbackMan.Start(false);
  const pump = setInterval(() => BeCallbackMan.Update(), 1);
  t.after(() => clearInterval(pump));
  const { CjsTexturePipelineStepConvert, CjsTexturePipelineStepResize } = await import("../../../npm/dist/resource/index.js");

  // A 4x4 BC1 block of pure red (color0 = 0xF800, all indices 0) - EVE ships
  // scalar maps compressed, and Carbon's Pack refuses block formats.
  const compressed = new HostBitmap();
  compressed.Create(4, 4, 1, PixelFormat.PIXEL_FORMAT_BC1_UNORM);
  compressed.GetRawData().set([ 0x00, 0xF8, 0x00, 0x00, 0, 0, 0, 0 ]);
  // An 8x8 BGRA source whose red byte is 100 everywhere.
  const larger = Bgra(8, 8, new Array(8 * 8).fill([ 0, 0, 100, 255 ]).flat());
  const inputs = new Map([ [ "res:/red.dds", compressed ], [ "res:/mask.dds", larger ] ]);

  const pack = new Tr2TexturePipelineStepPack();
  pack.format = PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM;
  pack.r = Object.assign(new Tr2TexturePackChannel(), { path: "res:/red.dds", channel: 0 });
  pack.g = Object.assign(new Tr2TexturePackChannel(), { path: "res:/mask.dds", channel: 0 });
  pack.a = Object.assign(new Tr2TexturePackChannel(), { fill: 255 });

  const pipeline = new Tr2TexturePipeline();
  pipeline.steps.push(new CjsTexturePipelineStepConvert(), new CjsTexturePipelineStepResize(), pack);

  // Carbon's Pack alone refuses both: a block format, and mismatched sizes.
  const carbonOnly = new Tr2TexturePipeline();
  carbonOnly.steps.push(pack);
  assert.equal(await carbonOnly.Execute(new HostBitmap(), new Map(inputs)), false);

  const result = new HostBitmap();
  assert.equal(await pipeline.Execute(result, inputs), true);
  assert.equal(result.GetWidth(), 8, "resized up to the largest input");
  assert.equal(result.GetHeight(), 8);
  // BGRA: b (unset fill 0), g from the mask's red, r from the decoded red block.
  assert.deepEqual([ ...result.GetMipRawData(0).subarray(0, 4) ], [ 0, 100, 255, 255 ]);
  assert.equal(compressed.GetFormat(), PixelFormat.PIXEL_FORMAT_BC1_UNORM, "the source bitmap was not changed");
});

test("Tr2TexturePipeline exposes its FromScript members under Carbon's names (Tr2TexturePipeline_Blue.cpp:20-30)", async () =>
{
  const load = new Tr2TexturePipelineStepLoad();
  load.path = "res:/z.png";
  const pack = new Tr2TexturePipelineStepPack();
  pack.r = Object.assign(new Tr2TexturePackChannel(), { path: "res:/a.png" });
  const pipeline = new Tr2TexturePipeline();
  pipeline.steps.push(load, pack);

  assert.deepEqual(pipeline.GetResourceDependenciesFromScript(), [ "res:/a.png", "res:/z.png" ], "the sorted std::vector copy of the std::set");

  const dependencies = methodRow(Tr2TexturePipeline, "GetResourceDependenciesFromScript");
  assert.equal(dependencies.macro, "MAP_METHOD_AND_WRAP");
  assert.equal(dependencies.name, "GetResourceDependencies");
  assert.equal(MarkerTag("Tr2TexturePipeline", dependencies.key), "adapted");

  const execute = methodRow(Tr2TexturePipeline, "ExecuteFromScript");
  assert.equal(execute.macro, "MAP_METHOD_AND_WRAP_OPTIONAL_ARGS");
  assert.equal(execute.name, "Execute");
  assert.equal(MarkerTag("Tr2TexturePipeline", execute.key), "adapted");
  // It reads files, so it is asynchronous; no file system is installed here, so the first
  // dependency (res:/a.png, sorted before res:/z.png) cannot be opened.
  const executing = pipeline.ExecuteFromScript(0, 0);
  assert.ok(executing instanceof Promise);
  await assert.rejects(executing, /failed to load texture res:\/a\.png/u);
});
