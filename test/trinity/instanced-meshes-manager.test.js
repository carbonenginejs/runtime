import { RawData } from "../../npm/dist/trinity/core/rawData/RawData.js";
// EveChildInstancedMeshes - the InstancedMeshProvider registration lifecycle
// (EveChildInstancedMeshes.cpp: AddMeshesToManager cpp:472-553,
// UnregisterFromMeshManager cpp:50-71, SetShaderOption cpp:343-359,
// SetMeshDisplay cpp:663-691, UpdateAsyncronous CPU half cpp:202-281,
// AddMesh flag stamping cpp:418-428).
import test from "node:test";
import assert from "node:assert/strict";
import { mat4 } from "../../npm/dist/global/math/mat4.js";
import { TriDevice, Tr2Renderer } from "../../npm/dist/trinity/index.js";
import { TriStorageFlags } from "../../npm/dist/global/consts/graphics/trinityEnums.js";
import {
  EveChildInstancedMeshes,
  EveCustomMask,
  EveSpaceObject2,
  EveUpdateContext,
  EveInstancedMeshManagerInstanceFlags
} from "../../npm/dist/trinity/index.js";


const EPSILON = 1e-4;

test("device release removes managed handles; normal collection restores and renews even on its early-out", t =>
{
  const provider = MakeProvider();
  const manager = MakeManager();
  const beforeTime = TriDevice.activeTime;
  t.after(() => { TriDevice.activeTime = beforeTime; TriDevice.UnregisterResource(provider); });
  t.mock.method(Tr2Renderer, "IsResourceCreationAllowed", () => true);
  provider.AddMeshesToManager(manager);
  const first = provider._perObjectDataHandle;
  assert.ok(TriDevice.GetResourcesRegistered().includes(provider));
  TriDevice.activeTime += 10000000;
  provider.AddMeshesToManager(manager);
  assert.equal(provider._stamp, Math.floor(TriDevice.activeTime / 10000000));
  assert.equal(provider._perObjectDataHandle, first);
  provider.ReleaseResources(TriStorageFlags.TRISTORAGE_VIDEOMEMORY);
  assert.equal(provider._perObjectDataHandle, first);
  provider.ReleaseResources(TriStorageFlags.TRISTORAGE_MANAGEDMEMORY);
  assert.equal(provider._perObjectDataHandle, null);
  assert.equal(provider._allRegistered, false);
  assert.equal(manager.calls.removedGroups.length, 2);
  assert.equal(manager.calls.removedSpheres.length, 1);
  assert.ok(manager.calls.removedPerObject.includes(first));
  assert.equal(provider.PrepareResources(), true);
  provider.AddMeshesToManager(manager);
  assert.notEqual(provider._perObjectDataHandle, first);
  assert.equal(provider._allRegistered, true);
  assert.equal(manager.calls.groups.length, 4);
  provider.ReleaseResources(TriStorageFlags.TRISTORAGE_ALL);
});

function assertClose(actual, expected, message, epsilon = EPSILON)
{
  assert.ok(
    Math.abs(actual - expected) <= epsilon,
    `${message}: expected ${expected}, got ${actual}`
  );
}

class TestInstancedMeshManager
{
  constructor()
  {
    this.calls = {
      perObject: [], spheres: [], groups: [], updatedSpheres: [],
      removedGroups: [], removedSpheres: [], removedPerObject: []
    };
  }

    // Every handle names its issuing manager, as Carbon's DataHandle::owner
    // does: AddMeshesToManager reads the per-object handle's owner to detect a
    // manager switch (EveChildInstancedMeshes.cpp:747).
    AddPerObjectData(data)
    {
      const handle = Object.freeze({ kind: "pod", data, owner: this });
      this.calls.perObject.push(handle);
      return handle;
    }

    AddBoundingSphereGroup(bounds, flags, spheres, count)
    {
      const handle = Object.freeze({ kind: "sphere", bounds, flags, spheres, count, owner: this });
      this.calls.spheres.push(handle);
      return handle;
    }

    AddMeshGroup__StaticPerInstanceData(...args)
    {
      const handle = Object.freeze({ kind: "group", args, owner: this });
      this.calls.groups.push(handle);
      return handle;
    }

