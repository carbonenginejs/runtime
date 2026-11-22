// Part edits in place on the shown doll (character plan, Rules: Edits build only what they touch): a part edit through
// the controller's doors has the avatar factory build only the slots it touches, beside the drawn ones, which draw until
// the new ones are good. The interior scene's visibility query asks the avatar for its model (`SetLOD`,
// Tr2InteriorScene.cpp:521-548); the avatar puts the edit in only once its slots are good and its outputs composed,
// posed the same frame (Tr2SkinnedObject.cpp:792-805). Every slot the edit does not touch is the same object, only the
// outputs whose layers changed compose again, into the same targets, and the doll equals a fresh build of the edited
// definition. A colour edit while one is pending joins it. The animation updater stays the avatar's and binds the new
// meshes. A sex switch is a new avatar.
//
// Driven as a frame drives it: the device prepares resources, the scene updates its dynamics, the visibility query asks
// each for its LOD, then the render jobs run (the scene's own render first, the one-off compose jobs after it,
// Tr2RenderJobs.cpp:38-69). Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads
// through tools-core's service and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import {
    CjsAvatarCompositor, CjsAvatarController, CjsAvatarDataMgr, CjsAvatarDoll, CjsAvatarFactory, CjsAvatarPart,
    Tr2InteriorScene
} from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { Tr2Mesh } from "../../../npm/dist/trinity/core/mesh/Tr2Mesh.js";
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
 * Pre/PostPhysicsUpdate), the visibility query that asks each dynamic for its LOD (`SetLOD`), then `look`, then the
 * render jobs.
 * @param {{ device: TriDevice, context: *, jobs: Tr2RenderJobs }} gpu The device, context and render jobs.
 * @param {Tr2InteriorScene} scene The scene.
 * @param {number} frame The frame number.
 * @param {() => void} [look] Reads the frame as drawn.
 * @returns {Promise<void>}
 */
async function Frame({ device, context, jobs }, scene, frame, look = () => {})
{
    device.animationTime = frame / 30;
    device._PreparePendingResources();
    scene.Update(frame * FRAME, frame * FRAME);
    scene.VisibilityQuery(new Tr2VisibilityResults(), context);
    look();
    RenderFrame(context, jobs);
    await new Promise(resolve => setTimeout(resolve, 5));
}

/** A doll's composed layers by output name, the full-colour copies left out (their outputs are texture paths). */
function LayersByOutput(doll)
{
    const outputs = {};
    for (const entry of doll.layers)
    {
        if (entry.output.includes(":/")) continue;
        (outputs[entry.output] ??= []).push(entry.layer);
    }
    return outputs;
}

/**
 * What a doll's model draws: each mesh by its geometry, index and display, and each area by its effect and what each
 * texture parameter binds, a composed output, or its sRGB copy (`publishedTargets`), by its name, else its path.
 */
function Shape(doll)
{
    const outputs = new Map(Array.from(doll.targets, ([ name, texture ]) => [ texture, "output:" + name ]));
    for (const [ name, texture ] of doll._publisher.publishedTargets) outputs.set(texture, "output:" + name);
    return doll.model.GetMeshes().map(mesh => ({
        name: mesh.name, geometry: mesh.geometryResPath, index: mesh.meshIndex, display: mesh.display,
        areas: mesh.GetAllAreas().map(area => ({
            name: area.name,
            effect: area.effect === null ? "" : area.effect.effectFilePath,
            textures: area.effect === null ? {} : Object.fromEntries(area.effect.resources.map(parameter => [ parameter.name, outputs.get(parameter.resource) ?? parameter.resourcePath ]))
        }))
    }));
}

/** The meshes among what a slot built; none for no slot. */
function Meshes(slot)
{
    return slot === null ? [] : slot.built.filter(item => CjsGraph.cast(item, Tr2Mesh) !== null);
}

/** Whether a model draws exactly the meshes listed, in order. */
function Draws(model, meshes)
{
    const drawn = model.GetMeshes();
    return drawn.length === meshes.length && meshes.every((mesh, i) => drawn[i] === mesh);
}

