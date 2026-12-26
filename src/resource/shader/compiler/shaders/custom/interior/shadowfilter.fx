// Not in Carbon: the interior shadow map filter,
// res:/graphics/effect.dx11/managed/interior/shadows/shadowfilter, and, with
// SHADOW_FILTER_LOW defined, shadowfilterlow. It belongs to the interior's
// shadow maps and reads no scene data, so it is the shipped stage as it stands;
// nothing in a space scene draws it.
//
// Written independently, not from CCP's source. Parameter names, types, defaults
// and annotations follow the shipped effects' interface, as it requires; the
// output is checked against the shipped effect.
//
// It blurs BlitSource along ShadowFilterTexelSize.xy: five taps weighted by
// g_blurWeights, each kept inside ShadowFilterTextureArea (min xy, max zw); or,
// with SHADOW_FILTER_LOW, the mean of three taps, unclamped.
//
// Techniques: Main, drawing a quad already in clip space.

float4 ShadowFilterTexelSize;
#ifndef SHADOW_FILTER_LOW
float g_blurWeights[5] = { 0.10377653688192368, 0.21969708800315857, 0.3530527353286743, 0.21969708800315857, 0.10377653688192368 };
float4 ShadowFilterTextureArea = float4( 0.0, 0.0, 1.0, 1.0 );
#endif
Texture2D BlitSource;

// The shipped containers' sampler: clamped, bilinear, no mips.
SamplerState BlitSourceSampler
{
    MinFilter = Linear;
    MagFilter = Linear;
    MipFilter = None;
    AddressU = Clamp;
    AddressV = Clamp;
    AddressW = Clamp;
    MaxAnisotropy = 16;
};

struct ShadowFilterVSInput
{
    float4 position : POSITION;
    float2 texCoord0 : TEXCOORD0;
};

struct ShadowFilterVSOutput
{
    float4 position : SV_Position;
    float4 tapCoords0 : TEXCOORD0;
    float4 tapCoords1 : TEXCOORD1;
#ifndef SHADOW_FILTER_LOW
    float4 tapCoords2 : TEXCOORD2;
#endif
};

// The position as given, and the taps' coordinates in pairs.
ShadowFilterVSOutput ShadowFilterVS( ShadowFilterVSInput input )
{
    ShadowFilterVSOutput output;
    output.position = input.position;
#ifdef SHADOW_FILTER_LOW
    output.tapCoords0 = float4( input.texCoord0 - ShadowFilterTexelSize.xy, input.texCoord0 );
    output.tapCoords1 = float4( input.texCoord0 + ShadowFilterTexelSize.xy, 0.0, 0.0 );
#else
    output.tapCoords0 = float4( input.texCoord0 - 2.0 * ShadowFilterTexelSize.xy, input.texCoord0 - ShadowFilterTexelSize.xy );
    output.tapCoords1 = float4( input.texCoord0, input.texCoord0 + ShadowFilterTexelSize.xy );
    output.tapCoords2 = float4( input.texCoord0 + 2.0 * ShadowFilterTexelSize.xy, 0.0, 0.0 );
#endif
    return output;
}

float4 ShadowFilterPS( ShadowFilterVSOutput input ) : SV_Target0
{
#ifdef SHADOW_FILTER_LOW
    return ( BlitSource.Sample( BlitSourceSampler, input.tapCoords0.xy )
        + BlitSource.Sample( BlitSourceSampler, input.tapCoords0.zw )
        + BlitSource.Sample( BlitSourceSampler, input.tapCoords1.xy ) ) / 3.0;
#else
    float4 a = min( max( input.tapCoords0, ShadowFilterTextureArea.xyxy ), ShadowFilterTextureArea.zwzw );
    float4 b = min( max( input.tapCoords1, ShadowFilterTextureArea.xyxy ), ShadowFilterTextureArea.zwzw );
    float2 c = min( max( input.tapCoords2.xy, ShadowFilterTextureArea.xy ), ShadowFilterTextureArea.zw );
    float4 color = BlitSource.Sample( BlitSourceSampler, a.zw ) * g_blurWeights[1];
    color += BlitSource.Sample( BlitSourceSampler, a.xy ) * g_blurWeights[0];
    color += BlitSource.Sample( BlitSourceSampler, b.xy ) * g_blurWeights[2];
    color += BlitSource.Sample( BlitSourceSampler, b.zw ) * g_blurWeights[3];
    color += BlitSource.Sample( BlitSourceSampler, c ) * g_blurWeights[4];
    return color;
#endif
}

technique Main
{
    pass P0
    {
        VertexShader = compile vs_5_0 ShadowFilterVS();
        PixelShader = compile ps_5_0 ShadowFilterPS();
    }
}
