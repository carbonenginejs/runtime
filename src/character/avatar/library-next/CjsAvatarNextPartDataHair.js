import { meta, type } from "#schema";
import { CjsAvatarNextPartData } from "./CjsAvatarNextPartData.js";
import { Part } from "./part.js";
import { CjsAvatarNextDataAreaBatch } from "./CjsAvatarNextDataAreaBatch.js";
import { CjsAvatarNextDataAreaConsumer } from "./CjsAvatarNextDataAreaConsumer.js";
import { CjsAvatarNextDataBinding } from "./CjsAvatarNextDataBinding.js";
import { CjsAvatarNextPartDataAreaRule } from "./CjsAvatarNextPartDataAreaRule.js";
import { CjsDataString } from "../../../global/data/CjsDataString.js";
import { CjsDataVector4 } from "../../../global/data/CjsDataVector4.js";
import { CjsAvatarNextDataString } from "./CjsAvatarNextDataString.js";
import { CjsAvatarNextPartDataEffectSwap } from "./CjsAvatarNextPartDataEffectSwap.js";
import "./CjsAvatarNextPartDataHairItem.js";

/** The hair Set: what is true of every hair option, and its options.
 * Modelled on: EveSOFDataHullPlaneSet (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:700-730)
 */
@meta.define({
    name: "CjsAvatarNextPartDataHair",
    chainTo: CjsAvatarNextPartData,
    members: [
        [ meta.ATTR, "blend", meta.READ ],
        [ meta.ATTR, "secondaryPalettes", meta.READ ],
        [ meta.ATTR, "nudeSuffix", meta.READ ],
        [ meta.ATTR, "regions", meta.READ ],
        [ meta.ATTR, "areaConsumers", meta.READ ],
        [ meta.ATTR, "areaBatches", meta.READ ],
        [ meta.ATTR, "paletteFallback", meta.READ ],
        [ meta.ATTR, "optionPalette", meta.READ ],
        [ meta.ATTR, "secondaryPaletteFallback", meta.READ ],
        [ meta.ATTR, "effects", meta.READ ],
        [ meta.ATTR, "primaryArea", meta.READ ],
        [ meta.ATTR, "targetWidth", meta.READ ],
        [ meta.ATTR, "targetHeight", meta.READ ],
        [ meta.ATTR, "scalpTargetWidth", meta.READ ],
        [ meta.ATTR, "scalpTargetHeight", meta.READ ],
        [ meta.ATTR, "areaRules", meta.READ ],
        [ meta.ATTR, "outputBindings", meta.READ ]
    ]
})
export class CjsAvatarNextPartDataHair extends CjsAvatarNextPartData
{
    /**
     * The secondary palette a part takes when the option offers none. Used by `secondaryPaletteFallback`.
     * - `FIRST` ("first"): the option's first secondary palette.
     */
    static SecondaryPaletteFallback = Object.freeze({ FIRST: "first" });

    /** The stable part identifier assigned by this catalogue. */
    part = Part.HAIR;
    /** The type's folder below a sex's paper doll root (`bottomouter`, `accessories/glasses`). */
    folder = "hair";
    /** The registered item class built by Create. */
    itemClass = "CjsAvatarNextPartDataHairItem";
    /** The colour areas an option paints where its metadata states none: areas 1 to this count, 0 for none. */
    numColorAreas = 2;
    /** How a part of this type is built (a build class's registered name). */
    buildClass = "CjsAvatarBuildHair";
    /** The composed targets its bake layers draw into, a mask of `Target` flags; 0 for none. */
    targets = CjsAvatarNextPartData.Target.HEAD | CjsAvatarNextPartData.Target.SURFACE;
    /** How its options are listed. */
    options = CjsAvatarNextPartData.Options.TYPE;
    /** How an option's maps are found, or "" for none. */
    maps = CjsAvatarNextPartData.Maps.VARIATION;
    /** Where an option's palettes are, or "" for none. */
    palettes = CjsAvatarNextPartData.Palettes.VARIANT;

    /** How its look is composed. */
    @type.enum("CjsAvatarNextPartData.Blend")
    @type.string
    blend = CjsAvatarNextPartData.Blend.MATERIAL;

    /** Whether it has a secondary palette (areas 2 and 3). */
    @type.boolean
    secondaryPalettes = true;

    /** The map-name suffix of a part's bare state. */
    @type.string
    nudeSuffix = "_nude";

    /** The atlas regions its layers draw into, as { name: output region, value: texture region }. */
    @type.list("CjsDataString")
    regions = [
        Object.assign(new CjsDataString(), { name: "head", value: "head" }),
        Object.assign(new CjsDataString(), { name: "hair", value: "hair" })
    ];

    /** The output binding per atlas region of its model's areas. */
    @type.list("CjsAvatarNextDataAreaConsumer")
    areaConsumers = [
        Object.assign(new CjsAvatarNextDataAreaConsumer(), { region: "hair", consumer: "hair" }),
        Object.assign(new CjsAvatarNextDataAreaConsumer(), { region: "body", consumer: "hair" }),
        Object.assign(new CjsAvatarNextDataAreaConsumer(), { region: "acc", consumer: "hair" }),
        Object.assign(new CjsAvatarNextDataAreaConsumer(), {
            region: "head",
            batchType: "TRIBATCHTYPE_OPAQUE",
            consumer: "hairHead"
        }),
        Object.assign(new CjsAvatarNextDataAreaConsumer(), { region: "head", consumer: "hairScalp" })
    ];

