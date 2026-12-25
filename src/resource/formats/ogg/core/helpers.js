import { StreamType } from "../../../consts/streamType.js";
import { toJsonWithByteSummary as toJsonValue } from "../../../format/jsonPolicies.js";
import { asUint8Array, readU16BE, readU16LE, readU24BE, readU32BE, readU32LE } from "../../../format/bytes.js";
import { decodeVorbis } from "./vorbis.js";

export const OUTPUT_RAW = "raw";
export const OUTPUT_JSON = "json";
export const OUTPUT_PCM = "pcm";
export const OUTPUT_AUDIO = "audio";

/**
 * Normalized Ogg reader options.
 *
 * @typedef {object} OggValues
 * @property {string} emit Output to produce: "raw", "json", "oggJson", "audio" or "pcm".
 * @property {string} inputType Expected source format; "ogg".
 * @property {string} source Source label reported in metadata; empty means "buffer".
 */

/**
 * Byte input accepted by the Ogg reader.
 *
 * @typedef {Uint8Array|ArrayBuffer|ArrayBufferView} OggInput
 */

/** @type {OggValues} */
export const DEFAULT_VALUES = {
    emit: OUTPUT_RAW,
    inputType: "ogg",
    source: ""
};

/**
 * Normalizes reader options against their supported defaults for the Ogg format
 * reader.
 *
 * @param {OggValues} [base=DEFAULT_VALUES] Values the options are layered over.
 * @param {object} [options={}] Caller options to merge.
 * @param {string} [options.emit] Output to produce.
 * @param {string} [options.inputType] Expected source format.
 * @param {string} [options.source] Source label.
 * @param {string} [readerName="CjsOggFormat"] Name used in error messages.
 * @returns {OggValues} The merged, validated values.
 * @throws {TypeError} When options is not an object, holds an unknown key, or names an unknown emit value.
 */
export function normalizeValues(base = DEFAULT_VALUES, options = {}, readerName = "CjsOggFormat")
{
    if (!options || typeof options !== "object" || Array.isArray(options))
    {
        throw new TypeError(`${readerName}: options must be an object`);
    }
    const allowed = new Set([ "emit", "inputType", "source" ]);
    for (const key of Object.keys(options))
    {
        if (!allowed.has(key)) throw new TypeError(`${readerName}: unknown option ${JSON.stringify(key)}`);
    }
    const values = { ...DEFAULT_VALUES, ...(base || {}), ...options };
    if (![ OUTPUT_RAW, OUTPUT_JSON, "oggJson", "audio", "pcm" ].includes(values.emit))
    {
        throw new TypeError(`${readerName}: unknown emit value ${JSON.stringify(values.emit)}`);
    }
    return values;
}

/**
 * Reports whether the supplied bytes begin with an Ogg page signature for the
 * Ogg format reader.
 *
 * @param {Uint8Array} bytes Bytes to test.
 * @returns {boolean} True when the bytes start with "OggS".
 */
export function isOGG(bytes)
{
    return bytes.byteLength >= 4 && ascii(bytes, 0, 4) === "OggS";
}

/**
 * Inspects input using normalized format options for the Ogg format reader.
 *
 * @param {OggInput} input Ogg bytes.
 * @param {OggValues} [values=DEFAULT_VALUES] Normalized reader options.
 * @param {string} [expectedType="ogg"] Source format the input must report; empty skips the check.
 * @returns {object} Page, stream and track metadata plus byteLength and source.
 * @throws {TypeError} When the input is not an Ogg container or reports a different source format.
 */
export function inspectWithValues(input, values = DEFAULT_VALUES, expectedType = "ogg")
{
    const bytes = asUint8Array(input, "OGG input");
    if (!isOGG(bytes)) throw new TypeError("CjsOggFormat: input is not an Ogg container");
    const metadata = inspectOgg(bytes);
    if (expectedType && metadata.sourceFormat !== expectedType)
    {
        throw new TypeError(`CjsOggFormat: expected ${expectedType}, got ${metadata.sourceFormat}`);
    }
    return { ...metadata, byteLength: bytes.byteLength, source: values.source || "buffer" };
}

/**
 * Reports whether input is supported under normalized format options for the Ogg
 * format reader.
 *
 * @param {OggInput} input Ogg bytes.
 * @param {OggValues} [values=DEFAULT_VALUES] Normalized reader options.
 * @returns {object} Support report with format, supported, preferredOutput, metadata, variants, warnings and errors.
 */
