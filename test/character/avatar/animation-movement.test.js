// Full-body movement clips on the avatar (character plan § Animation): the catalogue's base layer row lists the walk
// loop, idle to walk, walk to idle or stop and the turns as clip files besides its graph's full-body and close-up
// sources (the fidgets among them), each layer row carries its class (a full-body pose on Carbon's base layer, or
// blended over it on a named additive layer), and the controller plays any of a layer's choices
// (`CjsAvatarController.SetAnimationLayerClip`) with Carbon's doors (`AddSecondaryResPath`, `PlayAnimation`,
// `PlayLayerAnimation`).
//
// Headless on Carbon's stub AL, driven as Carbon drives it (animation.test.js). Game files are never committed (org
// rule): the test reads through tools-core's service and skips when it is not running (CJS_TOOLS_SERVER, default
// http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, Tr2InteriorScene } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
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
    CjsAvatarFactory.registerObjectBuilders(resMan);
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

/** Each sex's movement clip files, the base layer's choices besides its graph's sources, and their labels. */
const FILES = {
    female: {
        female_walk: [ "res:/animation/portraitcreator/female/common/female_walk.gr2", "walk" ],
        female_idletowalk_l180: [ "res:/animation_gstate/female/granny/female_idletowalk_l180.gr2", "idletowalk l180" ],
        female_walktoidle: [ "res:/animation_gstate/female/granny/female_walktoidle.gr2", "walktoidle" ],
        fem_emote_turns: [ "res:/animation_gstate/female/granny/fem_emote_turns.gr2", "emote turns" ]
    },
    male: {
        male_walk: [ "res:/animation/portraitcreator/male/common/male_walk.gr2", "walk" ],
        male_walktostop: [ "res:/animation_gstate/male/granny/male_walktostop.gr2", "walktostop" ]
    }
};

/** The two classes as the shipped rows name them. */
const POSE = "Full-body pose", OVER = "Blended over everything";

test("the base layer's choices are its graph's full-body and close-up sources, then its movement files; each layer carries its row's class, both sexes",
    { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    for (const sex of [ "female", "male" ])
    {
        const { mgr } = Controller();
        assert.equal(await mgr.LoadAnimationData(sex), true, sex + "'s layers read");
        const rows = mgr.GetGenericData().animationLayers.filter(row => row.sex === sex);
        const layers = mgr.GetAnimationData(sex).layers;

        // The class is the row's: the base layer a full-body pose, every named layer blended over it.
        for (const layer of layers)
        {
            const row = rows.find(value => value.layer === (layer.group === "" ? layer.layer : layer.group));
            assert.equal(layer.layerClass, row.layerClass, sex + " '" + layer.layer + "'");
            assert.equal(layer.layerClass, layer.layer === "" ? POSE : OVER, sex + " '" + layer.layer + "'");
        }

        // The base layer: its graph's sources first (as before), then each file, by its name, its first animation, speed 1.
        const body = layers.find(layer => layer.layer === "");
        const files = Object.entries(FILES[sex]);
        const fromGraph = body.clips.slice(0, body.clips.length - files.length);
        assert.ok(fromGraph.length >= 10 && fromGraph.every(clip => clip.path.startsWith("res:/animation_gstate/")), sex + ": " + fromGraph.length + " graph sources");
        assert.ok(fromGraph.some(clip => /Fidget_SmallSteps/u.test(clip.name)), sex + ": the fidgets are graph sources");
        // The male WeightShift fidget binds no bone (its tracks are named model:Rig:<bone>): the row leaves it out.
        assert.equal(fromGraph.some(clip => clip.name === "Male_Fidget_WeightShift"), false, sex + ": no Male_Fidget_WeightShift");
        if (sex === "female") assert.ok(fromGraph.some(clip => clip.name === "Female_Fidget_WeightShift"), "the female WeightShift fidget stays");
        assert.deepEqual(body.clips.slice(fromGraph.length), files.map(([ name, [ path ] ]) => ({ name, path, index: 0, speed: 1 })), sex + "'s files");
        assert.ok(fromGraph.some(clip => clip.name === body.clip), sex + ": the default clip is still the graph's start state");
        for (const layer of layers.filter(value => value.layer !== "")) assert.ok(layer.clips.every(clip => !(clip.name in FILES[sex])), sex + " '" + layer.layer + "' has no file");

        // The panel's list carries the class, and the files' labels.
        const listed = mgr.GetAnimationListData(sex);
        assert.deepEqual(listed.map(entry => entry.layerClass), layers.map(layer => layer.layerClass), sex);
        const labels = Object.fromEntries(listed.find(entry => entry.layer === "").clips.map(clip => [ clip.name, clip.label ]));
        for (const [ name, [ , label ] ] of files) assert.equal(labels[name], label, sex + " " + name);
        t.diagnostic(sex + " base choices: " + listed.find(entry => entry.layer === "").clips.map(clip => clip.label).join(", "));
    }
});

test("a layer plays each of its clip choices through the controller: the base layer each graph source and movement file, a named layer another clip, both sexes",
    { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);
    const errors = CaptureErrors(t);
    const still = [];
    let played = 0;

    for (const sex of [ "female", "male" ])
    {
        const { controller, mgr } = Controller();
        const avatar = await LoadDefault(t, device, controller, sex);
        const updater = avatar.animationUpdater;
        const scene = new Tr2InteriorScene();
        t.after(() => scene.Destruct());
        scene.AddDynamic(avatar);
        let frame = 1;

        const layers = mgr.GetAnimationData(sex).layers, body = layers.find(layer => layer.layer === "");
        for (const clip of body.clips)
        {
            assert.equal(await controller.SetAnimationLayerClip("", clip.name), true, sex + " " + clip.name + " plays");
            const name = updater.GetSecondaryAnimationName(clip.path, clip.index);
            assert.ok(name !== "", sex + " " + clip.name + " is a secondary resource");
            assert.deepEqual(updater.GetAnimationLayer(null).queue.map(request => request.name), [ name ], sex + ": the base layer plays " + clip.name + " alone");

            const palettes = Drive(device, scene, frame, frame + 9, [ avatar ])[0];
            frame += 10;
            if (MaxDifference(palettes[0], palettes[palettes.length - 1]) <= 1e-4) still.push(sex + " " + clip.name);
            played++;
        }

        // A named layer takes another of its choices; its weight and base stay.
        const face = layers.find(layer => layer.layer === "1face"), other = face.clips.find(clip => clip.name !== face.clip);
        const weight = updater.GetLayerWeight("1face"), base = updater.GetAnimationLayer("1face").baseAnimationName;
        assert.equal(await controller.SetAnimationLayerClip("1face", other.name), true);
        assert.deepEqual(updater.GetAnimationLayer("1face").queue.map(request => request.name), [ updater.GetSecondaryAnimationName(other.path, other.index) ], sex + " face plays " + other.name);
        assert.equal(updater.GetLayerWeight("1face"), weight, sex + " face weight");
        assert.equal(updater.GetAnimationLayer("1face").baseAnimationName, base, sex + " face base");

        // A choice the layer does not have, and a layer the avatar does not have, are refused.
        await assert.rejects(controller.SetAnimationLayerClip("", "nothing"), /is not one of layer/u);
        await assert.rejects(controller.SetAnimationLayerClip("9none", face.clip), /no layer/u);
        scene.RemoveDynamic(avatar);
    }
    t.diagnostic(played + " clips played; still over 10 frames: " + (still.join(", ") || "none"));
    assert.deepEqual(errors.filter(line => /^Avatar (animation|catalogue)/u.test(line)), [], "no animation errors");
});
