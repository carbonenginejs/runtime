import { DictReader } from "../../npm/dist/blue/formats/graph/DictReader.js";
import test from "node:test";
import assert from "node:assert/strict";
import { CjsGraph } from "../../npm/dist/global/graph/CjsGraph.js";
import "../../npm/dist/trinity/index.js";


// A hull light naming attributes Tr2PointLight does not expose: startTime, type and isDynamic are in no light's
// exposure (Tr2Light_Blue.cpp maps none), and the rest are Tr2PointLight's own rows.
const olderLight = { _type: "Tr2PointLight", startTime: 42.5, type: 1, isDynamic: false, flags: 9, radius: 4, boneIndex: 7, position: [ 1, 2, 3 ] };

test("an attribute the class does not expose fails the read, as Carbon's DictReader and BlackReader do", () =>
{
  assert.throws(() => new DictReader().CreateObject(olderLight), /Invalid attribute: startTime/u);
});

test("a wrong-typed member fails the read with Carbon's DictReader message", () =>
{
  assert.throws(() => new DictReader().CreateObject({ _type: "Tr2PointLight", radius: "far" }), /radius[\s\S]*Expected a float/u);
});

test("graph construction rejects unknown or wrong-typed values", () =>
{
  assert.throws(() => CjsGraph.from("Tr2PointLight", olderLight), /Unknown graph member: Tr2PointLight.startTime/);
  assert.throws(() => CjsGraph.from("Tr2PointLight", { radius: "far" }), /Invalid value for graph member: Tr2PointLight.radius/);
});
