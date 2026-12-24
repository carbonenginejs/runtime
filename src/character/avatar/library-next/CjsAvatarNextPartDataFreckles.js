import { meta, type } from "#schema";
import { CjsAvatarNextPartData } from "./CjsAvatarNextPartData.js";
import { Part } from "./part.js";
import "./CjsAvatarNextPartDataFrecklesItem.js";

/** The freckles Set: what is true of every freckles option, and its options.
 * Modelled on: EveSOFDataHullPlaneSet (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:700-730)
 */
@meta.define({
    name: "CjsAvatarNextPartDataFreckles",
    chainTo: CjsAvatarNextPartData,
    members: [
        [ meta.ATTR, "blend", meta.READ ],
        [ meta.ATTR, "nudeSuffix", meta.READ ],
        [ meta.ATTR, "optionPalette", meta.READ ]
    ]
})
export class CjsAvatarNextPartDataFreckles extends CjsAvatarNextPartData
{
    /** The stable part identifier assigned by this catalogue. */
    part = Part.FRECKLES;
    /** The type's folder below a sex's paper doll root (`bottomouter`, `accessories/glasses`). */
    folder = "makeup/freckles";
    /** The registered item class built by Create. */
    itemClass = "CjsAvatarNextPartDataFrecklesItem";
    /** The colour areas an option paints where its metadata states none: areas 1 to this count, 0 for none. */
    numColorAreas = 0;
    /** How a part of this type is built (a build class's registered name). */
    buildClass = "CjsAvatarBuildLayer";
    /** The composed targets its bake layers draw into, a mask of `Target` flags; 0 for none. */
    targets = CjsAvatarNextPartData.Target.HEAD | CjsAvatarNextPartData.Target.BODY;
    /** How its options are listed. */
    options = CjsAvatarNextPartData.Options.TYPE;
    /** How an option's maps are found, or "" for none. */
    maps = CjsAvatarNextPartData.Maps.NAME;
    /** Where an option's palettes are, or "" for none. */
    palettes = CjsAvatarNextPartData.Palettes.OWN;

    /** How its look is composed. */
    @type.enum("CjsAvatarNextPartData.Blend")
    @type.string
    blend = CjsAvatarNextPartData.Blend.DECAL;

    /** The map-name suffix of a part's bare state. */
    @type.string
    nudeSuffix = "_nude";

    /** What a chosen palette does when the option changes. */
    @type.enum("CjsAvatarNextPartData.OptionPalette")
    @type.string
    optionPalette = CjsAvatarNextPartData.OptionPalette.LISTED;
}
