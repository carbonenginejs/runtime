// TnyThermalHelper as the scene overlay of a real render job over the stub device: against the driver's published
// DepthMap it clears its RGBA8 heat target, draws a character's skin batch through Carbon's pixel-shader override with
// the red heat effect (the batch keeps its own program's vertex stage and its material), and publishes the target as
// ThermalHeatMap. The effects are the real ones, compiled from the shader library.
import { readEffectFixture } from "../support/resourceFixtures.js";
import assert from "node:assert/strict";
import test from "node:test";
import { TnyThermalHelper } from "../../npm/dist/wrap/index.js";
import { EveSpaceScene, EveSpaceSceneRenderDriver, TriView, TriProjection, TriRenderJob,
  Tr2StepExecuteRenderNode, Tr2RenderTarget, Tr2Renderer, Tr2RenderBatch, Tr2VariableStore, TriDevice, trinity } from "../../npm/dist/trinity/index.js";
import { TriGeometryRes } from "../../npm/dist/trinity/resources/index.js";
import { Tr2EffectRes, Tr2Effect } from "../../npm/dist/trinity/shader/index.js";
import { PixelFormat, TextureType, Topology } from "../../npm/dist/trinityal/consts/index.js";
import { TriBatchType, RenderingMode } from "../../npm/dist/global/consts/graphics/index.js";
import { SetEffectPathDefaults } from "../../npm/dist/trinity/shader/effectPath.js";
import { CompileEffectFile } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { CjsFxEffectCompilerWebGPU } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { GetPlatformIdString, Platform } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/platforms.js";
import { Macro } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/Macro.js";
import { readLibraryFile } from "../../scripts/shadercompiler/compile-library.mjs";
import { blue } from "../../npm/dist/blue/index.js";
import { MainStubContext } from "../support/stubContext.js";
import { composeStubResMan, StubResMan } from "../support/stubResMan.js";

const compiled = new Map();
const SKIN = "res:/graphics/effect/cjs/interior/skinnedavatarskin.fx";

/** Compiles a library effect (thermal, or the skin entry) into a good resource, without a GPU or byte fetcher. */
function resource(path)
{
    const name = path.split("/").at(-1).replace(/\.sm_\w+$/u, ".fx");
    const folder = path.includes("/cjs/thermal/") ? "thermal" : "interior";
    if (!compiled.has(name))
    {
        const result = CompileEffectFile(`/custom/${folder}/${name}`, {
            read: readLibraryFile, compilers: new Map([[Platform.PLATFORM_WEBGPU, session => new CjsFxEffectCompilerWebGPU(session)]]),
            defines: [ new Macro("PLATFORM", GetPlatformIdString(Platform.PLATFORM_WEBGPU)), new Macro("SHADERMODEL", "5") ]
        });
        assert.deepEqual(result.messages, []);
        compiled.set(name, result.bytes);
    }
    const result = readEffectFixture(new Tr2EffectRes(), compiled.get(name));
    result._isGood = true;
    result._isPrepared = true;
    return result;
}

/** A character whose one opaque batch draws a triangle with the skin entry. */
function character(material)
{
    const geometry = new TriGeometryRes();
    geometry.ReadCMFFile({ meshes: [{
        decl: [{ usage: "Position", usageIndex: 0, type: "Float32", elementCount: 3, offset: 0 }],
        vertex: { position: [0, 0, 0, 1, 0, 0, 0, 1, 0] },
        indices: [{ faces: [0, 1, 2] }], areas: [{ firstElement: 0, elementCount: 1 }]
    }] });
    geometry._SetGood(true);
    return {
        GetPerObjectData() { return null; },
        GetBatches(accumulator, type)
        {
            if (type !== TriBatchType.TRIBATCHTYPE_OPAQUE) return;
            const batch = new Tr2RenderBatch();
            batch.SetMaterial(material);
            batch.renderingMode = RenderingMode.RM_OPAQUE;
            batch.topology = Topology.TOP_TRIANGLES;
            batch.instanceCount = 1;
            batch.SetGeometrySource(geometry, 0, 0, 1, false, geometry.GetMeshLod__LodIndex(0, 0));
            accumulator.Commit(batch);
        }
    };
}

