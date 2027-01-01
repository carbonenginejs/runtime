import assert from "node:assert/strict";
import test from "node:test";
import { Backend, cjs, CjsWebGLProbe, SelectBackend, Tr2PlatformInfo } from "../../../npm/dist/core/index.js";
import { SettingBackend } from "../../../npm/dist/blue/exposure/index.js";

function evidence()
{
    return { capabilities: {}, limits: { maxTextureDimension2D: 8192, MAX_VERTEX_TEXTURE_IMAGE_UNITS: 32, MAX_TEXTURE_IMAGE_UNITS: 32 },
        enabledFeatures: ["texture-compression-bc"], enabledExtensions: [],
        formatClaims: { rgba8unorm: { sample: true, texture3D: true } },
        formatProofs: { rgba8unorm: { sample: { status: "proven" }, texture3D: { status: "unproven" } } } };
}

function fixture({ preference, backend, ...backends } = {})
{
    const calls = [];
    return { calls, options: { canvas: {}, configuration: { backends }, preference, backend, probe: async name => { calls.push(name); return evidence(); } } };
}

test("one backend enum serves settings and platform reports; effect path stays webgl", () =>
{
    assert.equal(Backend, SettingBackend);
    assert.equal(Backend, Tr2PlatformInfo.Backend);
    assert.equal(Backend.GPU_FREE, "stub");
    assert.equal(new Tr2PlatformInfo({ backend: Backend.WEBGL2 }).GetPlatformName(), "webgl");
    assert.equal(new Tr2PlatformInfo().backend, Backend.GPU_FREE);
});

test("default selection proves only the first eligible given backend", async () =>
{
    const { calls, options } = fixture();
    const result = await SelectBackend(options);
    assert.deepEqual(calls, [Backend.WEBGPU]);
    assert.equal(result.report.effective, Backend.WEBGPU);
    assert.equal(result.report.committed, false);
    assert.equal(result.report.candidates[1].rejected, "not-reached");
    assert.equal(result.report.candidates[0].evidence.formatProofs.rgba8unorm.texture3D.status, "unproven");
});

test("preference is tried in its order; fallback stays inside it and retains the failure", async () =>
{
    const { calls, options } = fixture({ preference: [Backend.WEBGL2, Backend.WEBGPU] });
    options.probe = async name => { calls.push(name); if (name === Backend.WEBGL2) throw new Error("context unavailable"); return evidence(); };
    const { report } = await SelectBackend(options);
    assert.deepEqual(calls, [Backend.WEBGL2, Backend.WEBGPU]);
    assert.equal(report.effective, Backend.WEBGPU);
    assert.equal(report.candidates[0].error, "context unavailable");
    const only = fixture({ preference: [Backend.WEBGL2] });
    await SelectBackend(only.options);
    assert.deepEqual(only.calls, [Backend.WEBGL2]);
});

test("backend names the one backend, with no fallback", async () =>
{
    const { calls, options } = fixture({ backend: Backend.WEBGL2 });
    options.probe = async name => { calls.push(name); throw new Error(`${name} failed`); };
    await assert.rejects(SelectBackend(options), /no backend/);
    assert.deepEqual(calls, [Backend.WEBGL2]);
    await assert.rejects(SelectBackend(fixture({ backend: Backend.WEBGL2, preference: [Backend.WEBGL2] }).options), /not both/);
});

test("exhausted graphics and an empty preference never fall back to GPU_FREE", async () =>
{
    const { calls, options } = fixture();
    options.probe = async name => { calls.push(name); throw new Error(`${name} failed`); };
    await assert.rejects(SelectBackend(options), error =>
    {
        assert.equal(error.code, "CJS_LIBRARY_BACKEND_UNAVAILABLE");
        assert.deepEqual(error.candidates.map(entry => entry.error), ["webgpu failed", "webgl2 failed"]);
        assert.equal(error.report.effective, null);
        return true;
    });
    assert.deepEqual(calls, [Backend.WEBGPU, Backend.WEBGL2]);
    await assert.rejects(SelectBackend(fixture({ preference: [] }).options), /no backend/);
});

test("full probing is independent of the handler and preserves every success", async () =>
{
    const { calls, options } = fixture({ skipEarlyExit: true });
    const { report } = await SelectBackend(options);
    assert.deepEqual(calls, [Backend.WEBGPU, Backend.WEBGL2]);
    assert.equal(report.effective, Backend.WEBGPU);
    assert.ok(report.candidates.every(entry => entry.rejected === null && entry.evidence));
});

