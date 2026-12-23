import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/TriViewport.h
// Source: trinity/trinity/TriViewport_Blue.cpp
import { type } from "#schema";


/**
 * A screen viewport rectangle in pixels together with its minimum and maximum
 * depth. Native IRoot contributes no JavaScript storage or lifecycle services;
 * native exposure explicitly maps this concrete class, with implicit IRoot.
 * TriViewport_Blue.cpp:46-56 maps py__init__ to the exposed __init__ name
 * retained by the JS method below.
 */
@be.define({
  name: "TriViewport",
  // TriViewport.h:18: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  members: [
    [be.ATTR, "x", be.READWRITE | be.PERSIST],
    [be.ATTR, "y", be.READWRITE | be.PERSIST],
    [be.ATTR, "width", be.READWRITE | be.PERSIST],
    [be.ATTR, "height", be.READWRITE | be.PERSIST],
    [be.ATTR, "minZ", be.READWRITE | be.PERSIST],
    [be.ATTR, "maxZ", be.READWRITE | be.PERSIST],
    [be.METHOD, "__init__", be.WRAP_OPTIONAL_ARGS, 6],
    [be.METHOD, "GetAspectRatio", be.WRAP]
  ]
})
export class TriViewport extends IRoot
{
  /** Horizontal raster origin; negative window coordinates are valid. */
  @type.int32
  x = 0;

  /** Vertical raster origin; negative window coordinates are valid. */
  @type.int32
  y = 0;

  /** Raster width in pixels. */
  @type.int32
  width = 1;

  /** Raster height in pixels. */
  @type.int32
  height = 1;

  /** Minimum viewport depth. */
  @type.float32
  minZ = 0;

  /** Maximum viewport depth. */
  @type.float32
  maxZ = 1;

  /**
   * Python-style constructor hook; assigns origin, size and depth range,
   * defaulting to a 1x1 viewport over the full zero-to-one depth range.
   * JavaScript default arguments replace the native optional Python wrapper;
   * direct field assignments preserve the existing JavaScript number adapter.
   *
   * @adapted JavaScript defaults replace the native optional-argument wrapper.
   * @param {number} [x=0] The left edge in pixels.
   * @param {number} [y=0] The top edge in pixels.
   * @param {number} [width=1] The width in pixels.
   * @param {number} [height=1] The height in pixels.
   * @param {number} [minZ=0] The near depth.
   * @param {number} [maxZ=1] The far depth.
   */
  __init__(x = 0, y = 0, width = 1, height = 1, minZ = 0, maxZ = 1)
  {
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
    this.minZ = minZ;
    this.maxZ = maxZ;
  }

  /**
   * Pixel width divided by pixel height; a zero height is not guarded against.
   *
   * @returns {number} The aspect ratio.
   * @implemented
   */
  GetAspectRatio()
  {
    return this.width / this.height;
  }
}

/**
 * Maps a clip-space vector into viewport screen space in place, matching
 * Carbon's inline Vec3TransformByViewport.
 *
 * @param {vec3} vec The clip-space vector, changed in place.
 * @param {TriViewport} viewport The viewport: origin, size and depth range.
 * @returns {vec3} `vec`.
 */
export function Vec3TransformByViewport(vec, viewport)
{
  vec[0] = viewport.x + (1 + vec[0]) * 0.5 * viewport.width;
  vec[1] = viewport.y + (1 - vec[1]) * 0.5 * viewport.height;
  vec[2] = viewport.minZ + vec[2] * (viewport.maxZ - viewport.minZ);
  return vec;
}
