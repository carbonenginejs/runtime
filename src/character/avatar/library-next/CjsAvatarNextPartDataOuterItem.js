import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { CjsAvatarNextPartDataItem } from "./CjsAvatarNextPartDataItem.js";
import { CjsAvatarNextDataString } from "./CjsAvatarNextDataString.js";

/** One outer option: one `.type`, with its folder's facts. */
@meta.define({
    name: "CjsAvatarNextPartDataOuterItem",
    chainTo: CjsAvatarNextPartDataItem,
    members: [
        [ meta.ATTR, "covers", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "removes", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "except", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "carrierCopies", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextPartDataOuterItem extends CjsAvatarNextPartDataItem
{
    /** The locations it takes off while worn (our names; no data yet: filled from observation, as covers are seen in game). */
    @type.uint32.array()
    covers = [];

    /** The locations it removes while worn (our names; no data yet: filled from observation). */
    @type.uint32.array()
    removes = [];

    /** Whether it is exempt from another item's cover, so a suit or top that covers its location leaves it on (our names; no data yet: filled from observation). */
    @type.boolean
    except = false;

    /** The nude carrier meshes its model carries its own copy of (`LegsShape`). */
    @type.list("CjsAvatarNextDataString")
    carrierCopies = new BlueList();
}
