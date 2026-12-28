// Not in Carbon: the V5 space version of the detailed avatar hair,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair_detailed,
// for a character drawn in a space scene. It
// matches the shipped effect's strand response, its tangent map and head darkening, its
// two passes and every shipped material input (AvatarMaterial.fxh,
// AvatarHairDetailedSurface.fxh, AvatarHairResponse.fxh) and changes only the
// light source and the output: both passes are lit by the scene's ambient,
// environment map and SH, the sun and the tile's transparent-list local
// lights; pass 0 writes what an opaque space object writes, fogged sRGB colour
// and the velocity map, and pass 1 fogged sRGB colour only, as the shipped
// blended space objects do.
//
// Techniques: Main, two passes as shipped, the opaque pixels and then the
// blended fringe, with the shipped render states; Depth, the space depth pass,
// which writes the shading normal; Picking, as the shipped space V5 Picking; Shadow, the sun
// cascades' caster; DynamicLightShadow, the local lights' caster. skinnedavatarhair_detailed_dxt5n.fx is the same effect
// over the same headers but for the normal map's channels.

// Not in the shipped effect: the view modes, thermal and night vision (AvatarViewMode.fxh), at clothing's heat.
#pragma permutation(VIEW_MODE, values=(VIEW_MODE_NORMAL, VIEW_MODE_THERMAL, VIEW_MODE_NIGHT))

#include "../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"
#include "../../carbon/include/Carbon/Math.fxh"
#include "SpaceObjectLighting.fxh"
#include "SpaceObjectOutput.fxh"
#include "SpaceObjectShadow.fxh"
#include "CharacterSpaceObjectData.fxh"
#include "../character/CharacterSpaceSceneData.fxh"
#include "AvatarHairDetailedSurface.fxh"

EveSpaceSceneDataVS PerFrameVS;
EveSpaceSceneDataPS PerFramePS;
CharacterSkinnedObjectDataVS PerObjectVS;
CharacterObjectDataPS PerObjectPS;

// The vertex stages (SkinVertex.fxh, AvatarHairDetailedSpace.fxh), AvatarSpaceEntry.fxh and
// AvatarHairDetailedSpace.fxh read the per-frame and per-object data declared above.
#include "SkinVertex.fxh"
#include "DynamicLightShadowCaster.fxh"
#include "SkinPicking.fxh"
#include "AvatarSpaceEntry.fxh"
#include "AvatarViewMode.fxh"
#include "AvatarHairDetailedSpace.fxh"

// --------------------------------------------------------------------------------------------------
// Main
// --------------------------------------------------------------------------------------------------

// Main pass 0: the opaque pixels.
AvatarSpaceOutput AvatarHairDetailedOpaquePS( AvatarHairVSOutput input )
{
    float2 normalMap = NormalMap.Sample( GlowMapSampler, input.texCoord.xy ).xy;
    float alpha;
    AvatarHairSurface surface = GetAvatarHairDetailedSurface( input.texCoord.xy, normalMap, input.normal, input.tangent, input.binormal, input.eyeOffset.xyz, CharacterSpaceSceneData.x, alpha );
#ifdef AVATAR_VIEW_MODE_ALTERNATE
    ClipAvatarHairOpaque( alpha );
    // Lit as both passes are: the transparent list, no ambient occlusion; no skin glow.
    float value = GetAvatarViewModeValue( surface.albedo, GetAvatarSpaceListReceivedLight( surface.normal, input.worldPosition, input.position.xy, LIGHT_LIST_TYPE_TRANSPARENT ), 0.0, float3( 0.0, 0.0, 0.0 ) );
    return GetAvatarViewModeValueOutput( value, input.eyeOffset.w, input.position.xy, input.lastClipPosition );
#else
    float3 color = GetAvatarHairDetailedSpaceColor( surface, input.worldPosition, input.objectPosition, input.position.xy );

    ClipAvatarHairOpaque( alpha );
    // Departure: no filmic curve, saturate and power of 1 / 2.2 on the lit colour.
    return GetAvatarSpaceOutput( color, input.eyeOffset.w, input.position.xy, input.lastClipPosition );
#endif
}

