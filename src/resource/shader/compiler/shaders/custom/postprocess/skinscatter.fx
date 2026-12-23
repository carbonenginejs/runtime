// Not in Carbon or Frontier: the filter of the main view's second skin scattering option. CjsSkinScatter
// (trinity/core/CjsSkinScatter.js) draws it twice, along x and then y, where Tr2SSSSS draws its blur
// (../managed/space/spaceobject/v5/pbr/global/sssssblur.fx; Tr2SSSSS.cpp:131-164), and gives it the same inputs:
// the colour, the skin's SSSSS pass output in SeprableSpecularMap, whose alpha 2 marks scattering skin, and the depth.
//
// A pixel under 1.5 is passed through. Otherwise the colour is decoded and blurred along ScatterDirection by the
// Separable SSS profile Tr2SSSSS builds (Tr2SSSSS.cpp:190-259; SampleWeight below is its centre tap and positive side
// at full strength), its taps at the kernel's quadratic offsets, the widest ScatterWidth metres from the centre at the
// pixel's view depth and at most 64 pixels. A tap counts only on scattering skin, and less as its view depth leaves
// the centre's, not at all beyond 15 mm; the weights are renormalized over the taps that count. ScatterStrength scales
// the profile per channel, the centre towards one, as Tr2SSSSS's front scatter colour scales its kernel
// (Tr2SSSSS.cpp:246-259). The specular is not in the colour: the skin's Main leaves it out, and SSSSSRecombine.fx
// adds it back.

#pragma permutation(SCENE_COLOR_SPACE, values=(SCENE_COLOR_SPACE_SRGB, SCENE_COLOR_SPACE_LINEAR))

#include "../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"

EveSpaceSceneDataPS PerFramePS : register( PERFRAME_PS_STARTREGISTER );

#include "../managed/space/spaceobject/v5/pbr/global/SSSSSSceneColor.fxh"
#include "../managed/space/spaceobject/v5/pbr/global/SSSSSDepth.fxh"

// This pass's direction: ( 1, 0 ), then ( 0, 1 ).
float2 ScatterDirection = float2( 1.0, 0.0 );

// The scattering width in metres: how far from the centre the profile's widest taps reach in the world.
float ScatterWidth = 0.003;

// The profile's strength per channel, from 0 to 1: Tr2SSSSS's front scatter colour.
float4 ScatterStrength = float4( 1.0, 1.0, 1.0, 1.0 );

Texture2D BlitCurrent;
Texture2D SeprableSpecularMap;
Texture2D DepthMap;

struct SkinScatterVertex
{
    float4 position : POSITION;
    float2 texCoord : TEXCOORD0;
};

struct SkinScatterVertexOutput
{
    float4 position : SV_Position;
    float2 texCoord : TEXCOORD0;
};

SkinScatterVertexOutput SkinScatterVS( SkinScatterVertex input )
{
    SkinScatterVertexOutput output;
    output.position = input.position;
    output.texCoord = input.texCoord;
    return output;
}

// Tr2SSSSS's profile at full strength, normalized over its 17 taps: the centre tap, then the taps at 2 * i * i / 64
// of its range of 2 for i from 1 to 8.
float3 SampleWeight( int tap )
{
    if( tap == 0 ) return float3( 0.034046962, 0.084449677, 0.103096261 );
    if( tap == 1 ) return float3( 0.067596351, 0.160175122, 0.190293337 );
    if( tap == 2 ) return float3( 0.121336766, 0.160965562, 0.146903135 );
    if( tap == 3 ) return float3( 0.118969951, 0.070105458, 0.061729837 );
    if( tap == 4 ) return float3( 0.072357688, 0.036850065, 0.031142266 );
    if( tap == 5 ) return float3( 0.045062750, 0.019380924, 0.013463952 );
    if( tap == 6 ) return float3( 0.030126951, 0.007738269, 0.003799954 );
    if( tap == 7 ) return float3( 0.020913682, 0.002230925, 0.000984650 );
    return float3( 0.006612379, 0.000328836, 0.000134739 );
}

// The view depth at a pixel (SSSSSDepth.fxh).
float GetSkinScatterViewDepth( int2 pixel )
{
    return GetSSSSSViewDepth( DepthMap.Load( int3( pixel, 0 ) ).r );
}

float4 SkinScatterPS( SkinScatterVertexOutput input ) : SV_Target
{
    int2 pixel = int2( input.position.xy );
    float4 colorM = BlitCurrent.Load( int3( pixel, 0 ) );
    if( SeprableSpecularMap.Load( int3( pixel, 0 ) ).a < 1.5 )
    {
        return colorM;
    }

    uint width;
    uint height;
    BlitCurrent.GetDimensions( width, height );
    int2 limit = int2( int( width ) - 1, int( height ) - 1 );
    float depthM = GetSkinScatterViewDepth( pixel );

    // The width in pixels at the centre's depth: the focal length in pixels (the distance to the projection window, as
    // in sssssblur.fx, times half the height) times the width over the depth.
    float focal = 0.5 * float( height ) / tan( 0.5 * PerFramePS.ProjectionData.w );
    float radius = min( focal * ScatterWidth / depthM, 64.0 );
    int2 axis = int2( ScatterDirection );
    float3 strength = saturate( ScatterStrength.rgb );

    float3 weight = 1.0 - strength + strength * SampleWeight( 0 );
    float3 sum = DecodeSSSSSSceneColor( colorM.rgb ) * weight;
    [unroll]
    for( int i = 1; i <= 8; ++i )
    {
        int distancePx = int( radius * float( i * i ) / 64.0 + 0.5 );
        float3 tapWeight = SampleWeight( i ) * strength;
        [unroll]
        for( int side = -1; side <= 1; side += 2 )
        {
            int2 samplePixel = clamp( pixel + axis * ( side * distancePx ), int2( 0, 0 ), limit );
            if( SeprableSpecularMap.Load( int3( samplePixel, 0 ) ).a > 1.5 )
            {
                float falloff = 1.0 - smoothstep( 0.002, 0.015, abs( GetSkinScatterViewDepth( samplePixel ) - depthM ) );
                float3 w = tapWeight * falloff;
                sum += DecodeSSSSSSceneColor( BlitCurrent.Load( int3( samplePixel, 0 ) ).rgb ) * w;
                weight += w;
            }
        }
    }

    return float4( EncodeSSSSSSceneColor( sum / weight ), 1.0 );
}

technique Main
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinScatterVS();
        PixelShader = compile ps_5_0 SkinScatterPS();
    }
}
