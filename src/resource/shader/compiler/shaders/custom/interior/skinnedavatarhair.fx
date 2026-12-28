// Not in Carbon: the V5 space version of the plain avatar hair,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair,
// for a character drawn in a space scene. It
// matches the shipped effect's strand response, its head darkening, its pass and every
// shipped material input (AvatarMaterial.fxh, AvatarHairPlainSurface.fxh,
// AvatarHairResponse.fxh) and changes the light source, the colour space and
// the output: a pixel is lit by the scene's ambient, environment map and SH,
// the sun and the tile's transparent-list local lights, takes the ambient
// occlusion, and writes what an opaque space object writes, fogged sRGB colour
// and the velocity map.
//
// The shipped stage lights gamma-space surface terms with linear light
// colours. This family instead decodes its maps and colour
// constants as sRGB and lights in linear.
// Departure: the shipped gamma-space lighting, under linear light colours, not reproduced.
//
// Techniques: Main, as shipped, with its render states; Depth, the space depth
// pass, which writes the shading normal; Picking, as the shipped space V5 Picking; Shadow, the sun
// cascades' caster; DynamicLightShadow, the local lights' caster.

// Not in the shipped effect: the view modes, thermal and night vision (AvatarViewMode.fxh), at clothing's heat.
#pragma permutation(VIEW_MODE, values=(VIEW_MODE_NORMAL, VIEW_MODE_THERMAL, VIEW_MODE_NIGHT))

#include "../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"
#include "../../carbon/include/Carbon/Math.fxh"
#include "SpaceObjectLighting.fxh"
#include "SpaceObjectOutput.fxh"
#include "SpaceObjectShadow.fxh"
#include "CharacterSpaceObjectData.fxh"
#include "../character/CharacterSpaceSceneData.fxh"
#include "AvatarHairPlainSurface.fxh"

EveSpaceSceneDataVS PerFrameVS;
EveSpaceSceneDataPS PerFramePS;
CharacterSkinnedObjectDataVS PerObjectVS;
CharacterObjectDataPS PerObjectPS;

// The vertex stages (SkinVertex.fxh, AvatarHairVertex.fxh) and AvatarSpaceEntry.fxh read the per-frame and per-object
// data declared above.
#include "SkinVertex.fxh"
#include "DynamicLightShadowCaster.fxh"
#include "SkinPicking.fxh"
#include "AvatarSpaceEntry.fxh"
#include "AvatarViewMode.fxh"

// --------------------------------------------------------------------------------------------------
// vertex stages
// --------------------------------------------------------------------------------------------------
// The shipped Main and Shadow vertex stage is the detailed hair's; its stages
// are in AvatarHairVertex.fxh, which the detailed hair's entries include too.
#include "AvatarHairVertex.fxh"

// --------------------------------------------------------------------------------------------------
// Main
// --------------------------------------------------------------------------------------------------

