// The doll's inputs across resMan's idle sweep (resource-lifecycle.md § resMan owns resource-owner links). An avatar
// the scene updates asks its doll's IsGood once a frame (`CjsAvatar.PrePhysicsUpdate`), never while the scene collects
// its batches, which renews every slot texture, every compose effect and what its parameters bind, and the doll's
// links, so the sweep takes none of them. An avatar taken out of the scene is not updated: its links expire, the doll's
// RemoveCachedData lets go of each resource in every slot entry and effect parameter, and once back the next ask
// requests them again, binds them and composes what reads them (`RebuildCachedData`), so no layer is left out; until a
// part is good again its meshes are held out of the model (`CjsAvatarDoll.UpdateDrawnSlots`), and once good it draws
// where it drew. A part edit (hair, aging) after that composes
// every layer too, and a hair edit on a shown doll composes only the outputs the hair touches.
//
// Driven as a frame drives it (edit-swap's harness, plus a camera and the scene's own render, which collects the
// batches). Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads through
// tools-core's service and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarCompositor, CjsAvatarStepComposeInputs, CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, Tr2InteriorScene } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, trinity } from "../../../npm/dist/trinity/index.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import { TriTextureParameter } from "../../../npm/dist/trinity/shader/parameter/TriTextureParameter.js";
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

/** resMan's idle limit for the sweep, in milliseconds: a new manager's autoPurgeMaxIdleMilliseconds. */
const IDLE = 30000;

let index = null;

/** Blue's services reading the character content from tools-core, with no automatic sweep (the build test's). */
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

/** A controller over a new catalogue holding the shipped data, and its factory. */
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
    for (let i = 0; i < 2000; i++)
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

/** A camera two metres in front of the avatar at chest height, looking at it. */
const VIEW = mat4.lookAt(mat4.create(), [ 0, 1.2, 2 ], [ 0, 1.2, 0 ], [ 0, 1, 0 ]);
const PROJECTION = mat4.perspective(mat4.create(), 1, 1, 0.1, 100);

/**
 * A frame of the host's loop: the device's preparation, the scene's update, the camera and the visibility query, then
 * the scene's render, which collects each visible object's batches, and the render jobs.
 */
async function Frame({ device, context, jobs }, scene, frame)
{
    device.animationTime = frame / 30;
    device._PreparePendingResources();
    scene.Update(frame * FRAME, frame * FRAME);
    Tr2Renderer.SetViewTransform(VIEW);
    Tr2Renderer.SetProjectionTransform(PROJECTION);
    scene.VisibilityQuery(new Tr2VisibilityResults(), context);
    Tr2Renderer.BeginFrame();
    Tr2Renderer.BeginRenderContext();
    try
    {
        scene.Render(context);
        jobs.Run(0, 0, context);
    }
    finally
    {
        Tr2Renderer.EndRenderContext();
        Tr2Renderer.EndFrame();
    }
    await new Promise(resolve => setTimeout(resolve, 5));
}


/** A shown female avatar wearing a top and an outer, composed; `time` is resMan's retention clock, in milliseconds. */
async function Worn(t)
{
    const resMan = await Content(t);
    const gpu = Device(t);
    const errors = CaptureErrors(t);
    const { controller, factory } = Controller();
    const run = { resMan, gpu, errors, controller, factory, time: resMan.motherLode.GetActivityTime(), frame: 0 };

    const avatar = await controller.LoadDefault("female");
    t.after(() => avatar.Destruct());
    const doll = avatar.GetFrontDoll();
    await UntilGood(gpu.device, doll);
    await ComposeUntilDone(doll, gpu.context, gpu.jobs);
    const scene = new Tr2InteriorScene();
    t.after(() => scene.Destruct());
    scene.AddDynamic(avatar);
    Object.assign(run, { avatar, doll, scene });
    for (let i = 0; i < 3; i++) await Frame(gpu, scene, ++run.frame);

    for (const name of [ "topMiddle", "outer" ])
    {
        await controller.LoadOptionData(name);
        await controller.SetOption(name, controller.ListOptionNames(name).find(value => value !== ""));
        await controller.SetEnabled(name, true);
        await UntilIn(run);
    }
    assert.ok(doll.GetSlot("topMiddle") !== null && doll.GetSlot("outer") !== null, "the avatar wears a top and an outer");
    return run;
}

/**
 * Lets resMan's idle limit pass twice over with the avatar shown (it is collected each frame) or taken out of the scene
 * (nothing collects it), then runs the sweep with that limit: what nothing renewed expires its links and is purged.
 * resMan's retention clock is its active time, which its tick takes in Blue ticks (`BlueResMan.OnTick`).
 */
