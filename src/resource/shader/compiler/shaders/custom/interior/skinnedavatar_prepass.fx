// Not in Carbon: the legacy avatar light pre-pass consumer,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatar_prepass, which
// lights skinnedavatar's material with the light the interior accumulated. It
// keeps its interior inputs (AvatarInteriorData.fxh, AvatarLightPrepass.fxh);
// nothing in a space scene draws it.
//
// Written independently, not from CCP's source. Parameter names, types, defaults
// and annotations follow the shipped effects' interface, as it requires; the
// output is checked against the shipped effect.
//
// At the pixel's screen coordinate it reads the stored normal (LightPrePassMap,
// 0 to 1 scaled back, not normalised) and the accumulated light
// (LightAccumulationMap: diffuse in rgb, specular in alpha). It lights the
// diffuse with the scene ambient by MaterialAmbientFactor, the interior sun
// (saturate( 2 N.L - 0.2 )) with skinnedavatar's two lobes, and the accumulated
// diffuse; adds the accumulated specular by its Fresnel and the reflection map;
// and fogs toward sceneFogColor. Alpha is the diffuse's times
// MaterialDiffuseColor's.
//
// Techniques: Main. The shipped vertex stage takes no second texture-coordinate
// set.

#include "AvatarInteriorData.fxh"
#include "AvatarLightPrepass.fxh"

float MaterialAmbientFactor < string Group = "Material"; string SasUiDescription = "The material ambient factor"; bool SasUiVisible = true; > = 1.0;
float4 MaterialDiffuseColor < string Group = "Material"; string SasUiDescription = "The material diffuse color"; bool SasUiVisible = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 MaterialSpecularCurve < string Component1 = "Secondary Highlight Specular Power"; string Component2 = "Primary Highlight Specular Power"; string Component3 = "Secondary Highlight intensity"; string Component4 = "Specular power for black"; string Group = "Material"; string SasUiDescription = "( Secondary Highlight Specular Power, Primary Highlight Specular Power, Secondary Highlight intensity, Specular Power Gamma )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 50.0, 0.0, 0.0 );
float4 MaterialSpecularFactors < string Component1 = "Additive specular"; string Component2 = "Multiplied specular"; string Component3 = "Specular alpha Gamma (do nothing = 0.0)"; string Group = "Material"; string SasUiDescription = "( Add factor, Mult factor, Specular Alpha Gamma, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 1.0, 0.0, 0.0, 0.0 );
float MaterialSpecularModulation = 0.0;
float4x4 ReflectionMapTransform;
float4 ReflectionFactors = float4( 0.0, 0.0, 0.0, 0.0 );
float4 FresnelFactors < string SasUiDescription = "( Add factor, Mult factor, Fresnel Power, unused )"; bool SasUiVisible = true; > = float4( 1.0, 1.0, 0.6000000238418579, 0.0 );
Texture2D SpecularMap < bool SasUiVisible = true; >;
Texture2D DiffuseMap < bool SasUiVisible = true; >;
TextureCube ReflectionMap < bool SasUiVisible = true; >;
Texture2D LightPrePassMap < bool SasUiVisible = true; >;
Texture2D LightAccumulationMap < bool SasUiVisible = true; >;

// The shipped containers' samplers, with their names.
SamplerState GlowMapSampler
{
    MinFilter = Anisotropic;
    MagFilter = Linear;
    MipFilter = Linear;
    AddressU = Wrap;
    AddressV = Wrap;
    AddressW = Clamp;
    MaxAnisotropy = 4;
};
SamplerState DiffuseMapSampler
{
    MinFilter = Anisotropic;
    MagFilter = Linear;
    MipFilter = Linear;
    AddressU = Wrap;
    AddressV = Wrap;
    AddressW = Clamp;
    MaxAnisotropy = 4;
    IsDynamic = true;
};
SamplerState LightPrePassMapSampler
{
    MinFilter = Point;
    MagFilter = Point;
    MipFilter = None;
    AddressU = Clamp;
    AddressV = Clamp;
    AddressW = Clamp;
    MaxAnisotropy = 16;
};

float4 AvatarLegacyPrepassPS( LightPrepassVSOutput input ) : SV_Target0
{
    float2 screenUV = GetLightPrepassScreenUV( input.clipPosition );
    float4 light = LightAccumulationMap.Sample( LightPrePassMapSampler, screenUV );
    float4 diffuse = DiffuseMap.Sample( DiffuseMapSampler, input.texCoord.xy );
    float3 eye = input.eyeDirection.xyz / input.eyeDirection.w;
    float fog = GetLightPrepassFog( input.worldPosition );
    float3 normal = LightPrePassMap.Sample( LightPrePassMapSampler, screenUV ).xyz * 2.0 - 1.0;

    // The sun, with the two lobes where it reaches.
    float3 halfDirection = normalize( eye + PerFramePS.sunDirWorld.xyz );
    float sun = saturate( 2.0 * dot( normal, PerFramePS.sunDirWorld.xyz ) - 0.2 );
    float h = max( saturate( dot( normal, halfDirection ) ) * ( sun >= 0.01 ? 1.0 : 0.0 ), 0.00001 );
    float modulation = MaterialSpecularModulation + ( 1.0 - MaterialSpecularModulation ) * SpecularMap.Sample( GlowMapSampler, input.texCoord.xy ).x;
    float highlight = modulation * ( MaterialSpecularCurve.z * pow( h, MaterialSpecularCurve.x ) + pow( h, MaterialSpecularCurve.y ) );
    float3 color = diffuse.rgb * MaterialDiffuseColor.rgb * ( MaterialAmbientFactor * PerFramePS.sceneAmbientColor.rgb + PerFramePS.sunDiffuseColor.rgb * ( sun + MaterialSpecularFactors.y * highlight ) + light.rgb ) + PerFramePS.sunDiffuseColor.rgb * MaterialSpecularFactors.x * highlight;

    // The accumulated specular by its Fresnel.
    float3 accumulatedSpecular = light.a * modulation * ( MaterialSpecularFactors.x + MaterialSpecularFactors.y * diffuse.rgb );
    float fresnel = pow( max( 1.0 - abs( dot( eye, normal ) ), 0.00001 ), FresnelFactors.x ) * FresnelFactors.y;
    color += accumulatedSpecular * fresnel;

    // The reflection map.
    float3 reflected = -reflect( eye, normal );
    float3 cubeUV = mul( float4( reflected, 1.0 ), ReflectionMapTransform ).xyz;
    float strength = saturate( ReflectionFactors.z + ReflectionFactors.w * modulation );
    color += ReflectionMap.Sample( GlowMapSampler, cubeUV ).rgb * strength * ( ReflectionFactors.x + ReflectionFactors.y * color );

    return float4( lerp( color, PerFramePS.sceneFogColor.rgb, fog ), diffuse.a * MaterialDiffuseColor.a );
}

technique Main
{
    pass P0
    {
        VertexShader = compile vs_5_0 LightPrepassUV0VS();
        PixelShader = compile ps_5_0 AvatarLegacyPrepassPS();
    }
}
