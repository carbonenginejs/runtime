// The definitions of the two imageio classes Trinity's members hold: TriTextureRes.loadedBitmap,
// Tr2TextureArray.elements and Tr2TextureArray.dimensions, and Tr2HostBitmap's second base.
//
// Carbon exposes neither (BitmapDimensions.h:19, HostBitmap.h), so imageio defines nothing. A member's type here
// names its class, so the layer that declares those members defines them. The chain is ours, for the same reason.
import { meta } from "#schema";
import { BitmapDimensions, HostBitmap } from "#imageio";

meta.define("BitmapDimensions")(BitmapDimensions);
meta.define({
  name: "HostBitmap",
  chainTo: BitmapDimensions
})(HostBitmap);
