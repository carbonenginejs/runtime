import assert from "node:assert/strict";
import test, { before, after, beforeEach, afterEach } from "node:test";
import { Backend, CjsLibrary, cjs, CjsWebGLProbe, Tr2PlatformInfo, Tr2VideoAdapter } from "../../../npm/dist/core/index.js";
import { CjsLibraryBackendWebgpu } from "../../../npm/dist/core/CjsLibraryBackendWebgpu.js";
import { CjsLibraryBackend } from "../../../npm/dist/core/CjsLibraryBackend.js";
import { CjsLibraryBackendWebgl } from "../../../npm/dist/core/CjsLibraryBackendWebgl.js";
import { CjsLibraryBackendStub } from "../../../npm/dist/core/CjsLibraryBackendStub.js";
import { CjsWebgpuDevice } from "../../../npm/dist/trinityal/webgpu/CjsWebgpuDevice.js";
import { blue, BlueResMan, BluePaths } from "../../../npm/dist/blue/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/stub/Tr2RenderContextALStub/Tr2RenderContextALStub.js";
import { Tny } from "../../../npm/dist/wrap/services/Tny.js";
import { UpscalingTechnique } from "../../../npm/dist/trinityal/consts/upscaling.js";
import { registerSetting, SettingCategory } from "../../../npm/dist/blue/exposure/meta.js";
import { GetEffectPathDefaults } from "../../../npm/dist/trinity/shader/effectPath.js";
import { Tr2EffectRes } from "../../../npm/dist/trinity/shader/Tr2EffectRes.js";
import "../../support/frameLoop.js";
import { freshOS } from "../../support/freshOS.js";

// Tny watches its canvas with the browser's ResizeObserver, which Node lacks; these canvases never resize.
class ResizeObserverStandIn
{
    observe() {}
    disconnect() {}
}
before(() => { globalThis.ResizeObserver = ResizeObserverStandIn; });
after(() => { delete globalThis.ResizeObserver; });

let previousServices;
beforeEach(() =>
{
    previousServices = Object.fromEntries([ "resMan", "paths", "os" ]
        .map(name => [ name, blue[name] ]));
});
afterEach(() => Object.assign(blue, previousServices));

/** Selects isolated references in test setup, then uses the actual Library startup with these library sections. */
async function initialize(library, owners, sections = {})
{
    for (const name of [ "resMan", "paths", "os" ]) blue[name] = owners[name];
    return library.Initialize({ library: sections });
}

function services()
{
    return { resMan: new BlueResMan(), paths: new BluePaths(), os: freshOS() };
}

function gpuHost(t, adapter)
{
    const previous = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    const calls = [];
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { gpu: {
        requestAdapter: async (...args) => { calls.push(args); return adapter; },
        getPreferredCanvasFormat: () => "bgra8unorm"
    } } });
    t.after(() => previous ? Object.defineProperty(globalThis, "navigator", previous) : delete globalThis.navigator);
    return calls;
}

async function selectedReport(adapter)
{
    const snapshot = await Tr2VideoAdapter.FromGPUAdapter(adapter);
    return { effective: Backend.WEBGPU, candidates: [{ name: Backend.WEBGPU,
        evidence: { adapter: { deviceIdentifier: snapshot.deviceIdentifier, description: snapshot.description,
            isFallbackAdapter: snapshot.isFallbackAdapter, features: snapshot.features, limits: snapshot.limits } },
        configuration: { deviceDescriptor: { requiredFeatures: ["texture-compression-bc"] } } }] };
}

test("Initialize automatically realizes the live stub without any graphics API and releases it", async t =>
{
    const gpu = gpuHost(t, null);
    t.mock.method(CjsWebGLProbe, "_createCanvas", () => assert.fail("GPU-free must not create a probe canvas"));
    const library = cjs;
    t.after(() => library.Shutdown());
    await initialize(library, services());
    assert.equal(library.backend.name, Backend.GPU_FREE);
    assert.equal(library.backend.al.constructor, Tr2RenderContextALStub);
    assert.equal(library.backend.al.GetDefaultBackBuffer().GetWidth(), 1);
    assert.equal(library.backend.GetDecision().committed, true);
    assert.equal(library.GetSettingAvailability("webgpuMaxBufferSize").available, false);
    assert.deepEqual(gpu, []);
    const destroy = t.mock.method(library.backend.al, "Destroy");
    await library.Shutdown();
    assert.equal(destroy.mock.callCount(), 1, "Shutdown releases the backend's AL");
    assert.equal(library.backend.al, null);
    assert.equal(library.backend.GetDecision().committed, false);
});

