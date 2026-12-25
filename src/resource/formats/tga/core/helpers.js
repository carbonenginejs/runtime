import { CjsImageFormat } from "../../../format/CjsImageFormat.js";

import { asUint8Array, readU16BE, readU16LE, readU32BE, readU32LE } from "../../../format/bytes.js";

/**
 * True when `bytes` plausibly opens a TGA.
 *
 * TGA has no magic number, so this is a heuristic over the 18-byte header:
 * a known image type, non-zero extent, and a supported pixel depth (8, 15, 16,
 * 24 or 32 bits). It is registered as a heuristic, so identification tries it
 * after every format that can prove itself.
 *
 * @param {Uint8Array} bytes Candidate bytes.
 * @returns {boolean} Whether the header is a plausible TGA.
 */
export function isTGA(bytes)
{
    if (bytes.byteLength < 18) return false;

    const
        imageType = bytes[2],
        width = readU16LE(bytes, 12),
        height = readU16LE(bytes, 14),
        bpp = bytes[16];

    return width > 0 && height > 0 &&
        [ 1, 2, 3, 9, 10, 11 ].includes(imageType) &&
        [ 8, 15, 16, 24, 32 ].includes(bpp);
}
export const OUTPUT_IMAGE = "image";
export const OUTPUT_TEXTURE = "texture";
export const OUTPUT_RGBA = "rgba";
export const OUTPUT_RAW = "raw";

/**
 * Normalized TGA reader options.
 *
 * @typedef {object} CjsTgaValues
 * @property {string} emit Output to emit.
 * @property {string} inputType Normalized input type, or "" when unknown.
 * @property {string} source Source label reported by support probes.
 */
export const DEFAULT_VALUES = {
    emit: OUTPUT_RAW,
    inputType: "",
    source: ""
};



/**
 * Normalizes reader options against their supported defaults for the TGA format
 * reader.
 *
 * @param {CjsTgaValues} [base=DEFAULT_VALUES] Base option profile.
 * @param {Partial<CjsTgaValues>} [options={}] Caller options merged over the base.
 * @param {string} [readerName="CjsImageFormat"] Reader name used in error messages.
 * @returns {CjsTgaValues} The merged, normalized options.
 */
export function normalizeValues(base = DEFAULT_VALUES, options = {}, readerName = "CjsImageFormat")
{
    const values = { ...DEFAULT_VALUES, ...(base || {}), ...(options || {}) };
    values.inputType = normalizeInputType(values.inputType);
    values.emit = normalizeEmit(values.emit, values.inputType, readerName);
    return values;
}

/**
 * Normalizes the requested input representation for the TGA format reader.
 *
 * @param {string} [inputType] Requested input type or file extension.
 * @returns {string} The lower-case type without a leading dot, with `jpg` mapped to `jpeg`, or "" when none.
 */
export function normalizeInputType(inputType)
{
    if (!inputType) return "";
    const value = String(inputType).replace(/^\./u, "").toLowerCase();
    return value === "jpg" ? "jpeg" : value;
}

/**
 * Normalizes the requested output representation for the TGA format reader.
 *
 * @param {string|null|undefined} emit Requested output name.
 * @param {string} inputType Normalized input type (unused).
 * @param {string} readerName Reader name used in error messages.
 * @returns {string} The output name, "raw" when none was given.
 * @throws {TypeError} When the emit value is unknown.
 */
export function normalizeEmit(emit, inputType, readerName)
{
    if (emit === undefined || emit === null) return OUTPUT_RAW;
    if ([ OUTPUT_IMAGE, OUTPUT_RGBA, OUTPUT_RAW].includes(emit)) return emit;
    throw new TypeError(`${readerName}: unknown emit value ${JSON.stringify(emit)}`);
}

/**
 * Inspects input using normalized format options for the TGA format reader.
 *
 * @param {Uint8Array|ArrayBuffer|ArrayBufferView} input Image bytes.
 * @param {CjsTgaValues} [values=DEFAULT_VALUES] Normalized reader options.
 * @param {string} [expectedType=""] Format the input must be, or "" to accept any.
 * @returns {object} Header metadata with `byteLength` and `sourceFormat`.
 * @throws {TypeError} When the input is not binary or does not match the expected type.
 */
