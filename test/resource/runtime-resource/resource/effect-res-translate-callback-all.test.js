import { configureResourceManager } from "../../../support/configuredResMan.js";
import test from "node:test";
import assert from "node:assert/strict";

import { CjsCarbonEffectWriter } from "../../../../npm/dist/resource/format/carbonEffect/CjsCarbonEffectWriter.js";
import { buildSyntheticDescription, SYNTHETIC_PERMUTATIONS } from "../format/carbonEffectSynthetic.js";
import { BlueResMan } from "../../../../npm/dist/blue/index.js";
import { BeCallbackMan } from "../../../../npm/dist/blue/services/BlueCallbackMan.js";
import { Tr2EffectRes } from "../../../../npm/dist/trinity/shader/Tr2EffectRes.js";
import { EFFECT_TRANSLATORS, TranslateEffect } from "../../../../npm/dist/resource/shader/effectTranslateCallbacks.js";
import "../../../support/frameLoop.js";

// With `permutations: "all"` the load's one job translates every permutation,
// and the resource keeps no translator. BeCallbackMan's workers are stood in
// for as in effect-res-translate-callback.test.js; the commitment is
// process-wide, so this case has its own file.

/** A container whose four indices carry bodies labelled by `labels`. */
function container(labels)
{
  const writer = new CjsCarbonEffectWriter({ compilerVersion: [ 1, 2, 6, 0 ], sourceHash: "0123456789abcdef0123456789abcdef" });
  for (const axis of SYNTHETIC_PERMUTATIONS) writer.addPermutation(axis);
  labels.forEach((label, index) => writer.addBody(index, buildSyntheticDescription({ label })));
  return writer.toBytes();
}

const calls = [];
const TRANSLATED = container([ "A", "B", "C", "D" ]);

/** A translator that translates every permutation at once. */
class AllTranslator
{
  static getID()
  {
    return "AllTranslator";
  }

  static buildEffect(bytes, options)
  {
    calls.push(options);
    return { bytes: TRANSLATED };
  }
}

EFFECT_TRANSLATORS.set(AllTranslator.getID(), AllTranslator);
Tr2EffectRes.CommitBackend({ source: "dx11", target: "webgpu", translator: AllTranslator, permutations: "all" });

test("permutations \"all\" translates every body in the load's one job and keeps no translator", async t =>
{
  t.mock.method(Tr2EffectRes, "_TranslatesOnCallbackMan", () => true);
  const add = BeCallbackMan.Add__Name;
  t.mock.method(BeCallbackMan, "Add__Name", async function (name, payload, ...rest)
  {
    if (name !== "effect.translate") return add.call(this, name, payload, ...rest);
    return structuredClone(TranslateEffect(structuredClone(payload)));
  });
  const resourceManager = await configureResourceManager(new BlueResMan({ source: { Read: () => container([ "S", "S", "S", "S" ]) } }));

  const path = "res:/graphics/effect.dx11/managed/space/quad/quadv5.sm_hi";
  const resource = resourceManager.GetResource(path);
  await resourceManager.Ready(resource);
  assert.deepEqual(calls, [ { source: path, mode: "all" } ]);
  assert.equal(resource._translatePermutation, null);
  for (const index of [ 0, 1, 2, 3 ]) assert.equal(resource._ReaderFor(index), resource._reader);
  assert.deepEqual(Array.from(resource.GetContainerBytes()), Array.from(TRANSLATED));
});
