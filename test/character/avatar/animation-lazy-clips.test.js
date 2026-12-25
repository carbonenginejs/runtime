// A layer row whose weight starts at 0, each of the 16 visemes, loads its clip only once its layer's weight rises above
// 0 (`CjsAvatar.loadsClipOnWeight`): a cold load of either sex's default character reads none of the viseme files and
// reads the clips it shows (the idle, the face and the breathing). A viseme's weight rising above 0 asks for its clip
// as a secondary resource of the updater, and the avatar names and plays it once the clip is prepared, so no frame asks
// the loading resource for a name, which would log that no file has loaded; a play made on the updater while that clip
// loads waits on its layer and plays once every resource is prepared, as Carbon's gate has it
// (`Tr2GrannyAnimation._playLayer`, `Tr2GrannyAnimation.cpp:1474-1512`).
//
// Driven as Carbon drives it: the device tick advances the animation clock and the interior scene's update runs the
// avatar's update, at 30 frames a second.
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads through tools-core's service
// and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatar, CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, Tr2InteriorScene } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import * as CcpLog from "../../../npm/dist/global/logging/ccpLog.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;
const skip = resources.skip ?? false;

/** Blue ticks per frame, at 30 frames a second. */
const FRAME = 10000000 / 30;

let index = null;

/**
 * Installs Blue's services reading the character content from tools-core, for one test; they are put back after it.
 * @param {import("node:test").TestContext} t The test.
 * @returns {Promise<string[]>} The paths resMan reads, as it reads them.
 */
async function Content(t)
{
    index ??= (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(index.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const read = [];
    const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: path => { read.push(String(path).toLowerCase()); return resources.Read(path); } } });
    await configureResourceManager(resMan);
    const previous = { paths: blue.paths, resMan: blue.resMan };
    Object.assign(blue, { paths, resMan });
    t.after(() =>
    {
        Object.assign(blue, previous);
        resMan.Clear();
    });
    CjsAvatarFactory.registerObjectBuilders(resMan);
    return read;
}

/**
 * Carbon's stub backend and a device holding one `Tr2RenderJobs`, as `trinity.device`, for one test.
 * @param {import("node:test").TestContext} t The test.
 * @returns {TriDevice}
 */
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
 * Loads a sex's default character through a controller over a new catalogue, and its animation rows.
 * @param {import("node:test").TestContext} t The test.
 * @param {string} sex The sex.
 * @returns {Promise<{ avatar: CjsAvatar, layers: object[] }>}
 */
async function LoadDefault(t, sex)
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    const controller = new CjsAvatarController();
    controller.SetFactory(factory);
    const avatar = await controller.LoadDefault(sex);
    t.after(() => avatar.Destruct());
    return { avatar, layers: mgr.GetAnimationData(sex).layers };
}

/**
 * The file a row's chosen clip is in.
 * @param {object} layer The row.
 * @returns {object}
 */
function Clip(layer)
{
    return layer.clips.find(clip => clip.name === layer.clip);
}

for (const sex of [ "female", "male" ])
{
    test(sex + ": a cold load reads none of the 16 viseme files, and reads the clips it shows", { skip, timeout: 3600000 }, async t =>
    {
        const read = await Content(t);
        Device(t);
        const { avatar, layers } = await LoadDefault(t, sex);

        const visemes = layers.filter(layer => layer.parameters === "Visemes"), shown = layers.filter(layer => layer.parameters !== "Visemes");
        assert.equal(visemes.length, 16);
        assert.ok(visemes.every(layer => CjsAvatar.loadsClipOnWeight(layer)), "each viseme's weight starts at 0");
        assert.ok(shown.every(layer => !CjsAvatar.loadsClipOnWeight(layer)), "every other row's weight starts above 0");

        assert.deepEqual(visemes.filter(layer => read.includes(Clip(layer).path.toLowerCase())).map(layer => layer.layer), [], "no viseme file is read");
        for (const layer of shown) assert.ok(read.includes(Clip(layer).path.toLowerCase()), layer.layer + "'s clip " + Clip(layer).path + " is read");
        assert.deepEqual(avatar._clipStates.filter(state => state !== CjsAvatar.ClipState.READY).length, 16, "the 16 visemes wait");
        t.diagnostic(sex + ": " + read.filter(path => path.endsWith(".gr2")).length + " .gr2 files read at load");
    });
}

