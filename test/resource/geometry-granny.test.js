// TriGeometryRes reads a granny_file_info as Carbon does (SetupMeshes / SetupSkeletons( granny_file_info* ),
// TriGeometryRes.cpp:953-1241): LOD meshes fold into their source mesh at their MeshBoundsInfo screen size, areas
// take the material binding names, bounds and UV densities come from the file, and the declaration is built from
// the Granny vertex type. Checked on a real client hull.
import assert from "node:assert/strict";
import test from "node:test";
import { CjsGr2Format } from "../../npm/dist/resource/formats/gr2/index.js";
import { TriGeometryRes, Tr2EffectStateManager } from "../../npm/dist/trinity/index.js";
import { clientResources } from "../support/clientResources.js";
import { setMinimumModelLOD } from "../../npm/dist/trinity/core/device/minimumModelLOD.js";

const client = await clientResources();
const skip = client.skip ?? false;
const HULL = "res:/dx9/model/ship/amarr/frigate/af1/af1_t1.gr2";

async function hull()
{
  const view = await new CjsGr2Format().ReadDataAsync(await client.Read(HULL), { grannyFileInfo: true });
  const geometry = new TriGeometryRes();
  assert.equal(geometry.ReadGrannyFile(view), true);
  geometry._SetGood(true);
  return { geometry, gi: view.grannyFileInfo };
}

test("Granny LOD meshes fold into their source mesh at their MeshBoundsInfo screen size", { skip }, async () =>
{
  const { geometry, gi } = await hull();
  assert.equal(geometry.IsUsingCMF(), false);
  assert.equal(geometry.GetCMFData(), null, "no CMF conversion on the gr2 path");
  assert.equal(geometry.GetGrannyInfo(), gi);
  assert.equal(geometry.GetMeshCount(), 1);
  const mesh = geometry.GetMeshData(0);
  assert.equal(mesh.name, "AF1_TShape1");
  assert.deepEqual(mesh.lods.map(lod => lod.maxScreenSize), [ Infinity, 320, 160, 80, 40, 20, 10 ]);
  assert.deepEqual(mesh.lods.map(lod => lod.grannyMeshIndex), [ 0, 1, 2, 3, 4, 5, 6 ]);
  assert.deepEqual(mesh.lods.map(lod => lod.originalLodIndex), [ 0, 1, 2, 3, 4, 5, 6 ]);
  assert.deepEqual(mesh.lods.map(lod => lod.vertexCount), gi.Meshes.map(grannyMesh => grannyMesh.PrimaryVertexData.Vertices.count));
  assert.equal(mesh.lodMask, 0x7f);
  assert.deepEqual(mesh.lods[0].areas.map(area => area.name), [ "hull", "Exhaust" ]);
  const mbi = gi.Meshes[0].ExtendedData;
  assert.deepEqual([ ...mesh.minBounds ], mbi.bounds.min.map(Math.fround));
  assert.deepEqual([ ...mesh.maxBounds ], mbi.bounds.max.map(Math.fround));
  assert.deepEqual(mesh.lods[0].uvDensities, Array.from(mbi.uvDensities));
  assert.deepEqual([ ...mesh.lods[0].areas[0].minBounds ], mbi.areaInfo[0].bounds.min.map(Math.fround));
  assert.equal(mesh.lods[0].primitiveCount, gi.Meshes[0].PrimaryTopology.Groups.reduce((sum, group) => sum + group.TriCount, 0));
  assert.deepEqual([ ...mesh.boundingSphere ], [ 0, 0, 0, 0 ], "a granny mesh's sphere is zero until RecalculateBoundingSphere (cpp:1039)");
});

test("a Granny load drops the LODs finer than the minimum model LOD, and keeps one with geometryFirstLodOnly", { skip }, async () =>
{
  try
  {
    // TriGeometryRes.cpp:1157-1184: sorted and numbered, the first two dropped, the mask from those left.
    setMinimumModelLOD(2);
    const dropped = (await hull()).geometry.GetMeshData(0);
    assert.deepEqual(dropped.lods.map(lod => lod.maxScreenSize), [ 160, 80, 40, 20, 10 ]);
    assert.deepEqual(dropped.lods.map(lod => lod.originalLodIndex), [ 2, 3, 4, 5, 6 ]);
    assert.equal(dropped.lodMask, 0x7c);

    // Ours: one LOD, the first the minimum leaves.
    TriGeometryRes.firstLodOnly = true;
    const single = (await hull()).geometry.GetMeshData(0);
    assert.deepEqual(single.lods.map(lod => lod.originalLodIndex), [ 2 ]);
    assert.equal(single.lodMask, 0x4);
    setMinimumModelLOD(0);
    assert.deepEqual((await hull()).geometry.GetMeshData(0).lods.map(lod => lod.maxScreenSize), [ Infinity ]);
  }
  finally
  {
    setMinimumModelLOD(0);
    TriGeometryRes.firstLodOnly = false;
  }
});

