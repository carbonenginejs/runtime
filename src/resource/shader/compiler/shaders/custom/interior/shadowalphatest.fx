// Not in Carbon: the avatar interior shadow caster with alpha test,
// res:/graphics/effect.dx11/managed/interior/avatar/shadowalphatest: shadow.fx
// discarding where the diffuse alpha, with the cut mask, is below 0.77.

#define AVATAR_SHADOW_ALPHA
#include "shadow.fx"
