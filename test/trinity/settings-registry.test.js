import { composeStubResMan } from "../support/stubResMan.js";

// Texture parameters ask blue.resMan for their texture as Carbon asks BeResMan,
// which always answers with the typed resource; the stub does the same. Import
// declarations are hoisted, so this runs after every import in the file.
composeStubResMan();

// The renderer's settings point at the engine's own values, as Carbon's
// TRI_REGISTER_SETTING entries do (TriSettings.h:62-76): writing a setting
// changes what the engine reads.
import test from "node:test";
import assert from "node:assert/strict";
import { EveSceneViewCamera, EveSpaceScene, Tr2PostProcessRenderer, Tr2Renderer, TriFrustum, TriSettings } from "../../npm/dist/trinity/index.js";
import { TriSettingsRegistrar } from "../../src/references/TriSettingsRegistrar.js";
import { blue } from "../../npm/dist/blue/index.js";
import { meta, SettingApplies, SettingBackend, SettingCategory } from "../../npm/dist/blue/exposure/index.js";
import { exposure as be } from "../../npm/dist/blue/exposure/be.js";
import { getSettings, registerSetting } from "../../npm/dist/blue/exposure/meta.js";
import { blueEnums } from "../../npm/dist/blue/exposure/enums/CjsBlueEnumRegistry.js";

// Import the platform owner so its three extension settings register.
import { Tr2PlatformInfo } from "../../npm/dist/core/platform/Tr2PlatformInfo.js";
// And the paper doll, whose character texture quality is ours.
import { CjsCharacterTextureRoles } from "../../npm/dist/character/avatar/data/CjsCharacterTextureRoles.js";
const settings = Tr2Renderer.getSettings();

test("the ported settings are registered under Carbon's names", () =>
{
  for (const name of [
    "frustumCullingDisabled",
    "useDynamicLightsShadows",
    "expressionCurveFakeRandom",
    "secondaryLightingRadiusCutoffFactor",
    "eveSpaceSceneVisibilityThreshold",
    "eveSpaceSceneLowDetailThreshold",
    "eveSpaceSceneMediumDetailThreshold",
    "eveSpaceSceneHighDetailThreshold",
    "eveSpaceSceneLODFactor",
    "eveSpaceSceneGammaBrightness",
    "eveSpaceSceneDynamicLighting",
    "enablePostProcessDebugging",
    "eveReflectionSetting"
  ])
  {
    assert.notEqual(settings.FindSetting(name), null, name);
  }
});

test("SetValue writes through to the engine's value", () =>
{
  settings.SetValue("frustumCullingDisabled", true);
  assert.equal(TriFrustum.frustumCullingDisabled, true);
  settings.SetValue("frustumCullingDisabled", false);
  assert.equal(TriFrustum.frustumCullingDisabled, false);

  EveSpaceScene.eveSpaceSceneDynamicLighting = true;
  assert.equal(settings.GetValue("eveSpaceSceneDynamicLighting"), true, "reads see the engine's value");
  EveSpaceScene.eveSpaceSceneDynamicLighting = false;

  const reflection = blue.settings.eveReflectionSetting;
  settings.SetValue("eveReflectionSetting", 0);
  assert.equal(blue.settings.eveReflectionSetting, 0, "blue.settings holds g_eveReflectionMode");
  settings.SetValue("eveReflectionSetting", reflection);
});

test("the scene stamps its thresholds from the settings, over the upscaling amount", () =>
{
  const scene = new EveSpaceScene();
  settings.SetValue("eveSpaceSceneLODFactor", 2);
  settings.SetValue("eveSpaceSceneVisibilityThreshold", 10);
  try
  {
    const camera = new EveSceneViewCamera();
    scene.SetCamera(camera);
    assert.equal(scene.updateContext.GetLodFactor(), 2);
    assert.equal(scene.updateContext.GetVisibilityThreshold(), 10);

    camera.upscalingAmount = 2;
    scene.SetCamera(camera);
    assert.equal(scene.updateContext.GetLodFactor(), 1, "Carbon divides by the camera's upscaling amount (cpp:510)");
    assert.equal(scene.updateContext.GetVisibilityThreshold(), 5);
  }
  finally
  {
    settings.SetValue("eveSpaceSceneLODFactor", 1);
    settings.SetValue("eveSpaceSceneVisibilityThreshold", 5);
  }
});

test("newBloom is not a setting, and a new post-process renderer takes the old bloom (cpp:525)", () =>
{
  // EVE's shaders support only the old bloom, so it cannot be turned on.
  assert.equal(settings.FindSetting("newBloom"), null);
  assert.equal(new Tr2PostProcessRenderer().useNewBloom, false);
});

