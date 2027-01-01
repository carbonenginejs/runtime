import assert from "node:assert/strict";
import test from "node:test";
import { Backend, SelectBackend } from "../../../npm/dist/core/platform/backendSelection.js";
import { ResolveBackendConfiguration } from "../../../npm/dist/core/platform/backendConfiguration.js";
import { Tr2PlatformInfo } from "../../../npm/dist/core/platform/Tr2PlatformInfo.js";
import { CjsLibraryBackend } from "../../../npm/dist/core/CjsLibraryBackend.js";

function report()
{
    return {
        probeError: null,
        adapter: {
            deviceIdentifier: "adapter", description: "synthetic", isFallbackAdapter: false,
            features: ["texture-compression-bc"], enabledFeatures: ["texture-compression-bc"],
            limits: { maxTextureDimension2D: 16384, maxSampledTexturesPerShaderStage: 24 },
            formatClaims: { bc4: { sample: true } }, formatProofs: { bc4: { sample: { status: "proven" } } }
        },
        webgl: {
            available: true, enabledExtensions: ["EXT_texture_compression_bptc"],
            limits: { MAX_VERTEX_TEXTURE_IMAGE_UNITS: 32, MAX_TEXTURE_IMAGE_UNITS: 16 },
            formatClaims: { bc4: { sample: true } }, formatProofs: { bc4: { sample: { status: "unproven" } } }
        },
        GetCapabilities()
        {
            return { synthetic: true };
        }
    };
}

function options({ preference, backend, ...backends } = {})
{
    return { canvas: {}, configuration: { backends }, preference, backend };
}

test("direct default routing retains cache identity and detached API-specific evidence", async t =>
{
    const value = report();
    const probe = t.mock.method(Tr2PlatformInfo, "Detect", async () => value);
    const input = { ...options({ skipEarlyExit: true }), cache: new Map() };
    const first = await SelectBackend(input);
    assert.equal(probe.mock.callCount(), 2);
    assert.deepEqual(probe.mock.calls.map(call => call.arguments[0]), [
        { webgl: false, prove: true },
        { gpu: null, prove: true, contextAttributes: { alpha: false, antialias: false, depth: false, stencil: false } }
    ]);
    const [gpu, gl] = first.report.candidates;
    assert.equal(gpu.evidence.adapter.deviceIdentifier, "adapter");
    assert.equal(gpu.evidence.contextAttributes, null);
    assert.deepEqual(gpu.evidence.enabledExtensions, []);
    assert.equal(gl.evidence.adapter, null);
    assert.deepEqual(gl.evidence.enabledFeatures, []);
    assert.equal(gl.evidence.formatProofs.bc4.sample.status, "unproven");
    gpu.evidence.adapter.features.length = 0;
    gl.evidence.formatProofs.bc4.sample.status = "changed";
    assert.deepEqual(value.adapter.features, ["texture-compression-bc"]);
    assert.equal(value.webgl.formatProofs.bc4.sample.status, "unproven");
    const next = await SelectBackend(input);
    assert.equal(probe.mock.callCount(), 2);
    assert.deepEqual(next.report.candidates[0].evidence.adapter.features, ["texture-compression-bc"]);
    assert.equal(next.report.candidates[1].evidence.formatProofs.bc4.sample.status, "unproven");
});

test("owner default cache and custom probe function identity remain distinct", async t =>
{
    const detect = t.mock.method(Tr2PlatformInfo, "Detect", async () => report());
    const owner = new CjsLibraryBackend();
    await owner.Select(options());
    await owner.Select(options());
    assert.equal(detect.mock.callCount(), 1);
    owner.Invalidate();
    await owner.Select(options());
    assert.equal(detect.mock.callCount(), 2);

    const seen = [];
    const probe = async (name, inputs) =>
    {
        seen.push([name, inputs]);
        return { enabledFeatures: [], enabledExtensions: [], limits: {}, formatClaims: {}, formatProofs: {} };
    };
    await owner.Select({ ...options(), probe });
    await owner.Select({ ...options(), probe });
    assert.deepEqual(seen, [[Backend.WEBGPU, { alphaMode: "opaque" }]]);
    assert.equal(detect.mock.callCount(), 2);
    const other = async (name, inputs) => probe(name, inputs);
    await owner.Select({ ...options(), probe: other });
    assert.equal(seen.length, 2);
    assert.equal(detect.mock.callCount(), 2);
});

