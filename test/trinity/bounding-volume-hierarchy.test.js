// BVH::BoundingVolumeHierarchy (Utilities/BVH.h, BVH.cpp) on real geometry. No .cmf ships, so shipped .gr2 files are
// written to CMF by our writer and read back with CjsCmfFormat, the data Tr2RaycastGeometryRes's load hands the
// hierarchy. The files come from tools-core (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the tests that need
// them skip when it is not running.
import assert from "node:assert/strict";
import { test } from "node:test";
import { BoundingVolumeHierarchy, IntersectTriXM } from "../../npm/dist/trinity/index.js";
import { ITr2DebugRenderer2, Tr2DebugColor, Tr2DebugObjectReference } from "../../npm/dist/blue/index.js";
import { CjsCmfFormat } from "../../npm/dist/resource/formats/cmf/index.js";
import { CjsGr2Format } from "../../npm/dist/resource/formats/gr2/index.js";

const SERVER = process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510";
const RAY_LENGTH = 3.4028234663852886e38;

/**
 * One shipped .gr2 as CMF data, or the reason to skip.
 *
 * @param {string} path The file's path under res:/.
 * @returns {Promise<{content: object}|{skip: string}>} The CMF data or the skip reason.
 */
async function Load(path)
{
  let answer;
  try
  {
    answer = await fetch(`${SERVER}/eve/latest/resources/${path}`, { signal: AbortSignal.timeout(60000) });
  }
  catch (error)
  {
    return { skip: `needs tools-core at ${SERVER} (${error.message})` };
  }
  if (!answer.ok) return { skip: `tools-core answered ${answer.status} for ${path}` };
  const bytes = await CjsCmfFormat.writeSharedAsync(CjsGr2Format.read(new Uint8Array(await answer.arrayBuffer())));
  return { content: await CjsCmfFormat.readAsync(bytes) };
}

const hull = await Load("dx9/model/ship/amarr/battlecruiser/abc1/abc1_t1.gr2");
const jacket = await Load("graphics/character/female/paperdoll/outer/jacketcmf01/jacketcmf01.gr2");

/**
 * The hierarchy over each mesh's first LOD.
 *
 * @param {object} content CMF data.
 * @returns {BoundingVolumeHierarchy} The hierarchy.
 */
function Build(content)
{
  return BoundingVolumeHierarchy.create__Content(content, content.meshes.map(() => 0));
}

/**
 * One triangle of a mesh's first LOD, from the reader's own channels, as the hierarchy stores triangles.
 *
 * @param {object} mesh A CMF mesh.
 * @param {number} areaIndex The area.
 * @param {number} element The triangle's index in the LOD's index buffer.
 * @returns {{vertex0: Float32Array, edge1: Float32Array, edge2: Float32Array}} The triangle.
 */
function Triangle(mesh, areaIndex, element)
{
  const lod = mesh.lods[0];
  const group = lod.indices[areaIndex];
  const stride = mesh.decl.find(item => item.usage === "Position").elementCount;
  const position = lod.vertex.position;
  const corner = k => Float32Array.from([ 0, 1, 2 ], c => position[group.faces[(element - group.firstElement) * 3 + k] * stride + c]);
  const vertex0 = corner(0), edge1 = corner(1), edge2 = corner(2);
  for (let c = 0; c < 3; c++)
  {
    edge1[c] -= vertex0[c];
    edge2[c] -= vertex0[c];
  }
  return { vertex0, edge1, edge2 };
}

/**
 * The nearest hit of a ray on every triangle of the chosen meshes and areas, tested one by one.
 *
 * @param {object} content CMF data.
 * @param {object} ray The ray.
 * @param {(meshIndex: number, areaIndex: number) => boolean} accept Which areas take part.
 * @returns {{meshIndex: number, primitive: number, distance: number}|null} The hit, or null.
 */
