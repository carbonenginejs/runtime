// Not in Carbon: the V5 space version of the fast detailed avatar hair,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair_detailed_fast,
// for a character drawn in a space scene, over the detailed hair's headers with
// AVATAR_HAIR_FAST (AvatarHairResponse.fxh, AvatarHairDetailedSurface.fxh,
// AvatarHairDetailedSpace.fxh): no normal or tangent map, the wrapped diffuse alone,
// unfaded lobes and no head darkening, as the shipped fast stage computes them. It
// draws one pass, blended and depth-written, keeping DiffuseMap.a 0.08 and above, and
// changes only the light source and the output, as skinnedavatarhair_detailed.fx does:
// it is lit by the scene's ambient, environment map and SH, the sun and the tile's
// transparent-list local lights, and writes fogged sRGB colour with the shipped alpha.
// skinnedavatarhair_detailed_fast_dxt5n reads no normal map either, so its shipped
// stages are this effect's and it takes this entry.
//
// Techniques: Main, one pass as shipped; Depth, the space depth pass, which writes the
// shading normal where Main writes depth; Picking, as the shipped space V5 Picking;
// Shadow, the sun cascades' caster; DynamicLightShadow, the local lights' caster. The
// Shadow stage is the detailed hair's, as the shipped fast Shadow stage is.

#define AVATAR_HAIR_FAST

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

// The one pass: blended, its pixels below 0.08 alpha discarded.
// Departure: fog, gamma brightness and the sRGB encode, in place of the shipped filmic curve, saturate and square root.
float4 AvatarHairDetailedFastPS( AvatarHairVSOutput input ) : SV_Target0
{
    float alpha;
    AvatarHairSurface surface = GetAvatarHairDetailedSurface( input.texCoord.xy, float2( 0.0, 0.0 ), input.normal, input.tangent, input.binormal, input.eyeOffset.xyz, CharacterSpaceSceneData.x, alpha );
#ifdef AVATAR_VIEW_MODE_ALTERNATE
    ClipAvatarHairFast( alpha );
    return GetAvatarViewModeTransparentOutput( surface.albedo, surface.normal, 0.0, float3( 0.0, 0.0, 0.0 ), input.worldPosition, input.eyeOffset.w, input.position.xy, alpha );
#else
    float3 color = GetAvatarHairDetailedSpaceColor( surface, input.worldPosition, input.objectPosition, input.position.xy );

    ClipAvatarHairFast( alpha );
    return GetAvatarHairDetailedBlendedOutput( color, alpha, input.eyeOffset.w );
#endif
}

// --------------------------------------------------------------------------------------------------
// Depth
// --------------------------------------------------------------------------------------------------

// The space depth pass draws Depth (EveSpaceScene.cpp:2189-2190) into a normal map read as
// SpaceSceneNormalMap when SSAO needs one (EveSpaceSceneRenderDriver.cpp:973-987), so it clips
// where Main clips and writes Main's normal, the interpolated one: n * 0.5 + 0.5, alpha 1.
// Departure: a Depth technique, which the shipped effect does not have.
float4 AvatarHairDetailedFastDepthPS( SkinDepthVSOutput input ) : SV_Target0
{
    ClipAvatarHairFast( DiffuseMap.Sample( DiffuseMapSampler, input.texCoord.xy ).a );
    return float4( normalize( input.normal ) * 0.5 + 0.5, 1.0 );
}

// --------------------------------------------------------------------------------------------------
// techniques
// --------------------------------------------------------------------------------------------------
technique Main
{
    // The shipped states: blended, depth tested and written, the alpha added.
    pass P0
    {
        ZEnable = true;
        ZWriteEnable = true;
        SrcBlend = SRCALPHA;
        DestBlend = INVSRCALPHA;
        ZFunc = LESSEQUAL;
        AlphaBlendEnable = true;
        BlendOp = ADD;
        SeparateAlphaBlendEnable = true;
        SrcBlendAlpha = ONE;
        DestBlendAlpha = ONE;
        VertexShader = compile vs_5_0 AvatarHairVS();
        PixelShader = compile ps_5_0 AvatarHairDetailedFastPS();
    }
}

technique Depth
{
    pass P0
    {
        VertexShader = compile vs_5_0 AvatarHairDepthVS();
        PixelShader = compile ps_5_0 AvatarHairDetailedFastDepthPS();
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
DynamicLightShadowOutput AvatarHairDetailedFastDynamicLightShadowPS( SkinDynamicLightShadowVSOutput input )
{
    DynamicLightShadowOutput output = GetDynamicLightShadowOutput( input.position.z, input.lightDepth );
    output.color = AvatarHairDetailedShadowPS( GetSkinShadowVSOutput( input ) );
    return output;
}

// The local lights' caster, as the detailed hair's (skinnedavatarhair_detailed.fx).
// Departure: a DynamicLightShadow technique, which the shipped effect does not have.
technique DynamicLightShadow
{
    pass P0
    {
        ColorWriteEnable = 0;
        VertexShader = compile vs_5_0 AvatarHairDynamicLightShadowVS();
        PixelShader = compile ps_5_0 AvatarHairDetailedFastDynamicLightShadowPS();
    }
}