/** The first feet option for a sex that ships a model and, worn on the sex's default, hides a body carrier it shows. */
async function FeetHidingCarrier(factory, mgr, sex)
{
    const root = mgr.GetGenericData().sexes.find(value => value.name === sex).root;
    const items = mgr.ListPartNames(sex, "feet");
    await mgr.LoadPartData(items);
    const bare = factory.ReadDefault(sex);
    await factory.LoadRecords(bare);
    const shown = factory.ApplyRules(bare).carriers.filter(carrier => carrier.shown).map(carrier => carrier.path);
    for (const item of items)
    {
        for (const type of mgr.GetPartData(item).types)
        {
            if (mgr.GetPartModelData(root + type.partPath.toLowerCase(), type.variation) === "") continue;
            const option = CjsAvatarDataMgr.optionName(type._pdpID);
            const definition = factory.ReadDefault(sex);
            definition.SetPart("feet", CjsGraph.from(CjsAvatarPart, { enabled: true, option }));
            await factory.LoadRecords(definition);
            if (factory.ApplyRules(definition).carriers.some(carrier => !carrier.shown && shown.includes(carrier.path))) return option;
        }
    }
    throw new Error("no " + sex + " feet option hides a carrier");
}

/** A worn part with another palette its item offers that sets other colours: its part type and that palette (edit-inplace's). */
function FindPaletteEdit(factory, mgr, controller, doll)
{
    const definition = controller.GetDefinition(), generic = mgr.GetGenericData();
    const options = factory._GetOptionFolders(definition);
    for (const name of doll.build.rules.parts)
    {
        const read = factory._ReadPartSource(definition, name, generic, options, null);
        if (read.partType.archetype || read.part.customColors || read.source.palettes === null || doll.GetSlot(name) === null || doll.GetSlot(name).layers.length === 0) continue;
        const own = read.source.palettes, colorVariant = options.get(name).colorVariant;
        for (const { path } of own.palettes)
        {
            if (path === own.palette || !mgr.HasPaletteData(path)) continue;
            const other = mgr.GetPartPaletteData(read.partName, read.option, read.variation, path, "", colorVariant);
            if (other.palette === path && !CjsAvatarCompositor.sameValue(other.colors, own.colors)) return { name, palette: path };
        }
    }
    throw new Error("no worn part offers another palette");
}

/** The largest difference between two palettes of one length. */
function MaxDifference(a, b)
{
    let max = 0;
    for (let i = 0; i < a.length; i++) max = Math.max(max, Math.abs(a[i] - b[i]));
    return max;
}

/** Each named layer's bone list length and its weight-1 bones. */
function LayerBones(updater, layers)
{
    return layers.filter(layer => layer.layer !== "").map(layer =>
    {
        const animationLayer = updater.GetAnimationLayer(layer.layer);
        return { layer: layer.layer, listed: animationLayer.bones.length, weighed: animationLayer.boneMask.filter(weight => weight === 1).length };
    });
}

