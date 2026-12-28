// Not in Carbon: the V5 space entry of the gamma avatar BRDF, its Main, Depth,
// Picking, Shadow and DynamicLightShadow, shared by skinnedavatarbrdf.fx,
// skinnedavatarbrdfdouble.fx, which defines AVATAR_BRDF_DOUBLE, and
// skinnedavatarbrdf_detailed.fx (AvatarBrdfSurface.fxh). Each entry's own comment says what it is.
//
// AVATAR_BRDF_NO_CLIP: Main, Depth and Shadow never discard. AVATAR_BRDF_UV0: Main and
// Depth take SkinVertex.fxh's SkinUV0VS and SkinUV0DepthVS, for a shipped Main vertex
// stage that takes no second texture-coordinate set.

#ifndef AVATAR_BRDF_ENTRY_FXH
#define AVATAR_BRDF_ENTRY_FXH

#include "../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"
#include "../../carbon/include/Carbon/Math.fxh"
#include "SpaceObjectLighting.fxh"
#include "SpaceObjectOutput.fxh"
#include "SpaceObjectShadow.fxh"
#include "CharacterSpaceObjectData.fxh"
#include "../character/CharacterSpaceSceneData.fxh"
#include "AvatarBrdfSurface.fxh"

EveSpaceSceneDataVS PerFrameVS;
EveSpaceSceneDataPS PerFramePS;
CharacterSkinnedObjectDataVS PerObjectVS;
CharacterObjectDataPS PerObjectPS;

// The vertex stages (SkinVertex.fxh) and AvatarSpaceEntry.fxh read the per-frame and per-object data declared above.
#include "SkinVertex.fxh"
#include "DynamicLightShadowCaster.fxh"
#include "SkinPicking.fxh"
#include "AvatarSpaceEntry.fxh"
#include "AvatarViewMode.fxh"
#include "AvatarBrdfShadow.fxh"

// --------------------------------------------------------------------------------------------------
// Main
// --------------------------------------------------------------------------------------------------

