import * as glMat4 from "gl-matrix/esm/mat4.js";
import {
    cross as crossVec3,
    dot as dotVec3,
    normalize as normalizeVec3,
    squaredLength as squaredLengthVec3,
    subtract as subtractVec3,
    transformQuat as transformQuatVec3
} from "gl-matrix/esm/vec3.js";
import {
    conjugate as conjugateQuat,
    fromMat3 as fromMat3Quat,
    multiply as multiplyQuat,
    normalize as normalizeQuat
} from "gl-matrix/esm/quat.js";
import { create as createVec4 } from "gl-matrix/esm/vec4.js";
import { pool } from "./pool.js";

const mat4 = { ...glMat4 };

// XMMatrixDecompose scratch is private to synchronous calls in this module.
// Reflections negate the largest scale axis (X, then Y, then Z on ties),
// whereas mat4.decomposeSigned always negates X. Keep these policies separate.
const DIRECTX_DECOMPOSE_BASIS = [new Float32Array(3), new Float32Array(3), new Float32Array(3)];
const DIRECTX_DECOMPOSE_CANONICAL = [new Float32Array([1, 0, 0]), new Float32Array([0, 1, 0]), new Float32Array([0, 0, 1])];
const DIRECTX_DECOMPOSE_CROSS = new Float32Array(3);
const DIRECTX_DECOMPOSE_EPSILON = Math.fround(0.0001);

export { mat4 };

// getRotation's scaled basis, made once. A plain array holds doubles, as the scaled columns are; a mat3 would round
// them to float.
const getRotationBasis = [ 0, 0, 0, 0, 0, 0, 0, 0, 0 ];

/**
 * Reads the rotational component out of a transform.
 *
 * ## This OVERRIDES gl-matrix, which is the only override in this module
 *
 * Every other name here is an addition. This one deliberately shadows the stock
 * function, because the stock one is wrong for a non-uniform scale: it divides
 * the three inverse scales by ELEMENT INDEX rather than by basis column.
 *
 *     var sm11 = mat[0] * is1;   // X column, correct
 *     var sm12 = mat[1] * is2;   // still the X column, over the Y scale
 *     var sm13 = mat[2] * is3;   // still the X column, over the Z scale
 *
 * Exact when the three scales are equal, which is why it survived. Measured on
 * a known rotation under scale (1, 4, 0.25) it returns a quaternion 78.974
 * degrees out - and nothing throws, because every value stays finite. The
 * failure presents as a child, emitter or turret facing the wrong way on a
 * stretched or non-uniformly scaled parent, which is a long way from the
 * arithmetic that caused it.
 *
 * It also allocated its scale scratch as `glMatrix.ARRAY_TYPE`, which defaults
 * to Float32Array whatever the caller passed, so the stock version rounded
 * through float32 even for a double-precision caller. This one does not.
 *
 * Overridden rather than added beside as `getRotationPrecise`, because a second
 * name leaves every one of the ~28 existing call sites on the broken one and
 * every future one free to pick it again. Nothing can be depending on an 80
 * degree error.
 *
 * A zero-length column has no direction in it, so a matrix with one is reported
 * as unrotated rather than as NaN - the stock version divides by zero there.
 * `mat4.decomposeSigned` repairs such a matrix before it gets here.
 *
 * @param {quat} out
 * @param {mat4} m
 * @returns {quat} out
 */
mat4.getRotation = function (out, m)
{
    const
        scaleX = Math.sqrt(m[0] * m[0] + m[1] * m[1] + m[2] * m[2]),
        scaleY = Math.sqrt(m[4] * m[4] + m[5] * m[5] + m[6] * m[6]),
        scaleZ = Math.sqrt(m[8] * m[8] + m[9] * m[9] + m[10] * m[10]);

    if (scaleX === 0 || scaleY === 0 || scaleZ === 0)
    {
        out[0] = 0;
        out[1] = 0;
        out[2] = 0;
        out[3] = 1;
        return out;
    }

    const
        ix = 1 / scaleX,
        iy = 1 / scaleY,
        iz = 1 / scaleZ;

    // Each column over its OWN length. That is the whole fix.
    const basis = getRotationBasis;
    basis[0] = m[0] * ix;
    basis[1] = m[1] * ix;
    basis[2] = m[2] * ix;
    basis[3] = m[4] * iy;
    basis[4] = m[5] * iy;
    basis[5] = m[6] * iy;
    basis[6] = m[8] * iz;
    basis[7] = m[9] * iz;
    basis[8] = m[10] * iz;
    fromMat3Quat(out, basis);

    return normalizeQuat(out, out);
};

/**
 * Decomposes into a signed scale that recomposes a mirrored matrix, repairing a
 * degenerate basis instead of giving up on the rotation.
 *
 * NOT Carbon: this is CarbonEngineJS's own policy, for callers that must
 * rebuild the exact matrix (glTF node matrices, SKINR placements). A reflected
 * basis always negates X; zero-length axes are rebuilt from the others. Ports
 * of Carbon's `Decompose` use `mat4.decomposeCarbon`, ports of
 * `XMMatrixDecompose` use `mat4.decomposeDirectX`. gl-matrix's own
 * `mat4.decompose(outR, outT, outS, m)` is left untouched.
 *
 * @param {mat4} m
 * @param {quat} rotation
 * @param {vec3} translation
 * @param {vec3} scaling
 * @returns {mat4} m
 */
mat4.decomposeSigned = function (m, rotation, translation, scaling)
{
    let
        scaleX = Math.sqrt(m[0] * m[0] + m[1] * m[1] + m[2] * m[2]),
        scaleY = Math.sqrt(m[4] * m[4] + m[5] * m[5] + m[6] * m[6]),
        scaleZ = Math.sqrt(m[8] * m[8] + m[9] * m[9] + m[10] * m[10]);

    if (mat4.determinant(m) < 0) scaleX = -scaleX;

    translation[0] = m[12];
    translation[1] = m[13];
    translation[2] = m[14];
    scaling[0] = scaleX;
    scaling[1] = scaleY;
    scaling[2] = scaleZ;

    const nonZeroScaleCount = Number(scaleX !== 0) + Number(scaleY !== 0) + Number(scaleZ !== 0);
    if (nonZeroScaleCount > 0)
    {
        const normalized = pool.allocF32(16);
        mat4.copy(normalized, m);

        if (scaleX !== 0)
        {
            normalized[0] /= scaleX;
            normalized[1] /= scaleX;
            normalized[2] /= scaleX;
        }
        if (scaleY !== 0)
        {
            normalized[4] /= scaleY;
            normalized[5] /= scaleY;
            normalized[6] /= scaleY;
        }
        if (scaleZ !== 0)
        {
            normalized[8] /= scaleZ;
            normalized[9] /= scaleZ;
            normalized[10] /= scaleZ;
        }

        if (nonZeroScaleCount >= 2 && scaleX === 0)
        {
            normalized[0] = normalized[5] * normalized[10] - normalized[6] * normalized[9];
            normalized[1] = normalized[6] * normalized[8] - normalized[4] * normalized[10];
            normalized[2] = normalized[4] * normalized[9] - normalized[5] * normalized[8];
        }
        else if (nonZeroScaleCount >= 2 && scaleY === 0)
        {
            normalized[4] = normalized[9] * normalized[2] - normalized[10] * normalized[1];
            normalized[5] = normalized[10] * normalized[0] - normalized[8] * normalized[2];
            normalized[6] = normalized[8] * normalized[1] - normalized[9] * normalized[0];
        }
        else if (nonZeroScaleCount >= 2 && scaleZ === 0)
        {
            normalized[8] = normalized[1] * normalized[6] - normalized[2] * normalized[5];
            normalized[9] = normalized[2] * normalized[4] - normalized[0] * normalized[6];
            normalized[10] = normalized[0] * normalized[5] - normalized[1] * normalized[4];
        }
        else if (nonZeroScaleCount === 1)
        {
            const
                x = normalized.subarray(0, 3),
                y = normalized.subarray(4, 7),
                z = normalized.subarray(8, 11);

            if (scaleX !== 0)
            {
                const helper = Math.abs(x[1]) < 0.9 ? [ 0, 1, 0 ] : [ 0, 0, 1 ];
                normalizeVec3(z, crossVec3(z, x, helper));
                crossVec3(y, z, x);
            }
            else if (scaleY !== 0)
            {
                const helper = Math.abs(y[2]) < 0.9 ? [ 0, 0, 1 ] : [ 1, 0, 0 ];
                normalizeVec3(x, crossVec3(x, y, helper));
                crossVec3(z, x, y);
            }
            else
            {
                const helper = Math.abs(z[1]) < 0.9 ? [ 0, 1, 0 ] : [ 1, 0, 0 ];
                normalizeVec3(x, crossVec3(x, helper, z));
                crossVec3(y, z, x);
            }
        }

        mat4.getRotation(rotation, normalized);
        pool.freeType(normalized);
    }
    else
    {
        rotation[0] = 0;
        rotation[1] = 0;
        rotation[2] = 0;
        rotation[3] = 1;
    }

    return m;
};