test("a part edit builds its slots beside the drawn ones; they draw until the new ones are good, then go in at once, equal to a fresh build; nothing else is touched", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const gpu = Device(t);
    const errors = CaptureErrors(t);
    let frame = 0;

    for (const sex of [ "female", "male" ])
    {
        const { controller, factory, mgr } = Controller();
        const avatar = await controller.LoadDefault(sex);
        t.after(() => avatar.Destruct());
        const doll = avatar.GetFrontDoll(), updater = avatar.animationUpdater;
        await UntilGood(gpu.device, doll);
        await ComposeUntilDone(doll, gpu.context, gpu.jobs);

        const scene = new Tr2InteriorScene();
        t.after(() => scene.Destruct());
        scene.AddDynamic(avatar);
        for (let i = 0; i < 3; i++) await Frame(gpu, scene, ++frame);
        assert.ok(avatar.GetFrontDoll() === doll && avatar.visualModel === doll.model);

        // The part edit: the feet's slot and the carriers it hides are built beside; the drawn doll is untouched.
        const option = await FeetHidingCarrier(factory, mgr, sex);
        assert.equal(controller.GetDefinition().GetPart("feet"), null, sex + ": the default wears no feet part");
        const model = doll.model, meshes = Array.from(model.GetMeshes()), slots = new Map(doll._slots), jobs = new Map(doll.jobs);
        const targets = new Map(doll.targets), shape = Shape(doll), layers = LayersByOutput(doll), rules = doll.build.rules;
        const records = output => doll.layers.filter(entry => entry.output === output).map(entry => entry.layer);
        const recordsBefore = new Map(Array.from(jobs.keys(), output => [ output, records(output) ]));
        await controller.SetOption("feet", option);
        await controller.SetEnabled("feet", true);
        assert.equal(controller.GetDefinition().IsDirty(), false, "the update took the flags");
        assert.ok(avatar.GetFrontDoll() === doll && doll.model === model, sex + ": the same doll and model");
        assert.ok(doll.IsUpdatePending(), sex + ": the new slots are pending");
        const feet = doll.GetUpdateSlot("feet");
        assert.ok(doll.GetSlot("feet") === null && Meshes(feet).length > 0 && Meshes(feet).every(mesh => !model.GetMeshes().includes(mesh)), sex + ": the feet's meshes are built, not drawn");
        assert.ok(Draws(model, meshes), sex + ": the drawn meshes are untouched");

        // A colour edit while the part edit is pending joins it, in place: its part keeps its slot.
        const colour = FindPaletteEdit(factory, mgr, controller, doll);
        const coloured = doll.GetSlot(colour.name);
        await controller.SetPalette(colour.name, colour.palette);
        assert.ok(doll.GetSlot(colour.name) === coloured, sex + ": a colour edit keeps its part's slot");

        // The frames until the edit is in: the old slots draw meanwhile, and no compose job runs before the new slots are good.
        let pendingFrames = 0, early = 0, committed = 0;
        for (let i = 0; i < 12000 && committed === 0; i++)
        {
            await Frame(gpu, scene, ++frame, () =>
            {
                assert.ok(avatar.visualModel === model, "the same model is shown");
                if (!doll.IsUpdatePending())
                {
                    committed = frame;
                    return;
                }
                pendingFrames++;
                assert.ok(Array.from(slots.values()).every(slot => slot.joined && slot.good), "every shown slot stays good and drawn while its replacement builds");
                assert.ok(Draws(model, meshes), "the old meshes draw while the edit is pending");
                assert.deepEqual(Shape(doll), shape, "the drawn doll draws as before while the edit is pending");
                if (!doll.IsUpdateGood() && Array.from(doll.jobs.values()).some(job => gpu.jobs.once.includes(job))) early++;
            });
        }
        assert.ok(committed > 0, sex + ": the edit went in");
        assert.ok(pendingFrames > 0, sex + ": the old slots drew while the new ones loaded");
        assert.equal(early, 0, sex + ": no output composed before the new slots were good");
        assert.ok(avatar.skinningMatrixCount > 0, sex + ": the model is bound to the rig");

        // Only the touched slots are new: the feet, the carriers whose rule entry changed, the new morph sources.
        const root = mgr.GetGenericData().sexes.find(value => value.name === sex).root;
        const flipped = new Set(doll.build.rules.carriers.filter((carrier, i) => !CjsAvatarCompositor.sameValue(carrier, rules.carriers[i]))
            .map(carrier => mgr.GetPartModelData(root + carrier.path, "")));
        assert.ok(flipped.size > 0, sex + ": the feet hide a carrier");
        for (const [ name, slot ] of slots)
        {
            if (flipped.has(name)) assert.ok(doll._slots.get(name) !== slot, sex + ": the carrier " + name + " is built again");
            else assert.ok(doll._slots.get(name) === slot, sex + ": " + name + " is the same slot");
        }
        const added = Array.from(doll._slots.keys()).filter(name => !slots.has(name));
        assert.ok(added.includes("feet") && added.every(name => name === "feet" || doll.GetMorphBake(name) !== null), sex + ": the new slots are the feet and its sources: " + added.join(", "));
        assert.ok(Array.from(targets).every(([ name, texture ]) => doll.targets.get(name) === texture), sex + ": every composed target is kept");

        // Only the outputs whose layers changed composed again, and each whose base composed again: with new effects and
        // a new job, or, where only their values changed, in their kept effects, which took the new layers
        // (`CjsAvatarCompositor.sameDrawing`).
        const after = LayersByOutput(doll), recomposed = Array.from(doll.jobs).filter(([ name, job ]) => jobs.has(name) && jobs.get(name) !== job).map(([ name ]) => name);
        const valued = Array.from(doll.jobs.keys()).filter(name => jobs.get(name) === doll.jobs.get(name)
            && !records(name).every((layer, i) => layer === recordsBefore.get(name)[i]));
        const changed = Object.keys(after).filter(name => !CjsAvatarCompositor.sameValue(after[name], layers[name]));
        for (const name of recomposed)
        {
            const reader = doll.readers.find(entry => entry.name === name);
            assert.ok(changed.includes(name) || (reader !== undefined && recomposed.includes(reader.reads)), sex + ": " + name + " composed again with its layers unchanged");
        }
        for (const name of valued) assert.ok(changed.includes(name), sex + ": " + name + " took new values with its layers unchanged");
        assert.ok(changed.every(name => !jobs.has(name) || recomposed.includes(name) || valued.includes(name)), sex + ": every output whose layers changed composed again");
        assert.ok(recomposed.length < jobs.size, sex + ": not every output composed again");

        // The shown doll equals a fresh build of the edited definition: meshes, their order, bindings, composed layers.
        const fresh = new CjsAvatarDoll();
        t.after(() => fresh.Destruct());
        factory.BuildFromDefinition(controller.GetDefinition(), fresh);
        await UntilGood(gpu.device, fresh);
        await ComposeUntilDone(fresh, gpu.context, gpu.jobs);
        assert.deepEqual(Shape(doll), Shape(fresh), sex + ": the shown model's meshes and bindings equal a fresh build's");
        assert.ok(CjsAvatarCompositor.sameValue(LayersByOutput(doll), LayersByOutput(fresh)), sex + ": its composed layers equal a fresh build's");

        // The animation carried on: the same updater, the avatar still its notify target, the bones move, every mesh bound.
        assert.ok(avatar.animationUpdater === updater, sex + ": the same updater");
        assert.ok(updater._notifyTargets.includes(avatar), sex + ": the avatar is still its updater's notify target");
        const palettes = [];
        for (let i = 0; i < 10; i++) await Frame(gpu, scene, ++frame, () => palettes.push(Float32Array.from(avatar.GetSkinningMatrices())));
        let moved = 0;
        for (let i = 1; i < palettes.length; i++) if (MaxDifference(palettes[i], palettes[i - 1]) > 1e-5) moved++;
        assert.ok(moved >= palettes.length - 2, sex + ": the bones moved in " + moved + " of " + (palettes.length - 1) + " frames");
        assert.equal(doll.model._areAllMeshesBound, true, sex + ": every mesh of the shown model is bound");

        // Two rig rebuilds: the avatar sets its layers up again each time, each bone listed once.
        const animationLayers = mgr.GetAnimationData(sex).layers, bones = LayerBones(updater, animationLayers);
        for (const { layer, listed, weighed } of bones) assert.equal(listed, weighed, sex + ": " + layer + " lists each mask bone once");
        for (let rebuild = 1; rebuild <= 2; rebuild++)
        {
            updater.RemoveCachedData(updater.grannyRes);
            assert.equal(updater.IsInitialized(), false);
            for (let i = 0; i < 3; i++) await Frame(gpu, scene, ++frame);
            assert.equal(updater.IsInitialized(), true, sex + ": the rig is built again");
            assert.deepEqual(LayerBones(updater, animationLayers), bones, sex + ": rebuild " + rebuild + " keeps each layer's bones, none twice");
        }

        scene.RemoveDynamic(avatar);
        t.diagnostic(sex + ": feet " + option + " and " + colour.name + " " + colour.palette + "; in at frame " + committed + " after " + pendingFrames
            + " pending frames; new slots " + added.length + ", carriers built again " + flipped.size + "; outputs composed again " + recomposed.length
            + " of " + jobs.size + "; meshes " + meshes.length + " then " + doll.model.GetMeshes().length);
    }
    assert.deepEqual(errors.filter(line => /^Avatar/u.test(line)), [], "no avatar errors");
});

