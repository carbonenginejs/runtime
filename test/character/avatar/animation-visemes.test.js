// One animation layer per viseme: a layer row may name a container of additive
// blends (`blends`) instead of listing clips, and the catalogue decodes one layer per blend, in the order the blends
// chain through `Into`: the clip from `Delta`, the parameter from `Amount`, the mask from `Mask`, the base from `Base`,
// each followed through containers to what it reads. The row's `layer` is a printf format of the blend's index, so the
// names sort in that order, the order Carbon samples named layers in. A blend whose `Delta` or `Base` is not a clip is
// left out and logged once. The shipped mouth rows name each sex's `Visemes` container.
//
// The single mouth layer the rows held before (runtime 0081891a7) is rebuilt here from those rows as a fixture, so the
// per-viseme layers are measured against it: `AA` at 1 poses the bones as that layer playing the `AA` clip at weight 1,
// and every viseme at 0 is its idle pose, both bit for bit once the single layer has 15 weight-0 copies beside it. Carbon's
// additive blend runs every layer over every bone at any weight, so the 15 extra layers alone move the pose by float
// rounding; that difference is reported, not gated. A viseme's clip loads only once its weight rises
// (`CjsAvatar.loadsClipOnWeight`), so the comparison starts once every clip it plays has loaded.
//
// Driven as Carbon drives it: the device tick advances the animation clock (`TriDevice::OnTick`) and the interior
// scene's update runs the avatar's update (`Tr2InteriorScene.cpp:452-472`, `Tr2SkinnedObject.cpp:60-128`), at 30
// frames a second from a fixed start, so every run samples the same times.
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads through tools-core's service
// and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatar, CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, Tr2InteriorScene } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import * as CcpLog from "../../../npm/dist/global/logging/ccpLog.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;
const skip = resources.skip ?? false;

/** Blue ticks per second. */
const TICKS = 10000000;

/** Blue ticks per frame, at 30 frames a second. */
const FRAME = TICKS / 30;

/** The sexes and their graphs' first names. */
const SEXES = { female: "Female", male: "Male" };

/** The `Visemes` parameters' outputs, in output order. */
const VISEMES = [ "AA", "AH", "AO", "AW", "OY", "EH", "IH", "EY", "y", "r", "l", "w", "m", "n", "CH", "f", "x" ];

/**
 * The `Visemes` blends' `Delta` clip suffixes in `Into` order, as the graph names them: the clip and the container's
 * edge for the parameter `l` are spelled `I`.
 */
const CLIPS = [ "AA", "AH", "AO", "AW", "OY", "EH", "IH", "EY", "y", "r", "I", "w", "m", "n", "CH", "f" ];

/** The mouth rows at runtime 0081891a7: one layer playing a chosen viseme clip, its weight `Visemes.AA`. */
const SINGLE_MOUTH = {
    female: { sex: "female", layer: "3mouth", graph: "res:/animation_gstate/gstate/female_gstate_speech_03.gsf", clips: [ "Female/Visemes" ],
        exclude: [ "Visemes/Female_Additive_Face_Default_03" ], clip: "Female_Viseme_AA", mask: "Female/Mouth", parameters: "CharacterRoot/Visemes",
        amount: "AA", controlParamEnabled: true, controlParam: 0.5, loopCount: 1, base: "Visemes/Female_Additive_Face_Default_03", baseControlParam: 0.5 },
    male: { sex: "male", layer: "3mouth", graph: "res:/animation_gstate/gstate/male_master_gstate.gsf", clips: [ "Male/Visemes" ],
        exclude: [ "Visemes/Male_Additive_Face_Default_03" ], clip: "Male_Viseme_AA", mask: "Male/Mouth", parameters: "CharacterRoot/Visemes",
        amount: "AA", controlParamEnabled: true, controlParam: 0.5, loopCount: 1, base: "Visemes/Male_Additive_Face_Default_03", baseControlParam: 0.5 }
};

let index = null;

