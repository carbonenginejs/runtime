import test from "node:test";
import assert from "node:assert/strict";
import { Tr2GrannyAnimation } from "../../npm/dist/trinity/core/animation/Tr2GrannyAnimation.js";
import { CjsGrannyCurves } from "../../npm/dist/trinity/curves/track/CjsGrannyCurves.js";
import { GrannyBoneOffset } from "../../npm/dist/trinity/core/index.js";
import { MarkerTag } from "../support/markerTags.js";
import { blue, BlueResMan } from "../../npm/dist/blue/index.js";
import { TriGeometryRes, TriGrannyRes } from "../../npm/dist/trinity/resources/index.js";
import { mat4 } from "../../npm/dist/global/math/index.js";
import { TriDevice } from "../../npm/dist/trinity/core/device/TriDevice.js";
import { trinity } from "../../npm/dist/trinity/index.js";


const identity3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const identity4 = [0, 0, 0, 1];

test("secondary release clears layer and pose data; reload retains the slot and expiry keeps its path", t =>
{
  const previous = blue.resMan;
  const manager = blue.resMan = new BlueResMan({ autoPurgePolicy: false });
  const animation = new Tr2GrannyAnimation();
  t.after(() => { animation.Destruct(); manager.Clear(); blue.resMan = previous; });
  const primary = createResource();
  animation.SetGrannyResource(primary);
  const secondary = new TriGrannyRes();
  secondary._grannyFile = createResource();
  secondary._SetPrepared(true);
  secondary._SetGood(true);
  animation.SetSecondaryGrannyResource("res:/secondary.gr2", secondary);
  animation.AddAnimationLayer("face", 0.5);
  animation.PlayAnimation("Move");
  animation.PlayLayerAnimation("face", "Move");
  animation.Update(0.1);
  const layer = animation.GetAnimationLayer("face");
  assert.ok(animation._baseLayer.queue.length > 0);
  assert.ok(layer.queue.length > 0);

  secondary._NotifyReleaseCachedData();
  assert.equal(animation._secondaryResources.get("res:/secondary.gr2"), secondary, "reload release retains the resource");
  assert.equal(animation.IsInitialized(), false);
  assert.equal(animation._runtimeModel, null);
  assert.equal(animation._meshBonePalette.length, 0);
  assert.equal(animation._baseLayer.queue.length, 0);
  assert.equal(layer.queue.length, 0);
  assert.equal(layer.boneMask, null);
  assert.equal(layer.weight, 0.5, "authored layer configuration survives");
  secondary._NotifyRebuildCachedData();
  assert.equal(animation.Initialize(), true, "explicit initialization rebuilds the released rig");
  assert.ok(layer.boneMask);
  manager.notify.Clear(secondary);
  assert.equal(animation._secondaryResources.has("res:/secondary.gr2"), true, "expiry keeps the path");
  assert.equal(animation._secondaryResources.get("res:/secondary.gr2"), null);
  assert.equal(manager.notify.GetByResource(secondary).length, 0);
});

test("secondary resource replacement unregisters the old resource and destruction removes aliases", t =>
{
  const previous = blue.resMan;
  const manager = blue.resMan = new BlueResMan({ autoPurgePolicy: false });
  const animation = new Tr2GrannyAnimation();
  t.after(() => { animation.Destruct(); manager.Clear(); blue.resMan = previous; });
  const first = new TriGrannyRes(), replacement = new TriGrannyRes();
  animation.SetSecondaryGrannyResource("first", first);
  animation.SetSecondaryGrannyResource("alias", first);
  animation.SetSecondaryGrannyResource("first", replacement);
  assert.equal(manager.notify.GetByResource(first).length, 1);
  assert.equal(manager.notify.GetByResource(replacement).length, 1);
  manager.notify.Clear(first);
  assert.equal(animation._secondaryResources.has("alias"), true, "expiry keeps the path");
  assert.equal(animation._secondaryResources.get("alias"), null);
  assert.equal(animation._secondaryResources.get("first"), replacement);
  animation.Destruct();
  assert.equal(animation._secondaryResources.size, 0);
  assert.equal(manager.notify.GetByOwner(animation).length, 0);
});

test("expiry clears a resource shared by the primary property and secondary map without stale links", t =>
{
  const previous = blue.resMan;
  const manager = blue.resMan = new BlueResMan({ autoPurgePolicy: false });
  const animation = new Tr2GrannyAnimation(), resource = new TriGrannyRes();
  t.after(() => { animation.Destruct(); manager.Clear(); blue.resMan = previous; });
  animation.SetGrannyResource(resource);
  animation.SetSecondaryGrannyResource("alias", resource);
  manager.notify.Clear(resource);
  assert.equal(animation.grannyRes, null);
  assert.equal(animation._secondaryResources.has("alias"), true, "expiry keeps the path");
  assert.equal(animation._secondaryResources.get("alias"), null);
  assert.equal(manager.notify.GetByOwner(animation).length, 0);
});


