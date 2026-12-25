import { toJsonWithByteSummary as toJsonValue } from "../../../format/jsonPolicies.js";
import { asUint8Array, readFourCc } from "../../../format/bytes.js";
import { convertWemToOgg } from "./wemToOgg.js";
import { getPcmDecoder } from "./pcmDecoders.js";

export const OUTPUT_RAW = "raw";
export const OUTPUT_JSON = "json";
export const OUTPUT_WEM_JSON = "wemJson";
export const OUTPUT_OGG = "ogg";
export const OUTPUT_PCM = "pcm";

/**
 * Normalized WEM reader options.
 *
 * @typedef {object} CjsWemValues
 * @property {string} emit Output to emit.
 * @property {string} inputType Normalized input type, defaulting to "wem".
 * @property {string} source Source label reported by support probes.
 * @property {Uint8Array} [codebooks] Packed codebook library override for Ogg repacking.
 */
export const DEFAULT_VALUES = {
    emit: OUTPUT_RAW,
    inputType: "wem",
    source: ""
};

/**
 * Wwise RIFF format tags mapped to codec names.
 *
 * Tag meanings follow the publicly documented behavior of Wwise media as
 * observed by community tooling (ww2ogg, vgmstream, wwiser). Unknown tags are
 * reported as `wwise-format-0x<tag>` rather than rejected.
 */
export const WEM_CODEC_NAMES = {
    0x0001: "pcm",
    0x0002: "wwise-ima-adpcm",
    0x0069: "wwise-ima-adpcm",
    0x0165: "xma2",
    0x0166: "xma2",
    0x3040: "wwise-opus",
    0x3041: "wwise-opus-nx",
    0x3042: "wwise-opus-wem",
    0x8311: "wwise-ptadpcm",
    0xaac0: "aac",
    0xfffe: "pcm-extensible",
    0xffff: "wwise-vorbis"
};

/**
 * Normalizes reader options against their supported defaults for the WEM format
 * reader.
 *
 * @param {CjsWemValues} [base=DEFAULT_VALUES] Base option profile.
 * @param {Partial<CjsWemValues>} [options={}] Caller options merged over the base.
 * @param {string} [readerName="CjsWemFormat"] Reader name used in error messages.
 * @returns {CjsWemValues} The merged, normalized options.
 */
export function normalizeValues(base = DEFAULT_VALUES, options = {}, readerName = "CjsWemFormat")
{
    const values = { ...DEFAULT_VALUES, ...(base || {}), ...(options || {}) };
    values.inputType = values.inputType ? String(values.inputType).replace(/^\./u, "").toLowerCase() : "wem";
    values.emit = normalizeEmit(values.emit, readerName);
    return values;
}

/**
 * Normalizes the requested output representation for the WEM format reader.
 *
 * @param {string|null|undefined} emit Requested output name.
 * @param {string} readerName Reader name used in error messages.
 * @returns {string} The output name, "raw" when none was given.
 * @throws {TypeError} When the emit value is unknown.
 */
export function normalizeEmit(emit, readerName)
{
    if (emit === undefined || emit === null) return OUTPUT_RAW;
    if ([ OUTPUT_RAW, OUTPUT_WEM_JSON, OUTPUT_OGG, OUTPUT_PCM ].includes(emit)) return emit;
    throw new TypeError(`${readerName}: unknown emit value ${JSON.stringify(emit)}`);
}

/**
 * Test for a Wwise RIFF/RIFX WAVE signature.
 *
 * @param {Uint8Array} bytes Candidate bytes.
 * @returns {boolean} True when a RIFF or RIFX WAVE container is present.
 */
export function isWEM(bytes)
{
    if (bytes.byteLength < 12) return false;
    const container = readFourCc(bytes, 0);
    return (container === "RIFF" || container === "RIFX") && readFourCc(bytes, 8) === "WAVE";
}

/**
 * Inspect Wwise media bytes without decoding audio data.
 *
 * Reports the chunk map, `fmt ` fields, codec identity, and Vorbis sample
 * count/duration when present. Inspection never throws on unknown chunks or
 * codecs; truncated trailing chunks stop the walk.
 *
 * @param {Uint8Array} bytes Wem bytes.
 * @returns {object} Wem metadata.
 */
