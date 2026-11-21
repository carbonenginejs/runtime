// Sculpt edits (character plan, layer 10d; layer 10 brief decision 6): a sculpt edit applies in place on the shown doll.
// The controller's `SetSculpt` writes the archetype part's sculpt, clamped to the archetype's sculpt limits (data) while
// the `characterSculptRestricted` setting is on, as these tests set it (panel-doors.test.js covers its free default), and
// the avatar factory bakes the doll's morphs again (`CjsAvatarFactory.UpdateSlots`, `CjsAvatarBuildMorph.commit`): only
// the sources whose meshes carry a changed weight bake, into the geometry the doll already baked them into. The doll,
// its slots, meshes and geometry stay the same objects; the vertices equal a fresh build's of the same definition, byte
// for byte; the tattoo output whose bake draws the head is marked; setting the weight back gives the original bytes;
// and a garment that changes the fitting weights bakes again too.
//
// Headless on Carbon's stub AL; the vertices compared are the bytes each bake uploads into its geometry's LOD 0
// allocation (the morph test's spy). Game files are never committed (org rule): the test reads through tools-core's
// service and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import {
    CjsAvatarBuildMorph, CjsAvatarController, CjsAvatarDataMgr, CjsAvatarDoll, CjsAvatarFactory, CjsAvatarPart
} from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, TriRenderJob, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { Tr2SuballocatedBufferAllocation } from "../../../npm/dist/trinity/core/device/Tr2SuballocatedBuffer/Tr2SuballocatedBufferAllocation.js";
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

/**
 * Keeps the last bytes written into each geometry allocation: the vertices a bake uploads (the morph test's).
 * @returns {Map<object, Uint8Array>}
 */
