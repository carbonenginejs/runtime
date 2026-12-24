// The avatar's cloth build on shipped content: a female avatar puts on skirtmilf01 with a cloth row naming its
// SkirtShape mesh. The edit makes a cloth actor in the garment's slot, the model stops drawing the mesh, the bake packs
// the helper weights, the avatar shows the actor as clothMeshes, and the interior scene's update and the decal list
// draw it. The cloth mesh's area effects take the CLOTH_JOINTS_RING option.
import test from "node:test";
import assert from "node:assert/strict";
import {
    CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, CjsCharacterDataCloth, Tr2ClothingActor, Tr2InteriorScene
} from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import { TriBatchType } from "../../../npm/dist/global/consts/graphics/index.js";
import { TriGrannyRes } from "../../../npm/dist/trinity/resources/geometry/granny/TriGrannyRes.js";
import { Tr2VisibilityResults } from "../../../npm/dist/trinity/core/context/Tr2VisibilityResults/Tr2VisibilityResults.js";
import { TriRenderBatchAccumulator } from "../../../npm/dist/trinity/core/batch/TriRenderBatch/TriRenderBatchAccumulator.js";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

await blue.desMan.Initialize(blue);
const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;
const SECOND = 10000000, FRAME = SECOND / 30;
const SKIRT = "res:/graphics/character/female/paperdoll/bottomouter/skirtmilf01/skirtmilf01.black";

/** Blue's services reading the character content from tools-core, for one test. */
async function Content(t)
{
    const index = (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(index.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: path => resources.Read(path) } });
    await configureResourceManager(resMan);
    const previous = { paths: blue.paths, resMan: blue.resMan };
    Object.assign(blue, { paths, resMan });
    t.after(() =>
    {
        Object.assign(blue, previous);
        resMan.Clear();
    });
    CjsAvatarFactory.registerObjectBuilders(resMan);
}

/** Carbon's stub backend on the main-thread context and a device holding one `Tr2RenderJobs`. */
function Device(t)
{
    const oldResources = TriDevice.resources._resourcesRegistered, oldGenerations = TriDevice.resources._registeredGenerations;
    const previousActiveTime = TriDevice.activeTime, previousDevice = trinity.device;
    const context = Tr2RenderContext_GetMainThreadRenderContext(), previousAL = context.GetRenderContextAL();
    TriDevice.resources._resourcesRegistered = [];
    TriDevice.resources._registeredGenerations = [];
    TriDevice.activeTime = 1000 * SECOND;
    const al = new Tr2RenderContextALStub();
    al.CreateDevice({ mode: { width: 64, height: 64 } });
    context.SetRenderContextAL(al);
    t.mock.method(Tr2Renderer, "IsResourceCreationAllowed", () => true);
    Tr2Renderer.prepareDeviceResources();
    const jobs = new Tr2RenderJobs(), device = new TriDevice();
    device.SetRenderJobs(jobs);
    trinity.device = device;
    t.after(() =>
    {
        trinity.device = previousDevice;
        context.SetRenderContextAL(previousAL);
        TriDevice.activeTime = previousActiveTime;
        TriDevice.resources._resourcesRegistered = oldResources;
        TriDevice.resources._registeredGenerations = oldGenerations;
    });
    return { device, context, jobs };
}

/** A controller over the shipped catalogue with one cloth row: skirtmilf01's SkirtShape. */
function Controller()
{
    const mgr = new CjsAvatarDataMgr();
    const data = CjsAvatarDataMgr.shippedData();
    data.generic.cloth.Append(Object.assign(new CjsCharacterDataCloth(), { model: SKIRT, mesh: "SkirtShape" }));
    assert.equal(mgr.SetData(data), true);
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    const controller = new CjsAvatarController();
    controller.SetFactory(factory);
    return { controller, factory, mgr };
}

/** The female bottomOuter option whose model is skirtmilf01. */
async function SkirtOption(mgr)
{
    const root = mgr.GetGenericData().sexes.find(value => value.name === "female").root;
    const items = mgr.ListPartNames("female", "bottomOuter");
    await mgr.LoadPartData(items);
    for (const item of items)
    {
        for (const type of mgr.GetPartData(item).types)
        {
            if (mgr.GetPartModelData(root + type.partPath.toLowerCase(), type.variation).toLowerCase() === SKIRT) return CjsAvatarDataMgr.optionName(type._pdpID);
        }
    }
    throw new Error("no female bottomOuter option draws skirtmilf01");
}

/** One device tick and one frame of the render jobs (`TriDevice.Render`'s bracket). */
function RenderFrame(context, jobs)
{
    TriDevice.resources._PreparePendingResources();
    Tr2Renderer.BeginFrame();
    Tr2Renderer.BeginRenderContext();
    try { jobs.Run(0, 0, context); }
    finally
    {
        Tr2Renderer.EndRenderContext();
        Tr2Renderer.EndFrame();
    }
}

