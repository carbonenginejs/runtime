// The avatar's animation from catalogue data: the controller loads
// a sex's default character, and the factory gives its avatar a `Tr2GrannyAnimation` on the foundation's skeleton, set
// up with Carbon's doors from the catalogue's animation rows (`CjsAvatarDataMgr.GetAnimationData`): the body clip on the
// base layer, then the face and breath layers and one mouth layer per viseme, in name order, each masked by its graph's
// weight-1 bones and blended against its graph's authored additive base (`SetLayerBaseAnimation`). A viseme's layer is
// added with its weight and mask at once, and plays its clip once its weight rises (`CjsAvatar.loadsClipOnWeight`).
//
// Driven as Carbon drives it: the device tick advances the animation clock (`TriDevice::OnTick`) and the interior scene's
// update runs the avatar's update, which runs the updater (`Tr2InteriorScene.cpp:452-472`, `Tr2SkinnedObject.cpp:60-81`).
// The drive calls nothing on the updater, the avatar or the controller.
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads through tools-core's service
// and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatar, CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, Tr2InteriorScene } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import { Tr2GrannyAnimation } from "../../../npm/dist/trinity/core/animation/Tr2GrannyAnimation.js";
import { ITr2PoseModifier } from "../../../npm/dist/trinity/core/animation/ITr2PoseModifier.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import { quat } from "../../../npm/dist/global/math/quat.js";
import { vec3 } from "../../../npm/dist/global/math/vec3.js";
import { Quaternion, directXMath } from "@carbonenginejs/math";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import * as CcpLog from "../../../npm/dist/global/logging/ccpLog.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";
import { runDesManUntil } from "../../support/claimsRounds.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

/** Blue ticks per second. */
const TICKS = 10000000;

/** Blue ticks per frame, at 30 frames a second. */
const FRAME = TICKS / 30;

/** The mouth layers, one per viseme blend of the graph's `Visemes` container, in its `Into` order (S4); `x` has none. */
const MOUTH = Array.from({ length: 16 }, (_, i) => "3mouth" + String(i).padStart(2, "0"));

/** The female layers that play a clip from setup: the body's, then every named layer but the mouth's. */
const PLAYING = name => [ null, ...Object.keys(name).filter(layer => !MOUTH.includes(layer)) ];

