// Picking an avatar through the space scene: an avatar a `CjsSpaceInterior` holds in an
// `EveSpaceScene` is a candidate of the scene's pick in the default objectId framework.
//
// The stub AL runs no shader, so the test stops at what it can see: the objectId and areaId constants the picking walk
// sets for each of the avatar's batches, and that the bytes the space entries' Picking writes for them decode back to the
// avatar. The bytes are written here as custom/interior/SkinPicking.fxh computes them, which writes what the shipped
// res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth Picking writes: objectId + 1 and
// areaId + 1 as high and low bytes in red, green, blue and alpha of the BGRA8 target. That the stage writes those bytes
// is interior-avatar-picking-space-shipped.test.js's, on Dawn.
//
// The pointer framework is not tested: what it decodes is Carbon's CreatePickingOutput (Carbon/Picking.fxh), which
// neither the shipped space effects nor ours write, so its decode here would be of a value no shader writes.
//
// The interior hands the avatar V5 scene inputs, so its controller builds its areas on the catalogue's V5 entries and
// the pick draws their Picking. The stub resolves an entry to effect.dx11, where no build of it ships, so while the
// interior holds the avatar the entries resolve to their WebGPU builds, as a WebGPU host's do, and load.
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads the character content through
// tools-core's service and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510). Its setup is
// space-interior.test.js's.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, CjsSpaceInterior } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import {
    EveSceneViewCamera, EveSpaceScene, SetEffectPathDefaults, Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer,
    Tr2VariableStore, TriDevice, TriFrustum, TriProjection, TriView, TriViewport, trinity
} from "../../../npm/dist/trinity/index.js";
import { ALResult, Tr2ReadbackAL, Tr2RenderContextALStub, Tr2TextureAL } from "../../../npm/dist/trinityal/index.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import { vec3 } from "../../../npm/dist/global/math/vec3.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";
import { AddAvatar } from "./spaceInteriorFakes.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;
const skip = resources.skip ?? false;

const SECOND = 10000000;

/** Blue ticks per frame, at 30 frames a second. */
const FRAME = SECOND / 30;

/** The viewport's size, and the camera: in front of the avatar, which stands at the origin facing +z. */
const SIZE = 64;
const EYE = [ 0, 1, 4 ];
const TARGET = [ 0, 1, 0 ];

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
 * Carbon's stub backend on the main-thread context and a device holding one `Tr2RenderJobs`.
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
    al.CreateDevice({ mode: { width: SIZE, height: SIZE } });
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
 * The camera at EYE looking at TARGET, y up: its view and projection, and the frustum the space scene is stamped with.
 * @returns {{ view: mat4, projection: mat4, frustum: TriFrustum }}
 */
function Camera()
{
    const view = mat4.lookAt(mat4.create(), EYE, TARGET, [ 0, 1, 0 ]);
    const projection = mat4.perspectiveZO(mat4.create(), 0.9, 1, 0.1, 100);
    const viewport = TriViewport.from({ x: 0, y: 0, width: SIZE, height: SIZE });
    const frustum = new TriFrustum();
    frustum.DeriveFrustum(view, vec3.fromValues(EYE[0], EYE[1], EYE[2]), projection, viewport);
    return { view, projection, frustum, sceneCamera: EveSceneViewCamera.create__Camera(view, projection, viewport) };
}

/**
 * The same camera as a pick takes it: projection, view and viewport.
 * @returns {[TriProjection, TriView, TriViewport]}
 */
function PickCamera()
{
    const projection = new TriProjection(), view = new TriView(), viewport = TriViewport.from({ x: 0, y: 0, width: SIZE, height: SIZE });
    projection.PerspectiveFov(0.9, 1, 0.1, 100);
    view.SetLookAtPosition(EYE, TARGET, [ 0, 1, 0 ]);
    return [ projection, view, viewport ];
}

/**
 * One device tick and one frame of the render jobs, which compose the doll.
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
 * One frame of a space driver's drive: the camera on the renderer, the frustum stamped, the scene's update and
 * visibility, then the render jobs and the present, which finishes the device's frame so the next frame's scene update
 * runs (it runs once per frame, EveSpaceScene.cpp:472-478).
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
 * The default male, its first doll good and composed before any scene draws it.
 * @param {import("node:test").TestContext} t The test.
 * @param {{ device: TriDevice, context: object, jobs: Tr2RenderJobs }} gpu The device, context and render jobs.
 * @returns {Promise<object>} The avatar, ended after the test.
 */
async function LoadAvatar(t, gpu)
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    const controller = new CjsAvatarController();
    controller.SetFactory(factory);

    const avatar = await controller.LoadDefault("male");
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
    return avatar;
}

/**
 * What the space entries' Picking writes into the objectId framework's BGRA8 target, as bytes in memory order (blue,
 * green, red, alpha): objectId + 1 in red (high byte) and green (low), areaId + 1 in blue (high) and alpha (low).
 * @param {number} objectId The objectId constant.
 * @param {number} areaId The areaId constant.
 * @returns {number[]} The four bytes.
 */
function SpacePickingBytes(objectId, areaId)
{
    const object = objectId + 1, area = areaId + 1;
    return [ Math.floor(area / 256), object % 256, Math.floor(object / 256), area % 256 ];
}

/**
 * The avatar in an interior in a scene, in front of the camera, its doll built and drawn.
 * @param {import("node:test").TestContext} t The test.
 * @returns {Promise<{ gpu: object, scene: EveSpaceScene, avatar: object }>}
 */
