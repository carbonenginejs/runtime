// A space interior's cloth: it makes a cloth scene, as Tr2InteriorScene made its APEX scene, hands it to each dynamic as
// it enters (retried while the dynamic is not ready) and at each post-physics update, steps it after the dynamics, and
// takes a removed dynamic out of it (Tr2InteriorScene.cpp:995-1046, :430-447; Interior/Tr2InteriorScene.cpp:174-178,
// 395-398 at trinity dbc510a98~1). Each dynamic's renderable commits the garments in the lists Tr2IntSkinnedObject
// gathered them in (Interior/Tr2IntSkinnedObject.cpp:236-246 at trinity dbc510a98~1), each area in the space pair the
// V5 entries read, skinned with the garment's helper joints.
//
// GPU-free: the dynamics, their models and the garments are stand-ins (spaceInteriorFakes.js); the interior, the cloth
// scene, the renderable and its per-object data are the real classes.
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
import { Area, Buffers, Dynamic, Mesh, Palette } from "./spaceInteriorFakes.js";

const TICKS = 10000000;
const { TRIBATCHTYPE_OPAQUE: OPAQUE, TRIBATCHTYPE_DECAL: DECAL, TRIBATCHTYPE_DECAL_PREPASS: PREPASS, TRIBATCHTYPE_TRANSPARENT: TRANSPARENT,
  TRIBATCHTYPE_DEPTH: DEPTH, TRIBATCHTYPE_DEPTHNORMAL: DEPTHNORMAL } = TriBatchType;
const { JOINTS_LAST } = CjsSpaceInteriorPerObjectData;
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
  t.mock.method(actor, "GetApexRenderable", () => ({ mesh: Mesh({ [OPAQUE]: [ Area("skirt") ], [DEPTH]: [ Area("skirt depth") ], [DEPTHNORMAL]: [ Area("skirt normal") ] }), joints }));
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
