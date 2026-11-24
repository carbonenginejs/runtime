import assert from "node:assert/strict";
import test from "node:test";
import { be } from "../../npm/dist/blue/schema/index.js";
import { getRegisteredConstructor } from "../../npm/dist/global/blueexposure/registry.js";
import { meta, type } from "../../npm/dist/blue/schema/index.js";
import { DictReader } from "../../npm/dist/blue/formats/graph/DictReader.js";
import { IInitialize } from "../../npm/dist/blue/exposure/IInitialize.js";
import { INotify } from "../../npm/dist/blue/exposure/INotify.js";
import { BeObjectMetadata } from "../../npm/dist/blue/services/BlueObjectMetadata.js";
import { registerClass, unregisterClass } from "../../npm/dist/global/blueexposure/registry.js";

let sequence = 0;
const name = () => `DeclaredConstruction${++sequence}`;
// Strict: an attribute the class does not expose fails the read, as Carbon's DictReader does.
const reader = options => DictReader.convertOptionsToCarbon({ skipPersistedAttributesOnly: true });
// Each field takes its type decorators (one, or an array); `members` are the bag's rows.
const define = (Constructor, fields = {}, interfaces = [], members = []) => {
  for (const [ key, decorators ] of Object.entries(fields)) meta.decorateField(Constructor, key, ...[ decorators ].flat());
  const className = name();
  meta.define(Constructor, { name: className, interfaces, members });
  return className;
};
const ref = className => type.rootRef(className);

// DictReader::FindEntry matches a property only when PERSIST (DictReader.cpp:706).
test("declared lifecycle never reads an unrelated live property", () => {
  class Node { get unused() { assert.fail("unrelated getter"); } }
  define(Node, { unused: type.rootRef("IRoot") }, [], [ [ meta.PROP_RO, "unused" ] ]);
  assert.ok(reader().CreateObject({}, Node) instanceof Node);
  assert.ok(reader({ initialize: false }).CreateObject({}, Node) instanceof Node);
  class ReadOnly { get unused() { assert.fail("read-only getter"); } }
  define(ReadOnly, { unused: type.rootRef("IRoot") }, [], [ [ meta.PROP_RO, "unused" ] ]);
  assert.throws(() => reader().CreateObject({ unused: null }, ReadOnly), /Invalid attribute/);
});

// A map whose values are lists of objects has no row form (a row holds one item type), so no class declares one.
