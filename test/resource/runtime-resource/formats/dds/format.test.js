import assert from "node:assert/strict";
import test from "node:test";
import { CjsDdsFormat } from "../../../../../src/resource/formats/dds/index.js";
import * as CjsDdsFormatModule from "../../../../../src/resource/formats/dds/index.js";
import { HostBitmap, ImageIOResult, Metadata } from "../../../../../src/resource/imageio/index.js";
import { PixelFormat } from "../../../../../src/resource/consts/pixelFormat.js";
import { TextureType } from "../../../../../src/resource/consts/textureType.js";

test("exports CjsDdsFormat by name only, with no default", () =>
{
    assert.equal("default" in CjsDdsFormatModule, false);
    assert.deepEqual(CjsDdsFormat.extensions, [ ".dds" ]);
});

test("inspects dds dimensions and compressed support variant", () =>
{
    const bytes = makeDdsHeader(64, 32, "DXT1", new Uint8Array(1024));
    const info = CjsDdsFormat.inspect(bytes);
    const support = CjsDdsFormat.getSupport(bytes);

    assert.equal(CjsDdsFormat.is(null, bytes), true);
    assert.equal("payloadType" in info, false);
    assert.equal(info.width, 64);
    assert.equal(info.height, 32);
    assert.equal(info.fourCc, "DXT1");
    assert.equal(info.pixelFormat, "bc1-rgba-unorm");
    assert.equal(support.outputs[0].output, "texture");
    assert.equal(support.outputs[0].supported, true);
});

test("emits compressed dds texture payload", () =>
{
    const bytes = makeDdsHeader(4, 4, "DXT1", [ 1, 2, 3, 4, 5, 6, 7, 8 ]);
    const texture = CjsDdsFormat.read(bytes, { emit: "texture" });

    assert.equal("payloadType" in texture, false);
    assert.equal(texture.pixelFormat, "bc1-rgba-unorm");
    assert.equal(texture.isCompressed, true);
    assert.equal(texture.mipCount, 1);
    assert.equal(texture.dataBytes, 8);
    assert.equal(texture.expectedDataBytes, 8);
    assert.equal(texture.isDataComplete, true);
    assert.equal(texture.missingDataBytes, 0);
    assert.equal(texture.extraDataBytes, 0);
    assert.equal(texture.subresources.length, 1);
    assert.equal(texture.subresources[0].byteLength, 8);
    assert.deepEqual(Array.from(texture.data), [ 1, 2, 3, 4, 5, 6, 7, 8 ]);
});

test("reports expected and missing DDS texture data bytes during inspection", () =>
{
    const bytes = makeDdsHeader(8, 8, "DXT1", new Uint8Array(8));
    const info = CjsDdsFormat.inspect(bytes);
    const support = CjsDdsFormat.getSupport(bytes);

    assert.equal(info.dataBytes, 8);
    assert.equal(info.expectedDataBytes, 32);
    assert.equal(info.isDataComplete, false);
    assert.equal(info.missingDataBytes, 24);
    assert.equal(info.extraDataBytes, 0);
    assert.equal(support.supported, true, "the default raw output remains usable");
    assert.equal(support.preferredOutput, "raw");
    assert.equal(support.outputs.find((variant) => variant.output === "texture").supported, false);
    assert.match(support.outputs.find((variant) => variant.output === "texture").reason, /truncated/u);
    assert.equal(support.outputs.find((variant) => variant.output === "rgba").supported, false);
    assert.equal(support.outputs.find((variant) => variant.output === "raw").supported, true);
    assert.throws(() => CjsDdsFormat.read(bytes, { emit: "texture" }), (error) =>
    {
        assert.equal(error.code, "CJS_FORMAT_TRUNCATED");
        assert.equal(error.expectedDataBytes, 32);
        assert.equal(error.dataBytes, 8);
        assert.equal(error.missingDataBytes, 24);
        return true;
    });
});

test("emits DX10 cube-array texture subresource face metadata", () =>
{
    const bytes = makeDx10DdsHeader(4, 4, 71, new Uint8Array(12 * 8), {
        arraySize: 2,
        caps2: 0xfe00
    });
    const texture = CjsDdsFormat.read(bytes, { emit: "texture" });

    assert.equal(texture.dimension, "cube");
    assert.equal(texture.faces, 6);
    assert.deepEqual(texture.cubeFaces, [
        "positive-x",
        "negative-x",
        "positive-y",
        "negative-y",
        "positive-z",
        "negative-z"
    ]);
    assert.equal(texture.isCubeComplete, true);
    assert.equal(texture.arraySize, 2);
    assert.equal(texture.subresources.length, 12);
    assert.deepEqual(texture.subresources[0], {
        mip: 0,
        layer: 0,
        arrayIndex: 0,
        face: 0,
        offset: 0,
        byteLength: 8,
        rowPitch: 8,
        slicePitch: 8,
        width: 4,
        height: 4,
        depth: 1
    });
    assert.deepEqual(texture.subresources.slice(4, 8).map((entry) => [ entry.arrayIndex, entry.face, entry.layer ]), [
        [ 0, 4, 4 ],
        [ 0, 5, 5 ],
        [ 1, 0, 6 ],
        [ 1, 1, 7 ]
    ]);
});

