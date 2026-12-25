import { asUint8Array } from "#resource/format/bytes";

export { asUint8Array, copyBytes, float32ToBits, getArrayBufferViewName, readFourCc, readU16BE, readU16LE, readU24BE,
  readU24LE, readU32BE, readU32LE } from "#resource/format/bytes";

/**
 * Copies exactly the visible byte range into a standalone ArrayBuffer.
 *
 * @param {Uint8Array|ArrayBuffer|ArrayBufferView} value The bytes.
 * @param {string} [label="value"] Name used in the error message.
 * @returns {ArrayBuffer} A new buffer holding a copy of the visible bytes.
 */
export function toArrayBuffer(value, label = "value")
{
    const bytes = asUint8Array(value, label);

    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

/**
 * Tests whether byte input starts with the complete supplied prefix.
 *
 * @param {Uint8Array|ArrayBuffer|ArrayBufferView} value The bytes.
 * @param {Uint8Array|ArrayBuffer|ArrayBufferView} prefix The expected leading bytes.
 * @returns {boolean} True when `value` is at least as long as `prefix` and begins with it.
 */
export function hasBytePrefix(value, prefix)
{
    const bytes = asUint8Array(value, "value");
    const expected = asUint8Array(prefix, "prefix");

    if (bytes.byteLength < expected.byteLength)
    {
        return false;
    }

    for (let index = 0; index < expected.byteLength; index++)
    {
        if (bytes[index] !== expected[index])
        {
            return false;
        }
    }

    return true;
}
