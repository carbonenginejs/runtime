import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";

import { mat4 } from "../../npm/dist/global/math/mat4.js";
import { vec2 } from "../../npm/dist/global/math/vec2.js";
import { vec3 } from "../../npm/dist/global/math/vec3.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { VarEntry } from "../../npm/dist/blue/exposure/VarEntry.js";
import { classRows } from "../support/classRows.js";
import { blue, BlueScriptCallback } from "../../npm/dist/blue/index.js";
import {  TriDevice, Tr2RenderContext, Tr2RenderContext_GetMainThreadRenderContext, TriViewport } from "../../npm/dist/trinity/core/index.js";
import * as eve from "../../npm/dist/trinity/eve/index.js";
import * as generatedEve from "../../npm/dist/trinity/generated/eve/index.js";
import * as trinity from "../../npm/dist/trinity/index.js";
import { Tr2Renderer } from "../../npm/dist/trinity/core/Tr2Renderer.js";
import { MarkerTag } from "../support/markerTags.js";
const { fieldRow } = classRows(ClassInfo);


// The bracket reads the Tr2Renderer statics, as Carbon's does; the viewport
// is the main-thread context's state manager's (Tr2Renderer::GetViewport).
function freshMainContext()
{
  Tr2RenderContext.DestroyMainThreadRenderContext();
  return Tr2RenderContext_GetMainThreadRenderContext();
}


function makeContext({ animationTime = 0, viewport = [ 0, 0, 100, 100 ] } = {})
{
  const context = freshMainContext();
  Tr2Renderer.SetViewTransform(mat4.create());
  Tr2Renderer.SetProjectionTransform(mat4.create());
  const [ x, y, width, height ] = viewport;
  const activeViewport = TriViewport.from({ x, y, width, height });
  context.GetEffectStateManager().SetViewport(activeViewport);
  // The bracket reads the animation clock off the device, as Carbon's reads
  // it off BeOS - so the clock is set on the device, not on the context.
  trinity.trinity.device = new TriDevice();
  trinity.trinity.device.animationTime = animationTime;
  return context;
}


function makeSprite(width = 0, height = 0)
{
  return {
    display: true,
    x: 0,
    y: 0,
    GetDisplayWidth: () => width,
    GetDisplayHeight: () => height,
    GetDisplayX() { return this.x; },
    GetDisplayY() { return this.y; },
    SetDisplay(value) { this.display = value; },
    SetDisplayX(value) { this.x = value; },
    SetDisplayY(value) { this.y = value; }
  };
}


test("EveProjectBracket is maintained with corrected Carbon defaults", () =>
{
  const bracket = new eve.EveProjectBracket();
  assert.equal(trinity.EveProjectBracket, eve.EveProjectBracket);
  assert.equal("EveProjectBracket" in generatedEve, false);
  assert.equal(
    existsSync(new URL("../../src/trinity/generated/eve/ui/EveProjectBracket.js", import.meta.url)),
    false
  );
  assert.equal(bracket.ballTrackingScaling, 1);
  assert.equal(bracket.maxDispRange, 3.4028234663852886e38);
  assert.equal(bracket.isVisible, true);
  assert.equal(bracket.isInFront, true);
  assert.equal(bracket.integerCoordinates, true);
  assert.equal(bracket.dock, false);
  assert.equal(VarEntry.typeNameOf(fieldRow(eve.EveProjectBracket, "maxDispRange")), "float32");
  assert.equal(MarkerTag("EveProjectBracket", "UpdateValue"), "adapted");
});


test("EveProjectBracket samples the priority track ball on the OS frame clock (EveProjectBracket.cpp:72)", t =>
{
  const bracket = new eve.EveProjectBracket();
  makeContext({ animationTime: 17.25, viewport: [ 10, 20, 200, 100 ] });
  const frame = 123456789;
  t.mock.method(blue.os, "GetCurrentFrameTime", () => frame);
  const calls = [];
  bracket.integerCoordinates = false;
  bracket.ballTrackingScaling = 2;
  bracket.trackBall = {
    GetValueAt__Ticks(time, out)
    {
      calls.push([ time, out ]);
      vec3.set(out, 0.25, 0.5, -1);
    }
  };
  bracket.trackTransform = {
    GetWorldPosition(_out)
    {
      throw new Error("trackBall must have priority");
    }
  };

  bracket.UpdateValue(99);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], frame, "Carbon's Be::Time overload on BeOS->GetCurrentFrameTime()");
  assert.deepEqual(Array.from(bracket.rawProjectedPosition), [ 160, 20 ]);
  assert.deepEqual(Array.from(bracket.projectedPosition), [ 160, 20 ]);
  assert.equal(bracket.cameraDistance, Math.hypot(0.5, 1, -2));
  assert.equal(bracket.isInFront, true);
});


