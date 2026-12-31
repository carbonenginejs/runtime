import assert from "node:assert/strict";
import test, { beforeEach, afterEach } from "node:test";
import { cjs } from "../../../npm/dist/core/index.js";
import { blue, BlueResMan, BluePaths, CjsBlueResFileSystemCallback, CjsBlueResOutputMemory, CjsBlueResOutputs, CjsLoadingObject, IBlueDynamicResourceConstructor } from "../../../npm/dist/blue/index.js";
import { ImageIO } from "@carbonenginejs/resources/imageio";
import { GeometryIO } from "@carbonenginejs/resources/geometryio";
import { AudioIO } from "@carbonenginejs/resources/audioio";
import { FontIO } from "@carbonenginejs/resources/fontio";
import { CjsGr2Format } from "@carbonenginejs/resources/formats/gr2";
import { CjsCmfFormat } from "@carbonenginejs/resources/formats/cmf";
import { CjsWemFormat } from "@carbonenginejs/resources/formats/wem";
import { CjsOpenTypeFormat } from "@carbonenginejs/resources/formats/opentype";
import * as CcpLog from "../../../npm/dist/global/logging/ccpLog.js";
import { registerSetting } from "../../../npm/dist/blue/exposure/meta.js";
import { SettingApplies, SettingCategory } from "../../../npm/dist/blue/exposure/index.js";
import { Tr2GrannyStateRes } from "../../../npm/dist/trinity/resources/geometry/granny/Tr2GrannyStateRes.js";
import { TriGeometryRes } from "../../../npm/dist/trinity/resources/geometry/TriGeometryRes.js";
import { TriGrannyRes } from "../../../npm/dist/trinity/resources/geometry/granny/TriGrannyRes.js";
import { TriTextureRes } from "../../../npm/dist/trinity/resources/texture/TriTextureRes.js";
import { Tr2EffectRes } from "../../../npm/dist/trinity/shader/Tr2EffectRes.js";
import { GetEffectPathDefaults, SetEffectPathDefaults } from "../../../npm/dist/trinity/shader/effectPath.js";
import "../../support/frameLoop.js";
import { freshOS } from "../../support/freshOS.js";

// The library keeps no copy of its configuration: each start applies what it is given to
// the owners, and these tests read the owners. Restarting the one library is test setup; a host starts it once.

let previousServices;
beforeEach(() =>
{
    previousServices = Object.fromEntries([ "resMan", "paths", "os" ]
        .map(name => [ name, blue[name] ]));
});
afterEach(async () =>
{
    await cjs.Shutdown();
    Object.assign(blue, previousServices);
});

/** Selects isolated references in test setup, then uses the actual Library startup: `library` and the settings. */
async function initialize(owners, library = {}, settings = {})
{
    for (const name of [ "resMan", "paths", "os" ]) blue[name] = owners[name];
    return cjs.Initialize({ library, ...settings });
}

/** Isolated real Blue owners; no host loop, fetch or device is started. */
function services()
{
  return { resMan: new BlueResMan(), paths: new BluePaths(), os: freshOS() };
}

test("configuration is validated before anything starts", async t =>
{
  const before = ImageIO._imageHandlers.slice();
  const held = new Set(Object.keys(blue.settings.GetValues()));
  await assert.rejects(cjs.Initialize({ library: { configuration: {} }, notWritten: 1 }), /Unsupported configuration section: configuration/);
  await assert.rejects(cjs.AcquireBackend({ library: { configuration: {} }, notWritten: 1 }), /Unsupported configuration section: configuration/);
  assert.equal(Object.hasOwn(blue.settings.GetValues(), "notWritten"), held.has("notWritten"), "a rejected library writes no setting");
  const register = t.mock.method(blue.resMan, "Register", () => assert.fail("a rejected configuration registers nothing"));
  await assert.rejects(cjs.Initialize({ library: { imageHandlers: null } }), /reset/);
  await assert.rejects(cjs.Initialize({ library: { unexpected: {} } }), /Unsupported/);
  await assert.rejects(cjs.Initialize({ library: { settings: {} } }), /Unsupported configuration section: settings/);
  await assert.rejects(cjs.Initialize({ library: { effects: { source: "dx 11" } } }), /effects\.source/u);
  await assert.rejects(cjs.Initialize({ library: { effects: { translator: {} } } }), /effects\.translator/u);
  await assert.rejects(cjs.Initialize({ library: { effects: { unknown: 1 } } }), /effects\.unknown/u);
  await assert.rejects(cjs.Initialize({ library: { resMan: { maxConcurrentLoads: 3 } } }), /resMan\.maxConcurrentLoads/u);
  await assert.rejects(cjs.Initialize({ library: { callbackMan: { threadCount: 3 } } }), /callbackMan\.threadCount/u);
  await assert.rejects(cjs.Initialize({ library: { formats: {} } }), /Unsupported configuration section: formats/u);
  await assert.rejects(cjs.Initialize({ library: { extensions: { gr2: { Register() {} } } } }), /extensions\.gr2/u);
  assert.equal(register.mock.callCount(), 0);
  assert.deepEqual(ImageIO._imageHandlers, before);
  assert.equal(cjs.backend.al, null, "nothing was acquired");
});