    SetSphereGroupBounds(handle, bounds, flags)
    {
      this.calls.updatedSpheres.push({ handle, bounds, flags });
    }

    RemoveMeshGroup(handle) { this.calls.removedGroups.push(handle); }

    RemoveBoundingSphereGroup(handle) { this.calls.removedSpheres.push(handle); }

    RemovePerObjectData(handle) { this.calls.removedPerObject.push(handle); }
}

function MakeManager()
{
  return new TestInstancedMeshManager();
}

const GEOMETRY = {
  IsGood: () => true,
  GetMeshData: () => ({ minBounds: [-1, -1, -1], maxBounds: [1, 1, 1] })
};

function MakeProvider({ geometry = GEOMETRY } = {})
{
  const provider = new EveChildInstancedMeshes();
  const updateContext = new EveUpdateContext();
  const instance1 = mat4.create();
  mat4.translate(instance1, instance1, [10, 0, 0]);
  mat4.scale(instance1, instance1, [3, 3, 3]);
  provider.AddMesh(
    "res:/geo",
    true,
    0,
    0,
    [
      { effect: createEffect("fx"), batchType: 0, areaIndex: 0, areaCount: 1 },
      { effect: createEffect("fx2"), batchType: 2, areaIndex: 1, areaCount: 2 }
    ],
    [instance1, mat4.create()]
  );
  if (geometry)
  {
    provider.meshes[0].SetGeometryResource(geometry);
  }
  // The fixture geometry never notifies, so the declaration RebuildCachedData (cpp:773-811) would build is set by hand: registration
  // is gated on it (cpp:840-844).
  for (const mesh of provider.meshes) mesh.combinedVertexDeclaration = 7;
  const world = mat4.create();
  mat4.translate(world, world, [100, 0, 0]);
  mat4.scale(world, world, [2, 2, 2]);
  provider.UpdateSyncronous(updateContext, { localToWorldTransform: world });
  provider.UpdateAsyncronous(updateContext, {});
  return provider;
}

function createEffect(name)
{
  return {
    name,
    SetOption(option, value)
    {
      this[option] = value;
    },
    GetHashValue: () => name.length,
    GetEffectPathName: () => `res:/fx/${name}.fx`,
    GetShaderStateInterface: () => ({ name }),
    IsGood: () => true
  };
}

test("UpdateAsyncronous: instance cull spheres, combined world bounds, reflection flag (cpp:202-281)", () =>
{
  const provider = MakeProvider();
  const mesh = provider.meshes[0];

  // Local sphere: unit box -> radius sqrt(12)/2 = sqrt(3), center 0 ->
  // localRadius = sqrt(3). Instance T(10,0,0)*S(3) under world T(100)*S(2):
  // position (10,0,0) -> (120, 0, 0); scale 3 * worldScale 2 = 6.
  assert.equal(mesh.instanceSpheres.length, 2, "one sphere per instance");
  assertClose(mesh.instanceSpheres[0].center[0], 120, "instance world position");
  assertClose(mesh.instanceSpheres[0].radius, Math.sqrt(3) * 6, "scaled instance radius");
  assertClose(mesh.instanceSpheres[1].center[0], 100, "identity instance at the world origin");
  assertClose(mesh.instanceSpheres[1].radius, Math.sqrt(3) * 2, "world-scaled identity instance");

  // Flags: batch types 0 and 2, castsShadow, reflection refresh
  // (reflectionMode 0 = REFLECT_HIGH -> ShouldReflect true at HIGH).
  const { castsShadow, renderInReflection } = EveInstancedMeshManagerInstanceFlags;
  const expected = ((1 << 0) | (1 << 2) | castsShadow | renderInReflection) >>> 0;
  assert.equal(mesh.flags.flags, expected, "flag bits");

  assert.equal(provider.hasUpdated, true, "hasUpdated stamped (cpp:281)");
});

