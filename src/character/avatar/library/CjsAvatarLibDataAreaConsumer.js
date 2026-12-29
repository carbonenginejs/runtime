import { meta, type } from "#schema";
import { IRoot } from "#blue";

/**
 * One row of a part type's area routing: the consumer group (`CjsAvatarLibDataBinding.consumer`) a built area of one
 * atlas region, and of one batch type where it names one, joins. A part type lists its rows in order
 * (`CjsAvatarLibDataPartType.areaConsumers`); an area takes the first row its region and batch type match, and an area
 * no row matches is not drawn. A hair style's and an accessory's areas bind this way by region.
 *
 * Ours: Carbon routes no areas into consumer groups.
 * Its shape is Carbon's SOF data row: an `IRoot` class per row type, held in a list of the data and copied by the
 * manager into a plain record (`EveSOFDataGenericString`, trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:63-74).
 */
@meta.define({
  name: "CjsAvatarLibDataAreaConsumer",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "region", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "batchType", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "consumer", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsAvatarLibDataAreaConsumer extends IRoot
{

    /** The atlas region of the area (`hair`, `head`, `acc`). */
    @type.string
    region = "";

    /** The batch type the area is drawn in, a `TriBatchType` name (`TRIBATCHTYPE_OPAQUE`); "" for any. */
    @type.string
    batchType = "";

    /** The consumer group the area's effect joins. */
    @type.string
    consumer = "";

}
