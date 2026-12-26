// The V5 space versions of the two single-pass skins, the two-material
// (custom/interior/skinnedavatarbrdfsinglepassskin_double.fx, and for its transparent-list areas
// custom/interior/skinnedavatarbrdfsinglepassskin_double_transparent.fx) and the single-material
// (custom/interior/skinnedavatarbrdfsinglepassskin_single.fx), of the linear BRDF
// (custom/interior/skinnedavatarbrdflinear.fx, and for its transparent-list areas
// custom/interior/skinnedavatarbrdflinear_transparent.fx), of the gamma BRDF (custom/interior/skinnedavatarbrdf.fx, and
// for its transparent-list areas custom/interior/skinnedavatarbrdf_transparent.fx), of the portrait BRDF (custom/interior/portraitbasic.fx), of the eye
// shader (custom/interior/eyeshader.fx), of the glass (custom/interior/glassshader.fx), of the eye wetness's two
// effects (custom/interior/eyewetnessshader.fx and custom/interior/eyewetnessshader_dxt5n.fx), of the detailed
// hair's two (custom/interior/skinnedavatarhair_detailed.fx and custom/interior/skinnedavatarhair_detailed_dxt5n.fx) and
// of the plain hair (custom/interior/skinnedavatarhair.fx), compile
// for both targets at every tier, and each container, read back as the runtime reads it, keeps its shipped effect's
// material inputs: the constants with their types, defaults, sRGB flags and annotations, the material textures with
// their annotations and sRGB flags, the samplers' states, and the passes' render states (the quad v5 Shadow pass's,
// the shipped two-sided Main, the shipped glass, wetness and hair passes', or none). The expected values are those of the shipped
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_single,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdflinear,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdf,
// res:/graphics/effect.dx11/managed/interior/avatar/portraitbasic,
// res:/graphics/effect.dx11/managed/interior/avatar/eyeshader,
// res:/graphics/effect.dx11/managed/interior/avatar/glassshader,
// res:/graphics/effect.dx11/managed/interior/avatar/eyewetnessshader,
// res:/graphics/effect.dx11/managed/interior/avatar/eyewetnessshader_dxt5n,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair_detailed,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair_detailed_dxt5n and
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair (build 3759378), read with our own effect reader, but
// for the six gamma BRDF inputs and the five plain hair inputs our effect decodes as sRGB, and for
// Picking's pixel stage, which is the shipped space V5 Picking's (SPACE_PICKING).
//
// A pass is named by its technique for pass 0 and by "technique/n" for pass n (the glass's "Main/1").
import { test } from "node:test";
import assert from "node:assert/strict";
import { CompileEffectFile } from "../../src/resource/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { GetPlatformIdString, Platform } from "../../src/resource/shader/compiler/core/platforms.js";
import { Macro } from "../../src/resource/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGPU } from "../../src/resource/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { CjsFxEffectCompilerWebGL2 } from "../../src/resource/shader/compiler/core/EffectCompilerWebGL2/index.js";
import { readEffectAnalysis } from "../../src/resource/formats/carbonEffect/index.js";
import { readLibraryFile } from "../../scripts/shadercompiler/compile-library.mjs";

const TARGETS = [
    [ "WebGPU", Platform.PLATFORM_WEBGPU, session => new CjsFxEffectCompilerWebGPU(session) ],
    [ "WebGL2", Platform.PLATFORM_WEBGL2, session => new CjsFxEffectCompilerWebGL2(session) ]
];

// Carbon's build.py SHADERMODEL for .sm_lo, .sm_hi and .sm_depth, as compile-library.mjs passes it.
const TIERS = [ [ "sm_lo", 3 ], [ "sm_hi", 4 ], [ "sm_depth", 5 ] ];

// What each technique's pixel stage binds beyond the material: the V5 Main pass's scene inputs.
const MAIN_SCENE_RESOURCES = [ "EveSpaceSceneEnvMap", "EveSpaceSceneShadowMap", "SSAOMap", "LightProfileArray", "ShadowMapAtlas", "EveSpaceSceneDynamicShadowMap", "LightIndexBuffer", "LightBuffer" ];
// The skins' SSSSS pass lights only the specular, so it reads no environment map.
const SSSSS_SCENE_RESOURCES = MAIN_SCENE_RESOURCES.filter(name => name !== "EveSpaceSceneEnvMap");

const ONE = 0x3f800000;

// The Picking pixel stage of the shipped res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth
// (and skinned_quadv5.sm_depth, byte-identical), read with our own effect reader, which every entry's Picking takes:
// float objectId and areaId, not autoregistered, both zero by default, and one float4 target; its values are compared
// on Dawn in interior-avatar-picking-space-shipped.test.js.
const SPACE_PICKING = {
    constants: [ [ "objectId", 0, 1, 0, false, false ], [ "areaId", 0, 1, 4, false, false ] ],
    defaults: [ 0, 0 ],
    outputs: [ [ 0, "vec4<f32>" ] ]
};

// The techniques of the space entries with a Shadow caster.
const TECHNIQUES = [ "Main", "Depth", "Picking", "Shadow" ];

// The quad v5 caster's states on Shadow, the others none. Carbon's FX names: CULLMODE 22 (CW is stored as 3),
// COLORWRITEENABLE 168, SLOPESCALEDEPTHBIAS 175, DEPTHBIAS 195.
const CASTER_STATES = {
    title: "Shadow takes the quad v5 caster's states (CullMode CW, ColorWriteEnable 0, DepthBias 1, SlopeScaleDepthBias 1); the others none",
    states: { Main: [], Depth: [], Picking: [], Shadow: [ [ 22, 3 ], [ 168, 0 ], [ 175, ONE ], [ 195, ONE ] ] }
};

// The two single-pass skins add the SSSSS technique, which marks skin for Tr2SSSSS: drawn over Main's depth
// (ZEnable 1, ZWriteEnable 0, ZFunc EQUAL), with no blend.
const SKIN_TECHNIQUES = [ ...TECHNIQUES, "SSSSS" ];
const SKIN_STATES = {
    title: `${CASTER_STATES.title}; SSSSS draws on Main's depth (ZEnable 1, ZWriteEnable 0, ZFunc EQUAL, AlphaBlendEnable 0)`,
    states: { ...CASTER_STATES.states, SSSSS: [ [ 7, 1 ], [ 14, 0 ], [ 23, 3 ], [ 27, 0 ] ] }
};

/**
 * One skin effect's shipped inputs, which its container must keep.
 *
 * @typedef {object} SkinEffectTable
 * @property {string} name The effect's name in the test titles.
 * @property {string} effect The effect's library path.
 * @property {string[]} techniques The techniques, in order.
 * @property {Object<string, [number, number[], boolean]>} constants The shipped constants by name: dimension,
 *   default and sRGB (all type 0, float).
 * @property {Object<string, [number, number[], boolean]>} [ours] Our constants, which the shipped effect does not have,
 *   by name: dimension, default and sRGB; Main's pixel stage reads them, and they carry no annotations.
 * @property {Object<string, Array<[string, boolean|string]>>} annotations The shipped container's per-parameter
 *   annotation table for the constants, in its order: name and value, a boolean for a bool annotation and a string
 *   for a string one.
 * @property {Object<string, [boolean, string[]]>} textures The shipped material textures: sRGB, and the annotations
 *   (all bool true).
 * @property {Object<string, string[]>} pixelResources What each pass's pixel stage binds.
 * @property {{ main: string, mainNames: string[], passNames: Object<string, string[]>, shadowNames?: string[] }}
 *   stageConstants The title of the per-stage constants test, and the material constants the Main and Shadow pixel
 *   stages read, and Main's later passes' by pass; no Shadow names without a Shadow technique.
 * @property {string} lit The pass whose pixel stage the shading samplers are checked in.
 * @property {number[]|null} skinSampler The skin samplers' states (Carbon's enums): minFilter, magFilter, mipFilter,
 *   addressU, addressV, addressW, maxAnisotropy; null for an effect with no material sampler.
 * @property {number[]} [scatterSampler] The scatter texture's sampler states, in the same order; absent without a
 *   scatter texture.
 * @property {Object<string, string[]>} stageSamplers The container's sampler records per pixel stage, by name.
 * @property {Object<string, number[]>} ownSamplers The effect's other static samplers in the lit pass, by name: their
 *   states, in the same order.
 * @property {{ title: string, states: Object<string, Array<[number, number]>> }} renderStates The title of the render
 *   states test, and each pass's render states (Carbon's FX state and value), in technique and pass order.
 * @property {string|null} srgbPin The sRGB constant Main reads, for the CE-285 pin: one Depth does not read, or, with
 *   srgbLater, one that pass reads after Main; null for an effect with no sRGB constant.
 * @property {string} [srgbLater] A later pass whose pixel stage reads srgbPin and so loses its sRGB flag (CE-285).
 */

// Ours: the two skin entries' environment reflection response (SkinReflection.fxh), which the avatar's build sets.
const SPACE_REFLECTION = { MaterialSpaceReflection: [ 4, [ 0, 0, 0, 0 ], false ] };

// The shipped constants of the double. MaterialDiffuseColor is the Shadow stage's.
const DOUBLE_CONSTANTS = {
    TransformUV0: [ 4, [ 0, 0, 1, 1 ], false ],
    MaterialSpecularCurve: [ 4, [ 0, 50, 0, 0 ], false ],
    MaterialCutoutColor: [ 4, [ 0, 0, 0, 0 ], false ],
    MaterialSpecularFactors: [ 4, [ 1, 0, 0, 0 ], false ],
    WrinkleDarkeningFactor: [ 4, [ 1, 1, 0, 0 ], false ],
    WrinkleNormalStrength1: [ 4, [ 0, 0, 0, 0 ], false ],
    WrinkleNormalStrength2: [ 4, [ 0, 0, 0, 0 ], false ],
    WrinkleNormalStrength3: [ 4, [ 0, 0, 0, 0 ], false ],
    WrinkleParams: [ 4, [ 1, 1, 0, 0 ], false ],
    CutMaskInfluence: [ 1, [ 0 ], false ],
    SkinGlowThreshold: [ 1, [ 2 ], false ],
    SkinGlowSpecularAlpha: [ 1, [ 0 ], false ],
    SkinGlowColor: [ 4, [ 1, 1, 1, 1 ], false ],
    MaterialSpecularColor: [ 4, [ 1, 1, 1, 1 ], true ],
    MaterialLibraryID: [ 4, [ 0, 0, 0, 0 ], false ],
    DecalClip: [ 1, [ 0 ], false ],
    Material2SpecularFactors: [ 4, [ 0.5, 1, 0, 0 ], false ],
    Material2SpecularCurve: [ 4, [ 5, 20, 1, 0 ], false ],
    Material2SpecularColor: [ 4, [ 1, 1, 1, 1 ], false ],
    Material2LibraryID: [ 4, [ 0, 0, 0, 0 ], false ],
    MaterialDiffuseColor: [ 4, [ 1, 1, 1, 1 ], true ]
};

