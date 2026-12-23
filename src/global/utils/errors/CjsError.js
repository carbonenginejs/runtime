import { isPlainObject } from "../is.js";

const
    ERROR_CODE_PATTERN = /^CJS_[A-Z][A-Z0-9]*(?:_[A-Z][A-Z0-9]*)*$/u;

/**
 * Represents one structured operational failure with a stable CarbonEngineJS code.
 *
 * Programmer-contract violations should continue to use native error classes
 * such as `TypeError`, `RangeError`, and `SyntaxError`. An expected `Find*`
 * miss returns `null`; a coded error is for acquisition, provider, state or
 * resolution work that actually failed. `AggregateError` stays the aggregate.
 *
 * Each package owns its `CJS_*` codes; there is no central code registry, and
 * only the code's shape is validated. `details` is cloned but not
 * redacted, so callers must keep credentials and private payloads out of it.
 * The class does not log, serialize, choose HTTP statuses or retry.
 */
export class CjsError extends Error
{
    /** Stable error identity independent of minified constructor names. */
    static className = "CjsError";

    /** The constructing class's registered name; set by the constructor. */
    name = "CjsError";

    /** Stable uppercase `CJS_*` machine-readable code; set by the constructor. */
    code = "";

    /** Detached JSON-safe copy of the constructor's details, or null; set by the constructor. */
    details = null;

    /**
     * Creates an operational error.
     *
     * Details are a detached deep copy of JSON-safe data. Cause identity is
     * preserved through the native `Error` cause property when supplied.
     *
     * @param {string} code Stable uppercase `CJS_*` machine-readable code.
     * @param {string} message Human-readable failure description.
     * @param {{cause?: *, details?: object|null}} [options]
     */
    constructor(code, message, options = {})
    {
        const
            normalizedCode = CjsError._NormalizeCode(code),
            normalizedMessage = CjsError._NormalizeMessage(message),
            normalizedOptions = CjsError._NormalizeOptions(options),
            errorOptions = Object.hasOwn(normalizedOptions, "cause")
                ? { cause: normalizedOptions.cause }
                : undefined;

        super(normalizedMessage, errorOptions);

        this.name = new.target.className;
        this.code = normalizedCode;
        this.details = CjsError._NormalizeDetails(normalizedOptions.details);
    }

    /**
     * Checks a structured or legacy error for an exact stable code.
     *
     * Invalid candidate codes and inaccessible error properties return false
     * so this helper remains safe inside failure handling.
     *
     * @param {*} error The error to check; null or undefined returns false.
     * @param {string} code The `CJS_*` code to look for.
     * @returns {boolean} True when `code` is a valid code and equals `error.code`.
     */
    static hasCode(error, code)
    {
        if (!CjsError._IsCode(code) || error === null || error === undefined)
        {
            return false;
        }

        try
        {
            return error.code === code;
        }
        catch
        {
            return false;
        }
    }

    /**
     * Reports whether a value is one valid stable error code.
     *
     * @param {*} value The candidate code.
     * @returns {boolean} True for a string of uppercase `CJS_*` segments.
     */
    static _IsCode(value)
    {
        return typeof value === "string" && ERROR_CODE_PATTERN.test(value);
    }

    /**
     * Validates and returns one stable error code.
     *
     * @param {*} value The candidate code; an invalid one throws TypeError.
     * @returns {string} `value`, unchanged.
     */
    static _NormalizeCode(value)
    {
        if (!CjsError._IsCode(value))
        {
            throw new TypeError("code must be an uppercase CJS_* identifier.");
        }

        return value;
    }

    /**
     * Validates and returns one non-empty error message.
     *
     * @param {*} value The candidate message; anything but a string with a non-whitespace character throws TypeError.
     * @returns {string} `value`, unchanged.
     */
    static _NormalizeMessage(value)
    {
        if (typeof value !== "string" || value.trim() === "")
        {
            throw new TypeError("message must be a non-empty string.");
        }

        return value;
    }

    /**
     * Validates and returns one plain constructor-options record.
     *
     * @param {*} value The candidate options; anything but a plain object throws TypeError.
     * @returns {object} `value`, unchanged.
     */
    static _NormalizeOptions(value)
    {
        if (!isPlainObject(value))
        {
            throw new TypeError("options must be a plain object.");
        }

        return value;
    }

