// Source: trinity/trinity/Resources/Tr2TextureLodManager.h
// Schema: format-carbon resources/Tr2TextureLodUpdateRequest.json; maintained by the runtime resource layer.
import { type, meta } from "#schema";

/**
 * Data record mirroring Carbon's texture-LOD update request: the frame number, requested mip change, and RAM-cache flag.
 *
 * @carbon
 */
export class Tr2TextureLodUpdateRequest
{

  /**
   * frameNumber (uint64_t). Carbon leaves it unset (Tr2TextureLodManager.h:11).
   *
   * @carbon
   */
  frameNumber = 0;

  /**
   * mipChange (int32_t). Carbon leaves it unset (Tr2TextureLodManager.h:12).
   *
   * @carbon
   */
  mipChange = 0;

  /**
   * cachedInRam (bool). Carbon leaves it unset (Tr2TextureLodManager.h:13).
   *
   * @carbon
   */
  cachedInRam = false;

}

meta.decorateField(Tr2TextureLodUpdateRequest, "frameNumber", type.uint64);
meta.decorateField(Tr2TextureLodUpdateRequest, "mipChange", type.int32);
meta.decorateField(Tr2TextureLodUpdateRequest, "cachedInRam", type.boolean);
meta.define("Tr2TextureLodUpdateRequest")(Tr2TextureLodUpdateRequest);
