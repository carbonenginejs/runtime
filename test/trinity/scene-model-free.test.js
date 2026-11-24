import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CjsGraph } from "../../npm/dist/global/graph/CjsGraph.js";
import { blue, BlueList, NotifyModified } from "../../npm/dist/blue/index.js";
import { EveSpaceScene, EveEffectRoot2, EveChildContainer } from "../../npm/dist/trinity/index.js";
import { ShadowQuality } from "../../npm/dist/trinity/generated/trinityCore/enums.js";
const assets = JSON.parse(readFileSync(new URL("../support/sceneAssets.json", import.meta.url), "utf8"));

test("real nebula scene changes update only the notified texture and release emptied paths", t =>
{
  const requests = [];
  t.mock.method(blue.resMan, "GetResource", path => { const provider = { path }; requests.push(provider); return provider; });
  const scene = new EveSpaceScene();
  for (const key of ["envMapResPath", "envMap1ResPath", "envMap2ResPath"]) scene[key] = assets.a01.object[key];
  scene.Initialize();
  const original = scene.envMap1, unrelated = scene.envMap2;
  const register = t.mock.method(scene.componentRegistry, "Register");
  scene.envMap1ResPath = assets.c07.object.envMap1ResPath;
  assert.equal(scene.envMap1, original, "negative control: raw assignment never refreshes the provider");
  const count = requests.length;
  CjsGraph.set(scene, { envMap1ResPath: scene.envMap1ResPath });
  assert.equal(requests.length, count, "equal SetValues is not a manual refresh");
  NotifyModified(scene, "envMap1ResPath");
  assert.equal(requests.length, count + 1);
  assert.equal(scene.envMap1.path, assets.c07.object.envMap1ResPath);
  assert.notEqual(scene.envMap1, original);
  assert.equal(scene.envMap2, unrelated);
  CjsGraph.set(scene, { envMap1ResPath: "" });
  assert.equal(scene.envMap1, null);
  assert.equal(requests.length, count + 1);
  CjsGraph.set(scene, { lowQualityNebulaResPath: assets.c07.object.lowQualityNebulaResPath });
  assert.equal(requests.length, count + 1);
  assert.equal(register.mock.callCount(), 0, "property edits must not re-run scene initialization");
  assert.equal("GetValues" in scene, false);
});

test("scene probe and shadow edits retain native property-specific branches", t =>
{
  t.mock.method(blue.resMan, "GetResource", path => ({ path }));
  const scene = new EveSpaceScene(), reflection = {}, calls = [];
  let valid = true;
  scene.reflectionProbe = { IsValid: () => valid, GetReflection: () => reflection,
    SetBackLightColor: value => calls.push(["color", value]), SetBackLightContrast: value => calls.push(["contrast", value]) };
  scene.OnModified("reflectionProbe");
  assert.equal(scene._envMapTextureRes, reflection);
  assert.equal(calls.length, 2);
  valid = false;
  scene.OnModified("reflectionBackLightingColor");
  assert.equal(calls.length, 2);
  scene.envMapResPath = assets.a01.object.envMapResPath;
  scene.OnModified("envMapResPath");
  assert.equal(scene._envMapTextureRes.path, assets.a01.object.envMapResPath);
  const modes = []; scene.cascadedShadowMap = { ShouldUseDenoiser: value => modes.push(value) };
  for (const mode of [ShadowQuality.SHADOW_LOW, ShadowQuality.SHADOW_HIGH, -1])
  { scene.shadowQualitySetting = mode; scene.OnModified("shadowQualitySetting"); }
  assert.deepEqual(modes, [false, true]);
});

test("scene native lists notify once and removing an absent item never clears siblings", t =>
{
  const scene = new EveSpaceScene(), first = new EveEffectRoot2();
  const changed = t.mock.method(scene, "OnListModified");
  assert.ok(scene.objects instanceof BlueList);
  scene.objects.Append(first);
  assert.equal(changed.mock.callCount(), 1);
  scene.objects.Clear();
  assert.equal(changed.mock.callCount(), 2);
  assert.equal(scene.objects.length, 0);
  Array.prototype.push.call(scene.objects, first);
  assert.equal(changed.mock.callCount(), 2, "negative control: raw Array mutation bypasses native observation");

  // EveSpaceScene has no remove method, so an owner's: FindKey of an absent child is -1, and Remove(-1) would clear
  // the list (EveChildContainer.cpp:993-1007 tests the index first).
  const container = new EveChildContainer(), sibling = new EveChildContainer(), absent = new EveChildContainer();
  container.AddToEffectChildrenList(sibling);
  const modified = t.mock.method(container, "OnListModified");
  container.RemoveFromEffectChildrenList(absent);
  assert.deepEqual([ ...container.objects ], [ sibling ]);
  assert.equal(modified.mock.callCount(), 0);
});