async function Sweep(run, shown)
{
    const { resMan, gpu, scene, avatar } = run;
    if (!shown) scene.RemoveDynamic(avatar);
    run.time += 2 * IDLE;
    resMan.OnTick(0, 0, null, run.time * 10000);
    for (let i = 0; i < 3; i++) await Frame(gpu, scene, ++run.frame);
    const swept = resMan.PurgeInactive({ time: run.time + 1, maxIdleMilliseconds: IDLE });
    if (!shown) scene.AddDynamic(avatar);
    return swept;
}

/**
 * Has resMan's cache drop what the sweep cached: a budget of none trims it (`MotherLode::Housekeeping`, through
 * `SetCacheSize`), which purges each entry it drops; then the budget is put back.
 */
function DropCache(resMan)
{
    const size = resMan.motherLode.GetCacheSize();
    resMan.motherLode.SetCacheSize(0);
    resMan.motherLode.SetCacheSize(size);
}

/** Frames until the doll's edit is in and every output is composed. */
async function UntilIn(run)
{
    const { gpu, scene, doll } = run;
    for (let i = 0; i < 12000 && (doll.IsUpdatePending() || !doll.IsComposed()); i++) await Frame(gpu, scene, ++run.frame);
    assert.equal(doll.IsUpdatePending(), false, "the edit went in");
    assert.equal(doll.IsComposed(), true, "every output composed");
}

/** Frames until everything the doll holds is good again and every output is composed. */
async function UntilBack(run)
{
    const { gpu, scene, doll } = run;
    for (let i = 0; i < 2000; i++)
    {
        await Frame(gpu, scene, ++run.frame);
        if (doll.IsGood() && doll.IsComposed()) return;
    }
    // What holds it back, for the failure: the meshes that are not good and the layers still waiting.
    const meshes = doll.model.GetMeshes().filter(mesh => !doll._IsMeshGood(mesh)).map(mesh => mesh.name);
    const layers = doll.layers.filter(entry => CjsAvatarStepComposeInputs.getFailed(entry) === null).map(entry => entry.output + "/" + entry.layer.operation);
    throw new Error("the doll never came back: meshes " + meshes.join(", ") + "; waiting layers " + layers.join(", ") + "; composed " + doll.IsComposed());
}

/** Every texture parameter of the effects the doll holds: its model's areas' and its composition's layers' and bakes'. */
function Parameters(doll)
{
    const effects = [];
    for (const mesh of doll.model.GetMeshes()) for (const area of mesh.GetAllAreas()) if (area.effect !== null) effects.push(area.effect);
    for (const entry of doll.layers)
    {
        effects.push(entry.effect);
        if (entry.bake !== null) effects.push(entry.bake.effectOverride);
    }
    return effects.flatMap(effect => effect.resources).map(parameter => CjsGraph.cast(parameter, TriTextureParameter)).filter(parameter => parameter !== null && parameter.resourcePath !== "");
}

/** Every resource the doll's slot entries hold, each linked to the doll. */
function Slotted(doll)
{
    const slotted = new Set();
    for (const slot of doll._slots.values())
    {
        for (const entry of slot.textures.values()) if (entry.resource !== null) slotted.add(entry.resource);
        for (const entry of slot.geometry.values()) if (entry.resource !== null) slotted.add(entry.resource);
    }
    return slotted;
}

/** Every resource the doll holds by path: its slot entries' and its effects' texture parameters'. */
function Held(doll)
{
    const held = Slotted(doll);
    for (const parameter of Parameters(doll)) if (parameter.resource !== null) held.add(parameter.resource);
    return held;
}

/** Whether every composed layer of the doll draws: none is left out. */
function AllLayersDraw(doll)
{
    return doll.layers.every(entry => entry.steps.every(step => step.enabled) && (entry.bake === null || entry.bake.enabled));
}

/** The layers-left-out lines logged. */
function LeftOut(errors)
{
    return errors.filter(line => /left out/u.test(line));
}

test("a shown avatar keeps every input it holds through the sweep: the same objects, none purged, none requested again", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const run = await Worn(t);
    const { resMan, doll, errors } = run;
    const held = Held(doll), marks = t.mock.method(doll, "MarkOutput");
    const asked = t.mock.method(doll, "IsGood");

    // The asks made while the scene renders, which collects each visible object's batches: none.
    const render = run.scene.Render;
    let collected = 0;
    t.mock.method(run.scene, "Render", function (...args)
    {
        const before = asked.mock.callCount();
        const result = render.apply(this, args);
        collected += asked.mock.callCount() - before;
        return result;
    });

    const frames = run.frame, swept = await Sweep(run, true);
    const now = Held(doll);
    assert.ok(asked.mock.callCount() >= run.frame - frames, "the avatar asked its doll once a frame in its update");
    assert.equal(collected, 0, "collecting the avatar's batches asked its doll nothing");
    assert.equal(now.size, held.size, "the doll holds as many resources");
    assert.ok(Array.from(held).every(resource => now.has(resource)), "every one is the object it held");
    assert.ok(Array.from(held).every(resource => !resMan.GetResourceStatus(resource).purged), "none was purged");
    await UntilIn(run);
    assert.equal(marks.mock.callCount(), 0, "no output composes again");
    assert.equal(LeftOut(errors).length, 0, "no layer is left out");
    const start = performance.now();
    for (let i = 0; i < 100; i++) doll.IsGood();
    t.diagnostic("held " + held.size + "; the sweep purged " + swept.purged + "; IsGood " + ((performance.now() - start) / 100).toFixed(3) + " ms");
});

