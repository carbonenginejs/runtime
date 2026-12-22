import { meta, type } from "#schema";
import { IRoot, BlueList } from "#blue";
import { vec2 } from "#math/vec2";
import { vec4 } from "#math/vec4";
import { CjsDataString } from "../../../global/data/CjsDataString.js";
import { CjsDataVector4 } from "../../../global/data/CjsDataVector4.js";
import { CjsDataFloat } from "../../../global/data/CjsDataFloat.js";
import { CjsAvatarDataBakeValue } from "./CjsAvatarDataBakeValue.js";
import { CjsAvatarDataAreaConsumer } from "./CjsAvatarDataAreaConsumer.js";
import { CjsAvatarDataAreaBatch } from "./CjsAvatarDataAreaBatch.js";

/**
 * @typedef {import("../../../global/data/CjsDataString.js").CjsDataString} CjsDataString
 * @typedef {import("../../../global/data/CjsDataVector4.js").CjsDataVector4} CjsDataVector4
 * @typedef {import("../../../global/data/CjsDataFloat.js").CjsDataFloat} CjsDataFloat
 * @typedef {import("./CjsAvatarDataBakeValue.js").CjsAvatarDataBakeValue} CjsAvatarDataBakeValue
 * @typedef {import("./CjsAvatarDataAreaConsumer.js").CjsAvatarDataAreaConsumer} CjsAvatarDataAreaConsumer
 * @typedef {import("./CjsAvatarDataAreaBatch.js").CjsAvatarDataAreaBatch} CjsAvatarDataAreaBatch
 */


/**
 * One part type's rules, as data: the paper doll part it serves, where its items are and how the catalogue finds their
 * options, maps and palettes, the colour areas its options paint by default, the build class that makes it, and the
 * targets it bakes into: a `CjsCharacterDataCategory`'s rules with the part's name and category path
 * (`partCategories.json`), its build class and targets, and its part rules (blend, palettes, weight, carrier, shape
 * dependence, palette hints, the archetype, the recipe option, the bare state). An empty rule is no rule.
 *
 * Modelled on: EveSOFDataGenericHullCategory (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:2317-2334)
 * The category rules Carbon holds as data in
 * the generic. Carbon's holds only a category name and a reflection mode, so every other field here is ours.
 */
