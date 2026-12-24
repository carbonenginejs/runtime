import { resourceIdentityFixture } from "../support/resourceFixtures.js";
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { readFileSync } from "node:fs";
import { Worker } from "node:worker_threads";
// The Trinity index hands TriDevice the classes a texture's preparation reaches (TriDevice.registerClasses).
import "../../npm/dist/trinity/index.js";
import { compressMasked } from "../../npm/dist/resource/codecs/bcn/core/libsquish.js";
import { CjsDdsFormat as DDS } from "../../npm/dist/resource/formats/dds/index.js";
import * as BCN from "../../npm/dist/resource/codecs/bcn/index.js";
import { BitmapDimensions, HostBitmap } from "../../npm/dist/resource/imageio/index.js";
import { TextureType as T } from "../../npm/dist/trinityal/consts/index.js";
import { getRawDataSize } from "../../npm/dist/resource/codecs/bcn/index.js";
import { Tr2DxtCompressControl, Tr2DxtCompressor, Tr2HostBitmap, compressBitmapAsync } from "../../npm/dist/trinity/core/index.js";
import { Tr2TexturePipeline, Tr2TexturePipelineStepLoad, Tr2TexturePipelineStepCompress } from "../../npm/dist/trinity/resources/texture/index.js";
import { TriTextureRes, Tr2ImageRes } from "../../npm/dist/trinity/resources/texture/index.js";
import { BeCallbackMan, BlueCallbackMan } from "../../npm/dist/blue/services/BlueCallbackMan.js";
import * as CcpLog from "../../npm/dist/global/logging/ccpLog.js";

const vectors = JSON.parse(readFileSync(new URL("./fixtures/libsquish-1.15.json", import.meta.url)));

test("MIT libsquish port matches 2310 scalar 1.15 reference blocks", () =>
{
    for (const item of vectors.cases)
    for (let format = 0; format < 5; format++)
    for (let quality = 0; quality < 3; quality++)
    {
        const output = new Uint8Array(format === 0 || format === 3 ? 8 : 16);
        compressMasked(Uint8Array.from(Buffer.from(item.rgba, "hex")), item.mask, format + 5, quality, output);
        assert.equal(Buffer.from(output).toString("hex"), item.blocks[format][quality], `${item.name}/${format}/${quality}`);
    }
});

function packet(overrides = {})
{
    const description = { type: T.TEX_TYPE_2D, width: 7, height: 5, depth: 1, mipCount: 3, arraySize: 1, format: 28, ...overrides };
    const data = new Uint8Array(getRawDataSize(BitmapDimensions.create__AllFields(description.type, description.format, description.width, description.height, description.depth, description.mipCount, description.arraySize)));
    for (let i = 0; i < data.length; i++) data[i] = (i * 71 + 13) & 255;
    return { description, data, metadata: { cutout: {}, metadata: [["duplicate", "one"], ["duplicate", "tū"], ["", ""]] } };
}

test("BC1-BC5 DDS preserves mips, partial blocks, volumes, cube arrays, sRGB, 1D and metadata", () =>
{
    for (const topology of [{}, { type: T.TEX_TYPE_3D, depth: 5 },
        { type: T.TEX_TYPE_CUBE, width: 8, height: 8, arraySize: 12 },
        { arraySize: 3 }, { type: T.TEX_TYPE_1D, height: 1 }])
    for (const mode of [5, 6, 7, 8, 9])
    {
        const source = packet(topology), unchanged = source.data.slice();
        const encoded = BCN.compressBitmap(source, mode, { srgb: mode < 8 });
        const bytes = DDS.write(encoded), restored = DDS.read(bytes, { emit: "bitmap" });
        assert.deepEqual(restored.description, encoded.description);
        assert.deepEqual(restored.data, encoded.data);
        assert.deepEqual(restored.metadata.metadata, source.metadata.metadata);
        assert.deepEqual(source.data, unchanged);
        const view = new DataView(bytes.buffer);
        if (topology.depth > 1)
        {
            assert.ok(view.getUint32(8, true) & 0x800000);
            assert.ok(view.getUint32(112, true) & 0x200000);
        }
    }
});

