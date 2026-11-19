import { meta, type } from "#schema";


/**
 * Catalogue facts that span part types. The engine reads these and trusts them; changing an order means editing
 * this data.
 *
 * Modelled on: `EveSOFDataGeneric` (`EveSOFData.h:2392`).
 */
@meta.define({
    name: "CjsAvatarDataGeneric",
    members: [
        [ meta.ATTR, "buildOrder", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bakeOrder", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataGeneric
{

    /** Part type names in the order the avatar factory runs their build classes. */
    @type.string.array()
    buildOrder = [];

    /** Part type names in the order their layers bake, first drawn first. */
    @type.string.array()
    bakeOrder = [];

}