test("Initialize configures the chosen owners and preserves loader and geometry routes", async t =>
{
  const owners = services(), original = blue.resMan;
  const content = new CjsBlueResFileSystemCallback(() => new Uint8Array());
  const oldRegister = t.mock.method(original, "Register", () => assert.fail("wrong resource manager"));
  await initialize(owners, { paths: { content }, backends: { webgpu: { device: { requiredFeatures: [] } } } });
  assert.equal(oldRegister.mock.callCount(), 0);
  assert.equal(owners.resMan.GetExtensionRoute("dds").Handler, TriTextureRes, "the texture reads its own bytes");
  assert.equal(owners.resMan.GetExtensionRoute("gr2").Handler, TriGeometryRes, "geometry reads the granny file itself");
  assert.equal(owners.resMan.GetExtensionRoute("gr2raw").Handler, TriGrannyRes);
  // The object-file extensions read through resMan's own GetReaderForStream (BlueResMan.cpp:777), not configuration's.
  const reader = CjsLoadingObject.getObjectLoader("black");
  assert.equal(CjsLoadingObject.getObjectLoader("red"), reader);
  assert.equal(CjsLoadingObject.getObjectLoader("yaml"), reader);
  assert.throws(() => reader(new Uint8Array(), { path: "a.red", resMan: owners.resMan }), /Error reading a\.red: /);
  assert.equal(owners.paths.IsFileSystemRegistered(content), true);
  assert.equal(owners.os.IsRegisteredForTicks(owners.resMan), true);
  assert.equal(owners.os.GetInfo().pumpTicksTotal, 0, "registration does not pump resource work");
});

test("settings write at startup and afterwards through the registry, which holds late names", async () =>
{
  const owner = { value: 1 };
  registerSetting(owner, "value", {
    name: "configurationTest",
    category: SettingCategory.DEBUGGING,
    applies: SettingApplies.CREATE
  }, false);
  const registry = blue.settings;
  await initialize(services(), {}, { configurationTest: 2 });
  assert.equal(owner.value, 2);
  assert.equal(registry.GetSettingInfo("configurationTest").applies, SettingApplies.CREATE);
  cjs.blue.settings.SetValue("configurationTest", 3);
  cjs.blue.settings.SetValue("missingConfigurationTest", 1);
  assert.equal(owner.value, 3);
  const late = { value: 0 };
  registerSetting(late, "value", { name: "missingConfigurationTest", category: SettingCategory.DEBUGGING }, false);
  assert.equal(late.value, 1);
  assert.equal(registry.GetDefault("missingConfigurationTest"), 0);
});

test("settings take a category key or a name, and GetValues gives the same shape back", async () =>
{
  const owner = { detail: 1, level: 1 };
  registerSetting(owner, "detail", { name: "configurationCategoryTest", category: SettingCategory.SCENE_DETAIL }, false);
  registerSetting(owner, "level", { name: "configurationNameTest", category: SettingCategory.SCENE_DETAIL }, false);
  await initialize(services(), {}, { sceneDetail: { configurationCategoryTest: 2 }, configurationNameTest: 3, configurationHeldTest: 4 });
  assert.equal(owner.detail, 2);
  assert.equal(owner.level, 3);
  const values = blue.settings.GetValues();
  assert.equal(values.sceneDetail.configurationCategoryTest, 2);
  assert.equal(values.sceneDetail.configurationNameTest, 3);
  assert.equal(values.configurationHeldTest, 4, "a value held for a setting not yet registered goes back under its name");
  owner.detail = 0;
  blue.settings.SetValues(values);
  assert.equal(owner.detail, 2, "a saved configuration goes straight back in");
  assert.throws(() => blue.settings.SetValues({ sceneDetail: 5 }), /must hold/);
});