test("decodes and asynchronously verifies a BC1 block as canonical RGBA", async () =>
{
    const bytes = makeDdsHeader(4, 4, "DXT1", [ 0x00, 0xf8, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00 ]);
    const rgba = CjsDdsFormat.read(bytes, { emit: "rgba" });
    const support = CjsDdsFormat.getSupport(bytes);
    const verified = await CjsDdsFormat.verifySupport(bytes, { emit: "rgba" });

    assert.equal("payloadType" in rgba, false);
    assert.equal(rgba.strideBytes, 16);
    assert.equal(rgba.origin, "top-left");
    assert.deepEqual(Array.from(rgba.data.slice(0, 4)), [ 255, 0, 0, 255 ]);
    assert.equal(support.outputs.find((variant) => variant.output === "rgba").supported, true);
    assert.equal(support.verified, false);
    assert.equal(verified.output, "rgba");
    assert.equal(verified.supported, true);
    assert.equal(verified.verified, true);
});

test("decodes BC2 and BC3 alpha blocks to canonical RGBA", () =>
{
    const bc2 = CjsDdsFormat.read(makeDdsHeader(4, 4, "DXT3", [
        0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff,
        0x00, 0xf8, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00
    ]), { emit: "rgba" });
    const bc3 = CjsDdsFormat.read(makeDdsHeader(4, 4, "DXT5", [
        0xff, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
        0x00, 0xf8, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00
    ]), { emit: "rgba" });

    assert.deepEqual(Array.from(bc2.data.slice(0, 4)), [ 255, 0, 0, 255 ]);
    assert.deepEqual(Array.from(bc3.data.slice(0, 4)), [ 255, 0, 0, 255 ]);
});

test("decodes BC4 and BC5 channel blocks to canonical RGBA", () =>
{
    const bc4 = CjsDdsFormat.read(makeDdsHeader(4, 4, "ATI1", [
        255, 0, 0, 0, 0, 0, 0, 0
    ]), { emit: "rgba" });
    const bc5 = CjsDdsFormat.read(makeDdsHeader(4, 4, "ATI2", [
        255, 0, 0, 0, 0, 0, 0, 0,
        0, 255, 0, 0, 0, 0, 0, 0
    ]), { emit: "rgba" });

    assert.deepEqual(Array.from(bc4.data.slice(0, 4)), [ 255, 255, 255, 255 ]);
    assert.deepEqual(Array.from(bc5.data.slice(0, 4)), [ 255, 0, 0, 255 ]);
});

test("decodes DX10 half-float HDR DDS to canonical float RGBA", () =>
{
    const payload = new Uint8Array(8);
    writeU16LE(payload, 0, 0x3c00);
    writeU16LE(payload, 2, 0x3800);
    writeU16LE(payload, 4, 0x0000);
    writeU16LE(payload, 6, 0x4000);
    const bytes = makeDx10DdsHeader(1, 1, 10, payload);
    const rgba = CjsDdsFormat.read(bytes, { emit: "rgba" });

    assert.equal(rgba.pixelFormat, "rgba32float");
    assert.equal(rgba.colorSpace, "linear");
    assert.ok(rgba.data instanceof Float32Array);
    assert.deepEqual(Array.from(rgba.data), [ 1, 0.5, 0, 2 ]);
});

test("decodes the legacy A32B32G32R32F DDS float fourCC", () =>
{
    const payload = new Uint8Array(16);
    new DataView(payload.buffer).setFloat32(0, 2, true);
    new DataView(payload.buffer).setFloat32(4, 1, true);
    new DataView(payload.buffer).setFloat32(8, 0.5, true);
    new DataView(payload.buffer).setFloat32(12, 1, true);
    const rgba = CjsDdsFormat.read(makeLegacyFourCcDdsHeader(1, 1, 116, payload), { emit: "rgba" });

    assert.equal(rgba.pixelFormat, "rgba32float");
    assert.deepEqual(Array.from(rgba.data), [ 2, 1, 0.5, 1 ]);
});

test("decodes the one- and two-channel legacy float fourCCs", () =>
{
    // Only 113 and 116 were mapped, so A16B16G16R16F and A32B32G32R32F loaded
    // while their narrower siblings reported an unrecognized format. Found on
    // an R32F gradient in EVE's own art, 2026-08-16.
    const single = new Uint8Array(4);
    new DataView(single.buffer).setFloat32(0, -89.5, true);
    const r32 = CjsDdsFormat.read(makeLegacyFourCcDdsHeader(1, 1, 114, single), { emit: "rgba" });

    assert.equal(CjsDdsFormat.inspect(makeLegacyFourCcDdsHeader(1, 1, 114, single)).pixelFormat, "r32float");
    // One channel broadcasts to RGB with an opaque alpha, as r16float already did.
    assert.deepEqual(Array.from(r32.data), [ -89.5, -89.5, -89.5, 1 ]);

    // Half precision, which shares its decode with the DX10 header path.
    const half = Uint8Array.from([ 0x00, 0x3c, 0x00, 0xc0 ]);

    assert.equal(CjsDdsFormat.inspect(makeLegacyFourCcDdsHeader(1, 1, 111, half.subarray(0, 2))).pixelFormat, "r16float");

    // G16R16F (112) and G32R32F (115) are not in s_ddsFormats, so the reader refuses them, as Carbon's does
    // (Tr2DdsHandler.cpp:389-401, :407-424).
    for (const code of [ 112, 115 ])
    {
        const bytes = makeLegacyFourCcDdsHeader(1, 1, code, new Uint8Array(8));
        assert.equal(CjsDdsFormat.inspect(bytes).pixelFormat, "");
        assert.throws(() => CjsDdsFormat.read(bytes, { emit: "rgba" }));
    }
});

