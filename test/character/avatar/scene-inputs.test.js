// A character's scene inputs: the holder that takes it sets them (CjsSpaceInterior hands V5), and the controller that built
// it has the factory build each area on the catalogue's entry for them, transparent-list areas on the transparent entry.
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads the character content through
// tools-core's service and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatar, CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, CjsAvatarPart, CjsSpaceInterior, Tr2InteriorScene } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import {
    EveSceneViewCamera, EveSpaceScene, SetEffectPathDefaults, Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice,
    TriFrustum, TriViewport, trinity
} from "../../../npm/dist/trinity/index.js";
import { TriRenderBatchAccumulator } from "../../../npm/dist/trinity/core/batch/TriRenderBatch/TriRenderBatchAccumulator.js";
import { Tr2Mesh } from "../../../npm/dist/trinity/core/mesh/Tr2Mesh.js";
import { BeClasses } from "../../../npm/dist/blue/exposure/registry.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { createSpaceSceneDriver } from "../../../npm/dist/core/scene/createSpaceSceneDriver.js";
import { TriBatchType } from "../../../npm/dist/global/consts/graphics/index.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import { vec3 } from "../../../npm/dist/global/math/vec3.js";
import { vec4 } from "../../../npm/dist/global/math/vec4.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { AddAvatar, RemoveAvatar } from "../space/spaceInteriorFakes.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;
const skip = resources.skip ?? false;

const SECOND = 10000000;

/** Blue ticks per frame, at 30 frames a second. */
const FRAME = SECOND / 30;

const { TRIBATCHTYPE_OPAQUE: OPAQUE, TRIBATCHTYPE_TRANSPARENT: TRANSPARENT, TRIBATCHTYPE_DEPTH: DEPTH } = TriBatchType;

let index = null;

/**
 * Blue's services reading the character content from tools-core, for one test; they are put back after it.
 * @param {import("node:test").TestContext} t The test.
 * @returns {Promise<void>}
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
}

/**
 * Carbon's stub backend on the main-thread context and a device holding one `Tr2RenderJobs` (part-failure.test.js's).
 * @param {import("node:test").TestContext} t The test.
 * @returns {{ device: TriDevice, context: object, jobs: Tr2RenderJobs }}
 */
function Device(t)
{
    const oldResources = TriDevice.resources._resourcesRegistered, oldGenerations = TriDevice.resources._registeredGenerations;
    const previousActiveTime = TriDevice.activeTime, previousDevice = trinity.device;
    const context = Tr2RenderContext_GetMainThreadRenderContext(), previousAL = context.GetRenderContextAL();
    TriDevice.resources._resourcesRegistered = [];
    TriDevice.resources._registeredGenerations = [];
    TriDevice.activeTime = 1000 * SECOND;

    const al = new Tr2RenderContextALStub();
    al.CreateDevice({ mode: { width: 64, height: 64 } });
    context.SetRenderContextAL(al);
    t.mock.method(Tr2Renderer, "IsResourceCreationAllowed", () => true);
    Tr2Renderer.prepareDeviceResources();

    const jobs = new Tr2RenderJobs();
    const device = new TriDevice();
    device.SetRenderJobs(jobs);
    trinity.device = device;
    t.after(() =>
    {
        trinity.device = previousDevice;
        context.SetRenderContextAL(previousAL);
        TriDevice.activeTime = previousActiveTime;
        TriDevice.resources._resourcesRegistered = oldResources;
        TriDevice.resources._registeredGenerations = oldGenerations;
    });
    return { device, context, jobs };
}

/**
 * A camera at `eye` looking at `target`, y up: its view and projection, and the frustum the space scene is stamped
 * with (scene-drive.test.js's).
 * @param {number[]} eye The eye.
 * @param {number[]} target The point looked at.
 * @returns {{ view: mat4, projection: mat4, frustum: TriFrustum }}
 */
