// Source: imageio/include/Tr2ImageHandler.h (Metadata, MetadataStrings)
import { meta } from "#schema";
import { Cutout } from "./Cutout.js";

/**
 * `ImageIO::Metadata` - what an image file carries besides its pixels.
 *
 * @carbon
 */
export class Metadata
{
  /**
   * cutout - the PNG cutout rectangle; the whole image by default.
   *
   * @carbon
   */
  cutout = new Cutout();

  /**
   * metadata - `MetadataStrings`: key/value pairs from the CCP-META trailer.
   *
   * @carbon
   */
  metadata = [];
}


// A call, not a decorator: see BitmapDimensions.js.
meta.define("Metadata")(Metadata);