/**
 * Carbon's `Decompose`: unsigned scale lengths, translation, and a rotation read
 * from the scale-normalized basis. A reflected basis keeps positive scale, so
 * its rotation is read from an improper matrix exactly as Carbon reads it; any
 * zero scale gives the identity rotation without repair.
 *
 * Carbon: Decompose (math/src/Matrix.cpp:225-268, revision 540edbfb)
 * Carbon: RotationQuaternion(const Matrix&) (math/src/Quaternion.cpp:7-56)
 * Matches the archived literal port (archive/math-carbon/src/matrix.js:1157) to
 * float rounding; production does not import that archive.
 * Carbon's `m.m[r][c]` is `m[r * 4 + c]` in the shared byte layout, so no
 * transpose or operand swap is involved.
 *
 * @param {mat4} m
 * @param {quat} rotation
 * @param {vec3} translation
 * @param {vec3} scaling
 * @returns {mat4} m
 */
mat4.decomposeCarbon = function (m, rotation, translation, scaling)
{
    const scaleX = Math.sqrt(m[0] * m[0] + m[1] * m[1] + m[2] * m[2]);
    const scaleY = Math.sqrt(m[4] * m[4] + m[5] * m[5] + m[6] * m[6]);
    const scaleZ = Math.sqrt(m[8] * m[8] + m[9] * m[9] + m[10] * m[10]);
    scaling[0] = scaleX;
    scaling[1] = scaleY;
    scaling[2] = scaleZ;
    translation[0] = m[12];
    translation[1] = m[13];
    translation[2] = m[14];
    if (scaleX === 0 || scaleY === 0 || scaleZ === 0)
    {
        rotation[0] = 0;
        rotation[1] = 0;
        rotation[2] = 0;
        rotation[3] = 1;
        return m;
    }
    // The unit basis goes through a double array, not nine arguments: a call that is not inlined boxes each double.
    const basis = ROTATION_BASIS;
    basis[0] = m[0] / scaleX; basis[1] = m[1] / scaleX; basis[2] = m[2] / scaleX;
    basis[3] = m[4] / scaleY; basis[4] = m[5] / scaleY; basis[5] = m[6] / scaleY;
    basis[6] = m[8] / scaleZ; basis[7] = m[9] / scaleZ; basis[8] = m[10] / scaleZ;
    carbonRotationQuaternion(rotation, basis);
    return m;
};

// decomposeCarbon's unit basis, row by row; private to synchronous calls in this module.
const ROTATION_BASIS = new Float64Array(9); // alloc: module scratch, made once at load.

// DecomposeMirrorAware's mirrored copy; private to synchronous calls in this module.
const DECOMPOSE_MIRROR_AWARE_SCRATCH = glMat4.create();

/**
 * Carbon: DecomposeMirrorAware (trinity/trinity/Utilities/MatrixUtils.cpp:33-46)
 *
 * Carbon's `Decompose` (mat4.decomposeCarbon) for a matrix that is not mirrored (`IsMirrored`, a negative
 * determinant, MatrixUtils.cpp:28-31). A mirrored matrix has its `mirrorAxis` basis row negated first, and that
 * scale axis negated after, so the reflection comes back as a negative scale and a proper rotation. Carbon's
 * `m.m[axis][0..2]` is `m[axis * 4 + 0..2]` in the shared byte layout; the determinant is the same in either reading.
 *
 * @param {mat4} m The matrix, read only.
 * @param {quat} rotation Receives the rotation.
 * @param {vec3} translation Receives the translation.
 * @param {vec3} scaling Receives the scale, negative on `mirrorAxis` when the matrix is mirrored.
 * @param {number} [mirrorAxis=0] The basis row to un-mirror (Carbon's default, MatrixUtils.h:33).
 * @returns {mat4} m
 */
mat4.decomposeMirrorAware = function (m, rotation, translation, scaling, mirrorAxis = 0)
{
    if (!(glMat4.determinant(m) < 0))
    {
        return mat4.decomposeCarbon(m, rotation, translation, scaling);
    }
    const mirrored = glMat4.copy(DECOMPOSE_MIRROR_AWARE_SCRATCH, m);
    mirrored[mirrorAxis * 4] = -mirrored[mirrorAxis * 4];
    mirrored[mirrorAxis * 4 + 1] = -mirrored[mirrorAxis * 4 + 1];
    mirrored[mirrorAxis * 4 + 2] = -mirrored[mirrorAxis * 4 + 2];
    mat4.decomposeCarbon(mirrored, rotation, translation, scaling);
    scaling[mirrorAxis] = -scaling[mirrorAxis];
    return m;
};

/**
 * Carbon's `RotationQuaternion(const Matrix&)` on a 3x3 basis given row by row
 * (`mRC` is Carbon's `m.m[R][C]`). Carbon's own branch order and trace test are
 * kept; the result is not renormalized, as in Carbon.
 *
 * @param {quat} out Receives the rotation.
 * @param {Float64Array} basis The basis, nine values row by row.
 * @returns {quat} out
 */
function carbonRotationQuaternion(out, basis)
{
    const m00 = basis[0], m01 = basis[1], m02 = basis[2];
    const m10 = basis[3], m11 = basis[4], m12 = basis[5];
    const m20 = basis[6], m21 = basis[7], m22 = basis[8];
    const trace = m00 + m11 + m22 + 1;
    if (trace > 1)
    {
        const root = Math.sqrt(trace);
        out[0] = (m12 - m21) / (2 * root);
        out[1] = (m20 - m02) / (2 * root);
        out[2] = (m01 - m10) / (2 * root);
        out[3] = root / 2;
        return out;
    }
    let maxi = 0;
    if (m11 > m00) maxi = 1;
    if (m22 > (maxi === 1 ? m11 : m00)) maxi = 2;
    if (maxi === 0)
    {
        const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
        out[0] = 0.25 * s;
        out[1] = (m01 + m10) / s;
        out[2] = (m02 + m20) / s;
        out[3] = (m12 - m21) / s;
    }
    else if (maxi === 1)
    {
        const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
        out[0] = (m01 + m10) / s;
        out[1] = 0.25 * s;
        out[2] = (m12 + m21) / s;
        out[3] = (m20 - m02) / s;
    }
    else
    {
        const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
        out[0] = (m02 + m20) / s;
        out[1] = (m12 + m21) / s;
        out[2] = 0.25 * s;
        out[3] = (m01 - m10) / s;
    }
    return out;
}

