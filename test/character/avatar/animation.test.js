// The avatar's animation from catalogue data (character plan § Animation, layers 9a and 9b): the controller loads a
// sex's default character, and the factory gives its avatar a `Tr2GrannyAnimation` on the foundation's skeleton, set up
// with Carbon's doors from the catalogue's animation rows (`CjsAvatarDataMgr.GetAnimationData`): the body clip on the
// base layer, then the face, breath and mouth layers in name order, each masked by its graph's weight-1 bones.
//
// Driven as Carbon drives it: the device tick advances the animation clock (`TriDevice::OnTick`) and the interior scene's
// update runs the avatar's update, which runs the updater (`Tr2InteriorScene.cpp:452-472`, `Tr2SkinnedObject.cpp:60-81`).
// The drive calls nothing on the updater, the avatar or the controller.
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads through tools-core's service
// and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, CjsCharacterFactory, Tr2InteriorScene } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { Tr2GrannyAnimation } from "../../../npm/dist/trinity/core/animation/Tr2GrannyAnimation.js";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import * as CcpLog from "../../../npm/dist/global/logging/ccpLog.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

/** Blue ticks per second. */
const TICKS = 10000000;

/** Blue ticks per frame, at 30 frames a second. */
const FRAME = TICKS / 30;

/** Each sex's named layers, in name order, and the bones each one's mask weighs 1 (layer9b-prep.md § 4). */
const MASKS = {
    female: { "1face": 45, "2breath": 110, "3mouth": 28 },
    male: { "1face": 45, "2breath": 129, "3mouth": 28 }
};

let index = null;

/**
 * Installs Blue's services reading the character content from tools-core, for one test (build.test.js's).
 * @param {import("node:test").TestContext} t The test.
 * @returns {Promise<BlueResMan>}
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
    CjsCharacterFactory.registerObjectBuilders(resMan);
    return resMan;
}

/**
 * Carbon's stub backend and a device holding one `Tr2RenderJobs`, as `trinity.device`, for one test (build.test.js's).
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
 * A controller over a new catalogue holding the shipped data, changed first by `edit` when given, and that catalogue.
 * @param {(data: object) => void} [edit] Changes the shipped data before the catalogue takes it.
 * @returns {{ controller: CjsAvatarController, mgr: CjsAvatarDataMgr }}
 */
function Controller(edit = null)
{
    const data = CjsAvatarDataMgr.shippedData();
    if (edit !== null) edit(data);
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(data), true);
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    const controller = new CjsAvatarController();
    controller.SetFactory(factory);
    return { controller, mgr };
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
 * Loads a sex's default character and waits, ticking the device's preparation, until its doll is good.
 * @param {import("node:test").TestContext} t The test.
 * @param {TriDevice} device The device.
 * @param {CjsAvatarController} controller The controller.
 * @param {string} sex The sex.
 * @returns {Promise<import("../../../npm/dist/character/index.js").CjsAvatar>}
 */
