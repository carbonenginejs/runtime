import { meta, type } from "#schema";
import { CjsAvatarNextPartData } from "./CjsAvatarNextPartData.js";
import { Part } from "./part.js";
import { CjsAvatarNextDataAreaConsumer } from "./CjsAvatarNextDataAreaConsumer.js";
import { CjsAvatarNextDataBinding } from "./CjsAvatarNextDataBinding.js";
import { CjsAvatarNextPartDataRegionSize } from "./CjsAvatarNextPartDataRegionSize.js";
import { CjsDataString } from "../../../global/data/CjsDataString.js";
import { CjsAvatarNextPartDataEffectSwap } from "./CjsAvatarNextPartDataEffectSwap.js";
import "./CjsAvatarNextPartDataEarsHighItem.js";

/** The ears high Set: what is true of every ears high option, and its options.
 * Modelled on: EveSOFDataHullPlaneSet (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:700-730)
 */
@meta.define({
    name: "CjsAvatarNextPartDataEarsHigh",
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
export class CjsAvatarNextPartDataEarsHigh extends CjsAvatarNextPartData
{
    /** The stable part identifier assigned by this catalogue. */
    part = Part.EARS_HIGH;
    /** The type's folder below a sex's paper doll root (`bottomouter`, `accessories/glasses`). */
    folder = "accessories/earshigh";
    /** The registered item class built by Create. */
    itemClass = "CjsAvatarNextPartDataEarsHighItem";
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
        Object.assign(new CjsDataString(), { name: "earsHighBody", value: "body" }),
        Object.assign(new CjsDataString(), { name: "earsHighHead", value: "head" }),
        Object.assign(new CjsDataString(), { name: "earsHighHair", value: "hair" }),
        Object.assign(new CjsDataString(), { name: "earsHighAcc", value: "acc" })
    ];

    /** The output binding per atlas region of its model's areas. */
    @type.list("CjsAvatarNextDataAreaConsumer")
    areaConsumers = [
        Object.assign(new CjsAvatarNextDataAreaConsumer(), { region: "body", consumer: "earsHighBody" }),
        Object.assign(new CjsAvatarNextDataAreaConsumer(), { region: "head", consumer: "earsHighHead" }),
        Object.assign(new CjsAvatarNextDataAreaConsumer(), { region: "hair", consumer: "earsHighHair" }),
        Object.assign(new CjsAvatarNextDataAreaConsumer(), { region: "acc", consumer: "earsHighAcc" })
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
            consumer: "earsHighBody",
            parameter: "DiffuseMap",
            output: "earsHighBodyDiffuse"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "earsHighBody",
            parameter: "NormalMap",
            output: "earsHighBodyNormal"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "earsHighBody",
            parameter: "SpecularMap",
            output: "earsHighBodySpecular"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "earsHighHead",
            parameter: "DiffuseMap",
            output: "earsHighHeadDiffuse"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "earsHighHead",
            parameter: "NormalMap",
            output: "earsHighHeadNormal"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "earsHighHead",
            parameter: "SpecularMap",
            output: "earsHighHeadSpecular"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "earsHighHair",
            parameter: "DiffuseMap",
            output: "earsHighHairDiffuse"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "earsHighHair",
            parameter: "NormalMap",
            output: "earsHighHairNormal"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "earsHighHair",
            parameter: "SpecularMap",
            output: "earsHighHairSpecular"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "earsHighAcc",
            parameter: "DiffuseMap",
            output: "earsHighAccDiffuse"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "earsHighAcc",
            parameter: "NormalMap",
            output: "earsHighAccNormal"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "earsHighAcc",
            parameter: "SpecularMap",
            output: "earsHighAccSpecular"
        })
    ];
}
