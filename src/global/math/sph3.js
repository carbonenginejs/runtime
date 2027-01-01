import { vec3 } from "./vec3.js";
import { vec4 } from "./vec4.js";
import { mat4 } from "./mat4.js";
import { pln } from "./pln.js";
import { box3 } from "./box3.js";

/**
 * 3D Sphere
 * @typedef {Float32Array} sph3
 */

export const sph3 = {};

// Scratch
let sph3_0 = null;
let box3_0 = null;

/**
 * Allocates a pooled sph3
 * @returns {Float32Array|sph3}
 */
sph3.alloc = vec4.alloc;

/**
 * Unallocates a pooled sph3
 * @param {sph3|Float32Array} a
 */
sph3.unalloc = vec4.unalloc;

/**
 * Returns a subarray containing the position component of the sph3. Each call makes a new view, so per-frame code
 * reads a[0..2], or passes the sphere where a vec3 is read or written.
 *
 * @param {sph3} a
 * @returns {sph3}
 */
sph3.$position = function(a)
{
    return a.subarray(0, 3);
};

/**
 * Clones a sphere
 *
 * @param {sph3} a
 * @returns {sph3}
 */
sph3.clone = vec4.clone;

/**
 * Checks if a sphere contains a point
 *
 * @param {sph3} a
 * @param {vec3} p
 * @returns {boolean}
 */
sph3.containsPoint = function(a, p)
{
    if (sph3.isEmpty(a)) return false;

    let x = p[0] - a[0],
        y = p[1] - a[1],
        z = p[2] - a[2];

    return (x * x + y * y + z * z) <= (a[3] * a[3]);
};

/**
 * Carbon's BoundingSphereUpdate( pos, sphere ) (trinity/Utilities/BoundingSphere.cpp:33-47): grows a sphere just
 * enough to include a point, moving its centre halfway towards the point's excess. A point already inside, within
 * Carbon's 1e-4 squared-distance tolerance (BoundingSphereIsInside, cpp:14-20), leaves it unchanged. Carbon starts
 * from BoundingSphereInitialize's zero sphere, so the origin is always inside the result.
 *
 * @param {sph3} sphere The sphere to grow, in place.
 * @param {vec3} pos The point to include.
 * @returns {sph3} sphere
 */
sph3.boundingSphereUpdateCarbon = function(sphere, pos)
{
    const x = pos[0] - sphere[0],
        y = pos[1] - sphere[1],
        z = pos[2] - sphere[2];
    const lengthSq = x * x + y * y + z * z;
    if (lengthSq <= sphere[3] * sphere[3] + 1e-4) return sphere;

    const deltaLen = Math.sqrt(lengthSq);
    const shift = 0.5 * (1 - sphere[3] / deltaLen);
    sphere[0] += shift * x;
    sphere[1] += shift * y;
    sphere[2] += shift * z;
    sphere[3] = 0.5 * (sphere[3] + deltaLen);
    return sphere;
};

/**
 * Carbon: BoundingSphereIsSphereInside (trinity/trinity/Utilities/BoundingSphere.cpp:22-31)
 * Whether testSphere lies wholly inside parentSphere. A larger testSphere never does; no tolerance is applied.
 *
 * @param {sph3} parentSphere The containing sphere.
 * @param {sph3} testSphere The sphere tested.
 * @returns {boolean} True when testSphere is inside parentSphere.
 */
sph3.boundingSphereIsSphereInsideCarbon = function(parentSphere, testSphere)
{
    if (parentSphere[3] < testSphere[3]) return false;

    const x = testSphere[0] - parentSphere[0],
        y = testSphere[1] - parentSphere[1],
        z = testSphere[2] - parentSphere[2];
    const radiusDelta = parentSphere[3] - testSphere[3];
    return (x * x + y * y + z * z) <= radiusDelta * radiusDelta;
};

/**
 * Carbon: BoundingSphereUpdate (trinity/trinity/Utilities/BoundingSphere.cpp:49-68)
 * The sphere overload of boundingSphereUpdateCarbon: grows resultSphere just enough to hold addSphere. An addSphere
 * already inside leaves it unchanged; a resultSphere inside addSphere becomes addSphere. Unlike sph3.union, a
 * negative radius gets no special case. The output comes first, as in the point version; Carbon's order is
 * (addSphere, resultSphere).
 *
 * @param {sph3} resultSphere The sphere to grow, in place.
 * @param {sph3} addSphere The sphere to include.
 * @returns {sph3} resultSphere
 */
