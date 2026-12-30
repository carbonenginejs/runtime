import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../npm/dist/blue/blue.js";
import { EveSpaceScene } from "../../npm/dist/trinity/index.js";
import { EveTransform } from "../../npm/dist/trinity/eve/spaceObject/EveTransform.js";
import { BeClasses, createInstance, getClassRegistrations } from "../../npm/dist/blue/exposure/registry.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { EDITFLAGS, VARTYPE } from "../../npm/dist/blue/exposure/consts/index.js";
import { YamlWriter } from "../../npm/dist/blue/formats/yaml/YamlWriter.js";
import { BlackWriter } from "../../npm/dist/blue/formats/black/BlackWriter.js";
import { MemStream } from "../../npm/dist/blue/io/MemStream.js";
import { GraphWriter as LibraryGraphWriter } from "../../npm/dist/blue/formats/graph/GraphWriter.js";
import { ImportAllDistModules } from "../support/allDistClasses.js";
import { clientResources } from "../support/clientResources.js";
import { readBlack } from "../support/blackReader.js";
import { ICjsGraphRoot } from "../../npm/dist/blue/exposure/graph/ICjsGraphRoot.js";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { meta, type } from "../../npm/dist/blue/exposure/index.js";
import { exposure as be } from "../../npm/dist/blue/exposure/be.js";
import { GraphReader as LibraryGraphReader } from "../../npm/dist/blue/formats/graph/GraphReader.js";
import { INotify } from "../../npm/dist/blue/exposure/interfaces/INotify.js";
import { IInitialize } from "../../npm/dist/blue/exposure/interfaces/IInitialize.js";
import { ICopierCustomAssignment } from "../../npm/dist/blue/exposure/interfaces/ICopierCustomAssignment.js";
import { Copier } from "../../npm/dist/blue/exposure/Copier.js";
import { GraphUpdater } from "../../npm/dist/blue/exposure/GraphUpdater.js";
import { YamlReader as LibraryYamlReader } from "../../npm/dist/blue/formats/yaml/YamlReader.js";

// Public values and copy assertions are independent of file-format representation.
// The shipped-file update case also exercises the selected Graph text reader.

await ImportAllDistModules();

const { BLUE, BLUE_IMPOSTER } = ClassInfo.RowMask;

/** A graph root (ICjsGraphRoot) with a value, a pointer and a list, so its values carry guids. */
class GuidNode extends ICjsGraphRoot
{
  value = 0;
  child = null;
  items = [];
}
meta.decorateField(GuidNode, "value", type.int32);
meta.decorateField(GuidNode, "child", type.rootRef(GuidNode));
meta.decorateField(GuidNode, "items", type.list("GraphUpdaterGuidNode"));
meta.define(GuidNode, { name: "GraphUpdaterGuidNode", members: [
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "child", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "items", be.READWRITE | be.PERSIST ]
  ] });

/**
 * A new instance of a registered class with persisted rows, or null for a registration without rows or one that
 * makes no instance without its service (its factory throws).
 * @param {{name: string, type: Function}} registration The registration.
 * @returns {?object} The instance.
 */
function newInstance({ name, type })
{
  if (!ClassInfo.hasData(type) || ClassInfo.exposeToBlue(type).GetEntries(ClassInfo.allEditFlags, BLUE | BLUE_IMPOSTER).length === 0) return null;
  try
  {
    const object = createInstance(name);
    return object !== null && typeof object === "object" ? object : null;
  }
  catch
  {
    return null;
  }
}

/**
 * Two EveTransforms in a scene's objects, the second also the first's child: one object met twice.
 * @returns {{scene: EveSpaceScene, a: EveTransform, b: EveTransform}} The scene and its transforms.
 */
function sharedScene()
{
  const scene = new EveSpaceScene(), a = new EveTransform(), b = new EveTransform();
  a.name = "a";
  b.name = "b";
  scene.objects.Append(a);
  scene.objects.Append(b);
  a.children.Append(b);
  return { scene, a, b };
}

test("values are full: every persisted member with its default, and _type", () =>
{
  const values = blue.classes.graph.GetValues(new EveTransform());
  assert.equal(values._type, "EveTransform");
  assert.deepEqual(values.scaling, [ 1, 1, 1 ], "a member at its default is written");
  assert.equal(values.display, true);
  assert.deepEqual(values.children, []);
});

test("skipDefaults leaves out each member equal to the class's default", () =>
{
  const transform = new EveTransform();
  transform.name = "a";
  transform.scaling[1] = 2;
  assert.deepEqual(blue.classes.graph.GetValues(transform, { skipDefaults: true }), { _type: "EveTransform", name: "a", scaling: [ 1, 2, 1 ] });
});

test("an object met twice is written once, given _id, then as { _ref }", () =>
{
  const { scene } = sharedScene();
  const values = blue.classes.graph.GetValues(scene);
  const [ a, b ] = values.objects;
  assert.equal(a.name, "a");
  assert.equal(a.children[0].name, "b");
  assert.equal(a.children[0]._id, 0, "anchored when first aliased");
  assert.deepEqual(b, { _ref: 0, _guid: a.children[0]._guid }, "an alias carries its object's guid");
  assert.equal("_id" in a, false, "an object met once has no _id");
});

