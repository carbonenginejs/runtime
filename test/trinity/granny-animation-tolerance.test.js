// Ours, on Carbon's sampler: a resource's curve tolerance (`?tolerance=N`, millimetres at 1 m), set on its file's
// record, lets CjsGrannyCurves.compileTrack hold a curve that moves less than N as a constant, and Tr2GrannyAnimation samples a
// clip whose every compiled curve is constant once, keeping the pose until another request plays. At tolerance 0
// both give exactly what sampling every update gives.
import assert from "node:assert/strict";
import { test } from "node:test";

import { quat } from "../../npm/dist/global/math/quat.js";
import { blue, BlueResMan } from "../../npm/dist/blue/index.js";
import { CjsGrannyCurves } from "../../npm/dist/trinity/curves/track/CjsGrannyCurves.js";
import { Tr2GrannyAnimation } from "../../npm/dist/trinity/core/animation/Tr2GrannyAnimation.js";
import { TriGrannyRes } from "../../npm/dist/trinity/resources/index.js";

const identity3 = [ 1, 0, 0, 0, 1, 0, 0, 0, 1 ];
const identity4 = [ 0, 0, 0, 1 ];

/** A decoded curve in the shape the decoder keeps as is. */
function curve(knots, controls, dimension, degree = 1)
{
  return { knots, controls, dimension, degree };
}

/** A unit quaternion turned by `angle` radians about z. */
function aboutZ(angle)
{
  return [ 0, 0, Math.sin(angle / 2), Math.cos(angle / 2) ];
}

/** The per-curve sampler the compile replaces, as granny-compiled-curves.test.js uses it. */
function reference(curveData, dimension, time, duration)
{
  const out = new Float32Array(dimension);
  CjsGrannyCurves.sampleGrannyCurve(out, CjsGrannyCurves.decodeGrannyCurve(curveData, dimension), time, false, duration);
  if (dimension === 4) quat.normalize(out, out);
  return out;
}

function compiledSample(compiled, dimension, time, duration)
{
  const out = new Float32Array(dimension);
  CjsGrannyCurves.sampleCompiledCurve(out, compiled, time, duration, new Int32Array(3), 0);
  if (dimension === 4 && compiled.constant === null) quat.normalize(out, out);
  return out;
}

test("at tolerance 0 a moving curve stays keyed and samples what the per-curve sampler does; within N it is held at its first control", () =>
{
  const duration = 2;
  const track = {
    // At most 0.5 mm from the first control.
    position: curve([ 0, 1, 2 ], [ 1, 2, 3, 1.0004, 2, 3, 1, 2.0003, 3 ], 3),
    // Turned 0.6 milliradians, so 0.6 mm at 1 m.
    orientation: curve([ 0, 2 ], [ ...identity4, ...aboutZ(0.0006) ], 4),
    // One component 0.8 thousandths off.
    scaleShear: curve([ 0, 2 ], [ ...identity3, 1.0008, 0, 0, 0, 1, 0, 0, 0, 1 ], 9)
  };

  const exact = CjsGrannyCurves.compileTrack(track, 0);
  assert.deepEqual(CjsGrannyCurves.compileTrack(track), exact, "0 is the default tolerance");
  for (const [ key, dimension ] of [ [ "position", 3 ], [ "orientation", 4 ], [ "scaleShear", 9 ] ])
  {
    assert.equal(exact[key].constant, null, `${key} moves, so at 0 it is not held`);
    for (const time of [ 0, 0.25, 0.5, 1, 1.5, 1.99 ])
    {
      const expected = reference(track[key], dimension, time, duration), got = compiledSample(exact[key], dimension, time, duration);
      for (let k = 0; k < dimension; k++) assert.ok(Object.is(expected[k], got[k]), `${key}[${k}] at ${time}`);
    }
  }

  const held = CjsGrannyCurves.compileTrack(track, 1);
  assert.notDeepEqual(held, exact, "each tolerance compiles on its own");
  assert.deepEqual(Array.from(held.position.constant), [ 1, 2, 3 ]);
  assert.deepEqual(Array.from(held.orientation.constant), identity4);
  assert.deepEqual(Array.from(held.scaleShear.constant), identity3);

  // Every sample of the original lies within 1 mm at 1 m of the held value.
  for (let time = 0; time < duration; time += 0.05)
  {
    const p = reference(track.position, 3, time, duration);
    assert.ok(Math.hypot(p[0] - 1, p[1] - 2, p[2] - 3) * 1000 <= 1 + 1e-4, `position at ${time}`);
    const q = reference(track.orientation, 4, time, duration);
    assert.ok(2 * Math.acos(Math.min(1, Math.abs(q[3]))) * 1000 <= 1 + 1e-4, `orientation at ${time}`);
  }
});