function explicitCurve(knots, controls, dimension, degree = 1)
{
  return { knots, controls, dimension, degree };
}


function createResource()
{
  return {
    models: [{
      name: "Ship",
      skeleton: {
        bones: [{
          name: "Root",
          parentIndex: -1,
          position: [0, 0, 0],
          orientation: identity4,
          scaleShear: identity3
        }, {
          name: "Child",
          parentIndex: 0,
          position: [0, 2, 0],
          orientation: identity4,
          scaleShear: identity3
        }]
      },
      meshBindings: [0]
    }],
    meshes: [{
      boneBindings: [{ name: "Root" }, { name: "Child" }]
    }],
    animations: [{
      name: "Move",
      duration: 2,
      trackGroups: [{
        name: "Ship",
        transformTracks: [{
          name: "Root",
          position: explicitCurve([0, 2], [0, 0, 0, 10, 0, 0], 3),
          orientation: explicitCurve([0], identity4, 4, 0),
          scaleShear: explicitCurve([0], identity3, 9, 0)
        }]
      }, {
        name: "root",
        vectorTracks: [{
          name: "Smile",
          dimension: 1,
          valueCurve: explicitCurve([0, 2], [0, 1], 1)
        }]
      }]
    }]
  };
}


function float32Bytes(values)
{
  return Array.from(new Uint8Array(new Float32Array(values).buffer));
}


function morphAnimation(name, value)
{
  return {
    name,
    duration: 2,
    trackGroups: [{
      name: "root",
      vectorTracks: [{
        name: "Mood",
        dimension: 1,
        valueCurve: explicitCurve([0], [value], 1, 0)
      }]
    }]
  };
}


test("Tr2GrannyAnimation builds and samples browser bone matrices", () =>
{
  const animation = new Tr2GrannyAnimation();
  assert.equal(animation.resPath, "");
  assert.equal(animation.model, "");
  animation.model_ = "Ship";
  assert.equal(animation.model, "Ship");
  assert.equal(animation.SetGrannyResource(createResource()), true);
  assert.equal(animation.IsInitialized(), true);
  assert.ok(animation.boneOffset instanceof GrannyBoneOffset);
  assert.equal(animation.GetMeshBoneCount(), 2);
  assert.deepEqual(animation.GetAnimationBoneList(), ["Root", "Child"]);
  assert.deepEqual(animation.GetAnimationNames(), ["Move"]);

  assert.equal(animation.PlayAnimation("Move", true, 0, 0, 1, false), true);
  assert.equal(animation.Update(1), true);
  const bones = animation.GetMeshBoneMatrixList();
  assert.equal(bones.length, 24, "two bones, Float4x3 stride 12");
  assert.ok(Math.abs(bones[3] - 5) < 1e-6, "bone 0 translation x");
  assert.ok(Math.abs(bones[15] - 5) < 1e-6, "bone 1 translation x");
  assert.ok(Math.abs(animation.GetMorphAnimations().get("Smile") - 0.5) < 1e-6);

  assert.equal(MarkerTag("Tr2GrannyAnimation", "PlayAnimation"), "adapted");
});


test("animations on one file share each clip's morph tracks and decoded curves, from the file's record", () =>
{
  const data = createResource();
  const play = () =>
  {
    const animation = new Tr2GrannyAnimation();
    animation.model_ = "Ship";
    animation.SetGrannyResource(data);
    animation.PlayAnimation("Move", true, 0, 0, 1, false);
    animation.Update(1);
    return animation;
  };
  const first = play(), second = play();

  const tracks = first.GetAnimationLayer(null).queue[0].morphTracks;
  assert.deepEqual(tracks.map(track => track.name), [ "Smile" ]);
  assert.equal(second.GetAnimationLayer(null).queue[0].morphTracks, tracks, "one list for every play of the clip");
  assert.equal(CjsGrannyCurves.getClipRecord(data.animations[0]).morphTracks.get(data.animations[0]), tracks, "kept on the file's record");
  assert.ok(Math.abs(second.GetMorphAnimations().get("Smile") - 0.5) < 1e-6, "and sampled as before");
});


