// Value edits (character plan, Rules: "A value edit is not a rebuild"): a part's colour or weight edit sets its values
// flag, not its rebuild flag (`CjsAvatarPart.OnModified`), and the controller has the avatar factory write the new
// values into the doll's composition (`CjsAvatarFactory.UpdateValues`) instead of updating its slots: no rule, read,
// step or commit runs, every slot, mesh, layer effect and job is the same object, the effects' parameters take the new
// values, and the outputs those layers draw into are marked to compose. The composed layers and effect values equal a
// fresh build's. The same holds for a member written directly and committed (`CjsGraph.commitValues`), applied in the
// controller's per-frame pass, for an eyebrow colour reaching the brow output (a copy of the eyebrow's layer), for a
// tattoo, whose bake stays, and for an edit while an update is pending. Parts in a definition copy stay inert, and a
// definition's values load back into an equal definition.
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads through tools-core's service
// and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service
// calls latest.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarCompositor, CjsAvatarController, CjsAvatarDataMgr, CjsAvatarDoll, CjsAvatarFactory } from "../../../npm/dist/character/index.js";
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
const skip = resources.skip ?? false;

const SECOND = 10000000;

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

/** One effect parameter's value, as numbers. */
function ParameterValue(effect, name)
{
    const parameter = Array.from(effect.parameters).find(value => value.name === name);
    assert.ok(parameter !== undefined, "the effect has a " + name + " parameter");
    return typeof parameter.value === "number" ? [ parameter.value ] : Array.from(parameter.value);
}

/**
 * What a composition holds, by identity: the slots, the meshes, the jobs, and each layer's record and effect; and its
 * layers by output (`LayersByOutput`), which a value edit replaces and does not change.
 */
function Identities(doll)
{
    return {
        slots: new Map(doll._slots), meshes: Array.from(doll.model.GetMeshes()), jobs: new Map(doll.jobs),
        entries: Array.from(doll.layers), effects: doll.layers.map(entry => entry.effect), layers: LayersByOutput(doll)
    };
}

/** The outputs whose layers differ by value from those a composition held (`Identities`), and their readers. */
function ChangedOutputs(doll, before)
{
    const after = LayersByOutput(doll), changed = [];
    for (const [ output, layers ] of after) if (!CjsAvatarCompositor.sameValue(layers, before.layers.get(output) ?? [])) changed.push(output);
    return WithReaders(doll, changed);
}

/** Asserts a composition holds the same objects it held (`Identities`). */
function AssertSameObjects(doll, before, label)
{
    assert.deepEqual(Array.from(doll._slots.keys()), Array.from(before.slots.keys()), label + ": the same slots");
    for (const [ name, slot ] of before.slots) assert.equal(doll.GetSlot(name), slot, label + ": " + name + " is the same slot");
    const meshes = doll.model.GetMeshes();
    assert.ok(meshes.length === before.meshes.length && before.meshes.every((mesh, i) => meshes[i] === mesh), label + ": the same meshes");
    assert.equal(doll.jobs.size, before.jobs.size, label + ": as many jobs");
    for (const [ name, job ] of before.jobs) assert.equal(doll.jobs.get(name), job, label + ": " + name + " keeps its job");
    assert.equal(doll.layers.length, before.entries.length, label + ": as many layers");
    for (let i = 0; i < before.entries.length; i++)
    {
        assert.equal(doll.layers[i], before.entries[i], label + ": layer " + i + " is the same record");
        assert.equal(doll.layers[i].effect, before.effects[i], label + ": layer " + i + " keeps its effect");
    }
}

/** The outputs given and every output whose base reads one of them, followed through the doll's readers. */
function WithReaders(doll, outputs)
{
    const all = new Set(outputs);
    for (let grown = true; grown;)
    {
        grown = false;
        for (const reader of doll.readers)
        {
            if (!all.has(reader.reads) || all.has(reader.name)) continue;
            all.add(reader.name);
            grown = true;
        }
    }
    return all;
}

