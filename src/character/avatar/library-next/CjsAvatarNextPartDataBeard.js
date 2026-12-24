import { meta, type } from "#schema";
import { CjsAvatarNextPartData } from "./CjsAvatarNextPartData.js";
import { Part } from "./part.js";
import { CjsAvatarNextDataBinding } from "./CjsAvatarNextDataBinding.js";
import { CjsAvatarNextPartDataAreaRule } from "./CjsAvatarNextPartDataAreaRule.js";
import { CjsDataString } from "../../../global/data/CjsDataString.js";
import { CjsDataVector4 } from "../../../global/data/CjsDataVector4.js";
import { CjsAvatarNextDataString } from "./CjsAvatarNextDataString.js";
import "./CjsAvatarNextPartDataBeardItem.js";

/** The beard Set: what is true of every beard option, and its options.
 * Modelled on: EveSOFDataHullPlaneSet (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:700-730)
 */
@meta.define({
    name: "CjsAvatarNextPartDataBeard",
    chainTo: CjsAvatarNextPartData,
    members: [
        [ meta.ATTR, "consumer", meta.READ ],
        [ meta.ATTR, "blend", meta.READ ],
        [ meta.ATTR, "nudeSuffix", meta.READ ],
        [ meta.ATTR, "regions", meta.READ ],
        [ meta.ATTR, "optionPalette", meta.READ ],
        [ meta.ATTR, "effectFile", meta.READ ],
        [ meta.ATTR, "effectShader", meta.READ ],
        [ meta.ATTR, "effectBatch", meta.READ ],
        [ meta.ATTR, "sourceBatches", meta.READ ],
        [ meta.ATTR, "areaName", meta.READ ],
        [ meta.ATTR, "lengthTargetWidth", meta.READ ],
        [ meta.ATTR, "lengthTargetHeight", meta.READ ],
        [ meta.ATTR, "areaRules", meta.READ ],
        [ meta.ATTR, "outputBindings", meta.READ ]
    ]
})
export class CjsAvatarNextPartDataBeard extends CjsAvatarNextPartData
{
    /** The stable part identifier assigned by this catalogue. */
    part = Part.BEARD;
    /** The type's folder below a sex's paper doll root (`bottomouter`, `accessories/glasses`). */
    folder = "beard";
    /** The registered item class built by Create. */
    itemClass = "CjsAvatarNextPartDataBeardItem";
    /** The colour areas an option paints where its metadata states none: areas 1 to this count, 0 for none. */
    numColorAreas = 1;
    /** How a part of this type is built (a build class's registered name). */
    buildClass = "CjsAvatarBuildBeard";
    /** The composed targets its bake layers draw into, a mask of `Target` flags; 0 for none. */
    targets = CjsAvatarNextPartData.Target.HEAD | CjsAvatarNextPartData.Target.SURFACE;
    /** How its options are listed. */
    options = CjsAvatarNextPartData.Options.TYPE;
    /** How an option's maps are found, or "" for none. */
    maps = CjsAvatarNextPartData.Maps.VARIATION;
    /** Where an option's palettes are, or "" for none. */
    palettes = CjsAvatarNextPartData.Palettes.STYLES;

    /** The output binding its model's areas take. */
    @type.string
    consumer = "beardFur";

    /** How its look is composed. */
    @type.enum("CjsAvatarNextPartData.Blend")
    @type.string
    blend = CjsAvatarNextPartData.Blend.MATERIAL;

    /** The map-name suffix of a part's bare state. */
    @type.string
    nudeSuffix = "_nude";

    /** The atlas regions its layers draw into, as { name: output region, value: texture region }. */
    @type.list("CjsDataString")
    regions = [ Object.assign(new CjsDataString(), { name: "head", value: "head" }) ];

    /** What a chosen palette does when the option changes. */
    @type.enum("CjsAvatarNextPartData.OptionPalette")
    @type.string
    optionPalette = CjsAvatarNextPartData.OptionPalette.LISTED;

    /** The fur-shell resource each option folder ships. */
    @type.string
    effectFile = "stubble.black";

    /** The fur-shell shader. */
    @type.path("Tr2EffectRes")
    effectShader = "res:/graphics/effect/managed/interior/avatar/skinnedavatarfurshells.fx";

    /** The batch its fur draws in. */
    @type.string
    effectBatch = "TRIBATCHTYPE_TRANSPARENT";

    /** The batches read from the fur resource. */
    @type.list("CjsAvatarNextDataString")
    sourceBatches = [
        Object.assign(new CjsAvatarNextDataString(), { str: "TRIBATCHTYPE_OPAQUE" }),
        Object.assign(new CjsAvatarNextDataString(), { str: "TRIBATCHTYPE_DECAL" }),
        Object.assign(new CjsAvatarNextDataString(), { str: "TRIBATCHTYPE_TRANSPARENT" })
    ];

    /** The area name its fur takes. */
    @type.string
    areaName = "Beard";

    /** The width, in pixels, of its length output. */
    @type.uint32
    lengthTargetWidth = 2048;

    /** The height, in pixels, of its length output. */
    @type.uint32
    lengthTargetHeight = 1024;

    /** The parameters its models' areas take, by shader, batch and atlas region. */
    @type.list("CjsAvatarNextPartDataAreaRule")
    areaRules = [
        Object.assign(new CjsAvatarNextPartDataAreaRule(), {
            shader: "skinnedavatarfurshells.fx",
            batches: [ Object.assign(new CjsAvatarNextDataString(), { str: "TRIBATCHTYPE_TRANSPARENT" }) ],
            regions: [],
            parameters: [
                Object.assign(new CjsDataVector4(), { name: "TransformUV0", value: [ 0, 0, 1, 1 ] }),
                Object.assign(new CjsDataVector4(), { name: "MaterialDiffuseColor", value: [ 1, 1, 1, 1 ] })
            ]
        })
    ];

    /** The outputs its consumers' effect parameters are bound to. */
    @type.list("CjsAvatarNextDataBinding")
    outputBindings = [
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "beardFur",
            parameter: "LengthTexture",
            output: "beardLength"
        })
    ];
}
