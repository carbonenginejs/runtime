import { meta } from "#schema";
import { CjsPaperDollAccessory } from "./CjsPaperDollAccessory.js";

/** Application-owned glasses (`accessories/glasses`); see `CjsPaperDollAccessory`. */
@meta.define({
  name: "CjsPaperDollGlasses",
  chainTo: CjsPaperDollAccessory
})
export class CjsPaperDollGlasses extends CjsPaperDollAccessory
{

}