/** The doll's layer records drawing a slot's layers, and the outputs they draw into. */
function EntriesOf(doll, name)
{
    const layers = doll.GetSlot(name).layers, entries = doll.layers.filter(entry => layers.includes(entry.layer));
    return { entries, outputs: new Set(entries.map(entry => entry.output)) };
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

/**
 * A sex's default character, built and composed, wearing a weighted part type's first option with its own colours on,
 * and its skin's own colours on: both are edits that rebuild (`customColors` changes how the layers draw), done before
 * the value edits under test.
 */
async function Dressed(t, device, context, jobs, sex)
{
    const { controller, factory, mgr } = Controller();
    const avatar = await controller.LoadDefault(sex);
    t.after(() => avatar.Destruct());
    const doll = avatar.GetFrontDoll();
    await UntilGood(device, doll);
    await ComposeUntilDone(doll, context, jobs);

    const weighted = mgr.ListPartTypeNames().find(name => mgr.GetPartTypeData(name).weighted);
    await controller.LoadOptionData(weighted);
    await controller.SetOption(weighted, controller.ListOptionNames(weighted)[0]);
    await controller.SetEnabled(weighted, true);
    controller.SetCustomColors(weighted);
    controller.SetCustomColors("skin");
    await Commit(device, doll);
    await ComposeUntilDone(doll, context, jobs);
    assert.ok(doll.GetSlot(weighted) !== null && doll.GetSlot(weighted).layers.length > 0, sex + ": " + weighted + " is worn and composes");
    return { controller, factory, mgr, avatar, doll, weighted };
}

/** Three RGBA colours, offset so each call differs. */
function Colours(offset)
{
    return [ [ 0.9, 0.2 + offset, 0.1, 0.25 ], [ 0.1, 0.8, 0.3 + offset, 0.5 ], [ 0.4 + offset, 0.1, 0.7, 0.75 ] ];
}

/** Asserts each layer of a part writes its colours into its effect's colour parameters, and counts them. */
function AssertColoursWritten(doll, name, label)
{
    let written = 0;
    for (const { operation, layer, effect } of EntriesOf(doll, name).entries)
    {
        if (layer.colours === null) continue;
        for (let i = 0; i < operation.colours.length; i++)
        {
            if (layer.colours[i] === null) continue;
            assert.deepEqual(ParameterValue(effect, operation.colours[i]), Array.from(layer.colours[i]), label + ": " + operation.colours[i] + " takes the layer's colour");
            written++;
        }
    }
    assert.ok(written > 0, label + ": " + name + "'s layers write colours");
}

/** Whether a part's layers draw a colour in area 1 of a layer. */
function DrawsArea1(doll, name, colour)
{
    const expected = Array.from(Float32Array.from(colour));
    return EntriesOf(doll, name).entries.some(entry => entry.layer.colours !== null && entry.layer.colours[0] !== null
        && CjsAvatarCompositor.sameValue(Array.from(entry.layer.colours[0]), expected));
}

test("a colour edit and a weight edit write the existing layer effects' parameters, with no slot update, equal to a fresh build", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, context, jobs } = Device(t);
    const errors = CaptureErrors(t);

    for (const sex of [ "female", "male" ])
    {
        const { controller, factory, doll, weighted } = await Dressed(t, device, context, jobs, sex);
        const updates = t.mock.method(factory, "UpdateSlots");

        // A colour edit: the values flag only, no slot update; every object stays, the effects take the new colours.
        const before = Identities(doll), colours = Colours(0);
        controller.SetColors("skin", colours, Colours(0.05));
        assert.equal(updates.mock.callCount(), 0, sex + ": a colour edit updates no slot");
        assert.equal(controller.GetDefinition().IsDirty(), false, sex + ": the controller took the flags");
        assert.ok(!doll.IsUpdatePending(), sex + ": nothing pending");
        AssertSameObjects(doll, before, sex + " colour");
        AssertColoursWritten(doll, "skin", sex + " colour");
        assert.ok(DrawsArea1(doll, "skin", colours[0]), sex + ": a skin layer draws the new area 1 colour");

        // Marked: the outputs whose layers changed (the skin's own, and any that copies its layer), and their readers.
        const skin = EntriesOf(doll, "skin"), changed = ChangedOutputs(doll, before);
        for (const output of skin.outputs) assert.ok(changed.has(output), sex + ": " + output + ", the skin's, changed");
        assert.deepEqual(new Set(doll.marked), changed, sex + ": the changed outputs and their readers are marked, and only they");

        await ComposeUntilDone(doll, context, jobs);
        await AssertFresh(t, factory, controller, doll, device, context, jobs, sex + " colour");

        // A weight edit: the same, the weight parameter of each of the weighted part's layers taking it.
        const weightBefore = Identities(doll);
        controller.SetWeight(weighted, 0.37);
        assert.equal(updates.mock.callCount(), 0, sex + ": a weight edit updates no slot");
        AssertSameObjects(doll, weightBefore, sex + " weight");
        const drawn = EntriesOf(doll, weighted), weights = drawn.entries.filter(entry => entry.operation.weight !== "");
        assert.ok(weights.length > 0, sex + ": " + weighted + "'s layers draw at a weight");
        for (const entry of weights) assert.deepEqual(ParameterValue(entry.effect, entry.operation.weight), [ Math.fround(0.37) ], sex + ": " + entry.operation.weight + " takes the weight");
        const weightChanged = ChangedOutputs(doll, weightBefore);
        for (const output of drawn.outputs) assert.ok(weightChanged.has(output), sex + ": " + output + ", " + weighted + "'s, changed");
        assert.deepEqual(new Set(doll.marked), weightChanged, sex + ": the changed outputs and their readers are marked, and only they");

        await ComposeUntilDone(doll, context, jobs);
        await AssertFresh(t, factory, controller, doll, device, context, jobs, sex + " weight");
    }
    assert.deepEqual(errors.filter(line => /^Avatar/u.test(line)), [], "no avatar errors");
});

