import { meta, type } from "#schema";
import { vec3 } from "#math/vec3";

/**
 * One sculpt zone, as data: the value a region's zone map holds inside the zone, the colour its texels are written in,
 * and the sculpt location it selects, whose morphs a drag changes (`NoseTip` selects `NoseTip_upShape` and its
 * siblings). The generic holds them by region (`CjsAvatarDataGeneric.sculptZones`), beside each region's zone map
 * (`sculptZoneMaps`). A texel is the zone's only where its colour is the zone's exactly
 * (`CjsAvatarDataMgr.GetSculptZoneData`), so a zone's edge band and its anti-aliasing select none.
 *
 * Ours (extensions register): the zone tables Graphene holds as code (`sculptPicking.js:24-33`, from the character
 * creator reference's "Zone to location"), moved into data. Carbon has no sculpting code; the client's creator is
 * Python, and its sculpt locations ship as `staticdata/character_sculptinglocations.fsdbinary`, which is not read
 * (a later supply mode). The colours replace Graphene's decode rules (`sculptPicking.js:104-108`, head: green 255 gives
 * red; :117-121, body: red equal to blue and at least 10 gives red): both shipped maps write every zone as
 * (value, 255, value), so each rule gives a row's value exactly where a texel has that row's colour.
 */
@meta.define({
    name: "CjsAvatarDataSculptZone",
    members: [
        [ meta.ATTR, "region", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "color", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "location", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataSculptZone
{

    /** The region whose zone map holds the zone (`head`, `body`), as `sculptZoneMaps` names it. */
    @type.string
    region = "";

    /**
     * The zone's value: the red its region's zone map holds inside it, which the highlight's zone parameter carries as
     * value / 255 (`CjsAvatarSculptOverlay.Show`).
     */
    @type.uint32
    value = 0;

    /** The colour the zone's texels are written in: red, green and blue, each a byte (0 to 255). */
    @type.vec3
    color = vec3.create();

    /** The sculpt location the zone selects (`Nose`, `Abs`). */
    @type.string
    location = "";

}
