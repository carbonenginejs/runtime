import { meta, type } from "#schema";
import { CjsAvatarNextPartDataItem } from "./CjsAvatarNextPartDataItem.js";
import "../../model/catalog/CjsProjectedDecal.js";

/** One tattoo option: one `.type`, with its folder's facts. */
@meta.define({
    name: "CjsAvatarNextPartDataTattooItem",
    chainTo: CjsAvatarNextPartDataItem,
    members: [
        [ meta.ATTR, "projection", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextPartDataTattooItem extends CjsAvatarNextPartDataItem
{
    /** Its `projection.proj`: position, angles, size, mode, texture and mask. */
    @type.object.ref("paperDoll.ProjectedDecal")
    projection = null;
}
