// Not in Carbon: the vertex stages of the space versions of the shipped effects
// under res:/graphics/effect.dx11/managed/interior/avatar/:
// skinnedavatarbrdfsinglepassskin_double, ..._single and skinnedavatarbrdflinear,
// whose Main, Shadow and Picking vertex stages are byte-identical, and the shared
// Main and Depth bodies and the Picking stage that portraitbasic, eyeshader,
// skinnedavatarbrdf_detailed and skinnedavatar use (their shipped Main vertex stages
// differ in taking no second texture-coordinate set; SkinUV0VS and SkinUV0DepthVS take
// none).
// Carbon's source tree has no avatar skin effect; this file reproduces what the shipped
// vertex stages compute, reading the space scene's per-frame data.
//
// The including effect declares, before it includes this file:
// - EveSpaceSceneDataVS PerFrameVS;
// - PerObjectVS, holding column_major float4x3 JointMat[69], float4x4 WorldMat,
//   column_major float4x3 JointMatLast[69] and float4x4 WorldMatLast, in the shipped registers
//   and packing: each joint's three registers hold that joint's own rows (the stage blends them), and WorldMat's four
//   registers hold the world transform's rows (translation in the fourth);
// - float4 TransformUV0, the material's texture-coordinate transform.
//
// The entries of the interior pipeline (class D) declare, in place of the space data, the
// interior per-frame data (../cbuffers/Tr2PerFrame.fxh) and PerObjectVS as Carbon's
// InteriorSkinnedObjectDataVS (include/Carbon/InteriorScene/PerObjectData.fxh), and define
// SKIN_VERTEX_INTERIOR: that data holds no last frame, so the main stage writes 0 for
// lastClipPosition, which nothing in those entries reads.
//
// The entries a garment's cloth area draws with also declare, as their first pragma,
// #pragma permutation(CLOTH_JOINTS, values=(CLOTH_JOINTS_CONSTANTS, CLOTH_JOINTS_RING)).
// With CLOTH_JOINTS_RING the joints are read from the space scene's bone ring, BoneTransforms, at
// this frame's offset in PerObjectVS._reserved[0].x and last frame's in .y, as EveChildMesh's
// skinned shaders read theirs at the offsets in its vertex data (EveChildMesh.cpp:896-900); on
// WebGL2 the ring is the draw's bone block and both offsets are 0. A ring joint's three rows are
// the three registers the joint fills in JointMat, so the joint is the same matrix. With
// CLOTH_JOINTS_CONSTANTS, and in the entries without the permutation, they are read from JointMat
// and JointMatLast.
//
// The shipped skinning, kept as it is:
// - all four joints are blended, each scaled by its weight as given; the weights are not
//   normalised;
// - normal, tangent and binormal go through the blended joints and the world transform
//   without translation, inverse transpose or normalisation, each on its own;
// - both texture-coordinate sets take TransformUV0.

#ifndef SKIN_VERTEX_FXH
#define SKIN_VERTEX_FXH

#include "../../carbon/include/Carbon/Math.fxh"

struct SkinVSInput
{
    float3 position : POSITION;
    float4 blendWeights : BLENDWEIGHT;
    uint4 blendIndices : BLENDINDICES;
    float2 texCoord0 : TEXCOORD0;
    float3 normal : NORMAL;
    float3 tangent : TANGENT;
    float3 binormal : BINORMAL;
    float2 texCoord1 : TEXCOORD1;
};

struct SkinPickingVSInput
{
    float3 position : POSITION;
    float2 texCoord0 : TEXCOORD0;
    float4 blendWeights : BLENDWEIGHT;
    uint4 blendIndices : BLENDINDICES;
};

struct SkinVSOutput
{
    float4 position : SV_Position;
    float4 texCoord : TEXCOORD0;
    float3 normal : TEXCOORD1;
    float3 tangent : TEXCOORD2;
    float3 binormal : TEXCOORD3;
    float4 eyeOffset : TEXCOORD4;
    float3 worldPosition : TEXCOORD5;
    float4 lastClipPosition : TEXCOORD6;
};

