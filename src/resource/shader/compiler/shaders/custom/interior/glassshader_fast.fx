// Not in Carbon: the V5 space version of res:/graphics/effect.dx11/managed/interior/avatar/glassshader_fast,
// for a character drawn in a space scene: glassshader.fx with AVATAR_GLASS_FAST (GlassShaderSpace.fxh).
// Its shipped stage differs from glassshader's in its interior lighting, which V5 replaces, and in drawing no
// Fresnel term and a reflection weighted by the lights.

#define AVATAR_GLASS_FAST

#include "glassshader.fx"
