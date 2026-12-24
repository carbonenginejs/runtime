import { meta, type } from "#schema";
import { CjsAvatarNextPartDataItem } from "./CjsAvatarNextPartDataItem.js";

/** One aging option: one `.type`, with its folder's facts. */
@meta.define({
    name: "CjsAvatarNextPartDataAgingItem",
    chainTo: CjsAvatarNextPartDataItem,
    members: []
})
export class CjsAvatarNextPartDataAgingItem extends CjsAvatarNextPartDataItem
{
}
