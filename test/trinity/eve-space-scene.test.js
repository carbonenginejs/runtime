import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { mat4 } from "../../npm/dist/global/math/mat4.js";
import { ITr2ControllerOwner } from "../../npm/dist/trinity/controllers/ITr2ControllerOwner.js";
import {
  EveChildMesh,
  EveChildModifierCameraOrientedRotationConstrained,
  EveComponentRegistry,
  EveEntity,
  IEveBallpark,
  EveSpaceObject2,
  EveSpaceScene,
  Tr2RenderContext
} from "../../npm/dist/trinity/index.js";
import { Tr2Renderer } from "../../npm/dist/trinity/core/Tr2Renderer.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../npm/dist/trinity/core/context/Tr2RenderContext.js";

const EPSILON = 1e-4;

/** EveSpaceScene.Update skips a second call in one recording frame (EveSpaceScene.cpp:472-479); a presented frame ends it. */
function NextFrame()
{
  Tr2RenderContext_GetMainThreadRenderContext().Present();
}


class TestBallpark extends IEveBallpark
{
  referencePoint = [100, 0, 0];

  GetReferencePoint(_time, out)
  {
    out[0] = this.referencePoint[0];
    out[1] = this.referencePoint[1];
    out[2] = this.referencePoint[2];
  }
}

/**
 * @param {number} actual
 * @param {number} expected
 * @param {string} message
 */
function assertClose(actual, expected, message)
{
  assert.ok(
    Math.abs(actual - expected) <= EPSILON,
    `${message}: expected ${expected}, got ${actual}`
  );
}

test("EveSpaceScene.Update stamps the scene-owned frame context", () =>
{
  const scene = new EveSpaceScene();

  scene.Update(0, 25_000_000);
  assert.equal(scene.updateContext.GetTime(), 25_000_000);
  assert.equal(scene.updateContext.GetDeltaT(), 0, "no deltaT on the first stamped frame");
  assert.equal(scene.updateTime, 25_000_000);

  NextFrame();
  scene.Update(0, 27_500_000);
  assert.equal(scene.updateContext.GetTime(), 27_500_000);
  assertClose(scene.updateContext.GetDeltaT(), 0.25, "deltaT from the second frame");

  // m_update guard: nothing advances when update is off.
  scene.update = false;
  NextFrame();
  scene.Update(0, 90_000_000);
  assert.equal(scene.updateContext.GetTime(), 27_500_000);
  assert.equal(scene.updateTime, 27_500_000);
});

test("EveSpaceScene.Update does nothing more on a second call in the same recording frame (cpp:472-479)", () =>
{
  const scene = new EveSpaceScene();
  let postProcessUpdates = 0;
  scene.UpdatePostProcessAttributes = () => postProcessUpdates++;

  NextFrame();
  scene.Update(0, 30_000_000);
  assert.equal(postProcessUpdates, 1);
  scene.Update(0, 32_500_000);
  assert.equal(scene.updateContext.GetTime(), 30_000_000, "the second call does not stamp the context");
  assert.equal(postProcessUpdates, 2, "but the post-process attributes are still refreshed");

  NextFrame();
  scene.Update(0, 32_500_000);
  assert.equal(scene.updateContext.GetTime(), 32_500_000);
});

test("EveSpaceScene script helpers preserve Carbon's direct scene contracts", () =>
{
  const scene = new EveSpaceScene();
  const clocks = [];
  scene.curveSets.push({
    Update__RealTimeSimTime(realTime, simTime)
    {
      clocks.push([realTime, simTime]);
    }
  });

  scene.UpdateScene(4.5);
  assert.deepEqual(clocks, [[4.5, 4.5]]);

  const debugPayload = { name: "post-process-debug" };
  scene.postProcessDebug = debugPayload;
  assert.equal(scene.GetPostProcessDebug(), debugPayload);
});

