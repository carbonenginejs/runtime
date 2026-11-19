import { meta } from "#schema";
import { CjsPaperDollAccessory } from "./CjsPaperDollAccessory.js";

/** Application-owned lower earring (`accessories/earslow`); see `CjsPaperDollAccessory`. */
@meta.define({
  name: "CjsPaperDollEarsLow",
  chainTo: CjsPaperDollAccessory
})
export class CjsPaperDollEarsLow extends CjsPaperDollAccessory
{

}
