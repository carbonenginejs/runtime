// TriGeometryRes's ray caster. A .cmf geometry's first ray session makes a Tr2RaycastGeometryRes that loads the file
// again and builds a BVH (TriGeometryRes.cpp:88-128, :1571-1590); its ray queries then ask the BVH (:1635-1699) and
// VisualizeBVH draws it (:2981-2987), which EveChildMesh's "BVH" debug option does (EveChildMesh.cpp:1327-1371). A
// .gr2 geometry, which Carbon gives no ray caster, keeps one that is ready at once and walks its resident meshes.
//
// A two-triangle .cmf written here runs everywhere; a shipped hull written to CMF by our writer runs when tools-core
// is up (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import assert from "node:assert/strict";
import { test, beforeEach, afterEach } from "node:test";
import { blue, BlueResMan } from "../../npm/dist/blue/index.js";
import { TriGeometryRes, Tr2RaycastGeometryRes } from "../../npm/dist/trinity/resources/geometry/index.js";
import { BoundingVolumeHierarchy, EveChildMesh } from "../../npm/dist/trinity/index.js";
import { CjsCmfFormat } from "../../npm/dist/resource/formats/cmf/index.js";
import { CjsGr2Format } from "../../npm/dist/resource/formats/gr2/index.js";
import { configureResourceManager } from "../support/configuredResMan.js";
import "../support/frameLoop.js";

const SERVER = process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510";

/** A unit quad at z = 0 as two triangles, one per area: area 0 covers x + y < 1, area 1 the rest. */
const QUAD = CjsCmfFormat.writeShared({ meshes: [ {
  name: "quad", minBounds: [ 0, 0, 0 ], maxBounds: [ 1, 1, 0 ],
  vertex: { position: [ 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0 ] },
  indices: [
    { name: "a", bytesPerIndex: 2, faces: [ 0, 1, 2 ] },
    { name: "b", bytesPerIndex: 2, faces: [ 1, 3, 2 ] }
  ]
} ] });

/**
 * A shipped hull written to CMF, or the reason to skip.
 *
 * @returns {Promise<{bytes: Uint8Array}|{skip: string}>} The bytes or the skip reason.
 */
async function Hull()
{
  let answer;
  try
  {
    answer = await fetch(`${SERVER}/eve/latest/resources/dx9/model/ship/amarr/battlecruiser/abc1/abc1_t1.gr2`, { signal: AbortSignal.timeout(60000) });
  }
  catch (error)
  {
    return { skip: `needs tools-core at ${SERVER} (${error.message})` };
  }
  if (!answer.ok) return { skip: `tools-core answered ${answer.status}` };
  return { bytes: await CjsCmfFormat.writeSharedAsync(CjsGr2Format.read(new Uint8Array(await answer.arrayBuffer()))) };
}

const hull = await Hull();

let previous;
beforeEach(() => { previous = blue.resMan; });
afterEach(() => { try { blue.resMan.Clear(); } finally { blue.resMan = previous; } });

/**
 * A geometry loaded from `path` through a resMan whose source answers `bytes` for every path.
 *
 * @param {string} path The geometry's path.
 * @param {Uint8Array} bytes The file.
 * @returns {Promise<TriGeometryRes>} The loaded geometry.
 */
async function Load(path, bytes)
{
  await configureResourceManager(new BlueResMan(), { extensions: { cmf: TriGeometryRes } });
  blue.resMan.SetSource({ Read() { return bytes; } });
  const geometry = new TriGeometryRes();
  geometry.Initialize(path, "cmf");
  await blue.resMan.Ready(geometry);
  assert.equal(geometry.IsGood(), true, path);
  return geometry;
}

/**
 * Opens a ray session and waits for the ray caster's load.
 *
 * @param {TriGeometryRes} geometry The geometry.
 * @returns {Promise<void>}
 */
async function Prepare(geometry)
{
  geometry.PrepareRayCaster();
  await blue.resMan.Ready(geometry._raycastGeometry);
}

