import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/**
 * A saved name and a `res:` path. One of the CjsData<Type> family: plain named values any layer saves as a list, one
 * class per value type.
 *
 * Ours, after Carbon's shader parameters less their shader binding.
 *
 * Modelled on: TriTextureParameter (trinity/trinity/Shader/Parameter/TriTextureParameter.h:17-115)
 */
@meta.define({
  name: "CjsDataPath",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "resFilePath", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsDataPath extends ICjsGraphRoot
{

    /**
     * The entry's name.
     * @type {string}
     */
    @type.string
    name = "";

    /**
     * Its `res:` path.
     * @type {string}
     */
    @type.path
    resFilePath = "";

}
