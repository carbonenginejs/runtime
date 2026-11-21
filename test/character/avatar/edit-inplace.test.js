// In-place edits on one doll (character plan, layer 10b; layer 10 brief decisions 4-6): a colour edit through the
// controller's doors applies at once on the shown doll. The avatar factory's `UpdateSlots` compares the rules' result
// and the parts' flags with what the doll was built from: an edited part on the same item takes new layers in the slot
// it has, and the compositor composes only the outputs whose layers changed, an output whose layers changed only in
// their values keeping its effects and job. The doll, its slots and its meshes stay
// the same objects, no rig binding resets, and the composed layers equal a fresh build's. A garment that shows or hides
// a body carrier builds that carrier's slot again beside the drawn one, put in once good (`CjsAvatarDoll.CommitUpdate`);
// every other slot stays. An eyebrow swap builds the brow carrier again, its specular map's full-colour copy following.
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads through tools-core's service
// and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service
// calls latest.
import test from "node:test";
import assert from "node:assert/strict";
import {
    CjsAvatarCompositor, CjsAvatarController, CjsAvatarDataMgr, CjsAvatarDoll, CjsAvatarFactory, CjsAvatarPart
} from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, TriRenderJob, trinity } from "../../../npm/dist/trinity/index.js";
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
    return { device, context, jobs, al };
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

/**
 * Updates the doll and renders frames until no one-off job is left.
 * @returns {Promise<Set<string>>} The names of the jobs handed to the render jobs meanwhile.
 */
async function ComposeUntilDone(doll, context, jobs, limit = 6000)
{
    const handed = new Set();
    for (let i = 0; i < limit; i++)
    {
        doll.Update(0);
        for (const job of jobs.once) handed.add(job.name);
        RenderFrame(context, jobs);
        if (jobs.once.length === 0 && doll.marked.size === 0) return handed;
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error("the jobs " + jobs.once.map(job => job.name).join(", ") + " never finished");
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

/** Each mesh's geometry and index, in the model's order. */
function MeshKeys(doll)
{
    return doll.model.GetMeshes().map(mesh => mesh.geometryResPath + "#" + mesh.meshIndex + "#" + mesh.name);
}

/** Whether two sets of consumer groups hold the same effects, by identity; an empty group counts as none. */
function SameGroups(a, b)
{
    const groups = map => Array.from(map).filter(([ , effects ]) => effects.length > 0);
    const left = groups(a), right = new Map(groups(b));
    return left.length === right.size && left.every(([ name, effects ]) => right.has(name) && effects.length === right.get(name).length && effects.every((effect, i) => effect === right.get(name)[i]));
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
 * A worn part of a built definition with a palette other than its own that sets other colours: its part type and that
 * palette's path. Searched in the rules' order.
 */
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
            if (other.palette === path && !CjsAvatarCompositor.sameValue(other.colors, own.colors)) return { name, palette: path, original: definition.GetPart(name).palette };
        }
    }
    throw new Error("no worn part offers another palette");
}

