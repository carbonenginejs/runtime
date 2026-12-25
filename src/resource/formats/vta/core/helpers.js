import { toJsonWithByteSummary as toJsonValue } from "../../../format/jsonPolicies.js";
import { asUint8Array } from "../../../format/bytes.js";
import { decompressBytes } from "../../../format/compression.js";
import { decodeRle7 } from "./rle7.js";

/**
 * VTA - Carbon's Volume Texture Animation container.
 *
 * A multi-grid, multi-frame, zlib-compressed animated dense 3D texture,
 * produced by rasterizing NanoVDB grids to R8 volumes. Carbon reads the grid table and frame offsets
 * in VtaHandler.cpp:186-205 and decompresses each frame at :464-474. `ReadImage` returns grid 0,
 * frame 0 as a 3D bitmap (:503-525). `Tr2TextureAnimation` creates a decoder per grid
 * (Tr2TextureAnimation.cpp:346-354).
 */

export const OUTPUT_VOLUME = "volume";
export const OUTPUT_RAW = "raw";
export const OUTPUT_JSON = "json";
export const OUTPUT_VTA_JSON = "vtaJson";

const HEADER_SIZE = 32;
const GRID_INFO_SIZE = 52;
const GRID_NAME_SIZE = 32;
export const VTA_VERSION = 1;

/** Grid payload encodings (VtaHandler.h:17-23). One decoder serves 1/2/3. */
export const VTA_ENCODING = Object.freeze({
    NONE: 0,
    RLE7: 1,
    RLE7_5: 2,
    RLE6: 3
});

/**
 * Bytes per voxel for the pixel formats a VTA can carry. Carbon's writer
 * only ever emits PIXEL_FORMAT_R8_UNORM (61) - IsSaveSupported rejects
 * everything else - but the field is read, not assumed, and an unknown
 * format is an error rather than a guess.
 */
const BYTES_PER_PIXEL = Object.freeze({
    61: 1 // PIXEL_FORMAT_R8_UNORM
});

export const DEFAULT_VALUES = {
    emit: OUTPUT_RAW,
    frame: 0,
    allFrames: false,
    grid: null
};

const textDecoder = new TextDecoder("utf-8", { fatal: false });

/**
 * Normalized VTA read options.
 *
 * @typedef {object} CjsVtaValues
 * @property {string} emit Output to emit: "volume", "raw", "json" or "vtaJson".
 * @property {number} frame Frame to decode.
 * @property {boolean} allFrames Whether every frame up to `frame` is emitted.
 * @property {string|number|null} grid Grid name or index, or null for all grids.
 */

/**
 * Tests whether bytes carry the VTA signature and supported version.
 *
 * @param {Uint8Array} bytes Candidate bytes.
 * @returns {boolean} True when the VTA signature and version 1 are present.
 */
export function isVTA(bytes)
{
    return bytes.length >= HEADER_SIZE
        && bytes[0] === 0x56 && bytes[1] === 0x54 && bytes[2] === 0x41 && bytes[3] === 0
        && readU32(bytes, 4) === VTA_VERSION;
}

/**
 * Normalizes and validates VTA read options over a base profile.
 *
 * @param {CjsVtaValues} [base=DEFAULT_VALUES] Base option profile.
 * @param {Partial<CjsVtaValues>} [options={}] Caller options merged over the base.
 * @param {string} [readerName="CjsVtaFormat"] Reader name used in error messages.
 * @returns {CjsVtaValues} The merged, validated options.
 * @throws {TypeError} When options are not an object, name an unknown key, or hold an invalid value.
 */
