// Not in Carbon: the material, surface, per-light response, sun and reflection
// of the older avatar shading, shipped as
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatar
// (technique Main), for its V5 space entry, skinnedavatar.fx, which owns the
// lights, the ambient and the output.
//
// Written independently, not from CCP's source. Parameter names, types, defaults
// and annotations follow the shipped effect's interface, as it requires; the
// output is checked against the shipped effect.
//
// The response: a Lambert diffuse and two Blinn-Phong lobes, the lobes scaled by
// SpecularMap's red (through MaterialSpecularModulation) and by a view Fresnel,
// and not gated by N.L. The sun has a shape of its own: a diffuse of
// saturate( 2 N.L - 0.2 ), lobes cut where that is below 0.01, and no Fresnel.
// ReflectionMap adds a cube reflection through ReflectionMapTransform that scales
// with the colour lit so far. There is no cutout, glow, lookup map or clip.
//
// Colour space: as the gamma avatar BRDF (AvatarBrdfSurface.fxh), this decodes its
// maps and colour constants as sRGB and lights in linear.
// Departure: DiffuseMap and SpecularMap (AvatarMaterial.fxh) decoded as sRGB, which the shipped container does not flag.

#ifndef AVATARLEGACYSURFACE_FXH
#define AVATARLEGACYSURFACE_FXH

#include "AvatarMaterial.fxh"

// --------------------------------------------------------------------------------------------------
// material
// --------------------------------------------------------------------------------------------------
float MaterialAmbientFactor < string Group = "Material"; string SasUiDescription = "The material ambient factor"; bool SasUiVisible = true; > = 1.0;
// Departure: decoded as sRGB (Tr2sRGB), which the shipped container does not flag.
float4 MaterialDiffuseColor < string Group = "Material"; string SasUiDescription = "The material diffuse color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 MaterialSpecularCurve < string Component1 = "Secondary Highlight Specular Power"; string Component2 = "Primary Highlight Specular Power"; string Component3 = "Secondary Highlight intensity"; string Component4 = "Specular power for black"; string Group = "Material"; string SasUiDescription = "( Secondary Highlight Specular Power, Primary Highlight Specular Power, Secondary Highlight intensity, Specular Power Gamma )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 50.0, 0.0, 0.0 );
float4 MaterialSpecularFactors < string Component1 = "Additive specular"; string Component2 = "Multiplied specular"; string Component3 = "Specular alpha Gamma (do nothing = 0.0)"; string Group = "Material"; string SasUiDescription = "( Add factor, Mult factor, Specular Alpha Gamma, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 1.0, 0.0, 0.0, 0.0 );
float MaterialSpecularModulation = 0.0;
float4x4 ReflectionMapTransform;
float4 ReflectionFactors = float4( 0.0, 0.0, 0.0, 0.0 );
// Its description names x the add factor and z the power; the shipped stage takes x as the power and y as the scale, and so does this.
float4 FresnelFactors < string SasUiDescription = "( Add factor, Mult factor, Fresnel Power, unused )"; bool SasUiVisible = true; > = float4( 1.0, 1.0, 0.6000000238418579, 0.0 );
// Departure: decoded as sRGB (Tr2sRGB), which the shipped container does not flag.
TextureCube ReflectionMap < bool SasUiVisible = true; bool Tr2sRGB = true; >;
// The shipped Shadow stage writes the cut mask into its alpha; nothing discards on it.
float CutMaskInfluence < string Group = "Cutmask"; string SasUiDescription = ""; bool SasUiVisible = true; > = 0.0;
Texture2D CutMaskMap < bool SasUiVisible = true; >;

// --------------------------------------------------------------------------------------------------
// surface
// --------------------------------------------------------------------------------------------------

// What one light, the sun, the ambient and the reflection need of a pixel.
struct AvatarLegacySurface
{
    // The interpolated direction to the eye, not renormalized, so of length 1 or less.
    float3 view;
    // The shading normal.
    float3 normal;
    // DiffuseMap's colour.
    float3 painted;
    // That times MaterialDiffuseColor.
    float3 albedo;
    // MaterialSpecularModulation, toward SpecularMap's red as it falls.
    float modulation;
    // pow( 1 - |N.V|, FresnelFactors.x ) * FresnelFactors.y, which scales the local lights' lobes.
    float fresnel;
};

