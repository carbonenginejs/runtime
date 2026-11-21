import { meta, type } from "#schema";
import { CjsPaperDollComponent } from "./CjsPaperDollComponent.js";
import { PaperDollBlend, PaperDollLayer, PaperDollPalettes, PaperDollTarget } from "./paperDollOrder.js";

/**
 * Application-owned top (`topmiddle`: shirts, tank tops, t-shirts) settings: the garment, its palette, custom
 * colours and tucking. The garment has no geometry; it bakes onto the body as underwear
 * does: its colourised diffuse into the body pass, and its normal (replacing
 * the normals under it inside its coverage) and specular into the surface pass.
 *
 * The colour slots are this component's own properties, offered by
 * `GetControls` only as the selected garment's zone map uses them.
 *
 * Tucking is the creator's per-item stepper: an index into the garment's
 * tuck states (for a top, the versions of the drape dependant it lists), 0
 * being the dependant as authored. The host knows each garment's states.
 */
@meta.define({
  name: "CjsPaperDollTopMiddle",
  members: [
    [ meta.ATTR, "enabled", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
    [ meta.ATTR, "option", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
    [ meta.ATTR, "palette", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
    [ meta.ATTR, "customColors", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
    [ meta.ATTR, "color1", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
    [ meta.ATTR, "color2", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
    [ meta.ATTR, "color3", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
    [ meta.ATTR, "tuck", meta.READWRITE | meta.PERSIST | meta.NOTIFY ]
  ],
  chainTo: CjsPaperDollComponent
})
export class CjsPaperDollTopMiddle extends CjsPaperDollComponent
{

    @type.boolean
    @meta.ui({
      description: "Top"
    })
    enabled = true;

    @type.string
    @meta.ui({
      description: "Style"
    })
    option = "";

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

    @type.int32
    @meta.ui({
      description: "Tucking"
    })
    tuck = 0;

    /**
     * The selected garment and its colours, plus its tuck state (0 while nothing is selected).
     * @param {PaperDollTarget} pass The pass being captured.
     * @returns {{option: string, colorAreas: number[], colors: Float32Array[], tuck: number}}
     */
    Capture(pass)
    {
        const state = super.Capture(pass);
        state.tuck = state.option ? this.tuck : 0;
        return state;
    }

    /** Restores the authored garment, palette and the untucked state. */
    Reset()
    {
        super.Reset();
        this.tuck = 0;
    }

    static layer = PaperDollLayer.TOPMIDDLE;

    static targets = PaperDollTarget.BODY | PaperDollTarget.SURFACE;

    static blend = PaperDollBlend.MATERIAL;

    /** Where its palette files live: each option's own folder (`PaperDollPalettes`). */
    static palettes = PaperDollPalettes.OWN;

    static optionNamesPalette = true;

}