test("awaits a handler once and returns its unpublished named-entry patch", async () =>
{
    let release;
    const ready = new Promise(resolve => { release = resolve; });
    let handlers = 0;
    const { calls, options } = fixture({ skipEarlyExit: true, decisionHandler: async ({ report, configuration }) =>
    {
        handlers++;
        assert.equal(report.committed, false);
        assert.equal(report.candidates.length, 2);
        configuration.resMan.autoPurgePolicy.maxIdleMilliseconds = 999;
        report.candidates[1].evidence.limits.maxTextureDimension2D = 0;
        await ready;
        return { backend: Backend.WEBGL2, configuration: { resMan: { autoPurgePolicy: { maxIdleMilliseconds: 8 } } } };
    } });
    const source = { Read: () => null };
    options.configuration.resMan = { autoPurgePolicy: { maxIdleMilliseconds: 4 }, source };
    let completed = false;
    const pending = SelectBackend(options).then(value => { completed = true; return value; });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(completed, false);
    release();
    const result = await pending;
    assert.equal(handlers, 1);
    assert.equal(calls.length, 2);
    assert.equal(result.report.effective, Backend.WEBGL2);
    assert.equal(result.report.candidates[1].evidence.limits.maxTextureDimension2D, 8192);
    assert.deepEqual(result.configuration.resMan, { autoPurgePolicy: { maxIdleMilliseconds: 8 }, source });
    assert.equal(options.configuration.resMan.autoPurgePolicy.maxIdleMilliseconds, 4);
});

test("handler rejection propagates unchanged with no further probes", async () =>
{
    const failure = new Error("user declined");
    const { calls, options } = fixture({ decisionHandler: async () => { throw failure; } });
    await assert.rejects(SelectBackend(options), error => error === failure);
    assert.deepEqual(calls, [Backend.WEBGPU]);
});

test("handler cannot select an unvisited, failed or unlisted backend", async () =>
{
    for (const skipEarlyExit of [false, true])
    {
        const { calls, options } = fixture({ skipEarlyExit, decisionHandler: () => ({ backend: Backend.WEBGL2 }) });
        if (skipEarlyExit) options.probe = async name => { calls.push(name); if (name === Backend.WEBGL2) throw new Error("failed"); return evidence(); };
        await assert.rejects(SelectBackend(options), /no backend/);
        assert.equal(calls.length, skipEarlyExit ? 2 : 1);
    }
    await assert.rejects(SelectBackend(fixture({ preference: [Backend.WEBGPU], decisionHandler: () => ({ backend: Backend.WEBGL2 }) }).options), /no backend/);
    await assert.rejects(SelectBackend(fixture({ decisionHandler: () => undefined }).options), /must return/);
});

test("requirement relaxation reuses successful evidence; it cannot revive failed probes", async () =>
{
    const patch = { backend: Backend.WEBGPU, configuration: { backends: { require: { limits: { maxTextureDimension2D: 4096 } } } } };
    const { calls, options } = fixture({ preference: [Backend.WEBGPU], require: { limits: { maxTextureDimension2D: 16384 } },
        decisionHandler: ({ report }) => { assert.equal(report.candidates[0].rejected, "requirements"); return patch; } });
    const result = await SelectBackend(options);
    assert.equal(result.report.candidates[0].rejected, null);
    assert.equal(result.report.effective, Backend.WEBGPU);
    assert.equal(calls.length, 1);
    options.probe = async () => { throw new Error("probe failed"); };
    options.configuration.backends.decisionHandler = () => patch;
    await assert.rejects(SelectBackend(options), error => error.candidates[0].probeStatus === "failed");
});

test("raised requirements and unenabled features reject without a hidden reprobe", async () =>
{
    for (const require of [{ limits: { maxTextureDimension2D: 16384 } }, { features: ["texture-formats-tier2"] }])
    {
        const { calls, options } = fixture({ decisionHandler: () => ({ backend: Backend.WEBGPU, configuration: { backends: { require } } }) });
        await assert.rejects(SelectBackend(options), error => error.candidates[0].rejected === "requirements");
        assert.deepEqual(calls, [Backend.WEBGPU]);
    }
});

test("handler cannot revise selection controls after probing", async () =>
{
    for (const configuration of [{ backends: { cacheProbe: false } }, { backends: { skipEarlyExit: true } }])
        await assert.rejects(SelectBackend(fixture({ decisionHandler: () => ({ backend: Backend.WEBGPU, configuration }) }).options), /selection controls/);
    await assert.rejects(SelectBackend(fixture({ decisionHandler: () => ({ backend: Backend.WEBGPU, configuration: { unknown: {} } }) }).options), /Unsupported configuration/);
});

