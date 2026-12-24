import { meta, type } from "#schema";
import { CjsAvatarNextPartDataItem } from "./CjsAvatarNextPartDataItem.js";

/** One blush option: one `.type`, with its folder's facts. */
@meta.define({
    name: "CjsAvatarNextPartDataBlushItem",
    chainTo: CjsAvatarNextPartDataItem,
    members: []
})
export class CjsAvatarNextPartDataBlushItem extends CjsAvatarNextPartDataItem
{
}
