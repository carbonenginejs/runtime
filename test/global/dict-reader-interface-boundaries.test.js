import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";

const urls = [
  "../../src/blue/formats/graph/DictReader.js",
  "../../src/blue/schema/index.js",
  "../../src/blue/exposure/IList.js",
  "../../src/blue/exposure/IListNotify.js",
  "../../src/blue/exposure/IInitialize.js",
  "../../src/blue/exposure/BlueList.js",
  "../../src/blue/exposure/BlueClasses.js",
  "../../src/global/consts/blue.js"
].map(path => new URL(path, import.meta.url).href);

const setup = `
  import assert from "node:assert/strict";
  const { DictReader, CreateAnchorTable } = await import(process.argv[1]);
  const { CjsSchema, type, meta } = await import(process.argv[2]);
  const { IList } = await import(process.argv[3]);
  const { IListNotify } = await import(process.argv[4]);
  const { IInitialize } = await import(process.argv[5]);
  const { BlueList } = await import(process.argv[6]);
  const { BlueClasses } = await import(process.argv[7]);
  const { BLUELISTEVENT } = await import(process.argv[8]);
  const { BELIST_UNLOADSTART, BELIST_INSERTED, BELIST_LOADFINISHED } = BLUELISTEVENT;
  const be = CjsSchema.exposure, classes = new BlueClasses();
  const silent = BlueClasses.BLUEQIOPT.BEQI_SILENT;
  const lifecycle = [];
  let onItemInitialize = null;
  function field(Constructor, name, storage)
  {
    meta.decorateField(Constructor, name, storage);
  }
  function row(name)
  {
    return [ be.ATTR, name, be.READWRITE | be.PERSIST ];
  }
  class Item
  {
    value = 0;
    parent = null;
    Initialize() { lifecycle.push("item:" + this.value); if (onItemInitialize) onItemInitialize(this); return true; }
  }
  field(Item, "value", type.int32);
  field(Item, "parent", type.object.ref("IRoot"));
  be.define({ name: "BoundaryItem", members: [ row("value"), row("parent") ], interfaces: [ IInitialize ] })(Item);
  function list()
  {
    const value = new BlueList(Item, { className: "BoundaryItem" });
    value.push(new Item());
    return value;
  }
  function ownerClass(name, makeList, interfaces = [IListNotify])
  {
    class Owner extends IListNotify
    {
      items = makeList();
      events = [];
      constructor() { super(); if (this.items instanceof BlueList) this.items.SetNotify(this); }
      OnListModified(event) { this.events.push(event); }
    }
    field(Owner, "items", type.list("BoundaryItem"));
    be.define({ name, members: [ row("items") ], interfaces })(Owner);
    return Owner;
  }
`;

/** Each scenario gets its own registry; removals are also restored before that process exits. */
function probe(body)
{
  const result = spawnSync(process.execPath, [ "--input-type=module", "--eval", setup + body, ...urls ], {
    encoding: "utf8", timeout: 15000
  });
  assert.equal(result.status, 0, result.error?.message ?? (result.stderr || result.stdout));
}

test("mapped-list live-owner rejection retains the list's native load observer", () => probe(`
  const Owner = ownerClass("BoundaryLiveOwner", list);
  class Chained extends Owner {}
  be.define({ name: "BoundaryLiveChained", chainTo: Owner })(Chained);
  const Omitted = ownerClass("BoundaryLiveOmitted", list, []);
  function check(Constructor, declarations, admitted)
  {
    const owner = new Constructor(), held = owner.items;
    new DictReader({ declarations, liveLists: true }).ReadInto(owner, { items: [{value: 4}] });
    assert.equal(owner.items, held);
    assert.equal(held[0].value, 4);
    const info = {}; held.GetInfo(info);
    assert.equal(info.notify, owner);
    assert.deepEqual(owner.events, [BELIST_UNLOADSTART, admitted ? BELIST_INSERTED : BELIST_LOADFINISHED]);
  }
  for (const declarations of [false, true])
  {
    check(Owner, declarations, true);
    check(Chained, declarations, true);
    check(Omitted, declarations, false);
  }
  const saved = classes.GetClassRegistration("IListNotify");
  try
  {
    classes.UnregisterClasses([{name: "IListNotify"}]);
    assert.equal(classes.QueryThisInterface(new Owner(), IListNotify, Owner, silent), null);
    for (const declarations of [false, true])
    {
      check(Owner, declarations, false);
      check(Chained, declarations, false);
    }
  }
  finally { classes.RegisterClasses([saved]); }
  for (const declarations of [false, true]) check(Owner, declarations, true);
`));

