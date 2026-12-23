import assert from "node:assert/strict";
import test from "node:test";
import { parse } from "yaml";
import { meta, type } from "../../npm/dist/blue/exposure/index.js";
import { YamlWriter, blue } from "../../npm/dist/blue/index.js";
import { YamlReader } from "../../npm/dist/blue/formats/yaml/YamlReader.js";
import { GraphReader } from "../../npm/dist/blue/formats/graph/GraphReader.js";
import { GraphWriter } from "../../npm/dist/blue/formats/graph/GraphWriter.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { EDITFLAGS, VARTYPE } from "../../npm/dist/blue/exposure/consts/index.js";
import { ResourceHandlerMode } from "../../npm/dist/global/consts/resourceHandlerMode.js";
import { exposure as be } from "../../npm/dist/blue/exposure/be.js";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";

// Red reads and writes Carbon's own rows only, as Carbon's member table holds them: a member our class adds (a
// `meta.ATTR` row, an exposure with no macro) is left out. Graph, our values format, carries our rows too.

class BlueRowsOwner extends IRoot { carbon = 0; ours = 0; }
meta.decorateField(BlueRowsOwner, "carbon", type.int32);
meta.decorateField(BlueRowsOwner, "ours", type.int32);
meta.define(BlueRowsOwner, { name: "BlueRowsOnlyOwner", inherit: [ IRoot ], members: [
    [ be.ATTR, "carbon", 19 ],
    [ meta.ATTR, "ours", 19 ]
  ] });

const owner = () => Object.assign(new BlueRowsOwner(), { carbon: 3, ours: 4 });

const OURS = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER;

/**
 * The names a reader finds a row for (`GetEntry(name, PERSIST, mask)`), in walk order.
 * @param {object} info The class record.
 * @param {number} [mask] The rows' origins.
 * @returns {string[]} The names.
 */
const persistedNames = (info, mask = ClassInfo.RowMask.BLUE) => [ ...new Set(info.GetEntries(EDITFLAGS.PERSIST, mask).map(row => row.name)) ];

test("a Carbon exposure is a Blue row, ours is not", () =>
{
  const info = ClassInfo.exposeToBlue(BlueRowsOwner);
  assert.equal(info.GetEntry("carbon", EDITFLAGS.PERSIST).origin, ClassInfo.Origin.BLUE);
  assert.equal(info.GetEntry("ours", EDITFLAGS.PERSIST, OURS).origin, ClassInfo.Origin.BLUE_IMPOSTER);
  assert.deepEqual(persistedNames(info), [ "carbon" ]);
  assert.deepEqual(persistedNames(info, OURS), [ "carbon", "ours" ]);
});

test("the YAML writer writes Carbon's rows only, and the Graph writer ours too", () =>
{
  const written = parse(new YamlWriter().WriteObjectToString(owner()));
  assert.equal(written.carbon, 3);
  assert.equal("ours" in written, false);

  assert.equal(parse(new GraphWriter().WriteObjectToString(owner())).ours, 4);
});

test("the YAML reader finds Carbon's rows only, and the Graph reader ours too", () =>
{
  const text = "type: BlueRowsOnlyOwner\ncarbon: 5\nours: 6\n";
  const read = new YamlReader().CreateObjectFromString(text);
  assert.equal(read.carbon, 5);
  assert.equal(read.ours, 0, "our row is not one of Carbon's, so the file's value is not read into it");

  const all = new GraphReader().CreateObjectFromString("{\"_type\": \"BlueRowsOnlyOwner\", \"carbon\": 5, \"ours\": 6}");
  assert.deepEqual([ all.carbon, all.ours ], [ 5, 6 ]);
});

// A Carbon READ row (no PERSIST in its exposure) that our values path persists: our PERSIST row under the same name
// adds its flag to Carbon's row. Carbon neither finds nor writes it.
class BlueReadRowOwner extends IRoot { carbon = 0; readOnly = 0; }
meta.decorateField(BlueReadRowOwner, "carbon", type.int32);
meta.decorateField(BlueReadRowOwner, "readOnly", type.int32);
meta.define(BlueReadRowOwner, { name: "BlueRowsOnlyReadOwner", inherit: [ IRoot ], members: [
    [ be.ATTR, "carbon", 19 ],
    [ be.ATTR, "readOnly", 1 ],
    [ meta.ATTR, "readOnly", meta.PERSIST ]
  ] });

test("a Carbon row without Carbon's PERSIST is not Blue's, even when our values path persists it", () =>
{
  const info = ClassInfo.exposeToBlue(BlueReadRowOwner);
  assert.deepEqual(persistedNames(info), [ "carbon" ]);
  assert.deepEqual(persistedNames(info, OURS), [ "carbon", "readOnly" ]);

  const value = Object.assign(new BlueReadRowOwner(), { carbon: 3, readOnly: 4 });
  const written = parse(new YamlWriter().WriteObjectToString(value));
  assert.equal(written.carbon, 3);
  assert.equal("readOnly" in written, false);

  assert.equal(parse(new GraphWriter().WriteObjectToString(value)).readOnly, 4);
});

