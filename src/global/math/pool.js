import {
    GL_BYTE,
    GL_UNSIGNED_BYTE,
    GL_SHORT,
    GL_UNSIGNED_SHORT,
    GL_INT,
    GL_UNSIGNED_INT,
    GL_FLOAT
} from "./constants.js";

// A LIVE ESM binding, deliberately. gl-matrix reassigns this when a consumer
// calls `setMatrixArrayType`, and an ESM import reflects that reassignment,
// so the pool keeps following it rather than capturing the type at load.
import { ARRAY_TYPE } from "gl-matrix/esm/common.js";


/**
 * Creates a reusable typed-array pool for a supported graphics scalar type.
 *
 * Typed arrays are kept in bins by type and length; an allocation takes a freed array of its type and length when one
 * is waiting.
 *
 * @returns {{allocF32: Function, allocType: Function, unalloc: Function, freeType: Function}} The pool's functions:
 *   allocate a gl-matrix scalar array, allocate a typed array by type, and return a typed array (`unalloc` and
 *   `freeType`).
 */
export function createPool()
{

    // Typed arrays, by type and then length: each type's bins are an array
    // indexed by length. A returned array is handed out again as it is: pooling
    // only its buffer would make a new view on every allocation, which is the
    // garbage the pool is there to avoid.
    const viewBins = new Map();

    // gl-matrix's scalar type and its bins, the pool's hot path, kept beside the map and checked against the live
    // ARRAY_TYPE on each allocation.
    let scalarType = null;
    let scalarBins = null;

    function binsOf(Type)
    {
        let bins = viewBins.get(Type);
        if (bins === undefined) viewBins.set(Type, bins = []);

        return bins;
    }

    function take(bins, Type, length)
    {
        const bin = bins[length];

        return bin !== undefined && bin.length > 0 ? bin.pop() : new Type(length);
    }

    function allocView(Type, length)
    {
        return take(binsOf(Type), Type, length);
    }

    /**
     * Shortcut to allocating an array of gl-matrix's own scalar type.
     *
     * The name says F32 and in every environment we ship it IS Float32Array,
     * because that is what `glMatrix.ARRAY_TYPE` defaults to. But gl-matrix owns
     * that choice and exposes `setMatrixArrayType` to change it, so hardcoding
     * the type here is a real defect: `vec3.alloc()` would hand back a narrower
     * array than `vec3.create()` the moment anything overrode it, and every
     * pooled temporary in the math tree would silently round. Following
     * `ARRAY_TYPE` is what makes a pooled vector interchangeable with a created
     * one. Inherited from ccpwgl, where the same hardcoding is still present.
     *
     * @param {number} length
     * @returns {Float32Array|Float64Array} gl-matrix's scalar type.
     */
    function allocF32(length)
    {
        if (ARRAY_TYPE !== scalarType)
        {
            scalarType = ARRAY_TYPE;
            scalarBins = binsOf(ARRAY_TYPE);
        }
        return take(scalarBins, scalarType, length);
    }

    /**
     * Allocated a typed array of a given size
     * @param {number|Function} type
     * @param {number} n
     * @returns {Int8Array|Uint8Array|Int16Array|Uint16Array|Int32Array|Uint32Array|Float32Array|null}
     */
    function allocType(type, n)
    {
        switch (type)
        {
            case GL_BYTE:
            case Int8Array:
                return allocView(Int8Array, n);

            case GL_UNSIGNED_BYTE:
            case Uint8Array:
                return allocView(Uint8Array, n);

            case GL_SHORT:
            case Int16Array:
                return allocView(Int16Array, n);

            case GL_UNSIGNED_SHORT:
            case Uint16Array:
                return allocView(Uint16Array, n);

            case GL_INT:
            case Int32Array:
                return allocView(Int32Array, n);

            case GL_UNSIGNED_INT:
            case Uint32Array:
                return allocView(Uint32Array, n);

            case GL_FLOAT:
            case Float32Array:
                return allocView(Float32Array, n);

            default:
                return null;
        }
    }

    function freeType(array)
    {
        const Type = array.constructor;
        const bins = Type === scalarType ? scalarBins : binsOf(Type);
        const bin = bins[array.length];

        if (bin === undefined) bins[array.length] = [ array ];
        else bin.push(array);
    }

    return {
        allocF32,
        allocType,
        unalloc: freeType,
        freeType
    };

}

export const pool = createPool();

export const {
    allocF32,
    allocType,
    unalloc,
    freeType
} = pool;