export function inspectWEM(bytes)
{
    const littleEndian = readFourCc(bytes, 0) !== "RIFX";
    const info = {
        sourceFormat: "wem",
        container: readFourCc(bytes, 0),
        littleEndian,
        riffSize: readU32(bytes, 4, littleEndian),
        codec: "",
        codecTag: 0,
        channels: 0,
        sampleRate: 0,
        byteRate: 0,
        blockAlign: 0,
        bitsPerSample: 0,
        extraSize: 0,
        sampleCount: 0,
        durationSeconds: 0,
        dataOffset: 0,
        dataBytes: 0,
        vorbis: null,
        chunks: []
    };

    let offset = 12;
    let fmtOffset = 0;
    let fmtSize = 0;
    let vorbOffset = 0;
    let vorbSize = 0;

    while (offset + 8 <= bytes.byteLength)
    {
        const id = readFourCc(bytes, offset);
        const size = readU32(bytes, offset + 4, littleEndian);
        const dataOffset = offset + 8;
        if (dataOffset + size > bytes.byteLength)
        {
            info.chunks.push({ id, offset, dataOffset, size, truncated: true });
            break;
        }
        info.chunks.push({ id, offset, dataOffset, size });

        if (id === "fmt " && size >= 16)
        {
            fmtOffset = dataOffset;
            fmtSize = size;
            info.codecTag = readU16(bytes, dataOffset, littleEndian);
            info.channels = readU16(bytes, dataOffset + 2, littleEndian);
            info.sampleRate = readU32(bytes, dataOffset + 4, littleEndian);
            info.byteRate = readU32(bytes, dataOffset + 8, littleEndian);
            info.blockAlign = readU16(bytes, dataOffset + 12, littleEndian);
            info.bitsPerSample = readU16(bytes, dataOffset + 14, littleEndian);
            if (size >= 18) info.extraSize = readU16(bytes, dataOffset + 16, littleEndian);
            info.codec = WEM_CODEC_NAMES[info.codecTag] || `wwise-format-0x${info.codecTag.toString(16).padStart(4, "0")}`;
        }
        if (id === "vorb")
        {
            vorbOffset = dataOffset;
            vorbSize = size;
        }
        if (id === "data")
        {
            info.dataOffset = dataOffset;
            info.dataBytes = size;
        }

        offset = dataOffset + size + (size & 1);
    }

    if (info.codec === "wwise-vorbis")
    {
        // Wwise Vorbis stores its sample count in a separate "vorb" chunk, or
        // inline in "fmt " at +0x18 when the fmt chunk is 0x42 bytes.
        if (!vorbOffset && fmtSize === 0x42)
        {
            vorbOffset = fmtOffset + 0x18;
            vorbSize = fmtSize - 0x18;
        }
        if (vorbOffset && vorbOffset + 4 <= bytes.byteLength)
        {
            info.sampleCount = readU32(bytes, vorbOffset, littleEndian);
            info.vorbis = {
                vorbOffset,
                vorbSize,
                inline: fmtSize === 0x42,
                sampleCount: info.sampleCount
            };
        }
    }

    if (info.sampleCount && info.sampleRate)
    {
        info.durationSeconds = info.sampleCount / info.sampleRate;
    }
    else if ((info.codec === "pcm" || info.codec === "pcm-extensible") && info.byteRate)
    {
        info.durationSeconds = info.dataBytes / info.byteRate;
    }

    return info;
}

/**
 * Inspects input using normalized format options for the WEM format reader.
 *
 * @param {Uint8Array|ArrayBuffer|ArrayBufferView} input WEM bytes.
 * @param {CjsWemValues} [values=DEFAULT_VALUES] Normalized reader options.
 * @returns {object} Header metadata with `byteLength`, `source` and the parsed RIFF fields.
 * @throws {TypeError} When the input is not a RIFF/RIFX WAVE container.
 */
export function inspectWithValues(input, values = DEFAULT_VALUES)
{
    const bytes = asUint8Array(input, "Wem input");
    if (!isWEM(bytes))
    {
        throw new TypeError("CjsWemFormat: expected a RIFF/RIFX WAVE (wem) container");
    }
    return {
        byteLength: bytes.byteLength,
        source: values.source || "buffer",
        ...inspectWEM(bytes)
    };
}