sph3.boundingSphereUpdateCarbon__AddSphere = function(resultSphere, addSphere)
{
    if (sph3.boundingSphereIsSphereInsideCarbon(resultSphere, addSphere)) return resultSphere;
    if (sph3.boundingSphereIsSphereInsideCarbon(addSphere, resultSphere)) return sph3.copy(resultSphere, addSphere);

    const x = addSphere[0] - resultSphere[0],
        y = addSphere[1] - resultSphere[1],
        z = addSphere[2] - resultSphere[2];
    const deltaLen = Math.sqrt(x * x + y * y + z * z);
    const shift = 0.5 * (1 + (addSphere[3] - resultSphere[3]) / deltaLen);
    resultSphere[0] += shift * x;
    resultSphere[1] += shift * y;
    resultSphere[2] += shift * z;
    resultSphere[3] = 0.5 * (resultSphere[3] + addSphere[3] + deltaLen);
    return resultSphere;
};

/**
 * Copies a sphere
 *
 * @param {sph3} a
 * @param {sph3} b
 * @returns {sph3}
 */
sph3.copy = vec4.copy;

/**
 * Creates a sphere
 *
 * @returns {sph3}
 */
sph3.create = function()
{
    return new Float32Array([ 0, 0, 0, -1 ]);
};

/**
 * Returns the distance between two spheres
 *
 * @param {sph3} a
 * @param {sph3} b
 * @returns {number}
 */
sph3.distance = function(a, b)
{
    if (sph3.isEmpty(a) || sph3.isEmpty(b)) return Infinity;

    let x = b[0] - a[0],
        y = b[1] - a[1],
        z = b[2] - a[2],
        rii = b[3] + a[3];

    return Math.sqrt(x * x + y * y + z * z) - rii;
};

/**
 * Returns the distance from a sphere to a given point
 *
 * @param {sph3} a
 * @param {vec3} p
 * @returns {number}
 */
sph3.distanceToPoint = function(a, p)
{
    if (sph3.isEmpty(a)) return Infinity;

    let x = p[0] - a[0],
        y = p[1] - a[1],
        z = p[2] - a[2];

    return Math.sqrt(x * x + y * y + z * z) - a[3];
};

/**
 * Empties a sphere
 * @param {sph3} a
 * @returns {sph3} a
 */
sph3.empty = function(a)
{
    a[0] = 0;
    a[1] = 0;
    a[2] = 0;
    a[3] = -1;
    return a;
};

/**
 * Compares two sphere's for equality
 *
 * @param {sph3} a
 * @param {sph3} b
 * @returns {boolean}
 */
sph3.equals = vec4.equals;

/**
 * Compares a sphere to spherical components for equality
 *
 * @param {sph3} a
 * @param {vec3} position
 * @param {number} radius
 * @returns {boolean}
 */
sph3.equalsPositionRadius = pln.equalsNormalConstant;

/**
 * Compares two sphere for exact equality
 *
 * @param {sph3} a
 * @param {sph3} b
 * @returns {boolean}
 */
sph3.exactEquals = vec4.exactEquals;

/**
 * Compares a sphere to spherical components for exact equality
 *
 * @param {sph3} a
 * @param {vec3} position
 * @param {number} radius
 * @returns {boolean}
 */
sph3.exactEqualsPositionRadius = pln.exactEqualsNormalConstant;

/**
 * Extracts a spheres's components
 *
 * @param {sph3} a
 * @param {vec3} outPosition
 * @returns {number}
 */
sph3.extract = pln.extract;

/**
 * Sets a sphere from a box3
 *
 * @param {sph3} out
 * @param {box3} b
 * @return {sph3} out
 */
sph3.fromBox3 = function(out, b)
{
    if (box3.isEmpty(b)) return sph3.empty(out);

    let sX = b[3] - b[0],
        sY = b[4] - b[1],
        sZ = b[5] - b[2];

    out[0] = (b[0] + b[3]) * 0.5;
    out[1] = (b[1] + b[4]) * 0.5;
    out[2] = (b[2] + b[5]) * 0.5;

    out[3] = Math.sqrt(sX * sX + sY * sY + sZ * sZ) * 0.5;
    return out;
};

