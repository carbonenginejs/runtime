// The morph bake: the avatar's morph step makes each Granny file the
// doll's meshes draw a morph source, requested raw through resMan as Carbon loads it, and bakes it into a pathless
// geometry of the doll's own (`CreateGeometryRes`, held in the source slot's `built`). One doll's weights never reach
// another doll on the same path; the source expired or reloaded bakes again once (`RebuildCachedData`); the
// correction switch is the doll's, and the shared source keeps no correction; and the new bake writes the same vertices
// as today's `CjsPaperDollMorphController` on the same inputs, corrections on and off (off is the authored bytes).
// Today's bake is a fixture, `fixtures/morph/old-bake.json` (each baked mesh's upload length and SHA-256, and the inputs
// it was baked on), captured at runtime cbde4be24 by `fixtures/capture/morph.mjs`. No character library service is
// installed.
//
// Headless on Carbon's stub AL; the vertices compared are the bytes each bake uploads into its geometry's LOD 0
// allocation. Game files are never committed (org rule): the test reads through tools-core's service and skips when it
// is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
    CjsAvatarBuildMorph, CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory
} from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, MotherLode, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import { getRegisteredClassName } from "../../../npm/dist/blue/exposure/className.js";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { Tr2SuballocatedBufferAllocation } from "../../../npm/dist/trinity/core/device/Tr2SuballocatedBuffer/Tr2SuballocatedBufferAllocation.js";
import { Tr2Mesh } from "../../../npm/dist/trinity/core/mesh/Tr2Mesh.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";
import { ReadFixture } from "./fixtures/readFixture.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

/** The link expiry the tests set, in seconds, and a time past it. */
const EXPIRY = 1, PAST_EXPIRY = 5000;

let index = null;

/**
 * Installs Blue's services reading the character content from tools-core for one test (build.test's), with a manager
 * on a clock the test moves.
 * @param {import("node:test").TestContext} t The test.
 * @returns {Promise<{ resMan: BlueResMan, Expire: () => void }>}
 */