struct SkinDepthVSOutput
{
    float4 position : SV_Position;
    float4 texCoord : TEXCOORD0;
    float3 normal : TEXCOORD1;
    float3 tangent : TEXCOORD2;
    float3 binormal : TEXCOORD3;
};

struct SkinShadowVSOutput
{
    float4 position : SV_Position;
    float4 texCoord : TEXCOORD0;
};

// The local lights' caster: Shadow's output and the depth along the light's axis.
struct SkinDynamicLightShadowVSOutput
{
    float4 position : SV_Position;
    float4 texCoord : TEXCOORD0;
    float lightDepth : TEXCOORD1;
};

struct SkinPickingVSOutput
{
    float4 position : SV_Position;
    float2 texCoord : TEXCOORD0;
    float4 eyeOffset : TEXCOORD4;
};

// Four joints blended by the vertex's weights as given.
float4x3 SkinBlend( float4x3 joint0, float4x3 joint1, float4x3 joint2, float4x3 joint3, float4 weights )
{
    return joint0 * weights.x + joint1 * weights.y + joint2 * weights.z + joint3 * weights.w;
}

#if defined( CLOTH_JOINTS ) && CLOTH_JOINTS == CLOTH_JOINTS_RING

// Not in the shipped stage: a cloth area's joints from the bone ring, as EveChildMesh's are.
// One joint: three rows with the translation in w, 48 bytes, as mesh/Skinning.fxh declares it.
struct BoneTransform
{
    float4 row0;
    float4 row1;
    float4 row2;
};

StructuredBuffer<BoneTransform> BoneTransforms : register( t0 );

// Joint index of the rows from offset: its three rows are the registers it fills in JointMat, so it is that
// element.
float4x3 GetRingJoint( uint offset, uint index )
{
    BoneTransform bone = BoneTransforms[offset + index];
    return transpose( float3x4( bone.row0, bone.row1, bone.row2 ) );
}

// The four joints the vertex names, blended, from this frame's rows.
float4x3 SkinBlendJoints( uint4 indices, float4 weights )
{
    uint offset = uint( PerObjectVS._reserved[0].x );
    return SkinBlend( GetRingJoint( offset, indices.x ), GetRingJoint( offset, indices.y ), GetRingJoint( offset, indices.z ), GetRingJoint( offset, indices.w ), weights );
}

// The same of last frame's rows, for the velocity map.
float4x3 SkinBlendJointsLast( uint4 indices, float4 weights )
{
    uint offset = uint( PerObjectVS._reserved[0].y );
    return SkinBlend( GetRingJoint( offset, indices.x ), GetRingJoint( offset, indices.y ), GetRingJoint( offset, indices.z ), GetRingJoint( offset, indices.w ), weights );
}

#else

// The four joints the vertex names, blended. They are read from the constant
// buffer here rather than passed as an array, which the printers copy whole.
float4x3 SkinBlendJoints( uint4 indices, float4 weights )
{
    return SkinBlend( PerObjectVS.JointMat[indices.x], PerObjectVS.JointMat[indices.y], PerObjectVS.JointMat[indices.z], PerObjectVS.JointMat[indices.w], weights );
}

#ifndef SKIN_VERTEX_INTERIOR
// The same of last frame's joints, for the velocity map.
float4x3 SkinBlendJointsLast( uint4 indices, float4 weights )
{
    return SkinBlend( PerObjectVS.JointMatLast[indices.x], PerObjectVS.JointMatLast[indices.y], PerObjectVS.JointMatLast[indices.z], PerObjectVS.JointMatLast[indices.w], weights );
}
#endif

#endif

// A local position skinned by the blended joints and placed by the world transform. The world
// transform's registers hold its rows, so with default packing it multiplies from the left.
float3 SkinWorldPosition( float3 position, float4x3 joints, float4x4 world )
{
    float3 skinned = mul( float4( position, 1.0 ), joints );
    return mul( world, float4( skinned, 1.0 ) ).xyz;
}