test("the declaration is built from the Granny vertex type (BuildFromGrannyVertexDecl)", { skip }, async () =>
{
  const { geometry } = await hull();
  const mesh = geometry.GetMeshData(0);
  assert.equal(mesh.bytesPerVertex, 20);
  const elements = Tr2EffectStateManager.getVertexDeclarationElements(mesh.vertexDeclarationHandle);
  const items = elements.items ?? elements;
  assert.deepEqual(items.map(item => [ item.type, item.usage, item.usageIndex, item.offset ]),
    [ [ "FLOAT32_3", 0, 0, 0 ], [ "UBYTE_4_NORM", 3, 0, 12 ], [ "FLOAT16_2", 5, 0, 16 ] ]);
});

test("Carbon's LOD selection runs on the folded LODs", { skip }, async () =>
{
  const { geometry } = await hull();
  assert.equal(geometry.GetLodIndexForScreenSize(0, 1000), 0);
  assert.equal(geometry.GetLodIndexForScreenSize(0, 200), 1);
  assert.equal(geometry.GetLodIndexForScreenSize(0, 30), 4);
  assert.equal(geometry.GetLodIndexForScreenSize(0, 1), 6);
});

test("the animation count is the Granny file's (TriGeometryRes.cpp:287-294)", { skip }, async () =>
{
  const view = await new CjsGr2Format().ReadDataAsync(await client.Read("res:/dx9/model/ship/amarr/carrier/aca1/aca1_t1.gr2"), { grannyFileInfo: true });
  const geometry = new TriGeometryRes();
  assert.equal(geometry.ReadGrannyFile(view), true);
  geometry._SetGood(true);
  assert.equal(view.grannyFileInfo.Animations.length, 8);
  assert.equal(geometry.GetAnimationCount(), 8);
});

test("skeletons come from the Granny skeletons", { skip }, async () =>
{
  const { geometry, gi } = await hull();
  assert.equal(geometry.GetSkeletonCount(), gi.Skeletons.length);
  const skeleton = geometry.GetSkeletonData(0);
  assert.deepEqual(skeleton.joints.map(joint => joint.name), gi.Skeletons[0].Bones.map(bone => bone.Name));
  assert.equal(skeleton.joints[0].parentJoint, 0xffffffff);
});

// One triangle whose positions are member type `type` with `width` components (granny_member_type: Real32 10,
// Real16 21), written by `write`; one morph target of absolute positions moved by `delta` on every axis.
function morphedTriangle(type, width, size, write, delta)
{
  const positions = [ [ 0, 0, 0 ], [ 1, 0, 0 ], [ 0, 1, 0 ] ];
  const vertices = (offset) =>
  {
    const bytes = new Uint8Array(positions.length * width * size);
    const view = new DataView(bytes.buffer);
    positions.forEach((position, vertex) => position.forEach((value, axis) => write(view, (vertex * width + axis) * size, value + offset)));
    return bytes;
  };
  const decl = [ { name: "Position", type, arrayWidth: width } ];
  return {
    PrimaryVertexData: { Vertices: { type: decl, bytes: vertices(0), count: 3 } },
    MorphTargets: [ { DataIsDeltas: 0, VertexData: { Vertices: { type: decl, bytes: vertices(delta), count: 3 } } } ],
    PrimaryTopology: { Indices16: new Int16Array([ 0, 1, 2 ]), Indices: new Int32Array(0) }
  };
}

test("IsAreaMorphed answers alike for float and half positions, under and over sqrt(0.001) (TriGeometryRes.cpp:800-852)", () =>
{
  const area = { firstIndex: 0, primitiveCount: 1 };
  const float32 = (view, offset, value) => view.setFloat32(offset, value, true);
  // 0.01 and 0.1 as halves (0x211f, 0x2e66) above 0 and 1 (0x3c00); the offset moves every component alike.
  const halves = new Map([ [ 0, 0 ], [ 1, 0x3c00 ], [ 0.01, 0x211f ], [ 1.01, 0x3c0a ], [ 0.1, 0x2e66 ], [ 1.1, 0x3c66 ] ]);
  const float16 = (view, offset, value) => view.setUint16(offset, halves.get(Math.round(value * 100) / 100), true);
  const geometry = new TriGeometryRes();
  for (const [ type, width, size, write ] of [ [ 10, 3, 4, float32 ], [ 21, 4, 2, float16 ] ])
  {
    // Three components of 0.01 square to 0.0003, under 0.001; of 0.1, to 0.03, over it.
    assert.equal(geometry.IsAreaMorphed(area, morphedTriangle(type, width, size, write, 0.01), null), false);
    assert.equal(geometry.IsAreaMorphed(area, morphedTriangle(type, width, size, write, 0.1), null), true);
  }
});


