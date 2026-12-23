// The cloth seams on the skinned object and the interior scene, as at trinity dbc510a98~1: a garment in
// clothMeshes is updated by UpdateBones and gathered by GetBatches; one taken out leaves the cloth scene.
import test from "node:test";
import assert from "node:assert/strict";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import { TriBatchType } from "../../../npm/dist/global/consts/graphics/index.js";
import { BLUELISTEVENT } from "../../../npm/dist/blue/exposure/consts/index.js";
import {
  CjsCharacterClothScene,
  Tr2ClothingActor,
  Tr2InteriorScene,
  Tr2IntSkinnedObject,
  Tr2SkinnedObject
} from "../../../npm/dist/character/index.js";

const TICKS = 10000000;
const { IS_CONTINUOUS, IS_NOT_CONTINUOUS } = Tr2ClothingActor.UpdateStateFlag;

/** A visual model on a two-joint skeleton, which is all UpdateBones and GetBatches ask of it. */
function FakeModel()
{
  const skeleton = { joints: [ { name: "Root", inverseWorldTransform: mat4.create() }, { name: "Hips", inverseWorldTransform: mat4.create() } ] };
  return {
    GetSkeleton: () => skeleton,
    BindToRig() {},
    ResetBindings() {},
    GetDynamicBoundingBox: () => false,
    GetBoundingBox: () => false,
    GetMeshes: () => []
  };
}

/** An interior skinned object posed by an updater with the skeleton's two bones. */
function SkinnedObject()
{
  const object = new Tr2IntSkinnedObject();
  object.visualModel = FakeModel();
  object.animationUpdater = {
    GetAnimationBoneList: () => [ "Root", "Hips" ],
    GetAnimationTransforms: () => [ mat4.create(), mat4.fromTranslation(mat4.create(), [ 0, 1, 0 ]) ],
    PrePhysicsAnimation() {},
    PostPhysicsAnimation() {}
  };
  return object;
}

/** An effect whose shader has loaded, which the depth lists ask for. */
const LoadedEffect = () => ({ GetShaderStateInterface: () => ({}) });

/** Records each update a garment is handed. */
function RecordUpdates(t, actor)
{
  const updates = [];
  t.mock.method(actor, "UpdateState", (pose, palette, count, flag, scene) => updates.push({ pose, palette, count, flag, scene }));
  return updates;
}

/** The batch types for which GetBatches asks the garment for what draws it. */
function GatheredTypes(t, object, actor)
{
  const types = [];
  let current = -1;
  t.mock.method(actor, "GetApexRenderable", () => { types.push(current); return null; });
  for (const type of [ "TRIBATCHTYPE_OPAQUE", "TRIBATCHTYPE_DECAL", "TRIBATCHTYPE_DECAL_PREPASS", "TRIBATCHTYPE_TRANSPARENT", "TRIBATCHTYPE_DEPTH", "TRIBATCHTYPE_DEPTHNORMAL" ])
  {
    current = type;
    object.GetBatches(null, TriBatchType[type], {}, 0);
  }
  return types;
}

test("UpdateBones hands each garment the transform, the palette and the flag, after binding it (Tr2SkinnedObject.cpp:361-398 at trinity dbc510a98~1)", t =>
{
  const object = SkinnedObject();
  const scene = new CjsCharacterClothScene();
  const actor = new Tr2ClothingActor();
  object.clothMeshes.Append(actor);
  const binds = [];
  t.mock.method(actor, "BindToRig", (list, count, force) => binds.push({ list, count, force }));
  const updates = RecordUpdates(t, actor);

  // 0.1 s on from time zero, within clothTimeDeltaResetThreshold.
  object.PostPhysicsUpdate(TICKS / 10, scene);

  assert.equal(updates.length, 1);
  assert.equal(updates[0].pose, object.transform);
  assert.equal(updates[0].palette, object.GetSkinningMatrices());
  assert.equal(updates[0].count, 2);
  assert.equal(updates[0].palette.length, 24, "twelve floats a bone");
  assert.equal(updates[0].palette[12 + 7], 1, "the second bone's palette rows carry its translation");
  assert.equal(updates[0].flag, IS_CONTINUOUS, "an object at the origin has not moved");
  assert.equal(updates[0].scene, scene);
  assert.deepEqual(binds, [ { list: [ "Root", "Hips" ], count: 2, force: true } ], "the first update rebuilds the mapping");
});