export function normalizeValues(base = DEFAULT_VALUES, options = {}, readerName = "CjsVtaFormat")
{
    if (!options || typeof options !== "object")
    {
        throw new TypeError(`${readerName} options must be an object`);
    }
    for (const key of Object.keys(options))
    {
        if (!(key in DEFAULT_VALUES)) throw new TypeError(`${readerName} unknown option "${key}"`);
    }

    const values = { ...base, ...options };

    if (![ OUTPUT_VOLUME, OUTPUT_RAW, OUTPUT_JSON, OUTPUT_VTA_JSON ].includes(values.emit))
    {
        throw new TypeError(`${readerName} unknown emit value "${values.emit}"`);
    }
    if (!Number.isInteger(values.frame) || values.frame < 0)
    {
        throw new TypeError(`${readerName} frame option must be a non-negative integer`);
    }
    if (typeof values.allFrames !== "boolean")
    {
        throw new TypeError(`${readerName} allFrames option must be true or false`);
    }
    if (values.grid !== null && typeof values.grid !== "string" && !Number.isInteger(values.grid))
    {
        throw new TypeError(`${readerName} grid option must be null, a grid name, or a grid index`);
    }
    return values;
}

function readU32(bytes, offset)
{
    return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
}

function readU64(bytes, offset)
{
    const
        lo = readU32(bytes, offset),
        hi = readU32(bytes, offset + 4);
    if (hi > 0x1fffff)
    {
        throw new Error("CjsVtaFormat 64-bit offset exceeds the safe integer range.");
    }
    return hi * 0x100000000 + lo;
}

/**
 * Parses header, grid table, offsets and metadata without touching payload.
 *
 * @param {Uint8Array} bytes Whole VTA file.
 * @returns {object} Structural description.
 */
export function inspectBytes(bytes)
{
    if (bytes.length < HEADER_SIZE || bytes[0] !== 0x56 || bytes[1] !== 0x54 || bytes[2] !== 0x41 || bytes[3] !== 0)
    {
        throw new Error("CjsVtaFormat input does not carry the VTA signature.");
    }
    const version = readU32(bytes, 4);
    if (version !== VTA_VERSION)
    {
        throw new Error(`CjsVtaFormat unsupported VTA version ${version}; only version ${VTA_VERSION} exists.`);
    }

    const
        gridCount = readU32(bytes, 8),
        frameCount = readU32(bytes, 12),
        metadataCount = readU32(bytes, 16),
        dataEnd = readU64(bytes, 24);

    let offset = HEADER_SIZE;
    const grids = [];
    for (let i = 0; i < gridCount; i++)
    {
        const nameBytes = bytes.subarray(offset + 20, offset + 20 + GRID_NAME_SIZE);
        let nameEnd = 0;
        while (nameEnd < GRID_NAME_SIZE && nameBytes[nameEnd] !== 0) nameEnd++;
        grids.push({
            format: readU32(bytes, offset),
            encoding: readU32(bytes, offset + 4),
            width: readU32(bytes, offset + 8),
            height: readU32(bytes, offset + 12),
            depth: readU32(bytes, offset + 16),
            name: textDecoder.decode(nameBytes.subarray(0, nameEnd))
        });
        offset += GRID_INFO_SIZE;
    }

    const offsets = new Array(frameCount * gridCount);
    for (let i = 0; i < offsets.length; i++, offset += 8)
    {
        offsets[i] = readU64(bytes, offset);
    }

    const metadata = {};
    for (let i = 0; i < metadataCount; i++)
    {
        const keyLength = readU32(bytes, offset);
        offset += 4;
        const key = textDecoder.decode(bytes.subarray(offset, offset + keyLength));
        offset += keyLength;
        const valueLength = readU32(bytes, offset);
        offset += 4;
        metadata[key] = textDecoder.decode(bytes.subarray(offset, offset + valueLength));
        offset += valueLength;
    }

    if (dataEnd > bytes.length)
    {
        throw new Error(`CjsVtaFormat dataEnd ${dataEnd} exceeds the ${bytes.length}-byte input.`);
    }

    return { version, gridCount, frameCount, metadataCount, dataEnd, grids, offsets, metadata };
}

function bytesPerPixel(format)
{
    const bpp = BYTES_PER_PIXEL[format];
    if (!bpp)
    {
        throw new Error(`CjsVtaFormat pixel format ${format} has no byte size registered; Carbon only writes R8_UNORM (61).`);
    }
    return bpp;
}