// The surface at a pixel. texCoord holds the transformed texture coordinate in
// xy, eyeOffset the eye minus the position and its length.
AvatarLegacySurface GetAvatarLegacySurface( float4 texCoord, float3 normal, float3 tangent, float3 binormal, float4 eyeOffset, float cullDirection )
{
    AvatarLegacySurface surface;

    // View and normal.
    surface.view = eyeOffset.xyz / eyeOffset.w;
    float3 texNormal = DecodeAvatarNormal( NormalMap.Sample( GlowMapSampler, texCoord.xy ).xy, float2( 0.0175, 0.01 ) );
    surface.normal = normalize( GetBumpedNormal( texNormal, normal, tangent, binormal, cullDirection ) );

    // Diffuse, specular modulation and Fresnel.
    surface.painted = DiffuseMap.Sample( DiffuseMapSampler, texCoord.xy ).rgb;
    surface.albedo = surface.painted * MaterialDiffuseColor.rgb;
    surface.modulation = MaterialSpecularModulation + ( 1.0 - MaterialSpecularModulation ) * SpecularMap.Sample( GlowMapSampler, texCoord.xy ).r;
    surface.fresnel = pow( max( 1.0 - abs( dot( surface.normal, surface.view ) ), 0.00001 ), FresnelFactors.x ) * FresnelFactors.y;
    return surface;
}

// The two lobes at N.H: the secondary at MaterialSpecularCurve.x, scaled by its z, and the primary at its y.
float GetAvatarLegacyLobes( float NdotH )
{
    return MaterialSpecularCurve.z * pow( NdotH, MaterialSpecularCurve.x ) + pow( NdotH, MaterialSpecularCurve.y );
}

// One local light's response, as the shipped stage computes it inside its light
// loop: the light a surface returns toward the eye, given the unit vector toward
// the light and the radiance arriving from it. The lobes are not gated by N.L.
//
// Quirk of the shipped res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatar,
// kept as it falls out: MaterialSpecularCurve.x is 0 by default, so where N.H is
// 0 or less the secondary lobe is 0^0, NaN. The shipped stage writes it to a
// unorm target, which stores 0; here what the pixel writes depends on the backend.
float3 GetAvatarLegacyLight( AvatarLegacySurface surface, float3 lightDirection, float3 lightColor )
{
    float NdotH = saturate( dot( surface.normal, normalize( surface.view + lightDirection ) ) );
    float3 diffuse = surface.albedo * saturate( dot( surface.normal, lightDirection ) );
    float3 specular = surface.modulation * GetAvatarLegacyLobes( NdotH ) * ( MaterialSpecularFactors.x + MaterialSpecularFactors.y * surface.painted ) * surface.fresnel;
    return ( diffuse + specular ) * lightColor;
}

// The sun's response, as the shipped stage computes it after its light loop: a
// diffuse of saturate( 2 N.L - 0.2 ), its tier above the low one, and lobes
// with no Fresnel, cut where that diffuse is below 0.01, the multiplied part
// tinted by the albedo.
float3 GetAvatarLegacySun( AvatarLegacySurface surface, float3 sunDirection, float3 sunColor )
{
    float sun = saturate( 2.0 * dot( surface.normal, sunDirection ) - 0.2 );
    float NdotH = max( saturate( dot( surface.normal, normalize( surface.view + sunDirection ) ) ) * ( sun >= 0.01 ? 1.0 : 0.0 ), 0.00001 );
    float highlight = surface.modulation * GetAvatarLegacyLobes( NdotH );
    return surface.albedo * sunColor * ( sun + MaterialSpecularFactors.y * highlight ) + sunColor * MaterialSpecularFactors.x * highlight;
}

// The cube reflection, as the shipped stage adds it last: ReflectionMap along
// the view mirrored about the normal, through ReflectionMapTransform, weighted by
// ReflectionFactors' z and w (the latter through the modulation) and scaled by
// its x plus its y times the colour lit so far.
float3 GetAvatarLegacyReflection( AvatarLegacySurface surface, float3 color )
{
    float3 direction = mul( float4( reflect( -surface.view, surface.normal ), 1.0 ), ReflectionMapTransform ).xyz;
    float strength = saturate( ReflectionFactors.z + ReflectionFactors.w * surface.modulation );
    return ReflectionMap.Sample( GlowMapSampler, direction ).rgb * strength * ( ReflectionFactors.x + ReflectionFactors.y * color );
}

#endif // AVATARLEGACYSURFACE_FXH
