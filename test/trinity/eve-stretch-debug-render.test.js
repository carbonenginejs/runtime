// RenderDebugInfo ports of the stretches, the virtual camera and its system: each drives a fake ITr2DebugRenderer2 or
// records which children the renderer is handed to.
import assert from "node:assert/strict";
import test from "node:test";
import { mat4 } from "../../npm/dist/global/math/mat4.js";
import { vec3 } from "../../npm/dist/global/math/vec3.js";
import { ITr2DebugRenderable } from "../../npm/dist/blue/interfaces/ITr2DebugRenderable.js";
import { ITr2DebugRenderer2 } from "../../npm/dist/blue/interfaces/ITr2DebugRenderer2.js";
import { EveStretch, EveStretch2, EveStretch3, EveVirtualCamera, EveVirtualCameraSystem, EveShip2, EveSwarm, EveMissile, EveMissileWarhead, EveChildTurret, EveSpaceObject2, EveChildMesh, Tr2PointLight } from "../../npm/dist/trinity/index.js";
import { TriDebugFont } from "../../npm/dist/trinity/core/index.js";

/** A renderer recording each call as [method, ...args], typed arrays copied; `enabled` lists the options. */
function fakeRenderer(enabled, variants)
{
  const calls = [];
  const renderer = { calls, HasOption: (_owner, option) => enabled.includes(option) };
  for (const variant of variants)
  {
    renderer[variant] = (...args) => calls.push([ variant, ...args.map(arg => ArrayBuffer.isView(arg) ? Array.from(arg) : arg) ]);
  }
  return renderer;
}

/** A debug renderable that records the renderer it is handed, under a name. */
function renderable(calls, name)
{
  class Renderable extends ITr2DebugRenderable
  {
    RenderDebugInfo(renderer) { calls.push([ name, renderer ]); }
  }
  return new Renderable();
}

/** An object that is not a debug renderable; handing it the renderer fails. */
const plain = { RenderDebugInfo: () => assert.fail("not a debug renderable") };

test("EveStretch hands the renderer to the audio, then the stretch audio, when each is a debug renderable (cpp:593-604)", () =>
{
  const stretch = new EveStretch();
  const calls = [];
  const renderer = {};

  stretch.RenderDebugInfo(renderer);
  stretch.audio = plain;
  stretch.stretchAudio = plain;
  stretch.RenderDebugInfo(renderer);
  assert.deepEqual(calls, []);

  stretch.audio = renderable(calls, "audio");
  stretch.stretchAudio = renderable(calls, "stretchAudio");
  stretch.RenderDebugInfo(renderer);
  assert.deepEqual(calls, [ [ "audio", renderer ], [ "stretchAudio", renderer ] ]);
});

test("EveStretch3 draws nothing while hidden, else its renderable components and then its audio (cpp:859-882)", () =>
{
  const stretch = new EveStretch3();
  const calls = [];
  const renderer = {};
  stretch._sourceObject = renderable(calls, "source");
  stretch._destObject = plain;
  stretch._stretchObject = renderable(calls, "stretch");
  stretch.audio = renderable(calls, "audio");
  stretch.stretchAudio = renderable(calls, "stretchAudio");

  stretch.display = false;
  stretch.RenderDebugInfo(renderer);
  assert.deepEqual(calls, []);

  stretch.display = true;
  stretch.RenderDebugInfo(renderer);
  assert.deepEqual(calls.map(call => call[0]), [ "source", "stretch", "audio", "stretchAudio" ]);
  assert.ok(calls.every(call => call[1] === renderer));
});

