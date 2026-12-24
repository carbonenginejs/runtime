// blue.property / meta.property: Carbon's MAP_PROPERTY, MAP_PROPERTY_READONLY
// and MAP_PROPERTY_PERSISTED (blueexposure/include/BlueExposureMacrosPython.h:182-230).
// A VarEntry with no storage, the getter and setter, and flags fixed by the
// macro: READWRITE, READ, READWRITE | PERSIST.
import assert from "node:assert/strict";
import test from "node:test";
import { meta, type, be } from "../../npm/dist/blue/exposure/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";

import { classRows } from "../support/classRows.js";
import { blue } from "../../npm/dist/blue/index.js";
import { DictReader } from "../../npm/dist/blue/formats/graph/DictReader.js";
import { INotify } from "../../npm/dist/blue/exposure/interfaces/INotify.js";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";

import { BlackReader } from "../../npm/dist/blue/formats/black/BlackReader.js";

/** A file's root through BlackReader; throws its message when the read fails. */
function readBlack(bytes)
{
  const reader = new BlackReader();
  const root = reader.ReadFromStream(bytes);
  if (root === null) throw new Error(reader.GetErrorMessage());
  return root;
}
import { YamlReader } from "../../npm/dist/blue/formats/yaml/YamlReader.js";
import { EDITFLAGS } from "../../npm/dist/blue/exposure/consts/index.js";
const { propertyRows } = classRows(ClassInfo);

/** Carbon exposure rows (#be). */

/** BlueTypes.h EDITFLAGS: READ 0x1, WRITE 0x2, PERSIST 0x10. */
const READ = 0x1, WRITE = 0x2, PERSIST = 0x10;

class PropertyLeaf extends IRoot
{
  value = 0;
}
meta.decorateField(PropertyLeaf, "value", type.int32);
meta.define(PropertyLeaf, { name: "SchemaPropertyLeaf", inherit: [ IRoot ], interfaces: [ PropertyLeaf ], members: [
    [ be.ATTR, "value", 19 ]
  ] });

/** The property shape: Carbon's Get/Set methods, and accessors that only call them. */
class PropertyProbe extends IRoot
{
  _target = null;
  _scale = 1;
  _count = 3;
  calls = [];

  GetTarget() { this.calls.push("GetTarget"); return this._target; }
  SetTarget(target) { this.calls.push("SetTarget"); this._target = target; }
  GetScale() { this.calls.push("GetScale"); return this._scale; }
  SetScale(scale) { this.calls.push("SetScale"); this._scale = scale; }
  GetCount() { this.calls.push("GetCount"); return this._count; }

  get target() { return this.GetTarget(); }
  set target(value) { this.SetTarget(value); }
  get scale() { return this.GetScale(); }
  set scale(value) { this.SetScale(value); }
  get count() { return this.GetCount(); }
}
meta.decorateField(PropertyProbe, "target", type.rootRef("SchemaPropertyLeaf"));
meta.decorateField(PropertyProbe, "scale", type.float32);
meta.decorateField(PropertyProbe, "count", type.uint32);
meta.define(PropertyProbe, { name: "SchemaPropertyProbe", inherit: [ IRoot ], members: [
    [ be.PROP_PERSISTED, "target" ],
    [ be.PROP, "scale" ],
    [ meta.PROP_RO, "itemCount", "count" ]
  ] });

const property = name => propertyRows(PropertyProbe).find(entry => entry.name === name);

test("flags are derived: a pair is READWRITE, a getter alone READ, persisted adds PERSIST", () =>
{
  assert.equal(property("target").editFlags & (EDITFLAGS.MODMASK | EDITFLAGS.SERMASK), EDITFLAGS.READ | EDITFLAGS.WRITE | EDITFLAGS.PERSIST);
  assert.equal(property("scale").editFlags & (EDITFLAGS.MODMASK | EDITFLAGS.SERMASK), EDITFLAGS.READ | EDITFLAGS.WRITE);
  assert.equal(property("itemCount").editFlags & (EDITFLAGS.MODMASK | EDITFLAGS.SERMASK), EDITFLAGS.READ);
  assert.equal(property("itemCount").key, "count", "the exposed name defaults to the key and can differ");

  const [ , , members ] = blue.classes.GetTypeInfo(new PropertyProbe());
  assert.equal(members.target.editflags, READ | WRITE | PERSIST);
  assert.equal(members.scale.editflags, READ | WRITE);
  assert.equal(members.target.iid_name, "SchemaPropertyLeaf");
  // Our meta row is not Blue's: GetTypeInfo lists only Carbon's rows.
  assert.equal(members.itemCount, undefined);
  assert.equal(members.count, undefined);
});

