import { meta, type } from "#schema";
import { CjsAvatarNextPartData } from "./CjsAvatarNextPartData.js";
import { Part } from "./part.js";
import { CjsAvatarNextDataAreaConsumer } from "./CjsAvatarNextDataAreaConsumer.js";
import { CjsAvatarNextDataBinding } from "./CjsAvatarNextDataBinding.js";
import { CjsAvatarNextPartDataRegionSize } from "./CjsAvatarNextPartDataRegionSize.js";
import { CjsDataString } from "../../../global/data/CjsDataString.js";
import { CjsAvatarNextPartDataEffectSwap } from "./CjsAvatarNextPartDataEffectSwap.js";
import "./CjsAvatarNextPartDataNoseItem.js";

/** The nose Set: what is true of every nose option, and its options.
 * Modelled on: EveSOFDataHullPlaneSet (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:700-730)
 */
@meta.define({
    name: "CjsAvatarNextPartDataNose",
    chainTo: CjsAvatarNextPartData,
    members: [
        [ meta.ATTR, "blend", meta.READ ],
        [ meta.ATTR, "uncovered", meta.READ ],
        [ meta.ATTR, "regions", meta.READ ],
        [ meta.ATTR, "areaConsumers", meta.READ ],
        [ meta.ATTR, "nudeSuffix", meta.READ ],
        [ meta.ATTR, "optionPalette", meta.READ ],
        [ meta.ATTR, "optionSources", meta.READ ],
        [ meta.ATTR, "selectionRoot", meta.READ ],
        [ meta.ATTR, "paletteOrder", meta.READ ],
        [ meta.ATTR, "occlusionSource", meta.READ ],
        [ meta.ATTR, "partFailure", meta.READ ],
        [ meta.ATTR, "requiresModel", meta.READ ],
        [ meta.ATTR, "skipPatternedPalettes", meta.READ ],
        [ meta.ATTR, "effects", meta.READ ],
        [ meta.ATTR, "regionSizes", meta.READ ],
        [ meta.ATTR, "outputBindings", meta.READ ]
    ]
})
export class CjsAvatarNextPartDataNose extends CjsAvatarNextPartData
{
    /** The stable part identifier assigned by this catalogue. */
    part = Part.NOSE;
    /** The type's folder below a sex's paper doll root (`bottomouter`, `accessories/glasses`). */
    folder = "accessories/nose";
    /** The registered item class built by Create. */
    itemClass = "CjsAvatarNextPartDataNoseItem";
    /** How a part of this type is built (a build class's registered name). */
    buildClass = "CjsAvatarBuildGarment";
    /** The composed targets its bake layers draw into, a mask of `Target` flags; 0 for none. */
    targets = CjsAvatarNextPartData.Target.HEAD;
    /** How its options are listed. */
    options = CjsAvatarNextPartData.Options.TYPE;
    /** How an option's maps are found, or "" for none. */
    maps = CjsAvatarNextPartData.Maps.ACCESSORY;
    /** Where an option's palettes are, or "" for none. */
    palettes = CjsAvatarNextPartData.Palettes.FOLDERS;

    /** How its look is composed. */
    @type.enum("CjsAvatarNextPartData.Blend")
    @type.string
    blend = CjsAvatarNextPartData.Blend.MESH;

    /** Whether nothing worn covers it (no cover data applies). */
    @type.boolean
    uncovered = true;

    /** The atlas regions its layers draw into, as { name: output region, value: texture region }. */
    @type.list("CjsDataString")
    regions = [
        Object.assign(new CjsDataString(), { name: "noseBody", value: "body" }),
        Object.assign(new CjsDataString(), { name: "noseHead", value: "head" }),
        Object.assign(new CjsDataString(), { name: "noseHair", value: "hair" }),
        Object.assign(new CjsDataString(), { name: "noseAcc", value: "acc" })
    ];

    /** The output binding per atlas region of its model's areas. */
    @type.list("CjsAvatarNextDataAreaConsumer")
    areaConsumers = [
        Object.assign(new CjsAvatarNextDataAreaConsumer(), { region: "body", consumer: "noseBody" }),
        Object.assign(new CjsAvatarNextDataAreaConsumer(), { region: "head", consumer: "noseHead" }),
        Object.assign(new CjsAvatarNextDataAreaConsumer(), { region: "hair", consumer: "noseHair" }),
        Object.assign(new CjsAvatarNextDataAreaConsumer(), { region: "acc", consumer: "noseAcc" })
    ];