test("EveStretch2 draws its bounds in source space and as the world box holding them, under its option (cpp:425-435)", () =>
{
  const stretch = new EveStretch2();
  stretch.boundingRadius = 2;
  stretch._source.set([ 0, 0, 0 ]);
  stretch._destination.set([ 0, 0, 5 ]);
  mat4.fromTranslation(stretch._sourceTransform, [ 10, 0, 0 ]);

  const off = fakeRenderer([], [ "DrawBox__Transform", "DrawBox__MinMax" ]);
  stretch.RenderDebugInfo(off);
  assert.deepEqual(off.calls, []);

  const renderer = fakeRenderer([ "Stretch bounds" ], [ "DrawBox__Transform", "DrawBox__MinMax" ]);
  stretch.RenderDebugInfo(renderer);

  const [ local, world ] = renderer.calls;
  assert.equal(local[0], "DrawBox__Transform");
  assert.equal(local[1].object, stretch);
  assert.deepEqual(local[2], Array.from(stretch._sourceTransform));
  assert.deepEqual(local.slice(3, 5), [ [ -2, -2, -2 ], [ 2, 2, 7 ] ]);
  assert.equal(local[5], ITr2DebugRenderer2.Effect.Wireframe);

  assert.equal(world[0], "DrawBox__MinMax");
  assert.equal(world[1].object, stretch);
  assert.deepEqual(world.slice(2, 4), [ [ 8, -2, -2 ], [ 12, 2, 7 ] ]);
  assert.equal(world[4], ITr2DebugRenderer2.Effect.Wireframe);
  assert.equal(world[5], local[6]);
  assert.equal(renderer.calls.length, 2);
});

test("the stretches and virtual cameras offer Carbon's debug options and forward to what they hold", () =>
{
  // EveVirtualCamera.cpp:402-405, EveVirtualCameraSystem.cpp:161-167, EveStretch.cpp:580-591, EveStretch2.cpp:420-423,
  // EveStretch3.cpp:837-857.
  const offering = name =>
  {
    class Offering extends ITr2DebugRenderable
    {
      GetDebugOptions(options) { options.add(name); }
    }
    return new Offering();
  };
  const optionsOf = object =>
  {
    const options = new Set();
    object.GetDebugOptions(options);
    return [ ...options ];
  };

  assert.deepEqual(optionsOf(new EveVirtualCamera()), [ "Virtual Cameras" ]);
  const system = new EveVirtualCameraSystem();
  system.cameras.push(new EveVirtualCamera());
  assert.deepEqual(optionsOf(system), [ "Virtual Cameras" ]);
  assert.deepEqual(optionsOf(new EveStretch2()), [ "Stretch bounds" ]);

  const stretch = new EveStretch();
  assert.deepEqual(optionsOf(stretch), [], "nothing without audio");
  stretch.audio = offering("audio");
  stretch.stretchAudio = offering("stretchAudio");
  assert.deepEqual(optionsOf(stretch), [ "audio", "stretchAudio" ]);

  const stretch3 = new EveStretch3();
  stretch3._sourceObject = offering("source");
  stretch3._destObject = plain;
  stretch3.audio = offering("audio");
  assert.deepEqual(optionsOf(stretch3), [ "Lights", "source", "audio" ], "a component that is not a debug renderable adds nothing");
});

test("EveVirtualCameraSystem hands the renderer to every camera (cpp:169-175)", () =>
{
  const system = new EveVirtualCameraSystem();
  const calls = [];
  const renderer = {};
  system.cameras.push({ RenderDebugInfo: r => calls.push([ "first", r ]) });
  system.cameras.push({ RenderDebugInfo: r => calls.push([ "second", r ]) });

  system.RenderDebugInfo(renderer);
  assert.deepEqual(calls, [ [ "first", renderer ], [ "second", renderer ] ]);
});

