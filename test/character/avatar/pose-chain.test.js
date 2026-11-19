// The avatar's pose modifier (character plan § Animation; extensions register, "Pose-modifier chaining"): one
// `ITr2PoseModifier` in `Tr2GrannyAnimation`'s one slot (Tr2GrannyAnimation.h:99-102, 230) that runs the producers it
// is handed, in the handed order, each on the previous one's output. It hooks and unhooks as `EveChildTurret` does
// (EveChildTurret.cpp:32-37, 714-730).
//
// Driven as Carbon drives it: the device tick advances the animation clock (TriDevice::OnTick) and the interior scene's
// update runs the skinned object's PrePhysicsUpdate, which runs the updater (Tr2InteriorScene.cpp:452-472,
// Tr2SkinnedObject.cpp:60-81). The test calls nothing on the updater, the skinned object or the modifier per frame.
// Headless on the stub AL, with a synthetic skeleton (no game files).
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarPoseModifier, Tr2InteriorScene, Tr2IntSkinnedObject, Tr2SkinnedModel } from "../../../npm/dist/character/index.js";
import { blue } from "../../../npm/dist/blue/index.js";
import { Tr2GrannyAnimation } from "../../../npm/dist/trinity/core/animation/Tr2GrannyAnimation.js";
import { TriDevice } from "../../../npm/dist/trinity/core/device/TriDevice.js";
import { Tr2RenderContext_GetMainThreadRenderContext, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { StubResMan } from "../../support/stubResMan.js";
import { prepareResourceFixture } from "../../support/resourceFixtures.js";

/** Blue ticks per second. */
const TICKS = 10000000;

const NO_SKELETON = 0xffffffff;
const IDENTITY_3 = [ 1, 0, 0, 0, 1, 0, 0, 0, 1 ];
const IDENTITY_Q = [ 0, 0, 0, 1 ];

/**
 * Installs the stub AL, a stub manager and a bare device for one test.
 * @param {import("node:test").TestContext} t The test.
 * @returns {TriDevice} The device whose tick the test drives.
 */
function Setup(t)
{
    const context = Tr2RenderContext_GetMainThreadRenderContext(), oldAL = context.GetRenderContextAL();
    const oldManager = blue.resMan, oldDevice = trinity.device;
    const al = new Tr2RenderContextALStub();
    al.CreateDevice();
    context.SetRenderContextAL(al);
    blue.resMan = new StubResMan();
    const device = new TriDevice();
    trinity.device = device;
    t.after(() =>
    {
        trinity.device = oldDevice;
        context.SetRenderContextAL(oldAL);
        blue.resMan = oldManager;
        al.Destroy();
    });
    return device;
}

/**
 * A skinned model on a synthetic two-joint skeleton, root then hand.
 * @returns {Tr2SkinnedModel}
 */
function Model()
{
    const model = new Tr2SkinnedModel();
    model.SetSkeletonName("body");
    model.SetGeometryResPath("res:/synthetic/pose-chain.gr2");
    model.Initialize();
    model.geometryRes.ReadCMFFile({
        skeletons: [ { name: "body", bones: [ "root", "hand" ], parents: Uint32Array.of(NO_SKELETON, 0) } ],
        meshes: []
    });
    prepareResourceFixture(model.geometryRes);
    model.RebuildCachedData(model.geometryRes);
    assert.ok(model.GetSkeleton(), "the model selects its skeleton");
    return model;
}

/**
 * An updater on the same two joints, playing a clip that moves the root along x at 5 units a second.
 * @returns {Tr2GrannyAnimation}
 */
function Animation()
{
    const animation = new Tr2GrannyAnimation();
    animation.model_ = "body";
    animation.SetGrannyResource({
        models: [ {
            name: "body",
            skeleton: {
                bones: [
                    { name: "root", parentIndex: -1, position: [ 0, 0, 0 ], orientation: IDENTITY_Q, scaleShear: IDENTITY_3 },
                    { name: "hand", parentIndex: 0, position: [ 0, 2, 0 ], orientation: IDENTITY_Q, scaleShear: IDENTITY_3 }
                ]
            },
            meshBindings: [ 0 ]
        } ],
        meshes: [ { boneBindings: [ { name: "root" }, { name: "hand" } ] } ],
        animations: [ {
            name: "Move",
            duration: 10,
            trackGroups: [ {
                name: "body",
                transformTracks: [ {
                    name: "root",
                    position: { knots: [ 0, 10 ], controls: [ 0, 0, 0, 50, 0, 0 ], dimension: 3, degree: 1 },
                    orientation: { knots: [ 0 ], controls: IDENTITY_Q, dimension: 4, degree: 0 },
                    scaleShear: { knots: [ 0 ], controls: IDENTITY_3, dimension: 9, degree: 0 }
                } ]
            } ]
        } ]
    });
    assert.equal(animation.PlayAnimation("Move", true, 0, 0, 1, false), true);
    return animation;
}

/**
 * A producer that records the root's x it is given, then writes its own step to it.
 * @param {string} name The producer's name in the log.
 * @param {(x: number) => number} step What it writes.
 * @param {Array<{ name: string, seen: number, wrote: number }>} log Every call, in order.
 * @returns {{ ModifyPose: (skeleton: object, pose: object) => void }}
 */
function Producer(name, step, log)
{
    return {
        ModifyPose(skeleton, pose)
        {
            assert.deepEqual(skeleton.bones, [ "root", "hand" ]);
            const position = pose.boneTransforms[0].position;
            const seen = position[0];
            position[0] = step(seen);
            log.push({ name, seen, wrote: position[0] });
        }
    };
}

/**
 * A skinned object in an interior scene with the updater and model given, and a frame function that ticks the device
 * and updates the scene, as Carbon's frame does.
 * @param {import("node:test").TestContext} t The test.
 * @param {TriDevice} device The device.
 * @param {Tr2GrannyAnimation} animation The updater.
 * @returns {{ object: Tr2IntSkinnedObject, Frame: (seconds: number) => void }}
 */
function Scene(t, device, animation)
{
    const object = new Tr2IntSkinnedObject();
    object.animationUpdater = animation;
    object.visualModel = Model();
    const scene = new Tr2InteriorScene();
    scene.AddDynamic(object);
    t.after(() => scene.Destruct());
    return {
        object,
        Frame(seconds)
        {
            const time = Math.round(seconds * TICKS);
            device.OnTick(time, time);
            scene.Update(time, time);
        }
    };
}

test("the producers run in the handed order under the scene's update, each on the previous one's output", t =>
{
    const device = Setup(t);
    const animation = Animation();
    const { Frame } = Scene(t, device, animation);

    const log = [];
    const double = Producer("double", x => x * 2, log);
    const addOne = Producer("addOne", x => x + 1, log);
    const modifier = new CjsAvatarPoseModifier();
    t.after(() => modifier.Destruct());
    modifier.producers = [ double, addOne ];
    modifier.InitializeAnimation(animation);
    assert.equal(animation.GetPoseModifier(), modifier);

    // The first frame starts the clock; then four frames a quarter second apart.
    Frame(1);
    const sampled = [];
    const out = [];
    for (let frame = 1; frame <= 4; frame++)
    {
        log.length = 0;
        Frame(1 + frame * 0.25);
        assert.deepEqual(log.map(entry => entry.name), [ "double", "addOne" ], "the handed order");
        assert.equal(log[1].seen, log[0].wrote, "the second sees the first's output");
        sampled.push(log[0].seen);
        out.push(animation.GetMeshBoneMatrixList()[3]);
    }

    // The clip moves the root 1.25 units a frame; the producers start from the sample each frame (no compounding).
    for (let i = 1; i < sampled.length; i++) assert.ok(Math.abs(sampled[i] - sampled[i - 1] - 1.25) < 1e-4, `${sampled}`);
    for (let i = 0; i < out.length; i++) assert.ok(Math.abs(out[i] - (sampled[i] * 2 + 1)) < 1e-4, `double, then add one: ${out}`);

    // A list handed in the other order runs in that order.
    modifier.producers = [ addOne, double ];
    log.length = 0;
    Frame(2.25);
    assert.deepEqual(log.map(entry => entry.name), [ "addOne", "double" ]);
    assert.ok(Math.abs(animation.GetMeshBoneMatrixList()[3] - (log[0].seen + 1) * 2) < 1e-4, "add one, then double");
});

test("destruct unhooks the modifier and leaves the updater's slot null; a swap unhooks only its own registration", t =>
{
    Setup(t);
    const first = new Tr2GrannyAnimation(), second = new Tr2GrannyAnimation();
    const modifier = new CjsAvatarPoseModifier();

    modifier.InitializeAnimation(first);
    assert.equal(first.GetPoseModifier(), modifier);

    // Hooking a new updater unhooks the old one (EveChildTurret.cpp:722-729).
    modifier.InitializeAnimation(second);
    assert.equal(first.GetPoseModifier(), null);
    assert.equal(second.GetPoseModifier(), modifier);

    assert.equal(modifier.Destruct(), true);
    assert.equal(second.GetPoseModifier(), null, "destruct leaves the slot null");
    assert.equal(modifier.Destruct(), false, "a second destruct does nothing");

    // A modifier replaced by another is not unhooked: the slot keeps the other (EveChildTurret.cpp:34).
    const other = new CjsAvatarPoseModifier(), turret = { ModifyPose() {} };
    other.InitializeAnimation(first);
    first.SetPoseModifier(turret);
    other.Destruct();
    assert.equal(first.GetPoseModifier(), turret);

    first.Destruct();
    second.Destruct();
});
