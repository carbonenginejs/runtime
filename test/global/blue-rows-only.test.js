import assert from "node:assert/strict";
import test from "node:test";
import { parse } from "yaml";
import { meta, type } from "../../npm/dist/blue/schema/index.js";
import { YamlWriter, blue } from "../../npm/dist/blue/index.js";
import { GetResources } from "../../npm/dist/blue/getResources.js";
import { YamlReader } from "../../npm/dist/blue/formats/yaml/YamlReader.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { VARTYPE } from "../../npm/dist/global/consts/blue.js";
import { ResourceHandlerMode } from "../../npm/dist/global/consts/resourceHandlerMode.js";
import { exposure as be } from "../../npm/dist/global/blueexposure/be.js";

// Blue's file formats read and write Carbon's own rows only, as Carbon's member table holds them: a member our
// class adds (a `meta.ATTR` row, an exposure with no macro) is left out unless the caller turns that off.

class BlueRowsOwner { carbon = 0; ours = 0; }
meta.decorateField(BlueRowsOwner, "carbon", type.int32);
meta.decorateField(BlueRowsOwner, "ours", type.int32);
meta.define(BlueRowsOwner, { name: "BlueRowsOnlyOwner", members: [
    [ be.ATTR, "carbon", 19 ],
    [ meta.ATTR, "ours", 19 ]
  ] });

const owner = () => Object.assign(new BlueRowsOwner(), { carbon: 3, ours: 4 });

test("a Carbon exposure is a Blue row, ours is not", () =>
{
  const { entries, entriesWithOurs } = ClassInfo.exposeToBlue(BlueRowsOwner);
  assert.equal(entries.get("carbon").origin, ClassInfo.Origin.BLUE);
  assert.equal(entriesWithOurs.get("ours").origin, ClassInfo.Origin.BLUE_IMPOSTER);
  assert.deepEqual([ ...entries.keys() ], [ "carbon" ]);
  assert.deepEqual([ ...entriesWithOurs.keys() ], [ "carbon", "ours" ]);
});

test("the YAML writer writes Carbon's rows only, and ours when told to", () =>
{
  const written = parse(new YamlWriter().WriteObjectToString(owner()));
  assert.equal(written.carbon, 3);
  assert.equal("ours" in written, false);

  const writer = new YamlWriter();
  writer.allowedOrigins = ClassInfo.valuesOrigins;
  assert.equal(parse(writer.WriteObjectToString(owner())).ours, 4);
});

test("the YAML reader finds Carbon's rows only, and ours when told to", () =>
{
  const text = "type: BlueRowsOnlyOwner\ncarbon: 5\nours: 6\n";
  const read = new YamlReader().CreateObjectFromString(text);
  assert.equal(read.carbon, 5);
  assert.equal(read.ours, 0, "our row is not one of Carbon's, so the file's value is not read into it");

  const reader = new YamlReader();
  reader.allowedOrigins = ClassInfo.valuesOrigins;
  const all = reader.CreateObjectFromString(text);
  assert.deepEqual([ all.carbon, all.ours ], [ 5, 6 ]);
});

// A Carbon READ row (no PERSIST in its exposure) that our values path persists: our PERSIST row under the same name
// adds its flag to Carbon's row. Carbon neither finds nor writes it.
class BlueReadRowOwner { carbon = 0; readOnly = 0; }
meta.decorateField(BlueReadRowOwner, "carbon", type.int32);
meta.decorateField(BlueReadRowOwner, "readOnly", type.int32);
meta.define(BlueReadRowOwner, { name: "BlueRowsOnlyReadOwner", members: [
    [ be.ATTR, "carbon", 19 ],
    [ be.ATTR, "readOnly", 1 ],
    [ meta.ATTR, "readOnly", meta.PERSIST ]
  ] });

test("a Carbon row without Carbon's PERSIST is not Blue's, even when our values path persists it", () =>
{
  const { entries, entriesWithOurs } = ClassInfo.exposeToBlue(BlueReadRowOwner);
  assert.deepEqual([ ...entries.keys() ], [ "carbon" ]);
  assert.deepEqual([ ...entriesWithOurs.keys() ], [ "carbon", "readOnly" ]);

  const value = Object.assign(new BlueReadRowOwner(), { carbon: 3, readOnly: 4 });
  const written = parse(new YamlWriter().WriteObjectToString(value));
  assert.equal(written.carbon, 3);
  assert.equal("readOnly" in written, false);

  const writer = new YamlWriter();
  writer.allowedOrigins = ClassInfo.valuesOrigins;
  assert.equal(parse(writer.WriteObjectToString(value)).readOnly, 4);
});