test("RT modes are squish aliases; DXT5n and YCoCg rearrange only a private block", () =>
{
    const source = packet({ width: 4, height: 4, mipCount: 1 });
    for (const [rt, squish] of [[0, 5], [1, 7], [4, 9]])
        assert.deepEqual(BCN.compressBitmap(source, rt).data, BCN.compressBitmap(source, squish).data);
    for (const mode of [2, 3])
    {
        const transformed = { ...source, data: source.data.slice() };
        for (let p = 0; p < 64; p += 4)
        {
            const [r, g, b, a] = source.data.subarray(p, p + 4);
            const channels = mode === 2 ? [a, g, 0, r] :
                [Math.min(255, Math.round((r - b) / 2 + 128)), Math.min(255, Math.round((-r + 2 * g - b) / 4 + 128)), 0, Math.round((r + 2 * g + b) / 4)];
            transformed.data.set(channels, p);
        }
        assert.deepEqual(BCN.compressBitmap(source, mode).data, BCN.compressBitmap(transformed, 7).data);
    }
});

// The async encode runs on BeCallbackMan, started once for this file as a
// composition would start it: the codec's callback module registered, one
// worker thread, the generic worker entry served by a Node thread.
const workers = { created: 0, terminated: 0 };
BeCallbackMan.RegisterCallbackModule("dds.compress", BCN.BCN_CALLBACK_MODULES["dds.compress"]);
BeCallbackMan.SetThreadCount(1);
BeCallbackMan.SetWorkerModule("callback-man-thread.mjs").SetWorkerFactory(() =>
{
    workers.created++;
    const thread = new Worker(new URL("./fixtures/callback-man-thread.mjs", import.meta.url));
    const listeners = new Map();
    return {
        postMessage: (message, transfer) => thread.postMessage(message, transfer),
        terminate() { workers.terminated++; void thread.terminate(); },
        addEventListener(type, callback) {
            const fn = value => callback(type === "message" ? { data: value } : { error: value, message: String(value) });
            listeners.set(type, fn); thread.on(type, fn);
        },
        removeEventListener(type) { thread.off(type, listeners.get(type)); listeners.delete(type); }
    };
}).Start(true);
after(() => BeCallbackMan.Stop());

test("BeCallbackMan's worker completes the whole bitmap, retains caller input, and stays for the next job", async () =>
{
    const source = packet({ type: T.TEX_TYPE_3D, depth: 3 });
    const encoded = await compressBitmapAsync(source, 8);
    assert.deepEqual(encoded.data, BCN.compressBitmap(source, 8).data);
    assert.ok(source.data.length > 0);
    assert.equal(BeCallbackMan.IsRunningOwnThreads(), true);
    assert.deepEqual(workers, { created: 1, terminated: 0 });
    assert.ok(encoded.encodeTimeMs >= 0);
});

test("Carbon cancellation before and during encoding publishes no partial output", async () =>
{
    for (const before of [true, false])
    {
        const control = new Tr2DxtCompressControl();
        const input = new Uint8Array(512 * 512 * 4).fill(123), output = new Uint8Array(512 * 512).fill(29);
        // Before the call Carbon reads an unwritten flag and frees data its queued job reads; a cancel that removes the
        // queued job reads the same unwritten flag (Tr2DxtCompressor.cpp:935-943, :1033-1066, CallbackMan.cpp:179-187;
        // Carbon known defect CE-470): both resolve false. A job already running is waited for by Carbon (:161-175);
        // ours cannot block on the worker, and BeCallbackMan.Cancel drops its answer, so that also resolves false.
        if (before) control.Cancel();
        const promise = Tr2DxtCompressor.Tr2DxtCompressSurfaceAsync(7, input, 512, 512, output, 2048, control, 0);
        if (!before) control.Cancel();
        assert.equal(await promise, false);
        assert.equal(control.IsDone(), true);
        assert.equal(control.IsCanceling(), true);
        assert.ok(output.every(value => value === 29));
        // A running encode finishes and its result is dropped; the shared worker is never terminated.
        assert.equal(workers.terminated, 0);
    }
});

test("HostBitmap facade publishes corrected DXT3/BC2 output only on worker success", async () =>
{
    const source = new Tr2HostBitmap();
    const d = packet().description;
    source.CreateFromBitmapDimensions(BitmapDimensions.create__AllFields(d.type, d.format, d.width, d.height, d.depth, d.mipCount, d.arraySize));
    source.GetRawData().set(packet().data);
    let published = null;
    // Carbon ignores what CreateFromHostBitmap answers and returns true (Tr2HostBitmap.cpp:555-557).
    const output = { CreateFromHostBitmap(bitmap) { published = bitmap; return false; } };
    assert.equal(await source.Compress(6, 2, output), true);
    assert.equal(published.GetFormat(), 74);
    const previous = published;
    // Carbon refuses a mode past TR2DXT_COMPRESS_COUNT before encoding (Tr2HostBitmap.cpp:514); nothing is published.
    assert.equal(await source.Compress(99, 2, output), false);
    assert.equal(published, previous);
});

