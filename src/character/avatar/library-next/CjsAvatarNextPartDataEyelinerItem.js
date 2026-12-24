import { meta, type } from "#schema";
import { CjsAvatarNextPartDataItem } from "./CjsAvatarNextPartDataItem.js";

/** One eyeliner option: one `.type`, with its folder's facts. */
@meta.define({
    name: "CjsAvatarNextPartDataEyelinerItem",
    chainTo: CjsAvatarNextPartDataItem,
    members: []
})
export class CjsAvatarNextPartDataEyelinerItem extends CjsAvatarNextPartDataItem
{
}
