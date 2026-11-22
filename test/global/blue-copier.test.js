import assert from "node:assert/strict";
import test from "node:test";

import { blue, Copier, ICopier, ICopierCustomAssignment, IInitialize, INotify } from "../../src/blue/index.js";
import { CjsSchema, CJS_CLASS_NAME, type, meta } from "../../src/blue/schema/index.js";
import { exposure as be } from "#be";

// Blue's Copier (blueexposure/Copier.cpp), reached through blue.classes.CopyTo
// as BlueClasses.cpp:498-516 does.


const { OverrideResult } = ICopier;

class CopierLeaf
{
  value = 0;
  label = "";
  scratch = 0;
}
meta.decorateField(CopierLeaf, "value", type.int32);
meta.decorateField(CopierLeaf, "label", type.string);
meta.decorateField(CopierLeaf, "scratch", type.int32);
CjsSchema.exposure.define({ name: "CopierLeaf", members: [
    [ be.ATTR, "value", be.PERSIST ],
    [ be.ATTR, "label", be.PERSIST ],
    [ be.ATTR, "scratch", be.READWRITE ]
  ] })(CopierLeaf);

class CopierNode
{
  position = new Float32Array(3);
  left = null;
  right = null;
  items = [];
  byName = new Map();
  modified = [];

  OnModified(name)
  {
    this.modified.push(name);
    return true;
  }
}
meta.decorateField(CopierNode, "position", type.vec3);
meta.decorateField(CopierNode, "left", type.rootRef("CopierLeaf"));
meta.decorateField(CopierNode, "right", type.rootRef("CopierLeaf"));
meta.decorateField(CopierNode, "items", type.list("CopierLeaf"));
meta.decorateField(CopierNode, "byName", type.map("CopierLeaf"));
CjsSchema.exposure.define({ name: "CopierNode", interfaces: [ INotify ], members: [
    [ be.ATTR, "position", be.PERSIST ],
    [ be.ATTR, "left", be.PERSIST ],
    [ be.ATTR, "right", be.PERSIST ],
    [ be.ATTR, "items", be.PERSIST ],
    [ be.ATTR, "byName", be.PERSIST ]
  ] })(CopierNode);


class CopierInitialized
{
  value = 0;
  initialized = 0;
  modified = 0;

  Initialize()
  {
    this.initialized += 1;
    return true;
  }

  OnModified()
  {
    this.modified += 1;
    return true;
  }
}
meta.decorateField(CopierInitialized, "value", type.int32);
CjsSchema.exposure.define({ name: "CopierInitialized", interfaces: [ IInitialize, INotify ], members: [
    [ be.ATTR, "value", be.PERSIST ]
  ] })(CopierInitialized);


function Leaf(value, label = "")
{
  return Object.assign(new CopierLeaf(), { value, label });
}

test("CopyTo creates an instance of the source's class and copies only PERSIST members", () =>
{
  const source = Object.assign(Leaf(7, "seven"), { scratch: 99 });
  const copy = blue.classes.CopyTo(source, null);

  assert.ok(copy instanceof CopierLeaf);
  assert.notEqual(copy, source);
  assert.equal(copy.value, 7);
  assert.equal(copy.label, "seven");
  assert.equal(copy.scratch, 0, "a member without PERSIST is not copied");
});

test("a shared child stays shared in the copy, and each copy is new", () =>
{
  const shared = Leaf(1);
  const source = new CopierNode();
  source.left = shared;
  source.right = shared;

  const copy = blue.classes.CopyTo(source, null);
  assert.notEqual(copy.left, shared);
  assert.equal(copy.left, copy.right, "topology is preserved through the identity map");
  assert.equal(copy.left.value, 1);

  const second = blue.classes.CloneTo(source, null);
  assert.notEqual(second.left, copy.left, "the identity map clears between copies");
});

test("a buffer member is written into the destination's own storage", () =>
{
  const source = new CopierNode();
  source.position.set([ 1, 2, 3 ]);
  const dest = new CopierNode();
  const storage = dest.position;

  assert.equal(blue.classes.CopyTo(source, dest), dest);
  assert.equal(dest.position, storage);
  assert.deepEqual(Array.from(dest.position), [ 1, 2, 3 ]);
});