test("graph roots held where they can be replaced carry their guids, kept between asks; the root and an embedded member do not; skipGUIDs leaves them out", () =>
{
  const root = new GuidNode(), child = new GuidNode(), a = new GuidNode(), b = new GuidNode();
  root.child = child;
  root.items.push(a, b);
  const values = blue.classes.graph.GetValues(root);
  assert.equal(values.items[0]._guid, a.GetGuid());
  assert.equal(values.items[1]._guid, b.GetGuid());
  assert.ok(values.items[0]._guid > 0 && values.items[0]._guid !== values.items[1]._guid);
  assert.equal(values.child._guid, child.GetGuid(), "a pointer's object can be replaced");
  assert.equal("_guid" in values, false, "the root is updated, never replaced");
  assert.equal("_guid" in blue.classes.graph.GetValues(new FloatHolder()).embedded, false,
    "nor is an embedded member, which is changed in place");
  assert.deepEqual(blue.classes.graph.GetValues(root), values, "the same guids on a second ask");

  const plain = { _type: "GraphUpdaterGuidNode", value: 0, child: null, items: [] };
  assert.deepEqual(blue.classes.graph.GetValues(root, { skipGUIDs: true }), { ...plain, child: plain, items: [ plain, plain ] });

  const scene = new EveSpaceScene(), transform = new EveTransform();
  scene.objects.Append(transform);
  assert.equal(blue.classes.graph.GetValues(scene).objects[0]._guid, transform.GetGuid(), "an IRoot is a graph root");
});

test("an object first written on a pointer or an embedded member, then aliased in a list, is matched by guid: its own values add nothing", () =>
{
  // On a pointer member: its first values and the alias both carry its guid.
  const root = new GuidNode(), shared = new GuidNode();
  root.child = shared;
  root.items.push(shared);
  const values = blue.classes.graph.GetValues(root);
  assert.deepEqual(values.items[0], { _ref: values.child._id, _guid: shared.GetGuid() });
  assert.equal(blue.classes.graph.SetValues(root, values), false);
  assert.deepEqual(root.items, [ shared ]);

  // On an embedded member: its values carry none, so the alias's own guid matches the list item.
  const holder = new FloatHolder();
  // The floats Carbon stores, so only the list could change.
  holder.value = holder.embedded.value = Math.fround(0.01);
  holder.items.push(holder.embedded);
  const held = blue.classes.graph.GetValues(holder);
  assert.equal("_guid" in held.embedded, false);
  assert.deepEqual(held.items[0], { _ref: held.embedded._id, _guid: holder.embedded.GetGuid() });
  assert.equal(blue.classes.graph.SetValues(holder, held), false);
  assert.deepEqual(holder.items, [ holder.embedded ]);
});

test("a scene's objects reordered are matched by guid", () =>
{
  const scene = new EveSpaceScene(), a = new EveTransform(), b = new EveTransform();
  a.name = "a";
  b.name = "b";
  scene.objects.Append(a);
  scene.objects.Append(b);
  const values = blue.classes.graph.GetValues(scene);
  values.objects.reverse();
  assert.equal(blue.classes.graph.SetValues(scene, values), true);
  assert.deepEqual([ scene.objects[0], scene.objects[1] ], [ b, a ], "the same objects, reordered");
  assert.equal(blue.classes.graph.SetValues(scene, values), false);
});

test("the mask names the rows: Carbon's alone leave out our mapped rows", () =>
{
  let checked = 0;
  for (const registration of getClassRegistrations())
  {
    const object = newInstance(registration), name = registration.name;
    if (object === null) continue;
    const ours = ClassInfo.exposeToBlue(object.constructor).GetEntries(ClassInfo.allEditFlags, BLUE_IMPOSTER).filter(row => ClassInfo.exposeToBlue(object.constructor).GetEntry(row.name, EDITFLAGS.PERSIST, BLUE | BLUE_IMPOSTER) === row);
    if (ours.length === 0) continue;
    const all = blue.classes.graph.GetValues(object), carbon = blue.classes.graph.GetValues(object, { mask: BLUE });
    for (const row of ours)
    {
      assert.equal(row.name in all, true, `${name}.${row.name} is written by default`);
      assert.equal(row.name in carbon, false, `${name}.${row.name} is not one of Carbon's rows`);
    }
    if (++checked === 10) break;
  }
  assert.equal(checked, 10);
});



/** Values without `_guid`, which a new object cannot share with the one written. */
function withoutGuids(values)
{
  return JSON.parse(JSON.stringify(values, (key, value) => key === "_guid" ? undefined : typeof value === "bigint" ? `${value}n` : ArrayBuffer.isView(value) ? Array.from(value) : value));
}

/**
 * Asserts two values outputs are the same by their JSON text, and on a difference names where it starts. A failing
 * `deepEqual` builds a diff of both values instead, and on a whole file's values that diff took the process past 9 GB.
 * @param {*} actual The values made.
 * @param {*} expected The values they should equal.
 * @param {string} label What is compared.
 */
function assertSameValues(actual, expected, label)
{
  const a = JSON.stringify(actual), b = JSON.stringify(expected);
  if (a === b) return;
  let at = 0;
  while (at < a.length && a[at] === b[at]) at++;
  assert.fail(`${label}: values differ at character ${at} of ${a.length} and ${b.length}: ` +
    `${JSON.stringify(a.slice(at, at + 80))} against ${JSON.stringify(b.slice(at, at + 80))}`);
}

/** A class mapping INotify that counts what it is told; `a` has NOTIFY, `b` does not. */
class NotifyNode extends ICjsGraphRoot
{
  a = 0;
  b = 0;
  modified = [];
  _OnNotifyMember(name) { this.modified.push(name); return true; }
}
meta.decorateField(NotifyNode, "a", type.int32);
meta.decorateField(NotifyNode, "b", type.int32);
meta.define(NotifyNode, { name: "GraphUpdaterNotifyNode", interfaces: [ INotify ], members: [
    [ be.ATTR, "a", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "b", be.READWRITE | be.PERSIST ]
  ] });

/** A class mapping INotify and IInitialize, counting its Initialize calls. */
class InitializeNode extends NotifyNode
{
  initialized = 0;
  Initialize() { this.initialized++; return true; }
}
meta.define(InitializeNode, { name: "GraphUpdaterInitializeNode", chainTo: NotifyNode, interfaces: [ INotify, IInitialize ] });

/** A class holding an InitializeNode, for one Update makes. */
class InitializeHolder
{
  child = null;
}
meta.decorateField(InitializeHolder, "child", type.rootRef(InitializeNode));
meta.define(InitializeHolder, { name: "GraphUpdaterInitializeHolder", members: [
    [ be.ATTR, "child", be.READWRITE | be.PERSIST ]
  ] });