function BruteForce(content, ray, accept)
{
  if (!TRIANGLES.has(content))
  {
    const triangles = [];
    for (let meshIndex = 0; meshIndex < content.meshes.length; meshIndex++)
    {
      const mesh = content.meshes[meshIndex];
      for (let areaIndex = 0; areaIndex < mesh.lods[0].areas.length; areaIndex++)
      {
        const area = mesh.lods[0].areas[areaIndex];
        for (let element = area.firstElement; element < area.firstElement + area.elementCount; element++)
        {
          triangles.push({ meshIndex, areaIndex, element, ...Triangle(mesh, areaIndex, element) });
        }
      }
    }
    TRIANGLES.set(content, triangles);
  }

  let best = null;
  for (const triangle of TRIANGLES.get(content))
  {
    if (!accept(triangle.meshIndex, triangle.areaIndex)) continue;
    const hit = IntersectTriXM(triangle.vertex0, triangle.edge1, triangle.edge2, ray.origin, ray.direction);
    if (hit !== null && (best === null || hit.dist < best.distance))
    {
      best = { meshIndex: triangle.meshIndex, areaIndex: triangle.areaIndex, primitive: triangle.element, distance: hit.dist };
    }
  }
  return best;
}

/** Each content's triangles, as BruteForce walks them. */
const TRIANGLES = new Map();

/**
 * Deterministic rays from a shell around the content's first mesh toward points inside its bounds.
 *
 * @param {object} content CMF data.
 * @param {number} count How many rays.
 * @returns {object[]} The rays.
 */
function Rays(content, count)
{
  const lod = content.meshes[0].lods[0];
  const position = lod.vertex.position;
  const min = [ Infinity, Infinity, Infinity ], max = [ -Infinity, -Infinity, -Infinity ];
  for (let i = 0; i < position.length; i += 3)
  {
    for (let c = 0; c < 3; c++)
    {
      min[c] = Math.min(min[c], position[i + c]);
      max[c] = Math.max(max[c], position[i + c]);
    }
  }
  let seed = 12345;
  const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const rays = [];
  for (let i = 0; i < count; i++)
  {
    const target = [ 0, 1, 2 ].map(c => min[c] + random() * (max[c] - min[c]));
    const origin = [ 0, 1, 2 ].map(c => min[c] + (random() * 3 - 1) * (max[c] - min[c]));
    rays.push({
      origin: Float32Array.from(origin),
      direction: Float32Array.from([ 0, 1, 2 ], c => target[c] - origin[c])
    });
  }
  return rays;
}

test("builds one tree per area of each triangle-list mesh, each triangle once, leaves within four triangles and their bounds", { skip: hull.skip ?? false, timeout: 120000 }, () =>
{
  const content = hull.content;
  const bvh = Build(content);

  let treeIndex = 0;
  for (let meshIndex = 0; meshIndex < content.meshes.length; meshIndex++)
  {
    const mesh = content.meshes[meshIndex];
    assert.equal(mesh.topology, "TriangleList");
    assert.equal(bvh._areaOffsets[meshIndex], treeIndex);
    for (let areaIndex = 0; areaIndex < mesh.lods[0].areas.length; areaIndex++)
    {
      const area = mesh.lods[0].areas[areaIndex];
      const tree = bvh._areaTrees[treeIndex++];
      const elements = tree.triangles.map(triangle => triangle.element).sort((a, b) => a - b);
      assert.deepEqual(elements, Array.from({ length: area.elementCount }, (_, i) => area.firstElement + i));
      assert.ok(tree.nodes.length <= 2 * area.elementCount - 1);

      const covered = new Array(tree.triangles.length).fill(0);
      for (const node of tree.nodes)
      {
        if (!node.leaf)
        {
          assert.equal(node.numObj, 2);
          for (const child of [ tree.nodes[node.firstChildIndex], tree.nodes[node.firstChildIndex + 1] ])
          {
            for (let c = 0; c < 3; c++)
            {
              assert.ok(child.boundsMin[c] >= node.boundsMin[c] && child.boundsMax[c] <= node.boundsMax[c]);
            }
          }
          continue;
        }
        assert.ok(node.numObj >= 1 && node.numObj <= 4);
        for (let i = node.firstChildIndex; i < node.firstChildIndex + node.numObj; i++)
        {
          covered[i]++;
          const triangle = tree.triangles[i];
          for (let c = 0; c < 3; c++)
          {
            for (const value of [ triangle.vertex0[c], Math.fround(triangle.vertex0[c] + triangle.edge1[c]), Math.fround(triangle.vertex0[c] + triangle.edge2[c]) ])
            {
              assert.ok(value >= node.boundsMin[c] - 1e-3 && value <= node.boundsMax[c] + 1e-3);
            }
          }
        }
      }
      assert.ok(covered.every(count => count === 1), "every triangle sits in exactly one leaf");
    }
  }
  assert.equal(bvh._areaTrees.length, treeIndex);
});

