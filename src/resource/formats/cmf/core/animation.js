// CMF animation curve evaluation and pose blending.
//
// Source: mesh/src/cmf/animation.cpp (FindKnotInterval :30-58, SampleCurve
// :140-158, SampleQuaternionCurve :203-226, SampleScalarCurve :308-311, RestPose :451-456, BlendPoses
// :486-494, BlendAdditivePose :511-525), mesh/include/cmf/transforms.h (Lerp,
// Inverse, Multiply) and math/include/Quaternion_inline.h (Slerp :244-266, as
// Quaternion.slerp).
//
// Carbon reads knots and values through typed element streams on every sample
// (GetKnotStream/GetValueStream, :120-137). Here a curve is decoded once to
// Float32 arrays, since the payload holds them as tagged byte arrays and a
// per-frame decode would dominate the cost; sampling then reads plain arrays.
import { Matrix, Matrix3, Quaternion, Vector3, directXMath } from "@carbonenginejs/math";
import { decodeElementArray } from "./utils/vertex.js";

/**
 * Decodes a CMF animation curve's tagged byte arrays into plain Float32 knots
 * and values.
 *
 * @param {import("./helpers.js").CmfAnimationCurve} curve A CMF AnimationCurve: valueDimension, interpolation,
 *   knotType, valueType, knots, values.
 * @returns {import("./helpers.js").CmfDecodedCurve} The decoded knots and values.
 */
export function decodeAnimationCurve(curve)
{
    return {
        dimension: curve.valueDimension,
        interpolation: curve.interpolation,
        knots: Float32Array.from(decodeElementArray(curve.knots, curve.knotType)),
        values: Float32Array.from(decodeElementArray(curve.values, curve.valueType))
    };
}

/**
 * A knot interval, as Carbon's FindKnotInterval returns it by value.
 * @typedef {object} CmfKnotInterval
 * @property {number} knotIndex0 The left knot.
 * @property {number} knotIndex1 The right knot.
 * @property {number} time How far between them the sample lies, 0 to 1.
 */

/**
 * The one interval findKnotInterval writes, made once; a sampler reads it before the next sample.
 * @type {CmfKnotInterval}
 */
const knotInterval = { knotIndex0: 0, knotIndex1: 0, time: 0 };

/**
 * Carbon FindKnotInterval (animation.cpp:30-58): the two knots bracketing
 * `time` and how far between them it lies. Before the first knot it answers
 * knot 0 at 0; past the last, the last knot at 1.
 *
 * @adapted Carbon returns the interval by value; this writes the module's one interval, which the samplers read at once.
 * @param {Float32Array} knots The knot times.
 * @param {number} time The sample time.
 * @returns {CmfKnotInterval} The module's interval.
 */
function findKnotInterval(knots, time)
{
    const interval = knotInterval;
    interval.knotIndex0 = 0;
    interval.knotIndex1 = 0;
    interval.time = 0;
    if (knots.length === 0 || time < knots[0])
    {
        return interval;
    }
    let knot0 = knots[0];
    interval.knotIndex1 = 1;
    interval.time = 1;
    while (interval.knotIndex1 < knots.length)
    {
        const knot1 = knots[interval.knotIndex1];
        if (time < knot1)
        {
            interval.time = (time - knot0) / (knot1 - knot0);
            return interval;
        }
        interval.knotIndex0++;
        interval.knotIndex1++;
        knot0 = knot1;
    }
    interval.knotIndex1 = interval.knotIndex0;
    return interval;
}

/**
 * Carbon SampleCurve (animation.cpp:140-158): Step holds the left knot's
 * value, Linear lerps componentwise. Any other interpolation answers zeros,
 * as Carbon's `default: return {}` does.
 *
 * @param {ArrayLike<number>} out Receives `dimension` components.
 * @param {import("./helpers.js").CmfDecodedCurve} curve A decoded curve (decodeAnimationCurve).
 * @param {number} time The sample time.
 * @returns {ArrayLike<number>} out.
 */
export function sampleAnimationCurve(out, curve, time)
{
    const dimension = curve.dimension;
    const values = curve.values;
    const interval = findKnotInterval(curve.knots, time);
    const a = interval.knotIndex0 * dimension;
    const b = interval.knotIndex1 * dimension;
    switch (curve.interpolation)
    {
        case "Step":
            for (let i = 0; i < dimension; i++) out[i] = values[a + i];
            return out;
        case "Linear":
            for (let i = 0; i < dimension; i++) out[i] = values[a + i] + (values[b + i] - values[a + i]) * interval.time;
            return out;
        default:
            for (let i = 0; i < dimension; i++) out[i] = 0;
            return out;
    }
}

