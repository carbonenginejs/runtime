// A failing part does not fail the character (character plan, Rules: Failure), and the catalogue refuses what it
// cannot build before a part is written. On a built male avatar, the ways one part can fail are made to happen: a map
// its build reads does not load (a missing path laid over the catalogue's answer), its content cannot be read when it is
// built again (its bake layers throw), and its content cannot be read in a colour edit. Each is logged once; the part
// draws without the map, or is left out (not drawn, and the rules run without it); the rest of the character builds,
// composes and goes in; a later edit of another part does not read it again; the next edit of the part does. Then the catalogue's own refusals: the archetype lists only
// offered foundations, as today's `FetchFoundationOptions` did, and an option it does not offer is refused before the
// definition changes; and an accessory's palette follows its part type's palette order, as today's library chose it.
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads through tools-core's service
// and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import {
    CjsAvatarCompositor, CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, CjsAvatarSources, Tr2InteriorScene
} from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2VisibilityResults } from "../../../npm/dist/trinity/core/context/Tr2VisibilityResults/Tr2VisibilityResults.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import * as CcpLog from "../../../npm/dist/global/logging/ccpLog.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;
const skip = resources.skip ?? false;

const SECOND = 10000000;

/** Blue ticks per frame, at 30 frames a second. */
const FRAME = SECOND / 30;

/** A map path the index does not hold, laid over a part's first map. */
const MISSING = "res:/graphics/character/male/paperdoll/no/such/missing_d.png";

let index = null;

/**
 * Blue's services reading the character content from tools-core, for one test; they are put back after it.
 * @param {import("node:test").TestContext} t The test.
 * @returns {Promise<void>}
 */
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
}

/**
 * Carbon's stub backend on the main-thread context and a device holding one `Tr2RenderJobs` (edit-swap.test.js's).
 * @param {import("node:test").TestContext} t The test.
 * @returns {{ device: TriDevice, context: object, jobs: Tr2RenderJobs }}
 */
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

/**
 * A controller over a new catalogue holding the shipped data, its factory and that catalogue.
 * @returns {{ controller: CjsAvatarController, factory: CjsAvatarFactory, mgr: CjsAvatarDataMgr }}
 */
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

/**
 * Collects the error log lines raised while a test runs.
 * @param {import("node:test").TestContext} t The test.
 * @returns {string[]}
 */
function CaptureErrors(t)
{
    const lines = [];
    const sink = (channel, type, userData, message) => { lines.push(String(message)); };
    CcpLog.RegisterLogEcho(sink, CcpLog.LogType.LOGTYPE_ERR);
    t.after(() => CcpLog.UnregisterLogEcho(sink));
    return lines;
}

/**
 * One frame of the host's loop: the device's preparation, the scene's update, the visibility query that asks the avatar
 * for its LOD (`SetLOD`, where an edit goes in), then the render jobs (edit-swap.test.js's).
 * @param {{ device: TriDevice, context: object, jobs: Tr2RenderJobs }} gpu The device, context and render jobs.
 * @param {Tr2InteriorScene} scene The scene.
 * @param {number} frame The frame number.
 * @returns {Promise<void>}
 */
async function Frame(gpu, scene, frame)
{
    gpu.device.animationTime = frame / 30;
    gpu.device._PreparePendingResources();
    scene.Update(frame * FRAME, frame * FRAME);
    scene.VisibilityQuery(new Tr2VisibilityResults(), gpu.context);
    RenderFrame(gpu);
    await new Promise(resolve => setTimeout(resolve, 5));
}

/**
 * One device tick and one frame of the render jobs (`TriDevice.Render`'s bracket; edit-swap.test.js's).
 * @param {{ device: TriDevice, context: object, jobs: Tr2RenderJobs }} gpu The device, context and render jobs.
 * @returns {void}
 */
function RenderFrame({ device, context, jobs })
{
    device._PreparePendingResources();
    Tr2Renderer.BeginFrame();
    Tr2Renderer.BeginRenderContext();
    try { jobs.Run(0, 0, context); }
    finally
    {
        Tr2Renderer.EndRenderContext();
        Tr2Renderer.EndFrame();
    }
}

