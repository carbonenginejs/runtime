import assert from "node:assert/strict";
import test from "node:test";
import { cjs, Backend } from "../../../npm/dist/core/index.js";
import { CjsLibraryBackendWebgl } from "../../../npm/dist/core/CjsLibraryBackendWebgl.js";
import { blue } from "../../../npm/dist/blue/index.js";
import { BlueOS, BluePaths, BlueResMan } from "../../../npm/dist/blue/index.js";
import { CjsWebglFormat } from "../../../npm/dist/resource/formats/webgl/index.js";
import { Tr2EffectRes } from "../../../npm/dist/trinity/shader/Tr2EffectRes.js";
import { trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../../npm/dist/trinity/core/context/Tr2RenderContext.js";
import { GetEffectPathDefaults } from "../../../npm/dist/trinity/shader/effectPath.js";
import { Tr2RenderContextALWebgl2 } from "../../../npm/dist/trinityal/webgl2/index.js";
import { ALResult, Tr2TextureAL, Tr2BitmapDimensions } from "../../../npm/dist/trinityal/index.js";
import { PixelFormat, Tr2GpuUsage } from "../../../npm/dist/trinityal/consts/index.js";
import { FakeWebgl2 } from "./fakeWebgl2.js";

test("a selected WebGL2 AL starts Trinity with its GLSL policy and survives resize", async t =>
{
    const { gl, calls } = FakeWebgl2();
    const al = new Tr2RenderContextALWebgl2({ gl });
    const presentParameters = { mode: { width: 64, height: 32 }, outputWindow: gl.canvas };
    const library = cjs;
    // Selection and realization stand in for the browser: WebGL2 is chosen and its AL is the fake context's.
    const unclaimed = { status: "not-claimed", maximumError: null, tolerance: null };
    const evidence = {
        capabilities: {}, adapter: null, limits: { MAX_VERTEX_TEXTURE_IMAGE_UNITS: 16, MAX_TEXTURE_IMAGE_UNITS: 16 },
        contextAttributes: { alpha: false, antialias: false, depth: false, stencil: false }, enabledFeatures: [], enabledExtensions: [],
        formatClaims: { "bc1-rgba-unorm": { sample: false, filter: false, render: false, texture3D: false } },
        formatProofs: { "bc1-rgba-unorm": { sample: unclaimed, filter: unclaimed, render: unclaimed, texture3D: unclaimed } }
    };
    const report = { effective: Backend.WEBGL2, committed: false,
        candidates: [ { name: Backend.WEBGL2, evidence, configuration: { textureUnitBudget: { vertex: 16, pixel: 16 } } } ] };
    t.mock.method(library.backend, "Select", async ({ configuration }) =>
    {
        library.backend._decision = report;
        return { report, configuration };
    });
    t.mock.method(CjsLibraryBackendWebgl, "create", backend =>
    {
        // As the real create: the parameters the layer's device is made with, which the library gives the TriDevice.
        backend.name = Backend.WEBGL2;
        backend.al = al;
        backend.presentParameters = presentParameters;
        return {};
    });
    const previous = { resMan: blue.resMan, paths: blue.paths, os: blue.os };
    Object.assign(blue, { resMan: new BlueResMan(), paths: new BluePaths(), os: new BlueOS() });
    t.after(() => Object.assign(blue, previous));
    let depth = new Tr2TextureAL();
    try
    {
        assert.equal(al.CreateDevice(presentParameters), ALResult.S_OK);
        assert.equal(Tr2EffectRes.GetBackend(), null, "construction does not commit effects");
        await library.Initialize({ library: { effects: { source: "dx11", target: "webgl", translator: CjsWebglFormat }, canvas: gl.canvas }, callbackManUseWorkers: false });
        assert.notEqual(trinity.device, null);
        assert.equal(Tr2RenderContext_GetMainThreadRenderContext().GetRenderContextAL(), al);
        assert.deepEqual(Tr2EffectRes.GetBackend(), {
            source: "dx11", target: "webgl", translator: CjsWebglFormat, permutations: "onDemand",
            // The selected backend's translator options, with this device's texture-unit budget.
            translatorOptions: {
                localLights: "packed-texture", textureUnitBudget: { vertex: 16, pixel: 16 },
                emitterOptions: { lightPackedTexture: { dataTexelBase: 2097152 }, packedLightProfiles: false, depthRange: "forward", clipYFlip: true }
            }
        });
        assert.deepEqual(GetEffectPathDefaults(), { platformName: "dx11", shaderModel: "high" });

        for (const [width, height] of [[64, 32], [96, 48]])
        {
            depth.Destroy();
            assert.equal(al.SetPresentParameters(0, { mode: { width, height } }), ALResult.S_OK);
            depth = new Tr2TextureAL();
            assert.equal(depth.Create__GpuUsage(
                Tr2BitmapDimensions.create__WidthHeightMipCountFormat(width, height, 1, PixelFormat.PIXEL_FORMAT_D32_FLOAT),
                Tr2GpuUsage.DEPTH_STENCIL, al), ALResult.S_OK);
            assert.equal(al.SetDepthStencil(depth), ALResult.S_OK);
            assert.equal(al.Clear({ color: 0xff102030, depth: 1 }), ALResult.S_OK);
            assert.equal(al.EndScene(), ALResult.S_OK);
            assert.equal(al.Present(), ALResult.S_OK);
            assert.deepEqual([gl.canvas.width, gl.canvas.height], [width, height]);
            assert.deepEqual(al.GetViewport(), { x: 0, y: 0, width, height, minZ: 0, maxZ: 1 });
        }
        assert.equal(calls.filter(([name]) => name === "blitFramebuffer").length, 2);
    }
    finally
    {
        depth.Destroy();
        await library.Shutdown();
    }
    assert.equal(trinity.device, null);
    assert.equal(al.IsValid(), false);
});