// Main pass 1: the blended fringe.
float4 AvatarHairDetailedBlendedPS( AvatarHairVSOutput input ) : SV_Target0
{
    float2 normalMap = NormalMap.Sample( GlowMapSampler, input.texCoord.xy ).xy;
    float alpha;
    AvatarHairSurface surface = GetAvatarHairDetailedSurface( input.texCoord.xy, normalMap, input.normal, input.tangent, input.binormal, input.eyeOffset.xyz, CharacterSpaceSceneData.x, alpha );
#ifdef AVATAR_VIEW_MODE_ALTERNATE
    return GetAvatarViewModeTransparentOutput( surface.albedo, surface.normal, 0.0, float3( 0.0, 0.0, 0.0 ), input.worldPosition, input.eyeOffset.w, input.position.xy, ClipAvatarHairBlended( alpha ) );
#else
    float3 color = GetAvatarHairDetailedSpaceColor( surface, input.worldPosition, input.objectPosition, input.position.xy );

    return GetAvatarHairDetailedBlendedOutput( color, ClipAvatarHairBlended( alpha ), input.eyeOffset.w );
#endif
}

// --------------------------------------------------------------------------------------------------
// Depth
// --------------------------------------------------------------------------------------------------

// The space depth pass draws Depth (EveSpaceScene.cpp:2189-2190) into a normal
// map read as SpaceSceneNormalMap when SSAO needs one
// (EveSpaceSceneRenderDriver.cpp:973-987), so it clips where Main pass 0
// clips and writes Main's shading normal as the quad v5 Depth stage writes its
// normal-mapped one: n * 0.5 + 0.5, alpha 1. Carbon's depth pass draws only
// the opaque, decal and depth lists (EveSpaceScene.cpp:2196-2201), so pass 1's
// pixels have no part in it.
// Departure: a Depth technique, which the shipped effect does not have.
float4 AvatarHairDetailedDepthPS( SkinDepthVSOutput input ) : SV_Target0
{
    float2 normalMap = NormalMap.Sample( GlowMapSampler, input.texCoord.xy ).xy;
    float3 normal = normalize( GetAvatarHairBumpedNormal( normalMap, input.normal, input.tangent, input.binormal, CharacterSpaceSceneData.x ) );

    ClipAvatarHairOpaque( DiffuseMap.Sample( DiffuseMapSampler, input.texCoord.xy ).a );
    return float4( normal * 0.5 + 0.5, 1.0 );
}

// --------------------------------------------------------------------------------------------------
// techniques
// --------------------------------------------------------------------------------------------------
technique Main
{
    // The shipped states: opaque, depth tested and written in every mode.
    pass P0
    {
        ZEnable = true;
        ZWriteEnable = true;
        SrcBlend = SRCALPHA;
        DestBlend = INVSRCALPHA;
        ZFunc = LESSEQUAL;
        AlphaBlendEnable = false;
        BlendOp = ADD;
        VertexShader = compile vs_5_0 AvatarHairVS();
        PixelShader = compile ps_5_0 AvatarHairDetailedOpaquePS();
    }

    // The shipped states: blended, no depth write, the alpha added. The pass
    // sets no colour blend factors, as shipped: in Carbon they come from the
    // rendering mode of the batch the area is drawn in (Tr2EffectStateManager.cpp:703-720),
    // which the character's placement in the space scene resolves.
    pass P1
    {
        ZWriteEnable = false;
        AlphaBlendEnable = true;
        SeparateAlphaBlendEnable = true;
        SrcBlendAlpha = ONE;
        DestBlendAlpha = ONE;
        VertexShader = compile vs_5_0 AvatarHairVS();
        PixelShader = compile ps_5_0 AvatarHairDetailedBlendedPS();
    }
}

technique Depth
{
    pass P0
    {
        VertexShader = compile vs_5_0 AvatarHairDepthVS();
        PixelShader = compile ps_5_0 AvatarHairDetailedDepthPS();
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
        VertexShader = compile vs_5_0 AvatarHairShadowVS();
        PixelShader = compile ps_5_0 AvatarHairDetailedShadowPS();
    }
}

// The local lights' caster pixel stage: Shadow's, for its cut, and the depth of DynamicLightShadowCaster.fxh.
DynamicLightShadowOutput AvatarHairDetailedDynamicLightShadowPS( SkinDynamicLightShadowVSOutput input )
{
    DynamicLightShadowOutput output = GetDynamicLightShadowOutput( input.position.z, input.lightDepth );
    output.color = AvatarHairDetailedShadowPS( GetSkinShadowVSOutput( input ) );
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
        PixelShader = compile ps_5_0 AvatarHairDetailedDynamicLightShadowPS();
    }
}