/**
 * Decomposes with DirectXMath's signed-scale and degenerate-basis policy.
 * Unlike mat4.decomposeSigned's negative-X convention, reflected bases negate their
 * largest scale axis and its basis vector. Axes shorter than 0.0001 are repaired
 * before the handedness test. This is XMMatrixDecompose, not Carbon's separate
 * Decompose function in math/src/Matrix.cpp, which keeps positive scale lengths.
 *
 * Source: DirectXMath/Inc/DirectXMathMatrix.inl:971-1101
 * Source: DirectXMath/Inc/DirectXMathMisc.inl:572-623
 * Carbon: XMMatrixDecompose (usage: trinity/trinity/Particle/Tr2GpuUniqueEmitter.cpp:35)
 * Adapted: Caller-owned gl-matrix outputs and module scratch replace native
 * SIMD values; scalar intermediates use JavaScript numbers. No per-call arrays
 * or vectors are allocated. Outputs must not alias the input or one another.
 *
 * @param {mat4} m Source affine transform, in the shared native/GL byte layout.
 * @param {quat} rotation Receives rotation only on success; unchanged on failure.
 * @param {vec3} translation Receives translation even on failure.
 * @param {vec3} scaling Receives signed scale even on failure.
 * @returns {boolean} False for a normalized basis whose determinant differs
 * from unity enough to fail DirectXMath's SRT check.
 */
mat4.decomposeDirectX = function (m, rotation, translation, scaling)
{
    const basis = DIRECTX_DECOMPOSE_BASIS;
    for (let axis = 0; axis < 3; axis++)
    {
        const value = basis[axis];
        value[0] = m[axis * 4];
        value[1] = m[axis * 4 + 1];
        value[2] = m[axis * 4 + 2];
        scaling[axis] = Math.sqrt(value[0] * value[0] + value[1] * value[1] + value[2] * value[2]);
        translation[axis] = m[12 + axis];
    }

    const sx = scaling[0], sy = scaling[1], sz = scaling[2];
    let a, b, c;
    if (sx < sy)
    {
        if (sy < sz)
        {
            a = 2; b = 1; c = 0;
        }
        else if (sx < sz)
        {
            a = 1; b = 2; c = 0;
        }
        else
        {
            a = 1; b = 0; c = 2;
        }
    }
    else
    {
        if (sx < sz)
        {
            a = 2; b = 0; c = 1;
        }
        else if (sy < sz)
        {
            a = 0; b = 2; c = 1;
        }
        else
        {
            a = 0; b = 1; c = 2;
        }
    }

    if (scaling[a] < DIRECTX_DECOMPOSE_EPSILON) basis[a].set(DIRECTX_DECOMPOSE_CANONICAL[a]);
    normalizeVec3(basis[a], basis[a]);
    if (scaling[b] < DIRECTX_DECOMPOSE_EPSILON)
    {
        const x = Math.abs(basis[a][0]), y = Math.abs(basis[a][1]), z = Math.abs(basis[a][2]);
        // Last-ranked component, preserving XM3RANKDECOMPOSE's strict ties.
        const least = x < y ? (x < z ? 0 : 2) : (y < z ? 1 : 2);
        crossVec3(basis[b], basis[a], DIRECTX_DECOMPOSE_CANONICAL[least]);
    }
    normalizeVec3(basis[b], basis[b]);
    if (scaling[c] < DIRECTX_DECOMPOSE_EPSILON) crossVec3(basis[c], basis[a], basis[b]);
    normalizeVec3(basis[c], basis[c]);

    let det = dotVec3(basis[0], crossVec3(DIRECTX_DECOMPOSE_CROSS, basis[1], basis[2]));
    if (det < 0)
    {
        scaling[a] = -scaling[a];
        basis[a][0] = -basis[a][0];
        basis[a][1] = -basis[a][1];
        basis[a][2] = -basis[a][2];
        det = -det;
    }
    if ((det - 1) * (det - 1) > DIRECTX_DECOMPOSE_EPSILON) return false;

    // XMQuaternionRotationMatrix selects the largest quaternion component.
    // Shared matrix bytes need neither a transpose nor a composition reversal.
    const x = basis[0], y = basis[1], z = basis[2];
    if (z[2] <= 0)
    {
        const difference = y[1] - x[0];
        if (difference <= 0)
        {
            const square = 1 - z[2] - difference;
            const factor = 0.5 / Math.sqrt(square);
            rotation[0] = square * factor;
            rotation[1] = (x[1] + y[0]) * factor;
            rotation[2] = (x[2] + z[0]) * factor;
            rotation[3] = (y[2] - z[1]) * factor;
        }
        else
        {
            const square = 1 - z[2] + difference;
            const factor = 0.5 / Math.sqrt(square);
            rotation[0] = (x[1] + y[0]) * factor;
            rotation[1] = square * factor;
            rotation[2] = (y[2] + z[1]) * factor;
            rotation[3] = (z[0] - x[2]) * factor;
        }
    }
    else
    {
        const sum = y[1] + x[0];
        if (sum <= 0)
        {
            const square = 1 + z[2] - sum;
            const factor = 0.5 / Math.sqrt(square);
            rotation[0] = (x[2] + z[0]) * factor;
            rotation[1] = (y[2] + z[1]) * factor;
            rotation[2] = square * factor;
            rotation[3] = (x[1] - y[0]) * factor;
        }
        else
        {
            const square = 1 + z[2] + sum;
            const factor = 0.5 / Math.sqrt(square);
            rotation[0] = (y[2] - z[1]) * factor;
            rotation[1] = (z[0] - x[2]) * factor;
            rotation[2] = (x[1] - y[0]) * factor;
            rotation[3] = square * factor;
        }
    }
    return true;
};

/**
 * Allocates a pooled mat4
 * @returns {Float32Array|mat4}
 */
mat4.alloc = function ()
{
    return pool.allocF32(16);
};

/**
 * Unallocates a pooled mat4
 * @param {mat4|Float32Array} a
 */
mat4.unalloc = function (a)
{
    pool.freeType(a);
};

/**
 * Sets a mat4 from a bone joint mat
 * @param {mat4} out
 * @param {Float32Array} jointMat
 * @param {number} index
 * @return {mat4}
 */
mat4.fromJointMatIndex = function (out, jointMat, index)
{
    if (index >= 0)
    {
        const offset = index * 12;
        out[0] = jointMat[offset];
        out[1] = jointMat[offset + 4];
        out[2] = jointMat[offset + 8];
        out[3] = 0;
        out[4] = jointMat[offset + 1];
        out[5] = jointMat[offset + 5];
        out[6] = jointMat[offset + 9];
        out[7] = 0;
        out[8] = jointMat[offset + 2];
        out[9] = jointMat[offset + 6];
        out[10] = jointMat[offset + 10];
        out[11] = 0;
        out[12] = jointMat[offset + 3];
        out[13] = jointMat[offset + 7];
        out[14] = jointMat[offset + 11];
        out[15] = 1;
        return out;
    }

    return mat4.identity(out);
};

/**
 * arcFromForward
 * @param {mat4} out
 * @param {vec3} v
 * @return {mat4} out
 */
