import { meta, type } from "#schema";


/**
 * One part type's rules, as data: the paper doll part it serves, where its items are and how the catalogue finds their
 * options, maps, palettes and colour areas, the build class that makes it, and the targets it bakes into. It is
 * `CjsCharacterDataCategory` moved beside the catalogue, with the paper doll part's name and category path
 * (`partCategories.json`), its build class and its targets added. `CjsCharacterDataCategory` stays for the old
 * library until the cutover. An empty rule is no rule.
 *
 * Modelled on: `EveSOFDataGenericHullCategory` (`EveSOFData.h:2317-2334`), the category rules Carbon holds as data in
 * the generic. Carbon's holds only a category name and a reflection mode, so every other field here is ours.
 */
@meta.define({
    name: "CjsAvatarDataPartType",
    members: [
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "partCategory", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "category", meta.READWRITE | meta.PERSIST ],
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
        [ meta.ATTR, "skipPatternedPalettes", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "buildClass", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "targets", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "suppresses", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataPartType
{

    /** The part type's name: the paper doll part it serves (`hair`, `topMiddle`), as part records name it. */
    @type.string
    name = "";

    /**
     * The category path below a sex's paper doll root that the part reads (`partCategories.json`: `tattoo`,
     * `skintone`), which a recipe files its entries under.
     */
    @type.string
    partCategory = "";

    /**
     * The category whose rules this record carries and whose folder holds its items: `partCategory` itself, or the one
     * category below it with a maps rule (`tattoo/head`, `skintone/basic`).
     */
    @type.string
    category = "";

    /** How its options are listed: `type`, `folder` or `self`. */
    @type.string
    options = "";

    /** Raw source categories searched only by an explicitly location-resolved option query. */
    @type.string.array()
    optionSources = [];

    /** Root below the sex folder for location selection identities. */
    @type.string
    selectionRoot = "";

    /** Routed palette precedence: provided, variant or first. */
    @type.string.array()
    paletteOrder = [];

    /** Routed construction occludes: base, or empty for variation-first. */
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

    /** The colours of areas 1 to 3 for an option that takes no palette; empty for none. */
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

    /** The registered name of the build class that makes this part type. */
    @type.string
    buildClass = "";

    /** The composed targets this part type's layers bake into (`SKIN`, `SURFACE`, `EYES`, `HEAD`, `BODY`). */
    @type.string.array()
    targets = [];

    /** Part types this one leaves out of the build when present. */
    @type.string.array()
    suppresses = [];

}