test("Tr2GrannyAnimation applies post-sample bone offsets before world composition", () =>
{
  const animation = new Tr2GrannyAnimation();
  animation.model_ = "Ship";
  animation.SetGrannyResource(createResource());
  animation.boneOffset.SetOffset("Root", 2, 0, 0);
  animation.PlayAnimation("Move", true, 0, 0, 1, false);
  animation.Update(1);

  const bones = animation.GetMeshBoneMatrixList();
  assert.ok(Math.abs(bones[3] - 7) < 1e-6, "bone 0 translation x");
  assert.ok(Math.abs(bones[15] - 7) < 1e-6, "bone 1 translation x");

  animation.boneOffset.ClearTransforms();
  animation.Update(0);
  assert.ok(Math.abs(animation.GetMeshBoneMatrixList()[3] - 5) < 1e-6);
});


/** A one-bone CMF rig whose animations are `animations`, bound as the mesh's shared geometry. */
function cmfRig(animations)
{
  const geometry = new TriGeometryRes();
  geometry.ReadCMFFile({
    skeletons: [ {
      name: "rig",
      bones: [ "root" ],
      parents: [ 0xffffffff ],
      restTransforms: [ { position: [ 0, 0, 0 ], rotation: [ 0, 0, 0, 1 ], scale: [ 1, 1, 1 ] } ],
      invBindTransforms: [ mat4.create() ]
    } ],
    meshes: [],
    animations
  });
  // A loaded geometry is prepared and good; the controller builds its rig when the notify link is added
  // (BlueAsyncRes.cpp:275-278).
  geometry._SetPrepared(true);
  geometry._SetGood(true);
  const animation = new Tr2GrannyAnimation();
  animation.SetSharedGeometryRes(geometry);
  return animation;
}


test("a CMF rig registers its clip's MorphTarget channels at play and samples them (Tr2GrannyAnimationLayer.cpp:367-375, 604-631)", () =>
{
  const animation = cmfRig([ {
    name: "ModernMorph",
    duration: 2,
    channels: [
      { target: "Brow", targetType: "MorphTarget", curveIndex: 0 },
      { target: "Blink", targetType: "MorphTarget", curveIndex: 1 }
    ],
    curves: [{
      valueDimension: 1,
      interpolation: "Linear",
      knotType: "Float32",
      valueType: "Float32",
      knotCount: 2,
      knots: float32Bytes([0, 2]),
      values: float32Bytes([0, 2])
    }, {
      valueDimension: 1,
      interpolation: "Step",
      knotType: "Float32",
      valueType: "Float32",
      knotCount: 2,
      knots: float32Bytes([0, 2]),
      values: float32Bytes([0.25, 0.75])
    }]
  } ]);
  assert.equal(animation.IsUsingCMF(), true);
  assert.equal(animation.IsInitialized(), true);

  animation.PlayAnimation("ModernMorph", true, 0, 0, 1, false);
  assert.deepEqual(animation.GetAnimationLayer(null).queue[0].morphTracks.map(track => track.name), [ "Brow", "Blink" ], "registered at play");
  animation.Update(1);

  const morphs = animation.GetMorphAnimations();
  assert.ok(Math.abs(morphs.get("Brow") - 1) < 1e-6);
  assert.ok(Math.abs(morphs.get("Blink") - 0.25) < 1e-6);
  // Carbon returns the map by const reference (Tr2GrannyAnimation.h:157): the same live map each time.
  assert.equal(animation.GetMorphAnimations(), morphs);

  animation.ClearAnimations();
  animation.Update(0);
  assert.equal(animation.GetMorphAnimations().size, 0);
});


test("a CMF clip's curves are decoded once on its file's record, for every animation on the file", () =>
{
  const first = cmfRig([ cmfMorphClip("A", "Brow", 0.5) ]);
  const second = new Tr2GrannyAnimation();
  second.SetSharedGeometryRes(first._geometryRes);
  first.PlayAnimation("A", true, 0, 0, 1, false);
  second.PlayAnimation("A", true, 0, 0, 1, false);

  const curve = first.GetAnimationLayer(null).queue[0].morphTracks[0].cmfCurve;
  assert.equal(second.GetAnimationLayer(null).queue[0].morphTracks[0].cmfCurve, curve, "one decode for both");
});


/** A CMF clip of `duration` seconds with one MorphTarget channel `target`, held at `value`. */
function cmfMorphClip(name, target, value, duration = 2)
{
  return {
    name,
    duration,
    channels: [ { target, targetType: "MorphTarget", curveIndex: 0 } ],
    curves: [ {
      valueDimension: 1,
      interpolation: "Step",
      knotType: "Float32",
      valueType: "Float32",
      knotCount: 2,
      knots: float32Bytes([ 0, duration ]),
      values: float32Bytes([ value, value ])
    } ]
  };
}