test("a new character's parts draw as each is good: a slot not good yet is held out of the model, and once good every mesh draws in the order the build joined them", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const gpu = Device(t);
    const errors = CaptureErrors(t);
    const { controller } = Controller();
    const avatar = await controller.LoadDefault("female");
    t.after(() => avatar.Destruct());
    const doll = avatar.GetFrontDoll(), model = doll.model, built = Array.from(model.GetMeshes());
    const scene = new Tr2InteriorScene();
    t.after(() => scene.Destruct());
    scene.AddDynamic(avatar);

    // Each frame, as the scene is about to collect: a slot's meshes are in the model exactly when its answer is good.
    let frame = 0, heldFrames = 0, good = false;
    for (let i = 0; i < 12000 && !good; i++)
    {
        await Frame(gpu, scene, ++frame, () =>
        {
            const drawn = model.GetMeshes();
            for (const [ name, slot ] of doll._slots)
            {
                assert.equal(slot.joined, slot.good, name + ": drawn exactly when its answer is good");
                for (const mesh of Meshes(slot)) assert.equal(drawn.includes(mesh), slot.good, name + ": its mesh " + mesh.name + " is in the model exactly when the slot is good");
            }
            if (Array.from(doll._slots.values()).some(slot => !slot.good && Meshes(slot).length > 0)) heldFrames++;
            good = doll.good;
        });
    }
    assert.equal(good, true, "the doll became good");
    assert.ok(heldFrames > 0, "a part was held out while it loaded");
    await Frame(gpu, scene, ++frame);
    assert.ok(Draws(model, built), "once good, every built mesh draws, in the order the build joined them");
    t.diagnostic("held a part out in " + heldFrames + " of " + frame + " frames");
    assert.deepEqual(errors.filter(line => /^Avatar/u.test(line)), [], "no avatar errors");
});