mat4.arcFromForward = function (out, v)
{
    const norm = normalizeVec3(pool.allocF32(3), v);

    mat4.identity(out);

    if (squaredLengthVec3(v) === 0)
    {
        pool.freeType(norm);
        return out;
    }

    if (norm[2] < -0.99999)
    {
        pool.freeType(norm);
        return out;
    }

    if (norm[2] > 0.99999)
    {
        out[5] = -1.0;
        out[10] = -1.0;
        pool.freeType(norm);
        return out;
    }

    const h = (1 + norm[2]) / (norm[0] * norm[0] + norm[1] * norm[1]);

    out[0] = h * norm[1] * norm[1] - norm[2];
    out[1] = -h * norm[0] * norm[1];
    out[2] = norm[0];

    out[4] = out[1];
    out[5] = h * norm[0] * norm[0] - norm[2];
    out[6] = norm[1];

    out[8] = -norm[0];
    out[9] = -norm[1];
    out[10] = -norm[2];

    pool.freeType(norm);
    return out;
};

/**
 * Copies the translation component from one mat4 to another
 * @param {mat4} out
 * @param {mat4} a
 * @returns {mat4} out
 */
mat4.copyTranslation = function (out, a)
{
    out[12] = a[12];
    out[13] = a[13];
    out[14] = a[14];
    return out;
};

/**
 * Sets a mat4 from a mat4
 * @param {mat4} out
 * @param {mat3} m
 * @returns {mat4} out
 */
mat4.fromMat3 = function (out, m)
{
    out[0] = m[0];
    out[1] = m[1];
    out[2] = m[2];
    out[4] = m[3];
    out[5] = m[4];
    out[6] = m[5];
    out[8] = m[6];
    out[9] = m[7];
    out[10] = m[8];
    out[3] = out[7] = out[11] = out[12] = out[13] = out[14] = 0;
    out[15] = 1;
    return out;
};

/**
 * Carbon: OrthoNormalBasisZ (math/include/Matrix_inline.h:531-546)
 *
 * Identity; row Z = Normalize(z); X seeded (0,1,0) when |Z.x| > 0.99 else (1,0,0); Y =
 * Normalize(Cross(X, Z)); X = Cross(Y, Z). Carbon's basis rows land at gl flat
 * [0..2]/[4..6]/[8..10] on the shared byte layout - single-matrix build, no
 * composition, no operand swap. A zero-length z NaNs exactly as Carbon's
 * Normalize does.
 *
 * @param {mat4} out
 * @param {vec3} z The basis Z axis; need not be normalised.
 * @returns {mat4} out
 */
mat4.orthoNormalBasisZCarbon = function (out, z)
{
    mat4.identity(out);
    const zl = Math.sqrt(z[0] * z[0] + z[1] * z[1] + z[2] * z[2]);
    const zx = z[0] / zl;
    const zy = z[1] / zl;
    const zz = z[2] / zl;
    out[8] = zx;
    out[9] = zy;
    out[10] = zz;
    const xx = Math.abs(zx) > 0.99 ? 0 : 1;
    const xy = Math.abs(zx) > 0.99 ? 1 : 0;
    // Y = Normalize(Cross(X, Z)) with xz = 0 on either seed.
    let yx = xy * zz;
    let yy = -xx * zz;
    let yz = xx * zy - xy * zx;
    const yl = Math.sqrt(yx * yx + yy * yy + yz * yz);
    yx /= yl;
    yy /= yl;
    yz /= yl;
    out[4] = yx;
    out[5] = yy;
    out[6] = yz;
    // X = Cross(Y, Z).
    out[0] = yy * zz - yz * zy;
    out[1] = yz * zx - yx * zz;
    out[2] = yx * zy - yy * zx;
    return out;
};

/**
 * Carbon: Inverse (math/src/Matrix.cpp:7-46)
 *
 * Carbon's Matrix Inverse( const Matrix& m ), in float: Determinant (math/include/Matrix_inline.h:505-521),
 * then for each column the Vector4 Cross (math/include/Vector4_inline.h:186-193) of the three rows that
 * remain, scaled by the signed reciprocal determinant. A singular matrix (determinant exactly 0) comes back
 * as a copy of m; gl's mat4.invert returns null there and leaves out untouched, which is why this exists.
 * One matrix, no composition: Carbon's m.m[r][c] is m[r * 4 + c] on the shared byte layout.
 *
 * @param {mat4} out Receiving matrix; may alias m.
 * @param {mat4} m Matrix to invert.
 * @returns {mat4} out
 */
mat4.inverseCarbon = function (out, m)
{
    const f = Math.fround;

    // Determinant (Matrix_inline.h:505-521): Carbon _rc is m[(r - 1) * 4 + (c - 1)].
    const a0 = f(f(m[0] * m[5]) - f(m[1] * m[4]));
    const a1 = f(f(m[0] * m[6]) - f(m[2] * m[4]));
    const a2 = f(f(m[0] * m[7]) - f(m[3] * m[4]));
    const a3 = f(f(m[1] * m[6]) - f(m[2] * m[5]));
    const a4 = f(f(m[1] * m[7]) - f(m[3] * m[5]));
    const a5 = f(f(m[2] * m[7]) - f(m[3] * m[6]));
    const b0 = f(f(m[8] * m[13]) - f(m[9] * m[12]));
    const b1 = f(f(m[8] * m[14]) - f(m[10] * m[12]));
    const b2 = f(f(m[8] * m[15]) - f(m[11] * m[12]));
    const b3 = f(f(m[9] * m[14]) - f(m[10] * m[13]));
    const b4 = f(f(m[9] * m[15]) - f(m[11] * m[13]));
    const b5 = f(f(m[10] * m[15]) - f(m[11] * m[14]));
    const det = f(f(f(f(f(f(a0 * b5) - f(a1 * b4)) + f(a2 * b3)) + f(a3 * b2)) - f(a4 * b1)) + f(a5 * b0));

    // if( !det ) out = m; - C++ !det is det == 0, so a NaN determinant still inverts.
    if (det === 0)
    {
        return mat4.copy(out, m);
    }

    for (let i = 0; i < 4; i++)
    {
        const signedDet = f(((i & 1) ? -1 : 1) / det);

        // vec[] gathers every row but i, in order.
        for (let j = 0; j < 4; j++)
        {
            if (j !== i)
            {
                const a = j > i ? j - 1 : j;
                inverseCarbonRows[a][0] = m[j * 4];
                inverseCarbonRows[a][1] = m[j * 4 + 1];
                inverseCarbonRows[a][2] = m[j * 4 + 2];
                inverseCarbonRows[a][3] = m[j * 4 + 3];
            }
        }

        crossVector4Carbon(vec4_3, inverseCarbonRows[0], inverseCarbonRows[1], inverseCarbonRows[2]);
        mat4_0[i] = f(signedDet * vec4_3[0]);
        mat4_0[4 + i] = f(signedDet * vec4_3[1]);
        mat4_0[8 + i] = f(signedDet * vec4_3[2]);
        mat4_0[12 + i] = f(signedDet * vec4_3[3]);
    }

    return mat4.copy(out, mat4_0);
};

// mat4.inverseCarbon scratch: the result is built apart from out so out may alias m.
const mat4_0 = mat4.create();
const inverseCarbonRows = [createVec4(), createVec4(), createVec4()];
const vec4_3 = createVec4();

/**
 * Carbon: Cross (math/include/Vector4_inline.h:186-193)
 *
 * Carbon's Vector4 Cross( v1, v2, v3 ), in float, for
 * mat4.inverseCarbon.
 *
 * @param {Float32Array} out Receiving 4-vector.
 * @param {Float32Array} v1
 * @param {Float32Array} v2
 * @param {Float32Array} v3
 * @returns {Float32Array} out
 */
