import { meta, type } from "#schema";

/** The size of a type's private output for one atlas region. */
@meta.define({
    name: "CjsAvatarNextPartDataRegionSize",
    members: [
        [ meta.ATTR, "region", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "width", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "height", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextPartDataRegionSize
{
    /** The atlas region (`body`, `head`, `hair`, `acc`). */
    @type.string
    region = "";

    /** The output's width, in pixels. */
    @type.uint32
    width = 0;

    /** The output's height, in pixels. */
    @type.uint32
    height = 0;
}