    /**
     * Converts optional details into a detached deep copy.
     *
     * @param {*} value The details; anything but null, undefined or a JSON-safe plain object throws TypeError.
     * @returns {object|null} The copy, or null when `value` is null or undefined.
     */
    static _NormalizeDetails(value)
    {
        if (value === undefined || value === null)
        {
            return null;
        }

        if (!isPlainObject(value))
        {
            throw new TypeError("details must be a JSON-safe plain object or null.");
        }

        return CjsError._CloneDetailsValue(value, "details", new Set());
    }

    /**
     * Clones one JSON-safe details value while detecting active cycles.
     *
     * Throws TypeError for a non-finite number, a value that is not JSON-safe, or a circular reference.
     *
     * @param {*} value The value to clone.
     * @param {string} path The value's location, used in error messages.
     * @param {Set<object>} active The arrays and records being cloned on the current path.
     * @returns {*} The value itself for null, strings, booleans and numbers; otherwise a new array or record.
     */
    static _CloneDetailsValue(value, path, active)
    {
        if (value === null || typeof value === "string" || typeof value === "boolean")
        {
            return value;
        }

        if (typeof value === "number")
        {
            if (!Number.isFinite(value))
            {
                throw new TypeError(`${path} must contain only finite numbers.`);
            }

            return value;
        }

        if (!Array.isArray(value) && !isPlainObject(value))
        {
            throw new TypeError(`${path} must contain only JSON-safe values.`);
        }

        if (active.has(value))
        {
            throw new TypeError(`${path} must not contain a circular reference.`);
        }

        active.add(value);

        const clone = Array.isArray(value)
            ? CjsError._CloneDetailsArray(value, path, active)
            : CjsError._CloneDetailsRecord(value, path, active);

        active.delete(value);
        return clone;
    }

    /**
     * Clones one dense JSON-safe details array.
     *
     * Throws TypeError for a non-index own key or an element that is missing, not enumerable or an accessor.
     *
     * @param {Array<*>} value The array to clone.
     * @param {string} path The array's location, used in error messages.
     * @param {Set<object>} active The arrays and records being cloned on the current path.
     * @returns {Array<*>} The new array.
     */
    static _CloneDetailsArray(value, path, active)
    {
        const clone = [];

        for (const key of Reflect.ownKeys(value))
        {
            if (key === "length")
            {
                continue;
            }

            if (typeof key !== "string"
                || !/^(?:0|[1-9]\d*)$/u.test(key)
                || Number(key) >= value.length)
            {
                throw new TypeError(`${path} arrays must contain only indexed values.`);
            }
        }

        for (let i = 0; i < value.length; i++)
        {
            const descriptor = Object.getOwnPropertyDescriptor(value, String(i));

            if (descriptor === undefined || !descriptor.enumerable || !Object.hasOwn(descriptor, "value"))
            {
                throw new TypeError(`${path} arrays must contain dense data properties.`);
            }

            clone.push(CjsError._CloneDetailsValue(
                descriptor.value,
                `${path}[${i}]`,
                active
            ));
        }

        return clone;
    }

    /**
     * Clones one plain JSON-safe details record. The copy is built with
     * Object.fromEntries, which creates each key as an own data property, so a
     * `__proto__` key stays data rather than replacing the prototype.
     *
     * Throws TypeError for a symbol key or a property that is not an enumerable data property.
     *
     * @param {object} value The record to clone.
     * @param {string} path The record's location, used in error messages.
     * @param {Set<object>} active The arrays and records being cloned on the current path.
     * @returns {object} The new record.
     */
    static _CloneDetailsRecord(value, path, active)
    {
        const entries = [];

        for (const key of Reflect.ownKeys(value))
        {
            if (typeof key !== "string")
            {
                throw new TypeError(`${path} must not contain symbol keys.`);
            }

            const descriptor = Object.getOwnPropertyDescriptor(value, key);

            if (!descriptor.enumerable || !Object.hasOwn(descriptor, "value"))
            {
                throw new TypeError(`${path} must contain only enumerable data properties.`);
            }

            entries.push([ key, CjsError._CloneDetailsValue(
                descriptor.value,
                `${path}[${JSON.stringify(key)}]`,
                active
            ) ]);
        }

        return Object.fromEntries(entries);
    }

}