function selectGrids(description, grid)
{
    if (grid === null) return description.grids.map((info, index) => ({ info, index }));
    if (typeof grid === "string")
    {
        const index = description.grids.findIndex(info => info.name === grid);
        if (index === -1)
        {
            throw new Error(`CjsVtaFormat has no grid named "${grid}"; grids: ${description.grids.map(g => g.name).join(", ")}.`);
        }
        return [ { info: description.grids[index], index } ];
    }
    if (grid < 0 || grid >= description.grids.length)
    {
        throw new Error(`CjsVtaFormat grid index ${grid} is out of range 0..${description.grids.length - 1}.`);
    }
    return [ { info: description.grids[grid], index: grid } ];
}

/**
 * Decodes voxel frames for the selected grids.
 *
 * Frames of a grid are a DELTA CHAIN (frame N needs 0..N-1 decoded in
 * order), so reaching frame N always decodes from frame 0, exactly as
 * Carbon's FrameDecoder Restart/AdvanceFrame contract does.
 *
 * @param {Uint8Array} bytes Whole VTA file.
 * @param {object} values Normalized read options.
 * @returns {Promise<object>} Decoded volume payload.
 */
export async function decodeVolumes(bytes, values)
{
    let result = null;
    for await (const payload of decodeVolumeFrames(bytes, values))
    {
        if (!result)
        {
            result = payload;
        }
        else
        {
            for (let grid = 0; grid < result.grids.length; grid++)
            {
                result.grids[grid].frames.push(payload.grids[grid].frames[0]);
            }
        }
    }
    return result;
}

/**
 * Advances each selected grid's delta decoder once per requested frame.
 * Working buffers retain only the preceding frame. A read that keeps its frames
 * gets detached copies and a payload per frame. A streaming read gets each
 * grid's working volume and one payload, refilled every frame, as Carbon's
 * FrameDecoder hands out its own bitmap and its caller copies from it
 * (imageio/VtaHandler.cpp:441-485); it uses a frame before asking for the next.
 * Mirrors ImageIO::Vta::FrameDecoder's Restart/AdvanceFrame sequence.
 *
 * @param {Uint8Array} bytes Whole VTA file.
 * @param {object} values Normalized options; allFrames emits each frame, otherwise only frame.
 * @param {boolean} [retain=true] Whether the caller keeps frames past the next; false streams the working volumes.
 * @returns {AsyncGenerator<object>} Volume payloads containing one frame per grid.
 */
export async function* decodeVolumeFrames(bytes, values, retain = true)
{
    const description = inspectBytes(bytes);
    const lastFrame = values.allFrames ? description.frameCount - 1 : values.frame;
    if (description.frameCount === 0)
    {
        throw new Error("CjsVtaFormat file declares zero frames.");
    }
    if (lastFrame >= description.frameCount)
    {
        throw new Error("CjsVtaFormat frame " + lastFrame + " is out of range 0.." + (description.frameCount - 1) + ".");
    }
    const decoders = selectGrids(description, values.grid).map(({ info, index }) => ({
        info, index, working: new Uint8Array(info.width * info.height * info.depth * bytesPerPixel(info.format))
    }));
    const stream = retain ? null : {
        sourceFormat: "vta", version: description.version,
        gridCount: description.gridCount, frameCount: description.frameCount,
        metadata: description.metadata,
        grids: decoders.map(({ info, working }) => ({
            name: info.name, format: "r8unorm", encoding: info.encoding,
            width: info.width, height: info.height, depth: info.depth,
            firstFrame: 0, frames: [ working ]
        }))
    };
    for (let frame = 0; frame <= lastFrame; frame++)
    {
        const grids = retain ? [] : null;
        for (let d = 0; d < decoders.length; d++)
        {
            const decoder = decoders[d];
            const info = decoder.info;
            const index = decoder.index;
            const working = decoder.working;
            const blobIndex = frame * description.gridCount + index;
            const begin = description.offsets[blobIndex];
            const end = blobIndex + 1 === description.offsets.length
                ? description.dataEnd : description.offsets[blobIndex + 1];
            const inflated = await decompressBytes(bytes.subarray(begin, end), "deflate");
            if (info.encoding === VTA_ENCODING.NONE)
            {
                if (inflated.length !== working.length)
                {
                    throw new Error("CjsVtaFormat frame " + frame + " inflated to " + inflated.length + " bytes; expected " + working.length + ".");
                }
                working.set(inflated);
            }
            else
            {
                decodeRle7(inflated, working, frame === 0 ? null : working);
            }
            if (values.allFrames || frame === lastFrame)
            {
                if (retain)
                {
                    grids.push({
                        name: info.name, format: "r8unorm", encoding: info.encoding,
                        width: info.width, height: info.height, depth: info.depth,
                        firstFrame: frame, frames: [new Uint8Array(working)]
                    });
                }
                else stream.grids[d].firstFrame = frame;
            }
        }
        if (values.allFrames || frame === lastFrame)
        {
            yield retain ? {
                sourceFormat: "vta", version: description.version,
                gridCount: description.gridCount, frameCount: description.frameCount,
                metadata: description.metadata, grids
            } : stream;
        }
    }
}