test("a legacy float fourCC is a number, not four characters", () =>
{
    // The trap that hid this: DDPF_FOURCC is set and the field reads 114, which
    // as text is "r\0\0\0" and matches no character code at all.
    const bytes = makeLegacyFourCcDdsHeader(1, 1, 114, new Uint8Array(4));
    const support = CjsDdsFormat.getSupport(bytes);

    assert.equal(CjsDdsFormat.inspect(bytes).fourCcCode, 114);
    assert.equal(support.outputs.find(variant => variant.output === "texture").supported, true);
});

test("decodes unsigned BC6H to canonical float RGBA", () =>
{
    const bytes = makeDx10DdsHeader(4, 4, 95, makeBc6hMode11Block(0x200, 0x200));
    const support = CjsDdsFormat.getSupport(bytes);
    const rgba = CjsDdsFormat.read(bytes, { emit: "rgba" });

    assert.equal(support.outputs.find((variant) => variant.output === "texture").supported, true);
    assert.equal(support.outputs.find((variant) => variant.output === "rgba").supported, true);
    assert.equal(support.outputs.find((variant) => variant.output === "texture").passthrough, false);
    assert.equal(CjsDdsFormat.inspect(bytes).nativeTextureOnly, false);
    assert.equal(rgba.pixelFormat, "rgba32float");
    assert.equal(rgba.strideBytes, 64);
    assert.equal(rgba.colorSpace, "linear");
    assert.ok(rgba.data instanceof Float32Array);
    assert.deepEqual(Array.from(rgba.data.slice(0, 4)), [ 1.5146484375, 1.5146484375, 1.5146484375, 1 ]);
});

test("decodes signed BC6H negative HDR values", () =>
{
    const bytes = makeDx10DdsHeader(4, 4, 96, makeBc6hMode11Block(0x300, 0x300));
    const rgba = CjsDdsFormat.read(bytes, { emit: "rgba" });

    assert.equal(CjsDdsFormat.inspect(bytes).pixelFormat, "bc6h-rgb-float");
    assert.deepEqual(Array.from(rgba.data.slice(0, 4)), [ -1.5302734375, -1.5302734375, -1.5302734375, 1 ]);
});

test("decodes BC6H endpoint interpolation and anchor-shortened indices", () =>
{
    const bytes = makeDx10DdsHeader(4, 4, 95, makeBc6hMode11Block(0, 0x3ff, [ 0, 15 ]));
    const rgba = CjsDdsFormat.read(bytes, { emit: "rgba" });

    assert.deepEqual(Array.from(rgba.data.slice(0, 4)), [ 0, 0, 0, 1 ]);
    assert.deepEqual(Array.from(rgba.data.slice(4, 8)), [ 65504, 65504, 65504, 1 ]);
});

test("recognizes all fourteen BC6H modes and reserved opaque-black modes", () =>
{
    const validModes = [ 0x00, 0x01, 0x02, 0x06, 0x0a, 0x0e, 0x12, 0x16, 0x1a, 0x1e, 0x03, 0x07, 0x0b, 0x0f ];
    const reservedModes = [ 0x13, 0x17, 0x1b, 0x1f ];

    for (const mode of [ ...validModes, ...reservedModes ])
    {
        const block = new Uint8Array(16);
        block[0] = mode;
        const rgba = CjsDdsFormat.read(makeDx10DdsHeader(4, 4, 95, block), { emit: "rgba" });
        for (let pixel = 0; pixel < 16; pixel++)
        {
            assert.deepEqual(Array.from(rgba.data.slice(pixel * 4, pixel * 4 + 4)), [ 0, 0, 0, 1 ], `BC6H mode 0x${mode.toString(16)}`);
        }
    }
});

test("decodes BC7 to canonical RGBA without requiring Node Buffer", () =>
{
    const bytes = makeDx10DdsHeader(4, 4, 98, new Uint8Array([
        0xc0, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x7f,
        0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00
    ]));
    const previousBuffer = globalThis.Buffer;
    globalThis.Buffer = undefined;

    try
    {
        const support = CjsDdsFormat.getSupport(bytes);
        const rgba = CjsDdsFormat.read(bytes, { emit: "rgba" });

        assert.equal(CjsDdsFormat.inspect(bytes).pixelFormat, "bc7-rgba-unorm");
        assert.equal(support.outputs.find((variant) => variant.output === "texture").supported, true);
        assert.equal(support.outputs.find((variant) => variant.output === "rgba").supported, true);
        assert.equal(support.outputs.find((variant) => variant.output === "texture").passthrough, false);
        assert.equal(CjsDdsFormat.inspect(bytes).nativeTextureOnly, false);
        assert.deepEqual(Array.from(rgba.data.slice(0, 4)), [ 254, 254, 254, 254 ]);
    }
    finally
    {
        globalThis.Buffer = previousBuffer;
    }
});