test("the heat pass draws a skin batch through the red heat effect's pixel stage into its target, published as ThermalHeatMap", async t =>
{
    const fallback = new StubResMan();
    const resMan = composeStubResMan((path, request) => (path.includes("/cjs/thermal/") || path.includes("/cjs/interior/")) ? resource(path) : fallback.GetResource(path, request));
    SetEffectPathDefaults({ platformName: "webgpu", quality: "high" });
    const thermal = new TnyThermalHelper();
    // Registered at construction, before any heat pass, so the palette finds it when it maps its passes.
    const early = Tr2VariableStore.globalStore().FindVariable("ThermalHeatMap");
    assert.ok(early, "ThermalHeatMap is registered at construction");
    assert.equal(early.GetValue(), thermal._reference, "through the helper's reference");
    assert.equal(await thermal.loading, true, thermal.error ? thermal.error.stack : undefined);
    const skin = new Tr2Effect();
    skin.effectFilePath = SKIN;
    skin.Initialize();
    await blue.resMan.Ready(skin.effectResource);
    skin.RebuildCachedData();
    assert.ok(skin.GetShaderStateInterface(), "the skin entry compiled");

    const context = MainStubContext();
    const al = context.GetRenderContextAL();
    al.BeginScene();
    const target = new Tr2RenderTarget();
    target.Create(64, 48, 1, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM, 1, 0, 0, TextureType.TEX_TYPE_2D, context);
    const previousDevice = trinity.device;
    trinity.device = new TriDevice();
    const driver = new EveSpaceSceneRenderDriver();
    driver.scene = new EveSpaceScene();
    driver.scene.display = false;
    driver.view = new TriView();
    driver.projection = new TriProjection();
    driver.antiAliasingQuality = EveSpaceSceneRenderDriver.AntiAliasingQuality.Disabled;
    driver.sceneOverlay = thermal;
    const step = new Tr2StepExecuteRenderNode();
    step.node = driver;
    step.destinationTarget = target;
    step.clearTargetOnFailure = false;
    const job = new TriRenderJob();
    job.steps.push(step);
    t.after(() => { thermal.Destruct(); skin.Destruct(); driver.Destruct(); target.Destroy(); Tr2Renderer.shutdown(); resMan.restore(); SetEffectPathDefaults(null); trinity.device = previousDevice; });

    thermal.characters.add(character(skin));
    const overrides = [];
    const shader = skin.GetShaderStateInterface();
    const apply = shader.ApplyShaderOverride.bind(shader);
    t.mock.method(shader, "ApplyShaderOverride", (technique, pass, overrideShader, overridePass, renderContext) =>
    {
        overrides.push(overrideShader);
        return apply(technique, pass, overrideShader, overridePass, renderContext);
    });
    const clears = [];
    const clear = al.Clear.bind(al);
    t.mock.method(al, "Clear", options =>
    {
        // The driver clears colour and depth; the heat pass clears colour only, keeping the scene depth for EQUAL.
        if (!options.clearDepth) clears.push(options);
        return clear(options);
    });

    const before = al.GetDrawCount();
    assert.equal(job.Run(1, 2, context), TriRenderJob.Status.RJ_DONE);

    assert.ok(thermal._target, "the heat target exists");
    assert.equal(thermal._target.GetFormat(), PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM);
    assert.deepEqual(clears, [ { clearColor: true, color: [ 0, 0, 0, 0 ] } ], "cleared to cold, colour only");
    assert.deepEqual(overrides, [ thermal._effects[0].GetShaderStateInterface() ], "the skin batch's program takes the red heat effect's pixel stage");
    assert.ok(al.GetDrawCount() > before, "the heat pass draws");
    const published = Tr2VariableStore.globalStore().FindVariable("ThermalHeatMap");
    assert.ok(published, "ThermalHeatMap is published");
    // The reference holds its own copy of the texture handle, as the driver's DepthMap reference does.
    assert.deepEqual(published.GetValue().GetTexture(), thermal._target.GetTexture(), "it publishes the heat target's texture");
});
