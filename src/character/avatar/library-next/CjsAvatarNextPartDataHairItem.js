import { meta, type } from "#schema";
import { CjsAvatarNextPartDataItem } from "./CjsAvatarNextPartDataItem.js";

/** One hair option: one `.type`, with its folder's facts. */
@meta.define({
    name: "CjsAvatarNextPartDataHairItem",
    chainTo: CjsAvatarNextPartDataItem,
    members: [
        [ meta.ATTR, "lod2Replacement", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "lods", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "physics", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextPartDataHairItem extends CjsAvatarNextPartDataItem
{
    /** The metadata's `lod2Replacement` (`Hair/GMOD_HairF_01`), or "". */
    @type.string
    lod2Replacement = "";

    /** Its level-of-detail models' `res:` paths (`<folder>_lod0.gr2`, ...). */
    @type.string.array()
    lods = [];

    /** Its physics file (`<folder>_physx.apb`), or "". */
    @type.path(".apb")
    physics = "";
}
