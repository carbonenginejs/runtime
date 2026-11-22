// What in-place edits end and keep (character plan, layer 10 review fixes; Rules: Edits build only what they touch):
// every edit but a sex switch ends in one door, `CjsAvatarFactory.UpdateSlots`, a colour, sculpt, archetype or part
// edit alike, and none builds a doll; an edit of values no record names (a part's own colours, the sculpt) loads no
// records; the sculpt keys each morph in lower case, as its bake does; the controller clears the part flags only once
// its update returned;
// a mesh dependant whose model did not load has no slot, and hiding it is no error; and the doll ends what an edit drops:
// a recomposed tattoo layer's effect, its bake's effect and its bake target, and a full-colour copy no area samples any
// more, so editing over and over leaves as many live effects and render targets as it started with.
//
// The controller tests are headless with stand-ins for the factory and avatar. The doll tests run on Carbon's stub AL
// and read through tools-core's service, skipping when it is not running (CJS_TOOLS_SERVER, default
// http://127.0.0.1:5510). Game files are never committed (org rule).
import test from "node:test";
import assert from "node:assert/strict";
import {
    CjsAvatarController, CjsAvatarDataMgr, CjsAvatarDefinition, CjsAvatarDoll, CjsAvatarDollSlot, CjsAvatarFactory, CjsAvatarPart
} from "../../../npm/dist/character/index.js";
import { Tr2SkinnedModel } from "../../../npm/dist/character/trinity/trinityCore/Tr2SkinnedModel.js";
import { Tr2Mesh } from "../../../npm/dist/trinity/core/mesh/Tr2Mesh.js";
import { Tr2MeshArea } from "../../../npm/dist/trinity/core/mesh/Tr2MeshArea.js";
import { Tr2Effect } from "../../../npm/dist/trinity/shader/Tr2Effect.js";
import { TriBatchType } from "../../../npm/dist/global/consts/graphics/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import * as CcpLog from "../../../npm/dist/global/logging/ccpLog.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

const SECOND = 10000000;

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

/** A factory over a new catalogue holding the shipped data, and that catalogue. */
function Factory()
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    return { factory, mgr };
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

/**
 * Puts a doll's pending update in once its slots are good, as the avatar does at its visibility query (`CjsAvatar.SetLOD`),
 * ticking the device's preparation between asks.
 * @returns {Promise<boolean>} Whether the model gained or lost a mesh (`CjsAvatarDoll.CommitUpdate`).
 */
