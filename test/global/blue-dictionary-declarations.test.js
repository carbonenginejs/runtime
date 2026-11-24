import assert from "node:assert/strict";
import test from "node:test";
import { be } from "../../src/blue/schema/index.js";
import { meta, type } from "../../src/blue/schema/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
import { DictReader } from "../../src/blue/formats/graph/DictReader.js";
import { DictWriter } from "../../src/blue/formats/graph/DictWriter.js";
import { INotify } from "../../src/blue/exposure/INotify.js";

const { propertyRows } = classRows(ClassInfo, carbonTypeOfEntry);

let sequence = 0;
const identity = () => `DictionaryDeclarations${++sequence}`;
// Types each key int32: a key no row maps is an unexposed (CJS) row under its own name.
const int32 = (Constructor, ...keys) => { for (const key of keys) meta.decorateField(Constructor, key, type.int32); };
// Strict: an attribute the class does not expose fails the read, as Carbon's DictReader does.
const read = (target, values, notify = null) => new DictReader().ReadIRoot(target, values);
const write = (target, options = {}) => new DictWriter().WriteObject(target, {}, options);
// The reader tells a notify target only through a cast to INotify (Carbon DictReader.cpp:162-168).
const notifier = calls =>
{
  class Notifier { OnModified(name) { calls.push(name); return true; } }
  meta.define(Notifier, { name: identity(), interfaces: [ INotify ] });
  return new Notifier();
};

// A MAP_PROPERTY row has no storage (BlueExposureMacrosPython.h:182-230), so no index.
test("a property row has no storage index", () => {
  class IndexedLive {
    items = [1, 2];
    get live() { return this.items; }
    set live(_) { assert.fail("not reached"); }
  }
  int32(IndexedLive, "live");
  meta.define(IndexedLive, { name: identity(), members: [ [ meta.PROP_PERSISTED, "second", "live" ] ] });
  assert.equal(propertyRows(IndexedLive)[0].index, -1);
});

