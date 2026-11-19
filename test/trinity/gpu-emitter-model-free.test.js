import { IRoot as ExposureRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CjsSchema } from "../../npm/dist/blue/schema/index.js";
import { CjsGraph } from "../../npm/dist/global/graph/CjsGraph.js";
import { mappedInterfaces } from "../../npm/dist/blue/compose/interface.js";
import { IInitialize, INotify } from "../../npm/dist/blue/index.js";
import { Tr2GpuSharedEmitter, Tr2GpuUniqueEmitter, ITr2GenericEmitter } from "../../npm/dist/trinity/index.js";

test("real pillar GPU emitter initializes and Setup hashes copied structs exactly once on CPU", () =>
{
  const values = JSON.parse(readFileSync(new URL("../support/gpuEmitterAsset.json", import.meta.url), "utf8")).object;
  const emitter = CjsGraph.from(values._type, values);
  assert.ok(emitter instanceof Tr2GpuUniqueEmitter);
  assert.equal(emitter.attractorStrength, -100);
  assert.notEqual(emitter._paramsHash, 0, "Initialize hashed the parameters");
  const control = CjsGraph.from(values._type, values, { initialize: false, notify: false });
  assert.equal(control._paramsHash, 0, "negative control: suppressed lifecycle leaves the parameters unhashed");
  const calls = [];
  const updateHash = emitter.UpdateHash;
  const generateID = emitter.GenerateID;
  emitter.UpdateHash = function () { calls.push("hash"); return updateHash.call(this); };
  emitter.GenerateID = function () { calls.push("id"); return generateID.call(this); };
  emitter.Setup(emitter.rate, { ...emitter._emitter, positionPrevious: [7, 8, 9] }, {
    ...emitter._params, attractorPosition: [1, 2, 3], attractorStrength: -125
  });
  assert.deepEqual(calls, ["hash", "id"]);
  assert.deepEqual(Array.from(emitter._emitter.positionPrevious), [7, 8, 9]);
  assert.deepEqual(Array.from(emitter._params.attractorPosition), [1, 2, 3]);
  assert.equal(emitter._params.attractorStrength, -125);
  emitter.OnModified();
  assert.deepEqual(calls, ["hash", "id", "hash", "id"],
    "negative control: the old extra settle hashes and generates identity twice");
  assert.equal("SetValues" in emitter, false);
  assert.deepEqual(mappedInterfaces(Tr2GpuSharedEmitter), new Set([ExposureRoot, Tr2GpuSharedEmitter, IInitialize, INotify, ITr2GenericEmitter]));
  assert.deepEqual(mappedInterfaces(Tr2GpuUniqueEmitter), new Set([ExposureRoot, Tr2GpuUniqueEmitter, Tr2GpuSharedEmitter, IInitialize, INotify, ITr2GenericEmitter]));
});
