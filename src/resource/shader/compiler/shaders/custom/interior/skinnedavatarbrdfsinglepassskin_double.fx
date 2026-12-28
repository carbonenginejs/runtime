// Not in Carbon: the V5 space version of the two-material single-pass skin,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double,
// for a character drawn in a space scene. It
// matches the shipped effect's skin BRDF and every shipped material input
// (AvatarMaterial.fxh, AvatarCutoutGlow.fxh, SkinSurface.fxh, SkinDoubleSurface.fxh) and changes only the light source and the output:
// a pixel is lit as the shipped quad v5 space objects are
// (res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth),
// by the scene's ambient, environment map and SH, the sun and the tile's
// opaque local lights, and it writes what they write, fogged sRGB colour and
// the velocity map.
//
// Techniques: Main; Depth, the space depth pass, which writes the shading
// normal; Picking, as the shipped space V5 Picking; Shadow, the sun cascades' caster; DynamicLightShadow, the local lights' caster; SSSSS,
// the specular Main leaves out, for the main view's skin scattering pass (Tr2SSSSS or CjsSkinScatter), which it also
// marks the skin for.
//
// For the effect's opaque-list areas: Main writes alpha 1 (AvatarSpaceEntry.fxh),
// which Tr2SSSSS reads. Its transparent-list areas take
// skinnedavatarbrdfsinglepassskin_double_transparent.fx, which writes the shipped alpha.

// Not in the shipped effect: a garment's cloth area takes CLOTH_JOINTS_RING, which reads its joints from the bone ring (SkinVertex.fxh).
#pragma permutation(CLOTH_JOINTS, values=(CLOTH_JOINTS_CONSTANTS, CLOTH_JOINTS_RING))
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
#include "SkinDoubleSurface.fxh"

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
#include "SkinReflection.fxh"
#include "SkinDepth.fxh"
#include "SkinDoubleShadow.fxh"

// --------------------------------------------------------------------------------------------------
// Main
// --------------------------------------------------------------------------------------------------

