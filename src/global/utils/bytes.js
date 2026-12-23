// One reused conversion view. `hash.js` keeps its own for the same reason:
// these run per record, and allocating a 4-byte ArrayBuffer each time is
// pure garbage for a value that is read immediately and never retained.
const scratch = new DataView(new ArrayBuffer(4));

/**
 * Returns a zero-copy Uint8Array view over supported byte input.
 *
 * Throws TypeError for anything else.
 *
 * @param {Uint8Array|ArrayBuffer|ArrayBufferView} value The bytes.
 * @param {string} [label="value"] Name used in the error message.
 * @returns {Uint8Array} `value` itself when it is a Uint8Array, otherwise a view over the same memory.
 */
export function asUint8Array(value, label = "value")
{
    if (value instanceof Uint8Array)
    {
        return value;
    }

    if (value instanceof ArrayBuffer)
    {
        return new Uint8Array(value);
    }

    if (ArrayBuffer.isView(value))
    {
        return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    }

    throw new TypeError(`${label} must be a Uint8Array, ArrayBuffer, or ArrayBuffer view.`);
}

/**
 * Returns an owned copy of supported byte input.
 *
 * @param {Uint8Array|ArrayBuffer|ArrayBufferView} value The bytes.
 * @param {string} [label="value"] Name used in the error message.
 * @returns {Uint8Array} A new array holding a copy of the visible bytes.
 */
export function copyBytes(value, label = "value")
{
    return asUint8Array(value, label).slice();
}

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

/**
 * Reads a fixed-length ASCII tag, as container formats use for chunk names.
 *
 * Missing bytes read as zero rather than throwing, because a truncated tag is
 * a failed match at the call site, not an error in the read.
 *
 * @param {Uint8Array} bytes Source bytes.
 * @param {number} offset Byte offset to read from.
 * @param {number} [length=4] Tag length in bytes.
 * @returns {string} The decoded tag.
 */
export function readFourCc(bytes, offset, length = 4)
{
    let value = "";
    for (let i = 0; i < length; i++) value += String.fromCharCode(bytes[offset + i] || 0);
    return value;
}

// Container formats read fixed-width big- and little-endian integers
// constantly, and every reader had grown its own copy. Missing bytes read as
// zero, matching what the shifting forms already did: `>>> 0` turns the NaN a
// truncated multiply produces back into a number, so only the two flac copies
// that omitted it ever returned NaN, and flac bounds-checks before every read.

/**
 * Reads an unsigned big-endian 16-bit integer.
 *
 * @param {Uint8Array} bytes Source bytes; missing bytes read as zero.
 * @param {number} offset Byte offset to read from.
 * @returns {number} The integer.
 */
export function readU16BE(bytes, offset)
{
    return ((bytes[offset] || 0) << 8) | (bytes[offset + 1] || 0);
}

/**
 * Reads an unsigned little-endian 16-bit integer.
 *
 * @param {Uint8Array} bytes Source bytes; missing bytes read as zero.
 * @param {number} offset Byte offset to read from.
 * @returns {number} The integer.
 */
export function readU16LE(bytes, offset)
{
    return (bytes[offset] || 0) | ((bytes[offset + 1] || 0) << 8);
}

/**
 * Reads an unsigned big-endian 24-bit integer.
 *
 * @param {Uint8Array} bytes Source bytes; missing bytes read as zero.
 * @param {number} offset Byte offset to read from.
 * @returns {number} The integer.
 */
export function readU24BE(bytes, offset)
{
    return ((bytes[offset] || 0) * 0x10000) + ((bytes[offset + 1] || 0) << 8) + (bytes[offset + 2] || 0);
}

/**
 * Reads an unsigned little-endian 24-bit integer.
 *
 * @param {Uint8Array} bytes Source bytes; missing bytes read as zero.
 * @param {number} offset Byte offset to read from.
 * @returns {number} The integer.
 */
export function readU24LE(bytes, offset)
{
    return (bytes[offset] || 0) + ((bytes[offset + 1] || 0) << 8) + ((bytes[offset + 2] || 0) * 0x10000);
}

/**
 * Reads an unsigned big-endian 32-bit integer.
 *
 * @param {Uint8Array} bytes Source bytes; missing bytes read as zero.
 * @param {number} offset Byte offset to read from.
 * @returns {number} The integer.
 */
export function readU32BE(bytes, offset)
{
    return (((bytes[offset] || 0) * 0x1000000)
        + ((bytes[offset + 1] || 0) << 16)
        + ((bytes[offset + 2] || 0) << 8)
        + (bytes[offset + 3] || 0)) >>> 0;
}

/**
 * Reads an unsigned little-endian 32-bit integer.
 *
 * @param {Uint8Array} bytes Source bytes; missing bytes read as zero.
 * @param {number} offset Byte offset to read from.
 * @returns {number} The integer.
 */
export function readU32LE(bytes, offset)
{
    return ((bytes[offset] || 0)
        + ((bytes[offset + 1] || 0) << 8)
        + ((bytes[offset + 2] || 0) << 16)
        + ((bytes[offset + 3] || 0) * 0x1000000)) >>> 0;
}

/**
 * Reinterprets the bits of an unsigned 32-bit integer as a float32.
 *
 * Carbon stores float-valued render states and annotation payloads as raw
 * uint32 bit patterns, so a consumer that needs the number rather than the
 * pattern must reinterpret rather than convert.
 *
 * @param {number} value Unsigned 32-bit integer containing float bits.
 * @returns {number} Float value represented by the same bits.
 */
export function float32FromBits(value)
{
    scratch.setUint32(0, value >>> 0, true);
    return scratch.getFloat32(0, true);
}

/**
 * The bit pattern of a 32-bit float.
 *
 * The inverse of `float32FromBits`, and the reason both live here: a caller that
 * round-trips a float through its bits needs the two halves to agree about byte
 * order, and two modules each owning one half is how they stop agreeing.
 *
 * @param {number} value Float value.
 * @returns {number} Unsigned 32-bit pattern encoding that float.
 */
export function float32ToBits(value)
{
    scratch.setFloat32(0, value, true);
    return scratch.getUint32(0, true);
}

/**
 * Intrinsic storage name of an ArrayBuffer view, including subclass instances.
 * Reads the platform typed-array slot, never a caller's constructor or name.
 * @param {ArrayBufferView} value View to describe.
 * @returns {string} Platform typed-array name or DataView.
 */
export function getArrayBufferViewName(value)
{
    const name = Object.getOwnPropertyDescriptor(
        Object.getPrototypeOf(Uint8Array.prototype), Symbol.toStringTag).get.call(value);
    if (name) return name;
    if (ArrayBuffer.isView(value)) return "DataView";
    throw new TypeError("Expected an ArrayBuffer view.");
}