/**
 * Carbon's BoundingSphereFromPoints (trinity/Utilities/BoundingSphere.cpp:
 * 200-353): the smallest enclosing sphere by move-to-front recursion,
 * in double precision, each radius padded by 1e-4. Up to four points solve
 * directly; a degenerate three or four falls back to one point fewer, as
 * Carbon does (it logs a warning there). Recursion depth is bounded by the
 * four support points, not by the point count.
 *
 * Reorders `points` in place, as Carbon's pointer array is.
 *
 * @param {sph3} out
 * @param {Array<ArrayLike<number>>} points Each an [x, y, z].
 * @returns {sph3}
 * @see Fischer, Gärtner and Kutz, Fast Smallest-Enclosing-Ball Computation in High Dimensions (REFERENCES.md)
 * @see Capens, Smallest Enclosing Spheres (REFERENCES.md)
 */
sph3.fromPointsCarbon = function(out, points)
{
    const sphere = sphereFromSupport(points, 0, points.length);
    out[0] = sphere[0];
    out[1] = sphere[1];
    out[2] = sphere[2];
    out[3] = sphere[3];
    return out;
};

/**
 * Carbon's BoundingSphereFromPoints( sphere, point1, point2 ) (trinity/Utilities/BoundingSphere.cpp:264-270):
 * the sphere through two points, its radius padded by 1e-4.
 *
 * @param {sph3} out
 * @param {ArrayLike<number>} point1 An [x, y, z].
 * @param {ArrayLike<number>} point2 An [x, y, z].
 * @returns {sph3}
 */
sph3.fromPointsCarbon__TwoPoints = function(out, point1, point2)
{
    const ax = 0.5 * (point2[0] - point1[0]);
    const ay = 0.5 * (point2[1] - point1[1]);
    const az = 0.5 * (point2[2] - point1[2]);
    out[0] = ax + point1[0];
    out[1] = ay + point1[1];
    out[2] = az + point1[2];
    out[3] = Math.sqrt(ax * ax + ay * ay + az * az) + 1e-4;
    return out;
};

const SPHERE_EPSILON = 1e-4;

/** BoundingSphereFromPoints for 0-4 points starting at `start` (cpp:285-353). */
function sphereFromSupport(p, start, count)
{
    const at = i => p[start + i];
    switch (count)
    {
        case 0:
            return [ 0, 0, 0, 0 ];
        case 1:
            return [ at(0)[0], at(0)[1], at(0)[2], SPHERE_EPSILON ];
        case 2:
        {
            const a = [ 0, 1, 2 ].map(k => 0.5 * (at(1)[k] - at(0)[k]));
            return [ a[0] + at(0)[0], a[1] + at(0)[1], a[2] + at(0)[2], Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) + SPHERE_EPSILON ];
        }
        case 3:
        {
            const a = [ 0, 1, 2 ].map(k => at(1)[k] - at(0)[k]);
            const b = [ 0, 1, 2 ].map(k => at(2)[k] - at(0)[k]);
            const axb = cross(a, b);
            const denom = 2 * dot(axb, axb);
            if (denom === 0) return sphereFromSupport(p, start, 2);
            const axbxa = cross(axb, a);
            const bxaxb = cross(b, axb);
            const a2 = dot(a, a);
            const b2 = dot(b, b);
            const o = [ 0, 1, 2 ].map(k => (b2 * axbxa[k] + a2 * bxaxb[k]) / denom);
            return [ o[0] + at(0)[0], o[1] + at(0)[1], o[2] + at(0)[2], Math.sqrt(o[0] * o[0] + o[1] * o[1] + o[2] * o[2]) + SPHERE_EPSILON ];
        }
        case 4:
        {
            const a = [ 0, 1, 2 ].map(k => at(1)[k] - at(0)[k]);
            const b = [ 0, 1, 2 ].map(k => at(2)[k] - at(0)[k]);
            const c = [ 0, 1, 2 ].map(k => at(3)[k] - at(0)[k]);
            const denom = 2 * (a[0] * (b[1] * c[2] - c[1] * b[2]) - b[0] * (a[1] * c[2] - c[1] * a[2]) + c[0] * (a[1] * b[2] - b[1] * a[2]));
            if (denom === 0) return sphereFromSupport(p, start, 3);
            const a2 = dot(a, a);
            const b2 = dot(b, b);
            const c2 = dot(c, c);
            const axb = cross(a, b);
            const cxa = cross(c, a);
            const bxc = cross(b, c);
            const o = [ 0, 1, 2 ].map(k => (c2 * axb[k] + b2 * cxa[k] + a2 * bxc[k]) / denom);
            return [ o[0] + at(0)[0], o[1] + at(0)[1], o[2] + at(0)[2], Math.sqrt(o[0] * o[0] + o[1] * o[1] + o[2] * o[2]) + SPHERE_EPSILON ];
        }
        default:
            return recurSphere(p, 0, count, 0);
    }
}

