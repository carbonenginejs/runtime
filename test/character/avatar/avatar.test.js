// The avatar, thin (character plan, layer 5): `CjsAvatar` is a `Tr2IntSkinnedObject` the interior scene adds and
// updates, shows its front doll's model as `visualModel`, and swaps a doll in posed the same frame, with
// `Tr2SkinnedObject::SetLOD`'s three lines (Tr2SkinnedObject.cpp:792-805). The scene's update reaches it: no test or
// host calls `UpdateBones`.
//
// Headless on the stub AL. Game files are never committed (org rule): the posing tests read the first body carrier
// geometry the catalogue names, for its real skeleton, through tools-core's service, and skip when it is not running
// (CJS_TOOLS_SERVER, default http://127.0.0.1:5510). The animation updater is a `Tr2GrannyAnimation` on a one-bone
// rig named after that skeleton's first joint, playing a clip that moves it along x, on a device clock the test sets.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatar, CjsAvatarDataMgr, CjsAvatarDoll, Tr2InteriorScene } from "../../../npm/dist/character/index.js";
import { BlueResMan, MotherLode, blue } from "../../../npm/dist/blue/index.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { Tr2SkinnedModel } from "../../../npm/dist/character/trinity/trinityCore/Tr2SkinnedModel.js";
import { Tr2GrannyAnimation } from "../../../npm/dist/trinity/core/animation/Tr2GrannyAnimation.js";
import { TriDevice } from "../../../npm/dist/trinity/core/device/TriDevice.js";
import { Tr2RenderContext_GetMainThreadRenderContext, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import { StubResMan } from "../../support/stubResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();

/** Blue ticks per second. */
const TICKS = 10000000;

/** One 3x4 palette entry of the identity: the rest pose. */
const IDENTITY_3X4 = [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0 ];

/**
 * Installs the stub AL, a manager (the stub, or the one given), and a bare device whose animation clock the test
 * sets, for one test.
 * @param {import("node:test").TestContext} t The test.
 * @param {BlueResMan|null} [manager] The manager to install; the stub when null.
 * @returns {{ Scene: () => Tr2InteriorScene, SetTime: (seconds: number) => void }}
 */
function Setup(t, manager = null)
{
    const context = Tr2RenderContext_GetMainThreadRenderContext(), oldAL = context.GetRenderContextAL();
    const oldManager = blue.resMan, oldDevice = trinity.device;
    const al = new Tr2RenderContextALStub();
    al.CreateDevice();
    context.SetRenderContextAL(al);
    blue.resMan = manager ?? new StubResMan();
    const device = new TriDevice();
    trinity.device = device;
    const scenes = [];
    t.after(() =>
    {
        for (const scene of scenes) scene.Destruct();
        trinity.device = oldDevice;
        context.SetRenderContextAL(oldAL);
        blue.resMan = oldManager;
        al.Destroy();
    });
    return {
        Scene()
        {
            const scene = new Tr2InteriorScene();
            scenes.push(scene);
            return scene;
        },
        SetTime(seconds)
        {
            device.animationTime = seconds;
        }
    };
}

/**
 * A manager reading the client's files, installed as `blue.resMan` for one test.
 * @param {import("node:test").TestContext} t The test.
 * @returns {Promise<BlueResMan>}
 */
async function Manager(t)
{
    const manager = new BlueResMan({ motherLode: new MotherLode(), autoPurgePolicy: false, source: { Read: path => resources.Read(path) } });
    await configureResourceManager(manager);
    t.after(() => manager.Clear());
    return manager;
}

/**
 * The first body carrier's geometry for the female sex, as the catalogue names it.
 * @returns {string}
 */
function CarrierPath()
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const generic = mgr.GetGenericData();
    const sex = generic.sexes.find(value => value.name === "female");
    const carrier = sex.root + generic.bodyCarriers[0].path + "/";
    const geometry = resources.Paths(".gr2").filter(path => path.startsWith(carrier))[0];
    assert.ok(geometry, "the carrier ships a geometry");
    return geometry;
}

/**
 * A skinned model on the carrier's geometry, its first skeleton selected, once the geometry is good.
 * @param {BlueResMan} manager The installed manager.
 * @param {string} path The geometry's res path.
 * @returns {Promise<Tr2SkinnedModel>}
 */
async function Model(manager, path)
{
    const geometry = manager.GetResource(path);
    await manager.Ready(geometry);
    assert.ok(geometry.GetSkeletonCount() > 0, "the carrier ships a skeleton");

    const model = new Tr2SkinnedModel();
    model.skeletonName = geometry.GetSkeletonData(0).name;
    model.geometryResPath = path;
    model.Initialize();
    assert.ok(model.GetSkeleton(), "the model selects its skeleton");
    return model;
}

