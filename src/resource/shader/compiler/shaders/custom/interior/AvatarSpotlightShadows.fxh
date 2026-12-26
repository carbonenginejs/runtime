// Not in Carbon: the shadows of an interior avatar's first four lights, as the
// shipped interior avatar stages read them (here for the light map unwraps,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdflightmapunwrap_single
// and _double). Each of those lights has a shadow map holding the distance from
// the light over its radius, and a view projection in PerObjectPS.spotLights
// (Tr2InteriorLightSet.cpp:70-73).
//
// Written independently, not from CCP's source. Parameter names, types and
// annotations follow the shipped effects' interface, as it requires; the output
// is checked against the shipped effect.
//
// The including effect declares, before it includes this file, PerFramePS
// (Tr2PerFrame.fxh) and PerObjectPS as Carbon's InteriorObjectDataPS.

#ifndef AVATAR_SPOTLIGHT_SHADOWS_FXH
#define AVATAR_SPOTLIGHT_SHADOWS_FXH

Texture2D SpotlightShadow0 <bool AutoRegister = true;>;
Texture2D SpotlightShadow1 <bool AutoRegister = true;>;
Texture2D SpotlightShadow2 <bool AutoRegister = true;>;
Texture2D SpotlightShadow3 <bool AutoRegister = true;>;
Texture2D NoiseMap <bool AutoRegister = true;>;

// The shipped containers' samplers, with their names.
SamplerState SpotlightShadow0Sampler
{
    MinFilter = Point;
    MagFilter = Point;
    MipFilter = None;
    AddressU = Clamp;
    AddressV = Clamp;
};
SamplerState NoiseMapSampler
{
    MinFilter = Linear;
    MagFilter = Linear;
    MipFilter = None;
    AddressU = Wrap;
    AddressV = Wrap;
};

// The number of lights with a shadow map.
#define SPOTLIGHT_SHADOW_COUNT 4

// One tap of a light's shadow map: the distance of the nearest caster. An index,
// not the Texture2D: the WebGL2 printer refuses a texture sampled through a parameter.
float SampleSpotlightShadowMap( int light, float2 uv )
{
    if( light == 0 )
    {
        return SpotlightShadow0.SampleLevel( SpotlightShadow0Sampler, uv, 0.0 ).x;
    }
    if( light == 1 )
    {
        return SpotlightShadow1.SampleLevel( SpotlightShadow0Sampler, uv, 0.0 ).x;
    }
    if( light == 2 )
    {
        return SpotlightShadow2.SampleLevel( SpotlightShadow0Sampler, uv, 0.0 ).x;
    }
    return SpotlightShadow3.SampleLevel( SpotlightShadow0Sampler, uv, 0.0 ).x;
}

// How much of a light reaches a world position, 1 lit to 0 shadowed: the share of
// a five-by-five square of taps, one shadow texel apart and turned by an angle
// from NoiseMap, whose caster is no nearer than the position.
float GetSpotlightShadow( int light, float3 worldPosition )
{
    float4 projected = mul( float4( worldPosition, 1.0 ), PerObjectPS.spotLights[light] );
    float2 uv = projected.xy / projected.w;
    float4 lightPosition = PerObjectPS.lights[light].position;
    float depth = length( worldPosition - lightPosition.xyz ) / lightPosition.w;

    // NoiseMap's texels cover six shadow texels.
    float angle = NoiseMap.Sample( NoiseMapSampler, uv * ( 1.0 / 6.0 ) / PerFramePS.invShadowSize ).x * _2PI;
    float sine;
    float cosine;
    sincos( angle, sine, cosine );

    float lit = 0.0;
    for( int x = -2; x <= 2; ++x )
    {
        for( int y = -2; y <= 2; ++y )
        {
            float2 offset = float2( x * cosine - y * sine, x * sine + y * cosine );
            float occluder = SampleSpotlightShadowMap( light, uv + offset * PerFramePS.invShadowSize );
            lit += occluder >= depth ? 1.0 : 0.0;
        }
    }
    return lit * 0.04;
}

// The shadow of each of the first four lights, x for light 0.
float4 GetSpotlightShadows( float3 worldPosition )
{
    return float4( GetSpotlightShadow( 0, worldPosition ), GetSpotlightShadow( 1, worldPosition ), GetSpotlightShadow( 2, worldPosition ), GetSpotlightShadow( 3, worldPosition ) );
}

#endif // AVATAR_SPOTLIGHT_SHADOWS_FXH
