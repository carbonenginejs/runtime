import { BlueResMan } from "../../npm/dist/blue/resman/BlueResMan.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { getRegisteredClassName } from "../../npm/dist/blue/exposure/className.js";
import { CjsFormat } from "@carbonenginejs/resources/format";
import { getArrayBufferViewName } from "../../node_modules/@carbonenginejs/resources/src/format/bytes.js";
import { TriStepRenderTexture } from "../../npm/dist/trinity/renderJob/step/TriStepRenderTexture.js";
import { Tr2RenderTarget } from "../../npm/dist/trinity/core/device/Tr2RenderTarget.js";
import { Tr2DepthStencil } from "../../npm/dist/trinity/core/device/Tr2DepthStencil.js";

test("render texture __init__ takes renamed render-target and depth-stencil subclasses through Carbon's casts", () =>
{
    class a extends Tr2RenderTarget {}
    class b extends Tr2DepthStencil {}
    for (const [source, field] of [[new a(), "renderTarget"], [new b(), "depthStencil"]])
    {
        const step = new TriStepRenderTexture();
        step.SetTexture__TextureProvider(source);
        // Both cast to SetTexture's provider overload, which sets m_texture (TriStepRenderTexture_Blue.cpp:23-37).
        assert.equal(step.texture, source);
        assert.equal(step.texture, source, "no value leaves the texture (TriStepRenderTexture_Blue.cpp:23)");
        assert.equal(getRegisteredClassName(source.constructor), field === "renderTarget" ? "Tr2RenderTarget" : "Tr2DepthStencil");
    }
});

test("typed-array view names use intrinsic storage rather than subclass names", () =>
{
    class a extends Float32Array {}
    const value = new a([1, 2]);
    Object.defineProperty(value, "constructor", { value: { name: "Unstable" } });
    assert.equal(getArrayBufferViewName(value), "Float32Array");
    assert.equal(getArrayBufferViewName(new DataView(new ArrayBuffer(4))), "DataView");
    assert.throws(() => getArrayBufferViewName({}), /ArrayBuffer view/u);
});

test("format-cache view identity ignores constructor names but tracks bytes and distinct views", async () =>
{
    let reads = 0;
    class Format extends CjsFormat
    {
        static { CjsFormat.register(this, "ViewIdentityFormat"); }
        static extensions = [".viewidentity"];
        static outputs = { raw: { output: "raw" } };
        static read() { return { reads: ++reads }; }
    }
    const manager = new BlueResMan({source: { Read: () => new Uint8Array([1]) }});
    const descriptor = { Format };
    class a extends Uint8Array {}
    const view = new a([1]);
    const formatOptions = { view };
    const options = { emit: "raw", cacheFormat: true, sourceRevision: 1, formatOptions };
    const resource = { GetPath: () => "res:/test.viewidentity" };
    const read = () => manager.ReadFormatOnce(resource, descriptor, new Uint8Array([1]), options);
    try
    {
        const first = await read();
        Object.defineProperty(view, "constructor", {value: {name: "Renamed"}});
        assert.equal(await read(), first);
        view[0] = 2;
        assert.notEqual(await read(), first);
        formatOptions.view = new Uint8Array([2]);
        await read();
        assert.equal(reads, 3);
    }
    finally { manager.Clear(); }
});
