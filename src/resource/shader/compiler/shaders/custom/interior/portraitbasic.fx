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
// writes 0 where the skins write it, so Main and Depth take SkinVertex.fxh's
// SkinUV0VS and SkinUV0DepthVS. Picking's
// vertex stage is the skins' (SkinVertex.fxh) and its pixel stage the shipped
// space V5 Picking's (SkinPicking.fxh).
//
// With PORTRAIT_BASIC_ADDITIVE it is portraitbasicadditive.fx: Main adds its colour
// to the target with no depth write, as the shipped portraitbasicadditive pass does,
// lit by the tile's transparent list and written as the additive avatar passes write
// theirs; no Depth technique, as for any transparent area.

// Not in the shipped effect: the view modes, thermal and night vision (AvatarViewMode.fxh), at clothing's heat; in them
// the additive variant adds nothing.
#pragma permutation(VIEW_MODE, values=(VIEW_MODE_NORMAL, VIEW_MODE_THERMAL, VIEW_MODE_NIGHT))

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

// The vertex stages (SkinVertex.fxh) and AvatarSpaceEntry.fxh read the per-frame and per-object data declared above.
#include "SkinVertex.fxh"
#include "SkinPicking.fxh"
#include "AvatarSpaceEntry.fxh"
#include "AvatarViewMode.fxh"

// --------------------------------------------------------------------------------------------------
// Main
// --------------------------------------------------------------------------------------------------

// The local lights' tile list: the opaque one, or for the additive variant, which is
// not in the depth the opaque lists are built from, the transparent one, which chains
// into it (ComputeLightLists.fx:324-329).
#ifdef PORTRAIT_BASIC_ADDITIVE
#define PORTRAIT_BASIC_LIGHT_LIST LIGHT_LIST_TYPE_TRANSPARENT
#else
#define PORTRAIT_BASIC_LIGHT_LIST LIGHT_LIST_TYPE_OPAQUE
#endif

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
    for( uint node = GetDynamicLightingListHead( uint2( vpos ), uint( PerFramePS.RenderTargetData.x ), PORTRAIT_BASIC_LIGHT_LIST ); node != 0; node = LightIndexBuffer[node + 1] )
    {
        ComputedDynamicLight light;
        if( GetCharacterDynamicLight( shadowData, LightIndexBuffer[node], worldPosition, PerFramePS, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.LocalLights, PerObjectPS.LightingSettings.Debug, light ) )
        {
            color += GetPortraitBasicLight( surface, light.lightDirection, light.lightColor );
        }
    }

    return ApplyAvatarSpaceOcclusion( color, vpos );
}

#ifdef PORTRAIT_BASIC_ADDITIVE
// The additive pass writes the colour raised to the scene's gamma brightness and encoded as sRGB,
// alpha 1, as the additive avatar passes write theirs (EyeWetnessShader.fxh): no fog, as a shipped
// additive space pass applies none (res:/graphics/effect.dx11/managed/space/spaceobject/v5/fx/fxv5),
// and colour only, as Carbon binds only the back buffer for the transparent list
// (EveSpaceSceneRenderDriver.cpp:707).
// Departure: gamma brightness and the sRGB encode, as a space object writes them, in place of the saturate and power of 1 / 2.2.
float4 PortraitBasicMainPS( SkinVSOutput input ) : SV_Target0
{
#ifdef AVATAR_VIEW_MODE_ALTERNATE
    // An additive pass adds nothing in a view mode: its light is counted where it lands.
    return float4( 0.0, 0.0, 0.0, 1.0 );
#else
    PortraitBasicSurface surface = GetPortraitBasicSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    float3 color = GetPortraitBasicSpaceColor( surface, input.worldPosition, input.position.xy );
    return float4( LinearToSRGB( ApplyGammaBrightness( color, PerFramePS ) ), 1.0 );
#endif
}
#else
AvatarSpaceOutput PortraitBasicMainPS( SkinVSOutput input )
{
    PortraitBasicSurface surface = GetPortraitBasicSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
#ifdef AVATAR_VIEW_MODE_ALTERNATE
    // It has no skin glow.
    return GetAvatarViewModeOutput( surface.diffuseColor, surface.normal, 0.0, float3( 0.0, 0.0, 0.0 ), input.worldPosition, input.eyeOffset.w, input.position.xy, input.lastClipPosition );
#else
    float3 color = GetPortraitBasicSpaceColor( surface, input.worldPosition, input.position.xy );

    // Departure: no saturate and power of 1 / 2.2 on the lit colour.
    return GetAvatarSpaceOutput( color, input.eyeOffset.w, input.position.xy, input.lastClipPosition );
#endif
}
#endif

#ifndef PORTRAIT_BASIC_ADDITIVE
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
    float3 texNormal = DecodeAvatarNormal( GetAvatarNormalMapXY( NormalMap.Sample( GlowMapSampler, input.texCoord.xy ) ), float2( 0.0175, 0.01 ) );
    float3 normal = normalize( GetBumpedNormal( texNormal, input.normal, input.tangent, input.binormal, CharacterSpaceSceneData.x ) );
    return float4( normal * 0.5 + 0.5, 1.0 );
}
#endif

// --------------------------------------------------------------------------------------------------
// techniques
// --------------------------------------------------------------------------------------------------
technique Main
{
    pass P0
    {
        CullMode = NONE;
#ifdef PORTRAIT_BASIC_ADDITIVE
        ZWriteEnable = false;
        AlphaTestEnable = false;
        AlphaBlendEnable = true;
        SrcBlend = ONE;
        DestBlend = ONE;
        BlendOp = ADD;
#endif
        VertexShader = compile vs_5_0 SkinUV0VS();
        PixelShader = compile ps_5_0 PortraitBasicMainPS();
    }
}

#ifndef PORTRAIT_BASIC_ADDITIVE
// Two-sided, as Main is drawn.
technique Depth
{
    pass P0
    {
        CullMode = NONE;
        VertexShader = compile vs_5_0 SkinUV0DepthVS();
        PixelShader = compile ps_5_0 PortraitBasicDepthPS();
    }
}
#endif

technique Picking
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinPickingVS();
        PixelShader = compile ps_5_0 SkinPickingPS();
    }
}
