import { pendingResourceFixture } from "../support/resourceFixtures.js";
﻿import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { mat4 } from "../../npm/dist/global/math/mat4.js";
import { sph3 } from "../../npm/dist/global/math/sph3.js";
import { vec3 } from "../../npm/dist/global/math/vec3.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { VarEntry } from "../../npm/dist/blue/exposure/VarEntry.js";
import { EDITFLAGS } from "../../npm/dist/blue/exposure/consts/index.js";
import { classRows } from "../support/classRows.js";
import { makePerObjectStore } from "./helpers/perObjectStore.js";
import {
  EveBoosterSet2,
  EveBoosterSet2SingleBoosterData,
  EveBoosterSet2Renderable,
  EveSpriteSet,
  EveSpriteSetItem,
  EveShip2,
  EveTrailsSet,
  EveTrailsSetSingleTrailData,
  Tr2Effect,
  Tr2QuadRenderer,
  TriFrustum
} from "../../npm/dist/trinity/index.js";
import { TriGeometryRes } from "../../npm/dist/trinity/resources/index.js";
const { fieldRow, memberRows, propertyRows } = classRows(ClassInfo);


const assertVecNear = (actual, expected, epsilon = 1e-6) =>
{
  assert.equal(actual.length, expected.length);
  for (let index = 0; index < expected.length; index++)
  {
    assert.ok(Math.abs(actual[index] - expected[index]) <= epsilon,
      `component ${index}: expected ${expected[index]}, received ${actual[index]}`);
  }
};

test("EveTrailsSet preserves Carbon trail records without realizing geometry", () =>
{
  const trails = new EveTrailsSet();
  const transform = mat4.fromTranslation(mat4.create(), [1, 2, 3]);
  const effect = {};
  // A real TriGeometryRes still loading: the set realizes nothing until it completes.
  const geometry = new TriGeometryRes();
  pendingResourceFixture(geometry);
  assert.equal(trails.GetFadeSpeed(), 1);
  trails.SetEffect(effect);
  trails.SetMeshResPath("res:/trail.gr2");
  trails.geometryResource = geometry;
  trails.Add(transform, 4);
  transform[12] = 99;

  assert.equal(trails.effect, effect);
  assert.equal(trails.geometryResPath, "res:/trail.gr2");
  assert.ok(trails.geometryResource === geometry, "trails keep the bound geometry");
  assert.equal(trails.GetTrailData()[0].transform[12], 1);
  assert.equal(trails.GetTrailData()[0].size, 4);
  const snapshot = trails.GetTrailData();
  snapshot[0].transform[12] = 500;
  assert.equal(trails.GetTrailData()[0].transform[12], 1);
  assert.equal(trails.Initialize(), true);
  trails.Update(1);
  trails.Clear();
  assert.deepEqual(trails.GetTrailData(), []);
});

