import { meta, type } from "#schema";
import { CjsPaperDollComponent } from "./CjsPaperDollComponent.js";
import { PaperDollBlend, PaperDollLayer, PaperDollTarget } from "./paperDollOrder.js";

/**
 * Application-owned hair settings: the style, two independent swatch picks and
 * custom colours. A style has a colourised layer baked into the head (the hair
 * painted on the scalp) with its normal and specular in the surface pass, and
 * its own mesh, which the host draws with the hair's composed maps.
 *
 * As for eye shadow, `palette` is an A swatch (`hair/colors/<name>_a.color`),
 * which supplies colour area 1, and `secondaryPalette` a BC swatch
 * (`<name>_bc.color`), which supplies areas 2 and 3. The colour slots are this
 * component's own properties, offered by `GetControls` only as the selected
 * style's zone map uses them.
 */
@meta.define({
  name: "CjsPaperDollHair",
  members: [
    [ meta.ATTR, "enabled", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
    [ meta.ATTR, "option", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
    [ meta.ATTR, "palette", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
    [ meta.ATTR, "secondaryPalette", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
    [ meta.ATTR, "customColors", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
    [ meta.ATTR, "color1", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
    [ meta.ATTR, "color2", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
    [ meta.ATTR, "color3", meta.READWRITE | meta.PERSIST | meta.NOTIFY ]
  ],
  chainTo: CjsPaperDollComponent
})
export class CjsPaperDollHair extends CjsPaperDollComponent
{

    @type.boolean
    @meta.ui({
      description: "Hair"
    })
    enabled = true;

    @type.string
    @meta.ui({
      description: "Style"
    })
    option = "";

    @type.string
    @meta.ui({
      description: "Colour"
    })
    palette = "";

    @type.string
    @meta.ui({
      description: "Secondary colour"
    })
    secondaryPalette = "";

    @type.boolean
    @meta.ui({
      description: "Custom colours"
    })
    customColors = false;

    @type.color
    @meta.ui({
      description: "Custom colour"
    })
    color1 = Float32Array.of(.5, .5, .5, 1);

    @type.color
    @meta.ui({
      description: "Custom secondary colour"
    })
    color2 = Float32Array.of(.5, .5, .5, 1);

    @type.color
    @meta.ui({
      description: "Custom third colour"
    })
    color3 = Float32Array.of(.5, .5, .5, 1);

    /** The selected style's secondary swatches. */
    GetSecondaryPalettes()
    {
        return [...(this._options.get(this.option)?.secondaryPalettes ?? [])];
    }

    /** Restores the default style and swatches. */
    Reset()
    {
        this.secondaryPalette = "";
        super.Reset();
    }

    static layer = PaperDollLayer.HAIR;

    static targets = PaperDollTarget.HEAD | PaperDollTarget.SURFACE;

    static blend = PaperDollBlend.MATERIAL;

    /** It has a secondary palette (`secondaryPalette`). */
    static secondaryPalettes = true;

}
