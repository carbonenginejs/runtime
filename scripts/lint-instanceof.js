// Guards the second clause of the contract rule: no `instanceof` against a class
// WE OWN.
//
// WHY THIS SCRIPT EXISTS. The rule has three clauses in one paragraph - no
// `?.()` on an owned method, no `instanceof` on our own classes, no freezing
// returned data - and only the first had a checker. On 2026-09-18 that gap let
// ten fresh `instanceof EveEntity` and `instanceof Tr2MeshArea` sites land in
// one sitting, in code written BY someone who had read the rule that morning.
// The `?.` half caught the same mistake in the same commit within minutes.
// A rule with no checker is a preference.
//
// WHAT THE RULE ACTUALLY SAYS, because the exception is narrow and real:
// brands exist ONLY where Carbon itself casts - the `BlueCastPtr` ports - and
// even there `CjsGraph.cast` is the one door, so how the question is answered
// can change without touching a call site. `instanceof` against a PLATFORM type
// is an ordinary fact and is not this rule.
//
// So this counts `instanceof X` where X is not a platform global, in the parsed
// code: an `instanceof` written inside a string or a comment is not one. It cannot tell
// a legitimate Carbon cast from capability discovery - that is a judgement about
// the donor - but a legitimate cast should be spelled `CjsGraph.cast` anyway,
// so both answers lead to the same edit.
//
// HOW THE BASELINE WORKS. Same ratchet as lint-optional-calls: 210 sites across
// 78 files are frozen per file, and the check fails only when a file goes UP.
// Removing one that was load-bearing turns a silent skip into a crash, so they
// come out deliberately, a file at a time, re-recording the lower number.

import fs from "node:fs/promises";
import path from "node:path";
import { parse } from "@babel/parser";
import traverseModule from "@babel/traverse";
import { fileURLToPath } from "node:url";
import { UNSHIPPED_SOURCE_DIRS } from "./lib/unshipped-source.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceRoot = path.join(root, "src");
const baselineFile = path.join(root, "scripts", "instanceof-baseline.json");

const traverse = traverseModule.default ?? traverseModule;

const BLOCK_COMMENT = /\/\*[\s\S]*?\*\//gu;
const LINE_COMMENT = /^[ \t]*\/\/.*$/gmu;

// Platform types. `instanceof Map` is a fact about a JavaScript value, not a
// question about one of our contracts, and the rule says so explicitly.
const PLATFORM = new Set([
    "Array", "ArrayBuffer", "SharedArrayBuffer", "DataView", "Date", "Map", "Set",
    "WeakMap", "WeakSet", "WeakRef", "Promise", "RegExp", "Function", "Object",
    "Number", "String", "Boolean", "Symbol", "BigInt", "Proxy",
    "Error", "TypeError", "RangeError", "SyntaxError", "ReferenceError", "EvalError", "URIError", "AggregateError",
    "Int8Array", "Uint8Array", "Uint8ClampedArray", "Int16Array", "Uint16Array",
    "Int32Array", "Uint32Array", "Float16Array", "Float32Array", "Float64Array",
    "BigInt64Array", "BigUint64Array",
    // Host objects: also facts about the environment, not about our contracts.
    "Blob", "File", "FileList", "FormData", "Headers", "Request", "Response", "URL", "URLSearchParams",
    "AbortSignal", "AbortController", "Event", "EventTarget", "MessagePort", "MessageChannel", "Worker", "WorkerGlobalScope",
    "Element", "Node", "Document", "HTMLElement", "HTMLCanvasElement", "HTMLImageElement",
    "HTMLVideoElement", "OffscreenCanvas", "ImageBitmap", "ImageData", "VideoFrame",
    "AudioBuffer", "AudioContext", "AudioNode", "MediaStream",
    "ReadableStream", "WritableStream", "TransformStream",
    "GPUDevice", "GPUAdapter", "GPUBuffer", "GPUTexture", "WebGL2RenderingContext", "WebGLRenderingContext"
]);

async function sourceFiles(directory)
{
    const files = [];

    for (const entry of await fs.readdir(directory, { withFileTypes: true }))
    {
        const target = path.join(directory, entry.name);

        if (entry.isDirectory() && !UNSHIPPED_SOURCE_DIRS.has(entry.name)) files.push(...await sourceFiles(target));
        else if (entry.isFile() && entry.name.endsWith(".js")) files.push(target);
    }

    return files;
}

function slash(value)
{
    return value.replaceAll(path.sep, "/");
}

// Comments discuss the rule as often as they break it - this file does - so they
// are blanked before counting, exactly as the optional-call checker does.
function withoutComments(source)
{
    return source.replace(BLOCK_COMMENT, "").replace(LINE_COMMENT, "");
}

/**
 * The types an `instanceof` in `source` tests against that are not platform
 * types. The right operand's name is the identifier itself, or for
 * `x instanceof ns.Type` the root object `ns`.
 *
 * @param {string} source JavaScript module source.
 * @param {string} [filename] For parse errors.
 * @returns {string[]} The type names, in source order.
 */
