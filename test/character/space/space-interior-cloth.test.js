// A space interior's cloth: it makes a cloth scene, as Tr2InteriorScene made its APEX scene, hands it to each dynamic as
// it enters (retried while the dynamic is not ready) and at each post-physics update, steps it after the dynamics, and
// takes a removed dynamic out of it (Tr2InteriorScene.cpp:995-1046, :430-447; Interior/Tr2InteriorScene.cpp:174-178,
// 395-398 at trinity dbc510a98~1). Each dynamic's renderable commits the garments in the lists Tr2IntSkinnedObject
// gathered them in (Interior/Tr2IntSkinnedObject.cpp:236-246 at trinity dbc510a98~1), each area in the space pair the
// V5 entries read, skinned with the garment's helper joints.
//
// The renderable uploads each garment's helper joints into the space scene's bone ring once an update, through a ring
// cursor it keeps for the garment, and each cloth area's vertex block carries this frame's and last frame's offsets, as
// EveChildMesh uploads its bones and writes its offsets (Eve/SpaceObject/Children/EveChildMesh.cpp:896-900, :976); on a
// backend with a bone block the area takes the joints as that block and both offsets are 0.
//
// GPU-free: the dynamics, their models and the garments are stand-ins (spaceInteriorFakes.js); the interior, the cloth
// scene, the renderable, its per-object data and the bone ring are the real classes, on the stub backend.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsCharacterClothScene, CjsSpaceInterior, Tr2ClothingActor } from "../../../npm/dist/character/index.js";
import { CjsSpaceInteriorDynamicRenderable } from "../../../npm/dist/character/space/CjsSpaceInteriorDynamicRenderable.js";
import { CjsSpaceInteriorPerObjectData } from "../../../npm/dist/character/space/CjsSpaceInteriorPerObjectData.js";
import { ITr2InteriorDynamic } from "../../../npm/dist/character/trinity/interior/ITr2InteriorDynamic.js";
import { meta } from "../../../npm/dist/blue/exposure/index.js";
import { TriRenderBatchAccumulator } from "../../../npm/dist/trinity/core/batch/TriRenderBatch/TriRenderBatchAccumulator.js";
import { TriBatchType } from "../../../npm/dist/global/consts/graphics/index.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import { Tr2RingBuffer } from "../../../npm/dist/trinity/core/device/Tr2RingBuffer/Tr2RingBuffer.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../../npm/dist/trinity/core/context/Tr2RenderContext.js";
import { Area, Buffers, Dynamic, Mesh, Palette } from "./spaceInteriorFakes.js";

const TICKS = 10000000;
const { TRIBATCHTYPE_OPAQUE: OPAQUE, TRIBATCHTYPE_DECAL: DECAL, TRIBATCHTYPE_DECAL_PREPASS: PREPASS, TRIBATCHTYPE_TRANSPARENT: TRANSPARENT,
  TRIBATCHTYPE_DEPTH: DEPTH, TRIBATCHTYPE_DEPTHNORMAL: DEPTHNORMAL } = TriBatchType;
const { JOINTS_LAST, BONE_OFFSETS } = CjsSpaceInteriorPerObjectData;
const VS = 0, VS_BIT = 1;

/** A stand-in dynamic class, so the interior's `dynamics` list admits its instances. */
class StandInDynamic extends ITr2InteriorDynamic {}
meta.define({ name: "SpaceInteriorClothStandInDynamic", inherit: [ ITr2InteriorDynamic ], interfaces: [ ITr2InteriorDynamic ] })(StandInDynamic);

/**
 * A stand-in dynamic the interior can hold and update, with the given doors.
 * @param {object} doors Its AddToScene, RemoveFromScene and update methods.
 * @returns {StandInDynamic}
 */
function Updatable(doors)
{
  return Object.assign(new StandInDynamic(), Dynamic([ Mesh({ [OPAQUE]: [ Area("body", { mapping: Uint32Array.of(0) }) ] }) ]),
    { PrePhysicsUpdate() {}, PostPhysicsUpdate() {} }, doors);
}

