// The foundation's own models (`CjsAvatarRules.foundationShown`): the generic head and the brow carrier are hidden while
// a drawn part occludes their part folder or a folder above it. The Triglavian vanguard outers (`outer/vanguardf01`,
// `outer/vanguardm01`, and the variations that take their metadata) occlude `head`: their hood carries its own face
// piece, so the generic head's skin, eyes, lashes, teeth and eye-wet draw no mesh; the variations that author their own
// metadata and bring a mask instead (the `_tg_lp` and `_tg_pvp_arena` types) occlude no head.
// A face paint occludes `accessories/browbase`, the brow carrier's folder. An edit that puts the item on or takes it off shows or hides the model again through the same path, and the doll builds its slot again.
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads through tools-core's service
// and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service
// calls latest.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, CjsAvatarPart } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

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

/** Carbon's stub backend on the main-thread context and a device holding one `Tr2RenderJobs` (the build test's). */
function Device(t)
{
    const oldResources = TriDevice._resourcesRegistered, oldGenerations = TriDevice._registeredGenerations, previousDevice = trinity.device;
    const context = Tr2RenderContext_GetMainThreadRenderContext(), previousAL = context.GetRenderContextAL();
    TriDevice._resourcesRegistered = [];
    TriDevice._registeredGenerations = [];

    const al = new Tr2RenderContextALStub();
    al.CreateDevice({ mode: { width: 64, height: 64 } });
    context.SetRenderContextAL(al);
    t.mock.method(Tr2Renderer, "IsResourceCreationAllowed", () => true);
    Tr2Renderer.prepareDeviceResources();

    const device = new TriDevice();
    device.SetRenderJobs(new Tr2RenderJobs());
    trinity.device = device;
    t.after(() =>
    {
        trinity.device = previousDevice;
        context.SetRenderContextAL(previousAL);
        TriDevice._resourcesRegistered = oldResources;
        TriDevice._registeredGenerations = oldGenerations;
    });
    return device;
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

/** Puts a doll's pending update in once its slots are good, ticking the device's preparation between asks. */
async function Commit(device, doll)
{
    for (let i = 0; i < 12000; i++)
    {
        device._PreparePendingResources();
        if (!doll.IsUpdatePending()) return;
        if (doll.IsUpdateGood())
        {
            doll.CommitUpdate();
            return;
        }
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error("the update never became good");
}

/** The doll's meshes of one of the foundation's models (`rules.head` or `rules.brow`), by its folder in their geometry. */
function MeshesOf(doll, model)
{
    return doll.model.GetMeshes().filter(mesh => mesh.geometryResPath.toLowerCase().includes("/" + model.path + "/"));
}

/** Puts an option of a part type on through the controller, and the update in. */
async function Wear(controller, device, doll, partTypeName, option)
{
    await controller.SetEnabled(partTypeName, true);
    await Commit(device, doll);
    await controller.SetOption(partTypeName, option);
    await Commit(device, doll);
}

test("only an outer that occludes the head hides the generic head and the brow carrier, both sexes", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    Device(t);
    for (const [ sex, vanguard ] of [ [ "female", "vanguardf01" ], [ "male", "vanguardm01" ] ])
    {
        const { controller, factory } = Controller();
        const avatar = await controller.LoadDefault(sex);
        t.after(() => avatar.Destruct());
        const definition = controller.GetDefinition();
        await controller.LoadOptionData("outer");

        // Every outer option on the default character: the head hides under exactly those that occlude it.
        const hidden = [];
        for (const option of controller.ListOptionNames("outer"))
        {
            definition.SetPart("outer", CjsGraph.from(CjsAvatarPart, { enabled: true, option }));
            await factory.LoadRecords(definition);
            const rules = factory.ApplyRules(definition);
            assert.equal(rules.brow.shown, rules.head.shown, sex + " " + option + ": the brow carrier goes with the head");
            if (!rules.head.shown) hidden.push(option);
        }
        t.diagnostic(sex + ": the head hides under " + hidden.join(", "));
        // The variations without metadata of their own (v1 to v4) take the item's; v5 to v7 author theirs, with a mask.
        assert.ok(hidden.includes(vanguard + "_tg") && hidden.every(name => name.startsWith(vanguard + "_")), sex + ": only the vanguard occludes the head");
        assert.equal(hidden.some(name => name.startsWith(vanguard + "_tg_")), false, sex + ": not the vanguard variations that bring a mask");
    }
});

test("putting the vanguard outer on hides every head mesh and the brows, and taking it off draws them again", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);
    for (const [ sex, option ] of [ [ "female", "vanguardf01_tg" ], [ "male", "vanguardm01_tg" ] ])
    {
        const { controller } = Controller();
        const avatar = await controller.LoadDefault(sex);
        t.after(() => avatar.Destruct());
        const doll = avatar.GetFrontDoll();
        await Commit(device, doll);
        const { head, brow } = doll.build.rules;
        assert.equal(head.shown && brow.shown, true, sex + ": the default draws its head and brows");
        assert.ok(MeshesOf(doll, head).length > 1 && MeshesOf(doll, head).every(mesh => mesh.display), sex + ": every head mesh draws");
        assert.ok(MeshesOf(doll, brow).length > 0 && MeshesOf(doll, brow).every(mesh => mesh.display), sex + ": the brows draw");

        await controller.LoadOptionData("outer");
        await Wear(controller, device, doll, "outer", option);
        assert.equal(doll.build.rules.head.shown, false, sex + ": the vanguard hides the head");
        assert.ok(MeshesOf(doll, head).every(mesh => !mesh.display), sex + ": no head mesh draws: skin, eyes, lashes, teeth, eye-wet");
        assert.ok(MeshesOf(doll, brow).every(mesh => !mesh.display), sex + ": nor the brows");
        assert.ok(doll.build.rules.suppressed.includes("eyebrows") && doll.build.rules.suppressed.includes("eyes"), sex + ": its makeup occlusion suppresses the eyebrows and eyes");

        await controller.SetEnabled("outer", false);
        await Commit(device, doll);
        assert.equal(doll.build.rules.head.shown && doll.build.rules.brow.shown, true, sex + ": without it the head and brows show again");
        assert.ok(MeshesOf(doll, head).length > 1 && MeshesOf(doll, head).every(mesh => mesh.display), sex + ": every head mesh draws again");
        assert.ok(MeshesOf(doll, brow).length > 0 && MeshesOf(doll, brow).every(mesh => mesh.display), sex + ": and the brows");
    }
});