/**
 * Installs Blue's services reading the character content from tools-core, for one test (animation.test.js's).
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
 * Carbon's stub backend and a device holding one `Tr2RenderJobs`, as `trinity.device`, for one test (animation.test.js's).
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
 * A controller over a new catalogue holding the shipped data, or, with `single`, the shipped data with each sex's
 * mouth row put back as the single layer it was (`SINGLE_MOUTH`), and that catalogue.
 * @param {boolean} [single] Whether the mouth is the single layer.
 * @returns {{ controller: CjsAvatarController, mgr: CjsAvatarDataMgr }}
 */
function Controller(single = false)
{
    const data = CjsAvatarDataMgr.shippedData();
    if (single)
    {
        for (const sex of Object.keys(SEXES))
        {
            Object.assign(data.generic.animationLayers.find(row => row.sex === sex && row.blends !== ""), SINGLE_MOUTH[sex], { blends: "" });
        }
    }
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(data), true);
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    const controller = new CjsAvatarController();
    controller.SetFactory(factory);
    return { controller, mgr };
}

/**
 * Loads a sex's default character and waits, ticking the device's preparation, until its doll is good.
 * @param {import("node:test").TestContext} t The test.
 * @param {TriDevice} device The device.
 * @param {string} sex The sex.
 * @param {boolean} [single] Whether the mouth is the single layer (`Controller`).
 * @returns {Promise<{ avatar: import("../../../npm/dist/character/index.js").CjsAvatar, mgr: CjsAvatarDataMgr }>}
 */