test("quirk: a delayed or chained CMF play never samples its morph tracks (Tr2GrannyAnimationLayer.cpp:803-811 with animation.cpp:697-700)", () =>
{
  const animation = cmfRig([ cmfMorphClip("A", "Brow", 0.5), cmfMorphClip("B", "Blink", 0.75) ]);
  const layer = animation.GetAnimationLayer(null);

  // Delayed: not active at the first sample, so FreeCompletedControls drops its tracks before it starts.
  animation.PlayAnimation("B", true, 0, 0.5, 1, false);
  animation.Update(0.1);
  assert.equal(layer.queue[0].morphTracks, null, "dropped while delayed");
  animation.Update(1);
  assert.ok(layer.queue[0].elapsed > 0, "the clip now plays");
  assert.equal(animation.GetMorphAnimations().has("Blink"), false, "its morphs are never sampled");

  // A delay that has run by the first sample keeps them, as Carbon's player is active there.
  animation.PlayAnimation("B", true, 0, 0.05, 1, false);
  animation.Update(0.1);
  assert.ok(Math.abs(animation.GetMorphAnimations().get("Blink") - 0.75) < 1e-6);

  // Chained behind a playing clip: delayed by its remainder (cpp:231-250), so dropped, and never sampled once it plays.
  animation.PlayAnimation("A", true, 0, 0, 1, false);
  animation.Update(0.5);
  animation.PlayAnimation("B", false, 0, 0, 1, false);
  animation.Update(0.5);
  assert.ok(Math.abs(animation.GetMorphAnimations().get("Brow") - 0.5) < 1e-6, "the playing clip keeps its morphs");
  assert.equal(layer.queue[1].morphTracks, null, "the chained clip's are dropped");
  animation.Update(1.5);
  assert.equal(layer.queue[0].name, "B");
  assert.equal(animation.GetMorphAnimations().has("Blink"), false);

  // Chained behind a finished clip with no delay: Carbon's player starts at once and keeps its morphs.
  animation.PlayAnimation("A", true, 1, 0, 1, false);
  animation.Update(3);
  animation.PlayAnimation("B", false, 0, 0, 1, false);
  animation.Update(0.5);
  assert.equal(layer.queue[0].name, "B");
  assert.ok(Math.abs(animation.GetMorphAnimations().get("Blink") - 0.75) < 1e-6);
});


test("quirk: a play stopped mid-loop with a delay samples its morph tracks once past its stop (Tr2GrannyAnimationLayer.cpp:604-661 with :801-828)", () =>
{
  // CMF: the stopped player is not active, but SampleMorphTracks does not ask, and FreeCompletedControls runs after it.
  const cmf = cmfRig([ cmfMorphClip("A", "Brow", 0.5) ]);
  const cmfLayer = cmf.GetAnimationLayer(null);
  cmf.PlayAnimation("A", true, 0, 0, 1, false);
  cmf.Update(0.5);
  cmf.StopAnimations(0.3);
  cmf.Update(0.2);
  assert.ok(Math.abs(cmf.GetMorphAnimations().get("Brow") - 0.5) < 1e-6, "before the stop");
  cmf.Update(0.2);
  assert.equal(cmfLayer.queue.length, 0, "retired at its stop");
  assert.ok(Math.abs(cmf.GetMorphAnimations().get("Brow") - 0.5) < 1e-6, "sampled once more past its stop");
  assert.equal(cmfLayer._finishedAnimations[0].morphTracks, null, "then its tracks go");
  cmf.Update(0.1);
  assert.equal(cmf.GetMorphAnimations().has("Brow"), false);

  // Granny: the control completes at the stop and is freed after the same sample.
  const granny = new Tr2GrannyAnimation();
  granny.model_ = "Ship";
  granny.SetGrannyResource(createResource());
  assert.equal(granny.IsUsingCMF(), false);
  granny.PlayAnimation("Move", true, 0, 0, 1, false);
  granny.Update(0.5);
  granny.StopAnimations(0.5);
  granny.Update(0.6);
  assert.equal(granny.GetAnimationLayer(null).queue.length, 0);
  assert.ok(Math.abs(granny.GetMorphAnimations().get("Smile") - 0.55) < 1e-6, "sampled at local time 1.1");
  granny.Update(0.1);
  assert.equal(granny.GetMorphAnimations().has("Smile"), false);

  // Stopped past its last loop: local time is the loop duration, so nothing is sampled (cmf animation.cpp:717-731).
  cmf.PlayAnimation("A", true, 1, 0, 1, false);
  cmf.Update(1.5);
  cmf.StopAnimations(0.4);
  cmf.Update(0.6);
  assert.equal(cmfLayer.queue.length, 0);
  assert.equal(cmf.GetMorphAnimations().has("Brow"), false);
});


/** A 2-second CMF clip with one linear bone channel on "root", from `from` to `to`. */
function cmfBoneClip(name, targetType, from, to)
{
  return {
    name,
    duration: 2,
    channels: [ { target: "root", targetType, curveIndex: 0 } ],
    curves: [ {
      valueDimension: 3,
      interpolation: "Linear",
      knotType: "Float32",
      valueType: "Float32",
      knotCount: 2,
      knots: float32Bytes([ 0, 2 ]),
      values: float32Bytes([ ...from, ...to ])
    } ]
  };
}