/**
 * Members whose new instance holds a value its own type refuses, so values out cannot come back in: class defects,
 * not GraphUpdater's.
 */
const REFUSED = new Map([
  [ "CjsCharacterSceneCharacter", "animation_lipsync_audio_delay: a row of type INVALID, written as \"Error\"" ],
  [ "Tr2ShaderMaterial", "parameters: a BlueDict, which values do not carry" ]
]);

/**
 * Classes whose OnModified changes another persisted member, so a new object told of its values differs from the
 * source, which was not told: Carbon's attribute set does the same (BluePyWrap.cpp:937-952).
 */
const TOLD = new Map([ "AttributeMap", "Cycling", "Random", "Threshold" ].map(kind =>
  [ `EveProceduralMethod${kind}Parameter`, "OnModified('child') sets the child's auto-load blocker (loadChildAutomatically false)" ]));

test("Update takes values out back into a new object of every registered class", () =>
{
  const differ = [];
  let count = 0;
  for (const registration of getClassRegistrations())
  {
    const object = newInstance(registration), name = registration.name;
    if (object === null || REFUSED.has(name) || TOLD.has(name)) continue;
    // Update is told to initialize nothing (skipInitialize), so the source and the new object are each initialized by
    // the test, the new one after its values are in, as a loader would. A class whose Initialize cannot run without its services is left out.
    const initializes = BeClasses.QueryThisInterface(object, IInitialize, object.constructor, 1) !== null;
    if (initializes)
    {
      try
      {
        object.Initialize();
      }
      catch
      {
        continue;
      }
    }
    count++;
    try
    {
      // Values going into a fresh object carry no guids (skipGUIDs): a fresh object holds none of the source's objects.
      const values = blue.classes.graph.GetValues(object, { skipGUIDs: true }), fresh = createInstance(name);
      blue.classes.graph.SetValues(fresh, values, { skipInitialize: true });
      if (initializes) fresh.Initialize();
      assert.deepEqual(withoutGuids(blue.classes.graph.GetValues(fresh)), withoutGuids(values));
    }
    catch (error)
    {
      differ.push(`${name}: ${String(error.message).slice(0, 200)}`);
    }
  }
  assert.ok(count > 700, `${count} classes`);
  assert.deepEqual(differ, []);
});

test("shipped files: values out, then Update a new object or FromValues, then values out again give the same values; Update leaves a library GraphReader-read object as it was", { timeout: 600000 }, async t =>
{
  const resources = await clientResources();
  if (resources.skip) return t.skip(resources.skip);

  const differ = [];
  let read = 0, unchanged = 0;
  for (const path of resources.Sample(".black", 150))
  {
    let root;
    try
    {
      root = readBlack(await resources.Read(path), { initialize: false });
    }
    catch
    {
      continue;
    }
    read++;
    // Values going into a fresh object carry no guids (skipGUIDs): a fresh object holds none of the source's items.
    const values = blue.classes.graph.GetValues(root, { skipGUIDs: true });
    try
    {
      const fresh = createInstance(values._type);
      blue.classes.graph.SetValues(fresh, values, { skipInitialize: true });
      assertSameValues(withoutGuids(blue.classes.graph.GetValues(fresh)), withoutGuids(values), "round trip");
      assertSameValues(withoutGuids(blue.classes.graph.GetValues(blue.classes.graph.ClassFrom(root.constructor, values, { skipInitialize: true }))), withoutGuids(values), "fromValues");

      const writer = new LibraryGraphWriter();
      writer.skipDefaults = false;
      const read = new LibraryGraphReader().CreateObjectFromString(writer.WriteObjectToString(root));
      // Its own values, guids included, name every item it holds, so Update matches each item by guid and changes
      // nothing. Values without guids would append their items to the lists instead.
      const before = blue.classes.graph.GetValues(read);
      if (blue.classes.graph.SetValues(read, before) === false) unchanged++;
      assertSameValues(withoutGuids(blue.classes.graph.GetValues(read)), withoutGuids(before), "library GraphReader's object");
    }
    catch (error)
    {
      differ.push(`${path}: ${String(error.message).slice(0, 300)}`);
    }
  }
  assert.ok(read > 100, `${read} files read`);
  assert.deepEqual(differ, []);
  t.diagnostic(`${unchanged} of ${read} library GraphReader objects unchanged by Update`);
});

test("a partial patch touches only the members it names", () =>
{
  const transform = new EveTransform();
  transform.name = "before";
  const before = blue.classes.graph.GetValues(transform);
  assert.equal(blue.classes.graph.SetValues(transform, { name: "after", display: true }), true);
  assert.deepEqual(blue.classes.graph.GetValues(transform), { ...before, name: "after" });
  assert.equal(blue.classes.graph.SetValues(transform, { name: "after" }), false, "nothing changed");
});

/** An object with a float member whose default, 0.01, the class writes as a JavaScript double. */
class FloatItem extends IRoot
{
  value = 0.01;
}
meta.decorateField(FloatItem, "value", type.float32);
be.define({ name: "GraphUpdaterFloatItem", inherit: [ IRoot ], members: [ [ be.ATTR, "value", be.READWRITE | be.PERSIST ] ] })(FloatItem);

/** The same float member at the top, in an embedded object and in a list's items. */
class FloatHolder extends IRoot
{
  value = 0.01;
  embedded = new FloatItem();
  items = [];
}
meta.decorateField(FloatHolder, "value", type.float32);
meta.decorateField(FloatHolder, "embedded", type.object.embed("GraphUpdaterFloatItem"));
meta.decorateField(FloatHolder, "items", type.list("GraphUpdaterFloatItem"));
be.define({ name: "GraphUpdaterFloatHolder", inherit: [ IRoot ], members: [
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "embedded", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "items", be.READWRITE | be.PERSIST ]
  ] })(FloatHolder);

