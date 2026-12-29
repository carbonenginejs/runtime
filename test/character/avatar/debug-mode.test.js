// The avatar's debug draw (`CjsAvatar.debugMode`), Graphene's coverage
// colours moved (graphene ad4de82): in the flat mode every drawn area keeps its own effect, whose diffuse map binds its
// slot's colour (scaled on an effect the catalogue names) and whose normal and specular maps bind the catalogue's flat
// maps. An edit while the mode is on draws in debug colours from the frame it goes in. Off, every parameter binds again
// what it bound. Nothing is built either way, and nothing the mode bound or kept outlives it or the avatar. The modes,
// colours, scales and flat maps are the catalogue's (the generic's `debug*` rows). The flat textures, and what the mode
// keeps to put back, follow the doll's owner contract: a
// hidden avatar lets them go, and once shown again the doll's IsGood requests them again and its RebuildCachedData binds
// them, so off gives every area its live original back.
//
// Driven as a frame drives it (edit-swap's harness): the device prepares resources, the scene updates its dynamics, the
// visibility query asks each for its LOD, then the render jobs run. Headless on Carbon's stub AL, on real content. Game
// files are never committed (org rule): the test reads through tools-core's service and skips when it is not running
// (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatar, CjsAvatarController, CjsAvatarDataMgr, CjsAvatarDoll, CjsAvatarFactory, CjsAvatarPart, Tr2InteriorScene } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import { BeClasses } from "../../../npm/dist/blue/exposure/registry.js";
import { normalizeResPath } from "../../../npm/dist/blue/services/path.js";
import { Tr2Mesh } from "../../../npm/dist/trinity/core/mesh/Tr2Mesh.js";
import { Tr2MeshArea } from "../../../npm/dist/trinity/core/mesh/Tr2MeshArea.js";
import { ColorPrefix } from "../../../npm/dist/trinity/resources/procedural/solidColorTexture.js";
import { TriTextureParameter } from "../../../npm/dist/trinity/shader/index.js";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2VisibilityResults } from "../../../npm/dist/trinity/core/context/Tr2VisibilityResults/Tr2VisibilityResults.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import * as CcpLog from "../../../npm/dist/global/logging/ccpLog.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";

// The avatar's ending releases its doll to the desMan; the test runs the desMan's pass (claims, then pending deletes).
await blue.desMan.Initialize(blue);
import { clientResources } from "../../support/clientResources.js";
import { runDesManUntil } from "../../support/claimsRounds.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

const SECOND = 10000000;

/** Blue ticks per frame, at 30 frames a second. */
const FRAME = SECOND / 30;

/** resMan's idle limit for the sweep, in milliseconds: a new manager's autoPurgeMaxIdleMilliseconds. */
const IDLE = 300000;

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

/** Carbon's stub backend on the main-thread context and a device holding one `Tr2RenderJobs` (the bindings test's). */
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

/** A frame of the host's loop (edit-swap's): the device, the scene's update, the visibility query, `look`, the render jobs. */
async function Frame({ device, context, jobs }, scene, frame, look = () => {})
{
    device.animationTime = frame / 30;
    TriDevice.resources._PreparePendingResources();
    scene.Update(frame * FRAME, frame * FRAME);
    scene.VisibilityQuery(new Tr2VisibilityResults(), context);
    look();
    RenderFrame(context, jobs);
    await new Promise(resolve => setTimeout(resolve, 5));
}

/** The first feet option for a sex that ships a model and, worn on the sex's default, hides a body carrier it shows (edit-swap's). */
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
            definition.SetPart("feet", CjsAvatarPart.from({ enabled: true, option }));
            await factory.LoadRecords(definition);
            if (factory.ApplyRules(definition).carriers.some(carrier => !carrier.shown && shown.includes(carrier.path))) return option;
        }
    }
    throw new Error("no " + sex + " feet option hides a carrier");
}

/**
 * Each drawn area's effect and the slot that built it: the areas of each mesh a drawn slot built, then each area a slot
 * built into another slot's mesh, which is its own slot's.
 */
