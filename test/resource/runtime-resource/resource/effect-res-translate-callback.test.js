import { configureResourceManager } from "../../../support/configuredResMan.js";
import test from "node:test";
import assert from "node:assert/strict";

import { CjsCarbonEffectWriter } from "../../../../npm/dist/resource/format/carbonEffect/CjsCarbonEffectWriter.js";
import { buildSyntheticDescription, SYNTHETIC_PERMUTATIONS } from "../format/carbonEffectSynthetic.js";
import { BlueResMan } from "../../../../npm/dist/blue/index.js";
import { BeCallbackMan } from "../../../../npm/dist/blue/services/BlueCallbackMan.js";
import { Tr2EffectRes } from "../../../../npm/dist/trinity/shader/Tr2EffectRes.js";
import { EFFECT_TRANSLATORS, TranslateEffect } from "../../../../npm/dist/resource/shader/effectTranslateCallbacks.js";
import { TRANSLATE_EFFECT_CALLBACK } from "../../../../npm/dist/resource/shader/effectTranslateJob.js";
import { getWgslDeviceFeatures } from "../../../../npm/dist/resource/format/carbonEffect/wgslDeviceFeatures.js";
import "../../../support/frameLoop.js";

// Carbon runs a resource's DoLoad on resMan's background queue, which is
// BeCallbackMan. While BeCallbackMan's workers run, the load's translation and
// each later permutation's are its effect.translate jobs. Node has no workers,
// so these tests stand in for them: the effect resource is told the workers
// run, and a job runs the job module's TranslateEffect on a structured clone of
// its request and hands back a clone of the result, as a worker's message would.
// BeCallbackMan's other jobs, resMan's loads among them, run as they do.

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

/** A translator whose body for index 0 and 2 is "T" and for 1 and 3 is "P"; it refuses a path ending broken.sm_hi. */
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
    if (options.source.endsWith("broken.sm_hi")) throw new Error("unsupported synthetic shader instruction");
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

/** Jobs started and not yet landed; `Land` lands them. */
const held = [];

/**
 * BeCallbackMan as its workers would run the job: held until `Land`, then the
 * job module's callback on a clone of the request, its result cloned back.
 *
 * @param {import("node:test").TestContext} t The test.
 * @returns {void}
 */
function Workers(t)
{
  held.length = 0;
  t.after(() => { held.length = 0; });
  t.mock.method(Tr2EffectRes, "_TranslatesOnCallbackMan", () => true);
  const add = BeCallbackMan.Add__Name;
  t.mock.method(BeCallbackMan, "Add__Name", function (name, payload, ...rest)
  {
    if (name !== TRANSLATE_EFFECT_CALLBACK) return add.call(this, name, payload, ...rest);
    const request = structuredClone(payload);
    return new Promise((resolve, reject) => held.push(() =>
    {
      try { resolve(structuredClone(TranslateEffect(request))); }
      catch (error) { reject(error); }
    }));
  });
}

/** Lands every held job, then lets their continuations run. */
async function Land()
{
  for (const land of held.splice(0)) land();
  for (let i = 0; i < 5; ++i) await new Promise(resolve => setImmediate(resolve));
}

/**
 * Starts a load of `path`, lands its job, and waits for the load.
 *
 * @param {BlueResMan} resourceManager The manager.
 * @param {string} path The path.
 * @returns {Promise<{resource: Tr2EffectRes, error: *}>} The resource, and the load's error or null.
 */
async function Load(resourceManager, path)
{
  const resource = resourceManager.GetResource(path);
  const ready = resourceManager.Ready(resource).then(() => null, error => error);
  for (let i = 0; i < 400 && held.length === 0; ++i) await new Promise(resolve => setTimeout(resolve, 5));
  await Land();
  return { resource, error: await ready };
}

