import { meta, type } from "#schema";
import { CjsPaperDollComponent } from "./CjsPaperDollComponent.js";
import { PaperDollBlend, PaperDollLayer, PaperDollTarget } from "./paperDollOrder.js";

/** Application-owned ageing settings; edits invalidate the doll's update pass. */
@meta.define({
    name: "CjsPaperDollAging",
    members: [
        [ meta.ATTR, "enabled", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "option", meta.READWRITE | meta.PERSIST | meta.NOTIFY ]
    ],
    chainTo: CjsPaperDollComponent
})
export class CjsPaperDollAging extends CjsPaperDollComponent
{

    @type.boolean
    @meta.ui({
      description: "Aging"
    })
    enabled = true;

    @type.string
    @meta.ui({
      description: "Level"
    })
    option = "";

    static layer = PaperDollLayer.AGING;

    static targets = PaperDollTarget.SURFACE;

    static blend = PaperDollBlend.DECAL;

}
