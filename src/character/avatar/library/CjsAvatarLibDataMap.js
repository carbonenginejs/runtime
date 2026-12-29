import { meta, type } from "#schema";
import { IRoot } from "#blue";

/**
 * One map a part offers: its role (`head_d`, `body_n`, a garment's `_d`) and the res path of the file that fills it.
 * A part holds these in a list keyed by `name` (`CjsAvatarLibDataPart.maps`).
 *
 * Modelled on: EveSOFDataTexture (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:94-107)
 * A named res path.
 */
@meta.define({
  name: "CjsAvatarLibDataMap",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "resFilePath", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsAvatarLibDataMap extends IRoot
{

    /** The map's role. */
    @type.string
    name = "";

    /** The res path of the file that fills it. */
    @type.string
    resFilePath = "";

}
