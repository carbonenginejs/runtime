import * as glVec3 from "gl-matrix/esm/vec3.js";
import {
    fromQuat as mat4FromQuat,
    getRotation as getMat4Rotation
} from "gl-matrix/esm/mat4.js";
import { transformMat4 as transformVec4Mat4 } from "gl-matrix/esm/vec4.js";
import { num } from "./num.js";
import { pool } from "./pool.js";

const vec3 = { ...glVec3 };

/**
 * Vector 3
 * @typedef {Float32Array} vec3
 */

/**
 * DirectXMath SSE LengthEst: float32 squares summed (x+z)+y, then SQRTPS.
 * The native SSE path uses square root, not a reciprocal-root approximation.
 * @param {vec3|number[]} a Input vector.
 * @returns {number} Float32 length.
 */
vec3.lengthEstSse = function(a)
{
    const f = Math.fround;
    const x = f(a[0]), y = f(a[1]), z = f(a[2]);
    return f(Math.sqrt(f(f(f(x * x) + f(z * z)) + f(y * y))));
};

/**
 * DirectXMath default SSE reciprocal length, using the captured RSQRTPS profile.
 * Squares and sums round to float32 in the native (x+z)+y order.
 * @param {vec3|number[]} a Input vector.
 * @returns {number} Reciprocal length estimate.
 */
vec3.reciprocalLengthEstSse = function(a)
{
    const f = Math.fround;
    const x = f(a[0]), y = f(a[1]), z = f(a[2]);
    return num.reciprocalSqrtEstSse(f(f(f(x * x) + f(z * z)) + f(y * y)));
};

/**
 * Allocates a pooled vec3
 * @returns {Float32Array|vec3}
 */
vec3.alloc = function ()
{
    return pool.allocF32(3);
};

/**
 * Unallocates a pooled vec3
 * @param {vec3|Float32Array} a
 */
vec3.unalloc = function (a)
{
    pool.freeType(a);
};

vec3.unallocMany = function(arr)
{
    for (let i = 0; i < arr.length; i++)
    {
        pool.freeType(arr[i]);
    }
};

/**
 * X_AXIS
 * @type {vec3}
 */
vec3.X_AXIS = vec3.fromValues(1, 0, 0);

/**
 * Y Axis
 * @type {vec3}
 */
vec3.Y_AXIS = vec3.fromValues(0, 1, 0);

/**
 * Z Axis
 * @type {vec3}
 */
vec3.Z_AXIS = vec3.fromValues(0, 0, 1);


/**
 * Adds a scalar to a vec3
 *
 * @param {vec3} out
 * @param {vec3} a
 * @param {number} s
 * @returns {vec3} out
 */
vec3.addScalar = function (out, a, s)
{
    out[0] = a[0] + s;
    out[1] = a[1] + s;
    out[2] = a[2] + s;
    return out;
};

/**
 * Converts radians to degrees
 *
 * @param {vec3} out
 * @param {vec3} a
 * @returns {vec3} out
 */
vec3.degrees = function (out, a)
{
    out[0] = num.degrees(a[0]);
    out[1] = num.degrees(a[1]);
    out[2] = num.degrees(a[2]);
    return out;
};

/**
 * Converts radians to unwrapped degrees
 *
 * @param {vec3} out
 * @param {vec3} a
 * @returns {vec3} out
 */
vec3.degreesUnwrapped = function (out, a)
{
    out[0] = num.degreesUnwrapped(a[0]);
    out[1] = num.degreesUnwrapped(a[1]);
    out[2] = num.degreesUnwrapped(a[2]);
    return out;
};

/**
 * Gets normalized direction between two points
 * @param {vec3} out
 * @param {vec3} a
 * @param {vec3} b
 * @returns {vec3}
 */
vec3.direction = function (out, a, b)
{
    vec3.subtract(out, a, b);
    vec3.normalize(out, out);
    return out;
};

/**
 * Gets the direction from a quat
 * @param {vec3} out
 * @param {vec3} axis
 * @param {quat} q
 * @returns {vec3} out
 */
vec3.directionFromQuat = function (out, axis, q)
{
    return vec3.transformQuat(out, axis, q);
};

/**
 * Gets the direction from a mat4's axis
 * @param {vec3} out
 * @param {vec3} axis
 * @param {mat4} m
 * @returns {vec3} out
 */