async function Commit(device, doll)
{
    for (let i = 0; i < 12000; i++)
    {
        device._PreparePendingResources();
        if (!doll.IsUpdatePending()) return false;
        if (doll.IsUpdateGood()) return doll.CommitUpdate();
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error("the update never became good");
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

/** A controller over a stand-in factory and avatar: the factory's doors record their calls or answer `answers`. */
function StandIn(definition, answers)
{
    const calls = [], doll = {};
    const factory = {
        GetArchetypeName: () => "archetype",
        GetSculptLimitData: () => [ { name: "fatshape", min: -1, max: 1 } ],
        GetDefaultMorphData: () => [ { name: "thinshape", value: 0.25 } ],
        GetSculptRangeData: () => 2,
        HasPartTypeData: () => true,
        HasOptionData: () => true,
        GetOptionPaletteData: () => ({ optionPalette: "", secondaryPalettes: false, secondaryPaletteFallback: "" }),
        LoadRecords: async () => { calls.push([ "LoadRecords" ]); return true; },
        LoadModels: async () => { calls.push([ "LoadModels" ]); return true; },
        UpdateSlots: (...args) => { calls.push([ "UpdateSlots", args[1], args[2] ]); answers.UpdateSlots(); },
        BuildFromDefinition: () => assert.fail("an edit builds no doll")
    };
    const controller = new CjsAvatarController();
    controller.SetFactory(factory);
    controller._definition = definition;
    controller._avatar = { GetFrontDoll: () => doll };
    return { controller, calls, doll };
}

/** A definition with an archetype part sculpted in the bake's spelling (lower case) and a skin part, flags clear. */
function Definition()
{
    const definition = new CjsAvatarDefinition();
    definition.sex = "female";
    definition.SetPart("archetype", CjsGraph.from(CjsAvatarPart, { option: "archetypes/a", sculpt: { fatshape: 0.5, cheeksupper_rightshape: 0.75 } }));
    definition.SetPart("skin", CjsGraph.from(CjsAvatarPart, { option: "skin/a" }));
    for (const name of definition.GetPartTypeNames()) definition.GetPart(name).ClearDirty();
    definition.ClearDirty();
    return definition;
}

test("SetSculpt keys each morph in lower case and updates the doll without loading records", t =>
{
    // Held to the limits, so a limit spelt otherwise clamps (panel-doors.test.js covers the free default).
    CjsAvatarController.characterSculptRestricted = true;
    t.after(() => { CjsAvatarController.characterSculptRestricted = false; });
    const definition = Definition(), archetype = definition.GetPart("archetype");
    const { controller, calls, doll } = StandIn(definition, { UpdateSlots: () => {} });

    // A caller's spelling of a morph the part holds: one key, taken out at 0.
    controller.SetSculpt({ fatShape: 0 });
    assert.deepEqual(Object.fromEntries(archetype.sculpt), { cheeksupper_rightshape: 0.75 });
    assert.deepEqual(calls, [ [ "UpdateSlots", doll, [ "archetype" ] ] ], "no record load: the one door");
    assert.equal(archetype.IsDirty(), false, "the flags are taken");

    // Any spelling, clamped to the limit the files spell otherwise.
    calls.length = 0;
    controller.SetSculpt({ FATSHAPE: 3 });
    assert.equal(archetype.sculpt.get("fatshape"), 1);
    controller.SetSculpt({ FatShape: 1, CHEEKSUPPER_RIGHTSHAPE: 0.75 });
    assert.equal(calls.length, 1, "the weights it already bakes are no edit");

    // A default morph keeps its 0.
    controller.SetSculpt({ thinShape: 0 });
    assert.equal(archetype.sculpt.get("thinshape"), 0);
    assert.deepEqual(Array.from(archetype.sculpt.keys()).sort(), [ "cheeksupper_rightshape", "fatshape", "thinshape" ]);
});

test("SetColors updates the doll without loading records; an update that throws leaves the part flags set", async () =>
{
    const definition = Definition(), skin = definition.GetPart("skin");
    let fail = false;
    const { controller, calls, doll } = StandIn(definition, { UpdateSlots: () => { if (fail) throw new Error("update failed"); } });

    const white = [ 1, 1, 1, 1 ];
    controller.SetColors("skin", [ white, white, white ], [ white, white, white ]);
    assert.deepEqual(calls, [ [ "UpdateSlots", doll, [ "skin" ] ] ]);
    assert.equal(skin.customColors, true);
    assert.equal(skin.IsDirty(), false);

    // A palette edit loads its records first; the flags are cleared once the update ran, and not before.
    calls.length = 0;
    fail = true;
    await assert.rejects(controller.SetColorVariation("skin", "pale"), /update failed/u);
    assert.equal(skin.IsDirty(), true, "the failed update's part is still flagged");
    assert.equal(definition.IsDirty(), false, "the definition's bit is cleared before the update, so it is not run again until an edit");

    fail = false;
    await controller.SetColorVariation("skin", "dark");
    assert.deepEqual(calls.filter(call => call[0] === "UpdateSlots").map(call => call[2]), [ [ "skin" ], [ "skin" ] ], "the next update still sees the part");
    assert.ok(calls.filter(call => call[0] === "LoadRecords").length === 2, "each palette edit loaded its records");
    assert.equal(skin.IsDirty(), false);
});

test("colour, sculpt, archetype and part edits all end in the one door, UpdateSlots; none builds a doll or returns an avatar", async () =>
{
    const definition = Definition();
    const { controller, calls, doll } = StandIn(definition, { UpdateSlots: () => {} });
    const white = [ 1, 1, 1, 1 ];

    controller.SetColors("skin", [ white, white, white ], [ white, white, white ]);
    controller.SetSculpt({ fatShape: 0.25 });
    assert.equal(await controller.SetOption("archetype", "archetypes/b"), undefined, "another foundation is an edit of the same avatar");
    await controller.SetTuck("skin", 1);

    const updates = calls.filter(call => call[0] === "UpdateSlots");
    assert.ok(updates.every(call => call[1] === doll), "every update is of the shown doll");
    assert.deepEqual(updates.slice(0, 4).map(call => call[2]), [ [ "skin" ], [ "archetype" ], [ "archetype" ], [ "skin" ] ], "one update per edit, of what it flagged");
    assert.deepEqual(calls.slice(2, 5).map(call => call[0]), [ "LoadRecords", "LoadRecords", "LoadModels" ], "a part edit loads its records and models first");
    assert.equal(definition.GetPart("archetype").option, "archetypes/b");
});

/**
 * The first option of a part type owning a mesh dependant that, worn on a sex's default, shows one: the definition
 * wearing it, the part type, the dependant's index and its state (`_GetDependants`).
 */
async function GarmentWithDependant(factory, mgr, sex)
{
    for (const partTypeName of new Set(mgr.GetMeshDependantData(sex).map(entry => entry.owner)))
    {
        const items = mgr.ListPartNames(sex, partTypeName);
        await mgr.LoadPartData(items);
        for (const item of items)
        {
            for (const type of mgr.GetPartData(item).types)
            {
                const definition = factory.ReadDefault(sex);
                definition.SetPart(partTypeName, CjsGraph.from(CjsAvatarPart, { enabled: true, option: CjsAvatarDataMgr.optionName(type._pdpID) }));
                await factory.LoadRecords(definition);
                const rules = factory.ApplyRules(definition), shown = rules.dependants.findIndex(state => state.shown);
                if (shown !== -1) return { definition, partTypeName, index: shown, dependant: factory._GetDependants(sex, rules)[shown] };
            }
        }
    }
    throw new Error("no " + sex + " garment shows a mesh dependant");
}

test("a mesh dependant whose model did not load has no slot, and hiding it is no error", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device } = Device(t);
    const errors = CaptureErrors(t);
    const { factory, mgr } = Factory();

    const { definition, partTypeName, index, dependant } = await GarmentWithDependant(factory, mgr, "female");
    assert.equal(await factory.LoadModels(definition), true);

    // The dependant's shown version does not load.
    const missing = dependant.version.model, read = mgr.GetModelData;
    const failing = t.mock.method(mgr, "GetModelData", path => path === missing ? null : read.call(mgr, path));
    const doll = new CjsAvatarDoll();
    t.after(() => doll.Destruct());
    factory.BuildFromDefinition(definition, doll);
    failing.mock.restore();
    assert.equal(doll.GetSlot(dependant.entry.path), null, "the dependant that did not load has no slot");
    assert.ok(errors.some(line => line.includes(missing)), "its failure is logged");
    await UntilGood(device, doll);

    // The garment comes off, which hides the dependant: the update runs to its end.
    CjsGraph.set(definition.GetPart(partTypeName), { enabled: false });
    await factory.LoadRecords(definition);
    await factory.LoadModels(definition);
    factory.UpdateSlots(definition, doll, [ partTypeName ]);
    await Commit(device, doll);
    assert.equal(doll.build.rules.dependants[index].shown, false, "the doll was built from the new rules");
    assert.equal(doll.GetSlot(partTypeName), null);
    assert.equal(doll.GetSlot(dependant.entry.path), null);
    await UntilGood(device, doll);
    t.diagnostic(partTypeName + " shows " + dependant.entry.path + "; " + missing + " left out");
});