test("alpha mode and cache preference preserve default probe boundaries", async t =>
{
    const detect = t.mock.method(Tr2PlatformInfo, "Detect", async () => report());
    const cache = new Map();
    const input = { ...options({ preference: [Backend.WEBGL2] }), cache };
    await SelectBackend(input);
    await SelectBackend({ ...input, alphaMode: "premultiplied" });
    await SelectBackend(input);
    assert.equal(detect.mock.callCount(), 2);
    assert.equal(detect.mock.calls[1].arguments[0].contextAttributes.alpha, true);
    input.configuration.backends.cacheProbe = false;
    await SelectBackend(input);
    await SelectBackend(input);
    assert.equal(detect.mock.callCount(), 4);
});

test("absent and failed probes retain distinct rejection evidence", async t =>
{
    const value = report();
    value.adapter = null;
    value.webgl.available = false;
    t.mock.method(Tr2PlatformInfo, "Detect", async () => value);
    await assert.rejects(SelectBackend(options()), error =>
    {
        assert.deepEqual(error.candidates.map(item => [item.rejected, item.error]), [
            ["unsupported", "webgpu unavailable"], ["unsupported", "webgl2 unavailable"]
        ]);
        return true;
    });
    value.probeError = "proof setup failed";
    await assert.rejects(SelectBackend(options()), error =>
    {
        assert.deepEqual(error.candidates.map(item => [item.rejected, item.error]), [
            ["unproven", "proof setup failed"], ["unproven", "proof setup failed"]
        ]);
        return true;
    });
});

test("configuration preserves negotiated WebGPU descriptor and per-stage WebGL budget", () =>
{
    const gpu = report().adapter;
    const demand = { backends: { webgpu: { device: {
        requiredFeatures: ["texture-compression-bc"], requiredLimits: { maxTextureDimension2D: 16384 }
    } } } };
    assert.deepEqual(ResolveBackendConfiguration(Backend.WEBGPU, gpu, demand).configuration.deviceDescriptor,
        { requiredFeatures: ["texture-compression-bc"], requiredLimits: { maxTextureDimension2D: 16384 } });
    const gl = report().webgl;
    assert.deepEqual(ResolveBackendConfiguration(Backend.WEBGL2, gl, { backends: { webgl2: { textureUnits: 24 } } }),
        { configuration: { textureUnitBudget: { vertex: 24, pixel: 16 } }, unavailableFeatures: [], unsatisfiedLimits: [] });
    assert.throws(() => ResolveBackendConfiguration(Backend.WEBGPU, gpu,
        { backends: { webgpu: { device: { unsupported: true } } } }), /Unsupported WebGPU device descriptor/);
});

test("explicit or absent-canvas stub never asks for graphics evidence", async t =>
{
    t.mock.method(Tr2PlatformInfo, "Detect", () => assert.fail("no device probe"));
    const probe = () => assert.fail("no custom probe");
    assert.equal((await SelectBackend({ probe })).report.effective, Backend.GPU_FREE);
    assert.equal((await new CjsLibraryBackend().Select({ ...options({ backend: Backend.GPU_FREE, skipEarlyExit: true }), probe }))
        .report.effective, Backend.GPU_FREE);
});

test("default selector routes through both actual graphics probe owners", async t =>
{
    const { CjsLibraryBackendWebgpu } = await import("../../../npm/dist/core/CjsLibraryBackendWebgpu.js");
    const { CjsLibraryBackendWebgl } = await import("../../../npm/dist/core/CjsLibraryBackendWebgl.js");
    const gpu = t.mock.method(CjsLibraryBackendWebgpu, "probe");
    const gl = t.mock.method(CjsLibraryBackendWebgl, "probe");
    t.mock.method(Tr2PlatformInfo, "Detect", async () => report());
    await SelectBackend(options({ skipEarlyExit: true }));
    assert.equal(gpu.mock.callCount(), 1);
    assert.equal(gl.mock.callCount(), 1);
});

test("configuration routing uses each owner before and after handler requirements", async t =>
{
    const { CjsLibraryBackendWebgpu } = await import("../../../npm/dist/core/CjsLibraryBackendWebgpu.js");
    const { CjsLibraryBackendWebgl } = await import("../../../npm/dist/core/CjsLibraryBackendWebgl.js");
    const gpu = t.mock.method(CjsLibraryBackendWebgpu, "resolveConfiguration");
    const gl = t.mock.method(CjsLibraryBackendWebgl, "resolveConfiguration");
    t.mock.method(Tr2PlatformInfo, "Detect", async () => report());
    const result = await SelectBackend(options({ skipEarlyExit: true, decisionHandler: () =>
        ({ backend: Backend.WEBGL2, configuration: { backends: { webgl2: { textureUnits: 12 } } } }) }));
    assert.equal(gpu.mock.callCount(), 2);
    assert.equal(gl.mock.callCount(), 2);
    assert.deepEqual(result.report.candidates[1].configuration.textureUnitBudget, { vertex: 12, pixel: 12 });
});
