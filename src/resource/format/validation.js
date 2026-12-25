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
