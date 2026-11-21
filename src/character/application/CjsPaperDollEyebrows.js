import { meta, type } from "#schema";
import { CjsPaperDollComponent } from "./CjsPaperDollComponent.js";
import { PaperDollBlend, PaperDollLayer, PaperDollPalettes, PaperDollTarget } from "./paperDollOrder.js";

/** Application-owned eyebrow settings; edits invalidate the doll's update pass. */
@meta.define({
    name: "CjsPaperDollEyebrows",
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
export class CjsPaperDollEyebrows extends CjsPaperDollComponent
{

    @type.boolean
    @meta.ui({
      description: "Eyebrows"
    })
    enabled = true;

    @type.string
    @meta.ui({
      description: "Style"
    })
    option = "";

    @type.string
    @meta.ui({
      description: "Eyebrow palette"
    })
    palette = "";

    @type.boolean
    @meta.ui({
      description: "Eyebrow custom colours"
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

    static layer = PaperDollLayer.EYEBROWS;

    static targets = PaperDollTarget.HEAD;

    static blend = PaperDollBlend.COLORIZE;

    /** Where its palette files live: the category's catalog (`PaperDollPalettes`). */
    static palettes = PaperDollPalettes.CATALOG;


    /**
     * Its option also dresses the brow carrier mesh: the option's normal and specular are that mesh's material, and its
     * colourised detail drawn unblended (with its coverage) is the carrier's colour (`CjsPaperDollColorizedSource`).
     */
    static carrier = true;

    /** Its paint draws at full strength: the eyebrows have no weight setting (`CjsPaperDollColorizedSource`). */
    static weighted = false;

}
