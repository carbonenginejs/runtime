import { readEffectFixture } from "../support/resourceFixtures.js";
// How often an effect builds its passes. Each build ends the pass set the last one made, so a build too many is
// a whole set of graph objects ended for nothing.
//
// Carbon's Initialize does not build (Tr2Effect.cpp:374-410). The resource builds: at once in AddNotifyTarget when it
// is already prepared (BlueAsyncRes.cpp:276-279), otherwise when its prepare finishes (BlueAsyncRes.cpp:167-170).
// OnModified initializes and then builds again (Tr2Effect.cpp:868-878).
//
// A permutation translated on demand is ours: when one lands the resource notifies every owner, and only the owner
// whose shader it changes rebuilds.
import assert from "node:assert/strict";
import test from "node:test";

import { CjsCarbonEffectWriter } from "../../npm/dist/resource/format/carbonEffect/CjsCarbonEffectWriter.js";
import { buildSyntheticDescription, SYNTHETIC_PERMUTATIONS } from "../resource/runtime-resource/format/carbonEffectSynthetic.js";
import { Tr2EffectRes } from "../../npm/dist/trinity/shader/Tr2EffectRes.js";
import { Tr2Effect } from "../../npm/dist/trinity/shader/Tr2Effect.js";
import { blue, BlueResMan } from "../../npm/dist/blue/index.js";

/** An authored path; the manager below answers every acquisition with the test's resource. */
const PATH = "res:/graphics/effect/managed/space/test.fx";

/** A container whose four permutation indices carry bodies labelled by `labels`; index 2 is the defaults. */
function container(labels)
{
  const writer = new CjsCarbonEffectWriter({ compilerVersion: [ 1, 2, 6, 0 ], sourceHash: "0123456789abcdef0123456789abcdef" });
  for (const axis of SYNTHETIC_PERMUTATIONS) writer.addPermutation(axis);
  labels.forEach((label, index) => writer.addBody(index, buildSyntheticDescription({ label })));
  return writer.toBytes();
}

const nameOf = shader => shader.effect.techniques[0].passes[0].stageInputs[0].constants[0].name;

/**
 * Installs a manager whose every acquisition answers `res`, prepared and good, for the length of a test.
 * @returns {Tr2Effect[]} The effects to end with the test.
 */
function serve(t, res)
{
  const previous = blue.resMan, effects = [];
  const manager = blue.resMan = new BlueResMan({ autoPurgePolicy: false });
  manager.GetResource = () => res;
  res._SetPrepared(true);
  res._SetGood(true);
  t.after(() =>
  {
    for (let i = 0; i < effects.length; i++) effects[i].Destruct();
    manager.Clear();
    blue.resMan = previous;
  });
  return effects;
}

/** A new effect on the authored path, with these options, ended with the test. */
function effectOn(effects, options = null)
{
  const effect = new Tr2Effect();
  if (options !== null) effect.options = options;
  effect.effectFilePath = PATH;
  effects.push(effect);
  return effect;
}

/** Counts an effect's pass builds: each RebuildCachedDataInternal runs _BuildParametersForPasses once. */
function countBuilds(effect)
{
  const counted = { builds: 0 };
  const build = effect._BuildParametersForPasses;
  effect._BuildParametersForPasses = function ()
  {
    counted.builds += 1;
    return build.call(this);
  };
  return counted;
}

test("Initialize on an effect whose resource is already prepared builds its passes once", t =>
{
  const res = readEffectFixture(new Tr2EffectRes(), container([ "U", "U", "D", "U" ]));
  const effect = effectOn(serve(t, res));
  const counted = countBuilds(effect);

  effect.Initialize();
  assert.equal(counted.builds, 1, "AddNotifyTarget builds; Initialize does not build again");
  assert.equal(nameOf(effect.shader), "DConstant");
  assert.equal(effect.parametersForPasses.length, effect.shader.GetEffect().techniques.length);
});

test("a permutation that lands rebuilds only the effect whose shader it changes", async t =>
{
  const res = readEffectFixture(new Tr2EffectRes(), container([ "U", "U", "D", "U" ]));
  // The loaded container carries index 2, the defaults; index 1 is translated on BeCallbackMan when first asked for.
  let land;
  res.SetPermutationTranslator(() => new Promise(resolve => { land = resolve; }), [ 2 ]);
  const effects = serve(t, res);
  const held = effectOn(effects);
  const waiting = effectOn(effects, [ { name: "SKINNED", value: "1" }, { name: "DETAIL", value: "off" } ]);
  held.Initialize();
  waiting.Initialize();
  assert.equal(nameOf(held.shader), "DConstant");
  assert.equal(waiting.shader, null, "its permutation is still translating");

  const technique = held.parametersForPasses[0], passCount = technique.passes.length;
  assert.ok(passCount > 0);
  const heldBuilds = countBuilds(held), waitingBuilds = countBuilds(waiting);

  land({ bytes: container([ "X", "T", "X", "X" ]), indices: [ 1 ] });
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(heldBuilds.builds, 0, "the permutation that landed is not the one this effect draws with");
  assert.equal(held.parametersForPasses[0], technique, "its pass set is kept, not ended and made again");
  assert.equal(technique.passes.length, passCount);
  assert.equal(waitingBuilds.builds, 1);
  assert.equal(nameOf(waiting.shader), "TConstant");
});

test("a reload rebuilds an effect whose shader came from the previous load", t =>
{
  const res = readEffectFixture(new Tr2EffectRes(), container([ "U", "U", "D", "U" ]));
  const effect = effectOn(serve(t, res));
  effect.Initialize();
  const previous = effect.shader;
  const counted = countBuilds(effect);

  // A new load and its prepare: no release reaches the effect first, so it still holds the old shader when the
  // prepare notifies.
  readEffectFixture(res, container([ "U", "U", "R", "U" ]));
  res._DoPrepare();
  res._NotifyRebuildCachedData();

  assert.equal(counted.builds, 1);
  assert.notEqual(effect.shader, previous);
  assert.equal(nameOf(effect.shader), "RConstant");
});

test("OnModified initializes and then rebuilds", t =>
{
  const res = readEffectFixture(new Tr2EffectRes(), container([ "U", "U", "D", "U" ]));
  const effect = effectOn(serve(t, res));
  const counted = countBuilds(effect);

  effect.OnModified("effectFilePath");
  assert.equal(counted.builds, 2, "AddNotifyTarget builds for the prepared resource, then OnModified builds again");
  assert.equal(nameOf(effect.shader), "DConstant");
});