vec3.directionFromMat4 = function (out, axis, m)
{
    const quat_0 = getMat4Rotation(pool.allocF32(4), m);
    vec3.transformQuat(out, axis, quat_0);
    pool.freeType(quat_0);
    return out;
};

/**
 * Divides a vec3 by a scalar
 *
 * @param {vec3} out
 * @param {vec3} a
 * @param {number} s
 * @returns {vec3} out
 */
vec3.divideScalar = function (out, a, s)
{
    return vec3.multiplyScalar(out, a, 1 / s);
};

/**
 * Euler functions
 * @type {{*}}
 */
vec3.euler = {};

/**
 * Default euler order
 * @type {string}
 */
vec3.euler.DEFAULT_ORDER = "XYZ";


/**
 * Sets a euler from a quat
 *
 * @param {vec3} out
 * @param {quat} q
 * @param {string} [order=vec3.euler.DEFAULT_ORDER]
 * @returns {vec3} out
 */
vec3.euler.fromQuat = function (out, q, order = vec3.euler.DEFAULT_ORDER)
{
    // mat4.alloc
    const mat4_0 = mat4FromQuat(pool.allocF32(16), q);
    vec3.euler.fromMat4(out, mat4_0, order);
    pool.unalloc(mat4_0);
    return out;
};

/**
 * Sets a euler from a mat4
 *
 * @author three.js (converted)
 * @param {vec3} out
 * @param {mat4} m
 * @param {string} [order=vec3.euler.DEFAULT_ORDER]
 * @returns {vec3} out
 */
vec3.euler.fromMat4 = function (out, m, order = vec3.euler.DEFAULT_ORDER)
{
    const
        m11 = m[0], m12 = m[4], m13 = m[8],
        m21 = m[1], m22 = m[5], m23 = m[9],
        m31 = m[2], m32 = m[6], m33 = m[10];

    const clamp = num.clamp;

    if (order === "XYZ")
    {
        out[1] = Math.asin(clamp(m13, -1, 1));
        if (Math.abs(m13) < 0.99999)
        {
            out[0] = Math.atan2(-m23, m33);
            out[2] = Math.atan2(-m12, m11);
        }
        else
        {
            out[0] = Math.atan2(m32, m22);
            out[2] = 0;
        }
    }
    else if (order === "YXZ")
    {
        out[0] = Math.asin(-clamp(m23, -1, 1));
        if (Math.abs(m23) < 0.99999)
        {
            out[1] = Math.atan2(m13, m33);
            out[2] = Math.atan2(m21, m22);
        }
        else
        {
            out[1] = Math.atan2(-m31, m11);
            out[2] = 0;
        }
    }
    else if (order === "ZXY")
    {
        out[0] = Math.asin(clamp(m32, -1, 1));
        if (Math.abs(m32) < 0.99999)
        {
            out[1] = Math.atan2(-m31, m33);
            out[2] = Math.atan2(-m12, m22);
        }
        else
        {
            out[1] = 0;
            out[2] = Math.atan2(m21, m11);
        }
    }
    else if (order === "ZYX")
    {
        out[1] = Math.asin(-clamp(m31, -1, 1));
        if (Math.abs(m31) < 0.99999)
        {
            out[0] = Math.atan2(m32, m33);
            out[2] = Math.atan2(m21, m11);
        }
        else
        {
            out[0] = 0;
            out[2] = Math.atan2(-m12, m22);
        }
    }
    else if (order === "YZX")
    {
        out[2] = Math.asin(clamp(m21, -1, 1));
        if (Math.abs(m21) < 0.99999)
        {
            out[0] = Math.atan2(-m23, m22);
            out[1] = Math.atan2(-m31, m11);
        }
        else
        {
            out[0] = 0;
            out[1] = Math.atan2(m13, m33);
        }
    }
    else if (order === "XZY")
    {
        out[2] = Math.asin(-clamp(m12, -1, 1));
        if (Math.abs(m12) < 0.99999)
        {
            out[0] = Math.atan2(m32, m22);
            out[1] = Math.atan2(m13, m11);
        }
        else
        {
            out[0] = Math.atan2(-m23, m33);
            out[1] = 0;
        }
    }
    else
    {
        out[0] = 0;
        out[1] = 0;
        out[2] = 0;
        throw new Error("Unrecognised euler order: " + order);
    }

    return out;
};