async function LoadDefault(t, device, controller, sex)
{
    const avatar = await controller.LoadDefault(sex);
    t.after(() => avatar.Destruct());
    const doll = avatar.GetFrontDoll();
    for (let i = 0; i < 12000 && !doll.IsGood(); i++)
    {
        device._PreparePendingResources();
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    assert.equal(doll.IsGood(), true, sex + "'s doll is good");
    return avatar;
}

/**
 * Carbon's drive for frames `from` to `to`: the device tick, then the scene's update, at 30 frames a second. Each
 * avatar's skinning palette is copied after each frame.
 * @param {TriDevice} device The device.
 * @param {Tr2InteriorScene} scene The scene.
 * @param {number} from The first frame.
 * @param {number} to The last frame.
 * @param {object[]} [avatars] The avatars whose palettes are kept.
 * @returns {Float32Array[][]} Each avatar's palettes, one per frame.
 */
function Drive(device, scene, from, to, avatars = [])
{
    const palettes = avatars.map(() => []);
    for (let frame = from; frame <= to; frame++)
    {
        device.OnTick(frame * FRAME, frame * FRAME);
        scene.Update(frame * FRAME, frame * FRAME);
        for (let i = 0; i < avatars.length; i++) palettes[i].push(Float32Array.from(avatars[i].GetSkinningMatrices()));
    }
    return palettes;
}

/**
 * The largest difference between two palettes.
 * @param {Float32Array} a A palette.
 * @param {Float32Array} b Another, of the same length.
 * @returns {number}
 */
function MaxDifference(a, b)
{
    assert.equal(a.length, b.length);
    let max = 0;
    for (let i = 0; i < a.length; i++) max = Math.max(max, Math.abs(a[i] - b[i]));
    return max;
}

/**
 * The bones a layer's mask weighs 1.
 * @param {Tr2GrannyAnimation} updater The updater.
 * @param {string} name The layer's name.
 * @returns {number}
 */
function MaskCount(updater, name)
{
    return updater.GetAnimationLayer(name).boneMask.filter(weight => weight === 1).length;
}

test("each sex's avatar plays its catalogue's layers on the foundation's skeleton, and its bones move under the scene's update", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);
    const errors = CaptureErrors(t);

    for (const sex of [ "female", "male" ])
    {
        const { controller, mgr } = Controller();
        const avatar = await LoadDefault(t, device, controller, sex);
        const updater = avatar.animationUpdater;
        assert.ok(updater instanceof Tr2GrannyAnimation, "the avatar's updater is a Tr2GrannyAnimation");
        assert.equal(updater.IsInitialized(), true, "its rig is built");

        // Every path, name and value is the catalogue's.
        const data = mgr.GetAnimationData(sex), generic = mgr.GetGenericData();
        assert.equal(updater.resPath, generic.sexes.find(value => value.name === sex).skeleton, "on the foundation's skeleton");
        assert.equal(updater.GetAdditiveBlendMode(), data.additiveBlendMode);
        assert.equal(data.additiveBlendMode, true);
        assert.deepEqual(data.layers.map(layer => layer.layer), [ "", "1face", "2breath", "3mouth" ]);
        for (const layer of data.layers)
        {
            const clip = layer.clips.find(value => value.name === layer.clip);
            const name = updater.GetSecondaryAnimationName(clip.path, clip.index);
            assert.ok(name !== "", layer.layer + "'s clip " + clip.path + " is a secondary resource");
            assert.equal(updater.GetAnimationLayer(layer.layer === "" ? null : layer.layer).queue[0].name, name, "'" + layer.layer + "' plays " + clip.name);
            if (layer.layer === "") continue;

            assert.equal(updater.GetLayerWeight(layer.layer), layer.weight, layer.layer + "'s weight");
            assert.equal(MaskCount(updater, layer.layer), MASKS[sex][layer.layer], layer.layer + "'s mask");
            assert.equal(layer.bones.length, MASKS[sex][layer.layer]);
        }

        // Graphene's values, now the graphs' and the rows'.
        const byName = Object.fromEntries(data.layers.map(layer => [ layer.layer, layer ]));
        assert.deepEqual([ byName["1face"].weight, byName["2breath"].weight, byName["3mouth"].weight ], [ 0.5, 1, 0 ]);
        assert.equal(updater.GetAnimationLayer("3mouth").controlParamEnabled, true);
        assert.equal(updater.GetAnimationLayer("3mouth").controlParamTarget, 0.5);

        // Carbon's drive moves the bones: the body idle and the breath.
        const scene = new Tr2InteriorScene();
        t.after(() => scene.Destruct());
        scene.AddDynamic(avatar);
        const [ palettes ] = Drive(device, scene, 1, 30, [ avatar ]);
        let moved = 0;
        for (let i = 1; i < palettes.length; i++) if (MaxDifference(palettes[i], palettes[i - 1]) > 1e-5) moved++;
        assert.ok(moved >= palettes.length - 2, sex + ": the bones moved in " + moved + " of " + (palettes.length - 1) + " updates");
        scene.RemoveDynamic(avatar);
    }
    assert.deepEqual(errors.filter(line => /^Avatar (animation|catalogue)/u.test(line)), [], "no animation errors");
});