test("quirk: under a control parameter a CMF player stopped with a delay keeps posing bones until StopAnimations or a replace removes it (Tr2GrannyAnimationLayer.cpp:460-475, :667-674)", () =>
{
  const animation = cmfRig([ cmfBoneClip("Slide", "BonePosition", [ 0, 0, 0 ], [ 2, 0, 0 ]), cmfBoneClip("Grow", "BoneScale", [ 1, 1, 1 ], [ 3, 3, 3 ]) ]);
  const layer = animation.GetAnimationLayer(null);
  const root = () => animation._runtimeModel.bones[0];
  layer.SetControlParam(0.5);

  animation.PlayAnimation("Slide", true, 0, 0, 1, false);
  animation.Update(0.1);
  assert.ok(Math.abs(root().position[0] - 1) < 1e-6, "sampled at half its loop");

  // The stop passes: the request retires, but Carbon's sequencer keeps the player, and every player is sampled.
  animation.StopAnimations(0.3);
  animation.Update(0.5);
  assert.equal(layer.queue.length, 0);
  assert.equal(layer._finishedAnimations.length, 1, "the sequencer keeps it");
  assert.ok(Math.abs(root().position[0] - 1) < 1e-6, "still posing past its stop");

  // An enqueued play samples after it, in play order; the finished player still writes its position.
  animation.PlayAnimation("Grow", false, 0, 0, 1, false);
  animation.Update(0.1);
  assert.ok(Math.abs(root().position[0] - 1) < 1e-6, "the finished player's position");
  assert.ok(Math.abs(root().scaleShear[0] - 2) < 1e-6, "the playing clip's scale");

  // StopAnimations removes finished players (RemoveFinishedAnimations, cpp:474).
  animation.StopAnimations(0.5);
  animation.Update(0.1);
  assert.equal(layer._finishedAnimations.length, 0);
  assert.ok(Math.abs(root().position[0]) < 1e-6, "rest-posed: nothing writes the position now");

  // A replace play clears them (ClearAnimations, cpp:226-229).
  animation.Update(0.5);
  assert.equal(layer._finishedAnimations.length, 1, "Grow finished at its stop");
  animation.PlayAnimation("Slide", true, 0, 0, 1, false);
  assert.equal(layer._finishedAnimations.length, 0);

  // Granny frees a complete control (cpp:814-825), so a stopped gr2 clip stops posing.
  const granny = new Tr2GrannyAnimation();
  granny.model_ = "Ship";
  granny.SetGrannyResource(createResource());
  const grannyLayer = granny.GetAnimationLayer(null);
  grannyLayer.SetControlParam(0.5);
  granny.PlayAnimation("Move", true, 0, 0, 1, false);
  granny.Update(0.1);
  assert.ok(Math.abs(granny._runtimeModel.bones[0].position[0] - 5) < 1e-6);
  granny.StopAnimations(0.3);
  granny.Update(0.5);
  assert.equal(grannyLayer._finishedAnimations.length, 0);
  assert.ok(Math.abs(granny._runtimeModel.bones[0].position[0]) < 1e-6, "rest-posed");
});


test("a stop pinned after a held clip's end is reached, and the clip retires there (cmf animation.cpp:734-746)", () =>
{
  const animation = new Tr2GrannyAnimation();
  animation.model_ = "Ship";
  animation.SetGrannyResource(createResource());
  const layer = animation.GetAnimationLayer(null);

  // A finite clip that is not cleared when done holds its last pose.
  animation.PlayAnimation("Move", true, 1, 0, 1, false);
  animation.Update(2.5);
  assert.equal(layer.queue.length, 1, "held at its end");
  assert.ok(Math.abs(animation._runtimeModel.bones[0].position[0] - 10) < 1e-6);

  // Carbon: SetStopTime(now + delay); time runs on, so the stop comes.
  animation.StopAnimations(0.5);
  animation.Update(0.3);
  assert.equal(layer.queue.length, 1, "before its stop");
  assert.ok(Math.abs(layer.GetAnimationRemainingTime() - 0.2) < 1e-6, "the time to its stop shrinks");
  animation.Update(0.3);
  assert.equal(layer.queue.length, 0, "retired at its stop");

  // The layer is free: a new enqueued play starts at once.
  animation.PlayAnimation("Move", false, 1, 0, 1, false);
  animation.Update(1);
  assert.ok(Math.abs(animation._runtimeModel.bones[0].position[0] - 5) < 1e-6);
});


