import { meta, type } from "#schema";
import { CjsAvatarNextPartDataItem } from "./CjsAvatarNextPartDataItem.js";

/** One eyebrows option: one `.type`, with its folder's facts. */
@meta.define({
    name: "CjsAvatarNextPartDataEyebrowsItem",
    chainTo: CjsAvatarNextPartDataItem,
    members: []
})
export class CjsAvatarNextPartDataEyebrowsItem extends CjsAvatarNextPartDataItem
{
}
