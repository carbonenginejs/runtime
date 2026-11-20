// The avatar's plugin seam (animation control engine, step S5). The avatar factory gives the avatar a
// `CjsAvatarPoseModifier` (`poseModifier`), which the avatar hooks into its updater at the first producer
// (`AddPoseModifier`) and keeps hooked until it ends, as `EveChildTurret` keeps its modifier while it lives
// (EveChildTurret.cpp:32-37, 714-730); an avatar that never had one has no modifier and samples as before. The avatar steps the updateables registered
// with it (`RegisterUpdateable`, `UnRegisterUpdateable`, Carbon's controller doors, ITr2Controller.h:67-69) each
// update, after the dolls and before its graph parameters give the layers their weights, so a value one writes is a
// weight that update. The view the updater hands a modifier carries `cmf::Skeleton`'s `restTransforms`
// (mesh/include/cmf/v1.h:329-336). When the avatar ends it empties both lists and the pose modifier unhooks.
//
// A plugin is a plain class with a stable name that implements Carbon's two interfaces' methods. It is not on the
// graph, so it carries no declaration (class-ownership.md § Class-shape rules).
//
// Driven as Carbon drives it: the device tick advances the animation clock (`TriDevice::OnTick`) and the interior
// scene's update runs the avatar's update (`Tr2InteriorScene.cpp:452-472`, `Tr2SkinnedObject.cpp:60-128`), at 30
// frames a second from a fixed start, so every run samples the same times.
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads through tools-core's service
// and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, CjsAvatarPoseModifier, Tr2InteriorScene } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { ITr2PoseModifier } from "../../../npm/dist/trinity/core/index.js";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

/**
 * Whether a list holds exactly the given items, by identity. A failing deepEqual on live objects prints their whole
 * graphs, which can run the process out of memory, so lists of plugins and avatars are compared this way.
 * @param {Array<object>} list The list.
 * @param {Array<object>} expected The items, in order.
 * @returns {boolean}
 */
function SameItems(list, expected)
{
    if (list.length !== expected.length) return false;

    for (let i = 0; i < list.length; i++)
    {
        if (list[i] !== expected[i]) return false;
    }
    return true;
}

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
 * A plugin in the form a host's plugin takes: a plain class implementing Carbon's `ITr2PoseModifier` and
 * `ITr2Updateable`. `Update` advances its state and `ModifyPose` applies it, the turret's split
 * (`EveChildTurret.cpp:126-179`, `:733-757`). Each call is logged; what each does is handed in.
 */
class TestPlugin
{

    static className = "CjsTestAvatarPlugin";

    /**
     * @param {string} name The plugin's name in the log.
     * @param {object[]} log Every call, in order.
     * @param {{ modify?: (skeleton: object, pose: object, entry: object) => void, update?: (realTime: number, simTime: number) => void }} [steps] What each call does.
     */
    constructor(name, log, steps = {})
    {
        this.name = name;
        this.log = log;
        this.modify = steps.modify ?? null;
        this.update = steps.update ?? null;
    }

    /**
     * `ITr2PoseModifier::ModifyPose` (`ITr2PoseModifier.h:13`).
     * @param {object} skeleton The updater's skeleton view.
     * @param {object} pose The sampled pose, written in place.
     * @returns {void}
     */
    ModifyPose(skeleton, pose)
    {
        const entry = { name: this.name, call: "ModifyPose" };
        if (this.modify !== null) this.modify(skeleton, pose, entry);
        this.log.push(entry);
    }

    /**
     * `ITr2Updateable::Update` (`ITr2Updateable.h:10`).
     * @param {number} realTime The wall clock, in Blue ticks.
     * @param {number} simTime The scene's time, in Blue ticks.
     * @returns {void}
     */
    Update(realTime, simTime)
    {
        this.log.push({ name: this.name, call: "Update", realTime, simTime });
        if (this.update !== null) this.update(realTime, simTime);
    }

}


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
 * Loads a sex's default character and waits, ticking the device's preparation, until its doll is good.
 * @param {import("node:test").TestContext} t The test.
 * @param {TriDevice} device The device.
 * @param {string} sex The sex.
 * @returns {Promise<{ avatar: import("../../../npm/dist/character/index.js").CjsAvatar, mgr: CjsAvatarDataMgr }>}
 */