test("a viseme's weight rising above 0 asks for its clip, which plays once prepared, its name never asked before; a play made meanwhile waits, as Carbon's gate", { skip, timeout: 3600000 }, async t =>
{
    const read = await Content(t);
    const errors = [];
    const sink = (channel, type, userData, message) => { errors.push(String(message)); };
    CcpLog.RegisterLogEcho(sink, CcpLog.LogType.LOGTYPE_ERR);
    t.after(() => CcpLog.UnregisterLogEcho(sink));
    const device = Device(t);
    const { avatar, layers } = await LoadDefault(t, "female");
    const updater = avatar.animationUpdater;
    const scene = new Tr2InteriorScene();
    t.after(() => scene.Destruct());
    scene.AddDynamic(avatar);

    const aa = layers.find(layer => layer.parameters === "Visemes" && layer.amount === "AA"), row = layers.indexOf(aa);
    const face = layers.find(layer => layer.layer === "1face"), faceName = updater.GetSecondaryAnimationName(Clip(face).path, Clip(face).index);
    assert.notEqual(faceName, "", "the face's clip is loaded");
    let time = 0;
    const frame = () =>
    {
        time += FRAME;
        device.OnTick(time, time);
        scene.Update(time, time);
    };

    // At weight 0 the viseme's clip is not asked for, and its layer plays nothing.
    frame();
    assert.equal(avatar._clipStates[row], CjsAvatar.ClipState.WAITING);
    assert.equal(updater.GetAnimationLayer(aa.layer).queue.length, 0, "AA's layer plays nothing");

    // From here a decode takes longer than a frame, as on resMan's worker, so frames run while the clip loads.
    const readFormatOnce = blue.resMan.ReadFormatOnce;
    t.mock.method(blue.resMan, "ReadFormatOnce", async function (...args)
    {
        await new Promise(resolve => setTimeout(resolve, 50));
        return readFormatOnce.apply(this, args);
    });

    // Its weight rises: the next update asks for its clip.
    const parameter = avatar.gStateAnimations.flatMap(animation => Array.from(animation.parameters)).find(value => value.nodename === "Visemes" && value.name === "AA");
    parameter.SetValue(1);
    frame();
    assert.equal(updater.GetLayerWeight(aa.layer), 1);
    assert.equal(avatar._clipStates[row], CjsAvatar.ClipState.REQUESTED);

    // A play made while it loads waits on its layer.
    assert.equal(updater.PlayLayerAnimation(face.layer, faceName, true, 0, 0, 1, false), true);
    assert.equal(updater.GetAnimationLayer(face.layer)._animationQueue.length, 1, "the face's play waits");

    // Once the clip is prepared, the avatar plays it, and the play that waited plays; no frame asked its name before.
    for (let i = 0; i < 12000 && avatar._clipStates[row] !== CjsAvatar.ClipState.READY; i++)
    {
        await new Promise(resolve => setTimeout(resolve, 5));
        frame();
    }
    assert.equal(avatar._clipStates[row], CjsAvatar.ClipState.READY, "AA's clip loaded");
    assert.deepEqual(errors.filter(line => line.includes("No Granny file loaded")), [], "no name is asked of a loading clip");
    assert.ok(read.includes(Clip(aa).path.toLowerCase()), "AA's file was read");
    assert.equal(updater.GetAnimationLayer(aa.layer).queue.length, 1, "AA's layer plays its clip");
    assert.equal(updater.GetAnimationLayer(face.layer)._animationQueue.length, 0, "the face's play no longer waits");
    assert.equal(avatar._clipStates.filter(state => state !== CjsAvatar.ClipState.READY).length, 15, "the other visemes still wait");
});
