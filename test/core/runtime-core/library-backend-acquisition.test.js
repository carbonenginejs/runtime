import assert from "node:assert/strict";
import test from "node:test";
import { Tr2VideoAdapter } from "../../../npm/dist/core/platform/Tr2VideoAdapter.js";
import { Backend } from "../../../npm/dist/core/platform/backendSelection.js";
import { CjsLibraryBackend } from "../../../npm/dist/core/CjsLibraryBackend.js";
import { CjsLibraryBackendWebgpu } from "../../../npm/dist/core/CjsLibraryBackendWebgpu.js";
import { CjsLibraryBackendWebgl } from "../../../npm/dist/core/CjsLibraryBackendWebgl.js";
import { CjsLibraryBackendStub } from "../../../npm/dist/core/CjsLibraryBackendStub.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/stub/Tr2RenderContextALStub/Tr2RenderContextALStub.js";

function selected(name, evidence = {}, configuration = {})
{
    return { effective: name, committed: false, candidates: [{ name, evidence, configuration }] };
}

/** A library backend whose selection answers `report` without probing. */
function selecting(t, report)
{
    const backend = new CjsLibraryBackend();
    t.mock.method(backend, "Select", async () =>
    {
        backend._decision = report;
        return { report, configuration: { effects: {} } };
    });
    return backend;
}

test("graphics acquisition refuses a missing canvas before touching APIs", async () =>
{
    const backend = new CjsLibraryBackend();
    await assert.rejects(CjsLibraryBackendWebgpu.create(backend, { entry: selected(Backend.WEBGPU).candidates[0] }), /requires a canvas/);
    assert.throws(() => CjsLibraryBackendWebgl.create(backend, { entry: selected(Backend.WEBGL2).candidates[0] }), /requires a canvas/);
});

test("stub acquisition produces a real sized AL back buffer, and Shutdown releases it", async t =>
{
    const previous = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: {
        gpu: { requestAdapter: () => assert.fail("stub must not acquire graphics") }
    } });
    t.after(() => previous ? Object.defineProperty(globalThis, "navigator", previous) : delete globalThis.navigator);
    for (const canvas of [null, { width: 17, height: 9, getContext: () => assert.fail("stub must not ask for a context") }])
    {
        const backend = selecting(t, selected(Backend.GPU_FREE));
        const configuration = await backend.Acquire({ configuration: { backends: {}, effects: {} }, canvas });
        assert.equal(backend.al.constructor, Tr2RenderContextALStub);
        assert.equal(backend.name, Backend.GPU_FREE);
        assert.equal(backend.al.GetDefaultBackBuffer().GetWidth(), (canvas ? canvas.width : undefined) ?? 1);
        assert.equal(backend.al.GetDefaultBackBuffer().GetHeight(), (canvas ? canvas.height : undefined) ?? 1);
        assert.deepEqual(configuration.effects, {});
        assert.equal(backend.GetDecision().committed, true);
        assert.deepEqual(backend.GetDecision().realized, { backend: Backend.GPU_FREE });
        const destroy = t.mock.method(backend.al, "Destroy");
        backend.Shutdown();
        assert.equal(destroy.mock.callCount(), 1);
        assert.equal(backend.al, null);
        assert.equal(backend.name, null);
        assert.equal(backend.GetDecision().committed, false);
    }
});

test("a second Acquire joins the first: one selection, one realization", async t =>
{
    const backend = selecting(t, selected(Backend.GPU_FREE));
    const create = t.mock.method(CjsLibraryBackendStub, "create");
    const first = backend.Acquire({ configuration: { backends: {}, effects: {} } });
    const second = backend.Acquire({ configuration: { backends: {}, effects: {} } });
    assert.equal(first, second);
    await first;
    assert.equal(backend.Select.mock.callCount(), 1);
    assert.equal(create.mock.callCount(), 1);
    backend.Shutdown();
});

test("changed WebGL limit leaves exactly the acquired context for Shutdown to release, without fallback", t =>
{
    const calls = [];
    const attributes = { alpha: true, antialias: false, depth: false, stencil: false };
    const gl = {
        MAX_TEXTURE_IMAGE_UNITS: 100,
        getParameter(key)
        {
            calls.push(["limit", key]);
            return 8;
        },
        getExtension(name)
        {
            calls.push(["extension", name]);
            return { loseContext: () => calls.push(["release"]) };
        }
    };
    const canvas = {
        getContext(name, inputs)
        {
            calls.push(["context", name, inputs]);
            return gl;
        }
    };
    const entry = selected(Backend.WEBGL2, { contextAttributes: attributes,
        enabledExtensions: [], limits: { MAX_TEXTURE_IMAGE_UNITS: 16 } }).candidates[0];
    const backend = new CjsLibraryBackend();
    assert.throws(() => CjsLibraryBackendWebgl.create(backend, { canvas, entry }), /limit MAX_TEXTURE_IMAGE_UNITS no longer matches/);
    backend.Shutdown();
    assert.deepEqual(calls, [["context", "webgl2", attributes], ["limit", 100],
        ["extension", "WEBGL_lose_context"], ["release"]]);
});

