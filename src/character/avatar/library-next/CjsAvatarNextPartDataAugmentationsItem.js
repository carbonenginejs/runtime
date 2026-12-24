import { meta, type } from "#schema";
import { CjsAvatarNextPartDataItem } from "./CjsAvatarNextPartDataItem.js";

/** One augmentations option: one `.type`, with its folder's facts. */
@meta.define({
    name: "CjsAvatarNextPartDataAugmentationsItem",
    chainTo: CjsAvatarNextPartDataItem,
    members: []
})
export class CjsAvatarNextPartDataAugmentationsItem extends CjsAvatarNextPartDataItem
{
}
