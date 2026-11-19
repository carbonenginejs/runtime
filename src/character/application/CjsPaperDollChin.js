import { meta } from "#schema";
import { CjsPaperDollAccessory } from "./CjsPaperDollAccessory.js";

/** Application-owned chin piercing (`accessories/chin`); see `CjsPaperDollAccessory`. */
@meta.define({
  name: "CjsPaperDollChin",
  chainTo: CjsPaperDollAccessory
})
export class CjsPaperDollChin extends CjsPaperDollAccessory
{

}
