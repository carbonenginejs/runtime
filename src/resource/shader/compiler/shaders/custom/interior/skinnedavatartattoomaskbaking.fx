// Not in Carbon: the V5 space version of the avatar tattoo mask baking pass,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatartattoomaskbaking,
// which marks the skin's texture where the skin is drawn. Only its declarations
// change here: the space scene's per-frame and per-object data and the skins'
// vertex stages. Its vertex stage places the skin at its texture coordinate
// (AvatarTattooBaking.fxh); its pixel stage writes white, as the shipped stage
// writes it.
//
// Techniques: Main, with the shipped pass's state (no culling); Picking, as the
// shipped space V5 Picking.

#include "../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"
#include "../../carbon/include/Carbon/Math.fxh"
#include "SpaceObjectLighting.fxh"
#include "CharacterSpaceObjectData.fxh"
#include "AvatarMaterial.fxh"

EveSpaceSceneDataVS PerFrameVS;
CharacterSkinnedObjectDataVS PerObjectVS;

// The vertex stages (SkinVertex.fxh) read the per-frame and per-object data declared above.
#include "SkinVertex.fxh"
#include "SkinPicking.fxh"
#include "AvatarTattooBaking.fxh"

float4 AvatarTattooMaskBakingPS( SkinVSOutput input ) : SV_Target0
{
    return float4( 1.0, 1.0, 1.0, 1.0 );
}

technique Main
{
    pass P0
    {
        CullMode = NONE;
        VertexShader = compile vs_5_0 AvatarTattooBakingVS();
        PixelShader = compile ps_5_0 AvatarTattooMaskBakingPS();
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
