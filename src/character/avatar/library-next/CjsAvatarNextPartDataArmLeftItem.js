import { meta, type } from "#schema";
import { CjsAvatarNextPartDataItem } from "./CjsAvatarNextPartDataItem.js";

/** One arm left option: one `.type`, with its folder's facts. */
@meta.define({
    name: "CjsAvatarNextPartDataArmLeftItem",
    chainTo: CjsAvatarNextPartDataItem,
    members: []
})
export class CjsAvatarNextPartDataArmLeftItem extends CjsAvatarNextPartDataItem
{
}
