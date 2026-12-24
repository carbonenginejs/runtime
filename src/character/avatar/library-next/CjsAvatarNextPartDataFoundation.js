import { meta, type } from "#schema";
import { CjsAvatarNextDataBinding } from "./CjsAvatarNextDataBinding.js";
import { CjsAvatarNextPartDataAreaRule } from "./CjsAvatarNextPartDataAreaRule.js";
import { CjsAvatarNextDataBodyCarrier } from "./CjsAvatarNextDataBodyCarrier.js";
import { CjsDataString } from "../../../global/data/CjsDataString.js";
import { CjsDataVector4 } from "../../../global/data/CjsDataVector4.js";
import { CjsAvatarNextDataString } from "./CjsAvatarNextDataString.js";
import { CjsAvatarNextPartDataEffectSwap } from "./CjsAvatarNextPartDataEffectSwap.js";
import { vec4 } from "#math/vec4";

/** The foundation Set: what is true of both sexes' foundation (the body build's maps, carriers and rules), independent of sex. */
@meta.define({
    name: "CjsAvatarNextPartDataFoundation",
    members: [
        [ meta.ATTR, "maps", meta.READ ],
        [ meta.ATTR, "requiredMaps", meta.READ ],
        [ meta.ATTR, "headModel", meta.READ ],
        [ meta.ATTR, "bindings", meta.READ ],
        [ meta.ATTR, "supportMaps", meta.READ ],
        [ meta.ATTR, "headSupportMaps", meta.READ ],
        [ meta.ATTR, "bodyMaps", meta.READ ],
        [ meta.ATTR, "bodyCarriers", meta.READ ],
        [ meta.ATTR, "bodyCarrierGarmentDependants", meta.READ ],
        [ meta.ATTR, "effects", meta.READ ],
        [ meta.ATTR, "cutMaskClipValue", meta.READ ],
        [ meta.ATTR, "cutMaskClipResource", meta.READ ],
        [ meta.ATTR, "cutMaskClipInfluence", meta.READ ],
        [ meta.ATTR, "cutMaskClipAbove", meta.READ ],
        [ meta.ATTR, "cutMaskClipParameter", meta.READ ],
        [ meta.ATTR, "shellsDraw", meta.READ ],
        [ meta.ATTR, "backingCutoutParameter", meta.READ ],
        [ meta.ATTR, "backingCutoutAlpha", meta.READ ],
        [ meta.ATTR, "areaRules", meta.READ ],
        [ meta.ATTR, "outputBindings", meta.READ ],
    ]
})
export class CjsAvatarNextPartDataFoundation
{
    /** The foundation texture (`region.Channel`) each archetype map name supplies. */
    @type.list("CjsDataString")
    maps = [
        Object.assign(new CjsDataString(), { name: "head.DiffuseMap", value: "head_d" }),
        Object.assign(new CjsDataString(), { name: "head.NormalMap", value: "head_n" }),
        Object.assign(new CjsDataString(), { name: "head.SpecularMap", value: "head_s" }),
        Object.assign(new CjsDataString(), { name: "head.CutMaskMap", value: "head_m" }),
        Object.assign(new CjsDataString(), { name: "body.DiffuseMap", value: "body_d" }),
        Object.assign(new CjsDataString(), { name: "body.NormalMap", value: "body_n" }),
        Object.assign(new CjsDataString(), { name: "body.SpecularMap", value: "body_s" }),
        Object.assign(new CjsDataString(), { name: "body.CutMaskMap", value: "body_m" })
    ];

    /** The foundation textures an archetype must supply. */
    @type.list("CjsAvatarNextDataString")
    requiredMaps = [
        Object.assign(new CjsAvatarNextDataString(), { str: "head.DiffuseMap" }),
        Object.assign(new CjsAvatarNextDataString(), { str: "body.DiffuseMap" })
    ];

    /** The generic head's model file in its folder. */
    @type.string
    headModel = "head_generic.black";

    /** The foundation textures bound to the head's and body's effect parameters. */
    @type.list("CjsDataString")
    bindings = [
        Object.assign(new CjsDataString(), { name: "head", value: "DiffuseMap" }),
        Object.assign(new CjsDataString(), { name: "head", value: "NormalMap" }),
        Object.assign(new CjsDataString(), { name: "head", value: "SpecularMap" }),
        Object.assign(new CjsDataString(), { name: "body", value: "DiffuseMap" }),
        Object.assign(new CjsDataString(), { name: "body", value: "NormalMap" }),
        Object.assign(new CjsDataString(), { name: "body", value: "SpecularMap" })
    ];

    /** The support maps the fitted parts take, by channel, from the foundation textures. */
    @type.list("CjsDataString")
    supportMaps = [
        Object.assign(new CjsDataString(), { name: "DiffuseMap", value: "head.DiffuseMap" }),
        Object.assign(new CjsDataString(), { name: "NormalMap", value: "head.NormalMap" }),
        Object.assign(new CjsDataString(), { name: "SpecularMap", value: "head.SpecularMap" }),
        Object.assign(new CjsDataString(), { name: "CutMaskMap", value: "head.CutMaskMap" })
    ];

