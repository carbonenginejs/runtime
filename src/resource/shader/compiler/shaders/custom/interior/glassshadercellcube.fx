// Not in Carbon: the V5 space version of the avatar cell glass,
// res:/graphics/effect.dx11/managed/interior/avatar/glassshadercellcube, its full body,
// for a character drawn in a space scene. It
// matches the shipped effect's BRDF, its Fresnel term and cube reflection, its two passes
// and every shipped material input (AvatarMaterial.fxh, GlassShaderSurface.fxh,
// GlassShaderStages.fxh) and changes only the light source and the output:
// the lit pass is lit by the scene's ambient, environment map and SH, the sun
// and the tile's transparent-list local lights, and writes gamma-adjusted sRGB
// colour, as the shipped quad v5 space objects
// (res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth)
// light and encode theirs.
//
// Techniques: Main, two passes as shipped, the unlit transmission tint and
// then the lit pass, with the shipped render states; Picking, as the shipped space V5 Picking;
// Shadow, the sun cascades' caster; DynamicLightShadow, the local lights' caster. No Depth technique: glass is a transparent
// area, and Carbon's space depth pass draws only the opaque, decal and depth
// lists (EveSpaceScene.cpp:2196-2201).
//
// The Main vertex stage, pass 0's pixel stage and the Shadow stages are
// byte-identical across the five shipped glass effects, so they are in
// GlassShaderStages.fxh and SkinVertex.fxh. Picking's vertex stage is the
// skins' (SkinVertex.fxh) and its pixel stage the shipped space V5 Picking's
// (SkinPicking.fxh). The lit pass's surface and response, which
// glassshader_dxt5n and glassshadercellcube share but for the normal and
// reflection fetches, are in GlassShaderSurface.fxh and GlassShaderSpace.fxh.
// This entry fetches the normal map's red and green, and its reflection from two cell cubes,
// CellReflectionMap and CellReflection2ndMap, blended by CellReflectionInterpolation, along
// the reflected direction mirrored in x and z, as the shipped stage fetches it.

// Not in the shipped effect: the view modes, thermal and night vision (AvatarViewMode.fxh). Glass blocks heat, at its
// own low heat (GlassShaderTintPS); in night vision it adds no light.
#pragma permutation(VIEW_MODE, values=(VIEW_MODE_NORMAL, VIEW_MODE_THERMAL, VIEW_MODE_NIGHT))
#define THERMAL_MATERIAL_HEAT_DEFAULT 0.1

#include "../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"
#include "../../carbon/include/Carbon/Math.fxh"
#include "SpaceObjectLighting.fxh"
#include "SpaceObjectOutput.fxh"
#include "SpaceObjectShadow.fxh"
#include "CharacterSpaceObjectData.fxh"
#include "../character/CharacterSpaceSceneData.fxh"
#include "GlassShaderSurface.fxh"

float CellReflectionInterpolation = 0.0;
TextureCube CellReflection2ndMap < string Group = "Material"; bool SasUiVisible = true; bool Tr2sRGB = true; >;
TextureCube CellReflectionMap < string Group = "Material"; bool SasUiVisible = true; bool Tr2sRGB = true; >;

EveSpaceSceneDataVS PerFrameVS;
EveSpaceSceneDataPS PerFramePS;
CharacterSkinnedObjectDataVS PerObjectVS;
CharacterObjectDataPS PerObjectPS;

// The vertex stages (SkinVertex.fxh, GlassShaderStages.fxh), AvatarSpaceEntry.fxh and GlassShaderSpace.fxh read the
// per-frame and per-object data declared above.
#include "SkinVertex.fxh"
#include "DynamicLightShadowCaster.fxh"
#include "SkinPicking.fxh"
#include "AvatarSpaceEntry.fxh"
#include "AvatarViewMode.fxh"
#include "GlassShaderStages.fxh"
#include "GlassShaderSpace.fxh"

// --------------------------------------------------------------------------------------------------
// Main
// --------------------------------------------------------------------------------------------------

