import assert from "node:assert/strict";
import test from "node:test";
// Load both public registration families: the main barrel excludes character.
import "../../../npm/dist/index.js";
import "../../../npm/dist/character/index.js";
import { BlueAsyncRes, BlueResMan, BufferRes, blue } from "../../../npm/dist/blue/index.js";
import { IBlueAsyncResNotifyTarget } from "../../../npm/dist/blue/interfaces/IBlueAsyncResNotifyTarget.js";
import { type } from "../../../npm/dist/blue/exposure/index.js";
import { ClassInfo } from "../../../npm/dist/blue/exposure/ClassInfo.js";

import { classRows } from "../../support/classRows.js";
import { getClassRegistrations, getRegisteredConstructor } from "../../../npm/dist/blue/exposure/registry.js";
import { Tr2GrannyAnimation } from "../../../npm/dist/trinity/core/animation/Tr2GrannyAnimation.js";
import { TriGrannyRes } from "../../../npm/dist/trinity/resources/index.js";
const { rowsOf } = classRows(ClassInfo);

function manager(t)
{
  const previous = blue.resMan;
  const current = new BlueResMan();
  blue.resMan = current;
  t.after(() => { blue.resMan = previous; });
  return current;
}

/**
 * Has the owner let go of a resource and checks the slots that held it. A link is only owner and resource, so the
 * test names the slots; clearing them is the owner's job.
 * @param {object} notify The manager's notify registry.
 * @param {object} owner The owner.
 * @param {object} resource The resource it lets go of.
 * @param {Array<[object|Map, *]>} slots Each holder and key that held the resource.
 */
function assertRemoved(notify, owner, resource, slots)
{
  assert.equal(notify.GetByOwner(owner).filter(link => link.resource === resource).length, 1, "exercise a registered link");
  owner.RemoveCachedData(resource);
  for (const [ holder, key ] of slots)
  {
    assert.equal(holder instanceof Map ? holder.get(key) : holder[key], null, `released slot ${String(key)}`);
  }
  assert.equal(notify.GetByOwner(owner).filter(link => link.resource === resource).length, 0);
  assert.equal(notify.GetByResource(resource).filter(link => link.owner === owner).length, 0);
  owner.RemoveCachedData(resource);
}

const discovered = getClassRegistrations().filter(({ type }) =>
  type !== IBlueAsyncResNotifyTarget && typeof type.prototype.RemoveCachedData === "function");
const owners = discovered.filter(({ type }) => !((((ClassInfo.getData(type) ?? {}).flags ?? 0) & 1) !== 0));

test("resource-owner discovery has concrete registered classes", () =>
{
  assert.ok(owners.length > 0);
  assert.ok(owners.some(({ type }) => !Object.hasOwn(type.prototype, "RemoveCachedData")), "include inherited handlers");
  for (const { name, type } of discovered.filter(({ type }) => ((((ClassInfo.getData(type) ?? {}).flags ?? 0) & 1) !== 0)))
  {
    // Tr2GrannyTrack's ResetTracks is pure virtual. Exercise its real callback
    // on registered concrete subclasses, without replacing the abstract method.
    assert.ok(owners.some(({ type: Concrete }) =>
      Concrete.prototype instanceof type && Concrete.prototype.RemoveCachedData === type.prototype.RemoveCachedData),
    `${name}: abstract callback must be exercised by a concrete subclass`);
  }
});

// Owners that hold their resources in nested records or private fields, each covered by its own reviewed fixture.
const nestedHolderFixtures = new Map([
  [ "CjsAvatarDoll", "test/character/avatar/doll.test.js (slot records keep the path; expiry empties the slot)" ],
  [ "EveChildInstancedMeshes", "test/trinity/instanced-meshes-geometry.test.js (expiry empties every mesh's slot that held it, and no other)" ],
  [ "BufferRes", "this file: a window lets go of the backing it borrows" ],
  [ "EveBannerSet", "test/trinity/get-lights.test.js (each light that held the profile lets go; only its link goes)" ],
  [ "EveHazeSet", "test/trinity/get-lights.test.js (each light that held the profile lets go; only its link goes)" ],
  [ "EvePlaneSet", "test/trinity/get-lights.test.js (each light that held the profile lets go; only its link goes)" ],
  [ "EveSpotlightSet", "test/trinity/get-lights.test.js (each light that held the profile lets go; only its link goes)" ],
  [ "EveSpriteSet", "test/trinity/get-lights.test.js (each light that held the profile lets go; only its link goes)" ],
  [ "EveSpriteLineSet", "test/trinity/get-lights.test.js (each light that held the profile lets go; only its link goes)" ]
]);