test("the registry records when a change applies, and a setting's enum", () =>
{
  assert.equal(settings.GetSettingInfo("eveSpaceSceneDynamicLighting").applies, SettingApplies.ALWAYS);
  assert.equal(settings.GetSettingInfo("eveReflectionSetting").enum.REFLECTION_SETTING_HIGH, blue.settings.eveReflectionSetting);
});

test("only the extension names listed here are exempt from Carbon setting-name checks", () =>
{
  const extensions = [ "webgpuMaxBufferSize", "webgpuTextureCompressionBC", "webgpuTextureCompressionBCSliced3D", "webgpuTextureCompressionUnaligned", "webgpuFloat32Filterable", "webgpuTextureFormatsTier2" ];
  const ours = settings.GetNames().filter(name => !settings.GetSettingInfo(name).carbon);
  assert.deepEqual(ours.slice().sort(), [...extensions, "resourceIdleRule", "resourceSweepInterval", "characterAccessoryMapFallback", "characterTextureQuality","compressUncompressedTextures", "textureCpuDataMode", "eveSpacePickingFramework", "postprocessDofCarryForegroundBlur", "postprocessDofTransparentDepth", "webgl2LightAveraging", "webgl2ProgramLinking", "webgpuLightAveraging", "webgpuPipelineWorkerCount", "geometryFirstLodOnly", "cjsRenderScale",
    // The managers' budgets, settings on their owners or the scheduler.
    "callbackManMainThreadTimeSlice", "callbackManThreadCount", "callbackManUseWorkers",
    "resManCacheSize", "resManFailedResourceTime", "resManLoadObjectCacheSize", "resManMaxAllowedInPrepareQueue", "resManMaxConcurrentLoads",
    "resManUrgentResourceLoads", "resManUseWorkerLoading", "resManKeepAliveSlice", "resManMainThreadTimeSlice", "resManLoadObjectTimeSlice", "resManPurgeInterval",
    "desManMaxTimeForPendingDeletes", "desManClaimsMaxWait", "desManClaimsMaxWaiting"].sort());
  const webgl2 = settings.GetSettingInfo("webgl2LightAveraging"), webgpu = settings.GetSettingInfo("webgpuLightAveraging");
  assert.equal(settings.FindSetting("webgl2LightAveraging").owner, Tr2PlatformInfo);
  assert.deepEqual(Object.keys(webgl2.enum), [ "OFF", "APPROXIMATION", "WEB_CODEC" ], "each backend offers only its own options");
  assert.deepEqual(Object.keys(webgpu.enum), [ "OFF", "COMPUTE" ]);
  assert.equal(blueEnums.GetEnumName(webgl2.enum), "Webgl2LightAveraging", "a setting's enum is registered");
  assert.equal(webgl2.category, SettingCategory.VIDEO, "category is ours, for menus");
  assert.equal(webgl2.backend, SettingBackend.WEBGL2);
  assert.equal(webgpu.backend, SettingBackend.WEBGPU);
  assert.equal(settings.GetValue("webgl2LightAveraging"), webgl2.enum.APPROXIMATION);
  assert.equal(settings.GetValue("webgpuPipelineWorkerCount"), 0);
  assert.equal(settings.GetSettingInfo("webgpuPipelineWorkerCount").backend, SettingBackend.WEBGPU);
  assert.equal(settings.GetSettingInfo("webgpuPipelineWorkerCount").carbon, false);
  assert.equal(settings.GetValue("webgpuLightAveraging"), webgpu.enum.COMPUTE);
  assert.equal(settings.FindSetting("characterTextureQuality").owner, CjsCharacterTextureRoles);
  assert.equal(settings.GetSettingInfo("characterTextureQuality").applies, SettingApplies.CREATE);
  assert.equal(settings.GetValue("characterTextureQuality"), "4k");
  assert.equal(settings.FindSetting("characterAccessoryMapFallback").owner, CjsCharacterTextureRoles);
  assert.equal(settings.GetValue("characterAccessoryMapFallback"), true);
  assert.equal(settings.GetSettingInfo("compressUncompressedTextures").applies, SettingApplies.LOAD, "a resource class registers through meta.setting");
  assert.equal(settings.GetValue("compressUncompressedTextures"), true);
  assert.equal(blueEnums.GetEnumName(settings.GetSettingInfo("textureCpuDataMode").enum), "CpuDataMode");
  assert.equal(settings.GetValue("textureCpuDataMode"), settings.GetSettingInfo("textureCpuDataMode").enum.ON_REQUEST);
  for (const name of extensions)
  {
    const info = settings.GetSettingInfo(name);
    assert.equal(settings.FindSetting(name).owner, Tr2PlatformInfo);
    assert.equal(info.applies, SettingApplies.CREATE);
    assert.equal(info.carbon, false);
    assert.equal(info.category, SettingCategory.DEVICE);
    assert.equal(info.backend, SettingBackend.WEBGPU, "WebGPU-only, for menus");
  }
  for (const name of settings.GetNames()) assert.equal(settings.GetSettingInfo(name).user, false, `${name} is developer-only for now`);
});