// Main pass 1, the lit pass.
float4 GlassShaderLitPS( SkinVSOutput input ) : SV_Target0
{
    float2 normalMap = NormalMap.Sample( GlowMapSampler, input.texCoord.xy ).xy;
    GlassShaderSurface surface = GetGlassShaderSurface( input.texCoord, normalMap, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
#ifdef AVATAR_VIEW_MODE_ALTERNATE
    float alpha = GetGlassShaderAlpha( surface.diffuseMap );
#if VIEW_MODE == VIEW_MODE_THERMAL
    // The glass's own heat in the transparent list's light, at its coverage, DiffuseMap's alpha: pass 0 held back what
    // is behind by as much.
    float heat = GetAvatarViewModeValue( float3( 0.0, 0.0, 0.0 ), GetAvatarSpaceListReceivedLight( surface.normal, input.worldPosition, input.position.xy, LIGHT_LIST_TYPE_TRANSPARENT ), 0.0, float3( 0.0, 0.0, 0.0 ) ) * surface.diffuseMap.a;
    return float4( heat, heat, heat, alpha );
#else
    // No light added: night vision leaves out reflection and specular; pass 0's tint stays.
    return float4( 0.0, 0.0, 0.0, alpha );
#endif
#else
    // Quirk of the shipped res:/graphics/effect.dx11/managed/interior/avatar/glassshadercellcube, kept: it reads the
    // cell cubes at level -mip, which clamps to the base level for any mip of 0 or more.
    float3 direction = surface.reflectionDirection * float3( -1.0, 1.0, -1.0 );
    float3 reflection = lerp( CellReflectionMap.SampleLevel( ClothingReflectionCubeSampler, direction, -surface.reflectionMip ).rgb,
        CellReflection2ndMap.SampleLevel( ClothingReflectionCubeSampler, direction, -surface.reflectionMip ).rgb, saturate( CellReflectionInterpolation ) );
    float3 color = GetGlassShaderSpaceColor( surface, reflection, input.worldPosition, input.position.xy );
    return GetGlassShaderSpaceOutput( color, GetGlassShaderAlpha( surface.diffuseMap ) );
#endif
}

// --------------------------------------------------------------------------------------------------
// techniques
// --------------------------------------------------------------------------------------------------
technique Main
{
    // The transmission tint: the target times the tint, its alpha times itself; two-sided, no depth write.
    pass P0
    {
        ZWriteEnable = false;
        AlphaTestEnable = false;
        SrcBlend = ZERO;
        DestBlend = SRCCOLOR;
        CullMode = NONE;
        AlphaBlendEnable = true;
        BlendOp = ADD;
        SeparateAlphaBlendEnable = true;
        SrcBlendAlpha = ZERO;
        DestBlendAlpha = DESTALPHA;
        BlendOpAlpha = ADD;
        VertexShader = compile vs_5_0 GlassShaderVS();
        PixelShader = compile ps_5_0 GlassShaderTintPS();
    }

    // The lit pass, added to the target. It sets no cull mode, so the space scene's RM_ALPHA culls CW
    // (Tr2EffectStateManager.cpp:113-115), and its depth write is held off by the read-only depth of the space main
    // pass (EveSpaceScene.cpp:2658).
    pass P1
    {
        ZWriteEnable = true;
        SrcBlend = ONE;
        DestBlend = ONE;
        AlphaBlendEnable = true;
        SeparateAlphaBlendEnable = true;
        SrcBlendAlpha = SRCALPHA;
        DestBlendAlpha = DESTALPHA;
        VertexShader = compile vs_5_0 GlassShaderVS();
        PixelShader = compile ps_5_0 GlassShaderLitPS();
    }
}

technique Picking
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinPickingVS();
        PixelShader = compile ps_5_0 SkinPickingPS();
    }
}

// Departure: the quad v5 Shadow pass's states, where the shipped pass sets only AlphaBlendEnable false.
technique Shadow
{
    pass P0
    {
        CullMode = CW;
        ColorWriteEnable = 0;
        DepthBias = 1.0;
        SlopeScaleDepthBias = 1.0;
        VertexShader = compile vs_5_0 SkinShadowVS();
        PixelShader = compile ps_5_0 GlassShaderShadowPS();
    }
}

// The local lights' caster pixel stage: Shadow's, for its cut, and the depth of DynamicLightShadowCaster.fxh.
DynamicLightShadowOutput GlassShaderDynamicLightShadowPS( SkinDynamicLightShadowVSOutput input )
{
    DynamicLightShadowOutput output = GetDynamicLightShadowOutput( input.position.z, input.lightDepth );
    output.color = GlassShaderShadowPS( GetSkinShadowVSOutput( input ) );
    return output;
}

// The local lights' caster: Shadow's cut, by the shipped interior Shadow technique's method
// (DynamicLightShadowCaster.fxh), with no cull or bias of its own, so it draws with the RM_OPAQUE
// standard states the space scene's local light pass applies (EveSpaceScene.cpp:2473-2474), as the
// interior Shadow draws with the interior scene's (Tr2InteriorScene.cpp:816-818).
// Departure: a DynamicLightShadow technique, which the shipped effect does not have.
technique DynamicLightShadow
{
    pass P0
    {
        ColorWriteEnable = 0;
        VertexShader = compile vs_5_0 SkinDynamicLightShadowVS();
        PixelShader = compile ps_5_0 GlassShaderDynamicLightShadowPS();
    }
}