    /** The batch type an area of a matching effect draws in. */
    @type.list("CjsAvatarNextDataAreaBatch")
    areaBatches = [
        Object.assign(new CjsAvatarNextDataAreaBatch(), {
            effect: "^hairshader_",
            drawBatchType: "TRIBATCHTYPE_TRANSPARENT"
        })
    ];

    /** The palette an item takes when none is chosen. */
    @type.enum("CjsAvatarNextPartData.PaletteFallback")
    @type.string
    paletteFallback = CjsAvatarNextPartData.PaletteFallback.FIRST_AREA1;

    /** What a chosen palette does when the option changes. */
    @type.enum("CjsAvatarNextPartData.OptionPalette")
    @type.string
    optionPalette = CjsAvatarNextPartData.OptionPalette.LISTED;

    /** The secondary palette it takes when the option offers none. */
    @type.enum("CjsAvatarNextPartDataHair.SecondaryPaletteFallback")
    @type.string
    secondaryPaletteFallback = CjsAvatarNextPartDataHair.SecondaryPaletteFallback.FIRST;

    /** The effect swaps its model's areas take: each authored effect and the one it is swapped for. */
    @type.list("CjsAvatarNextPartDataEffectSwap")
    effects = [
        Object.assign(new CjsAvatarNextPartDataEffectSwap(), {
            effect: "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdfdoublelinear.fx",
            replacement: "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double.fx"
        })
    ];

    /** The colour area of its primary palette. */
    @type.int32
    primaryArea = 1;

    /** The width, in pixels, of its private hair outputs. */
    @type.uint32
    targetWidth = 1024;

    /** The height, in pixels, of its private hair outputs. */
    @type.uint32
    targetHeight = 1024;

    /** The width, in pixels, of its scalp output. */
    @type.uint32
    scalpTargetWidth = 2048;

    /** The height, in pixels, of its scalp output. */
    @type.uint32
    scalpTargetHeight = 1024;

    /** The parameters its models' areas take, by shader, batch and atlas region. */
    @type.list("CjsAvatarNextPartDataAreaRule")
    areaRules = [
        Object.assign(new CjsAvatarNextPartDataAreaRule(), {
            shader: "skinnedavatarbrdf.fx",
            batches: [],
            regions: [
                Object.assign(new CjsAvatarNextDataString(), { str: "hair" }),
                Object.assign(new CjsAvatarNextDataString(), { str: "body" })
            ],
            parameters: [ Object.assign(new CjsDataVector4(), { name: "DecalClip", value: [ 1, 0, 0, 0 ] }) ]
        }),
        Object.assign(new CjsAvatarNextPartDataAreaRule(), {
            shader: "skinnedavatarbrdflinear.fx",
            batches: [],
            regions: [
                Object.assign(new CjsAvatarNextDataString(), { str: "hair" }),
                Object.assign(new CjsAvatarNextDataString(), { str: "body" })
            ],
            parameters: [ Object.assign(new CjsDataVector4(), { name: "DecalClip", value: [ 1, 0, 0, 0 ] }) ]
        }),
        Object.assign(new CjsAvatarNextPartDataAreaRule(), {
            shader: "skinnedavatarbrdfdoublelinear.fx",
            batches: [],
            regions: [
                Object.assign(new CjsAvatarNextDataString(), { str: "hair" }),
                Object.assign(new CjsAvatarNextDataString(), { str: "body" })
            ],
            parameters: [ Object.assign(new CjsDataVector4(), { name: "DecalClip", value: [ 1, 0, 0, 0 ] }) ]
        }),
        Object.assign(new CjsAvatarNextPartDataAreaRule(), {
            shader: "glassshader.fx",
            batches: [],
            regions: [ Object.assign(new CjsAvatarNextDataString(), { str: "acc" }) ],
            parameters: [ Object.assign(new CjsDataVector4(), { name: "TransformUV0", value: [ 0, 0, 1, 1 ] }) ]
        })
    ];

    /** The outputs its consumers' effect parameters are bound to. */
    @type.list("CjsAvatarNextDataBinding")
    outputBindings = [
        Object.assign(new CjsAvatarNextDataBinding(), { consumer: "hair", parameter: "DiffuseMap", output: "hairDiffuse" }),
        Object.assign(new CjsAvatarNextDataBinding(), { consumer: "hair", parameter: "NormalMap", output: "hairNormal" }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "hair",
            parameter: "SpecularMap",
            output: "hairSpecular"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "hairHead",
            parameter: "DiffuseMap",
            output: "headDiffuse"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "hairHead",
            parameter: "NormalMap",
            output: "surfaceHeadNormal"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "hairHead",
            parameter: "SpecularMap",
            output: "surfaceHeadSpecular"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "hairScalp",
            parameter: "DiffuseMap",
            output: "hairScalp"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "hairScalp",
            parameter: "NormalMap",
            output: "surfaceHeadNormal"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "hairScalp",
            parameter: "SpecularMap",
            output: "surfaceHeadSpecular"
        })
    ];
}
