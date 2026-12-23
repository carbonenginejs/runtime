// Every render-context verb Carbon declares as returning ALResult returns one,
// on every backend, and no caller tests one as a boolean.
//
// WHY BOTH HALVES. The verbs returned booleans until 2026-09-27. `S_OK` is 0,
// so a caller left behind that writes `if (!context.SetConstants(...))` reads
// every success as a failure, silently - and a backend left behind that
// returns `true` reads as a failure to every converted caller. The first half
// catches a backend, the second a caller.

import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { Tr2BufferAL, Tr2ConstantBufferAL, Tr2RenderContextALStub, Tr2ShaderProgramAL, Tr2VertexLayoutAL } from "../../npm/dist/trinityal/index.js";
import { CjsWebgpuRenderContextAL } from "../../npm/dist/trinityal/webgpu/internal.js";
import { Tr2RenderContextALWebgl2 } from "../../npm/dist/trinityal/webgl2/index.js";
import { ALResult } from "../../npm/dist/trinityal/ALResult.js";
import { Tr2Renderer } from "../../npm/dist/trinity/core/Tr2Renderer.js";
import { Tr2RenderContext } from "../../npm/dist/trinity/core/context/Tr2RenderContext.js";
import { FakeWebgl2 } from "./webgl2/fakeWebgl2.js";

/**
 * The verbs Carbon's render context returns an ALResult from
 * (`dx11/Tr2RenderContextDx11.h:78-190`, `stub/Tr2RenderContextStub.cpp`), with
 * arguments that reach a return without a device.
 */
const VERBS = [
  [ "SetStreamSource", 0, null, 0, 0 ],
  [ "SetIndices", null, 2 ],
  [ "SetTopology", 1 ],
  [ "SetVertexLayout", new Tr2VertexLayoutAL() ],
  [ "SetShaderProgram", new Tr2ShaderProgramAL() ],
  [ "SetConstants", new Tr2ConstantBufferAL(), 0, 0 ],
  [ "SetRenderState", 0, 0 ],
  [ "SetRenderStates", null ],
  [ "SetRenderTarget", 0, null ],
  [ "SetDepthStencil", null ],
  [ "PushRenderTarget", 0 ],
  [ "PopRenderTarget", 0 ],
  [ "PushDepthStencil" ],
  [ "PopDepthStencil" ],
  [ "SetViewport", { x: 0, y: 0, width: 1, height: 1 } ],
  [ "ClearUav" ],
  [ "CopySubBuffer", new Tr2BufferAL(), 0, new Tr2BufferAL(), 0, 0 ],
  [ "DrawIndexedInstancedIndirect" ],
  [ "DrawInstancedIndirect" ],
  [ "RunComputeShaderIndirect" ],
  [ "DispatchRays" ],
  [ "UseResources" ],
  [ "UseAccelerationStructure" ],
  [ "GetGpuStateMarker" ],
  [ "GetGpuPageFaultResource" ],
  [ "CreateDevice" ]
];

/** Each backend that can be constructed without a device. */
const BACKENDS = [
  [ "stub", () => new Tr2RenderContextALStub() ],
  [ "webgpu", () => new CjsWebgpuRenderContextAL() ],
  [ "webgl2", () => new Tr2RenderContextALWebgl2({ gl: FakeWebgl2().gl }) ]
];

for (const [ backend, make ] of BACKENDS)
{
  test(`every ALResult verb on the ${backend} context returns a number`, () =>
  {
    for (const [ verb, ...args ] of VERBS)
    {
      const context = make();
      const result = context[verb](...args);
      assert.equal(typeof result, "number", `${backend} ${verb} returned ${typeof result} ${String(result)}`);
    }
  });
}

test("direct binding on the stub follows the unconditional Carbon result", () =>
{
  const stub = new Tr2RenderContextALStub();
  assert.equal(stub.SetSrv__BufferAL(999, 999, null), ALResult.S_OK);
  assert.equal(stub.SetSrv__TextureAL(999, 999, null), ALResult.S_OK);
  assert.equal(stub.SetUav__BufferAL(999, 999, null), ALResult.S_OK);
  assert.equal(stub.SetUav__TextureAL(999, 999, null), ALResult.S_OK);
  assert.equal(stub.SetSampler(999, 999, null), ALResult.S_OK);
  assert.equal(stub.SetSrvHeapView(999, 999), ALResult.S_OK);
  assert.equal(stub.SetUavHeapView(999, 999), ALResult.S_OK);
  assert.equal(stub.SetSamplerHeapView(999, 999), ALResult.S_OK);
  assert.equal(stub.ResetResourceBindings(), ALResult.S_OK);
});