test("OnModified fires once per changed member, and not for unchanged ones", () =>
{
  const source = new CopierNode();
  source.position.set([ 1, 2, 3 ]);
  const dest = new CopierNode();
  dest.position.set([ 1, 2, 3 ]);

  blue.classes.CopyTo(source, dest);
  assert.deepEqual(dest.modified, [], "an equal buffer and empty containers change nothing");

  source.items = [ Leaf(4) ];
  blue.classes.CopyTo(source, dest);
  assert.deepEqual(dest.modified, [ "items" ]);
});

test("a destination with Initialize is initialized instead of notified", () =>
{
  const dest = new CopierInitialized();
  const source = Object.assign(new CopierInitialized(), { value: 3 });

  blue.classes.CopyTo(source, dest);
  assert.equal(dest.value, 3);
  assert.equal(dest.initialized, 1);
  assert.equal(dest.modified, 0);
});

test("lists and maps of objects are rebuilt from copied items", () =>
{
  const source = new CopierNode();
  source.items = [ Leaf(1), Leaf(2) ];
  source.byName = new Map([ [ "a", source.items[0] ] ]);

  const copy = blue.classes.CopyTo(source, null);
  assert.deepEqual(copy.items.map(item => item.value), [ 1, 2 ]);
  assert.notEqual(copy.items[0], source.items[0]);
  assert.equal(copy.byName.get("a"), copy.items[0], "one identity map spans lists and maps");
});

test("a destination of another class fails the copy", () =>
{
  const originalError = console.error;
  console.error = () => {};
  try
  {
    assert.equal(blue.classes.CopyTo(Leaf(1), new CopierNode()), null);
  }
  finally
  {
    console.error = originalError;
  }
});

test("a null source object member fails the copy, as Copy<IROOTPTR> does", () =>
{
  const source = new CopierNode();
  const dest = new CopierNode();
  dest.left = Leaf(5);

  assert.equal(blue.classes.CopyTo(source, dest), null);
  assert.equal(dest.left, null, "the old object is released before the failure");
});

test("the override can alias an object, and the post-copy sees every copy", () =>
{
  const shared = Leaf(9);
  const source = new CopierNode();
  source.left = shared;
  source.right = Leaf(2);
  const posted = [];

  const copy = blue.classes.CopyTo__Callbacks(
    source,
    null,
    object => object === shared ? { result: OverrideResult.SUCCESS, dest: object } : { result: OverrideResult.FALLBACK },
    null,
    (object, dest) => posted.push(dest),
    null
  );

  assert.equal(copy.left, shared, "SUCCESS returns the override's object");
  assert.notEqual(copy.right, source.right, "FALLBACK copies normally");
  assert.ok(posted.includes(copy.right));
  assert.ok(posted.includes(copy));
});

test("AssignTo on the source copies state outside the schema", () =>
{
  class CopierCustom
  {
    value = 0;
    hidden = null;

    AssignTo(other)
    {
      other.hidden = this.hidden;
      return true;
    }
  }
  meta.decorateField(CopierCustom, "value", type.int32);
  CjsSchema.exposure.define({ name: "CopierCustom", interfaces: [ ICopierCustomAssignment ], members: [
    [ be.ATTR, "value", be.PERSIST ]
  ] })(CopierCustom);


  const source = Object.assign(new CopierCustom(), { value: 1, hidden: "kept" });
  assert.equal(blue.classes.CopyTo(source, null).hidden, "kept");
});

test("Copier is exported and implements ICopier", () =>
{
  assert.ok(new Copier() instanceof ICopier);
});

test("a list typed by an unregistered interface still copies its items as objects", () =>
{
  // BlueListUtil.h:507-540: a BlueList of IRoot pointers copies every item
  // through the copier, whatever interface types it (TriCurveSet.bindings is
  // ITr2ValueBinding, which nothing registers).
  class CopierInterfaceHost
  {
    bindings = [];
  }
  meta.decorateField(CopierInterfaceHost, "bindings", type.list("ICopierUnregisteredBinding"));
  CjsSchema.exposure.define({ name: "CopierInterfaceHost", members: [
    [ be.ATTR, "bindings", be.PERSIST ]
  ] })(CopierInterfaceHost);

  const leaf = new CopierLeaf();
  leaf.value = 5;
  const host = new CopierInterfaceHost();
  host.bindings = [ leaf, leaf ];

  const copy = blue.classes.CopyTo(host, null);
  assert.equal(copy.bindings.length, 2);
  assert.equal(copy.bindings[0] instanceof CopierLeaf, true);
  assert.notEqual(copy.bindings[0], leaf);
  assert.equal(copy.bindings[0].value, 5);
  assert.equal(copy.bindings[1], copy.bindings[0], "a shared item stays shared");
});