export function inspectWithValues(input, values = DEFAULT_VALUES, expectedType = "")
{
    const bytes = asUint8Array(input, "Image input");
    const detected = inspectBytes(bytes);
    const sourceFormat = expectedType || values.inputType || detected.sourceFormat;

    if (expectedType && detected.sourceFormat !== expectedType)
    {
        throw new TypeError(`not a ${expectedType.toUpperCase()}`);
    }

    return {
        sourceFormat,
        byteLength: bytes.byteLength,
        ...detected
    };
}

/**
 * Reports whether input is supported under normalized format options for the TGA
 * format reader.
 *
 * @param {Uint8Array|ArrayBuffer|ArrayBufferView} input Image bytes.
 * @param {CjsTgaValues} [values=DEFAULT_VALUES] Normalized reader options.
 * @param {string} [expectedType=""] Format the input must be, or "" to accept any.
 * @returns {object} Support report with `supported`, `variants`, `metadata` and `errors`.
 */
export function probeSupportWithValues(input, values = DEFAULT_VALUES, expectedType = "")
{
    try
    {
        const metadata = inspectWithValues(input, values, expectedType);
        const canDecodeTga = metadata.sourceFormat === "tga" && canDecodeTgaToRgba(metadata);
        let variants;
        if (metadata.sourceFormat === "tga")
        {
            variants = [
                {
                    kind: "rgba",
                    codec: "rgba8unorm",
                    supported: canDecodeTga,
                    reason: canDecodeTga ? "" : "Only supported true-color, grayscale, and indexed TGA images are decoded to RGBA.",
                },
                CjsImageFormat.rawVariant(metadata, canDecodeTga)
            ];
        }
        else
        {
            variants = [
                CjsImageFormat.rawVariant(metadata, false),
                { kind: "rgba", codec: "rgba8unorm", supported: false, reason: `${metadata.sourceFormat.toUpperCase()} RGBA decode is not implemented yet.`}
            ];
        }
        const preferred = variants.find(v => v.supported);

        return {
            format: metadata.sourceFormat,
            source: values.source || "buffer",
            supported: metadata.sourceFormat ? (variants.some(v => v.supported && v.kind === "rgba") ? "full" : "partial") : "none",
            confidence: metadata.sourceFormat ? 1 : 0,
            preferredOutput: preferred ? preferred.kind : "",
            reason: metadata.sourceFormat ? "Container/header recognized." : "Unrecognized image format.",
            metadata,
            variants,
            warnings: [],
            errors: []
        };
    }
    catch (error)
    {
        return {
            format: expectedType || values.inputType || "",
            source: values.source || "buffer",
            supported: "none",
            confidence: 0,
            preferredOutput: "",
            reason: error.message,
            metadata: null,
            variants: [],
            warnings: [],
            errors: [ error.message ]
        };
    }
}

/**
 * Reads input using normalized format options for the TGA format reader.
 *
 * @param {Uint8Array|ArrayBuffer|ArrayBufferView} input Image bytes.
 * @param {CjsTgaValues} [values=DEFAULT_VALUES] Normalized reader options.
 * @param {string} [expectedType=""] Format the input must be, or "" to accept any.
 * @returns {object} The output selected by `values.emit`.
 * @throws {Error} When the requested output is not implemented for the detected format.
 */
export function readWithValues(input, values = DEFAULT_VALUES, expectedType = "")
{
    const bytes = asUint8Array(input, "Image input");
    const metadata = inspectWithValues(bytes, values, expectedType);

    if (values.emit === OUTPUT_RAW)
    {
        return {
            sourceFormat: metadata.sourceFormat,
            mimeType: CjsImageFormat.imageMimeType(metadata.sourceFormat),
            metadata,
            bytes
        };
    }

    if ((values.emit === OUTPUT_RGBA || values.emit === OUTPUT_IMAGE) && metadata.sourceFormat === "tga")
    {
        return decodeTgaToRgba(bytes, metadata);
    }

    const error = new Error(`${metadata.sourceFormat}: emit "${values.emit}" is not implemented yet`);
    error.code = "CJS_FORMAT_OUTPUT_NOT_IMPLEMENTED";
    error.sourceFormat = metadata.sourceFormat;
    error.emit = values.emit;
    throw error;
}


/**
 * Inspects the supplied bytes without decoding their payload for the TGA format
 * reader.
 *
 * @param {Uint8Array} bytes Candidate bytes.
 * @returns {object} Header metadata; `sourceFormat` is "" when unrecognized.
 */
export function inspectBytes(bytes)
{
    return isTGA(bytes) ? inspectTGA(bytes) : { sourceFormat: "", width: 0, height: 0 };
}