test("EveBoosterSet2 builds Carbon booster, glow, trail, light, and bounds CPU data", () =>
{
  const boosters = new EveBoosterSet2();
  const glows = new EveSpriteSet();
  const trails = new EveTrailsSet();
  boosters.SetGlow(glows);
  boosters.SetTrail(trails);
  boosters.SetData(
    2,
    [1, 0, 0, 1],
    [0, 1, 0, 1],
    3,
    4,
    5,
    [0, 0, 1, 1],
    [1, 1, 0, 1],
    false
  );
  boosters.SetLightData(2, 0.25, 3, 10, [1, 2, 3, 4], 20, [5, 6, 7, 8]);

  const transform = mat4.fromRotationTranslationScale(
    mat4.create(),
    [0, 0, 0, 1],
    [10, 20, 30],
    [2, 3, 1]
  );
  boosters.Add(transform, [0, 1, 1, 1], true, 6, 7, 2);
  // A booster without a trail still gets its record and flares, but no trail record.
  boosters.Add(mat4.fromTranslation(mat4.create(), [-10, 0, 0]), [0, 1, 1, 1], false, 0, 0, 1);
  transform[12] = 999;

  // Carbon: std::vector<SingleBoosterData> m_singleBoosters (EveBoosterSet2.h:284), held by value.
  assert.deepEqual(fieldRow(EveBoosterSet2, "_singleBoosters").edgeType[0], "EveBoosterSet2::SingleBoosterData");
  assert.deepEqual(fieldRow(EveTrailsSet, "trailData").edgeType[0], "EveTrailsSet::SingleTrailData");
  assert.equal(boosters._singleBoosters[0] instanceof EveBoosterSet2SingleBoosterData, true);
  assert.equal(trails.trailData[0] instanceof EveTrailsSetSingleTrailData, true);

  const data = boosters.GetBoosterData();
  assert.equal(data.length, 2);
  assert.equal(data[0].transform[12], 10);
  assert.deepEqual(Array.from(data[0].functionality), [0, 1, 1, 1]);
  assertVecNear(data[0].lightPosition, [10, 20, 28]);
  assert.equal(data[0].lightRadius, 6);
  assert.equal(data[0].atlasIndex0, 6);
  assert.equal(data[0].atlasIndex1, 7);
  assert.equal(boosters.maxSize, 3);
  assert.equal(glows.sprites.length, 6);
  assertVecNear(glows.sprites[0].position, [10, 20, 27.5]);
  assert.equal(glows.sprites[0].minScale, 6);
  assert.equal(glows.sprites[1].minScale, 9);
  assert.equal(glows.sprites[2].minScale, 12);
  assert.equal(glows.sprites[2].maxScale, 15);
  assert.equal(trails.GetTrailData().length, 1);
  assertVecNear(trails.GetTrailData()[0].transform.slice(12, 15), [10, 20, 29.5]);

  boosters.SetValues({ staticTrailLength: 40 });
  assertVecNear(boosters._trailsStaticOffsets[0], [0, 0, 0]);
  assertVecNear(boosters._trailsStaticOffsets[4], [0, 0, -40]);
  boosters.SetValues({ glowScale: 2.5 });
  assert.equal(glows.sprites.length, 6);

  // flareLodEnabled is READWRITE | NOTIFY without PERSIST: values never carry it, so it is set and told directly.
  boosters.flareLodEnabled = false;
  boosters.OnModified("flareLodEnabled");
  assert.equal(glows.sprites.length, 6);

  const dataSnapshot = boosters.GetBoosterData();
  dataSnapshot[0].transform[12] = 500;
  assert.equal(boosters.GetBoosterData()[0].transform[12], 10);
  assert.equal(boosters._boosterBoundingSphere.length, 4, "one Vector4: centre xyz, radius w (EveBoosterSet2.h:296)");
  assert.deepEqual(EveBoosterSet2.Shape, { STAR: 0, BOX: 1, SHAPE_COUNT: 2 });
  // Carbon exposes the centre as the sphere's first three floats (MAPFLOATARRAYSIZE, EveBoosterSet2_Blue.cpp:50), a read-only
  // property over the same floats here, and the radius as w (:53).
    const center = propertyRows(EveBoosterSet2).find(property => property.name === "boosterBoundingSphereCenter");
  assert.equal(center.setProperty, null);
  assert.equal(((center.editFlags & EDITFLAGS.PERSIST) !== 0), false, "not persisted");
  const radius = memberRows(EveBoosterSet2).find(member => member.name === "boosterBoundingSphereRadius");
  assert.deepEqual([ radius.key, radius.index, VarEntry.typeNameOf(radius) ], [ "_boosterBoundingSphere", 3, "float32" ]);
  const savedSphere = boosters._boosterBoundingSphere.slice();
  boosters._boosterBoundingSphere.set([ 1, 2, 3, 4 ]);
  assert.deepEqual(Array.from(boosters.boosterBoundingSphereCenter), [ 1, 2, 3 ]);
  assert.equal(boosters.boosterBoundingSphereCenter, boosters.boosterBoundingSphereCenter, "one view, not a copy per call");
  boosters._boosterBoundingSphere.set(savedSphere);

  // Values carry the booster and trail records; a set built from them derives
  // the same flares, bounds and max size as the set Add built. trailData is ours with PERSISTONLY
  // (an extension): the values carry it, and a trail set built from them reads it back.
  const values = boosters.GetValues();
  assert.equal(values._singleBoosters.length, 2);
  assert.equal(values.trails.trailData.length, 1);
  const restored = EveBoosterSet2.from(values);
  assert.deepEqual(restored.GetBoosterData(), boosters.GetBoosterData());
  assert.equal(restored.glows.sprites.length, 6);
  assert.deepEqual(restored.trails.GetTrailData(), trails.GetTrailData());
  assert.equal(restored.maxSize, boosters.maxSize);
  assertVecNear(restored._boosterBoundingSphere.subarray(0, 3), boosters._boosterBoundingSphere.subarray(0, 3));
  assert.equal(restored._boosterBoundingSphere[3], boosters._boosterBoundingSphere[3]);
  // m_trailsStaticOffsets is one array; each element persists under its own name (EveBoosterSet2_Blue.cpp:136-140), and
  // values carry each element under that name.
  assert.deepEqual(Object.keys(values).filter(key => key.endsWith("railsStaticOffsets") || /^trailsStaticOffsets\d$/.test(key)),
    [ "trailsStaticOffsets0", "trailsStaticOffsets1", "trailsStaticOffsets2", "trailsStaticOffsets3", "trailsStaticOffsets4" ]);
  for (let index = 0; index < 5; index++) assertVecNear(restored._trailsStaticOffsets[index], boosters._trailsStaticOffsets[index]);

  boosters.Clear();
  assert.deepEqual(boosters.GetBoosterData(), []);
  assert.equal(glows.sprites.length, 0);
  assert.deepEqual(trails.GetTrailData(), []);
  // Carbon's Clear leaves the max size (EveBoosterSet2.cpp:748-767).
  assert.equal(boosters.maxSize, 3);
  assert.equal(boosters._boosterBoundingSphere[3], 0);
});