async function LoadDefault(t, device, sex)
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
    for (let i = 0; i < 12000 && !doll.IsGood(); i++)
    {
        device._PreparePendingResources();
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    assert.equal(doll.IsGood(), true, sex + "'s doll is good");
    return { avatar, mgr };
}

/**
 * An interior scene holding the avatars, ended after the test.
 * @param {import("node:test").TestContext} t The test.
 * @param {object[]} avatars The avatars.
 * @returns {Tr2InteriorScene}
 */
function Scene(t, avatars)
{
    const scene = new Tr2InteriorScene();
    t.after(() => scene.Destruct());
    for (const avatar of avatars) scene.AddDynamic(avatar);
    return scene;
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
 * An updater's bone world transforms, in bone order, as one array, followed by its skinning palette.
 * @param {import("../../../npm/dist/trinity/core/animation/Tr2GrannyAnimation.js").Tr2GrannyAnimation} updater The updater.
 * @returns {Float32Array}
 */
function Bones(updater)
{
    const transforms = updater.GetAnimationTransforms(), palette = updater.GetMeshBoneMatrixList();
    const out = new Float32Array(transforms.length * 16 + palette.length);
    for (let i = 0; i < transforms.length; i++) out.set(transforms[i], i * 16);
    out.set(palette, transforms.length * 16);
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
 * The layer row whose weight a parameter of a name gives, and its parameter object on the avatar.
 * @param {import("../../../npm/dist/character/index.js").CjsAvatar} avatar The avatar.
 * @param {CjsAvatarDataMgr} mgr Its catalogue.
 * @param {string} sex The sex.
 * @param {string} amount The parameter's name.
 * @returns {{ row: object, parameter: object }}
 */
function Paired(avatar, mgr, sex, amount)
{
    const row = mgr.GetAnimationData(sex).layers.find(layer => layer.amount === amount);
    const animation = avatar.gStateAnimations.find(value => value.gStateResPath === row.graph);
    const parameter = animation.parameters.find(value => value.nodename === row.parameters && value.name === row.amount);
    return { row, parameter };
}

test("the factory gives the avatar a pose modifier with no producers, not hooked", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);
    for (const sex of SEXES)
    {
        const { avatar } = await LoadDefault(t, device, sex);
        assert.ok(CjsGraph.cast(avatar.poseModifier, CjsAvatarPoseModifier) === avatar.poseModifier, sex);
        assert.ok(CjsGraph.cast(avatar.poseModifier, ITr2PoseModifier) === avatar.poseModifier, sex);
        assert.ok(SameItems(avatar.poseModifier.producers, []), sex);
        assert.equal(avatar.animationUpdater.GetPoseModifier(), null, sex + ": nothing registered, no modifier");
    }
});