/**
 * Gets a quat from a euler
 * - Differs from quat.getEuler as it allows for different euler ordering
 *
 * - http://www.mathworks.com/matlabcentral/fileexchange/
 * - 20696-function-to-convert-between-dcm-euler-angles-quaternions-and-euler-vectors/
 * - content/SpinCalc.m
 *
 * @param {quat} out
 * @param {vec3} euler
 * @param [order=vec3.euler.DEFAULT_ORDER]
 * @returns {quat} out
 */
vec3.euler.getQuat = function (out, euler, order = vec3.euler.DEFAULT_ORDER)
{
    const
        x = euler[0],
        y = euler[1],
        z = euler[2];

    const
        cosYaw = Math.cos(x / 2),
        cosPitch = Math.cos(y / 2),
        cosRoll = Math.cos(z / 2),
        sinYaw = Math.sin(x / 2),
        sinPitch = Math.sin(y / 2),
        sinRoll = Math.sin(z / 2);

    if (order === "XYZ")
    {
        out[0] = sinYaw * cosPitch * cosRoll + cosYaw * sinPitch * sinRoll;
        out[1] = cosYaw * sinPitch * cosRoll - sinYaw * cosPitch * sinRoll;
        out[2] = cosYaw * cosPitch * sinRoll + sinYaw * sinPitch * cosRoll;
        out[3] = cosYaw * cosPitch * cosRoll - sinYaw * sinPitch * sinRoll;
    }
    else if (order === "YXZ")
    {
        out[0] = sinYaw * cosPitch * cosRoll + cosYaw * sinPitch * sinRoll;
        out[1] = cosYaw * sinPitch * cosRoll - sinYaw * cosPitch * sinRoll;
        out[2] = cosYaw * cosPitch * sinRoll - sinYaw * sinPitch * cosRoll;
        out[3] = cosYaw * cosPitch * cosRoll + sinYaw * sinPitch * sinRoll;
    }
    else if (order === "ZXY")
    {
        out[0] = sinYaw * cosPitch * cosRoll - cosYaw * sinPitch * sinRoll;
        out[1] = cosYaw * sinPitch * cosRoll + sinYaw * cosPitch * sinRoll;
        out[2] = cosYaw * cosPitch * sinRoll + sinYaw * sinPitch * cosRoll;
        out[3] = cosYaw * cosPitch * cosRoll - sinYaw * sinPitch * sinRoll;
    }
    else if (order === "ZYX")
    {
        out[0] = sinYaw * cosPitch * cosRoll - cosYaw * sinPitch * sinRoll;
        out[1] = cosYaw * sinPitch * cosRoll + sinYaw * cosPitch * sinRoll;
        out[2] = cosYaw * cosPitch * sinRoll - sinYaw * sinPitch * cosRoll;
        out[3] = cosYaw * cosPitch * cosRoll + sinYaw * sinPitch * sinRoll;
    }
    else if (order === "YZX")
    {
        out[0] = sinYaw * cosPitch * cosRoll + cosYaw * sinPitch * sinRoll;
        out[1] = cosYaw * sinPitch * cosRoll + sinYaw * cosPitch * sinRoll;
        out[2] = cosYaw * cosPitch * sinRoll - sinYaw * sinPitch * cosRoll;
        out[3] = cosYaw * cosPitch * cosRoll - sinYaw * sinPitch * sinRoll;
    }
    else if (order === "XZY")
    {
        out[0] = sinYaw * cosPitch * cosRoll - cosYaw * sinPitch * sinRoll;
        out[1] = cosYaw * sinPitch * cosRoll - sinYaw * cosPitch * sinRoll;
        out[2] = cosYaw * cosPitch * sinRoll + sinYaw * sinPitch * cosRoll;
        out[3] = cosYaw * cosPitch * cosRoll + sinYaw * sinPitch * sinRoll;
    }
    else
    {
        out[0] = 0;
        out[1] = 0;
        out[2] = 0;
        out[3] = 1;
        throw new Error("Unrecognised euler order: " + order);
    }
    return out;
};


/**
 * Gets a quat from a euler values
 *
 * @param {quat} out
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {string} [order]
 * @return {quat} out
 */