/** The verbs as a regular-expression alternation. */
const VERB_PATTERN = [ ...VERBS.map(([ verb ]) => verb), "Clear", "BeginScene", "EndScene", "Present",
  "DrawIndexedInstanced", "DrawInstanced", "DrawIndexedPrimitive", "DrawPrimitive", "DrawIndexedPrimitiveUP",
  "DrawPrimitiveUP", "RunComputeShader" ].join("|");

/**
 * A render-context verb whose result is negated, or tested as the condition
 * of a ternary or a logical operator, without `Failed`/`Succeeded` around it.
 * Receivers that are not render contexts but share a verb name are listed.
 */
const BOOLEAN_USE = new RegExp(String.raw`(!\s*|&&\s*|\|\|\s*)([\w$#.?]+)\.(${VERB_PATTERN})\(|([\w$#.?]+)\.(${VERB_PATTERN})\([^;]*\)\s*(\?|&&|\|\|)`, "u");
const NOT_A_RENDER_CONTEXT = /\b(esm|states|GetEffectStateManager\(\)|glows|trails|componentRegistry|documents|library|allocator|noCompute|GetTriPoolAllocator\(\))\??\.$/u;

function* sourceFiles(directory)
{
  for (const name of readdirSync(directory))
  {
    const full = path.join(directory, name);
    if (statSync(full).isDirectory()) yield* sourceFiles(full);
    else if (name.endsWith(".js")) yield full;
  }
}

test("no caller tests a render-context verb's ALResult as a boolean", () =>
{
  const source = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../src");
  const offenders = [];

  for (const file of sourceFiles(source))
  {
    readFileSync(file, "utf8").split("\n").forEach((line, index) =>
    {
      if (/^\s*(\/\/|\*)/u.test(line)) return;
      const match = BOOLEAN_USE.exec(line);
      if (!match) return;

      const receiver = `${match[2] ?? match[4]}.`;
      if (NOT_A_RENDER_CONTEXT.test(receiver)) return;
      if (/\b(Failed|Succeeded)\(\s*$/u.test(line.slice(0, match.index + (match[1]?.length ?? 0)))) return;

      offenders.push(`${path.relative(source, file)}:${index + 1}: ${line.trim()}`);
    });
  }

  assert.deepEqual(offenders, [], "wrap each in Failed(...) or Succeeded(...)");
});

// Carbon stub header:171-178; a created headless device still cannot compute.
test("stub compute dispatches fail before and after device creation", () =>
{
  const al = new Tr2RenderContextALStub();
  const assertFailure = () =>
  {
    assert.equal(al.RunComputeShader(2, 3, 4), ALResult.E_FAIL);
    assert.equal(al.RunComputeShaderIndirect(null, 0), ALResult.E_FAIL);
  };
  assertFailure();
  al.CreateDevice();
  assertFailure();
});

for (const indirect of [false, true])
{
  test(`renderer propagates stub ${indirect ? "indirect" : "direct"} compute failure and stops subsequent passes`, () =>
  {
    const context = new Tr2RenderContext();
    const applied = [];
    const pass = { stageInputs: [null, null, { exists: true }] };
    const shader = {
      GetEffectDescription: () => ({ techniques: [{ passes: [pass, pass] }] }),
      ApplyAllStateForPass: (technique, index) => applied.push(["shader", technique, index])
    };
    const effect = {
      IsGood: () => true,
      GetShaderStateInterface: () => shader,
      ApplyMaterialDataForPass: (technique, index) => applied.push(["material", technique, index])
    };
    const result = indirect
      ? Tr2Renderer.runComputeShaderIndirect(effect, null, 0, context)
      : Tr2Renderer.runComputeShader(effect, 2, 3, 4, context);
    assert.equal(result, false);
    assert.deepEqual(applied, [["shader", 0, 0], ["material", 0, 0]]);
  });
}