/**
 * Frames until the avatar's doll holds no pending edit (`CjsAvatarDoll.IsUpdatePending`), the same doll throughout.
 * @param {{ device: TriDevice, context: object, jobs: Tr2RenderJobs }} gpu The device, context and render jobs.
 * @param {Tr2InteriorScene} scene The scene.
 * @param {object} avatar The avatar.
 * @param {object} doll The doll shown.
 * @param {{ frame: number }} clock The frame counter.
 * @returns {Promise<object>} The doll.
 */
async function UntilIn(gpu, scene, avatar, doll, clock)
{
    for (let i = 0; i < 12000; i++)
    {
        assert.ok(avatar.GetFrontDoll() === doll, "the same doll");
        if (!doll.IsUpdatePending()) return doll;
        await Frame(gpu, scene, ++clock.frame);
    }
    throw new Error("the edit never went in");
}

/**
 * Whether a doll's skin layers draw a colour in area 1.
 * @param {object} doll The doll.
 * @param {number[]} colour The colour.
 * @returns {boolean}
 */
function SkinDraws(doll, colour)
{
    const layers = doll.GetSlot("skin").layers.filter(layer => layer.colours !== null);
    return layers.length > 0 && layers.every(layer => JSON.stringify(Array.from(layer.colours[0])) === JSON.stringify(colour));
}

