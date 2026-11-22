import assert from "node:assert/strict";
import { test } from "node:test";
import { CjsSchema, type, meta } from "#schema";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { EDITFLAGS } from "../../src/global/consts/blue.js";
const { fieldRow, rowsOf } = classRows(ClassInfo, carbonTypeOfEntry);
const be = CjsSchema.exposure;


let serial = 0;

test("exposure rows record Blue flags without extra access permissions", () =>
{
  class Flags {}
  const bits = { read: be.READ, write: be.WRITE, readwrite: be.READWRITE, notify: be.NOTIFY, hidden: be.HIDDEN, persist: be.PERSIST,
    rpersist: be.RPERSIST, persistOnly: be.PERSISTONLY };
  for (const name of Object.keys(bits)) meta.decorateField(Flags, name, type.int32);
  meta.define(Flags, {
    name: "BlueEditFlagsProbe",
    members: Object.keys(bits).map(name => [ be.ATTR, name, bits[name] ])
  });
  // The row's access and serialization bits are the macro's, and nothing more.
  for (const name of Object.keys(bits))
  {
    assert.equal(fieldRow(Flags, name).flags & (EDITFLAGS.MODMASK | EDITFLAGS.SERMASK), bits[name], name);
  }
});

test("an enum member's row keeps the macro's flags; a class with no chain to its base has none of its rows", () =>
{
  class Base {}
  class Derived extends Base {}
  meta.decorateField(Base, "choice", type.int32, type.enum({ First: 1, Second: 2 }));
  meta.define(Base, { name: "EditEnumBase", members: [
    [ be.ATTR, "choice", be.PERSIST ]
  ] });
  meta.define(Derived, { name: "EditEnumDerived" });
  // The macro wrote PERSIST only: an enum type adds no edit bit to an exposed row.
  assert.equal(fieldRow(Base, "choice").flags & (EDITFLAGS.MODMASK | EDITFLAGS.SERMASK | EDITFLAGS.EDMASK), EDITFLAGS.PERSIST);
  // Derived declares no EXPOSURE_CHAINTO, so Carbon's table walk never reaches Base's rows.
  assert.deepEqual(rowsOf(Derived), []);
});

test("access and persistence flags retain independent meanings", () =>
{
  const Base = class {};
  class Record extends Base
  {
    stored = 0;
    legacy = 0;
    combined = 0;
    hidden = 0;
    computed = 7;
    writable = 0;
  }
  meta.decorateField(Record, "stored", type.int32);
  meta.decorateField(Record, "legacy", type.int32);
  meta.decorateField(Record, "combined", type.int32);
  meta.decorateField(Record, "hidden", type.int32);
  meta.decorateField(Record, "computed", type.int32);
  meta.decorateField(Record, "writable", type.int32);
  meta.define(Record, { name: `EditPersistenceProbe${serial++}`, members: [
    [ be.ATTR, "stored", be.PERSIST ],
    [ be.ATTR, "legacy", be.READ | be.RPERSIST ],
    [ be.ATTR, "combined", be.PERSIST | be.RPERSIST ],
    [ be.ATTR, "hidden", be.PERSISTONLY ],
    [ be.ATTR, "computed", be.READ ],
    [ be.ATTR, "writable", be.WRITE ]
  ] });
  const object = new Record();
  CjsGraph.set(object, { stored: 1, legacy: 2, combined: 3, hidden: 4, computed: 99, writable: 5 });
  assert.equal(object.legacy, 2);
  assert.equal(object.computed, 7);
  assert.equal(object.writable, 5);
  const saved = CjsGraph.get(object, { full: true, persistOnly: true });
  assert.deepEqual(saved, { stored: 1, combined: 3, hidden: 4 });
  // The existing unfiltered values view is not BluePyWrap property access.
  assert.equal(CjsGraph.get(object, { full: true, persistOnly: false }).legacy, 2);
  const copy = new Record();
  CjsGraph.set(copy, saved);
  assert.equal(copy.legacy, 0);
  assert.equal(copy.stored, 1);
});
