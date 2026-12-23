import { isPlainObject } from "./is.js";

export { isPlainObject } from "./is.js";

/**
 * Returns a plain object or throws a labelled TypeError.
 *
 * @param {*} value The value to check.
 * @param {string} [label="value"] Name used in the error message.
 * @returns {object} `value`, unchanged.
 */
export function assertPlainObject(value, label = "value")
{
    if (!isPlainObject(value))
    {
        throw new TypeError(`${label} must be a plain object.`);
    }

    return value;
}

/**
 * Returns a trimmed non-empty string or throws a labelled TypeError.
 *
 * @param {*} value The value to check; it must be a string with a non-whitespace character.
 * @param {string} [label="value"] Name used in the error message.
 * @returns {string} `value`, trimmed.
 */
export function assertNonEmptyString(value, label = "value")
{
    if (typeof value !== "string" || value.trim() === "")
    {
        throw new TypeError(`${label} must be a non-empty string.`);
    }

    return value.trim();
}

/**
 * Normalizes and validates a non-negative safe-integer version.
 *
 * Throws TypeError when the value, converted to a number, is not a non-negative safe integer, and RangeError when it
 * is not one of the supported versions.
 *
 * @param {*} value The version; converted with Number().
 * @param {Iterable<*>} supportedVersions The supported versions; each converted with Number().
 * @param {string} [label="version"] Name used in the error message.
 * @returns {number} The version as a number.
 */
export function assertSupportedVersion(value, supportedVersions, label = "version")
{
    const version = Number(value);
    const supported = Array.from(supportedVersions, Number);

    if (!Number.isSafeInteger(version) || version < 0)
    {
        throw new TypeError(`${label} must be a non-negative safe integer.`);
    }

    if (!supported.includes(version))
    {
        throw new RangeError(
            `Unsupported ${label} ${JSON.stringify(value)}; expected one of ${supported.join(", ")}.`
        );
    }

    return version;
}

// Numeric guards come in two axes, and every donor mixed them: whether a
// non-number is coerced with Number() or rejected, and whether a bad value
// throws or falls back. Four names existed spelling `finiteNumber`, one of
// which returned 0 where another threw, so merging them by name would have
// turned a thrown error into a silent zero. Each name below has exactly one
// contract; pick the pair you mean.

/**
 * Returns a finite number or throws. Rejects non-numbers rather than coercing.
 *
 * @param {*} value The value to check.
 * @param {string} [label="value"] Name used in the TypeError message.
 * @returns {number} `value`, unchanged.
 */
export function assertFiniteNumber(value, label = "value")
{
    if (typeof value !== "number" || !Number.isFinite(value))
    {
        throw new TypeError(`${label} must be a finite number.`);
    }

    return value;
}

/**
 * Coerces to a finite number or throws. For parsed documents, not API arguments.
 *
 * @param {*} value The value; converted with Number().
 * @param {string} [label="value"] Name used in the TypeError message.
 * @returns {number} The converted number.
 */
export function coerceFiniteNumber(value, label = "value")
{
    const number = Number(value);

    if (!Number.isFinite(number))
    {
        throw new TypeError(`${label} must be a finite number.`);
    }

    return number;
}

/**
 * Coerces to a finite number, returning the fallback when it is not one.
 *
 * @param {*} value The value; converted with Number().
 * @param {*} fallback Returned when the converted value is not finite.
 * @returns {*} The converted number, or `fallback`.
 */
export function finiteNumberOr(value, fallback)
{
    const number = Number(value);

    return Number.isFinite(number) ? number : fallback;
}

/**
 * Returns a non-negative finite number or throws. Rejects non-numbers.
 *
 * @param {*} value The value to check.
 * @param {string} [label="value"] Name used in the TypeError message.
 * @returns {number} `value`, unchanged.
 */
export function assertNonNegativeNumber(value, label = "value")
{
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0)
    {
        throw new TypeError(`${label} must be a non-negative finite number.`);
    }

    return value;
}

/**
 * Returns a non-negative safe integer or throws. Rejects non-numbers.
 *
 * @param {*} value The value to check.
 * @param {string} [label="value"] Name used in the TypeError message.
 * @returns {number} `value`, unchanged.
 */
export function assertNonNegativeInteger(value, label = "value")
{
    if (!Number.isSafeInteger(value) || value < 0)
    {
        throw new TypeError(`${label} must be a non-negative integer.`);
    }

    return value;
}

/**
 * Returns a positive safe integer or throws. Rejects non-numbers.
 *
 * @param {*} value The value to check.
 * @param {string} [label="value"] Name used in the TypeError message.
 * @returns {number} `value`, unchanged.
 */
export function assertPositiveInteger(value, label = "value")
{
    if (!Number.isSafeInteger(value) || value < 1)
    {
        throw new TypeError(`${label} must be a positive integer.`);
    }

    return value;
}

/**
 * Coerces to a non-negative safe integer or throws.
 *
 * @param {*} value The value; converted with Number().
 * @param {string} [label="value"] Name used in the TypeError message.
 * @returns {number} The converted number.
 */
export function coerceNonNegativeInteger(value, label = "value")
{
    const number = Number(value);

    if (!Number.isSafeInteger(number) || number < 0)
    {
        throw new TypeError(`${label} must be a non-negative integer`);
    }

    return number;
}

/**
 * Coerces to a positive safe integer or throws.
 *
 * @param {*} value The value; converted with Number().
 * @param {string} [label="value"] Name used in the TypeError message.
 * @returns {number} The converted number.
 */
export function coercePositiveInteger(value, label = "value")
{
    const number = Number(value);

    if (!Number.isSafeInteger(number) || number < 1)
    {
        throw new TypeError(`${label} must be a positive integer`);
    }

    return number;
}
