import { blue } from "#blue";
import { CjsJsonFormat } from "#resource/formats/json";

const TEXT_DECODER = new TextDecoder();

/**
 * Creates the byte reader for a library build: an injected `source` when one
 * is given (tools-core reads from disk that way), otherwise blue's ResMan and
 * whatever source it is configured with.
 *
 * @param {object} [options={}] Reader options.
 * @param {Function|object} [options.source] Reader function, or an object with `read`, `Read` or `Fetch`.
 * @param {Function|object} [options.read] Used when `source` is absent.
 * @returns {function(string, object=): Promise<Uint8Array>} Reader that takes a path and a context with an optional `signal`, and resolves to the bytes.
 */
export function createAudioResourceReader(options = {})
{
    const source = options.source ?? options.read ?? null;

    if (source !== null)
    {
        const read = typeof source === "function"
            ? source
            : source.read ?? source.Read ?? source.Fetch;

        if (!read)
        {
            throw new TypeError(
                "Audio resource source must be a function or expose read, Read, or Fetch",
            );
        }

        return async (path, context = {}) => normalizeAudioResourceBytes(
            await read.call(typeof source === "function" ? null : source, path, context),
            path,
        );
    }

    return async (path, context = {}) => normalizeAudioResourceBytes(
        await blue.resMan.ReadResource(path, context.signal ? { signal: context.signal } : {}),
        path,
    );
}

/**
 * Decodes one caller-supplied index payload without assuming Node Buffer.
 *
 * @param {Uint8Array} bytes UTF-8 bytes.
 * @returns {string} Decoded text.
 */
export function decodeAudioResourceText(bytes)
{
    return TEXT_DECODER.decode(bytes);
}

/**
 * Decodes one caller-supplied JSON payload without assuming Node Buffer.
 *
 * @param {Uint8Array} bytes JSON bytes.
 * @param {string} path Resource path quoted in the error and passed as the reader's source.
 * @returns {*} Parsed JSON value.
 */
export function decodeAudioResourceJson(bytes, path)
{
    try
    {
        return CjsJsonFormat.read(bytes, { source: path });
    }
    catch (error)
    {
        throw new TypeError(`Audio resource is not valid JSON: ${path}`, {
            cause: error,
        });
    }
}

/**
 * Normalizes a fetch response, byte wrapper, or buffer view to a Uint8Array
 * window.
 *
 * @param {*} value Response with `arrayBuffer()`, object with `bytes`, ArrayBuffer or ArrayBuffer view.
 * @param {string} path Resource path quoted in the error when no bytes are found.
 * @returns {Promise<Uint8Array>} View over the bytes.
 */
export async function normalizeAudioResourceBytes(value, path)
{
    let input = value;

    if (input && input.arrayBuffer)
    {
        input = await input.arrayBuffer();
    }
    else if (input && typeof input === "object" && "bytes" in input)
    {
        input = input.bytes;
    }

    if (input instanceof ArrayBuffer)
    {
        return new Uint8Array(input);
    }
    if (ArrayBuffer.isView(input))
    {
        return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }

    throw new TypeError(`Audio resource source returned no bytes for ${path}`);
}