test("a colour edit applies in place: the same doll, slots and meshes, only its outputs composed, equal to a fresh build", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, context, jobs, al } = Device(t);
    const errors = CaptureErrors(t);

    for (const sex of [ "female", "male" ])
    {
        const { controller, factory, mgr } = Controller();
        const avatar = await controller.LoadDefault(sex);
        const doll = avatar.GetFrontDoll();
        t.after(() => avatar.Destruct());
        await UntilGood(device, doll);
        await ComposeUntilDone(doll, context, jobs);

        const { name, palette, original } = FindPaletteEdit(factory, mgr, controller, doll);
        const slots = new Map(doll._slots), meshes = Array.from(doll.model.GetMeshes()), outputJobs = new Map(doll.jobs);
        const effectsOf = output => doll.layers.filter(entry => entry.output === output).map(entry => entry.effect);
        const outputEffects = new Map(Array.from(outputJobs.keys(), output => [ output, effectsOf(output) ]));
        const before = LayersByOutput(doll), editedLayers = doll.GetSlot(name).layers, textures = Array.from(doll._slots.values()).reduce((sum, slot) => sum + slot.textures.size, 0);
        const resets = t.mock.method(avatar, "ResetAnimationBindings"), bindings = t.mock.method(doll.model, "ResetBindings");
        const consumers = new Map(Array.from(doll.consumers, ([ group, effects ]) => [ group, Array.from(effects) ]));

        // The edit applies at once, on the same doll.
        await controller.SetPalette(name, palette);
        assert.equal(avatar.GetFrontDoll(), doll, sex + ": the same doll");
        assert.equal(controller.GetDefinition().GetPart(name).palette, palette);
        assert.equal(controller.GetDefinition().IsDirty(), false, "the controller took the flags");

        // Every slot is the same object; the edited one holds new layers, its built objects unchanged.
        assert.deepEqual(Array.from(doll._slots.keys()), Array.from(slots.keys()), sex + ": the same slots");
        for (const [ key, slot ] of slots) assert.equal(doll.GetSlot(key), slot, sex + ": " + key + " is the same slot");
        assert.ok(!CjsAvatarCompositor.sameValue(doll.GetSlot(name).layers, editedLayers), name + "'s layers changed");
        assert.ok(doll.model.GetMeshes().length === meshes.length && meshes.every((mesh, i) => doll.model.GetMeshes()[i] === mesh), sex + ": the same meshes");
        assert.equal(resets.mock.callCount(), 0, "no rig binding reset");
        assert.equal(bindings.mock.callCount(), 0, "no model binding reset");
        assert.ok(SameGroups(doll.consumers, consumers), sex + ": the same consumer groups, effect for effect");

        // Only the outputs whose layers changed are composed again, marked with each output whose base reads one; the
        // others keep job and effects. One whose layers changed in their colours and weight alone keeps its job and
        // effects, which take the new values (`CjsAvatarCompositor.sameDrawing`); any other gets new ones.
        const after = LayersByOutput(doll), changed = new Set(), kept = [];
        for (const [ output, job ] of outputJobs)
        {
            if (output.includes(":/") || CjsAvatarCompositor.sameValue(after.get(output) ?? [], before.get(output) ?? [])) continue;
            changed.add(output);
            if (doll.jobs.get(output) === job) kept.push(output);
        }
        for (let grown = true; grown;)
        {
            grown = false;
            for (const reader of doll.readers)
            {
                if (!changed.has(reader.reads) || changed.has(reader.name)) continue;
                changed.add(reader.name);
                grown = true;
            }
        }
        assert.ok(changed.size > 0 && changed.size < outputJobs.size, sex + ": some outputs composed again, not all (" + Array.from(changed).join(", ") + ")");
        assert.deepEqual(new Set(doll.marked), changed, "the changed outputs and their readers are marked, and only they");
        for (const [ output, job ] of outputJobs)
        {
            if (output.includes(":/") || changed.has(output)) continue;
            assert.equal(doll.jobs.get(output), job, output + " kept its job");
            assert.ok(effectsOf(output).every((effect, i) => effect === outputEffects.get(output)[i]), output + " kept its effects");
        }
        assert.ok(kept.length > 0, sex + ": an output whose values alone changed kept its job (" + kept.join(", ") + ")");
        for (const output of kept) assert.ok(effectsOf(output).every((effect, i) => effect === outputEffects.get(output)[i]), output + " changed its values only, and kept its effects");

        // Composing draws only those: one clear per output and per bake, one draw per pass of each layer.
        const draws = al.GetDrawCount(), clears = al.GetClearCount();
        const handed = await ComposeUntilDone(doll, context, jobs);
        assert.deepEqual(handed, changed, sex + ": only the changed outputs' jobs ran");
        let passes = 0, bakes = 0;
        for (const output of changed)
        {
            const job = doll.jobs.get(output);
            assert.equal(job.status, TriRenderJob.Status.RJ_DONE, output + " composed");
            for (const entry of job.steps[0].layers) if (entry.steps[2].enabled) passes += entry.effect.GetShaderStateInterface().GetPassCount(0);
            bakes += job.steps[0].layers.filter(entry => entry.bake !== null).length;
        }
        assert.equal(al.GetClearCount() - clears, changed.size + bakes, sex + ": one clear per changed output and per bake");
        if (bakes === 0) assert.equal(al.GetDrawCount() - draws, passes, sex + ": one draw per pass of each changed output's layers");
        for (const [ output, job ] of outputJobs) if (!changed.has(output) && !output.includes(":/")) assert.equal(doll.jobs.get(output), job);

        // The composed layers and their effects' values equal a fresh build's of the same definition.
        const fresh = new CjsAvatarDoll();
        t.after(() => fresh.Destruct());
        factory.BuildFromDefinition(controller.GetDefinition(), fresh);
        await UntilGood(device, fresh);
        await ComposeUntilDone(fresh, context, jobs);
        assert.ok(CjsAvatarCompositor.sameValue(Object.fromEntries(LayersByOutput(doll)), Object.fromEntries(LayersByOutput(fresh))), sex + ": the layers equal a fresh build's");
        assert.deepEqual(EffectValues(doll), EffectValues(fresh), sex + ": the composed effects' values equal a fresh build's");
        for (const [ key, slot ] of doll._slots) assert.ok(CjsAvatarCompositor.sameValue(slot.layers, fresh.GetSlot(key).layers), key + "'s layers equal a fresh build's");

        // Back to the palette it had: the layers are the original ones, and no texture entry is left over.
        await controller.SetPalette(name, original);
        await ComposeUntilDone(doll, context, jobs);
        assert.ok(CjsAvatarCompositor.sameValue(Object.fromEntries(LayersByOutput(doll)), Object.fromEntries(before)), sex + ": restored");
        assert.equal(Array.from(doll._slots.values()).reduce((sum, slot) => sum + slot.textures.size, 0), textures, sex + ": the slots hold as many textures");
        assert.equal(resets.mock.callCount(), 0);
        await UntilGood(device, doll);

        t.diagnostic(sex + ": " + name + " to " + palette + " composed " + Array.from(changed).join(", ") + " of " + outputJobs.size
            + " outputs (" + kept.length + " keeping their effects): " + passes + " draws, " + (changed.size + bakes) + " clears");
    }
    assert.deepEqual(errors.filter(line => /^Avatar/u.test(line)), [], "no avatar errors");
});