test("the record is a copy, with the default the field started with", () =>
{
  const info = settings.GetSettingInfo("eveSpacePickingFramework");
  info.values.push("changed");
  assert.deepEqual(settings.GetSettingInfo("eveSpacePickingFramework").values, [ "objectId", "pointer" ]);
  assert.equal(Object.hasOwn(info, "owner"), false, "the registry gives data, not the owner");

  settings.SetValue("eveSpaceSceneLODFactor", 3);
  try { assert.equal(settings.GetDefault("eveSpaceSceneLODFactor"), 1); }
  finally { settings.SetValue("eveSpaceSceneLODFactor", 1); }

  assert.throws(() => settings.GetSettingInfo("missingSetting"), RangeError);
  assert.throws(() => settings.GetDefault("missingSetting"), RangeError);
});

/**
 * Applies a setting decorator to a static field as decorator syntax would: the field is defined, then the
 * decorator's added initializer runs with the class as `this`.
 *
 * @param {Function} decorator The field decorator.
 * @param {Function} Owner The class.
 * @param {string} key The static's name.
 * @param {*} value Its initial value.
 * @returns {void}
 */
function decorate(decorator, Owner, key, value)
{
  const initializers = [];
  decorator(undefined, { kind: "field", static: true, name: key, addInitializer: initializer => initializers.push(initializer) });
  Owner[key] = value;
  for (const initializer of initializers) initializer.call(Owner);
}

test("meta.setting and be.setting take one bag, and check it", () =>
{
  class Owner {}
  decorate(meta.setting({ name: "demoOnlySetting", category: SettingCategory.DEBUGGING }), Owner, "demoOnlySetting", 2);
  const record = getSettings().find(entry => entry.name === "demoOnlySetting");
  assert.deepEqual({ ...record, sequence: 0 }, { name: "demoOnlySetting", owner: Owner, key: "demoOnlySetting", carbon: false,
    category: "debugging", backend: null, user: false, applies: "always", enum: null, values: null, default: 2, sequence: 0 });
  assert.equal(Tr2Renderer.getSettings().GetValue("demoOnlySetting"), 2, "the registry picks up a later registration");

  const bad = bag => () => decorate(meta.setting(bag), class {}, "x", 0);
  assert.throws(bad({ name: "a", category: SettingCategory.DEBUGGING, applies: "sometimes" }), TypeError);
  const averaging = settings.GetSettingInfo("webgl2LightAveraging").enum;
  decorate(meta.setting({ name: "demoEnumValues", category: SettingCategory.DEBUGGING, enum: averaging, values: [ averaging.OFF ] }), class {}, "x", 0);
  assert.deepEqual(settings.GetSettingInfo("demoEnumValues").values, [ averaging.OFF ], "only these members of the enum");
  assert.throws(bad({ name: "a", category: SettingCategory.DEBUGGING, enum: averaging, values: [ 99 ] }), /members of its enum/);
  assert.throws(bad({ name: "a", category: "webgl2" }), TypeError, "a backend is not a category");
  assert.throws(bad({ name: "a" }), TypeError, "category is required");
  assert.throws(bad({ name: "a", category: SettingCategory.DEBUGGING, backend: "metal" }), TypeError);
  assert.throws(bad({ name: "a", category: SettingCategory.DEBUGGING, user: 1 }), TypeError);
  assert.throws(bad({ name: "a", category: SettingCategory.DEBUGGING, default: 1 }), TypeError, "the field holds the default");
  assert.throws(bad({ name: "a", category: SettingCategory.DEBUGGING, enum: { A: 0 } }), TypeError, "an unregistered enum");

  // What the decorator receives for an instance field.
  assert.throws(() => be.setting({ name: "debugLODShader", category: SettingCategory.DEBUGGING })(undefined, { kind: "field", static: false, name: "debugLODShader" }), TypeError);
});

