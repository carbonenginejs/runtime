import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { CjsAvatarNextPartDataItem } from "./CjsAvatarNextPartDataItem.js";
import { CjsDataVector4 } from "../../../global/data/CjsDataVector4.js";

/** One skin option: one `.type`, with its folder's facts. */
@meta.define({
    name: "CjsAvatarNextPartDataSkinItem",
    chainTo: CjsAvatarNextPartDataItem,
    members: [
        [ meta.ATTR, "bases", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextPartDataSkinItem extends CjsAvatarNextPartDataItem
{
    /** The `<bloodline>.base` colours, as { name: bloodline, value: colour }. */
    @type.list("CjsDataVector4")
    bases = new BlueList();
}