// A direction through the same linear part, without translation or normalisation.
float3 SkinWorldDirection( float3 direction, float4x3 joints, float4x4 world )
{
    float3 skinned = mul( direction, (float3x3)joints );
    return mul( (float3x3)world, skinned );
}

// Both texture-coordinate sets through TransformUV0: the first in xy, the second in zw.
float4 SkinTransformUV( float2 texCoord0, float2 texCoord1 )
{
    float2 scale = TransformUV0.zw - TransformUV0.xy;
    return float4( TransformUV0.xy + texCoord0 * scale, TransformUV0.xy + texCoord1 * scale );
}

// The Main vertex stage's body for a vertex whose texture coordinates the
// caller has already transformed: SkinVS and SkinUV0VS here, and other entries whose
// shipped stage takes no second set (eye, eye wetness, glass, hair).
SkinVSOutput GetSkinVSOutput( float3 position, float4 blendWeights, uint4 blendIndices, float4 texCoord, float3 normal, float3 tangent, float3 binormal )
{
    SkinVSOutput output;

    float4x3 joints = SkinBlendJoints( blendIndices, blendWeights );
    float3 worldPosition = SkinWorldPosition( position, joints, PerObjectVS.WorldMat );

    output.position = mul( float4( worldPosition, 1.0 ), PerFrameVS.ViewProjectionMat );
    output.texCoord = texCoord;
    output.normal = SkinWorldDirection( normal, joints, PerObjectVS.WorldMat );
    output.tangent = SkinWorldDirection( tangent, joints, PerObjectVS.WorldMat );
    output.binormal = SkinWorldDirection( binormal, joints, PerObjectVS.WorldMat );

    float3 eyeOffset = ExtractEyePosFromViewMatrix( PerFrameVS.ViewInverseTransposeMat ) - worldPosition;
    output.eyeOffset = float4( eyeOffset, length( eyeOffset ) );
    output.worldPosition = worldPosition;

#ifdef SKIN_VERTEX_INTERIOR
    output.lastClipPosition = float4( 0.0, 0.0, 0.0, 0.0 );
#else
    // Not in the shipped stage: the position skinned by last frame's joints and world transform,
    // for the velocity map.
    float4x3 jointsLast = SkinBlendJointsLast( blendIndices, blendWeights );
    float3 worldPositionLast = SkinWorldPosition( position, jointsLast, PerObjectVS.WorldMatLast );
    output.lastClipPosition = mul( float4( worldPositionLast, 1.0 ), PerFrameVS.ViewProjectionLast );
#endif

    return output;
}

// The Depth vertex stage's body, as GetSkinVSOutput's.
SkinDepthVSOutput GetSkinDepthVSOutput( float3 position, float4 blendWeights, uint4 blendIndices, float4 texCoord, float3 normal, float3 tangent, float3 binormal )
{
    SkinDepthVSOutput output;

    float4x3 joints = SkinBlendJoints( blendIndices, blendWeights );
    float3 worldPosition = SkinWorldPosition( position, joints, PerObjectVS.WorldMat );

    output.position = mul( float4( worldPosition, 1.0 ), PerFrameVS.ViewProjectionMat );
    output.texCoord = texCoord;
    output.normal = SkinWorldDirection( normal, joints, PerObjectVS.WorldMat );
    output.tangent = SkinWorldDirection( tangent, joints, PerObjectVS.WorldMat );
    output.binormal = SkinWorldDirection( binormal, joints, PerObjectVS.WorldMat );

    return output;
}

SkinVSOutput SkinVS( SkinVSInput input )
{
    return GetSkinVSOutput( input.position, input.blendWeights, input.blendIndices, SkinTransformUV( input.texCoord0, input.texCoord1 ), input.normal, input.tangent, input.binormal );
}

SkinDepthVSOutput SkinDepthVS( SkinVSInput input )
{
    return GetSkinDepthVSOutput( input.position, input.blendWeights, input.blendIndices, SkinTransformUV( input.texCoord0, input.texCoord1 ), input.normal, input.tangent, input.binormal );
}

