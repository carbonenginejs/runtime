// The character's uniform scale (`CjsAvatarController.SetScale`): a value on the definition, written into the avatar's
// transform through Carbon's `Tr2IntSkinnedObject::SetScaling` (`Tr2IntSkinnedObject.cpp:431-445`), which builds
// nothing. Its default and range are catalogue data (the generic's `defaultScale` and `scale` value range), the
// definition's values save and load it, the world bounds follow it about the avatar's own place, and the movement's
// root motion, speed and sequence offsets scale with it, so a smaller character walks less far and does not slide.
//
// Headless on Carbon's stub AL, driven as Carbon drives it (animation.test.js), with BeOS's frame time following the
// frames. Game files are never committed (org rule): the test reads through tools-core's service and skips when it is
// not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarActionCarry, CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, Tr2InteriorScene } from "../../../npm/dist/character/index.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import { quat } from "../../../npm/dist/global/math/quat.js";
import { vec3 } from "../../../npm/dist/global/math/vec3.js";
import { blue, BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { Tr2Controller, Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, trinity } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

/** Blue ticks per frame, at 30 frames a second. */
const FRAME = 10000000 / 30;

let index = null;

/**
 * Installs Blue's services reading the character content and the animation files from tools-core, for one test
 * (animation-movement-states.test.js's).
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
 * A controller over a new catalogue holding the shipped data, changed first by `edit` when given, its factory and that
 * catalogue.
 * @param {(data: object) => void} [edit] Changes the shipped data before the catalogue takes it.
 * @returns {{ controller: CjsAvatarController, factory: CjsAvatarFactory, mgr: CjsAvatarDataMgr }}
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
    return { controller, factory, mgr };
}

/**
 * Waits until an avatar's doll is good, and puts the avatar in a scene.
 * @param {import("node:test").TestContext} t The test.
 * @param {TriDevice} device The device.
 * @param {object} avatar The avatar.
 * @returns {Promise<Tr2InteriorScene>}
 */
async function Show(t, device, avatar)
{
    t.after(() => avatar.Destruct());
    const doll = avatar.GetFrontDoll();
    for (let i = 0; i < 12000 && !doll.IsGood(); i++)
    {
        device._PreparePendingResources();
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    assert.equal(doll.IsGood(), true, "the doll is good");
    const scene = new Tr2InteriorScene();
    t.after(() => scene.Destruct());
    scene.AddDynamic(avatar);
    return scene;
}

/**
 * Drives frames at 30 a second: the device tick, then the scene's update, BeOS's frame time with them.
 * @param {TriDevice} device The device.
 * @param {{ now: number }} clock BeOS's frame time.
 * @param {Tr2InteriorScene} scene The scene.
 * @returns {{ frame: number, Run: (done: () => boolean, limit?: number) => void }}
 */
function Driver(device, clock, scene)
{
    const driver = {
        frame: 0,
        Run(done, limit = 900)
        {
            for (let i = 0; i < limit && !done(); i++)
            {
                driver.frame++;
                clock.now = driver.frame * FRAME;
                device.OnTick(clock.now, clock.now);
                scene.Update(clock.now, clock.now);
            }
            assert.equal(done(), true, "the condition held within " + limit + " frames");
        }
    };
    return driver;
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
 * The motion bone's world place: the avatar's transform times the bone's model transform (`GetBoneWorldTransform`).
 * @param {object} avatar The avatar.
 * @returns {number[]} x, y, z.
 */
function HipsWorld(avatar)
{
    const local = new Float32Array(16), world = new Float32Array(16);
    avatar.animationUpdater.GetBoneWorldTransform("Hips", local);
    mat4.multiply(world, avatar.transform, local);
    return [ world[12], world[13], world[14] ];
}

/**
 * The avatar's movement state machine.
 * @param {object} avatar The avatar.
 * @returns {object}
 */
function Machine(avatar)
{
    return avatar.controllers.map(value => CjsGraph.cast(value, Tr2Controller)).find(value => value !== null).stateMachines[0];
}

/**
 * The avatar's world bounds (`GetWorldBoundingBox`), as two arrays.
 * @param {object} avatar The avatar.
 * @returns {{ min: number[], max: number[] }}
 */
function WorldBounds(avatar)
{
    const min = vec3.create(), max = vec3.create();
    assert.equal(avatar.GetWorldBoundingBox(min, max), true, "the avatar has bounds");
    return { min: Array.from(min), max: Array.from(max) };
}

test("the scale's default and range are the catalogue's; a definition the factory makes takes the default, and a catalogue default other than 1 reaches a new avatar's transform", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const { controller, factory, mgr } = Controller();
    const generic = mgr.GetGenericData();
    assert.equal(generic.defaultScale, 1, "the shipped default");
    assert.equal(factory.GetDefaultScaleData(), 1);
    const range = controller.GetValueRangeData().find(row => row.name === "scale");
    assert.ok(range !== undefined && range.min < 1 && range.max > 1, "the scale's range is data, about 1");
    assert.equal(factory.ReadDefault("female").scale, 1);
    const fields = factory.GetSectionFieldData(factory.ReadDefault("female"), "archetype").map(field => [ field.name, field.label ]);
    assert.deepEqual(fields.find(field => field[0] === "scale"), [ "scale", "Height" ], "the Foundation section shows the Height row");

    await Content(t);
    const { device } = Device(t);
    const tall = Controller(data => { data.generic.defaultScale = 1.1; });
    assert.equal(tall.factory.ReadDefault("male").scale, 1.1, "the catalogue's default, as data");
    const avatar = await tall.controller.LoadDefault("male");
    await Show(t, device, avatar);
    assert.ok(Math.abs(avatar.GetScaling(vec3.create())[0] - 1.1) < 1e-6, "a new avatar's transform takes it");
});

test("a scale edit writes the avatar's transform about its own place and builds nothing: the world bounds scale by the factor; no slot update, no value update, the same doll and model", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, clock } = Device(t);
    const { controller, factory } = Controller();
    const avatar = await controller.LoadDefault("female");
    const scene = await Show(t, device, avatar), drive = Driver(device, clock, scene);
    drive.Run(() => drive.frame > 5);

    // Placed and turned as a host places it; the scale keeps both.
    const place = vec3.fromValues(1.5, 0, -2), rotation = quat.setAxisAngle(quat.create(), vec3.fromValues(0, 1, 0), 0.6);
    avatar.SetRotation(rotation);
    avatar.SetPosition(place);
    drive.Run(() => drive.frame > 6);
    const before = WorldBounds(avatar), transform = Array.from(avatar.transform);

    const updates = t.mock.method(factory, "UpdateSlots"), values = t.mock.method(factory, "UpdateValues");
    const doll = avatar.GetFrontDoll(), model = avatar.visualModel, names = doll.GetUpdateSlotNames(), slots = names.map(name => doll.GetSlot(name));
    controller.SetScale(0.85);
    assert.equal(controller.GetScale(), 0.85);
    assert.equal(controller.GetDefinition().scale, 0.85);
    assert.equal(updates.mock.callCount(), 0, "no slot update");
    assert.equal(values.mock.callCount(), 0, "no value update");
    drive.Run(() => drive.frame > 7);
    assert.equal(updates.mock.callCount(), 0, "nor in the controller's per-frame pass");
    assert.ok(avatar.GetFrontDoll() === doll && avatar.visualModel === model, "the same doll and model");
    assert.ok(names.length > 0 && names.every((name, i) => doll.GetSlot(name) === slots[i]), "the same slots");
    assert.equal(doll.IsUpdatePending(), false, "no edit pending");

    // The transform: its place and heading kept, its basis scaled.
    for (const i of [ 12, 13, 14 ]) assert.ok(Math.abs(avatar.transform[i] - transform[i]) < 1e-6, "the place is kept");
    assert.ok(Math.abs(CjsAvatarActionCarry.readPlace(avatar, vec3.create())[2] - 0.6 * 180 / Math.PI) < 1e-3, "the heading is kept");
    for (const i of [ 0, 1, 2, 4, 5, 6, 8, 9, 10 ]) assert.ok(Math.abs(avatar.transform[i] - transform[i] * 0.85) < 1e-6, "basis element " + i + " is scaled");

    // The world bounds scale about the avatar's place, by the factor.
    const after = WorldBounds(avatar);
    for (let axis = 0; axis < 3; axis++)
    {
        for (const [ name, value, was ] of [ [ "min", after.min[axis], before.min[axis] ], [ "max", after.max[axis], before.max[axis] ] ])
        {
            const expected = place[axis] + (was - place[axis]) * 0.85;
            assert.ok(Math.abs(value - expected) < 1e-4, "the world " + name + " " + axis + " scales about the place: " + value.toFixed(4) + " for " + expected.toFixed(4));
        }
    }
    t.diagnostic("world height " + (before.max[1] - before.min[1]).toFixed(3) + " m at 1, " + (after.max[1] - after.min[1]).toFixed(3) + " m at 0.85");

    // Back to 1: the transform is the one before.
    controller.SetScale(1);
    for (let i = 0; i < 16; i++) assert.ok(Math.abs(avatar.transform[i] - transform[i]) < 1e-6, "scale 1 gives the transform back: " + i);
});

