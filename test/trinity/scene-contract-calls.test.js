import test from "node:test";
import assert from "node:assert/strict";
import { EveSpaceScene, EveComponentRegistry, EveChildPostProcessVolume, EveComponentType, Tr2LightManager, Tr2RenderContext, TriDevice, trinity } from "../../npm/dist/trinity/index.js";
import { mat4 } from "../../npm/dist/global/math/index.js";
import { vec3 } from "../../npm/dist/global/math/vec3.js";

test("scene picking without a supplied viewport reads the device viewport (TriDevice.cpp:1132-1135)", () =>
{
  const scene = new EveSpaceScene();
  const previous = trinity.device;
  trinity.device = new TriDevice();
  try
  {
    trinity.device.viewport = { x: 0, y: 0, width: 10, height: 10 };
    assert.ok(scene.PickInfinity(1, 1, mat4.create(), mat4.create(), null, vec3.create()));
  }
  finally
  {
    trinity.device = previous;
  }
  assert.ok(scene.PickInfinity(1, 1, mat4.create(), mat4.create(), { x: 0, y: 0, width: 10, height: 10 }, vec3.create()));
});

function lightManager()
{
  return Object.assign(new Tr2LightManager(), {
    SetShadowQuality() {}, Clear() {}, AdjustLightCutoff() {}, ResolveLightData() {}
  });
}

/** Runs `run` with `manager` as the process-wide light manager, then restores the previous one. */
function withLightManager(manager, run)
{
  const previous = Tr2LightManager._instance;
  Tr2LightManager._instance = manager;
  try
  {
    run();
  }
  finally
  {
    Tr2LightManager._instance = previous;
  }
}

for (const method of ["UpdatePostProcessAttributes", "BlendLightingOverrides", "GatherDynamicLights"])
{
  test(`${method} requires the scene's component registry`, () =>
  {
    const scene = new EveSpaceScene();
    scene.componentRegistry = null;
    withLightManager(lightManager(), () => assert.throws(() => scene[method](new Tr2RenderContext()), TypeError));
  });

  test(`${method} does not replace a missing component collection with an empty one`, () =>
  {
    const scene = new EveSpaceScene();
    scene.componentRegistry = new EveComponentRegistry();
    scene.componentRegistry.GetComponents = () => null;
    withLightManager(lightManager(), () => assert.throws(() => scene[method](new Tr2RenderContext()), TypeError));
  });
}

test("distortion rendering requires the batch map's accumulator", () =>
{
  const scene = new EveSpaceScene();
  assert.throws(() => scene.RenderDistortionBatches(new Map(), null, null, new Tr2RenderContext()), TypeError);
});

test("post-process owners must supply their attributes", () =>
{
  const scene = new EveSpaceScene();
  const owner = new EveChildPostProcessVolume();
  owner.GetPostProcessAttributes = () => null;
  scene.componentRegistry.RegisterComponent(EveComponentType.PostProcessOwner, owner);
  assert.throws(() => scene.UpdatePostProcessAttributes(), TypeError);
});

test("hidden scene branches skip registry work", () =>
{
  const scene = new EveSpaceScene();
  scene.display = false;
  scene.componentRegistry = null;
  assert.doesNotThrow(() => scene.UpdatePostProcessAttributes());
  assert.doesNotThrow(() => scene.BlendLightingOverrides());
  withLightManager(lightManager(), () => assert.doesNotThrow(() => scene.GatherDynamicLights(new Tr2RenderContext())));
});