vec3.euler.getQuatFromValues = function (out, x, y, z, order)
{
    const vec3_0 = vec3.set(vec3.alloc(), x, y, z);
    vec3.euler.getQuat(out, vec3_0, order);
    vec3.unalloc(vec3_0);
    return out;
};

/**
 * Gets a quat from a euler that uses degrees
 *
 * @param {quat} out
 * @param {vec3} v
 * @param {string} [order]
 * @return {quat} out
 */
vec3.euler.getQuatFromDegrees = function (out, v, order)
{
    const vec3_0 = vec3.radians(vec3.alloc(), v);
    vec3.euler.getQuat(out, vec3_0, order);
    vec3.unalloc(vec3_0);
    return out;
};

/**
 * Gets a quat from euler degree values
 *
 * @param {quat} out
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {string} [order]
 * @return {quat} out
 */
vec3.euler.getQuatFromDegreeValues = function (out, x, y, z, order)
{
    const vec3_0 = vec3.set(vec3.alloc(), x, y, z);
    vec3.radians(vec3_0, vec3_0);
    vec3.euler.getQuat(out, vec3_0, order);
    vec3.unalloc(vec3_0);
    return out;
};

/**
 * Sets a euler from quat, and stores in degrees
 *
 * @param {vec3} out
 * @param {quat} q
 * @param {string} [order]
 * @return {vec3} out
 */
vec3.euler.fromQuatInDegrees = function (out, q, order)
{
    vec3.euler.fromQuat(out, q, order);
    return vec3.degrees(out, out);
};

/**
 * Exponential decay
 *
 * @param {vec3} out
 * @param {vec3} omega0
 * @param {vec3} torque
 * @param {number} I
 * @param {number} drag
 * @param {number} time
 * @returns {vec3} out
 */
vec3.exponentialDecay = function (out, omega0, torque, I, drag, time)
{
    out[0] = num.exponentialDecay(omega0[0], torque[0], I, drag, time);
    out[1] = num.exponentialDecay(omega0[1], torque[1], I, drag, time);
    out[2] = num.exponentialDecay(omega0[2], torque[2], I, drag, time);
    return out;
};

/**
 * Creates a spherical
 * @returns {vec3}
 */
vec3.createSpherical = function ()
{
    return vec3.fromValues(0, 0, 1);
};

/**
 * Sets a vec3 with cartesian coordinates from spherical coordinates and an optional center point
 * @param {vec3} out       - receiving vec3
 * @param {vec3} spherical - source vec3 with spherical coordinates (phi, theta, radius)
 * @param {vec3} [center]  - Optional center
 * @returns {vec3} out     - receiving vec3
 */
vec3.fromSpherical = function (out, spherical, center)
{
    const
        phi = spherical[0],
        theta = spherical[1],
        radius = spherical[2];

    const sinPhi = Math.sin(phi);

    out[0] = radius * sinPhi * Math.sin(theta); // x
    out[1] = radius * Math.cos(phi);            // y
    out[2] = radius * sinPhi * Math.cos(theta); // z

    if (center)
    {
        out[0] += center[0];
        out[1] += center[1];
        out[2] += center[2];
    }

    return out;
};



/**
 * Gets spherical coordinates from a vector
 * @param {vec3} out
 * @param {vec3} a
 * @returns {vec3} out
 */
vec3.getSpherical = function (out, a)
{
    let phi = 0,
        theta = 0,
        radius = vec3.length(a);

    if (radius !== 0)
    {
        phi = Math.acos(num.clamp(a[1] / radius, -1, 1));
        theta = Math.atan2(a[0], a[2]);
    }

    out[0] = phi;
    out[1] = theta;
    out[2] = radius;
    return out;
};

/**
 * Makes a spherical value "safe"
 * @param {vec3} out
 * @param {vec3} a
 * @returns {vec3} out
 */
vec3.makeSphericalSafe = function (out, a)
{
    out[0] = Math.max(num.EPSILON, Math.min(Math.PI - num.EPSILON, a[0]));
    out[1] = a[1];
    out[2] = a[2];
    return out;
};

/**
 * Checks if all elements are 0
 * @param {vec3} a
 * @returns {boolean}
 */
vec3.isEmpty = function (a)
{
    return a[0] === 0 && a[1] === 0 && a[2] === 0;
};

