import { meta, type } from "#schema";
import { CjsPaperDollComponent } from "./CjsPaperDollComponent.js";
import { PaperDollBlend, PaperDollLayer, PaperDollPalettes, PaperDollTarget } from "./paperDollOrder.js";

/**
 * Application-owned bottom (`bottomouter`: trousers and skirts) settings: the
 * garment, its palette and custom colours. The garment's maps are body-atlas
 * maps: its colourised diffuse bakes into the body pass, and its normal
 * (replacing the normals under it inside its coverage) and specular into the
 * surface pass. It also has its own mesh, which the host draws with the
 * composed body maps.
 *
 * The colour slots are this component's own properties, offered by
 * `GetControls` only as the selected garment's zone map uses them.
 */
@meta.define({
  name: "CjsPaperDollBottomOuter",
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
export class CjsPaperDollBottomOuter extends CjsPaperDollComponent
{

    @type.boolean
    @meta.ui({
      description: "Bottom"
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

    static layer = PaperDollLayer.BOTTOMOUTER;

    static targets = PaperDollTarget.BODY | PaperDollTarget.SURFACE;

    static blend = PaperDollBlend.MATERIAL;

    /** Where its palette files live: each option's own folder (`PaperDollPalettes`). */
    static palettes = PaperDollPalettes.OWN;

    static optionNamesPalette = true;

}