/**
 * Carbon SampleQuaternionCurve (animation.cpp:203-226): as sampleAnimationCurve
 * for Step, but Linear interpolates with Carbon's Slerp
 * (Quaternion_inline.h:244-266) - shortest arc, falling back to a plain lerp
 * when the two are within 0.001 of parallel. Components are x, y, z, w.
 *
 * @param {ArrayLike<number>} out Receives the quaternion.
 * @param {import("./helpers.js").CmfDecodedCurve} curve A decoded 4-component curve.
 * @param {number} time The sample time.
 * @returns {ArrayLike<number>} out.
 */
export function sampleQuaternionCurve(out, curve, time)
{
    if (curve.interpolation !== "Linear")
    {
        return sampleAnimationCurve(out, curve, time);
    }
    const values = curve.values;
    const interval = findKnotInterval(curve.knots, time);
    const a = interval.knotIndex0 * 4;
    const b = interval.knotIndex1 * 4;
    Quaternion.set(knotQuat0, values[a], values[a + 1], values[a + 2], values[a + 3]);
    Quaternion.set(knotQuat1, values[b], values[b + 1], values[b + 2], values[b + 3]);
    return Quaternion.slerp(out, knotQuat0, knotQuat1, interval.time);
}

// Scratch for sampleQuaternionCurve's two knots.
const knotQuat0 = Quaternion.create();
const knotQuat1 = Quaternion.create();

/**
 * Carbon: cmf::SampleScalarCurve (mesh/src/cmf/animation.cpp:308-311)
 *
 * SampleCurve<float>: a one-component curve's value at `time`, as a float.
 *
 * @param {import("./helpers.js").CmfDecodedCurve} curve A decoded one-component curve (decodeAnimationCurve).
 * @param {number} time The sample time.
 * @returns {number} The value.
 */
export function sampleScalarCurve(curve, time)
{
    return sampleAnimationCurve(scalarSample, curve, time)[0];
}

// Scratch for sampleScalarCurve: a float, as Carbon's SampleCurve<float> returns.
const scalarSample = new Float32Array(1); // alloc: module scratch, made once at load.


/*
 * Poses. A pose is an array of bone records `{ position: vec3, orientation: quat, scaleShear: mat3 }`, one per
 * skeleton bone (Tr2GrannyAnimation's runtime bones are one, so its live pose is its bones). A cmf::Transform holds
 * a scale vector where a Granny bone holds a 3x3 scale/shear, so the transform functions read the scale/shear
 * diagonal as the scale and write it back with no shear, as the gr2-to-CMF converter does (gr2Anim.js rejects
 * shear). A skeleton is an array of bones carrying restPosition, restOrientation and restScaleShear.
 */

/** A cmf::Transform (mesh/include/cmf/v1.h:285-289): position, rotation and scale, identity by default. */
function createTransform()
{
    return { position: Vector3.create(), rotation: Quaternion.create(), scale: Vector3.fromValues(1, 1, 1) }; // alloc: module scratch, made once at load.
}

/** `Lerp( {}, ... )`'s identity transform (animation.cpp:522). */
const IDENTITY_TRANSFORM = createTransform();

// Scratch for blendAdditivePose: one bone at a time, never retained.
const poseTransform = createTransform();
const baseTransform = createTransform();
const additiveTransform = createTransform();
const inverseBase = createTransform();
const multiplied = createTransform();
const blended = createTransform();
const result = createTransform();
const matrixA = Matrix.create();
const matrixB = Matrix.create();
const rotated = Vector3.create();

/** Reads a bone record into a cmf::Transform, the scale/shear diagonal as the scale. */
function readTransform(out, record)
{
    // The typed arrays' own copy: gl-matrix's copy reads through element sites every caller shares, which box each
    // double once they have seen other array types (about 160 KB a frame in Chrome for six avatars); set allocates nothing.
    out.position.set(record.position);
    out.rotation.set(record.orientation);
    out.scale[0] = record.scaleShear[0];
    out.scale[1] = record.scaleShear[4];
    out.scale[2] = record.scaleShear[8];
}

