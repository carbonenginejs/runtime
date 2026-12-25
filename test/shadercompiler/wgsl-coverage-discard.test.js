import { test, after } from "node:test";
import assert from "node:assert/strict";
import { CompileEffectFile } from "../../src/resource/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { GetPlatformIdString, Platform } from "../../src/resource/shader/compiler/core/platforms.js";
import { Macro } from "../../src/resource/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGPU } from "../../src/resource/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { readLibraryFile } from "../../scripts/shadercompiler/compile-library.mjs";
import { getDevice, releaseDevice, wgslErrors } from "./support/dawn.js";

after(releaseDevice);

const OVERRIDE = /override\s+cjsCoverageDiscard\s*:\s*u32\s*=\s*0u;/gu;
const DISCARD = "if (cjsCoverageDiscard != 0u && !(";

/**
 * Compiles an effect for WebGPU and returns every pass's stages from every compile it ran.
 *
 * @param {string} path The effect's library path, or a probe path read through `read`.
 * @param {(path: string) => string|null} read The file reader.
 * @param {string} shaderModel SHADERMODEL: 5 is the `.sm_depth` tier.
 * @returns {object[]} The stages, `{ type, shaderData }`; type 1 is the pixel stage.
 */
function compileStages(path, read, shaderModel = "5")
{
  const results = [];
  const factory = session =>
  {
    const compiler = new CjsFxEffectCompilerWebGPU(session);
    return {
      Create: () => compiler.Create(),
      CompileEffect: (text, defines, result) =>
      {
        const ok = compiler.CompileEffect(text, defines, result);
        results.push(result);
        return ok;
      }
    };
  };
  const compiled = CompileEffectFile(path, {
    read,
    compilers: new Map([ [ Platform.PLATFORM_WEBGPU, factory ] ]),
    defines: [ new Macro("PLATFORM", GetPlatformIdString(Platform.PLATFORM_WEBGPU)), new Macro("SHADERMODEL", shaderModel) ]
  });
  assert.deepEqual(compiled.messages, []);
  return results.flatMap(result => result.techniques.flatMap(technique => technique.passes.flatMap(pass => pass.stages)));
}

for (const effect of [ "interior/skinnedavatarhair_detailed.fx", "interior/skinnedavatarbrdfsinglepassskin_double_transparent.fx", "interior/incarnadetailedtransparent.fx" ])
{
  test(`${effect} on the .sm_depth tier declares the coverage-discard override on every pixel stage`, async () =>
  {
    const stages = compileStages(`/custom/${effect}`, readLibraryFile);
    const pixel = stages.filter(stage => stage.type === 1);
    assert.ok(pixel.length > 0);
    for (const stage of pixel)
    {
      assert.equal((stage.shaderData.match(OVERRIDE) ?? []).length, 1);
      assert.ok(stage.shaderData.includes(DISCARD));
      assert.deepEqual(await wgslErrors(stage.shaderData), []);
    }
    for (const stage of stages.filter(other => other.type !== 1)) assert.equal((stage.shaderData.match(OVERRIDE) ?? []).length, 0);
  });
}

test("the override discards a nearly transparent fragment in mode 1 and leaves it in mode 0", async () =>
{
  const [ pixel ] = compileStages("/probe.fx",
    () => "float4 ps() : SV_Target0 { return float4(1, 0, 0, 0.0005); }\ntechnique Main { pass P { PixelShader = compile ps_5_0 ps(); } }")
    .filter(stage => stage.type === 1);
  const vertex = `@vertex fn main(@builtin(vertex_index) id: u32) -> @builtin(position) vec4<f32> {
    let p = array<vec2<f32>, 3>(vec2<f32>(-1, -1), vec2<f32>(3, -1), vec2<f32>(-1, 3));
    return vec4<f32>(p[id], 0, 1);
}`;
  const device = await getDevice();

  /** One pixel drawn with the override set to `mode`, cleared to 0 first. */
  const draw = async (mode) =>
  {
    device.pushErrorScope("validation");
    const target = device.createTexture({ size: [ 1, 1 ], format: "rgba32float", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    const readback = device.createBuffer({ size: 256, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    try
    {
      const pipeline = device.createRenderPipeline({
        layout: "auto",
        vertex: { module: device.createShaderModule({ code: vertex }), entryPoint: "main" },
        fragment: { module: device.createShaderModule({ code: pixel.shaderData }), entryPoint: "main", targets: [ { format: "rgba32float" } ], constants: { cjsCoverageDiscard: mode } }
      });
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({ colorAttachments: [ { view: target.createView(), loadOp: "clear", clearValue: [ 0, 0, 0, 0 ], storeOp: "store" } ] });
      pass.setPipeline(pipeline);
      pass.draw(3);
      pass.end();
      encoder.copyTextureToBuffer({ texture: target }, { buffer: readback, bytesPerRow: 256 }, [ 1, 1 ]);
      device.queue.submit([ encoder.finish() ]);
      assert.equal(await device.popErrorScope(), null);
      await readback.mapAsync(GPUMapMode.READ);
      const texel = [ ...new Float32Array(readback.getMappedRange().slice(0, 16)) ];
      readback.unmap();
      return texel;
    }
    finally
    {
      target.destroy();
      readback.destroy();
    }
  };

  assert.deepEqual((await draw(0)).map(value => Math.fround(value)), [ 1, 0, 0, Math.fround(0.0005) ]);
  assert.deepEqual(await draw(1), [ 0, 0, 0, 0 ]);
});
