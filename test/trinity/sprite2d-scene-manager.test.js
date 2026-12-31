import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../npm/dist/blue/index.js";
import { meta, type } from "../../npm/dist/blue/exposure/index.js";
import { ICjsGraphRoot } from "../../npm/dist/blue/exposure/graph/ICjsGraphRoot.js";
import { EveSpaceScene, Tr2Sprite2dScene, Tr2Sprite2dContainer, Tr2Sprite2d, TriCurveSet } from "../../npm/dist/trinity/index.js";

// A Sprite2D scene manages its own content: it is not in blue.scenes, so no walk enters it, and what it holds ends with
// it or, removed, at once.

await blue.desMan.Initialize(blue);

// An owned member, so its ending is not empty: released, it waits for a claims round.
class Released extends ICjsGraphRoot { held = null; }
meta.decorateField(Released, "held", type.object.ref(ICjsGraphRoot));
meta.define({ name: "Sprite2dSceneManagerTestReleased" })(Released);

test("building a sprite scene leaves the scene list unchanged", t =>
{
  const before = Array.from(blue.scenes);
  const scene = new Tr2Sprite2dScene();
  t.after(() => scene.Destruct());

  assert.deepEqual(Array.from(blue.scenes), before);
});

test("DestructItem ends a sprite child at once, with no claims round", t =>
{
  const scene = new Tr2Sprite2dScene();
  t.after(() => scene.Destruct());
  const container = new Tr2Sprite2dContainer(), inner = new Tr2Sprite2d(), nested = new Tr2Sprite2d();
  const background = new Tr2Sprite2d(), curveSet = new TriCurveSet();
  container.children.Append(inner);
  container.children.Append(nested);
  scene.children.Append(container);
  scene.background.Append(background);
  scene.curveSets.Append(curveSet);
  const pending = blue.desMan._pendingCount;

  container.children.DestructItem(nested);
  assert.equal(nested.IsDestructed(), true, "a container's child ends at once");

  scene.children.DestructItem(container);
  assert.equal(container.IsDestructed(), true, "the scene's child ends at once");
  assert.equal(inner.IsDestructed(), true, "and what it held ends with it");

  scene.background.DestructItem(background);
  scene.curveSets.DestructItem(curveSet);
  assert.equal(background.IsDestructed(), true);
  assert.equal(curveSet.IsDestructed(), true);
  assert.equal(blue.desMan._pendingCount, pending, "nothing waits for a claims round");
});

test("a claims round in a scene with label scenes walks only the 3D roots", t =>
{
  const space = new EveSpaceScene();
  const labels = [ new Tr2Sprite2dScene(), new Tr2Sprite2dScene(), new Tr2Sprite2dScene() ];
  t.after(() =>
  {
    for (const label of labels) label.Destruct();
    space.Destruct();
  });

  const walked = [];
  const run = blue.os.scheduler.Run;
  blue.os.scheduler.Run = function (plan, roots)
  {
    walked.push(...roots);
    return run.call(this, plan, roots);
  };
  t.after(() => { blue.os.scheduler.Run = run; });

  // The scheduler starts a claims round when its limits are due; the test starts one itself.
  blue.desMan.ReleaseListItem(new Released());
  blue.desMan.ProcessClaims();

  assert.equal(walked.includes(space), true, "the round walks the 3D scene");
  assert.deepEqual(walked.filter(root => root.constructor === Tr2Sprite2dScene), [], "and no label scene");
});