/** Writes a cmf::Transform into a bone record; the scale becomes the diagonal, with no shear. */
function writeTransform(record, transform)
{
    Vector3.copy(record.position, transform.position);
    Quaternion.copy(record.orientation, transform.rotation);
    // Element by element: ten arguments to a call that is not inlined box each double.
    const scaleShear = record.scaleShear;
    scaleShear[0] = transform.scale[0]; scaleShear[1] = 0; scaleShear[2] = 0;
    scaleShear[3] = 0; scaleShear[4] = transform.scale[1]; scaleShear[5] = 0;
    scaleShear[6] = 0; scaleShear[7] = 0; scaleShear[8] = transform.scale[2];
}

/**
 * Carbon: cmf::Lerp (mesh/include/cmf/transforms.h:16-23)
 *
 * Position and scale linearly, rotation by Carbon's Slerp.
 */
function lerp(out, a, b, alpha)
{
    Vector3.lerp(out.position, a.position, b.position, alpha);
    Quaternion.slerp(out.rotation, a.rotation, b.rotation, alpha);
    Vector3.lerp(out.scale, a.scale, b.scale, alpha);
    return out;
}

/**
 * Carbon: cmf::Inverse (mesh/include/cmf/transforms.h:31-40)
 *
 * The conjugate rotation, the reciprocal scale, and the negated position rotated by the conjugate, then scaled.
 * `XMVector3Rotate( v, q )` is `directXMath.vector3Rotate( out, v, q )`.
 */
function inverse(out, transform)
{
    Quaternion.conjugate(out.rotation, transform.rotation);
    out.scale[0] = 1 / transform.scale[0];
    out.scale[1] = 1 / transform.scale[1];
    out.scale[2] = 1 / transform.scale[2];
    Vector3.negate(rotated, transform.position);
    directXMath.vector3Rotate(rotated, rotated, out.rotation);
    Vector3.multiply(out.position, rotated, out.scale);
    return out;
}

/**
 * Carbon: cmf::Multiply (mesh/include/cmf/transforms.h:58-74)
 *
 * `a` (child, applied first) then `b` (parent). With both scales exactly (1, 1, 1) the quaternion path:
 * `XMQuaternionMultiply( a.rotation, b.rotation )` is a then b: `Quaternion.multiply( out, a.rotation, b.rotation )`.
 * Otherwise Carbon's `ToMatrix( a ) * ToMatrix( b )` (row-vector, a first) is `Matrix.multiply( out, A, B )`,
 * decomposed with Carbon's Decompose.
 */
function multiply(out, a, b)
{
    if (a.scale[0] === 1 && a.scale[1] === 1 && a.scale[2] === 1 && b.scale[0] === 1 && b.scale[1] === 1 && b.scale[2] === 1)
    {
        directXMath.vector3Rotate(rotated, a.position, b.rotation);
        Vector3.add(out.position, rotated, b.position);
        Quaternion.multiply(out.rotation, a.rotation, b.rotation);
        Vector3.set(out.scale, 1, 1, 1);
        return out;
    }

    // ToMatrix is TransformationMatrix( scale, rotation, position ).
    Matrix.fromScalingRotationTranslation(matrixA, a.scale, a.rotation, a.position);
    Matrix.fromScalingRotationTranslation(matrixB, b.scale, b.rotation, b.position);
    Matrix.multiply(matrixA, matrixA, matrixB);
    Matrix.decompose(out.scale, out.rotation, out.position, matrixA);
    return out;
}

/**
 * Carbon: cmf::RestPose (mesh/src/cmf/animation.cpp:451-456)
 *
 * Sizes the pose to the skeleton and copies every bone's rest transform into it.
 *
 * @adapted a pose is an array of bone records and the rest transform the bone's restScaleShear, so the scale/shear
 *   is copied whole; no skeleton pointer is kept on the pose (Carbon's outPose.skeleton), as a record has no slot for it.
 * @param {Array<{position: vec3, orientation: quat, scaleShear: mat3}>} outPose The pose to rest.
 * @param {Array<object>} skeleton Bones carrying restPosition, restOrientation and restScaleShear.
 * @returns {Array<object>} outPose.
 */
export function restPose(outPose, skeleton)
{
    while (outPose.length < skeleton.length)
    {
        outPose.push({ position: Vector3.create(), orientation: Quaternion.create(), scaleShear: Matrix3.create() }); // alloc: once per rig.
    }
    outPose.length = skeleton.length;

    for (let index = 0; index < skeleton.length; index++)
    {
        // The typed arrays' own copy, with the same values: copying through the vector, quaternion and matrix copies
        // allocated about 50 KB a frame in Chrome for six avatars, and set allocates nothing.
        const bone = skeleton[index], pose = outPose[index];
        pose.position.set(bone.restPosition);
        pose.orientation.set(bone.restOrientation);
        pose.scaleShear.set(bone.restScaleShear);
    }
    return outPose;
}

