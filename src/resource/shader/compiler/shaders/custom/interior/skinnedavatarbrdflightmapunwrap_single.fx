// Not in Carbon: the avatar skin light map unwrap,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdflightmapunwrap_single,
// which bakes the interior's light on the skin into a texture-space light map for
// the scatter (lightmapscatter.fx). It keeps its interior inputs
// (AvatarInteriorData.fxh, Carbon's InteriorObjectDataPS, the interior lights'
// shadow maps); nothing in a space scene draws it. The two-material unwrap's
// shipped stages are the same (skinnedavatarbrdflightmapunwrap_double.fx).
//
// Written independently, not from CCP's source. Parameter names, types, defaults
// and annotations follow the shipped effects' interface, as it requires; the
// output is checked against the shipped effect.
//
// Its vertex stage is the skins' (SkinVS), placed at the untransformed first
// texture coordinate, with the second passed as given. Its pixel stage builds
// the skins' normal (wrinkles and cutout, SkinSurface.fxh) and lights it, Lambert
// only: SkinMap's green by the scene ambient raised to 2.2, plus each interior
// light, attenuated by its range and spot cone and, for the first four, its
// shadow (AvatarSpotlightShadows.fxh). It adds the skin glow and writes half the
// sum, alpha 1.
//
// Techniques: Main, with the shipped pass's states (no culling, depth test always
// passing, no blending).

#include "SkinSurface.fxh"
#include "AvatarInteriorData.fxh"

InteriorObjectDataPS PerObjectPS;

#include "AvatarSpotlightShadows.fxh"

Texture2D SkinMap;

// A light's attenuation at a distance and direction: its range falloff, out of
// its spot cone faded between the cone's cosines in exData.zw.
float GetLightAttenuation( int light, float distance, float3 lightDirection )
{
    float falloff = 1.0 - pow( saturate( distance / PerObjectPS.lights[light].position.w ), PerObjectPS.lights[light].color.w );
    float4 cone = PerObjectPS.lights[light].exData;
    float outside = smoothstep( cone.w, cone.z, dot( PerObjectPS.lights[light].spotDirection.xyz, -lightDirection ) );
    return falloff * ( 1.0 - outside );
}

SkinVSOutput LightmapUnwrapVS( SkinVSInput input )
{
    SkinVSOutput output = SkinVS( input );
    output.position = float4( input.texCoord0 * float2( 2.0, -2.0 ) + float2( -1.0, 1.0 ), 0.0, 1.0 );
    output.texCoord.zw = input.texCoord1;
    return output;
}

float4 LightmapUnwrapPS( SkinVSOutput input ) : SV_Target0
{
    SkinWrinkles wrinkles = GetSkinWrinkles( input.texCoord.xy );
    float cutout = GetMaterialCutout( DiffuseMap.Sample( DiffuseMapSampler, input.texCoord.xy ).a );
    float3 tangentNormal = GetSkinTangentNormal( NormalMap.Sample( GlowMapSampler, input.texCoord.xy ).xy, wrinkles, cutout );
    float3 normal = normalize( GetBumpedNormal( tangentNormal, input.normal, input.tangent, input.binormal, PerFramePS.cullDirection ) );

    float3 color = SkinMap.Sample( DiffuseScatterSampler, wrinkles.rawUV ).y * pow( PerFramePS.sceneAmbientColor.rgb, 2.2 );
    float4 shadows = GetSpotlightShadows( input.worldPosition );
    for( int i = 0; i < PerObjectPS.pointLightsCount.x; ++i )
    {
        float3 toLight = PerObjectPS.lights[i].position.xyz - input.worldPosition;
        float distance = length( toLight );
        float3 direction = toLight / distance;
        float3 light = GetLightAttenuation( i, distance, direction ) * PerObjectPS.lights[i].color.xyz;
        float shadow = i < SPOTLIGHT_SHADOW_COUNT ? shadows[i] : 1.0;
        color += shadow * saturate( dot( normal, direction ) ) * light;
    }

    float glow = GetMaterialGlow( SpecularMap.Sample( GlowMapSampler, input.texCoord.xy ).a );
    return float4( ApplyMaterialGlow( color, glow ) * 0.5, 1.0 );
}

technique Main
{
    pass P0
    {
        CullMode = NONE;
        ZFunc = ALWAYS;
        AlphaBlendEnable = false;
        VertexShader = compile vs_5_0 LightmapUnwrapVS();
        PixelShader = compile ps_5_0 LightmapUnwrapPS();
    }
}
