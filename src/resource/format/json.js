import { decodeUtf8, encodeUtf8 } from "./text.js";

/**
 * Encodes JSON with explicit indentation and trailing-newline behavior.
 *
 * Throws TypeError when the value has no JSON text, such as undefined.
 *
 * @param {*} value The value to serialize.
 * @param {object} [options={}] Encoding options.
 * @param {number|string} [options.space=2] Indentation passed to JSON.stringify.
 * @param {Function|Array<string|number>|null} [options.replacer=null] Replacer passed to JSON.stringify.
 * @param {boolean} [options.trailingNewline] False leaves out the trailing newline.
 * @returns {Uint8Array} The JSON text as UTF-8.
 */
export function encodeJson(value, options = {})
{
    const space = options.space ?? 2;
    const text = JSON.stringify(value, options.replacer ?? null, space);

    if (text === undefined)
    {
        throw new TypeError("JSON input is not serializable as a top-level value.");
    }

    return encodeUtf8(options.trailingNewline === false ? text : `${text}\n`);
}

/**
 * Decodes JSON from a string or UTF-8 byte input.
 *
 * @param {string|Uint8Array|ArrayBuffer|ArrayBufferView} value The JSON text, or its UTF-8 bytes.
 * @param {object} [options={}] Decoding options; also passed to decodeUtf8 for byte input.
 * @param {Function} [options.reviver] Reviver passed to JSON.parse.
 * @returns {*} The parsed value.
 */
export function decodeJson(value, options = {})
{
    const text = typeof value === "string" ? value : decodeUtf8(value, options);

    return JSON.parse(text, options.reviver);
}
