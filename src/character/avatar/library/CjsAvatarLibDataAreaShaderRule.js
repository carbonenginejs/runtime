import { meta, type } from "#schema";
import { IRoot, BlueList } from "#blue";
import { CjsDataVector4 } from "../../../global/data/CjsDataVector4.js";

/**
 * Parameters an area shader sets on the areas a condition picks (`CjsAvatarLibDataAreaShader.rules`). An area is
 * picked when each list is empty or holds its value: the category of the part the area belongs to, its batch, and the
 * atlas region its texture placement lies in (`CjsAvatarLibDataGeneric.textureAtlas`). A rule tests nothing else.
 *
 * Modelled on: EveSOFDataGenericHullCategory (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:2317-2332)
 * A generic row keyed by category. Carbon's generic shader applies the same defaults to every area of the shader
 * (EveSOF.cpp:875-883); a rule overrides parameters for the areas it picks.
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
