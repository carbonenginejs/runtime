// Not in Carbon: the V5 space version of res:/graphics/effect.dx11/managed/interior/avatar/eyeshader_fast,
// for a character drawn in a space scene: eyeshader.fx with AVATAR_EYE_FAST (EyeShaderSurface.fxh).
// Its shipped stage differs from eyeshader's in its interior lighting, which V5 replaces, and in drawing
// no parallax, caustic lobe or reflection.

#define AVATAR_EYE_FAST

#include "eyeshader.fx"
