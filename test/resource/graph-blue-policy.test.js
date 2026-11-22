import assert from "node:assert/strict";
import { test } from "node:test";
import { BLUELISTEVENT } from "../../npm/dist/global/consts/blue.js";
import { blue } from "../../npm/dist/blue/index.js";
import { CjsSchema, meta } from "../../npm/dist/blue/schema/index.js";
import { DictReader } from "../../npm/dist/blue/formats/graph/DictReader.js";
import { CjsGraph } from "../../npm/dist/global/graph/index.js";
import { ImportAllDistModules } from "../support/allDistClasses.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { IInitialize } from "../../npm/dist/blue/exposure/IInitialize.js";
import { type } from "../../npm/dist/blue/schema/index.js";

await ImportAllDistModules();

const create = name => new (blue.classes.Get(name))();
const quiet = { notify: false, markDirty: false, reuseObjects: true };
// The old values path for these options: Blue's dictionary reader with live lists, telling no one.
const readQuiet = (target, values) => new DictReader({ ...quiet, liveLists: true }).ReadInto(target, values, null);

test("Blue-only graph values exclude the mesh area's values-only depth-generation setting", () =>
{
  const area = create("Tr2MeshArea");
  assert.deepEqual(CjsGraph.get(area), {});
  area.display = false;
  assert.equal(Object.hasOwn(CjsGraph.get(area, { full: true }), "display"), false);
  assert.equal(CjsGraph.get(area, { persistOnly: false }).display, false);
  area.name = "origin-filter";
  area.generateDepthArea = true;
  const options = { persistOnly: true, allowedOrigins: ClassInfo.blueOrigins };
  assert.equal(CjsGraph.get(area).generateDepthArea, true);
  const values = CjsGraph.get(area, options);
  assert.equal(values.name, "origin-filter");
  assert.equal(Object.hasOwn(values, "generateDepthArea"), false);
  assert.equal(CjsGraph.get(area, { ...options, allowedOrigins: ClassInfo.valuesOrigins }).generateDepthArea, true);
});

/** Records what an instance is told, without running its hooks. */
function spy(object)
{
  const told = [];
  object.OnModified = name => { told.push([ "OnModified", name ]); return true; };
  object.Initialize = () => { told.push([ "Initialize" ]); return true; };
  return told;
}

/** Runs one operation with a class's own hooks recorded for every instance it creates. */
function withPrototypeSpy(ctor, names, run)
{
  const told = [], saved = {};
  for (const name of names)
  {
    saved[name] = Object.getOwnPropertyDescriptor(ctor.prototype, name);
    ctor.prototype[name] = function(...args) { told.push([ name, this.name ?? null, ...args.slice(0, 1) ]); return true; };
  }

  try { run(); }
  finally
  {
    for (const name of names)
    {
      if (saved[name]) Object.defineProperty(ctor.prototype, name, saved[name]);
      else delete ctor.prototype[name];
    }
  }

  return told;
}

test("blue.classes Get and Create are thin wrappers over its real methods", () =>
{
  const name = "Tr2MeshArea";
  assert.equal(blue.classes.Get(name), blue.classes.GetClassRegistration(name).type);
  assert.equal(blue.classes.Create(name).constructor, blue.classes.Get(name));
  assert.equal(blue.classes.Get("NoSuchGraphClass"), null);
  assert.equal(blue.classes.Create("NoSuchGraphClass"), null);
});

test("_type names resolve through Blue's class library, and an unknown name is an error", () =>
{
  const area = CjsGraph.from(null, { _type: "Tr2MeshArea", name: "a" }, { skipEvents: true });
  assert.equal(area.constructor, blue.classes.Get("Tr2MeshArea"));
  assert.equal(area.name, "a");
  assert.throws(() => CjsGraph.from(null, { _type: "NoSuchGraphClass" }), /Unknown graph class/);
});