test("the definition's values save and load the scale; values that hold none take the catalogue's default", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device } = Device(t);
    const { controller } = Controller();
    const avatar = await controller.LoadDefault("male");
    await Show(t, device, avatar);
    controller.SetScale(1.15);

    const values = controller.GetDefinition().GetValues();
    assert.equal(values.scale, 1.15, "the values hold the scale");
    const second = Controller();
    const loaded = await second.controller.LoadValues(values);
    await Show(t, device, loaded);
    assert.equal(second.controller.GetScale(), 1.15);
    assert.ok(Math.abs(loaded.GetScaling(vec3.create())[0] - 1.15) < 1e-6, "the loaded avatar's transform takes it");
    assert.deepEqual(second.controller.GetDefinition().GetValues(), values, "the loaded definition gives equal values");

    const old = { ...values };
    delete old.scale;
    const third = Controller(data => { data.generic.defaultScale = 0.95; });
    const kept = await third.controller.LoadValues(old);
    await Show(t, device, kept);
    assert.equal(third.controller.GetScale(), 0.95, "values with no scale take the catalogue's default");
});

test("a scaled character's walk covers the file's speed times its scale, its hips never jump further than a scaled walking frame, and the enter sequence's offset scales", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const { device, clock } = Device(t);
    for (const scale of [ 0.85, 1.15 ])
    {
        const { controller, mgr } = Controller();
        const avatar = await controller.LoadDefault("female");
        const scene = await Show(t, device, avatar), drive = Driver(device, clock, scene), machine = Machine(avatar);
        const data = mgr.GetMovementData("female"), speed = data.baseSpeed * data.states.find(state => state.name === "FORWARD").speed;
        controller.SetScale(scale);
        drive.Run(() => drive.frame > 10);
        const home = Place(avatar);

        // The walk: once the loop plays, a second of it.
        assert.equal(controller.SetMovementState("FORWARD"), true);
        drive.Run(() => machine.currentState.name === "FORWARD");
        const walkFrame = drive.frame;
        drive.Run(() => drive.frame >= walkFrame + 15);
        const walking = Place(avatar), from = drive.frame;
        let hips = HipsWorld(avatar), largest = 0;
        for (let i = 0; i < 30; i++)
        {
            drive.Run(() => drive.frame >= from + i + 1);
            const now = HipsWorld(avatar);
            largest = Math.max(largest, Math.hypot(now[0] - hips[0], now[2] - hips[2]));
            hips = now;
        }
        const walked = Math.hypot(Place(avatar)[0] - walking[0], Place(avatar)[1] - walking[1]);
        t.diagnostic("scale " + scale + ": " + walked.toFixed(3) + " m in a second for " + (speed * scale).toFixed(3) + "; largest hips step " + largest.toFixed(4) + " m");
        assert.ok(Math.abs(walked - speed * scale) < 0.05, "the file's speed times the scale: " + walked.toFixed(3));
        assert.ok(largest < speed * scale / 30 + 0.01, "the hips step no further than a scaled walking frame: " + largest.toFixed(4));

        // Stop, then the enter sequence: placed off its home by its offset, scaled.
        assert.equal(controller.SetMovementState("IDLE"), true);
        drive.Run(() => machine.currentState.name === "IDLE");
        assert.equal(controller.PlayMovementSequence("enter"), true);
        const placed = Place(avatar), enter = data.sequences.find(row => row.name === "enter");
        const off = Math.hypot(placed[0] - home[0], placed[1] - home[1]), expected = Math.hypot(enter.offset[0], enter.offset[1]) * scale;
        assert.ok(Math.abs(off - expected) < 1e-4, "placed off its home by its offset times the scale: " + off.toFixed(4) + " for " + expected.toFixed(4));
        scene.RemoveDynamic(avatar);
    }
});
