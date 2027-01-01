import assert from "node:assert/strict";
import test from "node:test";
import { cjs } from "../../../npm/dist/core/CjsLibrary.js";
import { EveSpaceScene, EveSpaceSceneRenderDriver, EveSpaceSceneRenderDriverSettings, Tr2ReflectionProbe, Tr2Renderer, Tr2ShadowMap } from "../../../npm/dist/trinity/index.js";
import { Backend, SettingApplies, SettingCategory } from "../../../npm/dist/blue/exposure/meta.js";

const { AntiAliasingQuality, AmbientOcclusionQuality, Quality, ShadowQuality, Tr2VolumerticQuality } = EveSpaceSceneRenderDriver;

/** Each driver setting's enum, the values it offers (null for all of them), and a value that is not its default. */
const DRIVER_SETTINGS = {
  antiAliasingQuality: [ AntiAliasingQuality, null, AntiAliasingQuality.Low ],
  volumetricQuality: [ Tr2VolumerticQuality, null, Tr2VolumerticQuality.Ultra ],
  aoQuality: [ AmbientOcclusionQuality, null, AmbientOcclusionQuality.Disabled ],
  shadowQuality: [ ShadowQuality, [ 0, 1, 2 ], ShadowQuality.SHADOW_LOW ],
  postProcessingQuality: [ Quality, [ 0, 1, 2 ], Quality.MEDIUM ],
  enableDistortion: [ null, null, false ]
};

/** Puts every graphics setting back to its default and lets go of the driver, after a test. */
function restore(t)
{
  t.after(() =>
  {
    cjs.graphics.Shutdown();
    for (const name of [ ...Object.keys(DRIVER_SETTINGS), "liveReflections", "shadowSplitMode", "subSurfaceScatteringWidth", "subSurfaceScatteringMode", "skinScatterWidth" ]) cjs.settings.SetValue(name, cjs.settings.GetDefault(name));
  });
}

test("the main view's graphics settings are registered before there is a driver, at Carbon's defaults", () =>
{
  const defaults = new EveSpaceSceneRenderDriverSettings();
  for (const [ name, [ type, values ] ] of Object.entries(DRIVER_SETTINGS))
  {
    const info = cjs.settings.GetSettingInfo(name);
    assert.equal(info.category, SettingCategory.GRAPHICS, name);
    assert.equal(info.enum, type, name);
    assert.deepEqual(info.values, values, name);
    assert.equal(info.default, defaults[name], name);
  }
  assert.equal(cjs.settings.GetSettingInfo("liveReflections").backend, Backend.WEBGPU, "the probe needs compute shaders");
  assert.equal(cjs.settings.GetDefault("liveReflections"), false);

  const split = cjs.settings.GetSettingInfo("shadowSplitMode");
  assert.equal(split.category, SettingCategory.GRAPHICS);
  assert.equal(split.enum, Tr2ShadowMap.ShadowSplitMode);
  assert.deepEqual(split.values, [ Tr2ShadowMap.ShadowSplitMode.STATIC, Tr2ShadowMap.ShadowSplitMode.DYNAMIC ]);
  assert.equal(split.default, Tr2ShadowMap.ShadowSplitMode.DYNAMIC, "the near cascade fits what is near the camera");

  const shaderModel = cjs.settings.GetSettingInfo("shaderModel");
  assert.deepEqual(shaderModel.values, [ "low", "medium", "high" ]);
  assert.equal(shaderModel.default, "high");
  assert.equal(shaderModel.applies, SettingApplies.START, "read when the library starts");
});

test("the main driver takes the values when it is given and each change at once; another driver takes none", t =>
{
  restore(t);
  const main = new EveSpaceSceneRenderDriver(), other = new EveSpaceSceneRenderDriver();
  main.scene = new EveSpaceScene();
  cjs.settings.SetValue("aoQuality", AmbientOcclusionQuality.Low);
  cjs.graphics.SetMainDriver(main);
  assert.equal(main.aoQuality, AmbientOcclusionQuality.Low, "a value set before the driver came");

  const before = Object.fromEntries(Object.keys(DRIVER_SETTINGS).map(name => [ name, other[name] ]));
  for (const [ name, [ , , value ] ] of Object.entries(DRIVER_SETTINGS))
  {
    cjs.settings.SetValue(name, value);
    assert.equal(main[name], value, name);
  }
  assert.deepEqual(Object.fromEntries(Object.keys(DRIVER_SETTINGS).map(name => [ name, other[name] ])), before);
});

