import { meta, type } from "#schema";

/**
 * One sculpt zone, as data: the value a region's zone map holds inside the zone, and the sculpt location it selects,
 * whose morphs a drag changes (`NoseTip` selects `NoseTip_upShape` and its siblings). The generic holds them by region
 * (`CjsAvatarDataGeneric.sculptZones`), beside each region's zone map (`sculptZoneMaps`).
 *
 * Ours (extensions register): the zone tables Graphene holds as code (`sculptPicking.js:24-33`, from the character
 * creator reference's "Zone to location"), moved into data. Carbon has no sculpting code; the client's creator is
 * Python, and its sculpt locations ship as `staticdata/character_sculptinglocations.fsdbinary`, which is not read
 * (a later supply mode).
 */
@meta.define({
    name: "CjsAvatarDataSculptZone",
    members: [
        [ meta.ATTR, "region", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "location", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataSculptZone
{

    /** The region whose zone map holds the zone (`head`, `body`), as `sculptZoneMaps` names it. */
    @type.string
    region = "";

    /** The zone's value in its region's zone map. */
    @type.uint32
    value = 0;

    /** The sculpt location the zone selects (`Nose`, `Abs`). */
    @type.string
    location = "";

}
