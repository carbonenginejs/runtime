// The sculpt highlight wired through the controller (character plan, layer 10e): the controller hands each avatar it
// builds a highlight from the avatar factory (`CreateSculptOverlay`); the avatar shows it on its front doll, keeps it
// alive each frame, hides it before a back doll swaps in (`SwapDolls`) and ends it with itself; a colour edit hides it
// before its slots update (the carrier shell hazard); a sculpt edit keeps it. The pick swaps and the zone and morph doors
// run through the controller on the shown doll.
//
// Driven as a frame drives it (the swap test's loop). Headless on Carbon's stub AL. Game files are never committed (org
// rule): the test reads through tools-core's service and skips when it is not running (CJS_TOOLS_SERVER, default
// http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import {
    CjsAvatarCompositor, CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, CjsAvatarPart, CjsAvatarSculptOverlay, CjsCharacterFactory,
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

/** Blue's services reading the character content and effects from tools-core, for one test (the overlay test's). */
async function Content(t)
{
    index ??= (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/"));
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

/** Carbon's stub backend on the main-thread context and a device holding one `Tr2RenderJobs` (the swap test's). */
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

/** Ticks the device's preparation until a test holds, letting loads progress between ticks. */
async function Until(device, good, what)
{
    for (let i = 0; i < 12000; i++)
    {
        device._PreparePendingResources();
        if (good()) return;
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error(what + " never became good");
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

/** A frame of the host's loop: the device, the scene's update, the visibility query (`SetLOD`), `look`, the jobs. */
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

/** The first feet option for a sex that ships a model and, worn on the sex's default, hides a body carrier it shows (the swap test's). */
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

/** A worn part with another palette its item offers that sets other colours: its part type and that palette (the swap test's). */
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

/** The highlight's copies in a doll's meshes: every area whose effect is one of the highlight's. */
function Copies(doll, effects)
{
    return doll.model.GetMeshes().flatMap(mesh => mesh.GetAllAreas().filter(area => effects.includes(area.effect)));
}

test("the controller's highlight: shown on the front doll, hidden before a colour edit's update and before a swap, kept by a sculpt edit, ended with the avatar", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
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
        const front = avatar.GetFrontDoll();
        await Until(gpu.device, () => front.IsGood(), sex + "'s doll");
        await ComposeUntilDone(front, gpu.context, gpu.jobs);

        // The avatar holds its own highlight, made from the generic.
        const overlay = avatar._sculptOverlay;
        assert.ok(CjsGraph.cast(overlay, CjsAvatarSculptOverlay) !== null, sex + ": the controller handed the avatar a highlight");
        const generic = mgr.GetGenericData(), effects = Array.from(overlay.transparentEffects);
        assert.equal(effects.length, generic.sculptZoneMaps.length);
        await Until(gpu.device, () => effects.every(effect => effect.IsGood()), sex + "'s highlight effects");

        // Kept alive by the avatar's update.
        const scene = new Tr2InteriorScene();
        t.after(() => scene.Destruct());
        scene.AddDynamic(avatar);
        const keepAlive = t.mock.method(overlay, "KeepAlive");
        for (let i = 0; i < 3; i++) await Frame(gpu, scene, ++frame);
        assert.ok(keepAlive.mock.callCount() >= 3, sex + ": the avatar keeps its highlight alive each frame");
        keepAlive.mock.restore();

        // The zone and morph doors, through the controller.
        assert.equal(await controller.LoadSculptZoneData(), true);
        const zones = generic.sculptZones.filter(zone => zone.region === "head");
        let morphs = null, location = "";
        for (const zone of zones)
        {
            const found = controller.GetSculptMorphData(zone.location);
            assert.deepEqual(Object.keys(found), generic.sculptMorphDirections);
            if (Object.values(found).some(name => name !== "")) { morphs = found; location = zone.location; break; }
        }
        assert.ok(morphs !== null, sex + ": a head location's morphs are on the body");
        const carried = new Set(generic.sculptGroups.flatMap(group => controller.ListMorphNames(group.name)));
        for (const name of Object.values(morphs)) if (name !== "") assert.ok(carried.has(name), sex + ": " + name + " is a body morph in the bake's spelling");

        // Shown on the front doll.
        assert.equal(controller.ShowSculptZone("body", 20, [ 0, 1, 0 ]), true);
        assert.ok(Copies(front, effects).length > 0, sex + ": the highlight's copies are on the front doll");

        // The pick swaps on the shown doll, through the controller, put back after.
        const meshes = Array.from(front.model.GetMeshes()), displays = meshes.map(mesh => mesh.display);
        controller.BeginSculptPick("");
        assert.ok(meshes.some((mesh, i) => mesh.display !== displays[i]), sex + ": the pick changes what draws");
        controller.EndSculptPick();
        assert.deepEqual(meshes.map(mesh => mesh.display), displays, sex + ": every display is back");

        // A sculpt edit keeps the highlight shown: it changes no mesh.
        const name = Object.values(morphs).find(value => value !== "");
        controller.SetSculpt({ [name]: 0.5 });
        assert.ok(Copies(front, effects).length > 0, sex + ": a sculpt edit (" + location + ", " + name + ") keeps the highlight");

        // A colour edit hides it before the slots update.
        const shownAtUpdate = [];
        const updateSlotsOriginal = factory.UpdateSlots;
        const updateSlots = t.mock.method(factory, "UpdateSlots", function (...args)
        {
            shownAtUpdate.push(Copies(front, effects).length);
            return updateSlotsOriginal.apply(this, args);
        });
        const colour = FindPaletteEdit(factory, mgr, controller, front);
        await controller.SetPalette(colour.name, colour.palette);
        updateSlots.mock.restore();
        assert.deepEqual(shownAtUpdate, [ 0 ], sex + ": the highlight is hidden before the colour edit's update");
        assert.equal(Copies(front, effects).length, 0);
        assert.equal(overlay._added.length, 0);

        // A part edit's back doll swaps in with the highlight shown: it is hidden before the swap; none of it is on the new front.
        assert.equal(controller.ShowSculptZone("head", 10, [ 0, 1.6, 0 ]), true);
        const option = await FeetHidingCarrier(factory, mgr, sex);
        await controller.SetOption("feet", option);
        const back = avatar.GetBackDoll();
        assert.ok(back !== null && back !== front, sex + ": the part edit built a back doll");
        assert.ok(Copies(front, effects).length > 0, sex + ": the highlight stays on the front while the back doll builds");

        const shownAtSwap = [];
        const setFrontOriginal = avatar.SetFrontDoll;
        const setFront = t.mock.method(avatar, "SetFrontDoll", function (doll)
        {
            shownAtSwap.push(overlay._added.length + Copies(front, effects).length);
            return setFrontOriginal.call(this, doll);
        });
        for (let i = 0; i < 12000 && avatar.GetFrontDoll() === front; i++) await Frame(gpu, scene, ++frame);
        setFront.mock.restore();
        assert.equal(avatar.GetFrontDoll(), back, sex + ": the back doll swapped in");
        assert.deepEqual(shownAtSwap, [ 0 ], sex + ": the highlight was hidden before the swap");
        assert.equal(overlay._added.length, 0);
        assert.equal(Copies(back, effects).length, 0, sex + ": nothing of the highlight is on the new front");
        assert.ok(back.model.GetMeshes().every(mesh => mesh.GetAllAreas().every(area => !effects.includes(area.effect))));
        assert.equal(CjsGraph.isDestructed(front), true, sex + ": the old front ended");
        assert.ok(effects.every(effect => !CjsGraph.isDestructed(effect)), sex + ": the old front's end left the highlight's effects alone");

        // Shown again, on the new front.
        assert.equal(controller.ShowSculptZone("body", 30, [ 0, 1, 0 ]), true);
        assert.ok(Copies(back, effects).length > 0, sex + ": the highlight shows on the new front");

        // The avatar's Destruct ends the highlight, shown: its copies leave first, then its effects end.
        scene.RemoveDynamic(avatar);
        const copies = Copies(back, effects), meshesOfBack = Array.from(back.model.GetMeshes());
        const removed = [];
        const destructOriginal = back.Destruct;
        t.mock.method(back, "Destruct", function (...args)
        {
            removed.push(meshesOfBack.flatMap(mesh => mesh.GetAllAreas()).filter(area => copies.includes(area)).length);
            return destructOriginal.apply(this, args);
        });
        avatar.Destruct();
        assert.deepEqual(removed, [ 0 ], sex + ": the copies left the front doll before it ended");
        assert.equal(CjsGraph.isDestructed(overlay), true, sex + ": the highlight ended");
        assert.ok(effects.every(effect => CjsGraph.isDestructed(effect)), sex + ": its effects ended");
        assert.equal(avatar._sculptOverlay, null);
        t.diagnostic(sex + ": " + location + " " + JSON.stringify(morphs) + "; feet " + option + "; " + colour.name + " " + colour.palette + "; "
            + copies.length + " body copies on the new front");
    }
    assert.deepEqual(errors.filter(line => /^Avatar|Sculpt/u.test(line)), [], "no avatar or sculpt errors");
});
