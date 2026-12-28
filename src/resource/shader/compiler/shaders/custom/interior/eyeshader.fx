// Not in Carbon: the V5 space version of the eye shader,
// res:/graphics/effect.dx11/managed/interior/avatar/eyeshader,
// for a character drawn in a space scene. It
// matches the shipped effect's BRDF, its cube reflection and every shipped material input
// (AvatarMaterial.fxh, EyeShaderSurface.fxh) and changes only the light source and the output:
// a pixel is lit as the shipped quad v5 space objects are
// (res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth),
// by the scene's ambient, environment map and SH, the sun and the tile's
// opaque local lights, and it writes what they write, fogged sRGB colour and
// the velocity map. The reflection's weight comes from the same lights.
//
// Techniques: Main, with no render states, as shipped; Depth, the space depth
// pass, which writes the shading normal; Picking, as the shipped space V5 Picking. No Shadow, as
// shipped.
//
// The shipped Main vertex stage takes no second texture-coordinate set, writes
// 0 where the skins write it, and writes two outputs its pixel stage never
// reads, so this effect has its own Main and Depth vertex entry points, which
// call SkinVertex.fxh's shared bodies. Picking's vertex stage is the skins'
// (SkinVertex.fxh) and its pixel stage the shipped space V5 Picking's (SkinPicking.fxh).

// Not in the shipped effect: the view modes, thermal and night vision (AvatarViewMode.fxh), at skin's heat, as the
// eye is at the body's warmth.
#pragma permutation(VIEW_MODE, values=(VIEW_MODE_NORMAL, VIEW_MODE_THERMAL, VIEW_MODE_NIGHT))
#define THERMAL_MATERIAL_HEAT_DEFAULT 1.0

#include "../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"
#include "../../carbon/include/Carbon/Math.fxh"
#include "SpaceObjectLighting.fxh"
#include "SpaceObjectOutput.fxh"
#include "SpaceObjectShadow.fxh"
#include "CharacterSpaceObjectData.fxh"
#include "../character/CharacterSpaceSceneData.fxh"
#include "EyeShaderSurface.fxh"

EveSpaceSceneDataVS PerFrameVS;
EveSpaceSceneDataPS PerFramePS;
CharacterSkinnedObjectDataVS PerObjectVS;
CharacterObjectDataPS PerObjectPS;

// The vertex stages (SkinVertex.fxh and those below) and AvatarSpaceEntry.fxh read the per-frame and per-object data declared above.
#include "SkinVertex.fxh"
#include "SkinPicking.fxh"
#include "AvatarSpaceEntry.fxh"
#include "AvatarViewMode.fxh"

// --------------------------------------------------------------------------------------------------
// vertex stages
// --------------------------------------------------------------------------------------------------

// The shipped Main vertex stage's input: the skins' without the second texture-coordinate set.
struct EyeShaderVSInput
{
    float3 position : POSITION;
    float4 blendWeights : BLENDWEIGHT;
    uint4 blendIndices : BLENDINDICES;
    float2 texCoord0 : TEXCOORD0;
    float3 normal : NORMAL;
    float3 tangent : TANGENT;
    float3 binormal : BINORMAL;
};

// The shipped Main vertex stage: the skins' skinning, with the transformed
// texture coordinate in xy and 0 in zw.
// Departure: not written, the shipped stage's object-space position and normal (TEXCOORD6 and TEXCOORD7), which its pixel stage never reads.
SkinVSOutput EyeShaderVS( EyeShaderVSInput input )
{
    return GetSkinVSOutput( input.position, input.blendWeights, input.blendIndices, float4( SkinTransformUV( input.texCoord0, input.texCoord0 ).xy, 0.0, 0.0 ), input.normal, input.tangent, input.binormal );
}

// The Depth technique's vertex stage: what its pixel stage reads of EyeShaderVS's outputs.
SkinDepthVSOutput EyeShaderDepthVS( EyeShaderVSInput input )
{
    return GetSkinDepthVSOutput( input.position, input.blendWeights, input.blendIndices, float4( SkinTransformUV( input.texCoord0, input.texCoord0 ).xy, 0.0, 0.0 ), input.normal, input.tangent, input.binormal );
}

// --------------------------------------------------------------------------------------------------
// Main
// --------------------------------------------------------------------------------------------------