async function LoadDefault(t, device, sex, single = false)
{
    const { controller, mgr } = Controller(single);
    const avatar = await controller.LoadDefault(sex);
    t.after(() => avatar.Destruct());
    const doll = avatar.GetFrontDoll();
    for (let i = 0; i < 12000 && !doll.IsGood(); i++)
    {
        TriDevice.resources._PreparePendingResources();
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    assert.equal(doll.IsGood(), true, sex + "'s doll is good");
    return { avatar, mgr };
}

/**
 * Carbon's drive for frames `from` to `to`: the device tick, then the scene's update, at 30 frames a second.
 * @param {TriDevice} device The device.
 * @param {Tr2InteriorScene} scene The scene.
 * @param {number} from The first frame.
 * @param {number} to The last frame.
 * @returns {void}
 */
function Drive(device, scene, from, to)
{
    for (let frame = from; frame <= to; frame++)
    {
        device.OnTick(frame * FRAME, frame * FRAME);
        scene.Update(frame * FRAME, frame * FRAME);
    }
}

/**
 * Runs frames from 1, letting loads progress between them, until every avatar has no clip asked for and not yet
 * played (`CjsAvatar._clipStates`) and each updater given names the clip. The scene ignores an update at its start
 * time, so the first frame is 1.
 * @param {TriDevice} device The device.
 * @param {Tr2InteriorScene} scene The scene.
 * @param {Array<{ avatar: import("../../../npm/dist/character/index.js").CjsAvatar }>} loaded The avatars.
 * @param {object[]} updaters Updaters that must name the clip.
 * @param {object} clip The clip (`GetAnimationData`).
 * @returns {Promise<number>} The frame after the last one run.
 */
async function UntilLoaded(device, scene, loaded, updaters, clip)
{
    const done = () => loaded.every(({ avatar }) => !avatar._clipStates.includes(CjsAvatar.ClipState.REQUESTED))
        && updaters.every(updater => updater.GetSecondaryAnimationName(clip.path, clip.index) !== "");
    let frame = 1;
    Drive(device, scene, frame, frame);
    for (let i = 0; i < 12000 && !done(); i++)
    {
        await new Promise(resolve => setTimeout(resolve, 5));
        frame++;
        Drive(device, scene, frame, frame);
    }
    assert.equal(done(), true, "every clip loaded");
    return frame + 1;
}

/**
 * An updater's bone world transforms, in bone order, as one array.
 * @param {import("../../../npm/dist/trinity/core/animation/Tr2GrannyAnimation.js").Tr2GrannyAnimation} updater The updater.
 * @param {string[]} [names] Only these bones, in this order.
 * @returns {Float32Array}
 */
function Bones(updater, names = null)
{
    if (names === null)
    {
        const transforms = updater.GetAnimationTransforms(), out = new Float32Array(transforms.length * 16);
        for (let i = 0; i < transforms.length; i++) out.set(transforms[i], i * 16);
        return out;
    }

    const out = new Float32Array(names.length * 16), matrix = mat4.create();
    for (let i = 0; i < names.length; i++)
    {
        assert.notEqual(updater.GetBoneWorldTransform(names[i], matrix), false, names[i] + " is a bone");
        out.set(matrix, i * 16);
    }
    return out;
}

/**
 * The largest difference between two arrays of the same length.
 * @param {Float32Array} a An array.
 * @param {Float32Array} b Another.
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
 * An avatar's `Visemes` parameter objects by name, from the graph instance that has them.
 * @param {import("../../../npm/dist/character/index.js").CjsAvatar} avatar The avatar.
 * @returns {Map<string, object>}
 */
function Visemes(avatar)
{
    const parameters = new Map();
    for (const animation of avatar.gStateAnimations)
    {
        for (const parameter of animation.parameters) if (parameter.nodename === "Visemes") parameters.set(parameter.name, parameter);
    }
    return parameters;
}

/**
 * Collects the warning log lines raised while a test runs.
 * @param {import("node:test").TestContext} t The test.
 * @returns {string[]}
 */
function CaptureWarnings(t)
{
    const lines = [];
    const sink = (channel, type, userData, message) => { lines.push(String(message)); };
    CcpLog.RegisterLogEcho(sink, CcpLog.LogType.LOGTYPE_WARN);
    t.after(() => CcpLog.UnregisterLogEcho(sink));
    return lines;
}

/**
 * Adds weight-0 copies of a single layer to an updater through Carbon's doors, as the avatar sets a layer up
 * (`CjsAvatar._SetupAnimationLayers`): each named after the layer, so they sample after it, with its mask, clip,
 * control parameter and base. Carbon's additive blend applies every layer to every bone, a weight-0 one included
 * (`cmf::BlendAdditivePose`, `mesh/src/cmf/animation.cpp`), so the copies are the per-viseme layers' float cost.
 * @param {import("../../../npm/dist/trinity/core/animation/Tr2GrannyAnimation.js").Tr2GrannyAnimation} updater The updater.
 * @param {object} row The layer (`GetAnimationData`).
 * @param {number} count The copies.
 * @returns {void}
 */
function AddWeightZeroCopies(updater, row, count)
{
    const clip = row.clips.find(value => value.name === row.clip);
    const name = updater.GetSecondaryAnimationName(clip.path, clip.index), base = updater.GetSecondaryAnimationName(row.base.path, row.base.index);
    for (let i = 1; i <= count; i++)
    {
        const layer = row.layer + "z" + String(i).padStart(2, "0");
        updater.AddAnimationLayer(layer, 0);
        for (const bone of row.bones) updater.AddAnimationLayerBone(layer, bone);
        assert.equal(updater.PlayLayerAnimation(layer, name, true, row.loopCount, 0, clip.speed, row.clearWhenDone), true);
        updater.SetLayerControlParam(layer, row.controlParam);
        assert.equal(updater.SetLayerBaseAnimation(layer, base, row.baseControlParam), true);
    }
}

for (const [ sex, Sex ] of Object.entries(SEXES))
{
    test(`${sex}: the Visemes container gives 16 layers in Into order, each with its blend's clip, base, mask and parameter; x is logged once and absent`, { skip }, async t =>
    {
        await Content(t);
        const warnings = CaptureWarnings(t);
        const mgr = new CjsAvatarDataMgr();
        assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
        assert.equal(await mgr.LoadAnimationData(sex), true);
        assert.equal(await mgr.LoadAnimationData(sex), true);
        const layers = mgr.GetAnimationData(sex).layers.filter(layer => layer.parameters === "Visemes");

        const names = layers.map(layer => layer.layer);
        assert.deepEqual(names, CLIPS.map((_, i) => "3mouth" + String(i).padStart(2, "0")));
        assert.deepEqual([ ...names ].sort(), names, "the names sort in Into order");
        assert.deepEqual(layers.map(layer => layer.amount), VISEMES.filter(name => name !== "x"), "each layer's parameter, in Into order");
        assert.deepEqual(layers.map(layer => layer.clip), CLIPS.map(name => Sex + "_Viseme_" + name), "each layer's Delta clip");

        // The single layer's values, which the rows held before: its mask, base and play values.
        const single = SINGLE_MOUTH[sex];
        for (const layer of layers)
        {
            assert.deepEqual(layer.clips.map(clip => clip.name), [ layer.clip ]);
            assert.equal(layer.base.name, Sex + "_Additive_Face_Default_03");
            assert.equal(layer.bones.length, 28, layer.layer + "'s Mouth mask");
            assert.deepEqual([ layer.weight, layer.weightMin, layer.weightMax ], [ 0, 0, 1 ], layer.layer);
            assert.deepEqual([ layer.controlParamEnabled, layer.controlParam, layer.loopCount, layer.clearWhenDone, layer.baseControlParam ],
                [ single.controlParamEnabled, single.controlParam, single.loopCount, false, single.baseControlParam ], layer.layer);
            assert.deepEqual(layer.bones, layers[0].bones);
        }

        const x = warnings.filter(line => line.includes("Visemes/x blend"));
        t.diagnostic(x.join("; "));
        assert.equal(x.length, 1, "x blend is logged once");
        assert.ok(!layers.some(layer => layer.amount === "x"), "x has no layer");
    });
}

test("each viseme parameter gives its own layer's weight, and only that layer's, after the next update", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);

    for (const sex of Object.keys(SEXES))
    {
        const { avatar, mgr } = await LoadDefault(t, device, sex);
        const layers = mgr.GetAnimationData(sex).layers.filter(layer => layer.parameters === "Visemes");
        const updater = avatar.animationUpdater, visemes = Visemes(avatar);
        assert.equal(layers.length, 16);
        for (const layer of layers) assert.notEqual(updater.GetAnimationLayer(layer.layer), null, layer.layer + " is a layer");

        const scene = new Tr2InteriorScene();
        t.after(() => scene.Destruct());
        scene.AddDynamic(avatar);
        let frame = 1;
        for (const layer of layers)
        {
            for (const parameter of visemes.values()) parameter.SetValue(0);
            visemes.get(layer.amount).SetValue(1);
            Drive(device, scene, frame, frame);
            frame++;
            assert.deepEqual(layers.map(value => updater.GetLayerWeight(value.layer)), layers.map(value => value === layer ? 1 : 0), sex + " " + layer.amount);
        }
    }
});

