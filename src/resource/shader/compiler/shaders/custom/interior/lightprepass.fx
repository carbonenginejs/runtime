// Not in Carbon: the avatar light pre-pass writer,
// res:/graphics/effect.dx11/managed/interior/avatar/lightprepass, and, with
// LIGHT_PREPASS_DOUBLE or LIGHT_PREPASS_DECAL defined, lightprepassdouble and
// lightprepassdecal. It stores the skin's normal for the interior's light pass
// and keeps its interior inputs (AvatarInteriorData.fxh, AvatarLightPrepass.fxh);
// nothing in a space scene draws it.
//
// Written independently, not from CCP's source. Parameter names, types, defaults
// and annotations follow the shipped effects' interface, as it requires; the
// output is checked against the shipped effect.
//
// It writes the world normal scaled to 0 to 1 in rgb and MaterialLibraryID.x / 31
// in alpha. LIGHT_PREPASS_DOUBLE takes Material2LibraryID's where the normal
// map's alpha is 0.5 or more. LIGHT_PREPASS_DECAL discards where the diffuse
// alpha, with the cut mask taken in as CutMaskInfluence says, is below 0.5.
//
// Techniques: Main, with the shipped pass's states (depth and all colour written;
// the decal sets none).

#include "AvatarInteriorData.fxh"
#include "AvatarLightPrepass.fxh"

float4 MaterialLibraryID < string Component1 = "ID"; string Group = "Material"; string SasUiDescription = "( ID from Material Library, unused, unused, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 0.0, 0.0 );
#ifdef LIGHT_PREPASS_DOUBLE
float4 Material2LibraryID < string Component1 = "ID"; string Group = "Material2"; string SasUiDescription = "( ID from Material Library, unused, unused, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 0.0, 0.0 );
#endif
Texture2D NormalMap < bool SasUiVisible = true; >;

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

#ifdef LIGHT_PREPASS_DECAL
float CutMaskInfluence < string Group = "Cutmask"; string SasUiDescription = ""; bool SasUiVisible = true; > = 0.0;
Texture2D DiffuseMap < bool SasUiVisible = true; >;
Texture2D CutMaskMap < bool SasUiVisible = true; >;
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
#endif

float4 LightPrepassPS( LightPrepassVSOutput input ) : SV_Target0
{
#ifdef LIGHT_PREPASS_DECAL
    float diffuseAlpha = DiffuseMap.Sample( DiffuseMapSampler, input.texCoord.xy ).w;
    float mask = CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).x;
    float alpha = CutMaskInfluence < 1.0 ? lerp( diffuseAlpha, mask, CutMaskInfluence ) : saturate( mask + diffuseAlpha - 1.0 );
    if( alpha < 0.5 )
    {
        discard;
    }
#endif
    float4 normalMap = NormalMap.Sample( GlowMapSampler, input.texCoord.xy );
    float3 normal = GetLightPrepassNormal( normalMap, input.normal, input.tangent, input.binormal );
#ifdef LIGHT_PREPASS_DOUBLE
    float libraryID = normalMap.w < 0.5 ? MaterialLibraryID.x : Material2LibraryID.x;
#else
    float libraryID = MaterialLibraryID.x;
#endif
    return float4( normal * 0.5 + 0.5, libraryID * 0.032258063554763794 );
}

technique Main
{
    pass P0
    {
#ifndef LIGHT_PREPASS_DECAL
        ZWriteEnable = true;
        ColorWriteEnable = 255;
#endif
        VertexShader = compile vs_5_0 LightPrepassVS();
        PixelShader = compile ps_5_0 LightPrepassPS();
    }
}