test("pipeline awaits compression before following steps consume BC bytes", async () =>
{
    const source = new HostBitmap();
    source.Create(7, 5, 1, 28);
    const load = new Tr2TexturePipelineStepLoad(); load.path = "res:/colour.dds";
    const step = new Tr2TexturePipelineStepCompress(); step.format = 71;
    let observed = 0;
    const pipeline = new Tr2TexturePipeline();
    pipeline.steps.push(load, step, { Execute(bitmap) { observed = bitmap.GetFormat(); return true; } });
    assert.equal(await pipeline.Execute(new HostBitmap(), new Map([[load.path, source]])), true);
    assert.equal(observed, 71);
});

test("role policy picks the encoder and requires an allowed output format", () =>
{
    const request = { enabled: true, role: "colour",
        policy: { texture2D: ["bc1-rgba-unorm", "bc3-rgba-unorm", "bc4-r-unorm", "bc5-rg-unorm"], texture3D: [], unaligned: false } };
    const choose = TriTextureRes.chooseLoadCompression;
    const aligned = overrides => packet({ width:8, height:8, ...overrides });
    for (const role of ["lookup", "ramp", "ui", "flow", "data", null])
        assert.equal(choose(aligned(), { ...request, role }).mode, null);
    for (const format of [2, 41, 56, 54, 81, 84])
        assert.equal(choose(aligned({format}), request).mode, null);
    assert.equal(choose(aligned({format:61}), {...request,role:"roughness"}).mode,8);
    // Identical single-channel volume storage: shader role alone separates them.
    const scalarVolume = aligned({format:61,type:T.TEX_TYPE_3D,depth:3});
    assert.equal(choose(scalarVolume, {...request,role:"density"}).reason,"bc4-r-unorm:not-allowed");
    assert.equal(choose(scalarVolume, {...request,role:"density",policy:{...request.policy,texture3D:["bc4-r-unorm"]}}).mode,8);
    assert.equal(choose(scalarVolume, {...request,role:"lookup"}).reason,"excluded-role:lookup");
    assert.equal(choose(scalarVolume, {...request,role:null}).reason,"unknown-texture-role");
    assert.equal(choose(aligned({format:49}), {...request,role:"normal"}).mode,9);
    assert.equal(choose(aligned(), request).mode,7);
    const opaque = aligned(); for (let i=3;i<opaque.data.length;i+=4) opaque.data[i]=255;
    assert.equal(choose(opaque, request).mode,5);
    assert.equal(choose(aligned(), {...request,policy:null}).reason,"no-compressed-formats-configured");
    assert.equal(choose(packet(), request).reason,"unaligned-sizes-not-allowed");
    assert.equal(choose(packet(), {...request,policy:{...request.policy,unaligned:true}}).mode,7);
    assert.equal(choose(aligned(), {...request,policy:{...request.policy,texture2D:[]}}).reason,"bc3-rgba-unorm:not-allowed");
    const bc7 = {...request,policy:{...request.policy,texture2D:[...request.policy.texture2D,"bc7-rgba-unorm","bc7-rgba-unorm-srgb"]}};
    assert.equal(choose(opaque, bc7).mode, BCN.CJS_COMPRESS_BC7, "opaque colour takes BC7 where it is allowed");
    assert.equal(choose(aligned(), bc7).mode, 7, "colour with alpha keeps BC3");
    assert.equal(choose(aligned({format:87}), {...bc7,role:"pack"}).mode, BCN.CJS_COMPRESS_BC7, "a four-channel pack takes BC7");
    assert.equal(choose(aligned({format:87}), {...request,role:"pack"}).reason, "bc7-rgba-unorm:not-allowed");
});

