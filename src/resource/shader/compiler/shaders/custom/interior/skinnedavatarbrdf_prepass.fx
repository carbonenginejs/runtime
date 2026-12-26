// Not in Carbon: the avatar BRDF light pre-pass consumer,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdf_prepass,
// and, with AVATAR_PREPASS_DOUBLE defined, skinnedavatarbrdfdouble_prepass. It
// lights the BRDF material with the light the interior accumulated, and keeps its
// interior inputs (AvatarInteriorData.fxh, AvatarLightPrepass.fxh); nothing in a
// space scene draws it.
//
// Written independently, not from CCP's source. Parameter names, types, defaults
// and annotations follow the shipped effects' interface, as it requires; the
// output is checked against the shipped effect.
//
// At the pixel's screen coordinate it reads the accumulated light
// (LightAccumulationMap: diffuse in rgb, specular in alpha). The diffuse takes the
// scene ambient and the accumulated diffuse by the Fresnel table's z; the
// specular map, by the specular colour, takes the accumulated specular by the
// table's x and y weighted by MaterialSpecularFactors. The table
// (FresnelLookupMap) is read at |eye . normal| and the material's library row.
// It fogs toward sceneFogColor and clamps to 0 to 1. Alpha is the diffuse's, with
// the cut mask taken in as CutMaskInfluence says. The single material's specular
// colour is MaterialSpecularColor.z in all three channels, as the shipped stage
// reads it; AVATAR_PREPASS_DOUBLE blends the second material's factors and colour
// by the normal map's alpha and takes its library row where that is 0.5 or more.
//
// Techniques: Main. The single material's shipped vertex stage takes no second
// texture-coordinate set, so its cut mask is read at ( 0, 0 ).

#include "AvatarInteriorData.fxh"
#include "AvatarLightPrepass.fxh"

float4 MaterialSpecularFactors < string Component1 = "Additive specular"; string Component2 = "Multiplied specular"; string Component3 = "Specular alpha Gamma (do nothing = 0.0)"; string Group = "Material"; string SasUiDescription = "( Add factor, Mult factor, Specular Alpha Gamma, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 1.0, 0.0, 0.0, 0.0 );
float CutMaskInfluence < string Group = "Cutmask"; string SasUiDescription = ""; bool SasUiVisible = true; > = 0.0;
float4 MaterialSpecularColor < string Group = "Material"; string SasUiDescription = "The specular color"; bool SasUiVisible = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 MaterialLibraryID < string Component1 = "ID"; string Group = "Material"; string SasUiDescription = "( ID from Material Library, unused, unused, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 0.0, 0.0 );
#ifdef AVATAR_PREPASS_DOUBLE
float4 Material2SpecularFactors < string Component1 = "Additive Factor"; string Component2 = "Mult Factor"; string Group = "Material2"; string SasUiDescription = "( Add factor, Mult factor, unused, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.5, 1.0, 0.0, 0.0 );
float4 Material2SpecularColor < string Group = "Material2"; string SasUiDescription = "The specular color"; bool SasUiVisible = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 Material2LibraryID < string Component1 = "ID"; string Group = "Material2"; string SasUiDescription = "( ID from Material Library, unused, unused, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 0.0, 0.0 );
#endif
Texture2D NormalMap < bool SasUiVisible = true; >;
Texture2D SpecularMap < bool SasUiVisible = true; >;
Texture2D DiffuseMap < bool SasUiVisible = true; >;
Texture2D FresnelLookupMap < bool SasUiVisible = true; >;
Texture2D CutMaskMap < bool SasUiVisible = true; >;
Texture2D LightAccumulationMap < bool SasUiVisible = true; >;

// The shipped containers' samplers, with their names.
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
SamplerState FresnelLookupMapSampler
{
    MinFilter = Linear;
    MagFilter = Linear;
    MipFilter = None;
    AddressU = Clamp;
    AddressV = Clamp;
    AddressW = Clamp;
    MaxAnisotropy = 16;
};
SamplerState LightPrePassMapSampler
{
    MinFilter = Point;
    MagFilter = Point;
    MipFilter = None;
    AddressU = Clamp;
    AddressV = Clamp;
    AddressW = Clamp;
    MaxAnisotropy = 16;
};

float4 AvatarBrdfPrepassPS( LightPrepassVSOutput input ) : SV_Target0
{
    float2 screenUV = GetLightPrepassScreenUV( input.clipPosition );
    float4 light = LightAccumulationMap.Sample( LightPrePassMapSampler, screenUV );
    float4 diffuse = DiffuseMap.Sample( DiffuseMapSampler, input.texCoord.xy );
    float3 eye = input.eyeDirection.xyz / input.eyeDirection.w;
    float fog = GetLightPrepassFog( input.worldPosition );
    float4 normalMap = NormalMap.Sample( GlowMapSampler, input.texCoord.xy );
    float3 normal = GetLightPrepassNormal( normalMap, input.normal, input.tangent, input.binormal );

    // The material, or the two blended.
#ifdef AVATAR_PREPASS_DOUBLE
    float libraryID = normalMap.w < 0.5 ? MaterialLibraryID.x : Material2LibraryID.x;
    float2 factors = lerp( MaterialSpecularFactors.xy, Material2SpecularFactors.xy, normalMap.w );
    float3 specularColor = lerp( MaterialSpecularColor.rgb, Material2SpecularColor.rgb, normalMap.w );
#else
    float libraryID = MaterialLibraryID.x;
    float2 factors = MaterialSpecularFactors.xy;
    float3 specularColor = MaterialSpecularColor.zzz;
#endif

    float3 lookup = FresnelLookupMap.Sample( FresnelLookupMapSampler, float2( abs( dot( eye, normal ) ), libraryID * 0.03125 + 0.015625 ) ).rgb;
    float3 color = diffuse.rgb * ( PerFramePS.sceneAmbientColor.rgb + light.rgb * lookup.z ) + SpecularMap.Sample( GlowMapSampler, input.texCoord.xy ).rgb * specularColor * light.a * ( lookup.x * factors.x + lookup.y * factors.y * diffuse.rgb );

    float mask = CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).x;
    float alpha = CutMaskInfluence < 1.0 ? lerp( diffuse.a, mask, CutMaskInfluence ) : saturate( mask + diffuse.a - 1.0 );
    return float4( saturate( lerp( color, PerFramePS.sceneFogColor.rgb, fog ) ), alpha );
}

technique Main
{
    pass P0
    {
#ifdef AVATAR_PREPASS_DOUBLE
        VertexShader = compile vs_5_0 LightPrepassVS();
#else
        VertexShader = compile vs_5_0 LightPrepassUV0VS();
#endif
        PixelShader = compile ps_5_0 AvatarBrdfPrepassPS();
    }
}
