// Not in Carbon: the material, surface, per-light response and cube reflection
// of the linear avatar BRDF, shipped as
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdflinear
// (technique Main; all three tiers share its bytecode), for its V5 space entry,
// skinnedavatarbrdflinear.fx, which owns the lights, the ambient and the output.
// With AVATAR_LINEAR_DOUBLE defined it is the two-material variant shipped as
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfdoublelinear
// (all three tiers alike), for skinnedavatarbrdfdoublelinear.fx: NormalMap.a
// blends the Material and Material2 inputs, the normal takes the ( 0.0175, 0.01 )
// bias, and MaterialDiffuseColor's alpha scales the clip's alpha.
// With AVATAR_LINEAR_DXT5N defined, for the _dxt5n variants, NormalMap holds the
// normal in its alpha and green and the material weight in its red.
// The _fast variants differ from their base only in the interior's ambient, spot
// cone, spot shadows and output curve, which the V5 entry replaces, so they take
// their base's entry.
//
// Written independently, not from CCP's source. Parameter names, types, defaults
// and annotations follow the shipped effect's interface, as it requires; the
// output is checked against the shipped effect.
// The annotations' UI strings come from the shipped container's interface, as the parameter names do.
//
// The response: a diffuse read from ColorNdotLLookupMap along the signed N.L,
// so light behind the surface still reaches it through the map, and two Blinn-Phong
// lobes, both weighted by FresnelLookupMap; both maps take their row from the
// material's library ID. ClothingReflectionCube adds a reflection with its
// own Fresnel and mip. MaterialCutoutColor paints over the diffuse and takes
// the specular away where DiffuseMap.a reaches it; it leaves the normal alone.
//
// The inputs and computations it shares with the skins are in
// AvatarMaterial.fxh and AvatarCutoutGlow.fxh. Its own inputs are declared as the shipped container
// lists them: names, types, defaults, annotations (its per-parameter table)
// and sampler names and states.

#ifndef AVATARLINEARSURFACE_FXH
#define AVATARLINEARSURFACE_FXH

#include "AvatarCutoutGlow.fxh"

// --------------------------------------------------------------------------------------------------
// material
// --------------------------------------------------------------------------------------------------
float4 MaterialDiffuseColor < string Group = "Material"; string SasUiDescription = "The material diffuse color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 MaterialSpecularCurve < string Component1 = "Secondary Highlight Specular Power"; string Component2 = "Primary Highlight Specular Power"; string Component3 = "Secondary Highlight intensity"; string Component4 = "Specular power for black"; string Group = "Material"; string SasUiDescription = "( Secondary Highlight Specular Power, Primary Highlight Specular Power, Secondary Highlight intensity, Specular Power Gamma )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 50.0, 0.0, 0.0 );
float4 MaterialSpecularFactors < string Component1 = "Additive specular"; string Component2 = "Multiplied specular"; string Component3 = "Specular alpha Gamma (do nothing = 0.0)"; string Group = "Material"; string SasUiDescription = "( Add factor, Mult factor, Specular Alpha Gamma, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 1.0, 0.0, 0.0, 0.0 );
float4 MaterialLibraryID < string Component1 = "ID"; string Group = "Material"; string SasUiDescription = "( ID from Material Library, unused, unused, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 0.0, 0.0 );
float4 MaterialCubeReflection < string Component1 = "Cube Reflection Intensity"; string Component2 = "Cube Reflection Fresnel Power"; string Component3 = "Gamma (do nothing = 1.0)"; string Group = "Material"; string SasUiDescription = "( -, Use specmap, Mipmap bias, - )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 1.0, 0.0 );
float4 MaterialCubeReflectionControl < string Component1 = "Use specmap"; string Component2 = "Mipmap bias"; string Component3 = "Specalpha mipmap bias scale"; string Group = "Material"; string SasUiDescription = ""; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 0.0, 0.0 );
float4 MaterialCubeReflectionColor < string Group = "Material"; string SasUiDescription = "The cube reflection color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );

TextureCube ClothingReflectionCube <bool Tr2sRGB = true;>;
Texture2D FresnelLookupMap <bool SasUiVisible = true;>;
Texture2D ColorNdotLLookupMap <bool SasUiVisible = true;>;

