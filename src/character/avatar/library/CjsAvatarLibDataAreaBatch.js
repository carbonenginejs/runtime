import { meta, type } from "#schema";
import { IRoot } from "#blue";

/**
 * One row of a part type's batch rules: the batch type a built area is drawn in instead of the one its `.black`
 * authors, picked by the area's effect name and, where the row names one, its authored batch type. A part type lists
 * its rows in order (`CjsAvatarLibDataPartType.areaBatches`); an area takes the first row it matches, and an area no
 * row matches stays in its authored batch. Hair's row draws its `^hairshader_` areas transparent.
 *
 * Ours: the row picks a batch by the area's effect name; Carbon's nearest is the generic variant's
 * `m_isTransparent` (`EveSOFDataGenericVariant`, EveSOFData.h:2295-2313).
 * Its shape is Carbon's SOF data row: an `IRoot` class per row type, held in a list of the data and copied by the
 * manager into a plain record (`EveSOFDataGenericString`, trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:63-74).
 */
@meta.define({
  name: "CjsAvatarLibDataAreaBatch",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "effect", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "batchType", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "drawBatchType", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsAvatarLibDataAreaBatch extends IRoot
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
