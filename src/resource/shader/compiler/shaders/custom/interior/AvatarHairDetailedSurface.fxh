// Not in Carbon: the material and surface of the detailed avatar hair, shipped
// as res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair_detailed
// and skinnedavatarhair_detailed_dxt5n (all three tiers of each share their
// bytecode; the two differ only in the normal map's channels), for their V5
// space entries. An entry fetches the normal map, and owns the lights, the
// ambient and the output (AvatarHairDetailedSpace.fxh); the response to one
// light is AvatarHairResponse.fxh.
//
// Written independently, not from CCP's source. Parameter names, types, defaults
// and annotations follow the shipped effect's interface, as it requires; the
// output is checked against the shipped effect.
// The annotations' UI strings come from the shipped container's interface, as the parameter names do.
//
// The strand runs along the interpolated binormal, made perpendicular to the
// bumped normal and then turned about that normal by TangentMap, read where
// the texture coordinate was before TransformUV0. MaterialCutoutColor paints
// over the albedo and takes the specular away where DiffuseMap.a reaches it;
// it leaves the normal alone. Each frame vector is normalized only where its
// squared length is above 0.0001, as the shipped stage does. The head
// darkening dims what is near the head's centre in object space.
//
// The inputs it shares with the other avatar effects are in AvatarMaterial.fxh,
// whose every declaration the detailed hair containers list alike. Its own
// inputs are declared as those containers list them: names, types, defaults,
// annotations, sRGB flags, and sampler names and states.
// NormalizeAvatarHairFrame, GetAvatarHairBumpedNormal and
// GetAvatarHairDarkening are in AvatarHairSharedSurface.fxh, which the plain
// hair's surface includes too.
//
// With AVATAR_HAIR_FAST defined (AvatarHairResponse.fxh) the surface reads no normal
// or tangent map: the normal is the interpolated one and the strand the interpolated
// binormal, both normalized, and the diffuse weight is 0.875, as the shipped fast
// stages have them.

#ifndef AVATAR_HAIR_DETAILED_SURFACE_FXH
#define AVATAR_HAIR_DETAILED_SURFACE_FXH

#include "../../carbon/include/Carbon/Math.fxh"
#include "AvatarMaterial.fxh"
#include "AvatarHairResponse.fxh"

// --------------------------------------------------------------------------------------------------
// material
// --------------------------------------------------------------------------------------------------

// The shipped containers flag MaterialDiffuseColor, HairSpecularColor1 and
// HairSpecularColor2 sRGB in Main pass 0's stage and not in pass 1's or the
// Shadow stage's. Carbon's parameter takes its flag from the first constant of
// the name (Tr2Shader::GetConstant, Tr2Shader.cpp:68-87) and writes its one
// value to every stage, so every pass receives the decoded value. Declared
// once, sRGB; our compiler, as Carbon's, keeps the flag in the first stage
// only (the CE-285 pattern), as the shipped container has it.
float4 MaterialDiffuseColor < string Group = "Material"; string SasUiDescription = "The material diffuse color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 MaterialCutoutColor < string Group = "Material"; string SasUiDescription = "The diffuse alpha fade out color"; bool SasUiVisible = true; string UIWidget = "Color"; > = float4( 0.0, 0.0, 0.0, 0.0 );
float HairDiffuseBias < string Group = "Hair"; string SasUiDescription = ""; bool SasUiVisible = true; > = 0.125;
// x the ambient's scale, z the fake translucency; y and w are not read.
float4 HairParameters < string Component1 = "Ambient scale"; string Component2 = "Enlighten scale"; string Component3 = "Fake translucency"; string Component4 = "-"; string Group = "Hair"; string SasUiDescription = "( Ambient scale, Enlighten scale, Fake translucency, 0 )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.25, 1.0, 0.0, 0.0 );
float4 HairSpecularFactors1 < string Component1 = "Specular1 Additive Strength"; string Component2 = "Specular1 Shift"; string Component3 = "Specular1 Power"; string Component4 = "Specular1 Multiplied Strength"; string Group = "Hair"; string SasUiDescription = "( Specular1 Strength Additive, Specular1 Shift, Specular1 Power, Specular1 Strength Modulation )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 1.0, 0.5, 70.0, 1.0 );
float4 HairSpecularColor1 < string Group = "Hair"; string SasUiDescription = "The first specular color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 HairSpecularFactors2 < string Component1 = "Specular2 Additive Strength"; string Component2 = "Specular2 Shift"; string Component3 = "Specular2 Power"; string Component4 = "Specular2 Multiplied Strength"; string Group = "Hair"; string SasUiDescription = "( Specular2 Strength Additive, Specular2 Shift, Specular2 Power, Specular2 Strength Modulation )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.5, 0.01, 100.0, 1.0 );
float4 HairSpecularColor2 < string Group = "Hair"; string SasUiDescription = "The second specular color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
// x the tangent map's rotation scale, y its bias, both in quarter turns; z and w are not read.
float4 TangentMapParameters < string Component1 = "Tangent map rotation scale"; string Component2 = "Tangent map bias"; string Component3 = "-"; string Component4 = "-"; string Group = "Hair"; string SasUiDescription = "( Tangent map rotation scale, tangent map rotation bias, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 1.0, 0.0, 0.0, 0.0 );
// The Shadow stage's.
float CutMaskInfluence < string Group = "Cutmask"; string SasUiDescription = ""; bool SasUiVisible = true; > = 0.0;
float DecalClip < string Group = "DecalClip"; string SasUiDescription = "Decal clipping = 1.0, Opaque clipping = 0.0"; bool SasUiVisible = true; > = 0.0;