/** An effect whose shader has loaded, which the depth lists ask for. */
const LoadedEffect = () => ({ GetShaderStateInterface: () => ({}) });

test("the space interior hands its cloth scene to a dynamic as it enters and until it is ready, and at each post-physics update, then steps it", t =>
{
  const interior = new CjsSpaceInterior();
  assert.equal(interior.clothScene.constructor, CjsCharacterClothScene, "made with the interior (cpp:174-178 at dbc510a98~1)");
  const clothScene = interior.clothScene, order = [];
  let ready = false;
  const dynamic = Updatable({
    AddToScene: given => { order.push([ "add", given ]); return ready; },
    PrePhysicsUpdate: () => order.push([ "pre" ]),
    PostPhysicsUpdate: (time, given) => order.push([ "post", time, given ])
  });
  t.mock.method(clothScene, "PostUpdate", time => order.push([ "step", time ]));

  interior.AddDynamic(dynamic);
  interior.UpdateSyncronous({ GetTime: () => 2 * TICKS });
  ready = true;
  interior.UpdateSyncronous({ GetTime: () => 3 * TICKS });
  interior.UpdateSyncronous({ GetTime: () => 4 * TICKS });

  assert.deepEqual(order, [
    [ "add", clothScene ],
    [ "add", clothScene ], [ "pre" ], [ "post", 2 * TICKS, clothScene ], [ "step", 2 * TICKS ],
    [ "add", clothScene ], [ "pre" ], [ "post", 3 * TICKS, clothScene ], [ "step", 3 * TICKS ],
    [ "pre" ], [ "post", 4 * TICKS, clothScene ], [ "step", 4 * TICKS ]
  ], "not ready at AddDynamic, still not at the first update, in at the second, and not asked again");
});

test("RemoveDynamic takes the dynamic out of the cloth scene and the pending-load list", () =>
{
  const interior = new CjsSpaceInterior(), calls = [];
  const waiting = Updatable({ AddToScene: () => false, RemoveFromScene: () => calls.push("out") });
  interior.AddDynamic(waiting);
  interior.RemoveDynamic(waiting);
  assert.deepEqual(calls, [ "out" ]);

  waiting.AddToScene = () => { calls.push("retried"); return false; };
  interior.UpdateSyncronous({ GetTime: () => TICKS });
  assert.deepEqual(calls, [ "out" ], "its update no longer retries it");
});

test("a renderable commits its dynamic's garments in the decal, decal pre-pass, transparent, depth and depth-normal lists, in the space pair", t =>
{
  const joints = Palette(60, 1);
  const actor = new Tr2ClothingActor();
  actor.depthEffect = LoadedEffect();
  const garment = { mesh: Mesh({ [OPAQUE]: [ Area("skirt") ], [DEPTH]: [ Area("skirt depth") ], [DEPTHNORMAL]: [ Area("skirt normal") ] }), joints };
  t.mock.method(actor, "GetApexRenderable", () => garment);
  const dynamic = Dynamic([ Mesh({ [OPAQUE]: [ Area("body", { mapping: Uint32Array.of(0) }) ], [DECAL]: [ Area("head", { mapping: Uint32Array.of(0) }) ] }) ]);
  dynamic.clothMeshes = [ actor ];
  const renderable = new CjsSpaceInteriorDynamicRenderable();
  renderable.InitializeRenderable(null, dynamic);
  renderable.UpdateSyncronous(null, { localToWorldTransform: mat4.create() });

  const Collect = batchType =>
  {
    const accumulator = new TriRenderBatchAccumulator();
    renderable.GetBatches(accumulator, batchType, renderable.GetPerObjectData(accumulator));
    return accumulator.GetBatches();
  };
  const Labels = batchType => Collect(batchType).map(batch => batch.shader.label);
  assert.deepEqual(Labels(OPAQUE), [ "body" ], "not the opaque list");
  assert.deepEqual(Labels(DECAL), [ "head", "skirt" ], "the garment's opaque areas in the decal list");
  assert.deepEqual(Labels(PREPASS), [ "skirt" ]);
  assert.deepEqual(Labels(TRANSPARENT), [], "a garment off the transparent list");
  assert.deepEqual(Labels(DEPTH), [ "skirt depth" ]);
  assert.deepEqual(Labels(DEPTHNORMAL), [], "no depth-normal effect");

  // The skirt's vertex block holds the 60 helper joints, for this frame and the last.
  const skirt = Collect(DECAL).find(batch => batch.shader.label === "skirt");
  const { buffers, context, floats } = Buffers();
  skirt.objectData.SetPerObjectDataToDevice(buffers, VS_BIT, context);
  const block = floats(VS);
  assert.deepEqual(Array.from(block.subarray(0, joints.length)), Array.from(joints));
  assert.deepEqual(Array.from(block.subarray(JOINTS_LAST, JOINTS_LAST + joints.length)), Array.from(joints));

  dynamic.lod.IsSimulatingCloth = () => false;
  assert.deepEqual(Labels(DECAL), [ "head" ], "above the cloth LOD the garments are not drawn");
});

