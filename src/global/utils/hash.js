// Every FNV hash this runtime computes, in one module named for the algorithm.
//
// TWO FAMILIES, DIFFERENT JOBS, AND THE DIFFERENCE MATTERS:
//
//   - `fnv164` is a WIRE ABI. Its output addresses a real file on CCP's
//     servers, so its width, its byte order and its ASCII contract are fixed
//     by evidence and may never be "improved".
//   - the 32-bit family is IN-PROCESS ONLY - Carbon's `CcpHashFNV1`, used for
//     parameter content hashes and resource-set hashes. It must never be
//     persisted or compared across processes.
//
// They live together because they are the same algorithm at two widths, and
// because the alternative is what was here before: one in `resFile.js`, one on
// the shader parameter base, no cross-reference, and a third about to be written.
//
// Per-format FNV constants elsewhere (bnk, the CMF writer, the string table,
// wwiseRoomVerb) are wire ABIs of THEIR formats and stay where they are.
//
// Source: Carbon `CcpHashFNV1` (core/include/CcpHash.h:13-17).
//
// WHY THE 32-BIT FAMILY MOVED HERE. These four were statics on the invented shader parameter base,
// which was the right home while the shader parameters were the only caller. The abstraction
// layer became a second caller on 2026-09-06 (`ComputeHash`), and an AL class
// importing a shader class to borrow a hash inverts the layering — the AL sits
// UNDER Trinity's shader code, not over it. That base is gone; the parameter
// classes import these functions directly.
//
// TWO DELIBERATE DIVERGENCES FROM CARBON, both forced and both already
// documented where they were: Carbon hashes interned name POINTERS and struct
// bytes; JavaScript has no address, so a string hashes by its characters and an
// object by a stable interned identity. The contract that matters — equal
// content gives an equal hash WITHIN a session — holds. The numeric values do
// not match Carbon's and are not portable across processes, so they must never
// be persisted or sent over a wire.

/** Carbon's FNV-1 offset basis. */
export const FNV1_INITIAL = 2166136261;

const PRIME = 16777619;

// One float and its bits as an unsigned integer: two views over one four-byte buffer, made once. Reading the bits as
// one integer gives the float's bytes in little-endian order by shifting, on any platform.
const floatBuffer = new ArrayBuffer(4);
const floatScratch = new Float32Array(floatBuffer);
const floatBits = new Uint32Array(floatBuffer);

const identities = new WeakMap();

let nextIdentity = 1;

function fold(hash, byte)
{
  return (Math.imul(hash, PRIME) ^ byte) >>> 0;
}

/**
 * Carbon's `CcpHashFNV1` over bytes, exactly (core/CcpHash.cpp:17-30): each
 * byte is read as `int8_t`, so a byte at or above 0x80 folds in sign-extended.
 * A string is hashed as its UTF-8 bytes, as Carbon hashes a `c_str()`. Unlike
 * the in-process family below, its values match Carbon's.
 *
 * @param {Uint8Array|string} input The bytes, or a string to encode as UTF-8.
 * @param {number} [hash] The hash so far.
 * @returns {number} An unsigned 32-bit hash.
 * @see Noll et al. 2026, The FNV Non-Cryptographic Hash Algorithm, RFC 9923 (REFERENCES.md)
 */
export function ccpHashFnv1(input, hash = FNV1_INITIAL)
{
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;

  // Kept a signed 32-bit integer through the loop and made unsigned once: Math.imul and ^ read the same bits either
  // way, and an unsigned value past 2^31 would be boxed at every byte.
  let value = hash | 0;

  for (let index = 0; index < bytes.length; index++)
  {
    value = Math.imul(value, PRIME) ^ (bytes[index] << 24 >> 24);
  }

  return value >>> 0;
}

/**
 * FNV-1 over a string's UTF-16 code units, two bytes each, little-endian.
 *
 * @param {string} text The text to fold in.
 * @param {number} [hash] The hash so far.
 * @returns {number} An unsigned 32-bit hash.
 */
export function hashFnv1String(text, hash = FNV1_INITIAL)
{
  const value = String(text ?? "");

  for (let index = 0; index < value.length; index++)
  {
    const code = value.charCodeAt(index);

    hash = fold(hash, code & 0xff);
    hash = fold(hash, code >>> 8);
  }

  return hash >>> 0;
}

/**
 * FNV-1 over numbers encoded as little-endian float32 bytes. NaN and -0 fold in as 0.
 *
 * @param {ArrayLike<number>} values The numbers to fold in.
 * @param {number} [hash] The hash so far.
 * @returns {number} An unsigned 32-bit hash.
 */