test("resMan's settings apply through their setters when written, and its main-queue slice is the scheduler's", () =>
{
  const resMan = previousServices.resMan;
  const before = blue.settings.GetValues().resources;
  try
  {
    blue.settings.SetValues({ resources: { resManMaxConcurrentLoads: 3, resManCacheSize: 1024, resManLoadObjectCacheSize: 2048, resManUseWorkerLoading: false, resManMainThreadTimeSlice: 10 } });
    assert.equal(resMan.maxConcurrentLoads, 3);
    assert.equal(resMan.motherLode.GetCacheSize(), 1024, "a setter applies the change when it is written");
    assert.equal(resMan.loadObjectCache.GetCacheSize(), 2048);
    assert.equal(resMan.IsWorkerLoading(), false);
    resMan.SetLoadingThreadCount(5);
    assert.equal(resMan.maxConcurrentLoads, 5, "a direct call is the member");

    blue.os.scheduler.Tick();
    assert.equal(resMan.mainThreadTimeSlice, 0.01, "the scheduler writes the slice at the frame start");
    resMan.mainThreadTimeSlice = 0.02;
    assert.equal(blue.settings.GetValues().resources.resManMainThreadTimeSlice, 20, "a write to the member writes the setting");
    blue.os.scheduler.Tick();
    assert.equal(resMan.mainThreadTimeSlice, 0.02, "so the next frame keeps it");
  }
  finally
  {
    blue.settings.SetValues({ resources: before });
    blue.os.scheduler.Tick();
  }
});

test("a failed Granny capability check leaves providers, loaders, builders and routes untouched", async t =>
{
  const owners = services(), failure = new Error("cannot probe reader");
  class BrokenReader
  {
    static checkExtension(extension)
    {
      assert.equal(extension, "gr2");
      throw failure;
    }
  }
  const register = t.mock.method(owners.resMan, "Register");
  const route = t.mock.method(owners.resMan, "RegisterExtension");
  await assert.rejects(initialize(owners, {
    resMan: { source: { Read: () => null } },
    objectLoaders: { earlyloader: () => null },
    objectBuilders: { earlybuilder: () => null },
    geometryHandlers: { gr2: BrokenReader }
  }), error => error === failure);
  assert.equal(register.mock.callCount(), 0);
  assert.equal(route.mock.callCount(), 0);
  assert.equal(CjsLoadingObject.getObjectLoader("earlyloader"), null);
  assert.equal(CjsLoadingObject.getObjectLoader("earlybuilder"), null);
});

test("a startup registration failure propagates without rolling back what was registered", async t =>
{
  const owners = services(), first = bytes => bytes, second = bytes => bytes;
  const original = CjsLoadingObject.registerObjectLoader, failure = new Error("after owner mutation");
  t.mock.method(CjsLoadingObject, "registerObjectLoader", function(key, value)
  {
    original.call(this, key, value);
    if (key === "fails") throw failure;
  });
  await assert.rejects(initialize(owners, { objectLoaders: { succeeds: first, fails: second } }), error => error === failure);
  assert.equal(CjsLoadingObject.getObjectLoader("succeeds"), first);
  assert.equal(CjsLoadingObject.getObjectLoader("fails"), second, "no rollback claim after a mutating failure");
  assert.equal(owners.os.IsRegisteredForTicks(owners.resMan), false, "Blue did not start");
});