test("a member keeps the class it declares, though that class is defined after its holder", () =>
{
  const { exposure: be, type } = CjsSchema;

  class GraphPolicyHolder
  {
    held = null;
  }
  meta.decorateField(GraphPolicyHolder, "held", type.object.ref("GraphPolicyLate"));
  // The define declares the class to the graph: nothing else does.
  be.define({
    name: "GraphPolicyHolder",
    members: [
      [ be.ATTR, "held", be.READWRITE | be.PERSIST ]
    ]
  })(GraphPolicyHolder);

  assert.deepEqual(CjsGraph._FindEntry(CjsGraph.getClassInfo(GraphPolicyHolder), "held").edgeType, [ "GraphPolicyLate" ]);

  // A class nothing defines is not answered by "any object": the member refuses what it is given.
  const holder = new GraphPolicyHolder();
  holder.held = create("Tr2MeshArea");
  assert.throws(() => CjsGraph.get(holder, { full: true }), /Unknown graph class: GraphPolicyLate/);

  class GraphPolicyLate
  {
    name = "";
  }
  meta.decorateField(GraphPolicyLate, "name", type.string);
  be.define({
    name: "GraphPolicyLate",
    members: [
      [ be.ATTR, "name", be.READWRITE | be.PERSIST ]
    ]
  })(GraphPolicyLate);

  assert.throws(() => CjsGraph.get(holder, { full: true }), /not assignable to GraphPolicyLate/);
  holder.held = new GraphPolicyLate();
  holder.held.name = "late";
  assert.equal(CjsGraph.get(holder, { full: true }).held.name, "late");
});

test("a Map and a member of two classes keep what they declare, and set and diff ask the graph as get does", () =>
{
  const { exposure: be, type } = CjsSchema;

  class GraphPolicyBag
  {
    byName = new Map();
    either = null;
  }
  meta.decorateField(GraphPolicyBag, "byName", type.map("GraphPolicyMapped"));
  meta.decorateField(GraphPolicyBag, "either", type.object.ref([ "Tr2MeshArea", "GraphPolicyMapped" ]));
  be.define({
    name: "GraphPolicyBag",
    members: [
      [ be.ATTR, "byName", be.READWRITE | be.PERSIST ],
      [ be.ATTR, "either", be.READWRITE | be.PERSIST ]
    ]
  })(GraphPolicyBag);

  const info = CjsGraph.getClassInfo(GraphPolicyBag);
  assert.deepEqual(CjsGraph._FindEntry(info, "byName").edgeType, [ "GraphPolicyMapped" ]);
  assert.deepEqual(CjsGraph._FindEntry(info, "either").edgeType, [ "Tr2MeshArea", "GraphPolicyMapped" ]);

  // The first class a member accepts is defined, and an object of it is held without asking for the second.
  const bag = new GraphPolicyBag();
  bag.either = create("Tr2MeshArea");
  bag.either.name = "area";
  assert.equal(CjsGraph.get(bag, { full: true, typeTags: true }).either.name, "area");
  assert.deepEqual(CjsGraph.diff(bag, { either: { name: "other" } }), { either: { name: "other" } });

  // The Map's class is not defined yet: writing one names it. Asking what the write would change creates
  // nothing, so it answers.
  const mapped = { byName: { a: { name: "a" } } };
  assert.throws(() => CjsGraph.set(bag, mapped, { skipEvents: true }), /Unknown graph class: GraphPolicyMapped/);
  assert.deepEqual(CjsGraph.diff(bag, mapped), mapped);

  class GraphPolicyMapped
  {
    name = "";
  }
  meta.decorateField(GraphPolicyMapped, "name", type.string);
  be.define({
    name: "GraphPolicyMapped",
    members: [
      [ be.ATTR, "name", be.READWRITE | be.PERSIST ]
    ]
  })(GraphPolicyMapped);

  CjsGraph.set(bag, mapped, { skipEvents: true });
  assert.equal(bag.byName.get("a").constructor, GraphPolicyMapped);
  assert.equal(bag.byName.get("a").name, "a");
  assert.equal(CjsGraph.diff(bag, mapped), false);

  // The second accepted class, by its tag.
  CjsGraph.set(bag, { either: { _type: "GraphPolicyMapped", name: "second" } }, { skipEvents: true });
  assert.equal(bag.either.constructor, GraphPolicyMapped);
  assert.equal(CjsGraph.get(bag, { full: true, typeTags: true }).either._type, "GraphPolicyMapped");
});

test("a member declared by a Carbon alias names the class it stands for, and a private typed member is read by its key", () =>
{
  // Carbon's OnTextureChangeEvent is Tr2Event<> (ITr2TextureProvider.h:14): a walk passes through the event.
  const seen = [];
  CjsGraph.traverse(create("Tr2TextureReference"), (object, info) => { seen.push(info.classId); });
  assert.deepEqual(seen.filter(name => name === "Tr2Event"), [ "Tr2Event" ]);

  // A Carbon-private member is `_` and its name, a key the graph can read; a #private one is not.
  const manager = create("Tr2ShLightingManager");
  assert.deepEqual(Array.from(CjsGraph.get(manager, { full: true, persistOnly: false, allowedOrigins: ClassInfo.typedOrigins })._sunDirection), [ 0, 1, 0 ]);
});

