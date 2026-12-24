import { meta, type } from "#schema";
import { CjsAvatarNextPartData } from "./CjsAvatarNextPartData.js";
import { Part } from "./part.js";
import { CjsAvatarNextDataBinding } from "./CjsAvatarNextDataBinding.js";
import { CjsAvatarNextPartDataAreaRule } from "./CjsAvatarNextPartDataAreaRule.js";
import { CjsAvatarNextDataMeshDependant } from "./CjsAvatarNextDataMeshDependant.js";
import { CjsDataString } from "../../../global/data/CjsDataString.js";
import { CjsDataVector4 } from "../../../global/data/CjsDataVector4.js";
import { CjsAvatarNextPartDataEffectSwap } from "./CjsAvatarNextPartDataEffectSwap.js";
import "./CjsAvatarNextPartDataTopMiddleItem.js";

/** The top middle Set: what is true of every top middle option, and its options.
 * Modelled on: EveSOFDataHullPlaneSet (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:700-730)
 */
@meta.define({
    name: "CjsAvatarNextPartDataTopMiddle",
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
        [ meta.ATTR, "drape", meta.READ ],
        [ meta.ATTR, "exclusiveWith", meta.READ ],
        [ meta.ATTR, "tuckDependant", meta.READ ]
    ]
})
export class CjsAvatarNextPartDataTopMiddle extends CjsAvatarNextPartData
{
    /** The stable part identifier assigned by this catalogue. */
    part = Part.TOP_MIDDLE;
    /** The type's folder below a sex's paper doll root (`bottomouter`, `accessories/glasses`). */
    folder = "topmiddle";
    /** The registered item class built by Create. */
    itemClass = "CjsAvatarNextPartDataTopMiddleItem";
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

    /** The drape mesh it draws with its own diffuse, its version picked by the part's tuck state. */
    @type.object.embed("CjsAvatarNextDataMeshDependant")
    drape = Object.assign(new CjsAvatarNextDataMeshDependant(), {
        path: "dependants/drape/standard",
        state: CjsAvatarNextDataMeshDependant.DependantState.TUCK,
        diffuseWidth: 2048,
        diffuseHeight: 2048,
        effects: [
            Object.assign(new CjsAvatarNextPartDataEffectSwap(), {
                effect: "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdfdoublelinear.fx",
                replacement: "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double.fx"
            })
        ],
        areaRules: [
            Object.assign(new CjsAvatarNextPartDataAreaRule(), {
                shader: "skinnedavatarbrdfdoublelinear.fx",
                batches: [],
                regions: [],
                parameters: [
                    Object.assign(new CjsDataVector4(), { name: "TransformUV0", value: [ 0, 0, 1, 1 ] }),
                    Object.assign(new CjsDataVector4(), { name: "DecalClip", value: [ 1, 0, 0, 0 ] })
                ]
            })
        ],
        outputBindings: [
            Object.assign(new CjsAvatarNextDataBinding(), {
                consumer: "dependants/drape/standard",
                parameter: "DiffuseMap",
                output: "drapeDiffuse"
            }),
            Object.assign(new CjsAvatarNextDataBinding(), {
                consumer: "dependants/drape/standard",
                parameter: "NormalMap",
                output: "surfaceBodyNormal"
            }),
            Object.assign(new CjsAvatarNextDataBinding(), {
                consumer: "dependants/drape/standard",
                parameter: "SpecularMap",
                output: "surfaceBodySpecular"
            })
        ]
    });

    /** The types it is not worn with (the one switched on last stays). */
    @type.uint32.array()
    exclusiveWith = [ Part.TOP_OUTER ];

    /** The dependant folder whose versions are its tuck states (the game's location table). */
    @type.string
    tuckDependant = "dependants/drape";
}