test("a float member written through the doors holds the float Carbon stores, also where it held its default", () =>
{
  const float = Math.fround(0.01), values = { value: 0.01, embedded: { value: 0.01 }, items: [ { value: 0.01 } ] };
  const holds = (object, door) =>
  {
    assert.equal(object.value, float, `${door}: the member`);
    assert.equal(object.embedded.value, float, `${door}: an embedded object's member`);
    assert.equal(object.items[0].value, float, `${door}: a list item's member`);
  };

  holds(FloatHolder.from(values), "from");

  // A held list item is edited by its guid (an item without one is appended).
  const live = new FloatHolder();
  live.items.push(new FloatItem());
  const edit = { ...values, items: [ { _guid: live.items[0].GetGuid(), value: 0.01 } ] };
  assert.equal(live.SetValues(edit), true);
  holds(live, "SetValues");
  assert.equal(live.items.length, 1);
  assert.equal(live.SetValues(edit), false, "the floats held are what the values give");
});

test("null releases an object", () =>
{
  const root = new GuidNode(), child = new GuidNode();
  root.child = child;
  assert.equal(blue.classes.graph.SetValues(root, { child: null }), true);
  assert.equal(root.child, null);
});

test("a live object hears OnModified once per changed NOTIFY member and is never initialized", () =>
{
  const notify = new NotifyNode();
  blue.classes.graph.SetValues(notify, { a: 1, b: 0 });
  assert.deepEqual(notify.modified, [ "a" ]);
  assert.equal(blue.classes.graph.SetValues(notify, { a: 2, b: 2 }), true);
  assert.equal(notify.b, 2);
  assert.deepEqual(notify.modified, [ "a", "a" ], "b changed but has no NOTIFY");

  const initializing = new InitializeNode();
  blue.classes.graph.SetValues(initializing, { a: 1, b: 1 });
  assert.deepEqual(initializing.modified, [ "a" ], "an object that initializes is told as any other");
  assert.equal(initializing.initialized, 0);
});

test("a persisted alias can supply NOTIFY for the member read through its first name", () =>
{
  class AliasNode extends ICjsGraphRoot
  {
    value = 0;
    seen = [];
    OnModified(keys) { this.seen.push(keys); return true; }
  }
  meta.decorateField(AliasNode, "value", type.int32);
  meta.define(AliasNode, { name: "GraphUpdaterAliasNotifyNode", interfaces: [ INotify ], members: [
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "otherName", be.READWRITE | be.PERSIST | be.NOTIFY, "value" ]
  ] });

  const object = new AliasNode();
  assert.equal(blue.classes.graph.SetValues(object, { value: 9, otherName: 3 }, { isStrict: true }), true);
  assert.equal(object.value, 9);
  assert.deepEqual(object.seen, [[ "value" ]]);
  assert.equal(blue.classes.graph.SetValues(object, { value: 9 }), false);
  assert.equal(object.seen.length, 1);
});

test("an object Update makes hears nothing and is initialized once its members are set, unless skipInitialize", () =>
{
  const holder = new InitializeHolder(), values = { child: { _type: "GraphUpdaterInitializeNode", a: 1 } };
  blue.classes.graph.SetValues(holder, values);
  assert.equal(holder.child.a, 1);
  assert.deepEqual(holder.child.modified, []);
  assert.equal(holder.child.initialized, 1);

  holder.child = null;
  blue.classes.graph.SetValues(holder, values, { skipInitialize: true });
  assert.equal(holder.child.initialized, 0);
});

// ---- FromValues, reached through blue.classes.graph.ClassFrom.

test("ClassFrom makes the known class and sets its members, initialized unless skipInitialize", () =>
{
  const transform = new EveTransform();
  transform.name = "made";
  transform.scaling[0] = 3;
  const values = blue.classes.graph.GetValues(transform);
  const made = blue.classes.graph.ClassFrom(EveTransform, values, { skipInitialize: true });
  assert.equal(made.constructor, EveTransform);
  assert.notEqual(made, transform);
  assert.deepEqual(withoutGuids(blue.classes.graph.GetValues(made)), withoutGuids(values));

  const plain = blue.classes.graph.ClassFrom(InitializeNode, { _type: "GraphUpdaterInitializeNode", a: 1 });
  assert.equal(plain.a, 1);
  assert.equal(plain.initialized, 1);
  assert.deepEqual(plain.modified, [], "a new object hears nothing");
  assert.equal(blue.classes.graph.ClassFrom(InitializeNode, { _type: "GraphUpdaterInitializeNode" }, { skipInitialize: true }).initialized, 0);
  assert.throws(() => blue.classes.graph.ClassFrom(InitializeNode, { _type: "GraphUpdaterNoSuchClass" }), /ClassFrom: values of GraphUpdaterNoSuchClass cannot make a GraphUpdaterInitializeNode/);
  assert.throws(() => blue.classes.graph.ClassFrom(InitializeHolder, { child: { _type: "GraphUpdaterNoSuchClass" } }), /no registered class/);
});

// ---- CopyTo and CloneTo, reached through blue.classes.graph.Copy and Clone. The comparison is the maintained library Copier
// (blue/exposure/Copier.js). Two differences are known and normalized by `asCopier`: a binary block, which Carbon's
// Copier skips (CE-298) and ours copies as its member's storage type, a departure from Carbon; and a
// float member holding a number float32 cannot, which the Copier copies as stored and values store as a float.

/** Each class's binary-block row names, `<class>.<name>`: the values Carbon's Copier leaves out (CE-298). */
let binaryBlocks = null;

/**
 * Values as the Copier's copy gives them: binary blocks left out, numbers compared as float32, guids left out.
 * @param {*} values Values from GetValues.
 * @returns {*} Plain values.
 */
