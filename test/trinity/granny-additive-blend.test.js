import test from "node:test";
import assert from "node:assert/strict";
import { Tr2GrannyAnimation } from "../../npm/dist/trinity/core/animation/Tr2GrannyAnimation.js";
import { blendAdditivePose, blendPoses } from "../../node_modules/@carbonenginejs/resources/src/formats/cmf/core/animation.js";
import { vec3 } from "../../npm/dist/global/math/vec3.js";


const identity3 = [ 1, 0, 0, 0, 1, 0, 0, 0, 1 ];
const identity4 = [ 0, 0, 0, 1 ];
const half = Math.SQRT1_2;


/** One bone record of a pose: position, orientation and scale/shear; scale is a number or per axis. */
function bone(position, orientation = identity4, scale = 1)
{
  const axes = typeof scale === "number" ? [ scale, scale, scale ] : scale;
  return {
    position: Float32Array.from(position),
    orientation: Float32Array.from(orientation),
    scaleShear: Float32Array.from([ axes[0], 0, 0, 0, axes[1], 0, 0, 0, axes[2] ])
  };
}


function closeVector(actual, expected, message, tolerance = 1e-5)
{
  for (let index = 0; index < expected.length; index++)
  {
    assert.ok(Math.abs(actual[index] - expected[index]) < tolerance, `${message}: [${Array.from(actual)}] != [${expected}]`);
  }
}


/** Rotates a vector by a pose bone's orientation. */
function rotate(record, vector)
{
  return vec3.transformQuat(vec3.create(), vector, record.orientation);
}


test("blendAdditivePose matches cmf::BlendAdditivePose by hand: non-commuting rotations and a translated base (animation.cpp:511-525)", () =>
{
  // poseA: rotated 90 degrees about X, at (1, 2, 3). Base: 90 degrees about Z, at (0, 1, 0).
  // Additive: 90 degrees about Y, at (0, 1, 0).
  const poseA = [ bone([ 1, 2, 3 ], [ half, 0, 0, half ]) ];
  const base = [ bone([ 0, 1, 0 ], [ 0, 0, half, half ]) ];
  const additive = [ bone([ 0, 1, 0 ], [ 0, half, 0, half ]) ];

  blendAdditivePose(poseA, poseA, base, additive, [ 1 ], 1);

  // Inverse(base): rotation Rz(-90), position Rz(-90)(0, -1, 0) = (-1, 0, 0).
  // Inverse(base) * additive: position Ry(90)(-1, 0, 0) + (0, 1, 0) = (0, 1, 1); rotation Rz(-90) then Ry(90).
  // poseA * delta: position Ry(90)(Rz(-90)(1, 2, 3)) + (0, 1, 1) = Ry(90)(2, -1, 3) + (0, 1, 1) = (3, 0, -1).
  closeVector(poseA[0].position, [ 3, 0, -1 ], "the delta rotates poseA's position, then adds its translation");

  // Rotation: Rx(90), then Rz(-90), then Ry(90). X goes to (0, -1, 0); Y goes to (1, 0, 0).
  closeVector(rotate(poseA[0], [ 1, 0, 0 ]), [ 0, -1, 0 ], "rotation applies poseA first, then the delta (X axis)");
  closeVector(rotate(poseA[0], [ 0, 1, 0 ]), [ 1, 0, 0 ], "rotation applies poseA first, then the delta (Y axis)");
});


test("blendAdditivePose: a zero bone weight leaves the bone; a scaled bone takes cmf::Multiply's matrix path (transforms.h:58-74)", () =>
{
  const poseA = [ bone([ 1, 2, 3 ], [ half, 0, 0, half ]), bone([ 0, 2, 0 ], identity4, 2) ];
  const base = [ bone([ 0, 1, 0 ], [ 0, 0, half, half ]), bone([ 0, 0, 0 ]) ];
  const additive = [ bone([ 0, 1, 0 ], [ 0, half, 0, half ]), bone([ 1, 0, 0 ]) ];

  blendAdditivePose(poseA, poseA, base, additive, [ 0, 1 ], 1);

  closeVector(poseA[0].position, [ 1, 2, 3 ], "weight 0 leaves the position");
  closeVector(poseA[0].orientation, [ half, 0, 0, half ], "weight 0 leaves the rotation");
  // Scale 2 at (0, 2, 0), then a unit-scale delta translating by (1, 0, 0): position (1, 2, 0), scale kept.
  closeVector(poseA[1].position, [ 1, 2, 0 ], "matrix path position");
  closeVector([ poseA[1].scaleShear[0], poseA[1].scaleShear[4], poseA[1].scaleShear[8] ], [ 2, 2, 2 ], "matrix path scale");
});


