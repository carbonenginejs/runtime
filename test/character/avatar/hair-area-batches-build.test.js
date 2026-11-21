// The hair's batch rows built into a doll, both ways of the `characterAreaBatches` setting
// (`CjsAvatarFactory.characterAreaBatches`, read each time a part's model is read). On: female hair_braidedbun_02,
// whose .black authors every area opaque, draws its main hair mesh (`hairshader_0`) in the transparent batch, as the
// client's baked character nikunnifemaleclothing draws it, and its other meshes as authored. Off: every area stays in its
// authored batch. Either way its opaque head-region shell is routed to the composed head (`hairHead`).
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads through tools-core's service
// and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service
// calls latest.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarDataMgr, CjsAvatarDoll, CjsAvatarFactory, CjsAvatarPart } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { TriBatchType } from "../../../npm/dist/global/consts/graphics/index.js";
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

/**
 * Installs Blue's services reading the character content from tools-core, for one test; they are put back after it.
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
 * Carbon's stub backend on the main-thread context, the renderer's blitter prepared, a settable clock and a device
 * holding one `Tr2RenderJobs`, as `trinity.device`, for one test (the bindings test's).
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
 * A sex's default definition wearing the given options, its option, record and model data loaded.
 * @returns {Promise<import("../../../npm/dist/character/index.js").CjsAvatarDefinition>}
 */
async function Wearing(factory, sex, options)
{
    const definition = factory.ReadDefault(sex);
    for (const [ name, option ] of Object.entries(options))
    {
        await factory.LoadOptionData(sex, name);
        assert.ok(factory.ListOptionNames(sex, name).includes(option), sex + " " + name + " offers " + option);
        definition.SetPart(name, CjsGraph.from(CjsAvatarPart, { enabled: true, option }));
    }
    assert.equal(await factory.LoadRecords(definition), true);
    await factory.LoadModels(definition);
    return definition;
}

/** A new doll built from a definition, good and composed. */
async function Built(t, gpu, factory, definition)
{
    const doll = new CjsAvatarDoll();
    t.after(() => doll.Destruct());
    factory.BuildFromDefinition(definition, doll);
    await UntilGood(gpu.device, doll);
    await ComposeUntilDone(doll, gpu.context, gpu.jobs);
    return doll;
}

/**
 * What one composed output is: its name, its target's size, its layers and its job's state, for the texture a
 * parameter samples; null for a texture that is no composed output.
 */

/**
 * The composed output a texture is, by name, and whether its job is done; null for a texture that is no output.
 * @param {CjsAvatarDoll} doll The doll.
 * @param {object} texture The texture a parameter samples.
 * @returns {{ name: string, done: boolean, layers: object[] }|null}

/** Each hair mesh's areas, by mesh name, as the names of the batch types they are drawn in. */
function Batches(doll)
{
    const names = Object.fromEntries(Object.entries(TriBatchType).map(([ name, value ]) => [ value, name ]));
    const result = {};
    for (const mesh of doll.GetSlot("hair").built.filter(item => typeof item.GetAllAreas === "function"))
    {
        const batches = new Set();
        for (let batchType = 0; batchType < TriBatchType.TRIBATCHTYPE_COUNT_OF_BATCH_TYPES; batchType++) if (mesh.GetAreas(batchType).length > 0) batches.add(names[batchType]);
        result[mesh.name] = [ ...batches ].join("+");
    }
    return result;
}

/** The composed output a texture is, by name; null for a texture that is no output. */
function OutputName(doll, texture)
{
    for (const [ name, target ] of doll.targets) if (target === texture) return name;
    return null;
}

/** Female hair_braidedbun_02 built with the setting as given; its hair meshes' batches and its head shell's group and diffuse output. */
async function Braid(t, on)
{
    const previous = CjsAvatarFactory.characterAreaBatches;
    CjsAvatarFactory.characterAreaBatches = on;
    t.after(() => { CjsAvatarFactory.characterAreaBatches = previous; });
    await Content(t);
    const gpu = Device(t);
    const errors = CaptureErrors(t);
    const { factory } = Factory();
    const definition = await Wearing(factory, "female", { hair: "hair_braidedbun_02" });
    const doll = await Built(t, gpu, factory, definition);
    const shell = doll.GetSlot("hair").built.find(item => item.name === "Shell_Head_headuvShape").GetAllAreas()[0].effect;
    const groups = [ ...doll.consumers ].filter(([ , effects ]) => effects.includes(shell)).map(([ name ]) => name);
    assert.deepEqual(errors.filter(line => /^Avatar/u.test(line)), [], "no avatar errors");
    return { batches: Batches(doll), groups, diffuse: OutputName(doll, shell.GetResourceByName("DiffuseMap").GetResource()) };
}

test("characterAreaBatches is a characters setting, on by default, read each time a part is read", async () =>
{
    const { getSettings } = await import("../../../npm/dist/global/blueexposure/meta.js");
    const record = getSettings().find(entry => entry.name === "characterAreaBatches");
    assert.ok(record, "registered");
    assert.deepEqual([ record.category, record.default, record.applies ], [ "characters", true, "always" ]);
});

test("on: hair_braidedbun_02 draws its main hair mesh transparent, as its bake", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const built = await Braid(t, true);
    assert.deepEqual(built.batches, {
        Acc_hairuvShape2: "TRIBATCHTYPE_OPAQUE", Acc_hairuvShape: "TRIBATCHTYPE_OPAQUE",
        Shell_Head_headuvShape: "TRIBATCHTYPE_OPAQUE", HairMeshShape: "TRIBATCHTYPE_TRANSPARENT"
    });
    assert.deepEqual(built.groups, [ "hairHead" ]);
    assert.equal(built.diffuse, "headDiffuse");
});

test("off: hair_braidedbun_02 draws as its .black authors", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const built = await Braid(t, false);
    assert.deepEqual(built.batches, {
        Acc_hairuvShape2: "TRIBATCHTYPE_OPAQUE", Acc_hairuvShape: "TRIBATCHTYPE_OPAQUE",
        Shell_Head_headuvShape: "TRIBATCHTYPE_OPAQUE", HairMeshShape: "TRIBATCHTYPE_OPAQUE"
    });
    assert.deepEqual(built.groups, [ "hairHead" ]);
    assert.equal(built.diffuse, "headDiffuse");
});
