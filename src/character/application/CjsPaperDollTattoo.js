import { meta, type } from "#schema";
import { CjsPaperDollComponent } from "./CjsPaperDollComponent.js";
import { PaperDollBlend, PaperDollLayer, PaperDollPalettes, PaperDollTarget } from "./paperDollOrder.js";

/**
 * Application-owned head tattoo settings: the projected profile, its ink
 * palette and custom ink colours. Edits invalidate the doll's head pass.
 *
 * The colour slots are this component's own properties; there are no
 * per-shape item classes. `GetControls` offers the palette and only the
 * slots the selected profile's zone map uses. Every head tattoo in build
 * 3646012 is zoned to colour area 1, the one qualified shape; other shapes
 * are refused until their zones are qualified.
 */
@meta.define({
  name: "CjsPaperDollTattoo",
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
export class CjsPaperDollTattoo extends CjsPaperDollComponent
{

    @type.boolean
    @meta.ui({
      description: "Tattoos"
    })
    enabled = true;

    @type.string
    @meta.ui({
      description: "Tattoo"
    })
    option = "";

    @type.string
    @meta.ui({
      description: "Tattoo ink"
    })
    palette = "";

    @type.boolean
    @meta.ui({
      description: "Tattoo custom ink"
    })
    customColors = false;

    @type.color
    @meta.ui({
      description: "Ink colour"
    })
    color1 = Float32Array.of(.5, .5, .5, 1);

    @type.color
    @meta.ui({
      description: "Ink colour"
    })
    color2 = Float32Array.of(.5, .5, .5, 1);

    @type.color
    @meta.ui({
      description: "Ink colour"
    })
    color3 = Float32Array.of(.5, .5, .5, 1);

    static layer = PaperDollLayer.TATTOO;

    static targets = PaperDollTarget.HEAD;

    static blend = PaperDollBlend.PROJECTION;

    /** Where its palette files live: the category's `colors/` (`PaperDollPalettes`; `tattoo/head/colors/`). */
    static palettes = PaperDollPalettes.CATALOG;

    static shapeDependent = true;

}
