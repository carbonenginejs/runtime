import assert from "node:assert/strict";
import test from "node:test";
import { meta, type } from "../../npm/dist/blue/schema/index.js";
import { DictReader } from "../../npm/dist/blue/formats/graph/DictReader.js";

// Desired failure cleanup retained for the deferred JavaScript destruction design.
// Carbon DictReader.cpp:80-83 uses a raw local pointer; it does not establish this unwind contract.
let sequence = 0;
const define = (Constructor, fields = {}) => {
  for (const [key, field] of Object.entries(fields)) meta.decorateField(Constructor, key, type.rootRef(field.type.className));
  const className = `ReleaseOnFailure${++sequence}`;
  meta.define(Constructor, { name: className, members: Object.keys(fields).map(key => [meta.ATTR, key, meta.READWRITE | meta.PERSIST]) });
  return className;
};

function defineGraph()
{
  const targets = new Set();
  const released = [];
  class Target
  {
    constructor() { targets.add(this); }
    Destruct() { targets.delete(this); released.push(this); }
  }
  const targetName = define(Target);
  class Child
  {
    target = null;
    nested = null;
    Destruct() { if (this.target) this.target.Destruct(); this.target = null; released.push(this); }
  }
  const childName = define(Child, {
    target: { type: { kind: "rootRef", className: targetName } },
    nested: { type: { kind: "rootRef", className: "IRoot" } }
  });
  class Parent
  {
    child = null;
    Destruct() { if (this.child) this.child.Destruct(); this.child = null; released.push(this); }
  }
  define(Parent, { child: { type: { kind: "rootRef", className: childName } } });
  return { Parent, targets, released };
}

for (const declarations of [true, false])
{
  test(`a child whose population throws is released before the error leaves (declarations: ${declarations})`, () => {
    const { Parent, targets, released } = defineGraph();
    const reader = new DictReader();
    // The child's `target` registers itself, then `nested` fails: a scalar
    // is not an object (IRootReader.cpp:229).
    assert.throws(() => reader.CreateObject({ child: { target: {}, nested: 7 } }, Parent), /Expected a dictionary/);
    assert.equal(targets.size, 0);
    // Target, then the unassigned child, then the parent that never held it.
    assert.equal(released.length, 3);
    assert.ok(released[2] instanceof Parent);
    assert.equal(released[2].child, null);
  });
}

test("a successful read releases nothing", () => {
  const { Parent, targets, released } = defineGraph();
  const parent = new DictReader().CreateObject({ child: { target: {} } }, Parent);
  assert.ok(parent.child.target);
  assert.equal(targets.size, 1);
  assert.equal(released.length, 0);
});
