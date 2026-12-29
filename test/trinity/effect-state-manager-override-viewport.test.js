// Tr2EffectStateManager's program override, viewport forms and shader path, and Tr2Shader.ApplyShaderOverride:
// RegisterShaderProgramOverride (Tr2EffectStateManager.cpp:581-627), Tr2Shader::ApplyShaderOverride
// (Tr2Shader.cpp:173-182), SetViewport's two forms (cpp:1103-1121), PopViewport on an empty stack (cpp:1070-1078,
// Carbon known defect CE-471), and RegisterShader's shaderPath (cpp:466-513).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Tr2EffectStateManager, Tr2Shader } from "../../npm/dist/trinity/shader/index.js";
import { Tr2RenderContext } from "../../npm/dist/trinity/core/index.js";
import { Tr2RenderContextALStub } from "../../npm/dist/trinityal/index.js";
import { programBytesKey } from "../../node_modules/@carbonenginejs/resources/src/shader/reflection/carbonRecordFields.js";

// registerShader takes the bytes' key that the effect read path works out (programBytesKey).
const registerShader = (type, bytes, ...rest) => Tr2EffectStateManager.registerShader(type, bytes, bytes ? programBytesKey(bytes) : "", ...rest);


const VERTEX = 0;
const PIXEL = 1;
const UNKNOWN = Tr2EffectStateManager.Unknown;

/** A context on Carbon's stub backend. */
function stubContext()
{
  const al = new Tr2RenderContextALStub();
  al.CreateDevice({ mode: { width: 64, height: 64 } });
  const context = new Tr2RenderContext();
  context.SetRenderContextAL(al);
  return context;
}

test("RegisterShaderProgramOverride swaps the original program's pixel shader for the override's", () =>
{
  Tr2EffectStateManager.releaseDeviceResources();
  const vertex = registerShader(VERTEX, new Uint8Array([ 0xA0, 1 ]));
  const pixel = registerShader(PIXEL, new Uint8Array([ 0xA0, 2 ]));
  const overrideVertex = registerShader(VERTEX, new Uint8Array([ 0xA0, 3 ]));
  const overridePixel = registerShader(PIXEL, new Uint8Array([ 0xA0, 4 ]));
  const original = Tr2EffectStateManager.registerShaderProgram([ vertex, pixel ]);
  const override = Tr2EffectStateManager.registerShaderProgram([ overrideVertex, overridePixel ]);

  const combined = Tr2EffectStateManager.registerShaderProgramOverride(original, override);
  assert.equal(combined, Tr2EffectStateManager.registerShaderProgram([ vertex, overridePixel ]), "the original's vertex shader, the override's pixel shader");
  assert.equal(Tr2EffectStateManager.registerShaderProgramOverride(original, override), combined, "registered once");

  const vertexOnly = Tr2EffectStateManager.registerShaderProgram([ overrideVertex ]);
  assert.equal(Tr2EffectStateManager.registerShaderProgramOverride(original, vertexOnly), UNKNOWN, "an override without a pixel shader");
  assert.equal(Tr2EffectStateManager.registerShaderProgramOverride(UNKNOWN, override), UNKNOWN);
  assert.equal(Tr2EffectStateManager.registerShaderProgramOverride(original, UNKNOWN), UNKNOWN);

  // cpp:617-623: a second pixel shader in the original becomes -1 as a uint32_t, which fails registration.
  const twoPixels = Tr2EffectStateManager.registerShaderProgram([ vertex, pixel, pixel ]);
  assert.equal(Tr2EffectStateManager.registerShaderProgramOverride(twoPixels, override), UNKNOWN);
});

test("Tr2Shader.ApplyShaderOverride applies the combined program of its pass and the override's technique 0 pass", () =>
{
  Tr2EffectStateManager.releaseDeviceResources();
  const vertex = registerShader(VERTEX, new Uint8Array([ 0xA1, 1 ]));
  const pixel = registerShader(PIXEL, new Uint8Array([ 0xA1, 2 ]));
  const overridePixel = registerShader(PIXEL, new Uint8Array([ 0xA1, 3 ]));
  const shader = new Tr2Shader();
  shader.effect = { techniques: [ { passes: [] }, { passes: [ { shaderProgram: 99 }, { shaderProgram: Tr2EffectStateManager.registerShaderProgram([ vertex, pixel ]) } ] } ] };
  const overrideShader = new Tr2Shader();
  overrideShader.effect = { techniques: [ { passes: [ { shaderProgram: 99 }, { shaderProgram: Tr2EffectStateManager.registerShaderProgram([ overridePixel ]) } ] } ] };

  const applied = [];
  const renderContext = { GetEffectStateManager: () => ({ ApplyShaderProgram: handle => applied.push(handle) }) };
  const combined = shader.ApplyShaderOverride(1, 1, overrideShader, 1, renderContext);

  assert.equal(combined, Tr2EffectStateManager.registerShaderProgram([ vertex, overridePixel ]));
  assert.deepEqual(applied, [ combined ]);
});

test("SetViewport takes a viewport's members into the six-member form, which truncates the four integers", () =>
{
  const context = stubContext();
  const states = context.GetEffectStateManager();
  states.SetViewport__Values(10.7, 20.2, 1.9, -2.5, 0.25, 0.75);
  assert.deepEqual(states.GetViewport(), { x: 1, y: -2, width: 10, height: 20, minZ: 0.25, maxZ: 0.75 });

  states.SetViewport({ x: 3, y: 4, width: 30, height: 40, minZ: 0, maxZ: 1 });
  assert.deepEqual(states.GetViewport(), { x: 3, y: 4, width: 30, height: 40, minZ: 0, maxZ: 1 });
});

test("PopViewport on an empty stack restores nothing (Carbon known defect CE-471)", () =>
{
  const context = stubContext();
  const states = context.GetEffectStateManager();
  states.SetViewport({ x: 3, y: 4, width: 30, height: 40, minZ: 0, maxZ: 1 });
  const viewport = states.GetViewport();

  states.PopViewport();
  assert.equal(states.GetViewport(), viewport);
  assert.equal(states.GetStackSizeViewport(), 0);

  states.PushViewport();
  states.SetViewport({ x: 0, y: 0, width: 8, height: 8, minZ: 0, maxZ: 1 });
  states.PopViewport();
  assert.deepEqual(states.GetViewport(), viewport);
});

test("a registered shader keeps the effect path it was read from, as the name its device shader is created with", () =>
{
  Tr2EffectStateManager.releaseDeviceResources();
  const context = stubContext();
  const states = context.GetEffectStateManager();
  const vertex = registerShader(VERTEX, new Uint8Array([ 0xA2, 1 ]), null, "res:/graphics/effect/a.fx");
  const again = registerShader(VERTEX, new Uint8Array([ 0xA2, 1 ]), null, "res:/graphics/effect/b.fx");
  assert.equal(again, vertex, "the first registration's shader is shared");

  const names = [];
  const al = context.GetRenderContextAL();
  const createShader = al.CreateShader.bind(al);
  al.CreateShader = (type, bytecode, signature, shaderPath, ...rest) =>
  {
    names.push(shaderPath);
    return createShader(type, bytecode, signature, shaderPath, ...rest);
  };
  states.GetShaderProgram(Tr2EffectStateManager.registerShaderProgram([ vertex ]));
  assert.deepEqual(names, [ "res:/graphics/effect/a.fx" ]);
});
