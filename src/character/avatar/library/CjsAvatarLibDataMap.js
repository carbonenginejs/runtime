import { meta, type } from "#schema";
import { IRoot } from "#blue";

/**
 * One map a part offers: its role (`head_d`, `body_n`, a garment's `_d`), the res path of the file that fills it and
 * the other sizes the file ships at. A part holds these in a list keyed by `name` (`CjsAvatarLibDataPart.maps`).
 *
 * Modelled on: EveSOFDataTexture (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:94-107)
 * A named res path; the sizes are ours (non-carbon-extensions, Character texture quality).
 */
@meta.define({
  name: "CjsAvatarLibDataMap",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "resFilePath", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "tiers", meta.READWRITE | meta.PERSIST ]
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

    /**
     * The size suffixes the file also ships at beside `resFilePath`, the unsuffixed 2k file (`_4k`, `_512`, `_256`):
     * each is the file's name with the suffix before its extension. Empty: the base file only.
     */
    @type.string.array()
    tiers = [];

}
