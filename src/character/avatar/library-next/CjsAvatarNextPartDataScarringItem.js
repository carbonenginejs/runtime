import { meta, type } from "#schema";
import { CjsAvatarNextPartDataItem } from "./CjsAvatarNextPartDataItem.js";

/** One scarring option: one `.type`, with its folder's facts. */
@meta.define({
    name: "CjsAvatarNextPartDataScarringItem",
    chainTo: CjsAvatarNextPartDataItem,
    members: []
})
export class CjsAvatarNextPartDataScarringItem extends CjsAvatarNextPartDataItem
{
}
