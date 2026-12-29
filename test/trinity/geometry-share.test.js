// Geometry made from one TriGrannyRes shares that resource's data, as Carbon's does: TriGeometryRes::PrepareFromGrannyRes
// (trinity/trinity/Resources/TriGeometryRes.cpp:1302-1344) sets each geometry up from the resource's one cmf::Data and
// keeps the resource (m_sourceGranny), and only the device buffers are the geometry's own. A blendshape bake writes
// those buffers alone (TriGrannyRes::BakeBlendshapeFromScript, TriGrannyRes.cpp:1754-1798), so two geometries from one
// source bake different weights independently, and nothing a geometry does changes the shared data: not its setup,
// a bake (direct, or the avatar's through a Tr2Mesh and CjsAvatarBuildMorph.bakeMesh), allocation or a CPU query.
//
// Real content through tools-core (an avatar head, a ship hull); the tests skip when the service is not running
// (CJS_TOOLS_SERVER, default http://127.0.0.1:5510). Headless on Carbon's stub AL. The shared data is checked by a
// digest of every value in it, taken before and after; live objects are compared by identity only.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { TriGrannyRes } from "../../npm/dist/trinity/resources/index.js";
import { TriGeometryRes } from "../../npm/dist/trinity/resources/geometry/index.js";
import { BlueResFileSystemForm, BluePaths, IBlueResFileSystem, BlueResMan, blue } from "../../npm/dist/blue/index.js";
import { Tr2Mesh, Tr2RenderContext_GetMainThreadRenderContext, Tr2Renderer } from "../../npm/dist/trinity/index.js";
import { CjsAvatarBuildMorph, CjsAvatarDataMgr, CjsAvatarDoll } from "../../npm/dist/character/index.js";
import { Tr2RenderContextALStub } from "../../npm/dist/trinityal/index.js";
import { Tr2SuballocatedBufferAllocation } from "../../npm/dist/trinity/core/device/Tr2SuballocatedBuffer/Tr2SuballocatedBufferAllocation.js";
import { CreateLodAllocations, CreateLodWireframeIndices } from "../../npm/dist/trinity/core/mesh/TriGeometryResAllocations.js";
import { clientResources } from "../support/clientResources.js";
import "../support/frameLoop.js";
import "../support/ioHandlers.js";

const client = await clientResources();

const HEAD = "res:/graphics/character/male/paperdoll/head/head_generic/head_generic.gr2";
const HULL = "res:/dx9/model/ship/amarr/frigate/af1/af1_t1.gr2";
const BODY = "res:/graphics/character/female/paperdoll/basenude/basenude.gr2";

/**
 * Loads one client gr2 as a TriGrannyRes, through a resMan reading the bytes from tools-core.
 * @param {import("node:test").TestContext} t The test.
 * @param {string} path The gr2.
 * @returns {Promise<TriGrannyRes>}
 */
async function Load(t, path)
{
  const bytes = new Uint8Array(await client.Read(path));
  const FileSystem = class extends IBlueResFileSystem
  {
    static protocols = [ "res" ];
    static forms = [ BlueResFileSystemForm.BYTES ];
    FileExists(name) { return name === path; }
    IsDirectory() { return false; }
    GetDirectoryContents() {}
    ResolvePathW(name) { return name === path ? name : null; }
    async GetStreamFromPath(name, request) { return name === path ? { form: request.form, data: bytes.slice() } : null; }
  };
  const paths = new BluePaths();
  paths.RegisterFileSystem(new FileSystem());
  const resMan = new BlueResMan({ source: { async Read(name) { return (await paths.GetStreamFromPath(name, { accept: [ "bytes" ] }))?.data; } } });
  resMan.RegisterExtension("gr2raw", TriGrannyRes);
  const previous = { paths: blue.paths, resMan: blue.resMan };
  Object.assign(blue, { paths, resMan });
  t.after(() => Object.assign(blue, previous));

  const resource = new TriGrannyRes();
  assert.ok(await resource.Load(path), path);
  return resource;
}

