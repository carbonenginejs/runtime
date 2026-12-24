import { prepareResourceFixture, pendingResourceFixture } from "../support/resourceFixtures.js";
import test from "node:test";
import assert from "node:assert/strict";
import { EveChildMesh } from "../../npm/dist/trinity/eve/child/EveChildMesh.js";
import { EveChildUpdateParams } from "../../npm/dist/trinity/eve/EveChildUpdateParams.js";
import { Tr2Mesh } from "../../npm/dist/trinity/core/mesh/Tr2Mesh.js";
import { Tr2SerializedMorphAnimation } from "../../npm/dist/trinity/core/mesh/Tr2SerializedMorphAnimation.js";
import { TriGeometryRes } from "../../npm/dist/trinity/resources/index.js";
import { localFileSystem } from "../support/localFileSystem.js";

function CreateGeometry(names, baked = names.map(() => false), { loading = false } = {})
{
  // A real resource lifecycle: the mesh is its notify target, and the prepare
  // fence waits on it. Already prepared unless the caller asks for one still
  // loading, which it finishes later with MarkPrepared().
  const resource = new TriGeometryRes();
  resource.SetupMeshes({ meshes: [ { lods: [ {} ] } ] });
  resource._SetGood(true);
  const lod = resource.GetMeshLod__LodIndex(0, 0);
  lod.morphTargetNames = names.slice();
  lod.isBakedMorphTarget = baked.slice();
  if (loading) pendingResourceFixture(resource);
  else prepareResourceFixture(resource);
  return Object.assign(resource, {
    lod,
    GetBoundingBox(_meshIndex, outMin = null, outMax = null)
    {
      const min = [ -1, -1, -1 ];
      const max = [ 1, 1, 1 ];
      if (!outMin && !outMax) return { min, max };
      outMin.set(min);
      outMax.set(max);
      return true;
    }
  });
}

test("Tr2Mesh initializes indexed morph state and preserves exact serialized weights", () =>
{
  const geometry = CreateGeometry([ "Smile", "Blink" ], [ false, true ]);
  const mesh = new Tr2Mesh();
  const smile = new Tr2SerializedMorphAnimation();
  const blink = new Tr2SerializedMorphAnimation();

  smile.name = "Smile";
  smile.weight = 0.25;
  blink.name = "Blink";
  blink.weight = 0.5;
  mesh.serializedMorphAnimations.push(smile, blink);
  mesh.Initialize();

  mesh.SetGeometryRes(geometry);
  assert.deepEqual(mesh.GetMorphTargetNames(), [ "Smile", "Blink" ]);
  assert.ok(mesh.serializedMorphAnimations.every(value => value instanceof Tr2SerializedMorphAnimation));
  assert.deepEqual(mesh.serializedMorphAnimations.map(value => value.weight), [ 0.25, 0.5 ]);
  assert.equal(mesh.SetMorphTargetWeight("Smile", 1.25), true);
  assert.equal(mesh.GetMorphTargetWeight("Smile"), 1.25);
  assert.equal(mesh.GetMorphTargetWeight("Unknown"), 0);
  assert.equal(mesh.SetMorphTargetWeight("Unknown", 1), false);
  assert.equal(mesh.GetBakedMorphTarget("Blink"), true);
  assert.deepEqual(mesh.GetAllBakedMorphTargetStates(), [ false, true ]);

  // Carbon returns the map by const reference (Tr2Mesh.h:80): the same live map, read in place.
  assert.equal(mesh.GetMorphAnimations(), mesh.GetMorphAnimations());
  assert.equal(mesh.GetMorphAnimations().get("Smile").weight, 1.25);

  mesh.SetGeometryRes(null);
  assert.equal(mesh.serializedMorphAnimations[0].weight, 1.25);
  mesh.SetGeometryRes(geometry);
  assert.equal(mesh.GetMorphTargetWeight("Smile"), 1.25);

  mesh.InitializeMorphTargets();
  assert.equal(mesh.GetMorphTargetWeight("Smile"), 1.25);
  geometry.lod.morphTargetNames = [ "Blink", "Smile" ];
  mesh.InitializeMorphTargets();
  assert.deepEqual(mesh.serializedMorphAnimations.map(value => [ value.name, value.weight ]), [
    [ "Blink", 0 ],
    [ "Smile", 0 ]
  ]);
});