/**
 * A renderable drawing a dynamic with a body area and one simulated garment, a decal-list skirt with a depth area,
 * whose helper joints are the array given.
 * @param {object} t The test context.
 * @param {Float32Array} joints The garment's helper joints, twelve floats each.
 * @returns {CjsSpaceInteriorDynamicRenderable}
 */
function ClothRenderable(t, joints)
{
  const actor = new Tr2ClothingActor();
  actor.depthEffect = LoadedEffect();
  const garment = { mesh: Mesh({ [OPAQUE]: [ Area("skirt") ], [DEPTH]: [ Area("skirt depth") ] }), joints };
  t.mock.method(actor, "GetApexRenderable", () => garment);
  const dynamic = Dynamic([ Mesh({ [OPAQUE]: [ Area("body", { mapping: Uint32Array.of(0) }) ] }) ]);
  dynamic.clothMeshes = [ actor ];
  const renderable = new CjsSpaceInteriorDynamicRenderable();
  renderable.InitializeRenderable(null, dynamic);
  return renderable;
}

/**
 * The batches a renderable commits in one list, each with its per-area data.
 * @param {CjsSpaceInteriorDynamicRenderable} renderable The renderable.
 * @param {number} batchType The list.
 * @returns {Tr2RenderBatch[]}
 */
function Commit(renderable, batchType)
{
  const accumulator = new TriRenderBatchAccumulator();
  renderable.GetBatches(accumulator, batchType, renderable.GetPerObjectData(accumulator));
  return accumulator.GetBatches();
}

/**
 * The bone ring offsets one batch's vertex block carries, register 211's x, y and z.
 * @param {Tr2RenderBatch} batch The batch.
 * @returns {number[]}
 */
function BoneOffsets(batch)
{
  const { buffers, context, floats } = Buffers();
  batch.objectData.SetPerObjectDataToDevice(buffers, VS_BIT, context);
  return Array.from(floats(VS).subarray(BONE_OFFSETS, BONE_OFFSETS + 3));
}

/**
 * The rows of the bone ring from an offset, as floats.
 * @param {Tr2RingBuffer} ring The ring.
 * @param {number} offset The first row.
 * @param {number} count The rows.
 * @returns {number[]}
 */
function RingRows(ring, offset, count)
{
  return Array.from(new Float32Array(ring._mirror.slice(offset * 48, (offset + count) * 48).buffer));
}