test("AddMeshesToManager: full registration, add-once idempotence, hasUpdated gate (cpp:472-553)", () =>
{
  const fresh = new EveChildInstancedMeshes();
  const gatedManager = MakeManager();
  fresh.AddMeshesToManager(gatedManager);
  assert.equal(gatedManager.calls.perObject.length, 0, "nothing before the first update pass (cpp:474)");

  const provider = MakeProvider();
  const manager = MakeManager();
  provider.AddMeshesToManager(manager);
  assert.equal(manager.calls.perObject.length, 1, "one per-object registration");
  assert.equal(manager.calls.perObject[0].data.constructor, RawData,
    "per-object payload is the terminal CPU record");
  assert.equal(manager.calls.spheres.length, 1, "one sphere group per mesh");
  assert.equal(manager.calls.spheres[0].count, 2, "instance sphere count");
  assert.equal(manager.calls.groups.length, 2, "one mesh group per area");
  // AddMeshGroup__StaticPerInstanceData positional contract: geometry,
  // declaration(0), batchType, meshIndex, areaIndex, areaCount, areaReversed,
  // effect, effectHash, podHandle,
  // sphereHandle, instances, count, pickingOwner, pickingOwnerIndex.
  const args = manager.calls.groups[1].args;
  assert.equal(args[0], GEOMETRY, "geometry threaded");
  assert.equal(args[2], 2, "area batch type");
  assert.equal(args[5], 2, "area count");
  assert.equal(args[6], false, "area winding (EveChildInstancedMeshes.cpp:816)");
  assert.equal(args[9], manager.calls.perObject[0], "per-object handle threaded");
  assert.equal(args[10], manager.calls.spheres[0], "sphere handle threaded");
  assert.equal(args[13], provider, "picking owner is the provider");
  assert.equal(args[14], 0, "picking owner index = mesh ordinal");

  provider.AddMeshesToManager(manager);
  assert.equal(manager.calls.groups.length, 2, "latch: nothing re-registers");
});

test("Latch retry: geometry streaming in completes registration on a later pass (cpp:499-518)", () =>
{
  const provider = MakeProvider({ geometry: null });
  const manager = MakeManager();
  provider.AddMeshesToManager(manager);
  assert.equal(manager.calls.perObject.length, 1, "per-object registers immediately");
  assert.equal(manager.calls.spheres.length, 0, "no sphere group without geometry");
  assert.equal(manager.calls.groups.length, 0, "no mesh groups without geometry");

  provider.meshes[0].SetGeometryResource(GEOMETRY);
  provider.UpdateAsyncronous(null, {});
  provider.AddMeshesToManager(manager);
  assert.equal(manager.calls.perObject.length, 1, "per-object stays add-once");
  assert.equal(manager.calls.spheres.length, 1, "sphere group registered on retry");
  assert.equal(manager.calls.groups.length, 2, "mesh groups registered on retry");
});

test("SetShaderOption removes mesh groups only; groups re-add with the new hash (cpp:343-359)", () =>
{
  const provider = MakeProvider();
  const manager = MakeManager();
  provider.AddMeshesToManager(manager);

  provider.SetShaderOption("MODE", "FANCY");
  assert.equal(manager.calls.removedGroups.length, 2, "both mesh groups removed");
  assert.equal(manager.calls.removedSpheres.length, 0, "sphere group untouched");
  assert.equal(manager.calls.removedPerObject.length, 0, "per-object untouched");

  provider.AddMeshesToManager(manager);
  assert.equal(manager.calls.groups.length, 4, "groups re-registered");
  assert.equal(manager.calls.spheres.length, 1, "sphere still add-once");
});

test("SetMeshDisplay(false) removes eagerly; the display-off skip does NOT clear the latch (cpp:495-498, 663-691)", () =>
{
  const provider = MakeProvider();
  const manager = MakeManager();
  provider.AddMeshesToManager(manager);

  provider.SetMeshDisplay(0, false);
  assert.equal(manager.calls.removedSpheres.length, 1, "sphere removed on display off");
  assert.equal(manager.calls.removedGroups.length, 2, "groups removed on display off");

  provider.AddMeshesToManager(manager);
  assert.equal(manager.calls.spheres.length, 1, "hidden mesh does not re-register");
  provider.AddMeshesToManager(manager);
  assert.equal(manager.calls.groups.length, 2, "latch settled with the mesh hidden");

  provider.SetMeshDisplay(0, true);
  provider.AddMeshesToManager(manager);
  assert.equal(manager.calls.spheres.length, 2, "re-registered on display on");
  assert.equal(manager.calls.groups.length, 4, "groups re-registered on display on");
});