/**
 * A sex's default wearing each head tattoo option in turn until one projects (its build has a baked layer), built into a
 * new doll, its records and models loaded (the sculpt test's), or null when none does.
 */
async function WithTattoo(t, factory, mgr, sex, other = "")
{
    const items = mgr.ListPartNames(sex, "tattoo");
    await mgr.LoadPartData(items);
    for (const item of items)
    {
        for (const type of mgr.GetPartData(item).types)
        {
            const option = CjsAvatarDataMgr.optionName(type._pdpID);
            if (type._pdpID.lastIndexOf("/types/") !== item.length || option === other) continue;
            const definition = factory.ReadDefault(sex);
            definition.SetPart("tattoo", CjsGraph.from(CjsAvatarPart, { enabled: true, option }));
            await factory.LoadRecords(definition);
            await factory.LoadModels(definition);
            const doll = new CjsAvatarDoll();
            t.after(() => doll.Destruct());
            factory.BuildFromDefinition(definition, doll);
            if (doll.layers.some(entry => entry.layer.bake !== null)) return { definition, doll, option };
            doll.Destruct();
        }
    }
    return null;
}

/** What a doll's composition holds: its layers, its composed targets and its jobs. */
function Held(doll)
{
    return { layers: doll.layers.length, targets: doll.targets.size, jobs: doll.jobs.size };
}

