// Not in Carbon: the surface and per-light response of the single-material
// single-pass skin, shipped as
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_single
// (technique Main; all three tiers share its bytecode), for its V5 space entry,
// skinnedavatarbrdfsinglepassskin_single.fx, which owns the lights, the
// ambient and the output.
//
// Written independently, not from CCP's source. Parameter names, types, defaults
// and annotations follow the shipped effect's interface, as it requires; the
// output is checked against the shipped effect.
//
// The skin response: a Beckmann distribution read from BeckmannLookup, with a
// Schlick Fresnel at 0.028, over a diffuse that wraps light past the
// terminator, more in red. Wrinkle maps bend the normal and shade the albedo by
// three zone masks; MaterialCutoutColor paints over the diffuse and flattens
// the normal where DiffuseMap.a reaches it.
//
// Its material inputs and normals are in AvatarMaterial.fxh, shared by every
// avatar entry; its cut-mask alpha, cutout, gloss and glow in
// AvatarCutoutGlow.fxh, shared with the other skin and the linear BRDF; its
// wrinkles and albedo in SkinSurface.fxh, shared with the two-material skin. BeckmannLookup is
// declared as the shipped container lists it.

#ifndef SKINSINGLESURFACE_FXH
#define SKINSINGLESURFACE_FXH

#include "SkinSurface.fxh"

Texture2D BeckmannLookup;

// --------------------------------------------------------------------------------------------------
// surface
// --------------------------------------------------------------------------------------------------

// What one light needs of a pixel.
struct SkinSingleSurface
{
    // The albedo, after the cutout colour and the wrinkles.
    float3 albedo;
    // The specular colour: SpecularMap less the cutout, times MaterialSpecularColor's blue.
    float3 specularColor;
    // The gloss, from SpecularMap.a; the environment reflection reads it (SkinReflection.fxh).
    float gloss;
    // The shading normal.
    float3 normal;
    // A second normal, the geometric normal counted twice; only the wrap uses it.
    float3 scatterNormal;
    // The unit direction to the eye.
    float3 viewDirection;
    // BeckmannLookup's v coordinate, from the gloss.
    float beckmannV;
    // The glow, from SpecularMap.a against SkinGlowThreshold.
    float glow;
    // DiffuseMap.a, which the clip reads.
    float baseAlpha;
};

// The surface at a pixel. texCoord holds the two transformed texture
// coordinates, eyeOffset the eye minus the position and its length.
SkinSingleSurface GetSkinSingleSurface( float4 texCoord, float3 normal, float3 tangent, float3 binormal, float4 eyeOffset, float cullDirection )
{
    SkinSingleSurface surface;

    float2 normalMap = GetAvatarNormalMapXY( NormalMap.Sample( GlowMapSampler, texCoord.xy ) );
    SkinWrinkles wrinkles = GetSkinWrinkles( texCoord.xy );
    float4 diffuse = DiffuseMap.Sample( DiffuseMapSampler, texCoord.xy );
    surface.baseAlpha = diffuse.a;
    float cutout = GetMaterialCutout( diffuse.a );

    float3 texNormal = GetSkinTangentNormal( normalMap, wrinkles, cutout );
    float3 perturbed = GetBumpedNormal( texNormal, normal, tangent, binormal, cullDirection );
    surface.normal = normalize( perturbed );
    surface.scatterNormal = normalize( perturbed + texNormal.z * normalize( normal ) );

    surface.albedo = GetSkinAlbedo( diffuse.rgb, cutout, wrinkles );

    float4 specularMap = SpecularMap.Sample( GlowMapSampler, texCoord.xy );
    // The shipped stage reads only MaterialSpecularColor's blue component, as the specular strength.
    surface.specularColor = ( 1.0 - cutout ) * specularMap.rgb * MaterialSpecularColor.z;
    float gloss = GetMaterialGloss( specularMap.a );
    surface.gloss = gloss;
    surface.beckmannV = 0.75 * ( 1.0 - gloss );
    surface.glow = GetMaterialGlow( specularMap.a );

    surface.viewDirection = normalize( eyeOffset.xyz / eyeOffset.w );
    return surface;
}

// The specular a surface returns toward the eye from one light, given the unit
// vector toward that light and the radiance arriving from it: the Beckmann
// lobe where the light is in front of the shading normal.
float3 GetSkinSingleSpecularLight( SkinSingleSurface surface, float3 lightDirection, float3 lightColor )
{
    float3 light = normalize( lightDirection );
    float cosLight = dot( surface.normal, light );
    float response = 0.0;
    if( cosLight > 0.0 )
    {
        float3 halfway = light + surface.viewDirection;
        float3 H = normalize( halfway );
        float cosHalf = dot( surface.normal, H );
        float beckmann = pow( 2.0 * BeckmannLookup.SampleGrad( DiffuseScatterSampler, float2( cosHalf, surface.beckmannV ), float2( 0.0, 0.0 ), float2( 0.0, 0.0 ) ).r, 10.0 );
        float f = 1.0 - dot( surface.viewDirection, H );
        float f2 = f * f;
        float f5 = f * ( f2 * f2 );
        float fresnel = ( 1.0 - f5 ) * 0.028 + f5;
        response = max( beckmann * fresnel / max( dot( halfway, halfway ), 0.2 ), 0.0 ) * cosLight;
    }
    float3 specular = surface.specularColor * response * MaterialSpecularFactors.y;

    return lightColor * specular;
}

// The diffuse a surface returns toward the eye from one light, given the unit
// vector toward that light and the radiance arriving from it: half the light
// along the shading normal and half wrapped past the terminator along the
// scatter normal (red reaching 0.04 further). The light it returns is this
// plus GetSkinSingleSpecularLight's.
float3 GetSkinSingleDiffuseLight( SkinSingleSurface surface, float3 lightDirection, float3 lightColor )
{
    float NdotL = saturate( dot( surface.normal, lightDirection ) );
    float wrapNdotL = dot( surface.scatterNormal, lightDirection );
    float3 scattered = saturate( ( wrapNdotL + float3( 0.04, 0.0, 0.0 ) ) / float3( 1.04, 1.0, 1.0 ) );
    float3 diffuse = surface.albedo * lerp( NdotL.xxx, scattered, 0.5 );

    return diffuse * lightColor;
}

#endif // SKINSINGLESURFACE_FXH
