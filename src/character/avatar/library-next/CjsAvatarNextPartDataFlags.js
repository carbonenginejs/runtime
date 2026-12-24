import { meta, type } from "#schema";

/** The metadata's flags: authored, not read by any rule yet. */
@meta.define({
    name: "CjsAvatarNextPartDataFlags",
    members: [
        [ meta.ATTR, "forcesLooseTop", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "hidesBootShin", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "swapTops", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "swapBottom", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "swapSocks", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextPartDataFlags
{
    /** `forcesLooseTop`. */
    @type.boolean
    forcesLooseTop = false;

    /** `hidesBootShin`. */
    @type.boolean
    hidesBootShin = false;

    /** `swapTops`. */
    @type.boolean
    swapTops = false;

    /** `swapBottom`. */
    @type.boolean
    swapBottom = false;

    /** `swapSocks`. */
    @type.boolean
    swapSocks = false;
}
