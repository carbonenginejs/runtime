// Characters in a space scene: `CjsSpaceInterior` is an `IEveSpaceObject2` an
// `EveSpaceScene` holds in `objects`. It updates the avatars it holds as the interior scene does, culls them against the
// space scene's frustum, and hands the scene one renderable per visible avatar, so the space batch lists
// (`createSpaceSceneDriver`'s) collect their batches. That renderable commits the avatar's transparent batches in
// reverse, the Incarna order.
//
// The interior hands its avatars V5 scene inputs, so each area draws its catalogue's V5 entry (transparent-list areas
// the transparent one), and the V5 hair's Depth technique puts its transparent areas in the depth list. Not tested
// here: cells, which wait for our own cell class.
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the avatar test reads the character content
// through tools-core's service and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510). Its
// setup is part-failure.test.js's.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatar, CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, CjsAvatarPart, CjsSpaceInterior, Tr2InteriorScene } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import {
    EveSpaceScene, SetEffectPathDefaults, Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, TriFrustum, TriViewport, trinity
} from "../../../npm/dist/trinity/index.js";
import { TriRenderBatchAccumulator } from "../../../npm/dist/trinity/core/batch/TriRenderBatch/TriRenderBatchAccumulator.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { createSpaceSceneDriver } from "../../../npm/dist/core/scene/createSpaceSceneDriver.js";
import { TriBatchType } from "../../../npm/dist/global/consts/graphics/index.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import { vec3 } from "../../../npm/dist/global/math/vec3.js";
import { vec4 } from "../../../npm/dist/global/math/vec4.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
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
    const viewport = new TriViewport();
    viewport.__init__(0, 0, 64, 64);
    const frustum = new TriFrustum();
    frustum.DeriveFrustum(view, vec3.fromValues(eye[0], eye[1], eye[2]), projection, viewport);
    return { view, projection, frustum };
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
    Tr2Renderer.SetProjectionTransform(camera.projection);
    scene.StampFrameContext({ frustum: camera.frustum });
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
 */
function OwnBatchCount(avatar, batchType, context)
{
    const accumulator = new TriRenderBatchAccumulator().SetTriPoolAllocator(context.GetTriPoolAllocator());
    avatar.GetBatches(accumulator, batchType, avatar.GetPerObjectData(accumulator));
    return accumulator.GetBatchCount();
}

test("an EveSpaceScene takes the interior in its objects; empty, it sits at the origin with no box", t =>
{
    const scene = new EveSpaceScene();
    t.after(() => scene.Destruct());
    const interior = new CjsSpaceInterior();

    assert.equal(scene.objects.Append(interior), true, "admitted as an IEveSpaceObject2");
    assert.equal(scene.objects[0], interior);

    const transform = mat4.fromTranslation(mat4.create(), [ 1, 2, 3 ]);
    interior.GetLocalToWorldTransform(transform);
    assert.deepEqual(Array.from(transform), Array.from(mat4.create()), "the identity");
    assert.equal(interior.GetBoundingSphere(vec4.create()), false);
    assert.equal(interior.GetLocalBoundingBox(vec3.create(), vec3.create()), false);
    const centre = vec3.fromValues(1, 2, 3);
    interior.GetModelCenterWorldPosition(centre);
    assert.deepEqual(Array.from(centre), [ 0, 0, 0 ]);
    assert.deepEqual(interior.GetRenderables__Impostors([], null), []);
});

