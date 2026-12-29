import { meta, type } from "#schema";
import { IRoot, BlueList } from "#blue";
import { CjsDataFloat } from "../../../global/data/CjsDataFloat.js";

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
    [ meta.ATTR, "colors", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "weight", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "strength", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "sculpt", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "tuck", meta.READWRITE | meta.PERSIST ]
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

    /** The strength a weighted part type's layers draw at (blush, eye shadow, eyeliner); 1 for any other. */
    @type.float32
    weight = 1;

    /** The archetype's strength on its morph target. */
    @type.float32
    strength = 1;

    /**
     * The archetype's sculpt: a weight per morph, by its lower-case name (`name`, `cheeksupper_rightshape`) and weight
     * (`value`), laid over the sex's default morphs and the fitting. Only the weights set on this character.
     */
    @type.list("CjsDataFloat")
    sculpt = new BlueList();

    /** Its tuck state: the version of a mesh dependant it owns that is drawn (the generic's `meshDependants` `state`). */
    @type.uint32
    tuck = 0;

}
