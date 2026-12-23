import assert from "node:assert/strict";
import { test } from "node:test";
import { BLUELISTEVENT } from "../../npm/dist/blue/exposure/consts/index.js";
import { blue } from "../../npm/dist/blue/index.js";
import { meta, be } from "../../npm/dist/blue/exposure/index.js";
import { DictReader } from "../../npm/dist/blue/formats/graph/DictReader.js";
import { getRegisteredConstructor } from "../../npm/dist/blue/exposure/registry.js";
import { ImportAllDistModules } from "../support/allDistClasses.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { IInitialize } from "../../npm/dist/blue/exposure/interfaces/IInitialize.js";
import { type } from "../../npm/dist/blue/exposure/index.js";

await ImportAllDistModules();

const create = name => new ((blue.classes.GetClassRegistration(name) ?? {}).type ?? null)();
const quiet = { notify: false, markDirty: false, reuseObjects: true };
// The old values path for these options: Blue's dictionary reader with live lists, telling no one.
const readQuiet = (target, values) => new DictReader().ReadIRoot(target, values);

test("Blue-only graph values exclude the mesh area's values-only depth-generation setting", () =>
{
  const area = create("Tr2MeshArea");
  assert.deepEqual(area.GetValues({ skipDefaults: true }), { _type: "Tr2MeshArea" });
  area.display = false;
  assert.equal(Object.hasOwn(area.GetValues(), "display"), false);
  area.name = "origin-filter";
  area.generateDepthArea = true;
  assert.equal(area.GetValues().generateDepthArea, true);
  const values = area.GetValues({ mask: ClassInfo.RowMask.BLUE });
  assert.equal(values.name, "origin-filter");
  assert.equal(Object.hasOwn(values, "generateDepthArea"), false);
  assert.equal(area.GetValues({ mask: ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER }).generateDepthArea, true);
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
  assert.equal((blue.classes.GetClassRegistration(name) ?? {}).type ?? null, blue.classes.GetClassRegistration(name).type);
  assert.equal(blue.classes.CreateInstanceFromName(name).constructor, (blue.classes.GetClassRegistration(name) ?? {}).type ?? null);
  assert.equal((blue.classes.GetClassRegistration("NoSuchGraphClass") ?? {}).type ?? null, null);
  assert.equal(blue.classes.CreateInstanceFromName("NoSuchGraphClass"), null);
});

test("_type names resolve through Blue's class library, and an unknown name is an error", () =>
{
  const area = blue.classes.graph.ClassFrom(blue.classes.GetClassRegistration("Tr2MeshArea").type, { _type: "Tr2MeshArea", name: "a" });
  assert.equal(area.constructor, (blue.classes.GetClassRegistration("Tr2MeshArea") ?? {}).type ?? null);
  assert.equal(area.name, "a");
  // A root is made from its class; a held object's _type is resolved through the class library.
  assert.throws(() => create("Tr2Mesh").SetValues({ opaqueAreas: [ { _type: "NoSuchGraphClass" } ] }), /no registered class NoSuchGraphClass/);
});

test("a member keeps the class it declares, though that class is defined after its holder", () =>
{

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

  assert.deepEqual(ClassInfo.exposeToBlue(GraphPolicyHolder).GetEntry("held").edgeType, [ "GraphPolicyLate" ]);

  // A member whose class nothing defines can lead the walk to no class, so the walk does not follow it.
  const holder = new GraphPolicyHolder();
  holder.held = create("Tr2MeshArea");
  const seen = [];
  blue.traversal.Traverse(holder, object => { seen.push(object); });
  assert.deepEqual(seen, [ holder ]);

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

  assert.throws(() => blue.traversal.Traverse(holder, () => {}), /not assignable to GraphPolicyLate/);
  holder.held = new GraphPolicyLate();
  holder.held.name = "late";
  assert.equal(blue.classes.graph.GetValues(holder).held.name, "late");
});

test("a member declared by a Carbon alias names the class it stands for, and a private typed member is read by its key", () =>
{
  // Carbon's OnTextureChangeEvent is Tr2Event<> (ITr2TextureProvider.h:14): a walk passes through the event.
  const seen = [];
  blue.traversal.Traverse(create("Tr2TextureReference"), object => { seen.push(ClassInfo.exposeToBlue(object.constructor).classId); });
  assert.deepEqual(seen.filter(name => name === "Tr2Event"), [ "Tr2Event" ]);
});