test("a value the host holds lower on the driver leaves the setting as it was set", t =>
{
  restore(t);
  const main = new EveSpaceSceneRenderDriver();
  main.scene = new EveSpaceScene();
  cjs.graphics.SetMainDriver(main);
  main.antiAliasingQuality = AntiAliasingQuality.Low;
  assert.equal(cjs.settings.GetValue("antiAliasingQuality"), AntiAliasingQuality.High);
});

test("live reflections give the main driver's scene a probe and take it away", t =>
{
  restore(t);
  t.mock.method(Tr2ReflectionProbe.prototype, "IsValid", () => true);
  const main = new EveSpaceSceneRenderDriver(), first = main.scene = new EveSpaceScene();
  cjs.graphics.SetMainDriver(main);
  assert.equal(first.reflectionProbe, null, "off by default");

  cjs.settings.SetValue("liveReflections", true);
  const probe = first.reflectionProbe;
  assert.equal(probe.renderFrequency, Tr2ReflectionProbe.ReflectionProbeRenderFrequency.ONE_SIDE_PER_FRAME);
  assert.equal(first._envMapTextureRes, probe.GetReflection(), "the scene was told");
  cjs.settings.SetValue("liveReflections", true);
  assert.equal(first.reflectionProbe, probe, "the same probe");

  const second = main.scene = new EveSpaceScene();
  cjs.graphics.SetMainDriver(main);
  assert.notEqual(second.reflectionProbe, null, "the driver's new scene has one");

  cjs.settings.SetValue("liveReflections", false);
  assert.equal(second.reflectionProbe, null);
});

test("a backend without compute shaders leaves the scene its own environment map", t =>
{
  restore(t);
  t.mock.method(Tr2Renderer, "IsResourceCreationAllowed", () => true);
  const main = new EveSpaceSceneRenderDriver(), scene = main.scene = new EveSpaceScene();
  cjs.settings.SetValue("liveReflections", true);
  cjs.graphics.SetMainDriver(main);
  assert.equal(scene.reflectionProbe, null);
  assert.equal(cjs.settings.GetValue("liveReflections"), true, "the choice is kept");
});

test("the shader model is a setting, not a library option", async () =>
{
  await assert.rejects(cjs.Initialize({ library: { shaderModel: "low" } }), /Unsupported configuration section: shaderModel/);
  await assert.rejects(cjs.Initialize({ library: { effects: { shaderModel: "low" } } }), /Invalid configuration entry: effects.shaderModel/);
});

test("after Shutdown a change reaches no driver", t =>
{
  restore(t);
  const main = new EveSpaceSceneRenderDriver();
  main.scene = new EveSpaceScene();
  cjs.graphics.SetMainDriver(main);
  cjs.graphics.Shutdown();
  cjs.settings.SetValue("enableDistortion", false);
  assert.equal(main.enableDistortion, true);
});

test("the split mode reaches the main scene's cascaded shadow map, a new one when the scene has none", t =>
{
  restore(t);
  const { STATIC, DYNAMIC } = Tr2ShadowMap.ShadowSplitMode;
  const main = new EveSpaceSceneRenderDriver();
  main.scene = new EveSpaceScene();
  assert.equal(main.scene.cascadedShadowMap, null);

  cjs.graphics.SetMainDriver(main);
  const map = main.scene.cascadedShadowMap;
  assert.notEqual(map, null, "the scene is given a map");
  assert.equal(map.shadowSplitMode, DYNAMIC);

  cjs.settings.SetValue("shadowSplitMode", STATIC);
  assert.equal(main.scene.cascadedShadowMap, map, "the same map");
  assert.equal(map.shadowSplitMode, STATIC);
  assert.equal(map.splitValues[0], 25, "its OnModified puts Carbon's static splits back");

  // The driver drops the map while shadows are off; turning them on again gives the scene a map in the mode.
  cjs.settings.SetValue("shadowSplitMode", DYNAMIC);
  main.scene.cascadedShadowMap = null;
  cjs.settings.SetValue("shadowQuality", ShadowQuality.SHADOW_HIGH);
  assert.notEqual(main.scene.cascadedShadowMap, null);
  assert.equal(main.scene.cascadedShadowMap.shadowSplitMode, DYNAMIC);

  const other = new EveSpaceSceneRenderDriver();
  other.scene = new EveSpaceScene();
  cjs.settings.SetValue("shadowSplitMode", STATIC);
  assert.equal(other.scene.cascadedShadowMap, null, "another driver's scene takes none");
});