test("GPU_FREE and absent canvas never invoke graphics, even with full probing", async () =>
{
    for (const explicit of [false, true])
    {
        let handled = 0;
        const { calls, options } = fixture({ skipEarlyExit: true, backend: explicit ? Backend.GPU_FREE : undefined,
            decisionHandler: ({ report }) => { handled++; assert.equal(report.suggested, Backend.GPU_FREE); return { backend: Backend.GPU_FREE }; } });
        if (!explicit) options.canvas = null;
        const { report } = await SelectBackend(options);
        assert.equal(report.effective, Backend.GPU_FREE);
        assert.equal(handled, 1);
        assert.deepEqual(calls, []);
    }
    assert.equal((await SelectBackend()).report.effective, Backend.GPU_FREE);
    const bad = fixture({ decisionHandler: () => ({ backend: Backend.WEBGPU }) }); bad.options.canvas = null;
    await assert.rejects(SelectBackend(bad.options), /no backend/);
    assert.deepEqual(bad.calls, []);
});

test("handler can deliberately choose GPU_FREE after inspecting graphics", async () =>
{
    const { report } = await SelectBackend(fixture({ decisionHandler: () => ({ backend: Backend.GPU_FREE }) }).options);
    assert.equal(report.effective, Backend.GPU_FREE);
});

test("session cache keeps evidence detached, reevaluates requirements and never caches handlers", async () =>
{
    let handlers = 0;
    const { calls, options } = fixture({ decisionHandler: () => { handlers++; return { backend: Backend.WEBGPU }; } });
    options.cache = new Map();
    const first = await SelectBackend(options);
    first.report.candidates[0].evidence.enabledFeatures.length = 0;
    options.configuration.backends.require = { features: ["texture-compression-bc"] };
    await SelectBackend(options);
    assert.equal(calls.length, 1);
    assert.equal(handlers, 2);
    options.configuration.backends.cacheProbe = false;
    await SelectBackend(options);
    assert.equal(calls.length, 2);
});

test("failed probes are not cached", async () =>
{
    let calls = 0;
    const options = { ...fixture({ preference: [Backend.WEBGPU] }).options, cache: new Map(), probe: async () =>
    { if (++calls === 1) throw new Error("temporarily unavailable"); return evidence(); } };
    await assert.rejects(SelectBackend(options), /no backend/);
    await SelectBackend(options);
    assert.equal(calls, 2);
});

test("invalid backend vocabulary fails before probing", async () =>
{
    for (const backends of [{ preference: [Backend.WEBGPU, Backend.WEBGPU] }, { preference: ["webgl"] }, { backend: "webgl" },
        { given: [Backend.WEBGPU] }, { request: Backend.WEBGL2 }, { skipEarlyExit: 1 },
        { report: true }, { require: { limits: { minUniformBufferOffsetAlignment: 4 } } }, { decisionHandler: true }])
    {
        const { calls, options } = fixture(backends);
        await assert.rejects(SelectBackend(options), /Invalid/);
        assert.deepEqual(calls, []);
    }
});

test("library preparation preserves public configuration and shutdown clears its cache", async () =>
{
    const library = cjs;
    const configuration = { backends: { decisionHandler: () => ({ backend: Backend.WEBGPU, configuration: { resMan: { autoPurgePolicy: { maxIdleMilliseconds: 9 } } } }) },
        resMan: {} };
    let calls = 0;
    const options = { canvas: {}, probe: async () => { calls++; return evidence(); } };
    const select = () => library.backend.Select({ ...options, configuration });
    const prepared = await select();
    assert.equal(prepared.configuration.resMan.autoPurgePolicy.maxIdleMilliseconds, 9);
    assert.deepEqual(configuration.resMan, {}, "the request is not changed");
    assert.equal(library.backend.al, null);
    await select();
    assert.equal(calls, 1);
    await library.Shutdown();
    await select();
    assert.equal(calls, 2);
});

test("default probes isolate the requested API and report absent APIs separately", async t =>
{
    const optionsSeen = [];
    t.mock.method(Tr2PlatformInfo, "Detect", async options =>
    {
        optionsSeen.push(options);
        return new Tr2PlatformInfo();
    });
    await assert.rejects(SelectBackend({ canvas: {} }), error =>
    {
        assert.deepEqual(error.candidates.map(entry => entry.rejected), ["unsupported", "unsupported"]);
        return true;
    });
    assert.deepEqual(optionsSeen, [{ webgl: false, prove: true }, { gpu: null, prove: true,
        contextAttributes: { alpha: false, antialias: false, depth: false, stencil: false } }]);
});

