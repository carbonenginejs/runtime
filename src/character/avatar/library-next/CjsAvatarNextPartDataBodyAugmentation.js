import { meta, type } from "#schema";
import { CjsAvatarNextPartData } from "./CjsAvatarNextPartData.js";
import { Part } from "./part.js";
import { CjsDataString } from "../../../global/data/CjsDataString.js";
import "./CjsAvatarNextPartDataBodyAugmentationItem.js";

/** The body augmentation Set: what is true of every body augmentation option, and its options.
 * Modelled on: EveSOFDataHullPlaneSet (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:700-730)
 */
@meta.define({
    name: "CjsAvatarNextPartDataBodyAugmentation",
    chainTo: CjsAvatarNextPartData,
    members: [
        [ meta.ATTR, "blend", meta.READ ],
        [ meta.ATTR, "paperDollPalettes", meta.READ ],
        [ meta.ATTR, "recipeOption", meta.READ ],
        [ meta.ATTR, "nudeSuffix", meta.READ ],
        [ meta.ATTR, "regions", meta.READ ],
        [ meta.ATTR, "coverageClear", meta.READ ],
        [ meta.ATTR, "paletteFallback", meta.READ ],
        [ meta.ATTR, "optionPalette", meta.READ ],
        [ meta.ATTR, "coversApply", meta.READ ]
    ]
})
export class CjsAvatarNextPartDataBodyAugmentation extends CjsAvatarNextPartData
{
    /** The stable part identifier assigned by this catalogue. */
    part = Part.BODY_AUGMENTATION;
    /** The type's folder below a sex's paper doll root (`bottomouter`, `accessories/glasses`). */
    folder = "makeup/bodyaugmentations";
    /** The registered item class built by Create. */
    itemClass = "CjsAvatarNextPartDataBodyAugmentationItem";
    /** How a part of this type is built (a build class's registered name). */
    buildClass = "CjsAvatarBuildLayer";
    /** The composed targets its bake layers draw into, a mask of `Target` flags; 0 for none. */
    targets = CjsAvatarNextPartData.Target.BODY | CjsAvatarNextPartData.Target.SURFACE;
    /** How its options are listed. */
    options = CjsAvatarNextPartData.Options.TYPE;
    /** How an option's maps are found, or "" for none. */
    maps = CjsAvatarNextPartData.Maps.GARMENT;
    /** Where an option's palettes are, or "" for none. */
    palettes = CjsAvatarNextPartData.Palettes.OWN;

    /** How its look is composed. */
    @type.enum("CjsAvatarNextPartData.Blend")
    @type.string
    blend = CjsAvatarNextPartData.Blend.MATERIAL;

    /** Where its palette files live. */
    @type.enum("CjsAvatarNextPartData.PaperDollPalettes")
    @type.string
    paperDollPalettes = CjsAvatarNextPartData.PaperDollPalettes.OWN;

    /** Whether a recipe entry names its option (rather than only a palette). */
    @type.boolean
    recipeOption = true;

    /** The map-name suffix of a part's bare state. */
    @type.string
    nudeSuffix = "_nude";

    /** The atlas regions its layers draw into, as { name: output region, value: texture region }. */
    @type.list("CjsDataString")
    regions = [ Object.assign(new CjsDataString(), { name: "body", value: "body" }) ];

    /** Whether its normal and specular are cleared under its diffuse coverage before it draws. */
    @type.boolean
    coverageClear = true;

    /** The palette an item takes when none is chosen. */
    @type.enum("CjsAvatarNextPartData.PaletteFallback")
    @type.string
    paletteFallback = CjsAvatarNextPartData.PaletteFallback.FIRST;

    /** What a chosen palette does when the option changes. */
    @type.enum("CjsAvatarNextPartData.OptionPalette")
    @type.string
    optionPalette = CjsAvatarNextPartData.OptionPalette.RESET;

    /** Whether its options' covers take anything off. */
    @type.boolean
    coversApply = false;
}
