import assert from "node:assert/strict";
import test from "node:test";
import { blue, IRoot, INotify, ClassInfo, DictReader, IRootReaderBase } from "../../npm/dist/blue/index.js";
import { GraphUpdater } from "../../npm/dist/blue/exposure/GraphUpdater.js";
import { Copier } from "../../npm/dist/blue/exposure/Copier.js";
import { meta, type, be } from "../../npm/dist/blue/exposure/index.js";
import { BlueAsyncRes } from "../../npm/dist/blue/resman/BlueAsyncRes.js";

// Its _Destructor makes its ending not empty, so a release waits for claims.
class ChildBase extends INotify
{
  value = 0;
  notices = [];
  _Destructor() {}
  // Replaced on an instance by tests that watch the ending: the desMan calls OnDestruct only for a class that defines it.
  OnDestruct() {}
  _OnNotifyMember(key)
  {
    this.notices.push(key);
    return true;
  }
}
meta.decorateField(ChildBase, "value", type.int32);
be.define({ name: "PointerReleaseBase", inherit: [INotify], interfaces: [INotify], chainTo: INotify,
  members: [[be.ATTR, "value", be.PERSIST | be.NOTIFY]] })(ChildBase);
class ChildA extends ChildBase
{
}
be.define({ name: "PointerReleaseA", inherit: [ChildBase], chainTo: ChildBase })(ChildA);
class ChildB extends ChildBase
{
}
be.define({ name: "PointerReleaseB", inherit: [ChildBase], chainTo: ChildBase })(ChildB);
class WrongChild extends IRoot
{
  _Destructor() {}
}
be.define({ name: "PointerReleaseWrong", inherit: [IRoot], chainTo: IRoot })(WrongChild);
// A child that is also a resource: BlueAsyncRes is its second base.
class ResourceChild extends ChildBase
{
}
be.define({ name: "PointerReleaseResource", inherit: [ChildBase, BlueAsyncRes], chainTo: ChildBase })(ResourceChild);

class Owner extends INotify
{
  child = null;
  other = 0;
  notices = [];
  _OnNotifyMember(key)
  {
    this.notices.push([key, this.child, this.other]);
    return true;
  }
}
meta.decorateField(Owner, "child", type.object.ref("PointerReleaseBase"));
meta.decorateField(Owner, "other", type.int32);
be.define({ name: "PointerReleaseOwner", inherit: [INotify], interfaces: [INotify], chainTo: INotify,
  members: [[be.ATTR, "child", be.PERSIST | be.NOTIFY], [be.ATTR, "other", be.PERSIST | be.NOTIFY]] })(Owner);

class BoundaryOwner extends Owner
{
  child = null;
}
meta.decorateField(BoundaryOwner, "child", type.object.ref("PointerReleaseBase"));
be.define({ name: "PointerReleaseBoundary", inherit: [Owner], chainTo: Owner, boundaries: ["child"],
  members: [[be.ATTR, "child", be.PERSIST | be.NOTIFY]] })(BoundaryOwner);
class BorrowedOwner extends Owner
{
  child = null;
}
meta.decorateField(BorrowedOwner, "child", type.object.ref("PointerReleaseBase"));
be.define({ name: "PointerReleaseBorrowed", inherit: [Owner], chainTo: Owner, notOwned: ["child"],
  members: [[be.ATTR, "child", be.PERSIST | be.NOTIFY]] })(BorrowedOwner);
class WeakOwner extends Owner
{
  child = null;
}
meta.decorateField(WeakOwner, "child", type.object.weak("PointerReleaseBase"));
be.define({ name: "PointerReleaseWeak", inherit: [Owner], chainTo: Owner,
  members: [[be.ATTR, "child", be.PERSIST | be.NOTIFY]] })(WeakOwner);

class IndexedOwner extends IRoot
{
  slots = [null];
}
meta.decorateField(IndexedOwner, "slots", type.object.ref.array("PointerReleaseBase", 1));
be.define({ name: "PointerReleaseIndexed", inherit: [IRoot], chainTo: IRoot,
  members: [[be.ATTR_INDEX, "first", be.PERSIST, 0, "slots"]] })(IndexedOwner);