test("booster acceleration follows the rotated Z basis for non-unit parent rotations", () =>
{
  const boosters = new EveBoosterSet2();
  boosters.alwaysOn = false;
  const item = new EveBoosterSet2Renderable();
  item.SetBoosterSet(boosters);
  // TriMath.cpp:101-127 gives (22, 4, 20). A unit-only shortcut gives a negative Z.
  item.parentRotation.set([1, 2, 3, 4]);
  assert.ok(Math.abs(item.CalculateIntensity([0.01, 0.02, 0.05]) - 0.00312) < 1e-7);
});

test("EveBoosterSet2Renderable follows Carbon intensity damping and owner update lifecycle", () =>
{
  const boosters = new EveBoosterSet2();
  boosters.maxVel = 100;
  boosters.alwaysOn = false;
  boosters.SetCount(2);
  assert.equal(boosters.instances.length, 2);
  assert.equal(boosters.instances[0] instanceof EveBoosterSet2Renderable, true);

  boosters.Update(1, 0, mat4.create(), 50, [0, 0, 1], [0, 0, 0, 1], 0);
  assert.ok(Math.abs(boosters.GetBoosterIntensity__Index(0) - 0.084) < 1e-6);
  assert.ok(Math.abs(boosters.GetBoosterIntensity() - 0.042) < 1e-6);
  // Carbon admits index == size and reads past the list (EveBoosterSet2.cpp:712); the port fixes Carbon known defect
  // CE-401, so an index equal to the count, or past it, updates nothing.
  assert.doesNotThrow(() => boosters.Update(1, 0, mat4.create(), 0, [0, 0, 0], [0, 0, 0, 1], 2));
  assert.doesNotThrow(() => boosters.Update(1, 0, mat4.create(), 0, [0, 0, 0], [0, 0, 0, 1], 3));
  assert.equal(boosters.instances.length, 2);

  boosters.alwaysOn = true;
  boosters.alwaysOnIntensity = 1.25;
  boosters.Update(1, 0, mat4.create(), 0, [0, 0, 0], [0, 0, 0, 1], 1);
  assert.equal(boosters.GetBoosterIntensity__Index(1), 1.25);
  assert.equal(boosters.Initialize(), true);
  assert.doesNotThrow(() => JSON.stringify(boosters.GetValues({ target: "json" })));
});