/**
 * Inspect entry shared by the instance and static surfaces.
 *
 * @param {Uint8Array|ArrayBuffer|ArrayBufferView} input VTA bytes.
 * @returns {object} Structural description from `inspectBytes`.
 */
export function inspectWithValues(input)
{
    return inspectBytes(asUint8Array(input, "VTA input"));
}

/**
 * Cheap support report: signature, version, and pixel-format coverage.
 *
 * @param {Uint8Array|ArrayBuffer|ArrayBufferView} input VTA bytes.
 * @returns {object} Report with `supported`, plus `gridCount` and `frameCount` or a `reason`.
 */
export function probeSupportWithValues(input)
{
    const bytes = asUint8Array(input, "VTA input");
    if (!isVTA(bytes)) return { supported: false, reason: "not a VTA version-1 file" };
    try
    {
        const description = inspectBytes(bytes);
        for (const grid of description.grids) bytesPerPixel(grid.format);
        return { supported: true, gridCount: description.gridCount, frameCount: description.frameCount };
    }
    catch (error)
    {
        return { supported: false, reason: error.message };
    }
}

/**
 * Synchronous read: raw passthrough and structural debug only.
 *
 * @param {Uint8Array|ArrayBuffer|ArrayBufferView} input VTA bytes.
 * @param {CjsVtaValues} values Normalized read options.
 * @returns {object} Raw bytes or the structural description, tagged with `emit`.
 * @throws {Error} When volume output is requested, which is asynchronous only.
 */
export function readWithValues(input, values)
{
    const bytes = asUint8Array(input, "VTA input");
    if (values.emit === OUTPUT_RAW)
    {
        return { sourceFormat: "vta", emit: OUTPUT_RAW, bytes };
    }
    if (values.emit === OUTPUT_JSON || values.emit === OUTPUT_VTA_JSON)
    {
        return { sourceFormat: "vta", emit: OUTPUT_VTA_JSON, ...inspectBytes(bytes) };
    }
    const error = new Error("CjsVtaFormat volume decode is asynchronous (zlib inflate); use ReadAsync.");
    error.code = "CJS_FORMAT_OUTPUT_ASYNC_ONLY";
    throw error;
}

/**
 * Asynchronous read: everything, including decoded volumes.
 *
 * @param {Uint8Array|ArrayBuffer|ArrayBufferView} input VTA bytes.
 * @param {CjsVtaValues} values Normalized read options.
 * @returns {Promise<object>} The decoded volume payload, or the synchronous read result.
 */
export async function readAsyncWithValues(input, values)
{
    if (values.emit !== OUTPUT_VOLUME)
    {
        return readWithValues(input, values);
    }
    return decodeVolumes(asUint8Array(input, "VTA input"), values);
}

/** The shared JSON policy for this reader, under the name its callers use. */
export { toJsonValue };
