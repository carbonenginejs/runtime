import { meta, type } from "#schema";
import { quat } from "#math/quat";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/**
 * A saved name and a quaternion value. One of the CjsData<Type> family: plain named values any layer saves as a list,
 * one class per value type.
 *
 * Ours, after Carbon's shader parameters less their shader binding.
 *
 * Modelled on: Tr2Vector4Parameter (trinity/trinity/Shader/Parameter/Tr2Vector4Parameter.h:13-80)
 */
@meta.define({
  name: "CjsDataQuaternion",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsDataQuaternion extends ICjsGraphRoot
{

    /**
     * The entry's name.
     * @type {string}
     */
    @type.string
    name = "";

    /**
     * Its value, identity by default.
     * @type {quat}
     */
    @type.quat
    value = quat.create();

}
