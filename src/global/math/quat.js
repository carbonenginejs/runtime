import * as glQuat from "gl-matrix/esm/quat.js";
import { EPSILON } from "./num.js";
import { pool } from "./pool.js";

const quat = { ...glQuat };

export { quat };

/**
 * Allocates a pooled vec4
 * @returns {Float32Array|quat}
 */
quat.alloc = function()
{
    return pool.allocF32(4);
};

/**
 * Unallocates a pooled vec4
 * @param {Float32Array|quat} a
 */
quat.unalloc = function(a)
{
    pool.freeType(a);
};

/**
 * Creates a quat from unit vectors
 *
 * @param {quat} out
 * @param {vec3} from
 * @param {vec3} to
 * @returns {quat}
 */
quat.fromUnitVectors = function(out, from, to)
{
    const
        fromX = from[0],
        fromY = from[1],
        fromZ = from[2],
        toX = to[0],
        toY = to[1],
        toZ = to[2];

    let r = fromX * toX + fromY * toY + fromZ * toZ + 1;
    if (r < EPSILON)
    {
        r = 0;
        if (Math.abs(fromX) > Math.abs(fromZ))
        {
            out[0] = -fromY;
            out[1] = fromX;
            out[2] = 0;
            out[3] = r;
        }
        else
        {
            out[0] = 0;
            out[1] = -fromZ;
            out[2] = fromY;
            out[3] = r;
        }
    }
    else
    {
        out[0] = fromY * toZ - fromZ * toY;
        out[1] = fromZ * toX - fromX * toZ;
        out[2] = fromX * toY - fromY * toX;
        out[3] = r;
    }
    return quat.normalize(out, out);
};

/**
 * Creates the quaternion of a rotation matrix as Carbon does.
 *
 * Source: math/include/Quaternion.h:56
 * Source: math/src/Quaternion.cpp:7-55
 * Carbon: RotationQuaternion(const Matrix& m)
 *
 * The matrix is read as Carbon's `m.m[row][col]`, `m[row * 4 + col]` in a
 * gl-matrix mat4, the same bytes. Carbon's branches - the trace above 1, else
 * the largest diagonal - give a different quaternion from stock `quat.fromMat3`
 * for a matrix that is not quite orthonormal, such as a vertex's tangent frame.
 * Not normalized, as Carbon's is not.
 *
 * @param {quat} out
 * @param {ArrayLike<number>} m A 4x4 matrix, rows first.
 * @returns {quat}
 */
quat.fromRotationMatrixCarbon = function(out, m)
{
    const at = (row, col) => m[row * 4 + col];
    const trace = at(0, 0) + at(1, 1) + at(2, 2) + 1;
    if (trace > 1)
    {
        const root = Math.sqrt(trace);
        out[0] = (at(1, 2) - at(2, 1)) / (2 * root);
        out[1] = (at(2, 0) - at(0, 2)) / (2 * root);
        out[2] = (at(0, 1) - at(1, 0)) / (2 * root);
        out[3] = root / 2;
        return out;
    }
    let maxi = 0;
    for (let i = 1; i < 3; i++) if (at(i, i) > at(maxi, maxi)) maxi = i;
    if (maxi === 0)
    {
        const s = 2 * Math.sqrt(1 + at(0, 0) - at(1, 1) - at(2, 2));
        out[0] = 0.25 * s;
        out[1] = (at(0, 1) + at(1, 0)) / s;
        out[2] = (at(0, 2) + at(2, 0)) / s;
        out[3] = (at(1, 2) - at(2, 1)) / s;
    }
    else if (maxi === 1)
    {
        const s = 2 * Math.sqrt(1 + at(1, 1) - at(0, 0) - at(2, 2));
        out[0] = (at(0, 1) + at(1, 0)) / s;
        out[1] = 0.25 * s;
        out[2] = (at(1, 2) + at(2, 1)) / s;
        out[3] = (at(2, 0) - at(0, 2)) / s;
    }
    else
    {
        const s = 2 * Math.sqrt(1 + at(2, 2) - at(0, 0) - at(1, 1));
        out[0] = (at(0, 2) + at(2, 0)) / s;
        out[1] = (at(1, 2) + at(2, 1)) / s;
        out[2] = 0.25 * s;
        out[3] = (at(0, 1) - at(1, 0)) / s;
    }
    return out;
};

/**
 * Creates a Carbon yaw/pitch/roll quaternion.
 *
 * Source: math/include/Quaternion.h:57
 * Source: math/src/Quaternion.cpp:60-81
 * Carbon: RotationQuaternion(float yaw, float pitch, float roll)
 * Adapted: Uses the native Apple scalar formula with JS intermediates and a
 * gl-matrix output quaternion; native other-platform builds use DirectXMath.
 *
 * @param {quat} out
 * @param {number} yaw
 * @param {number} pitch
 * @param {number} roll
 * @returns {quat}
 */
quat.fromYawPitchRollCarbon = function(out, yaw, pitch, roll)
{
    const
        sinYaw = Math.sin(yaw / 2),
        cosYaw = Math.cos(yaw / 2),
        sinPitch = Math.sin(pitch / 2),
        cosPitch = Math.cos(pitch / 2),
        sinRoll = Math.sin(roll / 2),
        cosRoll = Math.cos(roll / 2);

    out[0] = sinYaw * cosPitch * sinRoll + cosYaw * sinPitch * cosRoll;
    out[1] = sinYaw * cosPitch * cosRoll - cosYaw * sinPitch * sinRoll;
    out[2] = cosYaw * cosPitch * sinRoll - sinYaw * sinPitch * cosRoll;
    out[3] = cosYaw * cosPitch * cosRoll + sinYaw * sinPitch * sinRoll;
    return out;
};