test("a face paint that occludes the brow base hides the brow carrier while the head draws; taking it off draws the brows again", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);
    for (const [ sex, item ] of [ [ "female", "face_paint_f01" ], [ "male", "face_paint_m01" ] ])
    {
        const { controller } = Controller();
        const avatar = await controller.LoadDefault(sex);
        t.after(() => avatar.Destruct());
        const doll = avatar.GetFrontDoll();
        await Commit(device, doll);
        const { brow } = doll.build.rules;

        await controller.LoadOptionData("augmentations");
        const option = controller.ListOptionNames("augmentations").find(name => name.startsWith(item));
        await Wear(controller, device, doll, "augmentations", option);
        assert.equal(doll.build.rules.parts.includes("eyebrows"), true, sex + " " + option + ": the eyebrows are still worn");
        assert.equal(doll.build.rules.brow.shown, false, sex + " " + option + ": the face paint hides the brow carrier");
        assert.ok(MeshesOf(doll, brow).every(mesh => !mesh.display), sex + ": no brow mesh draws");
        assert.equal(doll.build.rules.head.shown, true, sex + ": the head still draws");

        await controller.SetEnabled("augmentations", false);
        await Commit(device, doll);
        assert.equal(doll.build.rules.brow.shown, true, sex + ": without it the brow carrier shows again");
        assert.ok(MeshesOf(doll, brow).length > 0 && MeshesOf(doll, brow).every(mesh => mesh.display), sex + ": and draws");
    }
});