test("EveBoosterSet2Renderable maintains Carbon trail spline CPU data", () =>
{
  const boosters = new EveBoosterSet2();
  boosters.SetTrail(new EveTrailsSet());
  boosters.SetGlow(new EveSpriteSet());
  boosters.SetCount(1);
  boosters.physicsUpdate = false;
  boosters.alwaysOn = true;
  boosters.SetValues({ staticTrailLength: 40 });
  boosters.Add(mat4.create(), [0, 1, 1, 1], true, 0, 0, 1);

  const parentTransform = mat4.fromTranslation(mat4.create(), [10, 20, 30]);
  boosters.Update(1, 0, parentTransform, 0, [0, 0, 0], [0, 0, 0, 1]);
  assert.equal(boosters.UpdateTrails(1, 0), true);

  const spline = boosters.instances[0].GetTrailSplineData();
  assert.equal(spline.positions.length, 5);
  assertVecNear(spline.positions[0], [10, 20, 30, 0]);
  assertVecNear(spline.positions[4], [10, 20, -10, 0.25]);
  assert.ok(Math.abs(spline.totalLength - 40) < 1e-6);
  assert.equal(spline.intensity, 1);
  assertVecNear(spline.positions.map(position => position[3]), [0, 0.25, 0.25, 0.25, 0.25]);
  assertVecNear(spline.normals[0], [0, 0, -10, 1]);
  assertVecNear(spline.normals[4], [0, 0, -5, 1]);

  spline.positions[0][0] = 500;
  assert.equal(boosters.instances[0].GetTrailSplineData().positions[0][0], 10);
  assert.equal(boosters.UpdateTrails(0, 0), true);

  // GetPerObjectData (cpp:260-289): the { vs, ps } composite - two structs,
  // two constant buffers (cpp:1325-1329). shipMatrix stored TRANSPOSED; both
  // 5-slot trail arrays fully written from the spline state above.
  const store = makePerObjectStore();
  const pod = boosters.instances[0].GetPerObjectData({ Alloc: name => store.Allocate(name) });

  assert.deepEqual([...pod.vs.GetLayout().stages], ["vs"], "vs half binds the vertex slot");
  assert.deepEqual([...pod.ps.GetLayout().stages], ["ps"], "ps half binds the pixel slot");
  assert.equal(pod.vs.GetData()[3], 10, "shipMatrix transposed - translation x at [3]");
  assert.equal(pod.ps.Copy("trailIntensity", new Float32Array(1))[0], 1, "trail intensity in the ps half");
  assertVecNear(pod.vs.Copy("trailsControlPositions", new Float32Array(4), 0), [10, 20, 30, 0]);
  assertVecNear(pod.vs.Copy("trailsControlPositions", new Float32Array(4), 4), [10, 20, -10, 0.25]);
  assertVecNear(pod.vs.Copy("trailsControlNormals", new Float32Array(4), 0), [0, 0, -10, 1]);
});

test("EveBoosterSet2Renderable preserves Carbon trail fades and fixed-step motion", () =>
{
  const boosters = new EveBoosterSet2();
  boosters.SetTrail(new EveTrailsSet());
  boosters.SetGlow(new EveSpriteSet());
  boosters.SetCount(1);
  boosters.physicsUpdate = false;

  const samples = [
    [199, 0],
    [200, 1],
    [400, 0.09549150281252627],
    [1200, 1],
    [30000, 1],
    [40000, 0.5],
    [50000, 1],
    [50001, 0]
  ];
  for (const [length, intensity] of samples)
  {
    boosters.SetValues({ staticTrailLength: length });
    boosters.UpdateTrails(1, 0);
    assert.ok(Math.abs(boosters.instances[0].trailIntensity - intensity) < 1e-6,
      `length ${length}`);
  }

  boosters.SetValues({ staticTrailLength: 400 });
  boosters.UpdateTrails(1, 0);
  const before = boosters.instances[0].GetTrailSplineData();
  boosters.SetValues({ staticTrailLength: 100 });
  boosters.UpdateTrails(0, 0);
  const after = boosters.instances[0].GetTrailSplineData();
  assert.deepEqual(after.positions, before.positions);
  assert.ok(Math.abs(after.intensity - before.intensity) < 1e-6);

  const moving = new EveBoosterSet2();
  moving.SetTrail(new EveTrailsSet());
  moving.SetCount(1);
  moving.physicsUpdate = true;
  moving.Update(0.0167, 0, mat4.create(), 1000, [0, 0, 0], [0, 0, 0, 1]);
  moving.UpdateTrails(0.0167, 0);
  const movingSpline = moving.instances[0].GetTrailSplineData();
  assert.ok(Math.abs(movingSpline.totalLength - 16.7) < 1e-4);
  assertVecNear(movingSpline.positions[0].slice(0, 3), [0, 0, 0], 1e-4);
  assertVecNear(movingSpline.positions[1].slice(0, 3), [0, 0, -16.7], 1e-4);
});

test("maintained booster and trail classes replace generated fallbacks", () =>
{
  const classNames = ["EveBoosterSet2", "EveBoosterSet2Renderable", "EveTrailsSet"];
  for (const className of classNames)
  {
    const generated = new URL(`../../src/trinity/generated/eve/attachment/boosters/${className}.js`, import.meta.url);
    assert.equal(existsSync(generated), false);
  }

  const summary = JSON.parse(readFileSync(new URL("../../src/trinity/generated/summary.json", import.meta.url), "utf8"));
  const skipped = summary.skipped.filter(entry => classNames.includes(entry.className));
  assert.deepEqual(skipped.map(entry => entry.className).sort(), classNames.slice().sort());
  assert.equal(skipped.every(entry => entry.reason === "hand-maintained source exists"), true);
});


