import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import "./CjsAvatarNextPartDataColor.js";
import "./CjsAvatarNextPartDataPalette.js";
import { CjsAvatarNextPartDataMapTier } from "./CjsAvatarNextPartDataMapTier.js";
import "./CjsAvatarNextDataString.js";

/** One map file family: a role and region, by size tier. */
@meta.define({
    name: "CjsAvatarNextPartDataMap",
    members: [
        [ meta.ATTR, "role", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "region", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "tiers", meta.READWRITE | meta.PERSIST ]
    ],
    chainTo: ICjsGraphRoot
})
export class CjsAvatarNextPartDataMap extends ICjsGraphRoot
{
    /** The role suffix (`l` luminance, `z` zones, `n` normal, `s` specular, `tn` twist, `mn` masked normal, `m` cut). */
    @type.string
    role = "";

    /** The region (`body`, `head`, `hair`, `acc`) where the name gives one (`colorize_body_l`), or "". */
    @type.string
    region = "";

    /** The file per size tier. */
    @type.list("CjsAvatarNextPartDataMapTier")
    tiers = new BlueList();
}
