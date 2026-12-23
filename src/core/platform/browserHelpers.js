/**
 * Returns an immutable snapshot of readable primitive WebIDL properties.
 *
 * Reads the value's own keys and every property name on its prototype chain below Object.prototype, and keeps the
 * ones whose value is null, a boolean, a number or a string. A property that throws when read is left out.
 *
 * @param {*} value The WebIDL object to snapshot.
 * @returns {Object<string, string|number|boolean|null>} A new record; empty when `value` is not an object or
 *   function.
 */
export function snapshotWebIdl(value)
{
    if (!value || (typeof value !== "object" && typeof value !== "function")) return {};

    const names = new Set(Object.keys(value));
    let prototype = Object.getPrototypeOf(value);
    while (prototype && prototype !== Object.prototype)
    {
        for (const name of Object.getOwnPropertyNames(prototype))
        {
            if (name !== "constructor") names.add(name);
        }
        prototype = Object.getPrototypeOf(prototype);
    }

    const result = {};
    for (const name of names)
    {
        try
        {
            const item = value[name];
            if (item === null || [ "boolean", "number", "string" ].includes(typeof item)) result[name] = item;
        }
        catch
        {
            // Privacy-gated WebIDL attributes may throw when read.
        }
    }
    return result;
}

/**
 * Returns a sorted immutable snapshot of an iterable Web feature set.
 *
 * @param {Iterable<*>|null} features The feature set, such as a GPUSupportedFeatures.
 * @returns {string[]} The feature names as strings, sorted; empty when `features` is not iterable.
 */
export function snapshotFeatures(features)
{
    if (!features || typeof features[Symbol.iterator] !== "function") return [];
    return Array.from(features, String).sort();
}

/**
 * Normalizes a finite numeric value or returns the supplied fallback.
 *
 * @param {*} value The value; only a finite number passes.
 * @param {*} [fallback=0] Returned when `value` is not a finite number.
 * @returns {*} The number, or `fallback`.
 */
export function finiteNumber(value, fallback = 0)
{
    return Number.isFinite(value) ? Number(value) : fallback;
}

/**
 * Normalizes an optional browser string to a string or null.
 *
 * @param {*} value The value.
 * @returns {string|null} Null for null, undefined or an empty string; otherwise the value as a string.
 */
export function optionalString(value)
{
    return value === null || value === undefined || value === "" ? null : String(value);
}