test("a renderable uploads each garment's helper joints into the bone ring once an update, and its cloth areas carry this frame's and last frame's offsets", t =>
{
  const ring = Tr2RingBuffer.GetInstance("Float4x3", 48, Tr2RenderContext_GetMainThreadRenderContext());
  const upload = t.mock.method(ring, "UploadTransforms");
  const joints = Palette(60, 1), first = Palette(60, 1), second = Palette(60, 5000), third = Palette(60, 9000);
  const renderable = ClothRenderable(t, joints), params = { localToWorldTransform: mat4.create() };

  // Frame 1: one upload, whatever the lists committed; last frame's rows are this frame's.
  renderable.UpdateSyncronous(null, params);
  assert.equal(upload.mock.callCount(), 1);
  const decal = Commit(renderable, DECAL), depth = Commit(renderable, DEPTH), body = Commit(renderable, OPAQUE);
  Commit(renderable, PREPASS);
  assert.equal(upload.mock.callCount(), 1, "the lists commit the update's offsets and upload nothing");
  const [ offset1 ] = BoneOffsets(decal[0]);
  assert.deepEqual(BoneOffsets(decal[0]), [ offset1, offset1, 60 ], "this frame's offset, last frame's the same on the first frame, and the count");
  assert.deepEqual(BoneOffsets(depth[0]), [ offset1, offset1, 60 ], "every list of the frame the same");
  assert.deepEqual(RingRows(ring, offset1, 60), Array.from(first), "the ring's rows are the joints");
  assert.deepEqual(BoneOffsets(body[0]), [ 0, 0, 0 ], "a model area carries no offsets, after a cloth area's upload too");

  // Frame 2: the solver rewrites the joints in place; last frame's offset is frame 1's, whose rows are kept.
  joints.set(second);
  renderable.UpdateSyncronous(null, params);
  assert.equal(upload.mock.callCount(), 2);
  const [ offset2 ] = BoneOffsets(Commit(renderable, DECAL)[0]);
  assert.notEqual(offset2, offset1);
  assert.deepEqual(BoneOffsets(Commit(renderable, DECAL)[0]), [ offset2, offset1, 60 ]);
  assert.deepEqual(RingRows(ring, offset2, 60), Array.from(second));
  assert.deepEqual(RingRows(ring, offset1, 60), Array.from(first), "last frame's rows are last frame's joints");

  // Frame 3: the offsets advance again.
  joints.set(third);
  renderable.UpdateSyncronous(null, params);
  const [ offset3 ] = BoneOffsets(Commit(renderable, DEPTH)[0]);
  assert.deepEqual(BoneOffsets(Commit(renderable, DEPTH)[0]), [ offset3, offset2, 60 ]);
  assert.deepEqual(RingRows(ring, offset3, 60), Array.from(third));
  assert.deepEqual(RingRows(ring, offset2, 60), Array.from(second));
});

test("a garment not made yet uploads nothing and is not drawn", t =>
{
  const ring = Tr2RingBuffer.GetInstance("Float4x3", 48, Tr2RenderContext_GetMainThreadRenderContext());
  const upload = t.mock.method(ring, "UploadTransforms");
  const actor = new Tr2ClothingActor();
  const dynamic = Dynamic([ Mesh({ [OPAQUE]: [ Area("body", { mapping: Uint32Array.of(0) }) ] }) ]);
  dynamic.clothMeshes = [ actor ];
  const renderable = new CjsSpaceInteriorDynamicRenderable();
  renderable.InitializeRenderable(null, dynamic);
  renderable.UpdateSyncronous(null, { localToWorldTransform: mat4.create() });
  assert.equal(upload.mock.callCount(), 0);
  assert.deepEqual(Commit(renderable, DECAL).map(batch => batch.shader.label), []);
});

test("on a backend with a bone block, a cloth area takes the helper joints as its block and reads both frames from offset 0", t =>
{
  const joints = Palette(60, 1);
  const renderable = ClothRenderable(t, joints);
  renderable.UpdateSyncronous(null, { localToWorldTransform: mat4.create() });
  renderable.UpdateSyncronous(null, { localToWorldTransform: mat4.create() });

  const caps = t.mock.method(Tr2RenderContext_GetMainThreadRenderContext(), "GetCaps", () => ({ BONE_BLOCK_CAPACITY: 69 }));
  const [ skirt ] = Commit(renderable, DECAL);
  assert.equal(skirt.objectData.boneBlock, joints, "the block is the garment's joints");
  assert.equal(skirt.objectData.boneBlockCount, 60);
  assert.deepEqual(BoneOffsets(skirt), [ 0, 0, 60 ], "a block is per object, so both frames read from its start");

  caps.mock.restore();
  const [ ring ] = Commit(renderable, DECAL);
  const [ current, previous ] = BoneOffsets(ring);
  assert.notEqual(current, previous, "a ring backend reads the ring's offsets");
});
