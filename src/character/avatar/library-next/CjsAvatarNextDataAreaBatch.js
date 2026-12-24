import { meta, type } from "#schema";

/** The batch type an area of a matching effect draws in. */
@meta.define({
    name: "CjsAvatarNextDataAreaBatch",
    members: [
        [ meta.ATTR, "effect", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "batchType", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "drawBatchType", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextDataAreaBatch
{
    /** A regular expression the area effect's name must match (`^hairshader_`); "" for any. */
    @type.string
    effect = "";

    /** The area's authored batch type; "" for any. */
    @type.string
    batchType = "";

    /** The batch type the area is drawn in. */
    @type.string
    drawBatchType = "";
}
