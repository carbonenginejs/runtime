import { configureResourceManager } from "../../../support/configuredResMan.js";
import test from "node:test";
import assert from "node:assert/strict";

import { CjsCarbonEffectWriter } from "../../../../npm/dist/resource/format/carbonEffect/CjsCarbonEffectWriter.js";
import { buildSyntheticDescription, SYNTHETIC_PERMUTATIONS } from "../format/carbonEffectSynthetic.js";
import { BlueResMan } from "../../../../npm/dist/blue/index.js";
import { BeCallbackMan } from "../../../../npm/dist/blue/services/BlueCallbackMan.js";
import { Tr2EffectRes } from "../../../../npm/dist/trinity/shader/Tr2EffectRes.js";
import { EFFECT_TRANSLATORS, TRANSLATE_EFFECT_CALLBACK, TranslateEffect } from "../../../../npm/dist/resource/formats/effectTranslateCallbacks.js";
import { getWgslDeviceFeatures } from "../../../../npm/dist/resource/format/carbonEffect/wgslDeviceFeatures.js";
import "../../../support/frameLoop.js";

// Carbon runs a resource's DoLoad on resMan's background queue, which is
// BeCallbackMan. A translator BeCallbackMan's effect.translate job runs is
// named to it, so the load's translation and each later permutation's are its
// jobs. Node has no workers, so BeCallbackMan runs them in Update mode, on this
// thread, from the same module: a translator added to the job's table here is
// the one it runs.

/** A container whose four indices carry bodies labelled by `labels`. */
function container(labels)
{
  const writer = new CjsCarbonEffectWriter({ compilerVersion: [ 1, 2, 6, 0 ], sourceHash: "0123456789abcdef0123456789abcdef" });
  for (const axis of SYNTHETIC_PERMUTATIONS) writer.addPermutation(axis);
  labels.forEach((label, index) => writer.addBody(index, buildSyntheticDescription({ label })));
  return writer.toBytes();
}

const SHIPPED = container([ "S", "S", "S", "S" ]);
const calls = [];

/** A translator whose body for index 0 and 2 is "T" and for 1 and 3 is "P". */
class FakeTranslator
{
  static getID()
  {
    return "FakeTranslator";
  }

  static buildEffect(bytes, options)
  {
    const call = { bytes, options, result: null };
    calls.push(call);
    const skinned = options.permutation.some(option => option.name === "SKINNED" && option.value === "1");
    call.result = container(skinned ? [ "X", "P", "X", "P" ] : [ "T", "X", "T", "X" ]);
    return {
      bytes: call.result,
      metadata: { bodyIndex: skinned ? 1 : 0 },
      permutationGraph: { variants: [ 0, 1, 0, 1 ].map((body, permutationIndex) => ({ permutationIndex, bodyKey: `body${body}` })) }
    };
  }
}

EFFECT_TRANSLATORS.set(FakeTranslator.getID(), FakeTranslator);
Tr2EffectRes.CommitBackend({ source: "dx11", target: "webgpu", translator: FakeTranslator, translatorOptions: { budget: 7 } });

/**
 * Resolves once `check` answers true, polling while BeCallbackMan's Update runs.
 *
 * @param {() => boolean} check The condition.
 * @returns {Promise<void>}
 */
async function Until(check)
{
  for (let i = 0; i < 400 && !check(); ++i) await new Promise(resolve => setTimeout(resolve, 5));
  assert.ok(check(), "the job landed");
}

test("a source-tree container and its later permutations translate as BeCallbackMan's effect.translate jobs", async () =>
{
  const resourceManager = await configureResourceManager(new BlueResMan({ source: { Read: () => SHIPPED } }));
  assert.equal(BeCallbackMan.HasCallbackModule(TRANSLATE_EFFECT_CALLBACK), true, "the default configuration registers the job's module");

  const path = "res:/graphics/effect.dx11/managed/space/quad/quadv5.sm_hi";
  const resource = resourceManager.GetResource(path);
  await resourceManager.Ready(resource);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].options, { budget: 7, source: path, permutation: [] }, "the committed options travel with the job");
  // A translated container's bodies are read as carrying the target's backend block, which these synthetic ones
  // do not, so the test follows the readers rather than building shaders.
  assert.deepEqual(Array.from(resource.GetContainerBytes()), Array.from(calls[0].result), "the job's translation is what is read");
  assert.equal(resource._ReaderFor(2), resource._reader, "the load's body serves every index that shares it");

  assert.equal(resource._ReaderFor(1), null, "a later permutation is a job too, with no reader until it lands");
  assert.equal(resource._ReaderFor(1), null);
  await Until(() => resource._ReaderFor(1) !== null);
  assert.equal(calls.length, 2, "asking again while it was translating started no second job");
  assert.deepEqual(Array.from(resource._ReaderFor(1).bytes), Array.from(calls[1].result));
  assert.equal(resource._ReaderFor(3), resource._ReaderFor(1), "its body serves index 3 without another job");
});

test("the job runs its translator by id, with the device's features set where it runs", () =>
{
  calls.length = 0;
  const translated = TranslateEffect({
    translator: "FakeTranslator",
    input: SHIPPED,
    options: { source: "memory", permutation: [ { name: "SKINNED", value: "1" } ] },
    deviceFeatures: [ "shader-f16" ]
  });
  assert.deepEqual(translated.indices, [ 1, 3 ]);
  assert.deepEqual(getWgslDeviceFeatures(), [ "shader-f16" ]);
  assert.throws(() => TranslateEffect({ translator: "Missing", input: SHIPPED, options: {}, deviceFeatures: [] }), /no translator "Missing"/u);
});