/** Each sex's named layers, in name order, and the bones each one's mask weighs 1. */
const MASKS = {
    female: { "1face": 45, "2breath": 110, ...Object.fromEntries(MOUTH.map(name => [ name, 28 ])) },
    male: { "1face": 45, "2breath": 129, ...Object.fromEntries(MOUTH.map(name => [ name, 28 ])) }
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
    const previous = { paths: blue.paths, resMan: blue.resMan };
    Object.assign(blue, { paths, resMan });
    t.after(() =>
    {
        Object.assign(blue, previous);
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
        TriDevice.resources._PreparePendingResources();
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
 * Has the avatar play a viseme row's clip, which loads once the row's weight rises (`CjsAvatar.loadsClipOnWeight`):
 * the row's layer takes weight 1 and the avatar looks at its waiting clips (`_UpdateWaitingClips`, as its update does)
 * until the clip has loaded and plays; then the layer's weight is put back. No clock advances.
 * @param {CjsAvatar} avatar The avatar.
 * @param {string} name The row's layer.
 * @returns {Promise<void>}
 */
async function PlayViseme(avatar, name)
{
    const updater = avatar.animationUpdater, row = avatar._animationLayers.findIndex(layer => layer.layer === name), weight = updater.GetLayerWeight(name);
    updater.SetLayerWeight(name, 1);
    for (let i = 0; i < 12000 && avatar._clipStates[row] !== CjsAvatar.ClipState.READY; i++)
    {
        avatar._UpdateWaitingClips();
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    updater.SetLayerWeight(name, weight);
    assert.equal(avatar._clipStates[row], CjsAvatar.ClipState.READY, name + " plays its clip");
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
        assert.deepEqual(data.layers.map(layer => layer.layer), [ "", ...Object.keys(MASKS[sex]) ]);
        for (const layer of data.layers)
        {
            const clip = layer.clips.find(value => value.name === layer.clip);
            const name = updater.GetSecondaryAnimationName(clip.path, clip.index);
            if (CjsAvatar.loadsClipOnWeight(layer))
            {
                // A viseme's clip is not loaded and its layer plays nothing until its weight rises.
                assert.equal(name, "", layer.layer + "'s clip " + clip.path + " is not loaded");
                assert.equal(updater.GetAnimationLayer(layer.layer).queue.length, 0, layer.layer + " plays nothing");
            }
            else
            {
                assert.ok(name !== "", layer.layer + "'s clip " + clip.path + " is a secondary resource");
                assert.equal(updater.GetAnimationLayer(layer.layer === "" ? null : layer.layer).queue[0].name, name, "'" + layer.layer + "' plays " + clip.name);
            }
            if (layer.layer === "") continue;

            assert.equal(updater.GetLayerWeight(layer.layer), layer.weight, layer.layer + "'s weight");
            assert.equal(MaskCount(updater, layer.layer), MASKS[sex][layer.layer], layer.layer + "'s mask");
            assert.equal(layer.bones.length, MASKS[sex][layer.layer]);
        }

        // Graphene's values, now the graphs' and the rows'.
        const byName = Object.fromEntries(data.layers.map(layer => [ layer.layer, layer ]));
        assert.deepEqual([ byName["1face"].weight, byName["2breath"].weight ], [ 0.5, 1 ]);
        for (const name of MOUTH)
        {
            assert.equal(byName[name].weight, 0, name);
            assert.equal(updater.GetAnimationLayer(name).controlParamEnabled, true, name);
            assert.equal(updater.GetAnimationLayer(name).controlParamTarget, 0.5, name);
        }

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

test("the breath and face layers move the pose: the static face clip moves it against its authored base", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);

    // Three female avatars on one clock: as built, breath off, face off.
    const avatars = [];
    for (let i = 0; i < 3; i++) avatars.push(await LoadDefault(t, device, Controller().controller, "female"));
    // The weights are set by hand, so the graph instances, whose parameters would give them back, are off.
    for (const avatar of avatars.slice(1)) for (const animation of avatar.gStateAnimations) animation.animationEnabled = false;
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
    assert.ok(face > 1e-4, "the face layer's static clip moves the pose against its authored base");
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

test("a skeleton reload keeps each layer's mask, clip and base: the avatar, a notify target of its updater, sets them up again", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);
    const avatar = await LoadDefault(t, device, Controller().controller, "female");
    const updater = avatar.animationUpdater;

    const scene = new Tr2InteriorScene();
    t.after(() => scene.Destruct());
    scene.AddDynamic(avatar);
    Drive(device, scene, 1, 3);
    const playing = name => updater.GetAnimationLayer(name).queue.map(request => request.name);
    const layers = PLAYING(MASKS.female);
    const clips = layers.map(playing), bases = layers.map(name => updater.GetAnimationLayer(name).baseAnimation);
    for (const [ name, count ] of Object.entries(MASKS.female)) assert.equal(MaskCount(updater, name), count, name);
    for (let i = 0; i < layers.length; i++) assert.equal(clips[i].length, 1, layers[i] + " plays one clip");
    assert.deepEqual(bases.map(base => base !== null), layers.map(name => name !== null), "each named layer has its authored base");

    // What resMan's link expiry does: the updater lets go of its skeleton, which stops every clip (Carbon's layer
    // Cleanup), and builds it again at its next sample, which zeroes each mask (CE-170); the avatar is told and sets up again.
    updater.RemoveCachedData(updater.grannyRes);
    assert.equal(updater.IsInitialized(), false);
    for (const name of layers) assert.equal(updater.GetAnimationLayer(name).queue.length, 0, name + "'s clips stopped");

    const [ after ] = Drive(device, scene, 4, 6, [ avatar ]);
    assert.equal(updater.IsInitialized(), true, "the rig is built again");
    for (const [ name, count ] of Object.entries(MASKS.female)) assert.equal(MaskCount(updater, name), count, name + "'s mask is back");
    assert.deepEqual(layers.map(playing), clips, "each layer plays its clip again");
    for (let i = 1; i < layers.length; i++) assert.ok(updater.GetAnimationLayer(layers[i]).baseAnimation !== null, layers[i] + " has its base again");
    assert.ok(MaxDifference(after[2], after[1]) > 1e-5, "the bones move after the reload");

    // The avatar owns its updater: ending the avatar releases it, and the desMan's pass ends it, which drops its links
    // to the skeleton and clips.
    scene.RemoveDynamic(avatar);
    assert.equal(avatar.Destruct(), true);
    assert.equal(avatar.animationUpdater, null);
    assert.equal(updater._notifyTargets.length, 0, "the avatar is no longer its updater's notify target");
    assert.equal(updater.IsPendingDestruct(), true);
    runDesManUntil(blue.desMan, () => updater.IsPendingDestruct());
    assert.equal(updater.IsDestructed(), true);
});

test("a secondary reload keeps each layer's clip and base: the avatar plays the names it resolved at setup once the clips are prepared again", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const resMan = await Content(t);
    const device = Device(t);
    const errors = CaptureErrors(t);
    const { controller, mgr } = Controller();
    const avatar = await LoadDefault(t, device, controller, "female");
    const updater = avatar.animationUpdater;

    const scene = new Tr2InteriorScene();
    t.after(() => scene.Destruct());
    scene.AddDynamic(avatar);
    Drive(device, scene, 1, 3);
    const layers = PLAYING(MASKS.female);
    const playing = () => layers.map(name => updater.GetAnimationLayer(name).queue.map(request => request.name));
    const bases = () => layers.map(name =>
    {
        const base = updater.GetAnimationLayer(name).baseAnimation;
        return base === null ? "" : base.name;
    });
    const clips = playing(), named = bases();
    assert.ok(clips.every(names => names.length === 1 && names[0] !== ""), "each layer plays a named clip");
    assert.deepEqual(named.map(name => name !== ""), layers.map(name => name !== null), "each named layer has its authored base");

    // What resMan's link expiry does to every clip and base: the updater lets go of each, which stops every clip, and
    // resMan forgets it, so the updater's next update requests it again and builds its rig while the clips load.
    const paths = new Set();
    for (const row of mgr.GetAnimationData("female").layers)
    {
        if (CjsAvatar.loadsClipOnWeight(row)) continue;
        paths.add(row.clips.find(clip => clip.name === row.clip).path);
        if (row.base !== null) paths.add(row.base.path);
    }
    for (const path of paths)
    {
        resMan.notify.Clear(resMan.GetResource(path, { ex: CjsAvatarFactory.animationRoute }));
        resMan.Delete(path);
    }
    assert.equal(updater.IsInitialized(), false);
    assert.ok(Array.from(paths).every(path => updater.GetSecondaryAnimationName(path, 0) === ""), "no clip is named while it reloads");

    Drive(device, scene, 4, 4);
    assert.equal(updater.IsInitialized(), true, "the rig is built again while the clips load");
    // The avatar sets its layers up again at once, through Carbon's doors: a clip still reloading is queued on its layer
    // by name (Tr2GrannyAnimation.cpp:1487-1495) and plays when it arrives.
    const queued = () => layers.map(name => updater.GetAnimationLayer(name)._animationQueue.length);
    assert.ok(queued().every(count => count > 0), "each layer's clip is queued while the clips load");
    assert.deepEqual(playing(), layers.map(() => []), "and nothing plays");

    let frame = 5;
    for (; frame < 6000 && layers.some(name => updater.GetAnimationLayer(name).queue.length === 0); frame++)
    {
        Drive(device, scene, frame, frame);
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    const [ after ] = Drive(device, scene, frame, frame + 2, [ avatar ]);
    for (let i = 0; i < layers.length; i++) assert.equal(updater.GetAnimationLayer(layers[i]).queue[0].animation.name, clips[i][0], layers[i] + " plays its clip once it loads");
    assert.deepEqual(bases(), named, "and each named layer has its base");
    assert.ok(MaxDifference(after[2], after[1]) > 1e-5, "the bones move after the reload");
    assert.deepEqual(errors.filter(line => /^Avatar (animation|catalogue)/u.test(line)), [], "no animation errors");
    t.diagnostic(paths.size + " clips and bases reloaded over " + (frame - 4) + " frames");
});

/**
 * Graphene's additive blend, restated for the gate: `createAdditiveBlender` in
 * graphene/src/features/character/runtime/additivePose.js (graphene cfb8087), line for line on the runtime's math, as
 * Graphene installs it (characterRuntime.js), less its two input guards (shear and a zero base scale throw there). It is the demo's translation of `cmf::BlendAdditivePose`
 * (mesh/src/cmf/animation.cpp:511-525), so it is the reference the explicit base is measured
 * against, not the code under test. Graphene's own module was measured, and this restatement gave the
 * same numbers.
 *
 * It rotates a position with `directXMath.vector3Rotate` and blends a rotation with `Quaternion.slerp`, where Graphene
 * uses gl-matrix's `transformQuat` and `slerp`, as cmf's Inverse, Multiply and Lerp do (`XMVector3Rotate` and Carbon's
 * Slerp, mesh/include/cmf/transforms.h:16-74). Carbon's Slerp blends linearly, without normalizing, once 1 - dot is
 * at most 0.001 (Quaternion_inline.h:244), and `XMVector3Rotate` scales by the quaternion's squared length, where
 * gl-matrix's form barely changes for a short near-identity quaternion. On the female face that is 4.7e-5 in a bone position, so
 * the reference uses the same two calls as the code under test and the position check stays at 1e-5.
 * @returns {(into: object, reference: object, additive: object, mask: Float32Array, amount: number) => void}
 */
function GrapheneBlender()
{
    const make = () => ({ position: vec3.create(), rotation: quat.create(), scale: vec3.fromValues(1, 1, 1) });
    const base = make(), sample = make(), inverse = make(), delta = make(), weighted = make(), current = make(), result = make();
    const am = mat4.create(), bm = mat4.create(), combined = mat4.create();
    const zero = vec3.create(), one = vec3.fromValues(1, 1, 1), identity = quat.create();
    const read = (out, pose) =>
    {
        vec3.copy(out.position, pose.position);
        quat.copy(out.rotation, pose.rotation);
        vec3.set(out.scale, pose.scaleShear[0], pose.scaleShear[4], pose.scaleShear[8]);
    };
    const multiply = (out, a, b) =>
    {
        if (vec3.exactEquals(a.scale, one) && vec3.exactEquals(b.scale, one))
        {
            directXMath.vector3Rotate(out.position, a.position, b.rotation);
            vec3.add(out.position, out.position, b.position);
            quat.multiply(out.rotation, b.rotation, a.rotation);
            vec3.copy(out.scale, one);
        }
        else
        {
            mat4.fromRotationTranslationScale(am, a.rotation, a.position, a.scale);
            mat4.fromRotationTranslationScale(bm, b.rotation, b.position, b.scale);
            mat4.multiply(combined, bm, am);
            mat4.getTranslation(out.position, combined);
            mat4.getRotation(out.rotation, combined);
            mat4.getScaling(out.scale, combined);
        }
    };
    return (into, reference, additive, mask, amount) =>
    {
        for (let i = 0; i < into.boneTransforms.length; i++)
        {
            const weight = Math.fround(mask[i] * amount);
            if (weight === 0) continue;
            const target = into.boneTransforms[i];
            read(base, reference.boneTransforms[i]);
            read(sample, additive.boneTransforms[i]);
            read(current, target);
            quat.conjugate(inverse.rotation, base.rotation);
            vec3.inverse(inverse.scale, base.scale);
            vec3.negate(inverse.position, base.position);
            directXMath.vector3Rotate(inverse.position, inverse.position, inverse.rotation);
            vec3.multiply(inverse.position, inverse.position, inverse.scale);
            multiply(delta, inverse, sample);
            vec3.lerp(weighted.position, zero, delta.position, weight);
            Quaternion.slerp(weighted.rotation, identity, delta.rotation, weight);
            vec3.lerp(weighted.scale, one, delta.scale, weight);
            multiply(result, current, weighted);
            vec3.copy(target.position, result.position);
            quat.copy(target.rotation, result.rotation);
            target.scaleShear.fill(0);
            target.scaleShear[0] = result.scale[0];
            target.scaleShear[4] = result.scale[1];
            target.scaleShear[8] = result.scale[2];
        }
    };
}

/**
 * Graphene's additive chain as `authoredAnimation.js` builds it (graphene cfb8087, :117-232), on the avatar's own
 * skeleton and clips: one `Tr2GrannyAnimation` per clip, each playing its clip at speed 1 (looping, or held at a control
 * parameter), and the body's pose modifier blending face (.5), breath (1) and mouth onto the body clip, face and breath
 * against the face base at phase 0 and the mouth against the speech base at phase .5. The clips and masks are the
 * catalogue's rows (the same `.gsf` nodes Graphene walks, checked equal to Graphene's).
 * @param {Tr2GrannyAnimation} updater The avatar's updater, whose skeleton and clips are loaded.
 * @param {object} data The sex's animation data (`GetAnimationData`).
 * @param {number} mouthAmount The mouth's weight.
 * @returns {{ step: (dt: number) => void, bones: () => object[], destruct: () => void }}
 */
function GrapheneChain(updater, data, mouthAmount)
{
    const row = name => data.layers.find(layer => layer.layer === name);
    const clipOf = layer => layer.clips.find(clip => clip.name === layer.clip);
    const names = updater.GetAnimationBoneList();
    const mask = layer => Float32Array.from(names, name => layer.bones.includes(name) ? 1 : 0);
    const samplers = [];

    const sampler = (clip, phase = null, capture = true) =>
    {
        const controller = new Tr2GrannyAnimation();
        assert.equal(controller.SetGrannyResource(updater.grannyRes), true);
        controller.AddSecondaryResPath(clip.path);
        const name = controller.GetSecondaryAnimationName(clip.path, clip.index);
        assert.equal(controller.PlayAnimation(name, true, phase === null ? 0 : 1, 0, 1, false), true, "plays " + name);
        if (phase !== null) controller.SetLayerControlParam("", phase);
        const item = { controller, pose: null };
        if (capture)
        {
            const hook = new ITr2PoseModifier();
            hook.ModifyPose = (_skeleton, pose) => { item.pose = pose; };
            controller.SetPoseModifier(hook);
        }
        controller.Update(0);
        samplers.push(item);
        return item;
    };

    const face = row("1face"), breath = row("2breath"), mouth = data.layers.find(layer => layer.amount === "AA");
    const neutral = sampler(face.base, face.baseControlParam), reference = sampler(mouth.base, mouth.baseControlParam);
    const faceClip = sampler(clipOf(face)), breathClip = sampler(clipOf(breath)), mouthClip = sampler(clipOf(mouth), mouth.controlParam);
    const output = sampler(clipOf(row("")), null, false);
    const masks = { face: mask(face), breath: mask(breath), mouth: mask(mouth) };
    const blend = GrapheneBlender();
    const hook = new ITr2PoseModifier();
    hook.ModifyPose = (_skeleton, pose) =>
    {
        blend(pose, neutral.pose, faceClip.pose, masks.face, face.weight);
        blend(pose, neutral.pose, breathClip.pose, masks.breath, breath.weight);
        blend(pose, reference.pose, mouthClip.pose, masks.mouth, mouthAmount);
    };
    output.controller.SetPoseModifier(hook);
    output.controller.Update(0);

    return {
        step(dt)
        {
            faceClip.controller.Update(dt);
            breathClip.controller.Update(dt);
            output.controller.Update(dt);
        },
        bones: () => output.controller._runtimeModel.bones,
        destruct()
        {
            for (const item of samplers) item.controller.Destruct();
        }
    };
}

/**
 * The largest difference between two local poses over every bone: position (units), rotation (degrees) and any
 * scale/shear element.
 * @param {object[]} a A pose's bones.
 * @param {object[]} b Another's, on the same skeleton.
 * @returns {{ position: number, rotation: number, scale: number, at: string }}
 */
function PoseDifference(a, b)
{
    let position = 0, rotation = 0, scale = 0, at = "";
    for (let i = 0; i < a.length; i++)
    {
        position = Math.max(position, vec3.distance(a[i].position, b[i].position));
        const dot = Math.abs(quat.dot(a[i].orientation, b[i].orientation)) / (quat.length(a[i].orientation) * quat.length(b[i].orientation));
        const angle = 2 * Math.acos(Math.min(1, dot)) * 180 / Math.PI;
        if (angle > rotation) { rotation = angle; at = a[i].name; }
        for (let k = 0; k < 9; k++) scale = Math.max(scale, Math.abs(a[i].scaleShear[k] - b[i].scaleShear[k]));
    }
    return { position, rotation, scale, at };
}

/** A copy of a pose's bones' local transforms. */
function CopyPose(bones)
{
    return bones.map(bone => ({ name: bone.name, position: Float32Array.from(bone.position), orientation: Float32Array.from(bone.orientation), scaleShear: Float32Array.from(bone.scaleShear) }));
}

test("the face, breath and mouth layers pose the bones as Graphene's additive chain, at fixed phases, and hold still", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);
    const errors = CaptureErrors(t);

    for (const sex of [ "female", "male" ])
    {
        const { controller, mgr } = Controller();
        const avatar = await LoadDefault(t, device, controller, sex);
        const updater = avatar.animationUpdater, data = mgr.GetAnimationData(sex);
        const breath = data.layers.find(layer => layer.layer === "2breath"), mouth = data.layers.find(layer => layer.amount === "AA").layer;
        const breathClip = breath.clips.find(clip => clip.name === breath.clip);
        const duration = updater.FindAnimationDurationByName(updater.GetSecondaryAnimationName(breathClip.path, breathClip.index));
        assert.ok(duration > 0, sex + "'s breath clip has a duration");
        await PlayViseme(avatar, mouth);

        // Each case: the mouth's weight, then the clock advanced to the breath's phase on every clip.
        const measured = [];
        for (const [ mouthAmount, phase ] of [ [ 0, 0 ], [ 1, 0 ], [ 0, 0.25 ] ])
        {
            updater.SetLayerWeight(mouth, mouthAmount);
            const dt = phase === 0 ? 0 : phase * duration;
            updater.Update(dt);

            const chain = GrapheneChain(updater, data, mouthAmount);
            chain.step(dt);
            const difference = PoseDifference(updater._runtimeModel.bones, chain.bones());
            chain.destruct();
            measured.push(difference);
            t.diagnostic(sex + " mouth " + mouthAmount + ", breath phase " + phase + ": position " + difference.position.toExponential(2)
                + ", rotation " + difference.rotation.toExponential(2) + " deg (" + difference.at + "), scale " + difference.scale.toExponential(2));
            assert.ok(difference.position <= 1e-5, sex + ": position within 1e-5");
            assert.ok(difference.rotation <= 0.05, sex + ": rotation within 0.05 degrees");
            assert.ok(difference.scale <= 1e-3, sex + ": scale within 1e-3");
        }

        // 100 held updates: the pose does not drift.
        const held = CopyPose(updater._runtimeModel.bones);
        for (let i = 0; i < 100; i++) updater.Update(0);
        const drift = PoseDifference(updater._runtimeModel.bones, held);
        t.diagnostic(sex + " drift over 100 held updates: position " + drift.position + ", rotation " + drift.rotation + ", scale " + drift.scale);
        assert.equal(drift.position, 0, sex + ": no position drift");
        assert.equal(drift.scale, 0, sex + ": no scale drift");
        assert.ok(drift.rotation < 1e-4, sex + ": no rotation drift");

        // The gate tells the bases apart: on Carbon's frame-0 base the same pose misses Graphene's chain.
        updater.SetLayerWeight(mouth, 1);
        for (const name of [ "1face", "2breath", mouth ]) updater.SetLayerBaseAnimation(name, "");
        updater.Update(0);
        const chain = GrapheneChain(updater, data, 1);
        chain.step(0.25 * duration);
        const frame0 = PoseDifference(updater._runtimeModel.bones, chain.bones());
        chain.destruct();
        t.diagnostic(sex + " on the frame-0 base: position " + frame0.position.toExponential(2) + ", rotation " + frame0.rotation.toFixed(2) + " deg");
        assert.ok(frame0.position > 1e-3 && frame0.rotation > 1, sex + ": the frame-0 base misses the chain");
    }
    assert.deepEqual(errors.filter(line => /^Avatar (animation|catalogue)/u.test(line)), [], "no animation errors");
});