function asCopier(values)
{
  binaryBlocks ??= new Set(Array.from(getClassRegistrations())
    .filter(({ type }) => ClassInfo.hasData(type))
    .flatMap(({ name, type }) => ClassInfo.exposeToBlue(type).GetEntries(EDITFLAGS.PERSIST, BLUE | BLUE_IMPOSTER)
      .filter(row => row.type === VARTYPE.BINARYBLOCK).map(row => `${name}.${row.name}`)));
  return JSON.parse(JSON.stringify(values, function (key, value)
  {
    return key === "_guid" || binaryBlocks.has(`${this._type}.${key}`) ? undefined
      : typeof value === "bigint" ? `${value}n`
        : ArrayBuffer.isView(value) ? Array.from(value)
          : typeof value === "number" ? Math.fround(value) : value;
  }));
}

/** A class mapping ICopierCustomAssignment, which records the source it is assigned from. */
class AssignNode
{
  value = 0;
  assignedFrom = null;
  AssignTo(other) { other.assignedFrom = this; return true; }
}
meta.decorateField(AssignNode, "value", type.int32);
meta.define(AssignNode, { name: "GraphUpdaterAssignNode", interfaces: [ ICopierCustomAssignment ], members: [
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ]
  ] });

/**
 * Clones an object with ours and with the Copier, and the values of each copy; null when the Copier cannot copy it.
 * @param {object} source The object.
 * @returns {?{ours: object, copier: object}} The two copies' values, as `asCopier` gives them.
 */
function bothClones(source)
{
  let theirs;
  try
  {
    theirs = new Copier().CloneTo(source);
  }
  catch
  {
    return null;
  }
  const ours = blue.classes.graph.Clone(source);
  // A failed copy is null on both sides (Copier.cpp:207-210).
  return {
    ours: ours === null ? null : asCopier(blue.classes.graph.GetValues(ours)),
    copier: theirs === null ? null : asCopier(blue.classes.graph.GetValues(theirs))
  };
}

test("CloneTo gives the Copier's copy for every registered class's new instance", () =>
{
  const differ = [];
  let count = 0;
  for (const registration of getClassRegistrations())
  {
    const object = newInstance(registration), name = registration.name;
    if (object === null || REFUSED.has(name)) continue;
    try
    {
      const clones = bothClones(object);
      if (clones === null) continue;
      count++;
      assert.deepEqual(clones.ours, clones.copier);
    }
    catch (error)
    {
      differ.push(`${name}: ${String(error.message).slice(0, 200)}`);
    }
  }
  assert.ok(count > 700, `${count} classes`);
  assert.deepEqual(differ, []);
});

test("shipped files: CloneTo gives the Copier's copy", { timeout: 600000 }, async t =>
{
  const resources = await clientResources();
  if (resources.skip) return t.skip(resources.skip);

  const differ = [];
  let read = 0;
  for (const path of resources.Sample(".black", 150))
  {
    let root;
    try
    {
      root = readBlack(await resources.Read(path), { initialize: false });
    }
    catch
    {
      continue;
    }
    read++;
    try
    {
      const clones = bothClones(root);
      assertSameValues(clones.ours, clones.copier, "ours against the Copier's");
    }
    catch (error)
    {
      differ.push(`${path}: ${String(error.message).slice(0, 300)}`);
    }
  }
  assert.ok(read > 100, `${read} files read`);
  assert.deepEqual(differ, []);
});

test("a clone copies every object it meets once, keeping the topology, with guids of its own", () =>
{
  const { scene, a, b } = sharedScene();
  const clone = blue.classes.graph.Clone(scene);
  const [ ca, cb ] = clone.objects;
  assert.notEqual(clone, scene);
  assert.ok(ca !== a && cb !== b, "live objects are copied, not referenced");
  assert.equal(ca.children[0], cb, "an object met twice is copied once");
  assert.deepEqual([ ca.name, cb.name ], [ "a", "b" ]);
  assert.notEqual(ca.GetGuid(), a.GetGuid());
  assert.notEqual(blue.classes.graph.GetValues(clone).objects[0]._guid, blue.classes.graph.GetValues(scene).objects[0]._guid);
});

test("CopyTo fills a destination of the source's class, and refuses another", () =>
{
  const source = new EveTransform(), dest = new EveTransform();
  source.name = "source";
  source.children.Append(new EveTransform());
  assert.equal(blue.classes.graph.Copy(dest, source), dest);
  assert.equal(dest.name, "source");
  assert.ok(dest.children[0] !== source.children[0] && dest.children[0].constructor === EveTransform);
  assert.throws(() => blue.classes.graph.Copy(new EveSpaceScene(), source), /cannot go into/);
});

test("a graph copy tells changed NOTIFY members and retains initialization and custom assignment", () =>
{
  const notify = new NotifyNode();
  notify.a = 1;
  notify.b = 2;
  assert.deepEqual(blue.classes.graph.Clone(notify).modified, [ "a" ], "graph copies select NOTIFY members like updates");

  const initializing = new InitializeNode();
  initializing.a = 1;
  const copy = blue.classes.graph.Clone(initializing);
  assert.deepEqual(copy.modified, []);
  assert.equal(copy.initialized, 1);

  const assigned = new AssignNode();
  assert.equal(blue.classes.graph.Clone(assigned).assignedFrom, assigned);
});

test("a binary block's values are its member's storage type: a decal index buffer's uint32 indices go in and out, and a clone keeps them, where Carbon's Copier drops them (CE-298)", () =>
{
  const indices = [ 1, 2, 0xFFFFFFFF ];
  const buffer = createInstance("EveSOFDataDecalIndexBuffer");
  assert.equal(blue.classes.graph.SetValues(buffer, { indexBuffer: indices }), true);
  assert.equal(buffer.indexBuffer instanceof Uint32Array, true);
  assert.deepEqual(Array.from(buffer.indexBuffer), indices);
  assert.equal(blue.classes.graph.SetValues(buffer, { indexBuffer: indices }), false, "the same indices change nothing");
  assert.deepEqual(blue.classes.graph.GetValues(buffer).indexBuffer, indices);

  const made = blue.classes.graph.ClassFrom(buffer.constructor, JSON.parse(JSON.stringify(blue.classes.graph.GetValues(buffer, { target: "json" }))), { source: "json" });
  assert.deepEqual(Array.from(made.indexBuffer), indices);
  assert.deepEqual(blue.classes.graph.GetValues(blue.classes.graph.Clone(buffer)).indexBuffer, indices);
});