/**
 * The largest of the three components.
 *
 * A reduction to one number, unlike `max`, which is the component-wise maximum
 * of two vectors. Carbon spells it `MaxVectorComponent`, and uses it to reduce a
 * colour to the single value that decides how bright it counts as.
 *
 * Source: trinity/trinity/Tr2ShLightingManager.cpp:385-388
 * Carbon: MaxVectorComponent(const Vector3& v)
 * Adapted: Math.max replaces nested std::max; NaN behavior can differ.
 *
 * @param {vec3} a
 * @returns {number}
 */
vec3.maxComponentCarbon = function (a)
{
    return Math.max(a[0], a[1], a[2]);
};

/**
 * Multiplies a vec3 by a scalar
 *
 * @param {vec3} out
 * @param {vec3} a
 * @param {number} s
 * @returns {vec3} out
 */
vec3.multiplyScalar = function (out, a, s)
{
    out[0] = a[0] * s;
    out[1] = a[1] * s;
    out[2] = a[2] * s;
    return out;
};

/**
 * Converts from long, lat and radius to a vector
 * @param {vec3} out
 * @param {number} radius
 * @param {number} latitude
 * @param {number} longitude
 * @returns {vec3} out
 */
vec3.polarToCartesian = function (out, radius, latitude, longitude)
{
    out[0] = radius * Math.cos(latitude) * Math.sin(longitude);
    out[1] = radius * Math.sin(latitude);
    out[2] = radius * Math.cos(latitude) * Math.cos(longitude);
    return out;
};

/**
 * Projects a world vec3 to screen space with viewport settings
 * @param {vec3} out           - receiving vec3
 * @param {vec3} a             - local vec3
 * @param {mat4} m             - model view projection matrix
 * @param {vec4} viewport      - view port settings (x, y, width, height)
 * @returns {vec3} out         - receiving vec3 (x, y, perspectiveDivide)
 */
vec3.project = function (out, a, m, viewport)
{
    let x = a[0],
        y = a[1],
        z = a[2];

    let outX = m[0] * x + m[4] * y + m[8] * z + m[12],
        outY = m[1] * x + m[5] * y + m[9] * z + m[13],
        perD = m[3] * x + m[7] * y + m[11] * z + m[15];

    let projectionX = (outX / perD + 1) / 2;
    let projectionY = 1 - (outY / perD + 1) / 2;

    out[0] = projectionX * viewport[2] + viewport[0];
    out[1] = projectionY * viewport[3] + viewport[1];
    out[2] = perD;
    return out;
};

/**
 * Converts degrees to radians
 *
 * @param {vec3} out
 * @param {vec3} a
 * @returns {vec3} out
 */
vec3.radians = function (out, a)
{
    out[0] = num.radians(a[0]);
    out[1] = num.radians(a[1]);
    out[2] = num.radians(a[2]);
    return out;
};

/**
 * Converts degrees to unwrapped radians
 *
 * @param {vec3} out
 * @param {vec3} a
 * @returns {vec3} out
 */
vec3.radiansUnwrapped = function (out, a)
{
    out[0] = num.radiansUnwrapped(a[0]);
    out[1] = num.radiansUnwrapped(a[1]);
    out[2] = num.radiansUnwrapped(a[2]);
    return out;
};

/**
 * Sets a vec3 from a scalar
 *
 * @param {vec3} out
 * @param {number} s
 * @returns {vec3} out
 */
vec3.setScalar = function (out, s)
{
    out[0] = s;
    out[1] = s;
    out[2] = s;
    return out;
};

/**
 * Subtracts a scalar from a vec3
 *
 * @param {vec3} out
 * @param {vec3} a
 * @param {number} s
 * @returns {vec3} out
 */
vec3.subtractScalar = function (out, a, s)
{
    out[0] = a[0] - s;
    out[1] = a[1] - s;
    out[2] = a[2] - s;
    return out;
};

/**
 * Unprojects a vec3 with canvas coordinates to world space
 *
 * @param {vec3} out            - receiving vec3
 * @param {vec3} a              - vec3 to unproject
 * @param {mat4} invViewProj    - inverse view projection matrix
 * @param {vec4|Array} viewport - [ x, y, width, height ]
 * @returns {vec3} out
 * @throw On perspective divide error
 */
