import assert from "node:assert/strict";
import test from "node:test";
import { CjsLibraryBackend } from "../../../npm/dist/core/CjsLibraryBackend.js";
import { Backend } from "../../../npm/dist/core/platform/backendSelection.js";

function evidence()
{
    return {
        capabilities: {},
        limits: { maxTextureDimension2D: 8192, MAX_VERTEX_TEXTURE_IMAGE_UNITS: 32, MAX_TEXTURE_IMAGE_UNITS: 16 },
        enabledFeatures: ["texture-compression-bc"], enabledExtensions: [],
        formatClaims: {}, formatProofs: {}
    };
}

function fixture({ preference, backend, ...backends } = {})
{
    const calls = [];
    const probe = async (name, options) =>
    {
        calls.push({ name, alphaMode: options.alphaMode });
        return evidence();
    };
    return { calls, options: { canvas: {}, configuration: { backends }, preference, backend, probe } };
}

test("retains the returned report for realization while readback is detached", async () =>
{
    const owner = new CjsLibraryBackend();
    assert.equal(owner.GetDecision(), null);
    owner.Invalidate();
    assert.equal(owner.GetDecision(), null);

    const { options } = fixture();
    const result = await owner.Select(options);
    result.report.realized = { backend: Backend.WEBGPU, enabledFeatures: ["texture-compression-bc"] };
    result.report.committed = true;
    const readback = owner.GetDecision();
    assert.deepEqual(readback, result.report);
    readback.committed = false;
    readback.realized.enabledFeatures.length = 0;
    readback.candidates[0].evidence.enabledFeatures.length = 0;
    assert.equal(owner.GetDecision().committed, true);
    assert.deepEqual(owner.GetDecision().realized.enabledFeatures, ["texture-compression-bc"]);
    assert.deepEqual(result.report.candidates[0].evidence.enabledFeatures, ["texture-compression-bc"]);
    assert.deepEqual(Object.keys(owner).sort(), ["_acquisition", "_decision", "_probeCache", "_release", "_releaseLoadCompression", "al", "name", "presentParameters"]);
});

test("awaits handler output and returns configuration without retaining or publishing it", async () =>
{
    let release;
    let entered;
    const gate = new Promise(resolve =>
    {
        release = resolve;
    });
    const started = new Promise(resolve =>
    {
        entered = resolve;
    });
    const owner = new CjsLibraryBackend();
    const { options } = fixture({ decisionHandler: async () =>
    {
        entered();
        await gate;
        return { backend: Backend.WEBGPU, configuration: { resMan: { autoPurgePolicy: { maxIdleMilliseconds: 7 } } } };
    } });
    const pending = owner.Select(options);
    await started;
    assert.equal(owner.GetDecision(), null);
    assert.equal(Object.hasOwn(options.configuration, "resMan"), false);
    release();
    const result = await pending;
    assert.equal(result.configuration.resMan.autoPurgePolicy.maxIdleMilliseconds, 7);
    assert.equal(Object.hasOwn(options.configuration, "resMan"), false);
    assert.equal(Object.values(owner).includes(result.configuration), false);
    result.configuration.resMan.autoPurgePolicy.maxIdleMilliseconds = 99;
    assert.equal(Object.hasOwn(owner.GetDecision(), "resMan"), false);
});

test("cache belongs to each owner and reuses evidence but not handlers or requirements", async () =>
{
    let handlers = 0;
    const { calls, options } = fixture({ decisionHandler: () =>
    {
        handlers++;
        return { backend: Backend.WEBGPU };
    } });
    const owner = new CjsLibraryBackend();
    const first = await owner.Select(options);
    first.report.candidates[0].evidence.enabledFeatures.length = 0;
    options.configuration.backends.require = { features: ["texture-compression-bc"] };
    const second = await owner.Select(options);
    assert.equal(calls.length, 1);
    assert.equal(handlers, 2);
    assert.deepEqual(second.report.candidates[0].evidence.enabledFeatures, ["texture-compression-bc"]);

    options.configuration.backends.require = { features: ["not-enabled"] };
    await assert.rejects(owner.Select(options), error =>
    {
        assert.equal(error.report.candidates[0].rejected, "requirements");
        return true;
    });
    assert.equal(calls.length, 2); // WebGL was not reached during the successful early exits.
    assert.equal(handlers, 3);
    options.configuration.backends.require = {};
    await new CjsLibraryBackend().Select(options);
    assert.equal(calls.length, 3);
});