test("Manager switch tears everything down through the old handles (cpp:478-481, 50-71)", () =>
{
  const provider = MakeProvider();
  const first = MakeManager();
  provider.AddMeshesToManager(first);

  const second = MakeManager();
  provider.AddMeshesToManager(second);
  assert.equal(first.calls.removedGroups.length, 2, "old manager's groups removed");
  assert.equal(first.calls.removedSpheres.length, 1, "old manager's sphere removed");
  assert.equal(first.calls.removedPerObject.length, 1, "old manager's per-object removed");
  assert.equal(second.calls.perObject.length, 1, "re-registered on the new manager");
  assert.equal(second.calls.groups.length, 2, "groups on the new manager");
});

test("A handle at index zero stays registered, and removal follows Carbon's order (cpp:50-71)", () =>
{
  class IndexedHandleManager
  {
    nextHandle = 0;

    removed = [];

    AddPerObjectData() { return { owner: this, index: this.nextHandle++ }; }

    AddBoundingSphereGroup() { return { owner: this, index: this.nextHandle++ }; }

    AddMeshGroup__StaticPerInstanceData() { return { owner: this, index: this.nextHandle++ }; }

    SetSphereGroupBounds() { }

    RemoveMeshGroup(handle) { this.removed.push([ "mesh", handle.index ]); }

    RemoveBoundingSphereGroup(handle) { this.removed.push([ "sphere", handle.index ]); }

    RemovePerObjectData(handle) { this.removed.push([ "pod", handle.index ]); }
  }

  const provider = MakeProvider();
  const manager = new IndexedHandleManager();
  provider.AddMeshesToManager(manager);
  provider.AddMeshesToManager(manager);
  assert.equal(manager.nextHandle, 4, "the index-zero per-object handle remains registered");

  provider.UnregisterFromMeshManager();
  assert.deepEqual(manager.removed, [
    [ "mesh", 2 ], [ "mesh", 3 ], [ "sphere", 1 ], [ "pod", 0 ]
  ]);
});

test("AddMeshesToManager registers the no-clip record inside the mesh loop (cpp:789-792)", () =>
{
  const provider = MakeProvider();
  const second = mat4.create();
  provider.AddMesh("res:/geo2", false, 0, 0,
    [ { effect: createEffect("fx3"), batchType: 0, areaIndex: 0, areaCount: 1 } ], [ second ]);
  provider.AddMesh("res:/geo3", false, 0, 0,
    [ { effect: createEffect("fx4"), batchType: 0, areaIndex: 0, areaCount: 1 } ], [ mat4.create() ]);
  // Mesh 1 opts out of the clip but has no geometry; mesh 2 opts out and is ready.
  provider.SetMeshInheritOverlayEffects(1, false);
  provider.SetMeshInheritOverlayEffects(2, false);
  provider.meshes[2].SetGeometryResource(GEOMETRY);
  provider.meshes[2].combinedVertexDeclaration = 7;
  provider.UpdateAsyncronous(null, {});

  const order = [];
  const manager = MakeManager();
  for (const name of [ "AddPerObjectData", "AddBoundingSphereGroup", "AddMeshGroup__StaticPerInstanceData" ])
  {
    const original = manager[name].bind(manager);
    manager[name] = (...args) => { order.push(name); return original(...args); };
  }
  provider.AddMeshesToManager(manager);

  assert.deepEqual(order, [
    "AddPerObjectData",
    "AddBoundingSphereGroup", "AddMeshGroup__StaticPerInstanceData", "AddMeshGroup__StaticPerInstanceData",
    "AddPerObjectData",
    "AddBoundingSphereGroup", "AddMeshGroup__StaticPerInstanceData"
  ], "the no-clip record registers for mesh 2, the first ready mesh that opts out - not before the loop, and not for unready mesh 1");
  assert.equal(manager.calls.perObject[1].data, provider._perObjectDataNoClip);
  assert.equal(manager.calls.groups[2].args[9], manager.calls.perObject[1], "mesh 2 draws with the no-clip record");
});