vec3.unproject = function (out, a, invViewProj, viewport)
{
    const vec4_0 = pool.allocF32(4);

    let x = a[0],
        y = a[1],
        z = a[2];

    vec4_0[0] = (x - viewport[0]) * 2.0 / viewport[2] - 1.0;
    vec4_0[1] = (y - viewport[1]) * 2.0 / viewport[3] - 1.0;
    vec4_0[2] = 2.0 * z - 1.0;
    vec4_0[3] = 1.0;

    transformVec4Mat4(vec4_0, vec4_0, invViewProj);

    if (vec4_0[3] === 0.0)
    {
        pool.freeType(vec4_0);
        out[0] = 0;
        out[1] = 0;
        out[2] = 0;
        throw new Error("Perspective divide error");
    }

    out[0] = vec4_0[0] / vec4_0[3];
    out[1] = vec4_0[1] / vec4_0[3];
    out[2] = vec4_0[2] / vec4_0[3];

    pool.freeType(vec4_0);

    return out;
};

/**
 * Unwraps degrees
 *
 * @param {vec3} out
 * @param {vec3} a
 * @returns {vec3}
 */
vec3.unwrapDegrees = function (out, a)
{
    out[0] = num.unwrapDegrees(a[0]);
    out[1] = num.unwrapDegrees(a[1]);
    out[2] = num.unwrapDegrees(a[2]);
    return out;
};

/**
 * Unwraps radians
 *
 * @param {vec3} out
 * @param {vec3} a
 * @returns {vec3}
 */
vec3.unwrapRadians = function (out, a)
{
    out[0] = num.unwrapRadians(a[0]);
    out[1] = num.unwrapRadians(a[1]);
    out[2] = num.unwrapRadians(a[2]);
    return out;
};

/**
 * Sets a vec3 from an array with an optional offset
 * @param {vec3} out
 * @param {TypedArray|Array} array
 * @param {number} [offset=0]
 * @returns {vec3} out
 */
vec3.fromArray = function (out, array, offset = 0)
{
    out[0] = array[offset];
    out[1] = array[offset + 1];
    out[2] = array[offset + 2];
    return out;
};

/**
 * Sets a vec3 from a mat4 column
 * @param {vec3} out
 * @param {mat4} m
 * @param {number} index
 * @returns {vec3} out
 */
vec3.fromMat4Column = function (out, m, index)
{
    return vec3.fromArray(out, m, index * 4);
};

/**
 * Sets a vec3 from a mat3 column
 * @param {vec3} out
 * @param {mat4} m
 * @param {number} index
 * @returns {vec3} out
 */
vec3.fromMat3Column = function (out, m, index)
{
    return vec3.fromArray(out, m, index * 3);
};

/**
 * Three js
 * Todo: replace with glMatrix
 */
vec3.applyQuaternion = function (out, a, q)
{

    const
        x = a[0],
        y = a[1],
        z = a[2],
        qx = q[0],
        qy = q[1],
        qz = q[2],
        qw = q[3];

    // calculate quat * vector
    const
        ix = qw * x + qy * z - qz * y,
        iy = qw * y + qz * x - qx * z,
        iz = qw * z + qx * y - qy * x,
        iw = -qx * x - qy * y - qz * z;

    // calculate result * inverse quat
    out[0] = ix * qw + iw * -qx + iy * -qz - iz * -qy;
    out[1] = iy * qw + iw * -qy + iz * -qx - ix * -qz;
    out[2] = iz * qw + iw * -qz + ix * -qy - iy * -qx;

    return out;
};

/**
 * Carbon ComputeBoundingSphere (math/src/Vector3.cpp:7-43): the mean of the positions as the centre and the largest
 * distance from it as the radius; a zero centre and radius with no positions.
 *
 * Adapted: the positions are read from a float array, `stride` floats apart from its start, where Carbon reads a byte
 * pointer with a byte stride, and the radius is returned where Carbon writes it through a reference.
 *
 * @param {vec3} center Receives the centre.
 * @param {ArrayLike<number>} positions The first position's three floats, and each one `stride` floats on.
 * @param {number} numVertices How many positions.
 * @param {number} stride The floats from one position to the next.
 * @returns {number} The radius.
 */
