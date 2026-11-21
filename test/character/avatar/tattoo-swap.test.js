// A tattoo through the controller's doors, driven as a frame drives it until the back doll swaps in: the projected
// layer's bake (`CjsAvatarTattooBake`) holds the doll's model in its own member, since Carbon's `Tr2SkinnedModel` is not
// an `ITr2Renderable` (Tr2SkinnedModel.h:21-25), the type of the step's `renderable` (TriStepRenderObject.h:31). Held
// in `renderable`, the back doll's keep-alive graph walk threw on every scene update, so the avatar never swapped.
//
// Headless on Carbon's stub AL, which draws no pixels: this proves the swap, not the bake's image. Game files are
// never committed (org rule): the test reads through tools-core's service and skips when it is not running
// (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import {
    CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, CjsAvatarTattooBake, Tr2InteriorScene
} from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2VisibilityResults } from "../../../npm/dist/trinity/core/context/Tr2VisibilityResults/Tr2VisibilityResults.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import * as CcpLog from "../../../npm/dist/global/logging/ccpLog.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

const SECOND = 10000000;

/** Blue ticks per frame, at 30 frames a second. */
const FRAME = SECOND / 30;

let index = null;

/** Blue's services reading the character content from tools-core, for one test (the build test's). */
async function Content(t)
{
    index ??= (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(index.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: path => resources.Read(path) } });
    await configureResourceManager(resMan);
    const previous = installBlueServices({ paths, resMan }, false);
    t.after(() =>
    {
        installBlueServices(previous, previous.running);
        resMan.Clear();
    });
    CjsAvatarFactory.registerObjectBuilders(resMan);
    return resMan;
}

/** Carbon's stub backend on the main-thread context and a device holding one `Tr2RenderJobs` (the bindings test's). */
function Device(t)
{
    const oldResources = TriDevice._resourcesRegistered, oldGenerations = TriDevice._registeredGenerations;
    const previousActiveTime = TriDevice.activeTime, previousDevice = trinity.device;
    const context = Tr2RenderContext_GetMainThreadRenderContext(), previousAL = context.GetRenderContextAL();
    TriDevice._resourcesRegistered = [];
    TriDevice._registeredGenerations = [];
    TriDevice.activeTime = 1000 * SECOND;

    const al = new Tr2RenderContextALStub();
    al.CreateDevice({ mode: { width: 64, height: 64 } });
    context.SetRenderContextAL(al);
    t.mock.method(Tr2Renderer, "IsResourceCreationAllowed", () => true);
    Tr2Renderer.prepareDeviceResources();

    const jobs = new Tr2RenderJobs();
    const device = new TriDevice();
    device.SetRenderJobs(jobs);
    trinity.device = device;
    t.after(() =>
    {
        trinity.device = previousDevice;
        context.SetRenderContextAL(previousAL);
        TriDevice.activeTime = previousActiveTime;
        TriDevice._resourcesRegistered = oldResources;
        TriDevice._registeredGenerations = oldGenerations;
    });
    return { device, context, jobs };
}

/** A controller over a new catalogue holding the shipped data, its factory and that catalogue. */
function Controller()
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    const controller = new CjsAvatarController();
    controller.SetFactory(factory);
    return { controller, factory, mgr };
}

/** Collects the error log lines raised while a test runs. */
function CaptureErrors(t)
{
    const lines = [];
    const sink = (channel, type, userData, message) => { lines.push(String(message)); };
    CcpLog.RegisterLogEcho(sink, CcpLog.LogType.LOGTYPE_ERR);
    t.after(() => CcpLog.UnregisterLogEcho(sink));
    return lines;
}

