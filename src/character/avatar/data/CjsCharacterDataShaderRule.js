import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import { CjsCharacterDataString } from "./CjsCharacterDataString.js";
import { CjsDataVector4 } from "../../../global/data/CjsDataVector4.js";

/**
 * Parameters a generic area shader sets on the areas a condition picks (`CjsCharacterDataShader.rules`). An area is
 * picked when each list is empty or holds its value: the category of the part the area belongs to, its batch and the
 * atlas region its `TransformUV0` lies in. A rule tests nothing else.
 *
 * Ours (no Carbon counterpart): Carbon's generic shader data applies the same defaults to every area of the shader
 * (EveSOF.cpp:875-883). A paper doll rule lets a generic shader override parameters only for matching areas.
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
export class CjsCharacterDataShaderRule extends ICjsGraphRoot
{

    /** The part categories it applies to (`hair`, `topinner`); empty for any. */
    @type.list("CjsCharacterDataString")
    categories = new BlueList();

    /** The batches it applies to, by `TriBatchType` name (`TRIBATCHTYPE_DECAL`); empty for any. */
    @type.list("CjsCharacterDataString")
    batches = new BlueList();

    /** The atlas regions it applies to (the generic's `textureAtlas`: `body`, `head`, `hair`, `acc`); empty for any. */
    @type.list("CjsCharacterDataString")
    regions = new BlueList();

    /** The parameters it sets. */
    @type.list("CjsDataVector4")
    parameters = new BlueList();

}
