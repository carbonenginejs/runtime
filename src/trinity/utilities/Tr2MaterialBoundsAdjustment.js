// Source: trinity/trinity/Utilities/Tr2MaterialBoundsAdjustment.h
// Source: trinity/trinity/Utilities/Tr2MaterialBoundsAdjustment.cpp
import { meta, type } from "#schema";
import { box3 } from "#math/box3";

// Carbon's default AxisAlignedBox (AxisAlignedBox_inline.h:12-16); IsInitialized compares a box against it (:43-46).
const DEFAULT_BOX = box3.create();

/**
 * How far a material's shader displaces vertices, and the bounds growth that
 * covers it. Native is a plain struct with Python tuple adapters, not a Blue
 * class. The registered typed fields retain JavaScript inspection/dictionary
 * transport only: no native query, read or persistence flags are invented.
 *
 * @carbon
 */
@meta.define("Tr2MaterialBoundsAdjustment")
export class Tr2MaterialBoundsAdjustment
{

  /**
   * Maximum dimensionless vertex scale applied about the local origin before
   * displacement growth; 1 leaves the original scale unchanged.
   * @type {number}
   * @carbon
   */
  @type.float32
  maxLocalScale = 1;

  /**
   * Maximum shader displacement in local geometry units, used to grow every
   * bounding-box face outwards after applying maxLocalScale.
   * @type {number}
   * @carbon
   */
  @type.float32
  maxLocalDisplacement = 0;

  /**
   * Whether shader rotation requires an origin-centered cube enclosing the
   * furthest corner of the scaled and displacement-expanded bounds.
   * @type {boolean}
   * @carbon
   */
  @type.boolean
  rotatesVertices = false;

  // Carbon Tr2MaterialBoundsAdjustment.cpp:7-22. A vertex shader that scales,
  // displaces or rotates geometry makes the authored bounds wrong, so a
  // renderable grows them by what the material can do before culling against
  // them.
  //
  // Two details are Carbon's and are easy to get wrong:
  //
  //   - SCALING IS ABOUT THE ORIGIN, not the box centre. AxisAlignedBox::Scale
  //     multiplies both corners (AxisAlignedBox_inline.h:154-162), so an
  //     off-centre box MOVES as well as growing. That is what a shader scaling
  //     object-space positions actually does.
  //   - a rotating material discards the box shape entirely: the result is the
  //     origin-centred cube around the furthest corner's radius, because any
  //     corner can end up anywhere on that sphere.
  //
  // Carbon skips an uninitialised box in both Scale and Grow, so an empty box
  // stays empty rather than growing out of nothing; its rotation branch does
  // not, which the port fixes (see the Fix line on AdjustBounds).

  /**
   * The bounds a renderable should cull against once this material's vertex
   * displacement is accounted for, written into `out` (cpp:7-22).
   *
   * Fix (Tr2MaterialBoundsAdjustment.cpp:7-22; Carbon known defect CE-421): Carbon's Scale and Grow skip an
   * uninitialised box (AxisAlignedBox_inline.h:144-162) but its rotatesVertices branch does not, so the default box's
   * FLT_MAX corners overflow LengthSq and an empty box comes back infinite, never culled. Ours skips it there too.
   *
   * @adapted no struct value returns: the box is written into out; fixes CE-421: the rotation branch skips an
   *   uninitialised box, as Scale and Grow do.
   * @param {box3} box The renderable's bounds.
   * @param {box3} out Receives the adjusted bounds.
   * @returns {box3} out.
   * @carbon
   */
  AdjustBounds(box, out)
  {
    // The box's min corner is out[0..2] and its max out[3..5].
    box3.copy(out, box);

    // bounds.Scale( maxLocalScale ) (AxisAlignedBox_inline.h:154-162).
    if (!box3.exactEquals(out, DEFAULT_BOX))
    {
      for (let axis = 0; axis < 3; axis++)
      {
        out[axis] *= this.maxLocalScale;
        out[axis + 3] *= this.maxLocalScale;
      }
    }

    // bounds.Grow( maxLocalDisplacement ) (AxisAlignedBox_inline.h:144-152).
    if (!box3.exactEquals(out, DEFAULT_BOX))
    {
      for (let axis = 0; axis < 3; axis++)
      {
        out[axis] -= this.maxLocalDisplacement;
        out[axis + 3] += this.maxLocalDisplacement;
      }
    }

    // Fix (Tr2MaterialBoundsAdjustment.cpp:12-20; Carbon known defect CE-421): Carbon's rotation branch takes the
    // uninitialised box too.
    if (!this.rotatesVertices || box3.exactEquals(out, DEFAULT_BOX)) return out;

    // The furthest corner from the origin, which every corner can reach.
    let squaredRadius = 0;

    for (let corner = 0; corner < 8; corner++)
    {
      const x = (corner & 1) ? out[3] : out[0];
      const y = (corner & 2) ? out[4] : out[1];
      const z = (corner & 4) ? out[5] : out[2];
      squaredRadius = Math.max(squaredRadius, x * x + y * y + z * z);
    }

    const radius = Math.sqrt(squaredRadius);

    box3.set(out, -radius, -radius, -radius, radius, radius, radius);
    return out;
  }

}

