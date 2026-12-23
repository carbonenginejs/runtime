// Tr2ClothingActor with a shipped skirt's document: it loads its resource from resPath, makes its garment in the cloth
// scene, and turns the palette into targets and helper joints that move rigidly with a rigid palette.
import test from "node:test";
import assert from "node:assert/strict";
import { BlueResMan, blue } from "../../../npm/dist/blue/index.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import { quat } from "../../../npm/dist/global/math/quat.js";
import { TriBatchType } from "../../../npm/dist/global/consts/graphics/index.js";
import { CjsGr2Format } from "../../../npm/dist/resource/formats/gr2/index.js";
import { CjsCharacterClothBuilder, CjsCharacterClothConstructor, CjsCharacterClothScene, Tr2ClothingActor, Tr2ClothingRes } from "../../../npm/dist/character/index.js";

/** The cloth scene's step with the solver off, so the helper joints follow the targets. */
function JointsFromTargets(t, scene)
{
  const solver = CjsCharacterClothScene.clothSolver;
  CjsCharacterClothScene.clothSolver = "off";
  t.after(() => { CjsCharacterClothScene.clothSolver = solver; });
  scene.PostUpdate(0);
}
import { configureResourceManager } from "../../support/configuredResMan.js";
import { clientResources } from "../../support/clientResources.js";
import "../../support/frameLoop.js";

const resources = await clientResources();
const SKIRT = "res:/graphics/character/female/paperdoll/bottomouter/skirtmilf01/skirtmilf01.gr2";
const DOCUMENT = "res:/test/cloth/skirtmilf01.json";
const { IS_CONTINUOUS, IS_NOT_CONTINUOUS } = Tr2ClothingActor.UpdateStateFlag;

/** The skirt's document, built from its mesh. */
async function SkirtDocument()
{
  const json = CjsGr2Format.read(CjsGr2Format.readRaw(await resources.Read(SKIRT)), { emit: "json" });
  return CjsCharacterClothBuilder.build(CjsCharacterClothBuilder.sourceFromGranny(json, "SkirtShape"));
}

/** blue.resMan serving the document as a .json file, for one test; it is put back after. */
async function Content(t, document)
{
  const bytes = new TextEncoder().encode(JSON.stringify(document));
  const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: path => path.toLowerCase() === DOCUMENT ? bytes : resources.Read(path) } });
  await configureResourceManager(resMan);
  const previous = blue.resMan;
  blue.resMan = resMan;
  t.after(() =>
  {
    blue.resMan = previous;
    resMan.Clear();
  });
}

/** Waits for the actor's resource to load. */
async function Loaded(actor)
{
  for (let i = 0; i < 600 && actor.clothingRes.IsLoading(); i++) await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(actor.clothingRes.IsGood(actor), true);
}

/** A palette holding one 3x4 matrix, from a gl-matrix one, for each of the given bones. */
function Palette(bones, matrixFor)
{
  const palette = new Float32Array(12 * bones.length);
  bones.forEach((name, index) =>
  {
    const m = matrixFor(name), o = 12 * index;
    palette.set([ m[0], m[4], m[8], m[12], m[1], m[5], m[9], m[13], m[2], m[6], m[10], m[14] ], o);
  });
  return palette;
}

/** The point a 3x4 palette entry moves p to. */
function Apply(palette, o, p)
{
  return [ 0, 4, 8 ].map(r => p[0] * palette[o + r] + p[1] * palette[o + r + 1] + p[2] * palette[o + r + 2] + palette[o + r + 3]);
}

const BONES = [ "Root", "Hips", "PelvisRoot", "LeftUpLeg", "LeftLeg", "LeftFoot", "RightUpLeg", "RightLeg", "RightFoot", "Spine1",
  "Spine2", "Spine3", "LeftUpLeg_Roll1", "RightUpLeg_Roll1", "LeftLung", "RightLung" ];