export function probeSupportWithValues(input, values = DEFAULT_VALUES)
{
    try
    {
        const metadata = inspectWithValues(input, values);
        const mimeType = getOggMimeType(metadata);
        const variants = [
            {
                kind: "raw",
                codec: "ogg",
                mimeType,
                supported: true,
            },
            {
                kind: "pcm",
                codec: metadata.codec === "vorbis" ? "float32" : "pcm",
                supported: metadata.codec === "vorbis",
                reason: metadata.codec === "vorbis" ? "" : "Only Ogg Vorbis PCM decode is implemented."
            }
        ];
        if (metadata.streamType & StreamType.STREAM_VIDEO)
        {
            variants.push({
                kind: "decoded",
                codec: "frames",
                supported: false,
                reason: "OGG Theora frame decode is not implemented yet."
            });
        }
        const pcmSupported = metadata.codec === "vorbis";
        return {
            format: "ogg",
            source: values.source || "buffer",
            supported: "partial",
            confidence: 1,
            preferredOutput: pcmSupported ? "pcm" : (metadata.sourceFormat ? "raw" : ""),
            reason: pcmSupported
                ? "Ogg Vorbis recognized; PCM decode is supported."
                : "Ogg pages and codec headers are recognized; raw Ogg passthrough is available.",
            metadata,
            variants,
            warnings: [],
            errors: []
        };
    }
    catch (error)
    {
        return {
            format: "ogg",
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
 * Reads input using normalized format options for the Ogg format reader.
 *
 * @param {OggInput} input Ogg bytes.
 * @param {OggValues} [values=DEFAULT_VALUES] Normalized reader options; emit selects the output.
 * @returns {object} Raw bytes with metadata, the metadata alone, or interleaved float32 PCM with channel data.
 * @throws {Error} When PCM is requested for a non-Vorbis stream or the emit value is not implemented.
 */
export function readWithValues(input, values = DEFAULT_VALUES)
{
    const bytes = asUint8Array(input, "OGG input");
    const metadata = inspectWithValues(bytes, values);
    if (values.emit === OUTPUT_RAW)
    {
        return {
            sourceFormat: "ogg",
            mimeType: getOggMimeType(metadata),
            metadata,
            bytes
        };
    }
    if (values.emit === OUTPUT_JSON || values.emit === "oggJson") return metadata;
    if (values.emit === OUTPUT_PCM || values.emit === OUTPUT_AUDIO)
    {
        if (metadata.codec !== "vorbis")
        {
            const error = new Error(`ogg: PCM decode supports Vorbis only (found ${metadata.codec})`);
            error.code = "CJS_FORMAT_OUTPUT_NOT_SUPPORTED";
            throw error;
        }
        const decoded = decodeVorbis(bytes);
        const data = new Float32Array(decoded.sampleCount * decoded.channels);
        for (let channel = 0; channel < decoded.channels; channel++)
        {
            const samples = decoded.channelData[channel];
            for (let i = 0; i < decoded.sampleCount; i++)
            {
                data[i * decoded.channels + channel] = samples[i];
            }
        }
        return {
            sourceFormat: "ogg",
            codec: "vorbis",
            audioFormat: "float32",
            sampleFormat: "float32",
            sampleRate: decoded.sampleRate,
            channels: decoded.channels,
            interleaving: "interleaved",
            frameCount: decoded.sampleCount,
            durationSeconds: decoded.sampleRate ? decoded.sampleCount / decoded.sampleRate : 0,
            vendor: decoded.vendor,
            comments: decoded.comments,
            loop: decoded.loop,
            channelData: decoded.channelData,
            metadata,
            data
        };
    }
    const error = new Error(`ogg: emit "${values.emit}" is not implemented yet`);
    error.code = "CJS_FORMAT_OUTPUT_NOT_IMPLEMENTED";
    throw error;
}

/** The shared JSON policy for this reader, under the name its callers use. */
export { toJsonValue };

function getOggMimeType(metadata)
{
    if (metadata.streamType & StreamType.STREAM_VIDEO) return "video/ogg";
    if (metadata.streamType & StreamType.STREAM_AUDIO) return "audio/ogg";
    return "application/ogg";
}

function inspectOgg(bytes)
{
    const streams = new Map();
    let offset = 0;
    let pageCount = 0;
    while (offset + 27 <= bytes.byteLength)
    {
        if (ascii(bytes, offset, 4) !== "OggS") throw new Error(`ogg: invalid page at byte ${offset}`);
        const version = bytes[offset + 4];
        if (version !== 0) throw new Error(`ogg: unsupported stream version ${version}`);
        const headerType = bytes[offset + 5];
        if (headerType & 0xf8) throw new Error(`ogg: reserved header flags at byte ${offset}`);
        const granulePosition = readU64LE(bytes, offset + 6);
        const serial = readU32LE(bytes, offset + 14);
        const sequence = readU32LE(bytes, offset + 18);
        const segmentCount = bytes[offset + 26];
        const tableOffset = offset + 27;
        const payloadOffset = tableOffset + segmentCount;
        if (payloadOffset > bytes.byteLength) throw new Error("ogg: truncated segment table");
        let payloadLength = 0;
        for (let i = 0; i < segmentCount; i++) payloadLength += bytes[tableOffset + i];
        if (payloadOffset + payloadLength > bytes.byteLength) throw new Error("ogg: truncated page payload");
        const pageLength = 27 + segmentCount + payloadLength;
        const expectedChecksum = readU32LE(bytes, offset + 22);
        if (computeOggCrc(bytes, offset, pageLength) !== expectedChecksum)
        {
            throw new Error(`ogg: page checksum mismatch at byte ${offset}`);
        }
        const stream = streams.get(serial) || {
            serial,
            pages: 0,
            firstPacket: [],
            packetBytes: 0,
            firstPacketComplete: false,
            packetOpen: false,
            codec: "",
            streamType: 0,
            payloadBytes: 0
        };
        const continued = !!(headerType & 0x01);
        if (stream.pages === 0 && !(headerType & 0x02)) throw new Error(`ogg: first page of stream ${serial} is missing BOS`);
        if (stream.pages === 0 && continued) throw new Error(`ogg: first page of stream ${serial} is marked continued`);
        if (stream.eosSeen) throw new Error(`ogg: page follows EOS for stream ${serial}`);
        if (stream.pages > 0 && continued !== stream.packetOpen)
        {
            throw new Error(`ogg: continued-page state mismatch for stream ${serial}`);
        }
        if ((headerType & 0x02) && stream.pages !== 0) throw new Error(`ogg: BOS page is not first for stream ${serial}`);
        if (stream.lastSequence !== undefined && sequence !== stream.lastSequence + 1)
        {
            throw new Error(`ogg: page sequence mismatch for stream ${serial}`);
        }
        if (stream.pages === 0)
        {
            stream.firstSequence = sequence;
            stream.firstGranulePosition = granulePosition;
            stream.bos = !!(headerType & 0x02);
        }
        stream.pages++;
        stream.payloadBytes += payloadLength;
        collectFirstPacket(stream, bytes, payloadOffset, tableOffset, segmentCount);
        if ((headerType & 0x04) && stream.packetOpen) throw new Error(`ogg: EOS page leaves a packet continued for stream ${serial}`);
        stream.lastGranulePosition = granulePosition;
        stream.granulePosition = granulePosition;
        stream.lastSequence = sequence;
        stream.eos = !!(headerType & 0x04);
        stream.eosSeen = stream.eos;
        streams.set(serial, stream);
        pageCount++;
        offset = payloadOffset + payloadLength;
    }
    if (offset !== bytes.byteLength) throw new Error(`ogg: truncated trailing page at byte ${offset}`);
    if (!pageCount) throw new Error("ogg: no pages found");
    const tracks = Array.from(streams.values()).map(stream => decodeCodec(stream));
    const primary = tracks.find(track => track.streamType !== 0) || tracks[0];
    return {
        outputStreams: tracks.reduce((flags, track) => flags | track.streamType, 0),
        sourceFormat: "ogg",
        pageCount,
        streamCount: tracks.length,
        codec: (primary && primary.codec) || "ogg",
        streamType: primary ? primary.streamType : 0,
        tracks
    };
}

function computeOggCrc(bytes, offset, length)
{
    let crc = 0;
    for (let i = 0; i < length; i++)
    {
        const relative = i;
        const value = relative >= 22 && relative < 26 ? 0 : bytes[offset + relative];
        crc ^= value << 24;
        for (let bit = 0; bit < 8; bit++)
        {
            crc = (crc & 0x80000000) ? ((crc << 1) ^ 0x04c11db7) : (crc << 1);
        }
    }
    return crc >>> 0;
}

function collectFirstPacket(stream, bytes, payloadOffset, tableOffset, segmentCount)
{
    let cursor = payloadOffset;
    let lastLength = 0;
    for (let i = 0; i < segmentCount; i++)
    {
        const length = bytes[tableOffset + i];
        if (!stream.firstPacketComplete && stream.packetBytes < 64)
        {
            const copyLength = Math.min(length, 64 - stream.packetBytes);
            stream.firstPacket.push(...bytes.subarray(cursor, cursor + copyLength));
            stream.packetBytes += copyLength;
        }
        cursor += length;
        lastLength = length;
        if (length < 255)
        {
            if (!stream.firstPacketComplete) stream.firstPacketComplete = true;
        }
    }
    stream.packetOpen = segmentCount > 0 && lastLength === 255;
}

function decodeCodec(stream)
{
    const packet = Uint8Array.from(stream.firstPacket);
    if (matches(packet, [ 1, 0x76, 0x6f, 0x72, 0x62, 0x69, 0x73 ]))
    {
        if (packet.length < 30) throw new Error(`ogg: truncated Vorbis identification header for stream ${stream.serial}`);
        if (readU32LE(packet, 7) !== 0 || !packet[11] || !readU32LE(packet, 12))
        {
            throw new Error(`ogg: invalid Vorbis identification header for stream ${stream.serial}`);
        }
        stream.codec = "vorbis";
        stream.streamType = StreamType.STREAM_AUDIO;
        stream.channels = packet[11] || 0;
        stream.sampleRate = readU32LE(packet, 12);
        stream.bitrateMaximum = readS32LE(packet, 16);
        stream.bitrateNominal = readS32LE(packet, 20);
        stream.bitrateMinimum = readS32LE(packet, 24);
        addAudioTiming(stream, 0);
    }
    else if (matches(packet, [ 0x4f, 0x70, 0x75, 0x73, 0x48, 0x65, 0x61, 0x64 ]))
    {
        if (packet.length < 19 || packet[8] !== 1 || !packet[9] || (packet[18] && packet.length < 21 + packet[9]))
        {
            throw new Error(`ogg: invalid OpusHead packet for stream ${stream.serial}`);
        }
        stream.codec = "opus";
        stream.streamType = StreamType.STREAM_AUDIO;
        stream.channels = packet[9] || 0;
        stream.preSkip = readU16LE(packet, 10);
        stream.inputSampleRate = readU32LE(packet, 12);
        stream.sampleRate = 48000;
        stream.outputGain = readS16LE(packet, 16);
        stream.mappingFamily = packet[18] || 0;
        addAudioTiming(stream, stream.preSkip);
    }
    else if (matches(packet, [ 0x80, 0x74, 0x68, 0x65, 0x6f, 0x72, 0x61 ]))
    {
        if (packet.length < 42) throw new Error(`ogg: truncated Theora identification header for stream ${stream.serial}`);
        stream.codec = "theora";
        stream.streamType = StreamType.STREAM_VIDEO;
        stream.frameWidth = readU16BE(packet, 10) * 16;
        stream.frameHeight = readU16BE(packet, 12) * 16;
        stream.width = readU24BE(packet, 14);
        stream.height = readU24BE(packet, 17);
        stream.frameRateNumerator = readU32BE(packet, 22);
        stream.frameRateDenominator = readU32BE(packet, 26);
        stream.frameRate = stream.frameRateDenominator
            ? stream.frameRateNumerator / stream.frameRateDenominator
            : 0;
        stream.pixelAspectNumerator = readU24BE(packet, 30);
        stream.pixelAspectDenominator = readU24BE(packet, 33);
        stream.pixelAspectRatio = stream.pixelAspectDenominator
            ? stream.pixelAspectNumerator / stream.pixelAspectDenominator
            : 0;
        stream.colorSpace = packet[36] || 0;
    }
    delete stream.firstPacket;
    delete stream.packetBytes;
    delete stream.firstPacketComplete;
    delete stream.packetOpen;
    return stream;
}

function addAudioTiming(stream, preSkip)
{
    stream.granulePosition = stream.lastGranulePosition;
    const granule = typeof stream.lastGranulePosition === "number"
        ? stream.lastGranulePosition
        : typeof stream.lastGranulePosition === "string" && /^\d+$/u.test(stream.lastGranulePosition)
            ? Number(stream.lastGranulePosition)
            : null;
    if (granule === null || !Number.isSafeInteger(granule)) return;
    stream.durationSamples = Math.max(0, granule - preSkip);
    stream.durationSeconds = stream.sampleRate ? stream.durationSamples / stream.sampleRate : 0;
}

function matches(bytes, signature)
{
    return signature.every((value, index) => bytes[index] === value);
}

function ascii(bytes, offset, length)
{
    return String.fromCharCode(...bytes.subarray(offset, offset + length));
}

function readS16LE(bytes, offset)
{
    const value = readU16LE(bytes, offset);
    return value & 0x8000 ? value - 0x10000 : value;
}

function readS32LE(bytes, offset)
{
    return readU32LE(bytes, offset) | 0;
}

function readU64LE(bytes, offset)
{
    let value = 0n;
    for (let i = 7; i >= 0; i--) value = (value << 8n) | BigInt(bytes[offset + i] || 0);
    if (value === 0xffffffffffffffffn) return null;
    return value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : value.toString();
}

