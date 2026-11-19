// Source: imageio/include/Tr2ImageHandler.h (Cutout)

import { meta } from "#schema";

/**
 * `ImageIO::Cutout` - the normalized sub-rectangle a PNG can declare.
 *
 * @carbon
 */
export class Cutout
{
  /**
   * x - left edge, 0..1.
   *
   * @carbon
   */
  x = 0;

  /**
   * y - top edge, 0..1.
   *
   * @carbon
   */
  y = 0;

  /**
   * width - 0..1.
   *
   * @carbon
   */
  width = 1;

  /**
   * height - 0..1.
   *
   * @carbon
   */
  height = 1;
}


// A call, not a decorator: see BitmapDimensions.js.
meta.define("Cutout")(Cutout);
