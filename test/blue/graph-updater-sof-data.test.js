// The graph's `from` on real SOF data objects, as tools-core gives them in JSON (CJS_TOOLS_SERVER, default
// http://127.0.0.1:5510; CJS_CLIENT_BUILD, default tools-core's latest). Skips when tools-core is not running.
import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../npm/dist/blue/index.js";
import "../../npm/dist/sof/index.js";
import { getRegisteredConstructor } from "../../npm/dist/blue/exposure/registry.js";

const SERVER = process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510";

/**
 * The exact-build resource route base, or the reason to skip.
 *
 * @returns {Promise<{base: string}|{skip: string}>} The base or the skip reason.
 */
async function Resources()
{
  try
  {
    let build = process.env.CJS_CLIENT_BUILD;
    if (!build)
    {
      const answer = await fetch(`${SERVER}/eve/latest/build`, { signal: AbortSignal.timeout(10000) });
      if (!answer.ok) return { skip: `tools-core ${SERVER} answered ${answer.status} for the eve build` };
      build = (await answer.json()).builds.resources;
    }
    return { base: `${SERVER}/eve/${build}/resources/` };
  }
  catch (error)
  {
    return { skip: `SOF data needs tools-core at ${SERVER} (${error.message})` };
  }
}

const resources = await Resources();

/**
 * One SOF data file's object values, as tools-core's JSON gives them.
 *
 * @param {string} path The file's path under res:/.
 * @returns {Promise<object>} The values.
 */
async function Read(path)
{
  const answer = await fetch(`${resources.base}${path}?format=json`, { signal: AbortSignal.timeout(120000) });
  assert.equal(answer.ok, true, `${path}: HTTP ${answer.status}`);
  return (await answer.json()).object;
}

/**
 * Asserts that every value the expected values give is in the actual ones: each key of an object, each item of an
 * array, each number, string and boolean equal. A member the expected values leave out, which is at its default, is
 * not compared.
 *
 * @param {*} actual The object's values.
 * @param {*} expected The values it was made from.
 * @param {string} path Where in the values, for the message.
 */
function AssertContains(actual, expected, path)
{
  if (expected === null || typeof expected !== "object")
  {
    assert.equal(actual, expected, path);
    return;
  }
  assert.equal(actual !== null && typeof actual === "object", true, `${path} is not an object or array`);
  if (Array.isArray(expected))
  {
    assert.equal(actual.length, expected.length, `${path}.length`);
    for (let i = 0; i < expected.length; i++) AssertContains(actual[i], expected[i], `${path}[${i}]`);
    return;
  }
  for (const key of Object.keys(expected)) AssertContains(actual[key], expected[key], `${path}.${key}`);
}

test("from takes a faction's ATTR_INDEX rows by name: tools-core's amarrbase colour set, logo set and area materials", { skip: resources.skip ?? false, timeout: 120000 }, async () =>
{
  const values = await Read("dx9/model/spaceobjectfactory/factions/amarrbase.black");
  for (const key of [ "colorSet", "logoSet", "areaTypes" ]) assert.equal("Primary" in values[key], true, `${key} names its Primary element`);

  const faction = getRegisteredConstructor(values._type).from(values);
  AssertContains(blue.classes.graph.GetValues(faction, { skipGUIDs: true }), values, "faction");
});

test("from takes a hull's decal index buffers as tools-core gives them, their uint32 indices", { skip: resources.skip ?? false, timeout: 120000 }, async () =>
{
  const values = await Read("dx9/model/spaceobjectfactory/hulls/af1_t1.black");
  assert.equal(JSON.stringify(values).includes("\"EveSOFDataDecalIndexBuffer\""), true, "the hull holds decal index buffers");

  const hull = getRegisteredConstructor(values._type).from(values);
  AssertContains(blue.classes.graph.GetValues(hull, { skipGUIDs: true }), values, "hull");
});

test("a banner light holds the same float before and after full and sparse values", () =>
{
  const Light = getRegisteredConstructor("EveSOFDataHullBannerLight");
  const light = new Light();
  const graph = blue.classes.graph;
  // EveSOFData.cpp:700 initialises the float member in EveSOFData.h:890.
  const initial = Math.fround(0.3);
  assert.equal(light.innerRadiusMultiplier, initial);

  for (const skipDefaults of [ false, true ])
  {
    const values = graph.GetValues(light, { skipDefaults, skipGUIDs: true });
    assert.equal("innerRadiusMultiplier" in values, !skipDefaults);
    assert.equal(Light.from(values).innerRadiusMultiplier, initial);
    assert.equal(graph.SetValues(light, values), false);
  }

  assert.equal(graph.SetValues(light, { innerRadiusMultiplier: 0.4 }), true);
  assert.equal(light.innerRadiusMultiplier, Math.fround(0.4));
  assert.equal(graph.SetValues(light, { innerRadiusMultiplier: 0.4 }), false);

  // Within Carbon's AreEqual<FLOAT> tolerance, full values retain the edit and sparse values omit it.
  const next = Math.fround(initial + 2 ** -25);
  assert.equal(graph.SetValues(light, { innerRadiusMultiplier: next }), true);
  assert.equal(graph.GetValues(light).innerRadiusMultiplier, next);
  assert.equal("innerRadiusMultiplier" in graph.GetValues(light, { skipDefaults: true }), false);
});
