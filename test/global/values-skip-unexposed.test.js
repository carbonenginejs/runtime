import { DictReader } from "../../npm/dist/blue/formats/graph/DictReader.js";
import test from "node:test";
import assert from "node:assert/strict";
import { CjsSchema } from "../../npm/dist/blue/schema/index.js";
import * as CcpLog from "../../npm/dist/global/logging/ccpLog.js";
import { LogType } from "../../npm/dist/global/consts/ccpLog.js";
import "../../npm/dist/trinity/index.js";

/** Runs fn and returns the warnings it logged, as [ subtitle, message ]. */
function warningsOf(fn)
{
  const seen = [];
  const echo = (channel, type, userData, message) =>
  {
    if (type === LogType.LOGTYPE_WARN) seen.push([ userData && userData.subtitle, message ]);
  };
  CcpLog.RegisterLogEcho(echo, LogType.LOGTYPE_WARN);
  try { fn(); }
  finally { CcpLog.UnregisterLogEcho(echo); }
  return seen;
}

// A hull light as an older runtime's SOF wrote it: startTime, type and isDynamic are in no light's
// exposure (Tr2Light_Blue.cpp maps none), and the rest are Tr2PointLight's own rows.
const olderLight = { _type: "Tr2PointLight", startTime: 42.5, type: 1, isDynamic: false, flags: 9, radius: 4, boneIndex: 7, position: [ 1, 2, 3 ] };

test("the dictionary reader loads an older bag, skipping what the class does not expose with one warning each", () =>
{
  let lights;
  const warnings = warningsOf(() =>
  {
    lights = new DictReader().CreateObject({ _type: "EveShip2", lights: [ olderLight, { ...olderLight, radius: 5 } ] }).lights;
  });

  assert.equal(lights.length, 2);
  assert.equal(lights[0].radius, 4, "exposed rows still apply");
  assert.equal(lights[1].radius, 5);
  assert.equal(lights[0].boneIndex, 7);
  assert.deepEqual(Array.from(lights[0].position), [ 1, 2, 3 ]);
  assert.equal(lights[0].startTime === 42.5, false, "startTime is left to construction");

  // type is accepted: Tr2PointLight declares its own type field, outside Carbon's table.
  assert.deepEqual(warnings.map(([ subtitle ]) => subtitle), [ "values", "values" ], "once per attribute, on the values reader");
  for (const name of [ "startTime", "isDynamic" ])
  {
    assert.ok(warnings.some(([ , message ]) => message.includes(`'${name}'`) && message.includes("Tr2PointLight")), name);
  }
});

test("strict, the same bag fails the read, as Carbon's DictReader and BlackReader do", () =>
{
  assert.throws(() => new DictReader({ strict: true }).CreateObject(olderLight), /Invalid attribute: startTime/u);
});

test("a wrong-typed exposed member keeps its default, with one warning", () =>
{
  const defaultRadius = new (CjsSchema.getConstructor("Tr2PointLight"))().radius;
  let light;
  const warnings = warningsOf(() =>
  {
    light = new DictReader().CreateObject({ _type: "Tr2PointLight", radius: "far", boneIndex: 7 });
  });

  assert.equal(light.radius, defaultRadius);
  assert.equal(light.boneIndex, 7, "the other members still apply");
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0][0], "values");
  assert.ok(warnings[0][1].includes("Expected a float") && warnings[0][1].includes("'radius'") && warnings[0][1].includes("Tr2PointLight"), warnings[0][1]);

  // The default radius is 0, so a member that already holds a value shows it is skipped, not coerced to 0.
  CjsSchema.setValues(light, { radius: 4 });
  assert.throws(() => CjsSchema.setValues(light, { radius: "far" }), /Invalid value for graph member/);
  assert.equal(light.radius, 4);
});

test("strict, a wrong-typed member fails the read with Carbon's DictReader message", () =>
{
  assert.throws(() => new DictReader({ strict: true }).CreateObject({ _type: "Tr2PointLight", radius: "far" }), /radius[\s\S]*Expected a float/u);
});

test("graph construction rejects unknown or wrong-typed values", () =>
{
  assert.throws(() => CjsSchema.from("Tr2PointLight", olderLight), /Unknown graph member: Tr2PointLight.startTime/);
  assert.throws(() => CjsSchema.from("Tr2PointLight", { radius: "far" }), /Invalid value for graph member: Tr2PointLight.radius/);
});