test("a member written directly and committed (CommitValues) applies in the next frame, as the colour door applies it", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, context, jobs } = Device(t);

    for (const sex of [ "female", "male" ])
    {
        const direct = await Dressed(t, device, context, jobs, sex), door = await Dressed(t, device, context, jobs, sex);
        const updates = t.mock.method(direct.factory, "UpdateSlots"), before = Identities(direct.doll);

        // The member written in place, then committed: the part's values flag, and the definition's bit.
        const definition = direct.controller.GetDefinition(), part = definition.GetPart("skin");
        part.color1[0] = 0.15;
        part.color1[1] = 0.35;
        part.color1[2] = 0.55;
        CjsGraph.commitValues(part, "color1");
        assert.ok(part.IsValuesDirty() && !part.IsDirty() && definition.IsDirty(), sex + ": a value flag, not a rebuild");

        // Nothing applies until the avatar's next frame, which steps the controller (`CjsAvatarController.Update`).
        assert.ok(!DrawsArea1(direct.doll, "skin", part.color1), sex + ": the commit waits for the frame");
        direct.avatar.PrePhysicsUpdate(1000 * SECOND);
        assert.equal(updates.mock.callCount(), 0, sex + ": no slot update");
        assert.equal(definition.IsDirty(), false, sex + ": the flags taken");
        assert.deepEqual(new Set(direct.doll.marked), ChangedOutputs(direct.doll, before), sex + ": the changed outputs and their readers are marked");
        AssertSameObjects(direct.doll, before, sex + " commit");
        AssertColoursWritten(direct.doll, "skin", sex + " commit");
        assert.ok(DrawsArea1(direct.doll, "skin", part.color1), sex + ": a skin layer draws the committed colour");

        // The colour door with the same values on another doll: the same layers and effect values.
        const own = [ 1, 2, 3 ].map(i => Array.from(part["color" + i])), speculars = [ 1, 2, 3 ].map(i => Array.from(part["specularColor" + i]));
        door.controller.SetColors("skin", own, speculars);
        await ComposeUntilDone(direct.doll, context, jobs);
        await ComposeUntilDone(door.doll, context, jobs);
        assert.ok(CjsAvatarCompositor.sameValue(Object.fromEntries(LayersByOutput(direct.doll)), Object.fromEntries(LayersByOutput(door.doll))), sex + ": the same layers as the door's");
        assert.deepEqual(EffectValues(direct.doll), EffectValues(door.doll), sex + ": the same effect values as the door's");
        await AssertFresh(t, direct.factory, direct.controller, direct.doll, device, context, jobs, sex + " commit");
    }
});

