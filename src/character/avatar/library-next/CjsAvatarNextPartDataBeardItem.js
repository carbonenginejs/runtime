import { meta, type } from "#schema";
import { CjsAvatarNextPartDataItem } from "./CjsAvatarNextPartDataItem.js";

/** One beard option: one `.type`, with its folder's facts. */
@meta.define({
    name: "CjsAvatarNextPartDataBeardItem",
    chainTo: CjsAvatarNextPartDataItem,
    members: [
        [ meta.ATTR, "furModel", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextPartDataBeardItem extends CjsAvatarNextPartDataItem
{
    /** Its fur-shell resource (the Set's `effectFile` in its folder), or "". */
    @type.path("object")
    furModel = "";
}