/** @type {SkinEffectTable} */
const DOUBLE = {
    name: "the space skin double",
    effect: "/custom/interior/skinnedavatarbrdfsinglepassskin_double.fx",
    techniques: SKIN_TECHNIQUES,
    constants: DOUBLE_CONSTANTS,
    ours: SPACE_REFLECTION,
    annotations: {
        TransformUV0: [ [ "SasUiDescription", "Transformation data of UV set #0" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        MaterialSpecularCurve: [ [ "Component1", "Secondary Highlight Specular Power" ], [ "Component2", "Primary Highlight Specular Power" ], [ "Component3", "Secondary Highlight intensity" ], [ "Component4", "Specular power for black" ], [ "Group", "Material" ], [ "SasUiDescription", "( Secondary Highlight Specular Power, Primary Highlight Specular Power, Secondary Highlight intensity, Specular Power Gamma )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        MaterialCutoutColor: [ [ "Group", "Material" ], [ "SasUiDescription", "The diffuse alpha fade out color" ], [ "SasUiVisible", true ], [ "UIWidget", "Color" ] ],
        MaterialSpecularFactors: [ [ "Component2", "Skin Specular strength" ], [ "Component3", "Specular alpha Gamma (do nothing = 0.0)" ], [ "Group", "Material" ], [ "SasUiDescription", "( unused, Specular strength, Specular Alpha Gamma, unused )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        WrinkleDarkeningFactor: [ [ "Component1", "Wrinklemap alpha darkening" ], [ "Component2", "Correctionmap alpha darkening" ], [ "Component3", "-" ], [ "Component4", "-" ], [ "Group", "Portrait Shader" ], [ "SasUiDescription", "The wrinkle darkening factors" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        WrinkleNormalStrength1: [ [ "Group", "Portrait Shader" ], [ "SasUiVisible", true ] ],
        WrinkleNormalStrength2: [ [ "Group", "Portrait Shader" ], [ "SasUiVisible", true ] ],
        WrinkleNormalStrength3: [ [ "Group", "Portrait Shader" ], [ "SasUiVisible", true ] ],
        WrinkleParams: [ [ "Component1", "Normal Wrinklemap multiplier" ], [ "Component2", "Normal Correctionmap multiplier" ], [ "Component3", "-" ], [ "Component4", "-" ], [ "Group", "Portrait Shader" ], [ "SasUiDescription", "( WrinkleMap, CorrectionMap, -, - )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        CutMaskInfluence: [ [ "Group", "Cutmask" ], [ "SasUiDescription", "" ], [ "SasUiVisible", true ] ],
        SkinGlowThreshold: [ [ "Group", "SkinGlow" ], [ "SasUiDescription", "Gloss map over this value becomes skin glow" ], [ "SasUiVisible", true ] ],
        SkinGlowSpecularAlpha: [ [ "Group", "SkinGlow" ], [ "SasUiDescription", "This is the glossiness value for glowing areas." ], [ "SasUiVisible", true ] ],
        SkinGlowColor: [ [ "Group", "SkinGlow" ], [ "SasUiDescription", "Skin Glow color" ], [ "SasUiVisible", true ], [ "UIWidget", "Color" ] ],
        MaterialSpecularColor: [ [ "Group", "Material" ], [ "SasUiDescription", "The specular color" ], [ "SasUiVisible", true ], [ "Tr2sRGB", true ], [ "UIWidget", "Color" ] ],
        MaterialLibraryID: [ [ "Component1", "ID" ], [ "Group", "Material" ], [ "SasUiDescription", "( ID from Material Library, unused, unused, unused )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        DecalClip: [ [ "Group", "DecalClip" ], [ "SasUiDescription", "Decal clipping = 1.0, Opaque clipping = 0.0" ], [ "SasUiVisible", true ] ],
        Material2SpecularFactors: [ [ "Component1", "Additive Factor" ], [ "Component2", "Mult Factor" ], [ "Group", "Material2" ], [ "SasUiDescription", "( Add factor, Mult factor, unused, unused )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        Material2SpecularCurve: [ [ "Component1", "Specular1 Power" ], [ "Component2", "Specular2 Power" ], [ "Component3", "Specular1/Specular2 Ratio" ], [ "Group", "Material2" ], [ "SasUiDescription", "( Specular1 Power, Specular2 Power, Specular1/Specular2 ratio, unused )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        Material2SpecularColor: [ [ "Group", "Material2" ], [ "SasUiDescription", "The specular color" ], [ "SasUiVisible", true ], [ "UIWidget", "Color" ] ],
        Material2LibraryID: [ [ "Component1", "ID" ], [ "Group", "Material2" ], [ "SasUiDescription", "( ID from Material Library, unused, unused, unused )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        MaterialDiffuseColor: [ [ "Group", "Material" ], [ "SasUiDescription", "The material diffuse color" ], [ "SasUiVisible", true ], [ "Tr2sRGB", true ], [ "UIWidget", "Color" ] ]
    },
    textures: {
        NormalMap: [ false, [ "SasUiVisible" ] ],
        WrinkleNormalMap: [ false, [ "SasUiVisible" ] ],
        WrinkleNormalCorrectionMap: [ false, [ "SasUiVisible" ] ],
        WrinkleDiffuseMap: [ false, [ "SasUiVisible" ] ],
        WrinkleZoneMap: [ false, [ "SasUiVisible" ] ],
        SpecularMap: [ true, [ "SasUiVisible", "Tr2sRGB" ] ],
        DiffuseMap: [ true, [ "SasUiVisible", "Tr2sRGB" ] ],
        FresnelLookupMap: [ false, [ "SasUiVisible" ] ],
        CutMaskMap: [ false, [ "SasUiVisible" ] ]
    },
    pixelResources: {
        Main: [ "NormalMap", "WrinkleNormalMap", "WrinkleNormalCorrectionMap", "WrinkleDiffuseMap", "WrinkleZoneMap", "SpecularMap", "DiffuseMap", "FresnelLookupMap", "CutMaskMap", ...MAIN_SCENE_RESOURCES ],
        SSSSS: [ "NormalMap", "WrinkleNormalMap", "WrinkleNormalCorrectionMap", "WrinkleDiffuseMap", "WrinkleZoneMap", "SpecularMap", "DiffuseMap", "FresnelLookupMap", "CutMaskMap", ...SSSSS_SCENE_RESOURCES ],
        Depth: [ "NormalMap", "WrinkleNormalMap", "WrinkleNormalCorrectionMap", "WrinkleZoneMap", "DiffuseMap", "CutMaskMap" ],
        Picking: [],
        Shadow: [ "DiffuseMap", "CutMaskMap" ]
    },
    stageConstants: {
        // SSSSS reads Main's constants but the glow colour.
        passNames: { SSSSS: Object.keys(DOUBLE_CONSTANTS).filter(n => n !== "MaterialDiffuseColor" && n !== "SkinGlowColor") },
        main: "the Main pixel stage reads the shipped Main's 20 constants; MaterialDiffuseColor is the Shadow stage's alone, and Shadow reads DecalClip, as Main and Depth cut by it",
        mainNames: Object.keys(DOUBLE_CONSTANTS).filter(n => n !== "MaterialDiffuseColor"),
        shadowNames: [ "CutMaskInfluence", "DecalClip", "MaterialDiffuseColor" ]
    },
    skinSampler: [ 3, 2, 2, 1, 1, 3, 4 ],
    // FresnelLookupMap's static sampler (DiffuseScatterSampler).
    scatterSampler: [ 2, 2, 0, 3, 3, 3, 16 ],
    stageSamplers: {
        Main: [ "EveSpaceSceneEnvMapSampler", "LightProfileSampler", "ShadowMapAtlasSampler", "GlowMapSampler", "DiffuseMapSampler" ],
        Depth: [ "GlowMapSampler", "DiffuseMapSampler" ],
        Picking: [],
        Shadow: [ "GlowMapSampler", "DiffuseMapSampler" ]
    },
    ownSamplers: {},
    renderStates: SKIN_STATES,
    lit: "Main",
    srgbPin: "MaterialSpecularColor"
};

// The shipped Main's states. Carbon's FX names: SEPARATEALPHABLENDENABLE 206, SRCBLENDALPHA 207, DESTBLENDALPHA 208;
// ONE 2.
const DOUBLE_MAIN_STATES = [ [ 206, 1 ], [ 207, 2 ], [ 208, 2 ] ];

/** @type {SkinEffectTable} */
const DOUBLE_TRANSPARENT = {
    ...DOUBLE,
    name: "the space transparent skin double",
    effect: "/custom/interior/skinnedavatarbrdfsinglepassskin_double_transparent.fx",
    // No Depth and no SSSSS: a transparent entry has neither. No environment reflection: only the two skin entries add it.
    techniques: [ "Main", "Picking", "Shadow" ],
    ours: {},
    // Its Main pixel stage binds 16 texture units (the skin's 9 maps, the environment map, the sun shadow map, and the
    // V5 lights' 3 textures and 2 buffers), 15 on WebGL2 without the ray-traced mask. No SSAO map: a transparent entry
    // applies none.
    pixelResources: {
        Main: [ "NormalMap", "WrinkleNormalMap", "WrinkleNormalCorrectionMap", "WrinkleDiffuseMap", "WrinkleZoneMap", "SpecularMap", "DiffuseMap", "FresnelLookupMap", "CutMaskMap", ...MAIN_SCENE_RESOURCES.filter(r => r !== "SSAOMap") ],
        Picking: [],
        Shadow: [ "DiffuseMap", "CutMaskMap" ]
    },
    stageConstants: { ...DOUBLE.stageConstants, passNames: {} },
    stageSamplers: {
        Main: DOUBLE.stageSamplers.Main,
        Picking: [],
        Shadow: DOUBLE.stageSamplers.Shadow
    },
    renderStates: {
        title: "Main takes the shipped Main's states (SeparateAlphaBlendEnable 1, SrcBlendAlpha ONE, DestBlendAlpha ONE), Shadow the quad v5 caster's, Picking none",
        states: { Main: DOUBLE_MAIN_STATES, Picking: [], Shadow: CASTER_STATES.states.Shadow }
    }
};

const SINGLE_CONSTANTS = {
    TransformUV0: [ 4, [ 0, 0, 1, 1 ], false ],
    MaterialCutoutColor: [ 4, [ 0, 0, 0, 0 ], false ],
    MaterialSpecularFactors: [ 4, [ 1, 0, 0, 0 ], false ],
    WrinkleDarkeningFactor: [ 4, [ 1, 1, 0, 0 ], false ],
    WrinkleNormalStrength1: [ 4, [ 0, 0, 0, 0 ], false ],
    WrinkleNormalStrength2: [ 4, [ 0, 0, 0, 0 ], false ],
    WrinkleNormalStrength3: [ 4, [ 0, 0, 0, 0 ], false ],
    WrinkleParams: [ 4, [ 1, 1, 0, 0 ], false ],
    CutMaskInfluence: [ 1, [ 0 ], false ],
    SkinGlowThreshold: [ 1, [ 2 ], false ],
    SkinGlowSpecularAlpha: [ 1, [ 0 ], false ],
    SkinGlowColor: [ 4, [ 1, 1, 1, 1 ], false ],
    MaterialSpecularColor: [ 4, [ 1, 1, 1, 1 ], true ],
    DecalClip: [ 1, [ 0 ], false ]
};

/** @type {SkinEffectTable} */
const SINGLE = {
    name: "the space skin single",
    effect: "/custom/interior/skinnedavatarbrdfsinglepassskin_single.fx",
    techniques: SKIN_TECHNIQUES,
    // Main lights no specular, so it binds 16 textures and WebGL2 compiles the whole effect.
    constants: SINGLE_CONSTANTS,
    ours: SPACE_REFLECTION,
    annotations: {
        TransformUV0: [ [ "SasUiDescription", "Transformation data of UV set #0" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        MaterialCutoutColor: [ [ "Group", "Material" ], [ "SasUiDescription", "The diffuse alpha fade out color" ], [ "SasUiVisible", true ], [ "UIWidget", "Color" ] ],
        MaterialSpecularFactors: [ [ "Component2", "Skin Specular strength" ], [ "Component3", "Specular alpha Gamma (do nothing = 0.0)" ], [ "Group", "Material" ], [ "SasUiDescription", "( unused, Specular strength, Specular Alpha Gamma, unused )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        WrinkleDarkeningFactor: [ [ "Component1", "Wrinklemap alpha darkening" ], [ "Component2", "Correctionmap alpha darkening" ], [ "Component3", "-" ], [ "Component4", "-" ], [ "Group", "Portrait Shader" ], [ "SasUiDescription", "The wrinkle darkening factors" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        WrinkleNormalStrength1: [ [ "Group", "Portrait Shader" ], [ "SasUiVisible", true ] ],
        WrinkleNormalStrength2: [ [ "Group", "Portrait Shader" ], [ "SasUiVisible", true ] ],
        WrinkleNormalStrength3: [ [ "Group", "Portrait Shader" ], [ "SasUiVisible", true ] ],
        WrinkleParams: [ [ "Component1", "Normal Wrinklemap multiplier" ], [ "Component2", "Normal Correctionmap multiplier" ], [ "Component3", "-" ], [ "Component4", "-" ], [ "Group", "Portrait Shader" ], [ "SasUiDescription", "( WrinkleMap, CorrectionMap, -, - )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        CutMaskInfluence: [ [ "Group", "Cutmask" ], [ "SasUiDescription", "" ], [ "SasUiVisible", true ] ],
        SkinGlowThreshold: [ [ "Group", "SkinGlow" ], [ "SasUiDescription", "Gloss map over this value becomes skin glow" ], [ "SasUiVisible", true ] ],
        SkinGlowSpecularAlpha: [ [ "Group", "SkinGlow" ], [ "SasUiDescription", "This is the glossiness value for glowing areas." ], [ "SasUiVisible", true ] ],
        SkinGlowColor: [ [ "Group", "SkinGlow" ], [ "SasUiDescription", "Skin Glow color" ], [ "SasUiVisible", true ], [ "UIWidget", "Color" ] ],
        MaterialSpecularColor: [ [ "Group", "Material" ], [ "SasUiDescription", "The specular color" ], [ "SasUiVisible", true ], [ "Tr2sRGB", true ], [ "UIWidget", "Color" ] ],
        DecalClip: [ [ "Group", "DecalClip" ], [ "SasUiDescription", "Decal clipping = 1.0, Opaque clipping = 0.0" ], [ "SasUiVisible", true ] ]
    },
    // BeckmannLookup has no annotations.
    textures: {
        NormalMap: [ false, [ "SasUiVisible" ] ],
        WrinkleNormalMap: [ false, [ "SasUiVisible" ] ],
        WrinkleNormalCorrectionMap: [ false, [ "SasUiVisible" ] ],
        WrinkleDiffuseMap: [ false, [ "SasUiVisible" ] ],
        WrinkleZoneMap: [ false, [ "SasUiVisible" ] ],
        SpecularMap: [ true, [ "SasUiVisible", "Tr2sRGB" ] ],
        DiffuseMap: [ true, [ "SasUiVisible", "Tr2sRGB" ] ],
        BeckmannLookup: [ false, [] ],
        CutMaskMap: [ false, [ "SasUiVisible" ] ]
    },
    pixelResources: {
        // Main lights no specular, so BeckmannLookup, which only the Beckmann lobe reads, moves to SSSSS.
        Main: [ "NormalMap", "WrinkleNormalMap", "WrinkleNormalCorrectionMap", "WrinkleDiffuseMap", "WrinkleZoneMap", "SpecularMap", "DiffuseMap", "CutMaskMap", ...MAIN_SCENE_RESOURCES ],
        SSSSS: [ "NormalMap", "WrinkleNormalMap", "WrinkleNormalCorrectionMap", "WrinkleDiffuseMap", "WrinkleZoneMap", "SpecularMap", "DiffuseMap", "BeckmannLookup", "CutMaskMap", ...SSSSS_SCENE_RESOURCES ],
        Depth: [ "NormalMap", "WrinkleNormalMap", "WrinkleNormalCorrectionMap", "WrinkleZoneMap", "DiffuseMap", "CutMaskMap" ],
        Picking: [],
        Shadow: [ "CutMaskMap" ]
    },
    stageConstants: {
        // SSSSS reads all but the glow colour; Main all but MaterialSpecularFactors, which only the specular reads.
        passNames: { SSSSS: Object.keys(SINGLE_CONSTANTS).filter(n => n !== "SkinGlowColor") },
        main: "the Main pixel stage reads the shipped Main's constants but MaterialSpecularFactors, which SSSSS reads; Shadow reads CutMaskInfluence, as shipped, and DecalClip, as Main and Depth cut by it",
        mainNames: Object.keys(SINGLE_CONSTANTS).filter(n => n !== "MaterialSpecularFactors"),
        shadowNames: [ "CutMaskInfluence", "DecalClip" ]
    },
    skinSampler: [ 3, 2, 2, 1, 1, 3, 4 ],
    // BeckmannLookup's static sampler (DiffuseScatterSampler).
    scatterSampler: [ 2, 2, 0, 3, 3, 3, 16 ],
    stageSamplers: {
        Main: [ "EveSpaceSceneEnvMapSampler", "LightProfileSampler", "ShadowMapAtlasSampler", "GlowMapSampler", "DiffuseMapSampler" ],
        Depth: [ "GlowMapSampler", "DiffuseMapSampler" ],
        Picking: [],
        Shadow: [ "GlowMapSampler" ]
    },
    ownSamplers: {},
    renderStates: SKIN_STATES,
    lit: "Main",
    srgbPin: "MaterialSpecularColor"
};

const LINEAR_CONSTANTS = {
    TransformUV0: [ 4, [ 0, 0, 1, 1 ], false ],
    MaterialDiffuseColor: [ 4, [ 1, 1, 1, 1 ], true ],
    MaterialSpecularCurve: [ 4, [ 0, 50, 0, 0 ], false ],
    MaterialCutoutColor: [ 4, [ 0, 0, 0, 0 ], false ],
    MaterialSpecularFactors: [ 4, [ 1, 0, 0, 0 ], false ],
    CutMaskInfluence: [ 1, [ 0 ], false ],
    SkinGlowThreshold: [ 1, [ 2 ], false ],
    SkinGlowSpecularAlpha: [ 1, [ 0 ], false ],
    SkinGlowColor: [ 4, [ 1, 1, 1, 1 ], false ],
    MaterialSpecularColor: [ 4, [ 1, 1, 1, 1 ], true ],
    MaterialLibraryID: [ 4, [ 0, 0, 0, 0 ], false ],
    MaterialCubeReflection: [ 4, [ 0, 0, 1, 0 ], false ],
    MaterialCubeReflectionControl: [ 4, [ 0, 0, 0, 0 ], false ],
    MaterialCubeReflectionColor: [ 4, [ 1, 1, 1, 1 ], true ],
    DecalClip: [ 1, [ 0 ], false ]
};

/** @type {SkinEffectTable} */
const LINEAR = {
    name: "the space linear BRDF",
    effect: "/custom/interior/skinnedavatarbrdflinear.fx",
    techniques: TECHNIQUES,
    // Its Main pixel stage binds 15 texture units (7 maps, the environment map, the sun shadow and SSAO maps, and the
    // V5 lights' 3 textures and 2 buffers), within WebGL2's 16.
    constants: LINEAR_CONSTANTS,
    annotations: {
        TransformUV0: [ [ "SasUiDescription", "Transformation data of UV set #0" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        MaterialDiffuseColor: [ [ "Group", "Material" ], [ "SasUiDescription", "The material diffuse color" ], [ "SasUiVisible", true ], [ "Tr2sRGB", true ], [ "UIWidget", "Color" ] ],
        MaterialSpecularCurve: [ [ "Component1", "Secondary Highlight Specular Power" ], [ "Component2", "Primary Highlight Specular Power" ], [ "Component3", "Secondary Highlight intensity" ], [ "Component4", "Specular power for black" ], [ "Group", "Material" ], [ "SasUiDescription", "( Secondary Highlight Specular Power, Primary Highlight Specular Power, Secondary Highlight intensity, Specular Power Gamma )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        MaterialCutoutColor: [ [ "Group", "Material" ], [ "SasUiDescription", "The diffuse alpha fade out color" ], [ "SasUiVisible", true ], [ "UIWidget", "Color" ] ],
        MaterialSpecularFactors: [ [ "Component1", "Additive specular" ], [ "Component2", "Multiplied specular" ], [ "Component3", "Specular alpha Gamma (do nothing = 0.0)" ], [ "Group", "Material" ], [ "SasUiDescription", "( Add factor, Mult factor, Specular Alpha Gamma, unused )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        CutMaskInfluence: [ [ "Group", "Cutmask" ], [ "SasUiDescription", "" ], [ "SasUiVisible", true ] ],
        SkinGlowThreshold: [ [ "Group", "SkinGlow" ], [ "SasUiDescription", "Gloss map over this value becomes skin glow" ], [ "SasUiVisible", true ] ],
        SkinGlowSpecularAlpha: [ [ "Group", "SkinGlow" ], [ "SasUiDescription", "This is the glossiness value for glowing areas." ], [ "SasUiVisible", true ] ],
        SkinGlowColor: [ [ "Group", "SkinGlow" ], [ "SasUiDescription", "Skin Glow color" ], [ "SasUiVisible", true ], [ "UIWidget", "Color" ] ],
        MaterialSpecularColor: [ [ "Group", "Material" ], [ "SasUiDescription", "The specular color" ], [ "SasUiVisible", true ], [ "Tr2sRGB", true ], [ "UIWidget", "Color" ] ],
        MaterialLibraryID: [ [ "Component1", "ID" ], [ "Group", "Material" ], [ "SasUiDescription", "( ID from Material Library, unused, unused, unused )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        MaterialCubeReflection: [ [ "Component1", "Cube Reflection Intensity" ], [ "Component2", "Cube Reflection Fresnel Power" ], [ "Component3", "Gamma (do nothing = 1.0)" ], [ "Group", "Material" ], [ "SasUiDescription", "( -, Use specmap, Mipmap bias, - )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        MaterialCubeReflectionControl: [ [ "Component1", "Use specmap" ], [ "Component2", "Mipmap bias" ], [ "Component3", "Specalpha mipmap bias scale" ], [ "Group", "Material" ], [ "SasUiDescription", "" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        MaterialCubeReflectionColor: [ [ "Group", "Material" ], [ "SasUiDescription", "The cube reflection color" ], [ "SasUiVisible", true ], [ "Tr2sRGB", true ], [ "UIWidget", "Color" ] ],
        DecalClip: [ [ "Group", "DecalClip" ], [ "SasUiDescription", "Decal clipping = 1.0, Opaque clipping = 0.0" ], [ "SasUiVisible", true ] ]
    },
    textures: {
        NormalMap: [ false, [ "SasUiVisible" ] ],
        SpecularMap: [ true, [ "SasUiVisible", "Tr2sRGB" ] ],
        DiffuseMap: [ true, [ "SasUiVisible", "Tr2sRGB" ] ],
        ClothingReflectionCube: [ true, [ "Tr2sRGB" ] ],
        FresnelLookupMap: [ false, [ "SasUiVisible" ] ],
        ColorNdotLLookupMap: [ false, [ "SasUiVisible" ] ],
        CutMaskMap: [ false, [ "SasUiVisible" ] ]
    },
    pixelResources: {
        Main: [ "NormalMap", "SpecularMap", "DiffuseMap", "ClothingReflectionCube", "FresnelLookupMap", "ColorNdotLLookupMap", "CutMaskMap", ...MAIN_SCENE_RESOURCES ],
        Depth: [ "NormalMap", "DiffuseMap", "CutMaskMap" ],
        Picking: [],
        Shadow: [ "CutMaskMap" ]
    },
    stageConstants: {
        passNames: {},
        main: "the Main pixel stage reads the shipped Main's 14 constants; Shadow reads CutMaskInfluence and DecalClip, as shipped",
        mainNames: Object.keys(LINEAR_CONSTANTS).filter(n => n !== "TransformUV0"),
        shadowNames: [ "CutMaskInfluence", "DecalClip" ]
    },
    skinSampler: [ 3, 2, 2, 1, 1, 3, 4 ],
    // FresnelLookupMap's and ColorNdotLLookupMap's static sampler (DiffuseScatterSampler).
    scatterSampler: [ 2, 2, 0, 3, 3, 3, 16 ],
    stageSamplers: {
        Main: [ "EveSpaceSceneEnvMapSampler", "LightProfileSampler", "ShadowMapAtlasSampler", "GlowMapSampler", "DiffuseMapSampler", "ClothingReflectionCubeSampler" ],
        Depth: [ "GlowMapSampler", "DiffuseMapSampler" ],
        Picking: [],
        Shadow: [ "GlowMapSampler" ]
    },
    // ANISOTROPIC / LINEAR / LINEAR, CLAMP on all three, max anisotropy 16.
    ownSamplers: { ClothingReflectionCubeSampler: [ 3, 2, 2, 3, 3, 3, 16 ] },
    renderStates: CASTER_STATES,
    lit: "Main",
    srgbPin: "MaterialSpecularColor"
};

// The gamma BRDF's shipped constants, but for the sRGB decode: the shipped container flags none sRGB, and our effect
// decodes MaterialDiffuseColor, MaterialSpecularColor and MaterialCubeReflectionColor as sRGB, as the linear BRDF
// flags them.
const BRDF_CONSTANTS = {
    TransformUV0: [ 4, [ 0, 0, 1, 1 ], false ],
    MaterialDiffuseColor: [ 4, [ 1, 1, 1, 1 ], true ],
    MaterialSpecularCurve: [ 4, [ 0, 50, 0, 0 ], false ],
    MaterialCutoutColor: [ 4, [ 0, 0, 0, 0 ], false ],
    MaterialSpecularFactors: [ 4, [ 1, 0, 0, 0 ], false ],
    CutMaskInfluence: [ 1, [ 0 ], false ],
    SkinGlowThreshold: [ 1, [ 2 ], false ],
    SkinGlowSpecularAlpha: [ 1, [ 0 ], false ],
    SkinGlowColor: [ 4, [ 1, 1, 1, 1 ], false ],
    MaterialSpecularColor: [ 4, [ 1, 1, 1, 1 ], true ],
    MaterialLibraryID: [ 4, [ 0, 0, 0, 0 ], false ],
    MaterialCubeReflection: [ 4, [ 0, 0, 1, 0 ], false ],
    MaterialCubeReflectionControl: [ 4, [ 0, 0, 0, 0 ], false ],
    MaterialCubeReflectionColor: [ 4, [ 1, 1, 1, 1 ], true ],
    DecalClip: [ 1, [ 0 ], false ]
};

/** @type {SkinEffectTable} */
const BRDF = {
    name: "the space gamma BRDF",
    effect: "/custom/interior/skinnedavatarbrdf.fx",
    techniques: TECHNIQUES,
    // Its Main pixel stage binds 15 texture units (7 maps, the environment map, the sun shadow and SSAO maps, and the
    // V5 lights' 3 textures and 2 buffers), within WebGL2's 16.
    constants: BRDF_CONSTANTS,
    // The shipped annotations; the decode adds Tr2sRGB to MaterialDiffuseColor, MaterialSpecularColor and
    // MaterialCubeReflectionColor.
    annotations: {
        TransformUV0: [ [ "SasUiDescription", "Transformation data of UV set #0" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        MaterialDiffuseColor: [ [ "Group", "Material" ], [ "SasUiDescription", "The material diffuse color" ], [ "SasUiVisible", true ], [ "Tr2sRGB", true ], [ "UIWidget", "Color" ] ],
        MaterialSpecularCurve: [ [ "Component1", "Secondary Highlight Specular Power" ], [ "Component2", "Primary Highlight Specular Power" ], [ "Component3", "Secondary Highlight intensity" ], [ "Component4", "Specular power for black" ], [ "Group", "Material" ], [ "SasUiDescription", "( Secondary Highlight Specular Power, Primary Highlight Specular Power, Secondary Highlight intensity, Specular Power Gamma )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        MaterialCutoutColor: [ [ "Group", "Material" ], [ "SasUiDescription", "The diffuse alpha fade out color" ], [ "SasUiVisible", true ], [ "UIWidget", "Color" ] ],
        MaterialSpecularFactors: [ [ "Component1", "Additive specular" ], [ "Component2", "Multiplied specular" ], [ "Component3", "Specular alpha Gamma (do nothing = 0.0)" ], [ "Group", "Material" ], [ "SasUiDescription", "( Add factor, Mult factor, Specular Alpha Gamma, unused )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        CutMaskInfluence: [ [ "Group", "Cutmask" ], [ "SasUiDescription", "" ], [ "SasUiVisible", true ] ],
        SkinGlowThreshold: [ [ "Group", "SkinGlow" ], [ "SasUiDescription", "Gloss map over this value becomes skin glow" ], [ "SasUiVisible", true ] ],
        SkinGlowSpecularAlpha: [ [ "Group", "SkinGlow" ], [ "SasUiDescription", "This is the glossiness value for glowing areas." ], [ "SasUiVisible", true ] ],
        SkinGlowColor: [ [ "Group", "SkinGlow" ], [ "SasUiDescription", "Skin Glow color" ], [ "SasUiVisible", true ], [ "UIWidget", "Color" ] ],
        MaterialSpecularColor: [ [ "Group", "Material" ], [ "SasUiDescription", "The specular color" ], [ "SasUiVisible", true ], [ "Tr2sRGB", true ], [ "UIWidget", "Color" ] ],
        MaterialLibraryID: [ [ "Component1", "ID" ], [ "Group", "Material" ], [ "SasUiDescription", "( ID from Material Library, unused, unused, unused )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        MaterialCubeReflection: [ [ "Component1", "Cube Reflection Intensity" ], [ "Component2", "Cube Reflection Fresnel Power" ], [ "Component3", "Gamma (do nothing = 1.0)" ], [ "Group", "Material" ], [ "SasUiDescription", "( -, Use specmap, Mipmap bias, - )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        MaterialCubeReflectionControl: [ [ "Component1", "Use specmap" ], [ "Component2", "Mipmap bias" ], [ "Component3", "Specalpha mipmap bias scale" ], [ "Group", "Material" ], [ "SasUiDescription", "" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        MaterialCubeReflectionColor: [ [ "Group", "Material" ], [ "SasUiDescription", "The cube reflection color" ], [ "SasUiVisible", true ], [ "Tr2sRGB", true ], [ "UIWidget", "Color" ] ],
        DecalClip: [ [ "Group", "DecalClip" ], [ "SasUiDescription", "Decal clipping = 1.0, Opaque clipping = 0.0" ], [ "SasUiVisible", true ] ]
    },
    // The shipped material textures; the decode flags SpecularMap, DiffuseMap and ClothingReflectionCube sRGB, with Tr2sRGB.
    // The shipped ShadowCubeMap0 and ShadowCubeMap1 are the interior shadows the V5 entry replaces.
    textures: {
        NormalMap: [ false, [ "SasUiVisible" ] ],
        SpecularMap: [ true, [ "SasUiVisible", "Tr2sRGB" ] ],
        DiffuseMap: [ true, [ "SasUiVisible", "Tr2sRGB" ] ],
        ClothingReflectionCube: [ true, [ "Tr2sRGB" ] ],
        FresnelLookupMap: [ false, [ "SasUiVisible" ] ],
        ColorNdotLLookupMap: [ false, [ "SasUiVisible" ] ],
        CutMaskMap: [ false, [ "SasUiVisible" ] ]
    },
    pixelResources: {
        Main: [ "NormalMap", "SpecularMap", "DiffuseMap", "ClothingReflectionCube", "FresnelLookupMap", "ColorNdotLLookupMap", "CutMaskMap", ...MAIN_SCENE_RESOURCES ],
        Depth: [ "NormalMap", "DiffuseMap", "CutMaskMap" ],
        Picking: [],
        Shadow: [ "CutMaskMap" ]
    },
    stageConstants: {
        passNames: {},
        main: "the Main pixel stage reads the shipped Main's 14 constants; Shadow reads CutMaskInfluence and DecalClip, as shipped",
        mainNames: Object.keys(BRDF_CONSTANTS).filter(n => n !== "TransformUV0"),
        shadowNames: [ "CutMaskInfluence", "DecalClip" ]
    },
    skinSampler: [ 3, 2, 2, 1, 1, 3, 4 ],
    // FresnelLookupMap's and ColorNdotLLookupMap's static sampler (FresnelLookupMapSampler).
    scatterSampler: [ 2, 2, 0, 3, 3, 3, 16 ],
    // FresnelLookupMapSampler's record is LightProfileSampler's, as the linear BRDF's DiffuseScatterSampler is; no
    // other name is the shipped container's.
    stageSamplers: {
        Main: [ "EveSpaceSceneEnvMapSampler", "LightProfileSampler", "ShadowMapAtlasSampler", "GlowMapSampler", "DiffuseMapSampler", "ShadowCubeMap0Sampler" ],
        Depth: [ "GlowMapSampler", "DiffuseMapSampler" ],
        Picking: [],
        Shadow: [ "GlowMapSampler" ]
    },
    // ClothingReflectionCube's sampler, as the shipped container names it: ANISOTROPIC / LINEAR / LINEAR, CLAMP on all
    // three, max anisotropy 16.
    ownSamplers: { ShadowCubeMap0Sampler: [ 3, 2, 2, 3, 3, 3, 16 ] },
    renderStates: CASTER_STATES,
    lit: "Main",
    srgbPin: "MaterialSpecularColor"
};

/**
 * A BRDF's transparent entry: the BRDF's inputs, with Main, Picking and Shadow, and Main's shipped states.
 *
 * @param {SkinEffectTable} table The BRDF.
 * @param {string} name The entry's name.
 * @param {string} effect The entry's library path.
 * @returns {SkinEffectTable} The entry.
 */
function transparentEntry(table, name, effect)
{
    return {
        ...table,
        name,
        effect,
        // No Depth: a transparent entry has none.
        techniques: [ "Main", "Picking", "Shadow" ],
        // Its Main pixel stage binds 14 texture units, the BRDF's but the SSAO map: a transparent entry applies none.
        pixelResources: { Main: table.pixelResources.Main.filter(r => r !== "SSAOMap"), Picking: [], Shadow: table.pixelResources.Shadow },
        stageSamplers: { Main: table.stageSamplers.Main, Picking: [], Shadow: table.stageSamplers.Shadow },
        renderStates: {
            title: "Main takes the shipped Main's states (SeparateAlphaBlendEnable 1, SrcBlendAlpha ONE, DestBlendAlpha ONE), Shadow the quad v5 caster's, Picking none",
            states: { Main: DOUBLE_MAIN_STATES, Picking: [], Shadow: CASTER_STATES.states.Shadow }
        }
    };
}

/** @type {SkinEffectTable} */
const LINEAR_TRANSPARENT = transparentEntry(LINEAR, "the space transparent linear BRDF", "/custom/interior/skinnedavatarbrdflinear_transparent.fx");

/** @type {SkinEffectTable} */
const BRDF_TRANSPARENT = transparentEntry(BRDF, "the space transparent gamma BRDF", "/custom/interior/skinnedavatarbrdf_transparent.fx");

const PORTRAIT_CONSTANTS = {
    TransformUV0: [ 4, [ 0, 0, 1, 1 ], false ],
    MaterialDiffuseColor: [ 4, [ 1, 1, 1, 1 ], true ],
    MaterialSpecularCurve: [ 4, [ 0, 50, 0, 0 ], false ],
    MaterialSpecularFactors: [ 4, [ 1, 0, 0, 0 ], false ],
    MaterialSpecularColor: [ 4, [ 1, 1, 1, 1 ], true ],
    DiffuseColor: [ 4, [ 1, 1, 1, 1 ], false ],
    ShadingOptions: [ 4, [ 1, 0, 0, 0 ], false ]
};

/** @type {SkinEffectTable} */
const PORTRAIT = {
    name: "the space portrait BRDF",
    effect: "/custom/interior/portraitbasic.fx",
    // No Shadow, as shipped.
    techniques: [ "Main", "Depth", "Picking" ],
    // Its Main pixel stage binds 11 texture units (3 maps, the environment map, the sun shadow and SSAO maps, and the
    // V5 lights' 3 textures and 2 buffers), within WebGL2's 16.
    constants: PORTRAIT_CONSTANTS,
    annotations: {
        TransformUV0: [ [ "SasUiDescription", "Transformation data of UV set #0" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        MaterialDiffuseColor: [ [ "Group", "Material" ], [ "SasUiDescription", "The material diffuse color" ], [ "SasUiVisible", true ], [ "Tr2sRGB", true ], [ "UIWidget", "Color" ] ],
        MaterialSpecularCurve: [ [ "Component1", "Secondary Highlight Specular Power" ], [ "Component2", "Primary Highlight Specular Power" ], [ "Component3", "Secondary Highlight intensity" ], [ "Component4", "Specular power for black" ], [ "Group", "Material" ], [ "SasUiDescription", "( Secondary Highlight Specular Power, Primary Highlight Specular Power, Secondary Highlight intensity, Specular Power Gamma )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        MaterialSpecularFactors: [ [ "Component1", "Additive specular" ], [ "Component2", "Multiplied specular" ], [ "Component3", "Specular alpha Gamma (do nothing = 0.0)" ], [ "Group", "Material" ], [ "SasUiDescription", "( Add factor, Mult factor, Specular Alpha Gamma, unused )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        MaterialSpecularColor: [ [ "Group", "Material" ], [ "SasUiDescription", "The specular color" ], [ "SasUiVisible", true ], [ "Tr2sRGB", true ], [ "UIWidget", "Color" ] ],
        DiffuseColor: [ [ "Group", "Material" ], [ "SasUiDescription", "Diffuse color" ], [ "SasUiVisible", true ], [ "UIWidget", "Color" ] ],
        ShadingOptions: [ [ "Component1", "Ambient scaling" ], [ "Component2", "-" ], [ "Component3", "-" ], [ "Component4", "-" ], [ "Group", "Shading" ], [ "SasUiDescription", "Shader options" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ]
    },
    textures: {
        NormalMap: [ false, [ "SasUiVisible" ] ],
        SpecularMap: [ true, [ "SasUiVisible", "Tr2sRGB" ] ],
        DiffuseMap: [ true, [ "SasUiVisible", "Tr2sRGB" ] ]
    },
    pixelResources: {
        Main: [ "NormalMap", "SpecularMap", "DiffuseMap", ...MAIN_SCENE_RESOURCES ],
        Depth: [ "NormalMap" ],
        Picking: []
    },
    stageConstants: {
        passNames: {},
        main: "the Main pixel stage reads the shipped Main's 6 constants",
        mainNames: Object.keys(PORTRAIT_CONSTANTS).filter(n => n !== "TransformUV0")
    },
    skinSampler: [ 3, 2, 2, 1, 1, 3, 4 ],
    stageSamplers: {
        Main: [ "EveSpaceSceneEnvMapSampler", "LightProfileSampler", "ShadowMapAtlasSampler", "GlowMapSampler", "DiffuseMapSampler" ],
        Depth: [ "GlowMapSampler" ],
        Picking: []
    },
    ownSamplers: {},
    // CULLMODE 22 at NONE (1) on Main, as shipped, and on Depth, which draws what Main draws.
    renderStates: {
        title: "Main and Depth are drawn two-sided (CullMode NONE), as the shipped Main; Picking takes no states",
        states: { Main: [ [ 22, 1 ] ], Depth: [ [ 22, 1 ] ], Picking: [] }
    },
    lit: "Main",
    srgbPin: "MaterialSpecularColor"
};

const EYE_CONSTANTS = {
    TransformUV0: [ 4, [ 0, 0, 1, 1 ], false ],
    MaterialDiffuseColor: [ 4, [ 1, 1, 1, 1 ], true ],
    EyeOptions: [ 4, [ 0.5, 1, Math.fround(1.1347), Math.fround(2.0662) ], false ],
    EyeOptions2: [ 4, [ 500, 50, Math.fround(3.6074), 0 ], false ]
};

/** @type {SkinEffectTable} */
const EYE = {
    name: "the space eye shader",
    effect: "/custom/interior/eyeshader.fx",
    // No Shadow, as shipped.
    techniques: [ "Main", "Depth", "Picking" ],
    // Its Main pixel stage binds 12 texture units (4 maps, the environment map, the sun shadow and SSAO maps, and the
    // V5 lights' 3 textures and 2 buffers), within WebGL2's 16.
    constants: EYE_CONSTANTS,
    annotations: {
        TransformUV0: [ [ "SasUiDescription", "Transformation data of UV set #0" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        MaterialDiffuseColor: [ [ "Group", "Material" ], [ "SasUiDescription", "The material diffuse color" ], [ "SasUiVisible", true ], [ "Tr2sRGB", true ], [ "UIWidget", "Color" ] ],
        EyeOptions: [ [ "Component1", "Reflection map intensity" ], [ "Component2", "Diffuse strength" ], [ "Component3", "Specular strength" ], [ "Component4", "Caustic strength" ], [ "Group", "Eyes" ], [ "SasUiDescription", "Options for the eye shader" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        EyeOptions2: [ [ "Component1", "Max Specular power" ], [ "Component2", "Caustic Specular power" ], [ "Component3", "Diffuse normal scale" ], [ "Component4", "unused" ], [ "Group", "Eyes" ], [ "SasUiDescription", "More options for the eye shader" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ]
    },
    textures: {
        NormalMap: [ false, [ "SasUiVisible" ] ],
        SpecularMap: [ true, [ "SasUiVisible", "Tr2sRGB" ] ],
        DiffuseMap: [ true, [ "SasUiVisible", "Tr2sRGB" ] ],
        EyeReflectionCube: [ true, [ "Tr2sRGB" ] ]
    },
    pixelResources: {
        Main: [ "NormalMap", "SpecularMap", "DiffuseMap", "EyeReflectionCube", ...MAIN_SCENE_RESOURCES ],
        Depth: [ "NormalMap" ],
        Picking: []
    },
    stageConstants: {
        passNames: {},
        main: "the Main pixel stage reads the shipped Main's 3 constants",
        mainNames: Object.keys(EYE_CONSTANTS).filter(n => n !== "TransformUV0")
    },
    skinSampler: [ 3, 2, 2, 1, 1, 3, 4 ],
    stageSamplers: {
        Main: [ "EveSpaceSceneEnvMapSampler", "LightProfileSampler", "ShadowMapAtlasSampler", "GlowMapSampler", "DiffuseMapSampler", "ClothingReflectionCubeSampler" ],
        Depth: [ "GlowMapSampler" ],
        Picking: []
    },
    // EyeReflectionCube's sampler, as the shipped container names it: ANISOTROPIC / LINEAR / LINEAR, CLAMP on all three,
    // max anisotropy 16.
    ownSamplers: { ClothingReflectionCubeSampler: [ 3, 2, 2, 3, 3, 3, 16 ] },
    // The shipped passes set no render state.
    renderStates: {
        title: "no pass sets a render state, as shipped",
        states: { Main: [], Depth: [], Picking: [] }
    },
    // The effect has no MaterialSpecularColor.
    lit: "Main",
    srgbPin: "MaterialDiffuseColor"
};

// The glass's shipped constants, with the sRGB flag of the first stage that reads each: GlassTransparencyColor is
// pass 0's, sRGB, and Carbon's GetConstant takes that first match for both passes.
const GLASS_CONSTANTS = {
    TransformUV0: [ 4, [ 0, 0, 1, 1 ], false ],
    MaterialDiffuseColor: [ 4, [ 1, 1, 1, 1 ], true ],
    MaterialCutoutColor: [ 4, [ 0, 0, 0, 0 ], false ],
    MaterialCubeReflection: [ 4, [ 0, 0, 1, 0 ], false ],
    MaterialCubeReflectionControl: [ 4, [ 0, 0, 0, 0 ], false ],
    MaterialCubeReflectionColor: [ 4, [ 1, 1, 1, 1 ], true ],
    GlassOptions: [ 4, [ 0.5, 1, 1, 500 ], false ],
    GlassOptions2: [ 4, [ 0, 1, 0, 0 ], false ],
    GlowColor: [ 4, [ 1, 1, 1, 1 ], true ],
    GlassTransparencyColor: [ 4, [ 1, 1, 1, 1 ], true ],
    GlassTransparencyOptions: [ 4, [ 0, 0, 0, 0 ], false ],
    CutMaskInfluence: [ 1, [ 0 ], false ]
};

// The shipped glass passes' states. Carbon's FX names: ZWRITEENABLE 14, ALPHATESTENABLE 15, SRCBLEND 19, DESTBLEND 20,
// CULLMODE 22 (NONE 1), ALPHABLENDENABLE 27, BLENDOP 171, SEPARATEALPHABLENDENABLE 206, SRCBLENDALPHA 207,
// DESTBLENDALPHA 208, BLENDOPALPHA 209; blends ZERO 1, ONE 2, SRCCOLOR 3, SRCALPHA 5, DESTALPHA 7; ADD 1.
const GLASS_TINT_STATES = [ [ 14, 0 ], [ 15, 0 ], [ 19, 1 ], [ 20, 3 ], [ 22, 1 ], [ 27, 1 ], [ 171, 1 ], [ 206, 1 ], [ 207, 1 ], [ 208, 7 ], [ 209, 1 ] ];
const GLASS_LIT_STATES = [ [ 14, 1 ], [ 19, 2 ], [ 20, 2 ], [ 27, 1 ], [ 206, 1 ], [ 207, 5 ], [ 208, 7 ] ];

/** @type {SkinEffectTable} */
const GLASS = {
    name: "the space glass",
    effect: "/custom/interior/glassshader.fx",
    // No Depth: a transparent entry has none.
    techniques: [ "Main", "Picking", "Shadow" ],
    // Its lit pixel stage binds 12 texture units (5 maps, the environment map, the sun shadow map, and the V5 lights'
    // 3 textures and 2 buffers), within WebGL2's 16. No SSAO map: a transparent entry applies none.
    constants: GLASS_CONSTANTS,
    annotations: {
        TransformUV0: [ [ "SasUiDescription", "Transformation data of UV set #0" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        MaterialDiffuseColor: [ [ "Group", "Material" ], [ "SasUiDescription", "The material diffuse color" ], [ "SasUiVisible", true ], [ "Tr2sRGB", true ], [ "UIWidget", "Color" ] ],
        MaterialCutoutColor: [ [ "Group", "Material" ], [ "SasUiDescription", "The diffuse alpha fade out color" ], [ "SasUiVisible", true ], [ "UIWidget", "Color" ] ],
        MaterialCubeReflection: [ [ "Component1", "Cube Reflection Intensity" ], [ "Component2", "Cube Reflection Fresnel Power" ], [ "Component3", "Gamma (do nothing = 1.0)" ], [ "Group", "Material" ], [ "SasUiDescription", "( -, Use specmap, Mipmap bias, - )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        MaterialCubeReflectionControl: [ [ "Component1", "Use specmap" ], [ "Component2", "Mipmap bias" ], [ "Component3", "Specalpha mipmap bias scale" ], [ "Group", "Material" ], [ "SasUiDescription", "" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        MaterialCubeReflectionColor: [ [ "Group", "Material" ], [ "SasUiDescription", "The cube reflection color" ], [ "SasUiVisible", true ], [ "Tr2sRGB", true ], [ "UIWidget", "Color" ] ],
        GlassOptions: [ [ "Component1", "Reflection map intensity" ], [ "Component2", "Diffuse strength" ], [ "Component3", "Specular strength" ], [ "Component4", "Max Specular power" ], [ "Group", "Glass" ], [ "SasUiDescription", "Options for the glass shader" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        GlassOptions2: [ [ "Component1", "Fresnel intensity" ], [ "Component2", "Fresnel exp power" ], [ "Component3", "Glow scale" ], [ "Group", "Glass" ], [ "SasUiDescription", "Options for the glass shader" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        GlowColor: [ [ "Group", "Glass" ], [ "SasUiDescription", "Color for glow map" ], [ "SasUiVisible", true ], [ "Tr2sRGB", true ], [ "UIWidget", "Color" ] ],
        GlassTransparencyColor: [ [ "Group", "Glass" ], [ "SasUiDescription", "Glass Transparency Color" ], [ "SasUiVisible", true ], [ "Tr2sRGB", true ], [ "UIWidget", "Color" ] ],
        GlassTransparencyOptions: [ [ "Component1", "Diffuse map mix-in" ], [ "Group", "Glass" ], [ "SasUiDescription", "Glass Transparency Options" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        CutMaskInfluence: [ [ "Group", "Cutmask" ], [ "SasUiDescription", "" ], [ "SasUiVisible", true ] ]
    },
    textures: {
        GlowMap: [ true, [ "SasUiVisible", "Tr2sRGB" ] ],
        NormalMap: [ false, [ "SasUiVisible" ] ],
        SpecularMap: [ true, [ "SasUiVisible", "Tr2sRGB" ] ],
        DiffuseMap: [ true, [ "SasUiVisible", "Tr2sRGB" ] ],
        GlassReflectionCube: [ true, [ "Tr2sRGB" ] ],
        CutMaskMap: [ false, [ "SasUiVisible" ] ]
    },
    pixelResources: {
        Main: [ "DiffuseMap" ],
        "Main/1": [ "GlowMap", "NormalMap", "SpecularMap", "DiffuseMap", "GlassReflectionCube", ...MAIN_SCENE_RESOURCES.filter(r => r !== "SSAOMap") ],
        Picking: [],
        Shadow: [ "CutMaskMap" ]
    },
    stageConstants: {
        main: "Main's pass 0 pixel stage reads the shipped one's 3 constants, pass 1's the shipped one's 11, Shadow's CutMaskInfluence alone",
        mainNames: [ "MaterialCutoutColor", "GlassTransparencyColor", "GlassTransparencyOptions" ],
        passNames: { "Main/1": Object.keys(GLASS_CONSTANTS).filter(n => n !== "CutMaskInfluence") },
        shadowNames: [ "CutMaskInfluence" ]
    },
    lit: "Main/1",
    skinSampler: [ 3, 2, 2, 1, 1, 3, 4 ],
    stageSamplers: {
        Main: [ "DiffuseMapSampler" ],
        "Main/1": [ "EveSpaceSceneEnvMapSampler", "LightProfileSampler", "ShadowMapAtlasSampler", "GlowMapSampler", "DiffuseMapSampler", "ClothingReflectionCubeSampler" ],
        Picking: [],
        Shadow: [ "GlowMapSampler" ]
    },
    // GlassReflectionCube's sampler, as the shipped container names it: ANISOTROPIC / LINEAR / LINEAR, CLAMP on all
    // three, max anisotropy 16.
    ownSamplers: { ClothingReflectionCubeSampler: [ 3, 2, 2, 3, 3, 3, 16 ] },
    renderStates: {
        title: "Main's passes take the shipped states (the tint ZERO/SRCCOLOR two-sided without depth write, the lit pass ONE/ONE with depth write), Shadow the quad v5 caster's, Picking none",
        states: { Main: GLASS_TINT_STATES, "Main/1": GLASS_LIT_STATES, Picking: [], Shadow: CASTER_STATES.states.Shadow }
    },
    srgbPin: "GlassTransparencyColor",
    srgbLater: "Main/1"
};

// The eye wetness's shipped material constants. The shipped containers of eyewetnessshader and eyewetnessshader_dxt5n
// are one body, so both effects take one table but for the names.
const EYE_WETNESS_CONSTANTS = {
    TransformUV0: [ 4, [ 0, 0, 1, 1 ], false ],
    EyeWetnessOptions: [ 4, [ Math.fround(0.1), 100, 0, 0 ], false ]
};

/** @type {SkinEffectTable} */
const EYE_WETNESS = {
    name: "the space eye wetness",
    effect: "/custom/interior/eyewetnessshader.fx",
    // No Shadow, as shipped; no Depth: a transparent entry has none.
    techniques: [ "Main", "Picking" ],
    // Its Main pixel stage binds 6 texture units (the sun shadow map, and the V5 lights' 3 textures and 2 buffers),
    // within WebGL2's 16.
    constants: EYE_WETNESS_CONSTANTS,
    annotations: {
        TransformUV0: [ [ "SasUiDescription", "Transformation data of UV set #0" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        EyeWetnessOptions: [ [ "Component1", "Specular strength" ], [ "Component2", "Specular Power" ], [ "Component3", "-" ], [ "Component4", "-" ], [ "Group", "Eye Wetness" ], [ "SasUiDescription", "Options for the eye wetness layer" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ]
    },
    // The shipped container's only textures are the interior spot shadow maps and noise map, which the V5 lights
    // replace.
    textures: {},
    pixelResources: {
        // No ambient, as shipped, so no environment map; no SSAO map, as a transparent entry applies none.
        Main: MAIN_SCENE_RESOURCES.filter(r => r !== "EveSpaceSceneEnvMap" && r !== "SSAOMap"),
        Picking: []
    },
    stageConstants: {
        main: "the Main pixel stage reads the shipped Main's 1 constant",
        mainNames: [ "EyeWetnessOptions" ],
        passNames: {}
    },
    lit: "Main",
    skinSampler: null,
    stageSamplers: {
        Main: [ "LightProfileSampler", "ShadowMapAtlasSampler" ],
        Picking: []
    },
    ownSamplers: {},
    // SRCBLEND 19 and DESTBLEND 20 at ONE (2), CULLMODE 22 at NONE (1), ALPHABLENDENABLE 27.
    renderStates: {
        title: "Main takes the shipped states (ONE/ONE, two-sided), Picking none",
        states: { Main: [ [ 19, 2 ], [ 20, 2 ], [ 22, 1 ], [ 27, 1 ] ], Picking: [] }
    },
    srgbPin: null
};

/** @type {SkinEffectTable} */
const EYE_WETNESS_DXT5N = { ...EYE_WETNESS, name: "the space eye wetness dxt5n", effect: "/custom/interior/eyewetnessshader_dxt5n.fx" };

// The detailed hair's shipped constants, with the sRGB flag of the first stage that reads each: MaterialDiffuseColor,
// HairSpecularColor1 and HairSpecularColor2 are Main pass 0's, sRGB, and Carbon's GetConstant takes that first match
// for pass 1 and Shadow. The shipped containers of skinnedavatarhair_detailed and skinnedavatarhair_detailed_dxt5n list
// the same inputs, so both effects take one table but for the names.
const HAIR_CONSTANTS = {
    TransformUV0: [ 4, [ 0, 0, 1, 1 ], false ],
    MaterialDiffuseColor: [ 4, [ 1, 1, 1, 1 ], true ],
    MaterialCutoutColor: [ 4, [ 0, 0, 0, 0 ], false ],
    HairDiffuseBias: [ 1, [ 0.125 ], false ],
    HairParameters: [ 4, [ 0.25, 1, 0, 0 ], false ],
    HairSpecularFactors1: [ 4, [ 1, 0.5, 70, 1 ], false ],
    HairSpecularColor1: [ 4, [ 1, 1, 1, 1 ], true ],
    HairSpecularFactors2: [ 4, [ 0.5, Math.fround(0.01), 100, 1 ], false ],
    HairSpecularColor2: [ 4, [ 1, 1, 1, 1 ], true ],
    TangentMapParameters: [ 4, [ 1, 0, 0, 0 ], false ],
    CutMaskInfluence: [ 1, [ 0 ], false ],
    DecalClip: [ 1, [ 0 ], false ]
};

// What both Main pixel stages read: the shipped ones' ten constants.
const HAIR_MAIN_NAMES = Object.keys(HAIR_CONSTANTS).filter(n => n !== "CutMaskInfluence" && n !== "DecalClip");

// What both Main pixel stages bind: the four maps and the V5 Main pass's scene inputs, without SSAO (hair applies none).
const HAIR_MAIN_RESOURCES = [ "NormalMap", "SpecularMap", "DiffuseMap", "TangentMap", ...MAIN_SCENE_RESOURCES.filter(r => r !== "SSAOMap") ];

// Both Main pixel stages' sampler records: the V5 lights' and the environment map's, then the material's.
const HAIR_MAIN_SAMPLERS = [ "EveSpaceSceneEnvMapSampler", "LightProfileSampler", "ShadowMapAtlasSampler", "GlowMapSampler", "DiffuseMapSampler" ];

/** @type {SkinEffectTable} */
const HAIR = {
    name: "the space detailed hair",
    effect: "/custom/interior/skinnedavatarhair_detailed.fx",
    techniques: TECHNIQUES,
    // Its Main pixel stages bind 11 texture units (4 maps, the environment map, the sun shadow map, and the V5 lights'
    // 3 textures and 2 buffers), within WebGL2's 16.
    constants: HAIR_CONSTANTS,
    annotations: {
        TransformUV0: [ [ "SasUiDescription", "Transformation data of UV set #0" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        MaterialDiffuseColor: [ [ "Group", "Material" ], [ "SasUiDescription", "The material diffuse color" ], [ "SasUiVisible", true ], [ "Tr2sRGB", true ], [ "UIWidget", "Color" ] ],
        MaterialCutoutColor: [ [ "Group", "Material" ], [ "SasUiDescription", "The diffuse alpha fade out color" ], [ "SasUiVisible", true ], [ "UIWidget", "Color" ] ],
        HairDiffuseBias: [ [ "Group", "Hair" ], [ "SasUiDescription", "" ], [ "SasUiVisible", true ] ],
        HairParameters: [ [ "Component1", "Ambient scale" ], [ "Component2", "Enlighten scale" ], [ "Component3", "Fake translucency" ], [ "Component4", "-" ], [ "Group", "Hair" ], [ "SasUiDescription", "( Ambient scale, Enlighten scale, Fake translucency, 0 )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        HairSpecularFactors1: [ [ "Component1", "Specular1 Additive Strength" ], [ "Component2", "Specular1 Shift" ], [ "Component3", "Specular1 Power" ], [ "Component4", "Specular1 Multiplied Strength" ], [ "Group", "Hair" ], [ "SasUiDescription", "( Specular1 Strength Additive, Specular1 Shift, Specular1 Power, Specular1 Strength Modulation )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        HairSpecularColor1: [ [ "Group", "Hair" ], [ "SasUiDescription", "The first specular color" ], [ "SasUiVisible", true ], [ "Tr2sRGB", true ], [ "UIWidget", "Color" ] ],
        HairSpecularFactors2: [ [ "Component1", "Specular2 Additive Strength" ], [ "Component2", "Specular2 Shift" ], [ "Component3", "Specular2 Power" ], [ "Component4", "Specular2 Multiplied Strength" ], [ "Group", "Hair" ], [ "SasUiDescription", "( Specular2 Strength Additive, Specular2 Shift, Specular2 Power, Specular2 Strength Modulation )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        HairSpecularColor2: [ [ "Group", "Hair" ], [ "SasUiDescription", "The second specular color" ], [ "SasUiVisible", true ], [ "Tr2sRGB", true ], [ "UIWidget", "Color" ] ],
        TangentMapParameters: [ [ "Component1", "Tangent map rotation scale" ], [ "Component2", "Tangent map bias" ], [ "Component3", "-" ], [ "Component4", "-" ], [ "Group", "Hair" ], [ "SasUiDescription", "( Tangent map rotation scale, tangent map rotation bias, unused )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
        CutMaskInfluence: [ [ "Group", "Cutmask" ], [ "SasUiDescription", "" ], [ "SasUiVisible", true ] ],
        DecalClip: [ [ "Group", "DecalClip" ], [ "SasUiDescription", "Decal clipping = 1.0, Opaque clipping = 0.0" ], [ "SasUiVisible", true ] ]
    },
    // TangentMap has no annotations.
    textures: {
        NormalMap: [ false, [ "SasUiVisible" ] ],
        SpecularMap: [ true, [ "SasUiVisible", "Tr2sRGB" ] ],
        DiffuseMap: [ true, [ "SasUiVisible", "Tr2sRGB" ] ],
        TangentMap: [ false, [] ],
        CutMaskMap: [ false, [ "SasUiVisible" ] ]
    },
    pixelResources: {
        Main: HAIR_MAIN_RESOURCES,
        "Main/1": HAIR_MAIN_RESOURCES,
        Depth: [ "NormalMap", "DiffuseMap" ],
        Picking: [],
        Shadow: [ "DiffuseMap", "CutMaskMap" ]
    },
    stageConstants: {
        main: "Main's two pixel stages read the shipped ones' 10 constants; Shadow reads MaterialDiffuseColor, CutMaskInfluence and DecalClip, as shipped",
        mainNames: HAIR_MAIN_NAMES,
        passNames: { "Main/1": HAIR_MAIN_NAMES },
        shadowNames: [ "CutMaskInfluence", "DecalClip", "MaterialDiffuseColor" ]
    },
    lit: "Main",
    skinSampler: [ 3, 2, 2, 1, 1, 3, 4 ],
    stageSamplers: {
        Main: HAIR_MAIN_SAMPLERS,
        "Main/1": HAIR_MAIN_SAMPLERS,
        Depth: [ "GlowMapSampler", "DiffuseMapSampler" ],
        Picking: [],
        Shadow: [ "GlowMapSampler", "DiffuseMapSampler" ]
    },
    // TangentSampler's states, ANISOTROPIC / LINEAR / LINEAR, WRAP / WRAP / CLAMP, max anisotropy 16, equal
    // EveSpaceSceneEnvMapSampler's, so Carbon's MergeSamplers makes the two one record, under the environment map's name,
    // as the linear BRDF's DiffuseScatterSampler is LightProfileSampler's.
    ownSamplers: { EveSpaceSceneEnvMapSampler: [ 3, 2, 2, 1, 1, 3, 16 ] },
    // Carbon's FX names: ZENABLE 7, ZWRITEENABLE 14, SRCBLEND 19, DESTBLEND 20, ZFUNC 23 (LESSEQUAL 4), ALPHABLENDENABLE 27,
    // BLENDOP 171, SEPARATEALPHABLENDENABLE 206, SRCBLENDALPHA 207, DESTBLENDALPHA 208; blends ONE 2, SRCALPHA 5,
    // INVSRCALPHA 6; ADD 1.
    renderStates: {
        title: "Main's passes take the shipped states (pass 0 opaque with depth write, pass 1 blended without, its alpha added), Shadow the quad v5 caster's, Depth and Picking none",
        states: {
            Main: [ [ 7, 1 ], [ 14, 1 ], [ 19, 5 ], [ 20, 6 ], [ 23, 4 ], [ 27, 0 ], [ 171, 1 ] ],
            "Main/1": [ [ 14, 0 ], [ 27, 1 ], [ 206, 1 ], [ 207, 2 ], [ 208, 2 ] ],
            Depth: [],
            Picking: [],
            Shadow: CASTER_STATES.states.Shadow
        }
    },
    srgbPin: "MaterialDiffuseColor",
    srgbLater: "Main/1"
};

/** @type {SkinEffectTable} */
const HAIR_DXT5N = { ...HAIR, name: "the space detailed hair dxt5n", effect: "/custom/interior/skinnedavatarhair_detailed_dxt5n.fx" };

// The plain hair's shipped constants, but for the sRGB decode: the shipped container flags none sRGB, and our effect
// decodes MaterialDiffuseColor, HairSpecularColor1 and HairSpecularColor2 as sRGB, as the detailed hair flags them.
const PLAIN_HAIR_CONSTANTS = {
    TransformUV0: [ 4, [ 0, 0, 1, 1 ], false ],
    MaterialDiffuseColor: [ 4, [ 1, 1, 1, 1 ], true ],
    MaterialCutoutColor: [ 4, [ 0, 0, 0, 0 ], false ],
    HairDiffuseBias: [ 1, [ 0.125 ], false ],
    HairParameters: [ 4, [ 0.25, 1, 0, 0 ], false ],
    HairSpecularFactors1: [ 4, [ 1, 0.5, 70, 1 ], false ],
    HairSpecularColor1: [ 4, [ 1, 1, 1, 1 ], true ],
    HairSpecularFactors2: [ 4, [ 0.5, Math.fround(0.01), 100, 1 ], false ],
    HairSpecularColor2: [ 4, [ 1, 1, 1, 1 ], true ],
    CutMaskInfluence: [ 1, [ 0 ], false ]
};

/** @type {SkinEffectTable} */
const PLAIN_HAIR = {
    name: "the space plain hair",
    effect: "/custom/interior/skinnedavatarhair.fx",
    techniques: TECHNIQUES,
    // Its Main pixel stage binds 11 texture units (3 maps, the environment map, the sun shadow and SSAO maps, and the
    // V5 lights' 3 textures and 2 buffers), within WebGL2's 16.
    constants: PLAIN_HAIR_CONSTANTS,
    // The shipped annotations; the decode adds Tr2sRGB to MaterialDiffuseColor, HairSpecularColor1 and HairSpecularColor2.
    annotations: {
        TransformUV0: HAIR.annotations.TransformUV0,
        MaterialDiffuseColor: HAIR.annotations.MaterialDiffuseColor,
        MaterialCutoutColor: HAIR.annotations.MaterialCutoutColor,
        HairDiffuseBias: HAIR.annotations.HairDiffuseBias,
        HairParameters: HAIR.annotations.HairParameters,
        HairSpecularFactors1: HAIR.annotations.HairSpecularFactors1,
        HairSpecularColor1: HAIR.annotations.HairSpecularColor1,
        HairSpecularFactors2: HAIR.annotations.HairSpecularFactors2,
        HairSpecularColor2: HAIR.annotations.HairSpecularColor2,
        CutMaskInfluence: HAIR.annotations.CutMaskInfluence
    },
    // The shipped material textures; the decode flags SpecularMap and DiffuseMap sRGB, with Tr2sRGB. The shipped sm_hi and
    // sm_depth ShadowCubeMap0 and ShadowCubeMap1 are the interior shadows the V5 entry replaces.
    textures: {
        NormalMap: [ false, [ "SasUiVisible" ] ],
        SpecularMap: [ true, [ "SasUiVisible", "Tr2sRGB" ] ],
        DiffuseMap: [ true, [ "SasUiVisible", "Tr2sRGB" ] ],
        CutMaskMap: [ false, [ "SasUiVisible" ] ]
    },
    pixelResources: {
        Main: [ "NormalMap", "SpecularMap", "DiffuseMap", ...MAIN_SCENE_RESOURCES ],
        Depth: [ "NormalMap", "DiffuseMap" ],
        Picking: [],
        Shadow: [ "CutMaskMap" ]
    },
    stageConstants: {
        main: "the Main pixel stage reads the shipped Main's 8 constants; Shadow reads CutMaskInfluence alone, as shipped",
        mainNames: Object.keys(PLAIN_HAIR_CONSTANTS).filter(n => n !== "TransformUV0" && n !== "CutMaskInfluence"),
        passNames: {},
        shadowNames: [ "CutMaskInfluence" ]
    },
    lit: "Main",
    skinSampler: [ 3, 2, 2, 1, 1, 3, 4 ],
    // The shipped sm_hi and sm_depth ShadowCubeMap0Sampler served only the interior shadows.
    stageSamplers: {
        Main: [ "EveSpaceSceneEnvMapSampler", "LightProfileSampler", "ShadowMapAtlasSampler", "GlowMapSampler", "DiffuseMapSampler" ],
        Depth: [ "GlowMapSampler", "DiffuseMapSampler" ],
        Picking: [],
        Shadow: [ "GlowMapSampler" ]
    },
    ownSamplers: {},
    // Carbon's FX names: ALPHABLENDENABLE 27, SEPARATEALPHABLENDENABLE 206, SRCBLENDALPHA 207, DESTBLENDALPHA 208; ONE 2.
    renderStates: {
        title: "Main takes the shipped states (opaque, the separate alpha ONE/ONE), Shadow the quad v5 caster's, Depth and Picking none",
        states: { Main: [ [ 27, 0 ], [ 206, 1 ], [ 207, 2 ], [ 208, 2 ] ], Depth: [], Picking: [], Shadow: CASTER_STATES.states.Shadow }
    },
    srgbPin: "MaterialDiffuseColor"
};

/**
 * Compiles an effect source for one target and tier.
 *
 * @param {string} effect The effect's library path.
 * @param {number} platform The target platform.
 * @param {(session: object) => object} create Makes the target's compiler.
 * @param {number} shaderModel The SHADERMODEL value.
 * @param {(path: string) => string} [read] Reads the library; the library's files by default.
 * @returns {{ bytes: Uint8Array|null, messages: string[] }} The container and messages.
 */
function compile(effect, platform, create, shaderModel, read = readLibraryFile)
{
    const factory = session =>
    {
        const compiler = create(session);
        return { Create: () => compiler.Create(), CompileEffect: (text, defines, result) => compiler.CompileEffect(text, defines, result) };
    };
    const defines = [ new Macro("PLATFORM", GetPlatformIdString(platform)), new Macro("SHADERMODEL", String(shaderModel)) ];
    return CompileEffectFile(effect, { read, compilers: new Map([ [ platform, factory ] ]), defines });
}

/**
 * A library reader that gives the effect's sources without its Main technique, for the techniques WebGL2 can bind
 * today. The Main technique is taken out of whichever file holds it: the effect, or the entry header it includes.
 *
 * @returns {(path: string) => string} Reads the full path the include handler resolved.
 */
function readWithoutMain()
{
    return path =>
    {
        const text = readLibraryFile(path);
        return text === null ? text : text.replace(/technique Main\s*\{(?:\s*(?:\/\/[^\n]*\n\s*)*pass \w+\s*\{[^}]*\})+\s*\}/u, "");
    };
}

/**
 * A pass's technique and index from its name: "Main" for pass 0, "Main/1" for pass 1.
 *
 * @param {string} pass The pass's name.
 * @returns {[string, number]} The technique and the pass index.
 */
function passOf(pass)
{
    const [ technique, index = "0" ] = pass.split("/");
    return [ technique, +index ];
}

/**
 * The read-back container: each pass's stages, the passes' names, and the binding manifest.
 *
 * @param {Uint8Array} bytes The container.
 * @param {string} effect The effect's library path.
 * @returns {{ description: object, manifest: object, passes: string[], stage: (pass: string, type: number) => object }}
 *   The parts.
 */
function readBack(bytes, effect)
{
    const { effectDescription: description, bindingManifest: manifest } = readEffectAnalysis(bytes, { source: effect });
    const passes = description.techniques.flatMap(t => t.passes.map((_, i) => (i ? `${t.name}/${i}` : t.name)));
    const stage = (pass, type) =>
    {
        const [ technique, index ] = passOf(pass);
        return description.techniques.find(t => t.name === technique).passes[index].stageInputs.find(s => s.stageType === type);
    };
    return { description, manifest, passes, stage };
}

/**
 * A constant's default, as floats.
 *
 * @param {object} stage The stage input.
 * @param {object} constant The constant.
 * @returns {number[]} The default.
 */
function defaultOf(stage, constant)
{
    const view = new DataView(stage.constantValues.buffer, stage.constantValues.byteOffset, stage.constantValues.byteLength);
    return Array.from({ length: constant.dimension }, (_, i) => view.getFloat32(constant.offset + i * 4, true));
}

/**
 * Names in a sentence: "a", "a and b", "a, b and c".
 *
 * @param {string[]} names The names.
 * @returns {string} The list.
 */
const listed = names => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]);

// The ray-traced shadow mask is dropped for WebGL2, where no ray tracer writes it (Carbon/SpaceScene/DynamicLighting.fxh):
// the double's Main pixel stage binds the skin's 9 maps, the environment map, the sun shadow and SSAO maps, and the V5
// lights' 2 textures and 2 buffers, WebGL2's 16 units; WebGPU keeps the mask.
for (const [ tier, shaderModel ] of TIERS)
{
    test(`the space skin double's WebGL2 Main binds no ray-traced mask, and its WebGPU Main binds it, at ${tier}`, () =>
    {
        const main = (platform, create) => [ ...readBack(compile(DOUBLE.effect, platform, create, shaderModel).bytes, DOUBLE.effect).stage("Main", 1).resources.values() ].map(r => r.name);
        const webgl2 = main(Platform.PLATFORM_WEBGL2, TARGETS[1][2]), webgpu = main(Platform.PLATFORM_WEBGPU, TARGETS[0][2]);
        assert.ok(!webgl2.includes("EveSpaceSceneDynamicShadowMap"), "WebGL2 drops the mask");
        assert.ok(webgpu.includes("EveSpaceSceneDynamicShadowMap"), "WebGPU keeps it");
        assert.deepEqual(webgl2.sort(), webgpu.filter(r => r !== "EveSpaceSceneDynamicShadowMap").sort(), "nothing else differs");
    });
}

// The local caster's states: ColorWriteEnable 0 alone. It culls with the standard states, as the shipped interior
// Shadow technique does, and its pixel stage pushes its depth back (DynamicLightShadowCaster.fxh).
const LOCAL_CASTER_STATES = [ [ 168, 0 ] ];

/**
 * An entry that casts for local lights: its table with a last DynamicLightShadow technique, whose pixel stage calls
 * Shadow's (the same resources and samplers) and whose states are the local caster's.
 *
 * @param {SkinEffectTable} table The entry.
 * @returns {SkinEffectTable} The entry with its local caster.
 */
function localCaster(table)
{
    return {
        ...table,
        techniques: [ ...table.techniques, "DynamicLightShadow" ],
        pixelResources: { ...table.pixelResources, DynamicLightShadow: table.pixelResources.Shadow },
        stageSamplers: { ...table.stageSamplers, DynamicLightShadow: table.stageSamplers.Shadow },
        renderStates: {
            title: `${table.renderStates.title}; DynamicLightShadow the local caster's (ColorWriteEnable 0)`,
            states: { ...table.renderStates.states, DynamicLightShadow: LOCAL_CASTER_STATES }
        }
    };
}

for (const table of [ localCaster(DOUBLE), DOUBLE_TRANSPARENT, localCaster(SINGLE), localCaster(LINEAR), LINEAR_TRANSPARENT, localCaster(BRDF), BRDF_TRANSPARENT, PORTRAIT, EYE, localCaster(GLASS), EYE_WETNESS, EYE_WETNESS_DXT5N, localCaster(HAIR), localCaster(HAIR_DXT5N), localCaster(PLAIN_HAIR) ])
{
    const { name, effect } = table;

    for (const [ target, platform, create ] of TARGETS)
    {
        for (const [ tier, shaderModel ] of TIERS)
        {
            test(`${name} compiles for ${target} at ${tier}`, () =>
            {
                const { bytes, messages } = compile(effect, platform, create, shaderModel);
                assert.deepEqual(messages, []);
                assert.deepEqual(readBack(bytes, effect).description.techniques.map(t => t.name), table.techniques);
            });
        }
    }

    const others = table.techniques.filter(t => t !== "Main");
    for (const [ tier, shaderModel ] of TIERS)
    {
        test(`${name}'s ${listed(others)} ${others.length > 1 ? "compile" : "compiles"} for WebGL2 at ${tier}`, () =>
        {
            const { bytes, messages } = compile(effect, Platform.PLATFORM_WEBGL2, TARGETS[1][2], shaderModel, readWithoutMain());
            assert.deepEqual(messages, []);
            assert.deepEqual(readBack(bytes, effect).description.techniques.map(t => t.name), others);
        });
    }

    const webgpu = readBack(compile(effect, Platform.PLATFORM_WEBGPU, TARGETS[0][2], 5).bytes, effect);
    const count = Object.keys(table.constants).length;
    const ours = table.ours ?? {};
    const ourNames = Object.keys(ours);
    const oursTitle = ourNames.length > 0 ? `, and our ${listed(ourNames)}` : "";

    // The sRGB flag is the first stage's that reads a constant; a later stage's is false (Carbon known defect CE-285),
    // as the shipped glass container has GlassTransparencyColor. Picking's objectId and areaId are not autoregistered,
    // as shipped, and not material; SPACE_PICKING's test checks them.
    const picking = new Set(SPACE_PICKING.constants.map(([ constantName ]) => constantName));
    test(`${name}: the material constants are the shipped ${count}${oursTitle}, with the shipped types, defaults and sRGB flags`, () =>
    {
        const seen = new Map();
        for (const technique of webgpu.description.techniques)
        {
            for (const pass of technique.passes)
            {
                for (const stage of pass.stageInputs.filter(s => s.exists))
                {
                    for (const constant of stage.constants.filter(c => !c.isAutoregister && c.name !== "CharacterSpaceSceneData" && !(technique.name === "Picking" && picking.has(c.name))))
                    {
                        const found = [ constant.type, constant.dimension, defaultOf(stage, constant), constant.isSRGB ];
                        const [ dimension, value, srgb ] = table.constants[constant.name] ?? ours[constant.name] ?? [ "not shipped" ];
                        assert.deepEqual(found, [ 0, dimension, value, srgb && !seen.has(constant.name) ], `${technique.name} ${constant.name}`);
                        if (!seen.has(constant.name)) seen.set(constant.name, found);
                    }
                }
            }
        }
        assert.deepEqual([ ...seen.keys() ].sort(), [ ...Object.keys(table.constants), ...ourNames ].sort());
        assert.equal(seen.size, count + ourNames.length);
    });

    test(`${name}: each material constant carries the shipped annotations, by name, type and value`, () =>
    {
        assert.deepEqual(Object.keys(table.annotations).sort(), Object.keys(table.constants).sort());
        // Carbon's annotation types: 0 bool, 3 string.
        const read = a => [ a.name, a.type, a.type === 0 ? a.boolValue : a.stringValue ];
        for (const [ constant, expected ] of Object.entries(table.annotations))
        {
            const found = webgpu.description.annotations.get(constant);
            assert.deepEqual(found.map(read), expected.map(([ n, v ]) => [ n, typeof v === "boolean" ? 0 : 3, v ]), constant);
        }
    });

    test(`${name}: ${table.stageConstants.main}${ourNames.length > 0 ? `; Main also reads our ${listed(ourNames)}` : ""}`, () =>
    {
        const names = stage => stage.constants.filter(c => !c.isAutoregister && c.name !== "CharacterSpaceSceneData").map(c => c.name).sort();
        assert.deepEqual(names(webgpu.stage("Main", 1)), [ ...table.stageConstants.mainNames, ...ourNames ].sort());
        for (const [ pass, expected ] of Object.entries(table.stageConstants.passNames)) assert.deepEqual(names(webgpu.stage(pass, 1)), [ ...expected ].sort(), pass);
        if (table.techniques.includes("Shadow")) assert.deepEqual(names(webgpu.stage("Shadow", 1)), table.stageConstants.shadowNames);
        for (const pass of webgpu.passes.filter(p => passOf(p)[0] === "Main")) assert.deepEqual(names(webgpu.stage(pass, 0)), [ "TransformUV0" ], pass);
    });

    test(`${name}: each pixel stage binds the textures its technique needs, the material ones with the shipped sRGB flags and annotations`, () =>
    {
        for (const [ technique, expected ] of Object.entries(table.pixelResources))
        {
            const resources = [ ...webgpu.stage(technique, 1).resources.values() ];
            assert.deepEqual(resources.map(r => r.name).sort(), [ ...expected ].sort(), technique);
            for (const resource of resources.filter(r => table.textures[r.name]))
            {
                assert.equal(resource.isSRGB, table.textures[resource.name][0], `${technique} ${resource.name}`);
                assert.equal(resource.isAutoregister, false);
            }
        }
        for (const [ texture, [ , annotations ] ] of Object.entries(table.textures))
        {
            // A texture the shipped effect gives no annotations has no entry.
            const found = webgpu.description.annotations.get(texture) ?? [];
            assert.deepEqual(found.map(a => [ a.name, a.boolValue ]), annotations.map(a => [ a, true ]), texture);
        }
    });

    const { lit } = table;
    const samplerTitle = table.skinSampler ? "the material samplers keep the shipped states: DiffuseMapSampler dynamic, the others static" : "no material sampler, as shipped: every sampler the lit pass binds is static";
    test(`${name}: ${samplerTitle}`, () =>
    {
        const [ litTechnique, litPass ] = passOf(lit);
        const main = webgpu.manifest.stages.find(s => s.techniqueName === litTechnique && s.passIndex === litPass && s.stageName === "pixel");
        const states = b => [ "minFilter", "magFilter", "mipFilter", "addressU", "addressV", "addressW", "maxAnisotropy" ].map(k => b.carbon.sampler[k]);
        const samplers = main.bindings.filter(b => b.kind === "sampler");
        if (table.skinSampler === null)
        {
            assert.ok(samplers.length > 0 && samplers.every(b => !b.carbon.sampler.isDynamic));
            return;
        }
        const diffuse = samplers.find(b => b.metadataName === "DiffuseMapSampler");
        assert.deepEqual(states(diffuse), table.skinSampler);
        assert.equal(diffuse.carbon.sampler.isDynamic, true);
        assert.ok(samplers.some(b => b.metadataName === null && !b.carbon.sampler.isDynamic && states(b).join() === table.skinSampler.join()));
        // The scatter texture's static sampler; its states equal LightProfileSampler's, so the two are one record.
        if (table.scatterSampler) assert.ok(samplers.some(b => !b.carbon.sampler.isDynamic && states(b).join() === table.scatterSampler.join()));
    });

    // Carbon's MergeSamplers points a static sampler at an earlier one with equal states, so in Main
    // DiffuseScatterSampler (the scatter texture's) is LightProfileSampler's record, which the V5 lights declare first;
    // in the shipped interior container, without those lights, it is its own record.
    test(`${name}: the sampler records carry the shipped names${table.skinSampler ? ": GlowMapSampler static, DiffuseMapSampler dynamic" : ""}${table.scatterSampler ? ", DiffuseScatterSampler's states" : ""}`, () =>
    {
        const states = s => [ "minFilter", "magFilter", "mipFilter", "addressU", "addressV", "addressW", "maxAnisotropy" ].map(k => s.sampler[k]);
        for (const [ technique, expected ] of Object.entries(table.stageSamplers))
        {
            const records = new Map([ ...webgpu.stage(technique, 1).samplers.values() ].map(s => [ s.name, s ]));
            assert.deepEqual([ ...records.keys() ], expected, technique);
            if (records.has("GlowMapSampler"))
            {
                assert.deepEqual([ states(records.get("GlowMapSampler")), records.get("GlowMapSampler").isDynamic ], [ table.skinSampler, false ], technique);
            }
            if (records.has("DiffuseMapSampler"))
            {
                assert.deepEqual([ states(records.get("DiffuseMapSampler")), records.get("DiffuseMapSampler").isDynamic ], [ table.skinSampler, true ], technique);
            }
        }
        const main = new Map([ ...webgpu.stage(lit, 1).samplers.values() ].map(s => [ s.name, s ]));
        if (table.scatterSampler)
        {
            const scatter = main.get("LightProfileSampler");
            assert.deepEqual([ states(scatter), scatter.isDynamic ], [ table.scatterSampler, false ]);
        }
        for (const [ sampler, expected ] of Object.entries(table.ownSamplers))
        {
            assert.deepEqual([ states(main.get(sampler)), main.get(sampler).isDynamic ], [ expected, false ], sampler);
        }
    });

    test(`${name}: ${table.renderStates.title}`, () =>
    {
        const states = pass =>
        {
            const [ technique, index ] = passOf(pass);
            return webgpu.description.techniques.find(t => t.name === technique).passes[index].renderStateValues.map(s => [ s.state, s.value ]);
        };
        assert.deepEqual(Object.keys(table.renderStates.states), webgpu.passes);
        for (const [ pass, expected ] of Object.entries(table.renderStates.states))
        {
            assert.deepEqual(states(pass), expected, pass);
        }
    });

    test(`${name}: Picking's pixel stage reads the shipped space V5 Picking's constants and writes its one float4 target`, () =>
    {
        const stage = webgpu.stage("Picking", 1);
        const constants = stage.constants.map(c => [ c.name, c.type, c.dimension, c.offset, c.isAutoregister, c.isSRGB ]);
        assert.deepEqual(constants, SPACE_PICKING.constants);
        assert.deepEqual(Array.from(new Float32Array(stage.constantValues.slice().buffer)), SPACE_PICKING.defaults);
        const pixel = new TextDecoder().decode(stage.sourceProgram.bytes);
        const outputs = [ .../struct FragmentOutput\s*\{([^}]*)\}/u.exec(pixel)[1].matchAll(/@location\((\d+)\) \w+ : ([\w<>]+),/gu) ];
        assert.deepEqual(outputs.map(([ , location, type ]) => [ +location, type ]), SPACE_PICKING.outputs);
    });

    // Carbon known defect CE-285: a constant's annotations are read only in the first stage that uses it
    // (EffectCompilerMetal.cpp:3753-3762; ours CjsFxEffectCompilerWebGPU, EffectCompilerMetal), so a later stage loses
    // its AutoRegister and Tr2sRGB flags. Reproduced and pinned. An effect without Depth reads CharacterSpaceSceneData
    // in one stage only. The later stages still carry it, and the runtime binds it there by name through the global
    // store, as Carbon does (Tr2Effect.js, Tr2Effect::BindConstants; Tr2Effect.cpp:1798-1823).
    if (table.techniques.includes("Depth"))
    {
        test(`${name}: pinned: CharacterSpaceSceneData is autoregistered in Main's pixel stage, and Depth and any later pass carry it unflagged`, () =>
        {
            const constant = technique => webgpu.stage(technique, 1).constants.find(c => c.name === "CharacterSpaceSceneData");
            assert.equal(constant("Main").isAutoregister, true);
            assert.equal(constant("Depth").isAutoregister, false);
            for (const pass of Object.keys(table.stageConstants.passNames)) assert.equal(constant(pass).isAutoregister, false, pass);
        });
    }

    const { srgbPin, srgbLater } = table;
    if (srgbLater)
    {
        test(`${name}: pinned: ${srgbPin} is sRGB in Main's pixel stage and not in ${srgbLater}'s, which reads it, as the shipped container has it`, () =>
        {
            assert.equal(webgpu.stage("Main", 1).constants.find(c => c.name === srgbPin).isSRGB, true);
            assert.equal(webgpu.stage(srgbLater, 1).constants.find(c => c.name === srgbPin).isSRGB, false);
        });
    }
    else if (srgbPin === null)
    {
        test(`${name}: no constant is sRGB, so CE-285 has no sRGB flag to drop`, () =>
        {
            for (const pass of webgpu.passes)
            {
                for (const type of [ 0, 1 ]) assert.ok(webgpu.stage(pass, type).constants.every(c => !c.isSRGB), `${pass} ${type}`);
            }
        });
    }
    else
    {
        // Depth where the effect has one, else every later technique.
        const unread = table.techniques.includes("Depth") ? [ "Depth" ] : others;
        test(`${name}: pinned: ${srgbPin} is sRGB in Main, and ${listed(unread)} ${unread.length > 1 ? "do" : "does"} not read it, so the defect cannot reach it there`, () =>
        {
            assert.equal(webgpu.stage("Main", 1).constants.find(c => c.name === srgbPin).isSRGB, true);
            for (const technique of unread) assert.equal(webgpu.stage(technique, 1).constants.find(c => c.name === srgbPin), undefined, technique);
        });
    }
}

/**
 * A compiled WGSL program with its numbered local identifiers renumbered in order of use, as the printer numbers them
 * per entry point.
 *
 * @param {Uint8Array|string} program The program.
 * @returns {string} The program, comparable across entry points.
 */
function canonicalProgram(program)
{
    const symbols = new Map();
    const text = typeof program === "string" ? program : new TextDecoder().decode(program);
    return text.replace(/\bcjs__\w+_\d+\b/g, id =>
    {
        if (!symbols.has(id)) symbols.set(id, symbols.size);
        return id.replace(/\d+$/, String(symbols.get(id)));
    });
}

// A local light's caster poses the geometry as the sun caster does and passes the depth along the light's axis; its
// pixel stage cuts as Shadow's does and writes the depth pushed back by the interior Shadow's slope (ddx, ddy).
for (const table of [ DOUBLE, SINGLE, LINEAR, BRDF, GLASS, HAIR, HAIR_DXT5N, PLAIN_HAIR ])
{
    for (const [ tier, shaderModel ] of TIERS)
    {
        test(`${table.name}'s DynamicLightShadow passes the light depth and writes its depth at ${tier}`, () =>
        {
            const { bytes, messages } = compile(table.effect, Platform.PLATFORM_WEBGPU, TARGETS[0][2], shaderModel);
            assert.deepEqual(messages, []);
            const { stage } = readBack(bytes, table.effect);
            const text = type => new TextDecoder().decode(stage("DynamicLightShadow", type).sourceProgram.bytes);
            const shadowText = type => new TextDecoder().decode(stage("Shadow", type).sourceProgram.bytes);
            const locations = program => (program.match(/@location\(\d+\)/g) ?? []).length;
            assert.equal(locations(text(0)), locations(shadowText(0)) + 1, "vertex: Shadow's outputs and the light depth");
            assert.match(text(1), /@builtin\(frag_depth\)/);
            assert.match(text(1), /dpdx/);
            assert.match(text(1), /dpdy/);
            assert.equal(/discard/.test(text(1)), /discard/.test(shadowText(1)), "pixel: Shadow's cut");
        });
    }
}
