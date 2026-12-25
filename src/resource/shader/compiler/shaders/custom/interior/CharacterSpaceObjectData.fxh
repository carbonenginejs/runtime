// The per-object constant buffers of a skinned character drawn in a space
// scene, for the V5 character entries in this folder. Ours, from the
// character's, with the changes the space scene needs. No writer of their
// own fills these buffers. Not in Carbon:
// Carbon draws no interior object in a space scene, so it has no such pair; it
// pairs its interior per-object structs (include/Carbon/InteriorScene/PerObjectData.fxh)
// and its space ones (include/Carbon/SpaceScene/PerObjectData.fxh) the same way.
//
// The vertex struct starts as Carbon's InteriorSkinnedObjectDataVS, so what
// Tr2PerAreaDataSkinned and Tr2PerObjectDataSkinned write lands where they
// write it: JointMat in registers 0-206 and WorldMat in 207-210, Carbon's
// matrix rows as registers (Tr2PerObjectData.cpp:102, :171). WorldPos (register 211) is left out; nothing
// reads it. Carbon also writes its mirror matrix at register
// TR2_MAX_BONES_PER_MESHAREA * 3 + 5 = 212 (Tr2PerObjectData.cpp:103, :118,
// :128-133), so registers 211-215 are kept from Carbon's writes, and last frame's joints and
// world transform, for the velocity map, follow at 216-422 and 423-426. The
// vertex buffer is 427 registers (6832 bytes). Register 211 holds a cloth area's
// bone ring offsets, this frame's, last frame's and the joint count, which the
// CLOTH_JOINTS_RING permutation reads (SkinVertex.fxh).
//
// Because the world matrices hold Carbon's rows, a position goes through them
// as mul( WorldMat, float4( position, 1.0 ) ), and a joint as
// mul( float4( position, 1.0 ), JointMat[i] ).
//
// The pixel struct holds the SH lighting, packed as
// EveSpaceObjectDataPS.ShLighting is (see EvaluateShLighting,
// SpaceObjectLighting.fxh), then the ambient of the interior the character is
// in, linear, which the entries take in place of the space scene's
// (GetAvatarSpaceAmbient, AvatarSpaceEntry.fxh).

#ifndef CHARACTERSPACEOBJECTDATA_FXH
#define CHARACTERSPACEOBJECTDATA_FXH

struct CharacterSkinnedObjectDataVS
{
    // As InteriorSkinnedObjectDataVS: each joint a column-major 4x3, three registers.
    column_major float4x3 JointMat[69];
    float4x4 WorldMat;
    // Registers 211-215: Carbon's WorldPos and mirror matrix, not read. A cloth area's bone ring
    // offsets in _reserved[0]: this frame's, last frame's and the joint count.
    float4 _reserved[5];
    // Last frame's JointMat and WorldMat, in the same forms.
    column_major float4x3 JointMatLast[69];
    float4x4 WorldMatLast;
};

struct CharacterObjectDataPS
{
    // SH lighting coefficients, as EveSpaceObjectDataPS.ShLighting.
    float4 ShLighting[7];
    // The interior's ambient, linear; .rgb is read.
    float4 AmbientColor;
};

#endif // CHARACTERSPACEOBJECTDATA_FXH
