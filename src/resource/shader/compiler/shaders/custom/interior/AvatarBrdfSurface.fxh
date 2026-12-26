// Not in Carbon: the material, surface, per-light response and cube reflection
// of the gamma avatar BRDF, shipped as
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdf
// (technique Main; sm_hi and sm_depth share its bytecode, and sm_lo differs only
// by the interior cube shadows), for its V5 space entry, skinnedavatarbrdf.fx,
// which owns the lights, the ambient and the output.
//
// Written independently, not from CCP's source. Parameter names, types, defaults
// and annotations follow the shipped effect's interface, as it requires; the
// output is checked against the shipped effect.
// The annotations' UI strings come from the shipped container's interface, as the parameter names do.
//
// The maths is the linear BRDF's (AvatarLinearSurface.fxh): the shipped stage
// computes the same surface and the same per-light response, and lights them
// in gamma space. It is written out again here, with this effect's own
// samplers, because the WebGL2 printer cannot yet take a sampler as a function
// argument, so the two effects cannot share one function.
//
// The response: a diffuse read from ColorNdotLLookupMap along the signed N.L,
// so light behind the surface still reaches it through the map, and two
// Blinn-Phong lobes, both weighted by FresnelLookupMap; both maps take their
// row from the material's library ID. ClothingReflectionCube adds a reflection
// with its own Fresnel and mip. MaterialCutoutColor paints over the diffuse and
// takes the specular away where DiffuseMap.a reaches it; it leaves the normal
// alone.
//
// The inputs and computations it shares with the skins are in
// AvatarMaterial.fxh and AvatarCutoutGlow.fxh. Its own inputs are declared as
// the shipped container lists them: names, types, defaults, annotations (its
// per-parameter table) and sampler names and states.
//
// Colour space: this family decodes its maps and
// colour constants as sRGB and lights in linear. The shipped container flags
// none of its inputs sRGB; the six the linear family flags carry Tr2sRGB here.
// Three are declared in the shared headers, which flag them alike:
// Departure: DiffuseMap and SpecularMap (AvatarMaterial.fxh) decoded as sRGB, which the shipped container does not flag.
// Departure: MaterialSpecularColor (AvatarCutoutGlow.fxh) decoded as sRGB, which the shipped container does not flag.

// With AVATAR_BRDF_DOUBLE defined it is the two-material variant shipped as
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfdouble, for
// skinnedavatarbrdfdouble.fx: NormalMap.a blends the Material and Material2
// inputs, the normal takes the ( 0.0175, 0.01 ) bias, and MaterialDiffuseColor's
// alpha scales the clip's alpha. Of Material2's colours it decodes as sRGB the one
// the linear variant's container flags, Material2CubeReflectionColor.
//
// The detailed variant, res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdf_detailed,
// for skinnedavatarbrdf_detailed.fx, defines three, as its shipped stage does:
// AVATAR_BRDF_UNTINTED, white in place of MaterialDiffuseColor and the ( 0.0175, 0.01 ) bias;
// AVATAR_BRDF_DETAIL, NormalDetailMap added to the normal; AVATAR_BRDF_NO_CLIP (AvatarBrdfEntry.fxh).

#ifndef AVATARBRDFSURFACE_FXH
#define AVATARBRDFSURFACE_FXH

#include "AvatarCutoutGlow.fxh"

// --------------------------------------------------------------------------------------------------
// material
// --------------------------------------------------------------------------------------------------
// Departure: decoded as sRGB (Tr2sRGB), which the shipped container does not flag.
float4 MaterialDiffuseColor < string Group = "Material"; string SasUiDescription = "The material diffuse color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 MaterialSpecularCurve < string Component1 = "Secondary Highlight Specular Power"; string Component2 = "Primary Highlight Specular Power"; string Component3 = "Secondary Highlight intensity"; string Component4 = "Specular power for black"; string Group = "Material"; string SasUiDescription = "( Secondary Highlight Specular Power, Primary Highlight Specular Power, Secondary Highlight intensity, Specular Power Gamma )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 50.0, 0.0, 0.0 );
float4 MaterialSpecularFactors < string Component1 = "Additive specular"; string Component2 = "Multiplied specular"; string Component3 = "Specular alpha Gamma (do nothing = 0.0)"; string Group = "Material"; string SasUiDescription = "( Add factor, Mult factor, Specular Alpha Gamma, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 1.0, 0.0, 0.0, 0.0 );
float4 MaterialLibraryID < string Component1 = "ID"; string Group = "Material"; string SasUiDescription = "( ID from Material Library, unused, unused, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 0.0, 0.0 );
float4 MaterialCubeReflection < string Component1 = "Cube Reflection Intensity"; string Component2 = "Cube Reflection Fresnel Power"; string Component3 = "Gamma (do nothing = 1.0)"; string Group = "Material"; string SasUiDescription = "( -, Use specmap, Mipmap bias, - )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 1.0, 0.0 );
float4 MaterialCubeReflectionControl < string Component1 = "Use specmap"; string Component2 = "Mipmap bias"; string Component3 = "Specalpha mipmap bias scale"; string Group = "Material"; string SasUiDescription = ""; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 0.0, 0.0 );
// Departure: decoded as sRGB (Tr2sRGB), which the shipped container does not flag.
float4 MaterialCubeReflectionColor < string Group = "Material"; string SasUiDescription = "The cube reflection color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );

// Departure: decoded as sRGB (Tr2sRGB), which the shipped container does not flag or annotate.
TextureCube ClothingReflectionCube <bool Tr2sRGB = true;>;
Texture2D FresnelLookupMap <bool SasUiVisible = true;>;
Texture2D ColorNdotLLookupMap <bool SasUiVisible = true;>;

#ifdef AVATAR_BRDF_DOUBLE
// The second material.
// Quirk (res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfdoublelinear.sm_depth; Carbon known defect CE-500):
// Material2DiffuseColor and Material2SpecularColor stay undecoded where the first material's are decoded, so the blend
// mixes a decoded colour with an undecoded one; shipped values are tuned to it.
// Departure: Material2CubeReflectionColor decoded as sRGB (Tr2sRGB), which the shipped container does not flag.
float4 Material2CubeReflection < string Component1 = "Cube Reflection Intensity"; string Component2 = "Cube Reflection Fresnel Power"; string Component3 = "Gamma"; string Group = "Material"; string SasUiDescription = "( -, Use specmap, Mipmap bias, - )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 1.0, 0.0 );
float4 Material2CubeReflectionControl < string Component1 = "Use specmap"; string Component2 = "Mipmap bias"; string Component3 = "Specalpha mipmap bias scale"; string Group = "Material"; string SasUiDescription = ""; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 0.0, 0.0 );
float4 Material2CubeReflectionColor < string Group = "Material"; string SasUiDescription = "The cube reflection color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 Material2DiffuseColor < string group = "Material2"; string sasuidescription = "The diffuse color"; bool sasuivisible = true; string uiwidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 Material2SpecularFactors < string Component1 = "Additive Factor"; string Component2 = "Mult Factor"; string Group = "Material2"; string SasUiDescription = "( Add factor, Mult factor, unused, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.5, 1.0, 0.0, 0.0 );
float4 Material2SpecularCurve < string Component1 = "Specular1 Power"; string Component2 = "Specular2 Power"; string Component3 = "Specular1/Specular2 Ratio"; string Group = "Material2"; string SasUiDescription = "( Specular1 Power, Specular2 Power, Specular1/Specular2 ratio, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 5.0, 20.0, 1.0, 0.0 );
float4 Material2SpecularColor < string Group = "Material2"; string SasUiDescription = "The specular color"; bool SasUiVisible = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 Material2LibraryID < string Component1 = "ID"; string Group = "Material2"; string SasUiDescription = "( ID from Material Library, unused, unused, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 0.0, 0.0 );
#endif

#ifdef AVATAR_BRDF_DETAIL
// The detail normal map, tiled over the first texture coordinates and added to NormalMap's.
float NormalDetailStrength < bool SasUiVisible = true; > = 1.0;
float NormalDetailTiling < bool SasUiVisible = true; > = 8.0;
Texture2D NormalDetailMap < bool SasUiVisible = true; >;
#endif

// The shipped container's sampler for both lookup maps: static, clamped, no mips.
// Its states equal LightProfileSampler's, so the compiler merges the two and the container's record carries that name.
SamplerState FresnelLookupMapSampler
{
    MinFilter = Linear;
    MagFilter = Linear;
    MipFilter = None;
    AddressU = Clamp;
    AddressV = Clamp;
    AddressW = Clamp;
};

// The shipped container's sampler for ClothingReflectionCube. Its name is the
// interior shadow cube's, which the shipped sm_hi stage samples with it too;
// in sm_lo, as here, it serves only the reflection.
SamplerState ShadowCubeMap0Sampler
{
    MinFilter = Anisotropic;
    MagFilter = Linear;
    MipFilter = Linear;
    AddressU = Clamp;
    AddressV = Clamp;
    AddressW = Clamp;
};

