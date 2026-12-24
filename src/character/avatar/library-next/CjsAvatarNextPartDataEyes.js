import { meta, type } from "#schema";
import { CjsAvatarNextPartData } from "./CjsAvatarNextPartData.js";
import { Part } from "./part.js";
import { CjsAvatarNextDataBinding } from "./CjsAvatarNextDataBinding.js";
import { CjsDataString } from "../../../global/data/CjsDataString.js";
import { CjsDataPath } from "../../../global/data/CjsDataPath.js";
import "./CjsAvatarNextPartDataEyesItem.js";

/** The eyes Set: what is true of every eyes option, and its options.
 * Modelled on: EveSOFDataHullPlaneSet (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:700-730)
 */
@meta.define({
    name: "CjsAvatarNextPartDataEyes",
    chainTo: CjsAvatarNextPartData,
    members: [
        [ meta.ATTR, "blend", meta.READ ],
        [ meta.ATTR, "nudeSuffix", meta.READ ],
        [ meta.ATTR, "regions", meta.READ ],
        [ meta.ATTR, "channelOperations", meta.READ ],
        [ meta.ATTR, "defaultColors", meta.READ ],
        [ meta.ATTR, "optionPalette", meta.READ ],
        [ meta.ATTR, "eyeMaps", meta.READ ],
        [ meta.ATTR, "eyeRegion", meta.READ ],
        [ meta.ATTR, "eyeWetBatch", meta.READ ],
        [ meta.ATTR, "outputBindings", meta.READ ]
    ]
})
export class CjsAvatarNextPartDataEyes extends CjsAvatarNextPartData
{
    /** The stable part identifier assigned by this catalogue. */
    part = Part.EYES;
    /** The type's folder below a sex's paper doll root (`bottomouter`, `accessories/glasses`). */
    folder = "makeup/eyes";
    /** The registered item class built by Create. */
    itemClass = "CjsAvatarNextPartDataEyesItem";
    /** How a part of this type is built (a build class's registered name). */
    buildClass = "CjsAvatarBuildLayer";
    /** The composed targets its bake layers draw into, a mask of `Target` flags; 0 for none. */
    targets = CjsAvatarNextPartData.Target.EYES;
    /** How its options are listed. */
    options = CjsAvatarNextPartData.Options.TYPE;
    /** How an option's maps are found, or "" for none. */
    maps = CjsAvatarNextPartData.Maps.CATALOG;
    /** Where an option's palettes are, or "" for none. */
    palettes = CjsAvatarNextPartData.Palettes.SHARED;

    /** How its look is composed. */
    @type.enum("CjsAvatarNextPartData.Blend")
    @type.string
    blend = CjsAvatarNextPartData.Blend.COLORIZE;

    /** The map-name suffix of a part's bare state. */
    @type.string
    nudeSuffix = "_nude";

    /** The atlas regions its layers draw into, as { name: output region, value: texture region }. */
    @type.list("CjsDataString")
    regions = [ Object.assign(new CjsDataString(), { name: "eyes", value: "head" }) ];

    /** The composition operation per map channel, replacing the role's default. */
    @type.list("CjsDataString")
    channelOperations = [
        Object.assign(new CjsDataString(), { name: "NormalMap", value: "CopyNormal" }),
        Object.assign(new CjsDataString(), { name: "SpecularMap", value: "Copy" })
    ];

    /** The colours of areas 1 to 3 for an option that takes no palette. */
    @type.array("vec4")
    defaultColors = [ [ 0.5, 0.5, 0.5, 1 ], [ 0.5, 0.5, 0.5, 1 ], [ 0.5, 0.5, 0.5, 1 ] ];

    /** What a chosen palette does when the option changes. */
    @type.enum("CjsAvatarNextPartData.OptionPalette")
    @type.string
    optionPalette = CjsAvatarNextPartData.OptionPalette.LISTED;

    /** The fixed maps the head's eye meshes take. */
    @type.list("CjsDataPath")
    eyeMaps = [
        Object.assign(new CjsDataPath(), {
            name: "EyeReflectionCube",
            resFilePath: "res:/texture/global/eyereflection_cube.dds"
        })
    ];

    /** The atlas region its outputs carry. */
    @type.string
    eyeRegion = "eyes";

    /** The batch the head's eye-wet mesh draws in. */
    @type.string
    eyeWetBatch = "TRIBATCHTYPE_TRANSPARENT";

    /** The outputs its consumers' effect parameters are bound to. */
    @type.list("CjsAvatarNextDataBinding")
    outputBindings = [
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "headEyeMeshes",
            parameter: "DiffuseMap",
            output: "eyesDiffuse"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "headEyeMeshes",
            parameter: "NormalMap",
            output: "eyesNormal"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "headEyeMeshes",
            parameter: "SpecularMap",
            output: "eyesSpecular"
        })
    ];
}
