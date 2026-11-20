import test from "node:test";
import assert from "node:assert/strict";
import { CjsSchema, meta } from "../../../npm/dist/blue/schema/index.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { DictReader } from "../../../npm/dist/blue/formats/graph/DictReader.js";
import { IInitialize } from "../../../npm/dist/blue/exposure/IInitialize.js";
import { Tr2ControllerFloatVariable } from "../../../npm/dist/trinity/index.js";

test("CjsGraph.set and get are the values doors", () =>
{
  const variable = new Tr2ControllerFloatVariable();
  const changed = CjsGraph.set(variable, { name: "throttle" });
  assert.equal(variable.name, "throttle");
  assert.ok(Object.hasOwn(changed, "name"));

  const values = CjsGraph.get(variable, { full: true, persistOnly: false });
  assert.equal(values.name, "throttle");
  const tagged = CjsGraph.get(variable, { full: true, persistOnly: false, typeTags: true });
  assert.equal(tagged.name, "throttle");
  assert.equal(tagged._type, "Tr2ControllerFloatVariable");

  // Optional shared transport also works without instance shortcuts.
  const twin = new Tr2ControllerFloatVariable();
  assert.equal("SetValues" in twin, false);
  CjsGraph.set(twin, { name: "throttle" });
  assert.deepEqual(CjsGraph.get(twin, { full: true, persistOnly: false }), values);
});

test("CjsGraph.from resolves the class, applies values, and calls a mapped class-owned Initialize", () =>
{
  const built = CjsGraph.from("Tr2ControllerFloatVariable", { name: "built" });
  assert.ok(built instanceof Tr2ControllerFloatVariable);
  assert.equal(built.name, "built");
  assert.equal(CjsGraph.from("Tr2ControllerFloatVariable", { _type: null, name: "fallback" }).name, "fallback");

  const order = [];
  class ProbeFromTarget
  {
    name = "";

    Initialize()
    {
      order.push(["Initialize", this.name]);
    }
  }
  CjsSchema.be.define(ProbeFromTarget, { name: "ProbeFromTarget", fields: [
    { name: "name", type: { kind: "string" }, exposure: { macro: "MAP_ATTRIBUTE", flags: 19 }, edit: { read: true, write: true, persist: true } }
  ] });
  CjsSchema.be.interface(IInitialize)(ProbeFromTarget);
  const probe = CjsGraph.from("ProbeFromTarget", { name: "p" });
  assert.equal(probe.name, "p");
  assert.deepEqual(order, [["Initialize", "p"]], "populate first, Initialize once at the end");

  assert.throws(() => CjsGraph.from("NoSuchRegisteredClass", {}), /Unknown graph class/);
});

test("a plain decorated class without a setter goes through the graph", () =>
{
  class Plain { n = 0; }
  CjsSchema.defineField(Plain, "n", "type", { kind: "int32" });
  meta.define(Plain, { name: "PlainStateFreeProbe" });

  const plain = new Plain();
  assert.equal(typeof plain.SetValues, "undefined", "the class carries neither method");
  assert.equal(CjsGraph.set(plain, { n: 7 }), false);
  assert.equal(plain.n, 0, "typed-only members are graph-walk-only");
  assert.deepEqual(CjsGraph.get(plain, { full: true, persistOnly: false }), {}, "typed-only members belong to walks, not values");

  // A values export requires a declared class; plain input belongs to from/set.
  assert.throws(() => CjsGraph.get({}, { full: true, persistOnly: false }), /no declared type|Unknown graph class/);
});

test("ordinary schema edits use Graph validation without legacy dirty state", () =>
{
  const variable = new Tr2ControllerFloatVariable();
  assert.deepEqual(Object.keys(CjsGraph.set(variable, { name: "edited" })), [ "name" ]);
  assert.equal(variable.__state, undefined);
  assert.equal(CjsGraph.set(variable, { name: "edited" }), false);
  assert.equal((CjsGraph.set(variable, { name: "edited" }) !== false), false);
  assert.equal((CjsGraph.set(variable, { name: "changed" }) !== false), true);
  assert.throws(() => CjsGraph.set(variable, { name: 42 }), /Invalid value for graph member/);
  assert.throws(() => CjsGraph.set(variable, { unknown: true }), /Unknown graph member/);
});

test("legacy list modes retain reader validation", () =>
{
  assert.throws(() => new DictReader({ lists: "invalid" }).ReadInto(new Tr2ControllerFloatVariable(), { name: "x" }, null), /lists/);
});
