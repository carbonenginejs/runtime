// Not in Carbon: the material, surface and per-light response of the portrait
// BRDF, shipped as res:/graphics/effect.dx11/managed/interior/avatar/portraitbasic
// (technique Main; all three tiers share its bytecode), for its V5 space entry,
// portraitbasic.fx, which owns the lights, the ambient and the output.
//
// Written independently, not from CCP's source. Parameter names, types, defaults
// and annotations follow the shipped effect's interface, as it requires; the
// output is checked against the shipped effect.
// The annotations' UI strings come from the shipped container's interface, as the parameter names do.
//
// The response: a Lambert diffuse and one Blinn-Phong lobe, the lobe not
// gated by N.L, so a light behind the surface still gives specular wherever
// N.H is above 0. The normal map is biased otherwise than the other avatar
// effects'. There is no cutout, cut mask, glow, lookup map or reflection.
//
// The inputs it shares with the other avatar effects are in
// AvatarMaterial.fxh. Its own inputs are declared as the shipped container
// lists them: names, types, defaults and annotations (its per-parameter table).

#ifndef PORTRAITBASICSURFACE_FXH
#define PORTRAITBASICSURFACE_FXH

#include "AvatarMaterial.fxh"

// --------------------------------------------------------------------------------------------------
// material
// --------------------------------------------------------------------------------------------------
float4 MaterialSpecularColor < string Group = "Material"; string SasUiDescription = "The specular color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 MaterialDiffuseColor < string Group = "Material"; string SasUiDescription = "The material diffuse color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 MaterialSpecularCurve < string Component1 = "Secondary Highlight Specular Power"; string Component2 = "Primary Highlight Specular Power"; string Component3 = "Secondary Highlight intensity"; string Component4 = "Specular power for black"; string Group = "Material"; string SasUiDescription = "( Secondary Highlight Specular Power, Primary Highlight Specular Power, Secondary Highlight intensity, Specular Power Gamma )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 50.0, 0.0, 0.0 );
float4 MaterialSpecularFactors < string Component1 = "Additive specular"; string Component2 = "Multiplied specular"; string Component3 = "Specular alpha Gamma (do nothing = 0.0)"; string Group = "Material"; string SasUiDescription = "( Add factor, Mult factor, Specular Alpha Gamma, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 1.0, 0.0, 0.0, 0.0 );
// Not sRGB-flagged: the shader raises it to 2.2 itself.
float4 DiffuseColor < string Group = "Material"; string SasUiDescription = "Diffuse color"; bool SasUiVisible = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 ShadingOptions < string Component1 = "Ambient scaling"; string Component2 = "-"; string Component3 = "-"; string Component4 = "-"; string Group = "Shading"; string SasUiDescription = "Shader options"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 1.0, 0.0, 0.0, 0.0 );

// --------------------------------------------------------------------------------------------------
// surface
// --------------------------------------------------------------------------------------------------

// What one light and the ambient need of a pixel.
struct PortraitBasicSurface
{
    // The unit direction to the eye.
    float3 view;
    // The shading normal.
    float3 normal;
    // The diffuse weight: DiffuseMap times DiffuseColor raised to 2.2, times MaterialDiffuseColor.
    float3 diffuseColor;
    // The lobe's weight: MaterialSpecularFactors.x times MaterialSpecularColor times SpecularMap.
    float3 specularColor;
    // The lobe's exponent: SpecularMap.a times MaterialSpecularCurve.y.
    float specularPower;
};

// The surface at a pixel. texCoord holds the transformed texture coordinate
// in xy, eyeOffset the eye minus the position and its length.
PortraitBasicSurface GetPortraitBasicSurface( float4 texCoord, float3 normal, float3 tangent, float3 binormal, float4 eyeOffset, float cullDirection )
{
    PortraitBasicSurface surface;

    surface.view = normalize( eyeOffset.xyz / eyeOffset.w );
    float3 texNormal = DecodeAvatarNormal( GetAvatarNormalMapXY( NormalMap.Sample( GlowMapSampler, texCoord.xy ) ), float2( 0.0175, 0.01 ) );
    surface.normal = normalize( GetBumpedNormal( texNormal, normal, tangent, binormal, cullDirection ) );

    float3 albedo = DiffuseMap.Sample( DiffuseMapSampler, texCoord.xy ).rgb * pow( DiffuseColor.rgb, 2.2 );
    surface.diffuseColor = albedo * MaterialDiffuseColor.rgb;

    float4 specularMap = SpecularMap.Sample( GlowMapSampler, texCoord.xy );
    surface.specularColor = MaterialSpecularFactors.x * MaterialSpecularColor.rgb * specularMap.rgb;
    surface.specularPower = specularMap.a * MaterialSpecularCurve.y;
    return surface;
}

// The light a surface returns toward the eye from one light, given the unit
// vector toward that light and the radiance arriving from it: the diffuse
// where the light is in front, and the lobe wherever N.H is above 0, in front
// of the surface or behind it.
//
// Quirk of the shipped res:/graphics/effect.dx11/managed/interior/avatar/portraitbasic,
// kept as it falls out: where the specular power is 0
// (SpecularMap.a or MaterialSpecularCurve.y at 0) and N.H is 0 or less, the lobe
// is 0^0, NaN, whatever the light's colour, and so is every sum it reaches. The
// shipped stage writes black there, because D3D11's saturate takes the NaN to 0
// before its power of 1 / 2.2. Here what the pixel writes depends on the
// backend: neither WGSL nor GLSL ES defines pow( 0, 0 ), NaN propagation or
// clamp( NaN ). No content is shown to reach it.
float3 GetPortraitBasicLight( PortraitBasicSurface surface, float3 lightDirection, float3 lightColor )
{
    float NdotL = saturate( dot( surface.normal, lightDirection ) );
    float NdotH = saturate( dot( surface.normal, normalize( surface.view + lightDirection ) ) );
    return ( NdotL * surface.diffuseColor + pow( NdotH, surface.specularPower ) * surface.specularColor ) * lightColor;
}

#endif // PORTRAITBASICSURFACE_FXH