test("a pass that throws in the per-frame read clears the definition's bit: the next frame runs nothing, and the next edit applies", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, context, jobs } = Device(t);
    const { controller, factory, avatar, doll } = await Dressed(t, device, context, jobs, "female");
    const definition = controller.GetDefinition(), part = definition.GetPart("skin");

    // A committed colour whose value pass throws, once, in the frame that reads it.
    const values = t.mock.method(factory, "UpdateValues", () => { throw new Error("a broken pass"); });
    part.color1[0] = 0.2;
    CjsGraph.commitValues(part, "color1");
    assert.throws(() => avatar.PrePhysicsUpdate(1000 * SECOND), /a broken pass/u, "the throw reaches the frame");
    assert.equal(values.mock.callCount(), 1);
    assert.equal(definition.IsDirty(), false, "the bit is cleared");
    assert.ok(part.IsValuesDirty(), "the part keeps its flag for the next edit");

    // The next frame runs nothing: no second throw.
    avatar.PrePhysicsUpdate(1001 * SECOND);
    assert.equal(values.mock.callCount(), 1, "the pass is not run again");
    values.mock.restore();

    // The next edit applies, the committed part among it.
    const updates = t.mock.method(factory, "UpdateSlots"), colours = Colours(0.4);
    controller.SetColors("skin", colours, Colours(0.45));
    assert.equal(updates.mock.callCount(), 0, "a value edit, no slot update");
    assert.equal(definition.IsDirty(), false);
    assert.ok(!part.IsValuesDirty() && DrawsArea1(doll, "skin", colours[0]), "the edit applies");
    await ComposeUntilDone(doll, context, jobs);
    await AssertFresh(t, factory, controller, doll, device, context, jobs, "after the throw");
});

test("an eyebrow colour edit reaches the brow output, which copies the eyebrows' layer", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, context, jobs } = Device(t);

    for (const sex of [ "female", "male" ])
    {
        const { controller, factory, mgr, doll } = await Dressed(t, device, context, jobs, sex);
        controller.SetCustomColors("eyebrows");
        await Commit(device, doll);
        await ComposeUntilDone(doll, context, jobs);

        // The outputs whose base is the eyebrows' layer: data, the generic's output rows.
        const brows = mgr.GetGenericData().targetOrder.flatMap(target => target.outputs)
            .filter(output => output.baseType === "partType" && output.base === "eyebrows").map(output => output.name);
        assert.ok(brows.length > 0 && brows.every(name => doll.jobs.has(name)), sex + ": the brow outputs compose (" + brows.join(", ") + ")");

        const updates = t.mock.method(factory, "UpdateSlots"), before = Identities(doll), colours = Colours(0.1);
        controller.SetColors("eyebrows", colours, Colours(0.15));
        assert.equal(updates.mock.callCount(), 0, sex + ": no slot update");
        AssertSameObjects(doll, before, sex + " eyebrows");
        for (const name of brows) assert.ok(doll.marked.has(name), sex + ": " + name + " is marked to compose");

        // Each brow output's first layer is the copy of the eyebrows' layer; the later parts' layers follow it.
        const copies = brows.map(name => doll.layers.find(entry => entry.output === name)).filter(entry => entry.layer.colours !== null && entry.layer.colours[0] !== null);
        assert.ok(copies.length > 0, sex + ": the brow output draws a coloured copy");
        for (const { operation, layer, effect } of copies)
        {
            assert.deepEqual(Array.from(layer.colours[0]), Array.from(Float32Array.from(colours[0])), sex + ": the copy draws the new colour");
            if (operation.colours.length > 0) assert.deepEqual(ParameterValue(effect, operation.colours[0]), Array.from(layer.colours[0]), sex + ": its effect takes it");
        }

        await ComposeUntilDone(doll, context, jobs);
        await AssertFresh(t, factory, controller, doll, device, context, jobs, sex + " eyebrows");
    }
});

