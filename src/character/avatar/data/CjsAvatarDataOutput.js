import { meta, type } from "#schema";
import { vec2 } from "#math/vec2";
import { vec4 } from "#math/vec4";

/**
 * One composed map of a target, as data: its name (the doll keys its composed texture by it), the region and channel
 * a layer draws into it by, its size, whether it has a full mip chain, the colour it is cleared to, what its base
 * copies, the operation the base draws with, and the layer texture role whose median alpha its base takes.
 *
 * The base is one of five: `foundation`, the foundation's map of the output's region and channel
 * (`CjsAvatarSources.getBaseLayers`); a texture path; the name of another output this one draws over, which a
 * rebuild of that output rebuilds too; a part type's name, whose layer for the output's region and channel is drawn
 * with the base operation, the later part types' layers in bake order over it (`CjsAvatarSources.getPartBaseLayers`,
 * the brow); or "", none, the first layer handed to it being drawn first (the lashes).
 *
 * Ours (extensions register): today's composers' `AddOutput` rows (skin, surface, eyes, head and body) and
 * `CjsPaperDollComposition.sizeOf`, moved from code into data. Carbon ships no paper doll; the client's is Python.
 */
@meta.define({
    name: "CjsAvatarDataOutput",
    members: [
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "region", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "channel", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "size", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "mips", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "clearColor", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "base", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "baseOperation", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "alphaFrom", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataOutput
{

    /** The output's name, by which the doll holds its composed texture. */
    @type.string
    name = "";

    /** The region a layer drawn into it names (`head`, `body`, `eyes`). */
    @type.string
    region = "";

    /** The effect channel a layer drawn into it names (`DiffuseMap`). */
    @type.string
    channel = "";

    /** Its width and height, in pixels. */
    @type.vec2
    size = vec2.create();

    /** Whether it has a full mip chain, generated after each composition. */
    @type.boolean
    mips = false;

    /** The colour it is cleared to before its base is drawn. */
    @type.color
    clearColor = vec4.create();

    /** What its base copies: `foundation`, a texture path, another output's name, a part type's name, or "" for none. */
    @type.string
    base = "";

    /** The operation its base draws with. */
    @type.string
    baseOperation = "";

    /**
     * The layer texture role whose loaded texels' median alpha the base takes, read from the first layer drawn over the
     * base; "" for none. Without such a layer the base keeps its operation's value.
     */
    @type.string
    alphaFrom = "";

}
