import assert from "node:assert/strict";
import { test } from "node:test";
import { exposure as be } from "../../src/global/blueexposure/be.js";
import { meta, type } from "../../src/blue/schema/index.js";
import { BlueMemberIterator } from "../../src/global/blueexposure/BlueMemberIterator.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";

class IteratorBase
{
  size = 1;
  label = "";
  hidden = 0;
}
meta.decorateField(IteratorBase, "size", type.float32);
meta.decorateField(IteratorBase, "label", type.string);
meta.decorateField(IteratorBase, "hidden", type.int32);
be.define({
  name: "BlueMemberIteratorTestBase",
  members: [
    [ be.ATTR, "size", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "label", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "hidden", be.READ ]
  ]
})(IteratorBase);

class IteratorChild extends IteratorBase
{
  speed = 0;
  size = 1;
}
meta.decorateField(IteratorChild, "speed", type.float32);
be.define({
  name: "BlueMemberIteratorTestChild",
  members: [
    [ be.ATTR, "speed", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "size", be.READWRITE | be.PERSIST ]
  ],
  chainTo: IteratorBase
})(IteratorChild);

/** The rows a walk visits, by owner and name. */
function walk(iterator)
{
  const rows = [];
  for (; !iterator.Eof(); iterator.Next()) rows.push(`${iterator.Type().classId}.${iterator.Entry().name}`);
  return rows;
}

test("the class's own PERSIST rows, then each exposure parent's, a repeated name twice (BlueMemberIterator.cpp:77-118)", () =>
{
  assert.deepEqual(walk(new BlueMemberIterator(new IteratorChild())), [
    "BlueMemberIteratorTestChild.speed", "BlueMemberIteratorTestChild.size",
    "BlueMemberIteratorTestBase.size", "BlueMemberIteratorTestBase.label"
  ]);
  assert.deepEqual(walk(BlueMemberIterator.create__ClassInfo(ClassInfo.exposeToBlue(IteratorBase))), [
    "BlueMemberIteratorTestBase.size", "BlueMemberIteratorTestBase.label"
  ]);
});

test("Var gives the member's holder in the iterator's object or another; SkipEquals skips members equal to a spare's", () =>
{
  const object = new IteratorChild(), spare = new IteratorChild();
  object.size = 4;
  const iterator = new BlueMemberIterator(object);
  assert.ok(iterator.Var() === object, "Var is the iterator's object");
  assert.ok(iterator.Var(spare) === spare, "Var of another object is that object");

  assert.equal(iterator.SkipEquals(spare), 1, "speed equals the spare's");
  assert.equal(iterator.Entry().name, "size");
  assert.equal(iterator.SkipEquals(null), 0);
});

test("Reset__Object re-points one iterator at another object; Copy and create__Other take its place", () =>
{
  const iterator = new BlueMemberIterator(new IteratorChild());
  walk(iterator);
  assert.ok(iterator.Type() === ClassInfo.exposeToBlue(IteratorBase), "after a walk mType is the last parent");

  const base = new IteratorBase();
  assert.equal(iterator.Reset__Object(base), true);
  assert.ok(iterator.Var() === base, "Var is the new object");
  assert.equal(iterator.Entry().name, "size");

  iterator.Next();
  const copy = BlueMemberIterator.create__Other(iterator);
  assert.ok(copy.Entry() === iterator.Entry(), "the copy stands on the same row");
  assert.ok(copy.Var() === base, "the copy walks the same object");
});

test("an iterator with no object answers Var with null", () =>
{
  const iterator = BlueMemberIterator.create__ClassInfo(ClassInfo.exposeToBlue(IteratorChild));
  assert.ok(iterator.Var() === null, "no object, no holder");
});
