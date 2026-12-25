// The definitions of the two imageio classes Trinity's members hold: TriTextureRes.loadedBitmap,
// Tr2TextureArray.elements and Tr2TextureArray.dimensions, and Tr2HostBitmap's second base.
//
// Carbon exposes neither (BitmapDimensions.h:19, HostBitmap.h), so imageio defines nothing. A member's type here
// names its class, so the layer that declares those members defines them. The chain is ours, for the same reason.
import { meta } from "#schema";
import * as CcpLog from "#logging";
import { BitmapDimensions, HostBitmap, ImageIO } from "#imageio";

meta.define("BitmapDimensions")(BitmapDimensions);
meta.define({
  name: "HostBitmap",
  chainTo: BitmapDimensions
})(HostBitmap);

// imageio reports on the Trinity module channel: Carbon's HostBitmap logs with CCP_LOGWARN and CCP_LOGERR
// (e.g. HostBitmap.cpp:77) on the default channel of the module imageio is linked into, Trinity.
const trinityChannel = CcpLog.GetModuleChannel("trinity");
ImageIO.logger = {
  warn: (format, ...args) => CcpLog.CCP_LOGWARN_CH(trinityChannel, format, ...args),
  error: (format, ...args) => CcpLog.CCP_LOGERR_CH(trinityChannel, format, ...args)
};