/**
 * recurBoundingSphereCreate (cpp:203-258): `p[offset .. offset+len)` are the
 * points still to test; the `b` entries before `offset` are the support set.
 */
function recurSphere(p, offset, len, b)
{
    let mb = b === 0 ? [ 0, 0, 0, 0 ] : sphereFromSupport(p, offset - b, b);
    if (b === 4) return mb;

    for (let i = 0; i < len; i++)
    {
        const point = p[offset + i];
        const dx = point[0] - mb[0], dy = point[1] - mb[1], dz = point[2] - mb[2];
        if (dx * dx + dy * dy + dz * dz > mb[3] * mb[3] + SPHERE_EPSILON)
        {
            let isDuplicate = false;
            for (let j = 0; j < b; j++)
            {
                const q = p[offset - j - 1];
                if (q[0] === point[0] && q[1] === point[1] && q[2] === point[2]) { isDuplicate = true; break; }
            }
            if (!isDuplicate)
            {
                for (let j = i; j > 0; j--)
                {
                    const swap = p[offset + j];
                    p[offset + j] = p[offset + j - 1];
                    p[offset + j - 1] = swap;
                }
                mb = recurSphere(p, offset + 1, i, b + 1);
            }
        }
    }
    return mb;
}

function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

function cross(a, b) { return [ a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0] ]; }

/**
 * Sets a sphere from a box's bounds
 *
 * @param {sph3} out
 * @param {vec3} min
 * @param {vec3} max
 * @returns {sph3}
 */
sph3.fromBounds = function(out, min, max)
{
    let sX = max[0] - min[0],
        sY = max[1] - min[1],
        sZ = max[2] - min[2];

    out[0] = (min[0] + max[0]) * 0.5;
    out[1] = (min[1] + max[1]) * 0.5;
    out[2] = (min[2] + max[2]) * 0.5;

    out[3] = Math.sqrt(sX * sX + sY * sY + sZ * sZ) * 0.5;
    return out;
};

/**
 * Sets a sphere from position and radius
 *
 * @param {sph3} out
 * @param {vec3} p
 * @param {number} r
 * @returns {sph3} out
 */
sph3.fromPositionRadius = pln.fromNormalConstant;

sph3.from = sph3.fromPositionRadius;

/**
 * Sets a sphere from a mat4's translation and a given radius
 *
 * @param {sph3} out
 * @param {(mat4|vec3)} a
 * @param {number} radius
 * @returns {sph3} out
 */
sph3.fromTranslationRadius = function(out, a, radius)
{
    const offset = a.length >= 15 ? 12 : 0;
    out[0] = a[offset];
    out[1] = a[offset + 1];
    out[2] = a[offset + 2];
    out[3] = radius;
    return out;
};

/**
 * Gets a sphere from a mat4's translation and max axis scale
 *
 * @param {sph3} out
 * @param {mat4} m
 * @returns {sph3} out
 */
sph3.fromMat4 = function(out, m)
{
    out[0] = m[12];
    out[1] = m[13];
    out[2] = m[14];
    out[3] = mat4.maxScaleOnAxis(m);
    return out;
};

let aPosition,
    bPosition,
    toAPosition,
    toBPosition,
    center;

/**
 * Gets the union of two spheres
 * @param {sph3} out
 * @param {sph3} a
 * @param {sph3} b
 * @returns {sph3} out
 */
