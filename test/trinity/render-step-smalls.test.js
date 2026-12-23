import assert from "node:assert/strict";
import { test } from "node:test";

import {
  Tr2RenderNodeSprite2dScene,
  TriRenderStep,
  TriStepTestBlocking
} from "../../npm/dist/trinity/renderJob/index.js";

test("the blocking test step holds a job open until its flag clears", () =>
{
  const step = new TriStepTestBlocking();

  assert.equal(step.Execute(0, 0, null), TriRenderStep.Result.RS_IN_PROGRESS);

  step.inProgress = false;
  assert.equal(step.Execute(0, 0, null), TriRenderStep.Result.RS_OK);
});

test("the sprite scene node refuses to run without a destination or a scene", () =>
{
  const node = new Tr2RenderNodeSprite2dScene();

  assert.equal(node.Validate([], [], 0, 0), false, "no destination");

  node.scene = { id: "scene" };
  assert.equal(node.Validate([], [], 0, 0), false, "still no destination");
  assert.equal(node.Validate([ { width: 4, height: 4 } ], [], 0, 0), true);

  node.scene = null;
  assert.equal(node.Validate([ { width: 4, height: 4 } ], [], 0, 0), false, "no scene");
});

test("a background that cannot validate stops the node validating", () =>
{
  const node = new Tr2RenderNodeSprite2dScene();
  node.scene = { id: "scene" };

  const seen = [];
  node.background = {
    Validate(destinations, outputs)
    {
      seen.push({ destinations: destinations.length, outputs: outputs.length });
      return false;
    }
  };

  assert.equal(node.Validate([ { width: 4, height: 4 } ], [ "out" ], 1, 2), false);
  assert.deepEqual(seen, [ { destinations: 1, outputs: 0 } ],
    "the background validates against the same destinations but no outputs");
});

test("the node draws its background, then the scene into the first destination (Tr2RenderNodeSprite2dScene.cpp:28-39)", () =>
{
  const node = new Tr2RenderNodeSprite2dScene();
  const calls = [];
  const destinations = [ { id: "first" }, { id: "second" } ];
  const timer = { id: "timer" };
  node.background = {
    Execute(targets, outputs, realTime, simTime, rootTimer)
    {
      calls.push([ "background", targets, outputs.length, realTime, simTime, rootTimer ]);
    }
  };
  node.scene = {
    Update(realTime, simTime) { calls.push([ "update", realTime, simTime ]); },
    Render(context) { calls.push([ "render", context ]); }
  };
  const esm = {
    SetRenderTarget(slot, target) { calls.push([ "target", slot, target ]); },
    SetDepthStencilBuffer(depthStencil) { calls.push([ "depth", depthStencil ]); },
    SetFullScreenViewport() { calls.push([ "viewport" ]); }
  };
  const context = { GetEffectStateManager: () => esm };

  node.Execute(destinations, [ "out" ], 3, 4, timer, context);

  assert.deepEqual(calls, [
    [ "background", destinations, 0, 3, 4, timer ],
    [ "target", 0, destinations[0] ],
    [ "depth", null ],
    [ "viewport" ],
    [ "update", 3, 4 ],
    [ "render", context ]
  ]);
});