test("a member that declares a Carbon interface holds a class that maps it", () =>
{
  // ITriTextureRes and ITr2WorldTransformUpdater are Carbon interfaces (BLUE_INTERFACE), defined like any class.
  for (const name of [ "ITriTextureRes", "ITr2WorldTransformUpdater" ]) assert.equal(CjsGraph.isDefined(blue.classes.Get(name)), true, name);

  // TriTextureRes maps ITriTextureRes (TriTextureRes_Blue.cpp:138), so a reflection probe's custom source holds one.
  const probe = create("Tr2ReflectionProbe");
  probe.customSourceTexture = create("TriTextureRes");
  probe.customSourceTexture.SetName("probe source");
  const seen = [];
  CjsGraph.traverse(probe, object => { seen.push(object); });
  assert.equal(seen.includes(probe.customSourceTexture), true);
  assert.equal(probe.customSourceTexture.GetName(), "probe source");

  probe.customSourceTexture = create("Tr2MeshArea");
  assert.throws(() => CjsGraph.traverse(probe, () => {}), /not assignable to ITriTextureRes/);

  // And it maps ITr2TextureProvider (TriTextureRes_Blue.cpp:140), which a runtime texture parameter declares.
  const parameter = create("Tr2RuntimeTextureParameter");
  parameter.texture = create("TriTextureRes");
  const reached = [];
  CjsGraph.traverse(parameter, object => { reached.push(object); });
  assert.equal(reached.includes(parameter.texture), true);

  // A class of ours that maps ITr2WorldTransformUpdater is held by a skinned object's member.
  const { exposure: be } = CjsSchema;
  class GraphPolicyUpdater
  {
    UpdateTransform() {}
  }
  be.define({ name: "GraphPolicyUpdater", interfaces: [ blue.classes.Get("ITr2WorldTransformUpdater") ] })(GraphPolicyUpdater);
  const skinned = create("Tr2SkinnedObject");
  skinned.worldTransformUpdater = new GraphPolicyUpdater();
  const walked = [];
  CjsGraph.traverse(skinned, object => { walked.push(object); });
  assert.equal(walked.includes(skinned.worldTransformUpdater), true);
});

test("a mapped interface counts as assignable, and a legacy material sits in an effect member", () =>
{
  const area = create("Tr2MeshArea");
  area.effect = create("Tr2ShaderMaterial");
  assert.equal(CjsGraph.get(area, { full: true, persistOnly: true, typeTags: true }).effect._type, "Tr2ShaderMaterial");
});

test("a Map of objects reads and writes as a bag keyed by name", () =>
{
  const material = create("Tr2ShaderMaterial");
  const parameter = create("Tr2FloatParameter");
  parameter.name = "x";
  material.parameters.set("x", parameter);

  const values = CjsGraph.get(material, { full: true, persistOnly: true, typeTags: true });
  assert.deepEqual(values, CjsGraph.get(material, { full: true, persistOnly: true, typeTags: true }));

  const built = CjsGraph.from(null, values, { skipEvents: true });
  assert.equal(built.parameters.get("x").constructor, parameter.constructor);
  assert.equal(CjsGraph.set(built, values, { skipEvents: true }), false);
  assert.deepEqual(CjsGraph.traverse(material, () => {}), 2);
});

test("flags on members pick what the values path picks", () =>
{
  const area = create("Tr2MeshArea");
  area.name = "a";
  assert.deepEqual(CjsGraph.get(area, { full: true, persistOnly: true }), CjsGraph.get(area, { full: true, persistOnly: true }));
});

test("a member the class's own declaration dropped stays dropped, though a JS base declares it", () =>
{
  const light = create("EveSOFDataHullLightSetTexturedPointLight");
  const values = CjsGraph.get(light, { full: true, persistOnly: true });
  assert.deepEqual(values, CjsGraph.get(light, { full: true, persistOnly: true }));
  assert.equal(Object.hasOwn(values, "lightColor"), false);
});

