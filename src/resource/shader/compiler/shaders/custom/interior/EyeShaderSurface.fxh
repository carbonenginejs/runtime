// Not in Carbon: the material, surface and per-light response of the eye
// shader, shipped as res:/graphics/effect.dx11/managed/interior/avatar/eyeshader
// (technique Main; all three tiers share its bytecode), for its V5 space entry,
// eyeshader.fx, which owns the lights, the ambient, the reflection's weight and
// the output.
//
// Written independently, not from CCP's source. Parameter names, types, defaults
// and annotations follow the shipped effect's interface, as it requires; the
// output is checked against the shipped effect.
// The annotations' UI strings come from the shipped container's interface, as the parameter names do.
//
// The response: a diffuse along a normal whose bump is scaled by
// EyeOptions2.z, a "caustic" lobe along the bumped normal tinted by the
// specular map, and a white Blinn-Phong lobe along a normal whose bump is
// mirrored, not gated by N.L. A lower-eye mask from the world normal's y
// weakens the diffuse and takes the lobe away. EyeReflectionCube adds a
// reflection along the view mirrored about that same mirrored normal; its
// weight comes from the lights, so the entry sums it. There is no cutout, cut
// mask, glow or lookup map.
//
// With AVATAR_EYE_FAST defined, for the shipped eyeshader_fast and _fast_dxt5n, the
// lights read DiffuseMap at the texture coordinate, not the parallaxed one, and there
// is no caustic lobe and no reflection, as those stages have none.
//
// The inputs it shares with the other avatar effects are in
// AvatarMaterial.fxh. Its own inputs are declared as the shipped container
// lists them: names, types, defaults, annotations (its per-parameter table)
// and sampler names and states.

#ifndef EYESHADERSURFACE_FXH
#define EYESHADERSURFACE_FXH

#include "AvatarMaterial.fxh"

// --------------------------------------------------------------------------------------------------
// material
// --------------------------------------------------------------------------------------------------
float4 MaterialDiffuseColor < string Group = "Material"; string SasUiDescription = "The material diffuse color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 EyeOptions < string Component1 = "Reflection map intensity"; string Component2 = "Diffuse strength"; string Component3 = "Specular strength"; string Component4 = "Caustic strength"; string Group = "Eyes"; string SasUiDescription = "Options for the eye shader"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.5, 1.0, 1.1347, 2.0662 );
float4 EyeOptions2 < string Component1 = "Max Specular power"; string Component2 = "Caustic Specular power"; string Component3 = "Diffuse normal scale"; string Component4 = "unused"; string Group = "Eyes"; string SasUiDescription = "More options for the eye shader"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 500.0, 50.0, 3.6074, 0.0 );

TextureCube EyeReflectionCube <bool Tr2sRGB = true;>;

// The shipped container's sampler for EyeReflectionCube, with its name and
// states: static, anisotropic, clamped.
SamplerState ClothingReflectionCubeSampler
{
    MinFilter = Anisotropic;
    MagFilter = Linear;
    MipFilter = Linear;
    AddressU = Clamp;
    AddressV = Clamp;
    AddressW = Clamp;
};

// --------------------------------------------------------------------------------------------------
// surface
// --------------------------------------------------------------------------------------------------

// What one light, the ambient and the reflection need of a pixel.
struct EyeShaderSurface
{
    // The interpolated direction to the eye, not renormalized, so of length 1 or less.
    float3 view;
    // That direction renormalized.
    float3 unitView;
    // The bumped normal: the caustic lobe, the parallax and the ambient read it.
    float3 normal;
    // The bumped normal with the bump mirrored: the specular lobe and the reflection read it.
    float3 specularNormal;
    // The bumped normal with the bump scaled by EyeOptions2.z: the diffuse and the reflection weight read it.
    float3 diffuseNormal;
    // The ambient's albedo: DiffuseMap at the texture coordinate times MaterialDiffuseColor.
    float3 ambientColor;
    // The lights' albedo: DiffuseMap at the parallaxed texture coordinate, without MaterialDiffuseColor.
    float3 diffuseColor;
    // The caustic lobe's tint: SpecularMap raised to 2.2.
    float3 causticColor;
    // The diffuse's weight, from the lower-eye mask and EyeOptions.y.
    float diffuseWeight;
    // The specular lobe's weight, from the lower-eye mask and EyeOptions.z.
    float specularWeight;
    // The specular lobe's exponent: SpecularMap.a times EyeOptions2.x.
    float specularPower;
    // EyeReflectionCube along the view mirrored about the specular normal.
    float3 reflection;
};

