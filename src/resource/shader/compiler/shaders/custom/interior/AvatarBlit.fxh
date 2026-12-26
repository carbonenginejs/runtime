// Not in Carbon: the vertex stage of the shipped avatar lookup and scatter passes
// under res:/graphics/effect.dx11/managed/interior/avatar/ (the Beckmann lookup
// and the light map scatter), which draw a quad already in clip space.
//
// Written independently, not from CCP's source; the output is checked against the
// shipped effect.

#ifndef AVATAR_BLIT_FXH
#define AVATAR_BLIT_FXH

struct AvatarBlitVSInput
{
    float4 position : POSITION;
    float2 texCoord0 : TEXCOORD0;
};

struct AvatarBlitVSOutput
{
    float4 position : SV_Position;
    float2 texCoord : TEXCOORD0;
};

// The position and first texture coordinate as given.
AvatarBlitVSOutput AvatarBlitVS( AvatarBlitVSInput input )
{
    AvatarBlitVSOutput output;
    output.position = input.position;
    output.texCoord = input.texCoord0;
    return output;
}

#endif // AVATAR_BLIT_FXH
