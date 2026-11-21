import { meta, type } from "#schema";
import { CjsPaperDollComponent } from "./CjsPaperDollComponent.js";
import { PaperDollBlend, PaperDollLayer, PaperDollTarget } from "./paperDollOrder.js";

/**
 * Application-owned face augmentation settings: one authored type, which
 * selects an augmentation and its variation. Augmentations paint onto the
 * skin (head, and a body patch for some) and replace or add normals and
 * specular, so they feed the head, body and surface passes.
 */
@meta.define({
  name: "CjsPaperDollAugmentations",
  members: [
    [ meta.ATTR, "enabled", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
    [ meta.ATTR, "option", meta.READWRITE | meta.PERSIST | meta.NOTIFY ]
  ],
  chainTo: CjsPaperDollComponent
})
export class CjsPaperDollAugmentations extends CjsPaperDollComponent
{

    @type.boolean
    @meta.ui({
      description: "Augmentations"
    })
    enabled = true;

    @type.string
    @meta.ui({
      description: "Style"
    })
    option = "";

    static layer = PaperDollLayer.AUGMENTATIONS;

    static targets = PaperDollTarget.HEAD | PaperDollTarget.BODY | PaperDollTarget.SURFACE;

    static blend = PaperDollBlend.DECAL;

}
