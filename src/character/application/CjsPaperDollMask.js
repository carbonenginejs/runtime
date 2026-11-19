import { meta } from "#schema";
import { CjsPaperDollAccessory } from "./CjsPaperDollAccessory.js";

/** Application-owned mask (`accessories/masks`); see `CjsPaperDollAccessory`. */
@meta.define({
  name: "CjsPaperDollMask",
  chainTo: CjsPaperDollAccessory
})
export class CjsPaperDollMask extends CjsPaperDollAccessory
{

}
