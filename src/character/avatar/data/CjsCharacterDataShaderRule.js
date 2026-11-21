import { meta, type } from "#schema";
import "./CjsCharacterDataString.js";
import "./CjsCharacterDataParameter.js";

/**
 * Parameters a generic area shader sets on the areas a condition picks (`CjsCharacterDataShader.rules`). An area is
 * picked when each list is empty or holds its value: the category of the part the area belongs to, its batch and the
 * atlas region its `TransformUV0` lies in. A rule tests nothing else.
 *
 * Ours (no Carbon counterpart): Carbon's generic shader data applies the same defaults to every area of the shader
 * (EveSOF.cpp:875-883); the paper doll's areas need some set only for some parts (non-carbon-extensions.md
 * § *Character area shader rules*).
 */
@meta.define({
  name: "CjsCharacterDataShaderRule",
  members: [
    [ meta.ATTR, "categories", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "batches", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "regions", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "parameters", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterDataShaderRule
{

    /** The part categories it applies to (`hair`, `topinner`); empty for any. */
    @type.list("CjsCharacterDataString")
    categories = [];

    /** The batches it applies to, by `TriBatchType` name (`TRIBATCHTYPE_DECAL`); empty for any. */
    @type.list("CjsCharacterDataString")
    batches = [];

    /** The atlas regions it applies to (the texture atlas, `CjsCharacterLibraryManager.GetTextureRoles`: `body`, `head`, `hair`, `acc`); empty for any. */
    @type.list("CjsCharacterDataString")
    regions = [];

    /** The parameters it sets. */
    @type.list("CjsCharacterDataParameter")
    parameters = [];

}
