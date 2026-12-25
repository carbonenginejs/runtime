import assert from "node:assert/strict";
import { test } from "node:test";

import { EveSpaceScene, Tr2Effect, Tr2TextureReference } from "../../npm/dist/trinity/index.js";
import { Tr2VariableStore } from "../../npm/dist/trinity/core/variable/Tr2VariableStore.js";
import { TriVariableContentType } from "../../npm/dist/trinity/generated/trinityCore/enums.js";
import { ShaderStageType } from "../../npm/dist/resource/shader/index.js";

const { PIXEL_SHADER } = ShaderStageType;

/** A one-pass shader whose pixel stage reads the "DepthMap" resource, as the shipped soft particles do. */
function depthReadingShader()
{
  const stageInputs = Array.from({ length: 6 }, () => ({ exists: false }));
  stageInputs[PIXEL_SHADER] = {
    exists: true,
    constants: [],
    resources: new Map([ [ 1, { name: "DepthMap" } ] ]),
    uavs: new Map(),
    samplers: new Map(),
    constantValues: new Uint8Array(0),
    GetConstantBufferSize: () => 0
  };
  const pass = { stageInputs, renderStateValues: [], stageOrder: [] };
  return { GetEffect: () => ({ techniques: [ { passes: [ pass ] } ] }), ProcessEffect() {} };
}

/** An effect mapped now, before any view has published its depth. */
function mapEffect()
{
  const effect = new Tr2Effect();
  effect.shader = depthReadingShader();
  effect.RebuildCachedData();
  return effect.parametersForPasses[0].passes[0].stageInput[PIXEL_SHADER].textures;
}

test("an effect mapped before the first view binds DepthMap once a scene exists", () =>
{
  const store = Tr2VariableStore.globalStore();
  store.UnregisterVariable("DepthMap");

  // Without the variable the resource maps to nothing, and stays unbound.
  assert.equal(mapEffect().length, 0);

  // EveSpaceScene registers it empty, as Carbon's m_depthMapVar (EveSpaceScene.cpp:192).
  const scene = new EveSpaceScene();
  const textures = mapEffect();
  const variable = store.FindVariable("DepthMap");
  assert.equal(textures.length, 1);
  assert.equal(textures[0].sourceName, "DepthMap");
  assert.equal(textures[0].sourceValue, variable);
  assert.equal(variable.GetType(), TriVariableContentType.TRIVARIABLE_TEXTURE_RES);
  assert.equal(variable.GetValue(), null);

  // The view's depth, published later by name as the render driver does, reaches the already mapped effect.
  const depth = new Tr2TextureReference();
  store.RegisterVariableInternal("DepthMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, depth);
  assert.equal(textures[0].sourceValue.GetValue(), depth);

  scene.Destruct();
});
