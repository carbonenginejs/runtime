import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/**
 * A saved name and a signed 64-bit integer value. One of the CjsData<Type> family: plain named values any layer saves
 * as a list, one class per value type.
 *
 * Ours, after Carbon's shader parameters less their shader binding.
 *
 * Modelled on: Tr2FloatParameter (trinity/trinity/Shader/Parameter/Tr2FloatParameter.h:12-67)
 */
@meta.define({
  name: "CjsDataInt64",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsDataInt64 extends ICjsGraphRoot
{

    /**
     * The entry's name.
     * @type {string}
     */
    @type.string
    name = "";

    /**
     * Its value, a signed 64-bit integer: a number while it is a safe integer, a bigint beyond.
     * @type {number|bigint}
     */
    @type.int64
    value = 0;

}
