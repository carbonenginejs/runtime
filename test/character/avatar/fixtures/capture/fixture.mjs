// Writes one fixture of the old character classes' answers, for the avatar tests that compared against them live. Each
// capture script runs today's old code (`application/`, `library/`, `factory/`) on the same real content the test reads
// and records only what the test's assertions compare, with the inputs beside the answer. The scripts can be re-run
// while the old code exists; the fixtures keep the expected values once it is deleted.
//
// The output is deterministic: no time stamp, keys in the order the script builds them, and the same formatting each
// run; a fixture over 200 KB is written gzipped. What JSON cannot hold and a strict deep comparison tells apart (typed arrays, maps, sets, undefined members,
// -0, NaN and the infinities) is written tagged, and `../readFixture.js` reads it back; any other class instance is
// refused, as a plain object would no longer compare equal to it.
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { gzipSync } from "node:zlib";

/** A fixture larger than this is written gzipped, as `<name>.json.gz`. */
const GZIP_ABOVE = 200 * 1024;

/**
 * The runtime commit the capture ran on: CJS_CAPTURE_COMMIT (a snapshot outside git names it), else the checkout's HEAD.
 * @returns {string}
 */
export function CaptureCommit()
{
    if (process.env.CJS_CAPTURE_COMMIT) return process.env.CJS_CAPTURE_COMMIT;
    try
    {
        return execFileSync("git", [ "rev-parse", "--short=9", "HEAD" ], { cwd: new URL(".", import.meta.url), encoding: "utf8" }).trim();
    }
    catch
    {
        return "unknown";
    }
}

/**
 * A value as JSON can hold it, tagged where it cannot (`readFixture.js` decodes the tags).
 * @param {*} value The value.
 * @param {string} where Its place, for the refusal.
 * @returns {*}
 */
export function Encode(value, where = "answer")
{
    if (value === undefined) return { $type: "undefined" };
    if (typeof value === "number")
    {
        if (Number.isNaN(value) || !Number.isFinite(value) || Object.is(value, -0)) return { $type: "number", value: Object.is(value, -0) ? "-0" : String(value) };
        return value;
    }
    if (typeof value === "bigint" || typeof value === "function" || typeof value === "symbol") throw new Error(where + ": cannot record a " + typeof value);
    if (value === null || typeof value !== "object") return value;
    if (ArrayBuffer.isView(value)) return { $type: value.constructor.name, values: Array.from(value, (item, i) => Encode(item, where + "[" + i + "]")) };
    if (value instanceof Map) return { $type: "Map", entries: Array.from(value, ([ key, item ], i) => [ Encode(key, where + "<key " + i + ">"), Encode(item, where + "<" + String(key) + ">") ]) };
    if (value instanceof Set) return { $type: "Set", values: Array.from(value, (item, i) => Encode(item, where + "{" + i + "}")) };
    if (Array.isArray(value)) return Array.from(value, (item, i) => Encode(item, where + "[" + i + "]"));
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) throw new Error(where + ": a " + (value.constructor?.name ?? "class") + " instance is no plain record");
    if (Object.hasOwn(value, "$type")) throw new Error(where + ": a record of its own holds $type, the fixture tag");
    const out = {};
    for (const key of Object.keys(value)) out[key] = Encode(value[key], where + "." + key);
    return prototype === null ? { $type: "NullPrototype", value: out } : out;
}

/**
 * JSON text with every array or object that fits on one line kept on one line, and anything below the fourth level on
 * one line, so the file stays small.
 * @param {*} value An encoded value.
 * @param {string} [indent] The current indentation.
 * @returns {string}
 */
function Format(value, indent = "")
{
    const flat = JSON.stringify(value);
    if (value === null || typeof value !== "object" || flat.length + indent.length <= 120 || indent.length >= 8) return flat;
    const inner = indent + "  ";
    if (Array.isArray(value)) return "[\n" + value.map(item => inner + Format(item, inner)).join(",\n") + "\n" + indent + "]";
    return "{\n" + Object.entries(value).map(([ key, item ]) => inner + JSON.stringify(key) + ": " + Format(item, inner)).join(",\n") + "\n" + indent + "}";
}

/**
 * Writes `fixtures/<test>/<name>.json` beside this folder, or `<name>.json.gz` when the text is over 200 KB (gzip
 * output carries no time stamp, so it is deterministic too); the other form, if present, is removed.
 * @param {string} testName The test file's name without `.test.js`.
 * @param {string} name The fixture's name.
 * @param {{ capturedFrom: string[], script: string, clientBuild?: string }} meta Where the answer came from.
 * @param {*} answer The recorded answer.
 * @returns {string} The file's path.
 */
export function WriteFixture(testName, name, meta, answer)
{
    const folder = new URL("../" + testName + "/", import.meta.url);
    mkdirSync(folder, { recursive: true });
    const text = Format({
        capturedFrom: meta.capturedFrom, runtimeCommit: CaptureCommit(), script: meta.script,
        clientBuild: meta.clientBuild ?? null, answer: Encode(answer)
    }) + "\n";
    const bytes = Buffer.from(text, "utf8"), gzipped = bytes.length > GZIP_ABOVE;
    const file = new URL(name + (gzipped ? ".json.gz" : ".json"), folder), other = new URL(name + (gzipped ? ".json" : ".json.gz"), folder);
    writeFileSync(file, gzipped ? gzipSync(bytes, { level: 9 }) : bytes);
    if (existsSync(other)) rmSync(other);
    process.stdout.write(testName + "/" + name + (gzipped ? ".json.gz " : ".json ") + bytes.length + " bytes" + (gzipped ? " (gzipped)" : "") + "\n");
    return file.pathname;
}
