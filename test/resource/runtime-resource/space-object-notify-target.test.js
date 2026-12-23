import assert from "node:assert/strict";
import test from "node:test";
import { blue, IBlueAsyncResNotifyTarget } from "../../../npm/dist/blue/index.js";
import { ClassInfo } from "../../../npm/dist/blue/exposure/ClassInfo.js";
import { BeClasses } from "../../../npm/dist/blue/exposure/registry.js";
import { EveSpaceObject2 } from "../../../npm/dist/trinity/eve/spaceObject/EveSpaceObject2.js";
import { Tr2Mesh } from "../../../npm/dist/trinity/core/mesh/Tr2Mesh.js";
import { TriGeometryRes } from "../../../npm/dist/trinity/resources/geometry/TriGeometryRes.js";

/** Keep native mesh and animation owners, with an unloaded synthetic geometry. */
function fixture(t)
{
  const object = new EveSpaceObject2(), mesh = new Tr2Mesh(), resource = new TriGeometryRes();
  mesh.SetGeometryRes(resource);
  object.mesh = mesh;
  t.after(() =>
  {
    for (const entry of blue.resMan.notify.GetByOwner(object)) entry.resource.RemoveNotifyTarget(object);
    object.animationUpdater.SetSharedGeometryRes(null);
    mesh.SetGeometryRes(null);
  });
  return { object, mesh, resource };
}

test("space objects declare the native notification target base", () =>
{
  const object = new EveSpaceObject2();
  assert.equal(BeClasses.DynamicCast(object, IBlueAsyncResNotifyTarget), object);
});

test("geometry preparation registers the object and receives load and release callbacks", t =>
{
  const { object, resource } = fixture(t);
  object.PrepareForAnimation();
  assert.equal((blue.resMan.notify.GetByOwner(object)[0] ?? {}).resource, resource);
  assert.equal(object._cachedAreaBlocksBuilt, false);
  resource._SetPrepared(true);
  resource._NotifyRebuildCachedData();
  assert.equal(object._cachedAreaBlocksBuilt, true);
  resource._NotifyReleaseCachedData();
  assert.equal(object._cachedAreaBlocksBuilt, false);
});

test("prepared geometry rebuilds immediately and replacement moves only this object's link", t =>
{
  const { object, mesh, resource } = fixture(t);
  resource._SetPrepared(true);
  object.PrepareForAnimation();
  assert.equal(object._cachedAreaBlocksBuilt, true);
  const next = new TriGeometryRes();
  mesh.SetGeometryRes(next);
  object.PrepareForAnimation();
  assert.equal(blue.resMan.notify.GetByOwner(object).length, 1);
  assert.equal(blue.resMan.notify.GetByOwner(object)[0].resource, next);
  assert.equal(blue.resMan.notify.GetByResource(resource).some(entry => entry.owner === object), false);
});

test("expiry clears the object's borrowed geometry and cached blocks, allowing reacquisition", t =>
{
  const { object, resource } = fixture(t);
  object.PrepareForAnimation();
  object._cachedAreaBlocksBuilt = true;
  object.RemoveCachedData(resource);
  assert.equal(object._geometryResFromMesh, null);
  assert.equal(object._cachedAreaBlocksBuilt, false);
  assert.equal(blue.resMan.notify.GetByOwner(object).length, 0);
  assert.equal(object.animationUpdater.GetSharedGeometryRes(), resource);
  object.PrepareForAnimation();
  assert.equal(blue.resMan.notify.GetByOwner(object)[0].resource, resource);
});

test("uninitialized good geometry supplies missing bounds but preserves authored bounds", t =>
{
  const { object, mesh, resource } = fixture(t);
  let recalculated = 0;
  t.mock.method(resource, "RecalculateBoundingSphere", () => { recalculated++; });
  t.mock.method(resource, "GetBoundingSphere", (index, sphere) =>
  {
    assert.equal(index, mesh.GetMeshIndex());
    sphere.set([1, 2, 3, 4]);
    return true;
  });
  resource._SetGood(true);
  object.PrepareForAnimation();
  object.RebuildCachedData(resource);
  assert.equal(recalculated, 1);
  assert.deepEqual(Array.from(object.boundingSphereCenter), [1, 2, 3]);
  assert.equal(object.boundingSphereRadius, 4);
  object.RebuildCachedData(resource);
  assert.equal(recalculated, 1);
});

test("borrowed mesh geometry retains its native typed private resource pointer", () =>
{
  const info = ClassInfo.exposeToBlue(EveSpaceObject2);
  const row = info.storageMembers.find(row => row.key === "_geometryResFromMesh");
  assert.ok(row);
  assert.equal(row.edgeKind, "ref");
  assert.equal(row.edgeType[0], "TriGeometryRes");
  assert.notEqual(row.notOwned, true);
  assert.equal(info.memberTable.some(row => row.key === "_geometryResFromMesh"), false);
});
