import { asUint8Array } from "#resource/format/bytes";
import { decompressGzip } from "#resource/format/compression";
import { hasBytePrefix } from "./bytes.js";

export { decompressBytes, decompressGzip } from "#resource/format/compression";

const GZIP_PREFIX = new Uint8Array([ 0x1f, 0x8b ]);

/**
 * Returns whether byte input has the gzip magic prefix.
 *
 * @param {Uint8Array|ArrayBuffer|ArrayBufferView} value The bytes.
 * @returns {boolean} True when the bytes start with 0x1f 0x8b.
 */
export function isGzip(value)
{
    return hasBytePrefix(value, GZIP_PREFIX);
}

/**
 * Decompresses gzip input and returns an unchanged view for plain bytes.
 *
 * @param {Uint8Array|ArrayBuffer|ArrayBufferView} value The bytes.
 * @param {object} [options={}] Platform overrides, as decompressBytes takes them.
 * @returns {Promise<Uint8Array>} The decompressed bytes, or a view over the input when it is not gzip.
 */
export function decompressGzipIfNeeded(value, options = {})
{
    const bytes = asUint8Array(value, "input");

    return isGzip(bytes) ? decompressGzip(bytes, options) : Promise.resolve(bytes);
}
