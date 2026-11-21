import { meta, type } from "#schema";
import { CjsPaperDollComponent } from "./CjsPaperDollComponent.js";
import { PaperDollBlend, PaperDollLayer, PaperDollPalettes, PaperDollTarget } from "./paperDollOrder.js";

/**
 * Application-owned eyeliner settings: the style, its palette, custom
 * colours and opacity. A colourised head layer; edits invalidate the doll's
 * head pass.
 *
 * The colour slots are this component's own properties, offered by
 * `GetControls` only as the selected style's zone map uses them.
 */
@meta.define({
  name: "CjsPaperDollEyeliner",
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
export class CjsPaperDollEyeliner extends CjsPaperDollComponent
{

    _defaultWeight = 1;

    @type.boolean
    @meta.ui({
      description: "Eyeliner"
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
      description: "Palette"
    })
    palette = "";

    @type.boolean
    @meta.ui({
      description: "Custom colours"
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

    /** Installs prepared options and the reset opacity. */
    Configure(options, { option = "", weight = 1, resolve = null } = {})
    {
        super.Configure(options, { option, resolve });
        this._defaultWeight = weight;
        this.weight = weight;
    }

    /** The captured selection plus its opacity, zero while no style is selected. */
    Capture(pass)
    {
        const state = super.Capture(pass);
        state.weight = state.option ? this.weight : 0;
        return state;
    }

    /** Restores the default style, palette and opacity. */
    Reset()
    {
        super.Reset();
        this.weight = this._defaultWeight;
    }

    static layer = PaperDollLayer.EYELINER;

    static targets = PaperDollTarget.HEAD;

    static blend = PaperDollBlend.COLORIZE;

    /** Its paint draws at its weight setting (`CjsPaperDollColorizedSource`). */
    static weighted = true;

    /** Where its palette files live: each option's own folder (`PaperDollPalettes`). */
    static palettes = PaperDollPalettes.OWN;

}
