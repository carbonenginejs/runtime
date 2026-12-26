// Not in Carbon: the material, surface, per-light response and cube reflection
// of the full glass body, shipped as the lit pass (Main pass 1) of
// res:/graphics/effect.dx11/managed/interior/avatar/glassshader (all three
// tiers share its bytecode), and alike in glassshader_dxt5n but for the normal
// fetch and in glassshadercellcube but for the reflection fetch, for their V5
// space entries. An entry fetches the normal map and the reflection, and owns
// the lights, the ambient and the output (GlassShaderSpace.fxh).
//
// Written independently, not from CCP's source. Parameter names, types, defaults
// and annotations follow the shipped effect's interface, as it requires; the
// output is checked against the shipped effect.
// The annotations' UI strings come from the shipped container's interface, as the parameter names do.
//
// The response: a Lambert diffuse and one white Blinn-Phong lobe, the lobe not
// gated by N.L, N.H floored at 0.00001. Beside the lights the surface always
// adds a Fresnel term tinted by the specular map, and a cube reflection with
// its own Fresnel, mip and colour. The glow map is read at the texture
// coordinate before TransformUV0. MaterialCutoutColor paints only the
// transmission tint (GlassShaderStages.fxh); the lit colour takes DiffuseMap
// as sampled.
//
// The inputs it shares with the other avatar effects are in AvatarMaterial.fxh,
// whose every declaration the full glass containers list alike. Its own
// inputs are declared as those containers list them: names, types, defaults,
// annotations, and sampler names and states. The reflection cube is the
// entry's, as glassshadercellcube has two in its place.

#ifndef GLASS_SHADER_SURFACE_FXH
#define GLASS_SHADER_SURFACE_FXH

#include "AvatarMaterial.fxh"

// --------------------------------------------------------------------------------------------------
// material
// --------------------------------------------------------------------------------------------------
float4 MaterialDiffuseColor < string Group = "Material"; string SasUiDescription = "The material diffuse color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 MaterialCutoutColor < string Group = "Material"; string SasUiDescription = "The diffuse alpha fade out color"; bool SasUiVisible = true; string UIWidget = "Color"; > = float4( 0.0, 0.0, 0.0, 0.0 );
float4 MaterialCubeReflection < string Component1 = "Cube Reflection Intensity"; string Component2 = "Cube Reflection Fresnel Power"; string Component3 = "Gamma (do nothing = 1.0)"; string Group = "Material"; string SasUiDescription = "( -, Use specmap, Mipmap bias, - )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 1.0, 0.0 );
float4 MaterialCubeReflectionControl < string Component1 = "Use specmap"; string Component2 = "Mipmap bias"; string Component3 = "Specalpha mipmap bias scale"; string Group = "Material"; string SasUiDescription = ""; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 0.0, 0.0 );
float4 MaterialCubeReflectionColor < string Group = "Material"; string SasUiDescription = "The cube reflection color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
// x, "Reflection map intensity", is not read by the full body: the reflection takes MaterialCubeReflection.x.
float4 GlassOptions < string Component1 = "Reflection map intensity"; string Component2 = "Diffuse strength"; string Component3 = "Specular strength"; string Component4 = "Max Specular power"; string Group = "Glass"; string SasUiDescription = "Options for the glass shader"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.5, 1.0, 1.0, 500.0 );
float4 GlassOptions2 < string Component1 = "Fresnel intensity"; string Component2 = "Fresnel exp power"; string Component3 = "Glow scale"; string Group = "Glass"; string SasUiDescription = "Options for the glass shader"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 1.0, 0.0, 0.0 );
float4 GlowColor < string Group = "Glass"; string SasUiDescription = "Color for glow map"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
// The shipped containers flag it sRGB in pass 0's stage and not in pass 1's.
// Carbon's parameter takes its flag from the first constant of the name
// (Tr2Shader::GetConstant, Tr2Shader.cpp:68-87; Tr2Vector4Parameter.cpp:344-350)
// and writes its one value to every stage (Tr2Vector4Parameter.cpp:29-47), so
// both passes receive the decoded value. Declared once, sRGB; our compiler, as
// Carbon's, keeps the flag in the first stage only (the CE-285 pattern), as
// the shipped container has it.
float4 GlassTransparencyColor < string Group = "Glass"; string SasUiDescription = "Glass Transparency Color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 GlassTransparencyOptions < string Component1 = "Diffuse map mix-in"; string Group = "Glass"; string SasUiDescription = "Glass Transparency Options"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 0.0, 0.0 );

Texture2D GlowMap <bool SasUiVisible = true; bool Tr2sRGB = true;>;

// The shipped containers' sampler for the reflection cube(s), with its name and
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