export function hashFnv1Floats(values, hash = FNV1_INITIAL)
{
  // Kept a signed 32-bit integer through the loop and made unsigned once, as in ccpHashFnv1.
  let value = hash | 0;

  for (let i = 0; i < values.length; i++)
  {
    floatScratch[0] = Number(values[i]) || 0;
    const bits = floatBits[0];

    value = Math.imul(value, PRIME) ^ (bits & 0xff);
    value = Math.imul(value, PRIME) ^ ((bits >>> 8) & 0xff);
    value = Math.imul(value, PRIME) ^ ((bits >>> 16) & 0xff);
    value = Math.imul(value, PRIME) ^ (bits >>> 24);
  }

  return value >>> 0;
}

/**
 * The stable per-object identity `hashFnv1Identity` folds in: a small integer,
 * assigned on first sight and held weakly. Null and undefined are 0. For a
 * caller that stores identities in a hashable block rather than folding them.
 *
 * @param {object|null} object The object.
 * @returns {number} Its identity, 1 or more; 0 for null or undefined.
 */
export function identityOf(object)
{
  if (object === null || object === undefined) return 0;

  let id = identities.get(object);

  if (id === undefined)
  {
    id = nextIdentity++;
    identities.set(object, id);
  }

  return id;
}

/**
 * FNV-1 over a stable per-object identity - the stand-in for Carbon hashing a
 * smart-pointer address. Null and undefined hash as identity 0.
 *
 * @param {object|null} object The object to fold in.
 * @param {number} [hash] The hash so far.
 * @returns {number} An unsigned 32-bit hash.
 */
export function hashFnv1Identity(object, hash = FNV1_INITIAL)
{
  // The identity's four bytes, little-endian.
  const id = identityOf(object);

  hash = fold(hash, id & 0xff);
  hash = fold(hash, (id >>> 8) & 0xff);
  hash = fold(hash, (id >>> 16) & 0xff);
  hash = fold(hash, id >>> 24);

  return hash >>> 0;
}


// Lazily built byte-to-hex table, for the 64-bit path hash below.
let hex = null;


/**
 * FNV-1 (64-bit) over a resource's logical path.
 *
 * FNV-**1**, not 1a: the multiply happens before the XOR. Offset basis
 * 0xcbf29ce484222325, prime 0x100000001b3, emitted as 16 lowercase hex digits.
 *
 * Verified against 1718 content-addressed entries from a real resfileindex.
 *
 * ONLY DEFINED FOR ASCII PATHS. Two implementations exist in the wild - one
 * hashing UTF-8 bytes, one hashing UTF-16 code units - and they agree on every
 * ASCII string and disagree beyond it. No real resource path has ever been
 * non-ASCII, so no evidence exists for which is correct, and guessing would
 * turn a dormant difference into a live wrong answer. A non-ASCII path
 * therefore throws rather than returning something plausible.
 *
 * @param {string} logicalPath - the prefixed path, e.g. "res:/graphics/x.dds"
 * @returns {string} 16 lowercase hex digits
 * @see Noll et al. 2026, The FNV Non-Cryptographic Hash Algorithm, RFC 9923 (REFERENCES.md)
 */
export function fnv164(logicalPath)
{
    const value = String(logicalPath);

    if (!hex)
    {
        hex = [];
        for (let i = 0; i < 256; i++) hex[i] = ((i >> 4) & 15).toString(16) + (i & 15).toString(16);
    }

    // 16-bit limbs, so the 64-bit multiply stays inside the safe integer range.
    let v0 = 0x2325;
    let v1 = 0x8422;
    let v2 = 0x9ce4;
    let v3 = 0xcbf2;

    for (let i = 0; i < value.length; i++)
    {
        const code = value.charCodeAt(i);

        if (code > 0x7f)
        {
            throw new RangeError(
                `Resource path hashing is only defined for ASCII: ${JSON.stringify(value)}`,
            );
        }

        // Multiply by 0x100000001b3: the low limb contributes 0x1b3 (435) to
        // every limb, and the 0x100000000 term shifts two limbs left.
        let t0 = v0 * 435;
        let t1 = v1 * 435;
        let t2 = v2 * 435 + (v0 << 8);
        const t3 = v3 * 435 + (v1 << 8);

        t1 += t0 >>> 16;
        v0 = t0 & 0xffff;
        t2 += t1 >>> 16;
        v1 = t1 & 0xffff;
        v3 = (t3 + (t2 >>> 16)) & 0xffff;
        v2 = t2 & 0xffff;

        v0 ^= code;
    }

    return hex[v3 >> 8] + hex[v3 & 255]
        + hex[v2 >> 8] + hex[v2 & 255]
        + hex[v1 >> 8] + hex[v1 & 255]
        + hex[v0 >> 8] + hex[v0 & 255];
}