// A dynamic pointer array and a list held as a plain array, each exposed whole: the Copier copies them as
// containers (BlueVariable.copy__values, _copyObjectList).
class ArrayOwner extends IRoot
{
  refs = [];
}
meta.decorateField(ArrayOwner, "refs", type.object.ref.array("PointerReleaseBase"));
be.define({ name: "PointerReleaseArray", inherit: [IRoot], chainTo: IRoot,
  members: [[be.ATTR, "refs", be.PERSIST]] })(ArrayOwner);
class BorrowedArrayOwner extends IRoot
{
  refs = [];
}
meta.decorateField(BorrowedArrayOwner, "refs", type.object.ref.array("PointerReleaseBase"));
be.define({ name: "PointerReleaseBorrowedArray", inherit: [IRoot], chainTo: IRoot, notOwned: ["refs"],
  members: [[be.ATTR, "refs", be.PERSIST]] })(BorrowedArrayOwner);
class PlainListOwner extends IRoot
{
  items = [];
}
meta.decorateField(PlainListOwner, "items", type.list("PointerReleaseBase"));
be.define({ name: "PointerReleasePlainList", inherit: [IRoot], chainTo: IRoot,
  members: [[be.ATTR, "items", be.PERSIST]] })(PlainListOwner);

// Start only the already composed manager; no Library, content, tick or provider substitution.
const manager = blue.desMan;
await manager.Initialize(blue);

function withRemovalObservation(body)
{
  assert.equal(blue.desMan, manager);
  assert.equal(manager._pendingCount, 0);
  const descriptor = Object.getOwnPropertyDescriptor(manager, "DestructItem"), original = manager.DestructItem;
  const calls = [];
  manager.DestructItem = function (options)
  {
    calls.push({ ...options });
    return original.call(this, options);
  };
  try
  {
    return body(calls);
  }
  finally
  {
    if (descriptor) Object.defineProperty(manager, "DestructItem", descriptor);
    else delete manager.DestructItem;
    manager.ProcessAllPendingDeletes();
  }
}

function checkRemoval(calls, parent, child)
{
  assert.equal(calls.length, 1, "the removal must go through the composed manager");
  assert.equal(calls[0].parent, parent);
  assert.equal(calls[0].member, "child");
  assert.equal(calls[0].item, child);
  assert.equal(calls[0].skipNotify, true);
}