test("a source-tree container and its later permutations translate as BeCallbackMan's effect.translate jobs", async t =>
{
  Workers(t);
  calls.length = 0;
  const resourceManager = await configureResourceManager(new BlueResMan({ source: { Read: () => SHIPPED } }));
  assert.equal(BeCallbackMan.HasCallbackModule(TRANSLATE_EFFECT_CALLBACK), true, "the default configuration registers the job's module");

  const path = "res:/graphics/effect.dx11/managed/space/quad/quadv5.sm_hi";
  const { resource, error } = await Load(resourceManager, path);
  assert.equal(error, null);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].options, { budget: 7, source: path, permutation: [] }, "the committed options travel with the job");
  // A translated container's bodies are read as carrying the target's backend block, which these synthetic ones
  // do not, so the test follows the readers rather than building shaders.
  assert.deepEqual(Array.from(resource.GetContainerBytes()), Array.from(calls[0].result), "the job's translation is what is read");
  assert.equal(resource._ReaderFor(2), resource._reader, "the load's body serves every index that shares it");

  assert.equal(resource._ReaderFor(1), null, "a later permutation is a job too, with no reader until it lands");
  assert.equal(resource._ReaderFor(1), null);
  assert.equal(held.length, 1, "asking again while it translates starts no second job");
  const skinned = [ { name: "SKINNED", value: "1" }, { name: "DETAIL", value: "off" } ];
  assert.equal(resource.IsShaderTranslating(skinned), true, "its null shader is one not ready yet");
  assert.equal(resource.IsShaderTranslating([]), false);
  await Land();
  assert.equal(resource.IsShaderTranslating(skinned), false);
  assert.deepEqual(Array.from(resource._ReaderFor(1).bytes), Array.from(calls[1].result));
  assert.equal(resource._ReaderFor(3), resource._ReaderFor(1), "its body serves index 3 without another job");
});

test("a failed load job fails the load, and a permutation that lands after a release notifies nothing", async t =>
{
  Workers(t);
  const resourceManager = await configureResourceManager(new BlueResMan({ source: { Read: () => SHIPPED } }));

  const broken = await Load(resourceManager, "res:/graphics/effect.dx11/managed/space/quad/broken.sm_hi");
  assert.match(String(broken.error), /unsupported synthetic shader instruction/u);
  assert.equal(broken.resource.IsGood(), false);

  const { resource } = await Load(resourceManager, "res:/graphics/effect.dx11/managed/space/quad/quadv5.sm_hi");
  let rebuilds = 0;
  t.mock.method(resource, "_NotifyRebuildCachedData", () => { rebuilds += 1; });
  assert.equal(resource._ReaderFor(1), null);
  resource.ReleaseResources();
  await Land();
  assert.equal(rebuilds, 0, "a released resource tells its targets when it is prepared again");
  assert.notEqual(resource._ReaderFor(1), null, "the translation is kept");
});

test("a load's translation installs nothing until the load adopts it", async t =>
{
  Workers(t);
  const resourceManager = await configureResourceManager(new BlueResMan({ source: { Read: () => SHIPPED } }));
  const { resource } = await Load(resourceManager, "res:/graphics/effect.dx11/managed/space/quad/quadv5.sm_hi");
  const installed = resource._translatePermutation;

  const pending = resource._TranslateOnLoad(SHIPPED, Tr2EffectRes.GetBackend(), null);
  await Land();
  const translation = await pending;
  assert.equal(resource._translatePermutation, installed, "the translator in place stays with its container");
  assert.deepEqual(translation.indices, [ 0, 2 ]);
  assert.equal(typeof translation.translate, "function");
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

test("without BeCallbackMan's workers the translation runs here, as before the job existed", async () =>
{
  calls.length = 0;
  const resourceManager = await configureResourceManager(new BlueResMan({ source: { Read: () => SHIPPED } }));
  assert.equal(BeCallbackMan.IsRunningOwnThreads(), false);
  const resource = resourceManager.GetResource("res:/graphics/effect.dx11/managed/space/quad/inline.sm_hi");
  await resourceManager.Ready(resource);
  assert.equal(calls.length, 1);
  assert.notEqual(resource._ReaderFor(1), null, "a later permutation translates at once");
  assert.equal(calls.length, 2);
});