test("blendAdditivePose at half weight slerps the delta from identity (cmf::Lerp)", () =>
{
  const poseA = [ bone([ 0, 0, 0 ]) ];
  const base = [ bone([ 0, 0, 0 ]) ];
  const additive = [ bone([ 2, 0, 0 ], [ 0, 0, half, half ]) ];

  blendAdditivePose(poseA, poseA, base, additive, [ 0.5 ], 1);

  closeVector(poseA[0].position, [ 1, 0, 0 ], "half the delta's translation");
  const angle = Math.PI / 8;
  closeVector(poseA[0].orientation, [ 0, 0, Math.sin(angle), Math.cos(angle) ], "half the delta's 90-degree rotation");
});


test("blendPoses moves every bone toward poseB by its bone weight times alpha (animation.cpp:486-494)", () =>
{
  const poseA = [ bone([ 0, 0, 0 ]), bone([ 0, 4, 0 ]) ];
  const poseB = [ bone([ 2, 0, 0 ]), bone([ 0, 0, 0 ], [ 0, 0, half, half ]) ];

  blendPoses(poseA, poseA, poseB, [ 1, 0.5 ], 0.5);

  closeVector(poseA[0].position, [ 1, 0, 0 ], "weight 1 x alpha 0.5");
  closeVector(poseA[1].position, [ 0, 3, 0 ], "weight 0.5 x alpha 0.5");
  const angle = Math.PI / 16;
  closeVector(poseA[1].orientation, [ 0, 0, Math.sin(angle), Math.cos(angle) ], "a quarter of the rotation");
});


/** A two-knot linear curve, or a one-knot constant one. */
function curve(knots, controls, dimension)
{
  return { knots, controls, dimension, degree: knots.length > 1 ? 1 : 0 };
}


/** A gr2-shaped resource: Root, Child (at (0, 2, 0)) and the named 2-second animations. */
function createResource(animations)
{
  return {
    models: [{
      name: "Ship",
      skeleton: {
        bones: [
          { name: "Root", parentIndex: -1, position: [ 0, 0, 0 ], orientation: identity4, scaleShear: identity3 },
          { name: "Child", parentIndex: 0, position: [ 0, 2, 0 ], orientation: identity4, scaleShear: identity3 }
        ]
      },
      meshBindings: [ 0 ]
    }],
    meshes: [{ boneBindings: [{ name: "Root" }, { name: "Child" }] }],
    animations: Object.entries(animations).map(([ name, tracks ]) => ({
      name,
      duration: 2,
      trackGroups: [{
        name: "Ship",
        transformTracks: Object.entries(tracks).map(([ track, position ]) => ({
          name: track,
          position: curve(position.length > 3 ? [ 0, 2 ] : [ 0 ], position, 3)
        }))
      }]
    }))
  };
}


function createAnimation(animations)
{
  const animation = new Tr2GrannyAnimation();
  animation.model_ = "Ship";
  animation.SetGrannyResource(createResource(animations));
  return animation;
}


/** A bone's local position in the sampled pose. */
function local(animation, index)
{
  return Array.from(animation._runtimeModel.bones[index].position);
}


test("an override layer blends EVERY masked bone, pulling one its clip does not animate toward m_tmpPose (animation.cpp:486-494)", () =>
{
  const animation = createAnimation({
    Raise: { Root: [ 0, 0, 0 ], Child: [ 0, 5, 0 ] },
    RootOnly: { Root: [ 7, 0, 0 ] }
  });
  animation.AddAnimationLayer("upper", 1);
  animation.AddAnimationLayerBone("upper", "Child");
  animation.PlayAnimation("Raise", true, 0, 0, 1, false);
  animation.PlayLayerAnimation("upper", "RootOnly", true, 0, 0, 1, false);
  animation.Update(1);

  // Root: mask 0, keeps the base layer's sample. Child: mask 1, blended to the composite's Child, which RootOnly
  // never wrote, so the rest pose it was given when the layer was added.
  closeVector(local(animation, 0), [ 0, 0, 0 ], "unmasked Root keeps the base sample");
  closeVector(local(animation, 1), [ 0, 2, 0 ], "masked Child goes to the composite's rest value, not the base's (0, 5, 0)");
});


