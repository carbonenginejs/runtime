import { meta, type } from "#schema";
import { CjsAvatarNextPartDataItem } from "./CjsAvatarNextPartDataItem.js";

/** One eyeshadow option: one `.type`, with its folder's facts. */
@meta.define({
    name: "CjsAvatarNextPartDataEyeshadowItem",
    chainTo: CjsAvatarNextPartDataItem,
    members: []
})
export class CjsAvatarNextPartDataEyeshadowItem extends CjsAvatarNextPartDataItem
{
}
