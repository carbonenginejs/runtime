import { meta, type } from "#schema";

/** One component of a bake effect's Vector4 parameter, taken from a projection's field. */
@meta.define({
    name: "CjsAvatarNextDataBakeValue",
    members: [
        [ meta.ATTR, "parameter", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "component", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "field", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "weight", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextDataBakeValue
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
