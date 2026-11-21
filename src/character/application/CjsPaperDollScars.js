import { meta, type } from "#schema";
import { CjsPaperDollComponent } from "./CjsPaperDollComponent.js";
import { PaperDollBlend, PaperDollLayer, PaperDollTarget } from "./paperDollOrder.js";

/** Application-owned large scar settings; edits invalidate the doll's update pass. */
@meta.define({
    name: "CjsPaperDollScars",
    members: [
        [ meta.ATTR, "enabled", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "option", meta.READWRITE | meta.PERSIST | meta.NOTIFY ]
    ],
    chainTo: CjsPaperDollComponent
})
export class CjsPaperDollScars extends CjsPaperDollComponent
{

    @type.boolean
    @meta.ui({
      description: "Scars"
    })
    enabled = true;

    @type.string
    @meta.ui({
      description: "Scar"
    })
    option = "";

    static layer = PaperDollLayer.SCARS;

    static targets = PaperDollTarget.HEAD | PaperDollTarget.SURFACE;

    static blend = PaperDollBlend.DECAL;

}
