import { meta, type } from "#schema";

/**
 * One sculpt region, as data: its name, the zone map whose texels name the zone under the pointer, and the consumer
 * group (`CjsAvatarDoll.consumers`) whose areas the region is: the areas its highlight covers
 * (`CjsAvatarSculptOverlay`) and a sculpt pick draws (`CjsAvatarSculptPick`). The generic holds one per region, in
 * order (`CjsAvatarDataGeneric.sculptZoneMaps`); its zones are `sculptZones`.
 *
 * Ours (extensions register): Graphene's `HEAD_ZONE_MAP`, `BODY_ZONE_MAP` and the meshes each region's highlight
 * covers (`sculptPicking.js:18-21`; `TrinityCharacter.js:1885`, the head's skin meshes and the body carriers), moved
 * into data. Carbon has no sculpting code; the client's creator is Python.
 */
@meta.define({
    name: "CjsAvatarDataSculptZoneMap",
    members: [
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "zoneMap", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "consumer", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataSculptZoneMap
{

    /** The region's name (`head`, `body`), as its zones (`CjsAvatarDataSculptZone.region`) name it. */
    @type.string
    name = "";

    /** The region's zone map: a `res:` path. */
    @type.path
    zoneMap = "";

    /** The consumer group whose areas are the region (`headSkinMeshes`, `bodyCarriers`). */
    @type.string
    consumer = "";

}
