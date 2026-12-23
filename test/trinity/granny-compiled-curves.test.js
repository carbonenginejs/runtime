// CjsGrannyCurves.compileTrack / sampleCompiledCurve against the per-curve sampler they replace in
// Tr2GrannyAnimation._sampleAtLocalTime: every curve kind, whole routines at several offsets, loop wraps and
// jumps, compared bit for bit in the float32 pose fields the animation writes.
import assert from "node:assert/strict";
import { test } from "node:test";

import { quat } from "../../npm/dist/global/math/quat.js";
import { CjsGrannyCurves } from "../../npm/dist/trinity/curves/track/CjsGrannyCurves.js";
import { Tr2GrannyAnimation } from "../../npm/dist/trinity/core/animation/Tr2GrannyAnimation.js";

/** Deterministic values in [-1, 1). */
function random(seed)
{
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 31) - 1;
}

/** A decoded curve with explicit knots and controls, the shape the decoder reuses as is. */
function curve(rand, { knots, dimension, degree = 1, format = 1, duration = 4 })
{
  const times = [];
  for (let i = 0; i < knots; i++) times.push(Math.fround(duration * (i / Math.max(1, knots - 1)) ** 1.3));
  const controls = [];
  for (let i = 0; i < knots * dimension; i++) controls.push(Math.fround(rand() * 2));
  return { format, degree, knots: times, controls, dimension };
}

const DURATION = 4;

function tracks()
{
  const rand = random(7);
  return [
    { position: curve(rand, { knots: 1, dimension: 3, degree: 0 }), orientation: curve(rand, { knots: 1, dimension: 4, degree: 0 }), scaleShear: curve(rand, { knots: 1, dimension: 9, degree: 0 }) },
    { position: { ...curve(rand, { knots: 6, dimension: 3 }), controls: [ 0.25, -0.5, 1.5 ] }, orientation: curve(rand, { knots: 40, dimension: 4 }), scaleShear: curve(rand, { knots: 90, dimension: 9 }) },
    { position: curve(rand, { knots: 25, dimension: 3, degree: 0 }), orientation: curve(rand, { knots: 30, dimension: 4, degree: 2 }), scaleShear: curve(rand, { knots: 1, dimension: 9 }) },
    { position: curve(rand, { knots: 241, dimension: 3, format: 0, degree: 0 }), orientation: curve(rand, { knots: 241, dimension: 4, format: 0, degree: 0 }), scaleShear: null },
    { position: curve(rand, { knots: 200, dimension: 3, degree: 2 }), orientation: null, scaleShear: curve(rand, { knots: 3, dimension: 9, degree: 2 }) }
  ];
}

/** The loop the compiled sampler replaces: each curve sampled afresh, every orientation renormalized. */
function reference(bone, track, time)
{
  const decoded = key => CjsGrannyCurves.decodeGrannyCurve(track[key], { position: 3, orientation: 4, scaleShear: 9 }[key]);
  if (track.position) CjsGrannyCurves.sampleGrannyCurve(bone.position, decoded("position"), time, false, DURATION);
  if (track.orientation)
  {
    CjsGrannyCurves.sampleGrannyCurve(bone.orientation, decoded("orientation"), time, false, DURATION);
    quat.normalize(bone.orientation, bone.orientation);
  }
  if (track.scaleShear) CjsGrannyCurves.sampleGrannyCurve(bone.scaleShear, decoded("scaleShear"), time, false, DURATION);
}

function compiled(bone, track, time, cursors)
{
  const c = CjsGrannyCurves.compileTrack(track);
  if (c.position) CjsGrannyCurves.sampleCompiledCurve(bone.position, c.position, time, DURATION, cursors, 0);
  if (c.orientation)
  {
    CjsGrannyCurves.sampleCompiledCurve(bone.orientation, c.orientation, time, DURATION, cursors, 1);
    if (c.orientation.constant === null) quat.normalize(bone.orientation, bone.orientation);
  }
  if (c.scaleShear) CjsGrannyCurves.sampleCompiledCurve(bone.scaleShear, c.scaleShear, time, DURATION, cursors, 2);
}

const bone = () => ({ position: new Float32Array(3), orientation: new Float32Array([ 0, 0, 0, 1 ]), scaleShear: new Float32Array(9) });