test("BC7 encodes legal modes deterministically, decoded by our decoder", () =>
{
    for (const [ width, height ] of [ [ 16, 12 ], [ 7, 5 ] ])
    for (const alpha of [ false, true ])
    {
        const data = new Uint8Array(width * height * 4);
        // Every BC7 mode fits a line per subset, so each block's colours lie on one.
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++)
            data.set([ 20 + (x + y) * 8, 40 + (x + y) * 6, 230 - (x + y) * 8, alpha ? 40 + (x + y) * 7 : 255 ], (y * width + x) * 4);
        const source = { description: { type: T.TEX_TYPE_2D, width, height, depth: 1, mipCount: 1, arraySize: 1, format: 28 }, data, metadata: {} };
        const encoded = BCN.compressBitmap(source, BCN.CJS_COMPRESS_BC7);
        assert.equal(encoded.description.format, 98);
        assert.deepEqual(BCN.compressBitmap(source, BCN.CJS_COMPRESS_BC7).data, encoded.data, "deterministic");
        for (let i = 0; i < encoded.data.length; i += 16)
        {
            const first = encoded.data[i], mode = 31 - Math.clz32(first & -first);
            assert.ok((alpha ? [ 5, 6, 7 ] : [ 1, 6 ]).includes(mode), `block ${i / 16} uses mode ${mode}`);
        }
        const decoded = BCN.decodeBlockSlice(encoded.data, { pixelFormat: "bc7-rgba-unorm", width, height });
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += (data[i] - decoded[i]) ** 2;
        const psnr = 10 * Math.log10(65025 / (sum / data.length));
        assert.ok(psnr > 40, `${width}x${height} ${alpha ? "alpha" : "opaque"}: ${psnr.toFixed(2)} dB`);
    }
    assert.equal(BCN.compressionPixelFormat(BCN.CJS_COMPRESS_BC7, true), 99);
});

test("native R16 UNORM DDS retains exact bytes and malformed optional metadata is ignored", () =>
{
    const source = packet({width:7,height:5,format:56,mipCount:3,arraySize:2});
    const bytes = new Uint8Array(148 + source.data.length), view = new DataView(bytes.buffer);
    for (const [offset,value] of [[0,0x20534444],[4,124],[8,0x2100f],[12,5],[16,7],[20,14],[28,3],
        [76,32],[80,4],[84,0x30315844],[108,0x401008],[128,56],[132,3],[140,2]]) view.setUint32(offset,value,true);
    bytes.set(source.data,148);
    const restored = DDS.read(bytes,{emit:"bitmap"});
    assert.deepEqual(restored.description,source.description);
    assert.deepEqual(restored.data,source.data);
    assert.equal(DDS.inspect(bytes).pixelFormat,"r16unorm");
    assert.throws(()=>DDS.read(bytes,{emit:"rgba"}));
    const encoded = BCN.compressBitmap(packet(),5), saved = DDS.write(encoded);
    const metadataOffset = 128 + encoded.data.length;
    new DataView(saved.buffer).setUint32(metadataOffset + 20,0xffffffff,true);
    const withoutMetadata = DDS.read(saved,{emit:"bitmap"});
    assert.deepEqual(withoutMetadata.data,encoded.data);
    assert.deepEqual(withoutMetadata.metadata.metadata,[]);
});

test("pitched RT output leaves padding intact and rejects incomplete input transactionally", () =>
{
    const input = new Uint8Array(5*5*4).fill(213), output = new Uint8Array(80).fill(37);
    assert.equal(Tr2DxtCompressor.Tr2DxtCompressSurface(1,input,5,5,output,48,false,2),true);
    assert.ok(output.subarray(32,48).every(x=>x===37));
    const before = output.slice();
    // Carbon reads the input unchecked (Tr2DxtCompressor.cpp:832-920 takes no input size); the encoder refuses a
    // short input before writing, and nothing is published.
    assert.throws(()=>Tr2DxtCompressor.Tr2DxtCompressSurface(1,input.subarray(0,20),5,5,output,48,false,2),RangeError);
    assert.deepEqual(output,before);
    // Carbon's switches: an unknown quality is range fit (cpp:843-862), a mode past the enum answers false (cpp:917-918).
    assert.equal(Tr2DxtCompressor.Tr2DxtCompressSurface(1,input,5,5,output,48,false,7),true);
    assert.equal(Tr2DxtCompressor.Tr2DxtCompressSurface(99,input,5,5,output,48,false,2),false);
    // A cancel already set: the encoder returns before its first block row (cpp:684-689) and the switch still answers
    // true (cpp:920), so nothing is written; a mode past the enum answers false whatever the cancel (cpp:917-918).
    const beforeCancel = output.slice();
    assert.equal(Tr2DxtCompressor.Tr2DxtCompressSurface(1,input,5,5,output,48,true,2),true);
    assert.deepEqual(output,beforeCancel);
    assert.equal(Tr2DxtCompressor.Tr2DxtCompressSurface(99,input,5,5,output,48,true,2),false);
});