test("EveProjectBracket uses transform and fixed-position fallbacks by direct contract", () =>
{
  const bracket = new eve.EveProjectBracket();
  makeContext();
  bracket.integerCoordinates = false;
  bracket.trackTransform = {
    GetWorldPosition(out)
    {
      return vec3.set(out, -0.5, 0.5, -1);
    }
  };
  bracket.UpdateValue(0);
  assert.deepEqual(Array.from(bracket.projectedPosition), [ 25, 25 ]);

  bracket.trackTransform = null;
  vec3.set(bracket.trackPosition, 0.5, -0.5, -1);
  bracket.UpdateValue(0);
  assert.deepEqual(Array.from(bracket.projectedPosition), [ 75, 75 ]);

  bracket.trackTransform = {};
  assert.throws(() => bracket.UpdateValue(0), /GetWorldPosition/u);
});


test("EveProjectBracket applies a non-identity view and perspective divide in order", () =>
{
  const bracket = new eve.EveProjectBracket();
  const context = freshMainContext();
  const view = mat4.fromValues(
    1, -1, 2, 0,
    2, 1, -1, 0,
    1, 2, 1, 0,
    4, 3, -1, 1
  );
  const projection = mat4.fromValues(
    2, -1, 0, 0,
    1, 2, 0, 0,
    1, 0, 1, -1,
    0, 0, 0, 0
  );
  const viewport = TriViewport.from({ x: 10, y: 20, width: 200, height: 80, minZ: 0.25, maxZ: 0.75 });
  Tr2Renderer.SetViewTransform(view);
  Tr2Renderer.SetProjectionTransform(projection);
  context.GetEffectStateManager().SetViewport(viewport);
  bracket.integerCoordinates = false;
  vec3.set(bracket.trackPosition, 1, 2, -3);

  bracket.UpdateValue(0);
  assert.deepEqual(Array.from(bracket.rawProjectedPosition), [ 260, 160 ]);
  assert.ok(Math.abs(bracket.cameraDistance - Math.hypot(6, -2, -4)) < 1e-5);
  assert.equal(bracket.isInFront, true);
  assert.deepEqual(Array.from(bracket.projectedPosition), Array.from(bracket.rawProjectedPosition));
});


test("EveProjectBracket hides rear positions without docking and needs a frame viewport", () =>
{
  const bracket = new eve.EveProjectBracket();
  makeContext();
  vec3.set(bracket.trackPosition, 0, 0, 1);
  bracket.UpdateValue(0);
  assert.equal(bracket.isInFront, false);
  assert.equal(bracket.isVisible, false);

  // Carbon always has a viewport; ours has none until one is set, and the
  // projection read fails on it rather than guessing.
  freshMainContext();
  Tr2Renderer.SetViewTransform(mat4.create());
  Tr2Renderer.SetProjectionTransform(mat4.create());
  assert.throws(() => bracket.UpdateValue(0), TypeError);
});


test("EveProjectBracket visibility callbacks observe the first-state latch and early exits", () =>
{
  const bracket = new eve.EveProjectBracket();
  const sprite = makeSprite();
  const icon = new eve.EveSprite2dBracket();
  const states = [];
  let updates = 0;
  bracket.bracket = sprite;
  bracket.bracketIcon = icon;
  bracket.displayChangeCallback = (owner, state) => states.push([ owner, state ]);
  bracket.bracketUpdateCallback = owner =>
  {
    assert.equal(owner, bracket);
    updates++;
  };
  vec3.set(bracket.trackPosition, 0, 0, -2);

  makeContext();
  bracket.UpdateValue(0);
  bracket.UpdateValue(0);
  assert.deepEqual(states.map(([, state ]) => state), [ true ]);
  assert.equal(updates, 2);

  bracket.maxDispRange = 1;
  bracket.UpdateValue(0);
  bracket.UpdateValue(0);
  assert.deepEqual(states.map(([, state ]) => state), [ true, false ]);
  assert.equal(sprite.display, false);
  assert.equal(icon.display, false);
  assert.equal(updates, 2, "hidden early exits do not invoke the update callback");

  bracket.maxDispRange = 10;
  bracket.UpdateValue(0);
  assert.deepEqual(states.map(([, state ]) => state), [ true, false, true ]);
});


test("EveProjectBracket applies parent-relative layout, bracket centering, offsets and rounding", () =>
{
  const project = new eve.EveProjectBracket();
  const parent = makeSprite(100, 50);
  const bracket = makeSprite(20, 10);
  const icon = new eve.EveSprite2dBracket();
  parent.x = 10;
  parent.y = 20;
  project.parent = parent;
  project.bracket = bracket;
  project.bracketIcon = icon;
  project.offsetX = 0.4;
  project.offsetY = 0.6;
  vec3.set(project.trackPosition, 0, 0, -1);

  makeContext({ viewport: [ 10, 20, 200, 100 ] });
  project.UpdateValue(0);
  assert.deepEqual(Array.from(project.rawProjectedPosition), [ 110, 70 ]);
  assert.deepEqual(Array.from(project.projectedPosition), [ 90, 46 ]);
  assert.equal(bracket.x, 90);
  assert.equal(bracket.y, 46);
  assert.deepEqual(Array.from(icon.translation), [ 90, 46 ]);
});