test("an avatar in the interior draws in the space scene's batch lists while in the frustum, and leaves them when culled or removed", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const gpu = Device(t);
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    const controller = new CjsAvatarController();
    controller.SetFactory(factory);

    const avatar = await controller.LoadDefault("male");
    t.after(() => avatar.Destruct());
    const scene = new EveSpaceScene();
    t.after(() => scene.Destruct());
    const driver = createSpaceSceneDriver();
    driver.scene = scene;
    const batchManager = driver.GetBatchManager();

    // The first doll good and composed before the scene draws (part-failure.test.js's order).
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

    const interior = new CjsSpaceInterior();
    interior.AddDynamic(avatar);
    interior.AddDynamic(avatar);
    assert.deepEqual(Array.from(interior.dynamics), [ avatar ], "a dynamic is held once");
    // The interior hands the avatar V5 inputs; this test checks the batch lists, on the shipped effects, as the stub
    // resolves the V5 entries to effect.dx11, where no build of them ships (the next test checks the routing).
    avatar.sceneInputs = CjsAvatar.SceneInputs.SCENE_INPUTS_INTERIOR;
    assert.equal(scene.objects.Append(interior), true);

    // In front of the avatar, which stands at the origin facing +z, about two metres tall.
    const facing = Camera([ 0, 1, 4 ], [ 0, 1, 0 ]);
    let frame = 0;
    for (let i = 0; i < 12000 && (frame === 0 || doll.IsUpdatePending()); i++) await Frame(gpu, scene, facing, ++frame);
    assert.equal(doll.IsUpdatePending(), false, "the doll's build is in");

    await Frame(gpu, scene, facing, ++frame);
    const renderables = scene.GetRenderables([], gpu.context);
    const renderable = interior.renderables[0];
    assert.equal(interior.renderables.length, 1, "one renderable per dynamic");
    assert.deepEqual(renderables, [ renderable ], "the interior hands the scene the avatar's renderable, not the avatar");
    assert.equal(renderable.dynamic, avatar);

    // The renderable commits the avatar's opaque batches in the avatar's order and its transparent batches reversed,
    // the Incarna order (Tr2InteriorScene.cpp:609-632). A batch's area is its material and index range.
    const order = (draw, batchType) =>
    {
        const accumulator = new TriRenderBatchAccumulator().SetTriPoolAllocator(gpu.context.GetTriPoolAllocator());
        draw.GetBatches(accumulator, batchType, draw.GetPerObjectData(accumulator));
        return accumulator.GetBatches().map(batch => [ batch.material, batch.startIndexLocation ]);
    };
    const same = (a, b) => a.length === b.length && a.every(([ material, start ], i) => material === b[i][0] && start === b[i][1]);
    const ownTransparent = order(avatar, TRANSPARENT), viaTransparent = order(renderable, TRANSPARENT);
    assert.ok(ownTransparent.length > 1 && !same(ownTransparent, ownTransparent.toReversed()), "the order is observable");
    assert.ok(same(viaTransparent, ownTransparent.toReversed()), "transparent batches reversed");
    assert.ok(same(order(renderable, OPAQUE), order(avatar, OPAQUE)), "opaque batches in the avatar's order");

    const map = batchManager.Collect(renderables, undefined, gpu.context);
    const opaque = OwnBatchCount(avatar, OPAQUE, gpu.context);
    assert.ok(opaque > 0, "the avatar has opaque batches");
    assert.equal(map.GetAccumulator(OPAQUE).GetBatchCount(), opaque, "the space OPAQUE list holds the avatar's");
    assert.equal(avatar.HasTransparentBatches(), true, "the default male's hair is transparent");
    const transparent = OwnBatchCount(avatar, TRANSPARENT, gpu.context);
    assert.ok(transparent > 0);
    assert.equal(map.GetAccumulator(TRANSPARENT).GetBatchCount(), transparent, "the space TRANSPARENT list holds the avatar's");
    // The depth list: the avatar's own depth batches, and its transparent batches whose effect has a Depth technique.
    const ownTransparentBatches = new TriRenderBatchAccumulator().SetTriPoolAllocator(gpu.context.GetTriPoolAllocator());
    avatar.GetBatches(ownTransparentBatches, TRANSPARENT, avatar.GetPerObjectData(ownTransparentBatches));
    const withDepth = ownTransparentBatches.GetBatches().filter(batch => batch.shader.GetTechniqueIndex("Depth") >= 0).length;
    const depthList = new TriRenderBatchAccumulator().SetTriPoolAllocator(gpu.context.GetTriPoolAllocator());
    renderable.GetBatches(depthList, DEPTH, renderable.GetPerObjectData(depthList));
    assert.equal(depthList.GetBatchCount(), OwnBatchCount(avatar, DEPTH, gpu.context) + withDepth,
        `the renderable's DEPTH list holds the avatar's depth batches and its ${withDepth} Depth-technique transparents`);

    // The interior's box is the avatar's.
    const min = vec3.create(), max = vec3.create(), avatarMin = vec3.create(), avatarMax = vec3.create();
    assert.equal(avatar.GetWorldBoundingBox(avatarMin, avatarMax), true);
    assert.equal(interior.GetLocalBoundingBox(min, max), true);
    assert.deepEqual([ ...min, ...max ], [ ...avatarMin, ...avatarMax ]);

    // Looking away, the avatar is outside the frustum: no renderables, and the space lists hold none of its batches.
    const away = Camera([ 0, 1, 4 ], [ 0, 1, 8 ]);
    await Frame(gpu, scene, away, ++frame);
    assert.deepEqual(interior.GetRenderables__Impostors([], null), [], "culled");
    const culled = batchManager.Collect(scene.GetRenderables([], gpu.context), undefined, gpu.context);
    assert.equal(culled.GetAccumulator(OPAQUE).GetBatchCount(), 0);

    // Removed, it is gone though the camera faces it again.
    interior.RemoveDynamic(avatar);
    assert.equal(interior.dynamics.length, 0);
    assert.equal(interior.renderables.length, 0, "its renderable is dropped with it");
    assert.equal(renderable.dynamic, null, "and unbound");
    await Frame(gpu, scene, facing, ++frame);
    assert.deepEqual(scene.GetRenderables([], gpu.context), []);
});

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