function inspectTGA(bytes)
{
    const descriptor = bytes[17];
    const colorMapEntryBytes = Math.ceil(bytes[7] / 8);
    const colorMapBytes = readU16LE(bytes, 5) * colorMapEntryBytes;
    const imageDataOffset = 18 + bytes[0] + colorMapBytes;
    return {
        sourceFormat: "tga",
        idLength: bytes[0],
        colorMapType: bytes[1],
        colorMapFirst: readU16LE(bytes, 3),
        colorMapLength: readU16LE(bytes, 5),
        colorMapEntryBits: bytes[7],
        colorMapBytes,
        imageDataOffset,
        imageDataBytes: Math.max(0, bytes.byteLength - imageDataOffset),
        width: readU16LE(bytes, 12),
        height: readU16LE(bytes, 14),
        channels: Math.max(bytes[16] / 8, 1),
        imageType: bytes[2],
        bitsPerPixel: bytes[16],
        descriptor,
        alphaBits: descriptor & 0x0f,
        hasAlpha: bytes[16] === 32 || bytes[16] === 16 || bytes[7] === 32 || bytes[7] === 16,
        origin: getTgaOrigin(descriptor),
        pixelFormat: `tga-${bytes[16]}`,
        isCompressed: [ 9, 10, 11 ].includes(bytes[2])
    };
}

function canDecodeTgaToRgba(metadata)
{
    const indexed = [ 1, 9 ].includes(metadata.imageType);
    const direct = [ 2, 3, 10, 11 ].includes(metadata.imageType);
    return hasMinimumTgaDataForRgba(metadata) && (
        (direct && metadata.colorMapType === 0 && [ 8, 15, 16, 24, 32 ].includes(metadata.bitsPerPixel)) ||
        (indexed && metadata.colorMapType === 1 && metadata.colorMapLength > 0 &&
            [ 8, 15, 16, 24, 32 ].includes(metadata.colorMapEntryBits) && [ 8, 16 ].includes(metadata.bitsPerPixel))
    );
}

function hasMinimumTgaDataForRgba(metadata)
{
    if (metadata.byteLength < metadata.imageDataOffset) return false;
    if ([ 9, 10, 11 ].includes(metadata.imageType)) return metadata.imageDataBytes > 0;
    return metadata.imageDataBytes >= metadata.width * metadata.height * Math.ceil(metadata.bitsPerPixel / 8);
}

function decodeTgaToRgba(bytes, metadata)
{
    if (!canDecodeTgaToRgba(metadata))
    {
        throwUnsupported(metadata, "Only true-color, grayscale, and indexed TGA images can be decoded to RGBA.");
    }

    const bytesPerPixel = Math.ceil(metadata.bitsPerPixel / 8);
    const palette = metadata.colorMapType === 1 ? readTgaPalette(bytes, metadata) : null;
    const imageOffset = 18 + metadata.idLength + (palette ? metadata.colorMapLength * (metadata.colorMapEntryBits / 8) : 0);
    metadata.palette = palette;
    const pixelCount = metadata.width * metadata.height;
    const rgba = new Uint8Array(pixelCount * 4);

    let inputOffset = imageOffset;
    let pixelIndex = 0;

    if ([ 1, 2, 3 ].includes(metadata.imageType))
    {
        while (pixelIndex < pixelCount)
        {
            inputOffset = readTgaPixel(bytes, inputOffset, bytesPerPixel, metadata, rgba, pixelIndex++);
        }
    }
    else
    {
        while (pixelIndex < pixelCount)
        {
            const packet = bytes[inputOffset++];
            const count = (packet & 0x7f) + 1;
            if (packet & 0x80)
            {
                const pixel = readTgaPixelBytes(bytes, inputOffset, bytesPerPixel, metadata);
                inputOffset += bytesPerPixel;
                for (let i = 0; i < count && pixelIndex < pixelCount; i++) writeTgaPixel(rgba, pixelIndex++, pixel, metadata);
            }
            else
            {
                for (let i = 0; i < count && pixelIndex < pixelCount; i++)
                {
                    inputOffset = readTgaPixel(bytes, inputOffset, bytesPerPixel, metadata, rgba, pixelIndex++);
                }
            }
        }
    }

    return {
        sourceFormat: "tga",
        mimeType: "image/x-tga",
        width: metadata.width,
        height: metadata.height,
        pixelFormat: "rgba8unorm",
        strideBytes: metadata.width * 4,
        origin: "top-left",
        colorSpace: "srgb",
        alphaMode: metadata.hasAlpha ? "straight" : "opaque",
        metadata,
        data: rgba
    };
}



