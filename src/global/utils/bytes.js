/**
 * Copies exactly the visible byte range into a standalone ArrayBuffer.
 *
 * @param {ArrayBuffer|ArrayBufferView} value The bytes.
 * @returns {ArrayBuffer} A new buffer holding a copy of the visible bytes.
 */
export function toArrayBuffer(value)
{
    return value instanceof ArrayBuffer
        ? value.slice(0)
        : value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength);
}

/**
 * Tests whether byte input starts with the complete supplied prefix.
 *
 * @param {Uint8Array} bytes The bytes.
 * @param {Uint8Array} expected The expected leading bytes.
 * @returns {boolean} True when `bytes` is at least as long as `expected` and begins with it.
 */
export function hasBytePrefix(bytes, expected)
{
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