function crossVector4Carbon(out, v1, v2, v3)
{
    const f = Math.fround;

    const zwZW = minorCarbon(v2[2], v3[3], v3[2], v2[3]);
    const ywYW = minorCarbon(v2[1], v3[3], v3[1], v2[3]);
    const yzZY = minorCarbon(v2[1], v3[2], v2[2], v3[1]);
    const xwXW = minorCarbon(v2[0], v3[3], v3[0], v2[3]);
    const xzXZ = minorCarbon(v2[0], v3[2], v3[0], v2[2]);
    const xyXY = minorCarbon(v2[0], v3[1], v3[0], v2[1]);
    const yzYZ = minorCarbon(v2[1], v3[2], v3[1], v2[2]);

    out[0] = f(f(f(v1[1] * zwZW) - f(v1[2] * ywYW)) + f(v1[3] * yzZY));
    out[1] = -f(f(f(v1[0] * zwZW) - f(v1[2] * xwXW)) + f(v1[3] * xzXZ));
    out[2] = f(f(f(v1[0] * ywYW) - f(v1[1] * xwXW)) + f(v1[3] * xyXY));
    out[3] = -f(f(f(v1[0] * yzYZ) - f(v1[1] * xzXZ)) + f(v1[2] * xyXY));
    return out;
}

/**
 * One 2x2 minor of crossVector4Carbon, `a * b - c * d`, each product rounded to float as Carbon's float arithmetic
 * does.
 *
 * @param {number} a
 * @param {number} b
 * @param {number} c
 * @param {number} d
 * @returns {number} The minor, as a float.
 */
function minorCarbon(a, b, c, d)
{
    return Math.fround(Math.fround(a * b) - Math.fround(c * d));
}

// D3D ortho, depth maps to [0..1]
mat4.orthoD3D = function(out, l, r, b, t, n, f)
{
    const
        lr = 1 / (r - l),
        bt = 1 / (t - b),
        nf = 1 / (f - n);

    out[0] = 2 * lr;
    out[4] = 0;
    out[8] = 0;
    out[12] = -(r + l) * lr;
    out[1] = 0;
    out[5] = 2 * bt;
    out[9] = 0;
    out[13] = -(t + b) * bt;
    out[2] = 0;
    out[6] = 0;
    out[10] = nf;
    out[14] = -n * nf;
    out[3] = 0;
    out[7] = 0;
    out[11] = 0;
    out[15] = 1;
    return out;
};

/**
 * Left-handed look-at (D3D-style): +Z forward
 * Column-major (gl-matrix style)
 */
mat4.lookAtD3D = function (out, eye, center, up)
{
    const x = pool.allocF32(3);
    const y = pool.allocF32(3);
    const z = pool.allocF32(3);

    // z = forward = normalize(center - eye)   (LH)
    subtractVec3(z, center, eye);

    if (squaredLengthVec3(z) === 0)
    {
        z[2] = 1;
    }

    normalizeVec3(z, z);

    // x = normalize(cross(up, z))
    crossVec3(x, up, z);

    if (squaredLengthVec3(x) === 0)
    {
        if (Math.abs(z[1]) < 0.999)
        {
            x[0] = z[2];
            x[1] = 0;
            x[2] = -z[0];
        }
        else
        {
            x[0] = 0;
            x[1] = -z[2];
            x[2] = z[1];
        }
    }

    normalizeVec3(x, x);

    // y = cross(z, x)
    crossVec3(y, z, x);

    // View rotation (camera axes in rows)
    out[0] = x[0]; out[1] = y[0]; out[2]  = z[0];  out[3]  = 0;
    out[4] = x[1]; out[5] = y[1]; out[6]  = z[1];  out[7]  = 0;
    out[8] = x[2]; out[9] = y[2]; out[10] = z[2];  out[11] = 0;

    // Translation
    out[12] = -dotVec3(x, eye);
    out[13] = -dotVec3(y, eye);
    out[14] = -dotVec3(z, eye);
    out[15] = 1;

    pool.freeType(x);
    pool.freeType(y);
    pool.freeType(z);

    return out;

    // After calling lookAtD3D(out, eye, center, up):
    // Transform center by out and it should land on +Z axis (x≈0, y≈0, z>0).
    // Transform eye by out and it should land at the origin (0,0,0).
};

/**
 * DirectXMath XMMatrixPerspectiveRH(ViewWidth, ViewHeight, NearZ, FarZ), element
 * for element in its row-major layout (which gl-matrix's storage shares): a
 * right-handed perspective over a view-plane width and height at the near plane,
 * depth mapped to 0..1.
 *
 * @param {mat4} out Receives the matrix.
 * @param {number} width ViewWidth.
 * @param {number} height ViewHeight.
 * @param {number} near NearZ.
 * @param {number} far FarZ.
 * @returns {mat4} out
 */
mat4.perspectiveRHD3D = function (out, width, height, near, far)
{
    const twoNear = near + near;
    const range = far / (near - far);
    out[0] = twoNear / width; out[1] = 0; out[2] = 0; out[3] = 0;
    out[4] = 0; out[5] = twoNear / height; out[6] = 0; out[7] = 0;
    out[8] = 0; out[9] = 0; out[10] = range; out[11] = -1;
    out[12] = 0; out[13] = 0; out[14] = range * near; out[15] = 0;
    return out;
};

/**
 * Carbon's LookAtMatrix (math/include/Matrix_inline.h:671-702), element for
 * element in Carbon's row-vector layout: right and forward are negated, and a
 * degenerate axis normalizes to zero rather than falling back as lookAtD3D and
 * gl's lookAt do. Use it wherever Carbon calls LookAtMatrix.
 *
 * @param {mat4} out Receives the matrix.
 * @param {vec3} eye Carbon's peye.
 * @param {vec3} at Carbon's pat.
 * @param {vec3} up Carbon's pup.
 * @returns {mat4} out
 */
mat4.lookAtCarbon = function (out, eye, at, up)
{
    const forward = pool.allocF32(3);
    const right = pool.allocF32(3);
    const realUp = pool.allocF32(3);

    normalizeOrZeroVec3(forward, at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]);
    crossVec3(right, up, forward);
    crossVec3(realUp, forward, right);
    normalizeOrZeroVec3(right, right[0], right[1], right[2]);
    normalizeOrZeroVec3(realUp, realUp[0], realUp[1], realUp[2]);

    out[0] = -right[0];  out[1] = realUp[0];  out[2] = -forward[0];  out[3] = 0;
    out[4] = -right[1];  out[5] = realUp[1];  out[6] = -forward[1];  out[7] = 0;
    out[8] = -right[2];  out[9] = realUp[2];  out[10] = -forward[2]; out[11] = 0;
    out[12] = dotVec3(right, eye);
    out[13] = -dotVec3(realUp, eye);
    out[14] = dotVec3(forward, eye);
    out[15] = 1;

    pool.freeType(forward);
    pool.freeType(right);
    pool.freeType(realUp);
    return out;
};

/**
 * Carbon: PerspectiveFovMatrix (math/include/Matrix_inline.h:704-714)
 *
 * Right-handed, zero-to-one depth, w takes -z. Carbon's `m[r][c]` is
 * `out[r * 4 + c]` on the shared layout.
 *
 * @param {mat4} out Receives the matrix.
 * @param {number} fovy Vertical field of view, radians.
 * @param {number} aspect Width over height.
 * @param {number} zn Near plane.
 * @param {number} zf Far plane.
 * @returns {mat4} out
 */