for (const target of ["values", "json"])
{
  const options = { target, source: target };

  for (const [ label, OwnerType ] of [ [ "owned", Owner ], [ "boundary", BoundaryOwner ] ])
  test(`${target}: null takes an ${label} pointer's target out, alive`, () => withRemovalObservation(calls =>
  {
    const owner = new OwnerType(), old = owner.child = new ChildA();
    const input = { child: null };
    assert.equal(owner.SetValues(input, options), true);
    assert.equal(owner.child, null);
    assert.deepEqual(input, { child: null });
    assert.equal(old.IsPendingDestruct(), false);
    assert.equal(old.IsDestructed(), false);
    assert.equal(manager._pendingCount, 0);
    assert.deepEqual(calls, []);
  }));

  test(`${target}: pointer boundary clears before immediate ending`, () => withRemovalObservation(calls =>
  {
    const owner = new BoundaryOwner(), old = owner.child = new ChildA(), events = [];
    old.OnDestruct = () =>
    {
      events.push(owner.child);
    };
    owner.SetValues({ child: { _type: "PointerReleaseB", value: 7 } }, options);
    assert.ok(owner.child instanceof ChildB);
    assert.deepEqual(events, [null]);
    assert.equal(old.IsDestructed(), true);
    assert.equal(manager._pendingCount, 0);
    checkRemoval(calls, owner, old);
  }));

  test(`${target}: accepted replacement clears old through setter before storing the new target`, () => withRemovalObservation(calls =>
  {
    const owner = new Owner(), old = owner.child = new ChildA(), writes = [];
    let stored = old;
    Object.defineProperty(owner, "child", {
      get: () => stored,
      set: value =>
      {
        writes.push([value, old.IsPendingDestruct()]);
        stored = value;
      }
    });
    const input = { child: { _type: "PointerReleaseB", value: 7 } }, snapshot = structuredClone(input);
    owner.SetValues(input, options);
    assert.ok(owner.child instanceof ChildB);
    assert.equal(owner.child.value, 7);
    assert.deepEqual(input, snapshot);
    assert.deepEqual(writes, [[null, false], [owner.child, true]]);
    checkRemoval(calls, owner, old);
  }));

  test(`${target}: same child identity updates in place without retirement`, () => withRemovalObservation(calls =>
  {
    const owner = new Owner(), old = owner.child = new ChildA();
    const input = { child: { _type: "PointerReleaseA", _guid: old.GetGuid(), value: 8 } }, snapshot = structuredClone(input);
    assert.equal(owner.SetValues(input, options), true);
    assert.equal(owner.child, old);
    assert.equal(old.value, 8);
    assert.equal(old.IsPendingDestruct(), false);
    assert.equal(old.IsDestructed(), false);
    assert.deepEqual(input, snapshot);
    assert.deepEqual(calls, []);
  }));

  test(`${target}: equal pointer values and null-to-null remain no-ops`, () => withRemovalObservation(calls =>
  {
    const owner = new Owner(), child = owner.child = new ChildA();
    assert.equal(owner.SetValues({ child: { _type: "PointerReleaseA", value: 0 } }, options), false);
    assert.equal(owner.child, child);
    assert.deepEqual(owner.notices, []);
    assert.equal(child.IsPendingDestruct(), false);
    const empty = new Owner();
    assert.equal(empty.SetValues({ child: null }, options), false);
    assert.deepEqual(calls, []);
  }));

  test(`${target}: invalid replacement is rejected before touching the old slot`, () => withRemovalObservation(calls =>
  {
    const owner = new Owner(), old = owner.child = new ChildA(), writes = [];
    Object.defineProperty(owner, "child", {
      get: () => old,
      set: value =>
      {
        writes.push(value);
      }
    });
    assert.throws(() => owner.SetValues({ child: { _type: "PointerReleaseWrong" } }, options), TypeError);
    assert.equal(owner.child, old);
    assert.deepEqual(writes, []);
    assert.equal(old.IsPendingDestruct(), false);
    assert.deepEqual(owner.notices, []);
    assert.deepEqual(calls, []);
  }));

  test(`${target}: one final batch sees replacement and other writes despite caller skipNotify false`, () => withRemovalObservation(calls =>
  {
    const owner = new Owner(), old = owner.child = new ChildA(), batches = [];
    owner.OnModified = keys =>
    {
      batches.push([keys, owner.child, owner.other]);
      return true;
    };
    owner.SetValues({ child: { _type: "PointerReleaseB", value: 3 }, other: 9 }, { source: target, skipNotify: false });
    assert.ok(owner.child instanceof ChildB);
    assert.deepEqual(batches, [[ ["child", "other"], owner.child, 9 ]]);
    checkRemoval(calls, owner, old);
    assert.equal(old.IsPendingDestruct(), true);
  }));

  for (const throws of [false, true])
  {
    test(`${target}: final batch ${throws ? "throw" : "refusal"} retains completed writes and release`, () => withRemovalObservation(calls =>
    {
      const owner = new Owner(), old = owner.child = new ChildA(), batches = [], failure = new Error("final batch failure");
      owner.OnModified = keys =>
      {
        batches.push([keys, owner.child, owner.other]);
        if (throws) throw failure;
        return false;
      };
      const change = () => owner.SetValues({ child: { _type: "PointerReleaseB", value: 5 }, other: 11 }, options);
      if (throws) assert.throws(change, error => error === failure);
      else assert.equal(change(), false);
      assert.ok(owner.child instanceof ChildB);
      assert.equal(owner.child.value, 5);
      assert.equal(owner.other, 11);
      assert.deepEqual(batches, [[ ["child", "other"], owner.child, 11 ]]);
      assert.equal(old.IsPendingDestruct(), true);
      checkRemoval(calls, owner, old);
    }));
  }

  test(`${target}: a newly created nested child hears its NOTIFY members`, () => withRemovalObservation(calls =>
  {
    const owner = new Owner();
    owner.SetValues({ child: { _type: "PointerReleaseB", value: 12 } }, options);
    assert.ok(owner.child instanceof ChildB);
    assert.equal(owner.child.value, 12);
    // A new object without IInitialize hears its NOTIFY members (DictReader.cpp:157-168).
    assert.deepEqual(owner.child.notices, ["value"]);
    assert.deepEqual(owner.notices, [["child", owner.child, 0]]);
    assert.deepEqual(calls, []);
  }));

  for (const [label, OwnerType, ChildType] of [["weak", WeakOwner, ChildA], ["borrowed", BorrowedOwner, ChildA], ["resource", Owner, ResourceChild]])
  {
    test(`${target}: ${label} pointer replacement never ends or queues its target`, () => withRemovalObservation(calls =>
    {
      const owner = new OwnerType(), old = owner.child = new ChildType();
      old.OnDestruct = () =>
      {
        throw new Error("excluded target must not end");
      };
      owner.SetValues({ child: { _type: "PointerReleaseB", value: 7 } }, options);
      assert.ok(owner.child instanceof ChildB);
      assert.equal(old.IsPendingDestruct(), false);
      assert.equal(old.IsDestructed(), false);
      assert.equal(manager._pendingCount, 0);
      checkRemoval(calls, owner, old);
    }));
  }

}

