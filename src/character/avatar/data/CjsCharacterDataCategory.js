import { meta, type } from "#schema";

/**
 * One paper doll category's rules: how the parts library finds its options, maps, palettes and colour areas. The
 * generic holds these in a list keyed by `name`, the category path (`CjsCharacterGeneric.categories`); the shipped
 * defaults are `avatar/data/defaults/generic.js`, which also says what each value means. An empty rule is no rule.
 *
 * Modelled on: EveSOFDataGenericHullCategory (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:2317-2334)
 * Carbon's holds only a category name (`name`, Carbon's `m_categoryName`) and a reflection mode, so every other field
 * here is ours.
 */
@meta.define({
  name: "CjsCharacterDataCategory",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "options", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "optionSources", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "selectionRoot", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "paletteOrder", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "occlusionSource", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "maps", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "palettes", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "areas", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "defaultColors", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "requiresModel", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "partFailure", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "skipPatternedPalettes", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterDataCategory
{

    /** The category path below a sex's paper doll root (`topmiddle`, `makeup/eyeshadow`). */
    @type.string
    name = "";

    /** How its options are listed: `type`, `folder` or `self`. */
    @type.string
    options = "";

    /** Raw source categories searched only by an explicitly location-resolved option query; empty inherits shipped data. */
    @type.string.array()
    optionSources = [];

    /** Root below the sex folder for location selection identities; empty inherits shipped data. */
    @type.string
    selectionRoot = "";

    /** Routed palette precedence: provided, variant or first; empty inherits shipped data. Raw queries retain their policy. */
    @type.string.array()
    paletteOrder = [];

    /** Routed construction occludes: base, or empty for variation-first; empty inherits shipped data. */
    @type.string
    occlusionSource = "";

    /** How an option's maps are found: `name`, `composed`, `variation`, `accessory`, `catalog` or `garment`. */
    @type.string
    maps = "";

    /** Where an option's palettes are: `own`, `shared`, `variant`, `folders` or `styles`. */
    @type.string
    palettes = "";

    /** How an option's colour areas are found: `zone`, `detail`, `count`, `stated` or `none`. */
    @type.string
    areas = "";

    /** The colours of areas 1 to 3 for an option that takes no palette (the lashes' black); empty for none. */
    @type.array("vec4")
    defaultColors = [];

    /** Whether an option is offered only when its part ships a mesh (accessories). */
    @type.boolean
    requiresModel = false;

    /** Failure outcome for an optional prepared part: skip or error; empty means no policy is configured. */
    @type.string
    partFailure = "";

    /** Whether a patterned palette is left out of an option's palettes, because nothing composes its pattern yet. */
    @type.boolean
    skipPatternedPalettes = false;

}