/**
 * The first option of a part type for a sex that ships a model and, worn on the sex's default, hides a body carrier
 * the default shows: the definition wearing it, the option, and the carriers it hides.
 */
async function GarmentHidingCarrier(factory, mgr, sex, partTypeName)
{
    const root = mgr.GetGenericData().sexes.find(value => value.name === sex).root;
    const items = mgr.ListPartNames(sex, partTypeName);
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
            definition.SetPart(partTypeName, CjsGraph.from(CjsAvatarPart, { enabled: true, option }));
            await factory.LoadRecords(definition);
            const hidden = factory.ApplyRules(definition).carriers.filter(carrier => !carrier.shown && shown.includes(carrier.path)).map(carrier => carrier.path);
            if (hidden.length > 0) return { option, hidden };
        }
    }
    throw new Error("no " + sex + " " + partTypeName + " option hides a carrier");
}

test("a garment that shows or hides a body carrier builds that carrier again beside the drawn one; every other slot stays", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device } = Device(t);
    const errors = CaptureErrors(t);

    for (const sex of [ "female", "male" ])
    {
        const { factory, mgr } = Controller(), generic = mgr.GetGenericData();
        const root = generic.sexes.find(value => value.name === sex).root;
        const { option, hidden } = await GarmentHidingCarrier(factory, mgr, sex, "feet");
        const carrierSlot = path => mgr.GetPartModelData(root + path, "");

        // The default: every carrier built in its own slot, the hidden ones not displayed.
        const definition = factory.ReadDefault(sex);
        assert.equal(await factory.LoadRecords(definition), true);
        assert.equal(await factory.LoadModels(definition), true);
        const doll = new CjsAvatarDoll();
        t.after(() => doll.Destruct());
        factory.BuildFromDefinition(definition, doll);
        await UntilGood(device, doll);
        for (const carrier of doll.build.rules.carriers)
        {
            const slot = doll.GetSlot(carrierSlot(carrier.path));
            assert.ok(slot !== null && slot.built.length > 0, sex + ": carrier " + carrier.path + " has its slot, shown or not");
            if (!carrier.shown) assert.ok(slot.built.every(mesh => !mesh.display), sex + ": hidden carrier " + carrier.path + " is not displayed");
        }

        const body = doll.GetSlot("archetype"), slots = new Map(doll._slots), meshes = Array.from(doll.model.GetMeshes());
        const sources = new Map(doll.GetMorphBakePaths().map(path => [ path, doll.GetSlot(path) ]));
        const hiddenSlots = new Set(hidden.map(carrierSlot));
        assert.ok(doll.consumers.get("bodyCarriers").length > 0, sex + ": the doll keeps its consumer groups");

        // Wearing the garment: the feet and the carriers it hides are built beside; nothing drawn changes until they are in.
        definition.SetPart("feet", CjsGraph.from(CjsAvatarPart, { enabled: true, option }));
        assert.equal(await factory.LoadRecords(definition), true);
        assert.equal(await factory.LoadModels(definition), true);
        factory.UpdateSlots(definition, doll, [ "feet" ]);
        assert.ok(doll.IsUpdatePending(), sex + ": the update is pending");
        assert.ok(doll.model.GetMeshes().length === meshes.length && meshes.every((mesh, i) => doll.model.GetMeshes()[i] === mesh), sex + ": the drawn meshes stay until it is in");
        for (const name of hiddenSlots) assert.ok(doll.GetUpdateSlot(name) !== slots.get(name) && doll.GetUpdateSlot(name).built.every(mesh => !mesh.display), sex + ": " + name + " is built again, hidden");
        assert.equal(await Commit(device, doll), true, "the model gained and lost meshes: a shown model resets its bindings");

        assert.ok(doll.GetSlot("archetype") === body, sex + ": the body's slot stays");
        const feet = doll.GetSlot("feet");
        assert.ok(feet !== null && feet.built.length > 0 && feet.built.every(mesh => doll.model.GetMeshes().includes(mesh)), sex + ": the feet are drawn");
        for (const [ name, slot ] of slots)
        {
            if (hiddenSlots.has(name)) assert.ok(doll.GetSlot(name) !== slot && slot.built.every(mesh => !doll.model.GetMeshes().includes(mesh)), sex + ": " + name + "'s old meshes left the model");
            else assert.ok(doll.GetSlot(name) === slot, sex + ": " + name + " stays");
        }

        // The model's meshes are in a fresh build's order.
        const fresh = new CjsAvatarDoll();
        t.after(() => fresh.Destruct());
        factory.BuildFromDefinition(definition, fresh);
        assert.deepEqual(MeshKeys(doll), MeshKeys(fresh), sex + ": the meshes in a fresh build's order");
        await UntilGood(device, doll);

        // Taking it off: the garment's meshes and sources go, the carriers are built shown again; every other slot is the one it was.
        CjsGraph.set(definition.GetPart("feet"), { enabled: false });
        assert.equal(await factory.LoadRecords(definition), true);
        assert.equal(await factory.LoadModels(definition), true);
        factory.UpdateSlots(definition, doll, [ "feet" ]);
        assert.equal(await Commit(device, doll), true);
        assert.equal(doll.GetSlot("feet"), null);
        assert.deepEqual(MeshKeys(doll), meshes.map(mesh => mesh.geometryResPath + "#" + mesh.meshIndex + "#" + mesh.name), sex + ": the same meshes, in order");
        for (const name of hiddenSlots) assert.ok(doll.GetSlot(name).built.some(mesh => mesh.display), sex + ": " + name + " is shown again");
        assert.deepEqual(doll.GetMorphBakePaths().sort(), Array.from(sources.keys()).sort(), sex + ": the same morph sources");
        for (const [ path, slot ] of sources) assert.ok(doll.GetSlot(path) === slot, sex + ": " + path + "'s baked geometry stays");
        for (const [ name, slot ] of slots) if (!hiddenSlots.has(name)) assert.ok(doll.GetSlot(name) === slot, sex + ": " + name + " is the slot it was");
        const drawn = new Set(doll.model.GetMeshes().flatMap(mesh => mesh.GetAllAreas().map(area => area.effect)));
        for (const [ group, effects ] of doll.consumers) assert.ok(effects.every(effect => drawn.has(effect)), sex + ": " + group + " holds only drawn effects");
        await UntilGood(device, doll);

        t.diagnostic(sex + ": " + option + " hides " + hidden.join(", ") + "; " + doll.build.rules.carriers.length + " carriers, "
            + feet.built.length + " feet meshes");
    }
    assert.deepEqual(errors.filter(line => /^Avatar (build|update)/u.test(line)), [], "no build errors");
});