test("two producers run in the order added, under the scene's update, and the second sees the first's write", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);

    for (const sex of SEXES)
    {
        const plugged = (await LoadDefault(t, device, sex)).avatar, plain = (await LoadDefault(t, device, sex)).avatar;
        const scene = Scene(t, [ plugged, plain ]);
        Drive(device, scene, 1, 3);

        // Each producer reads the last bone's x and writes its own step; the bone is the skeleton's, by index.
        const log = [];
        const step = (add) => (skeleton, pose, entry) =>
        {
            const position = pose.boneTransforms[skeleton.bones.length - 1].position;
            entry.seen = position[0];
            position[0] += add;
            entry.wrote = position[0];
        };
        const first = new TestPlugin("first", log, { modify: step(0.25) }), second = new TestPlugin("second", log, { modify: step(0.5) });
        plugged.AddPoseModifier(first);
        plugged.AddPoseModifier(second);
        plugged.AddPoseModifier(first);
        assert.ok(SameItems(plugged.poseModifier.producers, [ first, second ]), sex + ": added once each, in order");
        assert.ok(plugged.animationUpdater.GetPoseModifier() === plugged.poseModifier, sex + ": hooked");
        assert.equal(plain.animationUpdater.GetPoseModifier(), null);

        let landed = 0;
        for (let frame = 4; frame <= 13; frame++)
        {
            log.length = 0;
            const [ a, b ] = Drive(device, scene, frame, frame, [ plugged, plain ]);
            assert.deepEqual(log.map(entry => entry.name), [ "first", "second" ], sex + " frame " + frame);
            assert.equal(log[1].seen, log[0].wrote, sex + " frame " + frame + ": the second sees the first's write");
            landed = Math.max(landed, MaxDifference(a[0], b[0]));
        }
        assert.ok(landed > 0.5, sex + ": the writes reach the bones, largest difference " + landed);

        // Removed and added again, the first runs after the second.
        plugged.RemovePoseModifier(first);
        plugged.AddPoseModifier(first);
        log.length = 0;
        Drive(device, scene, 14, 14);
        assert.deepEqual(log.map(entry => entry.name), [ "second", "first" ], sex);
        assert.equal(log[1].seen, log[0].wrote, sex + ": the first sees the second's write");
        t.diagnostic(sex + ": the producers' writes moved the bones by up to " + landed);
    }
});

test("producers run in their pose order, the same order in the order added, whatever order they join and leave in", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);
    const { avatar } = await LoadDefault(t, device, "female");
    const scene = Scene(t, [ avatar ]);
    const log = [];
    const late = new TestPlugin("late", log);
    const early = new TestPlugin("early", log);
    const early2 = new TestPlugin("early2", log);
    const plain = new TestPlugin("plain", log);

    // Joined late first: the order is the pose order, then the order added.
    avatar.AddPoseModifier(late, 20);
    avatar.AddPoseModifier(early, 10);
    avatar.AddPoseModifier(early2, 10);
    avatar.AddPoseModifier(plain);
    assert.ok(SameItems(avatar.poseModifier.producers, [ plain, early, early2, late ]), "avatar.poseModifier.producers holds [ plain, early, early2, late ]");
    Drive(device, scene, 1, 1);
    assert.deepEqual(log.map(entry => entry.name), [ "plain", "early", "early2", "late" ], "run in that order");

    // Leaving and joining again takes the same place among the others; adding again changes nothing.
    avatar.RemovePoseModifier(early);
    avatar.AddPoseModifier(early, 10);
    avatar.AddPoseModifier(late, 0);
    assert.ok(SameItems(avatar.poseModifier.producers, [ plain, early2, early, late ]), "avatar.poseModifier.producers holds [ plain, early2, early, late ]");
    avatar.RemovePoseModifier(late);
    avatar.AddPoseModifier(late, 20);
    assert.ok(SameItems(avatar.poseModifier.producers, [ plain, early2, early, late ]), "avatar.poseModifier.producers holds [ plain, early2, early, late ]");
});