test("a live object is told OnModified once per changed NOTIFY member, in order", () =>
{
  const transition = create("Tr2StateMachineTransition");
  const told = spy(transition);

  // Told in member-table order, which is Carbon's macro order: name, then condition
  // (Tr2StateMachineTransition_Blue.cpp:18-19), whatever order the values come in.
  CjsGraph.set(transition, { condition: "1", name: "first" });
  assert.deepEqual(told, [ [ "OnModified", "name" ], [ "OnModified", "condition" ] ]);

  told.length = 0;
  assert.equal(CjsGraph.set(transition, { condition: "1", name: "first" }), false);
  assert.deepEqual(told, [], "an equal member is not told");

  CjsGraph.set(transition, { name: "second" });
  assert.deepEqual(told, [ [ "OnModified", "name" ] ], "one change, one call");
});

test("a live IInitialize object is told OnModified and never initialised", () =>
{
  const parameter = create("TriFloatArrayParameter");
  const told = spy(parameter);

  CjsGraph.set(parameter, { name: "x" });
  assert.deepEqual(told, [ [ "OnModified", "name" ] ]);
});

test("a created IInitialize object is initialised once and not told of its members", () =>
{
  const ctor = blue.classes.Get("Tr2FloatParameter");
  const told = withPrototypeSpy(ctor, [ "Initialize", "OnModified" ], () => CjsGraph.from(ctor, { name: "x" }));

  assert.deepEqual(told, [ [ "Initialize", "x" ] ]);
});

test("a class with an Initialize method but no IInitialize mapping is not initialized", () =>
{
  const ctor = blue.classes.Get("Tr2StateMachineTransition");
  const told = withPrototypeSpy(ctor, [ "Initialize" ], () => CjsGraph.from(ctor, { name: "x" }));

  assert.deepEqual(told, []);
});

test("UpdateValues with a name tells the same OnModified as Set", () =>
{
  const transition = create("Tr2StateMachineTransition");
  const told = spy(transition);

  transition.name = "direct";
  CjsGraph.commitValues(transition, "name");
  assert.deepEqual(told, [ [ "OnModified", "name" ] ]);
});

test("skipEvents tells nothing and still writes lists", () =>
{
  const mesh = create("Tr2Mesh");
  const told = spy(mesh);
  const list = mesh.opaqueAreas;

  CjsGraph.set(mesh, { name: "x", opaqueAreas: [ { _type: "Tr2MeshArea", name: "a" } ] }, { skipEvents: true });
  assert.deepEqual(told, []);
  assert.equal(mesh.opaqueAreas, list);
  assert.equal(list.length, 1);
});

test("a live set edits a mapped list item by item; a quiet values read keeps ReadList's events", () =>
{
  const run = write =>
  {
    const mesh = create("Tr2Mesh");
    const list = mesh.opaqueAreas;
    const first = create("Tr2MeshArea");
    first.name = "old";
    list.Append(first);

    const events = [];
    mesh.OnListModified = (event, key, key2, value, target) =>
    {
      events.push([ event & BLUELISTEVENT.BELIST_EVENTMASK, target.length ]);
      return true;
    };
    list.SetNotify(mesh);

    write(mesh);
    return { events, identity: mesh.opaqueAreas === list, names: Array.from(list, area => area.name) };
  };

  const values = { opaqueAreas: [ { _type: "Tr2MeshArea", name: "a" }, { _type: "Tr2MeshArea", name: "b" } ] };
  const graph = run(mesh => CjsGraph.set(mesh, values));
  const old = run(mesh => readQuiet(mesh, values));

  // Live list edits through Values (non-carbon-extensions.md): Remove(-1), then Append per item.
  assert.deepEqual(graph.events, [ [ BLUELISTEVENT.BELIST_UNLOADSTART, 1 ], [ BLUELISTEVENT.BELIST_INSERTED, 1 ], [ BLUELISTEVENT.BELIST_INSERTED, 2 ] ]);
  assert.deepEqual(old.events, [ [ BLUELISTEVENT.BELIST_UNLOADSTART, 1 ], [ BLUELISTEVENT.BELIST_LOADFINISHED, 2 ] ]);
  assert.deepEqual(old.names, graph.names);
  assert.equal(graph.identity, true);
  assert.deepEqual(graph.names, [ "a", "b" ]);
});

