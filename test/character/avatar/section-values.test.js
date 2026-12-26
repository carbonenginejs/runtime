// Outfits (a section map heading's parts, `CjsAvatarController.GetSectionValues`, `LoadSectionValues` and
// `SetSectionValues`): a game recipe's outfit, the parts under the catalogue's "clothes" heading, taken through JSON onto the sex's default
// character replaces that character's clothes and nothing else (its skin, hair, eyes, makeup, scale and modifiers stay),
// and the character builds with it.
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads through tools-core's service
// and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service
// calls latest.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarCompositor, CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;
const skip = resources.skip ?? false;

const SECOND = 10000000;

/** The game recipes the browser check loads first, by sex (the recipe-palette test's). */
const RECIPES = { female: "achurafemaleclothing.prs", male: "achuramaleclothing.prs" };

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


test("the clothes heading lists the outfit's part types; a heading the map lacks lists none", { skip }, () =>
{
    const { factory } = Controller();
    assert.deepEqual(factory.GetSectionPartTypes("clothes"), [ "outer", "topOuter", "topMiddle", "bottomOuter", "bottomMiddle", "feet", "glasses", "topUnderwear", "bottomUnderwear" ]);
    assert.deepEqual(factory.GetSectionPartTypes("hairAndHeadwear"), [ "hair", "eyebrows", "beard", "mask" ]);
    assert.deepEqual(factory.GetSectionPartTypes("noSuchHeading"), []);
});

test("a game recipe's outfit loads onto the default character, replacing its clothes and keeping everything else", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, context, jobs } = Device(t);

    for (const sex of [ "female", "male" ])
    {
        const dressed = Controller();
        const path = Array.from(blue.paths.Filter(CjsAvatarFactory.recipeConfiguration.match)).find(value => value.endsWith("/" + RECIPES[sex]));
        const source = await dressed.controller.Load(path);
        t.after(() => source.Destruct());
        const outfit = JSON.parse(JSON.stringify(dressed.controller.GetSectionValues("clothes")));
        assert.ok(Object.keys(outfit).length > 1, sex + ": the recipe wears clothes");
        const clothes = dressed.factory.GetSectionPartTypes("clothes");
        for (const name of Object.keys(outfit)) assert.ok(clothes.includes(name), sex + ": " + name + " is under the heading");

        const plain = Controller();
        const first = await plain.controller.LoadDefault(sex);
        t.after(() => first.Destruct());
        const before = plain.controller.GetDefinition().GetValues();
        const avatar = await plain.controller.LoadSectionValues("clothes", outfit);
        t.after(() => avatar.Destruct());
        await UntilGood(device, avatar.GetFrontDoll());
        await ComposeUntilDone(avatar.GetFrontDoll(), context, jobs);

        const after = plain.controller.GetDefinition().GetValues();
        assert.deepEqual(plain.controller.GetSectionValues("clothes"), outfit, sex + ": the outfit is worn as saved");
        for (const name of clothes) if (!Object.hasOwn(outfit, name)) assert.ok(!Object.hasOwn(after.parts, name), sex + ": " + name + " the outfit lacks is taken off");
        for (const name of Object.keys(before.parts)) if (!clothes.includes(name)) assert.deepEqual(after.parts[name], before.parts[name], sex + ": " + name + " stays");
        assert.equal(after.scale, before.scale, sex + ": the scale stays");
        assert.deepEqual(after.modifiers, before.modifiers, sex + ": the modifiers stay");
        t.diagnostic(sex + ": outfit " + Object.keys(outfit).map(name => name + "=" + outfit[name].option).join(", "));
    }
});

test("a game recipe's outfit set in place on the default character keeps its avatar, wears the outfit and takes off the rest", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, context, jobs } = Device(t);

    for (const sex of [ "female", "male" ])
    {
        const dressed = Controller();
        const path = Array.from(blue.paths.Filter(CjsAvatarFactory.recipeConfiguration.match)).find(value => value.endsWith("/" + RECIPES[sex]));
        const source = await dressed.controller.Load(path);
        t.after(() => source.Destruct());
        const outfit = JSON.parse(JSON.stringify(dressed.controller.GetSectionValues("clothes")));

        const plain = Controller();
        const avatar = await plain.controller.LoadDefault(sex);
        t.after(() => avatar.Destruct());
        const before = plain.controller.GetDefinition().GetValues();
        await plain.controller.SetSectionValues("clothes", outfit);
        assert.equal(plain.controller.GetAvatar(), avatar, sex + ": the avatar stays");
        await UntilGood(device, avatar.GetFrontDoll());
        await ComposeUntilDone(avatar.GetFrontDoll(), context, jobs);

        const after = plain.controller.GetDefinition().GetValues(), clothes = plain.factory.GetSectionPartTypes("clothes");
        for (const name of Object.keys(outfit))
        {
            assert.equal(after.parts[name].option, outfit[name].option, sex + ": " + name + " wears the saved option");
            assert.deepEqual(after.parts[name].palette, outfit[name].palette, sex + ": " + name + " keeps the saved palette");
        }
        for (const name of clothes)
        {
            const part = plain.controller.GetDefinition().GetPart(name);
            if (!Object.hasOwn(outfit, name) && part !== null) assert.ok(!part.enabled || !part.overridable, sex + ": " + name + " the outfit lacks is taken off");
        }
        for (const name of Object.keys(before.parts)) if (!clothes.includes(name)) assert.deepEqual(after.parts[name], before.parts[name], sex + ": " + name + " stays");
    }
});
