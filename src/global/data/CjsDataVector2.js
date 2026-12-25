import { meta, type } from "#schema";
import { vec2 } from "#math/vec2";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/**
 * A saved name and a Vector2 value. One of the CjsData<Type> family: plain named values any layer saves as a list, one
 * class per value type.
 *
 * Ours, after Carbon's shader parameters less their shader binding.
 *
 * Modelled on: Tr2Vector2Parameter (trinity/trinity/Shader/Parameter/Tr2Vector2Parameter.h:15-76)
 */
@meta.define({
  name: "CjsDataVector2",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsDataVector2 extends ICjsGraphRoot
{

    /**
     * The entry's name.
     * @type {string}
     */
    @type.string
    name = "";

    /**
     * Its value.
     * @type {vec2}
     */
    @type.vec2
    value = vec2.create();

}