test("IntersectAll finds the nearest triangle a walk over every triangle finds", { skip: hull.skip ?? false, timeout: 300000 }, () =>
{
  const content = hull.content;
  const bvh = Build(content);
  const stack = [];
  let hits = 0;
  for (const ray of Rays(content, 120))
  {
    const expected = BruteForce(content, ray, () => true);
    const result = { meshIndex: -1, primitive: -1, u: 0, v: 0, distance: 0 };
    const hit = bvh.IntersectAll(stack, ray, RAY_LENGTH, result);
    assert.equal(hit, expected !== null);
    if (!hit) continue;
    hits++;
    assert.equal(result.distance, expected.distance);

    // A tie may report another triangle at the same distance; it must give the same answer.
    const mesh = content.meshes[result.meshIndex];
    const areaIndex = mesh.lods[0].areas.findIndex(area => result.primitive >= area.firstElement && result.primitive < area.firstElement + area.elementCount);
    const triangle = Triangle(mesh, areaIndex, result.primitive);
    const own = IntersectTriXM(triangle.vertex0, triangle.edge1, triangle.edge2, ray.origin, ray.direction);
    assert.deepEqual([ own.dist, own.u, own.v ], [ result.distance, result.u, result.v ]);
  }
  assert.ok(hits > 40, `${hits} of 120 rays hit`);
});

test("IntersectArea, IntersectMesh and IntersectAreaAcrossMeshes walk only their area or mesh", { skip: hull.skip ?? false, timeout: 300000 }, () =>
{
  const content = hull.content;
  const bvh = Build(content);
  const stack = [];
  for (const ray of Rays(content, 40))
  {
    const cases = [
      [ (stackIn, result) => bvh.IntersectArea(stackIn, ray, RAY_LENGTH, 0, 1, result), (m, a) => m === 0 && a === 1 ],
      [ (stackIn, result) => bvh.IntersectMesh(stackIn, ray, RAY_LENGTH, 2, result), m => m === 2 ],
      [ (stackIn, result) => bvh.IntersectAreaAcrossMeshes(stackIn, ray, RAY_LENGTH, 0, result), (_m, a) => a === 0 ]
    ];
    for (const [ query, accept ] of cases)
    {
      const expected = BruteForce(content, ray, accept);
      const result = { meshIndex: -1, primitive: -1, u: 0, v: 0, distance: 0 };
      assert.equal(query(stack, result), expected !== null);
      if (expected === null) continue;
      assert.equal(result.distance, expected.distance);
      assert.ok(accept(result.meshIndex, content.meshes[result.meshIndex].lods[0].areas.findIndex(area => result.primitive >= area.firstElement && result.primitive < area.firstElement + area.elementCount)));
    }
  }
});

test("a ray that ends before the nearest triangle misses and leaves the result alone", { skip: hull.skip ?? false, timeout: 120000 }, () =>
{
  const content = hull.content;
  const bvh = Build(content);
  const stack = [];
  const ray = Rays(content, 120).find(candidate => BruteForce(content, candidate, () => true) !== null);
  const result = { meshIndex: -1, primitive: -1, u: 0, v: 0, distance: 0 };
  assert.equal(bvh.IntersectAll(stack, ray, RAY_LENGTH, result), true);

  const short = { meshIndex: -1, primitive: -1, u: 0, v: 0, distance: 0 };
  assert.equal(bvh.IntersectAll(stack, ray, result.distance * 0.5, short), false);
  assert.deepEqual(short, { meshIndex: -1, primitive: -1, u: 0, v: 0, distance: 0 });
});