// The surface's diffuse before fog and output: the ambient and the diffuse of
// the sun and the tile's local lights, times the ambient occlusion; then the
// glow. With GetSkinDoubleSpaceSpecular's it is the light the shipped skin returns.
float3 GetSkinDoubleSpaceDiffuse( SkinDoubleSurface surface, float3 worldPosition, float2 vpos )
{
    float3 ambient = GetAvatarSpaceAmbient( surface.normal );
    float3 diffuse = surface.albedo * ambient;

    // The sun is one more light, scaled by the interior's sun scale.
    // Departure: the sun added, with its shadow.
    // Not taken: the quad v5 stage's horizon factor on its sun; characters keep their BRDF.
    float3 sunColor = GetCharacterSunColor( PerFramePS.SunDiffuseColor.rgb, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.Sun, PerObjectPS.LightingSettings.Debug, CharacterSpaceSceneData.z ) * GetSunShadow( vpos );
    diffuse += GetSkinDoubleDiffuseLight( surface, PerFramePS.SunDirection.xyz, sunColor );

    // Departure: local lights from the opaque tile list only, with their shadows, in place of the interior's ten lights, their falloff and cone, their four spot shadow maps and noise map.
    ShadowData shadowData = GetShadowData( vpos, PerFramePS );
    for( uint node = GetDynamicLightingListHead( uint2( vpos ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_OPAQUE ); node != 0; node = LightIndexBuffer[node + 1] )
    {
        ComputedDynamicLight light;
        if( GetCharacterDynamicLight( shadowData, LightIndexBuffer[node], worldPosition, PerFramePS, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.LocalLights, PerObjectPS.LightingSettings.Debug, light ) )
        {
            diffuse += GetSkinDoubleDiffuseLight( surface, light.lightDirection, light.lightColor );
        }
    }

    // Departure: the environment reflection (SkinReflection.fxh), with Main's colour: the SSSSS pass binds no
    // environment map (WebGL2's 16 units), so where the scene scatters skin it is blurred with the diffuse.
    diffuse += GetSkinReflection( surface.normal, surface.viewDirection, surface.specularColor, surface.gloss );
    diffuse = ApplyAvatarSpaceOcclusion( diffuse, vpos );
    return ApplyMaterialGlow( diffuse, surface.glow );
}

// The surface's specular before fog and output: the specular of the sun and the
// tile's local lights, times the ambient occlusion. The light-list walk is in
// GetSkinDoubleSpaceDiffuse too: one walk for both would bind the ambient's maps in the
// SSSSS pass and take it over WebGL2's 16 texture units.
float3 GetSkinDoubleSpaceSpecular( SkinDoubleSurface surface, float3 worldPosition, float2 vpos )
{
    // The sun is one more light, scaled by the interior's sun scale.
    // Departure: the sun added, with its shadow.
    // Not taken: the quad v5 stage's horizon factor on its sun; characters keep their BRDF.
    float3 sunColor = GetCharacterSunColor( PerFramePS.SunDiffuseColor.rgb, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.Sun, PerObjectPS.LightingSettings.Debug, CharacterSpaceSceneData.z ) * GetSunShadow( vpos );
    float3 specular = GetSkinDoubleSpecularLight( surface, PerFramePS.SunDirection.xyz, sunColor );

    // Departure: local lights from the opaque tile list only, with their shadows, in place of the interior's ten lights, their falloff and cone, their four spot shadow maps and noise map.
    ShadowData shadowData = GetShadowData( vpos, PerFramePS );
    for( uint node = GetDynamicLightingListHead( uint2( vpos ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_OPAQUE ); node != 0; node = LightIndexBuffer[node + 1] )
    {
        ComputedDynamicLight light;
        if( GetCharacterDynamicLight( shadowData, LightIndexBuffer[node], worldPosition, PerFramePS, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.LocalLights, PerObjectPS.LightingSettings.Debug, light ) )
        {
            specular += GetSkinDoubleSpecularLight( surface, light.lightDirection, light.lightColor );
        }
    }

    return ApplyAvatarSpaceOcclusion( specular, vpos );
}

AvatarSpaceOutput SkinDoubleMainPS( SkinVSOutput input )
{
    SkinDoubleSurface surface = GetSkinDoubleSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    // Departure: the specular left out, as EVE Frontier's skin leaves it out where its skin scatters; the SSSSS
    // technique writes it for the main view's skin scattering pass, whose recombine adds it back: Tr2SSSSS's, or
    // CjsSkinScatter's, which with the main view's scattering set to none recombines it unblurred. A Tr2SSSSS turned
    // off (its enabled) leaves the skin without highlights.
#ifdef AVATAR_VIEW_MODE_ALTERNATE
    float alpha = CombineCutMaskAlpha( surface.baseAlpha, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r );
    ClipCutMask( alpha, DecalClip > 0.5 );

    return GetAvatarViewModeOutput( surface.albedo, surface.normal, surface.glow, SkinGlowColor.rgb, input.worldPosition, input.eyeOffset.w, input.position.xy, input.lastClipPosition );
#else
    float3 color = GetSkinDoubleSpaceDiffuse( surface, input.worldPosition, input.position.xy );

    float alpha = CombineCutMaskAlpha( surface.baseAlpha, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r );
    ClipCutMask( alpha, DecalClip > 0.5 );

    return GetAvatarSpaceOutput( color, input.eyeOffset.w, input.position.xy, input.lastClipPosition );
#endif
}

// --------------------------------------------------------------------------------------------------
// SSSSS
// --------------------------------------------------------------------------------------------------

// Departure: an SSSSS technique, which marks skin for the scene's screen-space subsurface scattering (Tr2SSSSS),
// as EVE Frontier's skin does: the specular Main leaves out, times the fog's share, in Main's light before its gamma
// brightness and sRGB encode; alpha 2, Frontier's mark for skin that scatters (it has no SSSSSMaskMap to leave skin out).
float4 SkinDoubleSeparableSpecularPS( SkinVSOutput input ) : SV_Target0
{
    SkinDoubleSurface surface = GetSkinDoubleSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    float alpha = CombineCutMaskAlpha( surface.baseAlpha, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r );
    ClipCutMask( alpha, DecalClip > 0.5 );

#ifdef AVATAR_VIEW_MODE_ALTERNATE
    // A view mode's Main output takes no specular, and the scattering pass adds this back over it, so it adds nothing.
    return float4( 0.0, 0.0, 0.0, 2.0 );
#else
    float3 specular = GetSkinDoubleSpaceSpecular( surface, input.worldPosition, input.position.xy );
    return float4( specular * GetFogFactor( input.eyeOffset.w, PerFramePS ), 2.0 );
#endif
}

// --------------------------------------------------------------------------------------------------
// techniques
// --------------------------------------------------------------------------------------------------
technique Main
{
    pass P0
    {
        // Departure: the interior Main pass's blend states (a separate additive alpha blend, ONE/ONE) dropped.
        VertexShader = compile vs_5_0 SkinVS();
        PixelShader = compile ps_5_0 SkinDoubleMainPS();
    }
}

technique Depth
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinDepthVS();
        PixelShader = compile ps_5_0 SkinDepthPS();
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

// Departure: the quad v5 Shadow pass's states, in place of the shipped pass's blend off.
technique Shadow
{
    pass P0
    {
        CullMode = CW;
        ColorWriteEnable = 0;
        DepthBias = 1.0;
        SlopeScaleDepthBias = 1.0;
        VertexShader = compile vs_5_0 SkinShadowVS();
        PixelShader = compile ps_5_0 SkinDoubleShadowPS();
    }
}

// Departure: the SSSSS technique, drawn over the skin Main drew, into Tr2SSSSS's separable specular target.
technique SSSSS
{
    pass P0
    {
        ZEnable = true;
        ZWriteEnable = false;
        ZFunc = EQUAL;
        AlphaBlendEnable = false;
        VertexShader = compile vs_5_0 SkinVS();
        PixelShader = compile ps_5_0 SkinDoubleSeparableSpecularPS();
    }
}

// The local lights' caster pixel stage: Shadow's, for its cut, and the depth of DynamicLightShadowCaster.fxh.
DynamicLightShadowOutput SkinDoubleDynamicLightShadowPS( SkinDynamicLightShadowVSOutput input )
{
    DynamicLightShadowOutput output = GetDynamicLightShadowOutput( input.position.z, input.lightDepth );
    output.color = SkinDoubleShadowPS( GetSkinShadowVSOutput( input ) );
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
        PixelShader = compile ps_5_0 SkinDoubleDynamicLightShadowPS();
    }
}
