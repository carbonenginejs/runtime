// Not in Carbon: the V5 space version of res:/graphics/effect.dx11/managed/interior/avatar/glassshader_fast_dxt5n,
// for a character drawn in a space scene: glassshader.fx with AVATAR_GLASS_FAST (GlassShaderSpace.fxh) and AVATAR_NORMAL_DXT5N (AvatarMaterial.fxh), the normal read from alpha and green.
// Its shipped stage differs from glassshader's in its interior lighting, which V5 replaces, and in drawing no
// Fresnel term and a reflection weighted by the lights.

#define AVATAR_GLASS_FAST
#define AVATAR_NORMAL_DXT5N

#include "glassshader.fx"