test("AA at 1 poses the bones as the single mouth layer playing the AA clip at weight 1; every viseme at 0 is its idle pose", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);

    for (const sex of Object.keys(SEXES))
    {
        // Per viseme with AA at 1, and at 0; the single layer with AA at 1, and at its default 0, each also with 15
        // weight-0 copies of its layer, and each without.
        const loaded = [];
        for (const single of [ false, false, true, true, true, true ]) loaded.push(await LoadDefault(t, device, sex, single));
        const [ perViseme, perVisemeIdle, single, singleIdle, singleCopies, singleIdleCopies ] = loaded;
        const mouth = perViseme.mgr.GetAnimationData(sex).layers.find(layer => layer.amount === "AA");
        const row = single.mgr.GetAnimationData(sex).layers.find(layer => layer.amount === "AA");
        assert.equal(row.layer, "3mouth");
        assert.deepEqual(row.bones, mouth.bones);

        for (const { avatar } of [ perViseme, single, singleCopies ]) Visemes(avatar).get("AA").SetValue(1);
        for (const parameter of Visemes(perVisemeIdle.avatar).values()) parameter.SetValue(0);

        const scene = new Tr2InteriorScene();
        t.after(() => scene.Destruct());
        for (const { avatar } of loaded) scene.AddDynamic(avatar);

        // AA at 1 asks for AA's clip at the first update; the copies' updaters are given it, as no weight asks for it
        // where AA stays 0. Frames run until all have loaded, then the copies are added and the comparison starts.
        const clip = row.clips.find(value => value.name === row.clip), copied = [ singleCopies, singleIdleCopies ].map(value => value.avatar.animationUpdater);
        for (const updater of copied) updater.AddSecondaryResPath(clip.path);
        const start = await UntilLoaded(device, scene, loaded, copied, clip);
        for (const updater of copied) AddWeightZeroCopies(updater, row, 15);

        const bones = value => Bones(value.avatar.animationUpdater), mouthBones = value => Bones(value.avatar.animationUpdater, mouth.bones);
        let copies = 0, idleCopies = 0, mouthSingle = 0, allSingle = 0, idleSingle = 0, fromIdle = 0;
        for (let frame = start; frame < start + 60; frame++)
        {
            Drive(device, scene, frame, frame);
            copies = Math.max(copies, MaxDifference(bones(perViseme), bones(singleCopies)));
            idleCopies = Math.max(idleCopies, MaxDifference(bones(perVisemeIdle), bones(singleIdleCopies)));
            mouthSingle = Math.max(mouthSingle, MaxDifference(mouthBones(perViseme), mouthBones(single)));
            allSingle = Math.max(allSingle, MaxDifference(bones(perViseme), bones(single)));
            idleSingle = Math.max(idleSingle, MaxDifference(bones(perVisemeIdle), bones(singleIdle)));
            fromIdle = Math.max(fromIdle, MaxDifference(mouthBones(perViseme), mouthBones(singleIdle)));
        }
        assert.equal(perViseme.avatar.animationUpdater.GetLayerWeight(mouth.layer), 1);
        assert.equal(single.avatar.animationUpdater.GetLayerWeight("3mouth"), 1);

        t.diagnostic(sex + ": against the single layer and 15 weight-0 copies, AA 1 differs by " + copies + ", every viseme 0 by " + idleCopies
            + "; against the single layer alone, AA 1 differs by " + mouthSingle + " on the " + mouth.bones.length + " mouth-mask bones and "
            + allSingle + " on all bones, every viseme 0 by " + idleSingle + "; AA 1 moves the mouth by " + fromIdle);
        assert.equal(copies, 0, sex + ": AA 1 is the single layer at weight 1 with the other layers at weight 0, bit for bit");
        assert.equal(idleCopies, 0, sex + ": every viseme 0 is the idle pose with the other layers at weight 0, bit for bit");
        assert.ok(fromIdle > 1e-4, sex + ": and AA 1 moves the mouth, " + fromIdle);
    }
});

test("update time per frame over 1000 updates, per viseme and with the single mouth layer (diagnostic only)", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);

    for (const sex of Object.keys(SEXES))
    {
        for (const single of [ true, false ])
        {
            const { avatar, mgr } = await LoadDefault(t, device, sex, single);
            const scene = new Tr2InteriorScene();
            t.after(() => scene.Destruct());
            scene.AddDynamic(avatar);
            Drive(device, scene, 1, 30);
            const start = performance.now();
            Drive(device, scene, 31, 1030);
            const perFrame = (performance.now() - start) / 1000;
            t.diagnostic(sex + (single ? ", single mouth layer: " : ", one layer per viseme: ") + perFrame.toFixed(4) + " ms per update ("
                + (mgr.GetAnimationData(sex).layers.length - 1) + " named layers)");
            scene.RemoveDynamic(avatar);
        }
    }
});
