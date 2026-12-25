import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/**
 * One row of a projected part type's bake packing, as data: a projection field (`CjsProjectedDecal`) that adds, times
 * its weight, to one component of a Vector4 parameter of the bake effect. A parameter's components no row reaches are
 * 0; a flag field adds 1 or 0.
 *
 * Ours: the packing is derived from the shipped bake shader's DXBC
 * (`res:/graphics/effect/managed/interior/avatar/skinnedavatartattoobaking.fx`). Carbon ships no paper doll; the
 * client's is Python.
 */
@meta.define({
    name: "CjsAvatarDataBakeValue",
    members: [
        [ meta.ATTR, "parameter", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "component", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "field", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "weight", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataBakeValue extends ICjsGraphRoot
{

    /** The bake effect's Vector4 parameter (`TattooOptions`). */
    @type.string
    parameter = "";

    /** The component, 0 to 3, the field adds to. */
    @type.uint32
    component = 0;

    /** The projection's field (`flipy`). */
    @type.string
    field = "";

    /** What the field is multiplied by. */
    @type.float32
    weight = 1;

}
