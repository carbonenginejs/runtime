// The avatar needs none of the old character code (cutover step 2): each sex's default avatar builds on real content
// with no character library service set (`blue.characterLibrary` stays null) and no module of the old folders loaded.
// A module loader hook (`module.registerHooks`, in this thread) records every module this process loads, from before the
// first runtime import; after both builds, no recorded module lies under `character/application/`, `character/library/`
// or `character/factory/`. Every module of the avatar (`character/avatar/**`) is loaded, so a static import from any
// of them into the old folders shows here too.
//
// Resource formats are configured through `CjsLibrary` with `characterLibrary: null`, not through
// `configureResourceManager`: `CjsLibrary`'s default startup still creates the old library (`CjsCharacterLibraryManager`,
// with its builder, library and palettes) and registers its formats. Cutover step 3 takes that out; then this test can
// use `configureResourceManager` and still pass.
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads through tools-core's service
// and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service
// calls latest.
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

/** Every module URL this process loads from here on. */
const loaded = new Set();
registerHooks({
    load(url, context, nextLoad)
    {
        loaded.add(url);
        return nextLoad(url, context);
    }
});

/** The old character folders the avatar must not load. */
const OLD = /\/character\/(application|library|factory)\//u;

/**
 * Every module file below a folder, sorted.
 * @param {string} folder The folder's path.
 * @returns {string[]}
 */
function Modules(folder)
{
    const out = [];
    for (const entry of readdirSync(folder, { withFileTypes: true }))
    {
        const path = folder + "/" + entry.name;
        if (entry.isDirectory()) out.push(...Modules(path));
        else if (entry.name.endsWith(".js")) out.push(path);
    }
    return out.sort();
}

// Every runtime module comes in after the hook, by dynamic import.
const avatarFolder = fileURLToPath(new URL("../../../npm/dist/character/avatar", import.meta.url));
const avatar = Object.assign({}, ...await Promise.all(Modules(avatarFolder).map(path => import(pathToFileURL(path).href))));
const { CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory } = avatar;
const { BlueOS, BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } = await import("../../../npm/dist/blue/index.js");
const { installBlueServices } = await import("../../../npm/dist/blue/blue.js");
const { CjsLibrary } = await import("../../../npm/dist/core/index.js");
const { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, trinity } = await import("../../../npm/dist/trinity/index.js");
const { Tr2RenderContextALStub } = await import("../../../npm/dist/trinityal/index.js");
const CcpLog = await import("../../../npm/dist/global/logging/ccpLog.js");
// The background callback pump and the per-test resMan restore; its `configureResourceManager` is not called (above).
await import("../../support/configuredResMan.js");
await import("../../support/frameLoop.js");
const { clientResources } = await import("../../support/clientResources.js");

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

/**
 * Installs Blue's services reading the character content from tools-core, for one test, with no character library:
 * resMan configured through `CjsLibrary` with `characterLibrary: null`, then the avatar's recipe reader registered.
 * They are put back after the test.
 * @param {import("node:test").TestContext} t The test.
 * @returns {Promise<BlueResMan>}
 */
async function Content(t)
{
    const index = (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(index.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: path => resources.Read(path) } });

    const library = new CjsLibrary();
    try
    {
        await library.Initialize({ resMan, paths: new BluePaths(), os: new BlueOS(), sof: null, characterLibrary: null });
    }
    finally
    {
        await library.Shutdown();
    }

    const previous = installBlueServices({ paths, resMan }, false);
    t.after(() =>
    {
        installBlueServices(previous, previous.running);
        resMan.Clear();
    });
    CjsAvatarFactory.registerObjectBuilders(resMan);
    return resMan;
}

/**
 * Carbon's stub backend on the main-thread context and a device holding one `Tr2RenderJobs`, as `trinity.device`, for
 * one test (the build test's).
 * @param {import("node:test").TestContext} t The test.
 * @returns {TriDevice}
 */
function Device(t)
{
    const oldResources = TriDevice._resourcesRegistered, oldGenerations = TriDevice._registeredGenerations, previousDevice = trinity.device;
    const context = Tr2RenderContext_GetMainThreadRenderContext(), previousAL = context.GetRenderContextAL();
    TriDevice._resourcesRegistered = [];
    TriDevice._registeredGenerations = [];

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
        TriDevice._resourcesRegistered = oldResources;
        TriDevice._registeredGenerations = oldGenerations;
    });
    return device;
}

/**
 * Ticks the device's preparation until the doll is good, letting loads progress between ticks.
 * @param {TriDevice} device The device.
 * @param {object} doll The doll.
 * @returns {Promise<number>} The ticks it took.
 */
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

test("each sex's default avatar builds on real content with no old character module loaded", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);
    const errors = [];
    const sink = (channel, type, userData, message) => { errors.push(String(message)); };
    CcpLog.RegisterLogEcho(sink, CcpLog.LogType.LOGTYPE_ERR);
    t.after(() => CcpLog.UnregisterLogEcho(sink));
    assert.equal(blue.characterLibrary, null, "no character library service is set");

    for (const sex of [ "female", "male" ])
    {
        const mgr = new CjsAvatarDataMgr();
        assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
        const factory = new CjsAvatarFactory();
        factory.SetDataMgr(mgr);
        const controller = new CjsAvatarController();
        controller.SetFactory(factory);

        const avatar = await controller.LoadDefault(sex);
        t.after(() => avatar.Destruct());
        const doll = avatar.GetFrontDoll();
        const ticks = await UntilGood(device, doll);

        assert.ok(doll.model.GetMeshes().length > 0, sex + " has meshes");
        for (const mesh of doll.model.GetMeshes()) assert.equal(mesh.GetGeometryResource().IsGood(), true, sex + " " + mesh.name);
        assert.ok(doll.model.GetSkeleton() !== null, sex + " found its skeleton");
        t.diagnostic(sex + ": " + doll.model.GetMeshes().length + " meshes, good after " + ticks + " ticks");
    }
    assert.deepEqual(errors.filter(line => /^Avatar build/u.test(line)), [], "no build errors");
    assert.equal(blue.characterLibrary, null, "no character library service was set by the build");

    // The hook saw the avatar load: the check below is not vacuous.
    const character = Array.from(loaded).filter(url => url.includes("/character/"));
    assert.ok(character.some(url => url.endsWith("/character/avatar/CjsAvatarFactory.js")), "the hook recorded the avatar's modules");
    assert.deepEqual(Array.from(loaded).filter(url => OLD.test(url)), [], "no module of the old character folders was loaded");
    t.diagnostic(loaded.size + " modules loaded, " + character.length + " of them under character/");
});
