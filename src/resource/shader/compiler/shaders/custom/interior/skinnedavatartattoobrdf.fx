// Not in Carbon: the V5 space version of the avatar tattoo overlay,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatartattoobrdf,
// for a character drawn in a space scene. The shipped stage reads no light: it
// projects a tattoo onto the skin (AvatarTattoo.fxh) and blends it over what is
// drawn, so only its declarations change here: the space scene's per-frame and
// per-object data and the skins' vertex stages. It writes what the shipped stage
// writes, the tattoo's colour as stored, raised by 1 / 0.65, and its alpha, the cut
// mask's share taken in by CutMaskInfluence, times 0.65, discarding where that alpha
// is 0 or less; no light, fog or sRGB encode, as the shipped stage has none.
//
// Techniques: Main, with the shipped pass's states (alpha blended over everything,
// no depth write, a small depth bias); Picking, as the shipped space V5 Picking.
// The shipped Main vertex stage takes no second texture-coordinate set, so Main
// takes SkinVertex.fxh's SkinUV0VS, and the cut mask is read at ( 0, 0 ), as the
// shipped stage reads it.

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

float CutMaskInfluence < string Group = "Cutmask"; string SasUiDescription = ""; bool SasUiVisible = true; > = 0.0;
Texture2D CutMaskMap < bool SasUiVisible = true; >;

float4 AvatarTattooMainPS( SkinVSOutput input ) : SV_Target0
{
    float4 color = float4( 0.0, 0.0, 0.0, 0.0 );
    if( TattooYawPitchRoll.w >= 0.0 )
    {
        color = ProjectTattoo( input.worldPosition, input.normal, input.texCoord.xy ).color;
    }
    color.a = lerp( color.a, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r, CutMaskInfluence );
    if( !( color.a > 0.0 ) )
    {
        discard;
    }
    return color * float4( 1.5384615659713745, 1.5384615659713745, 1.5384615659713745, 0.6499999761581421 );
}

technique Main
{
    pass P0
    {
        ZWriteEnable = false;
        SrcBlend = SRCALPHA;
        DestBlend = INVSRCALPHA;
        CullMode = CCW;
        ZFunc = ALWAYS;
        AlphaBlendEnable = true;
        BlendOp = ADD;
        DepthBias = -0.00015;
        VertexShader = compile vs_5_0 SkinUV0VS();
        PixelShader = compile ps_5_0 AvatarTattooMainPS();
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