mat4.perspectiveFovCarbon = function (out, fovy, aspect, zn, zf)
{
    mat4.identity(out);
    out[0] = 1 / (aspect * Math.tan(fovy / 2));
    out[5] = 1 / Math.tan(fovy / 2);
    out[10] = zf / (zn - zf);
    out[11] = -1;
    out[14] = (zf * zn) / (zn - zf);
    out[15] = 0;
    return out;
};

/**
 * Carbon: PerspectiveOffCenterMatrix (math/include/Matrix_inline.h:717-735)
 *
 * @param {mat4} out Receives the matrix.
 * @param {number} l Left edge at the near plane.
 * @param {number} r Right edge.
 * @param {number} b Bottom edge.
 * @param {number} t Top edge.
 * @param {number} zn Near plane.
 * @param {number} zf Far plane.
 * @returns {mat4} out
 */
mat4.perspectiveOffCenterCarbon = function (out, l, r, b, t, zn, zf)
{
    mat4.identity(out);
    out[0] = 2 * zn / (r - l);
    out[5] = -2 * zn / (b - t);
    out[8] = 1 + 2 * l / (r - l);
    out[9] = -1 - 2 * t / (b - t);
    out[10] = zf / (zn - zf);
    out[14] = (zn * zf) / (zn - zf);
    out[11] = -1;
    out[15] = 0;
    return out;
};

/**
 * Carbon: OrthoMatrix (math/include/Matrix_inline.h:738-746)
 *
 * @param {mat4} out Receives the matrix.
 * @param {number} w Width.
 * @param {number} h Height.
 * @param {number} zn Near plane.
 * @param {number} zf Far plane.
 * @returns {mat4} out
 */
mat4.orthoCarbon = function (out, w, h, zn, zf)
{
    mat4.identity(out);
    out[0] = 2 / w;
    out[5] = 2 / h;
    out[10] = 1 / (zn - zf);
    out[14] = zn / (zn - zf);
    return out;
};

/**
 * Carbon: OrthoOffCenterMatrix (math/include/Matrix_inline.h:749-765)
 *
 * @param {mat4} out Receives the matrix.
 * @param {number} l Left edge.
 * @param {number} r Right edge.
 * @param {number} b Bottom edge.
 * @param {number} t Top edge.
 * @param {number} zn Near plane.
 * @param {number} zf Far plane.
 * @returns {mat4} out
 */
mat4.orthoOffCenterCarbon = function (out, l, r, b, t, zn, zf)
{
    mat4.identity(out);
    out[0] = 2 / (r - l);
    out[5] = 2 / (t - b);
    out[10] = 1 / (zn - zf);
    out[12] = -1 - 2 * l / (r - l);
    out[13] = 1 + 2 * t / (b - t);
    out[14] = zn / (zn - zf);
    return out;
};

/**
 * Carbon: Float4x3( const Matrix& ) (trinity/Utilities/MatrixUtils.cpp:6-20)
 *
 * Packs a transform into Carbon's twelve affine floats: elements[0..3] are
 * _11,_21,_31,_41, then the second and third columns the same way - the
 * first three columns transposed into three rows of four, translation
 * included, the constant fourth column dropped. One matrix, no composition:
 * Carbon's _rc is m[(r - 1) * 4 + (c - 1)] on the shared byte layout.
 *
 * @param {Float32Array|number[]} out Receives the twelve floats; must not alias m.
 * @param {mat4} m Transform to pack.
 * @returns {Float32Array|number[]} out
 */
mat4.getAffineCarbon = function (out, m)
{
    for (let column = 0; column < 3; column++)
    {
        for (let row = 0; row < 4; row++)
        {
            out[column * 4 + row] = m[row * 4 + column];
        }
    }
    return out;
};

/**
 * Carbon: Float4x3::operator Matrix() (trinity/Utilities/MatrixUtils.cpp:22-26)
 *
 * Unpacks Carbon's twelve affine floats into a transform, restoring the fourth
 * column as 0, 0, 0, 1.
 *
 * @param {mat4} out Receives the matrix; must not alias a.
 * @param {Float32Array|number[]} a The twelve packed floats.
 * @returns {mat4} out
 */
mat4.fromAffineCarbon = function (out, a)
{
    for (let column = 0; column < 3; column++)
    {
        for (let row = 0; row < 4; row++)
        {
            out[row * 4 + column] = a[column * 4 + row];
        }
    }
    out[3] = 0;
    out[7] = 0;
    out[11] = 0;
    out[15] = 1;
    return out;
};

/** Carbon's Normalize over three components: a zero vector stays zero. */
function normalizeOrZeroVec3(out, x, y, z)
{
    const length = Math.sqrt(x * x + y * y + z * z);
    if (length)
    {
        const inverseLength = 1 / length;
        out[0] = x * inverseLength;
        out[1] = y * inverseLength;
        out[2] = z * inverseLength;
    }
    else
    {
        out[0] = 0;
        out[1] = 0;
        out[2] = 0;
    }
    return out;
}

/**
 * Builds a rotation-only look-at basis
 * OpenGL / RH convention
 * −Z is forward
 * Does NOT touch translation
 * Copies translation (and row 3) from an existing matrix
 * Safe for column-major, gl-matrix layout
 *
 * @param {mat4} out - result
 * @param {mat4} m - source matrix
 * @param {vec3} eye - Position of the viewer
 * @param {vec3} center - Point the viewer is looking at
 * @param {vec3} up - vec3 pointing up
 * @returns {mat4} out
 */
mat4.setLookRotation = function (out, m, eye, center, up)
{
    const
        x = pool.allocF32(3),
        y = pool.allocF32(3),
        z = pool.allocF32(3),
        u = pool.allocF32(3); // safeUp

    // z axis = eye - center  (camera backward); -z is forward
    subtractVec3(z, eye, center);

    if (squaredLengthVec3(z) === 0)
    {
        // arbitrary (back)
        z[2] = 1;
    }
    normalizeVec3(z, z);

    // Pick a stable up if the provided up is too aligned with z
    normalizeVec3(u, up);

    // if |dot(up, z)| is ~1 then up × z is unstable
    const dz = Math.abs(u[0] * z[0] + u[1] * z[1] + u[2] * z[2]);
    if (dz > 0.9995)
    {
        // choose an alternate up axis that is not parallel to z
        // try Z axis first, then X axis if needed
        u[0] = 0; u[1] = 0; u[2] = 1;
        const dz2 = Math.abs(u[0] * z[0] + u[1] * z[1] + u[2] * z[2]);
        if (dz2 > 0.9995)
        {
            u[0] = 1; u[1] = 0; u[2] = 0;
        }
    }

    // x = up × z
    crossVec3(x, u, z);

    // Still degenerate? (can happen if 'up' was zero-length etc.)
    if (squaredLengthVec3(x) === 0)
    {
        // fall back to a guaranteed-not-parallel up using z's dominant axis
        if (Math.abs(z[1]) < 0.999)
        {
            u[0] = 0; u[1] = 1; u[2] = 0;
        }
        else
        {
            u[0] = 1; u[1] = 0; u[2] = 0;
        }
        crossVec3(x, u, z);
    }

    normalizeVec3(x, x);

    // y = z × x
    crossVec3(y, z, x);

    // write rotation (columns)
    out[0]  = x[0]; out[1]  = x[1]; out[2]  = x[2];
    out[4]  = y[0]; out[5]  = y[1]; out[6]  = y[2];
    out[8]  = z[0]; out[9]  = z[1]; out[10] = z[2];

    // copy the rest
    if (out !== m)
    {
        out[3]  = m[3];
        out[7]  = m[7];
        out[11] = m[11];
        out[12] = m[12];
        out[13] = m[13];
        out[14] = m[14];
        out[15] = m[15];
    }

    pool.freeType(x);
    pool.freeType(y);
    pool.freeType(z);
    pool.freeType(u);

    return out;
};