// A ported std::vector is ours (VARTYPE.STD_VECTOR): Graph writes and reads it through the row's JSON pair, its objects
// as the file's objects. Black and Red have no form for it.
class BlueVectorItem extends IRoot { value = 0; }
meta.decorateField(BlueVectorItem, "value", type.int32);
meta.define(BlueVectorItem, { name: "BlueRowsOnlyVectorItem", inherit: [ IRoot ], members: [
    [ be.ATTR, "value", 19 ]
  ] });
class BlueVectorOwner extends IRoot { items = []; numbers = []; }
meta.decorateField(BlueVectorOwner, "items", type.array("BlueRowsOnlyVectorItem"));
meta.decorateField(BlueVectorOwner, "numbers", type.array("uint32"));
meta.define(BlueVectorOwner, { name: "BlueRowsOnlyVectorOwner", inherit: [ IRoot ], members: [
    [ meta.ATTR, "items", 19 ],
    [ meta.ATTR, "numbers", 19 ]
  ] });

test("Graph writes and reads a std::vector of objects and one of values", () =>
{
  const info = ClassInfo.exposeToBlue(BlueVectorOwner);
  assert.equal(info.GetEntry("items", EDITFLAGS.PERSIST, OURS).type, VARTYPE.STD_VECTOR);
  assert.equal(info.GetEntry("numbers", EDITFLAGS.PERSIST, OURS).type, VARTYPE.STD_VECTOR);

  const read = new GraphReader().CreateObjectFromString("{\"_type\": \"BlueRowsOnlyVectorOwner\", \"items\": [{\"_type\": \"BlueRowsOnlyVectorItem\", \"value\": 2}, {\"_type\": \"BlueRowsOnlyVectorItem\", \"value\": 3}]}");
  assert.deepEqual(read.items.map(item => item.value), [ 2, 3 ]);

  assert.deepEqual(new GraphReader().CreateObjectFromString("{\"_type\": \"BlueRowsOnlyVectorOwner\", \"numbers\": [1, 2]}").numbers, [ 1, 2 ]);

  // The writer gives the same file back; an object met twice is an alias.
  const shared = read.items[0];
  read.items.push(shared);
  read.numbers = [ 7, 8 ];
  const written = JSON.parse(new GraphWriter().WriteObjectToString(read));
  assert.deepEqual(written.numbers, [ 7, 8 ]);
  assert.equal(written.items.length, 3);
  assert.deepEqual(written.items[2], { _ref: written.items[0]._id });
  const again = new GraphReader().CreateObjectFromString(JSON.stringify(written));
  assert.deepEqual(again.items.map(item => item.value), [ 2, 3, 2 ]);
  assert.equal(again.items[0], again.items[2], "the alias is the same object");
  assert.deepEqual(again.numbers, [ 7, 8 ]);
});

class BlueRowsChild extends IRoot { static resourceHandlerMode = ResourceHandlerMode.RESOURCE; }
meta.define(BlueRowsChild, { name: "BlueRowsOnlyChild", inherit: [ IRoot ] });

class BlueRowsParent extends IRoot { carbon = null; ours = null; }
meta.decorateField(BlueRowsParent, "carbon", type.rootRef("BlueRowsOnlyChild"));
meta.decorateField(BlueRowsParent, "ours", type.rootRef("BlueRowsOnlyChild"));
meta.define(BlueRowsParent, { name: "BlueRowsOnlyParent", inherit: [ IRoot ], members: [
    [ be.ATTR, "carbon", 3 ],
    [ meta.ATTR, "ours", 3 ]
  ] });

test("Blue's walk enters Carbon's rows only, ours when told to; GetResources, ours, walks both", () =>
{
  const parent = Object.assign(new BlueRowsParent(), { carbon: new BlueRowsChild(), ours: new BlueRowsChild() });
  const { BLUE, BLUE_IMPOSTER, CJS } = ClassInfo.RowMask;
  const children = mask =>
  {
    const found = [];
    blue.traversal.Traverse(parent, (child, holder) => { if (holder !== null) found.push(child); }, { mask });
    return found;
  };
  const blueChildren = [];
  blue.EnumerateChildren(parent, child => blueChildren.push(child));
  assert.deepEqual(blueChildren, [ parent.carbon ], "Blue's walk skips our BLUE_IMPOSTER row");
  assert.deepEqual(children(BLUE), [ parent.carbon ], "our walk reads Carbon's rows alone with the BLUE mask");
  assert.deepEqual(children(BLUE | BLUE_IMPOSTER), [ parent.carbon, parent.ours ]);
  assert.deepEqual(children(BLUE | BLUE_IMPOSTER | CJS), [ parent.carbon, parent.ours ], "every typed member, exposed or not");
  assert.deepEqual(blue.traversal.GetResources(parent, []).length, 2);
});