/**
 * Carbon: cmf::BlendPoses (mesh/src/cmf/animation.cpp:486-494), the bone-weights overload
 *
 * EVERY bone moves from poseA toward poseB by its bone weight times alpha (cmf::Lerp), whether or not anything
 * sampled it this frame.
 *
 * Quirk (Quaternion_inline.h:244; Carbon known defect CE-489): Carbon's Slerp blends linearly, without normalizing,
 * once 1 - dot is at most 0.001 (:255-260), so a blended orientation can fall short of unit length, by up to about
 * 5e-4 in its squared length.
 *
 * @adapted outPose is not resized to poseA (Carbon's resize, :488): every caller passes poseA, sized when the rig was built.
 * @adapted the scale/shear lerps all nine elements: a bone record holds a 3x3 scale/shear, and on its diagonal this is cmf::Lerp's scale lerp.
 *
 * @param {Array<object>} outPose Receives the blend; may be poseA.
 * @param {Array<object>} poseA The pose blended from.
 * @param {Array<object>} poseB The pose blended toward.
 * @param {ArrayLike<number>} boneWeights One weight per bone (cmf::BoneWeights).
 * @param {number} alpha The layer weight.
 * @returns {Array<object>} outPose.
 */
export function blendPoses(outPose, poseA, poseB, boneWeights, alpha)
{
    for (let index = 0; index < poseA.length; index++)
    {
        const weight = boneWeights[index] * alpha;
        const a = poseA[index];
        const b = poseB[index];
        const out = outPose[index];

        Vector3.lerp(out.position, a.position, b.position, weight);
        Quaternion.slerp(out.orientation, a.orientation, b.orientation, weight);
        for (let element = 0; element < 9; element++)
        {
            out.scaleShear[element] = a.scaleShear[element] + (b.scaleShear[element] - a.scaleShear[element]) * weight;
        }
    }
    return outPose;
}

/**
 * Carbon: cmf::BlendAdditivePose (mesh/src/cmf/animation.cpp:511-525), the bone-weights overload
 *
 * For every bone: `poseA * Lerp( identity, Inverse( base ) * additive, boneWeight * alpha )`, each `*` being
 * cmf::Multiply (left applied first). The delta from the base to the additive pose is taken in the base's frame and
 * applied on top of poseA's bone, so it rotates poseA's position as well as adding its own translation.
 *
 * Quirk (Quaternion_inline.h:244; Carbon known defect CE-489): the weighted delta's rotation comes from Carbon's
 * Slerp, which blends linearly, without normalizing, once 1 - dot is at most 0.001 (:255-260). Multiply's
 * XMVector3Rotate scales poseA's position by that rotation's squared length, so a bone position shortens by up to
 * about 5e-4 of its length.
 *
 * @adapted outPose is not resized to poseA (Carbon's resize, :513): every caller passes poseA, sized when the rig was built.
 * @adapted each bone record is read as a cmf::Transform with its scale/shear diagonal as the scale, and written back with no shear: a cmf::Transform has no shear.
 *
 * @param {Array<object>} outPose Receives the result; may be poseA.
 * @param {Array<object>} poseA The pose the delta is applied to.
 * @param {Array<object>} basePose The additive clip's base pose.
 * @param {Array<object>} additivePose The additive clip's sampled pose.
 * @param {ArrayLike<number>} boneWeights One weight per bone (cmf::BoneWeights).
 * @param {number} alpha The layer weight.
 * @returns {Array<object>} outPose.
 */
export function blendAdditivePose(outPose, poseA, basePose, additivePose, boneWeights, alpha)
{
    for (let index = 0; index < poseA.length; index++)
    {
        readTransform(additiveTransform, additivePose[index]);
        readTransform(baseTransform, basePose[index]);
        inverse(inverseBase, baseTransform);
        multiply(multiplied, inverseBase, additiveTransform);

        const weight = boneWeights[index] * alpha;
        lerp(blended, IDENTITY_TRANSFORM, multiplied, weight);

        readTransform(poseTransform, poseA[index]);
        multiply(result, poseTransform, blended);
        writeTransform(outPose[index], result);
    }
    return outPose;
}