test("a switch on a part that wears no option builds nothing; an option of none takes the part off, its palettes given up without a throw", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const gpu = Device(t);
    const errors = CaptureErrors(t);
    let frame = 0;

    const { controller } = Controller();
    const avatar = await controller.LoadDefault("male");
    t.after(() => avatar.Destruct());
    const doll = avatar.GetFrontDoll();
    await UntilGood(gpu.device, doll);
    await ComposeUntilDone(doll, gpu.context, gpu.jobs);
    const scene = new Tr2InteriorScene();
    t.after(() => scene.Destruct());
    scene.AddDynamic(avatar);
    for (let i = 0; i < 3; i++) await Frame(gpu, scene, ++frame);

    // The male default's hair section offers a choice, so its switch wears no option: nothing is built or composed.
    const definition = controller.GetDefinition(), slots = new Map(doll._slots), meshes = Array.from(doll.model.GetMeshes()), jobs = new Map(doll.jobs);
    const update = t.mock.method(controller._factory, "UpdateSlots");
    await controller.SetEnabled("hair", true);
    assert.equal(update.mock.callCount(), 1, "the switch goes through the one door");
    update.mock.restore();
    assert.equal(definition.GetPart("hair").option, "", "the switch wears no option");
    assert.equal(doll.IsUpdatePending(), false, "nothing is pending");
    assert.ok(Array.from(doll._slots).every(([ name, slot ]) => slots.get(name) === slot) && doll._slots.size === slots.size, "every slot is the same");
    assert.ok(Draws(doll.model, meshes), "the same meshes");
    assert.ok(Array.from(doll.jobs).every(([ name, job ]) => jobs.get(name) === job) && doll.marked.size === 0, "nothing composes again");

    // A worn style, then an option of none: no throw, and the hair goes once the edit is in.
    await controller.LoadOptionData("hair");
    await controller.SetOption("hair", controller.ListOptionNames("hair")[0]);
    for (let i = 0; i < 12000 && doll.IsUpdatePending(); i++) await Frame(gpu, scene, ++frame);
    assert.ok(doll.GetSlot("hair") !== null && doll.GetSlot("hair").built.length > 0, "the style is worn");
    await controller.SetOption("hair", "");
    assert.equal(definition.GetPart("hair").option, "");
    for (let i = 0; i < 12000 && doll.IsUpdatePending(); i++) await Frame(gpu, scene, ++frame);
    assert.equal(doll.GetSlot("hair"), null, "no option takes the hair off");
    assert.ok(Draws(doll.model, meshes), "the meshes are the default's again");
    assert.deepEqual(errors.filter(line => /^Avatar/u.test(line)), [], "no avatar errors");
});