async function Content(t)
{
    index ??= (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(index.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    let time = 1000;
    const resMan = new BlueResMan({ motherLode: new MotherLode({ now: () => time }), autoPurgePolicy: false, source: { Read: path => resources.Read(path) } });
    await configureResourceManager(resMan);
    resMan.linkExpirySeconds = EXPIRY;
    const previous = { paths: blue.paths, resMan: blue.resMan };
    Object.assign(blue, { paths, resMan });
    t.after(() =>
    {
        Object.assign(blue, previous);
        resMan.Clear();
    });
    CjsAvatarFactory.registerObjectBuilders(resMan);
    return {
        resMan,
        /** Moves the clock past the link expiry with no use, then sweeps the links. */
        Expire()
        {
            time += PAST_EXPIRY;
            resMan.activityTime = time;
            resMan.notify.Update(time);
        }
    };
}

/** Carbon's stub backend on the main-thread context and a device holding one `Tr2RenderJobs` (build.test's). */
function Device(t)
{
    const oldResources = TriDevice.resources._resourcesRegistered, oldGenerations = TriDevice.resources._registeredGenerations, previousDevice = trinity.device;
    const context = Tr2RenderContext_GetMainThreadRenderContext(), previousAL = context.GetRenderContextAL();
    TriDevice.resources._resourcesRegistered = [];
    TriDevice.resources._registeredGenerations = [];
    const al = new Tr2RenderContextALStub();
    al.CreateDevice({ mode: { width: 64, height: 64 } });
    context.SetRenderContextAL(al);
    t.mock.method(Tr2Renderer, "IsResourceCreationAllowed", () => true);
    Tr2Renderer.prepareDeviceResources();
    const device = new TriDevice();
    device.SetRenderJobs(new Tr2RenderJobs());
    trinity.device = device;
    t.after(() =>
    {
        trinity.device = previousDevice;
        context.SetRenderContextAL(previousAL);
        TriDevice.resources._resourcesRegistered = oldResources;
        TriDevice.resources._registeredGenerations = oldGenerations;
    });
    return device;
}

/**
 * Keeps the last bytes written into each geometry allocation: the vertices a bake uploads.
 * @param {import("node:test").TestContext} t The test.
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

/** A controller over a new catalogue holding the shipped data, its factory and catalogue. */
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

/** Ticks the device's preparation until the doll is good. */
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

/**
 * The doll's morph sources: each slot whose geometry entry the doll bakes from, with its path, entry and record.
 * @returns {Array<{ path: string, slot: object, entry: object, morphs: object }>}
 */
function Sources(doll)
{
    const found = [];
    for (const [ name, slot ] of doll._slots.map(slot => [ slot.name, slot ]))
    {
        for (const entry of slot.geometry) if (doll._IsMorphSource(entry)) found.push({ path: name, slot, entry, morphs: doll._morphBakes.get(entry.path).morphs });
    }
    return found;
}

/** The meshes of a source that draw the doll's baked geometry. */
function Baked(source)
{
    return source.morphs.meshes.filter(mesh => source.slot.built.length === 1 && mesh.geometry === source.slot.built[0]);
}

/** The bytes a geometry's mesh LOD 0 allocation last received. */
function Vertices(written, geometry, meshIndex)
{
    const bytes = written.get(geometry.GetMeshLod__LodIndex(meshIndex, 0).vertexAllocation);
    assert.ok(bytes !== undefined, "the allocation was written");
    return bytes;
}

/** Whether two vertex uploads agree: equal bits, or, read as floats, within float tolerance. */
function Agree(a, b)
{
    if (a.length !== b.length) return false;
    const fa = new Float32Array(a.buffer, a.byteOffset, a.length >> 2), fb = new Float32Array(b.buffer, b.byteOffset, b.length >> 2);
    const ia = new Uint32Array(a.buffer, a.byteOffset, a.length >> 2), ib = new Uint32Array(b.buffer, b.byteOffset, b.length >> 2);
    for (let i = 0; i < fa.length; i++) if (ia[i] !== ib[i] && !(Math.abs(fa[i] - fb[i]) <= 1e-5)) return false;
    return true;
}

/** The source holding a sex's generic head face mesh. */
function HeadSource(doll, generic, sex)
{
    const face = generic.sexes.find(value => value.name === sex).headSkinMeshes[0].str;
    return Sources(doll).find(source => source.morphs.meshes.some(mesh => mesh.name === face));
}

/**
 * Loads a sex's default avatar and waits until its doll is good.
 * @returns {Promise<{ avatar: object, doll: object, controller: object, factory: object, mgr: object }>}
 */
async function Default(t, device, sex)
{
    const built = Controller();
    const avatar = await built.controller.LoadDefault(sex);
    t.after(() => avatar.Destruct());
    const doll = avatar.GetFrontDoll();
    await UntilGood(device, doll);
    return { avatar, doll, ...built };
}

test("each doll bakes its own geometry from the shared raw source; one doll's weight and correction switch change only its vertices", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);
    const written = Uploads(t);
    const a = await Default(t, device, "male"), b = await Default(t, device, "male");
    const generic = a.mgr.GetGenericData();

    const sourcesA = Sources(a.doll), sourcesB = Sources(b.doll);
    assert.ok(sourcesA.length > 0);
    assert.deepEqual(sourcesA.map(source => source.path), sourcesB.map(source => source.path), "the same sources");
    let baked = 0;
    for (const [ i, source ] of sourcesA.entries())
    {
        const other = sourcesB[i];
        assert.equal(source.entry.ex, "raw");
        assert.equal(getRegisteredClassName(source.entry.resource.constructor), "TriGrannyRes");
        assert.equal(source.entry.resource, other.entry.resource, "one shared source per path");
        assert.equal(source.entry.resource.IsGood(), true);
        for (const mesh of source.morphs.meshes) assert.equal(mesh.geometryResPath, source.path, "a mesh keeps its own path");
        if (Baked(source).length === 0) continue;
        baked++;
        const geometry = source.slot.built[0];
        assert.equal(geometry.GetPath(), "", "the baked geometry is pathless");
        assert.notEqual(geometry, other.slot.built[0], "each doll bakes into its own geometry");
        assert.equal(geometry.IsGood(), true);
    }
    assert.ok(baked > 0, "some sources carry morph targets");

    const head = HeadSource(a.doll, generic, "male"), headB = HeadSource(b.doll, generic, "male");
    const face = head.morphs.meshes.find(mesh => mesh.name === generic.sexes.find(value => value.name === "male").headSkinMeshes[0].str);
    const target = face.GetMorphTargetNames().find(name => /^fatshape/iu.test(name));
    assert.ok(target !== undefined, "the male face carries a fat shape");

    const before = Vertices(written, head.slot.built[0], face.meshIndex), beforeB = Vertices(written, headB.slot.built[0], face.meshIndex);
    assert.ok(Agree(before, beforeB), "two dolls of the same definition bake the same vertices");
    let bakesB = 0;
    const bakeB = b.doll.morphBake;
    b.doll.morphBake = (...args) => { bakesB++; bakeB(...args); };

    // A sculpted weight on one doll: a weight in its record, baked again.
    head.morphs.weights.named.set(target.replace(new RegExp(generic.morphNameSuffix, "u"), "").toLowerCase(), 1);
    a.doll.RebuildCachedData(head.entry.resource);
    const fat = Vertices(written, head.slot.built[0], face.meshIndex);
    assert.equal(Agree(fat, before), false, "the weight changes its vertices");
    assert.equal(face.GetMorphTargetWeight(target), 1);
    assert.equal(face.GetBakedMorphTarget(target), true);
    assert.ok(Agree(Vertices(written, headB.slot.built[0], face.meshIndex), beforeB), "the other doll's vertices stay");
    assert.equal(bakesB, 0, "the other doll does not bake");
    assert.equal(head.entry.resource._morphOffsetOverrides.size, 0, "the shared source keeps no correction");

    // The correction switch is the doll's: off, its corrected face bakes the authored offsets.
    a.doll.SetMorphCorrection(false);
    const authored = Vertices(written, head.slot.built[0], face.meshIndex);
    assert.equal(Agree(authored, fat), false, "the male fat shape's correction changes the face");
    assert.ok(Agree(Vertices(written, headB.slot.built[0], face.meshIndex), beforeB));
    assert.equal(bakesB, 0);
    assert.equal(b.doll.morphCorrection, true);
    a.doll.SetMorphCorrection(true);
    assert.ok(Agree(Vertices(written, head.slot.built[0], face.meshIndex), fat), "on again, the corrected face");
    assert.equal(head.entry.resource._morphOffsetOverrides.size, 0);
});

