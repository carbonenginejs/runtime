import assert from "node:assert/strict";
import test from "node:test";
import { Tr2Renderer } from "../../npm/dist/trinity/index.js";
import { Tr2EffectRes } from "../../npm/dist/trinity/shader/index.js";
import { TriGeometryRes } from "../../npm/dist/trinity/resources/index.js";

/** Sets one of the renderer's load switches for the test. */
function disable(t, name)
{
  const prior = Tr2Renderer[name];
  Tr2Renderer[name] = true;
  t.after(() => { Tr2Renderer[name] = prior; });
}

test("with effect loads disabled, Tr2EffectRes prepares nothing and answers true (Tr2EffectRes.cpp:344-347)", t =>
{
  const effect = new Tr2EffectRes();
  const initialize = t.mock.method(effect, "Initialize", function () { return this; });
  disable(t, "disableEffectLoad");
  assert.equal(effect._OnPrepareResources(), true);
  assert.equal(initialize.mock.callCount(), 0, "no load is started");

  Tr2Renderer.disableEffectLoad = false;
  assert.equal(effect._OnPrepareResources(), true);
  assert.equal(initialize.mock.callCount(), 1, "with the switch off, a resource neither good nor loading starts loading");
});

test("with geometry loads disabled, TriGeometryRes fails its prepare (TriGeometryRes.cpp:622-625)", t =>
{
  const geometry = new TriGeometryRes();
  geometry._cmfData = {};
  assert.equal(geometry._DoPrepare(), true, "loaded data prepares");
  disable(t, "disableGeometryLoad");
  assert.equal(geometry._DoPrepare(), false);
});
