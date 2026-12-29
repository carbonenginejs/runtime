import { meta, type } from "#schema";
import { IRoot, BlueList } from "#blue";
import { CjsDataVector4 } from "../../../global/data/CjsDataVector4.js";

/**
 * Parameters an area shader sets on the areas a condition picks (`CjsAvatarLibDataAreaShader.rules`). An area is
 * picked when each list is empty or holds its value: the category of the part the area belongs to, its batch, and the
 * atlas region its texture placement lies in (`CjsAvatarLibDataGeneric.textureAtlas`). A rule tests nothing else.
 *
 * Ours: Carbon has no rule.
 * Its shape is Carbon's SOF data row: an `IRoot` class per row type, held in a list of the data and copied by the
 * manager into a plain record (`EveSOFDataGenericString`, trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:63-74).
 * Carbon's generic shader applies the same defaults to every area of the shader (EveSOF.cpp:875-883); a rule overrides
 * parameters for the areas it picks.
 */
@meta.define({
  name: "CjsAvatarLibDataAreaShaderRule",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "categories", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "batches", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "regions", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "parameters", meta.READ | meta.PERSIST ]
  ]
})
export class CjsAvatarLibDataAreaShaderRule extends IRoot
{

    /** The part categories it applies to (`hair`, `topinner`); empty for any. */
    @type.string.array()
    categories = [];

    /** The batches it applies to, by `TriBatchType` name (`TRIBATCHTYPE_DECAL`); empty for any. */
    @type.string.array()
    batches = [];

    /** The atlas regions it applies to (`body`, `head`, `hair`, `acc`, or `identity`); empty for any. */
    @type.string.array()
    regions = [];

    /** The parameters it sets, each a Vector4. */
    @type.list("CjsDataVector4")
    parameters = new BlueList();

}
