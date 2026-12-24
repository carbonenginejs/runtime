import { meta, type } from "#schema";
import { CjsAvatarNextPartDataItem } from "./CjsAvatarNextPartDataItem.js";

/** One scars option: one `.type`, with its folder's facts. */
@meta.define({
    name: "CjsAvatarNextPartDataScarsItem",
    chainTo: CjsAvatarNextPartDataItem,
    members: []
})
export class CjsAvatarNextPartDataScarsItem extends CjsAvatarNextPartDataItem
{
}
