import { meta, type } from "#schema";
import { CjsAvatarNextPartData } from "./CjsAvatarNextPartData.js";
import { Part } from "./part.js";
import { CjsAvatarNextDataBakeValue } from "./CjsAvatarNextDataBakeValue.js";
import { CjsDataString } from "../../../global/data/CjsDataString.js";
import { CjsDataVector4 } from "../../../global/data/CjsDataVector4.js";
import { CjsDataFloat } from "../../../global/data/CjsDataFloat.js";
import "./CjsAvatarNextPartDataTattooItem.js";
import { vec4 } from "#math/vec4";

/** The tattoo Set: what is true of every tattoo option, and its options.
 * Modelled on: EveSOFDataHullPlaneSet (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:700-730)
 */
@meta.define({
    name: "CjsAvatarNextPartDataTattoo",
    chainTo: CjsAvatarNextPartData,
    members: [
        [ meta.ATTR, "blend", meta.READ ],
        [ meta.ATTR, "paperDollPalettes", meta.READ ],
        [ meta.ATTR, "shapeDependent", meta.READ ],
        [ meta.ATTR, "nudeSuffix", meta.READ ],
        [ meta.ATTR, "regions", meta.READ ],
        [ meta.ATTR, "defaultColors", meta.READ ],
        [ meta.ATTR, "channelOperations", meta.READ ],
        [ meta.ATTR, "projectionMode", meta.READ ],
        [ meta.ATTR, "bakeEffect", meta.READ ],
        [ meta.ATTR, "bakeWidth", meta.READ ],
        [ meta.ATTR, "bakeHeight", meta.READ ],
        [ meta.ATTR, "bakeClearColor", meta.READ ],
        [ meta.ATTR, "bakeVectors", meta.READ ],
        [ meta.ATTR, "bakeFloats", meta.READ ],
        [ meta.ATTR, "bakeTextures", meta.READ ],
        [ meta.ATTR, "bakeDecalTextures", meta.READ ],
        [ meta.ATTR, "bakeDecalValues", meta.READ ],
        [ meta.ATTR, "bakeDecalFloats", meta.READ ],
        [ meta.ATTR, "optionPalette", meta.READ ]
    ]
})
export class CjsAvatarNextPartDataTattoo extends CjsAvatarNextPartData
{
    /** The stable part identifier assigned by this catalogue. */
    part = Part.TATTOO;
    /** The type's folder below a sex's paper doll root (`bottomouter`, `accessories/glasses`). */
    folder = "tattoo/head";
    /** The registered item class built by Create. */
    itemClass = "CjsAvatarNextPartDataTattooItem";
    /** The colour areas an option paints where its metadata states none: areas 1 to this count, 0 for none. */
    numColorAreas = 1;
    /** How a part of this type is built (a build class's registered name). */
    buildClass = "CjsAvatarBuildLayer";
    /** The composed targets its bake layers draw into, a mask of `Target` flags; 0 for none. */
    targets = CjsAvatarNextPartData.Target.HEAD;
    /** How its options are listed. */
    options = CjsAvatarNextPartData.Options.TYPE;
    /** How an option's maps are found, or "" for none. */
    maps = CjsAvatarNextPartData.Maps.COMPOSED;
    /** Where an option's palettes are, or "" for none. */
    palettes = CjsAvatarNextPartData.Palettes.SHARED;

    /** How its look is composed. */
    @type.enum("CjsAvatarNextPartData.Blend")
    @type.string
    blend = CjsAvatarNextPartData.Blend.PROJECTION;

    /** Where its palette files live. */
    @type.enum("CjsAvatarNextPartData.PaperDollPalettes")
    @type.string
    paperDollPalettes = CjsAvatarNextPartData.PaperDollPalettes.CATALOG;

    /** Whether a foundation shape edit rebuilds it while selected. */
    @type.boolean
    shapeDependent = true;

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
    channelOperations = [ Object.assign(new CjsDataString(), { name: "DiffuseMap", value: "Colorized" }) ];

    /** The projection mode a projection must have to draw. */
    @type.int32
    projectionMode = 1;

    /** The effect a projection is baked with. */
    @type.path("Tr2EffectRes")
    bakeEffect = "res:/graphics/effect/managed/interior/avatar/skinnedavatartattoobaking.fx";

    /** The width, in pixels, of the target a projection is baked into. */
    @type.uint32
    bakeWidth = 2048;