test("the breath layer moves the pose; with Carbon's frame-0 base the static face clip does not", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);

    // Three female avatars on one clock: as built, breath off, face off.
    const avatars = [];
    for (let i = 0; i < 3; i++) avatars.push(await LoadDefault(t, device, Controller().controller, "female"));
    avatars[1].animationUpdater.SetLayerWeight("2breath", 0);
    avatars[2].animationUpdater.SetLayerWeight("1face", 0);

    const scene = new Tr2InteriorScene();
    t.after(() => scene.Destruct());
    for (const avatar of avatars) scene.AddDynamic(avatar);
    const [ built, noBreath, noFace ] = Drive(device, scene, 1, 60, avatars);

    const breath = Math.max(...built.map((palette, frame) => MaxDifference(palette, noBreath[frame])));
    const face = Math.max(...built.map((palette, frame) => MaxDifference(palette, noFace[frame])));
    t.diagnostic("largest palette difference: breath off " + breath + ", face off " + face);
    assert.ok(breath > 1e-4, "the breath layer moves the pose");
    assert.ok(face < 1e-5, "the face layer's static clip is the identity against its own first frame");
});

test("the body's default clip is the catalogue's: another row plays another clip and poses the body otherwise", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);

    const { controller, mgr } = Controller();
    const shipped = await LoadDefault(t, device, controller, "female");
    const body = mgr.GetAnimationData("female").layers.find(layer => layer.layer === "");
    const other = body.clips.find(clip => clip.name !== body.clip);

    const changed = Controller(data =>
    {
        data.generic.animationLayers.find(row => row.sex === "female" && row.layer === "").clip = other.name;
    });
    const edited = await LoadDefault(t, device, changed.controller, "female");
    const updater = edited.animationUpdater;
    assert.equal(updater.GetAnimationLayer(null).queue[0].name, updater.GetSecondaryAnimationName(other.path, other.index), "plays " + other.name);
    assert.equal(updater.GetSecondaryAnimationName(body.clips.find(clip => clip.name === body.clip).path, 0), "", "the shipped default is not loaded");

    const scene = new Tr2InteriorScene();
    t.after(() => scene.Destruct());
    scene.AddDynamic(shipped);
    scene.AddDynamic(edited);
    const [ a, b ] = Drive(device, scene, 1, 10, [ shipped, edited ]);
    assert.ok(MaxDifference(a[a.length - 1], b[b.length - 1]) > 1e-3, "the other clip poses the body otherwise");
});

test("a skeleton reload keeps each layer's mask: the rebuild zeroes them (CE-170) and the avatar adds them again", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);
    const avatar = await LoadDefault(t, device, Controller().controller, "female");
    const updater = avatar.animationUpdater;

    const scene = new Tr2InteriorScene();
    t.after(() => scene.Destruct());
    scene.AddDynamic(avatar);
    Drive(device, scene, 1, 3);
    for (const [ name, count ] of Object.entries(MASKS.female)) assert.equal(MaskCount(updater, name), count, name);

    // What resMan's link expiry does: the updater lets go of its skeleton and rebuilds it at its next sample.
    updater.RemoveCachedData(updater.grannyRes);
    assert.equal(updater.IsInitialized(), false);
    Drive(device, scene, 4, 4);
    assert.equal(updater.IsInitialized(), true, "the rig is built again");
    for (const name of Object.keys(MASKS.female)) assert.equal(MaskCount(updater, name), 0, name + " zeroed by the rebuild");

    Drive(device, scene, 5, 5);
    for (const [ name, count ] of Object.entries(MASKS.female)) assert.equal(MaskCount(updater, name), count, name + " added again");

    // The avatar owns its updater: ending the avatar ends it, which drops its links to the skeleton and clips.
    scene.RemoveDynamic(avatar);
    assert.equal(avatar.Destruct(), true);
    assert.equal(updater.IsDestructed(), true);
    assert.equal(avatar.animationUpdater, null);
});
