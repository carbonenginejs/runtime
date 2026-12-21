// Matches the behaviour of EVE Frontier's
// res:/graphics/effect.dx11/managed/space/spaceobject/v5/pbr/global/sssssrecombine.sm_depth (build 3585403). This is
// the last step Tr2SSSSS loads as
// res:/Graphics/Effect/Managed/Space/SpaceObject/V5/PBR/Global/SSSSSRecombine.fx (Tr2SSSSS.cpp:167) and draws into
// the scene colour with the blurred opaque copy as BlitCurrent (Tr2SSSSS.cpp:170-173). Carbon's tree has no source for
// it and no EVE build ships it.
//
// It adds the specular the skin wrote to SeprableSpecularMap back onto the blurred colour, keeping the colour's alpha.
//
// Departure from Frontier's stage: SCENE_COLOR_SPACE (SSSSSSceneColor.fxh). With SCENE_COLOR_SPACE_SRGB, the default,
// the colour is decoded before the specular is added and encoded after; SCENE_COLOR_SPACE_LINEAR is Frontier's.

#pragma permutation(SCENE_COLOR_SPACE, values=(SCENE_COLOR_SPACE_SRGB, SCENE_COLOR_SPACE_LINEAR))

#include "../../../../../../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"

EveSpaceSceneDataPS PerFramePS : register( PERFRAME_PS_STARTREGISTER );

#include "SSSSSSceneColor.fxh"

Texture2D BlitCurrent;
Texture2D SeprableSpecularMap;

SamplerState BlitCurrentSampler
{
    MinFilter = Point;
    MagFilter = Point;
    MipFilter = Point;
    AddressU = Clamp;
    AddressV = Clamp;
    AddressW = Clamp;
};

struct SSSSSVertex
{
    float4 position : POSITION;
    float2 texCoord : TEXCOORD0;
};

struct SSSSSVertexOutput
{
    float4 position : SV_Position;
    float2 texCoord : TEXCOORD0;
};

SSSSSVertexOutput SSSSSVS( SSSSSVertex input )
{
    SSSSSVertexOutput output;
    output.position = input.position;
    output.texCoord = input.texCoord;
    return output;
}

float4 SSSSSRecombinePS( SSSSSVertexOutput input ) : SV_Target
{
    float3 specular = SeprableSpecularMap.Sample( BlitCurrentSampler, input.texCoord ).rgb;
    float4 color = BlitCurrent.Sample( BlitCurrentSampler, input.texCoord );
    return float4( EncodeSSSSSSceneColor( specular + DecodeSSSSSSceneColor( color.rgb ) ), color.a );
}

technique Main
{
    pass P0
    {
        VertexShader = compile vs_5_0 SSSSSVS();
        PixelShader = compile ps_5_0 SSSSSRecombinePS();
    }
}