/**
 * Gets a mat4's maximum column axis scale
 *
 * @param {mat4} a   - source mat4
 * @returns {number} - maximum axis scale
 */
mat4.maxScaleOnAxis = function (a)
{
    let x = a[0] * a[0] + a[1] * a[1] + a[2] * a[2],
        y = a[4] * a[4] + a[5] * a[5] + a[6] * a[6],
        z = a[8] * a[8] + a[9] * a[9] + a[10] * a[10];

    return Math.sqrt(Math.max(x, y, z));
};

/**
 * Sets an OpenGL-style right-handed perspective with NDC depth in [-1, 1]
 * @param {mat4} out        - receiving mat4
 * @param {number} fovY     - Vertical field of view in radians
 * @param {number} aspect   - Aspect ratio. typically viewport width/height
 * @param {number} near     - Near bound of the frustum
 * @param {number} far      - Far bound of the frustum
 * @returns {mat4} out      - receiving mat4
 */
mat4.perspectiveGL = function (out, fovY, aspect, near, far)
{
    let fH = Math.tan(fovY * 0.5) * near;
    let fW = fH * aspect;
    mat4.frustum(out, -fW, fW, -fH, fH, near, far);
    return out;
};

/**
 * Projects a vector from 3d to 2d space, returning normalized screen space value
 * m should be a projection matrix (or a VP or MVP)
 * @author https://github.com/hughsk/from-3d-to-2d/blob/master/index.js
 * @param {vec3} out   - receiving vec3
 * @param {mat4} m     - Projection / View Projection
 * @param {vec3} a     - the point to project
 * @returns {vec3} out - receiving vec3
 */
mat4.projectVec3 = function (out, m, a)
{
    let
        ix = a[0],
        iy = a[1],
        iz = a[2];

    let ox = m[0] * ix + m[4] * iy + m[8] * iz + m[12],
        oy = m[1] * ix + m[5] * iy + m[9] * iz + m[13],
        oz = m[2] * ix + m[6] * iy + m[10] * iz + m[14],
        ow = m[3] * ix + m[7] * iy + m[11] * iz + m[15];

    out[0] = (ox / ow + 1) / 2;
    out[1] = (oy / ow + 1) / 2;
    out[2] = (oz / ow + 1) / 2;
    return out;
};


/**
 * Sets the translation component of a mat4 from a vec3
 * @param {mat4} out
 * @param {vec3} v
 * @returns {mat4} out
 */
mat4.setTranslation = function (out, v)
{
    out[12] = v[0];
    out[13] = v[1];
    out[14] = v[2];
    return out;
};

/**
 * Sets the translation component of a mat4 from values
 * @param {mat4} out
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @returns {mat4} out
 */
mat4.setTranslationFromValues = function (out, x, y, z)
{
    out[12] = x;
    out[13] = y;
    out[14] = z;
    return out;
};

/**
 * @author three.js authors
 * @param out
 * @param left
 * @param right
 * @param top
 * @param bottom
 * @param near
 * @param far
 * @returns {*}
 */
mat4.makePerspective = function (out, left, right, top, bottom, near, far)
{
    let x = 2 * near / (right - left),
        y = 2 * near / (top - bottom);

    let a = (right + left) / (right - left),
        b = (top + bottom) / (top - bottom),
        c = -(far + near) / (far - near),
        d = -2 * far * near / (far - near);

    out[0] = x;
    out[4] = 0;
    out[8] = a;
    out[12] = 0;

    out[1] = 0;
    out[5] = y;
    out[9] = b;
    out[13] = 0;

    out[2] = 0;
    out[6] = 0;
    out[10] = c;
    out[14] = d;

    out[3] = 0;
    out[7] = 0;
    out[11] = -1;
    out[15] = 0;

    return out;
};

/**
 * @author three.js authors
 * @param out
 * @param left
 * @param right
 * @param top
 * @param bottom
 * @param near
 * @param far
 * @returns {mat4}
 */
mat4.makeOrthographic = function (out, left, right, top, bottom, near, far)
{
    let w = 1.0 / (right - left),
        h = 1.0 / (top - bottom),
        p = 1.0 / (far - near);

    let x = (right + left) * w,
        y = (top + bottom) * h,
        z = (far + near) * p;

    out[0] = 2 * w;
    out[4] = 0;
    out[8] = 0;
    out[12] = -x;

    out[1] = 0;
    out[5] = 2 * h;
    out[9] = 0;
    out[13] = -y;

    out[2] = 0;
    out[6] = 0;
    out[10] = -2 * p;
    out[14] = -z;

    out[3] = 0;
    out[7] = 0;
    out[11] = 0;
    out[15] = 1;

    return out;
};

/**
 * A SKINR pattern placement.
 *
 * A pattern is placed by a PROJECTOR: a plane floating off the hull that throws
 * the pattern onto it. A design stores where that projector sits as a rotation,
 * a translation and a scale; the game's panel edits it as six numbers under
 * three tabs, and these two carry a placement between the two forms.
 *
 *     longitude, latitude  ORBITAL         where it sits, in degrees
 *     offsetU, offsetV     OFFSET          across the projector's own plane
 *     roll                 ROTATE & SCALE  about its own axis, in degrees
 *     scale                ROTATE & SCALE  uniform
 *     depth                not shown       the standoff, which no user can move
 *
 * There is no mirror here. A design's `mirrored` is a UV mirror - it doubles the
 * pattern back across its own projection - and not a reflected transform, so it
 * is a texturing concern that never reaches this matrix. Nothing to carry.
 *
 * ## At the poles, the longitude and the roll are not separable
 *
 * Straight up or straight down, a longitude names no direction and the two
 * angles buy the same turn. `getSkinr` still returns a pair that rebuilds the
 * matrix it was given, but not necessarily the pair that built it - so compare
 * placements by the matrix, never angle by angle. About one in seventy sampled
 * designs sits within a degree of a pole, so this is a case a caller meets.
 *
 * `depth` is not optional even though no panel shows it. Six sliders describe a
 * transform with seven degrees of freedom, and a caller that drops the seventh
 * moves the projector every time it writes a slider back. For a pattern with no
 * placement yet, about 1.72 times the hull's bounding radius is the observed
 * standoff.
 *
 * ## In the projector's own frame, X is the depth and Y and Z are the offsets
 *
 * Worth stating because the obvious reading - X and Y across the projection with
 * Z into it - is wrong. This was measured over 3964 player-authored placements:
 * local X is negative in every one of them, on every hull, and the two offsets
 * both centre on zero. The same corpus shows the scale uniform in 3964 of 3964,
 * and the offsets sliding a FLAT PLANE at a fixed standoff rather than following
 * the hull's shape.
 *
 * @typedef {Object} skinr
 * @property {number} longitude
 * @property {number} latitude
 * @property {number} offsetU
 * @property {number} offsetV
 * @property {number} roll
 * @property {number} scale
 * @property {number} depth
 */

const DEGREES = 180 / Math.PI;
const RADIANS = Math.PI / 180;