/** Records each ReleaseChild call as [row key, child, what the slot then holds]; restores it after `body`. */
function withReleaseObservation(holder, key, body)
{
  const original = manager.ReleaseChild, releases = [];
  manager.ReleaseChild = function (row, child, ...rest)
  {
    releases.push([row.key, child, holder[key]]);
    return original.call(this, row, child, ...rest);
  };
  try
  {
    return body(releases);
  }
  finally
  {
    delete manager.ReleaseChild;
  }
}

test("native Copier releases the old pointer once its slot holds the copy (BlueVariable.cpp:419-425)", () => withRemovalObservation(calls =>
{
  const source = new Owner(), destination = new Owner(), old = destination.child = new ChildA();
  source.child = new ChildB();
  source.child.value = 23;
  withReleaseObservation(destination, "child", releases =>
  {
    assert.equal(new Copier().CopyTo(source, destination), destination);
    assert.ok(destination.child instanceof ChildB);
    assert.notEqual(destination.child, source.child);
    assert.equal(destination.child.value, 23);
    assert.deepEqual(releases, [["child", old, destination.child]]);
  });
  assert.equal(old.IsPendingDestruct(), true);
  assert.deepEqual(calls, [], "the copy writes its own slot; DestructItem is not involved");
}));

test("native Copier ends a boundary member's old pointer at once and leaves a not-owned one", () => withRemovalObservation(() =>
{
  for (const [OwnerType, ended] of [[BoundaryOwner, true], [BorrowedOwner, false]])
  {
    const source = new OwnerType(), destination = new OwnerType(), old = destination.child = new ChildA();
    source.child = new ChildB();
    assert.equal(new Copier().CopyTo(source, destination), destination);
    assert.equal(old.IsDestructed(), ended, OwnerType.name);
    assert.equal(old.IsPendingDestruct(), false, OwnerType.name);
  }
}));

