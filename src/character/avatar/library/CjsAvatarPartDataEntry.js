import { meta, type } from "#schema";
import { IRoot } from "#blue";

/**
 * One worn part in an avatar's part list: its part type, the library part it wears, and its own values. A part list
 * holds these in `CjsAvatarPartData.parts`, one per part type, keyed by `category`.
 *
 * Modelled on: EveChildPartData::PartData (trinity/trinity/Eve/SpaceObject/Children/EveChildPartData.h:26-33)
 * One record per part, persisted with the object it describes.
 */
@meta.define({
  name: "CjsAvatarPartDataEntry",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "category", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "colorSet", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "pattern", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "colors", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsAvatarPartDataEntry extends IRoot
{

    /** The part type it is worn as (`CjsAvatarLibDataPartType.name`). */
    @type.string
    category = "";

    /** The library part it wears (`CjsAvatarLibDataPart.name`). */
    @type.string
    name = "";

    /** The colour set it takes, by name; empty for the part's first. */
    @type.string
    colorSet = "";

    /** The pattern it takes, by name; empty for none. */
    @type.string
    pattern = "";

    /** Its own colours of areas 1 to 3, linear, over the colour set's; empty to take the colour set's. */
    @type.array("vec4")
    colors = [];

}