function Uploads(t)
{
    const written = new Map(), Update = Tr2SuballocatedBufferAllocation.prototype.Update;
    t.mock.method(Tr2SuballocatedBufferAllocation.prototype, "Update", function (data, ...rest)
    {
        written.set(this, new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice());
        return Update.call(this, data, ...rest);
    });
    return written;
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

/** Whether two uploads hold the same bytes. */
function SameBytes(a, b)
{
    return a.length === b.length && a.every((value, i) => value === b[i]);
}

/**
 * Each mesh that draws a geometry the doll baked, by its Granny file, mesh index and name: the mesh, its source's path,
 * the geometry, and the bytes the bake last uploaded for it.
 * @returns {Map<string, { mesh: object, path: string, geometry: object, bytes: Uint8Array }>}
 */
function Baked(doll, written)
{
    const baked = new Map();
    for (const path of doll.GetMorphBakePaths())
    {
        const slot = doll.GetSlot(path);
        if (slot.built.length === 0) continue;
        const geometry = slot.built[0];
        for (const mesh of doll.GetMorphBake(path).meshes)
        {
            if (mesh.geometry !== geometry) continue;
            const bytes = written.get(geometry.GetMeshLod__LodIndex(mesh.meshIndex, 0).vertexAllocation);
            assert.ok(bytes !== undefined, mesh.name + "'s allocation was written");
            baked.set(path + "#" + mesh.meshIndex + "#" + mesh.name, { mesh, path, geometry, bytes });
        }
    }
    return baked;
}

/** Whether a baked mesh carries a target a weight of this key (lower-case, no `morphNameSuffix`) names. */
function Carries(doll, entry, key)
{
    const targets = entry.geometry.GetCMFData().meshes[entry.mesh.meshIndex].morphTargets.targets;
    const weights = doll.GetMorphBake(entry.path).weights;
    return CjsAvatarBuildMorph.namedIndices(CjsAvatarBuildMorph.targetKeys(targets, weights), weights).has(key);
}

/**
 * A sculpt limit whose morph some baked meshes carry, but not every source's: its row, its key, the meshes carrying it
 * and the paths of their sources. A limit with room both sides of 0 is taken first.
 */
function PickSculpt(doll, baked, limits)
{
    const sources = new Set(Array.from(baked.values(), entry => entry.path));
    const rows = [ ...limits.filter(limit => limit.min < 0 && limit.max > 0), ...limits.filter(limit => !(limit.min < 0 && limit.max > 0)) ];
    for (const limit of rows)
    {
        const key = limit.name.toLowerCase();
        const carriers = Array.from(baked.entries()).filter(([ , entry ]) => Carries(doll, entry, key)).map(([ name ]) => name);
        const paths = new Set(carriers.map(name => baked.get(name).path));
        if (carriers.length > 0 && paths.size < sources.size && limit.max !== 0) return { limit, key, carriers: new Set(carriers), paths };
    }
    throw new Error("no sculpt limit's morph is carried by some sources only");
}

/** Records the paths of the sources a doll bakes from now on. */
function CountBakes(doll)
{
    const baked = [], bake = doll.morphBake;
    doll.morphBake = (owner, source, morphs) =>
    {
        baked.push(source.GetPath().toLowerCase());
        bake(owner, source, morphs);
    };
    return baked;
}

test("a sculpt edit bakes the shown doll's affected morphs again, in place, equal to a fresh build", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    CjsAvatarController.characterSculptRestricted = true;
    t.after(() => { CjsAvatarController.characterSculptRestricted = false; });
    await Content(t);
    const { device } = Device(t);
    const written = Uploads(t);
    const errors = CaptureErrors(t);

    for (const sex of [ "female", "male" ])
    {
        const { controller, factory } = Controller();
        const avatar = await controller.LoadDefault(sex);
        const doll = avatar.GetFrontDoll();
        t.after(() => avatar.Destruct());
        await UntilGood(device, doll);

        const before = Baked(doll, written), definition = controller.GetDefinition();
        const archetype = definition.GetPart(factory.GetArchetypeName());
        const slots = new Map(doll._slots), meshes = Array.from(doll.model.GetMeshes()), geometries = new Map(meshes.map(mesh => [ mesh, mesh.geometry ]));
        const built = new Map(doll.GetMorphBakePaths().map(path => [ path, doll.GetSlot(path).built[0] ]));
        const defaults = new Map(factory.GetDefaultMorphData(sex).map(entry => [ entry.name.toLowerCase(), entry.value ]));
        const { limit, key, carriers, paths } = PickSculpt(doll, before, controller.GetSculptLimitData());
        const original = defaults.get(key) ?? 0, value = limit.max;
        assert.notEqual(Math.fround(value), original);
        const bakes = CountBakes(doll), resets = t.mock.method(avatar, "ResetAnimationBindings");

        // The edit: the part's sculpt holds the weight, the doll is the same, and only the sources carrying it bake.
        await controller.SetSculpt({ [limit.name]: value });
        assert.deepEqual(Object.fromEntries(archetype.sculpt), { [key]: Math.fround(value) }, sex + ": the part's sculpt, keyed in lower case");
        assert.equal(definition.IsDirty(), false, "the controller took the flags");
        assert.equal(avatar.GetFrontDoll(), doll, sex + ": the same doll");
        assert.deepEqual(Array.from(doll._slots.keys()), Array.from(slots.keys()), sex + ": the same slots");
        for (const [ name, slot ] of slots) assert.equal(doll.GetSlot(name), slot, sex + ": " + name + " is the same slot");
        assert.ok(doll.model.GetMeshes().length === meshes.length && meshes.every((mesh, i) => doll.model.GetMeshes()[i] === mesh), sex + ": the same meshes");
        for (const [ mesh, geometry ] of geometries) assert.equal(mesh.geometry, geometry, sex + ": " + mesh.name + " draws the same geometry");
        for (const [ path, geometry ] of built) assert.equal(doll.GetSlot(path).built[0], geometry, sex + ": " + path + " bakes into the same geometry");
        assert.deepEqual(new Set(bakes), new Set(Array.from(paths, path => path.toLowerCase())), sex + ": only the sources carrying " + limit.name + " bake");
        assert.equal(bakes.length, paths.size, sex + ": each once");
        assert.equal(resets.mock.callCount(), 0, sex + ": no rig binding reset");

        // The vertices: a mesh carrying no such target keeps its bytes; some carrying it change.
        const after = Baked(doll, written);
        assert.deepEqual(Array.from(after.keys()), Array.from(before.keys()));
        let changed = 0;
        for (const [ name, entry ] of before)
        {
            const same = SameBytes(after.get(name).bytes, entry.bytes);
            if (!carriers.has(name)) assert.ok(same, sex + ": " + name + " carries no " + key + " and keeps its vertices");
            else if (!same) changed++;
        }
        assert.ok(changed > 0, sex + ": the sculpt moves vertices");

        // A fresh build of the same definition bakes the same bytes.
        const fresh = new CjsAvatarDoll();
        t.after(() => fresh.Destruct());
        factory.BuildFromDefinition(definition, fresh);
        await UntilGood(device, fresh);
        const freshBaked = Baked(fresh, written);
        assert.deepEqual(Array.from(freshBaked.keys()), Array.from(after.keys()), sex + ": a fresh build bakes the same meshes");
        for (const [ name, entry ] of after) assert.ok(SameBytes(entry.bytes, freshBaked.get(name).bytes), sex + ": " + name + " equals a fresh build's, byte for byte");
        const freshCount = bakes.length;

        // Out of the limits: clamped to the data's.
        await controller.SetSculpt({ [limit.name]: limit.max + 1 });
        assert.equal(archetype.sculpt.get(key), Math.fround(limit.max), sex + ": above the limit clamps to its max");
        assert.equal(bakes.length, freshCount, sex + ": the clamped weight is the one baked; nothing bakes");
        await controller.SetSculpt({ [limit.name]: limit.min - 1 });
        const least = Math.fround(limit.min);
        assert.equal(archetype.sculpt.get(key), least === 0 && !defaults.has(key) ? undefined : least, sex + ": below the limit clamps to its min");

        // A morph no limit names keeps its weight within the generic's sculpt range, and no source carries it: nothing bakes.
        const count = bakes.length;
        await controller.SetSculpt({ noSuchMorphShape: 0.75 });
        assert.equal(archetype.sculpt.get("nosuchmorphshape"), 0.75, sex + ": a morph no limit names keeps its weight");
        assert.equal(bakes.length, count, sex + ": a weight no mesh carries bakes nothing");

        // Back to where they were: the sculpt is empty and every mesh has its original bytes.
        await controller.SetSculpt({ [limit.name]: original, noSuchMorphShape: 0 });
        assert.equal(archetype.sculpt.size, defaults.has(key) ? 1 : 0, sex + ": the sculpt is as built");
        const restored = Baked(doll, written);
        for (const [ name, entry ] of before) assert.ok(SameBytes(restored.get(name).bytes, entry.bytes), sex + ": " + name + " has its original bytes");
        assert.equal(resets.mock.callCount(), 0);

        t.diagnostic(sex + ": " + limit.name + " [" + limit.min + ", " + limit.max + "] baked " + paths.size + " of " + built.size + " sources, "
            + changed + " of " + carriers.size + " carrying meshes moved, of " + before.size + " baked meshes");
    }
    assert.deepEqual(errors.filter(line => /^Avatar/u.test(line)), [], "no avatar errors");
});