test("native Copier releases a fixed element's old pointer through its element row", () => withRemovalObservation(() =>
{
  const source = new IndexedOwner(), destination = new IndexedOwner(), old = destination.slots[0] = new ChildA();
  source.slots[0] = new ChildB();
  assert.equal(new Copier().CopyTo(source, destination), destination);
  assert.ok(destination.slots[0] instanceof ChildB);
  assert.equal(old.IsPendingDestruct(), true);
}));

test("native Copier releases a pointer array's replaced and dropped items, unless the array is not owned", () => withRemovalObservation(() =>
{
  for (const [OwnerType, owned] of [[ArrayOwner, true], [BorrowedArrayOwner, false]])
  {
    const source = new OwnerType(), destination = new OwnerType();
    const replaced = new ChildA(), dropped = new ChildA();
    source.refs.push(new ChildB());
    destination.refs.push(replaced, dropped);
    assert.equal(new Copier().CopyTo(source, destination), destination);
    assert.equal(destination.refs.length, 1);
    assert.ok(destination.refs[0] instanceof ChildB);
    assert.equal(replaced.IsPendingDestruct(), owned, `${OwnerType.name} replaced`);
    assert.equal(dropped.IsPendingDestruct(), owned, `${OwnerType.name} dropped`);
  }
}));

test("native Copier releases the old items of a list held as a plain array", () => withRemovalObservation(() =>
{
  const source = new PlainListOwner(), destination = new PlainListOwner(), old = new ChildA();
  source.items.push(new ChildB());
  destination.items.push(old);
  assert.equal(new Copier().CopyTo(source, destination), destination);
  assert.ok(destination.items[0] instanceof ChildB);
  assert.equal(old.IsPendingDestruct(), true);
}));

test("a reader releases the object already in a pointer member before storing the one it read (IRootReader.cpp:192-197)", () => withRemovalObservation(calls =>
{
  const owner = new Owner(), old = owner.child = new ChildA(), read = new ChildB();
  const row = ClassInfo.exposeToBlue(Owner).GetEntry("child");
  const reader = { *_ReadIRootClass() { return read; }, _Store: IRootReaderBase.prototype._Store };
  withReleaseObservation(owner, "child", releases =>
  {
    IRootReaderBase.prototype._HandlePropertyIRootPtr.call(reader, owner, "child", row).next();
    assert.deepEqual(releases, [["child", old, old]], "released while still in the slot, as Carbon unlocks it");
  });
  assert.equal(owner.child, read);
  assert.equal(old.IsPendingDestruct(), true);
  assert.deepEqual(calls, []);
}));

test("DictReader reading into a held object releases the pointer it replaces, as the reader it derives from does", () => withRemovalObservation(() =>
{
  const owner = new Owner(), old = owner.child = new ChildA();
  new DictReader().ReadIRoot(owner, { child: { _type: "PointerReleaseB", value: 6 } });
  assert.ok(owner.child instanceof ChildB);
  assert.equal(owner.child.value, 6);
  assert.equal(old.IsPendingDestruct(), true);

  const bounded = new BoundaryOwner(), ended = bounded.child = new ChildA();
  new DictReader().ReadIRoot(bounded, { child: null });
  assert.equal(bounded.child, null);
  assert.equal(ended.IsDestructed(), true);
}));

test("public graph Copy hands the replaced pointer to DestructItem, as SetValues does", () => withRemovalObservation(calls =>
{
  const source = new Owner(), destination = new Owner(), old = destination.child = new ChildA();
  source.child = new ChildB();
  source.child.value = 24;
  assert.equal(destination.Copy(source), destination);
  assert.ok(destination.child instanceof ChildB);
  assert.notEqual(destination.child, source.child);
  assert.equal(destination.child.value, 24);
  assert.equal(old.IsPendingDestruct(), true);
  checkRemoval(calls, destination, old);
}));

class CreationOwner extends Owner
{
  child = new ChildA();
  initialChild = this.child;
}
be.define({ name: "PointerReleaseCreationOwner", inherit: [Owner], chainTo: Owner })(CreationOwner);

