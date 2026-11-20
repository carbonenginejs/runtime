// The avatar's graph parameters give its layers their weights (animation control engine, step S3): the factory makes one
// `Tr2GStateAnimation` per graph the sex's layer rows name, its parameter objects from the catalogue's parameters nodes
// (`GetAnimationData(sex).graphs`, `InstantiateCharacter`), and the avatar pairs each row that names a parameter with
// its object. Each update the avatar runs the graph instances' `PrePhysicsAnimation`, then gives each paired layer its
// parameter's value (`SetLayerWeight`) while that graph instance has `animationEnabled`, then Carbon's update samples.
// A curve set in `curveSets` writes a parameter in `PostPhysicsUpdate`, so its value is a weight one update later.
//
// Driven as Carbon drives it: the device tick advances the animation clock (`TriDevice::OnTick`) and the interior
// scene's update runs the avatar's update (`Tr2InteriorScene.cpp:452-472`, `Tr2SkinnedObject.cpp:60-128`), at 30
// frames a second from a fixed start, so every run samples the same times.
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads through tools-core's service
// and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, CjsCharacterFactory, Tr2GStateAnimation, Tr2InteriorScene } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { Tr2CurveInterpolation, Tr2CurveScalar, Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriCurveSet, TriDevice, TriValueBinding, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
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

/** The sexes. */
const SEXES = [ "female", "male" ];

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
 * Carbon's stub backend and a device holding one `Tr2RenderJobs`, as `trinity.device`, for one test (animation.test.js's).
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
 * A controller over a new catalogue holding the shipped data, and that catalogue.
 * @returns {{ controller: CjsAvatarController, mgr: CjsAvatarDataMgr }}
 */
function Controller()
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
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
 * @returns {Promise<{ avatar: import("../../../npm/dist/character/index.js").CjsAvatar, mgr: CjsAvatarDataMgr }>}
 */
async function LoadDefault(t, device, sex)
{
    const { controller, mgr } = Controller();
    const avatar = await controller.LoadDefault(sex);
    t.after(() => avatar.Destruct());
    const doll = avatar.GetFrontDoll();
    for (let i = 0; i < 12000 && !doll.IsGood(); i++)
    {
        device._PreparePendingResources();
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    assert.equal(doll.IsGood(), true, sex + "'s doll is good");
    return { avatar, mgr };
}

/**
 * Carbon's drive for frames `from` to `to`: the device tick, then the scene's update, at 30 frames a second. Each
 * avatar's bone world transforms are copied after each frame.
 * @param {TriDevice} device The device.
 * @param {Tr2InteriorScene} scene The scene.
 * @param {number} from The first frame.
 * @param {number} to The last frame.
 * @param {object[]} [avatars] The avatars whose bones are kept.
 * @returns {Float32Array[][]} Each avatar's bones, all their matrices in one array, one per frame.
 */
function Drive(device, scene, from, to, avatars = [])
{
    const bones = avatars.map(() => []);
    for (let frame = from; frame <= to; frame++)
    {
        device.OnTick(frame * FRAME, frame * FRAME);
        scene.Update(frame * FRAME, frame * FRAME);
        for (let i = 0; i < avatars.length; i++) bones[i].push(Bones(avatars[i].animationUpdater));
    }
    return bones;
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
 * The layer row whose weight a parameter of a name gives, its graph instance on the avatar and its parameter object.
 * @param {import("../../../npm/dist/character/index.js").CjsAvatar} avatar The avatar.
 * @param {CjsAvatarDataMgr} mgr Its catalogue.
 * @param {string} sex The sex.
 * @param {string} amount The parameter's name.
 * @returns {{ row: object, animation: Tr2GStateAnimation, parameter: object }}
 */
function Paired(avatar, mgr, sex, amount)
{
    const row = mgr.GetAnimationData(sex).layers.find(layer => layer.amount === amount);
    const animation = avatar.gStateAnimations.find(value => value.gStateResPath === row.graph);
    const parameter = animation.parameters.find(value => value.nodename === row.parameters && value.name === row.amount);
    return { row, animation, parameter };
}

test("the factory gives the avatar one graph instance per graph, its parameters at the graph's defaults, and the avatar ends them", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);

    for (const sex of SEXES)
    {
        const { avatar, mgr } = await LoadDefault(t, device, sex);
        const data = mgr.GetAnimationData(sex);

        assert.deepEqual(avatar.gStateAnimations.map(animation => animation.gStateResPath), data.graphs.map(graph => graph.path));
        for (let i = 0; i < data.graphs.length; i++)
        {
            const animation = avatar.gStateAnimations[i], nodes = data.graphs[i].parameterNodes;
            assert.ok(animation instanceof Tr2GStateAnimation);
            assert.equal(animation.IsInitialized(), true);
            assert.equal(animation.parameters.length, nodes.reduce((sum, node) => sum + node.parameters.length, 0));
        }

        // Each named layer that names a parameter starts at that parameter's value.
        for (const row of data.layers)
        {
            if (row.parameters === "") continue;
            const { parameter } = Paired(avatar, mgr, sex, row.amount);
            assert.equal(parameter.value, Math.fround(row.weight), sex + " " + row.layer);
            assert.equal(avatar.animationUpdater.GetLayerWeight(row.layer), row.weight, sex + " " + row.layer);
        }

        const animations = [ ...avatar.gStateAnimations ];
        assert.equal(avatar.Destruct(), true);
        assert.ok(animations.every(animation => animation.IsDestructed()), sex + ": the avatar ends its graph instances");
        assert.equal(avatar.gStateAnimations.length, 0);
    }
});

