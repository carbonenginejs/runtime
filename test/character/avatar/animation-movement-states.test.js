// The avatar's movement on Carbon's controllers (CjsAvatarBuildMovement): the client's movement states file read
// through resMan, built into a Tr2Controller whose state machine plays each state's loop and each transition's clip
// (Tr2ActionPlayMeshAnimation), holds a transition until its clip ends (Tr2SyncToAnimation), chooses the transition
// by the turn asked for with the file's conditions, fades over the file's blend times and carries the root motion
// (our two actions), plays the catalogue's emote once and hands back, fades every hand-over onto a base-layer pose
// (a clip's end into a loop, a base-layer clip pick), and plays the named sequences on Tr2TimelineControllers, both sexes.
//
// The expectations are the data's, not the code's: the file's speed times the time walked, the file's turns, the
// clip's own length (the layer's remaining time when it starts), and a motion bone that never steps further in one
// frame than one frame of walking at 30 fps.
//
// Headless on Carbon's stub AL, driven as Carbon drives it (animation.test.js), with BeOS's frame time following the
// frames. Game files are never committed (org rule): the test reads through tools-core's service and skips when it is
// not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarActionCarry, CjsAvatarActionCrossFade, CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, Tr2InteriorScene } from "../../../npm/dist/character/index.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import { quat } from "../../../npm/dist/global/math/quat.js";
import { blue, BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { Tr2Controller, Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, Tr2TimelineController, TriDevice, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { TriGrannyRes } from "../../../npm/dist/trinity/resources/geometry/granny/index.js";
import { BeClasses } from "../../../npm/dist/blue/exposure/registry.js";
import * as CcpLog from "../../../npm/dist/global/logging/ccpLog.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

/** Blue ticks per frame, at 30 frames a second. */
const FRAME = 10000000 / 30;

/** The file's base speed (movementstates.yaml, MOVING), metres a second. */
const BASE_SPEED = 1.6;

/** The farthest the motion bone may step in one frame: one frame of walking at 30 fps, and a little. */
const STEP = BASE_SPEED / 30 + 0.01;

let index = null;

/**
 * Every bone's world place this frame: the avatar's transform times the bone's model transform
 * (`GetAnimationTransforms`), x, y, z a bone.
 * @param {object} avatar The avatar.
 * @returns {Float64Array}
 */
function PoseWorld(avatar)
{
    const bones = avatar.animationUpdater.GetAnimationTransforms(), out = new Float64Array(bones.length * 3), world = new Float32Array(16);
    for (let i = 0; i < bones.length; i++)
    {
        mat4.multiply(world, avatar.transform, bones[i]);
        out.set(world.subarray(12, 15), i * 3);
    }
    return out;
}

/**
 * The farthest any bone moved between two poses (`PoseWorld`), in metres.
 * @param {Float64Array} a A pose.
 * @param {Float64Array} b Another.
 * @returns {number}
 */
function PoseStep(a, b)
{
    let largest = 0;
    for (let i = 0; i < a.length; i += 3) largest = Math.max(largest, Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2]));
    return largest;
}

/**
 * The most any bone may move in a frame of a fade over `frames` frames from the frame `start`: twice the fade's own
 * share of the change from the pose before it to the pose after it, plus twice the most the clip moves a bone in the
 * frames after the fade. A fade that runs much faster than its data's time moves further in its frames.
 * @param {Float64Array[]} poses Each frame's pose (`PoseWorld`).
 * @param {number[]} steps Each frame's pose step (`PoseStep`).
 * @param {number} start The fade's first frame.
 * @param {number} frames The fade's frames, its data's time at 30 frames a second.
 * @returns {{ bound: number, largest: number }} The bound, and the most any bone moved in a frame of the fade.
 */
function FadeSpeed(poses, steps, start, frames)
{
    const change = PoseStep(poses[start - 1], poses[start + frames]), clip = Math.max(...steps.slice(start + frames + 1, start + frames + 11));
    return { bound: 2 * change / frames + 2 * clip, largest: Math.max(...steps.slice(start, start + frames)) };
}

/**
 * Whether a hand-over popped: the farthest any bone moved into the frame it happened in, against the most any bone
 * moved in each of the frames that follow, which the fade and the clip move it by. A pose that jumps at the switch
 * moves further in that one frame than in the frames after it.
 * @param {number[]} steps The pose steps (`PoseStep`) from the switch frame on.
 * @param {number} [after=5] The frames after the switch compared.
 * @returns {{ step: number, next: number }}
 */
function HandOverStep(steps, after = 5)
{
    return { step: steps[0], next: Math.max(...steps.slice(1, after + 1)) };
}

/**
 * Installs Blue's services reading the character content and the animation files from tools-core, for one test
 * (build.test.js's).
 * @param {import("node:test").TestContext} t The test.
 * @returns {Promise<BlueResMan>}
 */