test("a failed start can start again on the same resource manager once shut down", async t =>
{
  const owners = services();
  const register = owners.resMan.RegisterExtension;
  let fail = true;
  t.mock.method(owners.resMan, "RegisterExtension", function(key, ...rest)
  {
    if (key === "gsfraw" && fail) throw new Error("initial policy failure");
    return register.call(this, key, ...rest);
  });
  await assert.rejects(initialize(owners), /initial policy failure/);
  assert.equal(owners.resMan.GetExtensionRoute("dds").Handler, TriTextureRes, "earlier registrations stay");
  await cjs.Shutdown();
  fail = false;
  await initialize(owners);
  assert.equal(owners.resMan.GetExtensionRoute("gsfraw").Handler, Tr2GrannyStateRes);
});

test("a started library shut down starts again, with its render context and frame tickers", async () =>
{
  // Graphene stops and starts its renderer this way.
  const owners = services();
  await initialize(owners);
  const tickers = owners.os._tickers.length;
  owners.os.PumpOS();
  await cjs.Shutdown();
  assert.equal(cjs.backend.al, null, "shutdown releases the render context");
  await initialize(owners);
  assert.notEqual(cjs.backend.al, null);
  assert.equal(owners.os._tickers.length, tickers, "the same tickers again, none doubled");
  owners.os.PumpOS();
});

test("file systems and outputs skip empty entries and append an instance only once", () =>
{
  const paths = new BluePaths(), outputs = new CjsBlueResOutputs();
  const content = new CjsBlueResFileSystemCallback(() => new Uint8Array());
  const memory = new CjsBlueResOutputMemory();
  paths.RegisterFileSystems({ content, disabled: null, alias: content });
  outputs.RegisterOutputs({ memory, disabled: null, alias: memory });
  paths.RegisterFileSystems({ content });
  outputs.RegisterOutputs({ memory });
  paths.UnregisterFileSystem(content);
  outputs.UnregisterOutput(memory);
  assert.equal(paths.IsFileSystemRegistered(content), false);
  assert.equal(outputs.IsOutputRegistered(memory), false);
  assert.equal(outputs.IsOutputRegistered(null), false);
});

test("dynamic constructors see configured providers and routes before callbacks and effects", async t =>
{
  const owners = services(), source = { Read: () => null }, order = [];
  class Dynamic extends IBlueDynamicResourceConstructor
  {
    constructor(manager)
    {
      super();
      assert.equal(manager, owners.resMan);
      assert.equal(manager.source, source);
      assert.equal(manager.GetExtensionRoute("dds").Handler, TriTextureRes);
      order.push("constructor");
    }
  }
  const register = blue.callbackMan.RegisterCallbackModule;
  t.mock.method(blue.callbackMan, "RegisterCallbackModule", function(name, url)
  {
    if (name === "example") order.push("callback");
    else register.call(this, name, url);
    return this;
  });
  t.mock.method(blue.callbackMan, "SetWorkerModule", () => order.push("worker"));
  const commit = cjs._CommitEffects;
  t.mock.method(cjs, "_CommitEffects", function(effects)
  {
    order.push("effects");
    commit.call(this, effects);
  });
  await initialize(owners, {
    callbackMan: { workerModule: "worker.js" },
    callbackModules: { example: "callback.js" },
    resourceConstructors: { custom: Dynamic },
    resMan: { source }
  });
  assert.deepEqual(order, [ "constructor", "callback", "worker", "effects" ]);
});

test("plain provider objects remain borrowed references", async () =>
{
  const source = { value: 1, Read() { return this.value; } };
  const dynamic = new (class extends IBlueDynamicResourceConstructor { value = 2; GetResource() { return this.value; } })();
  const owners = services();
  await initialize(owners, { resMan: { source }, resourceConstructors: { custom: dynamic } });
  assert.equal(owners.resMan.source, source);
  assert.equal(owners.resMan._dynamicConstructors.get("custom"), dynamic);
  source.value = 5;
  assert.equal(owners.resMan.source.Read(), 5);
});

