import { meta, type } from "#schema";
import { CjsAvatarNextPartDataItem } from "./CjsAvatarNextPartDataItem.js";

/** One supporting foundation folder's content and metadata provenance. */
@meta.define({
    name: "CjsAvatarNextFoundationPartItem",
    chainTo: CjsAvatarNextPartDataItem,
    members: [
        [ meta.ATTR, "metadataResFilePath", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "alternativeTextureSourcePath", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextFoundationPartItem extends CjsAvatarNextPartDataItem
{
    /** The authored metadata file; empty when the folder has none. */
    @type.string
    metadataResFilePath = "";

    /** The metadata's alternative texture folder, preserved as authored. */
    @type.string
    alternativeTextureSourcePath = "";
}