// The skins' vertex input without the second texture-coordinate set, for the entries whose
// shipped Main vertex stage takes none (portrait basic, the detailed BRDF, skinnedavatar).
struct SkinUV0VSInput
{
    float3 position : POSITION;
    float4 blendWeights : BLENDWEIGHT;
    uint4 blendIndices : BLENDINDICES;
    float2 texCoord0 : TEXCOORD0;
    float3 normal : NORMAL;
    float3 tangent : TANGENT;
    float3 binormal : BINORMAL;
};

// Their Main vertex stage: the skins' skinning, with the transformed texture coordinate in xy and 0 in zw.
SkinVSOutput SkinUV0VS( SkinUV0VSInput input )
{
    return GetSkinVSOutput( input.position, input.blendWeights, input.blendIndices, float4( SkinTransformUV( input.texCoord0, input.texCoord0 ).xy, 0.0, 0.0 ), input.normal, input.tangent, input.binormal );
}

// Their Depth vertex stage: what its pixel stage reads of SkinUV0VS's outputs.
SkinDepthVSOutput SkinUV0DepthVS( SkinUV0VSInput input )
{
    return GetSkinDepthVSOutput( input.position, input.blendWeights, input.blendIndices, float4( SkinTransformUV( input.texCoord0, input.texCoord0 ).xy, 0.0, 0.0 ), input.normal, input.tangent, input.binormal );
}

// Drawn once per sun cascade, with that cascade's view projection in PerFrameVS.ViewProjectionMat.
SkinShadowVSOutput SkinShadowVS( SkinVSInput input )
{
    SkinShadowVSOutput output;

    float4x3 joints = SkinBlendJoints( input.blendIndices, input.blendWeights );
    float3 worldPosition = SkinWorldPosition( input.position, joints, PerObjectVS.WorldMat );

    output.position = mul( float4( worldPosition, 1.0 ), PerFrameVS.ViewProjectionMat );
    output.texCoord = SkinTransformUV( input.texCoord0, input.texCoord1 );

    return output;
}

// A Shadow vertex output with its depth along the light's axis, the projected position's w.
SkinDynamicLightShadowVSOutput GetSkinDynamicLightShadowVSOutput( SkinShadowVSOutput shadow )
{
    SkinDynamicLightShadowVSOutput output;
    output.position = shadow.position;
    output.texCoord = shadow.texCoord;
    output.lightDepth = shadow.position.w;
    return output;
}

// The Shadow vertex output of a local lights' caster's, for Shadow's pixel stage.
SkinShadowVSOutput GetSkinShadowVSOutput( SkinDynamicLightShadowVSOutput input )
{
    SkinShadowVSOutput output;
    output.position = input.position;
    output.texCoord = input.texCoord;
    return output;
}

// Drawn once per local light that casts, with that light's view projection in PerFrameVS.ViewProjectionMat.
SkinDynamicLightShadowVSOutput SkinDynamicLightShadowVS( SkinVSInput input )
{
    return GetSkinDynamicLightShadowVSOutput( SkinShadowVS( input ) );
}

// The shipped Picking stage: position and first texture-coordinate set only, and the eye offset
// with 1.0 in w where the main stage has its length. Nothing reads texCoord or eyeOffset: the
// Picking pixel stage (SkinPicking.fxh) reads none of its input, and the shipped space V5 Picking's vertex
// stage also writes outputs its pixel stage never reads.
SkinPickingVSOutput SkinPickingVS( SkinPickingVSInput input )
{
    SkinPickingVSOutput output;

    float4x3 joints = SkinBlendJoints( input.blendIndices, input.blendWeights );
    float3 worldPosition = SkinWorldPosition( input.position, joints, PerObjectVS.WorldMat );

    output.position = mul( float4( worldPosition, 1.0 ), PerFrameVS.ViewProjectionMat );
    output.texCoord = SkinTransformUV( input.texCoord0, input.texCoord0 ).xy;
    output.eyeOffset = float4( ExtractEyePosFromViewMatrix( PerFrameVS.ViewInverseTransposeMat ) - worldPosition, 1.0 );

    return output;
}

#endif // SKIN_VERTEX_FXH