test("a CMF clip not cleared when done goes inactive at its natural end; a delayed stop revives it at its end (cmf animation.cpp:602-616, :697-700, :734-746)", () =>
{
  const clips = () => [ cmfBoneClip("Slide", "BonePosition", [ 0, 0, 0 ], [ 2, 0, 0 ]), cmfBoneClip("Still", "BonePosition", [ 0, 0, 0 ], [ 0, 0, 0 ]) ];
  const x = animation => animation._runtimeModel.bones[0].position[0];

  // Base layer: the sequencer writes nothing past the end, so the persistent pose keeps the last sample, not the end.
  const base = cmfRig(clips());
  const layer = base.GetAnimationLayer(null);
  base.PlayAnimation("Slide", true, 1, 0, 1, false);
  base.Update(1.5);
  assert.ok(Math.abs(x(base) - 1.5) < 1e-6);
  base.Update(1);
  assert.equal(layer.queue.length, 1, "the sequencer keeps the player");
  assert.ok(Math.abs(x(base) - 1.5) < 1e-6, "inactive: the last sample stays, not the end pose (2)");

  // StopAnimations(delay) pins an explicit stop after now (cpp:467-469), so the player is active again and samples
  // its clamped end (GetLocalTime, animation.cpp:717-731) until then.
  base.StopAnimations(0.5);
  base.Update(0.1);
  assert.ok(Math.abs(x(base) - 2) < 1e-6, "revived at its end");
  base.Update(0.5);
  assert.equal(layer.queue.length, 0, "retired at the pinned stop");

  // Additive layer: past the end no player is active, so the layer adds nothing (cpp:693-719).
  const additive = cmfRig(clips());
  additive.AddAnimationLayer("a", 1);
  additive.AddAnimationLayerBone("a", "root");
  additive.SetAdditiveBlendMode(true);
  additive.PlayAnimation("Still", true, 0, 0, 1, false);
  additive.PlayLayerAnimation("a", "Slide", true, 1, 0, 1, false);
  additive.Update(1.5);
  assert.ok(Math.abs(x(additive) - 1.5) < 1e-6, "the delta at 1.5 s");
  additive.Update(1);
  assert.ok(Math.abs(x(additive)) < 1e-6, "no delta once the clip has ended");

  // Override layer: the sequencer writes nothing into m_tmpPose, so the layer blends toward its stale value, the
  // last sample (cpp:730-734).
  const override = cmfRig(clips());
  override.AddAnimationLayer("a", 1);
  override.AddAnimationLayerBone("a", "root");
  override.PlayAnimation("Still", true, 0, 0, 1, false);
  override.PlayLayerAnimation("a", "Slide", true, 1, 0, 1, false);
  override.Update(1.5);
  override.Update(1);
  assert.ok(Math.abs(x(override) - 1.5) < 1e-6, "blended toward the stale composite, not the end pose (2)");

  // A zero-duration finite clip stops where it starts (AdjustStopTime: stop = start), so it never samples.
  const point = cmfRig([ { ...cmfBoneClip("Point", "BonePosition", [ 4, 0, 0 ], [ 4, 0, 0 ]), duration: 0 } ]);
  point.PlayAnimation("Point", true, 1, 0, 1, false);
  point.Update(0.1);
  assert.ok(Math.abs(x(point)) < 1e-6, "rest pose");
});


test("AddAnimationLayer makes a layer named \"\", and null finds the base layer (Tr2GrannyAnimation.cpp:2066-2075)", () =>
{
  const animation = new Tr2GrannyAnimation();
  animation.model_ = "Ship";
  animation.SetGrannyResource(createResource());
  assert.equal(animation.GetAnimationLayer(""), null);
  animation.AddAnimationLayer("", 0.5);
  assert.equal(animation.GetAnimationLayer("").GetLayerWeight(), 0.5);
  animation.AddAnimationLayer(null, 0.25);
  assert.equal(animation._layers.size, 1, "null names the base layer, which exists");
  assert.equal(animation.GetAnimationLayer(null).GetLayerWeight(), 1);
});


test("a CMF file with no skeleton cleans up the layers and still tells its notify targets (Tr2GrannyAnimation.cpp:664-698)", () =>
{
  const animation = cmfRig([ { name: "Clip", duration: 1, channels: [], curves: [] } ]);
  animation.AddAnimationLayer("face");
  animation.PlayLayerAnimation("face", "Clip", true, 0, 0, 1, false);
  const told = [];
  animation.AddNotifyTarget({ RebuildCachedData: resource => told.push(resource), ReleaseCachedData() {} });

  const empty = new TriGeometryRes();
  empty.ReadCMFFile({ skeletons: [], meshes: [], animations: [] });
  // Prepared and good, as a loaded file is: the rebuild returns early for a data source that is not good (cpp:577-582).
  empty._SetPrepared(true);
  empty._SetGood(true);
  animation.SetSharedGeometryRes(empty);
  assert.equal(animation.IsInitialized(), false);
  assert.deepEqual(told, [ empty ], "told once, with the new geometry");
  assert.equal(animation.GetAnimationLayer("face").queue.length, 0, "the built layer's players went with its Cleanup");
});