test("EveChildMesh merges exact animation morphs and prepares native indexed partitions", () =>
{
  const mesh = new Tr2Mesh();
  mesh.SetGeometryRes(CreateGeometry([ "Smile", "Blink", "Frown" ], [ false, true, false ]));
  mesh.SetMorphTargetWeight("Smile", 0.5);
  mesh.SetMorphTargetWeight("Blink", 0.7);
  mesh.SetMorphTargetWeight("Frown", 0.001);

  const child = new EveChildMesh();
  child.mesh = mesh;
  child.animationUpdater = {
    IsInitialized: () => true,
    GetMorphAnimations: () => new Map([
      [ "Smile", 0.9 ],
      [ "Frown", -1 ],
      [ "Unknown", 5 ]
    ])
  };

  assert.equal(child.UpdateMorphAnimationBuffer(), 2);
  assert.deepEqual(child.GetMorphTargets(2), [
    { index: 0, weight: 0.9 },
    { index: 1, weight: 0.7 }
  ]);
  assert.deepEqual(child.GetMorphTargets(1), [ { index: 1, weight: 0.7 } ]);
  assert.deepEqual(child.GetMorphTargets(0), [
    { index: 0, weight: 0.9 },
    { index: 1, weight: 0.7 }
  ], "before baking, every active morph remains runtime evaluated");

  child.animationUpdater = { IsInitialized: () => false };
  assert.equal(child.UpdateMorphAnimationBuffer(), 3);
  assert.deepEqual(child.GetMorphTargets(2), [
    { index: 0, weight: 0.5 },
    { index: 2, weight: 0.001 },
    { index: 1, weight: 0.7 }
  ]);

  child.UpdateAsyncronous({}, new EveChildUpdateParams());
  assert.equal(child.GetMorphTargets(2).length, 3);
});

test("duplicate morph names retain indexed slots and use Carbon's last named entry after rebuild", () =>
{
  const names = [ "PushJacketHigh", "Smile", "PushJacketHigh" ];
  const geometry = CreateGeometry(names, undefined, { loading: true });
  const mesh = new Tr2Mesh();
  mesh.serializedMorphAnimations.Clear();
  mesh.serializedMorphAnimations.push(...names.map((name, index) =>
  {
    const value = new Tr2SerializedMorphAnimation();
    value.name = name;
    value.weight = (index + 1) / 4;
    return value;
  }));
  mesh.SetGeometryRes(geometry);
  prepareResourceFixture(geometry);
  assert.doesNotThrow(() => geometry._NotifyRebuildCachedData());
  assert.deepEqual(mesh.GetMorphTargetNames(), names);
  assert.equal(mesh.serializedMorphAnimations.length, 3);
  assert.deepEqual(mesh.GetMorphAnimations().get("PushJacketHigh"), { index: 2, weight: 0.75 });
  assert.equal(mesh.SetMorphTargetWeight("PushJacketHigh", 0.5), true);
  assert.deepEqual(mesh.serializedMorphAnimations.map(value => value.weight), [ 0.25, 0.5, 0.5 ]);
  geometry._NotifyRebuildCachedData();
  assert.deepEqual(mesh.GetMorphAnimations().get("PushJacketHigh"), { index: 2, weight: 0.5 });

  const fresh = new Tr2Mesh();
  assert.doesNotThrow(() => fresh.SetGeometryRes(geometry));
  assert.deepEqual(fresh.serializedMorphAnimations.map(value => value.name), names);
  assert.deepEqual(fresh.GetMorphAnimations().get("PushJacketHigh"), { index: 2, weight: 0 });
});

test("morph preparation rejects invalid values", () =>
{
  const mesh = new Tr2Mesh();

  mesh.SetGeometryRes(CreateGeometry([ "Smile" ]));
  assert.throws(() => mesh.SetMorphTargetWeight("Smile", Number.NaN), /must be finite/u);

  const child = new EveChildMesh();
  child.mesh = {
    GetMorphTargetNames: () => [ "Smile" ],
    GetMorphAnimations: () => new Map([ [ "Smile", { index: 0, weight: Number.NaN } ] ]),
    IsBakedMorph: () => false
  };

  assert.throws(() => child.UpdateMorphAnimationBuffer(), /must be finite/u);
});