test("an actor loads its document, makes its garment in the scene, and its targets and joints sit at bind under an identity palette", { skip: resources.skip ?? false, timeout: 120000 }, async t =>
{
  const document = await SkirtDocument();
  await Content(t, document);
  const actor = new Tr2ClothingActor();
  actor.resPath = DOCUMENT;
  await Loaded(actor);

  const scene = new CjsCharacterClothScene();
  actor.BindToRig(BONES, BONES.length, true);
  actor.UpdateState(mat4.create(), Palette(BONES, () => mat4.create()), BONES.length, IS_CONTINUOUS, scene);
  const garment = actor.GetApexRenderable();
  assert.notEqual(garment, null, "a loaded resource makes the garment as the actor enters the scene");
  JointsFromTargets(t, scene);
  assert.equal(actor.isInScene, true);
  for (let i = 0; i < document.positions.length; i++) assert.ok(Math.abs(garment.layout.target[i] - document.positions[i]) < 1e-5);
  const identity = [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0 ];
  for (let j = 0; j < garment.joints.length; j++) assert.ok(Math.abs(garment.joints[j] - identity[j % 12]) < 1e-5, `joint float ${j}`);
  assert.equal(garment.continuous, true);
});

test("under a rigid palette the targets and every helper joint move rigidly, so the garment does", { skip: resources.skip ?? false, timeout: 120000 }, async t =>
{
  const document = await SkirtDocument();
  await Content(t, document);
  const actor = new Tr2ClothingActor();
  actor.resPath = DOCUMENT;
  await Loaded(actor);

  const rigid = mat4.fromRotationTranslation(mat4.create(), quat.setAxisAngle(quat.create(), [ 0.3 / Math.hypot(0.3, 1, 0.2), 1 / Math.hypot(0.3, 1, 0.2), 0.2 / Math.hypot(0.3, 1, 0.2) ], 0.7), [ 0.4, -0.1, 1.2 ]);
  const palette = Palette(BONES, () => rigid);
  actor.BindToRig(BONES, BONES.length, true);
  actor.resetCloth = true;
  const scene = new CjsCharacterClothScene();
  actor.UpdateState(mat4.create(), palette, BONES.length, IS_CONTINUOUS, scene);
  const garment = actor.GetApexRenderable();
  assert.equal(garment.continuous, false, "resetCloth teleports once");
  JointsFromTargets(t, scene);

  for (let p = 0; p < document.positions.length; p += 3)
  {
    const expected = Apply(palette, 0, document.positions.slice(p, p + 3));
    for (let c = 0; c < 3; c++) assert.ok(Math.abs(garment.layout.target[p + c] - expected[c]) < 1e-5);
  }
  for (let j = 0; j < garment.joints.length; j++) assert.ok(Math.abs(garment.joints[j] - palette[j % 12]) < 1e-5, `joint float ${j}`);
  assert.equal(actor.resetCloth, false);
});

/** A rotated, translated world transform. */
function World()
{
  const axis = [ 0.2, 1, -0.4 ], length = Math.hypot(...axis);
  return mat4.fromRotationTranslation(mat4.create(), quat.setAxisAngle(quat.create(), axis.map(v => v / length), 1.1), [ 3, 0.5, -2 ]);
}

test("the object's world transform places the targets and capsules in the world, and the joints come back to the object's space (Apex/Tr2ClothingActor.cpp:313, 354-358 at trinity dbc510a98~1)", { skip: resources.skip ?? false, timeout: 120000 }, async t =>
{
  const document = await SkirtDocument();
  await Content(t, document);
  const actor = new Tr2ClothingActor();
  actor.resPath = DOCUMENT;
  await Loaded(actor);

  const world = World(), scene = new CjsCharacterClothScene();
  actor.BindToRig(BONES, BONES.length, true);
  actor.UpdateState(world, Palette(BONES, () => mat4.create()), BONES.length, IS_NOT_CONTINUOUS, scene);
  const garment = actor.GetApexRenderable();
  JointsFromTargets(t, scene);

  const worldPalette = Palette([ "world" ], () => world);
  for (let p = 0; p < document.positions.length; p += 3)
  {
    const expected = Apply(worldPalette, 0, document.positions.slice(p, p + 3));
    for (let c = 0; c < 3; c++) assert.ok(Math.abs(garment.layout.target[p + c] - expected[c]) < 1e-5, `target ${p / 3}`);
  }
  for (let c = 0; c < document.capsules.length; c++)
  {
    for (let e = 0; e < 2; e++)
    {
      const expected = Apply(worldPalette, 0, document.capsules[c].ends.slice(3 * e, 3 * e + 3));
      for (let k = 0; k < 3; k++) assert.ok(Math.abs(garment.layout.capsules[8 * c + 4 * e + k] - expected[k]) < 1e-5, `capsule ${c} end ${e}`);
    }
  }
  const identity = [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0 ];
  for (let j = 0; j < garment.joints.length; j++) assert.ok(Math.abs(garment.joints[j] - identity[j % 12]) < 1e-4, `joint float ${j}`);
});