test("EveVirtualCamera draws its gizmo and point of interest under its option, sized by the anchor radius (cpp:407-433)", () =>
{
  const camera = new EveVirtualCamera();
  camera.name = "Cam";
  camera.position.set([ 0, 0, -50 ]);
  camera.pointOfInterest.set([ 0, 0, 0 ]);
  const variants = [ "DrawCylinder__TransformHeight", "DrawCone__TransformRadius", "DrawBox__Transform", "DrawText", "DrawSphere__CenterRadius" ];

  const off = fakeRenderer([], variants);
  camera.RenderDebugInfo(off);
  assert.deepEqual(off.calls, []);
  assert.equal(camera.positionAnchorRadius, 0);

  const renderer = fakeRenderer([ "Virtual Cameras" ], variants);
  camera.RenderDebugInfo(renderer);

  // No anchors: both radii are 1000, so the gizmo is 10 across (DEBUG_SCALAR 0.01).
  assert.equal(camera.positionAnchorRadius, 1000);
  assert.equal(camera._pointOfInterestAnchorRadius, 1000);
  const { Lit } = ITr2DebugRenderer2.Effect;
  const [ reel1, reel2, cone, box, name, poiName, sphere ] = renderer.calls;
  assert.deepEqual(renderer.calls.map(call => call[0]), [
    "DrawCylinder__TransformHeight", "DrawCylinder__TransformHeight", "DrawCone__TransformRadius", "DrawBox__Transform", "DrawText", "DrawText", "DrawSphere__CenterRadius"
  ]);
  assert.deepEqual([ reel1[3], reel1[4], reel1[5], reel1[6] ], [ 10, 2.5, 12, Lit ]);
  assert.deepEqual([ reel2[3], reel2[4], reel2[5] ], [ 10 / 1.5, 2.5, 12 ]);
  assert.deepEqual([ cone[3], cone[4], cone[5], cone[6] ], [ -10, 10, 12, Lit ]);

  // Each part is placed by TransformationMatrix(...) * inverse(view): its local offset carried into world space.
  // Carbon Inverse( GetViewMatrix() ), LookAtMatrix inverted as Carbon inverts it (EveVirtualCamera.cpp:417).
  const invView = mat4.inverseCarbon(mat4.create(), camera.GetViewMatrix(mat4.create()));
  const placed = local => Array.from(vec3.transformMat4(vec3.create(), local, invView));
  const near = (actual, expected) => expected.forEach((value, i) => assert.ok(Math.abs(actual[i] - value) < 1e-4, `${actual} vs ${expected}`));
  near(cone[2].slice(12, 15), placed([ 0, 0, 5.1 ]));
  near(reel1[2].slice(12, 15), placed([ 0, 20, 20 ]));
  near(reel2[2].slice(12, 15), placed([ 0, 16.75, 35.5 ]));

  assert.deepEqual(box[2], Array.from(invView));
  near(box[3], [ 10 / 1.5, 10, 10.1 ]);
  near(box[4], [ -10 / 1.5, -10, 40 ]);

  assert.deepEqual([ name[1], name[4] ], [ TriDebugFont.TRI_DBG_FONT_LARGE, "Cam" ]);
  near(name[2], [ 0, 0, -70 ]);
  assert.deepEqual([ poiName[2], poiName[4] ], [ [ 0, 0, 0 ], "Cam POI" ]);
  assert.deepEqual([ sphere[2], sphere[3], sphere[4], sphere[5] ], [ [ 0, 0, 0 ], 10, 16, Lit ]);
});

test("ships, swarms, missiles and turrets add Carbon's debug options and draw or forward under them", t =>
{
  // Their bases' RenderDebugInfo, which each calls first, is not ported yet: these test the overrides' own work.
  t.mock.method(EveSpaceObject2.prototype, "RenderDebugInfo", () => {});
  t.mock.method(EveChildMesh.prototype, "RenderDebugInfo", () => {});
  // EveShip2.cpp:204-224, EveMobile.cpp:300-320, EveSwarm.cpp:689-735, EveMissile.cpp:258-293,
  // EveMissileWarhead.cpp:643-680, EveChildTurret.cpp:99-126.
  const optionsOf = object =>
  {
    const options = new Set();
    object.GetDebugOptions(options);
    return options;
  };
  const variants = [ "DrawLine", "DrawSphere__CenterRadius", "DrawSphere__Sphere", "DrawSphere__TransformRadius", "DrawBox__MinMax", "DrawText" ];

  const ship = optionsOf(new EveShip2());
  assert.ok(ship.has("Boosters"), "a ship offers its boosters");
  const swarmOptions = optionsOf(new EveSwarm());
  for (const option of [ "Boosters", "Vehicles", "Forces", "Swarm Bounds" ]) assert.ok(swarmOptions.has(option), option);

  const swarm = new EveSwarm();
  swarm.vehicles.push({ position: vec3.fromValues(1, 2, 3), velocity: vec3.fromValues(1, 0, 0), acceleration: vec3.fromValues(0, 1, 0) });
  const vehicles = fakeRenderer([ "Vehicles" ], variants);
  swarm.RenderDebugInfo(vehicles);
  assert.deepEqual(vehicles.calls.map(call => call[0]), [ "DrawSphere__CenterRadius", "DrawLine", "DrawLine" ]);
  assert.deepEqual(vehicles.calls[1][2], [ 1, 2, 3 ]);
  assert.deepEqual(vehicles.calls[1][3], [ 2, 2, 3 ], "the velocity line ends at position + velocity");

  const missile = new EveMissile();
  missile.warheads.push(new EveMissileWarhead());
  assert.ok(optionsOf(missile).has("Missiles"));
  const missiles = fakeRenderer([ "Missiles" ], variants);
  missile.RenderDebugInfo(missiles);
  assert.deepEqual(missiles.calls.map(call => call[0]), [ "DrawSphere__TransformRadius", "DrawLine", "DrawLine", "DrawText" ]);
  assert.equal(missiles.calls[3][4], "STATE_DELAYED", "a new warhead is delayed");
  assert.deepEqual(fakeRenderer([], variants).calls, [], "nothing without the option");

  const turret = new EveChildTurret();
  const forwarded = [];
  turret._firingEffect = { GetDebugOptions: options => options.add("firing"), RenderDebugInfo: renderer => forwarded.push(renderer) };
  assert.ok(optionsOf(turret).has("firing"), "a turret forwards to its firing effect");
  const none = fakeRenderer([], variants);
  turret.RenderDebugInfo(none);
  assert.deepEqual(forwarded, [ none ]);
});