function readTgaPixel(bytes, offset, bytesPerPixel, metadata, rgba, pixelIndex)
{
    const pixel = readTgaPixelBytes(bytes, offset, bytesPerPixel, metadata);
    writeTgaPixel(rgba, pixelIndex, pixel, metadata);
    return offset + bytesPerPixel;
}

function readTgaPixelBytes(bytes, offset, bytesPerPixel, metadata)
{
    if (offset + bytesPerPixel > bytes.byteLength) throwUnsupported(metadata, "TGA pixel data is truncated.");

    if ([ 1, 9 ].includes(metadata.imageType))
    {
        const index = bytesPerPixel === 2 ? readU16LE(bytes, offset) : bytes[offset];
        return metadata.palette[index - metadata.colorMapFirst] || [ 0, 0, 0, 0 ];
    }

    if (metadata.imageType === 3 || metadata.imageType === 11)
    {
        const value = bytes[offset];
        return [ value, value, value, bytesPerPixel > 1 ? bytes[offset + 1] : 255 ];
    }

    if (bytesPerPixel === 2)
    {
        const value = readU16LE(bytes, offset);
        const r = ((value >>> 10) & 0x1f) * 255 / 31;
        const g = ((value >>> 5) & 0x1f) * 255 / 31;
        const b = (value & 0x1f) * 255 / 31;
        const a = metadata.bitsPerPixel === 15 || (metadata.descriptor & 0x0f) === 0
            ? 255
            : value & 0x8000 ? 255 : 0;
        return [ r, g, b, a ];
    }

    return [
        bytes[offset + 2],
        bytes[offset + 1],
        bytes[offset],
        bytesPerPixel === 4 ? bytes[offset + 3] : 255
    ];
}

function readTgaPalette(bytes, metadata)
{
    const entryBytes = Math.ceil(metadata.colorMapEntryBits / 8);
    const offset = 18 + metadata.idLength;
    const end = offset + metadata.colorMapLength * entryBytes;
    if (end > bytes.byteLength)
    {
        throwUnsupported(metadata, "TGA color map is truncated.");
    }

    const palette = [];
    for (let i = 0; i < metadata.colorMapLength; i++)
    {
        palette.push(readTgaColor(bytes, offset + i * entryBytes, entryBytes, metadata.colorMapEntryBits));
    }
    return palette;
}

function readTgaColor(bytes, offset, entryBytes, entryBits)
{
    if (entryBytes === 2)
    {
        const value = readU16LE(bytes, offset);
        return [
            Math.round(((value >>> 10) & 0x1f) * 255 / 31),
            Math.round(((value >>> 5) & 0x1f) * 255 / 31),
            Math.round((value & 0x1f) * 255 / 31),
            entryBits === 16 && (value & 0x8000) ? 255 : entryBits === 16 ? 0 : 255
        ];
    }
    return [
        bytes[offset + 2],
        bytes[offset + 1],
        bytes[offset],
        entryBits === 32 ? bytes[offset + 3] : 255
    ];
}

function writeTgaPixel(rgba, pixelIndex, pixel, metadata)
{
    const offset = getTgaOutputOffset(metadata, pixelIndex) * 4;
    rgba[offset] = pixel[0];
    rgba[offset + 1] = pixel[1];
    rgba[offset + 2] = pixel[2];
    rgba[offset + 3] = pixel[3];
}

function getTgaOutputOffset(metadata, pixelIndex)
{
    const xInput = pixelIndex % metadata.width;
    const yInput = Math.floor(pixelIndex / metadata.width);
    const x = metadata.origin.endsWith("right") ? metadata.width - 1 - xInput : xInput;
    const y = metadata.origin.startsWith("top") ? yInput : metadata.height - 1 - yInput;
    return y * metadata.width + x;
}

function getTgaOrigin(descriptor)
{
    const top = !!(descriptor & 0x20);
    const right = !!(descriptor & 0x10);
    return `${top ? "top" : "bottom"}-${right ? "right" : "left"}`;
}

function throwUnsupported(metadata, message)
{
    const error = new Error(`tga: ${message}`);
    error.code = "CJS_FORMAT_OUTPUT_NOT_SUPPORTED";
    error.sourceFormat = metadata.sourceFormat;
    throw error;
}



