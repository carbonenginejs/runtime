// Not in Carbon: the V5 space version of res:/graphics/effect.dx11/managed/interior/avatar/eyeshader_dxt5n,
// for a character drawn in a space scene: eyeshader.fx with AVATAR_NORMAL_DXT5N (AvatarMaterial.fxh),
// as its shipped stages differ from eyeshader's only in reading the normal from NormalMap's alpha and green.

#define AVATAR_NORMAL_DXT5N

#include "eyeshader.fx"