async function Content(t)
{
    index ??= (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/") || line.startsWith("res:/animation/"));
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
 * Carbon's stub backend and a device holding one `Tr2RenderJobs`, as `trinity.device`, for one test, and BeOS's frame
 * time following the frames driven (`clock.now`).
 * @param {import("node:test").TestContext} t The test.
 * @returns {{ device: TriDevice, clock: { now: number } }}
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
    const clock = { now: 0 };
    t.mock.method(blue.os, "GetCurrentFrameTime", () => clock.now);
    t.after(() =>
    {
        trinity.device = previousDevice;
        context.SetRenderContextAL(previousAL);
        TriDevice.resources._resourcesRegistered = oldResources;
        TriDevice.resources._registeredGenerations = oldGenerations;
    });
    return { device, clock };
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
    return { controller, mgr, factory };
}

/**
 * Collects the error log lines raised while a test runs.
 * @param {import("node:test").TestContext} t The test.
 * @returns {string[]}
 */
function CaptureErrors(t)
{
    const lines = [];
    const sink = (channel, type, userData, message) => { lines.push(String(message)); };
    CcpLog.RegisterLogEcho(sink, CcpLog.LogType.LOGTYPE_ERR);
    t.after(() => CcpLog.UnregisterLogEcho(sink));
    return lines;
}

/**
 * Loads a sex's default character, waits until its doll is good, and puts it in a scene.
 * @param {import("node:test").TestContext} t The test.
 * @param {TriDevice} device The device.
 * @param {CjsAvatarController} controller The controller.
 * @param {string} sex The sex.
 * @returns {Promise<{ avatar: object, scene: Tr2InteriorScene }>}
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
    const scene = new Tr2InteriorScene();
    t.after(() => scene.Destruct());
    scene.AddDynamic(avatar);
    return { avatar, scene };
}

/**
 * A frame driver: the device tick, then the scene's update, at 30 frames a second, BeOS's frame time with them.
 * `Run(done)` drives until `done()` holds and answers the largest step of the motion bone's ground place into a frame
 * where the movement's state changed (a request taken, a hand-over), from the place drawn before the first; the largest
 * step of any frame, which the clips' own motion sets, is kept as `largest`, each frame's pose step (`PoseStep`) as
 * `poseSteps`, each pose as `poses` (one more: the pose before the first frame), and each state change, its frame's place
 * in `poseSteps` and the state entered, as `switches`.
 * @param {TriDevice} device The device.
 * @param {{ now: number }} clock BeOS's frame time.
 * @param {Tr2InteriorScene} scene The scene.
 * @param {object} avatar The avatar.
 * @returns {{ frame: number, Step: () => void, Run: (done: () => boolean, limit?: number) => number }}
 */
function Driver(device, clock, scene, avatar)
{
    const driver = {
        frame: 0,
        Step()
        {
            driver.frame++;
            clock.now = driver.frame * FRAME;
            device.OnTick(clock.now, clock.now);
            scene.Update(clock.now, clock.now);
        },
        Run(done, limit = 900)
        {
            const machine = Movement(avatar).machine;
            let previous = HipsWorld(avatar), pose = PoseWorld(avatar), state = machine.currentState, jump = 0;
            driver.largest = 0;
            driver.poseSteps = [];
            driver.poses = [ pose ];
            driver.switches = [];
            for (let i = 0; i < limit && !done(); i++)
            {
                driver.Step();
                const now = HipsWorld(avatar), step = Math.hypot(now[0] - previous[0], now[2] - previous[2]), posed = PoseWorld(avatar);
                if (machine.currentState !== state)
                {
                    jump = Math.max(jump, step);
                    driver.switches.push({ index: driver.poseSteps.length, name: machine.currentState.name });
                }
                driver.poseSteps.push(PoseStep(pose, posed));
                driver.poses.push(posed);
                driver.largest = Math.max(driver.largest, step);
                previous = now;
                pose = posed;
                state = machine.currentState;
            }
            assert.equal(done(), true, "the condition held within " + limit + " frames");
            return jump;
        }
    };
    return driver;
}

/**
 * The motion bone's world place: the avatar's transform times the bone's model transform (`GetBoneWorldTransform`).
 * @param {object} avatar The avatar.
 * @returns {number[]} x, y, z.
 */
function HipsWorld(avatar)
{
    const local = new Float32Array(16);
    avatar.animationUpdater.GetBoneWorldTransform("Hips", local);
    const world = new Float32Array(16);
    mat4.multiply(world, avatar.transform, local);
    return [ world[12], world[13], world[14] ];
}

/**
 * The avatar's place: x, z and the heading in degrees.
 * @param {object} avatar The avatar.
 * @returns {number[]}
 */
function Place(avatar)
{
    return Array.from(CjsAvatarActionCarry.readPlace(avatar, new Float64Array(3)));
}

/**
 * The angle between two headings, in degrees, 0 to 180.
 * @param {number} a A heading.
 * @param {number} b Another.
 * @returns {number}
 */
function AngleBetween(a, b)
{
    const difference = (((a - b) % 360) + 360) % 360;
    return Math.min(difference, 360 - difference);
}

/**
 * The angle between two rotations, in radians, 0 to pi.
 * @param {ArrayLike<number>} a A rotation.
 * @param {ArrayLike<number>} b Another.
 * @returns {number}
 */
function QuatAngle(a, b)
{
    return 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])));
}

/**
 * The avatar's movement controller and its state machine.
 * @param {object} avatar The avatar.
 * @returns {{ movement: Tr2Controller, machine: object }}
 */
function Movement(avatar)
{
    const movement = avatar.controllers.map(value => BeClasses.DynamicCast(value, Tr2Controller)).find(value => value !== null);
    return { movement, machine: movement.stateMachines[0] };
}

test("the movement is the file's, read through resMan, built into Carbon's controllers: a variable per request, a state per state and per transition, conditions from the file's turns",
    { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device } = Device(t);
    for (const sex of [ "female", "male" ])
    {
        const { controller, mgr } = Controller();
        const { avatar } = await LoadDefault(t, device, controller, sex);
        const data = mgr.GetMovementData(sex);
        assert.equal(data.baseSpeed, BASE_SPEED);
        assert.deepEqual(data.states.map(state => [ state.name, state.speed, state.returnState ]), [ [ "IDLE", 0, null ], [ "FORWARD", 1, null ], [ "EMOTE", 0, "IDLE" ] ], "the states with a loop clip, in the file's order, then the emote");
        const forward = data.states[1].transitions;
        assert.deepEqual(forward.filter(row => row.fromState === "IDLE").map(row => [ row.targetRotation, row.executeRotation ]),
            [ [ 45, 45 ], [ 315, -45 ], [ 90, 90 ], [ 270, -90 ], [ 135, 135 ], [ 225, -135 ], [ 191.25, -180 ], [ 168.75, 180 ] ]);
        assert.deepEqual(forward.filter(row => row.fromState === null).map(row => row.blendTime), [ 0.3 ], "one from any state");
        assert.deepEqual(data.states[0].transitions.map(row => [ row.fromState, row.blendTime ]), [ [ null, 0.5 ] ]);

        const { movement, machine } = Movement(avatar);
        assert.deepEqual(movement.variables.map(variable => variable.name), [ "MovementState", "MovementTurn", "MovementRequest", "MovementRotation", "MovementHandOver", "MovementBlend", "MovementClip", "MovementSequence" ]);
        assert.equal(machine.GetStateByName("IDLE").actions[0].callbackName, data.sequenceCallback, "a loop calls back first for a waiting sequence");
        assert.equal(machine.GetStateByName("IDLE").actions.at(-1).callbackName, data.clipCallback, "and last, after its play, for a waiting clip");
        assert.equal(movement.GetCallbackCount(), 2, "and the avatar controller listens to both");
        assert.equal(movement.variables[0].enumValues, "0=IDLE,1=FORWARD,2=EMOTE");
        assert.equal(machine.GetStateByName("EMOTE"), null, "an emote has no loop");
        assert.deepEqual(movement.eventHandlers.map(handler => [ handler.name, handler.actions.length, Number(handler.actions[0].blendTime) ]), [ [ data.clipEvent, 1, data.clipBlendTime ] ], "the clip pick's fade");
        assert.equal(machine.GetStateByName("IDLE").actions[1].blendTime, "MovementBlend", "a loop fades over the seconds its transition set");
        assert.equal(movement.isPlaying, true);
        assert.equal(machine.currentState, machine.startState, "it starts in its start state");
        assert.equal(machine.startState, machine.GetStateByName(data.startState), "the start state is the loop of the state the data names");

        // The idle loop's transitions: to FORWARD, the eight turned ones from IDLE, then the one from any state; then the emote.
        const idle = machine.GetStateByName("IDLE");
        assert.equal(idle.transitions.length, 10);
        assert.equal(idle.transitions[9].condition, "MovementRequest == 1 && MovementState == 2");
        const emote = machine.GetStateByName(idle.transitions[9].name), emoteRow = data.states[2].transitions[0];
        assert.notEqual(emote.finalizer, null, "the emote holds until its clip ends");
        assert.equal(emote.transitions[0].name, "IDLE", "and hands back to the idle");
        assert.equal(Number(emote.actions[0].blendTime), emoteRow.blendTime, "fading in over its blend time");
        assert.ok(emote.actions.some(action => action.path === "MovementState" && Number(action.value) === 0), "and setting the state asked for back to the idle");

        // The emote is the graph's: its node's clip, and its transitions' Durations in and back.
        const emoteClip = data.clips.find(row => row.state === "EMOTE");
        assert.equal(emoteClip.clip.path, sex === "female" ? "res:/animation_gstate/female/granny/fem_emote_turns.gr2" : "res:/animation_gstate/male/granny/male_emote_happyjump.gr2", "the Emote node's clip");
        assert.deepEqual([ emoteRow.blendTime, emoteRow.handOverBlendTime ], sex === "female" ? [ 1, 1 ] : [ Math.fround(0.1), 1 ], "the graph's Durations");
        assert.ok(emote.actions.some(action => action.path === "MovementBlend" && Number(action.value) === emoteRow.handOverBlendTime), "and setting the idle's fade to its return blend");
        assert.equal(idle.transitions[7].condition, "MovementRequest == 1 && MovementState == 1 && abs(mod(MovementTurn - 168.75 + 540, 360) - 180) <= 11.25");
        assert.equal(idle.transitions[8].condition, "MovementRequest == 1 && MovementState == 1");
        const turning = machine.GetStateByName(idle.transitions[7].name);
        assert.equal(turning.finalizer !== null, sex === "female", "a transition with a clip holds until it ends");
        assert.equal(turning.transitions[0].name, "FORWARD");
        assert.deepEqual(avatar.controllers.slice(1).map(value => BeClasses.DynamicCast(value, Tr2TimelineController).name), [ "exit", "enter" ]);
        assert.deepEqual(controller.GetMovementListData(), { state: "IDLE", waiting: null, states: [ "IDLE", "FORWARD", "EMOTE" ], sequences: [ "exit", "enter" ], saveSequence: "exit", loadSequence: "enter" });
    }
});

