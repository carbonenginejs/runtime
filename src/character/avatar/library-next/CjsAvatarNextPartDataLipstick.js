import { meta, type } from "#schema";
import { CjsAvatarNextPartData } from "./CjsAvatarNextPartData.js";
import { Part } from "./part.js";
import { CjsDataString } from "../../../global/data/CjsDataString.js";
import "./CjsAvatarNextPartDataLipstickItem.js";

/** The lipstick Set: what is true of every lipstick option, and its options.
 * Modelled on: EveSOFDataHullPlaneSet (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:700-730)
 */
@meta.define({
    name: "CjsAvatarNextPartDataLipstick",
    chainTo: CjsAvatarNextPartData,
    members: [
        [ meta.ATTR, "blend", meta.READ ],
        [ meta.ATTR, "paperDollPalettes", meta.READ ],
        [ meta.ATTR, "paletteSpecular", meta.READ ],
        [ meta.ATTR, "nudeSuffix", meta.READ ],
        [ meta.ATTR, "regions", meta.READ ],
        [ meta.ATTR, "defaultColors", meta.READ ],
        [ meta.ATTR, "channelOperations", meta.READ ],
        [ meta.ATTR, "optionPalette", meta.READ ]
    ]
})
export class CjsAvatarNextPartDataLipstick extends CjsAvatarNextPartData
{
    /** The stable part identifier assigned by this catalogue. */
    part = Part.LIPSTICK;
    /** The type's folder below a sex's paper doll root (`bottomouter`, `accessories/glasses`). */
    folder = "makeup/lipstick";
    /** The registered item class built by Create. */
    itemClass = "CjsAvatarNextPartDataLipstickItem";
    /** The colour areas an option paints where its metadata states none: areas 1 to this count, 0 for none. */
    numColorAreas = 2;
    /** How a part of this type is built (a build class's registered name). */
    buildClass = "CjsAvatarBuildLayer";
    /** The composed targets its bake layers draw into, a mask of `Target` flags; 0 for none. */
    targets = CjsAvatarNextPartData.Target.HEAD | CjsAvatarNextPartData.Target.SURFACE;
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

    /** Where its palette files live. */
    @type.enum("CjsAvatarNextPartData.PaperDollPalettes")
    @type.string
    paperDollPalettes = CjsAvatarNextPartData.PaperDollPalettes.OWN;

    /** Whether a palette also carries the specular colours its surface target reads. */
    @type.boolean
    paletteSpecular = true;

    /** The map-name suffix of a part's bare state. */
    @type.string
    nudeSuffix = "_nude";

    /** The atlas regions its layers draw into, as { name: output region, value: texture region }. */
    @type.list("CjsDataString")
    regions = [ Object.assign(new CjsDataString(), { name: "head", value: "head" }) ];

    /** The colours of areas 1 to 3 for an option that takes no palette. */
    @type.array("vec4")
    defaultColors = [ [ 0.5, 0.5, 0.5, 1 ], [ 0.5, 0.5, 0.5, 1 ], [ 0.5, 0.5, 0.5, 1 ] ];

    /** The composition operation per map channel, replacing the role's default. */
    @type.list("CjsDataString")
    channelOperations = [
        Object.assign(new CjsDataString(), { name: "SpecularMap", value: "ColorizedMasked" }),
        Object.assign(new CjsDataString(), { name: "SpecularMap", value: "BlitIntoAlphaWithZones" })
    ];

    /** What a chosen palette does when the option changes. */
    @type.enum("CjsAvatarNextPartData.OptionPalette")
    @type.string
    optionPalette = CjsAvatarNextPartData.OptionPalette.LISTED;
}
