// Not in Carbon: the V5 space version of the avatar tattoo picking pass,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatartattoopickingddu,
// and, with AVATAR_TATTOO_DDV defined, of skinnedavatartattoopickingddv. The
// shipped stage reads no light, so only its declarations change here: the space
// scene's per-frame and per-object data and the skins' vertex stages.
//
// It writes what the shipped stage writes: in xy, the screen-space change of the
// tattoo's image coordinate (u, or v with AVATAR_TATTOO_DDV) times 100, across and
// down, each clamped to 0 to 1; in z, TattooPickingLayer / 32, or 1 where the layer
// is infinite or the tattoo's alpha is below 0.01; in w, 1 where the tattoo's
// alpha is above 0, with the cut mask's share taken in by CutMaskInfluence,
// discarding where w is below 0.251. Where TattooYawPitchRoll.w is below 0 it
// writes ( 0, 0, 1, 0 ) before the cut mask. The shipped stage clamps the
// tattoo's alpha to 0 to 1 before the texture mask; that changes neither test made
// on it here, so it is left out.
//
// Techniques: Main, with the shipped pass's states (back faces culled, no
// blending); Picking, as the shipped space V5 Picking. As in the shipped Main
// vertex stage there is no second texture-coordinate set, so the cut mask is read
// at ( 0, 0 ).

#include "../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"
#include "../../carbon/include/Carbon/Math.fxh"
#include "SpaceObjectLighting.fxh"
#include "CharacterSpaceObjectData.fxh"
#include "AvatarMaterial.fxh"

EveSpaceSceneDataVS PerFrameVS;
EveSpaceSceneDataPS PerFramePS;
CharacterSkinnedObjectDataVS PerObjectVS;
CharacterObjectDataPS PerObjectPS;

// The vertex stages (SkinVertex.fxh) read the per-frame and per-object data declared above.
#include "SkinVertex.fxh"
#include "SkinPicking.fxh"
#include "AvatarTattoo.fxh"

float TattooPickingLayer < string Group = "Tattoo driven"; bool SasUiVisible = true; > = 0.5;
float CutMaskInfluence < string Group = "Cutmask"; string SasUiDescription = ""; bool SasUiVisible = true; > = 0.0;
Texture2D CutMaskMap < bool SasUiVisible = true; >;

float4 AvatarTattooPickingPS( SkinVSOutput input ) : SV_Target0
{
    float4 result = float4( 0.0, 0.0, 1.0, 1.0 );
    if( TattooYawPitchRoll.w >= 0.0 )
    {
        AvatarTattooProjection projection = ProjectTattoo( input.worldPosition, input.normal, input.texCoord.xy );
#ifdef AVATAR_TATTOO_DDV
        float coordinate = projection.coordinate.y * 100.0;
#else
        float coordinate = projection.coordinate.x * 100.0;
#endif
        result.xy = saturate( float2( ddx_coarse( coordinate ), ddy_coarse( coordinate ) ) );
        bool infiniteLayer = ( asuint( TattooPickingLayer ) & 0x7fffffff ) == 0x7f800000;
        result.z = infiniteLayer || projection.color.a < 0.009999999776482582 ? 1.0 : TattooPickingLayer * 0.03125;
        result.w = projection.color.a > 0.0 ? 1.0 : 0.0;
    }
    result.w = lerp( result.w, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r, CutMaskInfluence );
    if( result.w < 0.25099998712539673 )
    {
        discard;
    }
    return result;
}

technique Main
{
    pass P0
    {
        CullMode = CCW;
        AlphaBlendEnable = false;
        VertexShader = compile vs_5_0 SkinUV0VS();
        PixelShader = compile ps_5_0 AvatarTattooPickingPS();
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