test("a .cmf geometry's first ray session loads a ray caster with one tree per area of each mesh's first LOD", async () =>
{
  const geometry = await Load("res:/model/quad.cmf", QUAD);
  geometry.PrepareRayCaster();
  const raycaster = geometry._raycastGeometry;
  assert.equal(geometry.IsRayCasterReady(), false, "the ray caster loads first");
  assert.deepEqual(raycaster.lodIndices, [ 0 ]);

  await blue.resMan.Ready(raycaster);
  assert.equal(geometry.IsRayCasterReady(), true);
  assert.equal(geometry.HasRayCasterPreparationFailed(), false);
  assert.equal(raycaster.GetBVH()._areaTrees.length, 2);

  geometry.PrepareRayCaster();
  assert.equal(geometry._raycastGeometry, raycaster, "a second session shares it");
  geometry.ResetRayCaster();
  assert.equal(geometry.IsRayCasterReady(), true);
  geometry.ResetRayCaster();
  assert.equal(geometry._raycastGeometry, null, "the last session lets it go");
});

test("a .cmf geometry's ray queries ask the BVH: distance, position, the triangle's normal, and one area index", async () =>
{
  const geometry = await Load("res:/model/quad.cmf", QUAD);
  await Prepare(geometry);

  const hit = {};
  assert.equal(geometry.GetIntersectionPoints([ 0.75, 0.75, 1 ], [ 0, 0, -2 ], hit), true);
  assert.equal(hit.distance, 0.5);
  assert.deepEqual(Array.from(hit.position), [ 0.75, 0.75, 0 ]);
  // Triangle 1 is (1,0,0) (1,1,0) (0,1,0): Cross( p2 - p1, p3 - p1 ) = Cross( (0,1,0), (-1,1,0) ).
  assert.deepEqual(Array.from(hit.unnormalizedNormal, value => value + 0), [ 0, 0, 1 ]);
  assert.equal(hit.boneIndex, undefined, "the quad has no bone indices");
  assert.equal(hit.point, undefined, "the BVH answer has Carbon's members only");

  assert.equal(geometry.GetIntersectionPoints([ 0.75, 0.75, 1 ], [ 0, 0, -2 ], {}, 0), false, "area 0 is the other triangle");
  assert.equal(geometry.GetIntersectionPoints([ 0.75, 0.75, 1 ], [ 0, 0, -2 ], {}, 1), true);
  assert.equal(geometry.GetIntersectionPoints([ 0.75, 0.75, 1 ], [ 0, 0, -2 ], {}, -1, 0.25), false, "the ray ends first");
  assert.equal(geometry.GetIntersectionPoints([ 2, 2, 1 ], [ 0, 0, -2 ], {}), false);
});

test("before its ray caster is ready, a .cmf geometry walks its CPU meshes", async () =>
{
  const geometry = await Load("res:/model/quad.cmf", QUAD);
  geometry.PrepareRayCaster();
  const hit = {};
  assert.equal(geometry.GetIntersectionPoints([ 0.25, 0.25, 1 ], [ 0, 0, -2 ], hit), true);
  assert.ok(Math.abs(hit.distance - 0.5) < 1e-6);
  assert.equal(hit.areaIndex, 0, "the walk reports its area");
});

test("the ray caster's load fails without one LOD index per mesh, or with one past its mesh's LODs", async () =>
{
  await Load("res:/model/quad.cmf", QUAD);
  for (const lodIndices of [ [], [ 0, 0 ], [ 1 ] ])
  {
    const raycaster = new Tr2RaycastGeometryRes();
    raycaster.SetLodIndices(lodIndices);
    raycaster.Initialize("res:/model/quad.cmf", "cmf");
    await assert.rejects(blue.resMan.Ready(raycaster), JSON.stringify(lodIndices));
    assert.equal(raycaster.IsPrepared(), true, JSON.stringify(lodIndices));
    assert.equal(raycaster.IsGood(), false, JSON.stringify(lodIndices));
  }
});

test("DestroyRayCaster cancels a ray caster still loading; the open session sees a failure", async () =>
{
  const geometry = await Load("res:/model/quad.cmf", QUAD);
  geometry.PrepareRayCaster();
  const raycaster = geometry._raycastGeometry;
  geometry.DestroyRayCaster();
  assert.equal(raycaster.IsLoading(), false);
  assert.equal(geometry.HasRayCasterPreparationFailed(), true);
  geometry.ResetRayCaster();
  assert.equal(geometry.HasRayCasterPreparationFailed(), false);
});

