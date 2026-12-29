// Compiles every effect in the shader library for WebGPU and WebGL2 and writes
// the containers as the engine asks for them:
//
//   node scripts/shadercompiler/compile-library.mjs <out directory>
//
// `shaders/custom/<dir>/<name>.fx` becomes `<out>/graphics/effect.<tree>/cjs/<dir>/<name>.<sm>`, and
// `shaders/custom/managed/<dir>/<name>.fx` becomes `<out>/graphics/effect.<tree>/managed/<dir>/<name>.<sm>`
// (effectOutputPath),
// in the `webgpu` and `webgl` trees (Tr2Effect.convertEffectPath looks in
// `effect.<backend.target>`), for each of `.sm_hi`, `.sm_lo` and `.sm_depth`.
// Trinity picks the suffix from
// one renderer-wide shader model (Tr2Effect.cpp:353-363). Carbon's build.py
// supplies SHADERMODEL 3/4/5 for lo/hi/depth; compile each tier with that value
// so authored quality branches retain their resources and behavior. An
// effect is referenced as `res:/graphics/effect/cjs/<dir>/<name>.fx`, or under managed/ by its Carbon path, which
// ResolveEffectPath (trinity/shader/effectPath.js) maps to these files. The
// output folder is what a tools-core overlay imports to serve them.
//
// Files are read from the folder holding both `custom/` and Carbon's
// `carbon/include/`, and each effect is opened as `/custom/<dir>/<name>.fx`,
// so a library header's `../../carbon/include/...` reaches Carbon's tree
// instead of folding away above the library root.
//
// WebGL2's printer does not take the whole library yet, and has no compute
// stage at all. An effect it refuses is left out of `effect.webgl`, which the
// path lookup then misses as it does today, and is reported.

import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CompileEffectFile } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { GetPlatformIdString, Platform } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/platforms.js";
import { Macro } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGPU } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { CjsFxEffectCompilerWebGL2 } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/EffectCompilerWebGL2/index.js";
import { LIBRARY_ROOT } from "./cbuffer-headers.mjs";

/** The containers each effect is written as. */
const SHADER_MODELS = [["sm_hi", 4], ["sm_lo", 3], ["sm_depth", 5]];

/** The folder holding the library (`custom/`) and Carbon's headers (`carbon/`); includes resolve within it. */
const SHADERS_ROOT = dirname(LIBRARY_ROOT);

/**
 * Reads a source file as the library build does: by its path under the
 * folder holding `custom/` and `carbon/`.
 *
 * @param {string} path The full path the include handler resolved, `/custom/...` or `/carbon/...`.
 * @returns {string|null} The file's text, or null when it does not exist.
 */