/** A class whose Initialize always fails. */
class FailingNode
{
  Initialize() { return false; }
}
meta.define(FailingNode, { name: "GraphUpdaterFailingNode", interfaces: [ IInitialize ] });

/** A class holding any object. */
class FailHolder
{
  child = null;
}
meta.decorateField(FailHolder, "child", type.rootRef("IRoot"));
meta.define(FailHolder, { name: "GraphUpdaterFailHolder", members: [
    [ be.ATTR, "child", be.READWRITE | be.PERSIST ]
  ] });

test("a copy fails when an Initialize answers false, up through every nested copy, on ours and the Copier alike", () =>
{
  const animation = createInstance("Tr2GrannyAnimation");
  assert.equal(animation.Initialize(), false, "no resource");
  assert.equal(blue.classes.graph.Clone(createInstance("Tr2GrannyAnimation")), null);
  assert.equal(new Copier().CloneTo(createInstance("Tr2GrannyAnimation")), null);

  const holder = new FailHolder();
  holder.child = new FailingNode();
  assert.equal(blue.classes.graph.Clone(holder), null, "a nested failure fails the clone");
  holder.child = null;
  assert.notEqual(blue.classes.graph.Clone(holder), null);
});

/** A class whose NOTIFY row's JavaScript key differs from its exposed name; an IRoot, as Carbon's readers build IRoots. */
class DampingNode extends IRoot
{
  dampingRatio = 1;
  modified = [];
  _OnNotifyMember(name) { this.modified.push(name); return true; }
}
meta.decorateField(DampingNode, "dampingRatio", type.float32);
meta.define(DampingNode, { name: "GraphUpdaterDampingNode", interfaces: [ INotify ], members: [
    [ be.ATTR, "damping", be.READWRITE | be.PERSIST | be.NOTIFY, "dampingRatio" ]
  ] });

test("OnModified gets the member's JavaScript key from Update, a Copier copy and a library Red read", () =>
{
  const patched = new DampingNode();
  blue.classes.graph.SetValues(patched, { damping: 2 });
  assert.deepEqual(patched.modified, [ "dampingRatio" ]);

  const source = new DampingNode(), copied = new DampingNode();
  source.dampingRatio = 3;
  new Copier().CopyTo(source, copied);
  assert.deepEqual(copied.modified, [ "dampingRatio" ]);

  const read = new LibraryYamlReader().CreateObjectFromString("type: GraphUpdaterDampingNode\ndamping: 4\n");
  assert.equal(read.dampingRatio, 4);
  assert.deepEqual(read.modified, [ "dampingRatio" ]);
});

/** A class whose OnModified refuses every change. */
class RefusingNode extends ICjsGraphRoot
{
  a = 0;
  b = 0;
  modified = [];
  _OnNotifyMember(name) { this.modified.push(name); return false; }
}
meta.decorateField(RefusingNode, "a", type.int32);
meta.decorateField(RefusingNode, "b", type.int32);
meta.define(RefusingNode, { name: "GraphUpdaterRefusingNode", interfaces: [ INotify ], members: [
    [ be.ATTR, "a", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "b", be.READWRITE | be.PERSIST ]
  ] });

test("an OnModified that answers false fails the update, which answers false", () =>
{
  const refusing = new RefusingNode();
  assert.equal(blue.classes.graph.SetValues(refusing, { a: 1, b: 2 }), false);
  assert.equal(refusing.a, 1, "the members are stored before the object is told");
  assert.equal(refusing.b, 2);
  assert.deepEqual(refusing.modified, [ "a" ], "b has no NOTIFY");
});

test("values are keyed by exposed name: a JSON file, another object's values and a plain object are one input", () =>
{
  const other = new DampingNode();
  other.dampingRatio = 2;
  const values = blue.classes.graph.GetValues(other);
  assert.deepEqual(values, { _type: "GraphUpdaterDampingNode", damping: 2 }, "the member under its exposed name, not its key");

  for (const input of [ JSON.parse("{ \"damping\": 2 }"), values, { damping: 2 } ])
  {
    const object = new DampingNode();
    assert.equal(blue.classes.graph.SetValues(object, input), true);
    assert.equal(object.dampingRatio, 2);
    assert.deepEqual(object.modified, [ "dampingRatio" ]);
  }
  const refused = new DampingNode();
  assert.throws(() => blue.classes.graph.SetValues(refused, { dampingRatio: 2 }, { isStrict: true }),
    error => error instanceof TypeError && error.message.includes("dampingRatio"), "a storage key is not a values name");
  assert.equal(refused.dampingRatio, 1);
  assert.deepEqual(refused.modified, []);
});

test("an element row (ATTR_INDEX) is a member of its own in values, under its exposed name, as Carbon's readers find it", () =>
{
  const set = createInstance("EveSOFDataFactionColorSet");
  const info = ClassInfo.exposeToBlue(set.constructor);
  const element = info.GetEntry("Primary", EDITFLAGS.PERSIST);
  assert.ok(element.index >= 0, "Primary names one element");
  const values = blue.classes.graph.GetValues(set);
  assert.equal(element.key in values, false, "the array is no values key");
  assert.deepEqual(values.Primary, Array.from(set[element.key][element.index]));
  for (const row of info.GetEntries(EDITFLAGS.PERSIST, BLUE | BLUE_IMPOSTER)) assert.equal(row.name in values, true, `${row.name} is written`);

  const primary = [ 0.25, 0.5, 0.75, 1 ];
  const copy = createInstance("EveSOFDataFactionColorSet");
  assert.equal(blue.classes.graph.SetValues(copy, { Primary: primary }, { isStrict: true }), true);
  assert.deepEqual(Array.from(copy[element.key][element.index]), primary);
  assert.equal(blue.classes.graph.SetValues(copy, { Primary: primary }), false, "the same colour changes nothing");
  assert.deepEqual(blue.classes.graph.GetValues(copy), { ...values, Primary: primary });
});

