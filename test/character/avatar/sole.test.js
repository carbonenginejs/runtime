// The sole (`CjsAvatarBuildSole`, `CjsAvatar._ApplySole`): a feet item with a `feetSoles` row lifts the body by its
// lift and tips the feet by its pitch through the animation updater's bone offsets (Carbon's GrannyBoneOffset), the
// toes turned back as far; taking the shoes off clears the offsets.
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads through tools-core's service
// and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service
// calls latest.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import { CjsDataVector2 } from "../../../npm/dist/global/index.js";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;
const skip = resources.skip ?? false;

const SECOND = 10000000;

let index = null;

/** Blue's services reading the character content from tools-core, for one test (the edit-inplace test's). */
async function Content(t)
{
    index ??= (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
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
    return resMan;
}

/** Carbon's stub backend on the main-thread context and a device holding one `Tr2RenderJobs` (the edit-inplace test's). */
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

    const jobs = new Tr2RenderJobs();
    const device = new TriDevice();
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

/** Ticks the device's preparation until the doll is good, letting loads progress between ticks. */
async function UntilGood(device, doll)
{
    for (let i = 0; i < 12000; i++)
    {
        TriDevice.resources._PreparePendingResources();
        if (doll.IsGood()) return i;
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error("the doll never became good");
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
/** Puts the doll's pending edit in once it is ready (`CjsAvatar.SetLOD`). */
async function Commit(device, avatar, context, jobs)
{
    const doll = avatar.GetFrontDoll();
    for (let i = 0; i < 12000 && doll.IsUpdatePending(); i++)
    {
        TriDevice.resources._PreparePendingResources();
        doll.Update(0);
        RenderFrame(context, jobs);
        avatar.SetLOD({});
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    assert.equal(doll.IsUpdatePending(), false, "the edit is put in");
}

/** The rotation angle, in degrees, a bone offset holds, and its translation. */
function Offset(avatar, bone)
{
    const m = avatar.animationUpdater.boneOffset._transforms.get(bone);
    if (m === undefined) return null;
    const trace = m[0] + m[5] + m[10];
    return { degrees: Math.acos(Math.max(-1, Math.min(1, (trace - 1) / 2))) * 180 / Math.PI, translation: [ m[12], m[13], m[14] ] };
}

test("a heeled shoe lifts the hips and tips the feet through the bone offsets; off clears them, on sets them again", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, context, jobs } = Device(t);

    // The first shoes the female catalogue lists, read from a first load.
    const first = Controller();
    const plain = await first.controller.LoadDefault("female");
    t.after(() => plain.Destruct());
    await first.controller.LoadOptionData("feet");
    const option = first.controller.ListOptionNames("feet")[0];

    // A catalogue with a row for them.
    const { controller, mgr } = Controller();
    const row = new CjsDataVector2();
    // A row names the item folder: the option less its variation (`bootsaf01_amarr` is the item `bootsaf01`).
    row.name = "feet/" + option.replace(/_[^_]*$/u, "");
    row.value[0] = 0.08;
    row.value[1] = 20;
    mgr.GetGenericData().feetSoles.push(row);
    const avatar = await controller.LoadDefault("female");
    t.after(() => avatar.Destruct());
    await UntilGood(device, avatar.GetFrontDoll());
    avatar.PrePhysicsUpdate(0);
    assert.equal(avatar.animationUpdater.boneOffset.HaveTransforms(), false, "no shoes, no offset");

    const check = label =>
    {
        avatar.PrePhysicsUpdate(0);
        const hips = Offset(avatar, "Hips"), left = Offset(avatar, "LeftFoot"), right = Offset(avatar, "RightFoot"), toe = Offset(avatar, "RightToeBase");
        assert.ok(hips !== null && Math.abs(hips.translation[1] - 0.08) < 1e-6 && hips.degrees < 1e-3, label + ": the hips lift by the sole");
        assert.ok(Math.abs(left.degrees - 20) < 1e-3 && Math.abs(right.degrees - 20) < 1e-3, label + ": the feet tip by the heel");
        assert.ok(Math.abs(toe.degrees - 20) < 1e-3, label + ": the toes turn back as far");
        t.diagnostic(label + ": " + row.name + ", hips " + hips.translation.map(v => v.toFixed(3)).join(",") + ", foot " + left.degrees.toFixed(2) + " degrees");
    };
    await controller.LoadOptionData("feet");
    await controller.SetOption("feet", option);
    await controller.SetEnabled("feet", true);
    await Commit(device, avatar, context, jobs);
    check("put on");

    await controller.SetEnabled("feet", false);
    await Commit(device, avatar, context, jobs);
    avatar.PrePhysicsUpdate(0);
    assert.equal(avatar.animationUpdater.boneOffset.HaveTransforms(), false, "no shoes, no offset");

    await controller.SetEnabled("feet", true);
    await Commit(device, avatar, context, jobs);
    check("worn again");
});