test("swaying the object 15 cm moves the particles, and a teleport puts them on their targets", { skip: resources.skip ?? false, timeout: 120000 }, async t =>
{
  const document = await SkirtDocument();
  await Content(t, document);
  const actor = new Tr2ClothingActor();
  actor.resPath = DOCUMENT;
  await Loaded(actor);
  assert.equal(CjsCharacterClothScene.clothSolver, "cpu");

  const scene = new CjsCharacterClothScene(), palette = Palette(BONES, () => mat4.create()), world = mat4.create();
  actor.BindToRig(BONES, BONES.length, true);
  const Frame = (x, flag) =>
  {
    mat4.fromTranslation(world, [ x, 0, 0 ]);
    actor.UpdateState(world, palette, BONES.length, flag, scene);
    scene.PostUpdate(0);
  };
  Frame(0, IS_NOT_CONTINUOUS);
  for (let i = 0; i < 60; i++) Frame(0, IS_CONTINUOUS);
  const layout = actor.GetApexRenderable().layout, rest = Float32Array.from(layout.x);

  // 15 cm along x over a quarter second, half a cycle of a sway.
  for (let i = 1; i <= 15; i++) Frame(0.15 * (1 - Math.cos(Math.PI * i / 15)) / 2, IS_CONTINUOUS);
  let moved = 0, fastest = 0;
  for (let p = 0; p < layout.count; p++)
  {
    moved += (layout.x[3 * p] - rest[3 * p]) / layout.count;
    fastest = Math.max(fastest, Math.abs(layout.v[3 * p]));
  }
  assert.ok(moved > 0.1, `the particles moved ${moved} m along x`);
  assert.ok(fastest > 0.1, `the particles move at ${fastest} m/s`);

  // A 2 m teleport: the particles start again on their targets, so the frame's step leaves them within the capsules'
  // push of them, the waist on them.
  Frame(2.15, IS_NOT_CONTINUOUS);
  const waist = (layout.rows - 1) * layout.columns;
  for (let p = 0; p < layout.count; p++)
  {
    const off = Math.hypot(layout.x[3 * p] - layout.target[3 * p], layout.x[3 * p + 1] - layout.target[3 * p + 1], layout.x[3 * p + 2] - layout.target[3 * p + 2]);
    assert.ok(p < waist ? off < 0.1 : off === 0, `particle ${p} is ${off} m from its target after the teleport`);
  }
});

test("a particle's target leans by its follow from its skin toward the follow bone's rigid move", { skip: resources.skip ?? false, timeout: 120000 }, async t =>
{
  // The pencil skirt follows its skin (its follow is 0), so the test gives its particles leans of their own.
  const document = await SkirtDocument();
  document.follow = document.follow.map((_, i) => (i % 7) / 10);
  await Content(t, document);
  const actor = new Tr2ClothingActor();
  actor.resPath = DOCUMENT;
  await Loaded(actor);

  // Everything still but Hips, which rises 10 cm.
  const raised = mat4.fromTranslation(mat4.create(), [ 0, 0.1, 0 ]);
  actor.BindToRig(BONES, BONES.length, true);
  actor.UpdateState(mat4.create(), Palette(BONES, name => name === "Hips" ? raised : mat4.create()), BONES.length, IS_NOT_CONTINUOUS, new CjsCharacterClothScene());
  const garment = actor.GetApexRenderable();

  for (let i = 0; i < document.follow.length; i++)
  {
    const rise = garment.layout.target[3 * i + 1] - document.positions[3 * i + 1];
    assert.ok(Math.abs(rise - 0.1 * document.follow[i]) < 1e-5, `particle ${i}`);
  }
  assert.equal(garment.continuous, false);
});