/** What a doll's composition holds alive: its composed targets, its jobs, its full-colour copies and their layers. */
function LiveCopies(doll)
{
    return { targets: doll.targets.size, jobs: doll.jobs.size, copies: doll._materialExpansions.size, copyLayers: doll.layers.filter(entry => entry.output.includes(":/")).length };
}

test("an eyebrow swap builds the brow carrier again, its specular on the new map's full-colour copy, and releases the old copy", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, context, jobs } = Device(t);
    const errors = CaptureErrors(t);

    for (const sex of [ "female", "male" ])
    {
        const { factory, mgr } = Controller(), generic = mgr.GetGenericData(), [ map ] = generic.materialMaps;
        const definition = factory.ReadDefault(sex);
        assert.equal(await factory.LoadRecords(definition), true);
        assert.equal(await factory.LoadModels(definition), true);
        const doll = new CjsAvatarDoll();
        t.after(() => doll.Destruct());
        factory.BuildFromDefinition(definition, doll);
        await UntilGood(device, doll);
        await ComposeUntilDone(doll, context, jobs);

        // The shown brow carrier's areas sample the worn eyebrows' compact specular through its full-colour copy.
        const brow = () => doll.consumers.get("browCarrier")[0];
        let effect = brow(), parameter = effect.GetResourceByName(map);
        const browMeshes = doll.model.GetMeshes().filter(mesh => mesh.GetAllAreas().some(area => area.effect === effect));
        assert.ok(browMeshes.length > 0 && browMeshes.every(mesh => mesh.display), sex + ": the brow carrier is shown");
        let previous = parameter.resourcePath;
        assert.ok(parameter.resource === doll.targets.get(previous), sex + ": the built brow samples its map's copy");
        const start = LiveCopies(doll);

        // Two other eyebrow options in a row, each naming another specular map.
        const items = mgr.ListPartNames(sex, "eyebrows");
        await mgr.LoadPartData(items);
        const worn = definition.GetPart("eyebrows").option, swaps = [];
        for (const item of items)
        {
            if (swaps.length === 2) break;
            const type = mgr.GetPartData(item).types.find(value => value._pdpID.lastIndexOf("/types/") === item.length);
            const option = type === undefined ? "" : CjsAvatarDataMgr.optionName(type._pdpID);
            if (option === "" || option === worn || swaps.includes(option)) continue;

            const oldTarget = doll.targets.get(previous), oldJob = doll.jobs.get(previous), oldEffect = effect;
            definition.SetPart("eyebrows", CjsGraph.from(CjsAvatarPart, { enabled: true, option }));
            assert.equal(await factory.LoadRecords(definition), true);
            assert.equal(await factory.LoadModels(definition), true);
            factory.UpdateSlots(definition, doll, [ "eyebrows" ]);
            await Commit(device, doll);
            await UntilGood(device, doll);
            await ComposeUntilDone(doll, context, jobs);
            effect = brow();
            parameter = effect.GetResourceByName(map);
            assert.ok(effect !== oldEffect && CjsGraph.isDestructed(oldEffect), sex + ": " + option + " builds the brow carrier again; the old one ended");
            const path = parameter.resourcePath;
            if (path === previous) continue;
            swaps.push(option);

            assert.ok(doll.jobs.has(path) && doll.targets.has(path), sex + ": " + option + "'s map is composed into a copy");
            assert.ok(parameter.resource === doll.targets.get(path), sex + ": the brow samples " + option + "'s copy");
            assert.equal(doll._materialExpansions.has(previous) || doll.targets.has(previous) || doll.jobs.has(previous), false,
                sex + ": the old map's copy is gone");
            assert.equal(oldTarget.wrappedRenderTarget, null, sex + ": the old copy's target is released");
            assert.equal(oldJob.enabled, false, sex + ": the old copy's job is disabled");
            assert.deepEqual(LiveCopies(doll), start, sex + ": " + option + ": as many targets, jobs and copies");
            previous = path;
        }
        assert.equal(swaps.length, 2, sex + ": two eyebrow options name other specular maps");
        t.diagnostic(sex + ": " + worn + " then " + swaps.join(", ") + "; brow " + map + " " + previous);
    }
    assert.deepEqual(errors.filter(line => /^Avatar (build|update)/u.test(line)), [], "no build errors");
});