test("a part whose map does not load, or whose content cannot be read, draws without it or keeps what it drew; the rest goes in and takes edits", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const gpu = Device(t), errors = CaptureErrors(t), clock = { frame: 0 };
    const { controller, factory, mgr } = Controller();
    const avatar = await controller.LoadDefault("male");
    t.after(() => avatar.Destruct());
    const scene = new Tr2InteriorScene();
    t.after(() => scene.Destruct());
    // The first doll good and composed before the scene draws (edit-swap.test.js's order: the composing jobs set the
    // viewport the visibility query reads).
    const first = avatar.GetFrontDoll();
    for (let i = 0; i < 12000 && !first.IsGood(); i++)
    {
        gpu.device._PreparePendingResources();
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    for (let i = 0; i < 6000 && !(gpu.jobs.once.length === 0 && first.marked.size === 0); i++)
    {
        first.Update(0);
        RenderFrame(gpu);
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    scene.AddDynamic(avatar);
    const slots = doll => mgr.ListPartTypeNames().filter(name => doll.GetSlot(name) !== null).sort();
    const meshes = doll => Array.from(doll.model.GetMeshes(), mesh => mesh.geometryResPath + "#" + mesh.meshIndex).sort();
    const shown = slots(first), shownMeshes = meshes(first);

    // (a) Shoes whose first map's path the index does not hold: the shoes draw without it; the rest stands.
    await controller.LoadOptionData("feet");
    const [ shoes, otherShoes ] = controller.ListOptionNames("feet");
    const where = mgr.GetOptionFolderData("male", "feet", shoes, "", "");
    const maps = mgr.GetPartMapData.bind(mgr);
    t.mock.method(mgr, "GetPartMapData", (partName, option, variation) =>
    {
        const answer = maps(partName, option, variation);
        if (partName === where.base && answer.roles.length > 0) answer.roles[0] = { ...answer.roles[0], path: MISSING };
        return answer;
    });
    const doll = first;
    await controller.SetOption("feet", shoes);
    await controller.SetEnabled("feet", true);
    await UntilIn(gpu, scene, avatar, doll, clock);
    assert.ok(errors.some(line => line.includes("part type feet") && line.includes(MISSING)), "the missing map is logged with its part type");
    assert.ok(doll.GetSlot("feet") !== null, "the shoes are built");
    assert.deepEqual(slots(doll), [ ...new Set([ ...shown, "feet" ]) ].sort(), "every other part stands");
    mgr.GetPartMapData.mock.restore();

    // A later edit applies, in place on the shown doll.
    controller.SetColor("skin", 1, [ 1, 0, 0, 1 ]);
    assert.ok(!doll.IsUpdatePending() && SkinDraws(doll, [ 1, 0, 0, 1 ]), "a colour edit applies after the failure, at once");

    // (b) Other shoes' content cannot be read as they are built (their bake layers throw): logged before any build class
    // touches the doll; the shoes are left out, their meshes with them, and the rules run without them; the rest goes in.
    const layers = CjsAvatarSources.getLayers;
    const breaking = name => t.mock.method(CjsAvatarSources, "getLayers", (part, partType, source) =>
    {
        if (partType.name === name) throw new Error("a broken part");
        return layers(part, partType, source);
    });
    breaking("feet");
    let logged = errors.length;
    await controller.SetOption("feet", otherShoes);
    await UntilIn(gpu, scene, avatar, doll, clock);
    assert.ok(errors.length === logged + 1 && errors.at(-1).includes("feet's option") && errors.at(-1).includes("a broken part"), "the failure is logged once, with its part type and option");
    assert.ok(doll.GetSlot("feet") === null && doll.build.failures.some(failure => failure.name === "feet" && failure.read), "the shoes are left out");
    assert.deepEqual(slots(doll), shown, "every other part stands");
    assert.deepEqual(meshes(doll), shownMeshes, "no shoe mesh is in the model; the carriers the shoes hid show again");
    CjsAvatarSources.getLayers.mock.restore();

    // An edit of another part does not read the shoes again; the next edit of the shoes does, and they are built.
    logged = errors.length;
    controller.SetColor("skin", 1, [ 0, 1, 0, 1 ]);
    assert.ok(SkinDraws(doll, [ 0, 1, 0, 1 ]) && errors.length === logged && doll.GetSlot("feet") === null, "a colour edit applies; the shoes stay out, unread");
    controller.SetColor("feet", 1, [ 1, 0, 0, 1 ]);
    await UntilIn(gpu, scene, avatar, doll, clock);
    const definition = controller.GetDefinition();
    const read = factory._ReadPartSource(definition, "feet", mgr.GetGenericData(), factory._GetOptionFolders(definition), null);
    assert.ok(doll.GetSlot("feet") !== null && doll.GetSlot("feet").built.length > 0 && CjsAvatarCompositor.sameValue(doll.GetSlot("feet").layers, read.layers), "the next edit of the shoes builds them");

    // (c) The skin's content cannot be read in a palette edit: the skin is left out, logged once, and the rest stands.
    breaking("skin");
    logged = errors.length;
    await controller.SetColorVariation("skin", "");
    await UntilIn(gpu, scene, avatar, doll, clock);
    assert.ok(errors.length === logged + 1 && errors.at(-1).includes("skin's option") && errors.at(-1).includes("a broken part"), "the failure is logged once");
    assert.ok(doll.GetSlot("skin") === null, "the skin is left out");
    for (let i = 0; i < 30; i++) await Frame(gpu, scene, ++clock.frame);
    assert.ok(avatar.GetFrontDoll() === doll && doll.IsGood() && doll.IsComposed(), "the doll stays shown, good and composed");

    // Its own colours turned on while it still cannot be read: read again, and left out again.
    controller.SetCustomColors("skin");
    await UntilIn(gpu, scene, avatar, doll, clock);
    assert.ok(doll.GetSlot("skin") === null && controller.GetDefinition().GetPart("skin").customColors, "the skin is left out, its own colours on");
    CjsAvatarSources.getLayers.mock.restore();

    // A plain colour edit of the left-out skin, its own colours on, so its values alone change: it is read again, as
    // any edit of a part the build left out is (`CjsAvatarFactory.UpdateValues`, `UpdateSlots`), and built.
    const updates = t.mock.method(factory, "UpdateSlots");
    controller.SetColor("skin", 1, [ 1, 1, 0, 1 ]);
    assert.equal(updates.mock.callCount(), 1, "the colour edit of a left-out part updates its slots");
    updates.mock.restore();
    await UntilIn(gpu, scene, avatar, doll, clock);
    assert.ok(doll.GetSlot("skin") !== null && SkinDraws(doll, [ 1, 1, 0, 1 ]), "the next edit of the skin builds it");

    // Nothing else failed.
    const expected = line => line.includes(MISSING) || line.includes("a broken part");
    t.diagnostic(errors.filter(line => !expected(line)).length + " other error lines");
    assert.deepEqual(errors.filter(line => /^Avatar/u.test(line) && !expected(line)), [], "no other avatar errors");
});

test("the archetype lists only offered foundations, and an option the catalogue does not offer is refused before the definition changes", { skip, timeout: 1800000 }, async t =>
{
    await Content(t);
    Device(t);
    const unoffered = { female: [ "archetypes/aurashape", "archetypes/drshape", "archetypes/mannequinshape" ], male: [ "archetypes/drshape", "archetypes/mannequinshape" ] };
    for (const sex of [ "female", "male" ])
    {
        const { controller, mgr } = Controller();
        const avatar = await controller.LoadDefault(sex);
        t.after(() => avatar.Destruct());
        const definition = controller.GetDefinition();
        // The edits are checked, not built: the build is the edit tests'.
        t.mock.method(controller, "_UpdateDoll", () => {});

        // Today's offer test (CjsCharacterLibraryManager.FetchFoundationOptions, :1547-1580): a head depends on it, and
        // it ships each required map; the investigation found these archetypes fail it (bug-beard.md).
        await controller.LoadOptionData("archetype");
        const listed = controller.ListOptionNames("archetype"), all = mgr.GetOptionData(sex, "archetype").map(option => option.part);
        assert.deepEqual(all.filter(name => !listed.includes(name)), unoffered[sex], sex);
        for (const name of listed) assert.equal(controller.HasOptionData("archetype", name), true, sex + " " + name);

        // A refused foundation leaves the definition as it was; a later edit applies.
        const before = definition.GetPart("archetype").option;
        await assert.rejects(controller.SetOption("archetype", "archetypes/mannequinshape"), /offers no archetype option archetypes\/mannequinshape/u);
        assert.equal(definition.GetPart("archetype").option, before, sex + ": the archetype is unchanged");
        await assert.rejects(controller.SetOption("hair", "no_such_hair"), /offers no hair option no_such_hair/u);
        await controller.LoadOptionData("hair");
        const hair = controller.ListOptionNames("hair")[0];
        await controller.SetOption("hair", hair);
        assert.equal(definition.GetPart("hair").option, hair, sex + ": a later edit applies");
    }
});

test("an accessory's palette follows its part type's palette order: goggles take their first palette, as today's library chose", { skip, timeout: 1800000 }, async t =>
{
    await Content(t);
    Device(t);
    const { controller, mgr } = Controller();
    const avatar = await controller.LoadDefault("male");
    t.after(() => avatar.Destruct());
    // The edits are checked, not built: the build is the edit tests'.
    t.mock.method(controller, "_UpdateDoll", () => {});
    await controller.LoadOptionData("glasses");

    // Today's ResolveColors (CjsCharacterLibraryManager.js:1199-1207): provided, else the .type's variant, else the first.
    assert.deepEqual(Array.from(mgr.GetPartTypeData("glasses").paletteOrder), [ "provided", "variant", "first" ]);
    const goggles = controller.ListOptionNames("glasses").find(name => name.endsWith("goggles_01"));
    assert.ok(goggles !== undefined, "the goggles are offered");
    await controller.SetOption("glasses", goggles);
    await controller.SetEnabled("glasses", true);
    const root = mgr.GetGenericData().sexes.find(value => value.name === "male").root, where = mgr.GetOptionFolderData("male", "glasses", goggles, "", "");
    const palettes = mgr.GetPartPaletteData(where.base, root + where.path, where.variation, "", "", where.colorVariant);
    assert.ok(palettes.palettes.length > 0, "the goggles ship a palette");
    assert.equal(palettes.palette, palettes.palettes[0].path, "the first palette is chosen");
    assert.ok(controller.GetPartColorData("glasses") !== null, "the goggles draw in colours");

    // A chosen palette wins, as `provided`.
    const chosen = palettes.palettes.at(-1).path;
    assert.equal(mgr.GetPartPaletteData(where.base, root + where.path, where.variation, chosen, "", where.colorVariant).palette, chosen);

    // An order the part type holds that no rule reads is refused at load.
    const data = CjsAvatarDataMgr.shippedData();
    data.partType.find(row => row.name === "glasses").paletteOrder = [ "provided", "last" ];
    assert.throws(() => new CjsAvatarDataMgr().SetData(data), /Part type glasses has an unknown paletteOrder "last"/u);
});