sph3.union = function(out, a, b)
{
    if (sph3.isEmpty(a)) return sph3.copy(out, b);
    if (sph3.isEmpty(b)) return sph3.copy(out, a);

    if (!aPosition)
    {
        aPosition = vec3.create();
        bPosition = vec3.create();
        toAPosition = vec3.create();
        toBPosition = vec3.create();
    }

    const
        aRadius = sph3.extract(a, aPosition),
        bRadius = sph3.extract(b, bPosition);

    vec3.subtract(toBPosition, bPosition, aPosition);
    const separation = vec3.length(toBPosition);

    if (aRadius >= separation + bRadius)
    {
        return out === a ? out : sph3.copy(out, a);
    }

    if (bRadius >= separation + aRadius)
    {
        return out === b ? out : sph3.copy(out, b);
    }

    if (!center) center = vec3.create();
    const halfDistance = (aRadius + separation + bRadius) * 0.5;
    vec3.scale(center, toBPosition, (-aRadius + halfDistance) / separation);
    vec3.add(center, aPosition, center);
    return sph3.fromPositionRadius(out, center, halfDistance);
};

/**
 * Gets the union of a sphere and a sphere's components
 * @param {sph3} out
 * @param {sph3} a
 * @param {vec3} position
 * @param {number} radius
 * @returns {sph3}
 */
sph3.unionPositionRadius = function(out, a, position, radius)
{
    if (!sph3_0) sph3_0 = sph3.create();
    return sph3.union(out, a, sph3.fromPositionRadius(sph3_0, position, radius));
};

/**
 * Gets a point clamped to the sphere
 *
 * @author three.js authors (conversion)
 * @param {vec3} out
 * @param {sph3} a
 * @param {vec3} p
 * @returns {vec3} out
 */
sph3.getClampedPoint = function(out, a, p)
{
    out[0] = p[0];
    out[1] = p[1];
    out[2] = p[2];

    if (sph3.isEmpty(a)) return out;

    let x = a[0] - p[0],
        y = a[1] - p[1],
        z = a[2] - p[2];

    if ((x * x + y * y + z * z) > (a[3] * a[3]))
    {
        out[0] = out[0] - a[0];
        out[1] = out[1] - a[1];
        out[2] = out[2] - a[2];

        vec3.normalize(out, out);

        out[0] = out[0] * a[3] + a[0];
        out[1] = out[1] * a[3] + a[1];
        out[2] = out[2] * a[3] + a[2];
    }

    return out;
};

/**
 * Gets the position of a point on a sphere from longitude and latitude, in
 * EVE space.
 *
 * The POLE IS +Y, because that is where the engine's pole is. This returned a
 * +Z-up point until 2026-08-25, which put every result a quarter turn out of
 * the world it was going to be used in - and disagreed with
 * `vec3.fromSpherical` sitting beside it, so which of the two a caller reached
 * for decided where its point landed.
 *
 * Latitude is measured FROM THE POLE (colatitude): 0 is +Y, PI is -Y. Longitude
 * runs from +Z toward +X. Both match `vec3.fromSpherical`, which this now
 * delegates to so the two cannot drift apart again.
 *
 * @param {vec3} out
 * @param {sph3} a - the sphere; its position is the centre and w the radius
 * @param {number} longitude - radians
 * @param {number} latitude - radians, from the +Y pole
 * @returns {vec3} out
 */
sph3.getPointFromLongLat = function(out, a, longitude, latitude)
{
    const spherical = sph3.getPointFromLongLat.spherical;
    spherical[0] = latitude;
    spherical[1] = longitude;
    spherical[2] = a[3];

    return vec3.fromSpherical(out, spherical, a);
};

/** Scratch, so a per-point conversion allocates nothing. */
sph3.getPointFromLongLat.spherical = vec3.createSpherical();

/**
 * Gets the position component of a sph3
 *
 * @param {vec3} out
 * @param {sph3} a
 * @returns {vec3} out
 */
sph3.getPosition = pln.getNormal;

/**
 * Checks for intersection between two sph3s
 *
 * @param {sph3} a
 * @param {sph3} b
 * @returns {boolean}
 */
