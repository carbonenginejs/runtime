import { hasBytePrefix } from "./bytes.js";

const GZIP_PREFIX = new Uint8Array([ 0x1f, 0x8b ]);

/**
 * Returns whether bytes have the gzip magic prefix.
 *
 * @param {Uint8Array} bytes The bytes.
 * @returns {boolean} True when the bytes start with 0x1f 0x8b.
 */
export function isGzip(bytes)
{
    return hasBytePrefix(bytes, GZIP_PREFIX);
}

/**
 * Decompresses gzip input with the platform DecompressionStream and returns plain bytes unchanged.
 *
 * @param {Uint8Array} bytes The bytes.
 * @returns {Promise<Uint8Array>} The decompressed bytes, or `bytes` itself when it is not gzip.
 */
export async function decompressGzipIfNeeded(bytes)
{
    if (!isGzip(bytes)) return bytes;

    const stream = new Response(bytes).body.pipeThrough(new DecompressionStream("gzip"));

    return new Uint8Array(await new Response(stream).arrayBuffer());
}