test("canonical members copy backing keys and indexes without invoking live properties", () =>
{
  class CopierStoredSlots
  {
    _slots = [ 0, 0, 91 ];
    _label = "";
    changes = [];
    get label() { throw new Error("live getter must not run"); }
    set label(_value) { throw new Error("live setter must not run"); }
    OnModified(name) { this.changes.push(name); return true; }
  }
  meta.decorateField(CopierStoredSlots, "_slots", type.int32);
  meta.decorateField(CopierStoredSlots, "_slots", type.int32);
  meta.decorateField(CopierStoredSlots, "_label", type.wstring);
  meta.decorateField(CopierStoredSlots, "label", type.wstring);
  meta.define(CopierStoredSlots, { name: "CopierStoredSlots", interfaces: [ INotify ], members: [
    [ CjsSchema.exposure.ATTR_INDEX, "first", 16, 0, "_slots" ],
    [ CjsSchema.exposure.ATTR_INDEX, "second", 16, 1, "_slots" ],
    [ CjsSchema.exposure.ATTR, "label", 16, "_label" ],
    [ CjsSchema.exposure.PROP_PERSISTED, "label" ]
  ] });
  const source = new CopierStoredSlots();
  source._slots = [ 12, 34, 999 ];
  source._label = "wide label";
  const dest = new CopierStoredSlots();
  const storage = dest._slots;

  assert.equal(blue.classes.CopyTo(source, dest), dest);
  assert.equal(dest._slots, storage);
  assert.deepEqual(dest._slots, [ 12, 34, 91 ], "only declared storage indexes are copied");
  assert.equal(dest._label, "wide label");
  assert.deepEqual(dest.changes, [ "first", "second", "label" ], "Copier.cpp:190 does not require NOTIFY");
  blue.classes.CopyTo(source, dest);
  assert.deepEqual(dest.changes, [ "first", "second", "label" ], "equal stored values are not notified twice");
});

test("same-name inherited members copy derived first without merging declarations", () =>
{
  class CopierStoredBase
  {
    baseValue = 0;
    changes = [];
    OnModified(name) { this.changes.push([ name, this.derivedValue, this.baseValue ]); return true; }
  }
  meta.decorateField(CopierStoredBase, "baseValue", type.int32);
  meta.define(CopierStoredBase, { name: "CopierStoredBase", interfaces: [ INotify ], members: [
    [ CjsSchema.exposure.ATTR, "value", 16, "baseValue" ]
  ] });
  class CopierStoredDerived extends CopierStoredBase { derivedValue = 0; }
  meta.decorateField(CopierStoredDerived, "derivedValue", type.int32);
  meta.define(CopierStoredDerived, { name: "CopierStoredDerived", chainTo: CopierStoredBase, members: [
    [ CjsSchema.exposure.ATTR, "value", 16, "derivedValue" ]
  ] });
  const source = Object.assign(new CopierStoredDerived(), { derivedValue: 2, baseValue: 1 });
  const copy = blue.classes.CopyTo(source, null);
  assert.deepEqual(copy.changes, [ [ "value", 2, 0 ], [ "value", 2, 1 ] ], "Copier.cpp:151-169 walks each native member table");
});

test("declared storage rejects accessors on either side and at an indexed element", () =>
{
  class CopierStorageGuard { backing = [ 0 ]; }
  meta.decorateField(CopierStorageGuard, "backing", type.int32);
  meta.define(CopierStorageGuard, { name: "CopierStorageGuard", members: [
    [ CjsSchema.exposure.ATTR_INDEX, "value", 16, 0, "backing" ]
  ] });
  for (const side of [ "source", "dest" ])
  {
    for (const indexed of [ false, true ])
    {
      const source = new CopierStorageGuard();
      const dest = new CopierStorageGuard();
      const selected = side === "source" ? source : dest;
      let called = false;
      Object.defineProperty(indexed ? selected.backing : selected, indexed ? 0 : "backing", {
        get() { called = true; throw new Error("getter executed"); },
        set() { called = true; throw new Error("setter executed"); }
      });
      assert.throws(() => blue.classes.CopyTo(source, dest), /Copier storage .* is an accessor/);
      assert.equal(called, false);
    }
  }
  const source = new CopierStorageGuard();
  const dest = new CopierStorageGuard();
  dest.backing = [];
  assert.throws(() => blue.classes.CopyTo(source, dest), /exceeds its indexed storage length/);
  dest.backing = null;
  assert.throws(() => blue.classes.CopyTo(source, dest), /requires existing indexed storage/);
});