function Camera(eye, target)
{
    const view = mat4.lookAt(mat4.create(), eye, target, [ 0, 1, 0 ]);
    const projection = mat4.perspectiveZO(mat4.create(), 0.9, 1, 0.1, 100);
    const viewport = TriViewport.from({ x: 0, y: 0, width: 64, height: 64 });
    const frustum = new TriFrustum();
    frustum.DeriveFrustum(view, vec3.fromValues(eye[0], eye[1], eye[2]), projection, viewport);
    return { view, projection, frustum, sceneCamera: EveSceneViewCamera.create__Camera(view, projection, viewport) };
}

/**
 * One device tick and one frame of the render jobs, which compose the doll (part-failure.test.js's).
 * @param {{ device: TriDevice, context: object, jobs: Tr2RenderJobs }} gpu The device, context and render jobs.
 * @returns {void}
 */
function RenderFrame({ device, context, jobs })
{
    TriDevice.resources._PreparePendingResources();
    Tr2Renderer.BeginFrame();
    Tr2Renderer.BeginRenderContext();
    try { jobs.Run(0, 0, context); }
    finally
    {
        Tr2Renderer.EndRenderContext();
        Tr2Renderer.EndFrame();
    }
}

/**
 * One frame of a space driver's drive (EveSpaceScene.js's driver-order contract, steps 1-7): the camera on the
 * renderer, the frustum stamped, the scene's update (the interior's `UpdateSyncronous`), its visibility (the
 * interior's `UpdateVisibility`, which asks each avatar for its model), then the render jobs and the present, which
 * finishes the device's frame so the next frame's scene update runs (it runs once per frame, EveSpaceScene.cpp:472-478).
 * @param {{ device: TriDevice, context: object, jobs: Tr2RenderJobs }} gpu The device, context and render jobs.
 * @param {EveSpaceScene} scene The scene.
 * @param {{ view: mat4, projection: mat4, frustum: TriFrustum }} camera The camera.
 * @param {number} frame The frame number.
 * @returns {Promise<void>}
 */
async function Frame(gpu, scene, camera, frame)
{
    gpu.device.animationTime = frame / 30;
    TriDevice.resources._PreparePendingResources();
    Tr2Renderer.SetViewTransform(camera.view);
    scene.SetCamera(camera.sceneCamera);
    scene.Update(frame * FRAME, frame * FRAME);
    scene.UpdateVisibility(Tr2Renderer.GetInverseViewTransform());
    RenderFrame(gpu);
    gpu.context.GetRenderContextAL().Present();
    await new Promise(resolve => setTimeout(resolve, 5));
}

/**
 * How many batches of one type an avatar gives on its own, into a fresh accumulator.
 * @param {object} avatar The avatar.
 * @param {number} batchType A TriBatchType.
 * @param {object} context The render context, whose pool leases the per-object data.
 * @returns {number}
 *//**
 * How many batches of one type an avatar gives on its own, into a fresh accumulator.
 * @param {object} avatar The avatar.
 * @param {number} batchType A TriBatchType.
 * @param {object} context The render context, whose pool leases the per-object data.
 * @returns {number}
 */
function OwnBatchCount(avatar, batchType, context)
{
    const accumulator = new TriRenderBatchAccumulator().SetTriPoolAllocator(context.GetTriPoolAllocator());
    avatar.GetBatches(accumulator, batchType, avatar.GetPerObjectData(accumulator));
    return accumulator.GetBatchCount();
}

/**
 * Each area of the avatar's model with the effect path it draws and whether it is in its mesh's transparent list.
 * @param {object} avatar The avatar.
 * @returns {Array<{ area: object, path: string, transparent: boolean }>}
 */
function Areas(avatar)
{
    const areas = [];
    for (const mesh of avatar.visualModel.meshes)
    {
        const transparent = mesh.GetAreas(TRANSPARENT);
        for (const area of mesh.GetAllAreas()) if (area.effect !== null) areas.push({ area, path: area.effect.effectFilePath, transparent: transparent.includes(area) });
    }
    return areas;
}

