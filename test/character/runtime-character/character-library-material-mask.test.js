import test from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { CjsCharacterLibrary, CjsCharacterLibraryManager, CjsCharacterTexture } from "../../../npm/dist/character/index.js";
import { blue } from "../../../npm/dist/blue/index.js";
import { ImageIO } from "../../../npm/dist/resource/imageio/ImageIO.js";
import { CjsPngFormat } from "../../../npm/dist/resource/formats/png/CjsPngFormat.js";
import { TriTextureRes } from "../../../npm/dist/trinity/resources/texture/TriTextureRes.js";
import { crc32 } from "../../../npm/dist/global/utils/checksum.js";

ImageIO.registerImageHandler(CjsPngFormat);

/** A valid PNG chunk, including its CRC. */
function Chunk(name, data)
{
    const bytes = Buffer.alloc(data.length + 12);
    bytes.writeUInt32BE(data.length);
    bytes.write(name, 4, 4, "ascii");
    bytes.set(data, 8);
    bytes.writeUInt32BE(crc32(bytes.subarray(4, -4)) >>> 0, bytes.length - 4);
    return bytes;
}

/** Native-channel PNG with optional pre-IDAT atlas metadata and unfiltered rows. */
function Png(type, rows, { width = 3, depth = 8, cutout = null } = {})
{
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width);
    header.writeUInt32BE(rows.length, 4);
    header[8] = depth;
    header[9] = type;
    const chunks = [ Chunk("IHDR", header) ];
    if (cutout)
    {
        const offset = Buffer.alloc(9), size = Buffer.alloc(9);
        offset.writeInt32BE(cutout[0]); offset.writeInt32BE(cutout[1], 4);
        size.writeUInt32BE(cutout[2]); size.writeUInt32BE(cutout[3], 4);
        chunks.push(Chunk("oFFs", offset), Chunk("pHYs", size));
    }
    chunks.push(Chunk("IDAT", deflateSync(Buffer.concat(rows.map(row => Buffer.from([ 0, ...row ]))))), Chunk("IEND", Buffer.alloc(0)));
    return Buffer.concat([ Buffer.from([ 137, 80, 78, 71, 13, 10, 26, 10 ]), ...chunks ]);
}

/** Real image decoding with source reads counted and render resource access forbidden. */
function Manager(t, images)
{
    const asked = [];
    t.mock.method(blue.resMan, "ReadResource", async path =>
    {
        asked.push(path);
        if (images[path] instanceof Error) throw images[path];
        return images[path];
    });
    t.mock.method(blue.resMan, "GetResource", () => { throw new Error("Colour lookup created a render resource"); });
    t.mock.method(blue.resMan, "Ready", () => { throw new Error("Colour lookup waited on a render resource"); });
    return { manager: new CjsCharacterLibraryManager(new CjsCharacterLibrary()), asked };
}

const ZONE = "res:/test/colorize_head_z.png", DETAIL = "res:/test/colorize_body_l.png";
const grey = Png(0, [ [ 0, 0, 0 ], [ 0, 0, 0 ] ]);
const white = Png(6, [ [ 255, 255, 255, 255 ] ], { width: 1 });
const blueZone = Png(6, [ [ 0, 0, 255, 255 ] ], { width: 1 });

test("zone lookup shares concurrent CPU decode and returns independent cached area lists", async t =>
{
    const { manager, asked } = Manager(t, { [ZONE]: grey });
    const [ first, second ] = await Promise.all([ manager.FetchMaterialMaskAreas__Zone(ZONE), manager.FetchMaterialMaskAreas__Zone(ZONE) ]);
    assert.deepEqual(first, [ 1 ]);
    assert.deepEqual(second, [ 1 ]);
    assert.notEqual(first, second);
    first.push(3);
    assert.deepEqual(await manager.FetchMaterialMaskAreas__Zone(ZONE), [ 1 ]);
    assert.deepEqual(asked, [ ZONE ]);
});

test("detail and zone CPU images retain pair caching", async t =>
{
    const { manager, asked } = Manager(t, { [ZONE]: blueZone, [DETAIL]: white });
    assert.deepEqual(await manager.FetchMaterialMaskAreas(DETAIL, ZONE), [ 3 ]);
    assert.deepEqual(await manager.FetchMaterialMaskAreas(DETAIL, ZONE), [ 3 ]);
    assert.deepEqual(asked.sort(), [ DETAIL, ZONE ].sort());
});

test("empty area and malformed-image failures are not retained", async t =>
{
    const images = { [ZONE]: Png(6, [ [ 0, 0, 0, 0 ] ], { width: 1 }) };
    const { manager, asked } = Manager(t, images);
    await assert.rejects(manager.FetchMaterialMaskAreas__Zone(ZONE), /Zone selects no colour area/u);
    images[ZONE] = Uint8Array.of(1, 2, 3);
    await assert.rejects(manager.FetchMaterialMaskAreas__Zone(ZONE), error =>
        error.code === "CJS_RESOURCE_IMAGE_READ_FAILED" && error.message.includes(ZONE) && error.cause instanceof Error);
    images[ZONE] = grey;
    assert.deepEqual(await manager.FetchMaterialMaskAreas__Zone(ZONE), [ 1 ]);
    assert.equal(asked.length, 3);
});