/**
 * Ports TriQuaternionRotationArc and TriQuaternionSqrt (Trinity TriMath.cpp:263-338).
 * Normalizes both directions, then takes the native quaternion square root.
 * The antiparallel fallback is always a half-turn about X, even for an X input
 * axis; this native quirk differs from gl-matrix rotationTo.
 *
 * Source: trinity/trinity/TriMath.cpp:263-339
 * Carbon: TriQuaternionRotationArc; TriQuaternionDirVector; TriQuaternionSqrt
 * Adapted: Combines the native helpers using gl-matrix storage and reversed
 * quaternion composition order. JS intermediates are not float-bit equivalent.
 *
 * @param {Float32Array} out Destination quaternion.
 * @param {ArrayLike<number>} from Starting direction.
 * @param {ArrayLike<number>} to Target direction.
 * @returns {Float32Array} The destination quaternion.
 */
quat.rotationArcCarbon = rotationArcImpl;

/**
 * Carbon TriQuaternionArcFromForward (trinity/trinity/TriMath.cpp:341-356):
 * the closed-form rotation of Carbon's forward, -Z, onto `v` (for `v` = -Z it
 * is identity). Below z 0.99999 it is
 * (y, -x, 0, sqrt(1 - z)) scaled by 0.7071 / sqrt(1 - z) in xy; at or above,
 * Carbon returns (1, 0, 0, 0) - a half turn about X, not identity - ported
 * as written.
 *
 * @param {Float32Array} out Destination quaternion.
 * @param {ArrayLike<number>} v The direction.
 * @returns {Float32Array} The destination quaternion.
 */
quat.arcFromForwardCarbon = function(out, v)
{
    const length = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
    const x = length ? v[0] / length : 0;
    const y = length ? v[1] / length : 0;
    const z = length ? v[2] / length : 0;
    if (z < 0.99999)
    {
        const root = Math.sqrt(1 - z);
        const div = 0.707106781187 / root;
        out[0] = y * div;
        out[1] = -x * div;
        out[2] = 0;
        out[3] = 0.707106781187 * root;
        return out;
    }
    out[0] = 1;
    out[1] = 0;
    out[2] = 0;
    out[3] = 0;
    return out;
};

function rotationArcImpl(out, from, to)
{
    const fromLength = Math.sqrt(from[0] * from[0] + from[1] * from[1] + from[2] * from[2]);
    const toLength = Math.sqrt(to[0] * to[0] + to[1] * to[1] + to[2] * to[2]);
    const fx = fromLength ? from[0] / fromLength : 0;
    const fy = fromLength ? from[1] / fromLength : 0;
    const fz = fromLength ? from[2] / fromLength : 0;
    const tx = toLength ? to[0] / toLength : 0;
    const ty = toLength ? to[1] / toLength : 0;
    const tz = toLength ? to[2] / toLength : 0;
    // Carbon (row-vector): pure(from) * conjugate(pure(to)). Reversing the
    // quaternion operands for gl-matrix gives cross(from,to) and dot(from,to).
    quat.set(out, fy * tz - fz * ty, fz * tx - fx * tz, fx * ty - fy * tx, fx * tx + fy * ty + fz * tz);
    if (out[3] + Math.fround(0.99999) < 0)
    {
        const x = out[0] * 1000000;
        const y = out[1] * 1000000;
        const z = out[2] * 1000000;
        const length = Math.sqrt(x * x + y * y + z * z);
        return length ? quat.set(out, x / length, y / length, z / length, 0) : quat.set(out, 1, 0, 0, 0);
    }
    out[3] += 1;
    return quat.normalize(out, out);
};

/**
 * Carbon: Slerp (math/include/Quaternion_inline.h:244-266)
 *
 * Shortest arc; within 0.001 of parallel a plain lerp, where gl-matrix's slerp
 * switches only within 1e-6. Not renormalized, as Carbon's is not. `out` may be
 * either input.
 *
 * @param {quat} out
 * @param {quat} q1
 * @param {quat} q2
 * @param {number} t
 * @returns {quat}
 */
quat.slerpCarbon = function(out, q1, q2, t)
{
    let epsilon = 1;
    let temp = 1 - t;
    let u = t;
    let dot = q1[0] * q2[0] + q1[1] * q2[1] + q1[2] * q2[2] + q1[3] * q2[3];
    if (dot < 0)
    {
        epsilon = -1;
        dot = -dot;
    }
    if (1 - dot > 0.001)
    {
        const theta = Math.acos(dot);
        temp = Math.sin(theta * temp) / Math.sin(theta);
        u = Math.sin(theta * u) / Math.sin(theta);
    }

    const x = temp * q1[0] + epsilon * u * q2[0];
    const y = temp * q1[1] + epsilon * u * q2[1];
    const z = temp * q1[2] + epsilon * u * q2[2];
    const w = temp * q1[3] + epsilon * u * q2[3];
    out[0] = x;
    out[1] = y;
    out[2] = z;
    out[3] = w;
    return out;
};

export const {
    add,
    calculateW,
    clone,
    conjugate,
    copy,
    create,
    dot,
    equals,
    exactEquals,
    exp,
    fromEuler,
    fromMat3,
    fromValues,
    getAngle,
    getAxisAngle,
    identity,
    invert,
    len,
    length,
    lerp,
    ln,
    mul,
    multiply,
    normalize,
    pow,
    random,
    rotateX,
    rotateY,
    rotateZ,
    rotationTo,
    rotationArcCarbon,
    arcFromForwardCarbon,
    scale,
    set,
    setAxes,
    setAxisAngle,
    slerp,
    sqlerp,
    sqrLen,
    squaredLength,
    str,
    alloc,
    unalloc,
    fromUnitVectors,
    fromYawPitchRollCarbon,
    slerpCarbon
} = quat;