sph3.intersectsSph3 = function(a, b)
{
    if (sph3.isEmpty(a) || sph3.isEmpty(b)) return false;

    let x = b[0] - a[0],
        y = b[1] - a[1],
        z = b[2] - a[2];
    let radii = a[3] + b[3];

    return (x * x + y * y + z * z) <= (radii * radii);
};

/**
 * Checks for intersection with a box3
 *
 * @param {sph3} a
 * @param {box3} b
 * @returns {boolean}
 */
sph3.intersectsBox3 = function(a, b)
{
    return !sph3.isEmpty(a) && !box3.isEmpty(b) && box3.intersectsSph3(b, a);
};

/**
 * Checks sph for intersection with a boxes' bounds
 *
 * @param {sph3} a
 * @param {vec3} min
 * @param {vec3} max
 * @returns {boolean}
 */
sph3.intersectsBounds = function(a, min, max)
{
    if (sph3.isEmpty(a) || box3.bounds.isEmpty(min, max)) return false;

    let x = Math.max(min[0], Math.min(max[0], a[0])) - a[0],
        y = Math.max(min[1], Math.min(max[1], a[1])) - a[1],
        z = Math.max(min[2], Math.min(max[2], a[2])) - a[2];

    return (x * x + y * y + z * z) <= a[3] * a[3];
};

/**
 * Checks sph for intersection with a sphere's components
 *
 * @param {sph3} a
 * @param {vec3} p
 * @param {number} r
 * @returns {boolean}
 */
sph3.intersectsPositionRadius = function(a, p, r)
{
    if (sph3.isEmpty(a) || r < 0) return false;

    let x = p[0] - a[0],
        y = p[1] - a[1],
        z = p[2] - a[2];

    let radii = a[3] + r;
    return (x * x + y * y + z * z) <= (radii * radii);
};

/**
 * Checks for intersection with a Float32Array(4) plane
 *
 * @param {sph3} a
 * @param {pln} p
 * @returns {boolean}
 */
sph3.intersectsPln = function(a, p)
{
    return pln.intersectsSph3(p, a);
};

/**
 * Checks for intersection with a plane's components
 *
 * @param {sph3} a   - sphere to intersect
 * @param {vec3} n   - plane normal
 * @param {number} c - plane constant
 * @returns {boolean}
 */
sph3.intersectsNormalConstant = function(a, n, c)
{
    if (sph3.isEmpty(a)) return false;

    const
        distance = a[0] * n[0] + a[1] * n[1] + a[2] * n[2] + c,
        normalLength = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]);
    return Math.abs(distance) <= a[3] * normalLength;
};

/**
 * Checks if a sph3 is empty
 *
 * @param {sph3} a
 * @returns {boolean}
 */
sph3.isEmpty = function(a)
{
    return a[3] < 0;
};

/**
 * Returns the radius component of the sph3
 *
 * @param {sph3} a
 * @returns {number}
 */
sph3.radius = pln.constant;

/**
 * Sets a sph3 from values
 *
 * @param {sph3} out
 * @param {number} px
 * @param {number} py
 * @param {number} pz
 * @param {number} r
 * @returns {sph3}
 */
sph3.set = vec4.set;

/**
 * Sets a sph3 from an array at an optional offset
 *
 * @param {sph3} out
 * @param {Array} arr
 * @param {number} [index=0]
 * @returns {sph3} out
 */
sph3.setArray = vec4.setArray;

/**
 * Sets a sphere from points, at an optional position vector
 *
 * @param {sph3} out        - the receiving sphere
 * @param {Array} points    - The points to create the sphere from
 * @param {vec3} [position] - An optional center position
 * @returns {sph3} out      - the receiving sphere
 */
sph3.setPoints = function(out, points, position)
{
    if (!points.length) return sph3.empty(out);

    if (!box3_0) box3_0 = box3.create();

    if (position)
    {
        out[0] = position[0];
        out[1] = position[1];
        out[2] = position[2];
    }
    else
    {
        box3.setPoints(box3_0, points);
        out[0] = (box3_0[0] + box3_0[3]) * 0.5;
        out[1] = (box3_0[1] + box3_0[4]) * 0.5;
        out[2] = (box3_0[2] + box3_0[5]) * 0.5;
    }

    let maxSquaredRadius = 0;

    for (let i = 0; i < points.length; i++)
    {
        let x = out[0] - points[i][0],
            y = out[1] - points[i][1],
            z = out[2] - points[i][2];

        maxSquaredRadius = Math.max(maxSquaredRadius, x * x + y * y + z * z);
    }

    out[3] = Math.sqrt(maxSquaredRadius);
    return out;
};

