// Not in Carbon: the avatar light map scatter pass,
// res:/graphics/effect.dx11/managed/interior/avatar/lightmapscatter, which blurs
// the skin's baked light map in texture space to stand in for light scattered
// under the skin. It belongs to the interior's light map bake and reads no scene
// data, so it is the shipped stage as it stands; nothing in a space scene draws
// it.
//
// Written independently, not from CCP's source. Parameter names, types, defaults
// and annotations follow the shipped effects' interface, as it requires; the
// output is checked against the shipped effect.
//
// Each pixel sums 13 taps of Lightmap at blurJitteredSamples, weighted per
// channel by blurJitteredWeights, the pattern turned by an angle from Noisemap
// and scaled by Stretchmap's xy and SkinMap's x; alpha is Lightmap's own.
//
// Techniques: Main, drawing a quad already in clip space (AvatarBlit.fxh).

#include "AvatarBlit.fxh"

float3 blurJitteredWeights[13] =
{
    float3( 0.22044099867343903, 0.43700000643730164, 0.6349999904632568 ),
    float3( 0.07635600119829178, 0.06448700278997421, 0.039096999913454056 ),
    float3( 0.11651500314474106, 0.10322199761867523, 0.06491199880838394 ),
    float3( 0.06484399735927582, 0.086387999355793, 0.062272001057863235 ),
    float3( 0.13179799914360046, 0.15169499814510345, 0.10367599874734879 ),
    float3( 0.025690000504255295, 0.0427279993891716, 0.03300299867987633 ),
    float3( 0.04859299957752228, 0.06474000215530396, 0.04613099992275238 ),
    float3( 0.04809200018644333, 0.00304200011305511, 0.00039999998989515007 ),
    float3( 0.04884500056505203, 0.0054060001857578754, 0.001221999991685152 ),
    float3( 0.05132199823856354, 0.0060339998453855515, 0.0014199999859556556 ),
    float3( 0.061427999287843704, 0.009151999838650227, 0.0025110000278800726 ),
    float3( 0.030936000868678093, 0.002867999952286482, 0.0006520000169984996 ),
    float3( 0.07357999682426453, 0.023238999769091606, 0.009703000076115131 )
};
float2 blurJitteredSamples[13] =
{
    float2( 0.0, 0.0 ),
    float2( 1.6339919567108154, 0.0367950014770031 ),
    float2( 0.1778009980916977, 1.7175929546356201 ),
    float2( -0.19490599632263184, 0.0910940021276474 ),
    float2( -0.23973700404167175, -0.2202170044183731 ),
    float2( -0.003530000103637576, -0.11821900308132172 ),
    float2( 1.3201069831848145, -0.18154199421405792 ),
    float2( 5.97068977355957, 0.2533780038356781 ),
    float2( -1.0892499685287476, 4.958349227905273 ),
    float2( -4.015464782714844, 4.156699180603027 ),
    float2( -4.063098907470703, -4.11014986038208 ),
    float2( -0.638604998588562, -6.29766321182251 ),
    float2( 2.5423479080200195, -3.245901107788086 )
};
Texture2D Lightmap;
Texture2D Stretchmap;
Texture2D Noisemap;
Texture2D SkinMap;

// The shipped containers' samplers: clamped for the maps, wrapped for the noise; bilinear, no mips.
SamplerState LightmapSampler
{
    MinFilter = Linear;
    MagFilter = Linear;
    MipFilter = None;
    AddressU = Clamp;
    AddressV = Clamp;
    AddressW = Clamp;
    MaxAnisotropy = 16;
};
SamplerState NoisemapSampler
{
    MinFilter = Linear;
    MagFilter = Linear;
    MipFilter = None;
    AddressU = Wrap;
    AddressV = Wrap;
    AddressW = Clamp;
    MaxAnisotropy = 16;
};

float4 LightmapScatterPS( AvatarBlitVSOutput input ) : SV_Target0
{
    float skin = SkinMap.Sample( LightmapSampler, input.texCoord ).x;
    float angle = Noisemap.Sample( NoisemapSampler, input.texCoord * 32.0 ).x * 6.2831854820251465;
    float2 stretch = Stretchmap.Sample( LightmapSampler, input.texCoord ).xy * skin * 0.005;
    float sine;
    float cosine;
    sincos( angle, sine, cosine );

    // Half a texel of a 2048 map past the pixel's coordinate.
    float2 center = input.texCoord + 0.000244140625;
    float3 color = float3( 0.0, 0.0, 0.0 );
    for( int i = 0; i < 13; ++i )
    {
        float2 sampleOffset = -blurJitteredSamples[i];
        sampleOffset = float2( cosine * sampleOffset.x - sine * sampleOffset.y, sine * sampleOffset.x + cosine * sampleOffset.y );
        color += blurJitteredWeights[i] * Lightmap.Sample( LightmapSampler, center + sampleOffset * stretch ).xyz;
    }
    return float4( color, Lightmap.Sample( LightmapSampler, center ).w );
}

technique Main
{
    pass P0
    {
        VertexShader = compile vs_5_0 AvatarBlitVS();
        PixelShader = compile ps_5_0 LightmapScatterPS();
    }
}