// The surface at a pixel. texCoord holds the transformed texture coordinate
// in xy, eyeOffset the eye minus the position and its length.
EyeShaderSurface GetEyeShaderSurface( float4 texCoord, float3 normal, float3 tangent, float3 binormal, float4 eyeOffset, float cullDirection )
{
    EyeShaderSurface surface;

    surface.view = eyeOffset.xyz / eyeOffset.w;
    surface.unitView = normalize( surface.view );

    float3 texNormal = DecodeAvatarNormal( GetAvatarNormalMapXY( NormalMap.Sample( GlowMapSampler, texCoord.xy ) ), float2( 0.0175, 0.01 ) );
    surface.normal = normalize( GetBumpedNormal( texNormal, normal, tangent, binormal, cullDirection ) );
    surface.specularNormal = normalize( GetBumpedNormal( float3( -texNormal.xy, texNormal.z ), normal, tangent, binormal, cullDirection ) );
    surface.diffuseNormal = normalize( GetBumpedNormal( float3( texNormal.xy * EyeOptions2.z, texNormal.z ), normal, tangent, binormal, cullDirection ) );

    float4 specularMap = SpecularMap.Sample( GlowMapSampler, texCoord.xy );
    // Quirk (shipped res:/graphics/effect.dx11/managed/interior/avatar/eyeshader;
    // Carbon known defect CE-291): SpecularMap is an sRGB view, so the sampler
    // has decoded it already, and its colour is raised to 2.2 again here.
    surface.causticColor = pow( specularMap.rgb, 2.2 );

    surface.ambientColor = DiffuseMap.Sample( DiffuseMapSampler, texCoord.xy ).rgb * MaterialDiffuseColor.rgb;
#ifdef AVATAR_EYE_FAST
    surface.diffuseColor = DiffuseMap.Sample( DiffuseMapSampler, texCoord.xy ).rgb;
#else
    float2 parallax = ( 1.0 - saturate( dot( surface.normal, surface.view ) ) ) * 0.0075 * float2( dot( surface.view, normalize( tangent ) ), dot( surface.view, normalize( binormal ) ) );
    surface.diffuseColor = DiffuseMap.Sample( DiffuseMapSampler, texCoord.xy + parallax ).rgb;
#endif

    // The lower-eye mask: 1 where the interpolated world normal's y is -0.1 or
    // below, 0 where it is 0.2 or above, smooth between. It reads world y, so
    // it holds only while the character stands upright in the scene it is
    // drawn in: in space that is where CjsSpaceInterior places it, not the
    // eye's own frame.
    float lift = saturate( ( normalize( normal ).y + 0.1 ) * 3.3333333 );
    float mask = 1.0 - lift * lift * ( 3.0 - 2.0 * lift );
    surface.diffuseWeight = ( 0.5 * mask + 0.5 ) * EyeOptions.y;
    surface.specularWeight = mask * EyeOptions.z;
    surface.specularPower = specularMap.a * EyeOptions2.x;

#ifdef AVATAR_EYE_FAST
    surface.reflection = float3( 0.0, 0.0, 0.0 );
#else
    surface.reflection = EyeReflectionCube.Sample( ClothingReflectionCubeSampler, reflect( -surface.view, surface.specularNormal ) ).rgb;
#endif
    return surface;
}

// The light a surface returns toward the eye from one light, given the unit
// vector toward that light and the radiance arriving from it: the diffuse and
// the caustic lobe where the light is in front of their normals, and the white
// lobe wherever N.H is above 0, in front of the surface or behind it, N.H
// floored at 0.00001. reflectionWeight is this light's share of the
// reflection's weight, before the light's shadow: EyeOptions.y times the
// diffuse's N.L, without the mask or the light's colour.
float3 GetEyeShaderLight( EyeShaderSurface surface, float3 lightDirection, float3 lightColor, out float reflectionWeight )
{
    float NdotL = saturate( dot( surface.diffuseNormal, lightDirection ) );
#ifdef AVATAR_EYE_FAST
    float caustic = 0.0;
#else
    float caustic = min( pow( saturate( dot( surface.normal, lightDirection ) ), EyeOptions2.y ), 1.0 ) * EyeOptions.w;
#endif
    float NdotH = max( saturate( dot( surface.specularNormal, normalize( surface.unitView + lightDirection ) ) ), 0.00001 );
    float specular = surface.specularWeight * pow( NdotH, surface.specularPower );

    reflectionWeight = EyeOptions.y * NdotL;
    return ( surface.diffuseWeight * NdotL * surface.diffuseColor + caustic * surface.causticColor + specular ) * lightColor;
}

#endif // EYESHADERSURFACE_FXH
