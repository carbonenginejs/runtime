import { meta, type } from "#schema";
import { CjsAvatarNextPartDataItem } from "./CjsAvatarNextPartDataItem.js";

/** One archetype folder, its head selection and its authored foundation data. */
@meta.define({
    name: "CjsAvatarNextPartDataArchetypeItem",
    chainTo: CjsAvatarNextPartDataItem,
    members: [
        [ meta.ATTR, "metadataResFilePath", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "alternativeTextureSourcePath", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "head", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bloodlineName", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "morphTarget", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextPartDataArchetypeItem extends CjsAvatarNextPartDataItem
{
    /** The authored metadata file; empty when the folder has none. */
    @type.string
    metadataResFilePath = "";

    /** The metadata's alternative texture folder, preserved as authored. */
    @type.string
    alternativeTextureSourcePath = "";

    /** The head folder that depends on this archetype (`head/caldari_deteis`). */
    @type.string
    head = "";

    /** Its bloodline (`deteis`), from `head` by the Set's `bloodlineRule`. */
    @type.string
    bloodlineName = "";

    /** Its morph target (`CDShape`), by the Set's `bloodlineMorphTargetRule`. */
    @type.string
    morphTarget = "";
}
