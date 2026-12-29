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

/**
 * Checks if a value is a plain object
 * @author lodash
 * @param {*} a
 * @returns {boolean}
 */
export function isPlainObject(a)
{
    if (a === null || (typeof a !== "object" && typeof a !== "function")
        || Object.prototype.toString.call(a) !== "[object Object]")
    {
        return false;
    }

    if (Object.getPrototypeOf(a) === null)
    {
        return true;
    }

    let proto = a;

    while (Object.getPrototypeOf(proto) !== null)
    {
        proto = Object.getPrototypeOf(proto);
    }

    return Object.getPrototypeOf(a) === proto;
}
