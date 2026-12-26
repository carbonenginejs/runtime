// Not in Carbon: the V5 space version of the additive portrait BRDF,
// res:/graphics/effect.dx11/managed/interior/avatar/portraitbasicadditive, for a
// character drawn in a space scene: portraitbasic.fx with PORTRAIT_BASIC_ADDITIVE.
// Its shipped stages are portraitbasic's; only the Main pass's states differ, adding
// the colour to the target with no depth write.

#define PORTRAIT_BASIC_ADDITIVE

#include "portraitbasic.fx"