test("GPU_FREE setting metadata is explicit; unspecified settings still mean every backend", async () =>
{
    const { registerSetting, SettingCategory } = await import("../../../npm/dist/blue/exposure/meta.js");
    const gpuFree = registerSetting({ enabled: true }, "enabled", { name: "backendSliceGpuFree", category: SettingCategory.DEVICE, backend: Backend.GPU_FREE }, false);
    const all = registerSetting({ enabled: true }, "enabled", { name: "backendSliceAll", category: SettingCategory.DEVICE }, false);
    assert.equal(gpuFree.backend, Backend.GPU_FREE);
    assert.equal(all.backend, null);
});

test("device overrides are resolved without publication or reprobe, and a settings patch is refused", async () =>
{
    const { calls, options } = fixture({ preference: [Backend.WEBGPU], decisionHandler: () => ({ backend: Backend.WEBGPU,
        configuration: { effects: { permutations: "all" },
            backends: { webgpu: { device: { requiredFeatures: [], requiredLimits: { maxTextureDimension2D: 8192 } } } } } }) });
    const { report, configuration } = await SelectBackend(options);
    assert.deepEqual(report.candidates[0].configuration.deviceDescriptor, {});
    assert.equal(configuration.effects.permutations, "all");
    assert.deepEqual(calls, [Backend.WEBGPU]);
    // Settings are not a library section: a handler writes them through blue.settings.
    const refused = fixture({ preference: [Backend.WEBGPU], decisionHandler: () => ({ backend: Backend.WEBGPU,
        configuration: { settings: { webgpuTextureCompressionBC: false } } }) });
    await assert.rejects(SelectBackend(refused.options), /Unsupported configuration section: settings/);
});

test("WebGL texture budget lowers each stage independently", async () =>
{
    const { options } = fixture({ preference: [Backend.WEBGL2], webgl2: { textureUnits: 16 } });
    const { report } = await SelectBackend(options);
    assert.deepEqual(report.candidates[0].configuration.textureUnitBudget, { vertex: 16, pixel: 16 });
});

test("handler cannot demand an unenabled device feature or excessive limit", async () =>
{
    for (const device of [{ requiredFeatures: ["depth-clip-control"] }, { requiredLimits: { maxTextureDimension2D: 16384 } }])
    {
        const { calls, options } = fixture({ preference: [Backend.WEBGPU], decisionHandler: () => ({ backend: Backend.WEBGPU,
            configuration: { backends: { webgpu: { device } } } }) });
        await assert.rejects(SelectBackend(options), error => error.report.candidates[0].rejected === "requirements");
        assert.equal(calls.length, 1);
    }
});

test("canvas attributes partition the disposable probe cache", async () =>
{
    const { calls, options } = fixture();
    options.cache = new Map();
    await SelectBackend(options);
    await SelectBackend({ ...options, alphaMode: "premultiplied" });
    await SelectBackend(options);
    assert.equal(calls.length, 2);
});

test("real WebGL aggregation preserves setup exceptions through selection", async t =>
{
    const reason = "WebGL probe setup refused";
    const canvas = t.mock.method(CjsWebGLProbe, "_createCanvas", () => ({ getContext() { throw new Error(reason); } }));
    const platform = await Tr2PlatformInfo.Detect({ gpu: null, prove: true });
    assert.equal(platform.webgl.available, false);
    assert.equal(platform.webgl.probeError, reason);
    assert.equal(platform.probeError, reason);
    await assert.rejects(SelectBackend({ canvas: {}, preference: [Backend.WEBGL2] }), error =>
    {
        assert.equal(error.candidates[0].probeStatus, "failed");
        assert.equal(error.candidates[0].rejected, "unproven");
        assert.equal(error.candidates[0].error, reason);
        return true;
    });
    assert.equal(canvas.mock.callCount(), 2);
    assert.equal((await SelectBackend()).report.effective, Backend.GPU_FREE);
    assert.equal(canvas.mock.callCount(), 2, "GPU-free selection never creates a probe canvas");
});

test("real WebGL aggregation keeps absent contexts distinct from probe exceptions", async t =>
{
    t.mock.method(CjsWebGLProbe, "_createCanvas", () => ({ getContext() { return null; } }));
    const platform = await Tr2PlatformInfo.Detect({ gpu: null, prove: true });
    assert.equal(platform.webgl.available, false);
    assert.equal(platform.webgl.probeError, null);
    assert.equal(platform.probeError, null);
    await assert.rejects(SelectBackend({ canvas: {}, preference: [Backend.WEBGL2] }), error =>
    {
        assert.equal(error.candidates[0].probeStatus, "unsupported");
        assert.equal(error.candidates[0].rejected, "unsupported");
        assert.equal(error.candidates[0].error, "webgl2 unavailable");
        return true;
    });
});
