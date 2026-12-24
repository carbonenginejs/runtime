import assert from "node:assert/strict";
import test from "node:test";
import { meta, type } from "../../npm/dist/blue/exposure/index.js";
import { DictReader } from "../../npm/dist/blue/formats/graph/DictReader.js";
// Composes Blue: a list or member that takes an object claims it through the desMan.
import "../../npm/dist/blue/index.js";

// Carbon DictReader.cpp:80-99 keeps a raw local pointer, so a failed read ends nothing it made; only the
// successful read is checked here.
let sequence = 0;
const define = (Constructor, fields = {}) => {
  for (const [key, field] of Object.entries(fields)) meta.decorateField(Constructor, key, type.rootRef(field.type.className));
  const className = `ReleaseOnFailure${++sequence}`;
  meta.define(Constructor, { name: className, blue: true, members: Object.keys(fields).map(key => [meta.ATTR, key, meta.READWRITE | meta.PERSIST]) });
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

test("a successful read releases nothing", () => {
  const { Parent, targets, released } = defineGraph();
  const parent = new DictReader().CreateObject({ child: { target: {} } }, Parent);
  assert.ok(parent.child.target);
  assert.equal(targets.size, 1);
  assert.equal(released.length, 0);
});
