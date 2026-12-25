import { meta, type } from "#schema";
import { vec3 } from "#math/vec3";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/**
 * A saved name and a Vector3 value. One of the CjsData<Type> family: plain named values any layer saves as a list, one
 * class per value type.
 *
 * Ours, after Carbon's shader parameters less their shader binding.
 *
 * Modelled on: Tr2Vector3Parameter (trinity/trinity/Shader/Parameter/Tr2Vector3Parameter.h:15-78)
 */
@meta.define({
  name: "CjsDataVector3",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsDataVector3 extends ICjsGraphRoot
{

    /**
     * The entry's name.
     * @type {string}
     */
    @type.string
    name = "";

    /**
     * Its value.
     * @type {vec3}
     */
    @type.vec3
    value = vec3.create();

}
