import { meta, type } from "#schema";
import { IRoot, BlueList } from "#blue";
import { CjsDataVector4 } from "../../../global/data/CjsDataVector4.js";

/**
 * One colour set a part may take: the colours of the colour areas it sets and their specular colours, each a row named
 * by its area (`"1"` to `"3"`). An area with no row is unset: the part type's default colour stands for it. The
 * library holds these at the root, shared by both sexes, keyed by `name` (`CjsAvatarLibData.colorSets`); the library
 * builder merges near-identical sets.
 *
 * Modelled on: EveSOFDataFactionColorSet (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:229-242)
 * Colours by slot; here a named row per area, the SOF data's own shape for named values (its parameter lists), so an
 * unset area is absent.
 */
@meta.define({
  name: "CjsAvatarLibDataColorSet",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "colors", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "specularColors", meta.READ | meta.PERSIST ]
  ]
})
export class CjsAvatarLibDataColorSet extends IRoot
{

    /** The colour set's name. */
    @type.string
    name = "";

    /** The colour of each area it sets, linear, named by the area (`"1"` to `"3"`). */
    @type.list("CjsDataVector4")
    colors = new BlueList();

    /** The specular colour of each area it sets, linear, named by the area (`"1"` to `"3"`). */
    @type.list("CjsDataVector4")
    specularColors = new BlueList();

}
