import { meta, type } from "#schema";
import { CjsAvatarNextPartDataItem } from "./CjsAvatarNextPartDataItem.js";

/** One arm right option: one `.type`, with its folder's facts. */
@meta.define({
    name: "CjsAvatarNextPartDataArmRightItem",
    chainTo: CjsAvatarNextPartDataItem,
    members: []
})
export class CjsAvatarNextPartDataArmRightItem extends CjsAvatarNextPartDataItem
{
}