test("an updateable's Update runs once per scene update, before the weights are applied, and not after UnRegisterUpdateable", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);

    for (const sex of SEXES)
    {
        const { avatar, mgr } = await LoadDefault(t, device, sex);
        const { row, parameter } = Paired(avatar, mgr, sex, "EmotionsAmount");
        const updater = avatar.animationUpdater;
        const scene = Scene(t, [ avatar ]);
        Drive(device, scene, 1, 3);

        // The plugin writes the parameter's value, as plugins do (never the Carbon setters).
        const log = [], values = [];
        const plugin = new TestPlugin("plugin", log, { update: (realTime, simTime) =>
        {
            const value = (simTime / FRAME % 7) / 10;
            parameter.SetValue(value);
            values.push(parameter.value);
        } });
        avatar.RegisterUpdateable(plugin);
        avatar.RegisterUpdateable(plugin);
        assert.equal(updater.GetPoseModifier(), null, sex + ": an updateable alone hooks nothing");

        for (let frame = 4; frame <= 20; frame++)
        {
            const calls = log.length;
            Drive(device, scene, frame, frame);
            assert.equal(log.length, calls + 1, sex + " frame " + frame + ": once per update, registered once");
            const entry = log[log.length - 1];
            assert.equal(entry.simTime, frame * FRAME, sex + " frame " + frame + ": the scene's time");
            assert.ok(Number.isFinite(entry.realTime), sex + ": the wall clock");
            assert.equal(updater.GetLayerWeight(row.layer), values[values.length - 1], sex + " frame " + frame + ": the value set is the weight this update");
        }
        assert.ok(new Set(values).size > 2, sex + ": the weights changed");

        avatar.UnRegisterUpdateable(plugin);
        const calls = log.length, weight = updater.GetLayerWeight(row.layer);
        Drive(device, scene, 21, 30);
        assert.equal(log.length, calls, sex + ": not called after UnRegisterUpdateable");
        assert.equal(updater.GetLayerWeight(row.layer), weight, sex + ": the weight holds the last value");
        t.diagnostic(sex + ": " + row.layer + " weights " + values.slice(0, 7).join(", "));
    }
});

test("with nothing registered no modifier is hooked; a producer added then removed leaves the modifier hooked; the bones are bit-identical", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);

    for (const sex of SEXES)
    {
        const loaded = [];
        for (let i = 0; i < 3; i++) loaded.push(await LoadDefault(t, device, sex));
        const [ plain, cycled, idle ] = loaded.map(value => value.avatar);

        // Added and removed, and an updateable registered and unregistered, before any update.
        const log = [], producer = new TestPlugin("cycled", log);
        cycled.AddPoseModifier(producer);
        cycled.RegisterUpdateable(producer);
        assert.ok(cycled.animationUpdater.GetPoseModifier() === cycled.poseModifier, "cycled.animationUpdater.GetPoseModifier() is cycled.poseModifier");
        cycled.RemovePoseModifier(producer);
        cycled.UnRegisterUpdateable(producer);
        cycled.RemovePoseModifier(producer);
        assert.ok(cycled.animationUpdater.GetPoseModifier() === cycled.poseModifier, sex + ": still hooked once empty");

        // A producer that writes nothing, hooked throughout: the updater restores the sampled pose each update, so the
        // bone offsets do not compound (Tr2GrannyAnimation.cpp:1704-1709, GrannyBoneOffset.cpp:195-196).
        idle.AddPoseModifier(new TestPlugin("idle", log));

        const scene = Scene(t, [ plain, cycled, idle ]);
        const [ a, b, c ] = Drive(device, scene, 1, 60, [ plain, cycled, idle ]);
        assert.equal(log.filter(entry => entry.name === "cycled").length, 0, sex + ": the removed producer is not called");
        assert.equal(log.filter(entry => entry.name === "idle").length, 60, sex + ": the hooked producer runs each update");

        let moved = 0, idleDifference = 0;
        for (let frame = 0; frame < a.length; frame++)
        {
            assert.deepEqual(a[frame], b[frame], sex + " frame " + (frame + 1));
            if (frame > 0 && MaxDifference(a[frame], a[frame - 1]) > 1e-5) moved++;
            idleDifference = Math.max(idleDifference, MaxDifference(a[frame], c[frame]));
        }
        assert.ok(moved >= a.length - 2, sex + ": the bones moved in " + moved + " of " + (a.length - 1) + " updates");

        const offsets = plain.animationUpdater.boneOffset.HaveTransforms();
        if (!offsets) assert.equal(idleDifference, 0, sex + ": with no bone offsets a producer that writes nothing changes nothing");
        t.diagnostic(sex + ": bone offsets " + offsets + "; a hooked producer that writes nothing differs from none by " + idleDifference);
    }
});