for (const target of ["values", "json"])
{
  for (const throws of [false, true])
  {
    test(`${target}: ${throws ? "throwing" : "successful"} Update does not leak retirement into later FromValues or Copy`, () => withRemovalObservation(calls =>
    {
      const updater = new GraphUpdater(), owner = new Owner(), failure = new Error("reuse update failure");
      if (throws)
      {
        owner.OnModified = () =>
        {
          throw failure;
        };
      }
      const update = () => updater.Update(owner, { other: 17 }, { target }, manager);
      if (throws) assert.throws(update, error => error === failure);
      else assert.equal(update(), true);
      assert.equal(owner.other, 17);
      assert.deepEqual(calls, []);
      const created = updater.FromValues({ _type: "PointerReleaseCreationOwner", child: { _type: "PointerReleaseB", value: 32 } }, { target });
      assert.ok(created.child instanceof ChildB);
      assert.notEqual(created.child, created.initialChild);
      assert.equal(created.initialChild.IsPendingDestruct(), false);
      // The new owner, which has no IInitialize, hears its changed NOTIFY member.
      assert.deepEqual(created.notices, [["child", created.child, 0]]);
      assert.deepEqual(created.child.notices, ["value"]);
      const source = new Owner(), destination = new Owner(), old = destination.child = new ChildA();
      source.child = new ChildB();
      source.child.value = 33;
      // A copy into a held object releases what it replaces; nothing the update or creation did leaks into it.
      assert.equal(updater.CopyTo(source, destination, {}, manager), destination);
      assert.ok(destination.child instanceof ChildB);
      assert.equal(destination.child.value, 33);
      assert.notEqual(destination.child, source.child);
      assert.equal(old.IsPendingDestruct(), true);
      checkRemoval(calls, destination, old);
    }));
  }
}


class IndexedPairOwner extends INotify
{
  slots = [null, null];
  notices = [];
  _OnNotifyMember(key)
  {
    this.notices.push([key, this.slots[0], this.slots[1]]);
    return true;
  }
}
meta.decorateField(IndexedPairOwner, "slots", type.object.ref.array("PointerReleaseBase", 2));
be.define({ name: "PointerReleaseIndexedPair", inherit: [INotify], interfaces: [INotify], chainTo: INotify,
  members: [[be.ATTR_INDEX, "first", be.PERSIST | be.NOTIFY, 0, "slots"],
    [be.ATTR_INDEX, "second", be.PERSIST | be.NOTIFY, 1, "slots"]] })(IndexedPairOwner);

for (const target of ["values", "json"])
{
  test(`${target}: second declared pointer element releases through its actual index and sends one final batch`, () => withRemovalObservation(calls =>
  {
    const owner = new IndexedPairOwner(), first = owner.slots[0] = new ChildA(), old = new ChildA(), storage = owner.slots;
    let stored = old;
    const writes = [];
    Object.defineProperty(storage, "1", {
      configurable: true,
      get: () => stored,
      set: value =>
      {
        writes.push([value, old.IsPendingDestruct()]);
        stored = value;
      }
    });
    const input = { first: { _type: "PointerReleaseA", value: 0 }, second: { _type: "PointerReleaseB", value: 44 } };
    const unchanged = structuredClone(input);
    assert.equal(owner.SetValues(input, { source: target, skipNotify: false }), true);
    assert.deepEqual(input, unchanged);
    assert.equal(owner.slots, storage);
    assert.equal(storage.length, 2);
    assert.equal(storage[0], first);
    assert.equal(first.IsPendingDestruct(), false);
    assert.ok(storage[1] instanceof ChildB);
    assert.equal(storage[1].value, 44);
    assert.deepEqual(writes, [[null, false], [storage[1], true]]);
    assert.equal(old.IsPendingDestruct(), true);
    assert.deepEqual(owner.notices, [["slots", first, storage[1]]]);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].parent, owner);
    assert.equal(calls[0].member, "slots");
    assert.equal(calls[0].index, 1);
    assert.equal(calls[0].item, old);
    assert.equal(calls[0].skipNotify, true);
  }));

}