test("unmapped lifecycle and custom-assignment methods are ignored", () =>
{
  class CopierUnmapped
  {
    value = 0;
    Initialize() { throw new Error("unmapped Initialize"); }
    OnModified() { throw new Error("unmapped OnModified"); }
    AssignTo() { throw new Error("unmapped AssignTo"); }
  }
  meta.decorateField(CopierUnmapped, "value", type.int32);
  CjsSchema.exposure.define({ name: "CopierUnmapped", members: [
    [ be.ATTR, "value", be.PERSIST ]
  ] })(CopierUnmapped);
  assert.equal(blue.classes.CopyTo(Object.assign(new CopierUnmapped(), { value: 7 }), null).value, 7);
});

test("mapped but missing lifecycle and custom-assignment methods fail visibly", () =>
{
  for (const [ Interface, name ] of [ [ INotify, "Notify" ], [ IInitialize, "Initialize" ], [ ICopierCustomAssignment, "Assignment" ] ])
  {
    class CopierMissingMethod { value = 0; }
    meta.decorateField(CopierMissingMethod, "value", type.int32);
    CjsSchema.exposure.define({ name: `CopierMissing${name}`, interfaces: [ Interface ], members: [
    [ be.ATTR, "value", be.PERSIST ]
  ] })(CopierMissingMethod);
    const source = Object.assign(new CopierMissingMethod(), { value: 1 });
    assert.throws(() => blue.classes.CopyTo(source, null), TypeError, name);
  }
});

test("false notification aborts after its member and before custom assignment", () =>
{
  const calls = [];
  class CopierRejectNotification
  {
    first = 0;
    second = 0;
    OnModified(name) { calls.push(name); return false; }
    AssignTo() { calls.push("assignment"); return true; }
  }
  meta.decorateField(CopierRejectNotification, "first", type.int32);
  meta.decorateField(CopierRejectNotification, "second", type.int32);
  CjsSchema.exposure.define({ name: "CopierRejectNotification", interfaces: [ INotify, ICopierCustomAssignment ], members: [
    [ be.ATTR, "first", be.PERSIST ],
    [ be.ATTR, "second", be.PERSIST ]
  ] })(CopierRejectNotification);
  const source = Object.assign(new CopierRejectNotification(), { first: 1, second: 2 });
  const dest = new CopierRejectNotification();
  assert.equal(blue.classes.CopyTo__Callbacks(source, dest, null, null, () => calls.push("post"), null), null);
  assert.equal(dest.first, 1);
  assert.equal(dest.second, 0);
  assert.deepEqual(calls, [ "first" ], "Copier.cpp:190 aborts immediately on false");
});

test("custom assignment precedes mapped initialization, which suppresses notifications", () =>
{
  const calls = [];
  class CopierOrderedLifecycle
  {
    value = 0;
    hidden = "";
    allowAssignment = true;
    allowInitialize = true;
    OnModified() { throw new Error("IInitialize suppresses INotify"); }
    AssignTo(dest)
    {
      calls.push([ "assignment", dest.value ]);
      dest.hidden = this.hidden;
      return this.allowAssignment;
    }
    Initialize()
    {
      calls.push([ "initialize", this.value, this.hidden ]);
      return this.allowInitialize;
    }
  }
  meta.decorateField(CopierOrderedLifecycle, "value", type.int32);
  CjsSchema.exposure.define({ name: "CopierOrderedLifecycle", interfaces: [ IInitialize, INotify, ICopierCustomAssignment ], members: [
    [ be.ATTR, "value", be.PERSIST ]
  ] })(CopierOrderedLifecycle);
  const source = Object.assign(new CopierOrderedLifecycle(), { value: 4, hidden: "custom" });
  const dest = new CopierOrderedLifecycle();
  assert.equal(blue.classes.CopyTo__Callbacks(source, dest, null, null, () => calls.push([ "post" ]), null), dest);
  assert.deepEqual(calls, [ [ "assignment", 4 ], [ "initialize", 4, "custom" ], [ "post" ] ]);

  calls.length = 0;
  source.allowAssignment = false;
  assert.equal(blue.classes.CopyTo(source, new CopierOrderedLifecycle()), null);
  assert.deepEqual(calls, [ [ "assignment", 4 ] ]);

  calls.length = 0;
  source.allowAssignment = true;
  const rejecting = Object.assign(new CopierOrderedLifecycle(), { allowInitialize: false });
  assert.equal(blue.classes.CopyTo__Callbacks(source, rejecting, null, null, () => calls.push([ "post" ]), null), null);
  assert.deepEqual(calls, [ [ "assignment", 4 ], [ "initialize", 4, "custom" ] ]);
  assert.equal(rejecting.value, 4, "initialization failure retains completed member writes");
});

