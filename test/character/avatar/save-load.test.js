// Saved characters (character plan, Rules: an edit's result equals a fresh build of the same definition): a character
// edited as a user edits one in the panel, every kind of value at once (an option, a palette, a colour, a tuck state, a
// weight, a Shape control and morphs, on skin, hair, eyes, makeup and clothes), gives values (`CjsAvatarDefinition.
// GetValues`) that survive JSON and load back (`CjsAvatarController.LoadValues`) into a definition giving equal values,
// and the loaded doll composes the same layers and effect values as the edited one. A game recipe's character does the
// same.
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads through tools-core's service
// and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service
// calls latest.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarCompositor, CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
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
    const previous = installBlueServices({ paths, resMan }, false);
    t.after(() =>
    {
        installBlueServices(previous, previous.running);
        resMan.Clear();
    });
    CjsAvatarFactory.registerObjectBuilders(resMan);
    return resMan;
}

/** Carbon's stub backend on the main-thread context and a device holding one `Tr2RenderJobs` (the edit-inplace test's). */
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


/** A list's entry after the one chosen, or its first; "" for an empty list. */
function Another(names, current, step = 1)
{
    const others = names.filter(name => name !== "" && name !== current);
    return others.length === 0 ? "" : others[Math.min(step, others.length) - 1];
}

/**
 * A panel user's edits of one part, through the controller's doors as the panel calls them: worn, another option,
 * another listed palette, the second tuck state and a colour in its first area, where the part type has them.
 * @returns {Promise<object>} What was set.
 */
async function EditPart(controller, name, colour)
{
    const done = { name };
    const part = controller.GetDefinition().GetPart(name);
    if (part === null || !part.enabled) await controller.SetEnabled(name, true);
    await controller.LoadOptionData(name);
    const option = Another(controller.ListOptionNames(name), controller.GetDefinition().GetPart(name).option);
    if (option !== "") { await controller.SetOption(name, option); done.option = option; }

    const current = controller.GetDefinition().GetPart(name);
    const palettes = controller.GetPaletteListData(name, current.option).map(entry => entry.path);
    const palette = Another(palettes, current.palette, 2);
    if (palette !== "") { await controller.SetPalette(name, palette); done.palette = palette; }
    if (controller.ListTuckStateNames(name, current.option).length > 1) { await controller.SetTuck(name, 1); done.tuck = 1; }
    const areas = controller.GetOptionColorAreaData(name, current.option);
    if (colour !== null && areas.length > 0) { controller.SetColor(name, areas[0], colour); done.colour = areas[0]; }
    return done;
}

/** Ticks the shown doll until its pending update is in and it has composed. */
async function Settled(device, avatar, context, jobs)
{
    await Commit(device, avatar.GetFrontDoll());
    await ComposeUntilDone(avatar.GetFrontDoll(), context, jobs);
}

/** Loads values into a new controller and asserts its definition and doll equal the source's. */
async function AssertLoadsBack(t, device, context, jobs, controller, doll, label)
{
    const values = controller.GetDefinition().GetValues();
    const stored = JSON.parse(JSON.stringify(values));
    assert.deepEqual(stored, values, label + ": the values survive JSON");

    const second = Controller(), avatar = await second.controller.LoadValues(stored);
    t.after(() => avatar.Destruct());
    assert.deepEqual(second.controller.GetDefinition().GetValues(), values, label + ": the loaded definition gives equal values");
    const loaded = avatar.GetFrontDoll();
    await UntilGood(device, loaded);
    await ComposeUntilDone(loaded, context, jobs);
    assert.deepEqual(Array.from(loaded._slots.keys()).sort(), Array.from(doll._slots.keys()).sort(), label + ": the same slots");
    assert.ok(CjsAvatarCompositor.sameValue(Object.fromEntries(LayersByOutput(loaded)), Object.fromEntries(LayersByOutput(doll))), label + ": the same layers");
    assert.deepEqual(EffectValues(loaded), EffectValues(doll), label + ": the same effect values");
}

