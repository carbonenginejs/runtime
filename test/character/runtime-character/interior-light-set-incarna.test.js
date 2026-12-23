import assert from "node:assert/strict";
import { test } from "node:test";
import { Tr2InteriorLightSet, Tr2InteriorLightSource } from "../../../npm/dist/character/index.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";

test("Incarna AddInstancedLight appends a source and independent native transform value", () =>
{
  const set = new Tr2InteriorLightSet(), first = new Tr2InteriorLightSource(), second = new Tr2InteriorLightSource();
  const transform = mat4.create();
  transform[12] = 7;
  set.AddLight(first, [ 0, 0, 0 ]);
  set.AddInstancedLight(second, [ 100, 200, 300 ], transform);
  assert.equal(set.GetNumOfActiveLights(), 2);
  assert.equal(set._lightInstances[0].lightSource, first);
  const instance = set._lightInstances[1];
  assert.equal(instance.lightSource, second);
  assert.equal(instance.lightDataValid, false);
  assert.deepEqual(Array.from(instance.mirrorToWorldMatrix), Array.from(transform));
  assert.notEqual(instance.mirrorToWorldMatrix, transform);
  transform[12] = -2;
  assert.equal(instance.mirrorToWorldMatrix[12], 7);
  set.Clear();
  assert.equal(set.GetNumOfActiveLights(), 0);
});

test("Clear keeps the light records, which the next adds refill", () =>
{
  const set = new Tr2InteriorLightSet(), first = new Tr2InteriorLightSource(), second = new Tr2InteriorLightSource();
  set.AddInstancedLight(first, [ 0, 0, 0 ], mat4.create());
  const record = set._lightInstances[0];
  record.lightDataValid = true;
  set.Clear();
  set.AddLight(second, [ 0, 0, 0 ]);
  assert.equal(set.GetNumOfActiveLights(), 1);
  assert.equal(set._lightInstances[0], record, "the record is kept");
  assert.equal(record.lightSource, second);
  assert.equal(record.lightDataValid, false, "its data is populated again");
  assert.equal(record.mirrorToWorldMatrix, null, "a plain light has no mirror transform");
});