/**
 * The name of a skeleton's first joint.
 * @param {*} skeleton The geometry's skeleton.
 * @returns {string}
 */
function FirstJointName(skeleton)
{
    return skeleton.joints[0].name;
}

/**
 * A Granny animation on a one-bone rig named `bone`, playing a 2-second clip that moves it from x 0 to x 10.
 * @param {string} bone The bone's name.
 * @returns {Tr2GrannyAnimation}
 */
function Animation(bone)
{
    const animation = new Tr2GrannyAnimation();
    animation.model_ = "Rig";
    animation.SetGrannyResource({
        models: [ { name: "Rig", skeleton: { bones: [ { name: bone, parentIndex: -1, position: [ 0, 0, 0 ], orientation: [ 0, 0, 0, 1 ], scaleShear: [ 1, 0, 0, 0, 1, 0, 0, 0, 1 ] } ] }, meshBindings: [ 0 ] } ],
        meshes: [ { boneBindings: [ { name: bone } ] } ],
        animations: [ { name: "Move", duration: 2, trackGroups: [ { name: "Rig", transformTracks: [ { name: bone, position: { knots: [ 0, 2 ], controls: [ 0, 0, 0, 10, 0, 0 ], dimension: 3, degree: 1 } } ] } ] } ]
    });
    return animation;
}

/**
 * Whether the first palette entry is the rest pose.
 * @param {CjsAvatar} avatar The avatar.
 * @returns {boolean}
 */
function IsRestPose(avatar)
{
    const palette = Array.from(avatar.GetSkinningMatrices().subarray(0, 12));
    return palette.every((value, index) => Math.abs(value - IDENTITY_3X4[index]) < 1e-5);
}

test("the scene's update reaches an added avatar: every PrePhysicsUpdate, then every PostPhysicsUpdate, once per scene update", t =>
{
    const { Scene } = Setup(t);
    const scene = Scene();
    const avatar = new CjsAvatar();
    const calls = [];
    t.mock.method(avatar, "PrePhysicsUpdate", time => calls.push([ "pre", time ]));
    t.mock.method(avatar, "PostPhysicsUpdate", (time, apexScene) => calls.push([ "post", time, apexScene ]));
    scene.AddDynamic(avatar);
    assert.equal(scene.dynamics.FindKey(avatar) !== -1, true);

    for (let frame = 1; frame <= 3; frame++) scene.Update(frame * TICKS, frame * TICKS);
    // A second update at the same simulation time is ignored (Tr2InteriorScene.cpp:409-413).
    scene.Update(3 * TICKS, 3 * TICKS);

    assert.deepEqual(calls, [
        [ "pre", TICKS ], [ "post", TICKS, null ],
        [ "pre", 2 * TICKS ], [ "post", 2 * TICKS, null ],
        [ "pre", 3 * TICKS ], [ "post", 3 * TICKS, null ]
    ]);
});

test("PrePhysicsUpdate keeps the back doll alive once per call, hands the frame to both dolls, then runs Carbon's update", t =>
{
    Setup(t);
    const avatar = new CjsAvatar();
    const front = new CjsAvatarDoll(), back = new CjsAvatarDoll();
    avatar.SetFrontDoll(front);
    avatar.SetBackDoll(back);
    assert.equal(avatar.GetFrontDoll(), front);
    assert.equal(avatar.GetBackDoll(), back);

    const calls = [];
    t.mock.method(back, "KeepAlive", () => calls.push("back.KeepAlive"));
    t.mock.method(front, "KeepAlive", () => calls.push("front.KeepAlive"));
    t.mock.method(front, "Update", time => calls.push([ "front.Update", time ]));
    t.mock.method(back, "Update", time => calls.push([ "back.Update", time ]));
    t.mock.method(Object.getPrototypeOf(CjsAvatar.prototype), "PrePhysicsUpdate", time => calls.push([ "super", time ]));

    for (let frame = 1; frame <= 3; frame++) avatar.PrePhysicsUpdate(frame * TICKS);
    const frame = time => [ "back.KeepAlive", [ "front.Update", time ], [ "back.Update", time ], [ "super", time ] ];
    assert.deepEqual(calls, [ ...frame(TICKS), ...frame(2 * TICKS), ...frame(3 * TICKS) ], "the front doll is kept alive by drawing, not here");

    // With no back doll, nothing is kept alive and only the front's frame runs.
    assert.equal(avatar.RemoveBackDoll(), back);
    assert.equal(avatar.GetBackDoll(), null);
    calls.length = 0;
    avatar.PrePhysicsUpdate(4 * TICKS);
    assert.deepEqual(calls, [ [ "front.Update", 4 * TICKS ], [ "super", 4 * TICKS ] ]);
});

