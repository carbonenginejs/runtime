// Incarna's SH probes in a space interior: Tr2SHProbeRes reads a .shp file's probe sets with the .shp reader
// (Tr2SHProbeRes.cpp at trinity 848a0e725~1); a cell looks its probes up trilinearly in its own space
// (Tr2InteriorCell::GetSHProbe at trinity 24d033fa~1); the interior blends each character's SH over the cells holding its
// probe point, weighted by depth (Tr2InteriorScene::UpdateSecondaryLighting at trinity 40395591a~1), and hands it to the
// character's renderable in the space entries' SH form, in place of the SH the interior samples.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsSpaceInterior, CjsSpaceInteriorCell, CjsSpaceInteriorStatics, Tr2IntSkinnedObject, Tr2SHProbeRes } from "../../../npm/dist/character/index.js";
import { EveSpaceScene } from "../../../npm/dist/trinity/index.js";
import { BlueAsyncRes, BlueResMan } from "../../../npm/dist/blue/index.js";
import { vec3 } from "../../../npm/dist/global/math/vec3.js";
import { composeStubResMan } from "../../support/stubResMan.js";
import { prepareResourceFixture } from "../../support/resourceFixtures.js";
import { clientResources } from "../../support/clientResources.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { AddAvatar } from "./spaceInteriorFakes.js";

const resources = await clientResources();
const probes = new Map();
composeStubResMan(path => probes.get(path) ?? null);

/**
 * A .shp file's bytes: the version, then each set's resolutions, transform and three matrices per probe, every probe's
 * the same.
 * @param {number} version The version.
 * @param {Array<{ resolution: number[], transform: number[], matrices: number[][] }>} sets The sets.
 * @returns {Uint8Array}
 */
function Shp(version, sets)
{
  const floats = sets.reduce((sum, set) => sum + 19 + set.resolution[0] * set.resolution[1] * set.resolution[2] * 48, 2);
  const view = new DataView(new ArrayBuffer(floats * 4));
  view.setUint32(0, version, true);
  view.setUint32(4, sets.length, true);
  let offset = 8;
  for (const set of sets)
  {
    set.resolution.forEach((value, i) => view.setUint32(offset + i * 4, value, true));
    set.transform.forEach((value, i) => view.setFloat32(offset + 12 + i * 4, value, true));
    offset += 76;
    for (let probe = 0; probe < set.resolution[0] * set.resolution[1] * set.resolution[2]; probe++)
    {
      for (const matrix of set.matrices) for (let k = 0; k < 16; k++, offset += 4) view.setFloat32(offset, matrix[k], true);
    }
  }
  return new Uint8Array(view.buffer);
}

/** A matrix whose only nonzero element is the constant band, value. */
const constant = value => [ 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, value ];

/** A 2x2x2 set over a 4 m cube about the cell's origin (the transform scales by 1/4). */
const cube = matrices => ({ resolution: [ 2, 2, 2 ], transform: [ 0.25, 0, 0, 0, 0, 0.25, 0, 0, 0, 0, 0.25, 0, 0, 0, 0, 1 ], matrices });

/**
 * A loaded probe resource from bytes, as resMan would hand it.
 * @param {Uint8Array} bytes The file.
 * @returns {{ resource: Tr2SHProbeRes, result: number }}
 */
function Load(bytes)
{
  const resource = new Tr2SHProbeRes();
  resource._dataStream = { form: "bytes", data: bytes };
  const result = resource._DoLoad();
  resource._dataStream = null;
  if (result === BlueAsyncRes.LoadingResult.LR_SUCCESS) prepareResourceFixture(resource);
  return { resource, result };
}

test("Tr2SHProbeRes holds its file's probe set, and a file the reader refuses fails its load", () =>
{
  const { resource, result } = Load(Shp(2, [ cube([ constant(1), constant(2), constant(3) ]) ]));
  assert.equal(result, BlueAsyncRes.LoadingResult.LR_SUCCESS);
  assert.equal(resource.GetProbeSetCount(), 1);
  const set = { resolutionX: 0, resolutionY: 0, resolutionZ: 0, transform: new Float32Array(16), shData: null };
  assert.equal(resource.GetProbeSet(0, set), true);
  assert.deepEqual([ set.resolutionX, set.resolutionY, set.resolutionZ ], [ 2, 2, 2 ]);
  assert.equal(set.transform[0], 0.25);
  assert.deepEqual([ set.shData[15], set.shData[31], set.shData[47] ], [ 1, 2, 3 ], "each probe holds red, green and blue");
  assert.equal(resource.GetProbeSet(1, set), false);

  assert.equal(Load(Shp(20110118, [ cube([ constant(1), constant(2), constant(3) ]) ])).result, BlueAsyncRes.LoadingResult.LR_FAILED);
});

test("the space entries' SH form of a probe matrix gives its quadratic form over every unit normal", () =>
{
  const m = [ 0.5, 0.1, 0.2, 0.3, 0.1, -0.4, 0.05, 0.6, 0.2, 0.05, 0.25, -0.7, 0.3, 0.6, -0.7, 1.5 ];
  const sh = CjsSpaceInterior.shLightingFromProbeMatrices(m, m, m, new Float32Array(28));
  for (const n of [ [ 1, 0, 0 ], [ 0, 1, 0 ], [ 0, 0, 1 ], [ 0.6, 0.48, 0.64 ], [ -0.36, 0.8, -0.48 ] ])
  {
    const v = [ ...n, 1 ];
    let expected = 0;
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) expected += v[r] * m[r * 4 + c] * v[c];
    // EvaluateShLighting (SpaceObjectLighting.fxh), red channel, before its clamp at 0.
    const [ x, y, z ] = n, q = [ y * x, z * y, z * z, x * z ];
    const evaluated = sh[0] * x + sh[1] * y + sh[2] * z + sh[3] + sh[12] * q[0] + sh[13] * q[1] + sh[14] * q[2] + sh[15] * q[3] + sh[24] * (x * x - y * y);
    assert.ok(Math.abs(evaluated - expected) < 1e-5, `${n}: ${evaluated} against ${expected}`);
  }
});

