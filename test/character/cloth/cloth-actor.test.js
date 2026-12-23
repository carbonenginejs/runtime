// Tr2ClothingActor with a shipped skirt's document: it loads its resource from resPath, makes its garment in the cloth
// scene, and turns the palette into targets and helper joints that move rigidly with a rigid palette.
import test from "node:test";
import assert from "node:assert/strict";
import { BlueResMan, blue } from "../../../npm/dist/blue/index.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import { quat } from "../../../npm/dist/global/math/quat.js";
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

test("a particle's target leans by its follow from its skin toward the follow bone's rigid move", { skip: resources.skip ?? false, timeout: 120000 }, async t =>
{
  const document = await SkirtDocument();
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

test("Carbon known defect CE-398: an actor in the scene before its resource loads never makes its garment", { skip: resources.skip ?? false, timeout: 120000 }, async t =>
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
  assert.equal(actor.GetApexRenderable(), null, "UpdateState adds only an actor not in a scene (cpp:276-279)");

  actor.RemoveFromApexScene();
  actor.UpdateState(mat4.create(), Palette(BONES, () => mat4.create()), BONES.length, IS_CONTINUOUS, scene);
  assert.notEqual(actor.GetApexRenderable(), null, "leaving and entering again makes it");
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