test("invalidation clears evidence and updates the same retained realization report", async () =>
{
    const owner = new CjsLibraryBackend();
    const { calls, options } = fixture();
    await owner.Select(options);
    const current = await owner.Select(options);
    assert.equal(calls.length, 1);
    current.report.committed = true;
    current.report.realized = { backend: Backend.WEBGPU };
    owner.Invalidate();
    assert.equal(current.report.committed, false);
    assert.equal(owner.GetDecision().committed, false);
    assert.equal(owner.GetDecision().effective, Backend.WEBGPU);
    assert.deepEqual(owner.GetDecision().realized, { backend: Backend.WEBGPU });
    await owner.Select(options);
    assert.equal(calls.length, 2);
});

test("cache preference, probe identity and alpha mode retain the selector's boundaries", async () =>
{
    const owner = new CjsLibraryBackend();
    const { calls, options } = fixture();
    await owner.Select(options);
    await owner.Select({ ...options, alphaMode: "premultiplied" });
    await owner.Select(options);
    assert.deepEqual(calls.map(call => call.alphaMode), ["opaque", "premultiplied"]);
    options.configuration.backends.cacheProbe = false;
    await owner.Select(options);
    await owner.Select(options);
    assert.equal(calls.length, 4);
    options.configuration.backends.cacheProbe = true;
    const alternate = fixture();
    await owner.Select({ ...options, probe: alternate.options.probe });
    assert.equal(alternate.calls.length, 1);
});

test("failed probes retry and selection failure leaves prior decision and error identity intact", async () =>
{
    const owner = new CjsLibraryBackend();
    const { options } = fixture();
    const prior = await owner.Select(options);
    const failure = new Error("handler failed");
    options.configuration.backends.decisionHandler = () =>
    {
        throw failure;
    };
    await assert.rejects(owner.Select(options), error => error === failure);
    assert.deepEqual(owner.GetDecision(), prior.report);

    let attempts = 0;
    const retry = { canvas: {}, preference: [Backend.WEBGL2], probe: async () =>
    {
        if (++attempts === 1) throw new Error("probe unavailable");
        return evidence();
    } };
    await assert.rejects(owner.Select(retry), error =>
    {
        assert.equal(error.code, "CJS_LIBRARY_BACKEND_UNAVAILABLE");
        assert.equal(error.candidates[0].error, "probe unavailable");
        assert.equal(error.report.effective, null);
        return true;
    });
    assert.deepEqual(owner.GetDecision(), prior.report);
    assert.equal((await owner.Select(retry)).report.effective, Backend.WEBGL2);
    assert.equal(attempts, 2);
});

test("ranking, fallback and full probing continue through the actual selector", async () =>
{
    const owner = new CjsLibraryBackend();
    const { calls, options } = fixture({ preference: [Backend.WEBGL2, Backend.WEBGPU] });
    options.probe = async name =>
    {
        calls.push(name);
        if (name === Backend.WEBGL2) throw new Error("context unavailable");
        return evidence();
    };
    const result = await owner.Select(options);
    assert.deepEqual(calls, [Backend.WEBGL2, Backend.WEBGPU]);
    assert.equal(result.report.effective, Backend.WEBGPU);
    assert.equal(result.report.candidates[0].error, "context unavailable");

    const full = fixture({ skipEarlyExit: true });
    await owner.Select(full.options);
    assert.deepEqual(full.calls.map(call => call.name), [Backend.WEBGPU, Backend.WEBGL2]);
    await assert.rejects(owner.Select({ canvas: {}, preference: [] }), /no backend/);
});

test("absent canvas and explicit stub do not probe or acquire graphics", async () =>
{
    const owner = new CjsLibraryBackend();
    const probe = () => assert.fail("no graphics probe expected");
    assert.equal((await owner.Select({ probe })).report.effective, Backend.GPU_FREE);
    const result = await owner.Select({ canvas: {}, probe,
        backend: Backend.GPU_FREE, configuration: { backends: { skipEarlyExit: true } } });
    assert.equal(result.report.effective, Backend.GPU_FREE);
    assert.equal(result.report.committed, false);
    assert.equal(Object.hasOwn(result, "backend"), false);
});
