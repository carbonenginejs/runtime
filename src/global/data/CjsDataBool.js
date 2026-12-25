import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/**
 * A saved name and a boolean value. One of the CjsData<Type> family: plain named values any layer saves as a list, one
 * class per value type.
 *
 * Ours, after Carbon's shader parameters less their shader binding.
 *
 * Modelled on: Tr2FloatParameter (trinity/trinity/Shader/Parameter/Tr2FloatParameter.h:12-67)
 */
@meta.define({
  name: "CjsDataBool",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsDataBool extends ICjsGraphRoot
{

    /**
     * The entry's name.
     * @type {string}
     */
    @type.string
    name = "";

    /**
     * Its value.
     * @type {boolean}
     */
    @type.boolean
    value = false;

}
