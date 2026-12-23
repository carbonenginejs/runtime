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