test("with shadows disabled or ray traced the split mode gives the scene no map (EveSpaceSceneRenderDriver.cpp:241-262)", t =>
{
  restore(t);
  const main = new EveSpaceSceneRenderDriver();
  main.scene = new EveSpaceScene();
  cjs.settings.SetValue("shadowQuality", ShadowQuality.SHADOW_DISABLED);
  cjs.graphics.SetMainDriver(main);
  assert.equal(main.scene.cascadedShadowMap, null, "SetMainDriver gives none");
  cjs.settings.SetValue("shadowSplitMode", Tr2ShadowMap.ShadowSplitMode.STATIC);
  assert.equal(main.scene.cascadedShadowMap, null, "a mode change gives none");
  cjs.graphics.shadowQuality = ShadowQuality.SHADOW_RAYTRACED;
  assert.equal(main.scene.cascadedShadowMap, null, "ray traced gives none");

  cjs.settings.SetValue("shadowQuality", ShadowQuality.SHADOW_LOW);
  assert.equal(main.scene.cascadedShadowMap.shadowSplitMode, Tr2ShadowMap.ShadowSplitMode.STATIC, "low gives the map in the mode");
});

test("a scene with its own cascaded shadow map keeps it and takes the mode", t =>
{
  restore(t);
  const main = new EveSpaceSceneRenderDriver();
  main.scene = new EveSpaceScene();
  const own = new Tr2ShadowMap();
  main.scene.cascadedShadowMap = own;
  cjs.graphics.SetMainDriver(main);
  assert.equal(main.scene.cascadedShadowMap, own);
  assert.equal(own.shadowSplitMode, Tr2ShadowMap.ShadowSplitMode.DYNAMIC);
});

test("the skin blur width reaches the main scene's Tr2SSSSS, at 0.0015 by default", t =>
{
  restore(t);
  const info = cjs.settings.GetSettingInfo("subSurfaceScatteringWidth");
  assert.equal(info.category, SettingCategory.GRAPHICS);
  assert.equal(info.default, 0.0015, "Carbon's 0.1277 blurs a character's face to streaks");

  const main = new EveSpaceSceneRenderDriver(), other = new EveSpaceSceneRenderDriver();
  main.scene = new EveSpaceScene();
  other.scene = new EveSpaceScene();
  assert.equal(main.scene.subSurfaceScattering.subSurfaceScatteringWidth, Math.fround(0.1277), "the class keeps Carbon's default (Tr2SSSSS.cpp:61)");

  cjs.graphics.SetMainDriver(main);
  assert.equal(Math.fround(main.scene.subSurfaceScattering.subSurfaceScatteringWidth), Math.fround(0.0015));

  cjs.settings.SetValue("subSurfaceScatteringWidth", 0.01);
  assert.equal(Math.fround(main.scene.subSurfaceScattering.subSurfaceScatteringWidth), Math.fround(0.01));
  assert.equal(other.scene.subSurfaceScattering.subSurfaceScatteringWidth, Math.fround(0.1277), "another driver's scene takes none");
});

test("the skin scattering choice and our filter's width reach the main driver, our filter and 0.003 m by default", t =>
{
  restore(t);
  const { NONE, TR2SSSSS, SKIN_SCATTER } = EveSpaceSceneRenderDriver.SubSurfaceScatteringMode;
  const mode = cjs.settings.GetSettingInfo("subSurfaceScatteringMode");
  assert.equal(mode.category, SettingCategory.GRAPHICS);
  assert.equal(mode.enum, EveSpaceSceneRenderDriver.SubSurfaceScatteringMode);
  assert.equal(mode.default, SKIN_SCATTER);
  assert.equal(cjs.settings.GetSettingInfo("skinScatterWidth").default, 0.003);

  const main = new EveSpaceSceneRenderDriver(), other = new EveSpaceSceneRenderDriver();
  main.scene = new EveSpaceScene();
  other.scene = new EveSpaceScene();
  cjs.settings.SetValue("subSurfaceScatteringMode", NONE);
  cjs.settings.SetValue("skinScatterWidth", 0.005);
  assert.equal(main.subSurfaceScatteringMode, TR2SSSSS, "nothing reaches a driver before it is the main one");

  cjs.graphics.SetMainDriver(main);
  assert.equal(main.subSurfaceScatteringMode, NONE);
  assert.equal(Math.fround(main.skinScatter.width), Math.fround(0.005));

  cjs.settings.SetValue("subSurfaceScatteringMode", SKIN_SCATTER);
  cjs.settings.SetValue("skinScatterWidth", 0.002);
  assert.equal(main.subSurfaceScatteringMode, SKIN_SCATTER);
  assert.equal(Math.fround(main.skinScatter.width), Math.fround(0.002));
  assert.equal(other.subSurfaceScatteringMode, TR2SSSSS, "another driver takes none");
  assert.equal(Math.fround(other.skinScatter.width), Math.fround(0.003));
});