async function HeldAvatar(t)
{
    await Content(t);
    const gpu = Device(t);
    const avatar = await LoadAvatar(t, gpu);
    const doll = avatar.GetFrontDoll();
    const scene = new EveSpaceScene();
    t.after(() => scene.Destruct());
    SetEffectPathDefaults({ platformName: "webgpu" });
    t.after(() => SetEffectPathDefaults(null));
    const interior = new CjsSpaceInterior();
    AddAvatar(interior, avatar);
    assert.equal(scene.objects.Append(interior), true);

    // The controller builds the routed slots on the V5 entries; the pick waits for them to load.
    const camera = Camera();
    let frame = 0;
    for (let i = 0; i < 12000 && (frame === 0 || doll.IsUpdatePending()); i++) await Frame(gpu, scene, camera, ++frame);
    assert.equal(doll.IsUpdatePending(), false, "the doll's build is in");
    const effects = () => avatar.visualModel.meshes.flatMap(mesh => mesh.GetAllAreas()).map(area => area.effect).filter(effect => effect !== null);
    assert.ok(effects().some(effect => effect.effectFilePath.includes("/cjs/interior/")), "the areas draw V5 entries");
    for (let i = 0; i < 12000 && !effects().every(effect => effect.IsGood()); i++) await Frame(gpu, scene, camera, ++frame);
    assert.ok(effects().every(effect => effect.IsGood()), "every effect has loaded");
    await Frame(gpu, scene, camera, ++frame);
    return { gpu, scene, avatar };
}

/**
 * Picks the centre pixel, recording the constants the walk sets for each batch it draws, and reading back the bytes
 * the space entries' Picking writes for the batch `choose` names, the last drawn by default.
 * @param {import("node:test").TestContext} t The test.
 * @param {{ gpu: object, scene: EveSpaceScene }} held The scene.
 * @param {(drawn: object[]) => object} [choose] The drawn batch whose bytes the readback returns.
 * @returns {Promise<{ picked: Array, drawn: object[] }>} The pick's result (object, area, extra) and each batch drawn.
 */
async function Pick(t, { gpu, scene }, choose = drawn => drawn.at(-1))
{
    const store = Tr2VariableStore.globalStore(), drawn = [];
    const value = name => store.FindLocalVariable(name).GetValue();
    const submit = gpu.context.SubmitGeometry;
    const submitted = t.mock.method(gpu.context, "SubmitGeometry", function(batch)
    {
        drawn.push({ objectData: batch.objectData, material: batch.material, objectId: value("objectId"), areaId: value("areaId") });
        return submit.call(this, batch);
    });
    const readback = t.mock.method(Tr2TextureAL.prototype, "CreateReadback", () =>
    {
        const last = choose(drawn);
        const data = Uint8Array.from([ ...SpacePickingBytes(last.objectId, last.areaId), ...new Array(12).fill(0) ]);
        const mapped = () => ({ result: ALResult.S_OK, data, pitch: 16 });
        return new Tr2ReadbackAL({ implementation: { IsReady: () => true, IsValid: () => true, Map: mapped, Destroy() {} } });
    });

    const picked = await scene.PickObjectAndExtraData(SIZE / 2, SIZE / 2, ...PickCamera());
    submitted.mock.restore();
    readback.mock.restore();
    return { picked, drawn };
}

test("the avatar's batches carry its candidate index, and the space Picking's bytes for them decode to the avatar", { skip, timeout: 3600000 }, async t =>
{
    const held = await HeldAvatar(t);
    const { picked, drawn } = await Pick(t, held);

    assert.ok(drawn.length > 0, "the walk drew the avatar's Picking batches");
    for (const batch of drawn)
    {
        assert.equal(batch.objectData.GetUserData(), 0, "the avatar is the pick's only candidate");
        assert.equal(batch.objectId, 0, "objectId is the candidate's index");
    }
    assert.equal(picked[0], held.avatar, "decoded: the avatar");
    assert.equal(picked[2], 0, "decoded: no extra data");

    // The walk sets areaId to each batch's picking data. Carbon's skinned batches carry none: its free
    // CreateGeometryBatch sets none (Tr2MeshBase.cpp:341-375), Tr2IntSkinnedObject::GetBatches adds none
    // (Tr2IntSkinnedObject.cpp:308-310), and only Tr2MeshBase::GetBatches sets it (Tr2MeshBase.cpp:414). Ours previously
    // set it in the shared CreateGeometryBatch; now Tr2MeshBase.GetBatches owns it, matching Carbon.
    await t.test("areaId is Carbon's 0 for every batch and in the decode", () =>
    {
        assert.deepEqual(drawn.map(batch => batch.areaId), new Array(drawn.length).fill(0), "each batch's areaId");
        assert.equal(picked[1], 0, "decoded: the area");
    });

    // An opaque pick takes the decal list too, as EveChildMesh's (EveChildMesh.cpp:935-939), so the head picks.
    await t.test("a pick on a decal-list area, the head, decodes to the avatar", async () =>
    {
        const decals = new Set(held.avatar.visualModel.meshes.flatMap(mesh => mesh.decalAreas.map(area => area.GetMaterialInterface())));
        assert.ok(decals.size > 0, "the avatar has decal-list areas");
        const onDecal = await Pick(t, held, list => list.findLast(batch => decals.has(batch.material)));
        assert.ok(onDecal.drawn.some(batch => decals.has(batch.material)), "the walk drew the decal-list areas");
        assert.equal(onDecal.picked[0], held.avatar, "decoded: the avatar");
    });
});