    /** The map-name suffix of a part's bare state. */
    @type.string
    nudeSuffix = "_nude";

    /** What a chosen palette does when the option changes. */
    @type.enum("CjsAvatarNextPartData.OptionPalette")
    @type.string
    optionPalette = CjsAvatarNextPartData.OptionPalette.RESET;

    /** The locations an option query searches (a `.type` may name another location's folder). */
    @type.uint32.array()
    optionSources = [
        Part.GLASSES,
        Part.EARS_LOW,
        Part.EARS_HIGH,
        Part.NOSE,
        Part.LIPS,
        Part.CHIN,
        Part.BROW,
        Part.MASK,
        Part.EARS,
        Part.PIERCINGS
    ];

    /** The root below the sex folder of its selection names. */
    @type.string
    selectionRoot = "accessories/";

    /** The order a part's palette is chosen in. */
    @type.string.array()
    paletteOrder = [
        CjsAvatarNextPartData.PaletteOrder.PROVIDED,
        CjsAvatarNextPartData.PaletteOrder.VARIANT,
        CjsAvatarNextPartData.PaletteOrder.FIRST
    ];

    /** Which metadata its occludes come from. */
    @type.enum("CjsAvatarNextPartData.OcclusionSource")
    @type.string
    occlusionSource = CjsAvatarNextPartData.OcclusionSource.BASE;

    /** What a part that fails to prepare does. */
    @type.enum("CjsAvatarNextPartData.PartFailure")
    @type.string
    partFailure = CjsAvatarNextPartData.PartFailure.SKIP;

    /** Whether an option is offered only when its part ships a model. */
    @type.boolean
    requiresModel = true;

    /** Whether a patterned palette is left out (nothing composes its pattern here yet). */
    @type.boolean
    skipPatternedPalettes = true;

    /** The effect swaps its model's areas take: each authored effect and the one it is swapped for. */
    @type.list("CjsAvatarNextPartDataEffectSwap")
    effects = [
        Object.assign(new CjsAvatarNextPartDataEffectSwap(), {
            effect: "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdfdoublelinear.fx",
            replacement: "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double.fx"
        })
    ];

    /** The private output size per atlas region. */
    @type.list("CjsAvatarNextPartDataRegionSize")
    regionSizes = [
        Object.assign(new CjsAvatarNextPartDataRegionSize(), { region: "body", width: 512, height: 1024 }),
        Object.assign(new CjsAvatarNextPartDataRegionSize(), { region: "head", width: 1024, height: 512 }),
        Object.assign(new CjsAvatarNextPartDataRegionSize(), { region: "hair", width: 512, height: 512 }),
        Object.assign(new CjsAvatarNextPartDataRegionSize(), { region: "acc", width: 512, height: 512 })
    ];

    /** The outputs its consumers' effect parameters are bound to. */
    @type.list("CjsAvatarNextDataBinding")
    outputBindings = [
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "noseBody",
            parameter: "DiffuseMap",
            output: "noseBodyDiffuse"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "noseBody",
            parameter: "NormalMap",
            output: "noseBodyNormal"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "noseBody",
            parameter: "SpecularMap",
            output: "noseBodySpecular"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "noseHead",
            parameter: "DiffuseMap",
            output: "noseHeadDiffuse"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "noseHead",
            parameter: "NormalMap",
            output: "noseHeadNormal"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "noseHead",
            parameter: "SpecularMap",
            output: "noseHeadSpecular"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "noseHair",
            parameter: "DiffuseMap",
            output: "noseHairDiffuse"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "noseHair",
            parameter: "NormalMap",
            output: "noseHairNormal"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "noseHair",
            parameter: "SpecularMap",
            output: "noseHairSpecular"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "noseAcc",
            parameter: "DiffuseMap",
            output: "noseAccDiffuse"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "noseAcc",
            parameter: "NormalMap",
            output: "noseAccNormal"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "noseAcc",
            parameter: "SpecularMap",
            output: "noseAccSpecular"
        })
    ];
}
