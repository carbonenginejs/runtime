/**
 * Compares string representations by stable Unicode code-unit order.
 *
 * @param {*} left The first value; converted to a string.
 * @param {*} right The second value; converted to a string.
 * @returns {number} -1, 0 or 1, as a sort comparator returns.
 */
export function compareCodeUnits(left, right)
{
    const a = String(left);
    const b = String(right);

    return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Returns a new string array in stable Unicode code-unit order.
 *
 * @param {Iterable<*>} values The values; each converted to a string.
 * @returns {string[]} The sorted strings.
 */
export function sortStrings(values)
{
    return Array.from(values, String).sort(compareCodeUnits);
}

/**
 * Builds a Map and rejects duplicate keys instead of silently overwriting.
 *
 * Throws TypeError when `keySelector` is not a function, and Error on a duplicate key.
 *
 * @param {Iterable<*>} values The values to index.
 * @param {Function} keySelector Called with each value and its index; returns the value's key.
 * @param {object} [options={}] Indexing options.
 * @param {string} [options.label="value"] Name used in the duplicate-key message.
 * @returns {Map<*, *>} The values by key, in iteration order.
 */
export function indexBy(values, keySelector, options = {})
{
    if (typeof keySelector !== "function")
    {
        throw new TypeError("indexBy keySelector must be a function.");
    }

    const result = new Map();
    const label = options.label ?? "value";
    let index = 0;

    for (const value of values)
    {
        const key = keySelector(value, index++);

        if (result.has(key))
        {
            throw new Error(`Duplicate ${label} key ${formatKey(key)}.`);
        }

        result.set(key, value);
    }

    return result;
}

function formatKey(value)
{
    const json = JSON.stringify(value);

    return json === undefined ? String(value) : json;
}
