// EveSpaceObject2::m_isAudioOccluder (EveSpaceObject2.h:779, IsAudioOccluder h:784-787): true by default, cleared by
// EveShip2's constructor (EveShip2.cpp:33). An instanced-mesh child reads it through its update params
// (EveChildInstancedMeshes.cpp:283).
import test from "node:test";
import assert from "node:assert/strict";
import { mat4 } from "../../npm/dist/global/math/mat4.js";
import { EveChildInstancedMeshes, EveChildMesh, EveShip2, EveSpaceObject2, EveStation2, EveUpdateContext } from "../../npm/dist/trinity/index.js";
import { EveAudioOccluder } from "../../npm/dist/trinity/eve/EveAudioOccluder.js";
import { AudioGeometryResData } from "../../npm/dist/trinity/resources/geometry/AudioGeometryResData.js";
import { TriGeometryRes } from "../../npm/dist/trinity/resources/geometry/TriGeometryRes.js";


test("space objects occlude audio unless they are ships (h:779, EveShip2.cpp:33)", () =>
{
  assert.equal(new EveSpaceObject2().IsAudioOccluder(), true);
  assert.equal(new EveStation2().IsAudioOccluder(), true);
  assert.equal(new EveShip2().IsAudioOccluder(), false);
});

test("an instanced-mesh child registers audio geometry under a station, not under a ship (cpp:283)", t =>
{
  const calls = [];
  const audio = {
    SetGeometry: () => calls.push("set"),
    SetGeometryTransform: () => calls.push("move"),
    RemoveGeometry: () => calls.push("remove")
  };
  t.mock.method(EveAudioOccluder, "createAudioGeometry", () => audio);
  TriGeometryRes.eveIsAudioOcclusionGeometryEnabled = true;
  t.after(() => { TriGeometryRes.eveIsAudioOcclusionGeometryEnabled = false; });

  const loaded = new AudioGeometryResData();
  const child = new EveChildInstancedMeshes();
  child.AddMesh("res:/geo", false, 0, 0, [ { effect: null, batchType: 0 } ], [ mat4.create() ]);
  child.meshes[0].SetGeometryResource({ IsGood: () => true, IsLoading: () => false, GetAudioGeometry: () => loaded });
  const context = new EveUpdateContext();

  child.UpdateSyncronous(context, { localToWorldTransform: mat4.create(), spaceObjectParent: new EveShip2() });
  assert.deepEqual(calls, []);

  child.UpdateSyncronous(context, { localToWorldTransform: mat4.create(), spaceObjectParent: new EveStation2() });
  assert.deepEqual(calls, [ "set" ]);
});

test("a space object keeps its mesh's audio geometry registered and releases it (cpp:524, :2295-2298, :4126-4128, :4562-4580)", t =>
{
  const calls = [];
  const audio = {
    SetGeometry: () => calls.push("set"),
    SetGeometryTransform: () => calls.push("move"),
    RemoveGeometry: () => calls.push("remove")
  };
  t.mock.method(EveAudioOccluder, "createAudioGeometry", () => audio);
  TriGeometryRes.eveIsAudioOcclusionGeometryEnabled = true;
  t.after(() => { TriGeometryRes.eveIsAudioOcclusionGeometryEnabled = false; });

  const loaded = new AudioGeometryResData();
  const geometry = { IsGood: () => true, GetAudioGeometry: () => loaded };
  const context = new EveUpdateContext();

  // UpdateSyncronous updates the audio geometry before it checks the update flag (cpp:523-529).
  const station = new EveStation2();
  station.mesh = { GetMeshIndex: () => 0 };
  station._geometryResFromMesh = geometry;
  station.update = false;
  station.UpdateSyncronous(context);
  station.UpdateSyncronous(context);
  assert.deepEqual(calls, [ "set" ]);

  station.UnRegisterComponents();
  assert.deepEqual(calls, [ "set", "remove" ]);

  station.UpdateSyncronous(context);
  station.SetMesh(null);
  assert.deepEqual(calls, [ "set", "remove", "set", "remove" ]);

  const ship = new EveShip2();
  ship.mesh = { GetMeshIndex: () => 0 };
  ship._geometryResFromMesh = geometry;
  ship.update = false;
  ship.UpdateSyncronous(context);
  assert.deepEqual(calls, [ "set", "remove", "set", "remove" ], "a ship is no audio occluder");
});

test("a child mesh registers its audio geometry where its parent occludes audio, and moves it (EveChildMesh.cpp:992, :1177, :1237-1255)", t =>
{
  const calls = [];
  const audio = {
    SetGeometry: () => calls.push("set"),
    SetGeometryTransform: () => calls.push("move"),
    RemoveGeometry: () => calls.push("remove")
  };
  t.mock.method(EveAudioOccluder, "createAudioGeometry", () => audio);
  TriGeometryRes.eveIsAudioOcclusionGeometryEnabled = true;
  t.after(() => { TriGeometryRes.eveIsAudioOcclusionGeometryEnabled = false; });

  const loaded = new AudioGeometryResData();
  const child = new EveChildMesh();
  child.mesh = {
    GetGeometryResource: () => ({ IsGood: () => true, GetAudioGeometry: () => loaded }),
    GetMeshIndex: () => 0,
    GetMorphTargetNames: () => null,
    GetBounds: () => null
  };
  const context = new EveUpdateContext();

  child.UpdateSyncronous(context, { spaceObjectParent: new EveShip2() });
  assert.deepEqual(calls, []);

  child.UpdateSyncronous(context, { spaceObjectParent: new EveStation2() });
  assert.deepEqual(calls, [ "set" ]);

  child.translation[0] = 10;
  child.UpdateAsyncronous(context, { localToWorldTransform: mat4.create(), boneCount: 0, bones: null, spaceObjectParent: null });
  assert.deepEqual(calls, [ "set", "move" ]);

  child.UnRegisterComponents();
  assert.deepEqual(calls, [ "set", "move", "remove" ]);
});
