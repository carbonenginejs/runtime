// Not in Carbon: the material inputs and computations shared by the V5 space
// versions of the shipped avatar effects under
// res:/graphics/effect.dx11/managed/interior/avatar/ that declare them alike:
// skinnedavatarbrdfsinglepassskin_double, skinnedavatarbrdfsinglepassskin_single,
// skinnedavatarbrdflinear, skinnedavatarbrdf, portraitbasic, eyeshader,
// glassshader, skinnedavatarhair, skinnedavatarhair_detailed and
// skinnedavatarhair_detailed_dxt5n. Each effect's own surface header includes
// this one (or AvatarCutoutGlow.fxh, which includes it) and adds its own
// inputs, its surface and its per-light response.
//
// Every input here is declared as the shipped containers list it: names, types,
// defaults, annotations (their per-parameter tables) and sampler names.
// The annotations' UI strings come from the shipped container's interface, as the parameter names do.
// The exceptions are skinnedavatarbrdf and skinnedavatarhair, whose containers flag
// DiffuseMap and SpecularMap not sRGB; both take them decoded as sRGB
// (AvatarBrdfSurface.fxh, AvatarHairPlainSurface.fxh).

#ifndef AVATAR_MATERIAL_FXH
#define AVATAR_MATERIAL_FXH

// --------------------------------------------------------------------------------------------------
// material
// --------------------------------------------------------------------------------------------------
float4 TransformUV0 < string SasUiDescription = "Transformation data of UV set #0"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 1.0, 1.0 );

Texture2D NormalMap <bool SasUiVisible = true;>;
Texture2D SpecularMap <bool SasUiVisible = true; bool Tr2sRGB = true;>;
Texture2D DiffuseMap <bool SasUiVisible = true; bool Tr2sRGB = true;>;

// The shipped containers' samplers for these maps, with their names and
// states: GlowMapSampler (static) for most maps, and DiffuseMapSampler
// (dynamic, the same states) for DiffuseMap.
SamplerState GlowMapSampler
{
    MinFilter = Anisotropic;
    MagFilter = Linear;
    MipFilter = Linear;
    AddressU = Wrap;
    AddressV = Wrap;
    AddressW = Clamp;
    MaxAnisotropy = 4;
};
SamplerState DiffuseMapSampler
{
    MinFilter = Anisotropic;
    MagFilter = Linear;
    MipFilter = Linear;
    AddressU = Wrap;
    AddressV = Wrap;
    AddressW = Clamp;
    MaxAnisotropy = 4;
    IsDynamic = true;
};

// --------------------------------------------------------------------------------------------------
// surface
// --------------------------------------------------------------------------------------------------

// The normal map's tangent-space normal: its xy plus the effect's bias, scaled
// to -1..1, z rebuilt from them. The skins and the linear BRDF bias by -0.002,
// portrait basic and the eye by ( 0.0175, 0.01 ).
float3 DecodeAvatarNormal( float2 normalMap, float2 bias )
{
    float2 xy = ( normalMap + bias ) * 2.0 - 1.0;
    return float3( xy, sqrt( max( 1.0 - dot( xy, xy ), 0.0 ) ) );
}

// The tangent-space normal's x and y in a NormalMap sample: its red and green, or,
// with AVATAR_NORMAL_DXT5N defined for a shipped _dxt5n variant, which stores them
// in alpha and green, its alpha and green.
float2 GetAvatarNormalMapXY( float4 normalMap )
{
#ifdef AVATAR_NORMAL_DXT5N
    return normalMap.wy;
#else
    return normalMap.xy;
#endif
}

// The second material's weight in a NormalMap sample, for the two-material skin:
// its alpha, or with AVATAR_NORMAL_DXT5N its red.
float GetAvatarNormalMapWeight( float4 normalMap )
{
#ifdef AVATAR_NORMAL_DXT5N
    return normalMap.x;
#else
    return normalMap.w;
#endif
}

// The world normal before normalizing: the tangent normal over the
// interpolated frame, x mirrored by cullDirection.
float3 GetBumpedNormal( float3 texNormal, float3 normal, float3 tangent, float3 binormal, float cullDirection )
{
    return ( -texNormal.x * cullDirection ) * normalize( tangent ) + texNormal.y * normalize( binormal ) + texNormal.z * normalize( normal );
}

#endif // AVATAR_MATERIAL_FXH