test("the turn asked for chooses the file's transition: its executeRotation turns the character, nearest the turn, and no turn takes the transition from any state",
    { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, clock } = Device(t);
    const { controller } = Controller();
    const { avatar, scene } = await LoadDefault(t, device, controller, "male");
    const drive = Driver(device, clock, scene, avatar), { machine } = Movement(avatar);
    drive.Run(() => drive.frame > 10);

    // Each a clipless transition for the male: it turns at once and hands over to the walk.
    for (const [ turn, rotation ] of [ [ 90, 90 ], [ 190, -180 ], [ 300, -45 ], [ 0, 0 ] ])
    {
        const before = Place(avatar);
        assert.equal(controller.SetMovementState("FORWARD", turn), true);
        drive.Step();
        assert.equal(machine.currentState.name, "FORWARD", turn + ": walking");
        assert.ok(AngleBetween(Place(avatar)[2], before[2] + rotation) < 1e-3, turn + ": turned by " + rotation);
        assert.equal(controller.SetMovementState("IDLE"), true);
        drive.Run(() => machine.currentState.name === "IDLE");
    }

    // Asking for the state held changes nothing.
    const held = machine.currentState, place = Place(avatar);
    assert.equal(controller.SetMovementState("IDLE", 170), true);
    drive.Step();
    assert.equal(machine.currentState, held);
    assert.deepEqual(Place(avatar), place);
    assert.throws(() => controller.SetMovementState("LEFT"), /cannot be in LEFT/u, "a state with no loop clip");
});

test("a turning start plays once on Carbon's play action, keeps the last request made mid-clip, hands over when its clip ends, turned by the file's 180; the walk covers the file's speed; the hips never jump; a pause stops it",
    { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, clock } = Device(t);
    const errors = CaptureErrors(t);
    const { controller } = Controller();
    const { avatar, scene } = await LoadDefault(t, device, controller, "female");
    const drive = Driver(device, clock, scene, avatar), { machine } = Movement(avatar);
    const layer = avatar.animationUpdater.GetAnimationLayer(null);
    drive.Run(() => drive.frame > 10);

    const start = Place(avatar);
    assert.equal(controller.SetMovementState("FORWARD", 170), true);
    let jump = drive.Run(() => machine.currentState.name !== "IDLE");
    const turning = machine.currentState;
    assert.ok(turning.name.startsWith("IDLE>FORWARD"), "the turning start's state: " + turning.name);
    assert.equal(layer.queue[0].loopCount, 1, "played once");
    const length = layer.GetAnimationRemainingTime() + 1 / 30;
    assert.ok(length > 0.5, "the clip's own length: " + length.toFixed(3) + " s");
    const startFrame = drive.frame - 1;

    // Mid-clip: two requests are taken and wait; the clip plays on. The last, the walk the turn hands over to, replaces
    // the stop asked for first.
    jump = Math.max(jump, drive.Run(() => drive.frame > startFrame + 10));
    const playing = layer.queue[0];
    assert.equal(controller.SetMovementState("IDLE"), true, "a request mid-clip is taken");
    assert.equal(controller.SetMovementState("FORWARD"), true, "and so is a second");
    drive.Step();
    assert.equal(machine.currentState, turning, "the clip plays on");
    assert.equal(layer.queue[0], playing);

    // The hand-over: when the clip ends, on the layer's own time, turned by the file's executeRotation.
    jump = Math.max(jump, drive.Run(() => machine.currentState.name === "FORWARD"));
    const handOver = (drive.frame - startFrame) / 30;
    t.diagnostic("turning start: " + length.toFixed(3) + " s, handed over after " + handOver.toFixed(3) + " s; hips step at a switch " + jump.toFixed(3) + " m, largest " + drive.largest.toFixed(3) + " m");
    assert.ok(handOver >= length - 1e-6 && handOver <= length + 2 / 30, "handed over as the clip ended");
    assert.ok(AngleBetween(Place(avatar)[2], start[2] + 180) < 1e-3, "turned by the file's 180");
    assert.equal(layer.queue[0].loopCount, 0, "the walk loops for ever");
    assert.ok(jump < STEP, "no jump into or out of the turning start: " + jump.toFixed(3));

    // Walking: the file's speed for a second.
    const walking = Place(avatar), walkFrame = drive.frame;
    jump = drive.Run(() => drive.frame >= walkFrame + 30);
    assert.ok(drive.largest < STEP, "the walk fades in from the turn with no swing: " + drive.largest.toFixed(3) + " m in a frame");
    assert.deepEqual(drive.switches, [], "the stop asked for first is not taken");
    const walked = Math.hypot(Place(avatar)[0] - walking[0], Place(avatar)[1] - walking[1]);
    assert.ok(Math.abs(walked - BASE_SPEED) < 0.06, "1.6 m in a second: " + walked.toFixed(3));

    // A pause holds the walk where it is; resuming walks on.
    controller.TogglePauseAnimations(true);
    const paused = Place(avatar), hips = HipsWorld(avatar), pauseFrame = drive.frame;
    drive.Run(() => drive.frame >= pauseFrame + 30);
    assert.deepEqual(Place(avatar), paused, "the place holds");
    assert.ok(Math.hypot(HipsWorld(avatar)[0] - hips[0], HipsWorld(avatar)[2] - hips[2]) < 1e-6, "the pose holds");
    controller.TogglePauseAnimations(false);
    drive.Run(() => drive.frame >= pauseFrame + 45);
    const resumed = Math.hypot(Place(avatar)[0] - paused[0], Place(avatar)[1] - paused[1]);
    assert.ok(Math.abs(resumed - BASE_SPEED / 2) < 0.06, "half a second's walk after resuming: " + resumed.toFixed(3));

    // Stopping: the stop clip, held to its end, then idle, no jump; the idle fades in from the clip's last frame.
    assert.equal(controller.SetMovementState("IDLE"), true);
    jump = drive.Run(() => machine.currentState.name === "IDLE");
    assert.ok(jump < STEP, "no jump into or out of the stop: " + jump.toFixed(3));
    const stopFrame = drive.frame;
    assert.equal(avatar.poseModifier.producers.length, 1, "the idle fades in");
    drive.Run(() => drive.frame >= stopFrame + 5);
    assert.equal(controller.GetMovementListData().state, "IDLE");
    drive.Run(() => drive.frame >= stopFrame + 30);
    assert.equal(avatar.poseModifier.producers.length, 0, "the fades have left");
    assert.deepEqual(errors.filter(line => /^Avatar (animation|catalogue|movement)/u.test(line)), [], "no animation errors");
});