test("recomposing a tattoo's output ends the dropped layers' effects, bakes and bake targets; the count stays flat", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, context, jobs } = Device(t);
    const errors = CaptureErrors(t);
    const { factory, mgr } = Factory();

    const found = await WithTattoo(t, factory, mgr, "female");
    assert.ok(found !== null, "a head tattoo projects");
    const { definition, doll } = found, tattoo = definition.GetPart("tattoo");
    await UntilGood(device, doll);
    await ComposeUntilDone(doll, context, jobs);

    // The tattoo swapped to another projection and back, so its output composes anew each time: a colour edit alone
    // keeps its effects and bake (`CjsAvatarCompositor.sameDrawing`; the value-edit test's).
    const second = await WithTattoo(t, factory, mgr, "female", found.option);
    assert.ok(second !== null, "a second head tattoo projects");
    second.doll.Destruct();
    const start = Held(doll), seen = new Set(doll.layers);
    for (let i = 1; i <= 3; i++)
    {
        CjsGraph.set(tattoo, { option: i % 2 === 1 ? second.option : found.option });
        await factory.LoadRecords(definition);
        await factory.LoadModels(definition);
        factory.UpdateSlots(definition, doll, [ "tattoo" ]);
        tattoo.ClearDirty();
        await Commit(device, doll);
        for (const entry of doll.layers) seen.add(entry);
        assert.deepEqual(Held(doll), start, "edit " + i + ": as many layers, targets and jobs");
    }

    const current = new Set(doll.layers);
    let dropped = 0;
    for (const entry of seen)
    {
        if (current.has(entry)) continue;
        assert.ok(CjsGraph.isDestructed(entry.effect), entry.output + ": a dropped layer's effect ends");
        if (entry.bake === null) continue;
        assert.ok(CjsGraph.isDestructed(entry.bake), entry.output + ": its bake ends");
        assert.ok(CjsGraph.isDestructed(entry.bake.effectOverride), entry.output + ": and the effect the bake built");
        assert.equal(entry.bakeTarget.wrappedRenderTarget, null, entry.output + ": and its target is released");
        dropped++;
    }
    assert.equal(dropped, 3, "each edit dropped the tattoo's bake once");
    await ComposeUntilDone(doll, context, jobs);

    // The doll's end takes its last composition's bakes with it.
    const bakes = doll.layers.filter(entry => entry.bake !== null);
    doll.Destruct();
    for (const entry of bakes) assert.ok(CjsGraph.isDestructed(entry.bake.effectOverride) && entry.bakeTarget.wrappedRenderTarget === null, "the doll's end ends its bakes");
    assert.deepEqual(errors.filter(line => /^Avatar/u.test(line)), [], "no avatar errors");
});