test("a character edited in every kind of value loads back from its values as the same character", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, context, jobs } = Device(t);

    for (const sex of [ "female", "male" ])
    {
        const { controller } = Controller();
        const avatar = await controller.LoadDefault(sex);
        t.after(() => avatar.Destruct());
        await UntilGood(device, avatar.GetFrontDoll());
        await ComposeUntilDone(avatar.GetFrontDoll(), context, jobs);

        const edits = [];
        edits.push(await EditPart(controller, "skin", [ 0.8, 0.45, 0.35, 1 ]));
        edits.push(await EditPart(controller, "hair", [ 0.15, 0.55, 0.3, 1 ]));
        edits.push(await EditPart(controller, "eyes", null));
        edits.push(await EditPart(controller, "lipstick", [ 0.7, 0.1, 0.2, 1 ]));
        edits.push(await EditPart(controller, "eyeshadow", null));
        controller.SetWeight("eyeshadow", 0.45);
        for (const name of [ "topMiddle", "bottomOuter", "feet" ]) edits.push(await EditPart(controller, name, null));
        controller.SetSculptControl(controller.GetSculptControlData()[0].name, 0.7);
        const morphs = controller.ListMorphNames("face").slice(0, 3);
        controller.SetSculpt({ [morphs[0]]: 0.6, [morphs[1]]: -0.4, [morphs[2]]: 0.3 });
        await Settled(device, avatar, context, jobs);
        t.diagnostic(sex + " edits: " + JSON.stringify(edits));

        await AssertLoadsBack(t, device, context, jobs, controller, avatar.GetFrontDoll(), sex);
    }
});

test("a game recipe's character, edited, loads back from its values as the same character", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, context, jobs } = Device(t);

    for (const sex of [ "female", "male" ])
    {
        const { controller } = Controller();
        const path = Array.from(blue.paths.Filter(CjsAvatarFactory.recipeConfiguration.match)).find(value => value.endsWith("/" + RECIPES[sex]));
        assert.ok(path !== undefined, sex + ": the recipe " + RECIPES[sex] + " is shipped");
        const avatar = await controller.Load(path);
        t.after(() => avatar.Destruct());
        await UntilGood(device, avatar.GetFrontDoll());
        await ComposeUntilDone(avatar.GetFrontDoll(), context, jobs);
        await AssertLoadsBack(t, device, context, jobs, controller, avatar.GetFrontDoll(), sex + " recipe");

        // A recipe's hair, in its own colours, given another palette.
        await EditPart(controller, "hair", null);
        await Settled(device, avatar, context, jobs);
        await AssertLoadsBack(t, device, context, jobs, controller, avatar.GetFrontDoll(), sex + " recipe, hair edited");
    }
});

test("an outfit edit drops the recipe's utility shapes: the boots' shin tuck goes with the boots, and the values no longer save it", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, context, jobs } = Device(t);
    const { controller, factory } = Controller();
    const path = Array.from(blue.paths.Filter(CjsAvatarFactory.recipeConfiguration.match)).find(value => value.endsWith("/deteisfemaleclothing.prs"));
    assert.ok(path !== undefined, "the recipe deteisfemaleclothing.prs is shipped");
    const avatar = await controller.Load(path, "female");
    t.after(() => avatar.Destruct());
    await UntilGood(device, avatar.GetFrontDoll());
    await ComposeUntilDone(avatar.GetFrontDoll(), context, jobs);

    const shapes = () => controller.GetDefinition().modifiers.filter(modifier => factory.HasRecipeShapeData(modifier)).map(modifier => modifier.path.toLowerCase());
    const weight = name => { const found = controller.GetFittingWeightData().find(entry => entry.name === name); return found === undefined ? undefined : found.weight; };
    const kept = shapes();
    assert.ok(kept.some(value => value.endsWith("/pantstuckshinshape")), "the recipe keeps its boots' shin tuck: " + kept.join(" "));
    assert.equal(weight("pantstuckshinshape"), 1, "and the fitting applies it");
    const others = controller.GetDefinition().modifiers.length - kept.length;

    // A value edit keeps them.
    controller.SetWeight("feet", 0.5);
    await Settled(device, avatar, context, jobs);
    assert.deepEqual(shapes(), kept, "a weight edit keeps the recipe's utility shapes");

    // Shoes for the boots: an outfit edit drops them, once, and keeps the recipe's other entries.
    await controller.LoadOptionData("feet");
    const shoe = controller.ListOptionNames("feet").find(name => name.startsWith("shoesengf01"));
    assert.ok(shoe !== undefined, "the catalogue offers the shoes");
    await controller.SetOption("feet", shoe);
    await Settled(device, avatar, context, jobs);
    assert.deepEqual(shapes(), [], "the outfit edit drops the recipe's utility shapes");
    assert.equal(controller.GetDefinition().modifiers.length, others, "and keeps its other entries");
    assert.equal(weight("pantstuckshinshape"), undefined, "the shoes raise no trouser hem");
    assert.ok(!controller.GetDefinition().GetValues().modifiers.some(modifier => factory.HasRecipeShapeData(modifier)), "the values save none");
    await AssertLoadsBack(t, device, context, jobs, controller, avatar.GetFrontDoll(), "deteis recipe, feet swapped");
});
