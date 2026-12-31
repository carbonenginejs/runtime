// The avatar, thin: `CjsAvatar` is a `Tr2IntSkinnedObject` the interior scene adds and
// updates, shows its one doll's model as `visualModel` posed the same frame, with `Tr2SkinnedObject::SetLOD`'s three
// lines (Tr2SkinnedObject.cpp:792-805), and puts an edit of that doll in at its visibility query once it is good and
// composed, rebinding and posing the model then. The scene's update reaches it: no test or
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
import { Tr2SkinnedModel } from "../../../npm/dist/character/trinity/trinityCore/Tr2SkinnedModel.js";
import { Tr2GrannyAnimation } from "../../../npm/dist/trinity/core/animation/Tr2GrannyAnimation.js";
import { TriDevice } from "../../../npm/dist/trinity/core/device/TriDevice.js";
import { Tr2RenderContext_GetMainThreadRenderContext, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import { StubResMan } from "../../support/stubResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

// The avatar's ending releases its doll to the desMan; the test runs the desMan's pass (claims, then pending deletes).
await blue.desMan.Initialize(blue);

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
    t.mock.method(avatar, "PostPhysicsUpdate", (time, clothScene) => calls.push([ "post", time, clothScene ]));
    scene.AddDynamic(avatar);
    assert.equal(scene.dynamics.FindKey(avatar) !== -1, true);

    for (let frame = 1; frame <= 3; frame++) scene.Update(frame * TICKS, frame * TICKS);
    // A second update at the same simulation time is ignored (Tr2InteriorScene.cpp:405-408).
    scene.Update(3 * TICKS, 3 * TICKS);

    // Each update hands the dynamic the scene's cloth scene (Interior/Tr2InteriorScene.cpp:383 at trinity dbc510a98~1).
    const cloth = scene.clothScene;
    assert.deepEqual(calls, [
        [ "pre", TICKS ], [ "post", TICKS, cloth ],
        [ "pre", 2 * TICKS ], [ "post", 2 * TICKS, cloth ],
        [ "pre", 3 * TICKS ], [ "post", 3 * TICKS, cloth ]
    ]);
});

test("PrePhysicsUpdate hands the frame to the doll, then runs Carbon's update", t =>
{
    Setup(t);
    const avatar = new CjsAvatar();
    const doll = new CjsAvatarDoll();
    avatar.SetFrontDoll(doll);
    assert.ok(avatar.GetFrontDoll() === doll);

    const calls = [];
    t.mock.method(doll, "KeepAlive", () => calls.push("KeepAlive"));
    t.mock.method(doll, "Update", time => calls.push([ "Update", time ]));
    t.mock.method(Object.getPrototypeOf(CjsAvatar.prototype), "PrePhysicsUpdate", time => calls.push([ "super", time ]));

    for (let frame = 1; frame <= 3; frame++) avatar.PrePhysicsUpdate(frame * TICKS);
    const frame = time => [ [ "Update", time ], [ "super", time ] ];
    assert.deepEqual(calls, [ ...frame(TICKS), ...frame(2 * TICKS), ...frame(3 * TICKS) ], "the doll is kept alive by drawing; it keeps an edit's slots alive itself");
});

test("PrePhysicsUpdate hands the avatar's editor mode to its doll before the doll's update; off by default", t =>
{
    Setup(t);
    const avatar = new CjsAvatar();
    const doll = new CjsAvatarDoll();
    avatar.SetFrontDoll(doll);

    const calls = [];
    t.mock.method(doll, "SetEditorMode", mode => calls.push([ "SetEditorMode", mode ]));
    t.mock.method(doll, "Update", () => calls.push("Update"));
    t.mock.method(Object.getPrototypeOf(CjsAvatar.prototype), "PrePhysicsUpdate", () => {});

    assert.equal(avatar.editorMode, false);
    avatar.PrePhysicsUpdate(TICKS);
    avatar.editorMode = true;
    avatar.PrePhysicsUpdate(2 * TICKS);
    assert.deepEqual(calls, [ [ "SetEditorMode", false ], "Update", [ "SetEditorMode", true ], "Update" ]);
});

test("SetLOD puts a pending edit in only once it is good and composed; Destruct ends the doll", t =>
{
    Setup(t);
    const avatar = new CjsAvatar();
    const doll = new CjsAvatarDoll();
    avatar.SetFrontDoll(doll);
    const frustum = {};
    let pending = false, good = false, composed = false, commits = 0;
    t.mock.method(doll, "IsUpdatePending", () => pending);
    t.mock.method(doll, "IsUpdateGood", () => good);
    t.mock.method(doll, "IsComposed", () => composed);
    t.mock.method(doll, "CommitUpdate", () =>
    {
        commits++;
        return false;
    });

    avatar.SetLOD(frustum);
    assert.equal(commits, 0, "no edit pending");
    pending = true;
    avatar.SetLOD(frustum);
    assert.equal(commits, 0, "the edit's slots are not good yet");
    good = true;
    avatar.SetLOD(frustum);
    assert.equal(commits, 0, "good, its outputs not composed yet");
    composed = true;
    avatar.SetLOD(null);
    assert.equal(commits, 0, "no frustum, no LOD choice");
    avatar.SetLOD(frustum);
    assert.equal(commits, 1, "put in");
    assert.ok(avatar.GetFrontDoll() === doll, "the same doll");

    assert.equal(avatar.Destruct(), true);
    assert.equal(avatar.GetFrontDoll(), null);
    assert.equal(doll.IsPendingDestruct(), true, "the avatar's ending releases the doll it owns");
    blue.desMan.ProcessClaims();
    blue.desMan.ProcessPendingDeletes();
    assert.equal(doll.IsDestructed(), true, "nothing else holds it: the desMan's pass ends it");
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

    // An edit put in that changed the model's meshes does the same: the bindings reset and rebuilt, posed now.
    t.mock.method(doll, "IsUpdatePending", () => true);
    t.mock.method(doll, "IsUpdateGood", () => true);
    t.mock.method(doll, "IsComposed", () => true);
    t.mock.method(doll, "CommitUpdate", () => true);
    avatar.skinningMatrixCount = 7;
    avatar.SetLOD({});
    assert.ok(avatar.visualModel === model, "the same model");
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