// Carbon Tr2Mesh::OnModified (cpp:38-58) dispatches on WHICH member changed:
// the path refetches through the resource manager (InitializeGeometryResource,
// cpp:107-138), clearing deferGeometryLoad starts the load a deferred mesh
// skipped, and meshIndex rebuilds the morph targets. None of that existed here
// until 2026-09-17 - SetMeshResPath stored a string and nothing loaded.

test("a mesh res path loads its geometry through the resource manager", async () =>
{
  const { blue } = await import("../../npm/dist/blue/index.js");
  const { composeStubResMan } = await import("../support/stubResMan.js");
  const previous = blue.resMan;
  const requested = [];
  const geometry = CreateGeometry([ "Smile" ]);
  // The slot names the contract, not BlueResMan, so the spy IS the manager.
  composeStubResMan((path, options) => { requested.push([ path, options?.ex ]); return geometry; });
  try
  {
    const mesh = new Tr2Mesh();
    mesh.SetMeshResPath("res:/hull.gr2");

    assert.equal(requested.length, 1, "the path was not requested");
    assert.equal(requested[0][0], "res:/hull.gr2");
    assert.equal(mesh.GetGeometryResource(), geometry, "the resolved resource was not bound");
    assert.deepEqual(mesh.GetMorphTargetNames?.() ?? [ "Smile" ], [ "Smile" ]);

    // Negative control: a deferred mesh does not load until the flag clears.
    const deferred = new Tr2Mesh();
    deferred.deferGeometryLoad = true;
    deferred.geometryResPath = "res:/deferred.gr2";
    deferred.Initialize();
    assert.equal(requested.length, 1, "a deferred mesh loaded anyway");

    deferred.deferGeometryLoad = false;
    deferred.OnModified("deferGeometryLoad");
    assert.equal(requested.length, 2, "clearing the defer flag did not start the load");
  }
  finally
  {
    blue.resMan = previous;
  }
});

// Carbon cpp:113-127: when the authored file is not on disk but a
// <base>_lowdetail<ext> sibling is, the low-detail mesh is taken to render with
// now and the authored one is requested behind it. BePaths->FileExistsLocally
// is the file system; here the res file index answers the same question.

test("a missing mesh falls back to its _lowdetail sibling when the index has one", async () =>
{
  const { blue } = await import("../../npm/dist/blue/index.js");
  const { composeStubResMan } = await import("../support/stubResMan.js");
  const previousManager = blue.resMan;
  const requested = [];
  // The authored mesh is still LOADING - it keeps the mesh as a notify target
  // instead of calling back at once - so the stand-in has something to stand
  // in for. The low-detail sibling is already prepared, so it calls back as
  // soon as it is bound: Carbon's AddNotifyTarget rule (BlueAsyncRes.cpp:274-276).
  let authored = null;
  const answer = path =>
  {
    requested.push(path);
    if (path.includes("_lowdetail")) return CreateGeometry([ "Smile" ]);
    authored = CreateGeometry([ "Smile" ], undefined, { loading: true });
    return authored;
  };

  composeStubResMan(answer);
  blue.paths.SetLocalFileSystem(localFileSystem([ "res:/hull_lowdetail.gr2" ]));
  try
  {
    const mesh = new Tr2Mesh();
    mesh.SetMeshResPath("res:/hull.gr2");

    assert.deepEqual(requested, [ "res:/hull_lowdetail.gr2", "res:/hull.gr2" ],
      "the low-detail sibling is taken first, the authored path behind it");
    assert.ok(mesh.lowResGeometry !== null, "no low-detail stand-in was bound");

    assert.ok(mesh.GetGeometryResource() === mesh.lowResGeometry, "the stand-in renders while the authored mesh loads");

    // The authored resource finishing retires the stand-in (cpp:192-195): Carbon
    // pushes that to its notify targets; the mesh pulls it at its next use.
    assert.ok(mesh.geometry === authored && authored.IsLoading(), "the authored load is bound and still pending");
    prepareResourceFixture(authored);
    assert.ok(mesh.GetGeometryResource() === authored, "the authored mesh renders once prepared");
    assert.ok(mesh.lowResGeometry === null, "the stand-in outlived the authored mesh");

    // Negative control: when the authored file IS here, no
    // sibling is looked for at all.
    requested.length = 0;
    blue.paths.SetLocalFileSystem(localFileSystem([ "res:/present.gr2", "res:/present_lowdetail.gr2" ]));
    new Tr2Mesh().SetMeshResPath("res:/present.gr2");
    assert.deepEqual(requested, [ "res:/present.gr2" ]);

    // Second control: with no local file system installed nothing is presumed
    // to exist, so the authored path is requested alone.
    requested.length = 0;
    blue.paths.SetLocalFileSystem(null);
    new Tr2Mesh().SetMeshResPath("res:/hull.gr2");
    assert.deepEqual(requested, [ "res:/hull.gr2" ]);
  }
  finally
  {
    blue.paths.SetLocalFileSystem(null);
    blue.resMan = previousManager;
  }
});

