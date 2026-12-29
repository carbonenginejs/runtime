import { meta, type } from "#schema";
import { IRoot } from "#blue";

/**
 * One colour set a part may take: the colours of its three colour areas and their specular colours. The library
 * holds these at the root, shared by both sexes, keyed by `name` (`CjsAvatarLibData.colorSets`); the library builder
 * merges near-identical sets.
 *
 * Modelled on: EveSOFDataFactionColorSet (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:229-242)
 * Colours by slot.
 */
@meta.define({
  name: "CjsAvatarLibDataColorSet",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "colors", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "specularColors", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsAvatarLibDataColorSet extends IRoot
{

    /** The colour set's name. */
    @type.string
    name = "";

    /** The colours of areas 1 to 3, linear. */
    @type.array("vec4")
    colors = [];

    /** The specular colours of areas 1 to 3, linear. */
    @type.array("vec4")
    specularColors = [];

}
