// The reflection maps of a space interior's cells: the interior hands its map to each cell, a cell's own takes its
// place, and each cell's map is CellReflectionMap in the cell's variable store, which its statics' effects read. Each
// character joins the cells its box is in and takes their maps, as Incarna's Tr2IntSkinnedObject::
// TestCellIntersectionAndAdd does (Interior/Tr2IntSkinnedObject.cpp:562-604 at trinity 24d033fa~1), so crossing from
// one cell to another changes its maps.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsSpaceInterior, CjsSpaceInteriorCell, CjsSpaceInteriorStatics, Tr2IntSkinnedObject } from "../../../npm/dist/character/index.js";
import { EveSpaceScene } from "../../../npm/dist/trinity/index.js";
import { blue } from "../../../npm/dist/blue/index.js";
import { vec3 } from "../../../npm/dist/global/math/vec3.js";
import { composeStubResMan } from "../../support/stubResMan.js";
import { AddAvatar } from "./spaceInteriorFakes.js";

composeStubResMan();

const material = (highLevelShaderName, defaultSituation) => ({ _type: "Tr2ShaderMaterial", highLevelShaderName, defaultSituation, parameters: {} });

/** A static with one detail mesh holding one glass area. */
function Glass()
{
  return {
    _type: "Tr2InteriorStatic",
    name: "window",
    detailMeshes: [ {
      _type: "Tr2Mesh",
      name: "detail",
      geometryResPath: "res:/graphics/interior/window.gr2",
      meshIndex: 0,
      transparentAreas: [ { _type: "Tr2MeshArea", name: "glass", index: 0, count: 1, effect: material("IncarnaDetailedTransparent", "TwoSided SHLighting FlatNormal") } ]
    } ]
  };
}

/**
 * A cell at x holding one glass static whose mesh bounds are a 4 m cube about its origin, and its reflection map path.
 * @param {import("node:test").TestContext} t The test.
 * @param {number} x The cell's x in the interior.
 * @param {string} reflectionMapPath The cell's own map; empty for none.
 * @returns {CjsSpaceInteriorCell}
 */
function Cell(t, x, reflectionMapPath)
{
  const cell = new CjsSpaceInteriorCell();
  vec3.set(cell.translation, x, 0, 0);
  cell.reflectionMapPath = reflectionMapPath;
  cell._OnNotifyMember("reflectionMapPath");
  for (const mesh of CjsSpaceInteriorStatics.buildMeshes(Glass(), [ 0, 0, 0 ], [ 0, 0, 0, 1 ], true))
  {
    t.mock.method(mesh.mesh, "GetBounds", () => ({ min: [ -2, -2, -2 ], max: [ 2, 2, 2 ] }));
    cell.objects.Append(mesh);
  }
  return cell;
}

/**
 * A character whose box is a 1 m cube about (x, 0, 0) in the interior's space.
 * @param {{ x: number }} at Where it stands; change x to move it.
 * @returns {Tr2IntSkinnedObject}
 */
function Character(at)
{
  const dynamic = new Tr2IntSkinnedObject(), palette = new Float32Array(12);
  Object.assign(dynamic, {
    PrePhysicsUpdate() {},
    PostPhysicsUpdate() {},
    SetLOD() {},
    GetWorldBoundingBox(min, max)
    {
      vec3.set(min, at.x - 0.5, -0.5, -0.5);
      vec3.set(max, at.x + 0.5, 0.5, 0.5);
      return true;
    },
    GetSkinningTransform: () => dynamic.transform,
    GetSkinningMatrices: () => palette
  });
  return dynamic;
}

/**
 * An interior with the default map res:/interior_cube.dds, cell A at x 0 with its own map res:/a_cube.dds, cell B at
 * x 10 with none, updated once so the cells have boxes.
 * @param {import("node:test").TestContext} t The test.
 * @returns {{ interior: CjsSpaceInterior, a: CjsSpaceInteriorCell, b: CjsSpaceInteriorCell, update: () => void }}
 */
function Interior(t)
{
  const interior = new CjsSpaceInterior(), scene = new EveSpaceScene();
  interior.reflectionMapPath = "res:/interior_cube.dds";
  interior._OnNotifyMember("reflectionMapPath");
  const a = Cell(t, 0, "res:/a_cube.dds"), b = Cell(t, 10, "");
  interior.AddToEffectChildrenList(a);
  interior.AddToEffectChildrenList(b);
  const update = () =>
  {
    interior.UpdateSyncronous(scene.updateContext);
    interior.UpdateAsyncronous(scene.updateContext);
  };
  update();
  return { interior, a, b, update };
}

