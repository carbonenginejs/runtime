import assert from "node:assert/strict";
import test from "node:test";
import "../../../npm/dist/index.js";
import "../../../npm/dist/character/index.js";
import { BlueAsyncRes, BlueResMan, BufferRes, blue } from "../../../npm/dist/blue/index.js";
import { IBlueAsyncResNotifyTarget } from "../../../npm/dist/blue/interfaces/IBlueAsyncResNotifyTarget.js";
import { type } from "../../../npm/dist/blue/exposure/index.js";
import { ClassInfo } from "../../../npm/dist/blue/exposure/ClassInfo.js";

import { classRows } from "../../support/classRows.js";
import { getClassRegistrations, getRegisteredConstructor } from "../../../npm/dist/blue/exposure/registry.js";
const { rowsOf } = classRows(ClassInfo);

/**
 * A class's teardown hook: _Destructor on a Carbon class, OnDestruct on one of ours. resMan ends a resource, through
 * its own _OnShutdown; the base's is empty.
 */
function hookOf(type)
{
  if (type.prototype instanceof BlueAsyncRes)
  {
    return type.prototype._OnShutdown === BlueAsyncRes.prototype._OnShutdown ? undefined : type.prototype._OnShutdown;
  }
  return type.prototype._Destructor ?? type.prototype.OnDestruct;
}

function checkOwner(name)
{
  const Base = getRegisteredConstructor(name);
  test(`${name}: Destruct removes only its own notification links`, async t =>
  {
    assert.equal(typeof hookOf(Base), "function");
    const owners = getClassRegistrations().filter(({ type }) =>
      hookOf(type) === hookOf(Base) && !((((ClassInfo.getData(type) ?? {}).flags ?? 0) & 1) !== 0));
    assert.ok(owners.length);
    for (const { name: ownerName, type: Owner } of owners)
    {
      await t.test(ownerName, () =>
      {
        const previous = blue.resMan, manager = new BlueResMan();
        blue.resMan = manager;
        try
        {
          const owner = new Owner(), peer = new Owner();
          const slots = rowsOf(Owner).flatMap(field =>
          {
            const Resource = getRegisteredConstructor((field.edgeType ?? [])[0] ?? null);
            return Resource && Resource.prototype instanceof BlueAsyncRes
              ? [{ key: field.name, resource: new Resource() }] : [];
          });
          assert.ok(slots.length, "must exercise real linked slots");
          for (const { key, resource } of slots)
          {
            owner[key] = peer[key] = resource;
            manager.notify.Add(owner, resource);
            manager.notify.Add(peer, resource);
          }
          assert.equal(manager.notify.GetByOwner(owner).length, slots.length);
          owner.Destruct(); owner.Destruct();
          assert.deepEqual(manager.notify.GetByOwner(owner), []);
          assert.equal(manager.notify.GetByOwner(peer).length, slots.length);
          for (const { key, resource } of slots)
          {
            assert.equal(peer[key], resource, "peer retains the shared resource");
            assert.deepEqual(manager.notify.GetByResource(resource).map(link => link.owner), [peer]);
          }
          peer.Destruct();
          assert.deepEqual(manager.notify.GetByOwner(peer), []);
        }
        finally { blue.resMan = previous; }
      });
    }
  });
}

// Both discovery directions matter: exercise hooks, and fail for an owner with
// no hook. A future private map/nested holder also needs its own fixture.
const hooks = getClassRegistrations().filter(({ type }) =>
  (Object.hasOwn(type.prototype, "OnDestruct") || Object.hasOwn(type.prototype, "_Destructor"))
  && typeof type.prototype.RemoveCachedData === "function");