const DRAWS = [ "DrawLine", "DrawBox__Transform", "DrawBox__MinMax", "DrawSphere__CenterRadius", "DrawSphere__Transform", "DrawText",
  "DrawAxis", "DrawSphereArrow" ];

test("EveShip2 draws and throws nothing with no option set (EveSpaceObject2.cpp:837-1066)", () =>
{
  const renderer = fakeRenderer([], DRAWS);
  renderer.GetColorForOption = () => null;
  new EveShip2().RenderDebugInfo(renderer);
  assert.deepEqual(renderer.calls, []);
});

test("EveSpaceObject2 draws its bounding sphere, both clip spheres and its name for those options (cpp:881-897, 934-937)", () =>
{
  const object = new EveSpaceObject2();
  object.name = "hull";
  object.clipSphereFactor = 0.5;
  object.clipSphereFactor2 = 2;
  object._boundingSphereWorldRadius = 10;
  vec3.set(object.modelWorldPosition, 1, 2, 3);
  mat4.fromTranslation(object.worldTransform, [ 100, 0, 0 ]);
  const renderer = fakeRenderer([ "Bounding Sphere", "ClipSphere", "Names" ], DRAWS);
  renderer.GetColorForOption = () => null;

  object.RenderDebugInfo(renderer);
  const spheres = renderer.calls.filter(call => call[0] === "DrawSphere__CenterRadius");
  assert.deepEqual(spheres.map(call => [ call[2], call[3], call[4] ]), [ [ [ 1, 2, 3 ], 10, 8 ], [ [ 100, 0, 0 ], 5, 16 ], [ [ 100, 0, 0 ], 20, 16 ] ]);
  const text = renderer.calls.find(call => call[0] === "DrawText");
  assert.deepEqual([ text[1], text[2], text[4] ], [ TriDebugFont.TRI_DBG_FONT_SMALL, [ 100, 0, 0 ], "hull" ]);
});

test("EveChildMesh draws nothing while hidden, and hands its lights the renderer for \"Lights\" (EveChildMesh.cpp:1336-1405)", t =>
{
  const child = new EveChildMesh(), light = new Tr2PointLight();
  const seen = [];
  t.mock.method(light, "RenderDebugInfo", (renderer, world, bones, boneCount) => seen.push([ renderer, boneCount ]));
  child.lights.push(light);

  const quiet = fakeRenderer([], DRAWS);
  child.RenderDebugInfo(quiet);
  assert.deepEqual(quiet.calls, []);
  assert.deepEqual(seen, []);

  const lights = fakeRenderer([ "Lights" ], DRAWS);
  child.RenderDebugInfo(lights);
  assert.equal(seen.length, 1);
  assert.equal(seen[0][0], lights);

  child.display = false;
  child.RenderDebugInfo(lights);
  assert.equal(seen.length, 1, "a hidden child draws nothing");
});