vec3.computeBoundingSphereCarbon = function (center, positions, numVertices, stride)
{
    let radius = 0;
    if (numVertices === 0)
    {
        vec3.set(center, 0, 0, 0);
        return radius;
    }

    let x = 0, y = 0, z = 0;
    for (let i = 0, offset = 0; i < numVertices; i++, offset += stride)
    {
        x += positions[offset];
        y += positions[offset + 1];
        z += positions[offset + 2];
    }
    vec3.set(center, x / numVertices, y / numVertices, z / numVertices);

    for (let i = 0, offset = 0; i < numVertices; i++, offset += stride)
    {
        const dx = center[0] - positions[offset], dy = center[1] - positions[offset + 1], dz = center[2] - positions[offset + 2];
        const d = dx * dx + dy * dy + dz * dz;
        if (d > radius)
        {
            radius = d;
        }
    }
    return Math.sqrt(radius);
};

/**
 * Carbon ClampLength (math/include/Vector3_inline.h:201-208): a unchanged while its length is at most maxLength,
 * otherwise a rescaled to maxLength.
 *
 * @param {vec3} out
 * @param {vec3} a
 * @param {number} maxLength
 * @returns {vec3} out
 */
vec3.clampLengthCarbon = function (out, a, maxLength)
{
    const length = vec3.length(a);
    if (length <= maxLength)
    {
        return vec3.copy(out, a);
    }
    return vec3.scale(out, a, maxLength / length);
};


/**
 * Carbon: Normalize (math/include/Vector3_inline.h:181-192)
 *
 * Carbon's Vector3 Normalize, in float: v is first divided by its largest absolute component (Carbon's
 * guard against the squares overflowing; Vector3 / float multiplies by 1.0f / f, Vector3_inline.h:81-89),
 * then scaled by 1 / Length. A zero vector stays zero, signs of zero included.
 *
 * @param {vec3} out Receiving vector; may alias v.
 * @param {vec3} v Vector to normalise.
 * @returns {vec3} out
 */
vec3.normalizeCarbon = function (out, v)
{
    const f = Math.fround;
    const x = f(v[0]), y = f(v[1]), z = f(v[2]);

    // std::max( std::max( |x|, |y| ), |z| ), where std::max(a, b) is (a < b) ? b : a.
    const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
    const maxXY = ax < ay ? ay : ax;
    const max = maxXY < az ? az : maxXY;

    // v / ( max ? max : 1 ); a C++ float is true for NaN, so the test is against 0, not JS truthiness.
    const fDiv = f(1 / (max !== 0 ? max : 1));
    const mx = f(x * fDiv), my = f(y * fDiv), mz = f(z * fDiv);

    let length = f(Math.sqrt(f(f(f(mx * mx) + f(my * my)) + f(mz * mz))));
    if (length !== 0)
    {
        length = f(1 / length);
    }

    out[0] = f(mx * length);
    out[1] = f(my * length);
    out[2] = f(mz * length);
    return out;
};


export { vec3 };

export const {
    add,
    angle,
    bezier,
    ceil,
    clone,
    copy,
    create,
    cross,
    dist,
    distance,
    div,
    divide,
    dot,
    equals,
    exactEquals,
    floor,
    forEach,
    fromValues,
    hermite,
    inverse,
    len,
    length,
    lerp,
    max,
    maxComponentCarbon,
    min,
    mul,
    multiply,
    negate,
    normalize,
    normalizeCarbon,
    random,
    rotateX,
    rotateY,
    rotateZ,
    round,
    scale,
    scaleAndAdd,
    set,
    slerp,
    sqrDist,
    sqrLen,
    squaredDistance,
    squaredLength,
    str,
    sub,
    subtract,
    transformMat3,
    transformMat4,
    transformQuat,
    zero,
    lengthEstSse,
    reciprocalLengthEstSse,
    alloc,
    unalloc,
    unallocMany,
    X_AXIS,
    Y_AXIS,
    Z_AXIS,
    addScalar,
    degrees,
    degreesUnwrapped,
    direction,
    directionFromQuat,
    directionFromMat4,
    divideScalar,
    euler,
    exponentialDecay,
    createSpherical,
    fromSpherical,
    getSpherical,
    makeSphericalSafe,
    isEmpty,
    multiplyScalar,
    polarToCartesian,
    project,
    radians,
    radiansUnwrapped,
    setScalar,
    subtractScalar,
    unproject,
    unwrapDegrees,
    unwrapRadians,
    fromArray,
    fromMat4Column,
    fromMat3Column,
    applyQuaternion
} = vec3;
