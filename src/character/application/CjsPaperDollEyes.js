import { meta, type } from "#schema";
import { CjsPaperDollComponent } from "./CjsPaperDollComponent.js";
import { PaperDollBlend, PaperDollTarget } from "./paperDollOrder.js";

/** Application-owned eye settings; edits invalidate the doll's update pass. */
@meta.define({
    name: "CjsPaperDollEyes",
    members: [
        [ meta.ATTR, "enabled", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "option", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "palette", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "customColors", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "color1", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "color2", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "color3", meta.READWRITE | meta.PERSIST | meta.NOTIFY ]
    ],
    chainTo: CjsPaperDollComponent
})
export class CjsPaperDollEyes extends CjsPaperDollComponent
{

    @type.boolean
    @meta.ui({
      description: "Eyes"
    })
    enabled = true;

    @type.string
    @meta.ui({
      description: "Style"
    })
    option = "";

    @type.string
    @meta.ui({
      description: "Eye palette"
    })
    palette = "";

    @type.boolean
    @meta.ui({
      description: "Eye custom colours"
    })
    customColors = false;

    @type.color
    @meta.ui({
      description: "Iris outer (ciliary zone)"
    })
    color1 = Float32Array.of(.5, .5, .5, 1);

    @type.color
    @meta.ui({
      description: "Sclera"
    })
    color2 = Float32Array.of(.5, .5, .5, 1);

    @type.color
    @meta.ui({
      description: "Iris inner (pupillary zone)"
    })
    color3 = Float32Array.of(.5, .5, .5, 1);

    static targets = PaperDollTarget.EYES;

    static blend = PaperDollBlend.COLORIZE;

}