test("in the interior an avatar draws each area on its V5 entry, transparent-list areas on the transparent one; removed or in an interior scene, on the shipped effects", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const gpu = Device(t);
    const mgr = new CjsAvatarDataMgr();
    const data = CjsAvatarDataMgr.shippedData();
    assert.equal(mgr.SetData(data), true);
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    const controller = new CjsAvatarController();
    controller.SetFactory(factory);

    // The female in hair_braidedbun_02, whose main hair mesh draws in the transparent list (hair-area-batches-build.test.js).
    const definition = factory.ReadDefault("female");
    await factory.LoadOptionData("female", "hair");
    definition.SetPart("hair", CjsAvatarPart.from({ enabled: true, option: "hair_braidedbun_02" }));
    const avatar = await controller.LoadValues(definition.GetValues());
    t.after(() => avatar.Destruct());
    const scene = new EveSpaceScene();
    t.after(() => scene.Destruct());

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

    // Built and not yet held, the avatar draws what its build gave each area: the shipped effects.
    const facing = Camera([ 0, 1, 4 ], [ 0, 1, 0 ]);
    let frame = 0;
    assert.equal(avatar.sceneInputs, CjsAvatar.SceneInputs.SCENE_INPUTS_INTERIOR, "the interior scene's inputs by default");
    for (let i = 0; i < 12000 && (frame === 0 || doll.IsUpdatePending()); i++) await Frame(gpu, scene, facing, ++frame);
    const shipped = Areas(avatar);
    const rows = data.generic.v5Effects;
    assert.equal(rows.length, 12, "a V5 row for each shipped character effect with a V5 entry");
    const row = path => rows.find(entry => entry.effect === path.toLowerCase());
    assert.ok(shipped.filter(({ path }) => row(path) !== undefined).length > 0, "the avatar draws effects the V5 rows key");
    const doubleSkin = "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double.fx";
    const lashes = shipped.filter(({ path, transparent }) => transparent && path.toLowerCase() === doubleSkin);
    assert.ok(lashes.length > 0, "the double skin draws areas in the transparent list (lashes, brows, eye shadow)");
    assert.ok(shipped.some(({ path, transparent }) => !transparent && path.toLowerCase() === doubleSkin), "and areas outside it");

    // Held by the interior, which hands it V5 inputs: each routed area on its row's entry for its list. The stub
    // resolves an entry to effect.dx11, where no build of it ships, so while the interior holds the avatar the entries
    // resolve to their WebGPU builds, as a WebGPU host's do, and load.
    SetEffectPathDefaults({ platformName: "webgpu" });
    t.after(() => SetEffectPathDefaults(null));
    const interior = new CjsSpaceInterior();
    interior.AddDynamic(avatar);
    assert.equal(avatar.sceneInputs, CjsAvatar.SceneInputs.SCENE_INPUTS_V5, "the interior hands the avatar V5 inputs");
    assert.equal(scene.objects.Append(interior), true);
    await Frame(gpu, scene, facing, ++frame);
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

    // The hair's transparent areas take a V5 hair entry, whose Depth technique puts them in the renderable's depth list
    // (space-interior-depth.test.js), once the entry has loaded.
    const hair = v5.filter(({ path, transparent }) => transparent && /\/cjs\/interior\/skinnedavatarhair[^/]*\.fx$/.test(path));
    assert.ok(hair.length > 0, "the hair's transparent areas take a V5 hair entry");
    const renderable = interior.renderables[0];
    const depthHair = () =>
    {
        const list = new TriRenderBatchAccumulator().SetTriPoolAllocator(gpu.context.GetTriPoolAllocator());
        renderable.GetBatches(list, DEPTH, renderable.GetPerObjectData(list));
        return list.GetBatchCount() - OwnBatchCount(avatar, DEPTH, gpu.context);
    };
    for (let i = 0; i < 6000 && depthHair() < hair.length; i++) await Frame(gpu, scene, facing, ++frame);
    assert.equal(depthHair(), hair.length, `the depth list takes the ${hair.length} V5 hair areas of the transparent list`);
    SetEffectPathDefaults(null);

    // Removed, it is handed back the interior scene's inputs and draws the shipped effects again.
    interior.RemoveDynamic(avatar);
    assert.equal(avatar.sceneInputs, CjsAvatar.SceneInputs.SCENE_INPUTS_INTERIOR);
    avatar.PrePhysicsUpdate(++frame * FRAME);
    assert.deepEqual(Areas(avatar).map(({ path }) => path), shipped.map(({ path }) => path), "back on the shipped effects");

    // In Carbon's interior scene, which hands nothing, it keeps them.
    const room = new Tr2InteriorScene();
    t.after(() => room.Destruct());
    room.AddDynamic(avatar);
    for (let i = 0; i < 3; i++)
    {
        gpu.device.OnTick(++frame * FRAME, frame * FRAME);
        room.Update(frame * FRAME, frame * FRAME);
    }
    assert.equal(avatar.sceneInputs, CjsAvatar.SceneInputs.SCENE_INPUTS_INTERIOR);
    assert.deepEqual(Areas(avatar).map(({ path }) => path), shipped.map(({ path }) => path), "an interior scene keeps the shipped effects");
});