export function findOwnedInstanceof(source, filename = "input.js")
{
    const owned = [];
    const ast = parse(source, { sourceType: "module", plugins: ["decorators"], sourceFilename: filename });
    traverse(ast, {
        BinaryExpression(p)
        {
            if (p.node.operator !== "instanceof") return;
            // The approved cast home retains the native first-base check. This exemption belongs
            // only to that method, not the file or a higher per-file baseline during migration.
            const method = p.getFunctionParent();
            if (filename.replaceAll("\\", "/").endsWith("/src/global/graph/CjsGraph.js")
                && method?.isClassMethod() && method.node.static && method.node.key.name === "cast"
                && method.parentPath.parentPath.node.id?.name === "CjsGraph"
                && p.node.left.type === "Identifier" && p.node.left.name === "value"
                && p.node.right.type === "Identifier" && p.node.right.name === "Contract") return;
            // A caught error tested against an exception class is C++'s catch-by-type
            // (`catch (IRootReaderException&)`); JavaScript has no typed catch, so this is its only form.
            const handler = p.findParent(parent => parent.isCatchClause());
            if (handler && p.node.left.type === "Identifier" && handler.node.param?.type === "Identifier"
                && handler.node.param.name === p.node.left.name) return;
            let right = p.node.right;
            while (right.type === "MemberExpression") right = right.object;
            if (right.type === "Identifier" && !PLATFORM.has(right.name)) owned.push(right.name);
        }
    });
    return owned;
}

// THE SECOND SHAPE, and the one a platform exemption hides. A guard that
// NEGATES an instanceof and then bails - `if (!(states instanceof Map)) return;`
// - is the same hedge whatever the type on the right. `states` came from our
// own code; if it is not a Map that is a bug, and returning silently means the
// bug reads as a legitimate absence. The codebase mostly agrees already: 67
// such guards THROW, which is the diagnostic the rule asks for, against 37 that
// return. Only the silent ones are counted.
const NEGATED_GUARD = /!\s*\(\s*[\w.$]+\s+instanceof\s+[\w$]+/u;

function silentBails(code)
{
    const lines = code.split(/\r?\n/u);
    let found = 0;

    for (let index = 0; index < lines.length; index++)
    {
        if (!NEGATED_GUARD.test(lines[index])) continue;

        // The guard and the two lines after it: enough for `{` then the body.
        const window = lines.slice(index, index + 3).join(" ");
        if (/\bthrow\b/u.test(window)) continue;
        if (/\breturn\b|\bcontinue\b/u.test(window)) found++;
    }

    return found;
}

async function main()
{
    const counts = {};
    const sites = {};
    const bails = {};

    for (const file of await sourceFiles(sourceRoot))
    {
        const relativeFile = slash(path.relative(root, file));
        const source = await fs.readFile(file, "utf8");
        const code = withoutComments(source);
        const owned = findOwnedInstanceof(source, file);

        const bailed = silentBails(code);

        if (owned.length)
        {
            counts[relativeFile] = owned.length;
            sites[relativeFile] = owned;
        }

        if (bailed) bails[relativeFile] = bailed;
    }

    if (process.argv.includes("--list"))
    {
        for (const [ file, types ] of Object.entries(sites))
        {
            console.log(`${file}: ${types.join(", ")}`);
        }
        process.exit(0);
    }

    if (process.argv.includes("--write"))
    {
        await fs.writeFile(baselineFile, `${JSON.stringify(counts, null, 2)}\n`);
        console.log(`instanceof baseline written: ${Object.keys(counts).length} files`);
        process.exit(0);
    }

    const baseline = JSON.parse(await fs.readFile(baselineFile, "utf8"));
    const problems = [];

    for (const [ file, found ] of Object.entries(counts))
    {
        const allowed = baseline[file] ?? 0;

        if (found > allowed)
        {
            problems.push(
                `${file}: ${found} instanceof against our own classes, baseline ${allowed}. `
                + "We know what we passed. Where Carbon itself casts, use CjsGraph.cast."
            );
        }
    }

    if (problems.length)
    {
        console.error(problems.join("\n"));
        console.error(`\n${problems.length} file(s) went up. Nothing here is a new exception to grant.`);
        process.exit(1);
    }

    const bailTotal = Object.values(bails).reduce((sum, found) => sum + found, 0);
    const total = Object.values(counts).reduce((sum, found) => sum + found, 0);
    const gains = Object.entries(baseline).filter(([ file, allowed ]) => (counts[file] ?? 0) < allowed);

    console.log(`instanceof against our own classes: ${total} in ${Object.keys(counts).length} files, none above baseline.`);

    if (bailTotal)
    {
        console.log(
            `Silent instanceof guards: ${bailTotal} in ${Object.keys(bails).length} files - `
            + "a negated instanceof that returns instead of throwing hides the defect, whatever the type."
        );
    }

    if (gains.length)
    {
        console.log(`${gains.length} file(s) are below baseline - re-record with --write to lock the gain in.`);
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
{
    await main();
}
