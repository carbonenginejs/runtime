import { meta, type } from "#schema";
import { mat4 } from "#math/mat4";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/**
 * A saved name and a Matrix4 value. One of the CjsData<Type> family: plain named values any layer saves as a list, one
 * class per value type.
 *
 * Ours, after Carbon's shader parameters less their shader binding.
 *
 * Modelled on: Tr2Matrix4Parameter (trinity/trinity/Shader/Parameter/Tr2Matrix4Parameter.h:20-71)
 */
@meta.define({
  name: "CjsDataMatrix4",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsDataMatrix4 extends ICjsGraphRoot
{

    /**
     * The entry's name.
     * @type {string}
     */
    @type.string
    name = "";

    /**
     * Its value, identity by default.
     * @type {mat4}
     */
    @type.mat4
    value = mat4.create();

}