@meta.define({
    name: "CjsAvatarDataPartType",
    inherit: [ IRoot ],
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
        [ meta.ATTR, "numColorAreas", meta.READWRITE | meta.PERSIST ],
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
        [ meta.ATTR, "nudeSuffix", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "regions", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "channelOperations", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "coverageClear", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "uncovered", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "paletteFallback", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "projectionMode", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bakeEffect", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bakeSize", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bakeClearColor", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bakeVectors", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bakeFloats", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bakeTextures", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bakeDecalTextures", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bakeDecalValues", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bakeDecalFloats", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "consumer", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "areaConsumers", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "areaBatches", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "optionPalette", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "secondaryPaletteFallback", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "paletteMenu", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "paletteLabel", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "optionLabel", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sectionFields", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataPartType extends IRoot
{

    /**
     * How a part type's options are listed (`options`), each value as the data writes it: `type`, each `.type` its
     * items hold; `folder`, each first-level folder of its category; `self`, the category folder alone.
     */
    static Options = { type: "type", folder: "folder", self: "self" };

    /**
     * How an option's maps are found (`maps`; `CjsAvatarDataMgr.GetPartMapData` reads each).
     */
    static Maps = { name: "name", composed: "composed", variation: "variation", accessory: "accessory", catalog: "catalog", garment: "garment" };

    /**
     * Where an option's palettes are (`palettes`; `CjsAvatarDataMgr.GetPartPaletteData` reads each).
     */
    static Palettes = { own: "own", shared: "shared", variant: "variant", folders: "folders", styles: "styles" };

    /**
     * The palette an item takes when none is chosen and no default palette is among its own (`paletteFallback`): its
     * first palette, or its first palette that sets area 1 alone.
     */
    static PaletteFallback = { first: "first", firstArea1: "firstArea1" };

    /**
     * What a part's chosen palettes do when its option changes (`optionPalette`; `CjsAvatarController.SetOption`):
     * `keep`, they stay; `listed`, each stays while the new option lists it, else gives way to the part type's rule
     * (none chosen); `reset`, they give way.
     */
    static OptionPalette = { keep: "keep", listed: "listed", reset: "reset" };

    /**
     * The secondary palette a part takes when its option changes, or a palette edit turns its own colours off, and it has
     * none, or one the option does not offer (`secondaryPaletteFallback`; `CjsAvatarController._GetSecondaryPalette`):
     * `first`, the option's first secondary palette (`CjsAvatarDataMgr.GetSecondaryPaletteListData`).
     */
    static SecondaryPaletteFallback = { first: "first" };

    /**
     * Which of an option's palettes an editor offers, and in what order (`paletteMenu`;
     * `CjsAvatarDataMgr.GetPaletteListData`): `listed`, each as the palettes rule lists it; `swatches`, its area-1
     * swatches where it has any, else every one, by label; `merged`, every option's of the part type, in option order,
     * each palette whose colours equal an earlier one's standing in it.
     */
    static PaletteMenu = { listed: "listed", swatches: "swatches", merged: "merged" };

    /**
     * How an editor labels a palette (`paletteLabel`; `CjsAvatarDataMgr.GetPaletteListData`): `name`, its name;
     * `suffixless`, its name without the area ending its `paletteAreas` entry names; `capitalized`, that with its first
     * letter capital; `words`, its name's words, split at `_`, each capitalised and joined by a space; `folder`, its
     * folder's name and its name, joined by the generic's `paletteLabelSeparator`; `shade`, a `<bloodline>_<shade>`
     * name's bloodline capitalised and the shade's label (`paletteShadeLabels`), so joined, or the label the generic's
     * `paletteNameLabels` give its whole name (`default` is "Neutral"); `selection`, its path below the sex's root and
     * the part type's `selectionRoot`, its extension cut.
     */
    static PaletteLabel = { name: "name", suffixless: "suffixless", capitalized: "capitalized", words: "words", folder: "folder", shade: "shade", selection: "selection" };

    /**
     * How an editor labels an option (`optionLabel`; `CjsAvatarDataMgr.GetOptionListData`): `name`, its name;
     * `bloodline`, an archetype's bloodline head's folder name, its words split at the generic's `optionLabelSeparator`,
     * each capitalised and joined by `optionLabelJoin`.
     */
    static OptionLabel = { name: "name", bloodline: "bloodline" };

    /**
     * Where a part's palette is looked for, in a part type's `paletteOrder`: `provided`, the palette the part names (its
     * path, else its recipe's colour variation); `variant`, the one its `.type`'s colour variant names; `first`, the
     * item's first palette.
     */
    static PaletteOrder = { provided: "provided", variant: "variant", first: "first" };

    /**
     * How a part type's look is composed (`blend`; `CjsAvatarSources.getLayers` switches on it), each value a
     * `Blend` name as the data writes it: `PROJECTION`, a projection's layer; `DECAL`, `COLORIZE`, `MATERIAL`
     * and `MESH`, the layers of its maps.
     */
    static Blend = { DECAL: "DECAL", COLORIZE: "COLORIZE", MATERIAL: "MATERIAL", PROJECTION: "PROJECTION", MESH: "MESH" };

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

    /** How its options are listed (`Options`); empty for no rule. */
    @type.enum("Options")
    @type.string
    options = "";

    /** Raw source categories searched only by an explicitly location-resolved option query. */
    @type.string.array()
    optionSources = [];

    /** Root below the sex folder for location selection identities. */
    @type.string
    selectionRoot = "";

    /**
     * The order an item's palette is chosen in where none is chosen by path (`PaletteOrder`;
     * `CjsAvatarDataMgr._ChoosePalette`): each entry in turn, the first that finds one winning, none if none does; the
     * generic's `defaultPalettes` and the `paletteFallback` are not read. Empty for the default choice. It
     * applies to every option of a part type that lists it.
     */
    @type.string.array()
    paletteOrder = [];

    /** Routed construction occludes: base, or empty for variation-first. */
    @type.string
    occlusionSource = "";

    /** How an option's maps are found (`Maps`); empty for no rule. */
    @type.enum("Maps")
    @type.string
    maps = "";

    /** Where an option's palettes are (`Palettes`); empty for no rule. */
    @type.enum("Palettes")
    @type.string
    palettes = "";

    /**
     * The colour areas an option paints where its metadata states no `numColorAreas`: areas 1 to this count, 0 for
     * none (`CjsAvatarDataMgr.GetOptionColorAreaData`). An option's stated count wins over it.
     */
    @type.int32
    numColorAreas = 3;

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
     * How the part type's look is composed (`Blend`): `DECAL`, `COLORIZE`, `MATERIAL`,
     * `PROJECTION` or `MESH`; empty for a part type that composes nothing (the archetype).
     */
    @type.enum("Blend")
    @type.string
    blend = "";

    /**
     * Where a colourised part type's palette files live: `OWN` (each option's own) or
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

    /**
     * The regions its layers draw into, each the output region (`name`) and the region of the maps drawn there
     * (`value`): the eyes draw their `head` maps into `eyes`, an accessory each map region into its own outputs' region.
     * Empty: each map draws into its own region (the decals).
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    regions = new BlueList();

    /**
     * The operations its maps of a channel draw with, in place of their texture role's own: one layer per entry of the
     * channel (`name`), in order, each drawn with the operation (`value`). Empty: each map's role's operation.
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    channelOperations = new BlueList();

    /**
     * Whether its layers first clear each channel the generic's `coverageClears` names under its diffuse coverage (the
     * garments).
     */
    @type.boolean
    coverageClear = false;

    /**
     * Whether its maps all draw as they are, none through its diffuse coverage, whatever their texture role says (the
     * meshed accessories, whose normal and specular draw uncovered).
     */
    @type.boolean
    uncovered = false;

    /**
     * The palette an item takes when none is chosen and none of the generic's `defaultPalettes` is among its own:
     * `first`, its first palette; `firstArea1`, its first palette that sets area 1 alone (`PaletteFallback`); empty for none.
     */
    @type.enum("PaletteFallback")
    @type.string
    paletteFallback = "";

    /** The projection mode a projected part's projection must have to draw (head tattoos); 0 when it projects none. */
    @type.int32
    projectionMode = 0;

    /** The effect a projected part's projection is baked with (`res:` path); empty when it projects none. */
    @type.path
    bakeEffect = "";

    /** The size, in pixels, of the target a projected part's projection is baked into. */
    @type.vec2
    bakeSize = vec2.create();

    /** The colour the bake target is cleared to before a bake. */
    @type.color
    bakeClearColor = vec4.create();

    /**
     * The bake effect's vector parameters that are not the projection's own, by name.
     * @type {CjsDataVector4[]}
     */
    @type.list("CjsDataVector4")
    bakeVectors = new BlueList();

    /**
     * The bake effect's float parameters that are not the projection's own, by name.
     * @type {CjsDataFloat[]}
     */
    @type.list("CjsDataFloat")
    bakeFloats = new BlueList();

    /**
     * The bake effect's textures that are not the projection's own: the texture path (`value`) by parameter (`name`).
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    bakeTextures = new BlueList();

    /**
     * The bake effect's textures that are the projection's own: the projection's path field (`value`, a
     * `CjsProjectedDecal` member) by parameter (`name`).
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    bakeDecalTextures = new BlueList();

    /**
     * How the projection's fields pack into the bake effect's Vector4 parameters (`CjsAvatarSources.getBake`).
     * @type {CjsAvatarDataBakeValue[]}
     */
    @type.list("CjsAvatarDataBakeValue")
    bakeDecalValues = new BlueList();

    /**
     * The bake effect's float parameters that are a projection field: the field (`value`, a `CjsProjectedDecal` member)
     * by parameter (`name`).
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    bakeDecalFloats = new BlueList();

    /**
     * The consumer group (`CjsAvatarDataBinding.consumer`) a part's built areas join, whose composed maps the binding
     * table binds to them; "" for none.
     */
    @type.string
    consumer = "";

    /**
     * How its built areas join consumer groups by their atlas region and batch type, each area the first row it
     * matches; an area no row matches is not drawn. Empty: every area joins `consumer` (the meshed garments).
     * @type {CjsAvatarDataAreaConsumer[]}
     */
    @type.list("CjsAvatarDataAreaConsumer")
    areaConsumers = new BlueList();

    /**
     * The batch type each built area is drawn in, each area the first row it matches by its effect name and authored
     * batch type; an area no row matches stays in its authored batch. `areaConsumers` route an area by the batch type it
     * is drawn in. Applied to parts read while the `characterAreaBatches` setting is on
     * (`CjsAvatarFactory.characterAreaBatches`). Empty: every area is drawn as its `.black` authors it.
     * @type {CjsAvatarDataAreaBatch[]}
     */
    @type.list("CjsAvatarDataAreaBatch")
    areaBatches = new BlueList();

    /**
     * What the part's chosen palettes do when its option changes (`OptionPalette`); empty for no rule, as `keep`.
     */
    @type.enum("OptionPalette")
    @type.string
    optionPalette = "";

    /**
     * The secondary palette the part takes when its option changes, or a palette edit turns its own colours off, and it
     * has none, or one the option does not offer (`SecondaryPaletteFallback`); empty for none. Ours: for hair, the style's first
     * palette that does not set area 1.
     *
     * Only the controller's doors apply it (`CjsAvatarController.SetOption`, `SetPalette`); a build does not. A part put
     * on a definition without them (`CjsAvatarDefinition.SetPart`, or values holding no secondary palette) keeps none,
     * and the areas a secondary palette sets draw the compose effect's own constants: a hair style's area 2 comes out
     * green, `colorizedblit`'s Color2. Set hair and eye shadow through the controller (`LoadOptionData`, `SetOption`,
     * `SetEnabled`); saved characters carry their secondary palettes.
     */
    @type.enum("SecondaryPaletteFallback")
    @type.string
    secondaryPaletteFallback = "";

    /**
     * Which of an option's palettes an editor offers (`PaletteMenu`); empty for none.
     */
    @type.enum("PaletteMenu")
    @type.string
    paletteMenu = "";

    /**
     * How an editor labels the part type's palettes (`PaletteLabel`); empty for `name`.
     */
    @type.enum("PaletteLabel")
    @type.string
    paletteLabel = "";

    /**
     * How an editor labels the part type's options (`OptionLabel`); empty for `name`.
     */
    @type.enum("OptionLabel")
    @type.string
    optionLabel = "";

    /**
     * The fields its editor section shows, in order, each a name of the generic's `sectionFields`
     * (`CjsAvatarFactory.GetSectionData`); empty for the generic's `defaultSectionFields`.
     */
    @type.string.array()
    sectionFields = [];

}