test("(a) at the graphs' defaults the parameters give today's weights: the bones are bit-identical with the graph instances off", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);

    for (const sex of SEXES)
    {
        const live = (await LoadDefault(t, device, sex)).avatar, off = (await LoadDefault(t, device, sex)).avatar;
        for (const animation of off.gStateAnimations) animation.animationEnabled = false;

        const scene = new Tr2InteriorScene();
        t.after(() => scene.Destruct());
        scene.AddDynamic(live);
        scene.AddDynamic(off);
        const [ a, b ] = Drive(device, scene, 1, 60, [ live, off ]);

        let moved = 0;
        for (let frame = 0; frame < a.length; frame++)
        {
            assert.deepEqual(a[frame], b[frame], sex + " frame " + (frame + 1));
            if (frame > 0 && MaxDifference(a[frame], a[frame - 1]) > 1e-5) moved++;
        }
        assert.ok(moved >= a.length - 2, sex + ": the bones moved in " + moved + " of " + (a.length - 1) + " updates");
    }
});

test("(b) EmotionsAmount 0: the face layer's weight is 0 after the next update, and its mask's bones are the pose with that weight set to 0 by hand", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);

    for (const sex of SEXES)
    {
        // Driven, by hand, and left at the default.
        const loaded = [];
        for (let i = 0; i < 3; i++) loaded.push(await LoadDefault(t, device, sex));
        const [ driven, byHand, built ] = loaded.map(value => value.avatar), mgr = loaded[0].mgr;
        const { row, parameter } = Paired(driven, mgr, sex, "EmotionsAmount");
        const face = row.layer;

        const scene = new Tr2InteriorScene();
        t.after(() => scene.Destruct());
        for (const { avatar } of loaded) scene.AddDynamic(avatar);
        Drive(device, scene, 1, 10);
        assert.equal(driven.animationUpdater.GetLayerWeight(face), 0.5);

        parameter.SetValue(0);
        Paired(byHand, mgr, sex, "EmotionsAmount").animation.animationEnabled = false;
        byHand.animationUpdater.SetLayerWeight(face, 0);
        assert.equal(driven.animationUpdater.GetLayerWeight(face), 0.5, "not before the update");

        let largest = 0, fromBuilt = 0;
        for (let frame = 11; frame <= 40; frame++)
        {
            Drive(device, scene, frame, frame);
            assert.equal(driven.animationUpdater.GetLayerWeight(face), 0, sex + " frame " + frame);
            const a = Bones(driven.animationUpdater, row.bones), b = Bones(byHand.animationUpdater, row.bones);
            largest = Math.max(largest, MaxDifference(a, b));
            fromBuilt = Math.max(fromBuilt, MaxDifference(a, Bones(built.animationUpdater, row.bones)));
        }
        t.diagnostic(sex + ": " + row.bones.length + " face-mask bones; largest difference from the weight set by hand " + largest + ", from the default weight " + fromBuilt);
        assert.equal(largest, 0, sex + ": the face-mask bones equal the pose with the face weight 0 by hand");
        assert.ok(fromBuilt > 1e-4, sex + ": and differ from the default weight's");
    }
});