/**
 * A cell at x with a 4 m glass static (mocked bounds) and the probe file path given its probes.
 * @param {import("node:test").TestContext} t The test.
 * @param {number} x The cell's x in the interior.
 * @param {string} path The probe path.
 * @param {number} base The red constant band; green and blue are base + 1 and base + 2.
 * @returns {CjsSpaceInteriorCell}
 */
function Cell(t, x, path, base)
{
  probes.set(path, Load(Shp(2, [ cube([ constant(base), constant(base + 1), constant(base + 2) ]) ])).resource);
  const cell = new CjsSpaceInteriorCell();
  vec3.set(cell.translation, x, 0, 0);
  cell.shProbeResPath = path;
  cell._OnNotifyMember("shProbeResPath");
  const record = { _type: "Tr2InteriorStatic", name: "piece", detailMeshes: [ { _type: "Tr2Mesh", name: "detail", geometryResPath: "res:/piece.gr2", meshIndex: 0 } ] };
  for (const mesh of CjsSpaceInteriorStatics.buildMeshes(record, [ 0, 0, 0 ], [ 0, 0, 0, 1 ], true))
  {
    t.mock.method(mesh.mesh, "GetBounds", () => ({ min: [ -2, -2, -2 ], max: [ 2, 2, 2 ] }));
    cell.objects.Append(mesh);
  }
  return cell;
}

test("a character takes its SH from the probes of the cell it stands in, crossing to the next, and the interior's outside them", t =>
{
  const interior = new CjsSpaceInterior(), scene = new EveSpaceScene();
  interior.AddToEffectChildrenList(Cell(t, 0, "res:/a.shp", 1));
  interior.AddToEffectChildrenList(Cell(t, 10, "res:/b.shp", 4));
  interior._shLightingCoefficients.fill(0.5);

  const at = { x: 0 }, character = new Tr2IntSkinnedObject(), palette = new Float32Array(12);
  Object.assign(character, {
    PrePhysicsUpdate() {},
    PostPhysicsUpdate() {},
    SetLOD() {},
    GetWorldBoundingBox(min, max)
    {
      vec3.set(min, at.x - 0.5, -0.5, -0.5);
      vec3.set(max, at.x + 0.5, 0.5, 0.5);
      return true;
    },
    GetSkinningTransform: () => character.transform,
    GetSkinningMatrices: () => palette
  });
  AddAvatar(interior, character);
  const sh = () => Array.from(interior._characters[0]._perObjectData.shLighting);
  const expected = base => Array.from(CjsSpaceInterior.shLightingFromProbeMatrices(constant(base), constant(base + 1), constant(base + 2), new Float32Array(28)));
  const update = () =>
  {
    interior.UpdateSyncronous(scene.updateContext);
    interior.UpdateAsyncronous(scene.updateContext);
  };

  update();
  update();
  assert.deepEqual(sh(), expected(1), "in cell A, cell A's probes");
  assert.equal(character.GetRedLightProbeMatrix()[15], 1, "the blend is written into the character's matrices");

  at.x = 10;
  update();
  assert.deepEqual(sh(), expected(4), "in cell B, cell B's probes, looked up in cell B's own space");

  at.x = 50;
  update();
  assert.deepEqual(sh(), new Array(28).fill(0.5), "outside every probe cell, the interior's SH");
});

test("Carbon known defect CE-391, fixed: at exactly an axis's last probe the lookup stays on the grid", t =>
{
  const cell = Cell(t, 0, "res:/edge.shp", 1);
  const red = new Float32Array(16), green = new Float32Array(16), blue = new Float32Array(16);
  // The cell's origin is the 2x2x2 grid's last probe on every axis, where Carbon's second probe is the one past it,
  // past the set's data at the last probe (Tr2InteriorCell.cpp:287-289 at trinity 24d033fa~1).
  cell.GetSHProbe(vec3.fromValues(0, 0, 0), red, green, blue);
  assert.deepEqual([ red[15], green[15], blue[15] ], [ 1, 2, 3 ]);
});

test("a shipped .shp file loads through resMan", { skip: resources.skip ?? false, timeout: 120000 }, async t =>
{
  const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: path => resources.Read(path) } });
  await configureResourceManager(resMan);
  t.after(() => resMan.Clear());
  const resource = resMan.GetResource("res:/interiorcache/32578_0.shp");
  for (let i = 0; i < 600 && resource.IsLoading(); i++) await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(resource.IsGood(), true);
  const set = { resolutionX: 0, resolutionY: 0, resolutionZ: 0, transform: new Float32Array(16), shData: null };
  assert.equal(resource.GetProbeSet(0, set), true);
  assert.deepEqual([ set.resolutionX, set.resolutionY, set.resolutionZ ], [ 16, 8, 16 ]);
  assert.equal(set.shData.length, 16 * 8 * 16 * 48, "three matrices per probe fill the rest of the file");
});