test("an additive layer applies its clip relative to its own frame 0 (Tr2GrannyAnimationLayer.cpp:695-718)", () =>
{
  const animation = createAnimation({
    Hold: { Root: [ 0, 0, 0 ], Child: [ 0, 2, 0 ] },
    Lift: { Child: [ 0, 2, 0, 0, 4, 0 ] }
  });
  animation.AddAnimationLayer("a", 1);
  animation.AddAnimationLayerBone("a", "Child");
  animation.SetAdditiveBlendMode(true);
  animation.PlayAnimation("Hold", true, 0, 0, 1, false);
  animation.PlayLayerAnimation("a", "Lift", true, 0, 0, 1, false);
  animation.Update(1);

  // Lift at t = 1 is (0, 3, 0); its frame 0 is (0, 2, 0): a delta of (0, 1, 0) on the base's (0, 2, 0).
  closeVector(local(animation, 1), [ 0, 3, 0 ], "frame-0 delta applied to the base pose");
});


test("quirk: m_tmpPose is shared by every named layer, so one layer's sample leaks into the next layer's masked bones (Tr2GrannyAnimation.cpp:1726)", () =>
{
  const animation = createAnimation({
    Hold: { Root: [ 0, 0, 0 ], Child: [ 0, 2, 0 ] },
    Lift: { Child: [ 0, 2, 0, 0, 4, 0 ] },
    Slide: { Root: [ 0, 0, 0, 2, 0, 0 ] }
  });
  // Sampled in name order: "a" then "b". "a" animates Child; "b" animates only Root but masks every bone.
  animation.AddAnimationLayer("a", 1);
  animation.AddAnimationLayerBone("a", "Child");
  animation.AddAnimationLayer("b", 1);
  animation.AddAnimationLayerAllBones("b");
  animation.SetAdditiveBlendMode(true);
  animation.PlayAnimation("Hold", true, 0, 0, 1, false);
  animation.PlayLayerAnimation("a", "Lift", true, 0, 0, 1, false);
  animation.PlayLayerAnimation("b", "Slide", true, 0, 0, 1, false);
  animation.Update(1);

  closeVector(local(animation, 0), [ 1, 0, 0 ], "b's own delta on Root");
  // "a" leaves Child at (0, 3, 0) in m_tmpPose. "b"'s sequencer does not write Child, so b's composite Child is
  // a's (0, 3, 0) against b's base Child at rest (0, 2, 0): a's delta is applied a second time.
  closeVector(local(animation, 1), [ 0, 4, 0 ], "Child takes a's delta twice; with a pose per layer it would be (0, 3, 0)");

  // The same layers alone each move Child by one delta.
  animation.SetLayerWeight("b", 0);
  animation.Update(0);
  closeVector(local(animation, 1), [ 0, 3, 0 ], "with b weighted out, Child carries only a's delta");
});


test("blendAdditivePose: non-uniform scale with rotation takes the matrix path and keeps the scale (transforms.h:67-72)", () =>
{
  // poseA: scale (1, 2, 3), Rx(90), at (1, 2, 3). Delta (base identity): Rz(90) at (0, 1, 0).
  const poseA = [ bone([ 1, 2, 3 ], [ half, 0, 0, half ], [ 1, 2, 3 ]) ];
  const base = [ bone([ 0, 0, 0 ]) ];
  const additive = [ bone([ 0, 1, 0 ], [ 0, 0, half, half ]) ];

  blendAdditivePose(poseA, poseA, base, additive, [ 1 ], 1);

  // ToMatrix(poseA) * ToMatrix(delta): the translation is Rz(90)(1, 2, 3) + (0, 1, 0) = (-2, 2, 3).
  closeVector(poseA[0].position, [ -2, 2, 3 ], "translation of the composed matrix");
  closeVector([ poseA[0].scaleShear[0], poseA[0].scaleShear[4], poseA[0].scaleShear[8] ], [ 1, 2, 3 ], "Decompose keeps the scale");
  // Rx(90) then Rz(90): X stays X, then goes to Y; Y goes to Z, which Rz keeps.
  closeVector(rotate(poseA[0], [ 1, 0, 0 ]), [ 0, 1, 0 ], "rotation X axis");
  closeVector(rotate(poseA[0], [ 0, 1, 0 ]), [ 0, 0, 1 ], "rotation Y axis");
});