function DrawnEffects(doll)
{
    const slots = new Map();
    for (const [ name, slot ] of doll._slots.map(slot => [ slot.name, slot ]))
    {
        for (const item of slot.built)
        {
            const mesh = BeClasses.DynamicCast(item, Tr2Mesh);
            if (mesh !== null) for (const area of mesh.GetAllAreas()) if (area.effect !== null) slots.set(area.effect, name);
        }
    }
    for (const [ name, slot ] of doll._slots.map(slot => [ slot.name, slot ]))
    {
        for (const item of slot.built)
        {
            const area = BeClasses.DynamicCast(item, Tr2MeshArea);
            if (area !== null && area.effect !== null) slots.set(area.effect, name);
        }
    }
    return slots;
}

/** An effect's texture parameter of a name, or null. */
function Texture(effect, name)
{
    return BeClasses.DynamicCast(effect.GetResourceByName(name), TriTextureParameter);
}

/** What every texture parameter of every drawn area's effect holds, by parameter. */
function Bindings(doll)
{
    const bindings = new Map();
    for (const effect of DrawnEffects(doll).keys())
    {
        for (const resource of effect.resources)
        {
            const parameter = BeClasses.DynamicCast(resource, TriTextureParameter);
            if (parameter !== null) bindings.set(parameter, parameter.resource);
        }
    }
    return bindings;
}

/** A texture's path, or "" for none or a pathless one. */
function PathOf(texture)
{
    return texture === null ? "" : texture.GetPath();
}

/**
 * Whether every drawn area draws in the flat mode: its diffuse map binds its slot's colour (the doll's, scaled by the
 * catalogue's row for its effect's file), and each of the catalogue's flat maps it has binds its path. Counts what it saw.
 */
function DrawsFlat(doll, generic)
{
    const slots = DrawnEffects(doll), colours = new Set();
    let areas = 0, scaled = 0, good = slots.size > 0;
    for (const [ effect, name ] of slots)
    {
        const colour = doll._debugColors.get(name);
        if (colour === undefined) return { good: false };
        colours.add(colour);

        const row = generic.debugColorScales.find(entry => entry.name === normalizeResPath(effect.effectFilePath));
        const scale = row === undefined ? 1 : row.value;
        if (row !== undefined) scaled++;
        const diffuse = Texture(effect, generic.debugColorMap);
        if (diffuse !== null)
        {
            areas++;
            const path = ColorPrefix + [ colour[0] * scale, colour[1] * scale, colour[2] * scale, colour[3] ].join(",");
            if (PathOf(diffuse.resource) !== normalizeResPath(path)) good = false;
        }
        for (const flat of generic.debugTextures)
        {
            const parameter = Texture(effect, flat.name);
            if (parameter !== null && PathOf(parameter.resource) !== normalizeResPath(flat.value)) good = false;
        }
    }
    return { good, areas, scaled, slots: new Set(slots.values()).size, colours: colours.size };
}

/**
 * Each composed texture of a doll by its output name; a texture parameter's binding as a composed output's name (its
 * target, or its sRGB copy, `publishedTargets`), else its texture's path.
 */
function Binding(doll, texture)
{
    for (const [ name, target ] of doll.targets.map(item => [ item.name, item ])) if (target === texture) return "output:" + name;
    for (const [ name, copy ] of doll._publisher.publishedTargets.map(item => [ item.name, item ])) if (copy === texture) return "output:" + name;
    return PathOf(texture);
}

/** Whether two dolls' models bind the same textures, mesh by mesh, area by area, parameter by parameter. */
function SameBindings(a, b)
{
    const x = a.model.GetMeshes(), y = b.model.GetMeshes();
    if (x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++)
    {
        const p = x[i].GetAllAreas(), q = y[i].GetAllAreas();
        if (p.length !== q.length) return false;
        for (let j = 0; j < p.length; j++)
        {
            if ((p[j].effect === null) !== (q[j].effect === null)) return false;
            if (p[j].effect === null) continue;
            for (const resource of p[j].effect.resources)
            {
                const parameter = BeClasses.DynamicCast(resource, TriTextureParameter);
                if (parameter === null) continue;
                const other = Texture(q[j].effect, parameter.name);
                if (other === null || Binding(a, parameter.resource) !== Binding(b, other.resource)) return false;
            }
        }
    }
    return true;
}

