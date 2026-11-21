import { meta, type } from "#schema";

/**
 * One row of a part type's area routing, as data: the consumer group (`CjsAvatarDataBinding.consumer`) a built area of
 * one atlas region, and of one batch type where it names one, joins. A part type lists its rows in order
 * (`CjsAvatarDataPartType.areaConsumers`); an area takes the first row its region and batch type match, and an area no
 * row matches is not drawn.
 *
 * Ours (extensions register): the old per-area binding of a hair style's and an accessory's areas by their region
 * (`CjsPaperDollHairSource.GetAreaBindings`, `CjsPaperDollHairSource.js:261-281`: the hair, body and accessory regions
 * take the hair maps, the head region's opaque areas the composed head and its other areas the scalp, the rest is
 * hidden; `CjsPaperDollInstance._CreatePart`, `CjsPaperDollInstance.js:2129-2144`: an accessory's areas take its own
 * region's maps, the rest is hidden), moved from code into data. Carbon ships no paper doll; the client's is Python.
 */
@meta.define({
    name: "CjsAvatarDataAreaConsumer",
    members: [
        [ meta.ATTR, "region", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "batchType", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "consumer", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataAreaConsumer
{

    /** The atlas region of the area, as the catalogue records it for the area (`hair`, `head`, `acc`). */
    @type.string
    region = "";

    /**
     * The batch type the area is drawn in, a `TriBatchType` name (`TRIBATCHTYPE_OPAQUE`): its authored one, or the one
     * its part type's `areaBatches` give; "" for any.
     */
    @type.string
    batchType = "";

    /** The consumer group the area's effect joins. */
    @type.string
    consumer = "";

}
