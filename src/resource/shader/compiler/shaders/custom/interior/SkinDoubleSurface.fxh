// Not in Carbon: the material, surface and per-light response of the
// two-material single-pass skin, shipped as
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double
// (technique Main; all three tiers share its bytecode), for its V5 space entry,
// skinnedavatarbrdfsinglepassskin_double.fx, which owns the lights, the
// ambient and the output.
//
// Written independently, not from CCP's source. Parameter names, types, defaults
// and annotations follow the shipped effect's interface, as it requires; the
// output is checked against the shipped effect.
// The annotations' UI strings come from the shipped container's interface, as the parameter names do.
//
// The normal map's alpha weighs the second material in. At 0.5 or below a
// pixel takes the skin response: a Beckmann distribution with a Schlick
// Fresnel at 0.028 over a diffuse that wraps light past the terminator, more
// in red. Above 0.5 it takes two Blinn-Phong (N.H) lobes weighted by FresnelLookupMap,
// whose row is the material's library ID. Wrinkle maps bend the normal and
// shade the albedo by three zone masks; MaterialCutoutColor paints over the
// diffuse and flattens the normal where DiffuseMap.a reaches it.
//
// The inputs and computations it shares with the single-material skin are in
// AvatarMaterial.fxh, AvatarCutoutGlow.fxh and SkinSurface.fxh. Its own inputs are declared as the shipped container lists
// them: names, types, defaults and annotations (its per-parameter table).

#ifndef SKINDOUBLESURFACE_FXH
#define SKINDOUBLESURFACE_FXH

#include "SkinSurface.fxh"

// --------------------------------------------------------------------------------------------------
// material
// --------------------------------------------------------------------------------------------------
float4 MaterialSpecularCurve < string Component1 = "Secondary Highlight Specular Power"; string Component2 = "Primary Highlight Specular Power"; string Component3 = "Secondary Highlight intensity"; string Component4 = "Specular power for black"; string Group = "Material"; string SasUiDescription = "( Secondary Highlight Specular Power, Primary Highlight Specular Power, Secondary Highlight intensity, Specular Power Gamma )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 50.0, 0.0, 0.0 );
float4 MaterialLibraryID < string Component1 = "ID"; string Group = "Material"; string SasUiDescription = "( ID from Material Library, unused, unused, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 0.0, 0.0 );
float4 Material2SpecularFactors < string Component1 = "Additive Factor"; string Component2 = "Mult Factor"; string Group = "Material2"; string SasUiDescription = "( Add factor, Mult factor, unused, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.5, 1.0, 0.0, 0.0 );
float4 Material2SpecularCurve < string Component1 = "Specular1 Power"; string Component2 = "Specular2 Power"; string Component3 = "Specular1/Specular2 Ratio"; string Group = "Material2"; string SasUiDescription = "( Specular1 Power, Specular2 Power, Specular1/Specular2 ratio, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 5.0, 20.0, 1.0, 0.0 );
float4 Material2SpecularColor < string Group = "Material2"; string SasUiDescription = "The specular color"; bool SasUiVisible = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 Material2LibraryID < string Component1 = "ID"; string Group = "Material2"; string SasUiDescription = "( ID from Material Library, unused, unused, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 0.0, 0.0 );
// Read by the Shadow technique only, its alpha.
float4 MaterialDiffuseColor < string Group = "Material"; string SasUiDescription = "The material diffuse color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );

Texture2D FresnelLookupMap <bool SasUiVisible = true;>;

// --------------------------------------------------------------------------------------------------
// surface
// --------------------------------------------------------------------------------------------------

// What one light needs of a pixel.
struct SkinDoubleSurface
{
    // The albedo, after the cutout colour and the wrinkles.
    float3 albedo;
    // The specular colour: the material's, times SpecularMap, less the cutout.
    float3 specularColor;
    // The gloss, from SpecularMap.a; the environment reflection reads it (SkinReflection.fxh).
    float gloss;
    // The shading normal.
    float3 normal;
    // A second normal, the geometric normal counted twice; only the wrap uses it.
    float3 scatterNormal;
    // The interpolated direction to the eye, and it normalized.
    float3 view;
    float3 viewDirection;
    // The second material's weight, the normal map's alpha.
    float material2;
    // The materials' specular factors, curves and the two exponents chosen from them.
    float2 lobeFactors;
    float3 lobeCurve;
    float exponent1;
    float exponent2;
    // How far the diffuse wraps, and its extra reach in red.
    float wrap;
    float wrapRed;
    // FresnelLookupMap's weights of the Blinn-Phong lobes: one scalar, one tinted by the albedo.
    float fresnel;
    float3 fresnelTint;
    // The glow, from SpecularMap.a against SkinGlowThreshold.
    float glow;
    // DiffuseMap.a, which the clip reads.
    float baseAlpha;
};