test("a tattoo colour edit keeps its layer's effect, bake and bake target, and composes its output anew", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, context, jobs } = Device(t);
    const { controller, factory, doll } = await Dressed(t, device, context, jobs, "male");

    // The male catalogue's first tattoo, worn with its own colours on.
    await controller.LoadOptionData("tattoo");
    await controller.SetOption("tattoo", controller.ListOptionNames("tattoo")[0]);
    await controller.SetEnabled("tattoo", true);
    controller.SetCustomColors("tattoo");
    await Commit(device, doll);
    await ComposeUntilDone(doll, context, jobs);
    const projected = doll.layers.find(entry => entry.bake !== null);
    assert.ok(projected !== undefined, "the tattoo draws a projected layer");

    const updates = t.mock.method(factory, "UpdateSlots"), before = Identities(doll);
    const { effect, bake, bakeTarget } = projected, colours = Colours(0.12);
    controller.SetColors("tattoo", colours, Colours(0.14));
    assert.equal(updates.mock.callCount(), 0, "no slot update");
    AssertSameObjects(doll, before, "tattoo");
    assert.ok(projected.effect === effect && projected.bake === bake && projected.bakeTarget === bakeTarget, "the effect, bake and bake target stay");
    assert.ok(!CjsGraph.isDestructed(effect) && !CjsGraph.isDestructed(bake), "neither ended");
    assert.deepEqual(Array.from(projected.layer.colours[0]), Array.from(Float32Array.from(colours[0])), "the layer draws the new colour");
    AssertColoursWritten(doll, "tattoo", "tattoo");
    const changed = ChangedOutputs(doll, before);
    assert.ok(changed.has(projected.output), "the tattoo's output changed");
    assert.deepEqual(new Set(doll.marked), changed, "the changed outputs and their readers are marked, and only they");

    await ComposeUntilDone(doll, context, jobs);
    await AssertFresh(t, factory, controller, doll, device, context, jobs, "tattoo");
});

test("a value edit while an update is pending lands in the pending composition, and the update puts in what a fresh build draws", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, context, jobs } = Device(t);

    for (const sex of [ "female", "male" ])
    {
        const { controller, factory, doll, weighted } = await Dressed(t, device, context, jobs, sex);
        const current = controller.GetPartData(weighted).option, other = controller.ListOptionNames(weighted).find(name => name !== current);
        await controller.SetOption(weighted, other);
        assert.ok(doll.IsUpdatePending(), sex + ": " + weighted + "'s new slot is pending");

        const updates = t.mock.method(factory, "UpdateSlots"), values = t.mock.method(factory, "UpdateValues"), colours = Colours(0.2);
        controller.SetColors("skin", colours, Colours(0.25));
        controller.SetWeight(weighted, 0.61);
        assert.equal(updates.mock.callCount(), 0, sex + ": no slot update");
        assert.equal(values.mock.callCount(), 2, sex + ": two value passes");
        assert.ok(doll.IsUpdatePending(), sex + ": the update is still pending");
        assert.ok(DrawsArea1(doll, "skin", colours[0]), sex + ": the pending composition draws the new colour");

        await Commit(device, doll);
        await ComposeUntilDone(doll, context, jobs);
        assert.ok(DrawsArea1(doll, "skin", colours[0]), sex + ": the update put in keeps it");
        AssertColoursWritten(doll, "skin", sex + " pending");
        await AssertFresh(t, factory, controller, doll, device, context, jobs, sex + " pending");
    }
});