test("(c) a curve set bound to BreathingAmount drives the breathing layer's weight, one update late", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);

    for (const sex of SEXES)
    {
        const { avatar, mgr } = await LoadDefault(t, device, sex);
        const { row, parameter } = Paired(avatar, mgr, sex, "BreathingAmount");
        const updater = avatar.animationUpdater;

        const scene = new Tr2InteriorScene();
        t.after(() => scene.Destruct());
        scene.AddDynamic(avatar);
        Drive(device, scene, 1, 10);

        // 0 to 1 over one second, bound to the parameter's value (Tr2GStateParameter.h:13-15).
        const curve = new Tr2CurveScalar();
        curve.AddKey(0, 0, Tr2CurveInterpolation.LINEAR);
        curve.AddKey(1, 1, Tr2CurveInterpolation.LINEAR);
        const binding = new TriValueBinding();
        binding.SetSource("currentValue", curve);
        binding.SetDestination("value", parameter);
        binding.Initialize();
        const curveSet = new TriCurveSet();
        curveSet.AddCurve(curve);
        curveSet.AddBinding(binding);
        curveSet.Play();
        avatar.curveSets.Append(curveSet);

        // The curve set's first update is frame 11, its time 0; frame 11 + 15 is 0.5 s.
        Drive(device, scene, 11, 11 + 14);
        assert.ok(Math.abs(parameter.value - 14 / 30) < 1e-6, sex + ": the curve wrote " + parameter.value + " at 14/30 s");
        Drive(device, scene, 11 + 15, 11 + 15);
        assert.ok(Math.abs(parameter.value - 0.5) < 1e-6, sex + ": the curve wrote " + parameter.value + " at 0.5 s");
        const late = updater.GetLayerWeight(row.layer);
        assert.ok(Math.abs(late - 14 / 30) < 1e-6, sex + ": the weight at 0.5 s is the previous update's value, " + late);
        Drive(device, scene, 11 + 16, 11 + 16);
        const weight = updater.GetLayerWeight(row.layer);
        t.diagnostic(sex + ": " + row.layer + " weight " + late + " at 0.5 s, " + weight + " one update later");
        assert.ok(Math.abs(weight - 0.5) < 1e-6, sex + ": the weight is 0.5 one update late, " + weight);
    }
});

test("(d) with a graph instance's animationEnabled false, a host's SetLayerWeight survives the update", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);

    for (const sex of SEXES)
    {
        const { avatar, mgr } = await LoadDefault(t, device, sex);
        const { row, animation } = Paired(avatar, mgr, sex, "EmotionsAmount");
        const updater = avatar.animationUpdater;

        const scene = new Tr2InteriorScene();
        t.after(() => scene.Destruct());
        scene.AddDynamic(avatar);
        Drive(device, scene, 1, 3);

        // Enabled, the parameter's value replaces the host's weight at the next update.
        updater.SetLayerWeight(row.layer, 0.25);
        Drive(device, scene, 4, 4);
        assert.equal(updater.GetLayerWeight(row.layer), 0.5, sex + ": enabled, the parameter gives the weight");

        animation.animationEnabled = false;
        updater.SetLayerWeight(row.layer, 0.25);
        Drive(device, scene, 5, 8);
        assert.equal(updater.GetLayerWeight(row.layer), 0.25, sex + ": off, the host's weight survives");
    }
});