test("the flat debug mode binds each drawn area's own effect to flat maps; an edit while on draws in them; off binds again what each bound; nothing is built or outlives the mode", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const gpu = Device(t);
    const errors = CaptureErrors(t);
    const { controller, factory, mgr } = Controller();
    const generic = mgr.GetGenericData();
    let frame = 0;

    // The modes are the catalogue's, named and labelled there.
    const modes = controller.GetDebugModeListData();
    const name = value => modes.find(mode => mode.value === value).name;
    assert.ok(modes.some(mode => mode.value === CjsAvatar.DebugMode.DEBUG_NONE) && modes.some(mode => mode.value === CjsAvatar.DebugMode.DEBUG_FLAT), "the catalogue lists off and flat");
    assert.ok(modes.every(mode => mode.label !== ""), "every mode has a label");
    assert.throws(() => controller.SetDebugMode("no such mode"), /no debug mode/);

    const avatar = await controller.LoadDefault("female");
    t.after(() => avatar.Destruct());
    const doll = avatar.GetFrontDoll();
    await UntilGood(gpu.device, doll);
    await ComposeUntilDone(doll, gpu.context, gpu.jobs);
    const scene = new Tr2InteriorScene();
    t.after(() => scene.Destruct());
    scene.AddDynamic(avatar);
    for (let i = 0; i < 3; i++) await Frame(gpu, scene, ++frame);
    assert.ok(avatar.debugMode === CjsAvatar.DebugMode.DEBUG_NONE && controller.GetDebugMode() === name(CjsAvatar.DebugMode.DEBUG_NONE), "off by default");

    // Before: the slots, the drawn effects and what each texture parameter holds.
    const slots = new Map(doll._slots.map(slot => [ slot.name, slot ])), effects = Array.from(DrawnEffects(doll).keys()), before = Bindings(doll);
    const same = () => doll._slots.length === slots.size && Array.from(slots).every(([ slot, value ]) => doll.GetSlot(slot) === value)
        && Array.from(DrawnEffects(doll).keys()).every((effect, i) => effect === effects[i]);

    // Flat: each area keeps its own effect, its maps bound flat in its slot's colour, from the next frame.
    controller.SetDebugMode(name(CjsAvatar.DebugMode.DEBUG_FLAT));
    assert.ok(avatar.debugMode === CjsAvatar.DebugMode.DEBUG_FLAT);
    await Frame(gpu, scene, ++frame);
    const flat = DrawsFlat(doll, generic);
    assert.ok(flat.good, "flat: every drawn area's maps are its slot's flat maps");
    assert.ok(flat.slots > 1 && flat.colours === Math.min(flat.slots, generic.debugColors.length), "flat: each slot its own colour, the palette in turn");
    assert.ok(flat.scaled > 0, "flat: some areas draw with an effect whose colour is scaled");
    assert.ok(same(), "flat: no slot or effect was built again");
    assert.ok(!doll.IsUpdatePending(), "flat: no update pending");
    assert.ok(Array.from(before.keys()).every(parameter => !doll._debugParameters.includes(parameter) || doll._debugSaved[doll._debugParameters.indexOf(parameter)].original === before.get(parameter)), "flat: what each parameter held is kept");
    const shown = new Set(Array.from(Bindings(doll).values()));

    // Off: every parameter holds again what it held, and the mode keeps nothing.
    controller.SetDebugMode(name(CjsAvatar.DebugMode.DEBUG_NONE));
    await Frame(gpu, scene, ++frame);
    assert.ok(Array.from(before).every(([ parameter, texture ]) => parameter.resource === texture), "off: every parameter holds what it held before");
    assert.ok(doll._debugSaved.length === 0 && doll._debugParameters.length === 0 && doll._debugBinds === null && doll._debugColors.size === 0, "off: the mode keeps nothing");
    assert.ok(Array.from(Bindings(doll).values()).every(texture => !shown.has(texture) || Array.from(before.values()).includes(texture)), "off: no parameter holds a flat texture it did not hold before");
    assert.ok(same(), "off: no slot or effect was built again");

    // An edit while on: the frame that first draws it draws it in debug colours.
    controller.SetDebugMode(name(CjsAvatar.DebugMode.DEBUG_FLAT));
    await Frame(gpu, scene, ++frame);
    const option = await FeetHidingCarrier(factory, mgr, "female");
    await controller.SetOption("feet", option);
    await controller.SetEnabled("feet", true);
    assert.ok(doll.IsUpdatePending(), "the edit's slots are pending");
    let committed = 0, inColours = false;
    for (let i = 0; i < 12000 && committed === 0; i++)
    {
        await Frame(gpu, scene, ++frame, () =>
        {
            if (doll.IsUpdatePending()) return;
            committed = frame;
            inColours = DrawsFlat(doll, generic).good;
        });
    }
    assert.ok(committed > 0, "the edit went in");
    assert.ok(doll.GetSlot("feet") !== null, "the feet are drawn");
    assert.ok(inColours, "edit: the frame the edit goes in draws every area in its slot's flat maps");
    const drawn = new Set(Bindings(doll).keys());
    assert.ok(doll._debugParameters.every(parameter => drawn.has(parameter)), "edit: the mode keeps nothing for an area that ended");
    for (let i = 0; i < 3; i++) await Frame(gpu, scene, ++frame);
    assert.ok(DrawsFlat(doll, generic).good, "edit: the areas stay in their flat maps once their outputs are bound");

    // Off after the edit: the doll binds what a fresh build of the edited definition binds.
    controller.SetDebugMode(name(CjsAvatar.DebugMode.DEBUG_NONE));
    await Frame(gpu, scene, ++frame);
    const fresh = new CjsAvatarDoll();
    t.after(() => fresh.Destruct());
    factory.BuildFromDefinition(controller.GetDefinition(), fresh);
    await UntilGood(gpu.device, fresh);
    await ComposeUntilDone(fresh, gpu.context, gpu.jobs);
    assert.ok(SameBindings(doll, fresh), "off after the edit: every area binds what a fresh build binds");
    assert.ok(doll._debugSaved.length === 0 && doll._debugParameters.length === 0 && doll._debugBinds === null, "off after the edit: the mode keeps nothing");

    // The mode carries to a sex switch, and ends with the avatar.
    controller.SetDebugMode(name(CjsAvatar.DebugMode.DEBUG_FLAT));
    await Frame(gpu, scene, ++frame);
    assert.ok(doll._debugSaved.length > 0 && doll._debugParameters.length === doll._debugSaved.length, "on again: the mode keeps what the parameters held");
    scene.RemoveDynamic(avatar);
    avatar.Destruct();
    // The desMan ends at most 1 ms of its backlog a pass, oldest first: passes run until it reaches the doll.
    runDesManUntil(blue.desMan, () => doll.IsPendingDestruct());
    assert.ok(doll._debugSaved.length === 0 && doll._debugParameters.length === 0 && doll._debugBinds === null && doll._debugGeneric === null, "the mode ends with the avatar's doll");
    const male = await controller.LoadDefault("male");
    t.after(() => male.Destruct());
    assert.ok(male.debugMode === CjsAvatar.DebugMode.DEBUG_FLAT, "a sex switch keeps the mode");

    t.diagnostic(flat.areas + " areas over " + flat.slots + " slots in " + flat.colours + " colours, " + flat.scaled + " scaled; feet " + option + " in at frame " + committed);
    assert.ok(errors.filter(line => /^Avatar/u.test(line)).length === 0, "no avatar errors: " + errors.filter(line => /^Avatar/u.test(line)).join("; "));
});

