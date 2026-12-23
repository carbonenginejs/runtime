import { Backend } from "#exposure/meta";

/** Built-in graphics order; GPU-free is only an explicit mode. */
export const CjsBackendPreference = Object.freeze([ Backend.WEBGPU, Backend.WEBGL2 ]);

/**
 * Validates backend requests without acquiring devices or applying configuration.
 *
 * Accepts `given`, `request`, `skipEarlyExit`, `cacheProbe`, `decisionHandler`, `require` and one record per
 * graphics backend; throws TypeError naming the first key that is unknown or holds an invalid value.
 *
 * @param {Object<string, *>} options The `backends` configuration section.
 */
export function ValidateBackendOptions(options)
{
    for (const [key, value] of Object.entries(options))
    {
        let valid = false;
        if (key === "given") valid = Array.isArray(value) && new Set(value).size === value.length
            && value.every(name => CjsBackendPreference.includes(name));
        else if (key === "request") valid = value === null || Object.values(Backend).includes(value);
        else if (key === "skipEarlyExit" || key === "cacheProbe") valid = typeof value === "boolean";
        else if (key === "decisionHandler") valid = value === null || typeof value === "function";
        else if (key === "require")
        {
            valid = Plain(value) && Object.keys(value).every(name => name === "features" || name === "limits")
                && (!Object.hasOwn(value, "features") || (Array.isArray(value.features) && value.features.every(name => typeof name === "string" && name.length > 0)))
                && (!Object.hasOwn(value, "limits") || (Plain(value.limits) && Object.entries(value.limits).every(([name, limit]) =>
                    /^(max[A-Z]|MAX_)/.test(name) && Number.isSafeInteger(limit) && limit > 0)));
        }
        else if (key === Backend.WEBGPU)
            valid = Plain(value) && Object.keys(value).every(name => name === "device")
                && (!Object.hasOwn(value, "device") || value.device === null || Plain(value.device));
        else if (key === Backend.WEBGL2)
            valid = Plain(value) && Object.keys(value).every(name => name === "textureUnits")
                && (!Object.hasOwn(value, "textureUnits") || value.textureUnits === null || (Number.isSafeInteger(value.textureUnits) && value.textureUnits > 0));
        if (!valid) throw new TypeError(`Invalid configuration entry: backends.${key}`);
    }
}

/** Whether configuration contains a plain named-entry record. */
function Plain(value)
{
    return value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype;
}
