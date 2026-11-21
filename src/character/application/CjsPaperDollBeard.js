import { meta, type } from "#schema";
import { CjsPaperDollComponent } from "./CjsPaperDollComponent.js";
import { PaperDollBlend, PaperDollLayer, PaperDollTarget } from "./paperDollOrder.js";

/** Application-owned facial-hair settings; edits invalidate the doll's update pass. */
@meta.define({
    name: "CjsPaperDollBeard",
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
export class CjsPaperDollBeard extends CjsPaperDollComponent
{

    @type.boolean
    @meta.ui({
      description: "Beard"
    })
    enabled = true;

    @type.string
    @meta.ui({
      description: "Style"
    })
    option = "";

    @type.string
    @meta.ui({
      description: "Beard palette"
    })
    palette = "";

    @type.boolean
    @meta.ui({
      description: "Beard custom colours"
    })
    customColors = false;

    @type.color
    @meta.ui({
      description: "Colour"
    })
    color1 = Float32Array.of(.5, .5, .5, 1);

    @type.color
    @meta.ui({
      description: "Secondary colour"
    })
    color2 = Float32Array.of(.5, .5, .5, 1);

    @type.color
    @meta.ui({
      description: "Third colour"
    })
    color3 = Float32Array.of(.5, .5, .5, 1);

    static layer = PaperDollLayer.BEARD;

    static targets = PaperDollTarget.HEAD | PaperDollTarget.SURFACE;

    static blend = PaperDollBlend.MATERIAL;

}