test("each start installs the reader policy it is given, on existing or fresh resource owners", async () =>
{
  const owners = services();
  await initialize(owners);
  assert.equal(CjsLoadingObject.getObjectLoader("dds"), null, "a texture reads its own bytes");
  await cjs.Shutdown();

  const loader = () => null;
  await assert.rejects(initialize(owners, { objectLoaders: { dds: loader } }), /objectLoaders\.dds, which TriTextureRes reads itself/);
  await assert.rejects(initialize(owners, { objectBuilders: { dds: loader } }), /objectBuilders\.dds, which TriTextureRes reads itself/);
  await initialize(owners, { objectLoaders: { custom: loader } });
  assert.equal(CjsLoadingObject.getObjectLoader("custom"), loader, "initialization applies the reader registration");
  await cjs.Shutdown();

  const next = services();
  const bytes = new Uint8Array(132), header = new DataView(bytes.buffer);
  for (const [offset, value] of [[0,0x20534444],[4,124],[8,0x1007],[12,1],[16,1],[28,1],
    [76,32],[80,0x41],[88,32],[92,0xff0000],[96,0xff00],[100,0xff],[104,0xff000000],[108,0x1000]])
    header.setUint32(offset, value, true);
  bytes.set([1,2,3,255],128);
  await initialize(next, { resMan: { source: { Read: () => bytes } } });
  const resource = await next.resMan.FetchResource("res:/configured.dds");
  assert.equal(resource.GetBitmap().GetWidth(),1, "the texture read its own bytes");
});

test("effects commit the source tree, target and translator at startup", async t =>
{
  const translator = { buildEffect() {} };
  t.after(() => SetEffectPathDefaults(null));
  assert.equal(Tr2EffectRes.GetBackend(), null, "nothing is committed before startup");
  await initialize(services(), { effects: { source: "dx11", target: "webgpu", translator } });
  assert.deepEqual(Tr2EffectRes.GetBackend(), { source: "dx11", target: "webgpu", translator, translatorOptions: {}, permutations: "onDemand" });
  assert.deepEqual(GetEffectPathDefaults(), { platformName: "dx11", shaderModel: "high" });
});

test("Initialize registers the IO hubs' readers and gives imageio CcpLog's Trinity channel", async () =>
{
  const owners = services();
  await initialize(owners);
  assert.equal(GeometryIO.getGeometryHandler("gr2"), CjsGr2Format);
  assert.equal(GeometryIO.getGeometryHandler("gsf"), CjsGr2Format);
  assert.equal(GeometryIO.getGeometryHandler("cmf"), CjsCmfFormat);
  assert.equal(AudioIO.getAudioHandler("wem"), CjsWemFormat);
  assert.ok(FontIO._fontHandlers.includes(CjsOpenTypeFormat));
  for (const extension of [ "gr2", "gr2raw", "gsfraw" ]) assert.notEqual(owners.resMan.GetExtensionRoute(extension), null, extension);

  const records = [];
  const sink = (channel, type, userData, message) => records.push({ channel, type, message });
  CcpLog.RegisterLogEcho(sink);
  try
  {
    ImageIO.logger.warn("HostBitmap::Create invalid parameters: %d x %d, %d mips, format %d", 0, 4, 1, 28);
  }
  finally
  {
    CcpLog.UnregisterLogEcho(sink);
  }
  assert.equal(records.length, 1);
  assert.equal(records[0].type, CcpLog.LogType.LOGTYPE_WARN);
  assert.equal(records[0].channel.facility, "trinity");
  assert.equal(records[0].message, "HostBitmap::Create invalid parameters: 0 x 4, 1 mips, format 28");
});

test("without a gr2 reader the library registers no Granny route, as a build without WITH_GRANNY", async () =>
{
  const owners = services();
  await initialize(owners, { geometryHandlers: { gr2: null } });
  for (const extension of [ "gr2", "gr2raw", "gsfraw" ]) assert.equal(owners.resMan.GetExtensionRoute(extension), null, extension);
  assert.equal(owners.resMan.GetExtensionRoute("dds").Handler, TriTextureRes, "other routes stay");
  assert.equal(owners.resMan.GetResource("res:/model/a.gr2"), null, "a .gr2 has no resource");
});

test("a null entry in a handler section registers nothing, and with every reader left out the library starts", async () =>
{
  const owners = services();
  await initialize(owners, {
    imageHandlers: { bmp: null, png: null, vta: null },
    geometryHandlers: { gr2: null, cmf: null },
    audioHandlers: { wem: null },
    fontHandlers: { opentype: null }
  });
  assert.equal(owners.resMan.GetExtensionRoute("gr2"), null);
  assert.equal(owners.resMan.GetExtensionRoute("dds").Handler, TriTextureRes);
});