test("a fresh load still sends LOADFINISHED, which is how a mesh attaches its areas", () =>
{
  const Mesh = blue.classes.Get("Tr2Mesh");
  const events = [];
  const original = Mesh.prototype.OnListModified;

  Mesh.prototype.OnListModified = function(event, key, key2, value, list)
  {
    events.push(event & BLUELISTEVENT.BELIST_EVENTMASK);
    return original.call(this, event, key, key2, value, list);
  };

  try
  {
    const mesh = CjsGraph.from(Mesh, { opaqueAreas: [ { _type: "Tr2MeshArea", name: "a" } ] }, { initialize: false });
    assert.deepEqual(events, [ BLUELISTEVENT.BELIST_LOADFINISHED ], "DictReader.cpp:472-475");
    assert.equal(mesh.opaqueAreas.length, 1);
  }
  finally { Mesh.prototype.OnListModified = original; }
});

test("instance data publishes its own-values capability at class definition", () =>
{
  assert.equal(CjsGraph.getClassInfo("Tr2RuntimeInstanceData").ctor.ownValues, true);
});

test("Graph construction retains instance-data layout and rows", () =>
{
  const source = create("Tr2RuntimeInstanceData");
  source.SetTransformInstances([ [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 2, 3, 4, 1 ] ]);
  const values = CjsGraph.get(source, { typeTags: true });
  const copy = CjsGraph.from(null, values, { initialize: false });
  assert.deepEqual(copy.GetOwnValues(), source.GetOwnValues());
  assert.equal(copy.count, 1);
  assert.deepEqual(copy.GetItem(0), copy.PyGetItem(0));
  copy.SetItem(0, copy.GetItem(0));
  copy.SetItemElement(0, 0, copy.GetItemElement(0, 0));
  assert.deepEqual(copy.GetOwnValues(), source.GetOwnValues());
});

test("instance-data construction packs rows without initialization or device publication", async t =>
{
  const { CreateAnchorTable } = await import("../../npm/dist/blue/formats/graph/DictReader.js");
  const Constructor = blue.classes.Get("Tr2RuntimeInstanceData");
  const source = new Constructor();
  source.SetTransformInstances([ [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 2, 3, 4, 1 ] ]);
  const values = CjsGraph.get(source, { typeTags: true });
  assert.equal(Constructor.prototype.Initialize, undefined);
  assert.equal(CjsGraph.getClassInfo(Constructor).compiled.interfaces.has("IInitialize"), false);
  t.mock.method(Constructor.prototype, "UpdateData", () => assert.fail("construction must not publish"));
  t.mock.method(Constructor.prototype, "PrepareResources", () => assert.fail("construction must not prepare resources"));
  const quiet = Constructor.from(values, { initialize: false });
  assert.deepEqual(quiet.GetOwnValues(), source.GetOwnValues());
  assert.equal(quiet.__state, undefined);
  const normal = CjsGraph.from("Tr2RuntimeInstanceData", values);
  class Holder { data = null; }
  meta.decorateField(Holder, "data", type.object.ref(Constructor));
  meta.define({
    name: "GraphInstanceDataHolder",
    members: [
      [ meta.ATTR, "data", meta.READWRITE | meta.PERSIST ]
    ]
  })(Holder);
  const nested = CjsGraph.from(Holder, { data: values }, { allowedOrigins: ClassInfo.typedOrigins }).data;
  const importContext = CreateAnchorTable(), allocated = [];
  const register = importContext.registerCreated;
  importContext.registerCreated = (object, complete) => { allocated.push(object); register(object, complete); };
  const particleSystem = create("Tr2ParticleSystem");
  const shared = Constructor.from({ ...values, _id: "instance-data", particleSystem: { _ref: "particles" } }, { importContext });
  assert.equal(importContext.byId.get("instance-data"), shared);
  importContext.register("particles", particleSystem);
  assert.deepEqual(allocated, [shared]);
  importContext.finalize();
  importContext.initializeCreated();
  assert.equal(shared.particleSystem, particleSystem);
  assert.equal(shared.__state, undefined);
  for (const instance of [quiet, normal, nested, shared])
  {
    assert.deepEqual(instance.GetOwnValues(), source.GetOwnValues());
    assert.deepEqual(instance.GetData(), source.GetData());
    assert.equal(instance.count, 1);
    assert.equal(instance.dirty, true);
    assert.equal(instance.dataRevision, 0);
    assert.equal(instance._allocation, null);
  }
});
