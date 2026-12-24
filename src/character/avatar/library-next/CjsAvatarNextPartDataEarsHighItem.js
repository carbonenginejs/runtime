import { meta, type } from "#schema";
import { CjsAvatarNextPartDataItem } from "./CjsAvatarNextPartDataItem.js";

/** One ears high option: one `.type`, with its folder's facts. */
@meta.define({
    name: "CjsAvatarNextPartDataEarsHighItem",
    chainTo: CjsAvatarNextPartDataItem,
    members: [
        [ meta.ATTR, "partPath", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "textureSource", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextPartDataEarsHighItem extends CjsAvatarNextPartDataItem
{
    /** The `.type`'s part folder, which may be another location's. */
    @type.string
    partPath = "";

    /** The metadata's `alternativeTextureSourcePath`: another folder its maps are read from, or "". */
    @type.string
    textureSource = "";
}