/**
 * Reports whether input is supported under normalized format options for the WEM
 * format reader.
 *
 * @param {Uint8Array|ArrayBuffer|ArrayBufferView} input WEM bytes.
 * @param {CjsWemValues} [values=DEFAULT_VALUES] Normalized reader options.
 * @returns {object} Support report with `supported`, `variants`, `metadata` and `errors`.
 */
export function probeSupportWithValues(input, values = DEFAULT_VALUES)
{
    try
    {
        const metadata = inspectWithValues(input, values);
        const oggSupport = getOggSupport(metadata);
        const pcmSupport = getPcmSupport(metadata);
        return {
            format: "wem",
            source: values.source || "buffer",
            supported: metadata.codec ? "partial" : "none",
            confidence: metadata.codec ? 1 : 0.5,
            preferredOutput: oggSupport.supported ? OUTPUT_OGG : (pcmSupport.supported ? OUTPUT_PCM : "raw"),
            reason: metadata.codec
                ? (oggSupport.supported
                    ? "Wwise Vorbis recognized; repacks losslessly to Ogg Vorbis."
                    : (metadata.codec === "wwise-vorbis"
                        ? oggSupport.reason
                        : "Wwise media container recognized; payloads pass through undecoded."))
                : "RIFF/RIFX container recognized but no fmt chunk was found.",
            metadata,
            variants: [
                {
                    kind: "raw",
                    codec: metadata.codec || "unknown",
                    mimeType: "application/octet-stream",
                    supported: true,
                },
                {
                    kind: OUTPUT_OGG,
                    codec: "vorbis",
                    mimeType: "audio/ogg",
                    supported: oggSupport.supported,
                    reason: oggSupport.supported ? "" : oggSupport.reason
                },
                {
                    kind: OUTPUT_PCM,
                    codec: "float32",
                    supported: pcmSupport.supported,
                    reason: pcmSupport.supported ? "" : pcmSupport.reason
                }
            ],
            warnings: [],
            errors: []
        };
    }
    catch (error)
    {
        return {
            format: "wem",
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

// PCM decode routing by codec: a decoder registered for the codec (see
// pcmDecoders.js; PTADPCM is opt-in) decodes first; uncompressed 16-bit PCM
// deinterleaves directly. Compressed codecs with their own containers
// (Vorbis, Opus, XMA) are not decoded here - Vorbis repacks to Ogg instead
// (OUTPUT_OGG).
function decodeToPcm(bytes, metadata)
{
    const decoder = getPcmDecoder(metadata.codec);
    if (decoder)
    {
        return decoder.decode(bytes, metadata);
    }
    if ((metadata.codec === "pcm" || metadata.codec === "pcm-extensible") && metadata.bitsPerSample === 16)
    {
        const channels = Math.max(1, metadata.channels);
        const sampleCount = Math.floor(metadata.dataBytes / (2 * channels));
        const channelData = [];
        for (let channel = 0; channel < channels; channel++)
        {
            channelData.push(new Float32Array(sampleCount));
        }
        for (let i = 0; i < sampleCount; i++)
        {
            for (let channel = 0; channel < channels; channel++)
            {
                const at = metadata.dataOffset + (i * channels + channel) * 2;
                const raw = bytes[at] | (bytes[at + 1] << 8);
                channelData[channel][i] = (raw >= 0x8000 ? raw - 0x10000 : raw) / 32768;
            }
        }
        return { channelData, sampleCount, sampleRate: metadata.sampleRate, channels };
    }
    const error = new Error(`wem: pcm decode is not supported for codec ${metadata.codec || "unknown"}${metadata.codec === "wwise-ptadpcm" ? " (no PTADPCM decoder registered)" : ""}`);
    error.code = "CJS_FORMAT_OUTPUT_NOT_SUPPORTED";
    error.sourceFormat = "wem";
    throw error;
}

function getPcmSupport(metadata)
{
    if (getPcmDecoder(metadata.codec)) return { supported: true, reason: "" };
    if ((metadata.codec === "pcm" || metadata.codec === "pcm-extensible") && metadata.bitsPerSample === 16)
    {
        return { supported: true, reason: "" };
    }
    return {
        supported: false,
        reason: metadata.codec === "wwise-ptadpcm"
            ? "No PTADPCM decoder is registered; see CjsWemFormat.registerPcmDecoder."
            : "PCM decode covers 16-bit PCM and registered codecs; use the ogg emit for Wwise Vorbis."
    };
}

function getOggSupport(metadata)
{
    if (metadata.codec !== "wwise-vorbis")
    {
        return {
            supported: false,
            reason: "Only Wwise Vorbis media can be repacked to Ogg."
        };
    }

    const vorbSize = metadata.vorbis ? metadata.vorbis.vorbSize : 0;
    if (vorbSize === 0x28 || vorbSize === 0x2c)
    {
        return {
            supported: false,
            reason: "Wwise Vorbis recognized, but old header-triad Wwise Vorbis is not supported by this repacker."
        };
    }

    if (!metadata.vorbis)
    {
        return {
            supported: false,
            reason: "Wwise Vorbis recognized, but no Vorbis layout metadata was found."
        };
    }

    return { supported: true, reason: "" };
}

/**
 * Reads input using normalized format options for the WEM format reader.
 *
 * @param {Uint8Array|ArrayBuffer|ArrayBufferView} input WEM bytes.
 * @param {CjsWemValues} [values=DEFAULT_VALUES] Normalized reader options.
 * @returns {object} The output selected by `values.emit`.
 * @throws {Error} When the requested output is not implemented for the detected format.
 */
export function readWithValues(input, values = DEFAULT_VALUES)
{
    const bytes = asUint8Array(input, "Wem input");
    const metadata = inspectWithValues(bytes, values);
    if (values.emit === OUTPUT_WEM_JSON) return metadata;
    if (values.emit === OUTPUT_OGG)
    {
        if (metadata.codec !== "wwise-vorbis")
        {
            const error = new Error(`wem: only Wwise Vorbis can be repacked to Ogg (found ${metadata.codec || "unknown"})`);
            error.code = "CJS_FORMAT_OUTPUT_NOT_SUPPORTED";
            error.sourceFormat = "wem";
            throw error;
        }
        const ogg = convertWemToOgg(bytes, { codebooks: values.codebooks });
        return {
            sourceFormat: "wem",
            outputFormat: "ogg",
            codec: "vorbis",
            mimeType: "audio/ogg",
            sampleCount: ogg.sampleCount,
            sampleRate: ogg.sampleRate,
            channels: ogg.channels,
            durationSeconds: ogg.durationSeconds,
            loop: ogg.loop,
            pageCount: ogg.pageCount,
            metadata,
            bytes: ogg.bytes
        };
    }
    if (values.emit === OUTPUT_PCM)
    {
        const decoded = decodeToPcm(bytes, metadata);
        return {
            sourceFormat: "wem",
            outputFormat: OUTPUT_PCM,
            codec: "float32",
            sourceCodec: metadata.codec,
            sampleCount: decoded.sampleCount,
            sampleRate: decoded.sampleRate,
            channels: decoded.channels,
            durationSeconds: decoded.sampleRate ? decoded.sampleCount / decoded.sampleRate : 0,
            channelData: decoded.channelData,
            metadata
        };
    }
    if (values.emit === OUTPUT_RAW)
    {
        return {
            sourceFormat: "wem",
            codec: metadata.codec,
            mimeType: "application/octet-stream",
            metadata,
            bytes
        };
    }

    const error = new Error(`wem: emit "${values.emit}" is not implemented yet`);
    error.code = "CJS_FORMAT_OUTPUT_NOT_IMPLEMENTED";
    error.sourceFormat = "wem";
    error.emit = values.emit;
    throw error;
}

/** The shared JSON policy for this reader, under the name its callers use. */
export { toJsonValue };


function readU16(bytes, offset, littleEndian)
{
    return littleEndian
        ? bytes[offset] | (bytes[offset + 1] << 8)
        : (bytes[offset] << 8) | bytes[offset + 1];
}

function readU32(bytes, offset, littleEndian)
{
    return littleEndian
        ? (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] * 0x1000000)) >>> 0
        : ((bytes[offset] * 0x1000000) + (bytes[offset + 1] << 16) + (bytes[offset + 2] << 8) + bytes[offset + 3]) >>> 0;
}