// Regression, runtime 88c9cd1e. Carbon's OnModified is called once per changed
// MEMBER; ours is called once per WRITE, and a write that names no fields used
// to run every arm - including the geometry refetch, which with no manager
// installed cleared the mesh. Routing AddArea through the managed mutation made
// that happen on an unrelated change.

test("a write that names nothing does not throw away the geometry", async () =>
{
  const { Tr2MeshArea } = await import("../../npm/dist/trinity/index.js");
  const { composeStubResMan } = await import("../support/stubResMan.js");

  // This used to install a NULL manager, so an unwanted refetch showed up as
  // the geometry being cleared. That proved the guard held only while
  // acquisition was impossible. A composed manager that answers is the
  // stronger claim: the geometry survives because nothing refetched, not
  // because a refetch could not have succeeded.
  const stub = composeStubResMan();
  try
  {
    const mesh = new Tr2Mesh();
    const geometry = CreateGeometry([ "Smile" ]);
    mesh.PySetGeometryRes(geometry);
    assert.equal(mesh.GetGeometryResource(), geometry);

    // An unrelated structural change: adding an area settles the mesh.
    mesh.AddArea(0, new Tr2MeshArea());
    assert.equal(mesh.GetGeometryResource(), geometry, "an unrelated write cleared the geometry");

    // A bare settle must not either.
    mesh._OnNotifyMember();
    assert.equal(mesh.GetGeometryResource(), geometry, "a bare settle cleared the geometry");

    assert.deepEqual(stub.requests, [], "nothing should have been asked of the manager");

    // Positive control: a path that HAS moved is refetched, and the manager
    // answers, so the mesh takes what it was handed.
    mesh.geometryResPath = "res:/changed.gr2";
    mesh.OnModified("geometryResPath");
    assert.equal(stub.requests.at(-1)?.path, "res:/changed.gr2", "a moved path was not acted on");
    assert.notEqual(mesh.GetGeometryResource(), geometry, "the moved path kept the old geometry");
  }
  finally
  {
    stub.restore();
  }
});


test("shared CMF conversion preserves duplicate names and independent morph buffers", async () =>
{
  const { CjsCmfFormat } = await import("../../npm/dist/resource/formats/cmf/index.js");
  const positions = new Float32Array([ 0, 0, 0, 1, 0, 0, 0, 1, 0 ]);
  const first = positions.slice();
  const last = positions.slice();
  first[0] = 0.25;
  last[0] = 0.75;
  const shared = {
    meshes: [ {
      name: "jacket",
      vertex: { position: positions },
      indices: [ { name: "cloth", bytesPerIndex: 2, faces: new Uint16Array([ 0, 1, 2 ]) } ],
      morphTargets: [
        { name: "PushJacketHigh", vertex: { position: first } },
        { name: "PushJacketHigh", vertex: { position: last } }
      ]
    } ],
    skeletons: [],
    animations: []
  };
  const bytes = CjsCmfFormat.writeShared(shared);
  const decoded = CjsCmfFormat.read(bytes, { emit: "shared" });
  const targets = decoded.meshes[0].morphTargets;
  assert.deepEqual(targets.map(target => target.name), [ "PushJacketHigh", "PushJacketHigh" ]);
  assert.equal(targets[0].vertex.position[0], 0.25);
  assert.equal(targets[1].vertex.position[0], 0.75);
  assert.doesNotThrow(() => CjsCmfFormat.loadShared(decoded));
});
