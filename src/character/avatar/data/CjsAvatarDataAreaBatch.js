import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/**
 * One row of a part type's batch rules, as data: the batch type (`TriBatchType`) a built area is drawn in instead of the
 * one its `.black` authors, picked by the area's effect name and, where the row names one, its authored batch type. A
 * part type lists its rows in order (`CjsAvatarDataPartType.areaBatches`); an area takes the first row it matches, and
 * an area no row matches stays in its authored batch. The part type's `areaConsumers` then route the area by the batch
 * type it is drawn in. The `characterAreaBatches` setting turns the rows on and off for the parts built after it
 * changes (`CjsAvatarFactory.characterAreaBatches`).
 *
 * Ours: Carbon ships no paper doll, and the client's is Python. The client's baked characters
 * (`res:/graphics/character/unique/characterselect/<name>/unique.black`) draw a hair style's areas in batches other
 * than its own `.black` authors; the hair's rows give those batches as data.
 */
@meta.define({
    name: "CjsAvatarDataAreaBatch",
    members: [
        [ meta.ATTR, "effect", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "batchType", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "drawBatchType", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataAreaBatch extends ICjsGraphRoot
{

    /** A regular expression (`u` flag) the area effect's name must match (`^hairshader_`); "" for any. */
    @type.string
    effect = "";

    /** The area's authored batch type, a `TriBatchType` name (`TRIBATCHTYPE_OPAQUE`); "" for any. */
    @type.string
    batchType = "";

    /** The batch type the area is drawn in, a `TriBatchType` name (`TRIBATCHTYPE_TRANSPARENT`). */
    @type.string
    drawBatchType = "";

}
