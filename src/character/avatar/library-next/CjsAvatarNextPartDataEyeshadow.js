import { meta, type } from "#schema";
import { CjsAvatarNextPartData } from "./CjsAvatarNextPartData.js";
import { Part } from "./part.js";
import { CjsDataString } from "../../../global/data/CjsDataString.js";
import "./CjsAvatarNextPartDataEyeshadowItem.js";

/** The eyeshadow Set: what is true of every eyeshadow option, and its options.
 * Modelled on: EveSOFDataHullPlaneSet (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:700-730)
 */
@meta.define({
    name: "CjsAvatarNextPartDataEyeshadow",
    chainTo: CjsAvatarNextPartData,
    members: [
        [ meta.ATTR, "blend", meta.READ ],
        [ meta.ATTR, "weighted", meta.READ ],
        [ meta.ATTR, "paperDollPalettes", meta.READ ],
        [ meta.ATTR, "secondaryPalettes", meta.READ ],
        [ meta.ATTR, "nudeSuffix", meta.READ ],
        [ meta.ATTR, "regions", meta.READ ],
        [ meta.ATTR, "defaultColors", meta.READ ],
        [ meta.ATTR, "optionPalette", meta.READ ]
    ]
})
export class CjsAvatarNextPartDataEyeshadow extends CjsAvatarNextPartData
{
    /** The stable part identifier assigned by this catalogue. */
    part = Part.EYESHADOW;
    /** The type's folder below a sex's paper doll root (`bottomouter`, `accessories/glasses`). */
    folder = "makeup/eyeshadow";
    /** The registered item class built by Create. */
    itemClass = "CjsAvatarNextPartDataEyeshadowItem";
    /** The colour areas an option paints where its metadata states none: areas 1 to this count, 0 for none. */
    numColorAreas = 2;
    /** How a part of this type is built (a build class's registered name). */
    buildClass = "CjsAvatarBuildLayer";
    /** The composed targets its bake layers draw into, a mask of `Target` flags; 0 for none. */
    targets = CjsAvatarNextPartData.Target.HEAD;
    /** How its options are listed. */
    options = CjsAvatarNextPartData.Options.TYPE;
    /** How an option's maps are found, or "" for none. */
    maps = CjsAvatarNextPartData.Maps.COMPOSED;
    /** Where an option's palettes are, or "" for none. */
    palettes = CjsAvatarNextPartData.Palettes.OWN;

    /** How its look is composed. */
    @type.enum("CjsAvatarNextPartData.Blend")
    @type.string
    blend = CjsAvatarNextPartData.Blend.COLORIZE;

    /** Whether a part draws at a weight the recipe sets. */
    @type.boolean
    weighted = true;

    /** Where its palette files live. */
    @type.enum("CjsAvatarNextPartData.PaperDollPalettes")
    @type.string
    paperDollPalettes = CjsAvatarNextPartData.PaperDollPalettes.OWN;

    /** Whether it has a secondary palette (areas 2 and 3). */
    @type.boolean
    secondaryPalettes = true;

    /** The map-name suffix of a part's bare state. */
    @type.string
    nudeSuffix = "_nude";

    /** The atlas regions its layers draw into, as { name: output region, value: texture region }. */
    @type.list("CjsDataString")
    regions = [ Object.assign(new CjsDataString(), { name: "head", value: "head" }) ];

    /** The colours of areas 1 to 3 for an option that takes no palette. */
    @type.array("vec4")
    defaultColors = [ [ 0.5, 0.5, 0.5, 1 ], [ 0.5, 0.5, 0.5, 1 ], [ 0.5, 0.5, 0.5, 1 ] ];

    /** What a chosen palette does when the option changes. */
    @type.enum("CjsAvatarNextPartData.OptionPalette")
    @type.string
    optionPalette = CjsAvatarNextPartData.OptionPalette.LISTED;
}
