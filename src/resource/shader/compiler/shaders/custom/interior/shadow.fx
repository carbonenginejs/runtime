// Not in Carbon: the avatar interior shadow caster,
// res:/graphics/effect.dx11/managed/interior/avatar/shadow, and, with
// AVATAR_SHADOW_ALPHA defined, shadowalphatest. It draws the skin into an interior
// light's variance shadow map and keeps its interior inputs
// (AvatarInteriorData.fxh with AVATAR_INTERIOR_SHADOW); nothing in a space scene
// draws it. In space each character entry's own Shadow technique casts for the
// sun.
//
// Written independently, not from CCP's source. Parameter names, types, defaults
// and annotations follow the shipped effects' interface, as it requires; the
// output is checked against the shipped effect.
//
// Where the pass's sunDirWorld.x is 0 the vertex stage passes on the offset to the
// eye and its length, and the pixel stage writes the distance over lightRadius;
// otherwise it passes on the clip position, and the pixel stage writes its z when
// lightRadius is below 0. It writes that depth and its square, plus a quarter of
// the squared screen-space change of the passed w (at most 0.01), 1, and
// DiffuseMap's alpha at ( 0, 0 ). AVATAR_SHADOW_ALPHA discards where the diffuse
// alpha times MaterialDiffuseColor's, with the cut mask taken in as
// CutMaskInfluence says, is below 0.77.
//
// Techniques: Main.

#define AVATAR_INTERIOR_SHADOW
#include "AvatarInteriorData.fxh"

float CutMaskInfluence < string Group = "Cutmask"; string SasUiDescription = ""; bool SasUiVisible = true; > = 0.0;
float4 MaterialDiffuseColor < string Group = "Material"; string SasUiDescription = "The material diffuse color"; bool SasUiVisible = true; string UIWidget = "Color"; > = float4( 0.5, 0.5, 0.5, 1.0 );
Texture2D CutMaskMap < bool SasUiVisible = true; >;
Texture2D DiffuseMap < bool SasUiVisible = true; >;

// The shipped containers' samplers, with their names.
SamplerState SpecularPowerMapSampler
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

struct AvatarShadowVSInput
{
    float3 position : POSITION;
    float4 blendWeights : BLENDWEIGHT;
    uint4 blendIndices : BLENDINDICES;
#ifdef AVATAR_SHADOW_ALPHA
    float2 texCoord0 : TEXCOORD0;
    float2 texCoord1 : TEXCOORD1;
#endif
};

struct AvatarShadowVSOutput
{
    float4 position : SV_Position;
    float4 shadowPosition : TEXCOORD0;
#ifdef AVATAR_SHADOW_ALPHA
    float4 texCoord : TEXCOORD1;
#endif
};

AvatarShadowVSOutput AvatarShadowVS( AvatarShadowVSInput input )
{
    AvatarShadowVSOutput output;

    float4x3 joints = SkinBlendJoints( input.blendIndices, input.blendWeights );
    float3 worldPosition = SkinWorldPosition( input.position, joints, PerObjectVS.WorldMat );
    output.position = mul( float4( worldPosition, 1.0 ), PerFrameVS.ViewProjectionMat );

    // The pass sets sunDirWorld.x to 0 for a light measured by distance.
    float3 eyeOffset = ExtractEyePosFromViewMatrix( PerFrameVS.ViewInverseTransposeMat ) - worldPosition;
    output.shadowPosition = PerFrameVS.sunDirWorld.x == 0.0 ? float4( eyeOffset, length( eyeOffset ) ) : output.position;
#ifdef AVATAR_SHADOW_ALPHA
    output.texCoord = SkinTransformUV( input.texCoord0, input.texCoord1 );
#endif
    return output;
}

float4 AvatarShadowPS( AvatarShadowVSOutput input ) : SV_Target0
{
#ifdef AVATAR_SHADOW_ALPHA
    float alpha = DiffuseMap.Sample( DiffuseMapSampler, input.texCoord.xy ).w * MaterialDiffuseColor.w;
    float mask = CutMaskMap.Sample( SpecularPowerMapSampler, input.texCoord.zw ).x;
    alpha = CutMaskInfluence < 1.0 ? lerp( alpha, mask, CutMaskInfluence ) : saturate( alpha + mask - 1.0 );
    if( alpha < 0.77 )
    {
        discard;
    }
#endif
    float depth = PerFramePS.lightRadius < 0.0 ? input.shadowPosition.z : length( input.shadowPosition.xyz ) / PerFramePS.lightRadius;
    float dx = ddx_coarse( input.shadowPosition.w );
    float dy = ddy_coarse( input.shadowPosition.w );
    float variance = min( 0.25 * ( dx * dx + dy * dy ), 0.01 );
    return float4( depth, depth * depth + variance, 1.0, DiffuseMap.Sample( DiffuseMapSampler, float2( 0.0, 0.0 ) ).w );
}

technique Main
{
    pass P0
    {
        VertexShader = compile vs_5_0 AvatarShadowVS();
        PixelShader = compile ps_5_0 AvatarShadowPS();
    }
}
