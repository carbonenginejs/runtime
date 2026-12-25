const toString = Object.prototype.toString;

/**
 * Checks if a value is an array
 * @param {*} a
 * @returns {boolean}
 */
export const isArray = Array.isArray;

/**
 * Checks if a value is an array or a typed array
 * @param {*} a
 * @param {number} [minLength=0]
 * @returns {boolean}
 */
export function isArrayLike(a, minLength = 0)
{
    return !!(a && (isArray(a) || isTyped(a)) && a.length >= minLength);
}

/**
 * Checks if a value is an object and not null
 * @param {*} a
 * @returns {boolean}
 */
export function isObject(a)
{
    const type = typeof a;
    return a !== null && (type === "object" || type === "function");
}

/**
 * Is Object object
 * @param {*} a
 * @returns {boolean}
 */
export function isObjectObject(a)
{
    return a !== null && isTag(a, "[object Object]");
}

/**
 * Checks if a value is a plain object
 * @author lodash
 * @param {*} a
 * @returns {boolean}
 */
export function isPlain(a)
{
    if (!isObject(a) || !isObjectObject(a))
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

/**
 * Checks if a value has a given tag
 * @param {*} a
 * @param {string} tag
 * @returns {boolean}
 */
export function isTag(a, tag)
{
    return toString.call(a) === tag;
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

export const isPlainObject = isPlain;