test("the skeleton a modifier is handed holds each bone's rest transform, equal to the skeleton file's bind data", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);

    for (const sex of SEXES)
    {
        const { avatar } = await LoadDefault(t, device, sex);
        const updater = avatar.animationUpdater;
        let skeleton = null;
        avatar.AddPoseModifier(new TestPlugin("rest", [], { modify: (value) => { skeleton = value; } }));
        Drive(device, Scene(t, [ avatar ]), 1, 1);

        const { bones, parents, restTransforms } = skeleton;
        assert.equal(restTransforms.length, bones.length);
        assert.equal(parents.length, bones.length);

        // The gr2's own records (`GetFileInfo`), by name; a record leaves out a part its flags do not set, which is
        // then the identity's.
        const source = updater.GetFileInfo().models.find(model => model.skeleton.bones.length === bones.length).skeleton.bones;
        const byName = new Map(source.map(bone => [ bone.name, {
            position: bone.position ?? [ 0, 0, 0 ],
            orientation: bone.orientation ?? [ 0, 0, 0, 1 ],
            scaleShear: bone.scaleShear ?? [ 1, 0, 0, 0, 1, 0, 0, 0, 1 ]
        } ]));
        const named = [ 0, 1, Math.floor(bones.length / 3), Math.floor(bones.length / 2), bones.length - 1 ].map(i => bones[i]);
        for (const name of named)
        {
            const rest = restTransforms[bones.indexOf(name)], record = byName.get(name), s = record.scaleShear;
            assert.deepEqual(Array.from(rest.position), Array.from(record.position, Math.fround), sex + " " + name + " position");
            assert.deepEqual(Array.from(rest.rotation), Array.from(record.orientation, Math.fround), sex + " " + name + " rotation");
            assert.deepEqual(Array.from(rest.scale), [ s[0], s[4], s[8] ].map(Math.fround), sex + " " + name + " scale");
        }

        // Every bone: equal to its record, and no record carries shear the scale leaves out.
        let shear = 0, position = 0, rotation = 0;
        for (let i = 0; i < bones.length; i++)
        {
            const record = byName.get(bones[i]), s = record.scaleShear;
            shear = Math.max(shear, Math.abs(s[1]), Math.abs(s[2]), Math.abs(s[3]), Math.abs(s[5]), Math.abs(s[6]), Math.abs(s[7]));
            position = Math.max(position, MaxDifference(restTransforms[i].position, Float32Array.from(record.position)));
            rotation = Math.max(rotation, MaxDifference(restTransforms[i].rotation, Float32Array.from(record.orientation)));
        }
        assert.equal(rotation, 0, sex);
        assert.equal(position, 0, sex);
        t.diagnostic(sex + ": " + bones.length + " bones; checked " + named.join(", ") + "; largest off-diagonal scale/shear " + shear);
    }
});

test("ending the avatar empties both lists, leaves the updater with no modifier and ends no plugin", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);

    for (const sex of SEXES)
    {
        const { avatar } = await LoadDefault(t, device, sex);
        const log = [], plugin = new TestPlugin("plugin", log);
        avatar.AddPoseModifier(plugin);
        avatar.RegisterUpdateable(plugin);
        const scene = Scene(t, [ avatar ]);
        Drive(device, scene, 1, 2);
        assert.deepEqual(log.map(entry => entry.call), [ "Update", "ModifyPose", "Update", "ModifyPose" ], sex);

        const updater = avatar.animationUpdater, modifier = avatar.poseModifier;
        scene.RemoveDynamic(avatar);
        assert.equal(avatar.Destruct(), true);
        assert.equal(updater.GetPoseModifier(), null, sex + ": unhooked");
        assert.ok(SameItems(modifier.producers, []), sex + ": no producers");
        assert.ok(SameItems(avatar._updateables, []), sex + ": no updateables");
        assert.equal(avatar.poseModifier, null);
        assert.equal(modifier.Destruct(), false, sex + ": the pose modifier ended with the avatar");
        avatar.RemovePoseModifier(plugin);
        avatar.UnRegisterUpdateable(plugin);
    }
});
