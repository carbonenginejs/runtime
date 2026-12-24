import { meta, type } from "#schema";
import { CjsAvatarNextPartDataItem } from "./CjsAvatarNextPartDataItem.js";

/** One chin option: one `.type`, with its folder's facts. */
@meta.define({
    name: "CjsAvatarNextPartDataChinItem",
    chainTo: CjsAvatarNextPartDataItem,
    members: [
        [ meta.ATTR, "partPath", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "textureSource", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextPartDataChinItem extends CjsAvatarNextPartDataItem
{
    /** The `.type`'s part folder, which may be another location's. */
    @type.string
    partPath = "";

    /** The metadata's `alternativeTextureSourcePath`: another folder its maps are read from, or "". */
    @type.string
    textureSource = "";
}