test("the schema records the getter and setter, and blue stamps the row as Carbon's", () =>
{
  const descriptor = Object.getOwnPropertyDescriptor(PropertyProbe.prototype, "scale");
  assert.equal(property("scale").role, "property");
  assert.equal(property("scale").getProperty, descriptor.get);
  assert.equal(property("scale").setProperty, descriptor.set);
  assert.equal(property("itemCount").setProperty, null);
  assert.equal(property("scale").origin, ClassInfo.Origin.BLUE);
  assert.equal(property("itemCount").origin, ClassInfo.Origin.BLUE_IMPOSTER, "meta.PROP_RO is ours");
  assert.match(blue.classes.GetPersistedClassesReport(), /SchemaPropertyProbe:\n- {3}target:/);
});

test("values read and write a persisted property through its accessors and skip the others", () =>
{
  const probe = new PropertyProbe();
  probe._target = new PropertyLeaf();
  probe._target.value = 4;
  assert.deepEqual(blue.classes.graph.GetValues(probe, { skipGUIDs: true }), { _type: "SchemaPropertyProbe", target: { _type: "SchemaPropertyLeaf", value: 4 } });
  assert.ok(probe.calls.includes("GetTarget"));
  assert.ok(!probe.calls.includes("GetScale") && !probe.calls.includes("GetCount"));

  const fresh = new PropertyProbe();
  new DictReader().ReadIRoot(fresh, { target: { _type: "SchemaPropertyLeaf", value: 9 } });
  assert.equal(fresh._target.value, 9);
  assert.ok(fresh.calls.includes("SetTarget"));

  // DictReader::FindEntry matches a property only on PERSIST (DictReader.cpp:706).
  assert.throws(() => new DictReader().ReadIRoot(fresh, { scale: 2 }), /Invalid attribute/);
  assert.throws(() => new DictReader().ReadIRoot(fresh, { itemCount: 2 }), /Invalid attribute/);
  assert.equal(fresh._scale, 1);
});

test("Black reads a persisted property through its setter", () =>
{
  const fixture = new BlackFixture();
  const leaf = fixture.Object(2, "SchemaPropertyLeaf", [ [ "value", i32(7) ] ]);
  const bytes = fixture.Finish(fixture.Object(1, "SchemaPropertyProbe", [ [ "target", leaf ] ]));
  const probe = readBlack(bytes);
  assert.ok(probe instanceof PropertyProbe);
  assert.equal(probe._target.value, 7);
  assert.ok(probe.calls.includes("SetTarget"));

  const scale = new BlackFixture();
  const unpersisted = scale.Finish(scale.Object(1, "SchemaPropertyProbe", [ [ "scale", f32(2) ] ]));
  assert.throws(() => readBlack(unpersisted), /scale/);
});

test("Red reads a persisted property through its setter", () =>
{
  const red = "type: SchemaPropertyProbe\ntarget:\n  type: SchemaPropertyLeaf\n  value: 5\n";
  const probe = new YamlReader().CreateObjectFromString(red);
  assert.ok(probe instanceof PropertyProbe);
  assert.equal(probe._target.value, 5);
  assert.ok(probe.calls.includes("SetTarget"));
});

test("graph round-trips only the persisted property, through its accessors", () =>
{
  const probe = new PropertyProbe();
  probe._target = new PropertyLeaf();
  probe._target.value = 6;
  probe._scale = 3;
  const wire = blue.classes.graph.GetValues(probe);
  assert.deepEqual(Object.keys(wire).sort(), [ "_type", "target" ]);
  const root = blue.classes.graph.ClassFrom(PropertyProbe, wire);
  assert.equal(root._target.value, 6);
  assert.equal(root._scale, 1);
  assert.ok(root.calls.includes("SetTarget"));
});

// An attribute written as a path accessor: Tr2SkinnedObject_Blue.cpp:49-51 maps
// MAP_ATTRIBUTE("highDetailModel", m_lod.m_highDetailProxy, READWRITE | PERSIST | NOTIFY),
// an offset into the embedded m_lod (Tr2SkinnedObject.h:218). It keeps its own flags,
// NOTIFY included, and every reader and writer goes through the accessors.
class AttributeLod { highDetailProxy = null; }
class AttributeOwner
{
  lod = new AttributeLod();
  modified = [];
  get highDetailModel() { return this.lod.highDetailProxy; }
  set highDetailModel(value) { this.lod.highDetailProxy = value; }
  OnModified(name) { this.modified.push(name); return true; }
}
meta.decorateField(AttributeOwner, "highDetailModel", type.rootRef("SchemaPropertyLeaf"));
meta.define(AttributeOwner, { name: "SchemaAttributeAccessorOwner", interfaces: [ INotify ], members: [
    [ be.ATTR, "highDetailModel", be.READWRITE | be.PERSIST | be.NOTIFY ]
  ] });