test("Initialize enables the device's upscaling technique on the backend's render context", async t =>
{
    gpuHost(t, null);
    const enable = t.mock.method(Tr2RenderContextALStub.prototype, "EnableUpscaling");
    const library = cjs;
    t.after(() => library.Shutdown());
    await initialize(library, services());
    assert.equal(enable.mock.callCount(), 1);
    assert.equal(enable.mock.calls[0].this, library.backend.al);
    assert.equal(enable.mock.calls[0].arguments[0], UpscalingTechnique.CJS_RENDER_SCALE);
});

test("Initialize awaits backend selection before publishing completion", async t =>
{
    let release;
    const paused = new Promise(resolve => { release = resolve; });
    let handled = 0;
    const library = cjs;
    const configuration = { backends: { decisionHandler: async () => {
        handled++;
        await paused;
        return { backend: Backend.GPU_FREE, configuration: { resMan: { autoPurgePolicy: { maxIdleMilliseconds: 8 } } } };
    } } };
    t.after(() => library.Shutdown());
    const owners = services();
    const register = t.mock.method(owners.resMan, "Register");
    const startAudio = t.mock.method(library.audio, "Initialize");
    const pending = initialize(library, owners, configuration);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(blue.resMan, owners.resMan);
    assert.equal(library.backend.al, null);
    assert.equal(startAudio.mock.callCount(), 0);
    release();
    assert.equal(await pending, library);
    assert.equal(handled, 1);
    assert.equal(blue.resMan, owners.resMan);
    assert.ok(register.mock.calls.some(call => (call.arguments[0].autoPurgePolicy ? call.arguments[0].autoPurgePolicy.maxIdleMilliseconds : undefined) === 8), "the handler's resMan options reach the owner");
    const report = library.backend.GetDecision(); report.committed = false;
    assert.equal(library.backend.GetDecision().committed, true);
});

test("handler failure leaves providers and backend unpublished", async t =>
{
    const error = new Error("decision failed");
    const library = cjs;
    t.after(() => library.Shutdown());
    const owner = blue.resMan;
    await assert.rejects(initialize(library, services(), { backends: { decisionHandler: async () => { throw error; } } }),
        actual => actual === error);
    assert.notEqual(blue.resMan, owner, "the test selected its own resource manager");
    assert.equal(library.backend.al, null);
});

test("unregistered handler setting is held by the owner after realization", async t =>
{
    const create = t.mock.method(CjsLibraryBackendStub, "create");
    const library = cjs;
    t.after(() => library.Shutdown());
    // A handler writes a setting through blue.settings; its configuration patch holds library sections only.
    await initialize(library, services(), { backends: { decisionHandler: () =>
    {
        blue.settings.SetValue("nonexistentBackendSetting", true);
        return { backend: Backend.GPU_FREE };
    } } });
    assert.equal(create.mock.callCount(), 1);
    const owner = { value: false };
    registerSetting(owner, "value", { name: "nonexistentBackendSetting", category: SettingCategory.DEBUGGING }, false);
    assert.equal(owner.value, true);
    assert.equal(blue.settings.GetDefault("nonexistentBackendSetting"), false);
});

test("post-acquisition failure retains selected owners and backend until explicit Shutdown", async t =>
{
    const owners = services();
    const error = new Error("resource registration refused");
    t.mock.method(owners.resMan, "Register", () => { throw error; });
    const create = t.mock.method(CjsLibraryBackendStub, "create");
    const library = cjs;
    t.after(() => library.Shutdown());
    await assert.rejects(initialize(library, owners, { backends: { decisionHandler: () => ({ backend: Backend.GPU_FREE,
        configuration: { resMan: { autoPurgePolicy: { maxIdleMilliseconds: 8 } } } }) } }), actual => actual === error);
    assert.equal(create.mock.callCount(), 1);
    assert.notEqual(library.backend.al, null, "the realized backend stays until Shutdown");
    assert.equal(blue.resMan, owners.resMan);
    assert.equal(library.backend.GetDecision().committed, true);
    await library.Shutdown();
    assert.equal(library.backend.al, null);
    assert.equal(library.backend.GetDecision().committed, false);
});