test("a hidden avatar lets its inputs go and nothing in the doll keeps one; shown again it requests them and composes every layer", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const run = await Worn(t);
    const { resMan, doll, errors } = run;
    const held = Held(doll), linked = Slotted(doll), targets = new Map(doll.targets), drawn = Array.from(doll.model.GetMeshes());

    // The sweep purges what cannot be cached (the geometry) and caches the rest (the textures,
    // `MotherLode::WeakRefNotify`); the cache's budget then drops those, here all at once. resMan tells the doll of
    // each it holds a link to, the slots' (`RemoveCachedData`).
    await Sweep(run, false);
    DropCache(resMan);
    const gone = Array.from(linked).filter(resource => !resource.IsPrepared() && !resource.IsLoading());
    assert.ok(gone.length > 0, "resMan let go of inputs of the hidden doll");
    const now = Held(doll);
    assert.ok(gone.every(resource => !now.has(resource)), "no slot entry or effect parameter holds a resource resMan let go of");

    // The first frame back: each slot whose resources went is held out until it is good, so the model draws only the
    // good slots' meshes.
    await Frame(run.gpu, run.scene, ++run.frame);
    const slots = Array.from(doll._slots.values()), meshesOf = slot => slot.built.filter(item => drawn.includes(item));
    assert.ok(slots.every(slot => slot.joined === slot.good), "a slot draws exactly when its answer is good");
    assert.ok(slots.some(slot => !slot.good && meshesOf(slot).length > 0), "a part whose resources went is held out");
    assert.ok(slots.every(slot => meshesOf(slot).every(mesh => doll.model.GetMeshes().includes(mesh) === slot.good)), "the model holds the good slots' meshes only");

    await UntilBack(run);
    await Frame(run.gpu, run.scene, ++run.frame);
    assert.ok(Array.from(doll._slots.values()).every(slot => slot.joined), "good again, every slot draws");
    const back = doll.model.GetMeshes();
    assert.ok(back.length === drawn.length && drawn.every((mesh, i) => back[i] === mesh), "each mesh draws where it drew");
    assert.equal(LeftOut(errors).length, 0, "no layer is left out: " + LeftOut(errors).slice(0, 3).join(" | "));
    assert.equal(AllLayersDraw(doll), true, "every layer draws");
    const bad = Array.from(Held(doll)).filter(resource => !resource.IsGood());
    assert.equal(bad.length, 0, "everything it holds is good: " + bad.slice(0, 6).map(resource => resource.GetPath() + (Slotted(doll).has(resource) ? " slot" : " parameter") + " " + JSON.stringify(run.resMan.GetResourceStatus(resource)).slice(0, 100)).join(" | "));
    assert.ok(Array.from(targets).every(([ name, texture ]) => doll.targets.get(name) === texture), "the same composed targets");
    t.diagnostic("held " + held.size + ", let go " + gone.length);
});

/** Wears an option of a part type other than the one worn. */
async function WearOther(controller, partType)
{
    await controller.LoadOptionData(partType);
    const worn = controller.GetDefinition().GetPart(partType);
    await controller.SetOption(partType, controller.ListOptionNames(partType).find(name => name !== "" && (worn === null || name !== worn.option)));
    await controller.SetEnabled(partType, true);
}

/** Wears a hair option other than the one worn. */
async function WearOtherHair(controller)
{
    await WearOther(controller, "hair");
}

/** Another archetype (bloodline) in place: an option of the archetype part type, which needs no switch. */
async function OtherArchetype(controller, factory)
{
    const archetype = factory.GetArchetypeName();
    await controller.LoadOptionData(archetype);
    const worn = controller.GetDefinition().GetPart(archetype).option;
    await controller.SetOption(archetype, controller.ListOptionNames(archetype).find(name => name !== "" && name !== worn));
    return archetype;
}