test("_SetupGrannyMorphTables measures the largest move alike for float and half positions (TriGeometryRes.cpp:2008-2023)", () =>
{
  const float32 = (view, offset, value) => view.setFloat32(offset, value, true);
  // 0.1 and 1.1 as halves (0x2e66, 0x3c66) above 0 and 1 (0x3c00), and the values those halves decode to.
  const halves = new Map([ [ 0, 0 ], [ 1, 0x3c00 ], [ 0.1, 0x2e66 ], [ 1.1, 0x3c66 ] ]);
  const float16 = (view, offset, value) => view.setUint16(offset, halves.get(Math.round(value * 100) / 100), true);
  const decodedHalves = new Map([ [ 0, 0 ], [ 1, 1 ], [ 0.1, 0.0999755859375 ], [ 1.1, 1.099609375 ] ]);
  const decodeHalf = (value) => decodedHalves.get(Math.round(value * 100) / 100);
  // The largest distance a vertex of the triangle moves, from the stored values.
  const positions = [ [ 0, 0, 0 ], [ 1, 0, 0 ], [ 0, 1, 0 ] ];
  const expected = (decode) => Math.fround(Math.sqrt(Math.max(...positions.map((position) =>
    position.reduce((sum, value) => sum + (decode(value + 0.1) - decode(value)) ** 2, 0)))));
  const geometry = new TriGeometryRes();
  for (const [ type, width, size, write, decode ] of [ [ 10, 3, 4, float32, Math.fround ], [ 21, 4, 2, float16, decodeHalf ] ])
  {
    const lod = {};
    geometry._SetupGrannyMorphTables(lod, morphedTriangle(type, width, size, write, 0.1));
    assert.deepEqual(lod.morphTargetDeformationAmounts, [ expected(decode) ]);
  }
});

test("a LOD the gr2 writer emits folds into its source mesh by its MeshBoundsInfo, and is drawn at its screen size", async () =>
{
  const lod = (position, groups, threshold) => ({
    vertex: { position },
    indices: groups.map((faces, index) => ({ name: "area_" + index, bytesPerIndex: 2, faces })),
    threshold,
    morphTargets: []
  });
  const bytes = CjsGr2Format.writeShared({
    meshes: [ { name: "wall", boneBindings: [], morphTargets: [], lods: [
      lod([ 0, 0, 0, 2, 0, 0, 2, 2, 0, 0, 2, 0 ], [ [ 0, 1, 2 ], [ 0, 2, 3 ] ], 0xffffffff),
      lod([ 0, 0, 0, 2, 0, 0, 2, 2, 1 ], [ [ 0, 1, 2 ], [ 0, 1, 2 ] ], 120)
    ] } ],
    skeletons: [],
    animations: []
  });
  const view = await new CjsGr2Format().ReadDataAsync(bytes, { grannyFileInfo: true });
  const geometry = new TriGeometryRes();
  assert.equal(geometry.ReadGrannyFile(view), true);
  geometry._SetGood(true);

  assert.equal(geometry.GetMeshCount(), 1);
  const mesh = geometry.GetMeshData(0);
  assert.deepEqual(mesh.lods.map(item => item.maxScreenSize), [ Infinity, 120 ]);
  assert.deepEqual(mesh.lods[1].areas.map(area => [ Array.from(area.minBounds), Array.from(area.maxBounds) ]),
    [ [ [ 0, 0, 0 ], [ 2, 2, 1 ] ], [ [ 0, 0, 0 ], [ 2, 2, 1 ] ] ], "the area bounds come from the MeshBoundsInfo");
  // GetLodIndexForScreenSize (TriGeometryRes.cpp:340-364): the coarser LOD up to 120 pixels, the first above it.
  assert.equal(geometry.GetLodIndexForScreenSize(0, 100), 1);
  assert.equal(geometry.GetLodIndexForScreenSize(0, 500), 0);
  assert.equal(geometry.GetLodIndexForScreenSize(0, Infinity), 0);
});