test("decodes all eight BC7 block modes", () =>
{
    for (let mode = 0; mode < 8; mode++)
    {
        const bytes = makeDx10DdsHeader(4, 4, 98, makeSolidBc7Block(mode));
        const rgba = CjsDdsFormat.read(bytes, { emit: "rgba" });

        assert.deepEqual(Array.from(rgba.data), new Array(16 * 4).fill(255), `BC7 mode ${mode}`);
    }
});

test("decodes BC7 partitions, anchor indices, dual indices, and channel rotation", () =>
{
    const partitioned = CjsDdsFormat.read(makeDx10DdsHeader(4, 4, 98, makeBc7Block(7, {
        partition: 17,
        endpoints: [
            [ 31, 0, 0, 31 ],
            [ 31, 0, 0, 31 ],
            [ 0, 31, 0, 31 ],
            [ 0, 31, 0, 31 ]
        ],
        pBits: [ 0, 0, 0, 0 ]
    })), { emit: "rgba" });

    assert.deepEqual(Array.from(partitioned.data.slice(0, 4)), [ 251, 0, 0, 251 ]);
    assert.deepEqual(Array.from(partitioned.data.slice(4, 8)), [ 0, 251, 0, 251 ]);
    assert.deepEqual(Array.from(partitioned.data.slice(7 * 4, 8 * 4)), [ 0, 251, 0, 251 ]);
    assert.deepEqual(Array.from(partitioned.data.slice(8 * 4, 9 * 4)), [ 251, 0, 0, 251 ]);

    const rotated = CjsDdsFormat.read(makeDx10DdsHeader(4, 4, 98, makeBc7Block(4, {
        rotation: 1,
        selection: 1,
        endpoints: [ [ 0, 0, 0, 0 ], [ 31, 0, 0, 63 ] ],
        secondaryIndices: [ 0, 7 ]
    })), { emit: "rgba" });

    assert.deepEqual(Array.from(rotated.data.slice(0, 4)), [ 0, 0, 0, 0 ]);
    assert.deepEqual(Array.from(rotated.data.slice(4, 8)), [ 0, 0, 0, 255 ]);
});

test("decodes the reserved BC7 mode as transparent black", () =>
{
    const rgba = CjsDdsFormat.read(makeDx10DdsHeader(4, 4, 98, new Uint8Array(16)), { emit: "rgba" });
    assert.deepEqual(Array.from(rgba.data), new Array(16 * 4).fill(0));
});

test("decodes every slice of a compressed volume, not just the first", () =>
{
    // Two 4x4 DXT1 blocks: slice 0 opaque red, slice 1 opaque blue. Distinct
    // colours because the bug being guarded against returned a correctly shaped
    // buffer holding the wrong slice, which no length check can catch.
    const red = new Uint8Array([ 0x00, 0xf8, 0x00, 0xf8, 0, 0, 0, 0 ]);
    const blue = new Uint8Array([ 0x1f, 0x00, 0x1f, 0x00, 0, 0, 0, 0 ]);
    const payload = new Uint8Array(16);

    payload.set(red, 0);
    payload.set(blue, 8);

    const rgba = CjsDdsFormat.read(makeVolumeDdsHeader(4, 4, 2, "DXT1", payload), { emit: "rgba" });

    assert.equal(rgba.depth, 2, "depth is reported");
    assert.equal(rgba.isVolume, true);
    assert.equal(rgba.sliceBytes, 4 * 4 * 4);
    assert.equal(rgba.data.length, 4 * 4 * 4 * 2, "the whole volume is decoded");

    assert.deepEqual(Array.from(rgba.data.slice(0, 4)), [ 255, 0, 0, 255 ], "slice 0 is red");
    assert.deepEqual(
        Array.from(rgba.data.slice(rgba.sliceBytes, rgba.sliceBytes + 4)),
        [ 0, 0, 255, 255 ],
        "slice 1 is blue, so it was decoded rather than dropped"
    );
});

test("reports depth 1 for a flat image", () =>
{
    // The companion to the volume case: `depth` is always present, so a caller
    // never has to tell "flat" from "the field is missing".
    const rgba = CjsDdsFormat.read(makeDdsHeader(4, 4, "DXT1", new Uint8Array(8)), { emit: "rgba" });

    assert.equal(rgba.depth, 1);
    assert.equal(rgba.isVolume, false);
    assert.equal(rgba.data.length, 4 * 4 * 4);
});