/**
 * Returns the squared distance between two sph3s
 *
 * @param {sph3} a
 * @param {sph3} b
 * @returns {number}
 */
sph3.squaredDistance = function(a, b)
{
    if (sph3.isEmpty(a) || sph3.isEmpty(b)) return Infinity;

    let x = b[0] - a[0],
        y = b[1] - a[1],
        z = b[2] - a[2],
        distance = Math.sqrt(x * x + y * y + z * z) - (b[3] + a[3]);

    return distance * distance;
};

/**
 * Returns the square distance from a sphere to a given point
 *
 * @param {sph3} a
 * @param {vec3} p
 * @returns {number}
 */
sph3.squaredDistanceToPoint = function(a, p)
{
    if (sph3.isEmpty(a)) return Infinity;

    let x = p[0] - a[0],
        y = p[1] - a[1],
        z = p[2] - a[2],
        distance = Math.sqrt(x * x + y * y + z * z) - a[3];

    return distance * distance;
};

/**
 * Sets an array at an optional offset, with the values of a sph3
 *
 * @param {sph3} a
 * @param {Array} arr
 * @param {number} [offset = 0]
 * @returns {sph3} a
 */
sph3.toArray = vec4.toArray;

/**
 * Converts a sphere to bounds
 *
 * @param {sph3} a
 * @param {vec3} minBounds
 * @param {vec3} maxBounds
 */
sph3.toBounds = function(a, minBounds, maxBounds)
{
    if (!box3_0) box3_0 = box3.create();
    box3.fromSph3(box3_0, a);
    box3.toBounds(box3_0, minBounds, maxBounds);
};

/**
 *
 * @param a
 * @param position
 * @returns {*}
 */
sph3.toPositionRadius = function(a, position)
{
    position[0] = a[0];
    position[1] = a[1];
    position[2] = a[2];
    return a[3];
};

/**
 * Transforms a sphere with a mat4
 *
 * @author three.js authors (conversion)
 * @param {sph3} out - the receiving sphere
 * @param {sph3} a   - the sphere to transform
 * @param {mat4} m   - the matrix to transform by
 * @returns {sph3}
 */
