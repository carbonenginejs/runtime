import assert from "node:assert/strict";
import { test } from "node:test";
import { beMapMemberOffset } from "../../src/global/blueexposure/blueUtil.js";
import { VarEntry } from "../../src/global/blueexposure/VarEntry.js";

/** A row with the given key and element index, as the compile fills one. */
function row(key, index = -1)
{
  const entry = new VarEntry();
  entry.name = key;
  entry.key = key;
  entry.index = index;
  return entry;
}

test("a member row's holder is the object and its slot the row's key (BlueUtil.cpp:70-82)", () =>
{
  const object = { damping: 2 };
  const entry = row("damping");
  assert.ok(beMapMemberOffset(object, entry) === object, "the holder is the object");
  assert.equal(entry.slot, "damping");
  assert.equal(beMapMemberOffset(object, entry)[entry.slot], 2);
});

test("an element row's holder is the array member and its slot the element index", () =>
{
  const color = new Float32Array([ 0.25, 0.5, 0.75, 1 ]);
  const object = { color };
  const entry = row("color", 2);
  assert.ok(beMapMemberOffset(object, entry) === color, "the holder is the array member");
  assert.equal(entry.slot, 2);
  beMapMemberOffset(object, entry)[entry.slot] = 0.125;
  assert.equal(color[2], 0.125);
});
