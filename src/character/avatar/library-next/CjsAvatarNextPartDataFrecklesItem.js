import { meta, type } from "#schema";
import { CjsAvatarNextPartDataItem } from "./CjsAvatarNextPartDataItem.js";

/** One freckles option: one `.type`, with its folder's facts. */
@meta.define({
    name: "CjsAvatarNextPartDataFrecklesItem",
    chainTo: CjsAvatarNextPartDataItem,
    members: []
})
export class CjsAvatarNextPartDataFrecklesItem extends CjsAvatarNextPartDataItem
{
}