const BC7_MODES = Object.freeze([
    { subsets: 3, partitionBits: 4, rotationBits: 0, selectionBits: 0, colorBits: 4, alphaBits: 0, endpointPBits: 1, sharedPBits: 0, indexBits: 3, secondaryIndexBits: 0 },
    { subsets: 2, partitionBits: 6, rotationBits: 0, selectionBits: 0, colorBits: 6, alphaBits: 0, endpointPBits: 0, sharedPBits: 1, indexBits: 3, secondaryIndexBits: 0 },
    { subsets: 3, partitionBits: 6, rotationBits: 0, selectionBits: 0, colorBits: 5, alphaBits: 0, endpointPBits: 0, sharedPBits: 0, indexBits: 2, secondaryIndexBits: 0 },
    { subsets: 2, partitionBits: 6, rotationBits: 0, selectionBits: 0, colorBits: 7, alphaBits: 0, endpointPBits: 1, sharedPBits: 0, indexBits: 2, secondaryIndexBits: 0 },
    { subsets: 1, partitionBits: 0, rotationBits: 2, selectionBits: 1, colorBits: 5, alphaBits: 6, endpointPBits: 0, sharedPBits: 0, indexBits: 2, secondaryIndexBits: 3 },
    { subsets: 1, partitionBits: 0, rotationBits: 2, selectionBits: 0, colorBits: 7, alphaBits: 8, endpointPBits: 0, sharedPBits: 0, indexBits: 2, secondaryIndexBits: 2 },
    { subsets: 1, partitionBits: 0, rotationBits: 0, selectionBits: 0, colorBits: 7, alphaBits: 7, endpointPBits: 1, sharedPBits: 0, indexBits: 4, secondaryIndexBits: 0 },
    { subsets: 2, partitionBits: 6, rotationBits: 0, selectionBits: 0, colorBits: 5, alphaBits: 5, endpointPBits: 1, sharedPBits: 0, indexBits: 2, secondaryIndexBits: 0 }
]);

function makeBc6hMode11Block(endpoint0, endpoint1, indices = [])
{
    const bytes = new Uint8Array(16);
    writeBitsAt(bytes, 0, 5, 0x03);
    for (const offset of [ 5, 15, 25 ]) writeBitsAt(bytes, offset, 10, endpoint0);
    for (const offset of [ 35, 45, 55 ]) writeBitsAt(bytes, offset, 10, endpoint1);
    let offset = 65;
    for (let pixel = 0; pixel < 16; pixel++)
    {
        const count = pixel === 0 ? 3 : 4;
        writeBitsAt(bytes, offset, count, indices[pixel] ?? 0);
        offset += count;
    }
    return bytes;
}

function writeBitsAt(bytes, offset, count, value)
{
    for (let bit = 0; bit < count; bit++)
    {
        bytes[(offset + bit) >>> 3] |= ((value >>> bit) & 1) << ((offset + bit) & 7);
    }
}

function makeSolidBc7Block(mode)
{
    const info = BC7_MODES[mode];
    const endpoints = Array.from({ length: info.subsets * 2 }, () => [
        (1 << info.colorBits) - 1,
        (1 << info.colorBits) - 1,
        (1 << info.colorBits) - 1,
        info.alphaBits ? (1 << info.alphaBits) - 1 : 255
    ]);
    return makeBc7Block(mode, { endpoints });
}

function makeBc7Block(mode, options = {})
{
    const info = BC7_MODES[mode];
    const bytes = new Uint8Array(16);
    let offset = 0;
    const write = (value, bitCount) =>
    {
        for (let bit = 0; bit < bitCount; bit++)
        {
            bytes[offset >>> 3] |= ((value >>> bit) & 1) << (offset & 7);
            offset++;
        }
    };

    write(1 << mode, mode + 1);
    write(options.partition ?? 0, info.partitionBits);
    write(options.rotation ?? 0, info.rotationBits);
    write(options.selection ?? 0, info.selectionBits);

    const endpoints = options.endpoints;
    for (let channel = 0; channel < 3; channel++)
    {
        for (const endpoint of endpoints) write(endpoint[channel], info.colorBits);
    }
    if (info.alphaBits)
    {
        for (const endpoint of endpoints) write(endpoint[3], info.alphaBits);
    }

    const pBitCount = info.endpointPBits ? info.subsets * 2 : (info.sharedPBits ? info.subsets : 0);
    for (let i = 0; i < pBitCount; i++) write((options.pBits ?? [])[i] ?? 1, 1);

    if (info.secondaryIndexBits)
    {
        writeSingleSubsetIndices(options.primaryIndices ?? [], info.indexBits, write);
        writeSingleSubsetIndices(options.secondaryIndices ?? [], info.secondaryIndexBits, write);
    }

    assert.ok(offset <= 128, `BC7 mode ${mode} fixture overflowed its block`);
    return bytes;
}

function writeSingleSubsetIndices(indices, bitCount, write)
{
    for (let pixel = 0; pixel < 16; pixel++) write(indices[pixel] ?? 0, bitCount - (pixel === 0 ? 1 : 0));
}

function makeDdsHeader(width, height, fourCc, payload = [])
{
    const bytes = new Uint8Array(128 + payload.length);
    bytes.set([ 0x44, 0x44, 0x53, 0x20 ]);
    writeU32LE(bytes, 4, 124);
    writeU32LE(bytes, 12, height);
    writeU32LE(bytes, 16, width);
    writeU32LE(bytes, 28, 1);
    writeU32LE(bytes, 80, 0x4);
    bytes.set(Array.from(fourCc).map(c => c.charCodeAt(0)), 84);
    bytes.set(payload, 128);
    return bytes;
}

/** A legacy-FourCC DDS carrying Carbon's volume header flag and depth. */
function makeVolumeDdsHeader(width, height, depth, fourCc, payload = [])
{
    const bytes = makeDdsHeader(width, height, fourCc, payload);

    writeU32LE(bytes, 8, 0x00801007);     // DDSD_DEPTH, with caps2 deliberately zero.
    writeU32LE(bytes, 24, depth);

    return bytes;
}

