import { meta, type } from "#schema";
import { CjsAvatarNextPartDataItem } from "./CjsAvatarNextPartDataItem.js";

/** One eyes option: one `.type`, with its folder's facts. */
@meta.define({
    name: "CjsAvatarNextPartDataEyesItem",
    chainTo: CjsAvatarNextPartDataItem,
    members: []
})
export class CjsAvatarNextPartDataEyesItem extends CjsAvatarNextPartDataItem
{
}