test("teardown discovery exercises registered hooks", () => assert.ok(hooks.length));
// Owners that hold their resources in nested records, each covered by its own reviewed fixture.
const nestedHolderFixtures = new Map([
  [ "CjsAvatarDoll", "test/character/avatar/doll.test.js (teardown drops every slot link)" ],
  [ "EveChildInstancedMeshes", "test/trinity/instanced-meshes-geometry.test.js (teardown drops its own links, a peer's stay)" ],
  [ "EveBannerSet", "test/trinity/get-lights.test.js (ending the set drops its profile links, a peer's stay)" ],
  [ "EveHazeSet", "test/trinity/get-lights.test.js (ending the set drops its profile links, a peer's stay)" ],
  [ "EvePlaneSet", "test/trinity/get-lights.test.js (ending the set drops its profile links, a peer's stay)" ],
  [ "EveSpotlightSet", "test/trinity/get-lights.test.js (ending the set drops its profile links, a peer's stay)" ],
  [ "EveSpriteSet", "test/trinity/get-lights.test.js (ending the set drops its profile links, a peer's stay)" ],
  [ "EveSpriteLineSet", "test/trinity/get-lights.test.js (ending the set drops its profile links, a peer's stay)" ]
]);
// Notify targets that hold no resource link of their own, so their teardown has none to drop.
const withoutResourceLinks = new Map([
  [ "CjsAvatar", "a notify target of its updater, told only RebuildCachedData and ReleaseCachedData (Tr2GrannyAnimation.cpp:1883-1889)" ]
]);
for (const { name } of hooks) if (!nestedHolderFixtures.has(name) && !withoutResourceLinks.has(name)) checkOwner(name);

test("a BufferRes window's Shutdown drops its own link to the backing it borrows", () =>
{
  const previous = blue.resMan, manager = new BlueResMan();
  blue.resMan = manager;
  try
  {
    const window = new BufferRes(), peer = new BufferRes(), backing = new BufferRes();
    window._BindBacking(backing);
    peer._BindBacking(backing);
    window.Shutdown();
    assert.deepEqual(manager.notify.GetByOwner(window), []);
    assert.deepEqual(manager.notify.GetByResource(backing).map(link => link.owner), [ peer ]);
  }
  finally { blue.resMan = previous; }
});

test("every registered resource owner has a teardown hook, including abstract bases", () =>
{
  for (const { name, type } of getClassRegistrations())
  {
    if (type === IBlueAsyncResNotifyTarget || typeof type.prototype.RemoveCachedData !== "function") continue;
    assert.equal(typeof hookOf(type), "function", `${name}: resource owner has no teardown hook`);
  }
});

for (const primaryType of ["TriGrannyRes", "TriGeometryRes"])
{
  test(`animation teardown removes ${primaryType} primary and map links and clears its ownership slots`, () =>
  {
    const previous = blue.resMan, manager = new BlueResMan();
    blue.resMan = manager;
    try
    {
      const Animation = getRegisteredConstructor("Tr2GrannyAnimation");
      const Resource = getRegisteredConstructor(primaryType), Granny = getRegisteredConstructor("TriGrannyRes");
      const owner = new Animation(), primary = new Resource(), secondary = new Granny();
      if (primaryType === "TriGeometryRes") owner.SetSharedGeometryRes(primary);
      else owner.SetGrannyResource(primary);
      owner.SetSecondaryGrannyResource("res:/alias-a.gr2", primary);
      owner.SetSecondaryGrannyResource("res:/alias-b.gr2", primary);
      owner.SetSecondaryGrannyResource("res:/secondary.gr2", secondary);
      owner.SetSecondaryGrannyResource("res:/pending.gr2", null);
      const map = owner._secondaryResources;
      assert.equal(manager.notify.GetByOwner(owner).length, 2, "one link per resource, however many slots hold it");
      owner.Destruct(); owner.Destruct();
      assert.deepEqual(manager.notify.GetByOwner(owner), []);
      assert.deepEqual(manager.notify.GetByResource(primary), []);
      assert.deepEqual(manager.notify.GetByResource(secondary), []);
      // Existing Tr2GrannyAnimation.Destruct (f577f66fb:2618-2631) clears these holders.
      assert.equal(owner.grannyRes, null);
      assert.equal(owner._secondaryResources, map);
      assert.deepEqual(Array.from(map), []);
    }
    finally { blue.resMan = previous; }
  });
}