test("registered initialization survives an explicit inherited exposure chain", () =>
{
  class CopierMappedBase
  {
    initialized = 0;
    Initialize() { this.initialized++; return true; }
  }
  meta.define(CopierMappedBase, { name: "CopierMappedBase", interfaces: [ IInitialize ] });
  class CopierMappedDerived extends CopierMappedBase {}
  meta.define(CopierMappedDerived, { name: "CopierMappedDerived", chainTo: CopierMappedBase });
  assert.equal(blue.classes.CopyTo(new CopierMappedDerived(), null).initialized, 1);
});

test("cycles reuse allocated copies but existing destinations are not added to the identity map", () =>
{
  class CopierCycle { next = null; }
  meta.decorateField(CopierCycle, "next", type.rootRef("CopierCycle"));
  CjsSchema.exposure.define({ name: "CopierCycle", members: [
    [ be.ATTR, "next", be.PERSIST ]
  ] })(CopierCycle);
  const source = new CopierCycle();
  source.next = source;
  const posted = [];
  const copy = blue.classes.CopyTo__Callbacks(source, null, null, null, (_source, dest) => posted.push(dest), null);
  assert.equal(copy.next, copy);
  assert.deepEqual(posted, [ copy ], "an identity-map hit does not repeat post-copy");

  const existing = new CopierCycle();
  blue.classes.CopyTo(source, existing);
  assert.notEqual(existing.next, existing, "Copier.cpp:64-94 maps only newly allocated destinations");
  assert.equal(existing.next.next, existing.next);
});

test("embedded members keep destination objects while pointer members allocate", () =>
{
  class CopierEmbeddedAndPointer
  {
    embedded = new CopierLeaf();
    pointer = null;
  }
  meta.decorateField(CopierEmbeddedAndPointer, "embedded", type.object.embed("CopierLeaf"));
  meta.decorateField(CopierEmbeddedAndPointer, "pointer", type.rootRef("CopierLeaf"));
  CjsSchema.exposure.define({ name: "CopierEmbeddedAndPointer", members: [
    [ be.ATTR, "embedded", be.PERSIST ],
    [ be.ATTR, "pointer", be.PERSIST ]
  ] })(CopierEmbeddedAndPointer);
  const source = new CopierEmbeddedAndPointer();
  source.embedded.value = 42;
  source.pointer = source.embedded;
  const dest = new CopierEmbeddedAndPointer();
  const embedded = dest.embedded;
  assert.equal(blue.classes.CopyTo(source, dest), dest);
  assert.equal(dest.embedded, embedded);
  assert.equal(dest.embedded.value, 42);
  assert.notEqual(dest.pointer, source.pointer);
  assert.notEqual(dest.pointer, embedded, "an embedded existing target was never put in the identity map");
  assert.equal(dest.pointer.value, 42);
});