test("AcquireBackend and Initialize share one decision and one realization", async t =>
{
    let handled = 0;
    const library = cjs;
    const configuration = { backends: { request: Backend.GPU_FREE,
        decisionHandler: () => { handled++; return { backend: Backend.GPU_FREE }; } } };
    t.after(() => library.Shutdown());
    const create = t.mock.method(CjsLibraryBackendStub, "create");
    const acquired = await library.AcquireBackend({ library: configuration });
    await initialize(library, services(), configuration);
    assert.equal(library.backend, acquired);
    assert.equal(handled, 1);
    assert.equal(create.mock.callCount(), 1);
});

test("fresh adapter matching precedes device request and realizes only the selected API", async t =>
{
    const descriptors = [];
    const device = { features: new Set(), createShaderModule() {}, lost: new Promise(() => {}), destroy() {} };
    const adapter = { info: { vendor: "test", device: "one" }, features: new Set(["texture-compression-bc"]),
        limits: { maxTextureDimension2D: 8192 }, requestDevice: async descriptor => { descriptors.push(descriptor); return device; } };
    const requests = gpuHost(t, adapter);
    const report = await selectedReport(adapter);
    const canvas = { getContext: () => null };
    const backend = new CjsLibraryBackend();
    await assert.rejects(CjsLibraryBackendWebgpu.create(backend, { canvas, entry: report.candidates[0] }), /no WebGPU context/);
    backend.Shutdown();
    assert.equal(requests.length, 1);
    assert.deepEqual(descriptors, [{ requiredFeatures: ["texture-compression-bc"] }]);
    adapter.info.device = "two";
    await assert.rejects(CjsLibraryBackendWebgpu.create(backend, { canvas, entry: report.candidates[0] }), /does not match/);
    assert.equal(descriptors.length, 1);
});

test("WebGPU canvas setup failure leaves the newly acquired device for Shutdown to destroy, without trying WebGL", async t =>
{
    let destroyed = 0;
    const device = { features: new Set(), createShaderModule() {}, lost: new Promise(() => {}), destroy() { destroyed++; } };
    const adapter = { info: {}, features: new Set(), limits: {}, requestDevice: async () => device };
    gpuHost(t, adapter);
    const report = await selectedReport(adapter);
    const contexts = [];
    const backend = new CjsLibraryBackend();
    await assert.rejects(CjsLibraryBackendWebgpu.create(backend, { canvas: { getContext(name) { contexts.push(name); return null; } },
        entry: report.candidates[0] }), /no WebGPU context/);
    backend.Shutdown();
    assert.equal(destroyed, 1);
    assert.deepEqual(contexts, ["webgpu"]);
});

test("the WebGPU boundary keeps the GPU provider and the device descriptor, so a lost device can be made again", async t =>
{
    const descriptors = [];
    const device = () => ({ features: new Set(), createShaderModule() {}, lost: new Promise(() => {}), destroy() {} });
    const adapter = { info: {}, features: new Set(["texture-compression-bc"]), limits: {},
        requestDevice: async descriptor => { descriptors.push(descriptor); return device(); } };
    const requests = gpuHost(t, adapter);
    const report = await selectedReport(adapter);
    let webgpu = null;
    t.mock.method(CjsWebgpuDevice.prototype, "_WatchDevice", function () { webgpu ??= this; });
    const backend = new CjsLibraryBackend();
    await assert.rejects(CjsLibraryBackendWebgpu.create(backend, { canvas: { getContext: () => null }, entry: report.candidates[0] }),
        /no WebGPU context/);

    await webgpu.Recreate();
    backend.Shutdown();

    assert.equal(requests.length, 2, "a fresh adapter from the same provider");
    assert.deepEqual(descriptors, [ { requiredFeatures: ["texture-compression-bc"] }, { requiredFeatures: ["texture-compression-bc"] } ]);
});