test("source failures and decoder cancellation retain their identity and can be retried", async t =>
{
    const failure = new Error("source unavailable"), images = { [ZONE]: failure };
    const { manager } = Manager(t, images);
    await assert.rejects(manager.FetchMaterialMaskAreas__Zone(ZONE), error => error === failure);
    images[ZONE] = grey;
    const abort = new Error("cancelled"); abort.name = "AbortError";
    const original = ImageIO.readImageAsync;
    const read = t.mock.method(ImageIO, "readImageAsync", async () => { throw abort; });
    await assert.rejects(manager.FetchMaterialMaskAreas__Zone(ZONE), error => error === abort);
    read.mock.mockImplementation(original);
    assert.deepEqual(await manager.FetchMaterialMaskAreas__Zone(ZONE), [ 1 ]);
});

test("non-OK image results preserve the image error code, path and cause", async t =>
{
    const { manager } = Manager(t, { [ZONE]: grey });
    t.mock.method(ImageIO, "readImageAsync", async () => ({ IsOk: () => false, GetErrorMessage: () => "unsupported image" }));
    await assert.rejects(manager.FetchMaterialMaskAreas__Zone(ZONE), error =>
        error.code === "CJS_RESOURCE_IMAGE_READ_FAILED" && error.message === ZONE + ": unsupported image" && error.cause.message === "unsupported image");
});

/** Compare outcomes, retaining existing unsupported-format and cutout errors. */
async function Outcome(read)
{
    try { return { value: await read() }; }
    catch (error) { return { error: error.message, code: error.code }; }
}

/** Existing render-resource CPU decode/adoption, with device creation deferred until bind. */
async function Baseline(bytes, path)
{
    const resource = new TriTextureRes();
    resource.GetPath = () => path;
    const bitmap = await TriTextureRes.readImageResource(bytes, { resource, path, resMan: blue.resMan });
    assert.equal(resource.CreateFromHostBitmap(bitmap), true);
    return resource;
}

test("CPU source preserves native channel, cutout and existing 16-bit outcomes of the render path", async t =>
{
    const compression = TriTextureRes.compressUncompressedTextures;
    TriTextureRes.compressUncompressedTextures = false;
    t.after(() => { TriTextureRes.compressUncompressedTextures = compression; });
    const cutout = [ 125000, 250000, 625000, 500000 ];
    const fixtures = [
        grey,
        Png(0, [ [ 0, 42, 84 ], [ 126, 128, 255 ] ], { cutout }),
        Png(4, [ [ 255, 255, 128, 0, 64, 255 ], [ 0, 255, 42, 255, 84, 128 ] ], { cutout }),
        Png(2, [ [ 255, 0, 0, 0, 255, 0, 0, 0, 255 ], [ 0, 0, 0, 255, 255, 255, 128, 64, 32 ] ], { cutout }),
        Png(6, [ [ 255, 0, 0, 255, 0, 255, 0, 0, 0, 0, 255, 128 ] ], { cutout }),
        Png(0, [ [ 0, 0, 255, 255, 128, 0 ] ], { depth: 16 }),
        Png(4, [ [ 255, 255, 255, 255, 128, 0, 0, 0, 64, 0, 128, 0 ] ], { depth: 16 }),
        Png(2, [ new Array(18).fill(255) ], { depth: 16 }),
        Png(6, [ new Array(24).fill(255) ], { depth: 16 }),
        Png(0, [ [ 0, 42, 84 ] ], { cutout: [ 0, 0, 0, 1000000 ] })
    ];
    const images = { [ZONE]: blueZone, [DETAIL]: white };
    Manager(t, images);
    const baselineZone = await Baseline(blueZone, ZONE);
    const baselineDetail = await Baseline(white, DETAIL);
    for (const bytes of fixtures)
    {
        const baseline = await Baseline(bytes, ZONE);
        images[ZONE] = bytes; images[DETAIL] = white;
        let manager = new CjsCharacterLibraryManager(new CjsCharacterLibrary());
        assert.deepEqual(await Outcome(() => manager.FetchMaterialMaskAreas__Zone(ZONE)),
            await Outcome(() => CjsCharacterTexture.areasOfZone(baseline, ZONE)));
        assert.deepEqual(await Outcome(() => manager.FetchMaterialMaskAreas(DETAIL, ZONE)),
            await Outcome(() => CjsCharacterTexture.usedColourAreas(baselineDetail, baseline,
                CjsCharacterTexture.encodingOf(baselineDetail), CjsCharacterTexture.encodingOf(baseline))));
        images[DETAIL] = bytes; images[ZONE] = blueZone;
        manager = new CjsCharacterLibraryManager(new CjsCharacterLibrary());
        assert.deepEqual(await Outcome(() => manager.FetchMaterialMaskAreas(DETAIL, ZONE)),
            await Outcome(() => CjsCharacterTexture.usedColourAreas(baseline, baselineZone,
                CjsCharacterTexture.encodingOf(baseline), CjsCharacterTexture.encodingOf(baselineZone))));
    }
});