test("a part in a definition copy stays inert: its edits flag the copy only", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, context, jobs } = Device(t);
    const { controller, factory, doll, weighted } = await Dressed(t, device, context, jobs, "female");
    const updates = t.mock.method(factory, "UpdateSlots"), values = t.mock.method(factory, "UpdateValues");
    const before = EffectValues(doll), identities = Identities(doll);

    const copy = controller._CopyDefinition(), part = copy.GetPart("skin");
    CjsGraph.set(part, { color1: [ 1, 0, 0, 1 ] });
    CjsGraph.set(copy.GetPart(weighted), { weight: 0.2 });
    assert.ok(part.IsValuesDirty() && copy.IsDirty(), "the copy's part and the copy are flagged");
    assert.equal(controller.GetDefinition().IsDirty(), false, "the controller's definition is not");
    assert.equal(controller.GetDefinition().GetPart("skin").IsValuesDirty(), false, "nor its part");
    assert.equal(updates.mock.callCount() + values.mock.callCount(), 0, "the doll is not updated");
    assert.equal(doll.marked.size, 0, "nothing is marked");
    AssertSameObjects(doll, identities, "copy");
    assert.deepEqual(EffectValues(doll), before, "the effects' values are as they were");
});

test("a definition's values load back into a controller whose definition gives equal values and an equal doll", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, context, jobs } = Device(t);

    for (const sex of [ "female", "male" ])
    {
        const { controller, doll, weighted } = await Dressed(t, device, context, jobs, sex);
        controller.SetWeight(weighted, 0.42);
        controller.SetColors("skin", Colours(0.3), Colours(0.35));
        controller.SetSculpt({ [controller.ListMorphNames("face")[0]]: 0.25 });
        await ComposeUntilDone(doll, context, jobs);

        const values = controller.GetDefinition().GetValues();
        assert.equal(values.sex, sex);
        assert.ok(Object.keys(values.parts).length > 0 && values.parts[weighted].weight === Math.fround(0.42), sex + ": the values hold the edits");

        // A saved character keeps them as JSON (Graphene's CharacterSaves): they come back equal, and load as they are.
        const stored = JSON.parse(JSON.stringify(values));
        assert.deepEqual(stored, values, sex + ": the values survive JSON");
        const second = Controller(), avatar = await second.controller.LoadValues(stored);
        t.after(() => avatar.Destruct());
        assert.deepEqual(second.controller.GetDefinition().GetValues(), values, sex + ": the loaded definition gives equal values");

        const loaded = avatar.GetFrontDoll();
        await UntilGood(device, loaded);
        await ComposeUntilDone(loaded, context, jobs);
        assert.ok(CjsAvatarCompositor.sameValue(Object.fromEntries(LayersByOutput(loaded)), Object.fromEntries(LayersByOutput(doll))), sex + ": the same layers");
        assert.deepEqual(EffectValues(loaded), EffectValues(doll), sex + ": the same effect values");
    }
});

test("what a colour edit and a weight edit cost on a built doll", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, context, jobs } = Device(t);
    const median = list => list.slice().sort((a, b) => a - b)[Math.floor(list.length / 2)];

    for (const sex of [ "female", "male" ])
    {
        const { controller, doll, weighted } = await Dressed(t, device, context, jobs, sex);
        const colourTimes = [], weightTimes = [];
        for (let i = 0; i < 20; i++)
        {
            let start = performance.now();
            controller.SetColors("skin", Colours(i / 100), Colours(i / 200));
            colourTimes.push(performance.now() - start);

            start = performance.now();
            controller.SetWeight(weighted, 0.3 + i / 100);
            weightTimes.push(performance.now() - start);
            await ComposeUntilDone(doll, context, jobs);
        }
        t.diagnostic(sex + ": SetColors median " + median(colourTimes).toFixed(3) + " ms, SetWeight median " + median(weightTimes).toFixed(3) + " ms (20 edits each)");
    }
});