test("unsigned high-bit extents terminate mip counting and reject insufficient storage", () =>
{
    const description = {type:T.TEX_TYPE_2D,width:0x80000000,height:1,depth:1,arraySize:1,mipCount:0,format:61};
    const dimensions = BitmapDimensions.create__AllFields(description.type, description.format, description.width, description.height, description.depth, description.mipCount, description.arraySize);
    assert.equal(dimensions.GetTrueMipCount(),32);
    assert.equal(dimensions.GetMipWidth(0),0x80000000);
    assert.throws(()=>BCN.compressBitmap({description,data:new Uint8Array(1)},8),/storage/);
    assert.throws(()=>DDS.write({description:{...description,format:80},data:new Uint8Array(1)}),/storage/);
});

test("load hook snapshots LOAD settings, bypasses raw images, and publishes paired diagnostics", async t =>
{
    const original = TriTextureRes.compressUncompressedTextures;
    t.after(() => { TriTextureRes.compressUncompressedTextures = original; });
    const logged = [];
    const echo = (channel, _type, _userData, message) => logged.push(`${channel.facility}/${channel.object}: ${message}`);
    CcpLog.RegisterLogEcho(echo);
    t.after(() => CcpLog.UnregisterLogEcho(echo));
    const loaders = new Map([["dds", TriTextureRes.readImageResource]]);
    let release;
    const resource = new TriTextureRes(); resourceIdentityFixture(resource, "res:/colour.dds", "dds");
    const context = { resource, path: "res:/colour.dds", resMan: { ReadFormatOnce() { return new Promise(resolve=>{release=resolve;}); } } };
    context.textureRole = "colour";
    const releasePolicy = TriTextureRes.configureLoadCompression(context.resMan,
      { texture2D: ["bc3-rgba-unorm"], texture3D: [], unaligned: false });
    t.after(releasePolicy);
    TriTextureRes.compressUncompressedTextures = true;
    const pending = loaders.get("dds")(new Uint8Array(),context);
    TriTextureRes.compressUncompressedTextures = false;
    release(packet({width:8,height:8}));
    const bitmap = await pending;
    assert.equal(bitmap.GetFormat(),77); assert.equal(bitmap.compression.requested,true);
    assert.ok(logged.some(line => /^trinity\/Main: Compressed 'res:\/colour\.dds' on load: mode 7, format 28 to 77, \d+ to \d+ bytes in [\d.e+-]+ ms$/u.test(line)), "the compression is logged on trinity/Main");
    resource.CreateFromHostBitmap(bitmap);
    assert.equal(resource.compression.outputFormat,resource.format);
    const raw = new Tr2ImageRes(); resourceIdentityFixture(raw, "res:/colour.dds", "dds");
    TriTextureRes.compressUncompressedTextures = true;
    const uncompressed = await loaders.get("dds")(new Uint8Array(), {...context,resource:raw,resMan:{ReadFormatOnce:async()=>packet()}});
    assert.equal(uncompressed.GetFormat(),28); assert.equal(uncompressed.compression,undefined);
});

test("with no workers, the same callback module runs the encode through Update on this thread", async () =>
{
    const man = new BlueCallbackMan();
    man.RegisterCallbackModule("dds.compress", BCN.BCN_CALLBACK_MODULES["dds.compress"]);
    man.Start(false);
    assert.equal(man.IsRunningOwnThreads(), false);
    const source = packet();
    const job = man.Add__Name("dds.compress", { kind: "bitmap", packet: source, format: 7, options: {} });
    while (man.Update());
    const encoded = await job;
    assert.deepEqual(encoded.data, BCN.compressBitmap(source, 7).data);
    // The slot frees after the job settles; the owner is told, as resMan is.
    man.SetSlotFreeCallback(() => man.Update());
    const bc7Job = man.Add__Name("dds.compress", { kind: "bitmap", packet: source, format: BCN.CJS_COMPRESS_BC7, options: {} });
    while (man.Update());
    assert.deepEqual((await bc7Job).data, BCN.compressBitmap(source, BCN.CJS_COMPRESS_BC7).data, "BC7 runs on the same callback module");
});
