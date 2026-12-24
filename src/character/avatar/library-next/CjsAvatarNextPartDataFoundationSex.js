import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { CjsDataString } from "../../../global/data/CjsDataString.js";
import { CjsDataFloat } from "../../../global/data/CjsDataFloat.js";
import { CjsAvatarNextDataString } from "./CjsAvatarNextDataString.js";

/** One sex's foundation: its content root, skeleton, generic head, body, default morphs and default paper doll. */
@meta.define({
    name: "CjsAvatarNextPartDataFoundationSex",
    members: [
        [ meta.ATTR, "root", meta.READ ],
        [ meta.ATTR, "skeleton", meta.READ ],
        [ meta.ATTR, "genericHead", meta.READ ],
        [ meta.ATTR, "headSkinMeshes", meta.READ ],
        [ meta.ATTR, "headEyeMeshes", meta.READ ],
        [ meta.ATTR, "headLashMeshes", meta.READ ],
        [ meta.ATTR, "body", meta.READ ],
        [ meta.ATTR, "bodyFallbacks", meta.READ ],
        [ meta.ATTR, "defaultMorphs", meta.READ ],
        [ meta.ATTR, "eyeWetReference", meta.READ ],
        [ meta.ATTR, "eyeWetMesh", meta.READ ],
        [ meta.ATTR, "coverSex", meta.READ ]
    ]
})
export class CjsAvatarNextPartDataFoundationSex
{
    /** The paper doll content root every folder path is relative to, with its trailing slash. */
    @type.string
    root = "";

    /** The master skeleton the character is skinned to. */
    @type.path("TriGeometryRes")
    skeleton = "";

    /** The generic head's folder below the root. */
    @type.string
    genericHead = "";

    /** The generic head's meshes carrying the composed face maps. */
    @type.list("CjsAvatarNextDataString")
    headSkinMeshes = new BlueList();

    /** The generic head's meshes taking the composed iris material. */
    @type.list("CjsAvatarNextDataString")
    headEyeMeshes = new BlueList();

    /** The generic head's meshes taking the composed lash material. */
    @type.list("CjsAvatarNextDataString")
    headLashMeshes = new BlueList();

    /** The nude body's folder below the root. */
    @type.string
    body = "";

    /** By foundation texture (`region.Channel`), the folder that supplies it when an archetype ships none. */
    @type.list("CjsDataString")
    bodyFallbacks = new BlueList();

    /** The morph weights every character of the sex starts from. */
    @type.list("CjsDataFloat")
    defaultMorphs = new BlueList();

    /** The character-select model whose eye-wet effect the generic head's eye-wet mesh borrows. */
    @type.string
    eyeWetReference = "";

    /** The generic head's eye-wet mesh. */
    @type.string
    eyeWetMesh = "";

    /** The value the cover items table's `sex` column holds for this sex's items. */
    @type.uint8
    coverSex = 0;

    /** The paper doll a new character of the sex starts from. A plain field with no row. */
    defaultPaperDoll = null;
}
