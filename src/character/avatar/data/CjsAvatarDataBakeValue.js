import { meta, type } from "#schema";

/**
 * One row of a projected part type's bake packing, as data: a projection field (`CjsProjectedDecal`) that adds, times
 * its weight, to one component of a Vector4 parameter of the bake effect. A parameter's components no row reaches are
 * 0; a flag field adds 1 or 0.
 *
 * Ours (extensions register): the packing today's Graphene `tattoos.js:62-68` and `CjsPaperDollProjectionSource`
 * write in code, derived from the shipped bake shader (`character-graphene-demo.md:2830-2832`). Carbon ships no paper
 * doll; the client's is Python.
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
export class CjsAvatarDataBakeValue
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
