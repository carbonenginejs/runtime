import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/** One size tier of a map file family. */
@meta.define({
    name: "CjsAvatarNextPartDataMapTier",
    members: [
        [ meta.ATTR, "tier", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "path", meta.READWRITE | meta.PERSIST ]
    ],
    chainTo: ICjsGraphRoot
})
export class CjsAvatarNextPartDataMapTier extends ICjsGraphRoot
{
    /** The tier (`256`, `512`, "" for the base, `4k`). */
    @type.string
    tier = "";

    /** The file. */
    @type.path("TriTextureRes")
    path = "";
}
