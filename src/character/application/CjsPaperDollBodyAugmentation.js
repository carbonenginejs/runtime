import { meta, type } from "#schema";
import { CjsPaperDollComponent } from "./CjsPaperDollComponent.js";
import { PaperDollBlend, PaperDollLayer, PaperDollPalettes, PaperDollTarget } from "./paperDollOrder.js";

/**
 * Application-owned body augmentation settings: one authored type (a variation and
 * colour variant), its palette and custom colours. It bakes onto the body like
 * underwear: its diffuse into the body pass, and its normal (replacing the
 * normals under it inside its coverage) and specular into the surface pass.
 *
 * The colour slots are this component's own properties, offered by
 * `GetControls` only as the selected garment's zone map uses them.
 */
@meta.define({
  name: "CjsPaperDollBodyAugmentation",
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
export class CjsPaperDollBodyAugmentation extends CjsPaperDollComponent
{

    @type.boolean
    @meta.ui({
      description: "Body augmentation"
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

    static layer = PaperDollLayer.BODYAUGMENTATION;

    static targets = PaperDollTarget.BODY | PaperDollTarget.SURFACE;

    static blend = PaperDollBlend.MATERIAL;

    /** Where its palette files live: each option's own folder (`PaperDollPalettes`). */
    static palettes = PaperDollPalettes.OWN;

    static optionNamesPalette = true;

}