test("AddMesh fills each instance's mirroring and picking indices (cpp:463, 559-565)", () =>
{
  const provider = MakeProvider();
  const mirrored = mat4.fromScaling(mat4.create(), [ -1, 1, 1 ]);
  provider.AddMesh("res:/geo2", false, 0, 0,
    [ { effect: createEffect("fx3"), batchType: 0, areaIndex: 0, areaCount: 1 } ], [ mat4.create(), mirrored ]);

  const instances = provider.meshes[1].instances;
  assert.deepEqual(instances.map(instance => instance.mirrored), [ false, true ], "IsMirrored: Determinant < 0 (MatrixUtils.cpp:28-31)");
  assert.deepEqual(instances.map(instance => instance.pickingMeshIndex), [ 1, 1 ], "the new mesh's index (cpp:463)");
  assert.deepEqual(instances.map(instance => instance.pickingInstanceIndex), [ 0, 1 ], "cpp:564");
  assert.deepEqual(provider.meshes[0].instances.map(instance => instance.pickingMeshIndex), [ 0, 0 ]);

  provider.SetInstanceTransformByPartTag(0, [ 0, 0, 0 ], [ 0, 0, 0, 1 ], [ 1, -1, 1 ]);
  assert.equal(provider.meshes[0].instances[0].mirrored, true, "SetInstanceTransformByPartTag refreshes mirrored (cpp:678, 687)");
});

test("instanced per-object custom masks retain their terminal GPU orientation", () =>
{
  const provider = MakeProvider();
  const parent = new EveSpaceObject2();
  parent.boundingSphereRadius = 1;
  const mask = new EveCustomMask();
  mask.Setup(
    [ 1, 2, 3 ],
    [ 2, 3, 4 ],
    [ 0, 0, 0.3826834323650898, 0.9238795325112867 ],
    true, false, true, 2, [ 0.1, 0.2, 0.3, 0.4 ]);
  parent.customMasks.push(mask);
  parent.PrepareShaderData(new EveUpdateContext());
  const parentVs = RawData.create("EveSpaceObjectVSData");
  parent.GetPerObjectStructs(parentVs, RawData.create("EveSpaceObjectPSData"));

  provider.UpdateAsyncronous(new EveUpdateContext(), { spaceObjectParent: parent });
  const manager = MakeManager();
  provider.AddMeshesToManager(manager);

  assert.deepEqual(
    Array.from(manager.calls.perObject[0].data.GetIndex("customMaskMatrix", 0)),
    Array.from(parentVs.GetIndex("customMaskMatrix", 0)),
    "the cross-layout copy does not transpose an already-transposed matrix twice");
});

test("AddMesh merges matching instances into the existing mesh and drops its registrations (cpp:464-538)", () =>
{
  const provider = MakeProvider();
  const manager = MakeManager();
  provider.AddMeshesToManager(manager);
  const mesh = provider.meshes[0];
  assert.notEqual(mesh.sphereHandle, null);

  const added = mat4.fromTranslation(mat4.create(), [ 0, 5, 0 ]);
  mat4.scale(added, added, [ -1, 1, 1 ]);
  assert.equal(provider.AddMesh("res:/geo", true, 0, 0,
    [
      { effect: createEffect("fx"), batchType: 0, areaIndex: 0, areaCount: 1 },
      { effect: createEffect("fx2"), batchType: 2, areaIndex: 1, areaCount: 2 }
    ],
    [ added ]), true);

  assert.equal(provider.meshes.length, 1, "no second mesh");
  assert.equal(mesh.instances.length, 3);
  const instance = mesh.instances[2];
  assert.deepEqual([ instance.sphereIndex, instance.pickingMeshIndex, instance.pickingInstanceIndex, instance.mirrored ], [ 2, 0, 2, true ]);
  assert.equal(mesh.instanceSpheres.length, 3);
  assert.equal(mesh.sphereHandle, null, "the sphere group is removed for re-registration");
  assert.ok(mesh.areas.every(area => area.meshGroupHandle === null), "and every mesh group");

  // A different area range is a different mesh.
  provider.AddMesh("res:/geo", true, 0, 0, [ { effect: createEffect("fx"), batchType: 0, areaIndex: 3, areaCount: 1 } ], [ mat4.create() ]);
  assert.equal(provider.meshes.length, 2);
  assert.equal(provider.meshes[1].instances[0].pickingMeshIndex, 1);
});
