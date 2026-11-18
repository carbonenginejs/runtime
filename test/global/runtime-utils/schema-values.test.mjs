import test from "node:test";
import assert from "node:assert/strict";
import { CjsSchema } from "../../../npm/dist/blue/schema/index.js";
import "../../../npm/dist/blue/values.js";
import { IInitialize } from "../../../npm/dist/blue/exposure/IInitialize.js";
import { Tr2ControllerFloatVariable } from "../../../npm/dist/trinity/index.js";

test("CjsSchema.setValues and getValues are the model transport, called through the schema", () =>
{
  const variable = new Tr2ControllerFloatVariable();
  const changed = CjsSchema.setValues(variable, { name: "throttle" });
  assert.equal(variable.name, "throttle");
  assert.ok(changed instanceof Set && changed.has("name"));

  const values = CjsSchema.getValues(variable);
  assert.equal(values.name, "throttle");
  const out = { kept: "caller" };
  assert.equal(CjsSchema.getValues(variable, out, { typeTags: true }), out);
  assert.equal(out.kept, "caller");
  assert.equal(out.name, "throttle");
  assert.equal(out._type, "Tr2ControllerFloatVariable");

  // Optional shared transport also works without instance shortcuts.
  const twin = new Tr2ControllerFloatVariable();
  assert.equal("SetValues" in twin, false);
  CjsSchema.setValues(twin, { name: "throttle" });
  assert.deepEqual(CjsSchema.getValues(twin), values);
});

test("CjsSchema.from resolves the class, applies values, and calls a mapped class-owned Initialize", () =>
{
  const built = CjsSchema.from("Tr2ControllerFloatVariable", { name: "built" });
  assert.ok(built instanceof Tr2ControllerFloatVariable);
  assert.equal(built.name, "built");
  assert.equal(CjsSchema.from("Tr2ControllerFloatVariable", { _type: null, name: "fallback" }).name, "fallback");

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
  const probe = CjsSchema.from("ProbeFromTarget", { name: "p" });
  assert.equal(probe.name, "p");
  assert.deepEqual(order, [["Initialize", "p"]], "populate first, Initialize once at the end");

  assert.throws(() => CjsSchema.from("NoSuchRegisteredClass", {}), /no class registered/);
});

test("a plain decorated class without a setter goes through the state-free transport", () =>
{
  // This used to assert a placeholder throw naming the facade migration. The
  // transport landed 2026-09-08, so the third arm answers instead.
  class Plain { n = 0; }
  CjsSchema.defineField(Plain, "n", "type", { kind: "int32" });
  CjsSchema.define(Plain, { name: "PlainStateFreeProbe" });

  const plain = new Plain();
  assert.equal(typeof plain.SetValues, "undefined", "the class carries neither method");
  assert.deepEqual([ ...CjsSchema.setValues(plain, { n: 7 }) ], []);
  assert.equal(plain.n, 0, "typed-only members are graph-walk-only");
  assert.deepEqual(CjsSchema.getValues(plain), {}, "typed-only members belong to walks, not values");

  // A values export requires a declared class; plain input belongs to from/set.
  assert.throws(() => CjsSchema.getValues({}), /no declared type|Unknown graph class/);
});

test("ordinary schema edits use Graph validation without legacy dirty state", () =>
{
  const variable = new Tr2ControllerFloatVariable();
  assert.deepEqual(CjsSchema.setValues(variable, { name: "edited" }), new Set([ "name" ]));
  assert.equal(variable.__state, undefined);
  assert.deepEqual(CjsSchema.setValues(variable, { name: "edited" }), new Set());
  assert.equal(CjsSchema.setValues(variable, { name: "edited" }, { returnBoolean: true }), false);
  assert.equal(CjsSchema.setValues(variable, { name: "changed" }, { returnBoolean: true }), true);
  assert.throws(() => CjsSchema.setValues(variable, { name: 42 }), /Invalid value for graph member/);
  assert.throws(() => CjsSchema.setValues(variable, { unknown: true }), /Unknown graph member/);
});

test("legacy list modes retain reader validation", () =>
{
  assert.throws(() => CjsSchema.setValues(new Tr2ControllerFloatVariable(), { name: "x" }, { lists: "invalid" }), /lists/);
});
