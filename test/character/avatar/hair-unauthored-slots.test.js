// A hair style whose areas author no texture slots (character plan, Failure and the binding table): the binding table
// binds each composed output to every effect of its consumer group, adding the texture parameter an effect does not
// author, as Carbon's `Tr2Effect::SetResourceTexture2D` adds one it lacks (`Tr2Effect.cpp:2287-2298`). Before, an effect
// that authored no DiffuseMap, NormalMap or SpecularMap slot was left unbound and drew nothing of the style: female
// aura_hp's one mesh (masktightShape) authors an empty resource list, the only shipped hair style that does (build
// 3724492). The other styles author the slots empty and the build fills them, so their binding is unchanged.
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
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, TriRenderJob, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import * as CcpLog from "../../../npm/dist/global/logging/ccpLog.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

const SECOND = 10000000;

/** The channels the hair consumer groups bind (the generic's `outputBindings`). */
const CHANNELS = [ "DiffuseMap", "NormalMap", "SpecularMap" ];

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
 */
function Output(doll, texture)
{
    for (const [ name, target ] of doll.targets)
    {
        if (target !== texture) continue;
        return { name, done: doll.jobs.get(name).status === TriRenderJob.Status.RJ_DONE, layers: doll.layers.filter(entry => entry.output === name).map(entry => entry.layer) };
    }
    return null;
}

test("a hair style whose areas author no texture slots samples the composed hair maps", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const gpu = Device(t);
    const errors = CaptureErrors(t);
    const { factory, mgr } = Factory(), generic = mgr.GetGenericData();

    const definition = await Wearing(factory, "female", { hair: "aura_hp" });
    const doll = await Built(t, gpu, factory, definition);

    // The style's one mesh authors no resource at all (its .black), and its one area routes by its body region.
    const slot = doll.GetSlot("hair");
    const meshes = slot.built.filter(item => typeof item.GetAllAreas === "function");
    assert.deepEqual(meshes.map(mesh => mesh.name), [ "masktightShape" ]);
    const effects = Array.from(new Set(meshes[0].GetAllAreas().map(area => area.effect)));
    assert.ok(effects.length > 0, "the mask has areas with effects");

    const rows = mgr.GetPartTypeData("hair").areaConsumers;
    const group = rows.find(row => row.region === "body").consumer;
    for (const effect of effects)
    {
        assert.ok(doll.consumers.get(group).includes(effect), "the mask's effect is in the " + group + " group");
        for (const channel of CHANNELS)
        {
            const row = generic.outputBindings.find(value => value.consumer === group && value.parameter === channel);
            const parameter = effect.GetResourceByName(channel);
            assert.ok(parameter !== null, channel + " is added to the mask's effect");
            const output = Output(doll, parameter.GetResource());
            assert.ok(output !== null, channel + " samples a composed output");
            assert.equal(output.name, row.output, channel + " samples the binding table's output");
            assert.ok(output.done, output.name + " is composed");
        }
        // The diffuse draws the style's own detail map.
        const diffuse = Output(doll, effect.GetResourceByName("DiffuseMap").GetResource());
        assert.ok(diffuse.layers.some(layer => Object.values(layer.textures).some(path => /\/hair\/aura_hp\/colorize_hair_l/u.test(path))), "the hair diffuse draws the style's detail: " + JSON.stringify(diffuse.layers.map(layer => layer.textures)));
    }
    assert.deepEqual(errors.filter(line => /^Avatar/u.test(line)), [], "no avatar errors");
});
