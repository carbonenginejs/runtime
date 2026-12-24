import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { CjsAvatarNextPartDataItem } from "./CjsAvatarNextPartDataItem.js";
import { CjsAvatarNextDataString } from "./CjsAvatarNextDataString.js";

/** One bottom outer option: one `.type`, with its folder's facts. */
@meta.define({
    name: "CjsAvatarNextPartDataBottomOuterItem",
    chainTo: CjsAvatarNextPartDataItem,
    members: [
        [ meta.ATTR, "covers", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "removes", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "carrierCopies", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextPartDataBottomOuterItem extends CjsAvatarNextPartDataItem
{
    /** The locations it takes off while worn (our names; no data yet: filled from observation, as covers are seen in game). */
    @type.uint32.array()
    covers = [];

    /** The locations it removes while worn (our names; no data yet: filled from observation). */
    @type.uint32.array()
    removes = [];

    /** The nude carrier meshes its model carries its own copy of (`LegsShape`). */
    @type.list("CjsAvatarNextDataString")
    carrierCopies = new BlueList();
}