// A ported std::vector is ours (VARTYPE.STD_VECTOR): a reader told to read our rows reads one of objects, and a
// vector of values still has no Blue form.
class BlueVectorItem { value = 0; }
meta.decorateField(BlueVectorItem, "value", type.int32);
meta.define(BlueVectorItem, { name: "BlueRowsOnlyVectorItem", members: [
    [ be.ATTR, "value", 19 ]
  ] });
class BlueVectorOwner { items = []; numbers = []; }
meta.decorateField(BlueVectorOwner, "items", type.array("BlueRowsOnlyVectorItem"));
meta.decorateField(BlueVectorOwner, "numbers", type.array("uint32"));
meta.define(BlueVectorOwner, { name: "BlueRowsOnlyVectorOwner", members: [
    [ meta.ATTR, "items", 19 ],
    [ meta.ATTR, "numbers", 19 ]
  ] });

test("a reader told to read our rows reads a std::vector of objects, and refuses one of values", () =>
{
  const { entriesWithOurs } = ClassInfo.exposeToBlue(BlueVectorOwner);
  assert.equal(entriesWithOurs.get("items").type, VARTYPE.STD_VECTOR);
  assert.equal(entriesWithOurs.get("numbers").type, VARTYPE.STD_VECTOR);

  const reader = new YamlReader();
  reader.allowedOrigins = ClassInfo.valuesOrigins;
  const read = reader.CreateObjectFromString("type: BlueRowsOnlyVectorOwner\nitems:\n- {type: BlueRowsOnlyVectorItem, value: 2}\n- {type: BlueRowsOnlyVectorItem, value: 3}\n");
  assert.deepEqual(read.items.map(item => item.value), [ 2, 3 ]);

  const values = new YamlReader();
  values.allowedOrigins = ClassInfo.valuesOrigins;
  assert.throws(() => values.CreateObjectFromString("type: BlueRowsOnlyVectorOwner\nnumbers: [1, 2]\n"), { message: "Invalid attribute type: numbers" }, "Carbon's own message, unwrapped");
});

class BlueRowsChild { static resourceHandlerMode = ResourceHandlerMode.RESOURCE; }
meta.define(BlueRowsChild, { name: "BlueRowsOnlyChild" });

class BlueRowsParent { carbon = null; ours = null; }
meta.decorateField(BlueRowsParent, "carbon", type.rootRef("BlueRowsOnlyChild"));
meta.decorateField(BlueRowsParent, "ours", type.rootRef("BlueRowsOnlyChild"));
meta.define(BlueRowsParent, { name: "BlueRowsOnlyParent", members: [
    [ be.ATTR, "carbon", 3 ],
    [ meta.ATTR, "ours", 3 ]
  ] });

test("Blue's walk enters Carbon's rows only, ours when told to; GetResources, ours, walks both", () =>
{
  const parent = Object.assign(new BlueRowsParent(), { carbon: new BlueRowsChild(), ours: new BlueRowsChild() });
  const children = (allowedOrigins) =>
  {
    const found = [];
    blue.EnumerateChildren(parent, child => found.push(child), allowedOrigins);
    return found;
  };
  assert.deepEqual(children(undefined), [ parent.carbon ]);
  assert.deepEqual(children([ ClassInfo.Origin.BLUE ]), [ parent.carbon ]);
  assert.deepEqual(children(ClassInfo.valuesOrigins), [ parent.carbon, parent.ours ]);
  assert.deepEqual(children(ClassInfo.typedOrigins), [ parent.carbon, parent.ours ], "every typed member, exposed or not");
  assert.deepEqual(GetResources(parent, []).length, 2);
  // The old boolean is refused, not read as Carbon's rows: allowedOrigins is an array of ClassInfo.Origin.
  assert.throws(() => children(false), /allowedOrigins must be an array/);
});