test("Eve component registries retain Carbon's entity and component indices", () =>
{
  class RenderableEntity extends EveEntity
  {
    RegisterComponents()
    {
      this.registry.RegisterComponent("Renderable", this);
    }
  }

  const registry = new EveComponentRegistry();
  const first = new RenderableEntity();
  const second = new RenderableEntity();
  first.Register(registry);
  second.Register(registry);

  assert.deepEqual(registry.GetComponentInfo(), [["Renderable", 2]]);
  assert.deepEqual(registry.GetComponents("Renderable"), [first, second]);

  first.UnRegister(registry);
  assert.deepEqual(registry.GetComponents("Renderable"), [second]);
  assert.equal(second.indexInRegistry, 0);

  registry.Clear();
  assert.equal(second.IsInRegistry(), false);
  assert.equal(second.indexInRegistry, -1);
});

test("EveSpaceScene re-registers Carbon entities through its owned registry", () =>
{
  class SceneEntity extends EveEntity
  {
    RegisterComponents()
    {
      this.registry.RegisterComponent("SceneEntity", this);
    }
  }

  const scene = new EveSpaceScene();
  const entity = new SceneEntity();
  entity.Register(scene.componentRegistry);
  scene.objects.push(entity);

  scene.ReregisterEntities();
  assert.equal(entity.GetComponentRegistry(), scene.componentRegistry);
  assert.deepEqual(scene.componentRegistry.GetComponentInfo(), [["SceneEntity", 1]]);
});

test("EveSpaceScene.Update drives collections in Carbon's order and signatures", () =>
{
  const scene = new EveSpaceScene();
  const calls = [];

  scene.backgroundObjects.push({
    UpdateSyncronous(context)
    {
      calls.push(["background-sync", context]);
    },
    UpdateAsyncronous(context)
    {
      calls.push(["background-async", context]);
    }
  });
  scene.curveSets.push({
    Update__RealTimeSimTime(realTime, simTime)
    {
      calls.push(["curveSet", realTime, simTime]);
    }
  });
  scene.objects.push({
    UpdateSyncronous(context)
    {
      calls.push(["object-sync", context]);
    },
    UpdateAsyncronous(context)
    {
      calls.push(["object-async", context]);
    }
  });

  scene.Update(1.5, 3);

  assert.deepEqual(calls.map(call => call[0]), [
    "background-sync",
    "background-async",
    "curveSet",
    "object-sync",
    "object-async"
  ]);
  // Everyone receives the same scene-owned context instance.
  assert.equal(calls[0][1], scene.updateContext);
  assert.equal(calls[3][1], scene.updateContext);
  assert.equal(calls[4][1], scene.updateContext);
  // Curve sets get (realTime, simTime).
  assert.deepEqual(calls[2].slice(1), [1.5, 3]);
});

test("EveSpaceScene.Update tracks the origin and the sun direction", () =>
{
  const scene = new EveSpaceScene();

  scene.ballpark = new TestBallpark();
  scene.sunBall = {
    IsDestructed()
    {
      return false;
    },
    Update__Ticks(_time, out)
    {
      out[0] = 0;
      out[1] = 0;
      out[2] = 2;
    }
  };

  scene.Update(0, 1);
  // First stamped frame: origin adopted, no shift yet (Infinity sentinel).
  assert.deepEqual(Array.from(scene.updateContext.GetOrigin()), [100, 0, 0]);
  for (const [axis, value] of Array.from(scene.updateContext.GetOriginShift()).entries())
  {
    assertClose(value, 0, `first-frame originShift[${axis}]`);
  }
  // Sun direction = -Normalize(sun position). (Loose compare: negation
  // produces -0 on zero components.)
  assertClose(scene.sunDirection[0], 0, "sunDirection.x");
  assertClose(scene.sunDirection[1], 0, "sunDirection.y");
  assertClose(scene.sunDirection[2], -1, "sunDirection.z");

  scene.ballpark.referencePoint = [103, 0, 0];
  NextFrame();
  scene.Update(0, 2);
  // Second frame: shift = -(originNow - origin). (Loose zero compare: the
  // negation produces -0 on unchanged axes.)
  assert.deepEqual(Array.from(scene.updateContext.GetOrigin()), [103, 0, 0]);
  assertClose(scene.updateContext.GetOriginShift()[0], -3, "originShift.x");
  assertClose(scene.updateContext.GetOriginShift()[1], 0, "originShift.y");
  assertClose(scene.updateContext.GetOriginShift()[2], 0, "originShift.z");
});