/** A class whose NOTIFY members' hook reads both members, and one member without NOTIFY. */
class HookNode extends ICjsGraphRoot
{
  a = 0;
  b = 0;
  quiet = 0;
  seen = [];
  _OnNotifyMember(name) { this.seen.push([ name, this.a, this.b ]); return true; }
}
meta.decorateField(HookNode, "a", type.int32);
meta.decorateField(HookNode, "b", type.int32);
meta.decorateField(HookNode, "quiet", type.int32);
meta.define(HookNode, { name: "GraphUpdaterHookNode", interfaces: [ INotify ], members: [
    [ be.ATTR, "a", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "b", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "quiet", be.READWRITE | be.PERSIST ]
  ] });

test("obsolete Next wrappers are absent", () =>
{
  for (const name of [ "Next_GetValues", "Next_Update", "Next_FromValues", "Next_CopyTo", "Next_CloneTo" ])
  {
    assert.equal(name in BeClasses, false, name);
  }
});

test("obsolete CommitValues doors are absent", () =>
{
  assert.equal("CommitValues" in ICjsGraphRoot.prototype, false);
  assert.equal("Next_CommitValues" in BeClasses, false);
  assert.equal("CommitValues" in GraphUpdater.prototype, false);
});

test("Update stores every member before notifying, so a hook sees the final state", () =>
{
  const node = new HookNode();
  blue.classes.graph.SetValues(node, { a: 1, b: 2, quiet: 3 });
  assert.deepEqual(node.seen, [ [ "a", 1, 2 ], [ "b", 1, 2 ] ]);
});

test("graph copy notifies every selected key after stores and fails if a body answers false", () =>
{
  const source = new HookNode();
  source.a = 1;
  source.b = 2;
  source.quiet = 3;
  const copy = blue.classes.graph.Clone(source);
  assert.equal(copy.quiet, 3);
  assert.deepEqual(copy.seen, [ [ "a", 1, 2 ], [ "b", 1, 2 ] ]);
  const refused = new HookNode();
  refused._OnNotifyMember = name => { refused.seen.push(name); return false; };
  assert.equal(blue.classes.graph.Copy(refused, source), null);
  assert.deepEqual(refused.seen, [ "a", "b" ]);
  assert.equal(refused.b, 2, "values were stored before the first notification");
});


/**
 * Finish one sliced walk, checking the reader's ordinary yield signal.
 * @param {Generator<undefined, *>} build The walk.
 * @returns {*} Its final result.
 */
function finishApply(build)
{
  let step = build.next();
  while (!step.done)
  {
    assert.equal(step.value, undefined);
    step = build.next();
  }
  return step.value;
}

test("a sliced build keeps forward references and produces the synchronous values", t =>
{
  let now = 0;
  t.mock.method(performance, "now", () => now++);
  const values = {
    _type: "GraphUpdaterGuidNode", child: { _ref: "shared" },
    items: [ { _type: "GraphUpdaterGuidNode", _id: "shared", value: 7 }, { _ref: "shared" } ]
  };
  const updater = new GraphUpdater();
  const expected = updater.FromValues(values);
  assert.equal(now, 0, "the synchronous walk does not read the timer");
  const build = updater.FromValuesWithYield(values);
  assert.deepEqual(build.next(), { done: false, value: undefined });
  const actual = finishApply(build);
  assert.equal(actual.child, actual.items[0]);
  assert.equal(actual.child, actual.items[1]);
  assert.deepEqual(actual.GetValues({ skipGUIDs: true }), expected.GetValues({ skipGUIDs: true }));
  assert.equal(updater.FromValuesWithYield(values, {}, 1).next().done, true);
});

test("two sliced builds take turns inside their lists and initialize children before parents", t =>
{
  let now = 0;
  t.mock.method(performance, "now", () => now++);
  const order = [];
  class Branch extends ICjsGraphRoot
  {
    value = 0;
    items = [];
    Initialize() { order.push(this.value); return true; }
  }
  meta.decorateField(Branch, "value", type.int32);
  meta.decorateField(Branch, "items", type.list("GraphUpdaterBranch"));
  meta.define(Branch, { name: "GraphUpdaterBranch", interfaces: [ IInitialize ], members: [
      [ be.ATTR, "value", be.READWRITE | be.PERSIST ],
      [ be.ATTR, "items", be.READWRITE | be.PERSIST ]
    ] });
  const tree = value => ({
    _type: "GraphUpdaterBranch", value,
    items: [ { _type: "GraphUpdaterBranch", value: value + 1 }, { _type: "GraphUpdaterBranch", value: value + 2 } ]
  });
  new GraphUpdater().FromValues(tree(10));
  assert.deepEqual(order, [ 11, 12, 10 ]);
  order.length = 0;
  const a = new GraphUpdater().FromValuesWithYield(tree(10), {}, 0);
  const b = new GraphUpdater().FromValuesWithYield(tree(20), {}, 0);
  while (order.length < 2)
  {
    assert.deepEqual(a.next(), { done: false, value: undefined });
    assert.deepEqual(b.next(), { done: false, value: undefined });
  }
  assert.deepEqual(order, [ 11, 21 ], "both walks reached a child before either finished its list");
  finishApply(a);
  finishApply(b);
  assert.deepEqual(order, [ 11, 21, 12, 10, 22, 20 ]);
  finishApply(new GraphUpdater().FromValuesWithYield(tree(30), { skipInitialize: true }, 0));
  assert.equal(order.length, 6);
});