/**
 * The MaterialSpaceReflection value an area's effect takes, or null when it has none.
 * @param {object} area The area.
 * @returns {Float32Array|null}
 */
function Reflection(area)
{
    const parameter = area.effect.FindParameterByName("MaterialSpaceReflection");
    return parameter === null ? null : parameter.value;
}

/**
 * The female in hair_braidedbun_02, whose main hair mesh draws in the transparent list (hair-area-batches-build.test.js),
 * loaded through a controller, its first doll good and composed (part-failure.test.js's order).
 * @param {import("node:test").TestContext} t The test.
 * @param {{ device: TriDevice, context: object, jobs: Tr2RenderJobs }} gpu The device, context and render jobs.
 * @returns {Promise<{ avatar: object, doll: object, data: object }>}
 */
async function Braid(t, gpu)
{
    const mgr = new CjsAvatarDataMgr();
    const data = CjsAvatarDataMgr.shippedData();
    assert.equal(mgr.SetData(data), true);
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    const controller = new CjsAvatarController();
    controller.SetFactory(factory);

    const definition = factory.ReadDefault("female");
    await factory.LoadOptionData("female", "hair");
    definition.SetPart("hair", CjsAvatarPart.from({ enabled: true, option: "hair_braidedbun_02" }));
    const avatar = await controller.LoadValues(definition.GetValues());
    t.after(() => avatar.Destruct());

    const doll = avatar.GetFrontDoll();
    for (let i = 0; i < 12000 && !doll.IsGood(); i++)
    {
        TriDevice.resources._PreparePendingResources();
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    for (let i = 0; i < 6000 && !(gpu.jobs.once.length === 0 && doll.marked.size === 0); i++)
    {
        doll.Update(0);
        RenderFrame(gpu);
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    return { avatar, doll, data };
}

/**
 * Frames of the avatar's own drive, outside any scene: its update (with the controller's per-frame pass), the render
 * jobs, and its visibility query (`SetLOD`), which puts an update in once its slots are good, until none is pending.
 * @param {{ device: TriDevice, context: object, jobs: Tr2RenderJobs }} gpu The device, context and render jobs.
 * @param {object} avatar The avatar.
 * @param {{ frustum: TriFrustum }} camera The camera.
 * @param {number} frame The frame number before.
 * @returns {Promise<number>} The frame number after.
 */
async function DriveAvatar(gpu, avatar, camera, frame)
{
    const doll = avatar.GetFrontDoll();
    do
    {
        frame++;
        TriDevice.resources._PreparePendingResources();
        avatar.PrePhysicsUpdate(frame * FRAME);
        RenderFrame(gpu);
        avatar.SetLOD(camera.frustum);
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    while (doll.IsUpdatePending() && frame < 12000);
    return frame;
}

test("in the interior an avatar's areas are built on their V5 entries, transparent-list areas on the transparent one; removed or in an interior scene, on the shipped effects", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const gpu = Device(t);
    const { avatar, doll, data } = await Braid(t, gpu);
    const scene = new EveSpaceScene();
    t.after(() => scene.Destruct());

    // Built and not yet held, the avatar draws what its build gave each area: the shipped effects.
    const facing = Camera([ 0, 1, 4 ], [ 0, 1, 0 ]);
    let frame = 0;
    assert.equal(avatar.sceneInputs, CjsAvatar.SceneInputs.SCENE_INPUTS_INTERIOR, "the interior scene's inputs by default");
    for (let i = 0; i < 12000 && (frame === 0 || doll.IsUpdatePending()); i++) await Frame(gpu, scene, facing, ++frame);
    const shipped = Areas(avatar);
    const rows = data.generic.v5Effects;
    assert.equal(rows.length, 49, "a V5 row for each shipped character effect with a V5 entry, the lighting-only _fast variants on their base entries");
    const row = path => rows.find(entry => entry.effect === path.toLowerCase());
    assert.ok(shipped.filter(({ path }) => row(path) !== undefined).length > 0, "the avatar draws effects the V5 rows key");
    const doubleSkin = "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double.fx";
    const lashes = shipped.filter(({ path, transparent }) => transparent && path.toLowerCase() === doubleSkin);
    assert.ok(lashes.length > 0, "the double skin draws areas in the transparent list (lashes, brows, eye shadow)");
    assert.ok(shipped.some(({ path, transparent }) => !transparent && path.toLowerCase() === doubleSkin), "and areas outside it");

    // Held by the interior, which hands it V5 inputs: the controller builds the routed slots again, each routed area on
    // its row's entry for its list. The stub resolves an entry to effect.dx11, where no build of it ships, so while the
    // interior holds the avatar the entries resolve to their WebGPU builds, as a WebGPU host's do, and load.
    SetEffectPathDefaults({ platformName: "webgpu" });
    t.after(() => SetEffectPathDefaults(null));
    const interior = new CjsSpaceInterior();
    AddAvatar(interior, avatar);
    assert.equal(avatar.sceneInputs, CjsAvatar.SceneInputs.SCENE_INPUTS_V5, "the interior hands the avatar V5 inputs");
    assert.equal(scene.objects.Append(interior), true);
    await Frame(gpu, scene, facing, ++frame);
    assert.equal(doll.IsUpdatePending(), true, "the controller builds the routed slots again");
    for (let i = 0; i < 12000 && doll.IsUpdatePending(); i++) await Frame(gpu, scene, facing, ++frame);
    const v5 = Areas(avatar);
    assert.equal(v5.length, shipped.length);
    for (let i = 0; i < v5.length; i++)
    {
        const entry = row(shipped[i].path);
        const expected = entry === undefined ? shipped[i].path : shipped[i].transparent ? entry.transparentEntry : entry.entry;
        assert.equal(v5[i].path, expected, `${shipped[i].path} (${shipped[i].transparent ? "transparent" : "other"} list)`);
    }
    assert.equal(v5.filter(({ path }) => path.endsWith("/skinnedavatarbrdfsinglepassskin_double_transparent.fx")).length, lashes.length,
        "the double skin's transparent-list areas take the transparent entry");

    // On the V5 entries each consumer group the generic's spaceReflections key takes its row as MaterialSpaceReflection;
    // the shipped effects take none.
    const reflections = data.generic.spaceReflections.map(entry => Array.from(entry.value));
    assert.equal(shipped.filter(({ area }) => Reflection(area) !== null).length, 0, "the shipped effects take no reflection row");
    const reflecting = v5.filter(({ area }) => Reflection(area) !== null);
    for (let i = 0; i < reflecting.length; i++)
    {
        const value = Reflection(reflecting[i].area);
        assert.ok(reflections.some(entry => entry.every((x, j) => Math.fround(x) === value[j])), `${reflecting[i].path} takes a row's value`);
    }
    const skinRow = Array.from(data.generic.spaceReflections.find(entry => entry.name === "headSkinMeshes").value);
    assert.ok(reflecting.some(({ path, area }) => /\/cjs\/interior\/skinnedavatarbrdfsinglepassskin_(single|double)\.fx$/.test(path)
        && Reflection(area).every((x, j) => x === Math.fround(skinRow[j]))), "a skin entry's area takes the skin row");

    // The hair's transparent areas take a V5 hair entry, whose Depth technique puts them in the renderable's depth list
    // (space-interior-depth.test.js), once the entry has loaded.
    const hair = v5.filter(({ path, transparent }) => transparent && /\/cjs\/interior\/skinnedavatarhair[^/]*\.fx$/.test(path));
    assert.ok(hair.length > 0, "the hair's transparent areas take a V5 hair entry");
    const renderable = interior._characters[0];
    const depthHair = () =>
    {
        const list = new TriRenderBatchAccumulator().SetTriPoolAllocator(gpu.context.GetTriPoolAllocator());
        renderable.GetBatches(list, DEPTH, renderable.GetPerObjectData(list));
        return list.GetBatchCount() - OwnBatchCount(avatar, DEPTH, gpu.context);
    };
    for (let i = 0; i < 6000 && depthHair() < hair.length; i++) await Frame(gpu, scene, facing, ++frame);
    assert.equal(depthHair(), hair.length, `the depth list takes the ${hair.length} V5 hair areas of the transparent list`);
    SetEffectPathDefaults(null);

    // Removed, it is handed back the interior scene's inputs, and its controller builds the shipped effects again.
    RemoveAvatar(interior, avatar);
    assert.equal(avatar.sceneInputs, CjsAvatar.SceneInputs.SCENE_INPUTS_INTERIOR);
    frame = await DriveAvatar(gpu, avatar, facing, frame);
    assert.deepEqual(Areas(avatar).map(({ path }) => path), shipped.map(({ path }) => path), "back on the shipped effects");
    assert.equal(Areas(avatar).filter(({ area }) => Reflection(area) !== null).length, 0, "and on no reflection row");

    // In Carbon's interior scene, which hands nothing, it keeps them and builds nothing.
    const room = new Tr2InteriorScene();
    t.after(() => room.Destruct());
    room.AddDynamic(avatar);
    for (let i = 0; i < 3; i++)
    {
        gpu.device.OnTick(++frame * FRAME, frame * FRAME);
        room.Update(frame * FRAME, frame * FRAME);
    }
    assert.equal(avatar.sceneInputs, CjsAvatar.SceneInputs.SCENE_INPUTS_INTERIOR);
    assert.equal(doll.IsUpdatePending(), false, "an interior scene's avatar builds nothing again");
    assert.deepEqual(Areas(avatar).map(({ path }) => path), shipped.map(({ path }) => path), "an interior scene keeps the shipped effects");
});

test("a move between holders builds again only the slots of the steps that read the scene inputs", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const gpu = Device(t);
    const { avatar, doll } = await Braid(t, gpu);
    const facing = Camera([ 0, 1, 4 ], [ 0, 1, 0 ]);
    let frame = await DriveAvatar(gpu, avatar, facing, 0);

    // The steps that read the scene inputs build meshes (the body carriers, head and brow, the dependants, the garments
    // and the hair); every other slot holds none (the archetype, the bakes, the morph sources, the composed outputs).
    const names = doll.GetUpdateSlotNames();
    const before = new Map(names.map(name => [ name, doll.GetSlot(name) ]));
    const meshes = names.filter(name => before.get(name).built.some(item => BeClasses.DynamicCast(item, Tr2Mesh)));
    assert.ok(meshes.includes("hair") && !meshes.includes("skin") && !meshes.includes("archetype"));

    SetEffectPathDefaults({ platformName: "webgpu" });
    t.after(() => SetEffectPathDefaults(null));
    const interior = new CjsSpaceInterior();
    AddAvatar(interior, avatar);
    frame = await DriveAvatar(gpu, avatar, facing, frame);
    const rebuilt = names.filter(name => doll.GetSlot(name) !== before.get(name));
    assert.deepEqual(rebuilt, meshes, "the slots that build meshes are built again, and only those");
    assert.ok(names.length > rebuilt.length, "the bake, morph and composed-output slots are kept");

    // Back: the same slots again, the others still the first build's.
    const held = new Map(names.map(name => [ name, doll.GetSlot(name) ]));
    RemoveAvatar(interior, avatar);
    frame = await DriveAvatar(gpu, avatar, facing, frame);
    assert.deepEqual(names.filter(name => doll.GetSlot(name) !== held.get(name)), meshes, "a move back builds the same slots again");
    assert.ok(names.filter(name => !meshes.includes(name)).every(name => doll.GetSlot(name) === before.get(name)), "every other slot is the first build's");
});
