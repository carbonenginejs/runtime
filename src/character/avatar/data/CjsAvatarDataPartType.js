import { meta, type } from "#schema";


/**
 * One part type's rules, as data: the paper doll part it serves, where its items are and how the catalogue finds their
 * options, maps, palettes and colour areas, the build class that makes it, and the targets it bakes into. It is
 * `CjsCharacterDataCategory` moved beside the catalogue, with the paper doll part's name and category path
 * (`partCategories.json`), its build class and its targets added, and the rules today's paper doll part classes stamp
 * as statics (blend, palettes, weight, carrier, shape dependence, palette hints) and today's recipe reader holds as
 * code (the archetype, the recipe option, the bare state). `CjsCharacterDataCategory` stays for the old library until
 * the cutover. An empty rule is no rule.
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
        [ meta.ATTR, "suppresses", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "blend", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "paperDollPalettes", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "weighted", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "carrier", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "shapeDependent", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "optionNamesPalette", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "paletteSpecular", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "secondaryPalettes", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "overridable", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "archetype", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "recipeOption", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "nudeSuffix", meta.READWRITE | meta.PERSIST ]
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

    /**
     * How the part type's look is composed, as a `PaperDollBlend` name: `DECAL`, `COLORIZE`, `MATERIAL`, `PROJECTION`
     * or `MESH`; empty for a part type that composes nothing (the archetype).
     */
    @type.string
    blend = "";

    /**
     * Where a colourised part type's palette files live, as a `PaperDollPalettes` name: `OWN` (each option's own) or
     * `CATALOG` (the category's catalog); empty when the part type states none.
     */
    @type.string
    paperDollPalettes = "";

    /** Whether the part type draws at a weight the recipe sets (blush, eye shadow, eyeliner). */
    @type.boolean
    weighted = false;

    /**
     * Whether its option also dresses a carrier mesh: the option's normal and specular are that mesh's material and its
     * colourised detail is the carrier's colour (eyebrows, the brow carrier).
     */
    @type.boolean
    carrier = false;

    /** Whether a foundation shape edit rebuilds the part type while it has a selection (tattoos). */
    @type.boolean
    shapeDependent = false;

    /** UI hint that selecting an option also selects the palette it names. */
    @type.boolean
    optionNamesPalette = false;

    /** Whether a palette also carries specular colours this part type's surface target reads. */
    @type.boolean
    paletteSpecular = false;

    /** Whether the part type has a secondary palette (the areas-2-and-3 swatch). */
    @type.boolean
    secondaryPalettes = false;

    /**
     * Whether the user may switch the part off, before a sex's default DNA sets it: a part that is not overridable is
     * held on while nothing worn occludes it.
     */
    @type.boolean
    overridable = true;

    /** Whether this part type is the archetype: a recipe entry in its category selects the foundation. */
    @type.boolean
    archetype = false;

    /**
     * Whether a recipe entry in this part type's category that no `.type` presets takes a recipe option: the entry's
     * part folder and variation, named directly.
     */
    @type.boolean
    recipeOption = false;

    /**
     * The ending of a recipe entry's path that names the part type's bare state (`feet/feet_nude`), which switches the
     * part off; empty for none.
     */
    @type.string
    nudeSuffix = "";

}