test("the exit and enter sequences on Carbon's timeline, both sexes: exit turns about and walks off, enter walks in from its start offset to the home where the character first stood and ends at the idle; the emote asked for there plays once and hands back",
    { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, clock } = Device(t);
    for (const sex of [ "female", "male" ])
    {
        const { controller, mgr } = Controller();
        const { avatar, scene } = await LoadDefault(t, device, controller, sex);
        const drive = Driver(device, clock, scene, avatar), { machine } = Movement(avatar), data = mgr.GetMovementData(sex);
        const exit = data.sequences.find(row => row.name === "exit"), last = exit.steps[exit.steps.length - 1];
        drive.Run(() => drive.frame > 10);
        const home = Place(avatar);

        assert.equal(controller.PlayMovementSequence("exit"), true);
        const exitFrame = drive.frame;
        let jump = drive.Run(() => (drive.frame - exitFrame) / 30 > last.time && machine.currentState.name === "IDLE");
        const off = Place(avatar), distance = Math.hypot(off[0] - home[0], off[1] - home[1]);
        t.diagnostic(sex + " exit: ends " + distance.toFixed(3) + " m off after " + ((drive.frame - exitFrame) / 30).toFixed(2) + " s; hips step at a switch " + jump.toFixed(3) + " m, largest " + drive.largest.toFixed(3) + " m");
        assert.ok(AngleBetween(off[2], home[2] + 180) < 1e-3, sex + ": turned about");
        assert.ok(distance > 4, sex + ": walked off");
        assert.ok(jump < STEP, sex + ": no jump: " + jump.toFixed(3));

        // Enter, from where exit left it: placed off its home (where it stood at its first request) by its offset, it walks back.
        assert.deepEqual(Array.from(avatar.movementHome), Array.from(Float32Array.from(home)), sex + ": home is where it first stood");
        assert.equal(controller.PlayMovementSequence("enter"), true);
        const placed = Place(avatar), enter = data.sequences.find(row => row.name === "enter");
        assert.ok(Math.abs(Math.hypot(placed[0] - home[0], placed[1] - home[1]) - Math.hypot(enter.offset[0], enter.offset[1])) < 1e-4, sex + ": placed off by its offset");
        // Enter's last step stops the character at its home: it ends at the idle, with no emote, and stays there.
        const enterFrame = drive.frame, final = enter.steps[enter.steps.length - 1], end = final.time;
        assert.equal(final.state, "IDLE", sex + ": enter ends at the idle");
        jump = drive.Run(() => (drive.frame - enterFrame) / 30 > end && machine.currentState.name === "IDLE");
        const walked = drive.largest, layer = avatar.animationUpdater.GetAnimationLayer(null), stoodFrame = drive.frame;
        drive.Run(() => drive.frame >= stoodFrame + 60);
        assert.deepEqual(drive.switches, [], sex + ": the idle stays");
        assert.equal(layer.queue[0].loopCount, 0, sex + ": the idle loops");
        const back = Place(avatar), from = Math.hypot(back[0] - home[0], back[1] - home[1]);
        t.diagnostic(sex + " enter: ends " + from.toFixed(3) + " m from where it stood, " + (back[0] - home[0]).toFixed(3) + ", " + (back[1] - home[1]).toFixed(3) + "; hips step at a switch " + jump.toFixed(3) + " m, largest " + walked.toFixed(3) + " m");
        assert.ok(from < 0.1, sex + ": enter ends where the character stood: " + from.toFixed(3));
        assert.ok(AngleBetween(back[2], home[2]) < 1e-3, sex + ": facing as it faced");
        assert.ok(jump < STEP, sex + ": no jump: " + jump.toFixed(3));

        // The emote, asked for there: it plays once, hands back to the idle as its clip ends, and leaves the character
        // where it stood.
        const emoteRow = data.states.find(state => state.returnState !== null), emoteClip = data.clips.find(row => row.state === emoteRow.name);
        assert.equal(emoteRow.returnState, "IDLE", sex + ": the emote hands back to the idle");
        assert.equal(controller.SetMovementState(emoteRow.name), true);
        jump = drive.Run(() => machine.currentState.name !== "IDLE");
        const emoting = machine.currentState, played = layer.queue[0];
        assert.ok(emoting.name.startsWith("IDLE>" + emoteRow.name), sex + ": the emote's state: " + emoting.name);
        assert.equal(played.loopCount, 1, sex + ": the emote plays once");
        const settled = Place(avatar), emoteFrame = drive.frame - 1, length = layer.GetAnimationRemainingTime() + 1 / 30;
        jump = Math.max(jump, drive.Run(() => machine.currentState.name === "IDLE"));
        const emoted = (drive.frame - emoteFrame) / 30;
        assert.ok(emoted >= length - 1e-6 && emoted <= length + 2 / 30, sex + ": handed back as the clip ended: " + emoted.toFixed(3) + " s for " + length.toFixed(3) + " s");
        assert.equal(controller.GetMovementListData().state, "IDLE", sex + ": the state reads the idle again");
        drive.Run(() => drive.frame >= emoteFrame + emoted * 30 + 60);
        assert.equal(machine.currentState.name, "IDLE", sex + ": back in the idle, and it stays");
        assert.equal(layer.queue[0].loopCount, 0, sex + ": the idle loops");

        const after = Place(avatar), drift = Math.hypot(after[0] - settled[0], after[1] - settled[1]);
        t.diagnostic(sex + " emote: " + emoteClip.clip.name + " held " + emoted.toFixed(3) + " s for " + length.toFixed(3) + " s; it moved the character " + drift.toFixed(3) + " m; hips step at a switch " + jump.toFixed(3) + " m");
        assert.ok(drift < STEP, sex + ": the emote leaves the character where it stood: " + drift.toFixed(3));
        assert.ok(AngleBetween(after[2], home[2]) < 1e-3, sex + ": facing as it faced");
        assert.ok(jump < STEP, sex + ": no jump: " + jump.toFixed(3));
        scene.RemoveDynamic(avatar);
    }
});

