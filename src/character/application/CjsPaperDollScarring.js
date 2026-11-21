import { meta, type } from "#schema";
import { CjsPaperDollComponent } from "./CjsPaperDollComponent.js";
import { PaperDollBlend, PaperDollLayer, PaperDollTarget } from "./paperDollOrder.js";

/** Application-owned scarring settings (the creator's Complexion "Scarring": relief and shine only); edits invalidate the doll's update pass. */
@meta.define({
    name: "CjsPaperDollScarring",
    members: [
        [ meta.ATTR, "enabled", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "option", meta.READWRITE | meta.PERSIST | meta.NOTIFY ]
    ],
    chainTo: CjsPaperDollComponent
})
export class CjsPaperDollScarring extends CjsPaperDollComponent
{

    @type.boolean
    @meta.ui({
      description: "Scarring"
    })
    enabled = true;

    @type.string
    @meta.ui({
      description: "Level"
    })
    option = "";

    static layer = PaperDollLayer.SCARRING;

    static targets = PaperDollTarget.SURFACE;

    static blend = PaperDollBlend.DECAL;

}