// The surface at a pixel. texCoord holds the two transformed texture
// coordinates, eyeOffset the eye minus the position and its length.
SkinDoubleSurface GetSkinDoubleSurface( float4 texCoord, float3 normal, float3 tangent, float3 binormal, float4 eyeOffset, float cullDirection )
{
    SkinDoubleSurface surface;

    float4 normalMap = NormalMap.Sample( GlowMapSampler, texCoord.xy );
    float m = GetAvatarNormalMapWeight( normalMap );
    surface.material2 = m;
    surface.lobeFactors = lerp( MaterialSpecularFactors.xy, Material2SpecularFactors.xy, m );
    surface.lobeCurve = lerp( MaterialSpecularCurve.xyz, Material2SpecularCurve.xyz, m );
    float3 materialSpecular = lerp( MaterialSpecularColor.rgb, Material2SpecularColor.rgb, m );
    float materialRow = m < 0.85 ? MaterialLibraryID.x : Material2LibraryID.x;
    surface.view = eyeOffset.xyz / eyeOffset.w;

    SkinWrinkles wrinkles = GetSkinWrinkles( texCoord.xy );
    float4 diffuse = DiffuseMap.Sample( DiffuseMapSampler, texCoord.xy );
    surface.baseAlpha = diffuse.a;
    float cutout = GetMaterialCutout( diffuse.a );

    float3 texNormal = GetSkinTangentNormal( GetAvatarNormalMapXY( normalMap ), wrinkles, cutout );
    float3 perturbed = GetBumpedNormal( texNormal, normal, tangent, binormal, cullDirection );
    surface.normal = normalize( perturbed );
    surface.scatterNormal = normalize( perturbed + texNormal.z * normalize( normal ) );

    float2 fresnelLookup = FresnelLookupMap.Sample( DiffuseScatterSampler, float2( abs( dot( surface.view, surface.normal ) ), materialRow * 0.03125 + 0.015625 ) ).xy;

    surface.albedo = GetSkinAlbedo( diffuse.rgb, cutout, wrinkles );

    float4 specularMap = SpecularMap.Sample( GlowMapSampler, texCoord.xy );
    surface.specularColor = materialSpecular * ( ( 1.0 - cutout ) * specularMap.rgb );
    float gloss = GetMaterialGloss( specularMap.a );
    surface.gloss = gloss;
    surface.glow = GetMaterialGlow( specularMap.a );

    if( m < 0.5 )
    {
        surface.exponent1 = 0.75 * ( 1.0 - gloss );
        surface.exponent2 = surface.exponent1;
    }
    else
    {
        surface.exponent1 = lerp( 1.0, surface.lobeCurve.x, gloss );
        surface.exponent2 = lerp( 1.0, surface.lobeCurve.y, gloss );
    }
    surface.wrap = 0.5 * ( 1.0 - m );
    surface.wrapRed = 0.04 * ( 1.0 - m );
    surface.viewDirection = normalize( surface.view );
    surface.fresnel = fresnelLookup.x * surface.lobeFactors.x;
    surface.fresnelTint = surface.lobeFactors.y * surface.albedo * fresnelLookup.y;
    return surface;
}

// The specular a surface returns toward the eye from one light, given the unit
// vector toward that light and the radiance arriving from it: the skin response
// (second material at 0.5 or below; the exponents above pick by "below 0.5", so
// at exactly 0.5 the skin takes the curve's exponent, as shipped) or the
// Blinn-Phong one.
float3 GetSkinDoubleSpecularLight( SkinDoubleSurface surface, float3 lightDirection, float3 lightColor )
{
    float NdotL = saturate( dot( surface.normal, lightDirection ) );

    float3 specular;
    if( surface.material2 <= 0.5 )
    {
        float3 light = normalize( lightDirection );
        float cosLight = dot( surface.normal, light );
        float3 halfway = light + surface.viewDirection;
        float3 H = normalize( halfway );
        float cosHalf = dot( surface.normal, H );
        float tanHalf = tan( acos( cosHalf ) );
        float roughSq = surface.exponent1 * surface.exponent1;
        float cosHalf2 = cosHalf * cosHalf;
        float beckmannTerm = 1.0 / ( roughSq * ( cosHalf2 * cosHalf2 ) ) * exp( -( tanHalf * tanHalf ) / roughSq );
        float f = 1.0 - dot( surface.viewDirection, H );
        float f2 = f * f;
        float f5 = f * ( f2 * f2 );
        float fresnel = ( 1.0 - f5 ) * 0.028 + f5;
        float response = max( beckmannTerm * fresnel / max( dot( halfway, halfway ), 0.2 ), 0.0 ) * cosLight;
        response = cosLight > 0.0 ? response : 0.0;
        specular = surface.specularColor * response * surface.lobeFactors.y;
    }
    else
    {
        float3 H = normalize( surface.view + lightDirection );
        float NdotH = max( saturate( dot( surface.normal, H ) ), 0.00001 );
        float lobeSum = NdotL * ( surface.lobeCurve.z * pow( NdotH, surface.exponent1 ) + pow( NdotH, surface.exponent2 ) );
        specular = surface.specularColor * ( lobeSum * surface.fresnelTint + surface.fresnel * lobeSum );
    }

    return lightColor * specular;
}

// The wrapped diffuse a surface returns toward the eye from one light, given the
// unit vector toward that light and the radiance arriving from it. The light it
// returns is this plus GetSkinDoubleSpecularLight's.
float3 GetSkinDoubleDiffuseLight( SkinDoubleSurface surface, float3 lightDirection, float3 lightColor )
{
    float NdotL = saturate( dot( surface.normal, lightDirection ) );
    float wrapNdotL = dot( surface.scatterNormal, lightDirection );
    float3 scattered = saturate( ( wrapNdotL + float3( surface.wrapRed, 0.0, 0.0 ) ) / float3( 1.0 + surface.wrapRed, 1.0, 1.0 ) );
    float3 diffuse = surface.albedo * lerp( NdotL.xxx, scattered, surface.wrap );

    return diffuse * lightColor;
}

#endif // SKINDOUBLESURFACE_FXH