test("every hand-over onto a base-layer pose fades from the pose drawn: the stop clip's end into the idle, the emote's end into the idle, and a base-layer clip picked",
    { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, clock } = Device(t);
    for (const sex of [ "female", "male" ])
    {
        const { controller, mgr } = Controller();
        const { avatar, scene } = await LoadDefault(t, device, controller, sex);
        const drive = Driver(device, clock, scene, avatar), { machine } = Movement(avatar), data = mgr.GetMovementData(sex);
        drive.Run(() => drive.frame > 10);

        // The stop clip and the emote each hand over into the idle loop as their clip ends: the stop at enter's end, the
        // emote asked for once the character stands. Each run counts its own switches.
        const handOvers = [ data.states.find(row => row.name === "IDLE").transitions[0].handOverBlendTime, data.states.find(row => row.returnState !== null).transitions[0].handOverBlendTime ];
        const intoIdle = () => drive.switches.filter(row => row.name === "IDLE"), fadeFrames = Math.ceil(handOvers[1] * 30) + 14;
        const enterFrame = drive.frame, end = data.sequences.find(row => row.name === "enter").steps.at(-1).time;
        for (let i = 0; i < 2; i++)
        {
            if (i === 0) assert.equal(controller.PlayMovementSequence("enter"), true);
            else assert.equal(controller.SetMovementState("EMOTE"), true);
            drive.Run(() => (drive.frame - enterFrame) / 30 > end && intoIdle().length === 1 && drive.poseSteps.length > intoIdle()[0].index + fadeFrames, 1200);
            assert.equal(intoIdle().length, 1, sex + ": " + (i === 0 ? "the stop's end" : "the emote's end"));
            const row = intoIdle()[0], { step, next } = HandOverStep(drive.poseSteps.slice(row.index));
            const { bound, largest } = FadeSpeed(drive.poses, drive.poseSteps, row.index, Math.round(handOvers[i] * 30));
            t.diagnostic(sex + " into the idle at frame " + row.index + ": pose step " + step.toFixed(4) + " m, the frames after it at most " + next.toFixed(4) + " m; the fade's frames at most " + largest.toFixed(4) + " m against " + bound.toFixed(4));
            assert.ok(step <= next, sex + ": no pose jump into the idle: " + step.toFixed(4) + " against " + next.toFixed(4));
            assert.ok(largest <= bound, sex + ": the fade takes its data's time: " + largest.toFixed(4) + " against " + bound.toFixed(4));
        }
        assert.equal(avatar.poseModifier.producers.length, 0, sex + ": the fades have left");

        // A base-layer clip picked: the first choice that is not the one playing.
        const body = controller.GetAnimationListData().find(row => row.layer === "");
        const pick = body.clips.find(clip => clip.name !== body.clip && !data.clips.some(row => row.clip.name === clip.name));
        assert.equal(await controller.SetAnimationLayerClip("", pick.name), true);
        assert.equal(avatar.poseModifier.producers.length, 1, sex + ": the pick fades");
        const pickFrame = drive.frame, pickFrames = Math.round(data.clipBlendTime * 30);
        drive.Run(() => drive.frame >= pickFrame + pickFrames + 12);
        const { step, next } = HandOverStep(drive.poseSteps), { bound, largest } = FadeSpeed(drive.poses, drive.poseSteps, 0 + 1, pickFrames - 1);
        t.diagnostic(sex + " pick " + pick.name + ": pose step " + step.toFixed(4) + " m, the frames after it at most " + next.toFixed(4) + " m; the fade's frames at most " + largest.toFixed(4) + " m against " + bound.toFixed(4));
        // The pick starts its fade between frames, so its first frame is already one frame into the fade, as the next are.
        assert.ok(step <= next * 1.25, sex + ": no pose jump into the clip picked: " + step.toFixed(4) + " against " + next.toFixed(4));
        assert.ok(largest <= bound, sex + ": the pick's fade takes its data's time: " + largest.toFixed(4) + " against " + bound.toFixed(4));
        assert.equal(avatar.poseModifier.producers.length, 0, sex + ": the pick's fade has left");
        scene.RemoveDynamic(avatar);
    }
});

test("a host's own clip switch fades through the avatar's CrossFade door: from the pose drawn over its seconds, again from the pose drawn when switched mid-fade, on one controller of the avatar's own",
    { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, clock } = Device(t);
    const { controller, mgr, factory } = Controller();
    const { avatar, scene } = await LoadDefault(t, device, controller, "female");
    const drive = Driver(device, clock, scene, avatar), data = mgr.GetMovementData("female");
    drive.Run(() => drive.frame > 10);

    // Two base-layer clips the movement does not play, loaded as a host loads them; the avatar plays them as the host's
    // switch, the fade started by the door just before.
    const body = controller.GetAnimationListData().find(row => row.layer === "");
    const picks = body.clips.filter(clip => clip.name !== body.clip && !data.clips.some(row => row.clip.name === clip.name)).slice(0, 2);
    assert.equal(picks.length, 2);
    for (const pick of picks) assert.equal(await factory.LoadAnimationClip(controller.GetDefinition(), "", pick.name), true);
    const seconds = 0.4, frames = Math.round(seconds * 30);

    avatar.CrossFade(seconds);
    avatar.SetAnimationLayerClip("", picks[0].name);
    assert.equal(avatar.poseModifier.producers.length, 1, "the switch fades");
    const start = drive.frame;
    drive.Run(() => drive.frame >= start + frames + 12);
    let { step, next } = HandOverStep(drive.poseSteps);
    const { bound, largest } = FadeSpeed(drive.poses, drive.poseSteps, 1, frames - 1);
    t.diagnostic("switch to " + picks[0].name + ": pose step " + step.toFixed(4) + " m, the frames after it at most " + next.toFixed(4) + " m; the fade's frames at most " + largest.toFixed(4) + " m against " + bound.toFixed(4));
    assert.ok(step <= next * 1.25, "no pose jump into the clip: " + step.toFixed(4) + " against " + next.toFixed(4));
    assert.ok(largest <= bound, "the fade takes its seconds: " + largest.toFixed(4) + " against " + bound.toFixed(4));
    assert.equal(avatar.poseModifier.producers.length, 0, "the fade has left");

    // Switched again, and once more while that fade runs: each fades from the pose drawn.
    avatar.CrossFade(seconds);
    avatar.SetAnimationLayerClip("", picks[1].name);
    const again = drive.frame;
    drive.Run(() => drive.frame >= again + 4);
    avatar.CrossFade(seconds);
    avatar.SetAnimationLayerClip("", picks[0].name);
    drive.Run(() => drive.frame >= again + 4 + frames + 12);
    ({ step, next } = HandOverStep(drive.poseSteps));
    t.diagnostic("switch back mid-fade: pose step " + step.toFixed(4) + " m, the frames after it at most " + next.toFixed(4) + " m");
    assert.ok(step <= next * 1.25, "no pose jump at a switch made mid-fade: " + step.toFixed(4) + " against " + next.toFixed(4));
    assert.equal(avatar.poseModifier.producers.length, 0, "the fades have left");
    let own = 0;
    for (let i = 0; i < avatar.controllers.length; i++) if (avatar.controllers[i].name === "CjsCrossFade") own++;
    assert.equal(own, 1, "one controller of the avatar's own, built once");
    scene.RemoveDynamic(avatar);
});