#ifdef AVATAR_LINEAR_DOUBLE
// The second material.
// Quirk (res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfdoublelinear.sm_depth; Carbon known defect CE-500):
// Material2DiffuseColor and Material2SpecularColor are not flagged sRGB where the first material's are, so the blend
// mixes a decoded colour with an undecoded one; shipped values are tuned to it.
float4 Material2CubeReflection < string Component1 = "Cube Reflection Intensity"; string Component2 = "Cube Reflection Fresnel Power"; string Component3 = "Gamma"; string Group = "Material"; string SasUiDescription = "( -, Use specmap, Mipmap bias, - )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 1.0, 0.0 );
float4 Material2CubeReflectionControl < string Component1 = "Use specmap"; string Component2 = "Mipmap bias"; string Component3 = "Specalpha mipmap bias scale"; string Group = "Material"; string SasUiDescription = ""; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 0.0, 0.0 );
float4 Material2CubeReflectionColor < string Group = "Material"; string SasUiDescription = "The cube reflection color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 Material2DiffuseColor < string group = "Material2"; string sasuidescription = "The diffuse color"; bool sasuivisible = true; string uiwidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 Material2SpecularFactors < string Component1 = "Additive Factor"; string Component2 = "Mult Factor"; string Group = "Material2"; string SasUiDescription = "( Add factor, Mult factor, unused, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.5, 1.0, 0.0, 0.0 );
float4 Material2SpecularCurve < string Component1 = "Specular1 Power"; string Component2 = "Specular2 Power"; string Component3 = "Specular1/Specular2 Ratio"; string Group = "Material2"; string SasUiDescription = "( Specular1 Power, Specular2 Power, Specular1/Specular2 ratio, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 5.0, 20.0, 1.0, 0.0 );
float4 Material2SpecularColor < string Group = "Material2"; string SasUiDescription = "The specular color"; bool SasUiVisible = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 Material2LibraryID < string Component1 = "ID"; string Group = "Material2"; string SasUiDescription = "( ID from Material Library, unused, unused, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 0.0, 0.0 );
#endif

SamplerState ClothingReflectionCubeSampler
{
    MinFilter = Anisotropic;
    MagFilter = Linear;
    MipFilter = Linear;
    AddressU = Clamp;
    AddressV = Clamp;
    AddressW = Clamp;
};

// The material inputs at a pixel: Material's, or with AVATAR_LINEAR_DOUBLE the two
// materials blended by NormalMap.a, the library and the reflection switching to
// Material2's from 0.85 up.
struct AvatarLinearMaterial
{
    float4 diffuseColor;
    float3 specularFactors;
    float4 specularCurve;
    float3 specularColor;
    float libraryID;
    float3 cubeReflection;
    float3 cubeReflectionControl;
    float3 cubeReflectionColor;
};

// The diffuse colour alone, which Depth reads for its clip without the rest of the material.
float4 GetAvatarLinearDiffuseColor( float weight )
{
#ifdef AVATAR_LINEAR_DOUBLE
    return lerp( MaterialDiffuseColor, Material2DiffuseColor, weight );
#else
    return MaterialDiffuseColor;
#endif
}

AvatarLinearMaterial GetAvatarLinearMaterial( float weight )
{
    AvatarLinearMaterial material;
    material.diffuseColor = GetAvatarLinearDiffuseColor( weight );
#ifdef AVATAR_LINEAR_DOUBLE
    material.specularFactors = lerp( MaterialSpecularFactors.xyz, Material2SpecularFactors.xyz, weight );
    material.specularCurve = lerp( MaterialSpecularCurve, Material2SpecularCurve, weight );
    material.specularColor = lerp( MaterialSpecularColor.rgb, Material2SpecularColor.rgb, weight );
    bool second = weight >= 0.85;
    material.libraryID = second ? Material2LibraryID.x : MaterialLibraryID.x;
    material.cubeReflection = second ? Material2CubeReflection.xyz : MaterialCubeReflection.xyz;
    material.cubeReflectionControl = second ? Material2CubeReflectionControl.xyz : MaterialCubeReflectionControl.xyz;
    material.cubeReflectionColor = second ? Material2CubeReflectionColor.rgb : MaterialCubeReflectionColor.rgb;
#else
    material.specularFactors = MaterialSpecularFactors.xyz;
    material.specularCurve = MaterialSpecularCurve;
    material.specularColor = MaterialSpecularColor.rgb;
    material.libraryID = MaterialLibraryID.x;
    material.cubeReflection = MaterialCubeReflection.xyz;
    material.cubeReflectionControl = MaterialCubeReflectionControl.xyz;
    material.cubeReflectionColor = MaterialCubeReflectionColor.rgb;
#endif
    return material;
}