// A frustum at the origin looking down -Z, square viewport, 90 degree fov.
function MakeBoosterFrustum(viewportWidth = 1024)
{
  const frustum = new TriFrustum();
  const view = mat4.lookAt(mat4.create(), [0, 0, 0], [0, 0, -1], [0, 1, 0]);
  const projection = mat4.perspective(mat4.create(), Math.PI / 2, 1, 0.1, 100000);
  frustum.DeriveFrustum(view, [0, 0, 0], projection, { width: viewportWidth, height: viewportWidth });
  return frustum;
}

// A set with one renderable parked `distance` units down -Z, trails resolved.
function MakeBoosterAt(distance)
{
  const set = new EveBoosterSet2();
  set._boosterBoundingSphere[3] = 10;
  set.SetCount(1);
  const renderable = set.instances[0];
  const parentMatrix = mat4.fromTranslation(mat4.create(), [0, 0, distance]);
  renderable.Update(1 / 60, 0, parentMatrix, 0, [0, 0, 0], [0, 0, 0, 1]);
  renderable.UpdateTrails(1 / 60, 0);
  return { set, renderable };
}

test("EveBoosterSet2Renderable.UpdateVisibility applies the booster gates at 2x pixel size (cpp:315-318)", () =>
{
  const frustum = MakeBoosterFrustum();
  const { renderable } = MakeBoosterAt(-2000);
  const boosterLod = 2 * frustum.GetPixelSizeAccross(renderable.GetBoundingSphere(sph3.create()));
  assert.ok(boosterLod > 0);

  const Context = (low, medium) => ({
    GetFrustum: () => frustum,
    GetLowDetailThreshold: () => low,
    GetMediumDetailThreshold: () => medium
  });

  // Strictly greater-than on both gates.
  renderable.UpdateVisibility(Context(boosterLod * 0.9, boosterLod));
  assert.equal(renderable.boostersVisible, true);
  renderable.UpdateVisibility(Context(boosterLod, boosterLod));
  assert.equal(renderable.boostersVisible, false, "gate is >, not >=");

  // High lod needs 1.5x the medium threshold, not the medium threshold.
  renderable.UpdateVisibility(Context(0, boosterLod / 1.5 * 0.99));
  assert.equal(renderable.boosterHighLod, true);
  renderable.UpdateVisibility(Context(0, boosterLod / 1.5 * 1.01));
  assert.equal(renderable.boosterHighLod, false, "medium * 1.5 is the high-lod bar");
});

test("EveBoosterSet2Renderable.UpdateVisibility keeps trails alive well past the boosters (cpp:320-335)", () =>
{
  const frustum = MakeBoosterFrustum();
  const { renderable } = MakeBoosterAt(-2000);
  const boosterLod = 2 * frustum.GetPixelSizeAccross(renderable.GetBoundingSphere(sph3.create()));

  // Same sphere radius, 7.5x instead of 2x, so a threshold between the two
  // scales hides the boosters while the trail still draws.
  renderable.UpdateVisibility({
    GetFrustum: () => frustum,
    GetLowDetailThreshold: () => boosterLod * 2,
    GetMediumDetailThreshold: () => 0
  });
  assert.equal(renderable.boostersVisible, false);
  assert.equal(renderable.trailsVisible, true, "trails use the 7.5x scale");

  renderable.UpdateVisibility({
    GetFrustum: () => frustum,
    GetLowDetailThreshold: () => boosterLod * 10,
    GetMediumDetailThreshold: () => 0
  });
  assert.equal(renderable.trailsVisible, false);
});

test("EveBoosterSet2Renderable visibility is the sphere OR the trail bounds (cpp:337)", () =>
{
  const frustum = MakeBoosterFrustum();
  const context = {
    GetFrustum: () => frustum,
    GetLowDetailThreshold: () => 0,
    GetMediumDetailThreshold: () => 0
  };

  const inFront = MakeBoosterAt(-2000).renderable;
  inFront.UpdateVisibility(context);
  assert.equal(inFront.isVisible, true);
  assert.deepEqual(inFront.GetRenderables([]), [inFront]);

  const behind = MakeBoosterAt(2000).renderable;
  behind.UpdateVisibility(context);
  assert.equal(behind.isVisible, false, "behind the camera, sphere and trail box both fail");
  assert.deepEqual(behind.GetRenderables([]), []);
});

