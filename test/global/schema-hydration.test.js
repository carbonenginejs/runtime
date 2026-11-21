import assert from "node:assert/strict";
import { test } from "node:test";

import { CjsSchema, meta } from "#schema";
import { getRegisteredClassName } from "../../src/global/blueexposure/className.js";
import { resolveHydrationAdapter } from "#schema/hydration";
import { YamlReader } from "../../src/blue/formats/yaml/YamlReader.js";
// The reader asks Blue's class registry (BeClasses) for each class, as Carbon's does; importing
// BlueClasses runs BlueClasses.initialize(), which installs it.
import "../../src/blue/exposure/BlueClasses.js";

// Declared classes without their own SetValues populate through the graph's set.
// The reader supplies ctx.declared from class registration; undeclared caller
// classes retain raw assignment.

let next = 0;

function declareBaseless(persist = false)
{
  const className = `HydrationFixture${next++}`;
  const Fixture = class
  {
    position = new Float32Array([ 0, 0, 0 ]);
    derived = "computed";
  };

  Object.defineProperty(Fixture, "name", { value: className });
  CjsSchema.defineField(Fixture, "position", "type", { kind: "vec3" });
  if (persist)
  {
    CjsSchema.defineField(Fixture, "position", "exposure", { macro: "MAP_ATTRIBUTE", flags: 19 });
    CjsSchema.defineField(Fixture, "position", "edit", { persist: true, read: true, write: true });
  }
  CjsSchema.defineField(Fixture, "derived", "type", { kind: "string" });
  CjsSchema.defineField(Fixture, "derived", "exposure", { macro: "MAP_ATTRIBUTE", flags: 1 });
  CjsSchema.defineField(Fixture, "derived", "edit", { read: true });
  meta.define(Fixture, { name: className });
  return Fixture;
}

// What a raw Object.assign would have left behind instead.
function assertPopulatedThroughSchema(thing)
{
  assert.equal(thing.derived, "computed", "the writability gate refused a read-only field");
  assert.equal(thing.position instanceof Float32Array, true, "coerced into the declared vec3, not the raw array");
  assert.deepEqual(Array.from(thing.position), [ 1, 2, 3 ]);
}

test("a declared class with no SetValues populates through the graph", () =>
{
  const Fixture = declareBaseless(true);
  const thing = new Fixture();
  const before = thing.position;

  assert.equal(typeof thing.SetValues, "undefined");
  resolveHydrationAdapter().applyValues(thing, { position: [ 1, 2, 3 ], derived: "nope" }, { declared: true });

  assertPopulatedThroughSchema(thing);
  assert.equal(thing.position, before, "coerced in place, keeping the buffer");
  assert.throws(() => resolveHydrationAdapter().applyValues(thing, { stray: 1 }, { declared: true }), /Unknown graph member/);
  assert.equal(Object.hasOwn(thing, "stray"), false, "undeclared keys are not assigned");
});

test("a target the reader reports as undeclared keeps raw assignment", () =>
{
  const carrier = { _sourceClassName: "Unknown" };
  resolveHydrationAdapter().applyValues(carrier, { anything: [ 1, 2 ] }, {});
  assert.deepEqual(carrier, { _sourceClassName: "Unknown", anything: [ 1, 2 ] });
});

test("a class carrying SetValues is still called directly", () =>
{
  const Fixture = declareBaseless();
  const calls = [];
  Fixture.prototype.SetValues = function (values, options) { calls.push({ values, options }); };

  const options = { markDirty: false };
  resolveHydrationAdapter().applyValues(new Fixture(), { position: [ 1, 2, 3 ] }, { options, declared: true });
  assert.deepEqual(calls, [ { values: { position: [ 1, 2, 3 ] }, options } ]);
});

test("YamlReader uses persisted declarations without the hydration adapter", () =>
{
  const Fixture = declareBaseless(true);
  const root = new YamlReader().CreateObjectFromString(`type: ${getRegisteredClassName(Fixture)}\nposition: [1, 2, 3]\n`);
  assertPopulatedThroughSchema(root);
});

test("YamlReader requires a registered class instead of falling back to raw assignment", () =>
{
  assert.throws(() => new YamlReader().CreateObjectFromString("type: UnregisteredHydrationCaller\nlabel: kept\n"));
});
