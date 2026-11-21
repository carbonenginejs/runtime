import { meta, type } from "#schema";
import { CjsPaperDollComponent } from "./CjsPaperDollComponent.js";
import { PaperDollBlend, PaperDollLayer, PaperDollTarget } from "./paperDollOrder.js";

/** Application-owned freckle settings; edits invalidate the doll's update pass. */
@meta.define({
    name: "CjsPaperDollFreckles",
    members: [
        [ meta.ATTR, "enabled", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "option", meta.READWRITE | meta.PERSIST | meta.NOTIFY ]
    ],
    chainTo: CjsPaperDollComponent
})
export class CjsPaperDollFreckles extends CjsPaperDollComponent
{

    @type.boolean
    @meta.ui({
      description: "Freckles"
    })
    enabled = true;

    @type.string
    @meta.ui({
      description: "Level"
    })
    option = "";

    static layer = PaperDollLayer.FRECKLES;

    static targets = PaperDollTarget.HEAD | PaperDollTarget.BODY;

    static blend = PaperDollBlend.DECAL;

}
