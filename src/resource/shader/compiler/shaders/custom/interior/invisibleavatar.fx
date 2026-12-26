// Not in Carbon: the V5 space version of the invisible avatar,
// res:/graphics/effect.dx11/managed/interior/avatar/invisibleavatar, for a character
// drawn in a space scene. The shipped pass writes nothing: no colour (ColorWriteEnable
// 0) and no depth (ZEnable false). Its vertex stage places an unskinned mesh by
// WorldMat and works out a sun diffuse, highlight and reflection that its pixel stage
// never reads; only the placement is kept here, read from the space scene's
// per-object data as the skins read it (SkinVertex.fxh). Its pixel stage writes red,
// which the pass discards. Technique: Main, as shipped.

#include "../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"
#include "../../carbon/include/Carbon/Math.fxh"
#include "SpaceObjectLighting.fxh"
#include "CharacterSpaceObjectData.fxh"

EveSpaceSceneDataVS PerFrameVS;
CharacterSkinnedObjectDataVS PerObjectVS;

struct InvisibleAvatarVSInput
{
    float3 position : POSITION;
};

float4 InvisibleAvatarVS( InvisibleAvatarVSInput input ) : SV_Position
{
    float3 worldPosition = mul( PerObjectVS.WorldMat, float4( input.position, 1.0 ) ).xyz;
    return mul( float4( worldPosition, 1.0 ), PerFrameVS.ViewProjectionMat );
}

float4 InvisibleAvatarPS() : SV_Target0
{
    return float4( 1.0, 0.0, 0.0, 1.0 );
}

technique Main
{
    pass P0
    {
        ZEnable = false;
        ZWriteEnable = false;
        CullMode = CW;
        ColorWriteEnable = 0;
        VertexShader = compile vs_5_0 InvisibleAvatarVS();
        PixelShader = compile ps_5_0 InvisibleAvatarPS();
    }
}
