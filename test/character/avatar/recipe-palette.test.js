// A palette pick on a part a game recipe dressed in its own colours (character plan, Rules: an edit's result equals a
// fresh build of the same definition). A recipe's hair gives its own colours for every area (`customColors`) and names
// no secondary palette; a palette pick turns its own colours off (`CjsAvatarController.SetPalette`), so the areas its
// primary palette does not set are the secondary palette's. The pick gives the part the secondary palette its option
// gives it (`_GetSecondaryPalette`, the part type's `secondaryPaletteFallback`), as the same pick does on a default
// character wearing the same option; no area it drew is left to the compose effect's own constants; and the doll's
// composed layers and effect values equal a fresh build's, after the pick and after picking the first palette again.
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads through tools-core's service
// and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service
// calls latest.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarCompositor, CjsAvatarController, CjsAvatarDataMgr, CjsAvatarDoll, CjsAvatarFactory } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import * as CcpLog from "../../../npm/dist/global/logging/ccpLog.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;
const skip = resources.skip ?? false;

const SECOND = 10000000;

/** The game recipes the browser check loaded, by sex: each dresses the hair in its own colours. */
const RECIPES = { female: "achurafemaleclothing.prs", male: "achuramaleclothing.prs" };

/** The part type under test: a part type with secondary palettes. */
const HAIR = "hair";

let index = null;

/** Blue's services reading the character content from tools-core, for one test (the value-edit test's). */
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

/** Carbon's stub backend on the main-thread context and a device holding one `Tr2RenderJobs` (the value-edit test's). */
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

/** A controller over a new catalogue holding the shipped data, and its factory. */
function Controller()
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    const controller = new CjsAvatarController();
    controller.SetFactory(factory);
    return { controller, factory };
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
        if (doll.IsGood()) return;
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

/** Puts a doll's pending update in once its slots are good, as the avatar does (`CjsAvatar.SetLOD`). */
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

/** A doll's composed layers by output name, the full-colour copies left out (their outputs are texture paths). */
function LayersByOutput(doll)
{
    const outputs = new Map();
    for (const entry of doll.layers)
    {
        if (entry.output.includes(":/")) continue;
        if (!outputs.has(entry.output)) outputs.set(entry.output, []);
        outputs.get(entry.output).push(entry.layer);
    }
    return outputs;
}

/** Each composed layer's effect's constant values, by output, in layer order. */
function EffectValues(doll)
{
    const outputs = new Map();
    for (const entry of doll.layers)
    {
        if (entry.output.includes(":/")) continue;
        if (!outputs.has(entry.output)) outputs.set(entry.output, []);
        const effect = entry.effect, values = {};
        for (const parameter of effect.parameters) values[parameter.name] = Array.from(parameter.value === undefined ? [] : (typeof parameter.value === "number" ? [ parameter.value ] : parameter.value));
        for (const parameter of effect.resources) values[parameter.name] = parameter.resourcePath;
        outputs.get(entry.output).push({ path: effect.effectFilePath, values });
    }
    return outputs;
}

/**
 * The colour parameters a part's composed layers write, by output and layer: for each layer that takes colours, the
 * names of its operation's colour parameters its effect holds a value for. An area no colour sets has none, and the
 * effect draws it with its own constant.
 */
function WrittenColours(doll, name)
{
    const layers = doll.GetSlot(name).layers, written = [];
    for (const entry of doll.layers)
    {
        if (!layers.includes(entry.layer) || entry.operation.colours.length === 0) continue;
        const names = new Set(Array.from(entry.effect.parameters, parameter => parameter.name));
        written.push({ output: entry.output, colours: entry.operation.colours.filter(colour => names.has(colour)) });
    }
    return written;
}

/** Asserts a doll's composed layers and their effect values equal a fresh build's of the controller's definition. */
async function AssertFresh(t, factory, controller, doll, device, context, jobs, label)
{
    const fresh = new CjsAvatarDoll();
    t.after(() => fresh.Destruct());
    factory.BuildFromDefinition(controller.GetDefinition(), fresh);
    await UntilGood(device, fresh);
    await ComposeUntilDone(fresh, context, jobs);
    assert.ok(CjsAvatarCompositor.sameValue(Object.fromEntries(LayersByOutput(doll)), Object.fromEntries(LayersByOutput(fresh))), label + ": the layers equal a fresh build's");
    assert.deepEqual(EffectValues(doll), EffectValues(fresh), label + ": the composed effects' values equal a fresh build's");
}