const stored = cell => cell.variableStore.FindVariable("CellReflectionMap").GetValue();

test("a cell's own reflection map takes the place of its interior's, and its statics' effects read its store", t =>
{
  const { a, b, update } = Interior(t);
  update();

  const own = blue.resMan.GetResource("res:/a_cube.dds"), interiorMap = blue.resMan.GetResource("res:/interior_cube.dds");
  assert.notEqual(own, interiorMap);
  assert.equal(stored(a), own, "cell A holds its own map");
  assert.equal(stored(b), interiorMap, "cell B holds the interior's");

  for (const cell of [ a, b ])
  {
    const effect = cell.objects[0].mesh.transparentAreas[0].effect;
    assert.equal(effect.GetVariableStore(), cell.variableStore, "the glass reads its own cell's store");
  }
});

test("a new cell's store holds an empty CellReflectionMap before any update, so an effect that binds first finds it (Interior/Tr2InteriorCell.cpp:34-37 at trinity 24d033fa~1)", () =>
{
  const cell = new CjsSpaceInteriorCell();
  const variable = cell.variableStore.FindVariable("CellReflectionMap");
  assert.notEqual(variable, null);
  assert.equal(variable.GetValue(), null);
});

test("a cell filled without the list's insert, as a load fills it, hands its store to its statics' effects when initialized (Interior/Tr2InteriorCell.cpp:64-67 at trinity 24d033fa~1)", t =>
{
  const cell = new CjsSpaceInteriorCell();
  const quiet = t.mock.method(cell, "OnListModified", () => {});
  for (const mesh of CjsSpaceInteriorStatics.buildMeshes(Glass(), [ 0, 0, 0 ], [ 0, 0, 0, 1 ], true)) cell.objects.Append(mesh);
  quiet.mock.restore();
  const effect = cell.objects[0].mesh.transparentAreas[0].effect;
  assert.notEqual(effect.GetVariableStore(), cell.variableStore, "the list's insert did not run");

  cell.Initialize();
  assert.equal(effect.GetVariableStore(), cell.variableStore);
});

test("an interior given its map path without the notify, as a load gives it, loads the map when initialized (Interior/Tr2InteriorCell.cpp:59-62 at trinity 24d033fa~1)", () =>
{
  const interior = new CjsSpaceInterior();
  interior.reflectionMapPath = "res:/interior_cube.dds";
  assert.equal(interior._reflectionMap, null, "no notify ran");

  interior.Initialize();
  assert.equal(interior._reflectionMap, blue.resMan.GetResource("res:/interior_cube.dds"));
});

test("the interior's map reaches a cell with none of its own, and a change of it reaches the cell", t =>
{
  const { interior, b, update } = Interior(t);
  interior.reflectionMapPath = "res:/other_cube.dds";
  interior._OnNotifyMember("reflectionMapPath");
  update();
  assert.equal(stored(b), blue.resMan.GetResource("res:/other_cube.dds"));
});

test("a character crossing from one cell to another joins the second, leaves the first and takes the second's map", t =>
{
  const { interior, a, b, update } = Interior(t);
  const at = { x: 0 }, character = Character(at);
  AddAvatar(interior, character);
  const own = blue.resMan.GetResource("res:/a_cube.dds"), interiorMap = blue.resMan.GetResource("res:/interior_cube.dds");

  update();
  assert.deepEqual(a._dynamics, [ character ], "it is in cell A");
  assert.deepEqual(b._dynamics, [], "it is not in cell B");
  assert.deepEqual(character._cellReflectionMaps, [ own, own ], "it takes cell A's map");

  at.x = 10;
  update();
  assert.deepEqual(a._dynamics, [], "it has left cell A");
  assert.deepEqual(b._dynamics, [ character ], "it is in cell B");
  assert.deepEqual(character._cellReflectionMaps, [ own, interiorMap ], "cell B's map, the interior's, is the newer");

  at.x = 50;
  update();
  assert.deepEqual(b._dynamics, [], "outside both cells it is in neither");
  assert.deepEqual(character._cellReflectionMaps, [ interiorMap, own ], "leaving the newer map's cell swaps the pair (Tr2IntSkinnedObject.cpp:130-142)");
});