    /** The height, in pixels, of the target a projection is baked into. */
    @type.uint32
    bakeHeight = 1024;

    /** The colour the bake target is cleared to. */
    @type.color
    bakeClearColor = vec4.fromValues( 0, 0, 0, 0 );

    /** The bake effect's vector parameters. */
    @type.list("CjsDataVector4")
    bakeVectors = [
        Object.assign(new CjsDataVector4(), { name: "TransformUV0", value: [ 0.5, 0, 1, 0.5 ] }),
        Object.assign(new CjsDataVector4(), { name: "TattooVSUVTransform", value: [ -0.5, 0, 2, 2 ] })
    ];

    /** The bake effect's float parameters. */
    @type.list("CjsDataFloat")
    bakeFloats = [ Object.assign(new CjsDataFloat(), { name: "CutMaskInfluence", value: 0 }) ];

    /** The bake effect's fixed textures. */
    @type.list("CjsDataString")
    bakeTextures = [ Object.assign(new CjsDataString(), { name: "CutMaskMap", value: "dynamic:/color/1,1,1,1" }) ];

    /** The bake effect's textures, each from a projection field. */
    @type.list("CjsDataString")
    bakeDecalTextures = [
        Object.assign(new CjsDataString(), { name: "TattooTextureMap", value: "texturePath" }),
        Object.assign(new CjsDataString(), { name: "TattooTextureMask", value: "maskPath" })
    ];

    /** The bake effect's vector components, each from a projection field. */
    @type.list("CjsAvatarNextDataBakeValue")
    bakeDecalValues = [
        Object.assign(new CjsAvatarNextDataBakeValue(), { parameter: "TattooPosition", component: 0, field: "posx" }),
        Object.assign(new CjsAvatarNextDataBakeValue(), { parameter: "TattooPosition", component: 1, field: "posy" }),
        Object.assign(new CjsAvatarNextDataBakeValue(), { parameter: "TattooPosition", component: 2, field: "posz" }),
        Object.assign(new CjsAvatarNextDataBakeValue(), { parameter: "TattooPosition", component: 3, field: "scale" }),
        Object.assign(new CjsAvatarNextDataBakeValue(), {
            parameter: "TattooOptions",
            component: 0,
            field: "angleRotation"
        }),
        Object.assign(new CjsAvatarNextDataBakeValue(), { parameter: "TattooOptions", component: 1, field: "flipx" }),
        Object.assign(new CjsAvatarNextDataBakeValue(), {
            parameter: "TattooOptions",
            component: 1,
            field: "flipy",
            weight: 10
        }),
        Object.assign(new CjsAvatarNextDataBakeValue(), { parameter: "TattooOptions", component: 2, field: "offsety" }),
        Object.assign(new CjsAvatarNextDataBakeValue(), { parameter: "TattooOptions", component: 3, field: "offsetx" }),
        Object.assign(new CjsAvatarNextDataBakeValue(), { parameter: "TattooDimensions", component: 0, field: "radius" }),
        Object.assign(new CjsAvatarNextDataBakeValue(), { parameter: "TattooDimensions", component: 1, field: "height" }),
        Object.assign(new CjsAvatarNextDataBakeValue(), {
            parameter: "TattooDimensions",
            component: 2,
            field: "maskPathEnabled"
        }),
        Object.assign(new CjsAvatarNextDataBakeValue(), { parameter: "TattooYawPitchRoll", component: 0, field: "yaw" }),
        Object.assign(new CjsAvatarNextDataBakeValue(), { parameter: "TattooYawPitchRoll", component: 1, field: "pitch" }),
        Object.assign(new CjsAvatarNextDataBakeValue(), { parameter: "TattooYawPitchRoll", component: 2, field: "roll" }),
        Object.assign(new CjsAvatarNextDataBakeValue(), { parameter: "TattooYawPitchRoll", component: 3, field: "mode" })
    ];

    /** The bake effect's floats, each from a projection field. */
    @type.list("CjsDataString")
    bakeDecalFloats = [ Object.assign(new CjsDataString(), { name: "TattooAspectRatio", value: "aspectRatio" }) ];

    /** What a chosen palette does when the option changes. */
    @type.enum("CjsAvatarNextPartData.OptionPalette")
    @type.string
    optionPalette = CjsAvatarNextPartData.OptionPalette.KEEP;
}