test("Tr2GrannyAnimation samples layers in native lexical order for morph replacement", () =>
{
  const resource = createResource();
  resource.animations.push(morphAnimation("AMood", 3), morphAnimation("ZMood", 2));

  const animation = new Tr2GrannyAnimation();
  animation.model_ = "Ship";
  animation.SetGrannyResource(resource);
  animation.AddAnimationLayer("z-layer", 0.5);
  animation.AddAnimationLayer("a-layer", 1);
  animation.PlayLayerAnimation("z-layer", "ZMood", true, 0, 0, 1, false);
  animation.PlayLayerAnimation("a-layer", "AMood", true, 0, 0, 1, false);
  animation.Update(0.5);
  assert.equal(animation.GetMorphAnimations().get("Mood"), 1,
    "z-layer is sampled after a-layer and replaces it");

  animation.SetAdditiveBlendMode(true);
  animation.Update(0);
  assert.equal(animation.GetMorphAnimations().get("Mood"), 4);
});


test("Tr2GrannyAnimation freezes a negative-speed clip, and handles paused and masked-layer playback", () =>
{
  const animation = new Tr2GrannyAnimation();
  animation.model_ = "Ship";
  animation.SetGrannyResource(createResource());
  // cmf AnimationPlayer::SetSpeed clamps to 0 (animation.cpp:634-638): a negative speed holds the first frame for ever.
  animation.PlayAnimation("Move", true, 0, 0, -1, false);
  animation.Update(0.5);
  assert.ok(Math.abs(animation.GetMeshBoneMatrixList()[3]) < 1e-6);
  assert.equal(animation.GetAnimationLayer(null).GetAnimationRemainingTime(), Infinity);

  animation.PlayAnimation("Move", true, 0, 0, 1, false);
  animation.Update(0.5);
  assert.ok(Math.abs(animation.GetMeshBoneMatrixList()[3] - 2.5) < 1e-6);
  // Pausing reads the renderer's animation clock (Tr2GrannyAnimation.cpp:2013-2031).
  const previousDevice = trinity.device;
  trinity.device = new TriDevice();
  try
  {
    animation.TogglePauseAnimations(true);
    animation.Update(1);
    assert.ok(Math.abs(animation.GetMeshBoneMatrixList()[3] - 2.5) < 1e-6);
    animation.TogglePauseAnimations(false);
  }
  finally { trinity.device = previousDevice; }

  animation.AddAnimationLayer("upper", 0.5);
  animation.AddAnimationLayerBone("upper", "Child");
  assert.equal(animation.PlayLayerAnimation("upper", "Move", true, 0, 0, 1, false), true);
  assert.equal(animation.GetLayerWeight("upper"), 0.5);
  animation.RemoveAnimationLayerBone("upper", "Child");
  animation.ClearAnimationLayers();
  assert.equal(animation.GetLayerWeight("upper"), 0);
});


test("Tr2GrannyAnimation layer bone masks follow Carbon's single weight array", () =>
{
  const resource = createResource();
  // A Granny track mask is a numeric extended-data member of its name on each bone.
  resource.models[0].skeleton.bones[1].extendedData = { Upper: 0.5 };
  const mask = (animation, name) => Array.from(animation.GetAnimationLayer(name).boneMask);

  const animation = new Tr2GrannyAnimation();
  animation.model_ = "Ship";
  // Before the rig: names are recorded, AddAllBones finds no bones.
  animation.AddAnimationLayer("early", 1);
  animation.AddAnimationLayerBone("early", "Child");
  animation.AddAnimationLayer("all", 1);
  animation.AddAnimationLayerAllBones("all");
  assert.equal(animation.GetAnimationLayer("early").boneMask, null);
  animation.SetGrannyResource(resource);

  // Building the rig sets named bones to the layer's default weight, 0 for an
  // added layer (Tr2GrannyAnimationLayer.cpp:112-119), so "early" moves nothing.
  assert.deepEqual(mask(animation, "early"), [0, 0]);
  assert.deepEqual(mask(animation, "all"), [0, 0]);
  assert.deepEqual(Array.from(animation.GetAnimationLayer(null).boneMask), [1, 1]);

  // After the rig: AddBone and AddAllBones set weight 1.
  animation.AddAnimationLayer("late", 1);
  animation.AddAnimationLayerBone("late", "Child");
  assert.deepEqual(mask(animation, "late"), [0, 1]);
  animation.AddAnimationLayerAllBones("all");
  assert.deepEqual(mask(animation, "all"), [1, 1]);

  // A track mask replaces the whole array; RemoveBone zeroes a masked bone too.
  animation.AddAnimationLayerWithTrackMask("masked", "Upper");
  assert.deepEqual(mask(animation, "masked"), [0, 0.5]);
  animation.AddAnimationLayerBone("masked", "Root");
  assert.deepEqual(mask(animation, "masked"), [1, 0.5]);
  animation.AddAnimationLayerWithTrackMask("masked", "Upper");
  assert.deepEqual(mask(animation, "masked"), [0, 0.5]);
  animation.RemoveAnimationLayerBone("masked", "Child");
  assert.deepEqual(mask(animation, "masked"), [0, 0]);

  // A rebuilt rig re-applies the mask name, then the named bones at weight 0.
  animation.AddAnimationLayerBone("masked", "Child");
  assert.deepEqual(mask(animation, "masked"), [0, 1]);
  animation.SetGrannyResource(createResource());
  assert.deepEqual(mask(animation, "masked"), [0, 0]);
});