test("EveSpaceScene.Update drives a camera modifier end to end via the stamped render context", () =>
{
  const scene = new EveSpaceScene();

  const object = new EveSpaceObject2();
  object.update = true;
  object.display = true;
  const mesh = new EveChildMesh();
  mesh.AddTransformModifier(new EveChildModifierCameraOrientedRotationConstrained());
  object.effectChildren.push(mesh);
  scene.objects.push(object);

  // Host/driver role: stamp the camera view onto the scene context's render
  // context (camera at +X, identity orientation).
  const renderContext = new Tr2RenderContext();
  Tr2Renderer.SetViewTransform(mat4.fromTranslation(mat4.create(), [-10, 0, 0]));

  scene.Update(0, 1);

  // The child mesh yawed so its local +Z faces the camera on +X - the context
  // threaded scene -> object -> child -> modifier.
  assertClose(mesh.worldTransform[8], 1, "scene-driven camera forward.x");
  assertClose(mesh.worldTransform[10], 0, "scene-driven camera forward.z");
});

test("object-level curve sets and overlays receive the context time as both clocks", () =>
{
  const scene = new EveSpaceScene();
  const object = new EveSpaceObject2();
  object.update = true;
  scene.objects.push(object);

  const calls = [];
  object.curveSets.push({
    Update__RealTimeSimTime(realTime, simTime)
    {
      calls.push(["curveSet", realTime, simTime]);
    }
  });
  // AN OVERLAY FAKE HAS TO BE A CONTROLLER OWNER. Carbon's EveMeshOverlayEffect
  // implements ITr2ControllerOwner, and EveSpaceObject2.SetControllerVariable
  // calls straight through to every overlay (cpp:4263). This was a bare literal
  // with Update alone, which only worked while the call site was hedged.
  class OverlayFake extends ITr2ControllerOwner
  {
    Update(realTime, simTime)
    {
      calls.push(["overlay", realTime, simTime]);
    }
  }

  object.overlayEffects.push(new OverlayFake());

  // Distinct clocks: scene realTime 7 s, simTime 3 s, in Blue ticks. Carbon passes
  // the CONTEXT time (simTime) as BOTH arguments to object-level curve sets and
  // overlay effects - the scene's realTime must not leak through. Times of a
  // second or more pass the curve LOD gate at an unspecified LOD
  // (EveSpaceObject2.cpp:562).
  scene.Update(7e7, 3e7);

  assert.deepEqual(calls, [
    ["overlay", 3e7, 3e7],
    ["curveSet", 3e7, 3e7]
  ]);
});

test("maintained EveSpaceScene replaces the generated fallback", () =>
{
  const generatedScene = new URL("../../src/trinity/generated/eve/scene/EveSpaceScene.js", import.meta.url);
  assert.equal(existsSync(generatedScene), false);

  const summary = JSON.parse(readFileSync(new URL("../../src/trinity/generated/summary.json", import.meta.url), "utf8"));
  const skipped = summary.skipped.filter(entry =>
    ["EveSpaceScene", "EveUpdateContext"].includes(entry.className)
  );
  assert.deepEqual(skipped.map(entry => entry.className).sort(), [
    "EveSpaceScene",
    "EveUpdateContext"
  ]);
  assert.equal(skipped.every(entry => entry.reason === "hand-maintained source exists"), true);
});

test("the scene passes its origin to the audio world after UpdateOrigin, only with a ballpark (trinity 6c8e8f3bb)", () =>
{
  const scene = new EveSpaceScene(), origins = [];
  scene._audioWorld = { SetSceneOrigin: (x, y, z) => origins.push([ x, y, z ]) };
  scene.UpdateAudioWorld();
  assert.deepEqual(origins, [], "no ballpark, no origin");

  scene.ballpark = new TestBallpark();
  NextFrame();
  scene.Update(0, 25_000_000);
  assert.deepEqual(origins, [ [ 100, 0, 0 ] ]);
});

test("without a registered AudWorld the scene keeps no audio world", () =>
{
  const scene = new EveSpaceScene();
  scene.ballpark = new TestBallpark();
  scene.UpdateAudioWorld();
  assert.equal(scene._audioWorld, null);
});
