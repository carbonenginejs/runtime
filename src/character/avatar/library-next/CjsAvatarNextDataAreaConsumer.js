import { meta, type } from "#schema";

/** One row of a type's area routing: the consumer group an area of one atlas region (and batch type) joins. */
@meta.define({
    name: "CjsAvatarNextDataAreaConsumer",
    members: [
        [ meta.ATTR, "region", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "batchType", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "consumer", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextDataAreaConsumer
{
    /** The atlas region of the area (`hair`, `head`, `acc`). */
    @type.string
    region = "";

    /** The area's batch type, a `TriBatchType` name; "" for any. */
    @type.string
    batchType = "";

    /** The consumer group the area's effect joins. */
    @type.string
    consumer = "";
}