test("a curve that moves more than the tolerance stays keyed", () =>
{
  const track = {
    position: curve([ 0, 2 ], [ 0, 0, 0, 0.0015, 0, 0 ], 3),
    orientation: curve([ 0, 2 ], [ ...identity4, ...aboutZ(0.005) ], 4),
    scaleShear: curve([ 0, 2 ], [ ...identity3, 1, 0, 0, 0, 1.002, 0, 0, 0, 1 ], 9)
  };
  const compiled = CjsGrannyCurves.compileTrack(track, 1);
  assert.equal(compiled.position.constant, null, "1.5 mm");
  assert.equal(compiled.orientation.constant, null, "5 milliradians");
  assert.equal(compiled.scaleShear.constant, null, "2 thousandths");
  assert.equal(compiled.position.keyed, true);
});

/** A two-bone rig with a clip that holds still and one that moves; "Hold" moves `drift` metres. */
function rig(drift = 0)
{
  const holdPosition = drift === 0 ? curve([ 0 ], [ 0, 3, 0 ], 3, 0) : curve([ 0, 1, 2 ], [ 0, 3, 0, drift, 3, 0, 0, 3, 0 ], 3);
  return {
    models: [ {
      name: "Ship",
      skeleton: {
        bones: [
          { name: "Root", parentIndex: -1, position: [ 0, 0, 0 ], orientation: identity4, scaleShear: identity3 },
          { name: "Child", parentIndex: 0, position: [ 0, 2, 0 ], orientation: identity4, scaleShear: identity3 }
        ]
      },
      meshBindings: [ 0 ]
    } ],
    meshes: [ { boneBindings: [ { name: "Root" }, { name: "Child" } ] } ],
    animations: [
      {
        name: "Hold",
        duration: 2,
        trackGroups: [ { name: "Ship", transformTracks: [ {
          name: "Root",
          position: holdPosition,
          orientation: curve([ 0 ], aboutZ(0.5), 4, 0),
          scaleShear: curve([ 0 ], identity3, 9, 0)
        } ] } ]
      },
      {
        name: "Move",
        duration: 2,
        trackGroups: [ { name: "Ship", transformTracks: [ {
          name: "Root",
          position: curve([ 0, 2 ], [ 0, 0, 0, 10, 0, 0 ], 3),
          orientation: curve([ 0 ], identity4, 4, 0),
          scaleShear: curve([ 0 ], identity3, 9, 0)
        } ] } ]
      }
    ]
  };
}

/** Counts the clip samples an animation takes. */
function countSamples(animation)
{
  const counter = { count: 0 };
  const sample = animation._sampleAtLocalTime;
  animation._sampleAtLocalTime = function (...args)
  {
    counter.count++;
    return sample.apply(this, args);
  };
  return counter;
}

/** The palette one full sample of `name` writes, from a fresh controller. */
function freshPalette(data, name, time)
{
  const animation = new Tr2GrannyAnimation();
  animation.model_ = "Ship";
  animation.SetGrannyResource(data);
  animation.PlayAnimation(name, true, 0, 0, 1, false);
  animation.Update(time);
  const palette = Array.from(animation.GetMeshBoneMatrixList());
  animation.Destruct();
  return palette;
}

test("a clip that holds still is sampled once and its pose kept, equal to sampling every update", t =>
{
  const data = rig();
  const animation = new Tr2GrannyAnimation();
  t.after(() => animation.Destruct());
  animation.model_ = "Ship";
  animation.SetGrannyResource(data);
  const samples = countSamples(animation);

  animation.PlayAnimation("Hold", true, 0, 0, 1, false);
  animation.Update(0.1);
  assert.equal(samples.count, 1);
  const palette = animation.GetMeshBoneMatrixList();
  assert.deepEqual(Array.from(palette), freshPalette(data, "Hold", 0.1));

  for (let update = 0; update < 50; update++) animation.Update(0.1);
  assert.equal(samples.count, 1, "the held pose is not sampled again");
  assert.equal(animation.GetMeshBoneMatrixList(), palette, "the palette is the one buffer");
  assert.deepEqual(Array.from(palette), freshPalette(data, "Hold", 5.1), "what a sample at the clip's later time writes");
  assert.ok(animation._baseLayer.queue[0].elapsed > 5, "the clip's time runs on");
});

