// Part edits through a back doll and the swap (character plan, layer 10c; layer 10 brief decisions 4, 6, 7 and 10): a
// part edit through the controller's doors has the avatar factory build the whole edited definition into a new doll,
// which the avatar holds as its back doll while the front keeps drawing. The interior scene's visibility query asks the
// avatar for its model (`SetLOD`, Tr2InteriorScene.cpp:521-548); the avatar swaps the back doll in only once it is good
// and composed, posed the same frame (Tr2SkinnedObject.cpp:792-805), and the doll it replaced ends. A second part edit
// while a back doll builds ends that one; a colour edit then lands on the back doll. The animation updater stays the
// avatar's and binds the new model; the avatar stays its notify target. A sex switch is a new avatar.
//
// Driven as a frame drives it: the device prepares resources, the scene updates its dynamics, the visibility query asks
// each for its LOD, then the render jobs run (the scene's own render first, the one-off compose jobs after it,
// Tr2RenderJobs.cpp:38-69). Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads
// through tools-core's service and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import {
    CjsAvatarCompositor, CjsAvatarController, CjsAvatarDataMgr, CjsAvatarDoll, CjsAvatarFactory, CjsAvatarPart, CjsCharacterFactory,
    Tr2InteriorScene
} from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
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
    CjsCharacterFactory.registerObjectBuilders(resMan);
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
 * texture parameter binds, a composed output by its name, else its path.
 */
function Shape(doll)
{
    const outputs = new Map(Array.from(doll.targets, ([ name, texture ]) => [ texture, "output:" + name ]));
    return doll.model.GetMeshes().map(mesh => ({
        name: mesh.name, geometry: mesh.geometryResPath, index: mesh.meshIndex, display: mesh.display,
        areas: mesh.GetAllAreas().map(area => ({
            name: area.name,
            effect: area.effect === null ? "" : area.effect.effectFilePath,
            textures: area.effect === null ? {} : Object.fromEntries(area.effect.resources.map(parameter => [ parameter.name, outputs.get(parameter.resource) ?? parameter.resourcePath ]))
        }))
    }));
}

/** Everything a doll's model reaches that links to resMan: its meshes and their areas' effects. */
function LinkOwners(doll)
{
    const owners = [ doll.model ];
    for (const mesh of doll.model.GetMeshes())
    {
        owners.push(mesh);
        for (const area of mesh.GetAllAreas()) if (area.effect !== null) owners.push(area.effect);
    }
    return owners;
}

/** Whether a doll ended with nothing left linked to resMan: its own links, its model's, meshes' and effects', and its targets. */
function AssertEnded(resMan, doll, owners, renderTargets, label)
{
    assert.equal(CjsGraph.isDestructed(doll), true, label + " ended");
    assert.deepEqual(resMan.notify.GetByOwner(doll), [], label + ": no link of its own");
    assert.ok(owners.every(owner => resMan.notify.GetByOwner(owner).length === 0), label + ": its model, meshes and effects hold no link");
    assert.equal(doll.targets.size, 0, label + ": its outputs are released");
    assert.ok(renderTargets.every(target => !target.IsValid()), label + ": their render targets are released");
    assert.equal(doll.model, null, label + ": its model ended");
}