test("compiled tracks sample bit for bit what the per-curve sampler does, over whole routines at several offsets", () =>
{
  const list = tracks(), frames = Math.ceil(DURATION * 60) + 30;
  let compared = 0;
  for (const offset of [ 0, 0.37, 1.11, 2.9 ])
  {
    const state = list.map(() => ({ a: bone(), b: bone(), cursors: new Int32Array(3) }));
    for (let f = 0; f < frames; f++)
    {
      // Forward playback with a loop wrap, plus a backward and a forward jump.
      let time = (offset + f / 60) % DURATION;
      if (f === 97) time = 0.05;
      if (f === 151) time = 3.99;
      list.forEach((track, i) =>
      {
        const s = state[i];
        reference(s.a, track, time);
        compiled(s.b, track, time, s.cursors);
        for (const key of [ "position", "orientation", "scaleShear" ])
          for (let k = 0; k < s.a[key].length; k++)
            assert.ok(Object.is(s.a[key][k], s.b[key][k]), `track ${i} ${key}[${k}] at ${time}: ${s.a[key][k]} != ${s.b[key][k]}`);
        compared++;
      });
    }
  }
  assert.equal(compared, 4 * frames * list.length);
});

test("compileTrack is shared per track object, stores constants as float32 and normalizes a constant orientation once", () =>
{
  const track = tracks()[0];
  const first = CjsGrannyCurves.compileTrack(track);
  assert.equal(CjsGrannyCurves.compileTrack(track), first, "one compile per track object");
  assert.ok(first.position.constant instanceof Float32Array);
  const o = first.orientation.constant;
  assert.ok(Math.abs(Math.hypot(...o) - 1) < 1e-6, "the stored orientation is unit length");
  assert.equal(tracks()[1].position.controls.length, 3);
  assert.notEqual(CjsGrannyCurves.compileTrack(tracks()[1]).position.constant, null, "a single control is constant whatever its knots");
  assert.equal(CjsGrannyCurves.compileTrack(tracks()[3]).position.keyed, false, "a keyframed curve keeps the generic sample");
});

/** Samples tracks through Tr2GrannyAnimation._sampleAtLocalTime itself, on a stand-in that holds the compiled channels. */
function sampleThroughAnimation(trackList, time, channels)
{
  const pose = trackList.map(() => bone());
  const player = { _runtimeModel: { cmf: null }, _getAnimationDuration: () => DURATION, _getGrannyChannels: () => channels };
  Tr2GrannyAnimation.prototype._sampleAtLocalTime.call(player, pose, null, time);
  return pose;
}

test("_sampleAtLocalTime writes what the per-curve sampler does, renormalizing keyed orientations only", () =>
{
  const list = tracks();
  const channels = list.map((track, boneIndex) => ({ boneIndex, ...CjsGrannyCurves.compileTrack(track), cursors: new Int32Array(3) }));
  for (const time of [ 0, 0.37, 1.11, 2.9, 3.99, 0.05 ])
  {
    const pose = sampleThroughAnimation(list, time, channels);
    list.forEach((track, i) =>
    {
      const expected = bone();
      reference(expected, track, time);
      for (const key of [ "position", "orientation", "scaleShear" ])
        for (let k = 0; k < expected[key].length; k++)
          assert.ok(Object.is(expected[key][k], pose[i][key][k]), `track ${i} ${key}[${k}] at ${time}`);
    });
  }
});

test("times before the first knot, past the last, and on duplicate knots sample as the per-curve sampler does", () =>
{
  const rand = random(11);
  const knots = [ 0.5, 0.5, 1, 2, 2, 3.5 ].map(Math.fround);
  const keyed = (dimension, degree) => ({ format: 1, degree, knots, controls: Array.from({ length: knots.length * dimension }, () => Math.fround(rand() * 2)), dimension });
  const list = [ { position: keyed(3, 1), orientation: keyed(4, 2), scaleShear: keyed(9, 0) } ];
  const channels = list.map((track, boneIndex) => ({ boneIndex, ...CjsGrannyCurves.compileTrack(track), cursors: new Int32Array(3) }));
  for (const time of [ 0, 0.25, 0.5, 0.75, 1, 1.5, 2, 2.5, 3.5, 3.75, 3.999, 0.1 ])
  {
    const expected = bone();
    reference(expected, list[0], time);
    const pose = sampleThroughAnimation(list, time, channels);
    for (const key of [ "position", "orientation", "scaleShear" ])
      for (let k = 0; k < expected[key].length; k++)
        assert.ok(Object.is(expected[key][k], pose[0][key][k]), `${key}[${k}] at ${time}: ${expected[key][k]} != ${pose[0][key][k]}`);
  }
});
