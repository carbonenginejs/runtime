import assert from "node:assert/strict";
import test from "node:test";
import { readEffectFixture } from "../support/resourceFixtures.js";
import { MainStubContext } from "../support/stubContext.js";
import { Tr2Effect, Tr2Renderer } from "../../npm/dist/trinity/index.js";
import { Tr2EffectRes, Tr2EffectStateManager } from "../../npm/dist/trinity/shader/index.js";
import { SetEffectPathDefaults } from "../../npm/dist/trinity/shader/effectPath.js";
import { CompileEffectFile } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { CjsFxEffectCompilerWebGPU } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { Platform } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/platforms.js";
import { readLibraryFile } from "../../scripts/shadercompiler/compile-library.mjs";

const compiled = new Map();

/** A loaded effect resource compiled from the library's selection mask shader, with no GPU or byte fetcher. */
function effectResource(name = "selectionmask")
{
  if (!compiled.has(name))
  {
    const result = CompileEffectFile(`/custom/selection/${name}.fx`, {
      read: readLibraryFile, compilers: new Map([ [ Platform.PLATFORM_WEBGPU, session => new CjsFxEffectCompilerWebGPU(session) ] ])
    });
    assert.deepEqual(result.messages, []);
    compiled.set(name, result.bytes);
  }
  const resource = readEffectFixture(new Tr2EffectRes(), compiled.get(name));
  resource._isGood = true;
  resource._isPrepared = true;
  return resource;
}

/** An effect over that resource, linked as an owner and rebuilt. */
function effect(name)
{
  const value = new Tr2Effect(), resource = effectResource(name);
  value.effectResource = resource;
  resource.AddNotifyTarget(value);
  value.RebuildCachedDataInternal();
  return value;
}

/** Draws one screen quad and returns how many draws reached the stub. */
function draw(context, material)
{
  const al = context.GetRenderContextAL(), before = al.GetDrawCount();
  const drawn = Tr2Renderer.drawScreenQuad(context, material);
  return { drawn, draws: al.GetDrawCount() - before };
}

test("the renderer draws again after its Shutdown and a fresh initialize (Tr2Renderer.cpp:358-373)", () =>
{
  SetEffectPathDefaults({ platformName: "webgpu", quality: "high" });
  const context = MainStubContext();
  Tr2Renderer.initialize();
  Tr2Renderer.prepareDeviceResources();

  const old = effect();
  const first = draw(context, old);
  assert.equal(first.drawn, true);
  assert.ok(first.draws > 0, "the effect draws before the shutdown");

  Tr2Renderer.shutdown();
  assert.equal(Tr2EffectStateManager.getShaderRecord(0), null, "the state manager's Shutdown emptied the shader table");

  Tr2Renderer.initialize();
  Tr2Renderer.prepareDeviceResources();
  const fresh = draw(context, effect());
  assert.equal(fresh.drawn, true);
  assert.ok(fresh.draws > 0, "an effect made after the restart draws");
  // An effect that lived through Shutdown keeps stale handles (Carbon known defect CE-497); nothing calls Shutdown.
});