test("a morph source reloaded, or expired and requested again, bakes again once", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const content = await Content(t);
    const device = Device(t);
    const written = Uploads(t);
    const { doll, mgr } = await Default(t, device, "female");
    const generic = mgr.GetGenericData();

    const counts = new Map(), bake = doll.morphBake;
    doll.morphBake = (owner, source, morphs) => { counts.set(source.GetPath(), (counts.get(source.GetPath()) ?? 0) + 1); bake(owner, source, morphs); };

    const head = HeadSource(doll, generic, "female"), face = Baked(head)[0], source = head.entry.resource;
    const before = Vertices(written, head.slot.built[0], face.meshIndex);
    source.Reload();
    await content.resMan.Ready(source);
    assert.equal(source.IsGood(), true);
    assert.deepEqual([ ...counts ], [ [ source.GetPath(), 1 ] ], "a reload bakes its source again once");
    assert.ok(Agree(Vertices(written, head.slot.built[0], face.meshIndex), before), "the same vertices");

    // Every link expired: the sources' slots are emptied, paths kept; the next use requests each and bakes it once, and
    // the meshes draw the doll's geometry again.
    counts.clear();
    const sources = Sources(doll);
    content.Expire();
    for (const entry of sources.map(value => value.entry)) assert.equal(entry.resource, null);
    assert.equal(doll.IsGood(), true);
    assert.deepEqual([ ...counts.values() ], sources.map(() => 1), "each source bakes once");
    assert.equal(counts.size, sources.length);
    for (const value of sources) for (const mesh of value.morphs.meshes)
    {
        if (value.slot.built.length === 1 && value.slot.built[0].GetMeshData(mesh.meshIndex) !== null
            && value.slot.built[0].GetCMFData().meshes[mesh.meshIndex].morphTargets.targets.length > 0) assert.equal(mesh.geometry, value.slot.built[0], mesh.name);
    }
    assert.ok(Agree(Vertices(written, head.slot.built[0], face.meshIndex), before));

    // The doll drops the geometry it baked; nothing ends it: a resource is resMan's, and its GPU buffers are
    // Trinity's device resources.
    const geometry = head.slot.built[0];
    doll.Destruct();
    assert.equal(geometry.IsGood(), true);
});