test("WebGL realization uses probe attributes and leaves a context that lost an extension for Shutdown to release", () =>
{
    let released = 0;
    const attributes = { alpha: true, antialias: false, depth: false, stencil: false };
    const gl = { getExtension(name) { return name === "WEBGL_lose_context" ? { loseContext() { released++; } } : null; } };
    const canvas = { getContext(name, options) { assert.equal(name, "webgl2"); assert.deepEqual(options, attributes); return gl; } };
    const entry = { name: Backend.WEBGL2,
        evidence: { contextAttributes: attributes, enabledExtensions: ["EXT_color_buffer_float"], limits: {} }, configuration: {} };
    const backend = new CjsLibraryBackend();
    assert.throws(() => CjsLibraryBackendWebgl.create(backend, { canvas, entry }), /lost probed extension/);
    backend.Shutdown();
    assert.equal(released, 1);
});

test("Tny delegates canvas startup to Initialize and never acquires independently", async t =>
{
    const stopped = new Error("stop at library startup boundary");
    const canvas = {};
    t.mock.method(CjsLibrary.prototype, "AcquireBackend", () => assert.fail("Tny must not select twice"));
    t.mock.method(CjsLibrary.prototype, "Initialize", async function(options) {
        assert.equal(options.library.canvas, canvas);
        assert.equal(options.library.alphaMode, "premultiplied");
        throw stopped;
    });
    const host = new Tny();
    await assert.rejects(host.Initialize({ canvas, alphaMode: "premultiplied" }), error => error === stopped);
    assert.equal(host.library, null);
    assert.equal(Tny.instance, null);
});

test("Initialize joins an in-flight acquisition rather than selecting twice", async t =>
{
    let release, handled = 0;
    const wait = new Promise(resolve => { release = resolve; });
    const library = cjs;
    const configuration = { backends: { decisionHandler: async () => {
        handled++; await wait; return { backend: Backend.GPU_FREE };
    } } };
    t.after(() => library.Shutdown());
    const acquiring = library.AcquireBackend({ library: configuration });
    const initializing = initialize(library, services(), configuration);
    await new Promise(resolve => setImmediate(resolve));
    const joined = library.AcquireBackend();
    release();
    assert.equal(await joined, library.backend);
    const backend = await acquiring;
    await initializing;
    assert.equal(handled, 1);
    assert.equal(library.backend, backend);
});

test("registered settings negotiate before publication and effects reach their selected owner", async t =>
{
    const { CjsWebgpuFormat } = await import("@carbonenginejs/resources/formats/webgpu");
    const original = Tr2PlatformInfo.webgpuTextureCompressionBC;
    t.after(() => { Tr2PlatformInfo.webgpuTextureCompressionBC = original; });
    const descriptors = [];
    const device = { features: new Set(), limits: { maxTextureDimension2D: 8192 }, lost: new Promise(() => {}) };
    const adapter = { info: { vendor: "test" }, features: new Set(["texture-compression-bc"]),
        limits: { maxTextureDimension2D: 8192 }, requestDevice: async descriptor => {
            assert.equal(Tr2PlatformInfo.webgpuTextureCompressionBC, original);
            descriptors.push(descriptor); return device;
        } };
    const requests = gpuHost(t, adapter);
    const snapshot = await Tr2VideoAdapter.FromGPUAdapter(adapter);
    snapshot.enabledFeatures = ["texture-compression-bc"];
    const probe = t.mock.method(Tr2PlatformInfo, "Detect", async () => new Tr2PlatformInfo({ backend: Backend.WEBGPU, adapter: snapshot }));
    let destroyed = 0;
    const create = t.mock.method(CjsLibraryBackendWebgpu, "create", backend =>
    {
        // The stub AL stands in for WebGPU's: Trinity starts on it.
        backend.name = Backend.WEBGPU;
        backend.al = new Tr2RenderContextALStub();
        backend.al.CreateDevice({ mode: { width: 1, height: 1 } });
        t.mock.method(backend.al, "Destroy", () => { destroyed++; });
        return { enabledFeatures: [], limits: { maxTextureDimension2D: 8192 } };
    });
    const library = cjs;
    t.after(() => library.Shutdown());
    t.after(() => blue.settings.SetValue("shaderModel", "high"));
    await initialize(library, services(), { canvas: {}, backends: { given: [Backend.WEBGPU], decisionHandler: () =>
    {
        blue.settings.SetValue("webgpuTextureCompressionBC", false);
        blue.settings.SetValue("shaderModel", "medium");
        return { backend: Backend.WEBGPU, configuration: { effects: { permutations: "all" } } };
    } } });
    assert.equal(probe.mock.callCount(), 1);
    assert.equal(create.mock.callCount(), 1);
    assert.equal(create.mock.calls[0].arguments[1].entry.configuration.deviceDescriptor.requiredFeatures, undefined);
    assert.equal(requests.length, 0, "the probe here is mocked; realization is the backend class's");
    assert.equal(descriptors.length, 0);
    assert.equal(blue.settings.GetValue("webgpuTextureCompressionBC"), false);
    assert.deepEqual(GetEffectPathDefaults(), { platformName: "dx11", shaderModel: "medium" });
    assert.equal(Tr2EffectRes.GetBackend().permutations, "all");
    assert.equal(Tr2EffectRes.GetBackend().target, "webgpu");
    assert.equal(Tr2EffectRes.GetBackend().translator, CjsWebgpuFormat);
    assert.deepEqual(library.backend.GetDecision().realized, { backend: Backend.WEBGPU,
        enabledFeatures: [], limits: { maxTextureDimension2D: 8192 } });
    await library.Shutdown();
    assert.equal(destroyed, 1);
    assert.equal(library.backend.GetDecision().committed, false);
});