test("Tr2GrannyAnimation runs the pose modifier after sampling without compounding", () =>
{
  const animation = new Tr2GrannyAnimation();
  animation.model_ = "Ship";
  animation.SetGrannyResource(createResource());
  animation.PlayAnimation("Move", true, 0, 0, 1, false);

  const seen = [];
  const modifier = {
    ModifyPose(skeleton, pose)
    {
      seen.push(skeleton.bones.slice());
      // In-place modification aliases the live pose (Carbon cmf::SkeletonPose&).
      pose.boneTransforms[0].position[0] += 100;
    }
  };
  assert.equal(animation.GetPoseModifier(), null);
  animation.SetPoseModifier(modifier);
  assert.equal(animation.GetPoseModifier(), modifier);

  animation.Update(1);
  let bones = animation.GetMeshBoneMatrixList();
  assert.ok(Math.abs(bones[3] - 105) < 1e-6, "sampled 5 plus the modifier's 100");

  // A second frame at the same clock must NOT compound the modifier's own
  // output (Carbon restores m_sampledPose first, Tr2GrannyAnimation.cpp:1704-1709).
  animation.Update(0);
  bones = animation.GetMeshBoneMatrixList();
  assert.ok(Math.abs(bones[3] - 105) < 1e-6, "no frame-over-frame compounding");
  assert.equal(seen.length, 2);
  assert.deepEqual(seen[0], ["Root", "Child"]);

  animation.SetPoseModifier(null);
  animation.Update(0);
  bones = animation.GetMeshBoneMatrixList();
  assert.ok(Math.abs(bones[3] - 5) < 1e-6, "cleared modifier leaves the sampled pose");
});


test("Tr2GrannyAnimation.StopAnimations pins a stop time and clears the queue", () =>
{
  // Immediate stop: the active animation is removed and, as Carbon never
  // rest-poses m_pose per frame (cpp:1704-1717), the bone keeps its last pose.
  const immediate = new Tr2GrannyAnimation();
  immediate.model_ = "Ship";
  immediate.SetGrannyResource(createResource());
  immediate.PlayAnimation("Move", true, 0, 0, 1, false);
  immediate.Update(1);
  assert.ok(Math.abs(immediate.GetMeshBoneMatrixList()[3] - 5) < 1e-6);
  immediate.StopAnimations(0);
  immediate.Update(0);
  assert.ok(Math.abs(immediate.GetMeshBoneMatrixList()[3] - 5) < 1e-6, "immediate stop holds the last pose");

  // Delayed stop: playback continues until the pinned stop time, then ends;
  // pending queue entries are dropped at the call.
  const delayed = new Tr2GrannyAnimation();
  delayed.model_ = "Ship";
  delayed.SetGrannyResource(createResource());
  delayed.PlayAnimation("Move", true, 0, 0, 1, false);
  delayed.PlayAnimation("Move", true, 0, 0, 1, false);
  delayed.Update(1);
  delayed.StopAnimations(1);
  delayed.Update(0.5);
  assert.ok(Math.abs(delayed.GetMeshBoneMatrixList()[3] - 7.5) < 1e-6,
    "still sampling before the stop time");
  delayed.Update(0.6);
  assert.ok(Math.abs(delayed.GetMeshBoneMatrixList()[3] - 7.5) < 1e-6,
    "past the stop time the animation is retired and the last pose held");
  delayed.Update(1);
  assert.ok(Math.abs(delayed.GetMeshBoneMatrixList()[3] - 7.5) < 1e-6,
    "the pending entry was dropped by the stop, not resumed");
});