/** Ticks the device's preparation until the doll is good, letting loads progress between ticks. */
async function UntilGood(doll)
{
    for (let i = 0; i < 12000; i++)
    {
        TriDevice.resources._PreparePendingResources();
        if (doll.IsGood()) return;
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error("the doll never became good");
}

/** Updates the doll and renders frames until no one-off job is left. */
async function ComposeUntilDone(doll, context, jobs)
{
    for (let i = 0; i < 6000; i++)
    {
        doll.Update(0);
        RenderFrame(context, jobs);
        if (jobs.once.length === 0 && doll.marked.size === 0) return;
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error("the jobs " + jobs.once.map(job => job.name).join(", ") + " never finished");
}

/** A frame of the host's loop: the device's preparation, the scene's update, its visibility query (which puts an edit in, `SetLOD`) and the render jobs. */
async function Frame({ device, context, jobs }, scene, frame)
{
    device.animationTime = frame / 30;
    TriDevice.resources._PreparePendingResources();
    scene.Update(frame * FRAME, frame * FRAME);
    scene.VisibilityQuery(new Tr2VisibilityResults(), context);
    RenderFrame(context, jobs);
    await new Promise(resolve => setTimeout(resolve, 5));
}

test("putting on a skirt the catalogue names as cloth makes its actor, which the avatar shows and the decal list draws skinned to 60 helper joints", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const gpu = Device(t);
    const { controller, mgr } = Controller();
    const avatar = await controller.LoadDefault("female");
    t.after(() => avatar.Destruct());
    await UntilGood(avatar.GetFrontDoll());
    await ComposeUntilDone(avatar.GetFrontDoll(), gpu.context, gpu.jobs);
    const scene = new Tr2InteriorScene();
    t.after(() => scene.Destruct());
    scene.AddDynamic(avatar);
    assert.equal(avatar.clothMeshes.length, 0, "the default wears no cloth");

    const overrides = [];
    const setOverride = TriGrannyRes.prototype.SetBlendWeightOverride;
    t.mock.method(TriGrannyRes.prototype, "SetBlendWeightOverride", function (meshIx, indices, weights)
    {
        overrides.push({ meshIx, count: indices.length });
        return setOverride.call(this, meshIx, indices, weights);
    });

    await controller.SetOption("bottomOuter", await SkirtOption(mgr));
    await controller.SetEnabled("bottomOuter", true);
    let frame = 0;
    for (; frame < 2000 && avatar.clothMeshes.length === 0; ) await Frame(gpu, scene, ++frame);
    const doll = avatar.GetFrontDoll(), slot = doll.GetUpdateSlot("bottomOuter");
    assert.equal(avatar.clothMeshes.length, 1, "the edit, put in, shows the doll's cloth actor: pending " + doll.IsUpdatePending()
        + ", good " + doll.IsUpdateGood() + ", composed " + doll.IsComposed() + ", actors in the slot "
        + (slot === null ? "no slot" : slot.built.filter(item => item.constructor === Tr2ClothingActor).length)
        + ", part " + JSON.stringify(controller.GetDefinition().GetPart("bottomOuter")) + ", slots " + doll.GetUpdateSlotNames().join(" ")
        + ", rules " + (doll.build ? doll.build.rules.parts.join(" ") : "none"));

    const actor = avatar.clothMeshes[0];
    assert.equal(actor.constructor, Tr2ClothingActor);
    const mesh = actor.GetMesh();
    assert.equal(mesh.name, "SkirtShape");
    assert.equal(mesh.display, false, "the model no longer draws the cloth mesh");
    assert.ok(Array.from(avatar.visualModel.GetMeshes()).includes(mesh), "it stays in the model, so the morph step bakes it");
    // Every area's effect takes the bone ring permutation, which the V5 entries declare and the interior scene's shipped
    // effects, drawn here, do not; the decal list below still draws the skirt with them.
    const areas = Array.from(mesh.GetAllAreas());
    assert.ok(areas.length >= 1);
    for (const area of areas) assert.equal(area.effect.GetOption("CLOTH_JOINTS"), "CLOTH_JOINTS_RING", `${area.name}'s effect`);
    assert.equal(actor.clothingRes.IsLoading(), false, "the factory had its cloth prepared before the build");
    assert.ok(overrides.some(entry => entry.count === 4 * actor.clothingRes.GetAsset().vertexCount), "the bake packed the helper weights");

    for (let i = 0; i < 5; i++) await Frame(gpu, scene, ++frame);
    const garment = actor.GetApexRenderable();
    assert.notEqual(garment, null, "the interior scene's update made the garment");
    assert.equal(actor.isInScene, true);
    assert.equal(garment.mesh, mesh);

    // The decal list draws the skirt's area with the actor's helper joints; the opaque list leaves it to the actor.
    const committed = type =>
    {
        const accumulator = new TriRenderBatchAccumulator().SetTriPoolAllocator(gpu.context.GetTriPoolAllocator());
        avatar.GetBatches(accumulator, type, avatar.GetPerObjectData(accumulator), 0);
        return Array.from(accumulator.GetBatches());
    };
    const decalBatches = committed(TriBatchType.TRIBATCHTYPE_DECAL);
    const garmentData = new Set(garment.areaData.values());
    const decal = decalBatches.filter(batch => garmentData.has(batch.objectData));
    assert.ok(decal.length >= 1, "a decal batch draws the skirt with the garment's area data");
    for (const batch of decal) assert.equal(batch.objectData.GetJointCount(), 60, "skinned to the 60 helper joints");
    assert.ok(committed(TriBatchType.TRIBATCHTYPE_OPAQUE).every(batch => !garmentData.has(batch.objectData)), "no opaque batch draws the cloth mesh");
});