/** Ticks the device's preparation until the doll is good, letting loads progress between ticks. */
async function UntilGood(device, doll)
{
    for (let i = 0; i < 12000; i++)
    {
        device._PreparePendingResources();
        if (doll.IsGood()) return i;
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error("the doll never became good");
}

/** One device tick and one frame of the render jobs (`TriDevice.Render`'s bracket). */
function RenderFrame(context, jobs)
{
    trinity.device._PreparePendingResources();
    Tr2Renderer.BeginFrame();
    Tr2Renderer.BeginRenderContext();
    try { jobs.Run(0, 0, context); }
    finally
    {
        Tr2Renderer.EndRenderContext();
        Tr2Renderer.EndFrame();
    }
}

/** Updates the doll and renders frames until no one-off job is left. */
async function ComposeUntilDone(doll, context, jobs, limit = 6000)
{
    for (let i = 0; i < limit; i++)
    {
        doll.Update(0);
        RenderFrame(context, jobs);
        if (jobs.once.length === 0 && doll.marked.size === 0) return;
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error("the jobs " + jobs.once.map(job => job.name).join(", ") + " never finished");
}

/**
 * A frame of the host's loop: the animation clock, the device's preparation, the scene's update (each dynamic's
 * Pre/PostPhysicsUpdate), the visibility query that asks each dynamic for its LOD (`SetLOD`), then the render
 * jobs.
 * @param {{ device: TriDevice, context: *, jobs: Tr2RenderJobs }} gpu The device, context and render jobs.
 * @param {Tr2InteriorScene} scene The scene.
 * @param {number} frame The frame number.
 * @returns {Promise<void>}
 */
async function Frame({ device, context, jobs }, scene, frame)
{
    device.animationTime = frame / 30;
    device._PreparePendingResources();
    scene.Update(frame * FRAME, frame * FRAME);
    scene.VisibilityQuery(new Tr2VisibilityResults(), context);
    RenderFrame(context, jobs);
    await new Promise(resolve => setTimeout(resolve, 5));
}

/** Frames until the avatar's back doll is its front, or the limit; true when it swapped. */
async function UntilSwapped(gpu, scene, avatar, frame)
{
    const back = avatar.GetBackDoll();
    for (let i = 0; i < 3000; i++)
    {
        await Frame(gpu, scene, frame + i);
        if (avatar.GetFrontDoll() === back) return true;
    }
    return false;
}

for (const order of [ [ "enabled", "option" ], [ "option", "enabled" ] ])
{
    test("a male tattoo, " + order.join(" then ") + ": every frame updates, the back doll swaps in, and its bake is good", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
    {
        await Content(t);
        const gpu = Device(t);
        const errors = CaptureErrors(t);
        const executes = t.mock.method(CjsAvatarTattooBake.prototype, "Execute");

        const { controller } = Controller();
        const avatar = await controller.LoadDefault("male");
        t.after(() => avatar.Destruct());
        await UntilGood(gpu.device, avatar.GetFrontDoll());
        await ComposeUntilDone(avatar.GetFrontDoll(), gpu.context, gpu.jobs);
        const scene = new Tr2InteriorScene();
        t.after(() => scene.Destruct());
        scene.AddDynamic(avatar);
        let frame = 0;
        for (let i = 0; i < 3; i++) await Frame(gpu, scene, ++frame);

        await controller.LoadOptionData("tattoo");
        const option = controller.ListOptionNames("tattoo")[0];
        assert.ok(option !== undefined, "the male catalogue offers a tattoo");

        for (const door of order)
        {
            if (door === "enabled") await controller.SetEnabled("tattoo", true);
            else await controller.SetOption("tattoo", option);
            const back = avatar.GetBackDoll();
            assert.ok(back !== null, door + ": the edit built a back doll");
            let thrown = null, swapped = false;
            try { swapped = await UntilSwapped(gpu, scene, avatar, frame); }
            catch (error) { thrown = error; }
            assert.ok(thrown === null, door + ": the frames ran without a throw" + (thrown === null ? "" : ": " + thrown.message));
            assert.ok(swapped === true, door + ": the back doll swapped in within 3000 frames");
            assert.ok(avatar.GetFrontDoll() === back, door + ": the back doll is the front");
            frame += 3000;
        }

        const doll = avatar.GetFrontDoll();
        const part = controller.GetDefinition().GetPart("tattoo");
        assert.ok(part.enabled === true && part.option === option, "the definition wears the tattoo");
        const bakes = doll.layers.filter(entry => entry.bake !== null);
        assert.ok(bakes.length === 1, "one projected layer, with its bake");
        const { bake, bakeTarget } = bakes[0];
        assert.ok(bake.renderable === null, "the step's ITr2Renderable stays empty");
        assert.ok(bake.model === doll.model, "the bake draws the doll's model");
        assert.ok(bake.enabled === true, "the bake's inputs loaded");
        assert.ok(bake.effectOverride.IsGood() === true, "the bake effect is good");
        assert.ok(bakeTarget.wrappedRenderTarget.IsGood() === true, "the bake target is good");
        assert.ok(executes.mock.callCount() > 0, "the bake ran");
        assert.ok(doll.IsGood() === true && doll.IsComposed() === true, "the shown doll is good and composed");
        assert.ok(errors.length === 0, "no error logged: " + errors.slice(0, 3).join(" | "));
    });
}