test("no slot holds a map the binding table binds over; another archetype builds no head or carrier again and holds none of the old foundation's maps", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const gpu = Device(t);
    const errors = CaptureErrors(t);
    let frame = 0;

    const { controller, factory, mgr } = Controller();
    const avatar = await controller.LoadDefault("male");
    t.after(() => avatar.Destruct());
    const doll = avatar.GetFrontDoll(), updater = avatar.animationUpdater, definition = controller.GetDefinition();
    await UntilGood(gpu.device, doll);
    await ComposeUntilDone(doll, gpu.context, gpu.jobs);
    const scene = new Tr2InteriorScene();
    t.after(() => scene.Destruct());
    scene.AddDynamic(avatar);
    for (let i = 0; i < 3; i++) await Frame(gpu, scene, ++frame);

    const archetype = factory.GetArchetypeName(), root = mgr.GetGenericData().sexes.find(value => value.name === "male").root;
    const foundation = () => mgr.GetFoundationData("male", root + definition.GetPart(archetype).option);
    const maps = record => Object.values(record.bindings).flatMap(region => Object.values(region));
    const held = names => Array.from(doll._slots).filter(([ name ]) => names(name)).flatMap(([ , slot ]) => Array.from(slot.textures.keys()));

    // Built: only the archetype's base layers read the foundation's maps; every area they name is bound over.
    const before = foundation(), old = maps(before);
    assert.ok(old.every(path => !held(name => name !== archetype).includes(path)), "no slot but the archetype's holds a foundation map");

    // Another foundation of the sex: the brow base and the base layers change; the head and carriers are the same slots.
    const body = [ before.models.find(value => value.part === before.genericHead).path, ...doll.build.rules.carriers.map(carrier => mgr.GetPartModelData(root + carrier.path, "")) ];
    const kept = new Map(body.map(name => [ name, doll.GetSlot(name) ]));
    await controller.LoadOptionData(archetype);
    const other = controller.ListOptionNames(archetype).find(value => value !== definition.GetPart(archetype).option);
    await controller.SetOption(archetype, other);
    for (let i = 0; i < 12000 && doll.IsUpdatePending(); i++) await Frame(gpu, scene, ++frame);
    assert.ok(avatar.GetFrontDoll() === doll && avatar.animationUpdater === updater, "the same avatar, doll and updater");
    for (const [ name, slot ] of kept) assert.ok(doll.GetSlot(name) === slot, name + " is not built again");
    const now = maps(foundation());
    const stale = old.filter(path => !now.includes(path) && held(() => true).includes(path));
    assert.deepEqual(stale, [], "no slot holds a map only the old foundation named");
    t.diagnostic("archetype " + before.id + " to " + other + ": " + old.filter(path => !now.includes(path)).length + " of " + old.length + " foundation maps changed");
    assert.deepEqual(errors.filter(line => /^Avatar/u.test(line)), [], "no avatar errors");
});