test("a .gr2 geometry's ray caster is ready at once, has an empty BVH and walks the CPU meshes", async () =>
{
  // The .cmf data installed under a .gr2 path, as a .gr2 read installs CMF data.
  const geometry = await Load("res:/model/quad.cmf", QUAD);
  geometry.path = "res:/model/quad.gr2";
  geometry.PrepareRayCaster();
  assert.equal(geometry.IsRayCasterReady(), true);
  assert.equal(geometry._raycastGeometry.GetBVH()._areaTrees.length, 0);

  const hit = {};
  assert.equal(geometry.GetIntersectionPoints([ 0.75, 0.75, 1 ], [ 0, 0, -2 ], hit, 1), true);
  assert.ok(Math.abs(hit.distance - 0.5) < 1e-6);
  assert.equal(hit.areaIndex, 1, "the walk reports its area");

  const boxes = [];
  geometry.VisualizeBVH(null, new Float32Array(16), { DrawBox__Transform: (...args) => boxes.push(args) });
  assert.equal(boxes.length, 0);
});

test("VisualizeBVH draws the BVH once the ray caster is ready", async () =>
{
  const geometry = await Load("res:/model/quad.cmf", QUAD);
  const boxes = [];
  const renderer = { DrawBox__Transform: (...args) => boxes.push(args) };
  geometry.PrepareRayCaster();
  geometry.VisualizeBVH(null, new Float32Array(16), renderer);
  assert.equal(boxes.length, 0, "nothing while it loads");

  await blue.resMan.Ready(geometry._raycastGeometry);
  geometry.VisualizeBVH(null, new Float32Array(16), renderer);
  assert.equal(boxes.length, 2, "one leaf per area");
});

test("EveChildMesh's BVH debug option opens a ray session, draws the BVH once ready, and closes it when turned off", async () =>
{
  const geometry = await Load("res:/model/quad.cmf", QUAD);
  const child = new EveChildMesh();
  child.mesh = { RenderDebugInfo() {}, GetGeometryResource: () => geometry };
  const boxes = [];
  let bvhOption = true;
  const renderer = {
    HasOption: (_owner, name) => name === "BVH" && bvhOption,
    DrawBox__Transform: (...args) => boxes.push(args)
  };

  child.RenderDebugInfo(renderer);
  assert.equal(geometry._raycastUsers, 1);
  assert.equal(boxes.length, 0, "nothing while the ray caster loads");

  await blue.resMan.Ready(geometry._raycastGeometry);
  child.RenderDebugInfo(renderer);
  child.RenderDebugInfo(renderer);
  assert.equal(geometry._raycastUsers, 1, "one session for as long as the option is on");
  assert.equal(boxes.length, 4);
  assert.equal(boxes[0][1], child.worldTransform);

  bvhOption = false;
  child.RenderDebugInfo(renderer);
  assert.equal(geometry._raycastUsers, 0);
  assert.equal(geometry._raycastGeometry, null);
  assert.equal(child._bvhVisualizationGeometry, null);
});

test("on a shipped hull, the BVH's nearest hit matches the CPU walk's", { skip: hull.skip ?? false, timeout: 300000 }, async () =>
{
  const geometry = await Load("res:/model/abc1_t1.cmf", hull.bytes);
  await Prepare(geometry);
  assert.equal(geometry.IsRayCasterReady(), true);
  assert.equal(geometry._raycastGeometry.GetBVH().constructor, BoundingVolumeHierarchy);

  let seed = 7;
  const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  let hits = 0;
  for (let i = 0; i < 60; i++)
  {
    const origin = [ (random() - 0.5) * 2000, (random() - 0.5) * 2000, (random() - 0.5) * 2000 ];
    const target = [ (random() - 0.5) * 200, (random() - 0.5) * 200, (random() - 0.5) * 200 ];
    const direction = [ target[0] - origin[0], target[1] - origin[1], target[2] - origin[2] ];
    const viaBVH = {}, viaWalk = {};
    const hitBVH = geometry.GetIntersectionPoints(origin, direction, viaBVH);
    const hitWalk = geometry._IntersectRaycastGeometry(origin, direction, viaWalk, -1, Infinity);
    assert.equal(hitBVH, hitWalk, `ray ${i}`);
    if (!hitBVH) continue;
    hits++;
    assert.ok(Math.abs(viaBVH.distance - viaWalk.distance) <= 1e-5 * Math.max(1, viaWalk.distance), `ray ${i}: ${viaBVH.distance} against ${viaWalk.distance}`);
  }
  assert.ok(hits > 10, `${hits} of 60 rays hit`);
});