/** A SHA-256 of bytes, as hex. */
function Digest(bytes)
{
    return createHash("sha256").update(bytes).digest("hex");
}

test("the new bake writes today's controller's vertices on the same inputs, corrections on and off", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);
    const written = Uploads(t);
    const sex = "male";
    const { doll, controller, factory, mgr } = await Default(t, device, sex);
    const generic = mgr.GetGenericData(), facts = generic.sexes.find(value => value.name === sex);

    // Today's controller's bake on these inputs (`CjsPaperDollMorphController` over a `CjsPaperDollInstance`), recorded
    // by `fixtures/capture/morph.mjs` at runtime cbde4be24: each baked mesh's LOD 0 upload, as its length and SHA-256.
    const recorded = ReadFixture("morph", "old-bake");
    if (recorded.clientBuild !== resources.build) t.diagnostic("today's bake is build " + recorded.clientBuild + "'s; the content is build " + resources.build + "'s");
    const today = recorded.answer;
    assert.equal(today.sex, sex);

    // The inputs, from the catalogue and the rules: the archetype's morph target and strength, the default morphs, the
    // fitting, and a sculpted fat shape so the correction applies. They are the inputs today's bake was recorded on.
    const definition = controller.GetDefinition(), archetype = definition.GetPart("archetype");
    const morphTarget = mgr.GetBloodlineData(sex, facts.root + archetype.option).morphTarget;
    const fitting = factory.ApplyRules(definition).fitting.weights;
    const defaults = Object.fromEntries(facts.defaultMorphs.map(entry => [ entry.name, entry.value ]));
    const sculpt = { fatShape: 1 };
    assert.deepEqual({ archetype: archetype.option, strength: archetype.strength, morphTarget, sculpt, defaults, fitting }, today.inputs, "today's bake's inputs");
    const sources = Sources(doll).filter(source => Baked(source).length > 0);
    assert.deepEqual(sources.map(source => source.path), today.sources, "today's bake's sources");
    sources[0].morphs.weights.named.set("fatshape", 1);
    for (const source of sources) doll.RebuildCachedData(source.entry.resource);

    // Each mesh today's controller baked: the new bake's upload for the same file and mesh index has today's bytes. (The
    // live comparison allowed float differences up to 1e-5; the record holds a digest, so it asks for the same bytes.)
    const Compare = (label, bakes) =>
    {
        let meshes = 0;
        for (const entry of bakes)
        {
            const source = sources.find(value => value.path === entry.path);
            const bytes = Vertices(written, source.slot.built[0], entry.meshIndex);
            assert.deepEqual({ byteLength: bytes.length, sha256: Digest(bytes) }, { byteLength: entry.byteLength, sha256: entry.sha256 }, label + ": " + entry.path + " " + entry.name);
            meshes++;
        }
        assert.equal(meshes, sources.reduce((sum, source) => sum + Baked(source).length, 0), label + ": the same meshes bake");
        return meshes;
    };
    const meshes = Compare("corrections on", today.correctionsOn);
    assert.ok(today.weightCorrection, "a male face mesh is corrected");

    doll.SetMorphCorrection(false);
    Compare("corrections off", today.correctionsOff);
    t.diagnostic(sex + ": " + meshes + " meshes of " + sources.length + " sources agree with today's bake");
});