test("an additive layer at weight 0 samples nothing, so nothing of it leaks into the next layer, where Carbon's does (Tr2GrannyAnimationLayer.cpp:702-718)", () =>
{
  const animation = createAnimation({
    Hold: { Root: [ 0, 0, 0 ], Child: [ 0, 2, 0 ] },
    Lift: { Child: [ 0, 2, 0, 0, 4, 0 ] },
    Slide: { Root: [ 0, 0, 0, 2, 0, 0 ] }
  });
  animation.AddAnimationLayer("a", 0);
  animation.AddAnimationLayerBone("a", "Child");
  animation.AddAnimationLayer("b", 1);
  animation.AddAnimationLayerAllBones("b");
  animation.SetAdditiveBlendMode(true);
  animation.PlayAnimation("Hold", true, 0, 0, 1, false);
  animation.PlayLayerAnimation("a", "Lift", true, 0, 0, 1, false);
  animation.PlayLayerAnimation("b", "Slide", true, 0, 0, 1, false);
  animation.Update(1);

  closeVector(local(animation, 0), [ 1, 0, 0 ], "b's own delta on Root");
  // "a" samples nothing at weight 0, so m_tmpPose keeps the rest Child, (0, 2, 0), and "b" adds no delta to Child.
  // Carbon samples a's Child, (0, 3, 0), into m_tmpPose, and "b" applies it, giving (0, 3, 0).
  closeVector(local(animation, 1), [ 0, 2, 0 ], "Child keeps the base layer's value");
  assert.equal(animation.GetAnimationLayer("a")._cmfBasePose, null, "a weight-0 layer samples no base");
});


test("an additive base pose is kept and shared by animations on the same clip, time and rig, with Carbon's output (Tr2GrannyAnimationLayer.cpp:702-703)", () =>
{
  const resource = createResource({
    Hold: { Root: [ 0, 0, 0 ], Child: [ 0, 2, 0 ] },
    Lift: { Child: [ 0, 2, 0, 0, 4, 0 ] }
  });
  const make = () =>
  {
    const animation = new Tr2GrannyAnimation();
    animation.model_ = "Ship";
    animation.SetGrannyResource(resource);
    animation.AddAnimationLayer("a", 1);
    animation.AddAnimationLayerBone("a", "Child");
    animation.SetAdditiveBlendMode(true);
    animation.PlayAnimation("Hold", true, 0, 0, 1, false);
    animation.PlayLayerAnimation("a", "Lift", true, 0, 0, 1, false);
    return animation;
  };
  const first = make(), second = make();
  first.Update(1);
  second.Update(1);

  closeVector(local(first, 1), [ 0, 3, 0 ], "Lift at t = 1 against its frame 0, as Carbon's sample gives");
  closeVector(local(second, 1), [ 0, 3, 0 ], "the second animation the same");
  const base = first.GetAnimationLayer("a")._cmfBasePose;
  assert.equal(second.GetAnimationLayer("a")._cmfBasePose, base, "one base pose for both");
  closeVector(base[1].position, [ 0, 2, 0 ], "Lift's frame 0");

  first.Update(0.5);
  assert.equal(first.GetAnimationLayer("a")._cmfBasePose, base, "kept from frame to frame");

  first.GetAnimationLayer("a").Cleanup();
  assert.equal(first.GetAnimationLayer("a")._cmfBasePose, null, "Cleanup lets go of the shared pose");
  closeVector(base[1].position, [ 0, 2, 0 ], "and leaves it to the other animation");
});