test("EveBoosterSet2.UpdateVisibility gates on display and reports glow visibility (cpp:1096-1116)", () =>
{
  const frustum = MakeBoosterFrustum();
  const context = {
    GetFrustum: () => frustum,
    GetLowDetailThreshold: () => 0,
    GetMediumDetailThreshold: () => 0
  };
  const { set, renderable } = MakeBoosterAt(-2000);
  set.effect = {};

  set.display = false;
  assert.equal(set.UpdateVisibility(context), false, "display off clears the flag before anything else");
  assert.deepEqual(set.GetRenderables([]), [], "display gates GetRenderables too");

  set.display = true;
  set.glows = new EveSpriteSet();

  // An empty sprite set has no bounds to test, so it reports not visible.
  assert.equal(set.UpdateVisibility(context), false);
  assert.equal(renderable.isVisible, true, "renderables were updated regardless");
  assert.deepEqual(set.GetRenderables([]), [renderable]);

  // A sprite sitting on the booster is on screen, so the glow draws.
  const sprite = new EveSpriteSetItem();
  vec3.set(sprite.position, 0, 0, -2000);
  sprite.maxScale = 50;
  set.glows.sprites.push(sprite);
  set.glows.Rebuild();
  assert.equal(set.UpdateVisibility(context), true);

  set.effect = null;
  assert.deepEqual(set.GetRenderables([]), [], "no effect, no batches");
});


test("static trail offsets are rebuilt only while glows are attached", () =>
{
  const boosters = new EveBoosterSet2();
  const before = Array.from(boosters._trailsStaticOffsets[4]);
  boosters.SetValues({ staticTrailLength: 40 });
  assert.deepEqual(Array.from(boosters._trailsStaticOffsets[4]), before);
  boosters.SetGlow(new EveSpriteSet());
  boosters.SetValues({ staticTrailLength: 80 });
  assert.notDeepEqual(Array.from(boosters._trailsStaticOffsets[4]), before);
});


test("booster glows reach the quad renderer through EveShip2 (EveShip2.cpp:165-185, EveBoosterSet2.cpp:1132-1160)", () =>
{
  const frustum = MakeBoosterFrustum();
  const context = { GetFrustum: () => frustum, GetLowDetailThreshold: () => 0, GetMediumDetailThreshold: () => 0 };
  const { set, renderable } = MakeBoosterAt(-2000);
  set.glows = new EveSpriteSet();
  set.glows.effect = new Tr2Effect();
  const sprite = new EveSpriteSetItem();
  sprite.maxScale = 50;
  set.glows.sprites.push(sprite);
  set.glows.Rebuild();

  const ship = new EveShip2();
  ship.SetBoosters(set);
  ship.activationStrength = 1;
  const quads = new Tr2QuadRenderer();
  ship.RegisterWithQuadRenderer(quads);
  const records = [ ...quads.GetEffectRecords().values() ];
  assert.equal(records.length, 1, "the glow sprite set registered its effect");
  const glowQuads = () => records[0].addedSize / records[0].instanceSize;

  assert.equal(set.UpdateVisibility(context), true);
  assert.equal(renderable.boostersVisible, true);
  ship.AddQuadsToQuadRenderer(frustum, quads);
  assert.equal(glowQuads(), 1, "one glow per visible booster instance");

  renderable.boostersVisible = false;
  ship.AddQuadsToQuadRenderer(frustum, quads);
  assert.equal(glowQuads(), 1, "flare LOD hides the glow");
  set.flareLodEnabled = false;
  ship.AddQuadsToQuadRenderer(frustum, quads);
  assert.equal(glowQuads(), 2, "with flare LOD off the glow always draws");

  ship.display = false;
  ship.AddQuadsToQuadRenderer(frustum, quads);
  ship.display = true;
  ship.activationStrength = 0;
  ship.AddQuadsToQuadRenderer(frustum, quads);
  assert.equal(glowQuads(), 2, "nothing while the ship is hidden or its boosters are not displayed");

  ship.activationStrength = 1;
  set.display = false;
  set.UpdateVisibility(context);
  ship.AddQuadsToQuadRenderer(frustum, quads);
  assert.equal(glowQuads(), 2, "nothing while the set is hidden");
});
