// Matches the behaviour of EVE Frontier's
// res:/graphics/effect.dx11/managed/space/spaceobject/v5/pbr/global/sssssblur.sm_depth (build 3585403). This is the
// blur Tr2SSSSS loads as
// res:/Graphics/Effect/Managed/Space/SpaceObject/V5/PBR/Global/SSSSSBlur.fx (Tr2SSSSS.cpp:122) and draws twice, along
// x and then y (Tr2SSSSS.cpp:131-139, 142-164). Carbon's tree has no source for it and no EVE build ships it.
//
// SeprableSpecularMap's alpha marks the pixels: 2 for skin that scatters, 1 for skin its mask leaves out, 0 (the
// cleared target) for anything else. A pixel under 1.5 is passed through. Otherwise the colour is blurred along
// SSSDirection by the uploaded kernel, its step scaled by SSSWidth, the projection and the view depth, and by the
// colour's alpha; a sample takes the centre's colour by its own mask (2 minus its alpha), so nothing outside
// scattering skin bleeds in. The specular is not part of the colour: the skin's Main leaves it out, its SSSSS pass
// writes it to SeprableSpecularMap, and sssssrecombine.fx adds it back.
//
// Departures from Frontier's stage:
// - SCENE_COLOR_SPACE (SSSSSSceneColor.fxh): with SCENE_COLOR_SPACE_SRGB, the default, the colour is decoded where it
//   is read and encoded where it is written; SCENE_COLOR_SPACE_LINEAR is Frontier's.
// - Frontier's follow-surface term is left out with its depth samples: its factor is negative for a positive SSSWidth,
//   so it always saturates to 0 and the output is the same without it.
// - The kernel buffer is read as float4 elements; see SubSurfaceFrontScatterColorBuffer.

#pragma permutation(SCENE_COLOR_SPACE, values=(SCENE_COLOR_SPACE_SRGB, SCENE_COLOR_SPACE_LINEAR))

#include "../../../../../../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"

EveSpaceSceneDataPS PerFramePS : register( PERFRAME_PS_STARTREGISTER );

#include "SSSSSSceneColor.fxh"

float2 SSSDirection
<
    string Group = "SSS";
    bool SasUiVisible = true;
> = float2( 1.0, 0.0 );

float SSSWidth
<
    string Group = "SSS";
    bool SasUiVisible = true;
> = 0.1277;

Texture2D BlitCurrent;
Texture2D SeprableSpecularMap;
Texture2D DepthMap;

// Tr2SSSSS::PerSubSurfaceFrontScatterData (Tr2SSSSS.h:23-26): the shipped stage reads element 0's float4
// kernalInfo[MAX_BLUR_KERNALS], per entry the weight per channel in xyz and the offset in w, the offset 0 first.
// Workaround: float4 elements, not the struct, because the WebGL2 printer does not take an array member in a structured element yet.
StructuredBuffer<float4> SubSurfaceFrontScatterColorBuffer
<
    bool AutoRegister = true;
>;

SamplerState BlitCurrentSampler
{
    MinFilter = Point;
    MagFilter = Point;
    MipFilter = Point;
    AddressU = Clamp;
    AddressV = Clamp;
    AddressW = Clamp;
};

SamplerState DepthMapSampler
{
    MinFilter = Point;
    MagFilter = Linear;
    MipFilter = Linear;
    AddressU = Clamp;
    AddressV = Clamp;
    AddressW = Clamp;
};

// The kernel entries Tr2SSSSS::UpdateSubSurfaceFrontScatterData fills (Tr2SSSSS.cpp:191).
#define SSSSS_SAMPLES 17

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

// The view depth at a texture coordinate: the depth mapped from 0..1 to -1..1, and the near and far planes taken from
// the projection (ProjectionData.x / ProjectionData.y and ProjectionData.x / ( ProjectionData.y + 1 )).
float GetSSSSSLinearDepth( float2 texCoord )
{
    float depth = DepthMap.Sample( DepthMapSampler, texCoord ).r * 2.0 - 1.0;
    float zNear = PerFramePS.ProjectionData.x / PerFramePS.ProjectionData.y;
    float zFar = PerFramePS.ProjectionData.x / ( PerFramePS.ProjectionData.y + 1.0 );
    return 2.0 * zFar * zNear / ( ( zNear + zFar ) - depth * ( zFar - zNear ) );
}

float4 SSSSSBlurPS( SSSSSVertexOutput input ) : SV_Target
{
    float4 colorM = BlitCurrent.Sample( BlitCurrentSampler, input.texCoord );
    if( SeprableSpecularMap.Sample( BlitCurrentSampler, input.texCoord ).a < 1.5 )
    {
        return colorM;
    }
    float3 lightM = DecodeSSSSSSceneColor( colorM.rgb );

    float depthM = GetSSSSSLinearDepth( input.texCoord );
    float distanceToProjectionWindow = 1.0 / tan( 0.5 * PerFramePS.ProjectionData.w );
    float2 finalStep = distanceToProjectionWindow / depthM * SSSWidth * SSSDirection;
    finalStep *= colorM.a;
    finalStep *= 1.0 / 3.0;

    float3 blurred = lightM * SubSurfaceFrontScatterColorBuffer[0].rgb;
    [unroll]
    for( int i = 1; i < SSSSS_SAMPLES; i++ )
    {
        float4 kernel = SubSurfaceFrontScatterColorBuffer[i];
        float2 offset = input.texCoord + kernel.a * finalStep;
        float mask = 1.0 - ( SeprableSpecularMap.Sample( BlitCurrentSampler, offset ).a - 1.0 );
        float3 light = DecodeSSSSSSceneColor( BlitCurrent.Sample( BlitCurrentSampler, offset ).rgb );
        blurred += kernel.rgb * lerp( light, lightM, saturate( mask ) );
    }

    return float4( EncodeSSSSSSceneColor( blurred ), 1.0 );
}

technique Main
{
    pass P0
    {
        VertexShader = compile vs_5_0 SSSSSVS();
        PixelShader = compile ps_5_0 SSSSSBlurPS();
    }
}