test("a fade keeps the pose before the producers after it: a head turn they add counts once while it fades, and a change of it shows in the next frame; a fade started again keeps the pose it drew",
    { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, clock } = Device(t);
    const { controller, mgr } = Controller();
    const { avatar, scene } = await LoadDefault(t, device, controller, "female");
    const drive = Driver(device, clock, scene, avatar), { movement } = Movement(avatar), updater = avatar.animationUpdater;
    const fade = BeClasses.DynamicCast(movement.eventHandlers[0].actions[0], CjsAvatarActionCrossFade);
    assert.ok(fade !== null, "the clip pick's action is the movement's fade");
    drive.Run(() => drive.frame > 10);

    // A producer after the fade turns the head about its own y, as a tracked face does, and records the head it is
    // given and the head the updater sampled this frame.
    const turn = {
        angle: 0.4, head: -1, given: quat.create(), sampled: quat.create(), delta: quat.create(),
        ModifyPose(skeleton, pose)
        {
            if (this.head < 0) this.head = skeleton.bones.indexOf("Head");
            const rotation = pose.boneTransforms[this.head].rotation;
            quat.copy(this.given, rotation);
            quat.copy(this.sampled, updater.GetSampledPose()[this.head].orientation);
            quat.multiply(rotation, rotation, quat.setAxisAngle(this.delta, [ 0, 1, 0 ], this.angle));
        }
    };
    avatar.AddPoseModifier(turn, fade.poseOrder + 1);
    t.after(() => avatar.RemovePoseModifier(turn));
    drive.Run(() => drive.frame > 14);
    assert.ok(turn.head >= 0, "the rig has a Head");
    const extra = () => QuatAngle(turn.given, turn.sampled);

    // The fade starts while the turn is on: the head it hands on is the sampled head, with at most a frame of the idle's
    // own motion, never the turn again (which a pose kept as drawn would blend in a second time).
    const frames = Math.round(Number(fade.blendTime) * 30);
    assert.ok(frames > 2, "the fade runs over frames: " + frames);
    fade.Start(movement);
    let largest = 0;
    for (let i = 0; i < frames - 1; i++)
    {
        drive.Step();
        largest = Math.max(largest, extra());
    }
    t.diagnostic("while it fades, the head handed on is at most " + largest.toFixed(4) + " rad from the sampled head");
    assert.ok(largest < 0.05, "the turn counts once while it fades: " + largest.toFixed(4) + " rad more");
    drive.Run(() => avatar.poseModifier.producers.length === 1);

    // A fade starts with the turn on, and the turn drops a frame in: the next frame shows the sampled head.
    fade.Start(movement);
    drive.Step();
    turn.angle = 0;
    drive.Step();
    t.diagnostic("a frame after the turn drops, the head handed on is " + extra().toFixed(4) + " rad from the sampled head");
    assert.ok(extra() < 0.05, "a change of the turn shows in the next frame: " + extra().toFixed(4) + " rad left");
    drive.Run(() => avatar.poseModifier.producers.length === 1);

    // A base-layer clip picked fades from the old clip; started again a few frames in, the fade keeps the pose it drew,
    // so the pose moves on from there rather than jumping to the clip's.
    const body = controller.GetAnimationListData().find(row => row.layer === "");
    const data = mgr.GetMovementData("female"), pick = body.clips.find(clip => clip.name !== body.clip && !data.clips.some(row => row.clip.name === clip.name));
    assert.equal(await controller.SetAnimationLayerClip("", pick.name), true);
    drive.Run(() => drive.poseSteps.length >= 3);
    const before = Math.max(...drive.poseSteps);
    fade.Start(movement);
    drive.Run(() => drive.poseSteps.length >= 1);
    t.diagnostic("the pose's frame steps before the second start at most " + before.toFixed(4) + " m, after it " + drive.poseSteps[0].toFixed(4) + " m");
    assert.ok(drive.poseSteps[0] <= 1.5 * before, "no jump when a running fade starts again: " + drive.poseSteps[0].toFixed(4) + " against " + before.toFixed(4));
    scene.RemoveDynamic(avatar);
});