test("GetIndices rebuilds the LOD's index buffer and GetPositions gives three floats per vertex; a hull has no bones or colours", { skip: hull.skip ?? false, timeout: 120000 }, () =>
{
  const content = hull.content;
  const bvh = Build(content);
  const lod = content.meshes[0].lods[0];

  const indices = bvh.GetIndices(0);
  assert.equal(indices.length, lod.ib.size / lod.ib.stride);
  for (const group of lod.indices)
  {
    assert.deepEqual(Array.from(indices.subarray(group.firstElement * 3, group.firstElement * 3 + group.faces.length)), group.faces);
  }

  const positions = bvh.GetPositions(0);
  assert.equal(positions.length, lod.vb.size / lod.vb.stride * 3);
  assert.deepEqual(Array.from(positions), lod.vertex.position.map(Math.fround));

  assert.equal(bvh.GetBones(0), null);
  assert.equal(bvh.GetColors(0), null);
});

test("GetBones gives each vertex's four bone indices on a skinned mesh", { skip: jacket.skip ?? false, timeout: 120000 }, () =>
{
  const content = jacket.content;
  const bvh = Build(content);
  const mesh = content.meshes[0];
  const element = mesh.decl.find(item => item.usage === "BoneIndices");
  assert.ok(element, "the jacket is skinned");

  const bones = bvh.GetBones(0);
  const channel = mesh.lods[0].vertex.blendIndice;
  const count = mesh.lods[0].vb.size / mesh.lods[0].vb.stride;
  assert.equal(bones.length, count * 4);
  for (let vertex = 0; vertex < count; vertex++)
  {
    for (let k = 0; k < Math.min(element.elementCount, 4); k++)
    {
      assert.equal(bones[vertex * 4 + k], channel[vertex * element.elementCount + k]);
    }
  }
});

test("a mesh that is not a triangle list gets no trees, and every query on it misses", () =>
{
  const content = { meshes: [ { topology: "PointList", areas: [ { name: "points" } ], lods: [ { areas: [ { firstElement: 0, elementCount: 3 } ] } ] } ] };
  const bvh = BoundingVolumeHierarchy.create__Content(content, [ 0 ]);
  assert.deepEqual(bvh._areaOffsets, [ 0xffffffff ]);
  assert.deepEqual(bvh._areaTrees, []);

  const ray = { origin: Float32Array.of(0, 0, -1), direction: Float32Array.of(0, 0, 1) };
  const result = { meshIndex: -1, primitive: -1, u: 0, v: 0, distance: 0 };
  assert.equal(bvh.IntersectArea([], ray, RAY_LENGTH, 0, 0, result), false);
  assert.equal(bvh.IntersectMesh([], ray, RAY_LENGTH, 0, result), false);
  assert.equal(bvh.IntersectAll([], ray, RAY_LENGTH, result), false);
  assert.equal(bvh.IntersectAreaAcrossMeshes([], ray, RAY_LENGTH, 0, result), false);
});

test("an area with no triangles has an empty tree that no ray hits", () =>
{
  const tree = BoundingVolumeHierarchy.createTree(new Uint32Array(0), new Float32Array(0), 0, 0);
  assert.deepEqual(tree, { triangles: [], nodes: [] });
  const ray = { origin: Float32Array.of(0, 0, -1), direction: Float32Array.of(0, 0, 1) };
  assert.equal(BoundingVolumeHierarchy.intersection(tree, [], ray, RAY_LENGTH, {}), false);
});

test("Visualize draws every node as a wireframe box under the transform, red for a leaf and white for an inner node", { skip: hull.skip ?? false, timeout: 120000 }, () =>
{
  const bvh = Build(hull.content);
  const owner = Tr2DebugObjectReference.create__Object(bvh);
  const transform = new Float32Array(16);
  const calls = [];
  const renderer = { DrawBox__Transform: (...args) => calls.push(args) };
  bvh.Visualize(owner, transform, renderer);

  const nodes = bvh._areaTrees.flatMap(tree => tree.nodes);
  assert.equal(calls.length, nodes.length);
  const red = Tr2DebugColor.create__Color(Float32Array.of(1, 0, 0, 1));
  const white = Tr2DebugColor.create__Color(Float32Array.of(1, 1, 1, 1));
  calls.forEach(([ callOwner, callTransform, min, max, effect, color ], i) =>
  {
    assert.equal(callOwner, owner);
    assert.equal(callTransform, transform);
    assert.equal(min, nodes[i].boundsMin);
    assert.equal(max, nodes[i].boundsMax);
    assert.equal(effect, ITr2DebugRenderer2.Effect.Wireframe);
    assert.deepEqual(color, nodes[i].leaf ? red : white);
  });
});
