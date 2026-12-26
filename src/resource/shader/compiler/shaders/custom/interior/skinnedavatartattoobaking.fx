// Not in Carbon: the V5 space version of the avatar tattoo baking pass,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatartattoobaking,
// which draws a tattoo into the skin's texture. The shipped stage reads no light,
// so only its declarations change here: the space scene's per-frame and
// per-object data and the skins' vertex stages. Its vertex stage places the skin
// at its texture coordinate (AvatarTattooBaking.fxh); its pixel stage writes the
// tattoo (AvatarTattoo.fxh) as stored, its alpha with the cut mask's share taken
// in by CutMaskInfluence, as the shipped stage writes it.
//
// Techniques: Main, with the shipped pass's state (no culling); Picking, as the
// shipped space V5 Picking. As in the shipped Main vertex stage there is no second
// texture-coordinate set, so the cut mask is read at ( 0, 0 ).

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
#include "AvatarTattooBaking.fxh"

float CutMaskInfluence < string Group = "Cutmask"; string SasUiDescription = ""; bool SasUiVisible = true; > = 0.0;
Texture2D CutMaskMap < bool SasUiVisible = true; >;

float4 AvatarTattooBakingPS( SkinVSOutput input ) : SV_Target0
{
    float4 color = float4( 0.0, 0.0, 0.0, 0.0 );
    if( TattooYawPitchRoll.w >= 0.0 )
    {
        color = ProjectTattoo( input.worldPosition, input.normal, input.texCoord.xy ).color;
    }
    color.a = lerp( color.a, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r, CutMaskInfluence );
    return color;
}

technique Main
{
    pass P0
    {
        CullMode = NONE;
        VertexShader = compile vs_5_0 AvatarTattooBakingVS();
        PixelShader = compile ps_5_0 AvatarTattooBakingPS();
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