// Each edit after the hidden doll's inputs went (purged, or cached and then dropped by the cache's budget). Another
// archetype changes the foundation maps the body outputs' base layers read, so it composes those outputs again: the
// strongest check that composing requests its inputs again rather than leaving their layers out.
for (const [ title, Edit ] of [
    [ "a hair edit", async controller => { await WearOther(controller, "hair"); return "hair"; } ],
    [ "wearing aging", async controller => { await WearOther(controller, "aging"); return "aging"; } ],
    [ "another archetype", OtherArchetype ]
])
{
    test(title + " on an avatar whose inputs expired while hidden composes every layer: none is left out", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
    {
        const run = await Worn(t);
        const { resMan, doll, errors, controller, factory } = run;

        await Sweep(run, false);
        DropCache(resMan);
        const part = await Edit(controller, factory);
        await UntilIn(run);
        assert.ok(doll.GetSlot(part) !== null, "the " + part + " is worn");
        await UntilBack(run);
        assert.equal(LeftOut(errors).length, 0, "no layer is left out: " + LeftOut(errors).slice(0, 3).join(" | "));
        assert.equal(AllLayersDraw(doll), true, "every layer draws");
    });
}

/** A doll's composed layers by output name. */
function LayersByOutput(doll)
{
    const outputs = new Map();
    for (const entry of doll.layers)
    {
        if (!outputs.has(entry.output)) outputs.set(entry.output, []);
        outputs.get(entry.output).push(entry.layer);
    }
    return outputs;
}

test("a hair edit on a shown avatar after the sweep composes only the outputs the hair's layers draw into or read, and their readers", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const run = await Worn(t);
    const { doll, errors, controller } = run;
    await Sweep(run, true);

    const before = LayersByOutput(doll), hairBefore = doll.GetSlot("hair");
    const paths = new Set(hairBefore === null ? [] : hairBefore.textures.keys());
    const marks = t.mock.method(doll, "MarkOutput");
    await WearOtherHair(controller);
    await UntilIn(run);
    assert.ok(doll.GetSlot("hair") !== null, "the hair is worn");
    for (const path of doll.GetSlot("hair").textures.keys()) paths.add(path);

    // The outputs the edit touches: those whose layers changed, those a layer of which reads a hair texture, the
    // full-colour copies of hair textures, then each output whose base reads one of those.
    const after = LayersByOutput(doll), touched = new Set();
    for (const [ name, layers ] of after)
    {
        if (!before.has(name) || !CjsAvatarCompositor.sameValue(before.get(name), layers)) touched.add(name);
        if (paths.has(name) || layers.some(layer => Object.values(layer.textures).some(path => paths.has(path)))) touched.add(name);
    }
    for (let grown = true; grown;)
    {
        grown = false;
        for (const { name, reads } of doll.readers)
        {
            if (!touched.has(reads) || touched.has(name)) continue;
            touched.add(name);
            grown = true;
        }
    }
    const marked = new Set(marks.mock.calls.map(call => call.arguments[0]));
    const outside = Array.from(marked).filter(name => !touched.has(name));
    assert.deepEqual(outside, [], "no output the hair does not touch composes again");
    assert.equal(LeftOut(errors).length, 0, "no layer is left out");
    t.diagnostic("marked " + Array.from(marked).join(", "));
});

test("a compose input no slot holds, dropped from resMan's cache while hidden and its path then requested by another, is requested again and its layer composes", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const run = await Worn(t);
    const { resMan, doll, errors } = run;

    // A texture the operation table names by path (a `dynamic:` colour): no slot holds it, so no link tells the doll
    // when it goes. Idle, it enters resMan's cache (`MotherLode::WeakRefNotify`); the cache's budget drops it, purged.
    // Another request for its path then gets a new handle, and the held one is never revived
    // (`BlueResMan._KeepResourceAlive`): the layer must request its path again.
    const slotted = new Set();
    for (const slot of doll._slots.values()) for (const path of slot.textures.keys()) slotted.add(path);
    let found = null;
    for (const entry of doll.layers)
    {
        for (const input of entry.inputs)
        {
            const parameter = entry.effect.GetResourceByName(input.parameter);
            if (found === null && input.provider === null && !slotted.has(parameter.resourcePath)) found = { entry, parameter, old: parameter.resource };
        }
    }
    assert.ok(found !== null, "a layer binds a texture no slot holds");
    const { entry, parameter, old } = found;

    await Sweep(run, false);
    DropCache(resMan);
    assert.equal(resMan.GetResourceStatus(old).purged, true, "the cache's budget purged it");
    const other = resMan.GetResource(parameter.resourcePath);
    assert.ok(other !== old, "its path now names another handle");

    doll.MarkOutput(entry.output);
    await UntilBack(run);
    assert.ok(parameter.resource === other && other.IsGood(), "the layer binds the good handle its path names");
    assert.equal(entry.steps.every(step => step.enabled), true, "the layer draws");
    assert.equal(LeftOut(errors).length, 0, "no layer is left out: " + LeftOut(errors).slice(0, 3).join(" | "));
    t.diagnostic(entry.output + "/" + entry.layer.operation + " " + parameter.resourcePath);
});