/** The palette members of a part. */
function PaletteMembers(part)
{
    const { palette, secondaryPalette, colorVariation, customColors } = part;
    return { palette, secondaryPalette, colorVariation, customColors };
}

/** The palette members the same pick gives a default character of the sex wearing the option. */
async function DefaultPick(t, sex, option, palette)
{
    const { controller } = Controller();
    const avatar = await controller.LoadDefault(sex);
    t.after(() => avatar.Destruct());
    await controller.LoadOptionData(HAIR);
    await controller.SetOption(HAIR, option);
    await controller.SetEnabled(HAIR, true);
    await controller.SetPalette(HAIR, palette);
    return PaletteMembers(controller.GetDefinition().GetPart(HAIR));
}

test("a hair palette pick after a game recipe gives the hair its secondary palette, draws every area it drew, and equals a fresh build", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, context, jobs } = Device(t);
    const errors = CaptureErrors(t);

    for (const sex of [ "female", "male" ])
    {
        const path = Array.from(blue.paths.Filter(CjsAvatarFactory.recipeConfiguration.match)).find(value => value.endsWith("/" + RECIPES[sex]));
        assert.ok(path !== undefined, sex + ": the recipe " + RECIPES[sex] + " is shipped");

        const { controller, factory } = Controller();
        const avatar = await controller.Load(path);
        t.after(() => avatar.Destruct());
        const doll = avatar.GetFrontDoll();
        await UntilGood(device, doll);
        await ComposeUntilDone(doll, context, jobs);

        // As loaded: the recipe's own colours, no secondary palette; its colourised layers write every colour.
        const part = controller.GetDefinition().GetPart(HAIR), option = part.option;
        assert.ok(part.enabled && part.customColors && part.secondaryPalette === "", sex + ": the recipe dresses the hair in its own colours, with no secondary palette");
        const loaded = WrittenColours(doll, HAIR);
        assert.ok(loaded.some(entry => entry.colours.length > 1), sex + ": the hair's layers write more than one area's colour");

        // The menus, read once the definition's records are loaded, as the doors read them.
        const menu = controller.GetPaletteListData(HAIR, option), secondaries = controller.GetSecondaryPaletteListData(HAIR, option);
        const drawn = controller.GetDrawnPalette(HAIR), first = menu.find(entry => entry.paths.includes(drawn));
        const other = menu.find(entry => entry !== first);
        assert.ok(first !== undefined && other !== undefined && secondaries.length > 0, sex + ": " + option + " offers palettes and secondary palettes");

        // Another palette: the part takes its option's secondary palette, as the same pick on a default character does.
        await controller.SetPalette(HAIR, other.path);
        await Commit(device, doll);
        await ComposeUntilDone(doll, context, jobs);
        assert.equal(part.secondaryPalette, secondaries[0].path, sex + ": the pick gives the hair its option's secondary palette");
        assert.deepEqual(PaletteMembers(part), await DefaultPick(t, sex, option, other.path), sex + ": the palette members a default character's pick gives");
        assert.deepEqual(WrittenColours(doll, HAIR), loaded, sex + ": every area the hair drew still has its colour");
        await AssertFresh(t, factory, controller, doll, device, context, jobs, sex + " other palette");

        // The first palette again: the same.
        await controller.SetPalette(HAIR, first.path);
        await Commit(device, doll);
        await ComposeUntilDone(doll, context, jobs);
        assert.deepEqual(PaletteMembers(part), await DefaultPick(t, sex, option, first.path), sex + ": the first palette again, as a default character's pick");
        assert.deepEqual(WrittenColours(doll, HAIR), loaded, sex + ": the first palette again draws every area");
        await AssertFresh(t, factory, controller, doll, device, context, jobs, sex + " first palette again");
    }
    assert.deepEqual(errors.filter(line => /^Avatar/u.test(line)), [], "no avatar errors");
});