// The two-material weight from a NormalMap sample: its alpha, or its red for the
// _dxt5n variants.
float GetAvatarLinearMaterialWeight( float4 normalMap )
{
#ifdef AVATAR_LINEAR_DXT5N
    return normalMap.x;
#else
    return normalMap.w;
#endif
}

// The tangent-space normal from a NormalMap sample, with the variant's channels and bias.
float3 DecodeAvatarLinearNormal( float4 normalMap )
{
#ifdef AVATAR_LINEAR_DXT5N
    float2 xy = normalMap.wy;
#else
    float2 xy = normalMap.xy;
#endif
#ifdef AVATAR_LINEAR_DOUBLE
    return DecodeAvatarNormal( xy, float2( 0.0175, 0.01 ) );
#else
    return DecodeAvatarNormal( xy, float2( -0.002, -0.002 ) );
#endif
}

// The alpha the cut mask combines with: DiffuseMap.a, times the blended diffuse
// colour's alpha for the two-material variant.
float GetAvatarLinearBaseAlpha( float diffuseAlpha, float4 diffuseColor )
{
#ifdef AVATAR_LINEAR_DOUBLE
    return diffuseAlpha * diffuseColor.a;
#else
    return diffuseAlpha;
#endif
}

// --------------------------------------------------------------------------------------------------
// surface
// --------------------------------------------------------------------------------------------------

// What one light and the reflection need of a pixel.
struct AvatarLinearSurface
{
    // The interpolated direction to the eye, not renormalized, so of length 1 or less.
    float3 view;
    // The shading normal.
    float3 normal;
    // view . normal, signed.
    float NdotV;
    // The row both lookup maps are read at, from MaterialLibraryID.
    float lookupRow;
    // The albedo: DiffuseMap painted over by the cutout colour, times MaterialDiffuseColor.
    float3 albedo;
    // The diffuse weight: the albedo times FresnelLookupMap's blue.
    float3 diffuseColor;
    // SpecularMap less the cutout; the specular colour and the reflection mask start from it.
    float3 specularMap;
    // The specular colour: that times MaterialSpecularColor.
    float3 specularColor;
    // The lobes' weight: FresnelLookupMap's red times the additive factor, plus its green times the
    // multiplied factor, tinted by the albedo before MaterialDiffuseColor.
    float3 specularWeight;
    // The gloss raised to MaterialSpecularFactors.z + 1; the exponents and the reflection's mip follow it.
    float gloss;
    // The primary and secondary lobes' exponents.
    float primaryPower;
    float secondaryPower;
    // The glow, from SpecularMap.a against SkinGlowThreshold.
    float glow;
    // The alpha the clip reads (GetAvatarLinearBaseAlpha).
    float baseAlpha;
    // The secondary lobe's intensity, the material's specular curve z.
    float secondaryIntensity;
    // The material's cube reflection: intensity, Fresnel power and gamma; its control; its colour.
    float3 cubeReflection;
    float3 cubeReflectionControl;
    float3 cubeReflectionColor;
};

