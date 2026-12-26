// Not in Carbon: the avatar light pre-pass writer for decals,
// res:/graphics/effect.dx11/managed/interior/avatar/lightprepassdecal:
// lightprepass.fx discarding where the diffuse alpha, with the cut mask, is below
// 0.5.

#define LIGHT_PREPASS_DECAL
#include "lightprepass.fx"
