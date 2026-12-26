// CjsSpaceInterior as its cells' space object parent, as EveSpaceObject2 is its effect children's: each update it fills
// its space per-object records and hands its cells params naming itself the parent (EveSpaceObject2.cpp:582-601,
// :706-725), so a cell's EveChildMesh copies the interior's records, its SH among them (EveChildMesh.cpp:995-997).
// One SH per interior, handed down unchanged: two interiors with different SH give their meshes each their own.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsSpaceInterior, CjsSpaceInteriorCell } from "../../../npm/dist/character/index.js";
import { EveChildMesh, EveSpaceScene } from "../../../npm/dist/trinity/index.js";

/**
 * An interior holding one cell with one child mesh, its received SH every coefficient `sh`.
 * @param {number} sh The SH value.
 * @param {number[]} translation The interior's translation.
 * @returns {{ interior: CjsSpaceInterior, cell: CjsSpaceInteriorCell, mesh: EveChildMesh }}
 */
function Interior(sh, translation)
{
  const interior = new CjsSpaceInterior(), cell = new CjsSpaceInteriorCell(), mesh = new EveChildMesh();
  interior.translation.set(translation);
  cell.objects.Append(mesh);
  interior.AddToEffectChildrenList(cell);
  interior._shLightingCoefficients.fill(sh);
  return { interior, cell, mesh };
}

/**
 * Runs an interior's two update passes.
 * @param {CjsSpaceInterior} interior The interior.
 * @param {object} context The update context.
 * @returns {void}
 */
function Update(interior, context)
{
  interior.UpdateSyncronous(context);
  interior.UpdateAsyncronous(context);
}

test("each interior's cell meshes take that interior's SH and placement through GetPerObjectStructs", () =>
{
  const scene = new EveSpaceScene();
  const a = Interior(0.25, [ 10, 0, 0 ]), b = Interior(0.75, [ 0, 0, -20 ]);
  Update(a.interior, scene.updateContext);
  Update(b.interior, scene.updateContext);

  assert.deepEqual(Array.from(a.mesh._perObjectData.ps.Get("shLightingCoefficients")), new Array(28).fill(0.25));
  assert.deepEqual(Array.from(b.mesh._perObjectData.ps.Get("shLightingCoefficients")), new Array(28).fill(0.75));
  assert.equal(a.mesh.worldTransform[12], 10, "the mesh is placed in its interior's space");
  assert.equal(b.mesh.worldTransform[14], -20);

  const parent = a.interior.GetParentData({ transform: new Float32Array(16), shipData: new Float32Array(4), clipSphereCenter: new Float32Array(3), customData: new Float32Array(4) });
  assert.equal(parent.shLighting, a.interior._shLightingCoefficients, "the parent data's SH is the interior's live record");
  assert.equal(parent.transform[12], 10);
});

test("a changed SH reaches the meshes at the next update, and a cleared one clears them", () =>
{
  const scene = new EveSpaceScene();
  const { interior, mesh } = Interior(0.5, [ 0, 0, 0 ]);
  Update(interior, scene.updateContext);
  interior._shLightingCoefficients.fill(2);
  Update(interior, scene.updateContext);
  assert.deepEqual(Array.from(mesh._perObjectData.ps.Get("shLightingCoefficients")), new Array(28).fill(2));

  interior.ClearShLighting();
  Update(interior, scene.updateContext);
  assert.deepEqual(Array.from(mesh._perObjectData.ps.Get("shLightingCoefficients")), new Array(28).fill(0));
});

test("cells join the interior's registry when it joins a scene, and a cell added later joins at once", () =>
{
  const scene = new EveSpaceScene();
  const { interior, cell } = Interior(0, [ 0, 0, 0 ]);
  scene.objects.Append(interior);
  assert.equal(interior.IsInRegistry(), true);
  assert.equal(cell.IsInRegistry(), true, "a cell it holds registers with it");

  const later = new CjsSpaceInteriorCell();
  interior.AddToEffectChildrenList(later);
  assert.equal(later.IsInRegistry(), true, "a cell appended later registers through the list");

  interior.RemoveFromEffectChildrenList(later);
  assert.equal(later.IsInRegistry(), false, "a removed cell leaves the registry");
});