test("an actor whose document fails to load makes no garment and draws nothing, as Carbon's made no actor (Apex/Tr2ClothingActor.cpp:110-115 at trinity dbc510a98~1)", { skip: resources.skip ?? false, timeout: 120000 }, async t =>
{
  await Content(t, { type: "not.cloth", version: 1 });
  const actor = new Tr2ClothingActor();
  actor.resPath = DOCUMENT;
  for (let i = 0; i < 600 && actor.clothingRes.IsLoading(); i++) await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(actor.clothingRes.GetAsset(), null, "the format refuses a document of another type");

  actor.BindToRig(BONES, BONES.length, true);
  actor.UpdateState(mat4.create(), Palette(BONES, () => mat4.create()), BONES.length, IS_CONTINUOUS, new CjsCharacterClothScene());
  assert.equal(actor.GetApexRenderable(), null);
  const committed = [];
  for (const list of [ TriBatchType.TRIBATCHTYPE_DECAL, TriBatchType.TRIBATCHTYPE_DEPTH, TriBatchType.TRIBATCHTYPE_TRANSPARENT ])
  {
    Tr2ClothingActor.gatherBatches([ actor ], { Commit: batch => committed.push(batch) }, list, null, 0xffffffff);
  }
  assert.equal(committed.length, 0);
});

test("Carbon known defect CE-398, fixed: an actor in the scene before its resource loads, or whose resource rebuilds, makes its garment at the next update", { skip: resources.skip ?? false, timeout: 120000 }, async t =>
{
  const document = await SkirtDocument();
  await Content(t, document);
  const actor = new Tr2ClothingActor();
  actor.resPath = DOCUMENT;
  const scene = new CjsCharacterClothScene();
  actor.AddToApexScene(scene);
  assert.equal(actor.isInScene, true, "it counts as in the scene while the resource loads (Tr2ClothingActor.cpp:82-104)");
  await Loaded(actor);

  actor.BindToRig(BONES, BONES.length, true);
  actor.UpdateState(mat4.create(), Palette(BONES, () => mat4.create()), BONES.length, IS_CONTINUOUS, scene);
  assert.notEqual(actor.GetApexRenderable(), null, "the load took it out of the scene, and the update entered it again");

  actor.RebuildCachedData(actor.clothingRes);
  assert.equal(actor.GetApexRenderable(), null, "a rebuild lets go of the garment made from the earlier data");
  assert.equal(actor.isInScene, false);
  actor.UpdateState(mat4.create(), Palette(BONES, () => mat4.create()), BONES.length, IS_CONTINUOUS, scene);
  assert.notEqual(actor.GetApexRenderable(), null, "and the next update makes it again, where Carbon's stays unmade (cpp:211-220, 276-279)");
});

test("an actor whose resPath is a dynamic:/cloth/ path loads the cloth built from the mesh and makes its garment", { skip: resources.skip ?? false, timeout: 120000 }, async t =>
{
  await Content(t, await SkirtDocument());
  const actor = new Tr2ClothingActor();
  actor.resPath = CjsCharacterClothConstructor.clothPath("SkirtShape", SKIRT);
  await Loaded(actor);
  assert.equal(actor.clothingRes.GetAsset().vertexCount, 802);

  actor.BindToRig(BONES, BONES.length, true);
  actor.UpdateState(mat4.create(), Palette(BONES, () => mat4.create()), BONES.length, IS_CONTINUOUS, new CjsCharacterClothScene());
  assert.notEqual(actor.GetApexRenderable(), null);
});

test("a document handed in, with nothing read, makes an actor's garment (supply mode 2)", { skip: resources.skip ?? false, timeout: 120000 }, async t =>
{
  const document = await SkirtDocument();
  const resource = new Tr2ClothingRes().SetAsset(document);
  assert.equal(resource.IsGood(), true);
  assert.equal(resource.numBones, resource.GetNumBones());

  const actor = new Tr2ClothingActor();
  actor.SetClothingRes(resource);
  actor.BindToRig(BONES, BONES.length, true);
  actor.UpdateState(mat4.create(), Palette(BONES, () => mat4.create()), BONES.length, IS_CONTINUOUS, new CjsCharacterClothScene());
  const garment = actor.GetApexRenderable();
  assert.notEqual(garment, null);
  for (let i = 0; i < document.positions.length; i++) assert.ok(Math.abs(garment.layout.target[i] - document.positions[i]) < 1e-5);
});