test("A move past clothTranslationResetThreshold teleports the garments; a short one does not", t =>
{
  const object = SkinnedObject();
  const actor = new Tr2ClothingActor();
  object.clothMeshes.Append(actor);
  const updates = RecordUpdates(t, actor);

  // 0.1 s apart, within clothTimeDeltaResetThreshold, so only the moves count.
  object.PostPhysicsUpdate(TICKS / 10, null);
  object.transform[12] = 0.4;
  object.PostPhysicsUpdate(2 * TICKS / 10, null);
  object.transform[12] = 1;
  object.PostPhysicsUpdate(3 * TICKS / 10, null);

  assert.deepEqual(updates.map(update => update.flag), [ IS_CONTINUOUS, IS_CONTINUOUS, IS_NOT_CONTINUOUS ]);
});

test("Carbon known defect CE-392, fixed: a delay past clothTimeDeltaResetThreshold teleports the garments", t =>
{
  const object = SkinnedObject();
  const actor = new Tr2ClothingActor();
  object.clothMeshes.Append(actor);
  const updates = RecordUpdates(t, actor);

  object.PostPhysicsUpdate(TICKS, null);
  object.PostPhysicsUpdate(TICKS + TICKS / 10, null);
  object.PostPhysicsUpdate(11 * TICKS, null);

  assert.equal(Tr2SkinnedObject.clothTimeDeltaResetThreshold, 0.5);
  assert.deepEqual(updates.map(update => update.flag), [ IS_NOT_CONTINUOUS, IS_CONTINUOUS, IS_NOT_CONTINUOUS ],
    "Carbon measures from the time PostPhysicsUpdate has just set, always 0 (Tr2SkinnedObject.cpp:124, 141, 367); the "
    + "port measures from the garments' last update: the first one, 0.1 s on, and 9.9 s on");
});

test("A garment not in a scene enters the one its update is given (Tr2ClothingActor.cpp:276-282 at trinity dbc510a98~1)", () =>
{
  const object = SkinnedObject();
  const actor = new Tr2ClothingActor();
  object.clothMeshes.Append(actor);

  object.PostPhysicsUpdate(TICKS, null);
  assert.equal(actor.isInScene, false, "no scene, nothing to enter");

  object.PostPhysicsUpdate(2 * TICKS, new CjsCharacterClothScene());
  assert.equal(actor.isInScene, true);
});

test("Above maxClothLod the garments are neither updated nor drawn (Tr2SkinnedObjectLOD.cpp:299-302 at trinity dbc510a98~1)", t =>
{
  const object = SkinnedObject();
  const actor = new Tr2ClothingActor();
  object.clothMeshes.Append(actor);
  object.PostPhysicsUpdate(TICKS, null);
  object.lod._allowLodSelection = true;
  object.lod._currentLod = 1;
  const updates = RecordUpdates(t, actor);

  object.PostPhysicsUpdate(2 * TICKS, null);

  assert.equal(updates.length, 0);
  assert.deepEqual(GatheredTypes(t, object, actor), []);
});

test("GetBatches gathers the garments: the interior object's lists include the decal pre-pass (Tr2IntSkinnedObject.cpp:238-247, Apex.cpp:615-678 at trinity dbc510a98~1)", t =>
{
  const object = SkinnedObject();
  const actor = new Tr2ClothingActor();
  actor.depthEffect = LoadedEffect();
  object.clothMeshes.Append(actor);

  assert.deepEqual(GatheredTypes(t, object, actor), [ "TRIBATCHTYPE_DECAL", "TRIBATCHTYPE_DECAL_PREPASS", "TRIBATCHTYPE_DEPTH" ],
    "no depth-normal effect skips the pre-pass, and a garment off the transparent list draws in the decal lists");

  t.mock.restoreAll();
  actor.useTransparentBatches = true;
  actor.depthNormalEffect = LoadedEffect();
  assert.deepEqual(GatheredTypes(t, object, actor), [ "TRIBATCHTYPE_TRANSPARENT", "TRIBATCHTYPE_DEPTH", "TRIBATCHTYPE_DEPTHNORMAL" ]);
});