test("SwapDolls swaps only a good and composed back doll; Destruct ends both dolls", t =>
{
    Setup(t);
    const avatar = new CjsAvatar();
    assert.equal(avatar.SwapDolls(), false, "no back doll");

    const front = new CjsAvatarDoll(), back = new CjsAvatarDoll();
    avatar.SetFrontDoll(front);
    avatar.SetBackDoll(back);
    let good = false, composed = false;
    t.mock.method(back, "IsGood", () => good);
    t.mock.method(back, "IsComposed", () => composed);
    assert.equal(avatar.SwapDolls(), false, "the back doll is not good yet");
    assert.equal(avatar.GetFrontDoll(), front);

    good = true;
    assert.equal(avatar.SwapDolls(), false, "the back doll is good, its outputs not composed yet");
    assert.equal(avatar.GetFrontDoll(), front);

    composed = true;
    assert.equal(avatar.SwapDolls(), true);
    assert.equal(avatar.GetFrontDoll(), back);
    assert.equal(avatar.GetBackDoll(), front, "the old front becomes the back");

    assert.equal(avatar.Destruct(), true);
    assert.equal(CjsGraph.isDestructed(front), true);
    assert.equal(CjsGraph.isDestructed(back), true);
    assert.equal(avatar.GetFrontDoll(), null);
    assert.equal(avatar.GetBackDoll(), null);
    assert.equal(avatar.Destruct(), false, "second Destruct");
});

test("SetFrontDoll with a posed updater poses the doll's model the same frame, before any scene update", { skip: resources.skip ?? false, timeout: 300000 }, async t =>
{
    const manager = await Manager(t);
    const { SetTime } = Setup(t, manager);
    const model = await Model(manager, CarrierPath());

    // The updater is posed: the clip has played half a second, x 2.5.
    const animation = Animation(FirstJointName(model.GetSkeleton()));
    SetTime(10);
    animation.PrePhysicsAnimation(0, null);
    assert.equal(animation.PlayAnimation("Move", true, 0, 0, 1, false), true);
    SetTime(10.5);
    animation.PrePhysicsAnimation(0, null);

    const avatar = new CjsAvatar();
    avatar.animationUpdater = animation;
    const doll = new CjsAvatarDoll();
    doll.model = model;
    avatar.SetFrontDoll(doll);

    assert.equal(avatar.visualModel, model);
    assert.equal(avatar.skinningMatrixCount, 1, "bound to the updater's one-bone rig");
    assert.equal(IsRestPose(avatar), false, "posed now, not on the next update");

    // A swap does the same for the back doll's model.
    const next = await Model(manager, CarrierPath());
    const back = new CjsAvatarDoll();
    back.model = next;
    avatar.SetBackDoll(back);
    t.mock.method(back, "IsGood", () => true);
    t.mock.method(back, "IsComposed", () => true);
    avatar.skinningMatrixCount = 7;
    assert.equal(avatar.SwapDolls(), true);
    assert.equal(avatar.visualModel, next);
    assert.equal(avatar.skinningMatrixCount, 1, "the rig bindings were reset and rebuilt");
    assert.equal(IsRestPose(avatar), false);
});

test("with an updater set, the avatar's bones move over scene updates; the scene drives them, no host calls UpdateBones", { skip: resources.skip ?? false, timeout: 300000 }, async t =>
{
    const manager = await Manager(t);
    const { Scene, SetTime } = Setup(t, manager);
    const model = await Model(manager, CarrierPath());

    const avatar = new CjsAvatar();
    const animation = Animation(FirstJointName(model.GetSkeleton()));
    avatar.animationUpdater = animation;
    const doll = new CjsAvatarDoll();
    doll.model = model;
    avatar.SetFrontDoll(doll);
    SetTime(20);
    animation.PrePhysicsAnimation(0, null);
    assert.equal(animation.PlayAnimation("Move", true, 0, 0, 1, false), true);

    const scene = Scene();
    scene.AddDynamic(avatar);
    const bones = t.mock.method(avatar, "UpdateBones");

    // The first palette entry's x translation, one scene update a quarter second apart.
    const xs = [];
    for (let frame = 1; frame <= 4; frame++)
    {
        SetTime(20 + frame * 0.25);
        scene.Update(frame * TICKS, frame * TICKS);
        xs.push(avatar.GetSkinningMatrices()[3]);
    }

    assert.equal(bones.mock.callCount(), 4, "once per scene update");
    for (let i = 1; i < xs.length; i++) assert.ok(Math.abs(xs[i] - xs[i - 1] - 1.25) < 1e-4, `moved a quarter of 5 units/s: ${xs}`);
});