for (const [name, Owner, inputs] of [
    [Backend.WEBGPU, CjsLibraryBackendWebgpu, { alphaMode: "premultiplied" }],
    [Backend.WEBGL2, CjsLibraryBackendWebgl, {}],
    [Backend.GPU_FREE, CjsLibraryBackendStub, {}]
])
{
    test(`selected ${name} acquisition routes to its actual owner`, async t =>
    {
        const canvas = name === Backend.GPU_FREE ? null : {};
        const report = selected(name);
        const backend = selecting(t, report);
        const call = t.mock.method(Owner, "create", async target => { target.al = { Destroy() {} }; return {}; });
        t.mock.method(Owner, "getEffectConfiguration", () => ({ target: "chosen" }));
        await backend.Acquire({ configuration: { backends: {}, effects: {} }, canvas, alphaMode: inputs.alphaMode ?? "opaque" });
        assert.deepEqual(call.mock.calls.map(item => item.arguments.slice(1)),
            [[{ canvas, entry: report.candidates[0], alphaMode: inputs.alphaMode ?? "opaque" }]]);
        assert.equal(call.mock.calls[0].arguments[0], backend);
        backend.Shutdown();
    });
}

test("a failed realization shuts the backend down and rejects the acquisition", async t =>
{
    const backend = selecting(t, selected(Backend.GPU_FREE));
    const failure = new Error("stub refused");
    t.mock.method(CjsLibraryBackendStub, "create", target =>
    {
        target._release = () => released++;
        throw failure;
    });
    let released = 0;
    await assert.rejects(backend.Acquire({ configuration: { backends: {}, effects: {} } }), error => error === failure);
    assert.equal(released, 1);
    assert.equal(backend.GetDecision().committed, false);
});

test("WebGPU wrapper construction failure leaves the unwrapped device for Shutdown to destroy exactly once", async t =>
{
    let destroyed = 0;
    const device = { destroy: () => destroyed++ };
    const adapter = { info: {}, features: new Set(), limits: {}, requestDevice: async () => device };
    const previous = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { gpu: { requestAdapter: async () => adapter } } });
    t.after(() => previous ? Object.defineProperty(globalThis, "navigator", previous) : delete globalThis.navigator);
    const snapshot = await Tr2VideoAdapter.FromGPUAdapter(adapter);
    const entry = selected(Backend.WEBGPU, { adapter: snapshot }, { deviceDescriptor: {} }).candidates[0];
    const canvas = { getContext: () => assert.fail("wrapper construction fails before canvas use") };
    const backend = new CjsLibraryBackend();
    await assert.rejects(CjsLibraryBackendWebgpu.create(backend, { canvas, entry }), /a GPUDevice is required/);
    backend.Shutdown();
    assert.equal(destroyed, 1);
});

test("WebGL composition failure is released once by Shutdown after validation succeeds", () =>
{
    const calls = [];
    const gl = {
        getExtension(name)
        {
            calls.push(name);
            return name === "WEBGL_lose_context" ? { loseContext: () => calls.push("release") } : null;
        }
    };
    const canvas = { getContext: () => gl };
    const entry = selected(Backend.WEBGL2, { contextAttributes: {}, enabledExtensions: [], limits: {} }, { textureUnitBudget: {} }).candidates[0];
    const backend = new CjsLibraryBackend();
    assert.throws(() => CjsLibraryBackendWebgl.create(backend, { canvas, entry }), /Content HDR targets require/);
    backend.Shutdown();
    assert.deepEqual(calls, ["EXT_color_buffer_float", "WEBGL_lose_context", "release"]);
});

test("each backend class gives its effect configuration", () =>
{
    assert.deepEqual(CjsLibraryBackendStub.getEffectConfiguration(null), {});
    const webgpu = CjsLibraryBackendWebgpu.getEffectConfiguration(null);
    assert.deepEqual([ webgpu.source, webgpu.target ], [ "dx11", "webgpu" ]);
    const webgl = CjsLibraryBackendWebgl.getEffectConfiguration({ configuration: { textureUnitBudget: { vertex: 16, pixel: 16 } } });
    assert.deepEqual([ webgl.source, webgl.target, webgl.permutations ], [ "dx11", "webgl", "onDemand" ]);
    assert.equal(typeof webgl.translator.buildEffect, "function");
});