/** A doll's composed render targets, before it ends. */
function RenderTargets(doll)
{
    return Array.from(doll.targets.values(), texture => texture.wrappedRenderTarget);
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

test("a part edit builds a back doll while the front draws; it swaps in once good and composed, equal to a fresh build, and the old doll ends", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const resMan = await Content(t);
    const gpu = Device(t);
    const errors = CaptureErrors(t);
    let frame = 0;

    for (const sex of [ "female", "male" ])
    {
        const { controller, factory, mgr } = Controller();
        const avatar = await controller.LoadDefault(sex);
        t.after(() => avatar.Destruct());
        const front = avatar.GetFrontDoll(), updater = avatar.animationUpdater;
        await UntilGood(gpu.device, front);
        await ComposeUntilDone(front, gpu.context, gpu.jobs);

        const scene = new Tr2InteriorScene();
        t.after(() => scene.Destruct());
        scene.AddDynamic(avatar);
        for (let i = 0; i < 3; i++) await Frame(gpu, scene, ++frame);
        assert.equal(avatar.GetFrontDoll(), front);
        assert.equal(avatar.visualModel, front.model);

        // The first part edit: a back doll is built, the front is untouched and still shown.
        const option = await FeetHidingCarrier(factory, mgr, sex);
        assert.equal(controller.GetDefinition().GetPart("feet"), null, sex + ": the default wears no feet part");
        const frontModel = front.model, frontMeshes = Array.from(frontModel.GetMeshes()), frontJobs = new Map(front.jobs);
        const frontShape = Shape(front), frontOwners = LinkOwners(front), frontTargets = RenderTargets(front);
        await controller.SetOption("feet", option);
        const first = avatar.GetBackDoll();
        assert.ok(first !== null && first !== front, sex + ": the option edit built a back doll");
        assert.equal(controller.GetDefinition().IsDirty(), false, "the build took the flags");
        assert.equal(avatar.GetFrontDoll(), front, sex + ": the front stays");
        assert.equal(avatar.visualModel, frontModel, sex + ": the front's model is shown");
        assert.deepEqual(Array.from(frontModel.GetMeshes()), frontMeshes, sex + ": the front's meshes are untouched");

        // A second part edit while the first back doll builds: that one ends, a new one takes its place.
        const firstOwners = LinkOwners(first), firstTargets = RenderTargets(first);
        await controller.SetEnabled("feet", true);
        const back = avatar.GetBackDoll();
        assert.ok(back !== null && back !== first && back !== front, sex + ": the second edit built another back doll");
        AssertEnded(resMan, first, firstOwners, firstTargets, sex + ": the first back doll");
        assert.equal(avatar.visualModel, frontModel, sex + ": the front is still shown");

        // A colour edit while the back doll builds lands on it: the front's outputs keep their jobs.
        const colour = FindPaletteEdit(factory, mgr, controller, back);
        await controller.SetPalette(colour.name, colour.palette);
        assert.equal(avatar.GetBackDoll(), back, sex + ": a colour edit builds no doll");
        for (const [ output, job ] of frontJobs) assert.equal(front.jobs.get(output), job, sex + ": the front's " + output + " is not composed again");
        assert.deepEqual(Shape(front), frontShape, sex + ": the front draws as before");

        // The frames until the swap: the front draws meanwhile; no frame shows a doll whose outputs are not composed.
        let frontFrames = 0, uncomposed = 0, goodNotComposed = 0, swapped = 0;
        for (let i = 0; i < 12000 && swapped === 0; i++)
        {
            await Frame(gpu, scene, ++frame, () =>
            {
                const shown = avatar.GetFrontDoll();
                assert.equal(avatar.visualModel, shown.model, "the shown model is the front doll's");
                if (!shown.IsComposed()) uncomposed++;
                if (shown === front) frontFrames++;
                else swapped = frame;
                if (shown === front && back.IsGood() && !back.IsComposed()) goodNotComposed++;
            });
        }
        assert.ok(swapped > 0, sex + ": the back doll was swapped in");
        assert.equal(uncomposed, 0, sex + ": no frame showed outputs not yet composed");
        assert.ok(frontFrames > 0, sex + ": the front drew while the back doll built");
        assert.equal(avatar.GetFrontDoll(), back);
        assert.equal(avatar.GetBackDoll(), null, sex + ": the avatar holds no back doll after the swap");
        assert.ok(avatar.skinningMatrixCount > 0, sex + ": the swapped model is bound to the rig");

        // The doll it replaced ends, its resources released.
        AssertEnded(resMan, front, frontOwners, frontTargets, sex + ": the old front");

        // The shown doll equals a fresh build of the edited definition: meshes, bindings, composed layers.
        const fresh = new CjsAvatarDoll();
        t.after(() => fresh.Destruct());
        factory.BuildFromDefinition(controller.GetDefinition(), fresh);
        await UntilGood(gpu.device, fresh);
        await ComposeUntilDone(fresh, gpu.context, gpu.jobs);
        assert.deepEqual(Shape(back), Shape(fresh), sex + ": the shown model's meshes and bindings equal a fresh build's");
        assert.ok(CjsAvatarCompositor.sameValue(LayersByOutput(back), LayersByOutput(fresh)), sex + ": its composed layers equal a fresh build's");
        assert.ok(back.GetSlot("feet") !== null && back.GetSlot("feet").built.length > 0, sex + ": the feet are worn");
        assert.ok(back.model.GetMeshes().length > frontMeshes.length, sex + ": the feet's meshes are drawn");

        // The animation carried over: the same updater, the avatar still its notify target, the bones move.
        assert.equal(avatar.animationUpdater, updater, sex + ": the same updater");
        assert.ok(updater._notifyTargets.includes(avatar), sex + ": the avatar is still its updater's notify target");
        const palettes = [];
        for (let i = 0; i < 10; i++) await Frame(gpu, scene, ++frame, () => palettes.push(Float32Array.from(avatar.GetSkinningMatrices())));
        let moved = 0;
        for (let i = 1; i < palettes.length; i++) if (MaxDifference(palettes[i], palettes[i - 1]) > 1e-5) moved++;
        assert.ok(moved >= palettes.length - 2, sex + ": the bones moved in " + moved + " of " + (palettes.length - 1) + " frames");
        assert.equal(back.model._areAllMeshesBound, true, sex + ": every mesh of the shown model is bound");

        // Two rig rebuilds: the avatar sets its layers up again each time, each bone listed once.
        const layers = mgr.GetAnimationData(sex).layers, bones = LayerBones(updater, layers);
        for (const { layer, listed, weighed } of bones) assert.equal(listed, weighed, sex + ": " + layer + " lists each mask bone once");
        for (let rebuild = 1; rebuild <= 2; rebuild++)
        {
            updater.RemoveCachedData(updater.grannyRes);
            assert.equal(updater.IsInitialized(), false);
            for (let i = 0; i < 3; i++) await Frame(gpu, scene, ++frame);
            assert.equal(updater.IsInitialized(), true, sex + ": the rig is built again");
            assert.deepEqual(LayerBones(updater, layers), bones, sex + ": rebuild " + rebuild + " keeps each layer's bones, none twice");
        }
        const after = [];
        for (let i = 0; i < 3; i++) await Frame(gpu, scene, ++frame, () => after.push(Float32Array.from(avatar.GetSkinningMatrices())));
        assert.ok(MaxDifference(after[2], after[1]) > 1e-5, sex + ": the bones move after the rebuilds");

        scene.RemoveDynamic(avatar);
        t.diagnostic(sex + ": feet " + option + " and " + colour.name + " " + colour.palette + "; swapped at frame " + swapped + " after "
            + frontFrames + " front frames (" + goodNotComposed + " with the back doll good, not composed); "
            + frontMeshes.length + " meshes then " + back.model.GetMeshes().length);
    }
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