test("Tny lists each setting with our record", async () =>
{
  const { Tny } = await import("../../npm/dist/wrap/services/Tny.js");
  const host = { library: { blue: { settings }, GetSettingAvailability: () => ({ available: true, reason: null }) } };
  const entry = Tny.prototype.GetSettings.call(host).find(setting => setting.name === "webgpuMaxBufferSize");
  assert.deepEqual(entry, { name: "webgpuMaxBufferSize", type: "number", value: settings.GetValue("webgpuMaxBufferSize"),
    category: SettingCategory.DEVICE, backend: SettingBackend.WEBGPU, user: false, applies: SettingApplies.CREATE, values: null,
    available: true, reason: null });
});

test("registerSetting registers a value without a decorator, with the same bag", () =>
{
  const owner = { registrarOnlySetting: true };
  registerSetting(owner, "registrarOnlySetting", {
    name: "registrarOnlySetting",
    category: SettingCategory.DEBUGGING,
    applies: SettingApplies.LOAD
  }, false);
  assert.equal(settings.GetValue("registrarOnlySetting"), true);
  assert.equal(settings.GetSettingInfo("registrarOnlySetting").carbon, false);
  assert.equal(settings.GetSettingInfo("eveReflectionSetting").carbon, true, "taken from Carbon's name list");
  assert.throws(() => registerSetting(owner, "registrarOnlySetting", {
    name: "registrarOnlySetting"
  }, false), TypeError);
});

test("Carbon's TriSettingsRegistrar (the reference) registers a name and value with the renderer's settings (TriSettingsRegistrar.h:19-23)", () =>
{
  const renderer = new TriSettings();
  const owner = { bingo: 10 };
  new TriSettingsRegistrar(renderer, "Bingo", owner, "bingo");
  assert.equal(renderer.GetValue("Bingo"), 10);
  renderer.SetValue("Bingo", 11);
  assert.equal(owner.bingo, 11, "the setting writes the value it names");
});

test("a setting keeps the type it was registered with", () =>
{
  assert.throws(() => settings.SetValue("eveSpaceSceneDynamicLighting", 1), TypeError);
  assert.equal(EveSpaceScene.eveSpaceSceneDynamicLighting, false);
});


test("WebGPU settings write through and apply only to the next resolved device", () =>
{
  const names = [ "webgpuMaxBufferSize", "webgpuTextureCompressionBC", "webgpuTextureCompressionBCSliced3D", "webgpuTextureCompressionUnaligned", "webgpuFloat32Filterable", "webgpuTextureFormatsTier2" ];
  const original = names.map(name => settings.GetValue(name));
  const platform = new Tr2PlatformInfo({ backend: "webgpu", adapter: { limits: { maxBufferSize: 2147483648 }, features: [ "texture-compression-bc", "texture-compression-bc-sliced-3d" ] } });
  const first = platform.ResolveDeviceRequirements();
  try
  {
    settings.SetValue("webgpuMaxBufferSize", 268435456);
    settings.SetValue("webgpuTextureCompressionBC", false);
    const dependent = platform.ResolveDeviceRequirements();
    assert.deepEqual(dependent.descriptor, {});
    assert.deepEqual(dependent.unsupportedPreferences.dependencies, [ { feature: "texture-compression-bc-sliced-3d", requires: "webgpuTextureCompressionBC" } ]);
    settings.SetValue("webgpuTextureCompressionBCSliced3D", false);
    assert.deepEqual(platform.ResolveDeviceRequirements().descriptor, {});
    assert.equal(first.descriptor.requiredLimits.maxBufferSize, 536870912);
    assert.equal(first.requestedSettings.webgpuTextureCompressionBC, true);
  }
  finally
  {
    names.forEach((name, index) => settings.SetValue(name, original[index]));
  }
});

test("float32 filtering is a supported optional CREATE preference, never an active-device mutation", () =>
{
  const name = "webgpuFloat32Filterable";
  const original = settings.GetValue(name);
  assert.equal(original, true);
  const platform = new Tr2PlatformInfo({ backend: "webgpu", adapter: { limits: {}, features: [ "float32-filterable" ] } });
  const first = platform.ResolveDeviceRequirements();
  try
  {
    assert.deepEqual(first.descriptor.requiredFeatures, [ "float32-filterable" ]);
    assert.equal(first.unsupportedPreferences.features.includes("float32-filterable"), false);
    settings.SetValue(name, false);
    const next = platform.ResolveDeviceRequirements();
    assert.equal(next.requestedSettings[name], false);
    assert.equal(next.descriptor.requiredFeatures, undefined);
    assert.equal(next.unsupportedPreferences.features.includes("float32-filterable"), false);
    assert.equal(first.requestedSettings[name], true);
    assert.deepEqual(first.descriptor.requiredFeatures, [ "float32-filterable" ]);
  }
  finally { settings.SetValue(name, original); }
});