test("an attribute over an accessor path keeps its flags and is read and written through the accessor", () =>
{
  const declaration = propertyRows(AttributeOwner).find(entry => entry.name === "highDetailModel");
  assert.equal(declaration.property, undefined, "an attribute, not a property");
  assert.equal(declaration.editFlags & (EDITFLAGS.MODMASK | EDITFLAGS.SERMASK), EDITFLAGS.NOTIFY | EDITFLAGS.READ | EDITFLAGS.WRITE | EDITFLAGS.PERSIST);
  const [ , , members ] = blue.classes.GetTypeInfo(new AttributeOwner());
  assert.equal(members.highDetailModel.editflags, 0x1 | 0x2 | 0x4 | 0x10);

  // Values: written and read through the accessor, NOTIFY reaches OnModified.
  const owner = new AttributeOwner();
  owner.highDetailModel = new PropertyLeaf();
  owner.highDetailModel.value = 2;
  assert.deepEqual(blue.classes.graph.GetValues(owner, { skipGUIDs: true }), { _type: "SchemaAttributeAccessorOwner", highDetailModel: { _type: "SchemaPropertyLeaf", value: 2 } });
  const read = new AttributeOwner();
  new DictReader().ReadIRoot(read, { highDetailModel: { _type: "SchemaPropertyLeaf", value: 3 } });
  assert.equal(read.lod.highDetailProxy.value, 3);
  assert.deepEqual(read.modified, [ "highDetailModel" ]);

  // Black: through the setter, then NOTIFY (no IInitialize, BlackReader.cpp ReadMembers).
  const fixture = new BlackFixture();
  const leaf = fixture.Object(2, "SchemaPropertyLeaf", [ [ "value", i32(4) ] ]);
  const bytes = fixture.Finish(fixture.Object(1, "SchemaAttributeAccessorOwner", [ [ "highDetailModel", leaf ] ]));
  const black = readBlack(bytes);
  assert.equal(black.lod.highDetailProxy.value, 4);
  assert.deepEqual(black.modified, [ "highDetailModel" ]);

  // Red.
  const red = new YamlReader().CreateObjectFromString("type: SchemaAttributeAccessorOwner\nhighDetailModel:\n  type: SchemaPropertyLeaf\n  value: 5\n");
  assert.equal(red.lod.highDetailProxy.value, 5);

  // Graph round trip.
  const result = blue.classes.graph.ClassFrom(AttributeOwner, blue.classes.graph.GetValues(owner));
  assert.equal(result.lod.highDetailProxy.value, 2);

  // Copier: a member of non-zero size in Carbon, so it is copied (Copier.cpp:163-187).
  const copy = new AttributeOwner();
  assert.equal(blue.classes.CopyTo(owner, copy), copy);
  assert.equal(copy.lod.highDetailProxy.value, 2);
  assert.notEqual(copy.lod.highDetailProxy, owner.lod.highDetailProxy);
});

/** Minimal Black writer for one object graph (BlackReader.cpp string tables and object records). */
class BlackFixture
{
  strings = [];
  String(value)
  {
    let index = this.strings.indexOf(value);
    if (index === -1) { index = this.strings.length; this.strings.push(value); }
    return u16(index);
  }
  Object(id, kind, fields = [])
  {
    const parts = [ this.String(kind) ];
    for (const [ name, value ] of fields) parts.push(concat([ this.String(name), value ]));
    const body = concat(parts);
    return concat([ u32(id), u32(body.length), body ]);
  }
  Finish(root)
  {
    const narrow = [ u16(this.strings.length) ];
    for (const value of this.strings) narrow.push(concat([ new TextEncoder().encode(value), new Uint8Array(1) ]));
    const strings = concat(narrow), wide = u16(0);
    return concat([ u32(0xb1acf11e), u32(1), u32(strings.length), strings, u32(wide.length), wide, root ]);
  }
}

function concat(parts)
{
  const bytes = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  return bytes;
}
function u16(value) { const bytes = new Uint8Array(2); new DataView(bytes.buffer).setUint16(0, value, true); return bytes; }
function u32(value) { const bytes = new Uint8Array(4); new DataView(bytes.buffer).setUint32(0, value, true); return bytes; }
function i32(value) { const bytes = new Uint8Array(4); new DataView(bytes.buffer).setInt32(0, value, true); return bytes; }
function f32(value) { const bytes = new Uint8Array(4); new DataView(bytes.buffer).setFloat32(0, value, true); return bytes; }