// The surface's colour before fog and output: the ambient, the sun, the
// tile's local lights and the cube reflection weighted by those lights, times
// the ambient occlusion.
float3 GetEyeShaderSpaceColor( EyeShaderSurface surface, float3 worldPosition, float2 vpos )
{
    // The shipped multiplier: DiffuseMap at the unparallaxed texture coordinate times MaterialDiffuseColor.
    // The shipped ambient reads no normal; this one reads the shading normal (GetAvatarSpaceAmbient, AvatarSpaceEntry.fxh).
    // Nc, not the diffuse's normal: no shipped evidence decides it, and every V5 entry passes its Depth normal.
    float3 color = GetAvatarSpaceAmbient( surface.normal ) * surface.ambientColor;

    // The sun is one more light, scaled by the interior's sun scale.
    // Departure: the sun added, with its shadow.
    // Not taken: the quad v5 stage's horizon factor on its sun; characters keep their BRDF.
    float sunShadow = GetSunShadow( vpos );
    float3 sunColor = GetCharacterSunColor( PerFramePS.SunDiffuseColor.rgb, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.Sun, PerObjectPS.LightingSettings.Debug, CharacterSpaceSceneData.z ) * sunShadow;
    float sunWeight;
    color += GetEyeShaderLight( surface, PerFramePS.SunDirection.xyz, sunColor, sunWeight );

    // The reflection's weight: each light's share times its shadow, summed over the lights, saturated after the sum.
    // Departure: the space scene's lights in place of the interior's: the shipped sum counted all ten interior slots, in range or not, and the tile list holds only the tile's lights. The sun scale scales the sun's share as it scales its light.
    float reflectionWeight = sunShadow * GetCharacterSunScale( PerObjectPS.LightingSettings.Sun, PerObjectPS.LightingSettings.Debug, CharacterSpaceSceneData.z ) * sunWeight;

    // Departure: local lights from the opaque tile list only, with their shadows, in place of the interior's ten lights, their falloff and cone, their four spot shadow maps and noise map.
    ShadowData shadowData = GetShadowData( vpos, PerFramePS );
    for( uint node = GetDynamicLightingListHead( uint2( vpos ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_OPAQUE ); node != 0; node = LightIndexBuffer[node + 1] )
    {
        ComputedDynamicLight light;
        if( GetCharacterDynamicLight( shadowData, LightIndexBuffer[node], worldPosition, PerFramePS, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.LocalLights, PerObjectPS.LightingSettings.Debug, light ) )
        {
            float lightWeight;
            color += GetEyeShaderLight( surface, light.lightDirection, light.lightColor, lightWeight );
            reflectionWeight += lightWeight;
        }
    }

    // The material's own reflection, as shipped: not the scene's environment map. The fast variant has none.
#ifndef AVATAR_EYE_FAST
    color += saturate( reflectionWeight ) * EyeOptions.x * surface.reflection;
#endif
    return ApplyAvatarSpaceOcclusion( color, vpos );
}

AvatarSpaceOutput EyeShaderMainPS( SkinVSOutput input )
{
    EyeShaderSurface surface = GetEyeShaderSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
#ifdef AVATAR_VIEW_MODE_ALTERNATE
    // The iris's diffuse colour and the normal its diffuse takes; it has no skin glow.
    return GetAvatarViewModeOutput( surface.diffuseColor, surface.diffuseNormal, 0.0, float3( 0.0, 0.0, 0.0 ), input.worldPosition, input.eyeOffset.w, input.position.xy, input.lastClipPosition );
#else
    float3 color = GetEyeShaderSpaceColor( surface, input.worldPosition, input.position.xy );

    // Departure: no saturate and power of 1 / 2.2 on the lit colour.
    return GetAvatarSpaceOutput( color, input.eyeOffset.w, input.position.xy, input.lastClipPosition );
#endif
}

// --------------------------------------------------------------------------------------------------
// Depth
// --------------------------------------------------------------------------------------------------

// The space depth pass draws Depth (EveSpaceScene.cpp:2189-2190) into a normal
// map read as SpaceSceneNormalMap when SSAO needs one
// (EveSpaceSceneRenderDriver.cpp:973-987), so it writes Main's shading normal,
// the bumped one, as the quad v5 Depth stage writes its normal-mapped one:
// n * 0.5 + 0.5, alpha 1. Main has no clip, so neither has this.
// Departure: a Depth technique, which the shipped effect does not have.
float4 EyeShaderDepthPS( SkinDepthVSOutput input ) : SV_Target0
{
    float3 texNormal = DecodeAvatarNormal( GetAvatarNormalMapXY( NormalMap.Sample( GlowMapSampler, input.texCoord.xy ) ), float2( 0.0175, 0.01 ) );
    float3 normal = normalize( GetBumpedNormal( texNormal, input.normal, input.tangent, input.binormal, CharacterSpaceSceneData.x ) );
    return float4( normal * 0.5 + 0.5, 1.0 );
}

// --------------------------------------------------------------------------------------------------
// techniques
// --------------------------------------------------------------------------------------------------
technique Main
{
    pass P0
    {
        VertexShader = compile vs_5_0 EyeShaderVS();
        PixelShader = compile ps_5_0 EyeShaderMainPS();
    }
}

technique Depth
{
    pass P0
    {
        VertexShader = compile vs_5_0 EyeShaderDepthVS();
        PixelShader = compile ps_5_0 EyeShaderDepthPS();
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
