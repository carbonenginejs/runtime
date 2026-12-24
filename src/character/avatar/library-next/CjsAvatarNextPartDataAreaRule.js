import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import { CjsAvatarNextDataString } from "./CjsAvatarNextDataString.js";
import { CjsDataVector4 } from "../../../global/data/CjsDataVector4.js";

/** Parameters set on a type's model areas a rule picks by shader, batch and atlas region (generic.js `areaShaders`, one shader's rule naming the type's category). The runtime's CjsCharacterDataShaderRule, its shader named and its categories dropped. */
@meta.define({
    name: "CjsAvatarNextPartDataAreaRule",
    members: [
        [ meta.ATTR, "shader", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "batches", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "regions", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "parameters", meta.READWRITE | meta.PERSIST ]
    ],
    chainTo: ICjsGraphRoot
})
export class CjsAvatarNextPartDataAreaRule extends ICjsGraphRoot
{
    /** The shader file name, lowercase (`skinnedavatarbrdf.fx`; a name, not a path). */
    @type.string
    shader = "";

    /** The batches it applies to, by `TriBatchType` name; empty for any. */
    @type.list("CjsAvatarNextDataString")
    batches = new BlueList();

    /** The atlas regions it applies to; empty for any. */
    @type.list("CjsAvatarNextDataString")
    regions = new BlueList();

    /** The parameters it sets. */
    @type.list("CjsDataVector4")
    parameters = new BlueList();
}