test("Tr2SkinnedObject.GetBatches gathers the decal, transparent, depth and depth-normal lists only (Tr2SkinnedObject.cpp:656-670 at trinity dbc510a98~1)", t =>
{
  const object = new Tr2SkinnedObject();
  const actor = new Tr2ClothingActor();
  actor.depthEffect = LoadedEffect();
  actor.depthNormalEffect = LoadedEffect();
  object.clothMeshes.Append(actor);

  assert.deepEqual(GatheredTypes(t, object, actor), [ "TRIBATCHTYPE_DECAL", "TRIBATCHTYPE_DEPTH", "TRIBATCHTYPE_DEPTHNORMAL" ]);
});

test("A garment taken out of clothMeshes leaves the cloth scene and is neither updated nor drawn (Tr2SkinnedObject.cpp:865-893 at trinity dbc510a98~1)", t =>
{
  const object = SkinnedObject();
  const scene = new CjsCharacterClothScene();
  const kept = new Tr2ClothingActor();
  const removed = new Tr2ClothingActor();
  object.clothMeshes.Append(kept);
  object.clothMeshes.Append(removed);

  object.AddToApexScene(scene);
  assert.equal(kept.isInScene, true);
  assert.equal(removed.isInScene, true);

  object.clothMeshes.Remove(1);
  assert.equal(removed.isInScene, false);
  assert.equal(kept.isInScene, true);

  const updates = RecordUpdates(t, removed);
  object.PostPhysicsUpdate(TICKS, scene);
  assert.equal(updates.length, 0);
  assert.deepEqual(GatheredTypes(t, object, removed), []);

  const events = [];
  const observe = object.OnListModified;
  t.mock.method(object, "OnListModified", (event, ...rest) => { events.push(event); return observe.call(object, event, ...rest); });
  object.clothMeshes.Remove(-1);
  assert.deepEqual(events, [ BLUELISTEVENT.BELIST_UNLOADSTART ], "emptying the list sends the unload event (cpp:880-890)");
  assert.equal(kept.isInScene, false, "emptying the list takes every garment out");
});

test("The interior object adds its garments once and takes them out on RemoveFromScene; the flag stays set (Tr2IntSkinnedObject.cpp:158-191 at trinity dbc510a98~1)", () =>
{
  const object = SkinnedObject();
  const scene = new CjsCharacterClothScene();
  const actor = new Tr2ClothingActor();
  object.clothMeshes.Append(actor);

  object.AddToApexScene(scene);
  object.RemoveFromScene();
  assert.equal(actor.isInScene, false);

  object.AddToApexScene(scene);
  assert.equal(actor.isInScene, false, "Carbon never clears m_isInApexScene, so the garment waits for its next update");
  object.PostPhysicsUpdate(TICKS, scene);
  assert.equal(actor.isInScene, true);
});

test("The interior scene makes a cloth scene, hands it to its dynamics, steps it after them and readies it before its passes (Interior/Tr2InteriorScene.cpp:174-178, 383, 395-398, 415-418 at trinity dbc510a98~1)", t =>
{
  const scene = new Tr2InteriorScene();
  assert.equal(scene.clothScene.constructor, CjsCharacterClothScene);
  const clothScene = scene.clothScene;

  const order = [];
  const dynamic = new Tr2IntSkinnedObject();
  t.mock.method(dynamic, "AddToScene", given => { order.push([ "add", given ]); return true; });
  t.mock.method(dynamic, "PrePhysicsUpdate", () => order.push([ "pre" ]));
  t.mock.method(dynamic, "PostPhysicsUpdate", (time, given) => order.push([ "post", given ]));
  t.mock.method(clothScene, "PostUpdate", time => order.push([ "step", time ]));
  t.mock.method(clothScene, "PreRender", time => order.push([ "ready", time ]));
  t.mock.method(scene, "_RenderFullForward", () => order.push([ "forward" ]));
  t.mock.method(scene, "RenderDebugInfo__RenderContext", () => {});

  // AddDynamic adds it, and so does the list's insert (cpp:735, 257).
  scene.AddDynamic(dynamic);
  scene.Update(TICKS, 2 * TICKS);
  scene.Render(null);

  assert.deepEqual(order, [
    [ "add", clothScene ],
    [ "add", clothScene ],
    [ "pre" ],
    [ "post", clothScene ],
    [ "step", 2 * TICKS ],
    [ "ready", 2 * TICKS ],
    [ "forward" ]
  ]);

  scene.clothScene = null;
  scene.Update(TICKS, 3 * TICKS);
  assert.equal(scene.clothScene.constructor, CjsCharacterClothScene, "Update makes another (cpp:301-305)");
});