/**
 * Carbon's stub backend on the main-thread context, which the bake uploads through.
 * @param {import("node:test").TestContext} t The test.
 * @returns {object} The main-thread render context.
 */
function Device(t)
{
  const context = Tr2RenderContext_GetMainThreadRenderContext(), previousAL = context.GetRenderContextAL();
  const al = new Tr2RenderContextALStub();
  al.CreateDevice({ mode: { width: 64, height: 64 } });
  context.SetRenderContextAL(al);
  t.mock.method(Tr2Renderer, "IsResourceCreationAllowed", () => true);
  t.after(() => context.SetRenderContextAL(previousAL));
  return context;
}

/**
 * Keeps the last bytes written into each geometry allocation, as a digest: the vertices a bake uploads.
 * @param {import("node:test").TestContext} t The test.
 * @returns {Map<object, string>}
 */
function Uploads(t)
{
  const written = new Map(), Update = Tr2SuballocatedBufferAllocation.prototype.Update;
  t.mock.method(Tr2SuballocatedBufferAllocation.prototype, "Update", function (data, ...rest)
  {
    written.set(this, createHash("sha256").update(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)).digest("hex"));
    return Update.call(this, data, ...rest);
  });
  return written;
}

/**
 * A digest of every value reachable from a decoded payload: keys, numbers, strings and typed-array bytes, in order.
 * Any write into the payload, a channel element or a field, changes it.
 * @param {object} root The payload.
 * @returns {string}
 */