test("requests made while a transition clip holds wait for it, and only the last is taken, once, as the clip ends: a walk or a pick during the emote, a pick during the stop, a sequence during the emote",
    { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, clock } = Device(t);
    for (const sex of [ "female", "male" ])
    {
        const { controller, mgr } = Controller();
        const { avatar, scene } = await LoadDefault(t, device, controller, sex);
        const drive = Driver(device, clock, scene, avatar), { movement, machine } = Movement(avatar), data = mgr.GetMovementData(sex);
        const layer = avatar.animationUpdater.GetAnimationLayer(null);
        const body = controller.GetAnimationListData().find(row => row.layer === "");
        const picks = body.clips.filter(clip => clip.name !== body.clip && !data.clips.some(row => row.clip.name === clip.name));
        const exit = avatar.controllers.find(value => value.name === "exit");

        // Every base-layer clip the avatar plays, the frame it plays at and the movement's state then.
        const played = [], play = avatar.SetAnimationLayerClip.bind(avatar);
        avatar.SetAnimationLayerClip = (layerName, clipName) =>
        {
            played.push({ clip: clipName, frame: drive.frame, state: machine.currentState.name });
            play(layerName, clipName);
        };
        const Emote = () =>
        {
            assert.equal(controller.SetMovementState("EMOTE"), true);
            drive.Run(() => machine.currentState.name.startsWith("IDLE>EMOTE"));
            const emoteFrame = drive.frame;
            drive.Run(() => drive.frame >= emoteFrame + 15);
            return layer.queue[0];
        };
        drive.Run(() => drive.frame > 10);

        // During the emote, a pick and then a walk: the emote plays on, then the walk is taken a frame after the idle
        // starts, and the pick, replaced, never plays.
        const emote = Emote();
        assert.equal(await controller.SetAnimationLayerClip("", picks[0].name), true, sex + ": a pick during the emote is taken");
        assert.equal(controller.SetMovementState("FORWARD"), true, sex + ": and so is a walk");
        assert.deepEqual([ controller.GetMovementListData().state, controller.GetMovementListData().waiting ], [ "IDLE", { state: "FORWARD", clip: "", sequence: "" } ], sex + ": the panel reads the state the emote hands back to, and the walk waiting");
        drive.Step();
        assert.equal(layer.queue[0], emote, sex + ": the emote plays on");
        const jump = drive.Run(() => machine.currentState.name === "FORWARD", 600);
        const names = drive.switches.map(row => row.name);
        assert.equal(names[0], "IDLE", sex + ": the emote hands back to the idle");
        assert.equal(drive.switches.at(-1).index - drive.switches[0].index, 1, sex + ": and the walk is taken a frame later: " + names.join(", "));
        assert.ok(jump < STEP, sex + ": no jump: " + jump.toFixed(3));
        assert.deepEqual(played, [], sex + ": the pick, replaced, never plays");

        // During the stop, a pick: it plays as the idle starts, once.
        const walkFrame = drive.frame;
        drive.Run(() => drive.frame >= walkFrame + 20);
        assert.equal(controller.SetMovementState("IDLE"), true);
        drive.Run(() => machine.currentState.name.startsWith("FORWARD>IDLE"));
        const stopFrame = drive.frame;
        drive.Run(() => drive.frame >= stopFrame + 10);
        assert.equal(await controller.SetAnimationLayerClip("", picks[0].name), true, sex + ": a pick during the stop is taken");
        assert.deepEqual(played, [], sex + ": and waits");
        drive.Run(() => machine.currentState.name === "IDLE");
        assert.deepEqual(played, [ { clip: picks[0].name, frame: drive.frame, state: "IDLE" } ], sex + ": it plays as the idle starts");
        let idleFrame = drive.frame;
        drive.Run(() => drive.frame >= idleFrame + 40);
        assert.deepEqual(drive.switches, [], sex + ": the idle stays");
        assert.equal(played.length, 1, sex + ": the pick plays once");

        // During the emote, a walk and then a pick: the pick plays as the idle starts, and the walk is not taken.
        Emote();
        assert.equal(controller.SetMovementState("FORWARD", 170), true);
        assert.equal(await controller.SetAnimationLayerClip("", picks[1].name), true);
        assert.equal(played.length, 1, sex + ": the pick waits");
        assert.deepEqual([ controller.GetMovementListData().state, controller.GetMovementListData().waiting ], [ "IDLE", { state: "", clip: picks[1].name, sequence: "" } ], sex + ": the panel reads the pick waiting, not the walk it replaced");
        drive.Run(() => machine.currentState.name === "IDLE");
        assert.deepEqual(played.at(-1), { clip: picks[1].name, frame: drive.frame, state: "IDLE" }, sex + ": the pick plays as the idle starts");
        idleFrame = drive.frame;
        drive.Run(() => drive.frame >= idleFrame + 40);
        assert.deepEqual(drive.switches, [], sex + ": the walk, replaced, is not taken");
        assert.deepEqual([ controller.GetMovementListData().state, controller.GetMovementListData().waiting ], [ "IDLE", null ], sex + ": nothing waits");
        assert.equal(played.length, 2, sex + ": the pick plays once");

        // During the emote, a pick and then a sequence: the sequence starts as the idle starts; the pick never plays.
        Emote();
        assert.equal(await controller.SetAnimationLayerClip("", picks[0].name), true);
        assert.equal(controller.PlayMovementSequence("exit"), true, sex + ": a sequence during the emote is taken");
        assert.equal(exit.isPlaying, false, sex + ": and waits");
        drive.Run(() => machine.currentState.name === "IDLE");
        assert.equal(exit.isPlaying, true, sex + ": it starts as the idle starts");
        assert.equal(played.length, 2, sex + ": the pick, replaced, never plays");
        assert.deepEqual([ movement.GetFloatVariableByName(data.variables.clip), movement.GetFloatVariableByName(data.variables.sequence) ], [ 0, 0 ], sex + ": nothing waits");
        exit.Stop();
        scene.RemoveDynamic(avatar);
    }
});

test("the emote completes and hands back, twice; a pick while paused holds the pose drawn and fades once played again",
    { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, clock } = Device(t);
    const { controller, mgr } = Controller();
    const { avatar, scene } = await LoadDefault(t, device, controller, "female");
    const drive = Driver(device, clock, scene, avatar), { machine } = Movement(avatar), data = mgr.GetMovementData("female");
    const layer = avatar.animationUpdater.GetAnimationLayer(null);
    const body = controller.GetAnimationListData().find(row => row.layer === "");
    const picks = body.clips.filter(clip => clip.name !== body.clip && !data.clips.some(row => row.clip.name === clip.name));
    drive.Run(() => drive.frame > 10);

    for (const round of [ 1, 2 ])
    {
        // The emote, asked for from the idle, plays once.
        assert.equal(controller.SetMovementState("EMOTE"), true);
        drive.Run(() => machine.currentState.name.startsWith("IDLE>EMOTE"));
        assert.equal(layer.queue[0].loopCount, 1, round + ": the emote plays once");

        // It completes, hands back, and the state reads the idle.
        drive.Run(() => machine.currentState.name === "IDLE");
        assert.equal(controller.GetMovementListData().state, "IDLE", round + ": the state reads the idle");
        assert.equal(layer.queue[0].loopCount, 0, round + ": the idle loops");
        const idleFrame = drive.frame;
        drive.Run(() => drive.frame >= idleFrame + 40);
        assert.equal(avatar.poseModifier.producers.length, 0, round + ": the fades have left");
    }

    // Later requests work: a pick, then paused: a pick holds the pose drawn, and fades once played again.
    assert.equal(await controller.SetAnimationLayerClip("", picks[0].name), true, "a pick after the emote plays");
    const playFrame = drive.frame;
    drive.Run(() => drive.frame >= playFrame + 30);
    controller.TogglePauseAnimations(true);
    const pausedFrame = drive.frame;
    drive.Run(() => drive.frame >= pausedFrame + 3);
    assert.equal(await controller.SetAnimationLayerClip("", picks[1].name), true, "a pick while paused plays");
    drive.Run(() => drive.frame >= pausedFrame + 15);
    assert.ok(Math.max(...drive.poseSteps) < 1e-4, "paused, the pose drawn holds: " + Math.max(...drive.poseSteps));
    assert.equal(avatar.poseModifier.producers.length, 1, "the pick's fade waits");
    controller.TogglePauseAnimations(false);
    const resumed = drive.frame;
    drive.Run(() => drive.frame >= resumed + Math.round(data.clipBlendTime * 30) + 3);
    assert.ok(Math.max(...drive.poseSteps) > 1e-4, "played again, it fades into the clip picked");
    assert.equal(avatar.poseModifier.producers.length, 0, "and the fade leaves");
    assert.equal(controller.SetMovementState("FORWARD"), true, "a movement request after it is taken");
    scene.RemoveDynamic(avatar);
});