test("nullable ordinary-array owner rejection preserves detached storage", () => probe(`
  const Owner = ownerClass("BoundaryNullableOwner", () => [new Item()]);
  const Omitted = ownerClass("BoundaryNullableOmitted", () => [new Item()], []);
  function check(Constructor, declarations, input, admitted)
  {
    const owner = new Constructor(), held = owner.items, old = held[0];
    new DictReader({ declarations }).ReadInto(owner, { items: input });
    assert.equal(owner.items, null);
    assert.deepEqual(owner.events, admitted ? [BELIST_UNLOADSTART] : []);
    assert.deepEqual(held, admitted ? [] : [old]);
  }
  for (const declarations of [false, true]) for (const input of [null, undefined])
  {
    check(Owner, declarations, input, true);
    check(Omitted, declarations, input, false);
  }
  const saved = classes.GetClassRegistration("IListNotify");
  try
  {
    classes.UnregisterClasses([{name: "IListNotify"}]);
    assert.equal(classes.QueryThisInterface(new Owner(), IListNotify, Owner, silent), null);
    for (const declarations of [false, true]) for (const input of [null, undefined])
      check(Owner, declarations, input, false);
  }
  finally { classes.RegisterClasses([saved]); }
  for (const declarations of [false, true]) for (const input of [null, undefined])
    check(Owner, declarations, input, true);
`));

test("deferred list completion rechecks destination admission at completion time", () => probe(`
  const Owner = ownerClass("BoundaryDeferredOwner", list);
  // A BlueList rejected as IList still has an observable push: preserve the existing
  // observer notification plus the ordinary-array branch's explicit owner callback.
  class OmittedList extends BlueList { static className = "BoundaryOmittedList"; }
  // Its own table, read by its define, is what the reader asks: not BlueList's.
  CjsSchema.meta.define({ name: "BoundaryOmittedList" , interfaces: [ OmittedList ]})(OmittedList);
  const OmittedOwner = ownerClass("BoundaryDeferredOmittedOwner", () => {
    const value = new OmittedList(Item, {className: "BoundaryItem"});
    value.push(new Item());
    return value;
  });
  const fallbackEvents = [BELIST_UNLOADSTART, BELIST_INSERTED, BELIST_INSERTED];
  for (const declarations of [false, true])
  {
    const owner = new OmittedOwner();
    new DictReader({declarations, liveLists: true}).ReadInto(owner, {items: [{value: 9}]});
    assert.deepEqual(owner.events, fallbackEvents);
  }
  function check(declarations, removeRegistration)
  {
    const owner = new Owner(), held = owner.items, calls = [];
    const remove = held.Remove, append = held.Append;
    held.Remove = function(...args) { calls.push("Remove"); return remove.apply(this, args); };
    held.Append = function(...args) { calls.push("Append"); return append.apply(this, args); };
    const saved = classes.GetClassRegistration("IList");
    let removed = false;
    function beforeCompletion()
    {
      assert.deepEqual(calls, []);
      if (removeRegistration)
      {
        classes.UnregisterClasses([{name: "IList"}]);
        removed = true;
        assert.equal(classes.QueryThisInterface(held, IList, held.constructor, silent), null);
      }
    }
    try
    {
      if (declarations)
      {
        onItemInitialize = beforeCompletion;
        new DictReader({ declarations: true, liveLists: true }).ReadInto(owner, { items: [{value: 9}] });
      }
      else
      {
        const context = CreateAnchorTable(), item = new Item(); item.value = 9;
        new DictReader({ importContext: context, liveLists: true }).ReadInto(owner, { items: [{_ref: "later"}] });
        beforeCompletion();
        context.register("later", item);
        context.finalize();
        context.initializeCreated();
        assert.equal(held[0], item);
      }
      assert.equal(owner.items, held);
      assert.equal(held[0].value, 9);
      assert.deepEqual(owner.events, removeRegistration ? fallbackEvents : [BELIST_UNLOADSTART, BELIST_INSERTED]);
      assert.deepEqual(calls, removeRegistration ? [] : ["Remove", "Append"]);
    }
    finally
    {
      onItemInitialize = null;
      if (removed) classes.RegisterClasses([saved]);
    }
  }
  for (const declarations of [false, true])
  {
    check(declarations, false);
    check(declarations, true);
    check(declarations, false);
  }
`));