test("a clip that starts moving again is sampled again, every update", t =>
{
  const data = rig();
  const animation = new Tr2GrannyAnimation();
  t.after(() => animation.Destruct());
  animation.model_ = "Ship";
  animation.SetGrannyResource(data);
  const samples = countSamples(animation);

  animation.PlayAnimation("Hold", true, 0, 0, 1, false);
  animation.Update(0.1);
  animation.Update(0.1);
  assert.equal(samples.count, 1);

  animation.PlayAnimation("Move", true, 0, 0, 1, false);
  animation.Update(0.5);
  assert.equal(samples.count, 2, "another request samples");
  const first = Array.from(animation.GetMeshBoneMatrixList());
  animation.Update(0.5);
  assert.equal(samples.count, 3, "a moving clip samples every update");
  assert.notDeepEqual(Array.from(animation.GetMeshBoneMatrixList()), first, "and its pose moves");
  assert.deepEqual(Array.from(animation.GetMeshBoneMatrixList()), freshPalette(data, "Move", 1));

  animation.PlayAnimation("Hold", true, 0, 0, 1, false);
  animation.Update(0.1);
  animation.Update(0.1);
  assert.equal(samples.count, 4, "holding still again samples once");
  assert.deepEqual(Array.from(animation.GetMeshBoneMatrixList()), freshPalette(data, "Hold", 0.1));
});

test("a named layer or a pose modifier samples every update, even over a clip that holds still", t =>
{
  const animation = new Tr2GrannyAnimation();
  t.after(() => animation.Destruct());
  animation.model_ = "Ship";
  animation.SetGrannyResource(rig());
  const samples = countSamples(animation);
  animation.PlayAnimation("Hold", true, 0, 0, 1, false);
  animation.Update(0.1);

  animation.SetPoseModifier({ ModifyPose() {} });
  animation.Update(0.1);
  animation.Update(0.1);
  assert.equal(samples.count, 3);
  animation.SetPoseModifier(null);
  animation.Update(0.1);
  animation.Update(0.1);
  assert.equal(samples.count, 4, "without the modifier it samples once, then holds");
});

test("a resource's ?tolerance lets a clip that moves less than it hold still", t =>
{
  const previous = blue.resMan;
  const manager = blue.resMan = new BlueResMan({ autoPurgePolicy: false });
  t.after(() => { manager.Clear(); blue.resMan = previous; });

  const play = tolerance =>
  {
    const resource = new TriGrannyRes();
    resource._grannyFile = rig(0.0004);
    // What the load sets from `?tolerance=N` (TriGrannyRes._DoLoad).
    CjsGrannyCurves.getFileRecord(resource._grannyFile).tolerance = tolerance;
    resource._SetPrepared(true);
    resource._SetGood(true);
    const animation = new Tr2GrannyAnimation();
    t.after(() => animation.Destruct());
    animation.model_ = "Ship";
    animation.SetGrannyResource(resource);
    const samples = countSamples(animation);
    animation.PlayAnimation("Hold", true, 0, 0, 1, false);
    for (let update = 0; update < 10; update++) animation.Update(0.1);
    return samples.count;
  };

  assert.equal(play(0), 10, "at 0 the 0.4 mm drift is sampled every update");
  assert.equal(play(1), 1, "at 1 mm the clip holds still");
});

test("a file's record compiles each of its tracks once, at the tolerance its resource set, for every clip of the file", () =>
{
  const file = rig(0.0004);
  const record = CjsGrannyCurves.getFileRecord(file);
  assert.equal(CjsGrannyCurves.getFileRecord(file), record, "one record per file");
  assert.equal(record.tolerance, 0, "0 until a resource sets it");
  for (const clip of file.animations) assert.equal(CjsGrannyCurves.getClipRecord(clip), record, "each clip finds it");

  record.tolerance = 1;
  const track = file.animations[0].trackGroups[0].transformTracks[0];
  const compiled = CjsGrannyCurves.getCompiledTrack(record, track);
  assert.equal(CjsGrannyCurves.getCompiledTrack(record, track), compiled, "one compile per track");
  assert.deepEqual(Array.from(compiled.position.constant), [ 0, 3, 0 ], "held at the file's tolerance");
});

test("animations on one file share a clip's channel map and stillness on a rig; each keeps its own knot cursors", t =>
{
  const data = rig();
  const make = () =>
  {
    const animation = new Tr2GrannyAnimation();
    t.after(() => animation.Destruct());
    animation.model_ = "Ship";
    animation.SetGrannyResource(data);
    animation.PlayAnimation("Hold", true, 0, 0, 1, false);
    animation.Update(0.1);
    return animation;
  };
  const first = make(), second = make();
  const clip = data.animations[0];

  assert.equal(second._getGrannyChannels(clip).channels, first._getGrannyChannels(clip).channels, "one channel map for both");
  assert.notEqual(second._getGrannyChannels(clip).cursors, first._getGrannyChannels(clip).cursors, "each its own cursors");
  assert.equal(CjsGrannyCurves.getRigEntry(CjsGrannyCurves.getClipRecord(clip), clip, data.models[0]).still, true, "Hold holds still on this rig");
});