function makeDx10DdsHeader(width, height, dxgiFormat, payload = [], options = {})
{
    const bytes = new Uint8Array(148 + payload.length);
    const mipCount = options.mipCount ?? 1;
    const resourceDimension = options.resourceDimension ?? 3;
    const arraySize = options.arraySize ?? 1;
    const caps2 = options.caps2 ?? 0;

    bytes.set([ 0x44, 0x44, 0x53, 0x20 ]);
    writeU32LE(bytes, 4, 124);
    writeU32LE(bytes, 12, height);
    writeU32LE(bytes, 16, width);
    writeU32LE(bytes, 28, mipCount);
    writeU32LE(bytes, 80, 0x4);
    bytes.set([ 0x44, 0x58, 0x31, 0x30 ], 84);
    writeU32LE(bytes, 112, caps2);
    writeU32LE(bytes, 128, dxgiFormat);
    writeU32LE(bytes, 132, resourceDimension);
    writeU32LE(bytes, 140, arraySize);
    bytes.set(payload, 148);
    return bytes;
}

function makeLegacyFourCcDdsHeader(width, height, fourCcCode, payload = [])
{
    const bytes = new Uint8Array(128 + payload.length);
    bytes.set([ 0x44, 0x44, 0x53, 0x20 ]);
    writeU32LE(bytes, 4, 124);
    writeU32LE(bytes, 12, height);
    writeU32LE(bytes, 16, width);
    writeU32LE(bytes, 28, 1);
    writeU32LE(bytes, 80, 0x4);
    writeU32LE(bytes, 84, fourCcCode);
    bytes.set(payload, 128);
    return bytes;
}

function writeU32LE(bytes, offset, value)
{
    bytes[offset] = value & 0xff;
    bytes[offset + 1] = (value >>> 8) & 0xff;
    bytes[offset + 2] = (value >>> 16) & 0xff;
    bytes[offset + 3] = (value >>> 24) & 0xff;
}

function writeU16LE(bytes, offset, value)
{
    bytes[offset] = value & 0xff;
    bytes[offset + 1] = (value >>> 8) & 0xff;
}

test("reads legacy uncompressed DDS with no alpha channel", () =>
{
    // D3DFMT_X8R8G8B8: DDPF_RGB, no DDPF_ALPHAPIXELS, zero alpha mask. The
    // fourth byte is padding, so it must decode as opaque rather than as
    // alpha (EVE's planet preset textures are authored this way).
    const bgrx = makeLegacyRgbDdsHeader(1, 1, {
        rBitMask: 0x00ff0000,
        gBitMask: 0x0000ff00,
        bBitMask: 0x000000ff,
        aBitMask: 0
    }, [ 0x30, 0x20, 0x10, 0x00 ]);   // stored B, G, R, X

    assert.equal(CjsDdsFormat.inspect(bgrx).pixelFormat, "bgrx8unorm");
    assert.deepEqual(
        Array.from(CjsDdsFormat.read(bgrx, { emit: "rgba" }).data),
        [ 0x10, 0x20, 0x30, 0xff ]
    );

    const rgbx = makeLegacyRgbDdsHeader(1, 1, {
        rBitMask: 0x000000ff,
        gBitMask: 0x0000ff00,
        bBitMask: 0x00ff0000,
        aBitMask: 0
    }, [ 0x10, 0x20, 0x30, 0x00 ]);

    // D3DFMT_X8B8G8R8 is outside s_supportedFormats, so the reader refuses it, as Carbon's does (:407-424).
    assert.equal(CjsDdsFormat.inspect(rgbx).pixelFormat, "");
    assert.throws(() => CjsDdsFormat.read(rgbx, { emit: "rgba" }));
    assert.throws(() => CjsDdsFormat.read(rgbx, { emit: "bitmap" }), /unsupported DDS format/);
});

function makeLegacyRgbDdsHeader(width, height, masks, payload = [])
{
    const bytes = new Uint8Array(128 + payload.length);
    bytes.set([ 0x44, 0x44, 0x53, 0x20 ]);
    writeU32LE(bytes, 4, 124);
    writeU32LE(bytes, 12, height);
    writeU32LE(bytes, 16, width);
    writeU32LE(bytes, 28, 1);
    writeU32LE(bytes, 76, 32);
    writeU32LE(bytes, 80, 0x40);        // DDPF_RGB, no DDPF_ALPHAPIXELS
    writeU32LE(bytes, 88, 32);          // bits per pixel
    writeU32LE(bytes, 92, masks.rBitMask);
    writeU32LE(bytes, 96, masks.gBitMask);
    writeU32LE(bytes, 100, masks.bBitMask);
    writeU32LE(bytes, 104, masks.aBitMask);
    bytes.set(payload, 128);
    return bytes;
}

