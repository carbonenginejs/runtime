import assert from "node:assert/strict";
import test from "node:test";
import { Tr2InteriorScene } from "../../npm/dist/character/index.js";
import { Tr2PrimitiveScene, ITr2PickableScene } from "../../npm/dist/trinity/index.js";

const { PICK_OBJECT, PICK_POSITION, PICK_UV } = ITr2PickableScene.PickComponent;

for (const [Scene, method, components, result] of [
  [Tr2InteriorScene, "PickObjectOnly", PICK_OBJECT, "object"],
  [Tr2InteriorScene, "PickObjectUV", PICK_UV, "uv"],
  [Tr2InteriorScene, "Pick", PICK_OBJECT | PICK_POSITION, "map"],
  [Tr2PrimitiveScene, "_PickObjectOnly", PICK_OBJECT, "object"],
  [Tr2PrimitiveScene, "PickPointAndObject", PICK_OBJECT | PICK_POSITION, "tuple"]
])
{
  test(`${Scene.name}.${method} awaits its picking base with the same scene and inputs`, async t =>
  {
    const scene = Object.create(Scene.prototype);
    const projection = {}, view = {}, viewport = {}, picked = {};
    const position = [1, 2, 3], uv = [0.25, 0.75];
    let finish;
    const pending = new Promise(resolve => { finish = resolve; });
    const calls = t.mock.method(ITr2PickableScene.prototype, "PickObject", async function (
      _context, x, y, receivedProjection, receivedView, receivedViewport, output)
    {
      assert.equal(this, scene);
      assert.deepEqual([x, y], [12, 34]);
      assert.equal(receivedProjection, projection);
      assert.equal(receivedView, view);
      assert.equal(receivedViewport, viewport);
      assert.equal(output.components, components);
      await pending;
      Object.assign(output, { object: picked, position, uv });
    });
    let completed = false;
    const operation = scene[method](12, 34, projection, view, viewport, components)
      .then(value => { completed = true; return value; });
    await Promise.resolve();
    assert.equal(calls.mock.callCount(), 1);
    assert.equal(completed, false, "the wrapper must await the picking result");
    finish();
    const actual = await operation;
    if (result === "object") assert.equal(actual, picked);
    else if (result === "uv") assert.equal(actual, uv);
    else if (result === "tuple") assert.deepEqual(actual, [picked, position]);
    else assert.deepEqual(actual, new Map([[PICK_OBJECT, picked], [PICK_POSITION, position]]));
  });
}
