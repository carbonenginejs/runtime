import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { CjsAvatarNextPartDataItem } from "./CjsAvatarNextPartDataItem.js";
import { CjsAvatarNextDataString } from "./CjsAvatarNextDataString.js";

/** One feet option: one `.type`, with its folder's facts. */
@meta.define({
    name: "CjsAvatarNextPartDataFeetItem",
    chainTo: CjsAvatarNextPartDataItem,
    members: [
        [ meta.ATTR, "carrierCopies", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextPartDataFeetItem extends CjsAvatarNextPartDataItem
{
    /** The nude carrier meshes its model carries its own copy of (`LegsShape`). */
    @type.list("CjsAvatarNextDataString")
    carrierCopies = new BlueList();
}
