import { Backend } from "#exposure/meta";

/** Built-in graphics order; GPU-free is only an explicit mode. */
export const CjsBackendPreference = Object.freeze([ Backend.WEBGPU, Backend.WEBGL2 ]);

/**
 * Validates the backend probe options without acquiring devices or applying configuration.
 *
 * Accepts `skipEarlyExit`, `cacheProbe`, `decisionHandler`, `require` and one record per graphics backend; throws
 * TypeError naming the first key that is unknown or holds an invalid value.
 *
 * @param {Object<string, *>} options The `backends` configuration section.
 */
export function ValidateBackendOptions(options)
{
    for (const [key, value] of Object.entries(options))
    {
        let valid = false;
        if (key === "skipEarlyExit" || key === "cacheProbe") valid = typeof value === "boolean";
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

/**
 * Validates the host's backend choice: `backend`, exactly one backend, or `preference`, graphics backends tried in the
 * order given, each once. Throws TypeError when both are passed or either is invalid.
 *
 * @param {string[]|undefined} preference Graphics backends in the order to try.
 * @param {string|undefined} backend The one backend to use.
 */
export function ValidateBackendChoice(preference, backend)
{
    if (preference !== undefined && backend !== undefined) throw new TypeError("Pass backend or preference, not both.");
    if (preference !== undefined && !(Array.isArray(preference) && new Set(preference).size === preference.length
        && preference.every(name => CjsBackendPreference.includes(name))))
        throw new TypeError("Invalid preference: graphics backends in the order to try, each once.");
    if (backend !== undefined && !Object.values(Backend).includes(backend)) throw new TypeError(`Invalid backend: ${backend}`);
}

/** Whether configuration contains a plain named-entry record. */
function Plain(value)
{
    return value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype;
}
