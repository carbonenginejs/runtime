import { meta, type } from "#schema";
import { IRoot } from "#blue";
import { vec2 } from "#math/vec2";
import { vec4 } from "#math/vec4";
import { OutputBaseType } from "../compose/composeVocabulary.js";

/**
 * One composed map of a target: its name (the doll keys its composed texture by it), the region and channel a layer
 * draws into it by, its size, whether it has a full mip chain, the colour it is cleared to, what its base copies and
 * which of five that is, the operation the base draws with, the layer texture role whose median alpha its base takes,
 * and whether it draws the generic's neutral layer for its channel when no layer draws into it. Compose reads these
 * fields (`CjsAvatarSources`, `CjsAvatarCompositor`, `CjsAvatarDollPublisher`).
 *
 * The base is one of five, as `baseType` says (`OutputBaseType`), and compose switches on the type, never on `base`:
 * the foundation's map of the output's region and channel; the texture path `base` names; the other output `base`
 * names, which this one draws over; the part type `base` names, whose layer for the region and channel is drawn with
 * the base operation and, where `laterParts` says so, the later part types' layers over it; or none.
 *
 * Ours: Carbon composes no maps.
 * Its shape is Carbon's SOF data row: an `IRoot` class per row type, held in a list of the data and copied by the
 * manager into a plain record (`EveSOFDataGenericString`, trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:63-74).
 */
@meta.define({
  name: "CjsAvatarLibDataOutput",
  inherit: [ IRoot ],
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
export class CjsAvatarLibDataOutput extends IRoot
{

    /** What an output's base is (`baseType`). */
    static BaseType = OutputBaseType;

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

    /** The layer texture role whose loaded texels' median alpha the base takes; "" for none. */
    @type.string
    alphaFrom = "";

    /** For a part type base: whether the later part types' layers for its target, region and channel draw over it. */
    @type.boolean
    laterParts = false;

    /** The rendering mode every layer of it draws under, a `RenderingMode` name; "" for each operation's own. */
    @type.string
    renderingMode = "";

    /** Whether it draws the generic's `neutralLayers` texture for its channel when no layer handed draws into it. */
    @type.boolean
    neutral = false;

    /** The texture role its composed texture is compressed by (`colour`, `pack`, `mask`); "" for none. */
    @type.string
    compressRole = "";

}
