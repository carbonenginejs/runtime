/**
 * Deep-copies a plain data tree of objects, arrays, and primitives.
 *
 * Typed arrays and other views become plain arrays, and `undefined` becomes
 * `null`, so the result is always safe to serialize. Class instances, maps,
 * and sets are not handled: this is for plain interchange data, not models.
 *
 * @param {*} value Value to copy.
 * @returns {*} An independent copy.
 */
export function clonePlain(value)
{
    if (value === null || value === undefined) return value ?? null;
    if (ArrayBuffer.isView(value)) return Array.from(value);
    if (Array.isArray(value)) return value.map(clonePlain);
    if (typeof value === "object")
    {
        const out = {};
        for (const [ key, entry ] of Object.entries(value)) out[key] = clonePlain(entry);
        return out;
    }
    return value;
}
