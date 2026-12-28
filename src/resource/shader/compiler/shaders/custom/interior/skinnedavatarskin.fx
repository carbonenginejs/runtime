// Not in Carbon: the V5 space version of the older avatar skin,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarskin,
// for a character drawn in a space scene. It
// matches the shipped effect's response, its scatter and every shipped material input
// (AvatarMaterial.fxh, AvatarCutoutGlow.fxh, AvatarOldSkinSurface.fxh) and changes the
// light source, the colour space and the output: a pixel is lit as the shipped quad v5
// space objects are
// (res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth),
// by the scene's ambient, environment map and SH, the sun and the tile's
// opaque local lights, and it writes what they write, fogged sRGB colour and
// the velocity map.
//
// Techniques: Main; Depth, the space depth pass, which writes the shading
// normal; Picking, as the shipped space V5 Picking. No Shadow, as shipped: the
// effect has no caster. The shipped Main vertex stage takes no second
// texture-coordinate set, so Main and Depth take SkinVertex.fxh's SkinUV0VS and
// SkinUV0DepthVS; Picking's vertex stage is the skins' and its pixel stage the
// shipped space V5 Picking's (SkinPicking.fxh). Nothing discards: the shipped
// stage has no clip.
//
// Main writes alpha 1 (AvatarSpaceEntry.fxh), which Tr2SSSSS reads.

// Not in the shipped effect: the view modes, thermal and night vision (AvatarViewMode.fxh); skin is the warmest family.
#pragma permutation(VIEW_MODE, values=(VIEW_MODE_NORMAL, VIEW_MODE_THERMAL, VIEW_MODE_NIGHT))
#define THERMAL_MATERIAL_HEAT_DEFAULT 1.0

#include "../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"
#include "../../carbon/include/Carbon/Math.fxh"
#include "SpaceObjectLighting.fxh"
#include "SpaceObjectOutput.fxh"
#include "SpaceObjectShadow.fxh"
#include "CharacterSpaceObjectData.fxh"
#include "../character/CharacterSpaceSceneData.fxh"
#include "AvatarOldSkinSurface.fxh"

EveSpaceSceneDataVS PerFrameVS;
EveSpaceSceneDataPS PerFramePS;
CharacterSkinnedObjectDataVS PerObjectVS;
CharacterObjectDataPS PerObjectPS;

// The vertex stages (SkinVertex.fxh) and AvatarSpaceEntry.fxh read the per-frame and per-object data declared above.
#include "SkinVertex.fxh"
#include "SkinPicking.fxh"
#include "AvatarSpaceEntry.fxh"
#include "AvatarViewMode.fxh"

// --------------------------------------------------------------------------------------------------
// Main
// --------------------------------------------------------------------------------------------------

// The surface's colour before fog and output: the ambient, the sun and the
// tile's local lights, times the ambient occlusion.
float3 GetAvatarOldSkinSpaceColor( AvatarOldSkinSurface surface, float3 worldPosition, float2 vpos )
{
    // Quirk of the shipped res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarskin,
    // kept: its ambient is added as it is, multiplied by nothing of the surface.
    // Departure: ambient from V5, in place of the interior scene's ambient colour, which the shipped stage takes as given.
    float3 color = GetAvatarSpaceAmbient( surface.normal );

    // The sun is one more light, scaled by the interior's sun scale.
    // Departure: the space sun and its shadow, in place of the interior scene's sun.
    float3 sunColor = GetCharacterSunColor( PerFramePS.SunDiffuseColor.rgb, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.Sun, PerObjectPS.LightingSettings.Debug, CharacterSpaceSceneData.z ) * GetSunShadow( vpos );
    color += GetAvatarOldSkinLight( surface, PerFramePS.SunDirection.xyz, sunColor );

    // Departure: local lights from the opaque tile list only, with their shadows, in place of the interior's lights, their falloff and cone, and the first light's cube shadow.
    ShadowData shadowData = GetShadowData( vpos, PerFramePS );
    for( uint node = GetDynamicLightingListHead( uint2( vpos ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_OPAQUE ); node != 0; node = LightIndexBuffer[node + 1] )
    {
        ComputedDynamicLight light;
        if( GetCharacterDynamicLight( shadowData, LightIndexBuffer[node], worldPosition, PerFramePS, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.LocalLights, PerObjectPS.LightingSettings.Debug, light ) )
        {
            color += GetAvatarOldSkinLight( surface, light.lightDirection, light.lightColor );
        }
    }

    return ApplyAvatarSpaceOcclusion( color, vpos );
}

AvatarSpaceOutput AvatarOldSkinMainPS( SkinVSOutput input )
{
    AvatarOldSkinSurface surface = GetAvatarOldSkinSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
#ifdef AVATAR_VIEW_MODE_ALTERNATE
    // It has no skin glow.
    return GetAvatarViewModeOutput( surface.albedo, surface.normal, 0.0, float3( 0.0, 0.0, 0.0 ), input.worldPosition, input.eyeOffset.w, input.position.xy, input.lastClipPosition );
#else
    float3 color = GetAvatarOldSkinSpaceColor( surface, input.worldPosition, input.position.xy );

    // Departure: V5's fog and output, in place of the unclamped gamma colour.
    return GetAvatarSpaceOutput( color, input.eyeOffset.w, input.position.xy, input.lastClipPosition );
#endif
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
float4 AvatarOldSkinDepthPS( SkinDepthVSOutput input ) : SV_Target0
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
        VertexShader = compile vs_5_0 SkinUV0VS();
        PixelShader = compile ps_5_0 AvatarOldSkinMainPS();
    }
}

technique Depth
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinUV0DepthVS();
        PixelShader = compile ps_5_0 AvatarOldSkinDepthPS();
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