// Notify targets that hold no resource link of their own, so they have no slot to clear.
const withoutResourceLinks = new Map([
  [ "CjsAvatar", "a notify target of its updater, told only RebuildCachedData and ReleaseCachedData (Tr2GrannyAnimation.cpp:1883-1889)" ]
]);

for (const { name, type: Owner } of owners)
{
  if (nestedHolderFixtures.has(name) || withoutResourceLinks.has(name)) continue;
  test(`${name}: RemoveCachedData clears every declared resource slot`, t =>
  {
    const { notify } = manager(t);
    const owner = new Owner();
    const slots = rowsOf(Owner).flatMap(field =>
    {
      const Resource = getRegisteredConstructor((field.edgeType ?? [])[0] ?? null);
      return Resource && (Resource === BlueAsyncRes || Resource.prototype instanceof BlueAsyncRes)
        ? [{ key: field.name, Resource }] : [];
    });
    assert.ok(slots.length > 0, `${name}: add a reviewed map/nested-holder fixture if no direct resource slots exist`);

    // Distinct resources prove removing one leaves the others linked.
    const distinct = slots.map(({ key, Resource }) =>
    {
      const resource = new Resource();
      owner[key] = resource;
      notify.Add(owner, resource);
      return resource;
    });
    assert.equal(notify.GetByOwner(owner).length, slots.length);
    distinct.forEach((resource, index) =>
    {
      assertRemoved(notify, owner, resource, [[ owner, slots[index].key ]]);
      assert.equal(notify.GetByOwner(owner).length, slots.length - index - 1);
    });

    // A shared resource in multiple slots is one link, and must clear all aliases in one callback.
    const shared = new Map();
    for (const { key, Resource } of slots)
    {
      if (!shared.has(Resource)) shared.set(Resource, new Resource());
      const resource = shared.get(Resource);
      owner[key] = resource;
      notify.Add(owner, resource);
    }
    assert.equal(notify.GetByOwner(owner).length, shared.size);
    for (const [ Resource, resource ] of shared)
    {
      assertRemoved(notify, owner, resource, slots.filter(slot => slot.Resource === Resource).map(slot => [ owner, slot.key ]));
    }
    assert.deepEqual(notify.GetByOwner(owner), []);
  });
}

test("Granny animation clears primary and secondary map aliases without deleting paths", t =>
{
  const { notify } = manager(t), owner = new Tr2GrannyAnimation();
  const resource = new TriGrannyRes(), other = new TriGrannyRes();
  owner.SetGrannyResource(resource);
  owner.SetSecondaryGrannyResource("res:/first.gr2", resource);
  owner.SetSecondaryGrannyResource("res:/second.gr2", resource);
  owner.SetSecondaryGrannyResource("res:/other.gr2", other);
  assert.equal(notify.GetByOwner(owner).length, 2, "one link per resource, however many slots hold it");
  const map = owner._secondaryResources;
  assertRemoved(notify, owner, resource, [[ owner, "grannyRes" ], [ map, "res:/first.gr2" ], [ map, "res:/second.gr2" ]]);
  assert.equal(owner.grannyRes, null);
  assert.equal(owner._secondaryResources.get("res:/first.gr2"), null);
  assert.equal(owner._secondaryResources.get("res:/second.gr2"), null);
  assert.equal(owner._secondaryResources.get("res:/other.gr2"), other);
  assert.equal(owner._secondaryResources.size, 3);
  assert.equal(notify.GetByOwner(owner).length, 1);
  assertRemoved(notify, owner, other, [[ map, "res:/other.gr2" ]]);
  assert.deepEqual(notify.GetByOwner(owner), []);
});

test("a BufferRes window lets go of the backing it borrows", t =>
{
  const { notify } = manager(t), window = new BufferRes(), backing = new BufferRes();
  window._BindBacking(backing);
  assertRemoved(notify, window, backing, [[ window, "_backing" ]]);
  assert.equal(window.GetBackingResource(), null);
});

test("contract assertion rejects an owner that unregisters but retains its slot", t =>
{
  const { notify } = manager(t), resource = new BlueAsyncRes();
  const owner = { resource, RemoveCachedData(value) { notify.Remove(this, value); } };
  notify.Add(owner, resource);
  assert.throws(() => assertRemoved(notify, owner, resource, [[ owner, "resource" ]]), /released slot resource/);
});