// The material inputs at a pixel: Material's, or with AVATAR_BRDF_DOUBLE the two
// materials blended by NormalMap.a, the library and the reflection switching to
// Material2's from 0.85 up.
struct AvatarBrdfMaterial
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
float4 GetAvatarBrdfDiffuseColor( float weight )
{
#ifdef AVATAR_BRDF_DOUBLE
    return lerp( MaterialDiffuseColor, Material2DiffuseColor, weight );
#elif defined( AVATAR_BRDF_UNTINTED )
    return float4( 1.0, 1.0, 1.0, 1.0 );
#else
    return MaterialDiffuseColor;
#endif
}

AvatarBrdfMaterial GetAvatarBrdfMaterial( float weight )
{
    AvatarBrdfMaterial material;
    material.diffuseColor = GetAvatarBrdfDiffuseColor( weight );
#ifdef AVATAR_BRDF_DOUBLE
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

// The tangent-space normal from a NormalMap sample at texCoord, with the variant's bias; with
// AVATAR_BRDF_DETAIL, NormalDetailMap's offset from 0.5 is added before the decode.
float3 DecodeAvatarBrdfNormal( float4 normalMap, float2 texCoord )
{
#if defined( AVATAR_BRDF_DOUBLE ) || defined( AVATAR_BRDF_UNTINTED )
    float2 normalXY = normalMap.xy;
#ifdef AVATAR_BRDF_DETAIL
    normalXY += ( NormalDetailMap.Sample( GlowMapSampler, texCoord * NormalDetailTiling ).xy - 0.5 ) * NormalDetailStrength;
#endif
    return DecodeAvatarNormal( normalXY, float2( 0.0175, 0.01 ) );
#else
    return DecodeAvatarNormal( normalMap.xy, float2( -0.002, -0.002 ) );
#endif
}

// The alpha the cut mask combines with: DiffuseMap.a, times the blended diffuse
// colour's alpha for the two-material variant.
float GetAvatarBrdfBaseAlpha( float diffuseAlpha, float4 diffuseColor )
{
#ifdef AVATAR_BRDF_DOUBLE
    return diffuseAlpha * diffuseColor.a;
#else
    return diffuseAlpha;
#endif
}

// --------------------------------------------------------------------------------------------------
// surface
// --------------------------------------------------------------------------------------------------

// What one light and the reflection need of a pixel.
struct AvatarBrdfSurface
{
    // The interpolated direction to the eye, not renormalized, so of length 1 or less.
    float3 view;
    // The shading normal.
    float3 normal;
    // view . normal, signed.
    float NdotV;
    // The row of both lookup maps, from MaterialLibraryID.
    float lookupRow;
    // DiffuseMap painted over by the cutout colour, times MaterialDiffuseColor.
    float3 albedo;
    // The albedo times FresnelLookupMap's blue: what the diffuse ramp scales.
    float3 diffuseWeight;
    // SpecularMap's colour with the cutout taken away; the reflection mask starts from it.
    float3 specularMask;
    // That times MaterialSpecularColor.
    float3 specularColor;
    // FresnelLookupMap's red times the additive factor, plus its green times the multiplied factor
    // tinted by the painted diffuse (before MaterialDiffuseColor).
    float3 lobeWeight;
    // The gloss raised to MaterialSpecularFactors.z + 1; the exponents and the reflection's mip follow it.
    float gloss;
    // The exponents of the primary and secondary lobes.
    float primaryPower;
    float secondaryPower;
    // The skin glow, from SpecularMap.a against SkinGlowThreshold.
    float glow;
    // The alpha the clip reads (GetAvatarBrdfBaseAlpha).
    float baseAlpha;
    // The secondary lobe's intensity, the material's specular curve z.
    float secondaryIntensity;
    // The material's cube reflection: intensity, Fresnel power and gamma; its control; its colour.
    float3 cubeReflection;
    float3 cubeReflectionControl;
    float3 cubeReflectionColor;
};

// The surface at a pixel: everything the shipped stage computes before its
// lights, and the glow. texCoord holds the two transformed texture coordinates, eyeOffset the eye
// minus the position and its length.
AvatarBrdfSurface GetAvatarBrdfSurface( float4 texCoord, float3 normal, float3 tangent, float3 binormal, float4 eyeOffset, float cullDirection )
{
    AvatarBrdfSurface surface;

    // View and normal.
    surface.view = eyeOffset.xyz / eyeOffset.w;
    float4 normalMap = NormalMap.Sample( GlowMapSampler, texCoord.xy );
    AvatarBrdfMaterial material = GetAvatarBrdfMaterial( normalMap.a );
    surface.normal = normalize( GetBumpedNormal( DecodeAvatarBrdfNormal( normalMap, texCoord.xy ), normal, tangent, binormal, cullDirection ) );
    surface.NdotV = dot( surface.view, surface.normal );

    // The material library row, (ID + 0.5) / 32, and its Fresnel weights at |N.V|.
    surface.lookupRow = material.libraryID * 0.03125 + 0.015625;
    float3 fresnel = FresnelLookupMap.Sample( FresnelLookupMapSampler, float2( abs( surface.NdotV ), surface.lookupRow ) ).rgb;

    // Diffuse, cutout and albedo.
    float4 diffuseMap = DiffuseMap.Sample( DiffuseMapSampler, texCoord.xy );
    surface.baseAlpha = GetAvatarBrdfBaseAlpha( diffuseMap.a, material.diffuseColor );
    float cutout = GetMaterialCutout( diffuseMap.a );
    float3 painted = lerp( diffuseMap.rgb, MaterialCutoutColor.rgb, cutout );
    surface.albedo = painted * material.diffuseColor.rgb;
    surface.diffuseWeight = surface.albedo * fresnel.b;

    // Specular colour, gloss and the two lobes' exponents, which run from
    // MaterialSpecularCurve.w + 1 at no gloss to the curve's own at full gloss.
    float4 specularMap = SpecularMap.Sample( GlowMapSampler, texCoord.xy );
    surface.specularMask = ( 1.0 - cutout ) * specularMap.rgb;
    surface.specularColor = surface.specularMask * material.specularColor;
    surface.gloss = pow( GetMaterialGloss( specularMap.a ), material.specularFactors.z + 1.0 );
    float flatPower = material.specularCurve.w + 1.0;
    surface.primaryPower = lerp( flatPower, material.specularCurve.y, surface.gloss );
    surface.secondaryPower = lerp( flatPower, material.specularCurve.x, surface.gloss );
    surface.secondaryIntensity = material.specularCurve.z;
    surface.lobeWeight = fresnel.r * material.specularFactors.x + painted * fresnel.g * material.specularFactors.y;

    surface.glow = GetMaterialGlow( specularMap.a );

    surface.cubeReflection = material.cubeReflection;
    surface.cubeReflectionControl = material.cubeReflectionControl;
    surface.cubeReflectionColor = material.cubeReflectionColor;
    return surface;
}

// One light's response, as the shipped stage computes it inside its light
// loop: the light a surface returns toward the eye, given the unit vector
// toward the light and the radiance arriving from it. The diffuse reads
// ColorNdotLLookupMap at the signed N.L, at mip 0, so a light behind the
// surface still lights it through the map's lower half; the lobes take only
// light in front.
float3 GetAvatarBrdfLight( AvatarBrdfSurface surface, float3 lightDirection, float3 lightColor )
{
    float NdotL = dot( surface.normal, lightDirection );
    float3 ramp = ColorNdotLLookupMap.SampleGrad( FresnelLookupMapSampler, float2( NdotL * 0.5 + 0.5, surface.lookupRow ), float2( 0.0, 0.0 ), float2( 0.0, 0.0 ) ).rgb;
    float3 diffuse = surface.diffuseWeight * ramp;

    float3 halfway = normalize( surface.view + lightDirection );
    float NdotH = max( saturate( dot( surface.normal, halfway ) ), 0.00001 );
    float lobes = ( surface.secondaryIntensity * pow( NdotH, surface.secondaryPower ) + pow( NdotH, surface.primaryPower ) ) * saturate( NdotL );
    float3 specular = surface.lobeWeight * lobes * surface.specularColor;

    return diffuse * lightColor + specular * lightColor;
}

// The cube reflection, as the shipped stage adds it after its lights: ClothingReflectionCube
// along the view mirrored about the normal, at a mip that rises as the gloss
// falls, raised to the material's cube reflection z, weighted by its own Fresnel
// and colour, and masked by the specular map as far as its control x asks. It
// reads no light. The caller adds it only where the surface's cubeReflection.x
// is above 0.
float3 GetAvatarBrdfReflection( AvatarBrdfSurface surface )
{
    float3 direction = reflect( -normalize( surface.view ), surface.normal );
    float mip = trunc( surface.cubeReflectionControl.z * ( 1.0 - surface.gloss ) + surface.cubeReflectionControl.y );
    float3 reflection = pow( ClothingReflectionCube.SampleLevel( ShadowCubeMap0Sampler, direction, mip ).rgb, surface.cubeReflection.z );
    float fresnel = pow( 1.0 - saturate( surface.NdotV ), surface.cubeReflection.y ) * surface.cubeReflection.x;
    float3 mask = lerp( float3( 1.0, 1.0, 1.0 ), surface.specularMask, surface.cubeReflectionControl.x );
    return mask * reflection * ( fresnel * surface.cubeReflectionColor );
}

#endif // AVATARBRDFSURFACE_FXH