for (const declarations of [true, false])
{
  test(`${declarations ? "declared forward" : "legacy reverse"} dependency traversal requires canonical IList admission`, () => probe(`
    const declarations = ${declarations};
    let indices = [], sizes = 0;
    class Storage extends IList
    {
      items = [new Item(), new Item()];
      GetSize() { sizes++; return this.items.length; }
      GetAt(index) { indices.push(index); return this.items[index]; }
      fallback = new Item();
      Initialize() { lifecycle.push("storage"); return true; }
    }
    function defineStorage(Constructor, name, links)
    {
      field(Constructor, "fallback", type.object.ref("BoundaryItem"));
      be.define({ name, members: [ row("fallback") ], ...links })(Constructor);
    }
    defineStorage(Storage, "BoundaryWalkStorage", { interfaces: [IList, IInitialize] });
    class Chained extends Storage {}
    defineStorage(Chained, "BoundaryWalkChained", { chainTo: Storage });
    class Omitted extends Storage {}
    defineStorage(Omitted, "BoundaryWalkOmitted", { interfaces: [IInitialize] });
    let StorageType = Storage;
    class Owner
    {
      storage = new StorageType();
      child = null;
      Initialize() { lifecycle.push("owner"); return true; }
    }
    field(Owner, "storage", type.object.ref("BoundaryWalkStorage"));
    field(Owner, "child", type.object.ref("BoundaryItem"));
    be.define({ name: "BoundaryWalkOwner", members: [ row("storage"), row("child") ], interfaces: [ IInitialize ] })(Owner);
    function check(Constructor, admitted)
    {
      StorageType = Constructor;
      indices = []; sizes = 0; lifecycle.length = 0;
      const root = new DictReader({ declarations }).CreateObject({
        child: {value: 3}
      }, Owner);
      assert.equal(root.child.parent, null);
      assert.deepEqual(lifecycle, ["item:3", "owner"], "owned child completes once before parent; default storage and its elements stay borrowed");
      assert.deepEqual(indices, admitted ? (declarations ? [0, 1] : [1, 0]) : []);
      assert.equal(sizes > 0, admitted);
    }
    check(Storage, true);
    check(Chained, true);
    check(Omitted, false);
    const saved = classes.GetClassRegistration("IList");
    try
    {
      classes.UnregisterClasses([{name: "IList"}]);
      assert.equal(classes.QueryThisInterface(new Storage(), IList, Storage, silent), null);
      check(Storage, false);
      check(Chained, false);
      StorageType = Storage; lifecycle.length = 0;
      const fallback = new DictReader({ declarations }).CreateObject({ storage: {fallback: {value: 5}} }, Owner);
      assert.equal(fallback.storage.fallback.value, 5);
      assert.deepEqual(lifecycle, ["item:5", "storage", "owner"], "rejected containers retain ordinary declared-field completion");
    }
    finally { classes.RegisterClasses([saved]); }
    check(Storage, true);
    check(Chained, true);
    lifecycle.length = 0;
    const cyclic = new DictReader({ declarations }).CreateObject({
      _id: "cycle", child: {value: 6, parent: {_ref: "cycle"}}
    }, Owner);
    assert.equal(cyclic.child.parent, cyclic);
    assert.deepEqual(lifecycle, declarations ? ["item:6", "owner"] : ["owner", "item:6"], "cycles keep each completion once in the existing mode-specific order");
  `));
}
