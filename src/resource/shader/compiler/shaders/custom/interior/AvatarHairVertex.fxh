// Not in Carbon: the vertex stages of the shipped avatar hair effects
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair,
// skinnedavatarhair_detailed and skinnedavatarhair_detailed_dxt5n, which share
// their Main and Shadow vertex stage, for their V5 space entries: the input,
// the output with the object-space position in TEXCOORD7, and the Main, Depth
// and Shadow technique stages.
//
// The including effect declares EveSpaceSceneDataVS PerFrameVS and
// CharacterSkinnedObjectDataVS PerObjectVS and includes SkinVertex.fxh before
// it includes this file.

#ifndef AVATAR_HAIR_VERTEX_FXH
#define AVATAR_HAIR_VERTEX_FXH

// The shipped vertex stage's input: the skins' without the second texture-coordinate set.
struct AvatarHairVSInput
{
    float3 position : POSITION;
    float4 blendWeights : BLENDWEIGHT;
    uint4 blendIndices : BLENDINDICES;
    float2 texCoord0 : TEXCOORD0;
    float3 normal : NORMAL;
    float3 tangent : TANGENT;
    float3 binormal : BINORMAL;
};

// SkinVSOutput with the shipped stage's TEXCOORD7.
struct AvatarHairVSOutput
{
    float4 position : SV_Position;
    float4 texCoord : TEXCOORD0;
    float3 normal : TEXCOORD1;
    float3 tangent : TEXCOORD2;
    float3 binormal : TEXCOORD3;
    float4 eyeOffset : TEXCOORD4;
    float3 worldPosition : TEXCOORD5;
    float4 lastClipPosition : TEXCOORD6;
    float3 objectPosition : TEXCOORD7;
};

// The shipped Main vertex stage, which is portrait basic's and the glass's
// with one more output: the skins' skinning, the transformed texture
// coordinate in xy and 0 in zw.
AvatarHairVSOutput AvatarHairVS( AvatarHairVSInput input )
{
    SkinVSOutput skin = GetSkinVSOutput( input.position, input.blendWeights, input.blendIndices, float4( SkinTransformUV( input.texCoord0, input.texCoord0 ).xy, 0.0, 0.0 ), input.normal, input.tangent, input.binormal );

    AvatarHairVSOutput output;
    output.position = skin.position;
    output.texCoord = skin.texCoord;
    output.normal = skin.normal;
    output.tangent = skin.tangent;
    output.binormal = skin.binormal;
    output.eyeOffset = skin.eyeOffset;
    output.worldPosition = skin.worldPosition;
    output.lastClipPosition = skin.lastClipPosition;
    // The position as the vertex gives it, before skinning and the world
    // transform, as the shipped stage writes it: the head darkening measures
    // from the head's centre in object space, so it reads this and not the
    // world position.
    output.objectPosition = input.position;
    return output;
}

// The Depth technique's vertex stage: what its pixel stage reads of AvatarHairVS's outputs.
SkinDepthVSOutput AvatarHairDepthVS( AvatarHairVSInput input )
{
    return GetSkinDepthVSOutput( input.position, input.blendWeights, input.blendIndices, float4( SkinTransformUV( input.texCoord0, input.texCoord0 ).xy, 0.0, 0.0 ), input.normal, input.tangent, input.binormal );
}

// The Shadow technique's vertex stage, drawn once per sun cascade with that
// cascade's view projection in PerFrameVS.ViewProjectionMat: the position and
// the texture coordinates as AvatarHairVS writes them, 0 in zw.
SkinShadowVSOutput AvatarHairShadowVS( AvatarHairVSInput input )
{
    SkinShadowVSOutput output;

    float4x3 joints = SkinBlendJoints( input.blendIndices, input.blendWeights );
    float3 worldPosition = SkinWorldPosition( input.position, joints, PerObjectVS.WorldMat );

    output.position = mul( float4( worldPosition, 1.0 ), PerFrameVS.ViewProjectionMat );
    output.texCoord = float4( SkinTransformUV( input.texCoord0, input.texCoord0 ).xy, 0.0, 0.0 );

    return output;
}

// Drawn once per local light that casts, with that light's view projection in PerFrameVS.ViewProjectionMat.
SkinDynamicLightShadowVSOutput AvatarHairDynamicLightShadowVS( AvatarHairVSInput input )
{
    return GetSkinDynamicLightShadowVSOutput( AvatarHairShadowVS( input ) );
}

#endif // AVATAR_HAIR_VERTEX_FXH