/** A camera two metres in front of the avatar at chest height, looking at it (edit-stale-inputs'). */
const VIEW = mat4.lookAt(mat4.create(), [ 0, 1.2, 2 ], [ 0, 1.2, 0 ], [ 0, 1, 0 ]);
const PROJECTION = mat4.perspective(mat4.create(), 1, 1, 0.1, 100);

/**
 * A frame of the host's loop that draws (edit-stale-inputs'): the device's preparation, the scene's update (where the
 * avatar asks its doll's IsGood, `CjsAvatar.PrePhysicsUpdate`), the camera and the visibility query, then the scene's
 * render, which collects each visible object's batches, and the render jobs.
 */
async function ShownFrame({ device, context, jobs }, scene, frame)
{
    device.animationTime = frame / 30;
    TriDevice.resources._PreparePendingResources();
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

/**
 * What the parameters the flat mode binds hold, by parameter: each drawn area's `debugColorMap` and `debugTextures`
 * parameter. The others are not the mode's (a drawn effect's own lookups, which no owner links).
 */
function DebugBindings(doll, generic)
{
    const bindings = new Map();
    for (const effect of DrawnEffects(doll).keys())
    {
        for (const name of [ generic.debugColorMap, ...generic.debugTextures.map(row => row.name) ])
        {
            const parameter = Texture(effect, name);
            if (parameter !== null) bindings.set(parameter, parameter.resource);
        }
    }
    return bindings;
}

/** The textures the flat mode's parameters of every drawn area hold (`DebugBindings`). */
function FlatTextures(doll, generic)
{
    const textures = new Set(DebugBindings(doll, generic).values());
    textures.delete(null);
    return textures;
}

/** Whether a texture is the composed target of one of the doll's outputs, or its sRGB copy, which resMan does not hold. */
function IsTarget(doll, texture)
{
    for (const target of doll.targets) if (target === texture) return true;
    for (const copy of doll._publisher.publishedTargets) if (copy === texture) return true;
    return false;
}

/** Each composed output's target and sRGB copy of a doll, to the output's name. */
function OutputsOf(doll)
{
    const outputs = new Map();
    for (const [ name, target ] of doll.targets.map(item => [ item.name, item ])) outputs.set(target, name);
    for (const [ name, copy ] of doll._publisher.publishedTargets.map(item => [ item.name, item ])) outputs.set(copy, name);
    return outputs;
}

test("the flat debug mode's textures and what it keeps follow the doll's owner contract: let go of while hidden, requested and bound again when shown, and off gives every area its live original", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const resMan = await Content(t);
    const gpu = Device(t);
    const errors = CaptureErrors(t);
    const { controller, factory, mgr } = Controller();
    const generic = mgr.GetGenericData();
    const modes = controller.GetDebugModeListData();
    const name = value => modes.find(mode => mode.value === value).name;
    let frame = 0, time = resMan.motherLode.GetActivityTime();

    const avatar = await controller.LoadDefault("female");
    t.after(() => avatar.Destruct());
    const doll = avatar.GetFrontDoll();
    await UntilGood(gpu.device, doll);
    await ComposeUntilDone(doll, gpu.context, gpu.jobs);
    const scene = new Tr2InteriorScene();
    t.after(() => scene.Destruct());
    scene.AddDynamic(avatar);
    for (let i = 0; i < 3; i++) await ShownFrame(gpu, scene, ++frame);
    const before = DebugBindings(doll, generic), outputs = OutputsOf(doll);

    // On, shown: the areas draw their flat maps.
    controller.SetDebugMode(name(CjsAvatar.DebugMode.DEBUG_FLAT));
    for (let i = 0; i < 3; i++) await ShownFrame(gpu, scene, ++frame);
    assert.ok(DrawsFlat(doll, generic).good, "on: every drawn area's maps are its slot's flat maps");
    const flats = FlatTextures(doll, generic);

    // Hidden past resMan's idle limit twice over: nothing collects the avatar, so its links expire and the sweep purges
    // or caches what nothing renewed; the cache's budget then drops what it cached (edit-stale-inputs' Sweep and
    // DropCache). resMan tells the doll of each it holds a link to (`RemoveCachedData`).
    scene.RemoveDynamic(avatar);
    time += 2 * IDLE;
    resMan.OnTick(0, 0, null, time * 10000);
    for (let i = 0; i < 3; i++) await ShownFrame(gpu, scene, ++frame);
    resMan.PurgeInactive({ time: time + 1, maxIdleMilliseconds: IDLE });
    const size = resMan.motherLode.GetCacheSize();
    resMan.motherLode.SetCacheSize(0);
    resMan.motherLode.SetCacheSize(size);
    assert.ok(Array.from(flats).every(texture => resMan.GetResourceStatus(texture).purged), "hidden: resMan let go of every flat texture");
    assert.ok(Array.from(FlatTextures(doll, generic)).every(texture => !flats.has(texture)), "hidden: no parameter holds a flat texture resMan let go of");
    const gone = Array.from(new Set(before.values())).filter(texture => texture !== null && !IsTarget(doll, texture) && resMan.GetResourceStatus(texture).purged);

    // Shown again, an edit: the doll requests its flat textures again and binds them; the edit draws in them too.
    scene.AddDynamic(avatar);
    const option = await FeetHidingCarrier(factory, mgr, "female");
    await controller.SetOption("feet", option);
    await controller.SetEnabled("feet", true);
    for (let i = 0; i < 12000 && (doll.IsUpdatePending() || !doll.IsComposed()); i++) await ShownFrame(gpu, scene, ++frame);
    assert.ok(!doll.IsUpdatePending() && doll.GetSlot("feet") !== null, "the edit went in");
    for (let i = 0; i < 3; i++) await ShownFrame(gpu, scene, ++frame);
    assert.ok(DrawsFlat(doll, generic).good, "shown again: every drawn area's maps are its slot's flat maps");
    const again = FlatTextures(doll, generic);
    assert.ok(Array.from(again).every(texture => !flats.has(texture) && texture.IsGood()), "shown again: each flat texture is a good one resMan holds now, none it let go of");

    // Off: every area that drew before draws its live original, the very object it held where resMan kept it, else the
    // one resMan holds for its path now; no area keeps a flat texture.
    controller.SetDebugMode(name(CjsAvatar.DebugMode.DEBUG_NONE));
    for (let i = 0; i < 2000; i++)
    {
        await ShownFrame(gpu, scene, ++frame);
        if (doll.IsGood() && doll.IsComposed()) break;
    }
    const drawn = DebugBindings(doll, generic), kept = Array.from(before).filter(([ parameter ]) => drawn.has(parameter));
    assert.ok(kept.length > 0, "off: areas that drew before still draw");
    // A composed output's binding is live when it is the output's target or its current sRGB copy: a copy resMan's
    // expiry released (`RemoveCachedData`) is made again, as a new texture.
    const live = (parameter, texture) => outputs.has(texture)
        ? parameter.resource !== null && (parameter.resource === doll.GetTarget(outputs.get(texture)) || parameter.resource === doll._publisher.GetPublishedTarget(outputs.get(texture)))
        : parameter.resource === texture
        ? !resMan.GetResourceStatus(texture).purged
        : texture !== null && !IsTarget(doll, texture) && resMan.GetResourceStatus(texture).purged && parameter.resource === resMan.GetResource(texture.GetPath()) && parameter.resource.IsGood();
    const stale = kept.filter(([ parameter, texture ]) => texture !== null && !live(parameter, texture));
    assert.equal(stale.length, 0, "off: every area holds its live original: " + stale.slice(0, 4).map(([ parameter, texture ]) => parameter.name + " " + PathOf(texture)).join(" | "));
    assert.ok(Array.from(drawn.values()).every(texture => !flats.has(texture) && !again.has(texture) || Array.from(before.values()).includes(texture)), "off: no area holds a flat texture it did not hold before");
    assert.ok(doll._debugSaved.length === 0 && doll._debugParameters.length === 0 && doll._debugBinds === null, "off: the mode keeps nothing");

    t.diagnostic(flats.size + " flat textures let go of and requested again; " + gone.length + " originals let go of while hidden; " + kept.length + " parameters kept across the edit");
    assert.ok(errors.filter(line => /^Avatar/u.test(line)).length === 0, "no avatar errors: " + errors.filter(line => /^Avatar/u.test(line)).join("; "));
});