// What one light, the ambient, the reflection and the alpha need of a pixel.
struct GlassShaderSurface
{
    // The interpolated direction to the eye, not renormalized, so of length 1 or less.
    float3 view;
    // That direction renormalized.
    float3 unitView;
    // The shading normal.
    float3 normal;
    // DiffuseMap as sampled; the lit colour reads its colour, the tint and the alpha all of it.
    float4 diffuseMap;
    // The ambient's weight: DiffuseMap times MaterialDiffuseColor.
    float3 ambientColor;
    // The lights' diffuse weight: that times GlassOptions.y.
    float3 diffuseColor;
    // The lobe's exponent: SpecularMap.a times GlassOptions.w.
    float specularPower;
    // GlowMap at the untransformed texture coordinate, in GlowColor, scaled by GlassOptions2.z.
    float3 glow;
    // The Fresnel term the specular map tints: its colour raised to 2.2, times
    // GlassOptions2.x and ( 1 - E.N ) raised to GlassOptions2.y.
    float3 fresnelColor;
    // The direction and mip the entry reads its reflection at.
    float3 reflectionDirection;
    float reflectionMip;
    // The reflection's Fresnel: ( 1 - E.N ) raised to MaterialCubeReflection.y, times MaterialCubeReflection.x.
    float reflectionFresnel;
    // The reflection's mask: from 1 toward the specular map's colour by MaterialCubeReflectionControl.x.
    float3 reflectionMask;
};

// The surface at a pixel. texCoord holds the transformed texture coordinate
// in xy, normalMap the normal map's two channels the effect reads, eyeOffset
// the eye minus the position and its length.
GlassShaderSurface GetGlassShaderSurface( float4 texCoord, float2 normalMap, float3 normal, float3 tangent, float3 binormal, float4 eyeOffset, float cullDirection )
{
    GlassShaderSurface surface;

    surface.view = eyeOffset.xyz / eyeOffset.w;
    surface.unitView = normalize( surface.view );
    float3 texNormal = DecodeAvatarNormal( normalMap, float2( -0.002, -0.002 ) );
    surface.normal = normalize( GetBumpedNormal( texNormal, normal, tangent, binormal, cullDirection ) );

    surface.diffuseMap = DiffuseMap.Sample( DiffuseMapSampler, texCoord.xy );
    surface.ambientColor = surface.diffuseMap.rgb * MaterialDiffuseColor.rgb;
    surface.diffuseColor = surface.ambientColor * GlassOptions.y;

    float4 specularMap = SpecularMap.Sample( GlowMapSampler, texCoord.xy );
    // Quirk (shipped res:/graphics/effect.dx11/managed/interior/avatar/glassshader;
    // Carbon known defect CE-291): SpecularMap is an sRGB view, so the sampler
    // has decoded it already, and its colour is raised to 2.2 again here.
    float3 specularColor = pow( specularMap.rgb, 2.2 );
    surface.specularPower = specularMap.a * GlassOptions.w;

    // The glow map is read where the texture coordinate was before TransformUV0.
    float2 untransformed = ( texCoord.xy - TransformUV0.xy ) / ( TransformUV0.zw - TransformUV0.xy );
    surface.glow = GlassOptions2.z * GlowColor.rgb * GlowMap.Sample( GlowMapSampler, untransformed ).rgb;

    float fresnel = 1.0 - saturate( dot( surface.view, surface.normal ) );
    surface.fresnelColor = specularColor * GlassOptions2.x * pow( fresnel, GlassOptions2.y );

    surface.reflectionDirection = reflect( -surface.unitView, surface.normal );
    surface.reflectionMip = trunc( MaterialCubeReflectionControl.z * ( 1.0 - specularMap.a ) + MaterialCubeReflectionControl.y );
    // Quirk (shipped res:/graphics/effect.dx11/managed/interior/avatar/glassshader;
    // Carbon known defect CE-292): MaterialCubeReflection.y is 0 by default, so
    // where the pixel faces the eye exactly the Fresnel is 0^0, NaN, which the
    // shipped stage's saturate writes black. Here what the pixel writes there
    // depends on the backend: neither WGSL nor GLSL ES defines pow( 0, 0 ).
    surface.reflectionFresnel = pow( fresnel, MaterialCubeReflection.y ) * MaterialCubeReflection.x;
    surface.reflectionMask = lerp( float3( 1.0, 1.0, 1.0 ), specularColor, MaterialCubeReflectionControl.x );
    return surface;
}

// The light a surface returns toward the eye from one light, given the unit
// vector toward that light and the radiance arriving from it: the diffuse
// where the light is in front, and the white lobe, scaled by GlassOptions.z
// and the highlight gain, in front of the surface or behind it.
// Departure: the highlight gain, which the interior sets (1 as shipped).
float3 GetGlassShaderLight( GlassShaderSurface surface, float3 lightDirection, float3 lightColor, float highlightGain )
{
    float NdotL = saturate( dot( surface.normal, lightDirection ) );
    float NdotH = max( saturate( dot( surface.normal, normalize( surface.unitView + lightDirection ) ) ), 0.00001 );
    return ( NdotL * surface.diffuseColor + GlassOptions.z * highlightGain * pow( NdotH, surface.specularPower ) ) * lightColor;
}

// The reflection an entry read at the surface's direction and mip, raised to
// MaterialCubeReflection.z, weighted by its Fresnel and colour, and masked. It
// reads no light, and is always added, as shipped.
float3 GetGlassShaderReflection( GlassShaderSurface surface, float3 reflection )
{
    return surface.reflectionMask * pow( reflection, MaterialCubeReflection.z ) * ( surface.reflectionFresnel * MaterialCubeReflectionColor.rgb );
}

#endif // GLASS_SHADER_SURFACE_FXH