// The surface's colour before fog and output: the ambient, the sun, the
// tile's local lights and the cube reflection, times the ambient occlusion;
// then the glow.
float3 GetAvatarBrdfSpaceColor( AvatarBrdfSurface surface, float3 worldPosition, float2 vpos )
{
    // The shipped stage multiplies its ambient by the albedo alone, without
    // FresnelLookupMap's blue, and so does this.
    // Departure: ambient from V5, in place of the interior scene's ambient colour, which the shipped stage takes as given.
    float3 ambient = GetAvatarSpaceAmbient( surface.normal );
    float3 color = surface.albedo * ambient;

    // The sun is one more light, scaled by the interior's sun scale.
    // Departure: the sun added, with its shadow.
    // Not taken: the quad v5 stage's horizon factor on its sun; characters keep their BRDF.
    float3 sunColor = GetCharacterSunColor( PerFramePS.SunDiffuseColor.rgb, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.Sun, PerObjectPS.LightingSettings.Debug, CharacterSpaceSceneData.z ) * GetSunShadow( vpos );
    color += GetAvatarBrdfLight( surface, PerFramePS.SunDirection.xyz, sunColor );

    // Departure: local lights from the opaque tile list only, with their shadows, in place of the interior's ten lights, their falloff and cone, and the sm_hi tier's two cube shadows.
    ShadowData shadowData = GetShadowData( vpos, PerFramePS );
    for( uint node = GetDynamicLightingListHead( uint2( vpos ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_OPAQUE ); node != 0; node = LightIndexBuffer[node + 1] )
    {
        ComputedDynamicLight light;
        if( GetCharacterDynamicLight( shadowData, LightIndexBuffer[node], worldPosition, PerFramePS, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.LocalLights, PerObjectPS.LightingSettings.Debug, light ) )
        {
            color += GetAvatarBrdfLight( surface, light.lightDirection, light.lightColor );
        }
    }

    // The material's own reflection, as shipped: not the scene's environment map.
    if( surface.cubeReflection.x > 0.0 )
    {
        color += GetAvatarBrdfReflection( surface );
    }

    color = ApplyAvatarSpaceOcclusion( color, vpos );
    return ApplyMaterialGlow( color, surface.glow );
}

AvatarSpaceOutput AvatarBrdfMainPS( SkinVSOutput input )
{
    AvatarBrdfSurface surface = GetAvatarBrdfSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
#ifdef AVATAR_VIEW_MODE_ALTERNATE
#ifndef AVATAR_BRDF_NO_CLIP
    float alpha = CombineCutMaskAlpha( surface.baseAlpha, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r );
    ClipCutMask( alpha, DecalClip > 0.5 );
#endif

    return GetAvatarViewModeOutput( surface.albedo, surface.normal, surface.glow, SkinGlowColor.rgb, input.worldPosition, input.eyeOffset.w, input.position.xy, input.lastClipPosition );
#else
    float3 color = GetAvatarBrdfSpaceColor( surface, input.worldPosition, input.position.xy );

#ifndef AVATAR_BRDF_NO_CLIP
    float alpha = CombineCutMaskAlpha( surface.baseAlpha, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r );
    ClipCutMask( alpha, DecalClip > 0.5 );
#endif

    return GetAvatarSpaceOutput( color, input.eyeOffset.w, input.position.xy, input.lastClipPosition );
#endif
}

// --------------------------------------------------------------------------------------------------
// Depth
// --------------------------------------------------------------------------------------------------

// The space depth pass draws Depth (EveSpaceScene.cpp:2189-2190) into a normal
// map read as SpaceSceneNormalMap when SSAO needs one
// (EveSpaceSceneRenderDriver.cpp:973-987), so it clips where Main clips and
// writes Main's shading normal as the quad v5 Depth stage writes its
// normal-mapped one: n * 0.5 + 0.5, alpha 1.
// Departure: a Depth technique, which the shipped effect does not have.
float4 AvatarBrdfDepthPS( SkinDepthVSOutput input ) : SV_Target0
{
    float4 normalMap = NormalMap.Sample( GlowMapSampler, input.texCoord.xy );
    float3 normal = normalize( GetBumpedNormal( DecodeAvatarBrdfNormal( normalMap, input.texCoord.xy ), input.normal, input.tangent, input.binormal, CharacterSpaceSceneData.x ) );

#ifndef AVATAR_BRDF_NO_CLIP
    float baseAlpha = GetAvatarBrdfBaseAlpha( DiffuseMap.Sample( DiffuseMapSampler, input.texCoord.xy ).a, GetAvatarBrdfDiffuseColor( normalMap.a ) );
    float alpha = CombineCutMaskAlpha( baseAlpha, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r );
    ClipCutMask( alpha, DecalClip > 0.5 );
#endif
    return float4( normal * 0.5 + 0.5, 1.0 );
}

// --------------------------------------------------------------------------------------------------
// techniques
// --------------------------------------------------------------------------------------------------
technique Main
{
    pass P0
    {
#ifdef AVATAR_BRDF_UV0
        VertexShader = compile vs_5_0 SkinUV0VS();
#else
        // Departure: the interior Main pass's blend states (a separate additive alpha blend, ONE/ONE) dropped.
        VertexShader = compile vs_5_0 SkinVS();
#endif
        PixelShader = compile ps_5_0 AvatarBrdfMainPS();
    }
}

technique Depth
{
    pass P0
    {
#ifdef AVATAR_BRDF_UV0
        VertexShader = compile vs_5_0 SkinUV0DepthVS();
#else
        VertexShader = compile vs_5_0 SkinDepthVS();
#endif
        PixelShader = compile ps_5_0 AvatarBrdfDepthPS();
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

// Departure: the quad v5 Shadow pass's states, where the shipped pass sets none.
technique Shadow
{
    pass P0
    {
        CullMode = CW;
        ColorWriteEnable = 0;
        DepthBias = 1.0;
        SlopeScaleDepthBias = 1.0;
        VertexShader = compile vs_5_0 SkinShadowVS();
        PixelShader = compile ps_5_0 AvatarBrdfShadowPS();
    }
}

// The local lights' caster pixel stage: Shadow's, for its cut, and the depth of DynamicLightShadowCaster.fxh.
DynamicLightShadowOutput AvatarBrdfDynamicLightShadowPS( SkinDynamicLightShadowVSOutput input )
{
    DynamicLightShadowOutput output = GetDynamicLightShadowOutput( input.position.z, input.lightDepth );
    output.color = AvatarBrdfShadowPS( GetSkinShadowVSOutput( input ) );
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
        PixelShader = compile ps_5_0 AvatarBrdfDynamicLightShadowPS();
    }
}

#endif // AVATAR_BRDF_ENTRY_FXH
