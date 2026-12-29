/**
 * Checks if a value is an array or a typed array
 * @param {*} a
 * @param {number} [minLength=0]
 * @returns {boolean}
 */
export function isArrayLike(a, minLength = 0)
{
    return !!(a && (Array.isArray(a) || isTyped(a)) && a.length >= minLength);
}

/**
 * Checks if a value is a typed array
 * @param {*} a
 * @returns {boolean}
 */
export function isTyped(a)
{
    return a ? !!(a.buffer instanceof ArrayBuffer && a.BYTES_PER_ELEMENT) : false;
}
