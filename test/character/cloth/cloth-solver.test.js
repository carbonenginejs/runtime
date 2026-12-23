// The CPU cloth solver on a shipped skirt's document, on the stub: pinned rows stay on their targets, the tether holds,
// a teleport starts again on the targets, a held pose settles, the setting picks the solver, and the interior scene
// steps once a simulation time.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsGr2Format } from "../../../npm/dist/resource/formats/gr2/index.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import {
  CjsCharacterClothBuilder, CjsCharacterClothLayout, CjsCharacterClothScene, CjsCharacterClothSolver, Tr2InteriorScene
} from "../../../npm/dist/character/index.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const SKIRT = "res:/graphics/character/female/paperdoll/bottomouter/skirtmilf01/skirtmilf01.gr2";

/** The skirt's layout, its targets at the bind positions. */
async function Skirt()
{
  const json = CjsGr2Format.read(CjsGr2Format.readRaw(await resources.Read(SKIRT)), { emit: "json" });
  const asset = CjsCharacterClothBuilder.build(CjsCharacterClothBuilder.sourceFromGranny(json, "SkirtShape"));
  return { asset, layout: CjsCharacterClothLayout.fromAsset(asset) };
}

/** Moves every target by an offset. */
function Shift(layout, dx, dy, dz)
{
  for (let i = 0; i < layout.target.length; i += 3)
  {
    layout.target[i] += dx;
    layout.target[i + 1] += dy;
    layout.target[i + 2] += dz;
  }
}

test("the waist rows stay exactly on their targets, and every particle within its tether of its column's waist", { skip: resources.skip ?? false }, async () =>
{
  const { layout } = await Skirt();
  CjsCharacterClothSolver.reset(layout);
  for (let frame = 0; frame < 30; frame++)
  {
    Shift(layout, 0.01, 0, 0.005);
    CjsCharacterClothSolver.step(layout);
  }

  const waist = (layout.rows - 1) * layout.columns;
  for (let p = waist; p < layout.count; p++)
  {
    for (let c = 0; c < 3; c++) assert.equal(layout.x[3 * p + c], layout.target[3 * p + c], "a pinned particle is on its target");
  }
  for (let p = 0; p < waist; p++)
  {
    const w = 3 * (waist + p % layout.columns), o = 3 * p;
    const length = Math.hypot(layout.x[o] - layout.target[w], layout.x[o + 1] - layout.target[w + 1], layout.x[o + 2] - layout.target[w + 2]);
    assert.ok(length <= layout.tetherLength[p] * CjsCharacterClothLayout.tether + 1e-5, `particle ${p} strays ${length} past its tether`);
  }
});

test("a reset puts the particles on their targets, still", { skip: resources.skip ?? false }, async () =>
{
  const { layout } = await Skirt();
  CjsCharacterClothSolver.reset(layout);
  Shift(layout, 0.3, 0, 0);
  CjsCharacterClothSolver.step(layout);
  Shift(layout, 1, 0, 0);
  CjsCharacterClothSolver.reset(layout);
  assert.deepEqual(Array.from(layout.x), Array.from(layout.target));
  assert.ok(layout.v.every(value => value === 0));
  assert.deepEqual(Array.from(layout.prev), Array.from(layout.target));
});

test("held still, the skirt settles: no jitter or endless swing", { skip: resources.skip ?? false }, async () =>
{
  const { layout } = await Skirt();
  CjsCharacterClothSolver.reset(layout);
  for (let frame = 0; frame < 240; frame++) CjsCharacterClothSolver.step(layout);
  let fastest = 0;
  for (let i = 0; i < layout.v.length; i += 3) fastest = Math.max(fastest, Math.hypot(layout.v[i], layout.v[i + 1], layout.v[i + 2]));
  assert.ok(fastest < 1e-3, `a particle still moves at ${fastest} m/s`);
  for (let p = 0; p < layout.count; p++)
  {
    const o = 3 * p, off = Math.hypot(layout.x[o] - layout.target[o], layout.x[o + 1] - layout.target[o + 1], layout.x[o + 2] - layout.target[o + 2]);
    assert.ok(off <= layout.maxDistance[p] + 1e-5, `particle ${p} is ${off} from its target`);
  }
});

test("the clothSolver setting defaults to cpu; off leaves the garment on its targets", { skip: resources.skip ?? false }, async t =>
{
  assert.equal(CjsCharacterClothScene.clothSolver, "cpu");
  const { layout, asset } = await Skirt();
  const scene = new CjsCharacterClothScene();
  const garment = { layout, continuous: true, helpers: asset.helpers, bindInverse: [], objectFromWorld: mat4.create(), joints: new Float32Array(12 * asset.helpers.length) };
  CjsCharacterClothSolver.bindInverses(asset.positions, asset.columns, asset.rows, asset.helpers, garment.bindInverse = asset.helpers.map(() => new Float32Array(16)));
  const actor = { GetApexRenderable: () => garment };
  scene.AddActor(actor);
  CjsCharacterClothSolver.reset(layout);
  Shift(layout, 0.05, 0, 0);

  const solver = CjsCharacterClothScene.clothSolver;
  t.after(() => { CjsCharacterClothScene.clothSolver = solver; });
  CjsCharacterClothScene.clothSolver = "off";
  const before = Array.from(layout.x);
  scene.PostUpdate(0);
  assert.deepEqual(Array.from(layout.x), before, "off steps nothing");
  assert.deepEqual(Array.from(layout.prev), Array.from(layout.target));
  assert.ok(Math.abs(garment.joints[3] - 0.05) < 1e-5, "the joints follow the targets: the first joint moved 5 cm along x");

  CjsCharacterClothScene.clothSolver = "cpu";
  garment.continuous = false;
  scene.PostUpdate(0);
  assert.notDeepEqual(Array.from(layout.x), Array.from(layout.target), "cpu steps from the reset");
  scene.RemoveActor(actor);
});

test("the interior scene steps its cloth once a simulation time: a repeated time is a pause", () =>
{
  const scene = new Tr2InteriorScene();
  let steps = 0;
  scene.clothScene.PostUpdate = () => { steps++; };
  scene.Update(10, 10);
  scene.Update(10, 10);
  assert.equal(steps, 1);
  scene.Update(20, 20);
  assert.equal(steps, 2);
});