Texture2D TangentMap;
Texture2D CutMaskMap <bool SasUiVisible = true;>;

// The shipped containers' sampler for TangentMap, with its name and states:
// static, anisotropic up to 16, wrapped.
// Its states equal EveSpaceSceneEnvMapSampler's, so the compiler merges the two and the container's record carries that name.
SamplerState TangentSampler
{
    MinFilter = Anisotropic;
    MagFilter = Linear;
    MipFilter = Linear;
    AddressU = Wrap;
    AddressV = Wrap;
    AddressW = Clamp;
    MaxAnisotropy = 16;
};

// --------------------------------------------------------------------------------------------------
// surface
// --------------------------------------------------------------------------------------------------

// NormalizeAvatarHairFrame, GetAvatarHairBumpedNormal and GetAvatarHairDarkening.
#include "AvatarHairSharedSurface.fxh"

// The strand: the interpolated binormal made perpendicular to the bumped
// normal, turned about that normal by TangentMap's red, read where the texture
// coordinate was before TransformUV0, scaled to -1..1 and to
// TangentMapParameters.x quarter turns, plus TangentMapParameters.y quarter turns.
float3 GetAvatarHairDetailedStrand( float2 texCoord, float3 bumpedNormal, float3 binormal )
{
    float3 across = normalize( cross( normalize( binormal ), bumpedNormal ) );
    float3 along = normalize( cross( bumpedNormal, across ) );

    float2 untransformed = ( texCoord - TransformUV0.xy ) / ( TransformUV0.zw - TransformUV0.xy );
    float tangentMap = TangentMap.Sample( TangentSampler, untransformed ).r;
    float angle = ( TangentMapParameters.x * ( PI * 0.5 ) ) * ( tangentMap * 2.0 - 1.0 ) + TangentMapParameters.y * ( PI * 0.5 );
    return normalize( sin( angle ) * across + cos( angle ) * along );
}

// The surface at a pixel. texCoord is the transformed texture coordinate,
// normalMap the normal map's two channels the effect reads, eyeOffset the eye
// minus the position; alpha receives DiffuseMap.a, which the passes clip on.
AvatarHairSurface GetAvatarHairDetailedSurface( float2 texCoord, float2 normalMap, float3 normal, float3 tangent, float3 binormal, float3 eyeOffset, float cullDirection, out float alpha )
{
    AvatarHairSurface surface;

#ifdef AVATAR_HAIR_FAST
    surface.strand = normalize( binormal );
    surface.normal = normalize( normal );
#else
    float3 bumpedNormal = GetAvatarHairBumpedNormal( normalMap, normal, tangent, binormal, cullDirection );
    surface.strand = GetAvatarHairDetailedStrand( texCoord, bumpedNormal, binormal );
    surface.normal = normalize( bumpedNormal );
#endif
    surface.view = normalize( eyeOffset );

    float4 diffuse = DiffuseMap.Sample( DiffuseMapSampler, texCoord );
    alpha = diffuse.a;
    float cutout = saturate( diffuse.a * MaterialCutoutColor.a );
    surface.albedo = lerp( diffuse.rgb, MaterialCutoutColor.rgb, cutout ) * MaterialDiffuseColor.rgb;
#ifdef AVATAR_HAIR_FAST
    surface.diffuseWeight = 0.875;
#else
    surface.diffuseWeight = 1.0 - HairDiffuseBias;
#endif
    surface.translucency = HairParameters.z;

    float4 specularMap = SpecularMap.Sample( GlowMapSampler, texCoord );
    surface.specularMask = ( 1.0 - cutout ) * specularMap.rgb * ( diffuse.a * diffuse.a );

    // The lobes' powers rise from 1 to HairSpecularFactors.z with SpecularMap.a;
    // their shifts follow the specular mask's red raised to 10, the first
    // lobe's one way along the strand, the second's the other; the first
    // lobe's tint lifts the albedo a tenth toward white.
    float red = pow( surface.specularMask.r, 10.0 );
    surface.shift1 = HairSpecularFactors1.y * ( 0.15 * red + 0.1 );
    surface.power1 = 1.0 + specularMap.a * ( HairSpecularFactors1.z - 1.0 );
    surface.tint1 = ( ( 1.0 - surface.albedo ) * 0.1 + surface.albedo ) * HairSpecularFactors1.w + HairSpecularFactors1.x;
    surface.tint1 *= HairSpecularColor1.rgb;
    surface.shift2 = HairSpecularFactors2.y * ( -0.1 * red - 0.2 );
    surface.power2 = 1.0 + specularMap.a * ( HairSpecularFactors2.z - 1.0 );
    surface.tint2 = ( surface.albedo * HairSpecularFactors2.w + HairSpecularFactors2.x ) * HairSpecularColor2.rgb;
    return surface;
}

// Main pass 0's clip: it keeps the opaque pixels, DiffuseMap.a 0.98 and above.
void ClipAvatarHairOpaque( float alpha )
{
    if( alpha < 0.98 )
    {
        discard;
    }
}

// The fast stages' one pass keeps DiffuseMap.a 0.08 and above.
void ClipAvatarHairFast( float alpha )
{
    if( alpha < 0.08 )
    {
        discard;
    }
}

// Main pass 1's alpha and clip: DiffuseMap.a, 1 where that is 0; it keeps the
// pixels below 0.98, which pass 0 left.
float ClipAvatarHairBlended( float alpha )
{
    float blended = alpha == 0.0 ? 1.0 : alpha;
    if( blended >= 0.98 )
    {
        discard;
    }
    return blended;
}

#endif // AVATAR_HAIR_DETAILED_SURFACE_FXH
