import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import { vec2 } from "#math/vec2";
import { vec4 } from "#math/vec4";

/**
 * One composed map of a target, as data: its name (the doll keys its composed texture by it), the region and channel
 * a layer draws into it by, its size, whether it has a full mip chain, the colour it is cleared to, what its base
 * copies and which of five that is, the operation the base draws with, the layer texture role whose median alpha
 * its base takes, and whether it draws the generic's neutral layer for its channel when no layer draws into it.
 *
 * The base is one of five, as its `baseType` says, and code switches on the type, never on the `base` value:
 * `foundation`, the foundation's map of the output's region and channel (`CjsAvatarSources.getBaseLayers`; `base` is
 * ""); `path`, the texture path `base` names; `output`, the other output `base` names, which this one draws over and
 * which a rebuild of rebuilds this one too; `partType`, the part type `base` names, whose layer for the output's region
 * and channel is drawn with the base operation (its own where that is ""), and, where `laterParts` says so, the later
 * part types' layers in bake order over it (`CjsAvatarSources.getPartBaseLayers`: the brow; a mesh dependant's diffuse,
 * the hair scalp and the beard length take the part's layer alone); or `none` (`base` ""), the first layer handed to it being drawn
 * first (the lashes).
 *
 * Its compression role names how its composed texture is compressed once the composition is released
 * (`CjsAvatarDollPublisher.Compress`), by `TriTextureRes.chooseLoadCompression`'s roles; "" keeps the target, as an
 * output only other outputs read does until it is released.
 *
 * Ours: the output rows and their sizes are data. Carbon ships no paper doll; the client's is
 * Python.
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
        [ meta.ATTR, "baseType", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "baseOperation", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "alphaFrom", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "laterParts", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "renderingMode", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "neutral", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "compressRole", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataOutput extends ICjsGraphRoot
{

    /**
     * What an output's base is (`baseType`): the foundation's map of its region and channel, the texture path `base`
     * names, the output `base` names, the part type `base` names, or none.
     */
    static BaseType = { foundation: "foundation", path: "path", output: "output", partType: "partType", none: "none" };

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

    /** What its base copies, as `baseType` says: a texture path, another output's name, a part type's name, or "". */
    @type.string
    base = "";

    /** What its base is (`BaseType`). */
    @type.enum("BaseType")
    @type.string
    baseType = "none";

    /** The operation its base draws with; "" for a part type base keeps the part's layer's own. */
    @type.string
    baseOperation = "";

    /**
     * The layer texture role whose loaded texels' median alpha the base takes, read from the first layer drawn over the
     * base; "" for none. Without such a layer the base keeps its operation's value.
     */
    @type.string
    alphaFrom = "";

    /** For a part type base: whether the later part types' layers for its target, region and channel draw over it. */
    @type.boolean
    laterParts = false;

    /**
     * The rendering mode every layer of it draws under, a `RenderingMode` name; "" for each layer's operation's own.
     * The hair maps and scalp, an accessory's, a mesh dependant's diffuse and the beard length write each layer whole.
     */
    @type.string
    renderingMode = "";

    /**
     * Whether, when no layer handed draws into it (its part has no map for its channel), it draws the generic's
     * `neutralLayers` texture for its channel over the whole output instead, with `neutralOperation`
     * (`CjsAvatarSources.getNeutralLayers`). The hair maps, scalp and private accessory outputs do.
     */
    @type.boolean
    neutral = false;

    /**
     * The texture role its composed texture is compressed by (`TriTextureRes.chooseLoadCompression`): `colour` for a
     * diffuse map, `pack` for a normal or specular map (BC7: a normal map's other channels carry a material weight,
     * which BC5 drops), `mask` for the cut mask, whose red channel the shaders read (BC4); "" for none.
     */
    @type.string
    compressRole = "";

}