/**
 * A slot built as a garment's is, holding one mesh joined to the doll's model whose area samples a texture through the
 * generic's first material map, the texture held by path; set on the doll under a name.
 */
function SampleSlot(doll, name, path, generic)
{
    const effect = new Tr2Effect(), area = new Tr2MeshArea(), mesh = new Tr2Mesh();
    effect.SetResourceTexture2D(generic.materialMaps[0], path);
    area.effect = effect;
    mesh.name = name;
    mesh.AddArea(TriBatchType.TRIBATCHTYPE_OPAQUE, area);
    doll.model.AddMesh(mesh);
    const slot = new CjsAvatarDollSlot();
    slot.built.push(mesh);
    // Joined, as `CjsAvatarDoll.AddMeshes` marks a built slot whose meshes it adds to the model.
    slot.joined = true;
    slot.SetTexture(path);
    doll.SetSlot(name, slot);
    return { slot, parameter: effect.GetResourceByName(generic.materialMaps[0]) };
}

test("a full-colour copy no area samples any more is released with its slot; swapping over and over stays flat", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const resMan = await Content(t);
    Device(t);
    const { mgr } = Factory(), generic = mgr.GetGenericData();

    // A shipped single- or two-channel map: the eyebrows' compact specular, which a default doll expands.
    const path = "res:/graphics/character/female/paperdoll/makeup/eyebrows/eyebrows_01/comp_head_s.png";
    const doll = new CjsAvatarDoll();
    t.after(() => doll.Destruct());
    doll.model = new Tr2SkinnedModel();
    const start = { ...Held(doll), copies: doll._materialExpansions.size, meshes: doll.model.GetMeshes().length };

    for (let i = 1; i <= 3; i++)
    {
        const { slot, parameter } = SampleSlot(doll, "garment", path, generic);
        await resMan.Ready(slot.textures.get(path).resource);
        doll.SetMaterialExpansion(path, parameter, generic);
        assert.ok(doll.jobs.has(path) && doll.targets.has(path), "swap " + i + ": the map is composed into a copy");
        const copy = doll.layers.find(entry => entry.output === path), target = doll.targets.get(path), job = doll.jobs.get(path);
        assert.equal(parameter.resource, target, "swap " + i + ": the area samples the copy");

        doll.RemoveSlot("garment");
        assert.deepEqual({ ...Held(doll), copies: doll._materialExpansions.size, meshes: doll.model.GetMeshes().length }, start,
            "swap " + i + ": no copy, target, job or layer is left");
        assert.ok(CjsGraph.isDestructed(copy.effect), "swap " + i + ": the copy's effect ends");
        assert.equal(target.wrappedRenderTarget, null, "swap " + i + ": its target is released");
        assert.equal(job.enabled, false, "swap " + i + ": its job is disabled");
        assert.equal(doll.marked.has(path), false);
    }

    // A second area sampling it keeps the copy until it ends too.
    const first = SampleSlot(doll, "first", path, generic), second = SampleSlot(doll, "second", path, generic);
    await resMan.Ready(first.slot.textures.get(path).resource);
    doll.SetMaterialExpansion(path, first.parameter, generic);
    doll.SetMaterialExpansion(path, second.parameter, generic);
    const target = doll.targets.get(path);
    doll.RemoveSlot("first");
    assert.equal(doll.targets.get(path), target, "the copy stays while an area samples it");
    assert.equal(second.parameter.resource, target);
    doll.RemoveSlot("second");
    assert.equal(doll.targets.has(path), false);
    t.diagnostic("shipped garments sample no single- or two-channel map as full colour (feet, hair, tops, bottoms, outers, glasses probed), so the slot is built here");
});
