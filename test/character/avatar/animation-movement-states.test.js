// The avatar's movement on Carbon's controllers (CjsAvatarBuildMovement): the client's movement states file read
// through resMan, built into a Tr2Controller whose state machine plays each state's loop and each transition's clip
// (Tr2ActionPlayMeshAnimation), holds a transition until its clip ends (Tr2SyncToAnimation), chooses the transition
// by the turn asked for with the file's conditions, fades over the file's blend times and carries the root motion
// (our two actions), and plays the named sequences on Tr2TimelineControllers, both sexes.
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
import { CjsAvatarActionCarry, CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, Tr2InteriorScene } from "../../../npm/dist/character/index.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import { blue, BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { Tr2Controller, Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, Tr2TimelineController, TriDevice, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { TriGrannyRes } from "../../../npm/dist/trinity/resources/geometry/granny/index.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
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
 * Carbon's stub backend and a device holding one `Tr2RenderJobs`, as `trinity.device`, for one test, and BeOS's frame
 * time following the frames driven (`clock.now`).
 * @param {import("node:test").TestContext} t The test.
 * @returns {{ device: TriDevice, clock: { now: number } }}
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
    const clock = { now: 0 };
    t.mock.method(blue.os, "GetCurrentFrameTime", () => clock.now);
    t.after(() =>
    {
        trinity.device = previousDevice;
        context.SetRenderContextAL(previousAL);
        TriDevice._resourcesRegistered = oldResources;
        TriDevice._registeredGenerations = oldGenerations;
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
    return { controller, mgr };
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
        device._PreparePendingResources();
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
 * step of any frame, which the clips' own motion sets, is kept as `largest`.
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
            let previous = HipsWorld(avatar), state = machine.currentState, jump = 0;
            driver.largest = 0;
            for (let i = 0; i < limit && !done(); i++)
            {
                driver.Step();
                const now = HipsWorld(avatar), step = Math.hypot(now[0] - previous[0], now[2] - previous[2]);
                if (machine.currentState !== state) jump = Math.max(jump, step);
                driver.largest = Math.max(driver.largest, step);
                previous = now;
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
 * The avatar's movement controller and its state machine.
 * @param {object} avatar The avatar.
 * @returns {{ movement: Tr2Controller, machine: object }}
 */
function Movement(avatar)
{
    const movement = avatar.controllers.map(value => CjsGraph.cast(value, Tr2Controller)).find(value => value !== null);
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
        assert.deepEqual(data.states.map(state => [ state.name, state.speed ]), [ [ "IDLE", 0 ], [ "FORWARD", 1 ] ], "the states with a loop clip, in the file's order");
        const forward = data.states[1].transitions;
        assert.deepEqual(forward.filter(row => row.fromState === "IDLE").map(row => [ row.targetRotation, row.executeRotation ]),
            [ [ 45, 45 ], [ 315, -45 ], [ 90, 90 ], [ 270, -90 ], [ 135, 135 ], [ 225, -135 ], [ 191.25, -180 ], [ 168.75, 180 ] ]);
        assert.deepEqual(forward.filter(row => row.fromState === null).map(row => row.blendTime), [ 0.3 ], "one from any state");
        assert.deepEqual(data.states[0].transitions.map(row => [ row.fromState, row.blendTime ]), [ [ null, 0.5 ] ]);

        const { movement, machine } = Movement(avatar);
        assert.deepEqual(movement.variables.map(variable => variable.name), [ "MovementState", "MovementTurn", "MovementRequest", "MovementRotation", "MovementHandOver" ]);
        assert.equal(movement.variables[0].enumValues, "0=IDLE,1=FORWARD");
        assert.equal(movement.isPlaying, true);
        assert.equal(machine.currentState, machine.startState, "it starts in its start state");
        assert.equal(machine.startState, machine.GetStateByName(data.startState), "the start state is the loop of the state the data names");

        // The idle loop's transitions: to FORWARD, the eight turned ones from IDLE, then the one from any state.
        const idle = machine.GetStateByName("IDLE");
        assert.equal(idle.transitions.length, 9);
        assert.equal(idle.transitions[7].condition, "MovementRequest == 1 && MovementState == 1 && abs(mod(MovementTurn - 168.75 + 540, 360) - 180) <= 11.25");
        assert.equal(idle.transitions[8].condition, "MovementRequest == 1 && MovementState == 1");
        const turning = machine.GetStateByName(idle.transitions[7].name);
        assert.equal(turning.finalizer !== null, sex === "female", "a transition with a clip holds until it ends");
        assert.equal(turning.transitions[0].name, "FORWARD");
        assert.deepEqual(avatar.controllers.slice(1).map(value => CjsGraph.cast(value, Tr2TimelineController).name), [ "exit", "enter" ]);
        assert.deepEqual(controller.GetMovementListData(), { state: "IDLE", states: [ "IDLE", "FORWARD" ], sequences: [ "exit", "enter" ], saveSequence: "exit", loadSequence: "enter" });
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

test("a turning start plays once on Carbon's play action, refuses a request mid-clip, hands over when its clip ends, turned by the file's 180; the walk covers the file's speed; the hips never jump; a pause stops it",
    { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, clock } = Device(t);
    const errors = CaptureErrors(t);
    const { controller } = Controller();
    const { avatar, scene } = await LoadDefault(t, device, controller, "female");
    const drive = Driver(device, clock, scene, avatar), { movement, machine } = Movement(avatar);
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

    // Mid-clip: refused, and nothing changes.
    jump = Math.max(jump, drive.Run(() => drive.frame > startFrame + 10));
    const values = movement.variables.map(variable => variable.GetValue()), playing = layer.queue[0];
    assert.equal(controller.SetMovementState("IDLE"), false, "a request mid-clip is refused");
    assert.equal(controller.PlayMovementSequence("exit"), false, "and so is a sequence");
    assert.deepEqual(movement.variables.map(variable => variable.GetValue()), values, "no variable changed");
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

    // Stopping: the stop clip, held to its end, then idle, no jump.
    assert.equal(controller.SetMovementState("IDLE"), true);
    jump = drive.Run(() => machine.currentState.name === "IDLE");
    assert.ok(jump < STEP, "no jump into or out of the stop: " + jump.toFixed(3));
    assert.equal(controller.GetMovementListData().state, "IDLE");
    drive.Run(() => drive.frame >= pauseFrame + 120);
    assert.equal(avatar.poseModifier.producers.length, 0, "the fades have left");
    assert.deepEqual(errors.filter(line => /^Avatar (animation|catalogue|movement)/u.test(line)), [], "no animation errors");
});

test("the exit and enter sequences on Carbon's timeline, both sexes: exit turns about and walks off, enter walks in from its start offset to the home where the character first stood",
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
        const enterFrame = drive.frame, end = enter.steps[enter.steps.length - 1].time;
        jump = drive.Run(() => (drive.frame - enterFrame) / 30 > end && machine.currentState.name === "IDLE");
        const back = Place(avatar), from = Math.hypot(back[0] - home[0], back[1] - home[1]);
        t.diagnostic(sex + " enter: ends " + from.toFixed(3) + " m from where it stood, " + (back[0] - home[0]).toFixed(3) + ", " + (back[1] - home[1]).toFixed(3) + "; hips step at a switch " + jump.toFixed(3) + " m, largest " + drive.largest.toFixed(3) + " m");
        assert.ok(from < 0.1, sex + ": enter ends where the character stood: " + from.toFixed(3));
        assert.ok(AngleBetween(back[2], home[2]) < 1e-3, sex + ": facing as it faced");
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
    assert.deepEqual(avatar.controllers, [], "no movement");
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
    const previous = installBlueServices({ resMan }, false);
    t.after(() => installBlueServices(previous, previous.running));

    assert.deepEqual(await CjsAvatarDataMgr.readClipMotion("res:/clip.gr2", 0, "Hips"), { x: 11, z: 22 });
    assert.deepEqual(await CjsAvatarDataMgr.readClipMotion("res:/clip.gr2", 1, "Hips"), { x: 13, z: 24 }, "the second animation's first key");
    assert.deepEqual(routes, [ CjsAvatarDataMgr.rawRoute, CjsAvatarDataMgr.rawRoute ], "the resource the updater plays");
});
