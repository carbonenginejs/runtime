import assert from "node:assert/strict";
import { test } from "node:test";

import { meta, be, type } from "#schema";
import { getRegisteredClassName } from "../../src/global/blueexposure/className.js";
import { YamlReader } from "../../src/blue/formats/yaml/YamlReader.js";
// The reader asks Blue's class registry (BeClasses) for each class, as Carbon's does; importing
// BlueClasses runs BlueClasses.initialize(), which installs it.
import "../../src/blue/exposure/BlueClasses.js";

// YamlReader populates a declared class through its persisted rows.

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
  meta.decorateField(Fixture, "position", type.vec3);
  meta.decorateField(Fixture, "derived", type.string);
  // Persisted: a READWRITE | PERSIST row on position; otherwise position is a typed field no row maps.
  const members = persist ? [ [ be.ATTR, "position", be.READWRITE | be.PERSIST ] ] : [];
  members.push([ be.ATTR, "derived", 1 ]);
  meta.define(Fixture, { name: className, members });
  return Fixture;
}

// What a raw Object.assign would have left behind instead.
function assertPopulatedThroughSchema(thing)
{
  assert.equal(thing.derived, "computed", "the writability gate refused a read-only field");
  assert.equal(thing.position instanceof Float32Array, true, "coerced into the declared vec3, not the raw array");
  assert.deepEqual(Array.from(thing.position), [ 1, 2, 3 ]);
}

test("YamlReader uses persisted declarations", () =>
{
  const Fixture = declareBaseless(true);
  const root = new YamlReader().CreateObjectFromString(`type: ${getRegisteredClassName(Fixture)}\nposition: [1, 2, 3]\n`);
  assertPopulatedThroughSchema(root);
});

test("YamlReader requires a registered class instead of falling back to raw assignment", () =>
{
  assert.throws(() => new YamlReader().CreateObjectFromString("type: UnregisteredHydrationCaller\nlabel: kept\n"));
});
