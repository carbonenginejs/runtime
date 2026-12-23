// Browser format qualification has no Carbon equivalent. Carbon's
// Tr2VideoAdapterInfoALDx11 uses CheckFormatSupport; Tr2Renderer additionally
// tries shader creation for geometry support. Here a claimed texture usage
// is exercised before it can become a proven capability.
import { decodeBlockSlice } from "#resource/codecs/bcn";

export const PROOF_SIZE = 32;
export const PROOF_TOLERANCES = { uncompressed: 1, bc1: 3, bc2: 3, bc3: 3, bc4: 2, bc5: 2, bc6h: 2, bc7: 1, srgb: 3 };
const BC6_MODES = [ 0, 1, 2, 6, 10, 14, 18, 22, 26, 30, 3, 7, 11, 15 ];
const HALF_PATTERN = [ 0xc000, 0xbe00, 0xbc00, 0xb800, 0, 0x3800, 0x3c00, 0x3e00 ];

/**
 * Returns the linear intensity of one encoded sRGB component.
 *
 * @param {number} value The encoded component, 0 to 1.
 * @returns {number} The linear intensity.
 */
export function SrgbToLinear(value)
{
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

/**
 * Returns the number of channels stored by one catalog format.
 *
 * @param {string} format The canonical format name, such as `rgba8unorm` or `bc5-rg-unorm`.
 * @returns {number} 1 to 4.
 */
export function ProofChannels(format)
{
    if (format.startsWith("bc4-")) return 1;
    if (format.startsWith("bc5-")) return 2;
    if (format.startsWith("bc6h-")) return 3;
    if (format.startsWith("bc") || format.startsWith("rgba") || format.startsWith("bgra") || format === "rgb10a2unorm") return 4;
    return format.startsWith("rg") ? 2 : 1;
}

/**
 * Returns the pattern colour also drawn by the proof shaders; floats exercise negative and HDR values.
 *
 * @param {number} x Texel column.
 * @param {number} y Texel row.
 * @param {boolean} floating Whether the format stores floats: channels then run from -2 to 1.5 instead of 0 to 1.
 * @returns {number[]} The RGBA value; alpha is 1.
 */
export function ProofPattern(x, y, floating)
{
    const v = [ x % 8, y % 8, (x + y) % 8 ];
    return [ ...v.map(n => floating ? (n - 4) / 2 : n / 7), 1 ];
}

/**
 * Maps decoded HDR/SNORM/float values into the shared RGBA8 observation target.
 *
 * @param {string} format The canonical format name.
 * @param {number[]} value The decoded RGBA value; not changed.
 * @returns {number[]} The RGBA bytes, 0 to 255.
 */
export function DisplayProofPixel(format, value)
{
    const out = value.slice();
    if (format.startsWith("bc6h-"))
    {
        for (let c = 0; c < 3; c++)
        {
            const tone = Math.log2(1 + Math.abs(out[c]));
            out[c] = format === "bc6h-rgb-float" ? 0.5 + Math.sign(out[c]) * tone / 32 : tone / 16;
        }
    }
    else if (format.endsWith("-snorm"))
    {
        for (let c = 0; c < ProofChannels(format); c++) out[c] = out[c] * 0.5 + 0.5;
    }
    else if (format.endsWith("float"))
    {
        for (let c = 0; c < 3; c++) out[c] = out[c] * 0.125 + 0.5;
    }
    return out.map(n => Math.round(Math.max(0, Math.min(1, n)) * 255));
}

/** Deterministic valid-mode BC blocks, with all BC6H and BC7 modes represented. */
function BlockFixture(format)
{
    const blockBytes = /^bc[14]-/.test(format) ? 8 : 16;
    const bytes = new Uint8Array(PROOF_SIZE * PROOF_SIZE / 16 * blockBytes); // alloc: proof fixture, made once per proof
    let seed = 0x9163a42d;
    for (let i = 0; i < bytes.length; i++)
    {
        seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
        bytes[i] = seed & 255;
    }
    for (let block = 0; block < 64; block++)
    {
        const offset = block * blockBytes;
        if (format.startsWith("bc7-"))
        {
            const mode = block % 8;
            bytes[offset] = (bytes[offset] & (255 << (mode + 1))) | (1 << mode);
        }
        if (format.startsWith("bc6h-"))
        {
            const mode = BC6_MODES[block % BC6_MODES.length];
            bytes[offset] = (bytes[offset] & (mode < 2 ? 252 : 224)) | mode;
        }
        if (format.endsWith("-snorm"))
        {
            // -128 and -127 both encode -1; use the canonical endpoint encoding.
            for (let c = 0; c < ProofChannels(format); c++)
                for (let e = 0; e < 2; e++) if (bytes[offset + c * 8 + e] === 128) bytes[offset + c * 8 + e] = 129;
        }
    }
    return bytes;
}

/**
 * Builds upload bytes and independent CPU expectations for one supported format.
 *
 * @param {string} format The canonical format name.
 * @param {boolean} [render=false] Whether the fixture is for the render usage; sRGB values are then encoded as a
 *   render target stores them.
 * @returns {{data: Uint8Array|Uint16Array|Uint32Array|Float32Array, values: Float32Array, channels: number}} The
 *   upload data, the expected linear RGBA value of every texel, and the format's channel count.
 */
export function CreateProofFixture(format, render = false)
{
    const channels = ProofChannels(format);
    const floating = !format.startsWith("bc") && format.endsWith("float");
    const values = new Float32Array(PROOF_SIZE * PROOF_SIZE * 4); // alloc: proof fixture, made once per proof
    let data;
    if (format.startsWith("bc"))
    {
        data = BlockFixture(format);
        const decoded = decodeBlockSlice(data, { pixelFormat: format, width: PROOF_SIZE, height: PROOF_SIZE });
        for (let i = 0; i < values.length; i += 4)
        {
            for (let c = 0; c < channels; c++)
            {
                const value = decoded[i + c];
                values[i + c] = format.startsWith("bc6h-") ? value
                    : format.endsWith("-snorm") ? value / 127.5 - 1 : value / 255;
            }
            values[i + 3] = channels === 4 ? decoded[i + 3] / 255 : 1;
        }
    }
    else
    {
        data = format === "rgb10a2unorm" ? new Uint32Array(PROOF_SIZE * PROOF_SIZE) // alloc: proof fixture, made once per proof
            : format.endsWith("16float") ? new Uint16Array(PROOF_SIZE * PROOF_SIZE * channels) // alloc: proof fixture, made once per proof
            : floating ? new Float32Array(PROOF_SIZE * PROOF_SIZE * channels) // alloc: proof fixture, made once per proof
            : new Uint8Array(PROOF_SIZE * PROOF_SIZE * channels); // alloc: proof fixture, made once per proof
        for (let y = 0; y < PROOF_SIZE; y++) for (let x = 0; x < PROOF_SIZE; x++)
        {
            const pixel = y * PROOF_SIZE + x;
            const pattern = ProofPattern(x, y, floating);
            for (let c = 0; c < channels; c++)
            {
                let value = pattern[c];
                if (!floating)
                {
                    const scale = format === "rgb10a2unorm" ? (c === 3 ? 3 : 1023) : 255;
                    // sRGB render targets encode linear fragment output before storage.
                    if (render && format.endsWith("-srgb") && c < 3)
                        value = value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;
                    value = Math.round(value * scale) / scale;
                }
                values[pixel * 4 + c] = value;
                const lane = format.startsWith("bgra") && c < 3 ? 2 - c : c;
                if (format === "rgb10a2unorm") data[pixel] |= Math.round(value * (c === 3 ? 3 : 1023)) << (c === 3 ? 30 : c * 10);
                else data[pixel * channels + lane] = format.endsWith("16float") ? (c === 3 ? 0x3c00 : HALF_PATTERN[[ x % 8, y % 8, (x + y) % 8 ][c]])
                    : floating ? value : Math.round(value * 255);
            }
            if (channels < 4) values[pixel * 4 + 3] = 1;
        }
    }
    if (format.endsWith("-srgb"))
        for (let i = 0; i < values.length; i += 4) for (let c = 0; c < 3; c++) values[i + c] = SrgbToLinear(values[i + c]);
    return { data, values, channels };
}

/**
 * Builds the expected nearest or quarter-texel bilinear image, in the shared target's byte units.
 *
 * @param {string} format The canonical format name.
 * @param {string} usage The usage under proof; `filter` samples bilinearly, anything else takes the nearest texel.
 * @param {{values: Float32Array}} fixture The fixture from CreateProofFixture.
 * @returns {Uint8Array} The expected RGBA8 pixels of one proof tile.
 */
export function ExpectedProofPixels(format, usage, fixture)
{
    const pixels = new Uint8Array(PROOF_SIZE * PROOF_SIZE * 4); // alloc: the expected pixels, once per proof
    for (let y = 0; y < PROOF_SIZE; y++) for (let x = 0; x < PROOF_SIZE; x++)
    {
        const value = [ 0, 0, 0, 0 ];
        const taps = usage === "filter" ? [ [0, 0, 0.5625], [1, 0, 0.1875], [0, 1, 0.1875], [1, 1, 0.0625] ] : [ [0, 0, 1] ];
        for (const [ dx, dy, weight ] of taps)
        {
            const index = (Math.min(y + dy, 31) * PROOF_SIZE + Math.min(x + dx, 31)) * 4;
            for (let c = 0; c < 4; c++) value[c] += fixture.values[index + c] * weight;
        }
        pixels.set(DisplayProofPixel(format, value), (y * PROOF_SIZE + x) * 4);
    }
    return pixels;
}

/**
 * Creates usage records without promoting an untested claim, and tiles for 2D proofs.
 *
 * Every claimed usage starts `unproven` and every unclaimed one `not-claimed`; each claimed usage other than
 * `texture3D` gets a proof case. Throws RangeError for a tolerance that is not a finite non-negative number.
 *
 * @param {Object<string, Object<string, boolean>>} claims Claimed support by canonical format name and usage.
 * @param {Object<string, Object<string, number>>} [tolerances={}] Byte tolerances by format and usage; an absent one
 *   takes the PROOF_TOLERANCES value for the format family.
 * @returns {{results: object, cases: object[]}} The usage records by format and usage, and one case per proof tile.
 */
export function CreateProofBatch(claims, tolerances = {})
{
    const results = {}, cases = [];
    for (const [ format, usages ] of Object.entries(claims))
    {
        const given = tolerances[format] ?? {};
        results[format] = {};
        for (const [ usage, claimed ] of Object.entries(usages))
        {
            results[format][usage] = { status: claimed ? "unproven" : "not-claimed", maximumError: null, tolerance: null };
            if (!claimed || usage === "texture3D") continue;
            const family = format.split("-")[0];
            const tolerance = given[usage] ?? (format.endsWith("-srgb") ? PROOF_TOLERANCES.srgb : PROOF_TOLERANCES[family] ?? PROOF_TOLERANCES.uncompressed);
            if (!Number.isFinite(tolerance) || tolerance < 0) throw new RangeError("Proof tolerances must be finite non-negative byte differences");
            const fixture = CreateProofFixture(format, usage === "render");
            cases.push({ format, usage, fixture, expected: ExpectedProofPixels(format, usage, fixture), tolerance, index: cases.length, error: null });
        }
    }
    return { results, cases };
}

/**
 * Compares each tile independently; failures never rewrite the advertised claims.
 *
 * Throws RangeError when the readback is shorter than the batch's tiles.
 *
 * @param {{results: object, cases: object[]}} batch The batch from CreateProofBatch; its results are updated.
 * @param {Uint8Array} pixels The RGBA8 readback of every tile, stacked in case order.
 * @returns {object} The batch's results, each tested usage now `proven` or `failed`.
 */
export function CompareProofBatch(batch, pixels)
{
    for (const entry of batch.cases)
    {
        const offset = entry.index * PROOF_SIZE * PROOF_SIZE * 4;
        let maximumError = 0;
        if (pixels.length < offset + entry.expected.length) throw new RangeError("Incomplete proof readback");
        for (let i = 0; i < entry.expected.length; i++) maximumError = Math.max(maximumError, Math.abs(pixels[offset + i] - entry.expected[i]));
        batch.results[entry.format][entry.usage] = {
            status: entry.error || maximumError > entry.tolerance ? "failed" : "proven",
            maximumError: entry.error ? null : maximumError,
            tolerance: entry.tolerance,
            reason: entry.error || (maximumError > entry.tolerance ? "claimed but proof failed: byte difference exceeds tolerance" : null)
        };
    }
    return batch.results;
}

/**
 * The compressed formats texture loads may produce on a device: each BC format in the proofs whose sample and
 * filter usages are proven, for 2D textures; of those, the ones whose texture3D usage is also proven, for 3D
 * textures when the device takes compressed 3D textures; and whether sizes that are not multiples of 4 may be
 * compressed. Ours: Carbon never asks, because dx11 always samples BC.
 * @param {object} formatProofs Per-format usage proofs, keyed by canonical format name.
 * @param {{texture3D: boolean, unaligned: boolean}} device Whether the device takes compressed 3D textures, and
 *   compressed sizes that are not multiples of 4.
 * @returns {{texture2D: string[], texture3D: string[], unaligned: boolean}} The allowed compressed formats.
 */
export function CompressedFormatsFromProofs(formatProofs, device)
{
    const proven = (name, usage) => formatProofs[name][usage].status === "proven";
    const texture2D = Object.keys(formatProofs).filter(name => name.startsWith("bc") && proven(name, "sample") && proven(name, "filter"));
    return {
        texture2D,
        texture3D: device.texture3D ? texture2D.filter(name => proven(name, "texture3D")) : [],
        unaligned: device.unaligned
    };
}
