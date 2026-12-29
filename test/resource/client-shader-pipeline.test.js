import test from "node:test";
import assert from "node:assert/strict";

import { clientResources } from "../support/clientResources.js";
import { shaderStageName } from "../../node_modules/@carbonenginejs/resources/src/format/effect/shaderStageNames.js";

/**
 * Drives one shipped dx11 compiled effect through every conversion stage, as a browser client would:
 *
 *   .sm_hi bytes -> format-hlsl -> format-dxbc -> format-webgpu (WGSL) and format-webgl (GLSL)
 *
 * Game files are not committed; the effect comes from tools-core's service (CJS_TOOLS_SERVER, default
 * http://127.0.0.1:5510), and the test skips when it is not running. Optional overrides:
 *   CJS_CLIENT_BUILD=<number>  the client build, instead of the one tools-core calls latest
 *   EVE_SHADER_PATH=res:/...   a different dx11 .sm_* effect
 */

const SHADER_PATH = process.env.EVE_SHADER_PATH
    || "res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_hi";
const resources = await clientResources();

function collectStageBytecode(effectDescription)
{
    const stages = new Map();
    for (const technique of effectDescription.techniques)
    {
        for (let passIndex = 0; passIndex < technique.passes.length; passIndex += 1)
        {
            for (const stageInput of technique.passes[passIndex].stageInputs.filter(Boolean))
            {
                if (stageInput.exists && stageInput.sourceProgram)
                {
                    stages.set(`${technique.name}.pass${passIndex}.${shaderStageName(stageInput.stageType)}`, stageInput.sourceProgram.bytes);
                }
            }
        }
    }
    return stages;
}

test(
    "a client dx11 effect reaches Carbon WebGPU and WebGL through every format stage",
    { skip: resources.skip ?? false, timeout: 120000 },
    async (t) =>
    {
        const [ { readEffectAnalysis }, { CjsDxbcFormat }, { CjsWebgpuFormat }, { CjsWebglFormat } ] = await Promise.all([
            import("@carbonenginejs/resources/formats/carbonEffect"),
            import("@carbonenginejs/resources/formats/dxbc"),
            import("@carbonenginejs/resources/formats/webgpu"),
            import("@carbonenginejs/resources/formats/webgl")
        ]);

        const effectBytes = await resources.Read(SHADER_PATH);
        assert.ok(effectBytes.length > 0, `${SHADER_PATH} is empty in build ${resources.build}`);
        let stageBytecode = null;

        await t.test("carbonEffect reads the effect container", () =>
        {
            const analysis = readEffectAnalysis(effectBytes, { source: SHADER_PATH });
            assert.ok(analysis.effectDescription, "effect description was not produced");
            assert.ok(analysis.effectDescription.techniques.length > 0, "effect declares no techniques");

            stageBytecode = collectStageBytecode(analysis.effectDescription);
            assert.ok(stageBytecode.size > 0, "no stage bytecode was found");
            const stageNames = new Set(Array.from(stageBytecode.keys(), (key) => key.split(".").at(-1)));
            assert.ok(stageNames.has("vertex"), "no vertex stage bytecode");
            assert.ok(stageNames.has("pixel"), "no pixel stage bytecode");
        });

        await t.test("format-dxbc decodes every stage bytecode", () =>
        {
            for (const [ key, bytes ] of stageBytecode)
            {
                const decoded = CjsDxbcFormat.read(bytes, { source: `${SHADER_PATH}#${key}` });
                assert.ok(decoded, `${key} did not decode`);
            }
        });

        await t.test("format-webgpu builds a readable Carbon WebGPU package with WGSL", () =>
        {
            const built = CjsWebgpuFormat.buildEffect(effectBytes, { source: SHADER_PATH });
            assert.ok(built.bytes.length > 0, "no Carbon WebGPU package bytes were produced");
            assert.ok(built.info.shaderCount > 0, "no WGSL shaders were emitted");

            const reread = CjsWebgpuFormat.read(built.bytes, { source: `${SHADER_PATH}#carbonwebgpu` });
            assert.ok(reread, "built Carbon WebGPU package did not read back");
            const wgslText = JSON.stringify(CjsWebgpuFormat.toJSON(built.wgsl));
            assert.match(wgslText, /@vertex|@fragment/u, "emitted WGSL has no entry points");
        });

        await t.test("format-webgl builds a readable Carbon WebGL package with GLSL", () =>
        {
            const built = CjsWebglFormat.buildEffect(effectBytes, { source: SHADER_PATH });
            assert.ok(built.bytes.length > 0, "no Carbon WebGL package bytes were produced");

            const reread = CjsWebglFormat.read(built.bytes, { source: `${SHADER_PATH}#carbonwebgl` });
            assert.ok(reread, "built Carbon WebGL package did not read back");
            const glslText = JSON.stringify(CjsWebglFormat.toJSON(built.glsl));
            assert.match(glslText, /gl_Position|main\s*\(/u, "emitted GLSL has no entry points");
        });
    }
);