test("Tny attaches the selected stub, and the renderer takes the shaderModel setting", async t =>
{
    const { TnyInputMan } = await import("../../../npm/dist/wrap/input/TnyInputMan.js");
    const { EveSpaceScene } = await import("../../../npm/dist/trinity/eve/scene/EveSpaceScene.js");
    const { Tr2Renderer } = await import("../../../npm/dist/trinity/core/Tr2Renderer.js");
    const { TR2SHADERMODEL } = await import("../../../npm/dist/global/consts/graphics/trinityEnums.js");
    // This verifies orchestration; no input events, content loads or host frame loop.
    t.mock.method(TnyInputMan.prototype, "Attach", function() { return this; });
    t.mock.method(EveSpaceScene.prototype, "Initialize", () => {});
    t.mock.method(Tny.prototype, "_Start", () => {});
    const shader = t.mock.method(Tr2Renderer, "SetShaderModel");
    const host = new Tny();
    t.after(() => host._Stop());
    t.after(() => blue.settings.SetValue("shaderModel", "high"));
    await host.Initialize({ canvas: { width: 1, height: 1 }, services: services(),
        configuration: { backends: { request: Backend.GPU_FREE } }, settings: { graphics: { shaderModel: "medium" } } });
    assert.equal(Tny.instance, host);
    assert.equal(host.backend.name, Backend.GPU_FREE);
    assert.equal(host.backend.GetDecision().committed, true);
    assert.equal(shader.mock.calls.at(-1).arguments[0], TR2SHADERMODEL.TR2SM_3_0_HI);
    assert.deepEqual(GetEffectPathDefaults(), { platformName: "dx11", shaderModel: "medium" });
    await host.Close();
    assert.equal(Tny.instance, null);
});

test("Tny tells the device a new canvas size before applying it, so a device made again after a loss keeps it", async t =>
{
    const { TnyInputMan } = await import("../../../npm/dist/wrap/input/TnyInputMan.js");
    const { EveSpaceScene } = await import("../../../npm/dist/trinity/eve/scene/EveSpaceScene.js");
    t.mock.method(TnyInputMan.prototype, "Attach", function() { return this; });
    t.mock.method(EveSpaceScene.prototype, "Initialize", () => {});
    t.mock.method(Tny.prototype, "_Start", () => {});
    const host = new Tny();
    t.after(() => host._Stop());
    const canvas = { width: 1, height: 1, clientWidth: 3, clientHeight: 2 };
    await host.Initialize({ canvas, services: services(), configuration: { backends: { request: Backend.GPU_FREE } }, pixelRatio: 1 });

    host._FitCanvas();

    const device = host._engine.trinity.device;
    assert.deepEqual(device.GetPresentParameters().mode, { width: 3, height: 2 });
    assert.equal(device.GetPresentParameters().outputWindow, canvas);
    assert.deepEqual([ device.width, device.height ], [ 3, 2 ]);
    await host.Close();
});
