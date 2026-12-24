import { meta, type } from "#schema";
import { CjsAvatarNextPartDataItem } from "./CjsAvatarNextPartDataItem.js";

/** One lipstick option: one `.type`, with its folder's facts. */
@meta.define({
    name: "CjsAvatarNextPartDataLipstickItem",
    chainTo: CjsAvatarNextPartDataItem,
    members: []
})
export class CjsAvatarNextPartDataLipstickItem extends CjsAvatarNextPartDataItem
{
}
