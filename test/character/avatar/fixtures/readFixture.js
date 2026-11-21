// Reads a fixture the capture scripts in `capture/` wrote: the old character classes' answers on real content, kept so
// the avatar tests compare with them once the old classes are gone. The capture scripts and the old classes were deleted
// together; the last runtime commit holding both is 9f980736f, where a script can still be re-run. Tagged values (`capture/fixture.mjs`, `Encode`)
// are read back as what they were: typed arrays, maps, sets, undefined members, -0, NaN and the infinities. A fixture
// over 200 KB is stored gzipped (`<name>.json.gz`) and read through node:zlib.
import { existsSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

/**
 * A tagged value read back.
 * @param {*} value A value as the fixture holds it.
 * @returns {*}
 */
function Decode(value)
{
    if (value === null || typeof value !== "object") return value;
    if (Array.isArray(value)) return value.map(Decode);
    switch (value.$type)
    {
        case undefined: break;
        case "undefined": return undefined;
        case "number": return value.value === "-0" ? -0 : Number(value.value);
        case "Map": return new Map(value.entries.map(([ key, item ]) => [ Decode(key), Decode(item) ]));
        case "Set": return new Set(value.values.map(Decode));
        case "NullPrototype": return Object.assign(Object.create(null), Decode(value.value));
        default:
        {
            const View = globalThis[value.$type];
            if (typeof View !== "function" || View.BYTES_PER_ELEMENT === undefined) throw new Error("Unknown fixture tag " + value.$type);
            return View.from(value.values.map(Decode));
        }
    }
    const out = {};
    for (const key of Object.keys(value)) out[key] = Decode(value[key]);
    return out;
}

/**
 * One fixture of an avatar test, its answer decoded.
 * @param {string} testName The test file's name without `.test.js`.
 * @param {string} name The fixture's name.
 * @returns {{ capturedFrom: string[], runtimeCommit: string, script: string, clientBuild: string|null, answer: * }}
 */
export function ReadFixture(testName, name)
{
    const gzipped = new URL(testName + "/" + name + ".json.gz", import.meta.url);
    const text = existsSync(gzipped) ? gunzipSync(readFileSync(gzipped)).toString("utf8") : readFileSync(new URL(testName + "/" + name + ".json", import.meta.url), "utf8");
    const fixture = JSON.parse(text);
    return { ...fixture, answer: Decode(fixture.answer) };
}
