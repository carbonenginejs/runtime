/**
 * Tangent-frame helpers backed by @carbonenginejs/runtime/math.
 */

import {
    generateBiNormals,
    generateNormals,
    generateTangents
} from "@carbonenginejs/math/geometry";
import { clamp } from "@carbonenginejs/math/scalar";
import {
    NULL_TANGENT_UNORM,
    decodeFrame as decodeTangentFrame,
    encodeFrame as encodeTangentFrame,
    isNull as isNullTangent,
    isPacked,
    unpackMesh as unpackMeshTangents
} from "@carbonenginejs/math/tangents";
import { XM_2PI as TANGENT_TAU, XM_PI as TANGENT_PI } from "@carbonenginejs/math/directXMath";
import { Vector3 } from "@carbonenginejs/math";

const dot = Vector3.dot;

export {
    TANGENT_PI,
    TANGENT_TAU,
    NULL_TANGENT_UNORM,
    clamp,
    decodeTangentFrame,
    encodeTangentFrame,
    generateBiNormals,
    generateNormals,
    generateTangents,
    isNullTangent,
    isPacked,
    unpackMeshTangents,
    dot
};

/**
 * Cross product of two vec3 values.
 *
 * @param {ArrayLike<number>} a Left-hand vector.
 * @param {ArrayLike<number>} b Right-hand vector.
 * @returns {number[]} `a x b`.
 */
export function cross(a, b)
{
    return Vector3.cross([ 0, 0, 0 ], a, b);
}

export const tangents = {
    TAU: TANGENT_TAU,
    PI: TANGENT_PI,
    NULL_TANGENT_UNORM,
    cross,
    dot,
    clamp,
    isNull: isNullTangent,
    isNullTangent,
    decode: decodeTangentFrame,
    decodeTangentFrame,
    pack: encodeTangentFrame,
    encode: encodeTangentFrame,
    encodeTangentFrame,
    unpack: unpackMeshTangents,
    unpackMeshTangents,
    isPacked,
    generateNormals,
    generateTangents,
    generateBiNormals
};