// The surface's colour before fog and output: the ambient, the sun and the
// tile's transparent-list lights, times the head darkening and the ambient
// occlusion.
float3 GetAvatarHairPlainSpaceColor( AvatarHairSurface surface, float3 worldPosition, float3 objectPosition, float2 vpos )
{
    // The shipped multiplier: HairParameters.x and the albedo.
    // Departure: ambient from V5, in place of the interior scene's ambient colour, which the shipped stage takes as given.
    float3 color = GetAvatarSpaceAmbient( surface.normal ) * HairParameters.x * surface.albedo;

    // The shipped stage's interior sun, one more light through the response,
    // becomes the space scene's sun, scaled by the interior's sun scale.
    // Departure: the space sun, with its shadow and the sun scale, in place of the interior sun.
    // Not taken: the quad v5 stage's horizon factor on its sun; characters keep their BRDF.
    float3 sunColor = GetCharacterSunColor( PerFramePS.SunDiffuseColor.rgb, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.Sun, PerObjectPS.LightingSettings.Debug, CharacterSpaceSceneData.z ) * GetSunShadow( vpos );
    color += GetAvatarHairLight( surface, PerFramePS.SunDirection.xyz, sunColor );

    // The transparent list, as in every hair pass: the effect cannot know
    // which batch it is drawn in, and a pixel of the transparent batch is not
    // in the depth the opaque lists are bounded by. The transparent list chains
    // into the opaque one (ComputeLightLists.fx:324-329), so it holds every
    // light of the tile's opaque list too (DynamicLighting.fxh, LIGHT_LIST_TYPE_TRANSPARENT).
    // Departure: local lights from the transparent tile list, with their shadows, in place of the interior's ten lights, their falloff and cone, and the sm_hi and sm_depth tiers' two cube shadows.
    ShadowData shadowData = GetShadowData( vpos, PerFramePS );
    for( uint node = GetDynamicLightingListHead( uint2( vpos ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_TRANSPARENT ); node != 0; node = LightIndexBuffer[node + 1] )
    {
        ComputedDynamicLight light;
        if( GetCharacterDynamicLight( shadowData, LightIndexBuffer[node], worldPosition, PerFramePS, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.LocalLights, PerObjectPS.LightingSettings.Debug, light ) )
        {
            color += GetAvatarHairLight( surface, light.lightDirection, light.lightColor );
        }
    }

    // The head darkening takes the whole lit colour, after every light, as shipped.
    color *= GetAvatarHairDarkening( objectPosition );

    // The ambient occlusion, as the opaque entries take it: every plain hair
    // area content binds is in an opaque list.
    // Departure: SSAO applied.
    return ApplyAvatarSpaceOcclusion( color, vpos );
}

AvatarSpaceOutput AvatarHairPlainMainPS( AvatarHairVSOutput input )
{
    float2 normalMap = GetAvatarNormalMapXY( NormalMap.Sample( GlowMapSampler, input.texCoord.xy ) );
    float alpha;
    AvatarHairSurface surface = GetAvatarHairPlainSurface( input.texCoord.xy, normalMap, input.normal, input.tangent, input.binormal, input.eyeOffset.xyz, CharacterSpaceSceneData.x, alpha );
#ifdef AVATAR_VIEW_MODE_ALTERNATE
    ClipAvatarHairPlain( alpha );
    // It has no skin glow.
    return GetAvatarViewModeOutput( surface.albedo, surface.normal, 0.0, float3( 0.0, 0.0, 0.0 ), input.worldPosition, input.eyeOffset.w, input.position.xy, input.lastClipPosition );
#else
    float3 color = GetAvatarHairPlainSpaceColor( surface, input.worldPosition, input.objectPosition, input.position.xy );

    ClipAvatarHairPlain( alpha );
    // Departure: no saturate on the lit colour.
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
float4 AvatarHairPlainDepthPS( SkinDepthVSOutput input ) : SV_Target0
{
    float2 normalMap = GetAvatarNormalMapXY( NormalMap.Sample( GlowMapSampler, input.texCoord.xy ) );
    float3 normal = normalize( GetAvatarHairBumpedNormal( normalMap, input.normal, input.tangent, input.binormal, CharacterSpaceSceneData.x ) );

    ClipAvatarHairPlain( DiffuseMap.Sample( DiffuseMapSampler, input.texCoord.xy ).a );
    return float4( normal * 0.5 + 0.5, 1.0 );
}

// --------------------------------------------------------------------------------------------------
// Shadow
// --------------------------------------------------------------------------------------------------

// The sun cascades' caster: depth only. It cuts as the shipped Shadow stage
// does: an alpha of 1 combined with the cut mask by CutMaskInfluence (a blend
// below 1, the cut mask alone at 1 and above), every pixel under 0.5
// discarded; it writes 0 as the quad v5 caster does.
// Departure: no caster distance and slope in the colour, which the shipped stage wrote for interior shadow maps.
float4 AvatarHairPlainShadowPS( SkinShadowVSOutput input ) : SV_Target0
{
    // As shipped (res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair):
    // the vertex stage writes 0 in TEXCOORD0.zw, so the cut-mask read samples a
    // corner of the map; no content sets the influence.
    float cutMask = CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r;
    float alpha = CutMaskInfluence < 1.0 ? lerp( 1.0, cutMask, CutMaskInfluence ) : saturate( cutMask );
    if( alpha < 0.5 )
    {
        discard;
    }
    return float4( 0.0, 0.0, 0.0, 0.0 );
}

// --------------------------------------------------------------------------------------------------
// techniques
// --------------------------------------------------------------------------------------------------
technique Main
{
    // The shipped states: opaque in every mode; the separate alpha blend does
    // nothing without blending.
    pass P0
    {
        AlphaBlendEnable = false;
        SeparateAlphaBlendEnable = true;
        SrcBlendAlpha = ONE;
        DestBlendAlpha = ONE;
        VertexShader = compile vs_5_0 AvatarHairVS();
        PixelShader = compile ps_5_0 AvatarHairPlainMainPS();
    }
}

technique Depth
{
    pass P0
    {
        VertexShader = compile vs_5_0 AvatarHairDepthVS();
        PixelShader = compile ps_5_0 AvatarHairPlainDepthPS();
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

// Departure: the quad v5 Shadow pass's states, in place of the shipped pass's AlphaBlendEnable false.
technique Shadow
{
    pass P0
    {
        CullMode = CW;
        ColorWriteEnable = 0;
        DepthBias = 1.0;
        SlopeScaleDepthBias = 1.0;
        VertexShader = compile vs_5_0 AvatarHairShadowVS();
        PixelShader = compile ps_5_0 AvatarHairPlainShadowPS();
    }
}

// The local lights' caster pixel stage: Shadow's, for its cut, and the depth of DynamicLightShadowCaster.fxh.
DynamicLightShadowOutput AvatarHairPlainDynamicLightShadowPS( SkinDynamicLightShadowVSOutput input )
{
    DynamicLightShadowOutput output = GetDynamicLightShadowOutput( input.position.z, input.lightDepth );
    output.color = AvatarHairPlainShadowPS( GetSkinShadowVSOutput( input ) );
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
        VertexShader = compile vs_5_0 AvatarHairDynamicLightShadowVS();
        PixelShader = compile ps_5_0 AvatarHairPlainDynamicLightShadowPS();
    }
}