test("a member that declares a Carbon interface holds a class that maps it", () =>
{
  // ITriTextureRes and ITr2WorldTransformUpdater are Carbon interfaces (BLUE_INTERFACE), defined like any class.
  for (const name of [ "ITriTextureRes", "ITr2WorldTransformUpdater" ]) assert.equal(ClassInfo.getData(getRegisteredConstructor(name)).exposed, true, name);

  // TriTextureRes maps ITriTextureRes (TriTextureRes_Blue.cpp:138), so a reflection probe's custom source holds one.
  const probe = create("Tr2ReflectionProbe");
  probe.customSourceTexture = create("TriTextureRes");
  probe.customSourceTexture.SetName("probe source");
  const seen = [];
  blue.traversal.Traverse(probe, object => { seen.push(object); });
  assert.equal(seen.includes(probe.customSourceTexture), true);
  assert.equal(probe.customSourceTexture.GetName(), "probe source");

  probe.customSourceTexture = create("Tr2MeshArea");
  assert.throws(() => blue.traversal.Traverse(probe, () => {}), /not assignable to ITriTextureRes/);

  // And it maps ITr2TextureProvider (TriTextureRes_Blue.cpp:140), which a runtime texture parameter declares.
  const parameter = create("Tr2RuntimeTextureParameter");
  parameter.texture = create("TriTextureRes");
  const reached = [];
  blue.traversal.Traverse(parameter, object => { reached.push(object); });
  assert.equal(reached.includes(parameter.texture), true);

  // A class of ours that maps ITr2WorldTransformUpdater is held by a skinned object's member.
  class GraphPolicyUpdater
  {
    UpdateTransform() {}
  }
  be.define({ name: "GraphPolicyUpdater", interfaces: [ (blue.classes.GetClassRegistration("ITr2WorldTransformUpdater") ?? {}).type ?? null ] })(GraphPolicyUpdater);
  const skinned = create("Tr2SkinnedObject");
  skinned.worldTransformUpdater = new GraphPolicyUpdater();
  const walked = [];
  blue.traversal.Traverse(skinned, object => { walked.push(object); });
  assert.equal(walked.includes(skinned.worldTransformUpdater), true);
});

test("a member the class's own declaration dropped stays dropped, though a JS base declares it", () =>
{
  const light = create("EveSOFDataHullLightSetTexturedPointLight");
  const values = light.GetValues();
  assert.equal(Object.hasOwn(values, "lightColor"), false);
});

test("a live object is told OnModified once, with its changed NOTIFY members in order", () =>
{
  const transition = create("Tr2StateMachineTransition");
  const told = spy(transition);

  // Told in member-table order, which is Carbon's macro order: name, then condition
  // (Tr2StateMachineTransition_Blue.cpp:18-19), whatever order the values come in.
  transition.SetValues({ condition: "1", name: "first" });
  assert.deepEqual(told, [ [ "OnModified", [ "name", "condition" ] ] ]);

  told.length = 0;
  assert.equal(transition.SetValues({ condition: "1", name: "first" }), false);
  assert.deepEqual(told, [], "an equal member is not told");

  transition.SetValues({ name: "second" });
  assert.deepEqual(told, [ [ "OnModified", [ "name" ] ] ], "one change, one call");
});

test("a live IInitialize object is told OnModified and never initialised", () =>
{
  const parameter = create("TriFloatArrayParameter");
  const told = spy(parameter);

  parameter.SetValues({ name: "x" });
  assert.deepEqual(told, [ [ "OnModified", [ "name" ] ] ]);
});

test("a created IInitialize object is initialised once and not told of its members", () =>
{
  const ctor = (blue.classes.GetClassRegistration("Tr2FloatParameter") ?? {}).type ?? null;
  const told = withPrototypeSpy(ctor, [ "Initialize", "OnModified" ], () => ctor.from({ name: "x" }));

  assert.deepEqual(told, [ [ "Initialize", "x" ] ]);
});

test("a class with an Initialize method but no IInitialize mapping is not initialized", () =>
{
  const ctor = (blue.classes.GetClassRegistration("Tr2StateMachineTransition") ?? {}).type ?? null;
  const told = withPrototypeSpy(ctor, [ "Initialize" ], () => ctor.from({ name: "x" }));

  assert.deepEqual(told, []);
});

test("a fresh load still sends LOADFINISHED, which is how a mesh attaches its areas", () =>
{
  const Mesh = blue.classes.GetClassRegistration("Tr2Mesh").type;
  const events = [];
  const original = Mesh.prototype.OnListModified;

  Mesh.prototype.OnListModified = function(event, key, key2, value, list)
  {
    events.push(event & BLUELISTEVENT.BELIST_EVENTMASK);
    return original.call(this, event, key, key2, value, list);
  };

  try
  {
    const mesh = Mesh.from({ opaqueAreas: [ { _type: "Tr2MeshArea", name: "a" } ] }, { skipInitialize: true });
    assert.deepEqual(events, [ BLUELISTEVENT.BELIST_LOADFINISHED ], "DictReader.cpp:472-475");
    assert.equal(mesh.opaqueAreas.length, 1);
  }
  finally { Mesh.prototype.OnListModified = original; }
});