test("edits made before the one pending is in: no slot leaks, the weights are the last edit's, a sync edit never sees an unloaded model, and the edit goes in the frame after its jobs ran", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const gpu = Device(t);
    const errors = CaptureErrors(t);
    let frame = 0;

    const { controller, factory, mgr } = Controller();
    const avatar = await controller.LoadDefault("male");
    t.after(() => avatar.Destruct());
    const doll = avatar.GetFrontDoll();
    await UntilGood(gpu.device, doll);
    await ComposeUntilDone(doll, gpu.context, gpu.jobs);
    const scene = new Tr2InteriorScene();
    t.after(() => scene.Destruct());
    scene.AddDynamic(avatar);
    for (let i = 0; i < 3; i++) await Frame(gpu, scene, ++frame);
    const UntilIn = async () =>
    {
        for (let i = 0; i < 12000 && doll.IsUpdatePending(); i++) await Frame(gpu, scene, ++frame);
        assert.equal(doll.IsUpdatePending(), false, "the edit went in");
    };

    // A worn style, in.
    await controller.LoadOptionData("hair");
    const styles = controller.ListOptionNames("hair");
    await controller.SetOption("hair", styles[0]);
    await controller.SetEnabled("hair", true);
    await UntilIn();
    const drawn = doll.GetSlot("hair");
    assert.ok(drawn !== null && Meshes(drawn).length > 0, "a style is worn");

    // A cold style's edit loads while a sync edit applies: the sync edit sees the style drawn, and nothing is logged.
    const loading = controller.SetOption("hair", styles[3]);
    controller.SetStrength(0.4);
    assert.ok(doll.GetSlot("hair") === drawn && doll.GetUpdateSlot("hair") === drawn, "the sync edit leaves the drawn style alone");
    await loading;
    const second = doll.GetUpdateSlot("hair"), secondMeshes = Meshes(second), secondSource = secondMeshes[0].geometryResPath;
    assert.ok(second !== drawn && doll.IsUpdatePending(), "the cold style is built beside");

    // Two more edits before it is in: another style, then shoes; the second style's slot and source never go in.
    await controller.SetOption("hair", styles[5]);
    const option = await FeetHidingCarrier(factory, mgr, "male");
    await controller.SetOption("feet", option);
    await controller.SetEnabled("feet", true);
    controller.SetColor("skin", 1, [ 1, 0, 0, 1 ]);
    assert.ok(secondMeshes.every(mesh => CjsGraph.isDestructed(mesh)), "the superseded style's meshes ended, never drawn");

    // The frames until it is in: the commit lands in the frame after the last of its jobs ran.
    let lastQueued = -1, committed = -1;
    for (let i = 0; i < 12000 && committed < 0; i++)
    {
        await Frame(gpu, scene, ++frame, () =>
        {
            if (!doll.IsUpdatePending())
            {
                committed = frame;
                assert.ok(Array.from(doll.jobs.values()).every(job => !gpu.jobs.once.includes(job)), "no job of the doll waits at the commit");
                return;
            }
            if (Array.from(doll.jobs.values()).some(job => gpu.jobs.once.includes(job))) lastQueued = frame;
        });
    }
    assert.ok(committed > 0 && lastQueued > 0 && committed === lastQueued + 1, "the edit went in the frame after its jobs ran (" + lastQueued + ", " + committed + ")");
    assert.ok(!doll._slots.has(secondSource) && doll.GetMorphBake(secondSource) === null, "no slot or bake is left for the superseded style's source");
    assert.ok(doll.GetMorphBakePaths().every(path => doll.GetSlot(path) !== null), "every bake has its source slot");

    // The weights are the last edit's: the definition's, as a fresh build bakes them.
    const fresh = new CjsAvatarDoll();
    t.after(() => fresh.Destruct());
    factory.BuildFromDefinition(controller.GetDefinition(), fresh);
    const weights = d => d.GetMorphBake(d.GetMorphBakePaths()[0]).weights;
    assert.ok(CjsAvatarCompositor.sameValue(Object.fromEntries(weights(doll).named), Object.fromEntries(weights(fresh).named)) && weights(doll).strength === weights(fresh).strength, "the weights equal a fresh build's");
    assert.deepEqual(Array.from(doll._slots.keys()).sort(), Array.from(fresh._slots.keys()).sort(), "the slots a fresh build holds, no more");
    assert.deepEqual(errors.filter(line => /^Avatar/u.test(line)), [], "no avatar errors");
});

test("a sex switch returns a new avatar: another rig and updater; the old avatar stays the host's to swap out and end", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const gpu = Device(t);
    const errors = CaptureErrors(t);

    const { controller, mgr } = Controller();
    const old = await controller.LoadDefault("female");
    const oldDoll = old.GetFrontDoll(), oldUpdater = old.animationUpdater;
    await UntilGood(gpu.device, oldDoll);
    const scene = new Tr2InteriorScene();
    t.after(() => scene.Destruct());
    scene.AddDynamic(old);

    const avatar = await controller.LoadDefault("male");
    t.after(() => avatar.Destruct());
    assert.ok(avatar !== old, "a new avatar");
    assert.equal(controller.GetAvatar(), avatar);
    assert.equal(controller.GetDefinition().sex, "male");
    assert.ok(avatar.animationUpdater !== oldUpdater, "its own updater");
    assert.equal(avatar.animationUpdater.resPath, mgr.GetGenericData().sexes.find(value => value.name === "male").skeleton, "on the male skeleton");
    assert.equal(old.GetFrontDoll(), oldDoll, "the old avatar is untouched until the host swaps it out");
    assert.equal(CjsGraph.isDestructed(old), false);

    // The host's swap: the new avatar in the scene for the old one, which it ends.
    await UntilGood(gpu.device, avatar.GetFrontDoll());
    scene.RemoveDynamic(old);
    scene.AddDynamic(avatar);
    assert.equal(old.Destruct(), true);
    assert.equal(CjsGraph.isDestructed(oldDoll), true, "ending the old avatar ends its doll");
    assert.equal(oldUpdater.IsDestructed(), true, "and its updater");
    for (let frame = 1; frame <= 3; frame++) await Frame(gpu, scene, frame);
    assert.equal(avatar.visualModel, avatar.GetFrontDoll().model);
    assert.ok(avatar.skinningMatrixCount > 0, "the new avatar is bound to its rig");
    assert.deepEqual(errors.filter(line => /^Avatar/u.test(line)), [], "no avatar errors");
});