/**
 * A sex's default wearing each head tattoo option in turn until one projects (its build has a baked layer), built into a
 * new doll, its records and models loaded (the bindings test's), or null when none does.
 */
async function WithTattoo(t, factory, mgr, sex)
{
    const items = mgr.ListPartNames(sex, "tattoo");
    await mgr.LoadPartData(items);
    for (const item of items)
    {
        for (const type of mgr.GetPartData(item).types)
        {
            if (type._pdpID.lastIndexOf("/types/") !== item.length) continue;
            const definition = factory.ReadDefault(sex);
            definition.SetPart("tattoo", CjsGraph.from(CjsAvatarPart, { enabled: true, option: CjsAvatarDataMgr.optionName(type._pdpID) }));
            await factory.LoadRecords(definition);
            await factory.LoadModels(definition);
            const doll = new CjsAvatarDoll();
            t.after(() => doll.Destruct());
            factory.BuildFromDefinition(definition, doll);
            const tattoo = doll.layers.find(entry => entry.layer.bake !== null);
            if (tattoo !== undefined) return { definition, doll, tattoo, option: type._pdpID };
            doll.Destruct();
        }
    }
    return null;
}

test("a sculpt edit of the head marks the tattoo output whose bake draws it", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, context, jobs } = Device(t);
    const written = Uploads(t);
    const errors = CaptureErrors(t);

    let checked = 0;
    for (const sex of [ "female", "male" ])
    {
        const { factory, mgr } = Controller();
        const found = await WithTattoo(t, factory, mgr, sex);
        if (found === null)
        {
            t.diagnostic(sex + ": no head tattoo projects");
            continue;
        }
        const { definition, doll, tattoo, option } = found;
        await UntilGood(device, doll);
        await ComposeUntilDone(doll, context, jobs);

        // A sculpt limit the head face carries.
        const face = mgr.GetGenericData().sexes.find(value => value.name === sex).headSkinMeshes[0].str;
        const baked = Baked(doll, written), head = Array.from(baked.entries()).filter(([ , entry ]) => entry.mesh.name === face);
        assert.ok(head.length > 0, sex + ": the face is baked");
        const limit = factory.GetSculptLimitData(definition).find(row => row.max !== 0 && head.some(([ , entry ]) => Carries(doll, entry, row.name.toLowerCase())));
        assert.ok(limit !== undefined, sex + ": a limit's morph is on the face");

        // The sculpt bakes the head again, which marks the tattoo's output; it composes again.
        const archetype = factory.GetArchetypeName();
        doll.marked.clear();
        CjsGraph.set(definition.GetPart(archetype), { sculpt: { [limit.name]: limit.max } });
        factory.UpdateSlots(definition, doll, [ archetype ]);
        assert.equal(doll.IsUpdatePending(), false, sex + ": a sculpt builds no slot: it is in at once");
        assert.ok(doll.marked.has(tattoo.output), sex + ": the sculpt marks " + tattoo.output);
        await ComposeUntilDone(doll, context, jobs);
        assert.equal(doll.jobs.get(tattoo.output).status, TriRenderJob.Status.RJ_DONE, sex + ": " + tattoo.output + " composed");
        checked++;
        t.diagnostic(sex + ": tattoo " + option + " into " + tattoo.output + ", sculpted " + limit.name);
    }
    assert.ok(checked > 0, "a head tattoo projects");
    assert.deepEqual(errors.filter(line => /^Avatar/u.test(line)), [], "no avatar errors");
});

