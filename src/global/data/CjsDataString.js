import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/**
 * A saved name and a string value. One of the CjsData<Type> family: plain named values any layer saves as a list, one
 * class per value type.
 *
 * Ours, after Carbon's shader parameters less their shader binding.
 *
 * Modelled on: TriTextureParameter (trinity/trinity/Shader/Parameter/TriTextureParameter.h:17-115)
 */
@meta.define({
  name: "CjsDataString",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsDataString extends ICjsGraphRoot
{

    /**
     * The entry's name.
     * @type {string}
     */
    @type.string
    name = "";

    /**
     * Its value.
     * @type {string}
     */
    @type.string
    value = "";

}
