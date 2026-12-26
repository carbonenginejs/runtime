// Not in Carbon: the material, surface and per-light response of the older avatar
// skin, shipped as res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarskin
// (technique Main), for its V5 space entry, skinnedavatarskin.fx, which owns the
// lights, the ambient and the output.
//
// Written independently, not from CCP's source. Parameter names, types, defaults
// and annotations follow the shipped effect's interface, as it requires; the
// output is checked against the shipped effect.
//
// The response: a Lambert diffuse weighted by FresnelLookupMap's blue and two
// Blinn-Phong lobes weighted by its red and green, both gated by N.L, with the
// lookup map's first row (library ID 0); and a scatter along the geometry normal,
// SssColorLookupMap at |N.V| scaled by SssStrength and by how far the normal map
// turns the normal from the geometry's. The sun takes the same response as the
// local lights. MaterialCutoutColor paints over the diffuse and takes the specular
// away; SpecularMap's red alone weighs the lobes. There is no glow, cube
// reflection or clip.
//
// Colour space: as the gamma avatar BRDF (AvatarBrdfSurface.fxh), this decodes its
// maps and colour constants as sRGB and lights in linear.
// Departure: DiffuseMap and SpecularMap (AvatarMaterial.fxh) and MaterialSpecularColor (AvatarCutoutGlow.fxh) decoded as sRGB, which the shipped container does not flag.

#ifndef AVATAROLDSKINSURFACE_FXH
#define AVATAROLDSKINSURFACE_FXH

#include "AvatarCutoutGlow.fxh"

// --------------------------------------------------------------------------------------------------
// material
// --------------------------------------------------------------------------------------------------
// Departure: decoded as sRGB (Tr2sRGB), which the shipped container does not flag.
float4 MaterialDiffuseColor < string Group = "Material"; string SasUiDescription = "The material diffuse color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 MaterialSpecularCurve < string Component1 = "Secondary Highlight Specular Power"; string Component2 = "Primary Highlight Specular Power"; string Component3 = "Secondary Highlight intensity"; string Component4 = "Specular power for black"; string Group = "Material"; string SasUiDescription = "( Secondary Highlight Specular Power, Primary Highlight Specular Power, Secondary Highlight intensity, Specular Power Gamma )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 50.0, 0.0, 0.0 );
float4 MaterialSpecularFactors < string Component1 = "Additive specular"; string Component2 = "Multiplied specular"; string Component3 = "Specular alpha Gamma (do nothing = 0.0)"; string Group = "Material"; string SasUiDescription = "( Add factor, Mult factor, Specular Alpha Gamma, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 1.0, 0.0, 0.0, 0.0 );
float SssStrength < string Group = "Skin"; string SasUiDescription = ""; bool SasUiVisible = true; > = 1.0;
Texture2D FresnelLookupMap < bool SasUiVisible = true; >;
Texture2D SssColorLookupMap < bool SasUiVisible = true; >;

// The shipped container's sampler for both lookup maps: static, clamped, no mips.
SamplerState FresnelLookupMapSampler
{
    MinFilter = Linear;
    MagFilter = Linear;
    MipFilter = None;
    AddressU = Clamp;
    AddressV = Clamp;
    AddressW = Clamp;
};

// --------------------------------------------------------------------------------------------------
// surface
// --------------------------------------------------------------------------------------------------

// What one light needs of a pixel.
struct AvatarOldSkinSurface
{
    // The interpolated direction to the eye, not renormalized, so of length 1 or less.
    float3 view;
    // The shading normal.
    float3 normal;
    // The interpolated geometry normal, normalized; the scatter follows it.
    float3 geometryNormal;
    // DiffuseMap painted over by the cutout colour, times MaterialDiffuseColor and FresnelLookupMap's blue.
    float3 albedo;
    // SpecularMap's red with the cutout taken away, times MaterialSpecularColor.
    float3 specularColor;
    // FresnelLookupMap's red times the additive factor, plus its green times the multiplied factor
    // tinted by the painted diffuse.
    float3 lobeWeight;
    // SssColorLookupMap at |N.V|, times SssStrength and 1 - saturate( N . geometry normal ).
    float3 scatter;
};

// The surface at a pixel. texCoord holds the transformed texture coordinate in
// xy, eyeOffset the eye minus the position and its length.
AvatarOldSkinSurface GetAvatarOldSkinSurface( float4 texCoord, float3 normal, float3 tangent, float3 binormal, float4 eyeOffset, float cullDirection )
{
    AvatarOldSkinSurface surface;

    // View and normal.
    surface.view = eyeOffset.xyz / eyeOffset.w;
    surface.geometryNormal = normalize( normal );
    float3 texNormal = DecodeAvatarNormal( NormalMap.Sample( GlowMapSampler, texCoord.xy ).xy, float2( 0.0175, 0.01 ) );
    surface.normal = normalize( GetBumpedNormal( texNormal, normal, tangent, binormal, cullDirection ) );
    float NdotV = abs( dot( surface.normal, surface.view ) );

    // The scatter and the Fresnel weights, from the lookup maps' first rows.
    float strength = SssStrength * ( 1.0 - saturate( dot( surface.normal, surface.geometryNormal ) ) );
    surface.scatter = strength * SssColorLookupMap.Sample( FresnelLookupMapSampler, float2( NdotV, 0.0 ) ).rgb;
    float3 fresnel = FresnelLookupMap.Sample( FresnelLookupMapSampler, float2( NdotV, 0.015625 ) ).rgb;

    // Diffuse, cutout and specular.
    float4 diffuseMap = DiffuseMap.Sample( DiffuseMapSampler, texCoord.xy );
    float cutout = GetMaterialCutout( diffuseMap.a );
    float3 painted = lerp( diffuseMap.rgb, MaterialCutoutColor.rgb, cutout );
    surface.albedo = painted * MaterialDiffuseColor.rgb * fresnel.b;
    surface.specularColor = SpecularMap.Sample( GlowMapSampler, texCoord.xy ).r * ( 1.0 - cutout ) * MaterialSpecularColor.rgb;
    surface.lobeWeight = fresnel.r * MaterialSpecularFactors.x + fresnel.g * MaterialSpecularFactors.y * painted;
    return surface;
}

// One light's response, as the shipped stage computes it for the sun and inside
// its light loop: the light a surface returns toward the eye, given the unit
// vector toward the light and the radiance arriving from it. The diffuse and the
// lobes follow the shading normal and N.L; the scatter follows the geometry normal.
float3 GetAvatarOldSkinLight( AvatarOldSkinSurface surface, float3 lightDirection, float3 lightColor )
{
    float NdotL = saturate( dot( surface.normal, lightDirection ) );
    float NdotH = max( saturate( dot( surface.normal, normalize( surface.view + lightDirection ) ) ), 0.00001 );
    float lobes = MaterialSpecularCurve.z * pow( NdotH, MaterialSpecularCurve.x ) + pow( NdotH, MaterialSpecularCurve.y );
    float3 direct = NdotL * ( surface.albedo + lobes * surface.specularColor * surface.lobeWeight );
    return ( direct + surface.scatter * saturate( dot( surface.geometryNormal, lightDirection ) ) ) * lightColor;
}

#endif // AVATAROLDSKINSURFACE_FXH