test("a named base pose is sampled again when its time changes (Tr2GrannyAnimationLayer.cpp:702-703)", () =>
{
  const animation = createAnimation({
    Hold: { Root: [ 0, 0, 0 ], Child: [ 0, 2, 0 ] },
    Lift: { Child: [ 0, 2, 0, 0, 4, 0 ] },
    Reference: { Child: [ 0, 2, 0, 0, 6, 0 ] }
  });
  animation.AddAnimationLayer("a", 1);
  animation.AddAnimationLayerBone("a", "Child");
  animation.SetAdditiveBlendMode(true);
  animation.PlayAnimation("Hold", true, 0, 0, 1, false);
  animation.PlayLayerAnimation("a", "Lift", true, 0, 0, 1, false);
  animation.SetLayerControlParam("a", 0.5);
  animation.SetLayerBaseAnimation("a", "Reference", 0);
  animation.Update(1);

  // Lift at 1 s is (0, 3, 0); Reference at 0 s (0, 2, 0): a delta of (0, 1, 0) on Hold's (0, 2, 0).
  closeVector(local(animation, 1), [ 0, 3, 0 ], "against the reference's first frame");

  animation.SetLayerBaseAnimation("a", "Reference", 0.5);
  animation.Update(1);
  // Reference at 1 s is (0, 4, 0): a delta of (0, -1, 0).
  closeVector(local(animation, 1), [ 0, 1, 0 ], "against the reference at its new time");
});


test("control parameters: the base layer and an additive layer sample at the parameter's fraction of the clip (Tr2GrannyAnimationLayer.cpp:667-674, 701-713)", () =>
{
  const animation = createAnimation({
    Lift: { Child: [ 0, 2, 0, 0, 4, 0 ] }
  });
  animation.AddAnimationLayer("a", 1);
  animation.AddAnimationLayerBone("a", "Child");
  animation.SetAdditiveBlendMode(true);
  animation.PlayAnimation("Lift", true, 0, 0, 1, false);
  animation.PlayLayerAnimation("a", "Lift", true, 0, 0, 1, false);
  animation.SetLayerControlParam("", 0.5);
  animation.SetLayerControlParam("a", 0.75);
  animation.Update(1.3);

  // Base: rest, then Lift at 0.5 x 2 s = (0, 3, 0), whatever the clock says. Layer a: Lift at 1.5 s over a rest
  // pose, (0, 3.5, 0), against its frame 0 (0, 2, 0): a delta of (0, 1.5, 0).
  closeVector(local(animation, 1), [ 0, 4.5, 0 ], "base at its parameter plus the additive delta at its parameter");

  animation.Update(0.4);
  closeVector(local(animation, 1), [ 0, 4.5, 0 ], "the clock does not move a control-parameter layer");
});


test("a control parameter steps by the skew rate, and its first step toward a new target spans the whole wait at the old one (Tr2GrannyAnimationLayer.cpp:1092-1122)", () =>
{
  const animation = createAnimation({
    Lift: { Child: [ 0, 2, 0, 0, 4, 0 ] }
  });
  animation.PlayAnimation("Lift", true, 0, 0, 1, false);
  animation.SetLayerControlParam("", 0.5);
  animation.SetLayerControlParamSkewRate("", 0.25);

  // Lift over 2 s: Child is (0, 2 + 2 x parameter, 0). The parameter moves 0.25 a second, updated before the sample.
  animation.Update(1);
  closeVector(local(animation, 1), [ 0, 2.5, 0 ], "one second moves the parameter to 0.25");
  animation.Update(1);
  closeVector(local(animation, 1), [ 0, 3, 0 ], "it reaches its target, 0.5");

  // At its target the update returns before it records the time, so three seconds of waiting carry into the next step.
  animation.Update(1);
  animation.Update(1);
  animation.Update(1);
  animation.SetLayerControlParam("", 0);
  animation.Update(0.5);
  closeVector(local(animation, 1), [ 0, 2, 0 ], "3.5 s at 0.25 a second covers the 0.5 to the new target in one step");
});


test("a negative skew rate still reaches its target (Tr2GrannyAnimationLayer.cpp:1105-1120; fixes Carbon known defect CE-410)", () =>
{
  const animation = createAnimation({
    Lift: { Child: [ 0, 2, 0, 0, 4, 0 ] }
  });
  animation.PlayAnimation("Lift", true, 0, 0, 1, false);
  animation.SetLayerControlParam("", 0.5);
  animation.SetLayerControlParamSkewRate("", -0.25);

  // Carbon's signed increment would move the parameter to -0.25, away from its target; the port steps by 0.25.
  animation.Update(1);
  closeVector(local(animation, 1), [ 0, 2.5, 0 ], "one second moves the parameter to 0.25, toward its target");
  animation.Update(1);
  closeVector(local(animation, 1), [ 0, 3, 0 ], "it reaches its target, 0.5");
});