// The surface at a pixel. texCoord holds the two transformed texture
// coordinates, eyeOffset the eye minus the position and its length.
AvatarLinearSurface GetAvatarLinearSurface( float4 texCoord, float3 normal, float3 tangent, float3 binormal, float4 eyeOffset, float cullDirection )
{
    AvatarLinearSurface surface;

    surface.view = eyeOffset.xyz / eyeOffset.w;
    float4 normalMap = NormalMap.Sample( GlowMapSampler, texCoord.xy );
    AvatarLinearMaterial material = GetAvatarLinearMaterial( GetAvatarLinearMaterialWeight( normalMap ) );
    surface.normal = normalize( GetBumpedNormal( DecodeAvatarLinearNormal( normalMap ), normal, tangent, binormal, cullDirection ) );
    surface.NdotV = dot( surface.view, surface.normal );

    surface.lookupRow = material.libraryID * 0.03125 + 0.015625;
    float3 fresnel = FresnelLookupMap.Sample( DiffuseScatterSampler, float2( abs( surface.NdotV ), surface.lookupRow ) ).rgb;

    float4 diffuse = DiffuseMap.Sample( DiffuseMapSampler, texCoord.xy );
    surface.baseAlpha = GetAvatarLinearBaseAlpha( diffuse.a, material.diffuseColor );
    float cutout = GetMaterialCutout( diffuse.a );
    float3 base = lerp( diffuse.rgb, MaterialCutoutColor.rgb, cutout );
    surface.albedo = base * material.diffuseColor.rgb;

    float4 specularMap = SpecularMap.Sample( GlowMapSampler, texCoord.xy );
    surface.specularMap = ( 1.0 - cutout ) * specularMap.rgb;
    surface.specularColor = surface.specularMap * material.specularColor;
    surface.gloss = pow( GetMaterialGloss( specularMap.a ), material.specularFactors.z + 1.0 );
    float blackPower = material.specularCurve.w + 1.0;
    surface.primaryPower = lerp( blackPower, material.specularCurve.y, surface.gloss );
    surface.secondaryPower = lerp( blackPower, material.specularCurve.x, surface.gloss );
    surface.secondaryIntensity = material.specularCurve.z;

    surface.diffuseColor = surface.albedo * fresnel.b;
    surface.specularWeight = fresnel.r * material.specularFactors.x + base * fresnel.g * material.specularFactors.y;
    surface.glow = GetMaterialGlow( specularMap.a );

    surface.cubeReflection = material.cubeReflection;
    surface.cubeReflectionControl = material.cubeReflectionControl;
    surface.cubeReflectionColor = material.cubeReflectionColor;
    return surface;
}

// The light a surface returns toward the eye from one light, given the unit
// vector toward that light and the radiance arriving from it. The diffuse
// reads ColorNdotLLookupMap at the signed N.L, so a light behind the surface
// still lights it through the map's lower half; the lobes take only light in
// front.
float3 GetAvatarLinearLight( AvatarLinearSurface surface, float3 lightDirection, float3 lightColor )
{
    float NdotL = dot( surface.normal, lightDirection );
    float3 ramp = ColorNdotLLookupMap.SampleGrad( DiffuseScatterSampler, float2( NdotL * 0.5 + 0.5, surface.lookupRow ), float2( 0.0, 0.0 ), float2( 0.0, 0.0 ) ).rgb;
    float3 diffuse = surface.diffuseColor * ramp;

    float NdotH = max( saturate( dot( surface.normal, normalize( surface.view + lightDirection ) ) ), 0.00001 );
    float lobes = ( surface.secondaryIntensity * pow( NdotH, surface.secondaryPower ) + pow( NdotH, surface.primaryPower ) ) * saturate( NdotL );
    float3 specular = surface.specularWeight * lobes * surface.specularColor;

    return diffuse * lightColor + specular * lightColor;
}

// ClothingReflectionCube along the view mirrored about the normal, at a mip
// that rises as the gloss falls, raised to the material's cube reflection z,
// weighted by its own Fresnel and colour, and masked by the specular map as far
// as its control x asks. It reads no light. The caller adds it only where the
// surface's cubeReflection.x is above 0.
float3 GetAvatarLinearReflection( AvatarLinearSurface surface )
{
    float3 direction = reflect( -normalize( surface.view ), surface.normal );
    float mip = trunc( surface.cubeReflectionControl.z * ( 1.0 - surface.gloss ) + surface.cubeReflectionControl.y );
    float3 reflection = pow( ClothingReflectionCube.SampleLevel( ClothingReflectionCubeSampler, direction, mip ).rgb, surface.cubeReflection.z );
    float fresnel = pow( 1.0 - saturate( surface.NdotV ), surface.cubeReflection.y ) * surface.cubeReflection.x;
    float3 mask = lerp( float3( 1.0, 1.0, 1.0 ), surface.specularMap, surface.cubeReflectionControl.x );
    return mask * reflection * ( fresnel * surface.cubeReflectionColor );
}

#endif // AVATARLINEARSURFACE_FXH