test("a stop set while the turning start holds is taken a frame after the walk starts: the walk's carry vetoes leaving in the frame it carried, so the avatar is carried once",
    { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, clock } = Device(t);
    const { controller, mgr } = Controller();
    const { avatar, scene } = await LoadDefault(t, device, controller, "female");
    const drive = Driver(device, clock, scene, avatar), { machine } = Movement(avatar), variables = mgr.GetMovementData("female").variables;
    drive.Run(() => drive.frame > 10);

    assert.equal(controller.SetMovementState("FORWARD", 170), true);
    drive.Run(() => machine.currentState.name !== "IDLE");
    const turnFrame = drive.frame;
    drive.Run(() => drive.frame >= turnFrame + 10);
    // The stop, set as a sequence's step sets it: the walk the turn hands over to takes it as it starts.
    avatar.SetControllerVariable(variables.state, 0);
    avatar.SetControllerVariable(variables.request, 1);

    // Without the veto the stop's carry read the walk's pose again and carried the avatar back 1.862 m.
    const jump = drive.Run(() => machine.currentState.name === "IDLE", 600);
    assert.deepEqual(drive.switches.map(row => row.name), [ "FORWARD", "FORWARD>IDLE#0", "IDLE" ]);
    assert.equal(drive.switches[1].index - drive.switches[0].index, 1, "the walk plays one frame");
    assert.ok(jump < STEP, "no jump: " + jump.toFixed(3));
    scene.RemoveDynamic(avatar);
});

test("the enter sequence asked for while the emote holds starts as the idle starts, cut to its start rather than faded across: then each frame's hips step is a walking frame's",
    { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, clock } = Device(t);
    for (const sex of [ "female", "male" ])
    {
        const { controller } = Controller();
        const { avatar, scene } = await LoadDefault(t, device, controller, sex);
        const drive = Driver(device, clock, scene, avatar), { machine } = Movement(avatar);
        const enter = avatar.controllers.find(value => value.name === "enter");
        drive.Run(() => drive.frame > 10);

        assert.equal(controller.SetMovementState("EMOTE"), true);
        drive.Run(() => machine.currentState.name.startsWith("IDLE>EMOTE"));
        const emoteFrame = drive.frame;
        drive.Run(() => drive.frame >= emoteFrame + 15);
        assert.equal(controller.PlayMovementSequence("enter"), true);
        drive.Run(() => machine.currentState.name === "IDLE");
        assert.equal(enter.isPlaying, true, sex + ": enter starts as the idle starts");

        // The frame the idle starts in cuts to enter's start; the frames after it walk.
        let previous = HipsWorld(avatar), largest = 0;
        for (let i = 0; i < 15; i++)
        {
            drive.Step();
            const now = HipsWorld(avatar);
            largest = Math.max(largest, Math.hypot(now[0] - previous[0], now[2] - previous[2]));
            previous = now;
        }
        t.diagnostic(sex + ": enter after the emote, largest hips step " + largest.toFixed(3) + " m in a frame");
        assert.ok(largest < STEP, sex + ": no glide to enter's start: " + largest.toFixed(3));
        enter.Stop();
        scene.RemoveDynamic(avatar);
    }
});

test("a movement states file that cannot be read is logged, and the character animates without movement",
    { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, clock } = Device(t);
    const errors = CaptureErrors(t);
    const { controller } = Controller(data => { data.generic.movementStatesFile = "res:/animation/no_such_movementstates.yaml"; });
    const { avatar, scene } = await LoadDefault(t, device, controller, "female");
    assert.equal(avatar.controllers.length, 0, "no movement");
    assert.ok(errors.some(line => line.includes("no_such_movementstates")), "logged");
    const drive = Driver(device, clock, scene, avatar);
    for (let i = 0; i < 5; i++) drive.Step();
    assert.notEqual(avatar.animationUpdater.GetAnimationLayer(null).queue.length, 0, "the base layer plays");
    assert.throws(() => controller.SetMovementState("FORWARD"), /no movement/u);
    assert.equal(controller.GetMovementListData(), null, "a panel lists no movement");
});

test("a clip's root motion starts at the first key of the clip's own animation in its file, not the file's first", async t =>
{
    // A file of two animations whose motion bone starts in different places, under a Root that moves.
    const curve = (values, dimension) => ({ format: 1, degree: 1, knots: [ 0, 1 ], controls: values.concat(values), dimension });
    const track = (name, x, z) => ({ name, position: curve([ x, 0, z ], 3), orientation: curve([ 0, 0, 0, 1 ], 4) });
    const animation = (x, z) => ({ name: "clip", duration: 1, trackGroups: [ { name: "Root", transformTracks: [ track("Root", 10, 20), track("Hips", x, z) ] } ] });
    const clip = new TriGrannyRes();
    // The payload a load leaves (TriGrannyRes._DoLoad): the GR2 projection.
    clip._grannyFile = {
        models: [ { name: "Root", skeleton: { bones: [ { name: "Root", parentIndex: -1 }, { name: "Hips", parentIndex: 0, position: [ 0, 1, 0 ], orientation: [ 0, 0, 0, 1 ] } ] } } ],
        animations: [ animation(1, 2), animation(3, 4) ]
    };

    const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: () => { throw new Error("no file is read"); } } });
    const routes = [];
    t.mock.method(resMan, "FetchResource", async (path, options) => { routes.push(options.ex); return clip; });
    const previous = { resMan: blue.resMan };
    Object.assign(blue, { resMan });
    t.after(() => Object.assign(blue, previous));

    assert.deepEqual(await CjsAvatarDataMgr.readClipMotion("res:/clip.gr2", 0, "Hips"), { x: 11, z: 22 });
    assert.deepEqual(await CjsAvatarDataMgr.readClipMotion("res:/clip.gr2", 1, "Hips"), { x: 13, z: 24 }, "the second animation's first key");
    assert.deepEqual(routes, [ CjsAvatarDataMgr.rawRoute, CjsAvatarDataMgr.rawRoute ], "the resource the updater plays");
});