sph3.transformMat4 = function(out, a, m)
{
    if (sph3.isEmpty(a)) return sph3.empty(out);

    let x = a[0],
        y = a[1],
        z = a[2];

    let sX = m[0] * m[0] + m[1] * m[1] + m[2] * m[2],
        sY = m[4] * m[4] + m[5] * m[5] + m[6] * m[6],
        sZ = m[8] * m[8] + m[9] * m[9] + m[10] * m[10];

    out[0] = m[0] * x + m[4] * y + m[8] * z + m[12];
    out[1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    out[2] = m[2] * x + m[6] * y + m[10] * z + m[14];

    out[3] = a[3] * Math.sqrt(Math.max(sX, sY, sZ));
    return out;
};

/**
 * Returns the result of a sphere translated by a given vector
 *
 * @param {sph3} out - the receiving sphere
 * @param {sph3} a   - the sphere to translate
 * @param {vec3} v   - the vector to translate with
 * @returns {sph3}
 */
sph3.translate = function(out, a, v)
{
    out[0] = a[0] + v[0];
    out[1] = a[1] + v[1];
    out[2] = a[2] + v[2];
    out[3] = a[3];
    return out;
};

/**
 * Carbon: IsPointInsideEllipsoid (trinity/trinity/Utilities/BoundingSphere.cpp:173-180)
 *
 * Whether point lies inside the axis-aligned ellipsoid, surface included, in float. Carbon divides by the
 * radii unguarded, so a zero radius gives an infinite or NaN term and the point counts as outside.
 *
 * @param {vec3} ellipsoidCenter Ellipsoid centre.
 * @param {vec3} ellipsoidRadii Ellipsoid radii per axis.
 * @param {vec3} point Point to test.
 * @returns {boolean}
 */
sph3.isPointInsideEllipsoidCarbon = function(ellipsoidCenter, ellipsoidRadii, point)
{
    const f = Math.fround;
    const dx = f(f(point[0] - ellipsoidCenter[0]) / ellipsoidRadii[0]);
    const dy = f(f(point[1] - ellipsoidCenter[1]) / ellipsoidRadii[1]);
    const dz = f(f(point[2] - ellipsoidCenter[2]) / ellipsoidRadii[2]);
    return f(f(f(dx * dx) + f(dy * dy)) + f(dz * dz)) <= 1;
};

/**
 * Carbon: IntersectEllipsoidRayClosest (trinity/trinity/Utilities/BoundingSphere.cpp:150-170)
 *
 * Intersects a ray with an axis-aligned ellipsoid, in float, by scaling both into the unit sphere and
 * solving the quadratic. Of the two roots it keeps the one nearest the origin by absolute distance, so it
 * may lie BEHIND the origin. out is written only on a hit.
 *
 * @param {vec3} out Receives the closest intersection point (Carbon's out).
 * @param {vec3} ellipsoidCenter Ellipsoid centre.
 * @param {vec3} ellipsoidRadii Ellipsoid radii per axis.
 * @param {vec3} rayOrigin Ray origin.
 * @param {vec3} rayDir Ray direction.
 * @returns {boolean} false when the line misses the ellipsoid.
 */
sph3.intersectEllipsoidRayClosestCarbon = function(out, ellipsoidCenter, ellipsoidRadii, rayOrigin, rayDir)
{
    const f = Math.fround;

    const vx = f(rayDir[0] / ellipsoidRadii[0]);
    const vy = f(rayDir[1] / ellipsoidRadii[1]);
    const vz = f(rayDir[2] / ellipsoidRadii[2]);
    const sx = f(f(rayOrigin[0] - ellipsoidCenter[0]) / ellipsoidRadii[0]);
    const sy = f(f(rayOrigin[1] - ellipsoidCenter[1]) / ellipsoidRadii[1]);
    const sz = f(f(rayOrigin[2] - ellipsoidCenter[2]) / ellipsoidRadii[2]);

    const v_v = f(f(f(vx * vx) + f(vy * vy)) + f(vz * vz));
    const v_s = f(f(f(vx * sx) + f(vy * sy)) + f(vz * sz));
    const s_s = f(f(f(sx * sx) + f(sy * sy)) + f(sz * sz));
    const halfB = f(v_s / v_v);
    let pq = f(f(f(halfB * halfB) - f(s_s / v_v)) + f(1 / v_v));
    if (pq < 0)
    {
        return false;
    }

    pq = f(Math.sqrt(pq));
    const t1 = f(-pq - halfB);
    const t2 = f(pq - halfB);

    const minT = Math.abs(t1) < Math.abs(t2) ? t1 : t2;
    out[0] = f(f(minT * rayDir[0]) + rayOrigin[0]);
    out[1] = f(f(minT * rayDir[1]) + rayOrigin[1]);
    out[2] = f(f(minT * rayDir[2]) + rayOrigin[2]);
    return true;
};

export const {
    alloc,
    unalloc,
    $position,
    clone,
    containsPoint,
    copy,
    create,
    distance,
    distanceToPoint,
    empty,
    equals,
    equalsPositionRadius,
    exactEquals,
    exactEqualsPositionRadius,
    extract,
    fromBox3,
    fromBounds,
    fromPointsCarbon,
    fromPositionRadius,
    from,
    fromTranslationRadius,
    fromMat4,
    union,
    unionPositionRadius,
    getClampedPoint,
    getPointFromLongLat,
    getPosition,
    intersectsSph3,
    intersectsBox3,
    intersectsBounds,
    intersectsPositionRadius,
    intersectsPln,
    intersectsNormalConstant,
    isEmpty,
    radius,
    set,
    setArray,
    setPoints,
    squaredDistance,
    squaredDistanceToPoint,
    toArray,
    toBounds,
    toPositionRadius,
    transformMat4,
    translate,
    isPointInsideEllipsoidCarbon,
    intersectEllipsoidRayClosestCarbon,
    boundingSphereIsSphereInsideCarbon,
    boundingSphereUpdateCarbon__AddSphere
} = sph3;