function Digest(root)
{
  const hash = createHash("sha256"), seen = new Set(), stack = [ root ];
  while (stack.length)
  {
    const value = stack.pop();
    if (value === null || typeof value !== "object")
    {
      hash.update(typeof value + ":" + String(value) + ";");
      continue;
    }
    if (seen.has(value))
    {
      hash.update("seen;");
      continue;
    }
    seen.add(value);
    if (ArrayBuffer.isView(value))
    {
      hash.update(value.constructor.name + ":" + value.length + ":");
      hash.update(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
      continue;
    }
    const keys = Object.keys(value);
    hash.update("{" + keys.join(",") + "}");
    for (let i = keys.length - 1; i >= 0; i--) stack.push(value[keys[i]]);
  }
  return hash.digest("hex");
}

/**
 * The meshes of a source the JS bake takes: with morph targets and no packed tangent.
 * @param {TriGrannyRes} granny The source.
 * @returns {number[]} Mesh indices.
 */
function BakedMeshes(granny)
{
  const meshes = TriGeometryRes.canonicalMorphSource(granny.GetGrannyFile()).meshes, found = [];
  for (let i = 0; i < meshes.length; i++)
  {
    if (meshes[i].morphTargets.targets.length === 0) continue;
    if (meshes[i].decl.some(element => /PackedTangent/.test(element.usage))) continue;
    found.push(i);
  }
  return found;
}

/**
 * Weights with one target at a value, the rest zero.
 * @param {number} count Target count.
 * @param {number} index The weighted target.
 * @param {number} value Its weight.
 * @returns {Float32Array}
 */
function Weights(count, index, value)
{
  const weights = new Float32Array(count);
  weights[index] = value;
  return weights;
}

/**
 * Whether a ray along an axis through the middle of a mesh's bounds, from past its far side, hits the geometry: the
 * CPU intersection query, which reads the shared positions and indices. Each axis is tried until one hits, as the
 * middle of a mesh can be open along one of them.
 * @param {TriGeometryRes} geometry The geometry.
 * @param {number} meshIndex The mesh.
 * @returns {boolean}
 */
function RayHits(geometry, meshIndex)
{
  const mesh = geometry.GetMeshData(meshIndex), min = mesh.minBounds, max = mesh.maxBounds;
  const middle = [ (min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2 ];
  for (let axis = 0; axis < 3; axis++)
  {
    const position = middle.slice(), direction = [ 0, 0, 0 ];
    position[axis] = max[axis] + 10;
    direction[axis] = -1;
    if (geometry.GetIntersectionPointNormalBone(position, direction).hit === true) return true;
  }
  return false;
}

test("two geometries from one TriGrannyRes share its data and own their mesh records and device buffers (cpp:1302-1344)", { skip: client.skip ?? false, timeout: 600000 }, async t =>
{
  for (const path of [ HEAD, HULL ])
  {
    const granny = await Load(t, path);
    const a = granny.CreateGeometryRes(), b = granny.CreateGeometryRes();

    assert.ok(a.GetCMFData() === TriGeometryRes.canonicalMorphSource(granny.GetGrannyFile()), path + ": the geometry reads the resource's data");
    assert.ok(a.GetCMFData() === b.GetCMFData(), path + ": both geometries read the same data");
    assert.ok(a.GetMeshCount() > 0 && a.GetMeshCount() === b.GetMeshCount(), path);
    for (let i = 0; i < a.GetMeshCount(); i++)
    {
      assert.ok(a.GetMeshData(i) !== b.GetMeshData(i), path + ": mesh " + i + " records are each geometry's own");
      assert.ok(a.GetMeshLod__LodIndex(i, 0) !== b.GetMeshLod__LodIndex(i, 0), path + ": mesh " + i + " LODs are each geometry's own");
    }
  }
});

test("an avatar head: two geometries bake different weights independently, and the shared data is unchanged after", { skip: client.skip ?? false, timeout: 600000 }, async t =>
{
  const context = Device(t), uploads = Uploads(t);
  const granny = await Load(t, HEAD);
  // Both digests before the first geometry, so a write while it is set up (SetupMeshes, SetupSkeletons) is caught.
  const sourceBefore = Digest(granny.GetGrannyFile());
  const dataBefore = Digest(TriGeometryRes.canonicalMorphSource(granny.GetGrannyFile()));
  const a = granny.CreateGeometryRes(), b = granny.CreateGeometryRes();
  const meshes = BakedMeshes(granny);
  assert.ok(meshes.length > 0, "the head has meshes the bake takes");

  for (const meshIndex of meshes)
  {
    const count = a.GetCMFData().meshes[meshIndex].morphTargets.targets.length;
    const lodA = a.GetMeshLod__LodIndex(meshIndex, 0), lodB = b.GetMeshLod__LodIndex(meshIndex, 0);
    assert.ok(CreateLodAllocations(a, meshIndex, lodA, context) && CreateLodAllocations(b, meshIndex, lodB, context), "mesh " + meshIndex);
    assert.ok(lodA.vertexAllocation !== lodB.vertexAllocation, "mesh " + meshIndex + ": each geometry has its own vertex buffer");
    const authored = uploads.get(lodB.vertexAllocation);

    granny.BakeBlendshapeFromScript(meshIndex, Weights(count, 0, 1), a);
    const bakedA = uploads.get(lodA.vertexAllocation);
    assert.ok(bakedA !== authored, "mesh " + meshIndex + ": the weight moves a's vertices");
    assert.ok(uploads.get(lodB.vertexAllocation) === authored, "mesh " + meshIndex + ": a's bake leaves b's vertices");

    // b bakes another weight, with a correction set on the shared source for that bake only, as the avatar sets it.
    const offsets = granny.GetMorphTargetOffsets(meshIndex, count - 1);
    for (let i = 0; i < offsets.position.length; i++) offsets.position[i] *= 0.5;
    granny.SetMorphTargetOffsets(meshIndex, count - 1, offsets.position, offsets.normal);
    try
    {
      granny.BakeBlendshapeFromScript(meshIndex, Weights(count, count - 1, 0.75), b);
    }
    finally
    {
      granny.ClearMorphTargetOffsets(meshIndex, count - 1);
    }
    assert.ok(uploads.get(lodB.vertexAllocation) !== bakedA, "mesh " + meshIndex + ": b holds its own weights");
    assert.ok(uploads.get(lodA.vertexAllocation) === bakedA, "mesh " + meshIndex + ": b's bake leaves a's vertices");

    // a baked again from the same weights writes the same vertices: nothing b did reached what a reads.
    granny.BakeBlendshapeFromScript(meshIndex, Weights(count, 0, 1), a);
    assert.ok(uploads.get(lodA.vertexAllocation) === bakedA, "mesh " + meshIndex + ": a bakes as before");
  }

  // The avatar's path into a: a mesh bound to the geometry, its morph targets read from it, and the morph step's bake
  // with the archetype's strength and one named weight (CjsAvatarBuildMorph.bakeMesh).
  const meshIndex = meshes[0], targets = a.GetCMFData().meshes[meshIndex].morphTargets.targets;
  const mesh = new Tr2Mesh();
  mesh.meshIndex = meshIndex;
  mesh.geometryResPath = HEAD;
  mesh.SetGeometryRes(a);
  mesh.InitializeMorphTargets();
  const doll = new CjsAvatarDoll();
  doll.morphCorrection = false;
  const named = targets[targets.length - 1].name.toLowerCase();
  const weights = {
    archetype: targets[0].name.toLowerCase(),
    strength: 0.8,
    named: new Map([ [ named, 0.4 ] ]),
    archetypePattern: new RegExp("^" + targets[0].name.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&") + "$", "iu"),
    nameSuffix: /(?!)/u,
    corrections: []
  };
  const morphs = { slot: null, meshes: [ mesh ], weights, corrections: new Map(), found: new Map(), indices: new Map() };
  const lodB = b.GetMeshLod__LodIndex(meshIndex, 0), uploadB = uploads.get(lodB.vertexAllocation);
  CjsAvatarBuildMorph.bakeMesh(doll, granny, a, mesh, morphs, context);
  assert.ok(mesh.geometry === a, "the mesh draws a");
  assert.ok(mesh.GetMorphTargetWeight(mesh.GetMorphTargetNames()[0]) > 0, "the bake set the archetype's weight on the mesh");
  assert.ok(a.GetMeshLod__LodIndex(meshIndex, 0).isBakedMorphTarget[0] === true, "a's LOD marks the target baked");
  assert.ok(lodB.isBakedMorphTarget[0] === false, "b's LOD does not");
  assert.ok(uploads.get(lodB.vertexAllocation) === uploadB, "the avatar bake into a leaves b's vertices");

  // The CPU readers of positions and indices read the shared data.
  a.RecalculateBoundingSphere();
  a.GetBoundingBox(0, new Float32Array(3), new Float32Array(3));
  for (const index of meshes) CreateLodWireframeIndices(a, index, a.GetMeshLod__LodIndex(index, 0), context);
  assert.ok(RayHits(a, meshIndex), "a ray through the head hits it");

  assert.ok(Digest(a.GetCMFData()) === dataBefore, "no setup, bake or reader wrote the shared CMF data");
  assert.ok(Digest(granny.GetGrannyFile()) === sourceBefore, "no bake or reader wrote the resource's Granny projection");
});

test("the female body: the avatar's bake uploads the weight correction's influences with corrections on, the shipped ones off", { skip: client.skip ?? false, timeout: 600000 }, async t =>
{
  const context = Device(t), uploads = Uploads(t);
  const granny = await Load(t, BODY);
  const shared = TriGeometryRes.canonicalMorphSource(granny.GetGrannyFile()), dataBefore = Digest(shared);
  const geometry = granny.CreateGeometryRes(), mesh = new Tr2Mesh();
  mesh.meshIndex = 0;
  mesh.geometryResPath = BODY;
  mesh.SetGeometryRes(geometry);
  mesh.InitializeMorphTargets();
  const mgr = new CjsAvatarDataMgr();
  assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);

  // No morph weighted, so the bake uploads the shipped vertices with whatever influences it is given.
  const weights = { archetype: "", strength: 0, named: new Map(), archetypePattern: /(?!)/u, nameSuffix: /(?!)/u, corrections: [], weightCorrections: mgr.GetWeightCorrectionData() };
  const morphs = { slot: null, meshes: [ mesh ], weights, corrections: new Map(), found: new Map(), indices: new Map(), skinWeights: new Map() };
  const doll = new CjsAvatarDoll(), source = shared.meshes[0], base = source.lods[0].vertex;
  const Packed = vertex => createHash("sha256").update(TriGeometryRes.packLodGeometry({ ...source, lods: [ { ...source.lods[0], vertex } ] }, 0).vertex.bytes).digest("hex");

  CjsAvatarBuildMorph.bakeMesh(doll, granny, geometry, mesh, morphs, context);
  const corrected = morphs.skinWeights.get(0), lod = geometry.GetMeshLod__LodIndex(0, 0);
  assert.notEqual(corrected, null, "the body mesh is corrected");
  const correctedBytes = Packed({ ...base, blendIndice: corrected.blendIndice, blendWeight: corrected.blendWeight });
  assert.notEqual(correctedBytes, Packed(base));
  assert.equal(uploads.get(lod.vertexAllocation), correctedBytes, "corrections on: the corrected influences");

  // Off, the source holds no override from the bake before: the shipped influences.
  doll.morphCorrection = false;
  CjsAvatarBuildMorph.bakeMesh(doll, granny, geometry, mesh, morphs, context);
  assert.equal(uploads.get(lod.vertexAllocation), Packed(base), "corrections off: the shipped influences");
  assert.ok(Digest(shared) === dataBefore, "no bake wrote the shared CMF data");
});

test("a ship hull: two geometries allocate, draw-prepare and answer CPU queries without changing the shared data", { skip: client.skip ?? false, timeout: 600000 }, async t =>
{
  const context = Device(t);
  Uploads(t);
  const granny = await Load(t, HULL);
  // Both digests before the first geometry, so a write while it is set up (SetupMeshes, SetupSkeletons) is caught.
  const sourceBefore = Digest(granny.GetGrannyFile());
  const dataBefore = Digest(TriGeometryRes.canonicalMorphSource(granny.GetGrannyFile()));
  const a = granny.CreateGeometryRes(), b = granny.CreateGeometryRes();

  for (let meshIndex = 0; meshIndex < a.GetMeshCount(); meshIndex++)
  {
    const lodA = a.GetMeshLod__LodIndex(meshIndex, 0), lodB = b.GetMeshLod__LodIndex(meshIndex, 0);
    assert.ok(CreateLodAllocations(a, meshIndex, lodA, context) && CreateLodAllocations(b, meshIndex, lodB, context), "mesh " + meshIndex);
    assert.ok(lodA.vertexAllocation !== lodB.vertexAllocation && lodA.indexAllocation !== lodB.indexAllocation, "mesh " + meshIndex + ": own buffers");
    CreateLodWireframeIndices(a, meshIndex, lodA, context);
  }

  // A sphere recalculated on a stays on a's record.
  const sphereB = Array.from(b.GetMeshData(0).boundingSphere);
  a.GetMeshData(0).boundingSphere[3] = -1;
  a.RecalculateBoundingSphere();
  assert.ok(a.GetMeshData(0).boundingSphere[3] > 0, "a's sphere is recalculated");
  assert.ok(Array.from(b.GetMeshData(0).boundingSphere).every((value, i) => value === sphereB[i]), "b's record is untouched");
  a.GetBoundingBox(0, new Float32Array(3), new Float32Array(3));
  assert.ok(RayHits(a, 0), "a ray through the hull hits it");

  assert.ok(Digest(a.GetCMFData()) === dataBefore, "no setup, allocation or reader wrote the shared CMF data");
  assert.ok(Digest(granny.GetGrannyFile()) === sourceBefore, "no allocation or reader wrote the resource's Granny projection");
});
