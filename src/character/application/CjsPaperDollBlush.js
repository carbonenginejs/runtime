import { meta, type } from "#schema";
import { CjsPaperDollComponent } from "./CjsPaperDollComponent.js";
import { PaperDollBlend, PaperDollLayer, PaperDollPalettes, PaperDollTarget } from "./paperDollOrder.js";

/** Application-owned blush settings; edits invalidate the doll's update pass. */
@meta.define({
    name: "CjsPaperDollBlush",
    members: [
        [ meta.ATTR, "enabled", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "option", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "weight", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "palette", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "customColors", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "color1", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "color2", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "color3", meta.READWRITE | meta.PERSIST | meta.NOTIFY ]
    ],
    chainTo: CjsPaperDollComponent
})
export class CjsPaperDollBlush extends CjsPaperDollComponent
{

    _defaultWeight = 1;

    @type.boolean
    @meta.ui({
      description: "Blush"
    })
    enabled = true;

    @type.string
    @meta.ui({
      description: "Style"
    })
    option = "";

    @type.float32
    @meta.ui({
      description: "Opacity"
    })
    weight = 1;

    @type.string
    @meta.ui({
      description: "Blush palette"
    })
    palette = "";

    @type.boolean
    @meta.ui({
      description: "Blush custom colours"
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

    /** Installs prepared options and the authored reset amount. */
    Configure(options, { option = "", weight = 1, resolve = null } = {})
    {
        super.Configure(options, { option, resolve });
        this._defaultWeight = weight;
        this.weight = weight;
    }

    /** The captured selection plus its amount, zero while no blush is selected. */
    Capture(pass)
    {
        const state = super.Capture(pass);
        state.weight = state.option ? this.weight : 0;
        return state;
    }

    /** Restores the authored option, palette and amount. */
    Reset()
    {
        super.Reset();
        this.weight = this._defaultWeight;
    }

    static layer = PaperDollLayer.BLUSH;

    static targets = PaperDollTarget.HEAD;

    static blend = PaperDollBlend.COLORIZE;

    /** Its paint draws at its weight setting (`CjsPaperDollColorizedSource`). */
    static weighted = true;

    /** Where its palette files live: the category's catalog (`PaperDollPalettes`). */
    static palettes = PaperDollPalettes.CATALOG;

}