/**
 * The first option of a garment part type, over the given ones, that a sex's default wearing it gives other fitting
 * weights than the default's, where a mesh the default bakes carries a weight that changed: the part type, the option
 * and the changed weights' keys. The default's doll and its baked meshes are handed in.
 */
async function FittingEdit(factory, mgr, sex, doll, baked, partTypeNames)
{
    const bare = factory.ReadDefault(sex);
    await factory.LoadRecords(bare);
    const fitting = factory.ApplyRules(bare).fitting.weights;
    for (const partTypeName of partTypeNames)
    {
        const items = mgr.ListPartNames(sex, partTypeName);
        await mgr.LoadPartData(items);
        for (const item of items)
        {
            for (const type of mgr.GetPartData(item).types)
            {
                const option = CjsAvatarDataMgr.optionName(type._pdpID);
                const definition = factory.ReadDefault(sex);
                definition.SetPart(partTypeName, CjsGraph.from(CjsAvatarPart, { enabled: true, option }));
                await factory.LoadRecords(definition);
                const weights = factory.ApplyRules(definition).fitting.weights;
                const keys = new Set([ ...Object.keys(fitting), ...Object.keys(weights) ].filter(name => fitting[name] !== weights[name]));
                if (keys.size === 0) continue;
                if (Array.from(baked.values()).some(entry => Array.from(keys).some(name => Carries(doll, entry, name)))) return { partTypeName, option, keys };
            }
        }
    }
    return null;
}