test("a paper doll mesh holds no geometry until its bake gives it the doll's; a mesh its file holds no targets for requests its own", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);

    // The first geometry each mesh is given: the authored deferGeometryLoad leaves it none until then.
    const given = new Map(), SetGeometryRes = Tr2Mesh.prototype.SetGeometryRes;
    t.mock.method(Tr2Mesh.prototype, "SetGeometryRes", function (res)
    {
        if (res !== null && !given.has(this)) given.set(this, res);
        return SetGeometryRes.call(this, res);
    });
    const { doll } = await Default(t, device, "female");

    let baked = 0, own = 0;
    for (const source of Sources(doll))
    {
        const geometry = source.slot.built[0];
        for (const mesh of source.morphs.meshes)
        {
            assert.equal(mesh.deferGeometryLoad, true, mesh.name + ": the paper doll's mesh defers its load");
            const data = geometry.GetMeshData(mesh.meshIndex) === null ? null : geometry.GetCMFData().meshes[mesh.meshIndex];
            if (data !== null && data.morphTargets.targets.length > 0)
            {
                assert.equal(given.get(mesh), geometry, mesh.name + ": the first geometry it holds is the doll's baked geometry");
                assert.equal(mesh.geometry, geometry);
                baked++;
            }
            else
            {
                assert.ok(mesh.geometry !== null && mesh.geometry !== geometry, mesh.name + ": a mesh with no targets requests its own geometry");
                assert.equal(given.get(mesh), mesh.geometry, mesh.name + ": and holds nothing before it");
                own++;
            }
        }
    }
    assert.ok(baked > 0, "meshes baked");

    // A mesh its file holds no targets for (here an index the file does not hold, the same branch) requests its own
    // geometry when its source bakes, and holds nothing before.
    const source = Sources(doll)[0], geometry = source.slot.built[0];
    const extra = new Tr2Mesh();
    extra.geometryResPath = source.path;
    extra.meshIndex = geometry.GetMeshCount();
    extra.deferGeometryLoad = true;
    assert.equal(extra.geometry, null, "a deferred mesh holds no geometry");
    CjsAvatarBuildMorph.bake(doll, source.slot.GetGeometryByPath(source.path).resource, { ...source.morphs, meshes: [ extra ] });
    assert.ok(extra.geometry !== null && extra.geometry !== geometry, "a mesh with no targets requests its own geometry");
    assert.equal(given.get(extra), extra.geometry);
    own++;
    t.diagnostic(baked + " meshes baked, " + own + " with their own geometry");
});

test("the female leg and its adjoining plug switch hip corrections together without editing the shared source", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t), written = Uploads(t);
    const { doll } = await Default(t, device, "female");
    const legs = Sources(doll).find(source => source.path.toLowerCase().endsWith("/legs_nude.gr2"));
    const geometry = legs.slot.built[0], source = legs.entry.resource;
    const corrected = [ 0, 1 ].map(index => Vertices(written, geometry, index));

    doll.SetMorphCorrection(false);
    for (const [ index, expected ] of [ [ 0, [ 194, 196, 197, 883, 884 ] ], [ 1, [ 1, 3, 4, 22, 23, 40 ] ] ])
    {
        const original = Vertices(written, geometry, index);
        const count = source.GetVertexWeights(index).base.length / 3;
        const stride = original.length / count;
        const changed = [];
        for (let i = 0; i < count; i++)
        {
            const offset = i * stride;
            if (!original.subarray(offset, offset + stride).every((byte, k) => byte === corrected[index][offset + k])) changed.push(i);
        }
        assert.deepEqual(changed, expected, source.GetMeshName(index));
    }
    doll.SetMorphCorrection(true);
    for (const index of [ 0, 1 ]) assert.deepEqual(Vertices(written, geometry, index), corrected[index]);
    assert.equal(source._vertexWeightOverrides.size, 0);
});
