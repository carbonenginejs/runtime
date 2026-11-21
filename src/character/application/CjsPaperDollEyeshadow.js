import { meta, type } from "#schema";
import { CjsPaperDollComponent } from "./CjsPaperDollComponent.js";
import { PaperDollBlend, PaperDollLayer, PaperDollPalettes, PaperDollTarget } from "./paperDollOrder.js";

/**
 * Application-owned eye shadow settings: the style, two independent swatch
 * picks, custom colours and opacity. A colourised head layer; edits invalidate
 * the doll's head pass.
 *
 * As in the game's creator, Colour and Secondary colour are separate picks:
 * `palette` is an A swatch (`<name>_a.color`), which supplies colour area 1,
 * and `secondaryPalette` a BC swatch (`<name>_bc.color`), which supplies areas
 * 2 and 3. The colour slots are this component's own properties, offered by
 * `GetControls` only as the selected style's zone map uses them.
 */
@meta.define({
  name: "CjsPaperDollEyeshadow",
  members: [
    [ meta.ATTR, "enabled", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
    [ meta.ATTR, "option", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
    [ meta.ATTR, "weight", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
    [ meta.ATTR, "palette", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
    [ meta.ATTR, "secondaryPalette", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
    [ meta.ATTR, "customColors", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
    [ meta.ATTR, "color1", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
    [ meta.ATTR, "color2", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
    [ meta.ATTR, "color3", meta.READWRITE | meta.PERSIST | meta.NOTIFY ]
  ],
  chainTo: CjsPaperDollComponent
})
export class CjsPaperDollEyeshadow extends CjsPaperDollComponent
{

    _defaultWeight = 1;

    @type.boolean
    @meta.ui({
      description: "Eye shadow"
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

    /** Restores the default style, swatches and opacity. */
    Reset()
    {
        this.secondaryPalette = "";
        super.Reset();
        this.weight = this._defaultWeight;
    }

    static layer = PaperDollLayer.EYESHADOW;

    static targets = PaperDollTarget.HEAD;

    static blend = PaperDollBlend.COLORIZE;

    /** Its paint draws at its weight setting (`CjsPaperDollColorizedSource`). */
    static weighted = true;

    /** Where its palette files live: each option's own folder (`PaperDollPalettes`). */
    static palettes = PaperDollPalettes.OWN;

    /** It has a secondary palette (`secondaryPalette`). */
    static secondaryPalettes = true;

}