/**
 * Where longitude zero points, in degrees, added to a placement's longitude
 * before it becomes a direction.
 *
 * The geometry puts longitude 0 on hull +X. Measured against the client, that is the hull's LEFT side, so an unshifted angle
 * runs a quarter turn ahead of the panel's own horizontal axis the whole way
 * round:
 *
 *   unshifted 0 = left     panel 0 = front
 *   unshifted 90 = front   panel 90 = right
 *   unshifted 180 = right  panel 180 = back
 *   unshifted 270 = back   panel 270 = left
 *
 * The direction of travel is the same, so this is an offset rather than a
 * flipped sign - one constant, not a rewritten pair of formulas. `getSkinr`
 * takes it off and `orbitQuat` puts it back, which keeps the two exact
 * inverses. Nothing stored changes meaning: a design stores the transform, and
 * the longitude is a number these two derive from it.
 * @type {number}
 */
const LONGITUDE_ORIGIN = 90;

/**
 * An angle folded into -180..180.
 * @param {number} degrees
 * @returns {number}
 */
function wrapDegrees(degrees)
{
    return degrees - 360 * Math.floor((degrees + 180) / 360);
}

/**
 * The orbit alone: the rotation carrying the projector's -X onto the direction a
 * longitude and a latitude name, with no roll of its own.
 *
 * A turn about Y for the longitude after a turn about Z for the latitude, both
 * built from the angles directly. Built rather than solved as a shortest arc
 * from -X, which is the same rotation everywhere except in conditioning: a
 * shortest arc is singular where the two directions are opposite, and for this
 * axis that is hull +X - the default placement, where designs actually cluster,
 * and longitude -90 now that the angle is measured from the panel's front.
 * Measured against the corpus, the arc form lost three digits there. This way the only singularity is at the poles, where a longitude has no
 * meaning anyway.
 *
 * @param {quat} out
 * @param {number} longitude degrees
 * @param {number} latitude degrees
 * @returns {quat} out
 */
function orbitQuat(out, longitude, latitude)
{
    const y = (Math.PI - (longitude + LONGITUDE_ORIGIN) * RADIANS) / 2;
    const z = -latitude * RADIANS / 2;
    const sy = Math.sin(y), cy = Math.cos(y);
    const sz = Math.sin(z), cz = Math.cos(z);

    out[0] = sy * sz;
    out[1] = sy * cz;
    out[2] = cy * sz;
    out[3] = cy * cz;

    return out;
}

/**
 * A matrix from a SKINR pattern placement.
 *
 * @param {mat4} out
 * @param {skinr} skinr
 * @returns {mat4} out
 */
mat4.fromSkinr = function (out, skinr)
{
    const rotation = new Array(4).fill(0);
    const translation = new Array(3).fill(0);
    const scaling = new Array(3).fill(0);
    const roll = new Array(4).fill(0);

    const half = skinr.roll * RADIANS / 2;

    // The roll is about the projector's own axis, which is its X.
    roll[0] = Math.sin(half);
    roll[1] = 0;
    roll[2] = 0;
    roll[3] = Math.cos(half);

    const orbit = new Array(4).fill(0);

    orbitQuat(orbit, skinr.longitude, skinr.latitude);
    multiplyQuat(rotation, orbit, roll);

    // The projector is placed in its ORBITAL frame, before the roll. Rotating
    // the offset by the full rotation instead makes ROTATE turn the offset too,
    // carrying the whole projector circle around the hull as a user drags a
    // slider that should only spin the pattern in place.
    translation[0] = -skinr.depth;
    translation[1] = skinr.offsetU;
    translation[2] = skinr.offsetV;
    transformQuatVec3(translation, translation, orbit);

    scaling[0] = scaling[1] = scaling[2] = skinr.scale;

    mat4.fromRotationTranslationScale(out, rotation, translation, scaling);


    return out;
};

/**
 * A SKINR pattern placement from a matrix.
 *
 * No mirror is read off the matrix - a design's mirror is a UV one, and never a
 * property of the frame. See the note above the typedef.
 *
 * @param {skinr} out
 * @param {mat4} m
 * @returns {skinr} out
 */
mat4.getSkinr = function (out, m)
{
    const rotation = new Array(4).fill(0);
    const translation = new Array(3).fill(0);
    const scaling = new Array(3).fill(0);
    const local = new Array(3).fill(0);
    const inverse = new Array(4).fill(0);

    mat4.decomposeSigned(m, rotation, translation, scaling);
    normalizeQuat(rotation, rotation);

    // (the offsets are read below, once the orbit they belong to is known)

    // Where its -X points in hull space. That direction IS the orbital position:
    // the projector looks back down it at the hull.
    const axisX = -(1 - 2 * (rotation[1] * rotation[1] + rotation[2] * rotation[2]));
    const axisY = -(2 * (rotation[0] * rotation[1] + rotation[3] * rotation[2]));
    const axisZ = -(2 * (rotation[0] * rotation[2] - rotation[3] * rotation[1]));

    out.longitude = wrapDegrees(Math.atan2(axisZ, axisX) * DEGREES - LONGITUDE_ORIGIN);
    out.latitude = Math.asin(Math.min(1, Math.max(-1, axisY))) * DEGREES;

    // The orbit those two name, rebuilt rather than solved as a shortest arc.
    const orbit = new Array(4).fill(0);

    orbitQuat(orbit, out.longitude, out.latitude);
    conjugateQuat(inverse, orbit);

    // The offsets belong to the ORBITAL plane, before the pattern is spun within
    // it. Reading them through the total rotation makes ROTATE appear to move
    // the projector, which is the same defect as placing them through it.
    transformQuatVec3(local, translation, inverse);

    // Whatever spin is left once the orbit is taken back off.
    multiplyQuat(inverse, inverse, rotation);

    out.roll = 2 * Math.atan2(inverse[0], inverse[3]) * DEGREES;
    out.offsetU = local[1];
    out.offsetV = local[2];
    out.depth = -local[0];

    // Its magnitude. `decomposeSigned` signs X negative for a reflected frame, which a
    // placement never is, so a negative here is a malformed matrix rather than a
    // case to carry - and a caller still gets the scale it asked for.
    out.scale = Math.abs(scaling[0]);


    return out;
};

export const {
    add,
    adjoint,
    clone,
    copy,
    create,
    decompose,
    decomposeCarbon,
    decomposeDirectX,
    decomposeSigned,
    determinant,
    equals,
    exactEquals,
    frob,
    fromQuat,
    fromQuat2,
    fromRotation,
    fromRotationTranslation,
    fromRotationTranslationScale,
    fromRotationTranslationScaleOrigin,
    fromScaling,
    fromTranslation,
    fromValues,
    fromXRotation,
    fromYRotation,
    fromZRotation,
    frustum,
    getRotation,
    getScaling,
    getTranslation,
    identity,
    invert,
    lookAt,
    mul,
    multiply,
    multiplyScalar,
    multiplyScalarAndAdd,
    ortho,
    orthoNO,
    orthoZO,
    perspective,
    perspectiveFromFieldOfView,
    perspectiveNO,
    perspectiveZO,
    rotate,
    rotateX,
    rotateY,
    rotateZ,
    scale,
    set,
    str,
    sub,
    subtract,
    targetTo,
    translate,
    transpose,
    alloc,
    unalloc,
    fromJointMatIndex,
    arcFromForward,
    copyTranslation,
    fromMat3,
    orthoNormalBasisZCarbon,
    inverseCarbon,
    orthoD3D,
    lookAtD3D,
    lookAtCarbon,
    perspectiveFovCarbon,
    perspectiveOffCenterCarbon,
    orthoCarbon,
    orthoOffCenterCarbon,
    getAffineCarbon,
    fromAffineCarbon,
    perspectiveRHD3D,
    setLookRotation,
    maxScaleOnAxis,
    perspectiveGL,
    projectVec3,
    setTranslation,
    setTranslationFromValues,
    makePerspective,
    makeOrthographic,
    fromSkinr,
    getSkinr
} = mat4;