test("reads legacy luminance and alpha-only DDS", () =>
{
    // D3DFMT_L8: one channel that replicates across RGB — not r8unorm, which
    // samples as red only. EVE's planet city-light masks are authored L8.
    const l8 = makeLegacyChannelDdsHeader(1, 1, 0x00020000, 8, [ 0x40 ]);
    assert.equal(CjsDdsFormat.inspect(l8).pixelFormat, "l8unorm");
    assert.deepEqual(
        Array.from(CjsDdsFormat.read(l8, { emit: "rgba" }).data),
        [ 0x40, 0x40, 0x40, 0xff ]
    );

    // D3DFMT_A8L8
    const l8a8 = makeLegacyChannelDdsHeader(1, 1, 0x00020000 | 0x1, 16, [ 0x40, 0x80 ]);
    assert.equal(CjsDdsFormat.inspect(l8a8).pixelFormat, "l8a8unorm");
    assert.deepEqual(
        Array.from(CjsDdsFormat.read(l8a8, { emit: "rgba" }).data),
        [ 0x40, 0x40, 0x40, 0x80 ]
    );

    // D3DFMT_A8
    const a8 = makeLegacyChannelDdsHeader(1, 1, 0x2, 8, [ 0x90 ]);
    assert.equal(CjsDdsFormat.inspect(a8).pixelFormat, "a8unorm");
    assert.deepEqual(
        Array.from(CjsDdsFormat.read(a8, { emit: "rgba" }).data),
        [ 0, 0, 0, 0x90 ]
    );
});

function makeLegacyChannelDdsHeader(width, height, pfFlags, bitCount, payload = [])
{
    const bytes = new Uint8Array(128 + payload.length);
    bytes.set([ 0x44, 0x44, 0x53, 0x20 ]);
    writeU32LE(bytes, 4, 124);
    writeU32LE(bytes, 12, height);
    writeU32LE(bytes, 16, width);
    writeU32LE(bytes, 28, 1);
    writeU32LE(bytes, 76, 32);
    writeU32LE(bytes, 80, pfFlags);
    writeU32LE(bytes, 88, bitCount);
    // The standard headers: A8 holds alpha mask 0xff alone, A8L8 red 0xff and alpha 0xff00, L8 red 0xff.
    writeU32LE(bytes, 92, pfFlags === 0x2 ? 0 : 0xff);
    writeU32LE(bytes, 104, pfFlags === 0x2 ? 0xff : pfFlags & 0x1 ? 0xff00 : 0);
    bytes.set(payload, 128);
    return bytes;
}

test("decodes every packed luminance and alpha pixel across multiple rows", () =>
{
    for (const [flags, bits, payload, expected] of [
        [0x20000, 8, [10, 20, 30, 40],
            [10,10,10,255,20,20,20,255,30,30,30,255,40,40,40,255]],
        [0x20001, 16, [10,50,20,60,30,70,40,80],
            [10,10,10,50,20,20,20,60,30,30,30,70,40,40,40,80]],
        [0x2, 8, [10,20,30,40],
            [0,0,0,10,0,0,0,20,0,0,0,30,0,0,0,40]],
        [0x40, 8, [10,20,30,40],
            [10,10,10,255,20,20,20,255,30,30,30,255,40,40,40,255]]
    ])
    {
        const bytes = makeLegacyChannelDdsHeader(2, 2, flags, bits, payload);
        assert.deepEqual(Array.from(CjsDdsFormat.read(bytes, {emit: "rgba"}).data), expected);
    }
});


test("DDS volume detection follows Carbon's header flag, not caps2 or depth alone", () =>
{
    const bytes = makeVolumeDdsHeader(4, 4, 3, "DXT1", new Uint8Array(24));
    assert.equal(CjsDdsFormat.inspect(bytes).isVolume, true);
    assert.equal(CjsDdsFormat.inspect(bytes).expectedDataBytes, 24);
    writeU32LE(bytes, 8, 0x1007);
    writeU32LE(bytes, 112, 0x00200000);
    const info = CjsDdsFormat.inspect(bytes);
    assert.equal(info.isVolume, false, "Tr2DdsHandler.cpp:350-352 reads DDSD_DEPTH only");
    assert.equal(info.dimension, "2d");
    assert.equal(info.expectedDataBytes, 8);
});

test("saves an uncompressed cube through s_ddsFormats and reads every face and mip back", () =>
{
    // Tr2DdsHandler.cpp:532-575 picks the first row with the format and its bit count; :684-692 and :727-736 give
    // PITCH and the row pitch for uncompressed storage; a single cube keeps the legacy header (:740).
    const cases = [
        [ PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM, 0x41, 0, 32, [ 0xff, 0xff00, 0xff0000, 0xff000000 ] ],
        [ PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM, 0x41, 0, 32, [ 0xff0000, 0xff00, 0xff, 0xff000000 ] ],
        [ PixelFormat.PIXEL_FORMAT_R16G16B16A16_FLOAT, 0x4, 113, 64, [ 0, 0, 0, 0 ] ]
    ];
    for (const [ format, pfFlags, fourCC, bitcount, masks ] of cases)
    {
        const bitmap = new HostBitmap();
        assert.equal(bitmap.CreateCube(8, 1, format), true);
        const pixels = bitmap.GetRawData();
        for (let i = 0; i < pixels.length; i++) pixels[i] = (i * 37 + 11) & 0xff;
        if (bitcount === 32) assert.equal(bitmap.GenerateMipMaps(), true);
        assert.equal(CjsDdsFormat.isSaveSupported(bitmap).IsOk(), true);

        const { result, bytes } = CjsDdsFormat.save(bitmap);
        assert.equal(result.IsOk(), true);
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const mips = bitmap.GetMipCount();
        assert.equal(bytes.length, 128 + bitmap.GetRawDataSize());
        assert.deepEqual([ 0, 4, 8, 12, 16, 20, 24, 28 ].map(offset => view.getUint32(offset, true)),
            [ 0x20534444, 124, 0x1007 | 0x8 | (mips > 1 ? 0x20000 : 0), 8, 8, 8 * bitcount / 8, 0, mips ]);
        assert.deepEqual([ 76, 80, 84, 88, 92, 96, 100, 104 ].map(offset => view.getUint32(offset, true)),
            [ 32, pfFlags, fourCC, bitcount, ...masks ]);
        assert.deepEqual([ 108, 112 ].map(offset => view.getUint32(offset, true)),
            [ 0x1008 | (mips > 1 ? 0x400000 : 0), 0xfe00 ]);

        const restored = CjsDdsFormat.read(bytes, { emit: "bitmap" });
        assert.equal(restored.description.type, TextureType.TEX_TYPE_CUBE);
        assert.equal(restored.description.format, format);
        assert.equal(restored.description.mipCount, mips);
        assert.equal(restored.description.arraySize, 6);
        assert.deepEqual(restored.data, bitmap.GetRawData());
    }
});

