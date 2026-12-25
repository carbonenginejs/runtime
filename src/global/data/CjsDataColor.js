import { meta, type } from "#schema";
import { vec4 } from "#math/vec4";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/**
 * A saved name and a colour value. One of the CjsData<Type> family: plain named values any layer saves as a list, one
 * class per value type.
 *
 * Ours, after Carbon's shader parameters less their shader binding.
 *
 * Modelled on: Tr2Vector4Parameter (trinity/trinity/Shader/Parameter/Tr2Vector4Parameter.h:13-80)
 */
@meta.define({
  name: "CjsDataColor",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsDataColor extends ICjsGraphRoot
{

    /**
     * The entry's name.
     * @type {string}
     */
    @type.string
    name = "";

    /**
     * Its value, RGBA.
     * @type {vec4}
     */
    @type.color
    value = vec4.create();

}
