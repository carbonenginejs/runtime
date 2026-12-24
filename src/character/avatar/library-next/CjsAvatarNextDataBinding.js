import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/** One row of the consumer binding table: the composed output a group of built areas samples through one texture parameter. */
@meta.define({
    name: "CjsAvatarNextDataBinding",
    members: [
        [ meta.ATTR, "consumer", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "parameter", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "output", meta.READWRITE | meta.PERSIST ]
    ],
    chainTo: ICjsGraphRoot
})
export class CjsAvatarNextDataBinding extends ICjsGraphRoot
{
    /** The group of built areas that samples the output (`bodyCarriers`, `headSkinMeshes`, `garment`, ...). */
    @type.string
    consumer = "";

    /** The texture parameter of each area effect the output binds to (`DiffuseMap`). */
    @type.string
    parameter = "";

    /** The composed output's name. */
    @type.string
    output = "";
}
