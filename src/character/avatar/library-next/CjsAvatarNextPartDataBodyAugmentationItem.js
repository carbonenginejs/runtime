import { meta, type } from "#schema";
import { CjsAvatarNextPartDataItem } from "./CjsAvatarNextPartDataItem.js";

/** One body augmentation option: one `.type`, with its folder's facts. */
@meta.define({
    name: "CjsAvatarNextPartDataBodyAugmentationItem",
    chainTo: CjsAvatarNextPartDataItem,
    members: [
        [ meta.ATTR, "covers", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextPartDataBodyAugmentationItem extends CjsAvatarNextPartDataItem
{
    /** The locations it takes off while worn (our names; no data yet: filled from observation, as covers are seen in game). */
    @type.uint32.array()
    covers = [];
}