test("a failed or cancelled sliced apply drops its anchors before the next walk", t =>
{
  let now = 0;
  t.mock.method(performance, "now", () => now++);
  const updater = new GraphUpdater();
  const node = new GuidNode();
  const values = { _id: "root", _type: "GraphUpdaterGuidNode", value: 8, child: { _type: "NoSuchGraphChild" } };
  const build = updater.UpdateWithYield(node, values, {}, null, 0);
  assert.equal(build.next().done, false);
  assert.throws(() => finishApply(build), /no registered class/);
  assert.equal(node.value, 8);
  assert.throws(() => updater.FromValues({ _ref: "root" }), /no definition/);
  const another = new GuidNode();
  const cancelled = updater.UpdateWithYield(another, values, {}, null, 0);
  while (another.value === 0) assert.equal(cancelled.next().done, false);
  cancelled.return();
  assert.throws(() => updater.FromValues({ _ref: "root" }), /no definition/);
  const live = new NotifyNode();
  assert.equal(finishApply(updater.UpdateWithYield(live, { a: 3, b: 4 }, {}, null, 0)), true);
  assert.deepEqual(live.modified, [ "a" ]);
  assert.equal(updater.Update(live, { a: 3, b: 4 }), false);
});

test("only active time counts against the slice and a live update notifies after the last member", t =>
{
  let now = 0;
  t.mock.method(performance, "now", () => now);
  const live = new NotifyNode();
  const values = {
    get a() { now += 3; return 1; },
    b: 2
  };
  const build = new GraphUpdater().UpdateWithYield(live, values, {}, null, 0.005);
  // Indexing and applying a each spend 3 ms. The second member starts on the next slice.
  assert.deepEqual(build.next(), { done: false, value: undefined });
  assert.equal(live.a, 1);
  assert.equal(live.b, 0);
  assert.deepEqual(live.modified, []);
  now += 1000;
  assert.deepEqual(build.next(), { done: true, value: true });
  assert.equal(live.b, 2);
  assert.deepEqual(live.modified, [ "a" ]);
});

test("only object-bearing rows enter the yielding member routes", () =>
{
  const route = entry => GraphUpdater._ObjectMemberType(entry);
  for (const type of [ VARTYPE.IROOTPTR, VARTYPE.IROOTWEAKREF ])
    assert.equal(route({ type }), VARTYPE.IROOTPTR);
  assert.equal(route({ type: VARTYPE.RAWSTRUCT }), VARTYPE.RAWSTRUCT);
  assert.equal(route({ type: VARTYPE.IROOT, wrapped: null }), VARTYPE.IROOT);
  assert.equal(route({ type: VARTYPE.IROOT, wrapped: {} }), null);
  for (const type of [ VARTYPE.STD_VECTOR, VARTYPE.VALUES ])
  {
    for (const item of [ VARTYPE.IROOTPTR, VARTYPE.IROOTWEAKREF, VARTYPE.IROOT ])
      assert.equal(route({ type, item: { type: item } }), VARTYPE.STD_VECTOR);
    assert.equal(route({ type, item: { type: VARTYPE.FLOAT } }), null);
  }
  for (const type of [ VARTYPE.FLOAT, VARTYPE.BINARYBLOCK, VARTYPE.CHARARRAY ])
    assert.equal(route({ type }), null);
  const updater = new GraphUpdater();
  assert.throws(() => updater._UpdateObjectMember(-1, {}, { slot: "x", index: -1 }, 4, false).next(), /unknown object member operation/);
});

test("a build ID follows its definition, keeping alias and list matching on the held guid", () =>
{
  const source = new GuidNode();
  const stamp = source.GetGuid();
  const root = GuidNode.from({
    _buildID: stamp,
    child: { _type: "GraphUpdaterGuidNode", _id: 1, _buildID: stamp, value: 7 },
    items: [ { _ref: 1 } ]
  }, { isStrict: true });
  const held = root.child;
  const values = root.GetValues();
  assert.equal(values._buildID, stamp);
  assert.equal(values.child._buildID, stamp);
  assert.notEqual(values.child._guid, stamp);
  assert.deepEqual(values.items[0], { _ref: values.child._id, _guid: held.GetGuid() });
  assert.equal(root.SetValues({ items: [ { _guid: held.GetGuid(), value: 8 } ] }), true);
  assert.equal(root.items[0], held);
  assert.equal(held.GetValues()._buildID, stamp);
  root.SetValues({ items: [ { _type: "GraphUpdaterGuidNode", _buildID: stamp, value: 9 } ] });
  assert.equal(root.items.length, 2);
  assert.equal(held.value, 8);
  assert.equal(root.items[1].GetValues()._buildID, stamp);
  assert.equal(JSON.stringify(root.GetValues({ skipGUIDs: true })).includes("_buildID"), false);
  assert.equal(JSON.stringify(root.GetValues({ target: "json" })).includes("_buildID"), false);
});

test("a sliced build and update carry session IDs without adding a persisted field", () =>
{
  const updater = new GraphUpdater();
  const node = finishApply(updater.FromValuesWithYield({ _type: "GraphUpdaterGuidNode", _buildID: 12 }, { isStrict: true }));
  assert.equal(node.GetValues()._buildID, 12);
  finishApply(updater.UpdateWithYield(node, { _buildID: 33 }, { isStrict: true }));
  assert.equal(node.GetValues({ skipDefaults: true })._buildID, 33);
  assert.equal(Object.hasOwn(node, "_buildID"), false);
  assert.equal("_buildID" in GuidNode.from({ _buildID: 12 }, { source: "json" }).GetValues(), false);
  assert.equal("_buildID" in new GuidNode().GetValues(), false);
});

test("a build ID leaves Red, Black and Graph output byte identical", () =>
{
  const item = new EveTransform();
  item.name = "locator";
  const save = () =>
  {
    const out = new MemStream();
    new BlackWriter().WriteObjectToStream(item, out);
    const black = out.LockData().slice(0, out.GetSize());
    out.UnlockData();
    return [ black, new YamlWriter().WriteObjectToString(item), new LibraryGraphWriter().WriteObjectToString(item) ];
  };
  const before = save();
  item.SetValues({ _buildID: 731 }, { isStrict: true });
  assert.equal(item.GetValues()._buildID, 731);
  assert.deepEqual(save(), before);
});
