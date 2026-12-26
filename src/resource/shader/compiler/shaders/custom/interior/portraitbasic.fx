// Not in Carbon: the V5 space version of the portrait BRDF,
// res:/graphics/effect.dx11/managed/interior/avatar/portraitbasic (the teeth),
// for a character drawn in a space scene. It
// matches the shipped effect's BRDF and every shipped material input
// (AvatarMaterial.fxh, PortraitBasicSurface.fxh) and changes only the light source and the output:
// a pixel is lit as the shipped quad v5 space objects are
// (res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth),
// by the scene's ambient, environment map and SH, the sun and the tile's
// opaque local lights, and it writes what they write, fogged sRGB colour and
// the velocity map.
//
// Techniques: Main, two-sided as shipped; Depth, the space depth pass, which
// writes the shading normal; Picking, as the shipped space V5 Picking. No Shadow, as shipped: the
// effect has no caster.
//
// The shipped Main vertex stage takes no second texture-coordinate set and
// writes 0 where the skins write it, so this effect has its own Main and Depth
// vertex entry points, which call SkinVertex.fxh's shared bodies. Picking's
// vertex stage is the skins' (SkinVertex.fxh) and its pixel stage the shipped
// space V5 Picking's (SkinPicking.fxh).

#include "../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"
#include "../../carbon/include/Carbon/Math.fxh"
#include "SpaceObjectLighting.fxh"
#include "SpaceObjectOutput.fxh"
#include "SpaceObjectShadow.fxh"
#include "CharacterSpaceObjectData.fxh"
#include "../character/CharacterSpaceSceneData.fxh"
#include "PortraitBasicSurface.fxh"

EveSpaceSceneDataVS PerFrameVS;
EveSpaceSceneDataPS PerFramePS;
CharacterSkinnedObjectDataVS PerObjectVS;
CharacterObjectDataPS PerObjectPS;

// The vertex stages (SkinVertex.fxh and those below) and AvatarSpaceEntry.fxh read the per-frame and per-object data declared above.
#include "SkinVertex.fxh"
#include "SkinPicking.fxh"
#include "AvatarSpaceEntry.fxh"

// --------------------------------------------------------------------------------------------------
// vertex stages
// --------------------------------------------------------------------------------------------------

// The shipped Main vertex stage's input: the skins' without the second texture-coordinate set.
struct PortraitBasicVSInput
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
SkinVSOutput PortraitBasicVS( PortraitBasicVSInput input )
{
    return GetSkinVSOutput( input.position, input.blendWeights, input.blendIndices, float4( SkinTransformUV( input.texCoord0, input.texCoord0 ).xy, 0.0, 0.0 ), input.normal, input.tangent, input.binormal );
}

// The Depth technique's vertex stage: what its pixel stage reads of PortraitBasicVS's outputs.
SkinDepthVSOutput PortraitBasicDepthVS( PortraitBasicVSInput input )
{
    return GetSkinDepthVSOutput( input.position, input.blendWeights, input.blendIndices, float4( SkinTransformUV( input.texCoord0, input.texCoord0 ).xy, 0.0, 0.0 ), input.normal, input.tangent, input.binormal );
}

// --------------------------------------------------------------------------------------------------
// Main
// --------------------------------------------------------------------------------------------------

// The surface's colour before fog and output: the ambient, the sun and the
// tile's local lights, times the ambient occlusion.
float3 GetPortraitBasicSpaceColor( PortraitBasicSurface surface, float3 worldPosition, float2 vpos )
{
    // The shipped multiplier: the diffuse weight and ShadingOptions.x, which scales the ambient alone.
    float3 color = GetAvatarSpaceAmbient( surface.normal ) * surface.diffuseColor * ShadingOptions.x;

    // The sun is one more light, scaled by the interior's sun scale.
    // Departure: the sun added, with its shadow.
    // Not taken: the quad v5 stage's horizon factor on its sun; characters keep their BRDF.
    float3 sunColor = GetCharacterSunColor( PerFramePS.SunDiffuseColor.rgb, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.Sun, PerObjectPS.LightingSettings.Debug, CharacterSpaceSceneData.z ) * GetSunShadow( vpos );
    color += GetPortraitBasicLight( surface, PerFramePS.SunDirection.xyz, sunColor );

    // Departure: local lights from the opaque tile list only, with their shadows, in place of the interior's ten lights, their falloff and cone, their four spot shadow maps and noise map.
    ShadowData shadowData = GetShadowData( vpos, PerFramePS );
    for( uint node = GetDynamicLightingListHead( uint2( vpos ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_OPAQUE ); node != 0; node = LightIndexBuffer[node + 1] )
    {
        ComputedDynamicLight light;
        if( GetCharacterDynamicLight( shadowData, LightIndexBuffer[node], worldPosition, PerFramePS, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.LocalLights, PerObjectPS.LightingSettings.Debug, light ) )
        {
            color += GetPortraitBasicLight( surface, light.lightDirection, light.lightColor );
        }
    }

    return ApplyAvatarSpaceOcclusion( color, vpos );
}

AvatarSpaceOutput PortraitBasicMainPS( SkinVSOutput input )
{
    PortraitBasicSurface surface = GetPortraitBasicSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    float3 color = GetPortraitBasicSpaceColor( surface, input.worldPosition, input.position.xy );

    // Departure: no saturate and power of 1 / 2.2 on the lit colour.
    return GetAvatarSpaceOutput( color, input.eyeOffset.w, input.position.xy, input.lastClipPosition );
}

// --------------------------------------------------------------------------------------------------
// Depth
// --------------------------------------------------------------------------------------------------

// The space depth pass draws Depth (EveSpaceScene.cpp:2189-2190) into a normal
// map read as SpaceSceneNormalMap when SSAO needs one
// (EveSpaceSceneRenderDriver.cpp:973-987), so it writes Main's shading normal
// as the quad v5 Depth stage writes its normal-mapped one: n * 0.5 + 0.5,
// alpha 1. Main has no clip, so neither has this.
// Departure: a Depth technique, which the shipped effect does not have.
float4 PortraitBasicDepthPS( SkinDepthVSOutput input ) : SV_Target0
{
    float3 texNormal = DecodeAvatarNormal( NormalMap.Sample( GlowMapSampler, input.texCoord.xy ).xy, float2( 0.0175, 0.01 ) );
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
        CullMode = NONE;
        VertexShader = compile vs_5_0 PortraitBasicVS();
        PixelShader = compile ps_5_0 PortraitBasicMainPS();
    }
}

// Two-sided, as Main is drawn.
technique Depth
{
    pass P0
    {
        CullMode = NONE;
        VertexShader = compile vs_5_0 PortraitBasicDepthVS();
        PixelShader = compile ps_5_0 PortraitBasicDepthPS();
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