export function readLibraryFile(path)
{
    const file = join(SHADERS_ROOT, path.replace(/^\//u, ""));
    return existsSync(file) ? readFileSync(file, "utf8") : null;
}

/**
 * Whether an effect stands in for shipped compute on a backend without it, so
 * WebGPU, which runs the shipped effects, has no use for it.
 *
 * @param {string} effect The `.fx` path, with or without its leading slash.
 * @returns {boolean} Whether only WebGL2 draws it.
 */
export function isWebgl2OnlyEffect(effect)
{
    return effect.replace(/^\//u, "").startsWith("specialfx/gpuparticles/");
}

/**
 * The trees written, each from its compiler; `required` fails the build when an effect does not compile.
 * Each defines PLATFORM as Carbon's compiler does, the platform's number as text (`GetPlatformIdString`);
 * Carbon's System.fxh refuses to compile without one.
 */
const TARGETS = [
    { tree: "effect.webgpu", required: true, defines: [new Macro("PLATFORM", GetPlatformIdString(Platform.PLATFORM_WEBGPU))], compilers: new Map([[Platform.PLATFORM_WEBGPU, session => new CjsFxEffectCompilerWebGPU(session)]]) },
    { tree: "effect.webgl", required: false, defines: [new Macro("PLATFORM", GetPlatformIdString(Platform.PLATFORM_WEBGL2))], compilers: new Map([[Platform.PLATFORM_WEBGL2, session => new CjsFxEffectCompilerWebGL2(session)]]) }
];

/**
 * Every effect file under a directory, as paths relative to it.
 *
 * @param {string} directory The library directory.
 * @returns {string[]} The `.fx` paths, with forward slashes.
 */
function effectFiles(directory)
{
    const found = [];
    const walk = current =>
    {
        for (const name of readdirSync(current))
        {
            const path = join(current, name);
            if (statSync(path).isDirectory())
            {
                walk(path);
            }
            else if (name.endsWith(".fx"))
            {
                found.push(relative(directory, path).split("\\").join("/"));
            }
        }
    };
    walk(directory);
    return found.sort();
}

/**
 * The logical path a library effect is written to for one tree and tier: under `cjs/`, except an effect in the
 * library's `managed/` folder, which keeps that managed path. Those are effects Carbon's own C++ loads by a fixed
 * `res:/graphics/effect/managed/...` path and that no build ships, such as Tr2SSSSS's blur and recombine
 * (Tr2SSSSS.cpp:122, :176).
 *
 * @param {string} tree The tree, `effect.webgpu` or `effect.webgl`.
 * @param {string} effect The `.fx` path relative to the library.
 * @param {string} model The tier suffix, `sm_hi`, `sm_lo` or `sm_depth`.
 * @returns {string} The logical path under the output folder.
 */
export function effectOutputPath(tree, effect, model)
{
    const base = effect.replace(/\.fx$/u, "");
    return base.startsWith("managed/") ? `graphics/${tree}/${base}.${model}` : `graphics/${tree}/cjs/${base}.${model}`;
}

/**
 * Compiles the library into `outDirectory`.
 *
 * @param {string} outDirectory Where `graphics/effect.<tree>/...` is written.
 * @param {string[]} [effects] The `.fx` paths to compile, relative to the library; every one in it by default.
 * @param {(tree: string, effect: string, reason: string) => void} [onSkipped] Told of each effect left out of a tree.
 * @returns {{ path: string, bytes: number }[]} The files written, by logical path.
 */
export function compileLibrary(outDirectory, effects = effectFiles(LIBRARY_ROOT), onSkipped = () => {})
{
    const written = [];
    for (const { tree, required, defines, compilers } of TARGETS)
    {
        for (const effect of effects)
        {
            if (tree === "effect.webgpu" && isWebgl2OnlyEffect(effect))
            {
                continue;
            }
            for (const [model, shaderModel] of SHADER_MODELS)
            {
                let bytes;
                let reason;
                try
                {
                    const compiled = CompileEffectFile(`/custom/${effect}`, { read: readLibraryFile, compilers, defines: [...defines, new Macro("SHADERMODEL", String(shaderModel))] });
                    bytes = compiled.bytes;
                    reason = compiled.messages.join("\n");
                }
                catch (error)
                {
                    // A printer refuses what it cannot print by throwing.
                    if (required)
                    {
                        throw error;
                    }
                    reason = error.message;
                }
                if (!bytes)
                {
                    if (required)
                    {
                        throw new Error(`${effect} did not compile:\n${reason}`);
                    }
                    onSkipped(tree, effect, `${model}: ${reason}`);
                    continue;
                }
                const path = effectOutputPath(tree, effect, model);
                const file = join(outDirectory, path);
                mkdirSync(dirname(file), { recursive: true });
                writeFileSync(file, bytes);
                written.push({ path, bytes: bytes.length });
            }
        }
    }
    return written;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
{
    const out = process.argv[2];
    if (!out)
    {
        console.error("usage: node scripts/shadercompiler/compile-library.mjs <out directory>");
        process.exit(1);
    }
    const skipped = (tree, effect, reason) => console.log(`skipped ${tree} ${effect}: ${reason}`);
    for (const { path, bytes } of compileLibrary(resolve(out), undefined, skipped))
    {
        console.log(`res:/${path} (${bytes} bytes)`);
    }
}
