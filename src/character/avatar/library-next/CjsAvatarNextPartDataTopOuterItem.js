import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { CjsAvatarNextPartDataItem } from "./CjsAvatarNextPartDataItem.js";
import { CjsAvatarNextDataString } from "./CjsAvatarNextDataString.js";

/** One top outer option: one `.type`, with its folder's facts. */
@meta.define({
    name: "CjsAvatarNextPartDataTopOuterItem",
    chainTo: CjsAvatarNextPartDataItem,
    members: [
        [ meta.ATTR, "carrierCopies", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextPartDataTopOuterItem extends CjsAvatarNextPartDataItem
{
    /** The nude carrier meshes its model carries its own copy of (`LegsShape`). */
    @type.list("CjsAvatarNextDataString")
    carrierCopies = new BlueList();
}