test("refuses an uncompressed format s_ddsFormats does not list, as MakePixelFormat does", () =>
{
    // Tr2DdsHandler.cpp:574: the table matches pixel formats exactly, so the sRGB twin is not saved.
    const bitmap = new HostBitmap();
    bitmap.CreateCube(4, 1, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM_SRGB);
    assert.equal(CjsDdsFormat.isSaveSupported(bitmap).code, ImageIOResult.Code.SAVE_NOT_SUPPORTED);
    assert.equal(CjsDdsFormat.save(bitmap).result.code, ImageIOResult.Code.SAVE_NOT_SUPPORTED);
});

test("R16_UNORM saves as the standard L16 header and reads back (Carbon known defect CE-493, fixed)", () =>
{
    // Tr2DdsHandler.cpp:210 writes L16 with red mask 0xff and DDS_RGB, and its reader refuses L16 (:387-424).
    const bitmap = new HostBitmap();
    assert.equal(bitmap.Create(8, 4, 1, PixelFormat.PIXEL_FORMAT_R16_UNORM), true);
    const pixels = bitmap.GetRawData();
    for (let i = 0; i < pixels.length; i++) pixels[i] = (i * 29 + 3) & 0xff;

    const { result, bytes } = CjsDdsFormat.save(bitmap);
    assert.equal(result.IsOk(), true);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    assert.deepEqual([ 80, 84, 88, 92, 96, 100, 104 ].map(offset => view.getUint32(offset, true)), [ 0x20000, 0, 16, 0xffff, 0, 0, 0 ]);
    assert.equal(view.getUint32(20, true), 16, "the row pitch, 16 bits times 8 pixels");

    const restored = CjsDdsFormat.read(bytes, { emit: "bitmap" });
    assert.equal(restored.description.format, PixelFormat.PIXEL_FORMAT_R16_UNORM);
    assert.deepEqual(restored.data, bitmap.GetRawData());
});

test("legacy headers take FindDdsFormat's first matching row: X1R5G5B5 round-trips, A8L8 reads back as BGRA", () =>
{
    // Tr2DdsHandler.cpp:389-401: B5G5R5A1 is written and read through the X1R5G5B5 row, the same bytes.
    const packed = new HostBitmap();
    packed.Create(4, 2, 1, PixelFormat.PIXEL_FORMAT_B5G5R5A1_UNORM);
    for (let i = 0; i < packed.GetRawData().length; i++) packed.GetRawData()[i] = (i * 41 + 9) & 0xff;
    const strings = new Metadata();
    strings.metadata = [ [ "baked", "room" ] ];
    const packedBytes = CjsDdsFormat.save(packed, strings).bytes;
    const packedBack = CjsDdsFormat.read(packedBytes, { emit: "bitmap" });
    assert.equal(packedBack.description.format, PixelFormat.PIXEL_FORMAT_B5G5R5A1_UNORM);
    assert.deepEqual(packedBack.data, packed.GetRawData());
    assert.equal(CjsDdsFormat.inspect(packedBytes).pixelFormat, "", "no texture output names a packed 16-bit format");
    assert.equal(CjsDdsFormat.inspect(packedBytes).expectedDataBytes, 4 * 2 * 2, "sized by the row's 16 bits");
    assert.deepEqual(packedBack.metadata.metadata, [ [ "baked", "room" ] ], "CCP-META read after the surface");

    // R8G8 is written through the A8L8 row, and :862-868 converts A8L8 to B8G8R8A8: each pixel [r, r, r, g].
    const pair = new HostBitmap();
    pair.Create(2, 1, 1, PixelFormat.PIXEL_FORMAT_R8G8_UNORM);
    pair.GetRawData().set([ 10, 200, 30, 40 ]);
    const pairBack = CjsDdsFormat.read(CjsDdsFormat.save(pair).bytes, { emit: "bitmap" });
    assert.equal(pairBack.description.format, PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM);
    assert.deepEqual(Array.from(pairBack.data), [ 10, 10, 10, 200, 30, 30, 30, 40 ]);
});