    /** The channels the head's non-skin meshes take from the support maps. */
    @type.list("CjsAvatarNextDataString")
    headSupportMaps = [
        Object.assign(new CjsAvatarNextDataString(), { str: "DiffuseMap" }),
        Object.assign(new CjsAvatarNextDataString(), { str: "NormalMap" }),
        Object.assign(new CjsAvatarNextDataString(), { str: "SpecularMap" })
    ];

    /** The maps the body carriers take over the foundation's. */
    @type.list("CjsDataString")
    bodyMaps = [ Object.assign(new CjsDataString(), { name: "CutMaskMap", value: "dynamic:/color/1,1,1,1" }) ];

    /** The nude body carriers every character wears under its garments. */
    @type.list("CjsAvatarNextDataBodyCarrier")
    bodyCarriers = [
        Object.assign(new CjsAvatarNextDataBodyCarrier(), {
            path: "topinner/torso_nude",
            dependants: [
                Object.assign(new CjsAvatarNextDataString(), { str: "dependants/sleevesupper" }),
                Object.assign(new CjsAvatarNextDataString(), { str: "dependants/sleeveslower" })
            ]
        }),
        Object.assign(new CjsAvatarNextDataBodyCarrier(), { path: "bottominner/legs_nude", dependants: [] }),
        Object.assign(new CjsAvatarNextDataBodyCarrier(), { path: "hands/hands_nude", dependants: [] }),
        Object.assign(new CjsAvatarNextDataBodyCarrier(), { path: "feet/feet_nude", dependants: [] })
    ];

    /** The dependant categories a garment's metadata may name as body pieces. */
    @type.list("CjsAvatarNextDataString")
    bodyCarrierGarmentDependants = [
        Object.assign(new CjsAvatarNextDataString(), { str: "dependants/sleevesupper" }),
        Object.assign(new CjsAvatarNextDataString(), { str: "dependants/sleeveslower" }),
        Object.assign(new CjsAvatarNextDataString(), { str: "dependants/collar" }),
        Object.assign(new CjsAvatarNextDataString(), { str: "dependants/hood" })
    ];

    /** The effect swaps the body carriers' areas take: each authored effect and the one it is swapped for. */
    @type.list("CjsAvatarNextPartDataEffectSwap")
    effects = [
        Object.assign(new CjsAvatarNextPartDataEffectSwap(), {
            effect: "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdfdoublelinear.fx",
            replacement: "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double.fx"
        }),
        Object.assign(new CjsAvatarNextPartDataEffectSwap(), {
            effect: "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdflinear.fx",
            replacement: "res:/graphics/effect/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_single.fx"
        })
    ];

    /** The clip value a body carrier's area clipped by the composed cut mask takes. */
    @type.vec4
    cutMaskClipValue = vec4.fromValues( 1, 0, 0, 0 );

    /** The texture an area must take to be clipped by the cut mask. */
    @type.string
    cutMaskClipResource = "CutMaskMap";

    /** The parameter whose value says how much the cut mask clips an area. */
    @type.string
    cutMaskClipInfluence = "CutMaskInfluence";

    /** The influence above which an area is clipped. */
    @type.float32
    cutMaskClipAbove = 0;

    /** The parameter the clip value is written to. */
    @type.string
    cutMaskClipParameter = "DecalClip";

    /** Whether a carrier's cut-mask shells draw. */
    @type.boolean
    shellsDraw = false;

    /** The parameter whose weight keeps a backing area's colour. */
    @type.string
    backingCutoutParameter = "MaterialCutoutColor";

    /** The weight above which a backing area keeps its colour. */
    @type.float32
    backingCutoutAlpha = 0;

    /** The parameters the body carriers' areas take, by shader, batch and atlas region. */
    @type.list("CjsAvatarNextPartDataAreaRule")
    areaRules = [
        Object.assign(new CjsAvatarNextPartDataAreaRule(), {
            shader: "skinnedavatarbrdfdoublelinear.fx",
            batches: [
                Object.assign(new CjsAvatarNextDataString(), { str: "TRIBATCHTYPE_DECAL" }),
                Object.assign(new CjsAvatarNextDataString(), { str: "TRIBATCHTYPE_TRANSPARENT" })
            ],
            regions: [],
            parameters: [ Object.assign(new CjsDataVector4(), { name: "DecalClip", value: [ 1, 0, 0, 0 ] }) ]
        })
    ];

    /** The outputs the body carriers' and head skin meshes' effect parameters are bound to. */
    @type.list("CjsAvatarNextDataBinding")
    outputBindings = [
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "bodyCarriers",
            parameter: "DiffuseMap",
            output: "bodyDiffuse"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "bodyCarriers",
            parameter: "NormalMap",
            output: "surfaceBodyNormal"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "bodyCarriers",
            parameter: "SpecularMap",
            output: "surfaceBodySpecular"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "bodyCarriers",
            parameter: "CutMaskMap",
            output: "bodyCutMask"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "headSkinMeshes",
            parameter: "DiffuseMap",
            output: "headDiffuse"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "headSkinMeshes",
            parameter: "NormalMap",
            output: "surfaceHeadNormal"
        }),
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "headSkinMeshes",
            parameter: "SpecularMap",
            output: "surfaceHeadSpecular"
        })
    ];

}