test("EveProjectBracket docks front and rear positions with Carbon's cylindrical policy", () =>
{
  const project = new eve.EveProjectBracket();
  makeContext();
  project.dock = true;
  project.integerCoordinates = false;

  vec3.set(project.trackPosition, -2, 2, -1);
  project.UpdateValue(0);
  assert.deepEqual(Array.from(project.rawProjectedPosition), [ -50, -50 ]);
  assert.deepEqual(Array.from(project.projectedPosition), [ 0, 100 ]);
  assert.equal(project.isInFront, true);

  vec3.set(project.trackPosition, 0, 0, 1);
  project.UpdateValue(0);
  assert.deepEqual(Array.from(project.rawProjectedPosition), [ 50, 50 ]);
  assert.deepEqual(Array.from(project.projectedPosition), [ 100, 50 ]);
  assert.equal(project.isInFront, false);
  assert.equal(project.isVisible, true, "docking keeps a behind-camera bracket visible");
});


test("EveProjectBracket callbacks take a BlueScriptCallback or a function; other objects fail", () =>
{
  const bracket = new eve.EveProjectBracket();
  const calls = [];
  bracket.displayChangeCallback = new BlueScriptCallback((owner, state) => calls.push([ "display", owner, state ]));
  bracket.bracketUpdateCallback = new BlueScriptCallback(owner => calls.push([ "update", owner ]));
  vec3.set(bracket.trackPosition, 0, 0, -1);
  makeContext();
  bracket.UpdateValue(0);
  assert.deepEqual(calls.map(([ name ]) => name), [ "display", "update" ]);
  assert.ok(calls.every(([, owner ]) => owner === bracket));

  // No duck callback objects: BlueScriptCallback.from refuses them.
  bracket.bracketUpdateCallback = { CallVoid() {} };
  assert.throws(() => bracket.UpdateValue(0), /function or a BlueScriptCallback/u);
  bracket.bracketUpdateCallback = {};
  assert.throws(() => bracket.UpdateValue(0), /function or a BlueScriptCallback/u);
  bracket.bracketUpdateCallback = null;
  bracket.bracketIcon = { SetTranslation() {} };
  bracket.bracket = { ...makeSprite(), SetDisplayX: undefined };
  assert.throws(() => bracket.UpdateValue(0), /SetDisplayX/u);
});


test("EveProjectBracket preserves outer projection scratch across a reentrant visibility callback", () =>
{
  const bracket = new eve.EveProjectBracket();
  makeContext();
  let reentered = false;
  bracket.dock = true;
  bracket.integerCoordinates = false;
  vec3.set(bracket.trackPosition, -2, 2, -1);
  bracket.displayChangeCallback = () =>
  {
    if (reentered) return;
    reentered = true;
    vec3.set(bracket.trackPosition, 0, 0, -1);
    bracket.UpdateValue(0);
  };

  bracket.UpdateValue(0);
  assert.equal(reentered, true);
  assert.deepEqual(Array.from(bracket.projectedPosition), [ 0, 100 ],
    "the outer docking calculation retains its own view-space position");
});

test("ending a bracket leaves its tracked ball and transform alive (counted pointers, EveProjectBracket.h:37-41)", () =>
{
  const bracket = new eve.EveProjectBracket();
  const ball = new trinity.Tr2CurveVector3();
  const transform = new trinity.EveEffectRoot2();
  bracket.trackBall = ball;
  bracket.trackTransform = transform;

  bracket.Destruct();

  assert.equal(bracket.IsDestructed(), true);
  for (const [ name, tracked ] of [ [ "trackBall", ball ], [ "trackTransform", transform ] ])
  {
    assert.equal(tracked.IsDestructed(), false, name);
    assert.equal(tracked.IsPendingDestruct(), false, name);
  }
  ball.Destruct();
  transform.Destruct();
});


test("EveProjectBracket prints its name to the debug renderer, coloured by how it docked (EveProjectBracket.cpp:145-171, :216-219)", t =>
{
  const printed = [];
  trinity.trinity.SetDebugRenderer({ Printf__XY: (x, y, color, msg, ...args) => printed.push([ x, y, color, msg, ...args ]) });
  t.after(() => trinity.trinity.SetDebugRenderer(null));
  const project = new eve.EveProjectBracket();
  project.name = "station";
  makeContext();
  project.dock = true;
  project.integerCoordinates = false;

  vec3.set(project.trackPosition, 0, 0, -1);
  project.UpdateValue(0);
  vec3.set(project.trackPosition, -2, 2, -1);
  project.UpdateValue(0);
  vec3.set(project.trackPosition, 0, 0, 1);
  project.UpdateValue(0);

  assert.deepEqual(printed, [
    [ 50, 50, 0xffffffff, "%S", "station" ],
    [ 0, 100, 0xff00ff00, "%S", "station" ],
    [ 100, 50, 0xffff0000, "%S", "station" ]
  ]);
});