test("a garment that changes the fitting weights bakes the meshes carrying them again, equal to a fresh build", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device } = Device(t);
    const written = Uploads(t);
    const errors = CaptureErrors(t);

    let checked = 0;
    for (const sex of [ "female", "male" ])
    {
        const { factory, mgr } = Controller();
        const definition = factory.ReadDefault(sex);
        assert.equal(await factory.LoadRecords(definition), true);
        assert.equal(await factory.LoadModels(definition), true);
        const doll = new CjsAvatarDoll();
        t.after(() => doll.Destruct());
        factory.BuildFromDefinition(definition, doll);
        await UntilGood(device, doll);

        const before = Baked(doll, written);
        const found = await FittingEdit(factory, mgr, sex, doll, before, [ "outer", "topOuter", "bottomOuter", "feet", "topMiddle", "bottomMiddle", "hair" ]);
        if (found === null)
        {
            t.diagnostic(sex + ": no garment changes a fitting weight a default mesh carries");
            continue;
        }
        const { partTypeName, option, keys } = found;
        const carriers = new Set(Array.from(before.entries()).filter(([ , entry ]) => Array.from(keys).some(name => Carries(doll, entry, name))).map(([ name ]) => name));
        const original = definition.GetPart(partTypeName) === null ? null : CjsGraph.get(definition.GetPart(partTypeName));

        // Wearing it: the meshes carrying a changed weight bake again; the doll's bakes equal a fresh build's.
        definition.SetPart(partTypeName, CjsGraph.from(CjsAvatarPart, { enabled: true, option }));
        assert.equal(await factory.LoadRecords(definition), true);
        assert.equal(await factory.LoadModels(definition), true);
        factory.UpdateSlots(definition, doll, [ partTypeName ]);
        await Commit(device, doll);
        await UntilGood(device, doll);
        const after = Baked(doll, written);
        let changed = 0;
        for (const name of carriers) if (after.has(name) && !SameBytes(after.get(name).bytes, before.get(name).bytes)) changed++;
        assert.ok(changed > 0, sex + ": a mesh carrying " + Array.from(keys).join(", ") + " moved");

        const fresh = new CjsAvatarDoll();
        t.after(() => fresh.Destruct());
        factory.BuildFromDefinition(definition, fresh);
        await UntilGood(device, fresh);
        const freshBaked = Baked(fresh, written);
        assert.deepEqual(Array.from(freshBaked.keys()).sort(), Array.from(after.keys()).sort(), sex + ": a fresh build bakes the same meshes");
        for (const [ name, entry ] of after) assert.ok(SameBytes(entry.bytes, freshBaked.get(name).bytes), sex + ": " + name + " equals a fresh build's, byte for byte");

        // Taking it off: the default's meshes have their original bytes.
        if (original === null) CjsGraph.set(definition.GetPart(partTypeName), { enabled: false });
        else definition.SetPart(partTypeName, CjsGraph.from(CjsAvatarPart, original));
        assert.equal(await factory.LoadRecords(definition), true);
        assert.equal(await factory.LoadModels(definition), true);
        factory.UpdateSlots(definition, doll, [ partTypeName ]);
        await Commit(device, doll);
        await UntilGood(device, doll);
        const restored = Baked(doll, written);
        for (const [ name, entry ] of before) assert.ok(restored.has(name) && SameBytes(restored.get(name).bytes, entry.bytes), sex + ": " + name + " has its original bytes");

        checked++;
        t.diagnostic(sex + ": " + partTypeName + " " + option + " changes " + Array.from(keys).join(", ") + "; " + changed + " of " + carriers.size + " carrying meshes moved");
    }
    assert.ok(checked > 0, "a garment changes a fitting weight");
    assert.deepEqual(errors.filter(line => /^Avatar/u.test(line)), [], "no avatar errors");
});
