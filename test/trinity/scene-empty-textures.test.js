// Carbon's white stand-ins for frames without SSAO or shadows: the driver's
// GetEmptySSAO (EveSpaceSceneRenderDriver.cpp:40-46) and EveSpaceScene's
// RegisterWithVariableStore (EveSpaceScene.cpp:4253-4266). Without them the
// pixel stage samples the backend's zero dummy, which reads as fully occluded
// and fully shadowed: an unlit ship.
import test from "node:test";
import assert from "node:assert/strict";
import { EveSpaceScene, EveSpaceSceneRenderDriver, Tr2Effect } from "../../npm/dist/trinity/index.js";
import { GpuResourceHandle, Tr2GpuResourcePool, Tr2RenderContext_GetMainThreadRenderContext, Tr2ShadowMap, Tr2VariableStore } from "../../npm/dist/trinity/core/index.js";
import { TriVariableContentType } from "../../npm/dist/trinity/generated/trinityCore/enums.js";

const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
renderContext.GetRenderContextAL().CreateDevice({ mode: { width: 64, height: 64 } });

function Pool()
{
  return new Tr2GpuResourcePool().SetRenderContext(renderContext);
}

function Global(name)
{
  return Tr2VariableStore.globalStore().FindVariable(name).GetValue().GetTexture();
}

const noShadows = () => ({
  shadowMap: new GpuResourceHandle(),
  cascadedShadowDepth: new GpuResourceHandle(),
  pointLightShadowMap: new GpuResourceHandle(),
  pointLightShadowDepth: new GpuResourceHandle()
});

test("getEmptySSAO is one persistent white 1x1 texture (cpp:40-46)", () =>
{
  const pool = Pool();
  const first = EveSpaceSceneRenderDriver.getEmptySSAO(pool);
  const second = EveSpaceSceneRenderDriver.getEmptySSAO(pool);

  assert.equal(first.IsValid(), true);
  assert.notEqual(first.Get(), second.Get());
  assert.equal(first.Get().Equals(second.Get()), true);
  assert.equal(first.Get().GetWidth(), 1);
  assert.equal(first.Get().GetHeight(), 1);
});

test("registerWithVariableStore publishes the white fallbacks when no shadow pass ran (cpp:4253-4266)", () =>
{
  EveSpaceScene.registerWithVariableStore(noShadows(), Pool());

  assert.ok(Global("EveSpaceSceneShadowMap"), "EmptyShadow stands in for the screen-space shadow");
  assert.ok(Global("EveSpaceSceneDynamicShadowMap"), "EmptyShadowUint stands in for the point-light indices");
  // The depth atlases go in as they are: empty stays an invalid native texture value.
  assert.equal(Global("EveSpaceSceneCascadedShadowMap").IsValid(), false);
  assert.equal(Global("ShadowMapAtlas").IsValid(), false);
});

test("registerWithVariableStore publishes a real shadow map in place of the fallback", () =>
{
  const pool = Pool();
  const shadows = noShadows();
  shadows.shadowMap = EveSpaceSceneRenderDriver.getEmptySSAO(pool);

  EveSpaceScene.registerWithVariableStore(shadows, pool);

  assert.notEqual(Global("EveSpaceSceneShadowMap"), shadows.shadowMap.Get());
  assert.equal(Global("EveSpaceSceneShadowMap").Equals(shadows.shadowMap.Get()), true);
  pool.Free(shadows.shadowMap);
  pool.Destruct();
  assert.equal(Global("EveSpaceSceneShadowMap").IsValid(), true);
});

test("an effect built after a Tr2ShadowMap and before the first frame binds the shadow globals the frame fills (Tr2ShadowMap.cpp:43-44)", () =>
{
  const previous = Tr2VariableStore.globalStore();
  Tr2VariableStore.setGlobalStore();
  try
  {
    const store = Tr2VariableStore.globalStore();
    const names = [ "EveSpaceSceneShadowMap", "EveSpaceSceneCascadedShadowMap" ];

    // The shadow map registers both as textures with no provider, as Carbon's constructor does.
    new Tr2ShadowMap();
    for (const name of names)
    {
      const variable = store.FindVariable(name);
      assert.ok(variable !== null && variable.GetType() === TriVariableContentType.TRIVARIABLE_TEXTURE_RES, name + " is a texture variable");
    }

    // An effect sampling both, neither autoregistered, maps its passes before any frame: each binds its variable.
    const effect = new Tr2Effect();
    const into = [];
    effect._MapPassResources(new Map(names.map((name, register) => [ register, { name, isAutoregister: false } ])), into, { compatibleWithGdr: true });
    const bound = new Map(into.map(entry => [ entry.sourceName, entry.sourceValue ]));
    for (const name of names) assert.ok(bound.get(name) === store.FindVariable(name), name + " binds to its store variable at build");

    // The frame's registration (EveSpaceSceneRenderDriver's main pass) fills the same variables.
    const pool = Pool();
    const shadows = noShadows();
    shadows.shadowMap = EveSpaceSceneRenderDriver.getEmptySSAO(pool);
    EveSpaceScene.registerWithVariableStore(shadows, pool);
    for (const name of names) assert.ok(bound.get(name) === store.FindVariable(name) && bound.get(name).GetValue() !== null, name + " is still the bound variable, now holding the frame's texture");
    assert.ok(bound.get("EveSpaceSceneShadowMap").GetValue().GetTexture().Equals(shadows.shadowMap.Get()), "the binding samples the frame's shadow map");

    pool.Free(shadows.shadowMap);
    pool.Destruct();
    effect.Destruct();
  }
  finally
  {
    Tr2VariableStore.setGlobalStore(previous);
  }
});