test("list child failure aborts with its copied prefix while map child failure is skipped", () =>
{
  const rejected = Leaf(2);
  const override = source => source === rejected
    ? { result: OverrideResult.FAILURE }
    : { result: OverrideResult.FALLBACK };
  const listSource = new CopierNode();
  listSource.items = [ Leaf(1), rejected, Leaf(3) ];
  const listDest = new CopierNode();
  assert.equal(blue.classes.CopyTo__Callbacks(listSource, listDest, override, null), null);
  assert.deepEqual(listDest.items.map(item => item.value), [ 1 ]);
  assert.deepEqual(listDest.modified, [], "failed list assignment does not notify the enclosing member");

  const mapSource = new CopierNode();
  mapSource.byName = new Map([ [ "first", Leaf(1) ], [ "rejected", rejected ], [ "last", Leaf(3) ] ]);
  const mapDest = new CopierNode();
  assert.equal(blue.classes.CopyTo__Callbacks(mapSource, mapDest, override, null), mapDest);
  assert.deepEqual(Array.from(mapDest.byName, ([ key, value ]) => [ key, value.value ]), [ [ "first", 1 ], [ "last", 3 ] ]);
  assert.deepEqual(mapDest.modified, [ "byName" ]);
});

test("weak-reference members retain their referents rather than cloning them", () =>
{
  class CopierWeakReference { owner = null; }
  meta.decorateField(CopierWeakReference, "owner", type.object.weak("CopierLeaf"));
  CjsSchema.exposure.define({ name: "CopierWeakReference", members: [
    [ be.ATTR, "owner", be.PERSIST ]
  ] })(CopierWeakReference);
  const source = new CopierWeakReference();
  source.owner = Leaf(11);
  const copy = blue.classes.CopyTo(source, null);
  assert.equal(copy.owner, source.owner, "BlueVariable.cpp:869-875 assigns the existing referent");
});

test("the Copier and DictReader create through the class registry, so an abstract class is not constructed", async () =>
{
  const { DictReader } = await import("../../src/blue/formats/graph/DictReader.js");
  class CopierAbstract { value = 0; }
  meta.decorateField(CopierAbstract, "value", type.int32);
  CjsSchema.exposure.abstract(CopierAbstract);
  meta.define(CopierAbstract, { name: "CopierAbstractClass", members: [
    [ CjsSchema.exposure.ATTR, "value", 19 ]
  ] });
  // Carbon's Copier (Copier.cpp:85) and DictReader (DictReader.cpp:80-81) ask BeClasses, whose abstract factory refuses.
  assert.equal(blue.classes.CopyTo(Object.assign(new CopierAbstract(), { value: 2 }), null), null);
  assert.throws(() => new DictReader().CreateObject({ _type: "CopierAbstractClass", value: 2 }), /Failed to create an instance of CopierAbstractClass/);
});

for (const [ name, stamp, notify, expected ] of [
  [ "INotify", "className", false, [] ],
  [ "IInitialize", "className", true, [ "value" ] ],
  [ "ICopierCustomAssignment", "className", false, [] ],
  [ "IInitialize", CJS_CLASS_NAME, true, [ "value" ] ]
])
{
  test(`an unregistered ${name} ${String(stamp)} mapping cannot authorize copy callbacks`, () =>
  {
    class UnregisteredContract {}
    Object.defineProperty(UnregisteredContract, stamp, { value: name });
    class CopierUnregisteredMapping
    {
      value = 0;
      calls = [];
      OnModified(member) { this.calls.push(member); return true; }
      Initialize() { this.calls.push("initialize"); return true; }
      AssignTo(other) { other.calls.push("assign"); return true; }
    }
    meta.decorateField(CopierUnregisteredMapping, "value", type.int32);
    CjsSchema.exposure.define({ name: `CopierUnregistered${name}${typeof stamp === "symbol" ? "Symbol" : "Name"}`, interfaces: notify ? [ UnregisteredContract, INotify ] : [ UnregisteredContract ], members: [
    [ be.ATTR, "value", be.PERSIST ]
  ] })(CopierUnregisteredMapping);

    const source = Object.assign(new CopierUnregisteredMapping(), { value: 7 });
    const dest = new CopierUnregisteredMapping();
    assert.equal(blue.classes.CopyTo(source, dest), dest);
    assert.equal(dest.value, 7);
    assert.deepEqual(dest.calls, expected);
  });
}

test("an unnamed listed interface still rejects the copy", () =>
{
  class UnnamedContract {}
  class CopierUnnamedMapping {}
  CjsSchema.exposure.define({ name: "CopierUnnamedMapping", interfaces: [ UnnamedContract ] })(CopierUnnamedMapping);
  assert.throws(() => new Copier().CopyTo(new CopierUnnamedMapping(), new CopierUnnamedMapping()), {
    name: "TypeError",
    message: "Copier interface mappings require a declared class identity."
  });
});
