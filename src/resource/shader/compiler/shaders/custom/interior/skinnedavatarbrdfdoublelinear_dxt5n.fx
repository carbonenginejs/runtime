// Not in Carbon: the V5 space version of the two-material linear avatar BRDF with a
// two-channel normal map, res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfdoublelinear_dxt5n,
// for a character drawn in a space scene, with AVATAR_LINEAR_DXT5N: the normal is
// read from NormalMap's alpha and green and the material weight from its red. Its
// _fast variant takes this entry. It is skinnedavatarbrdflinear.fx's entry
// with AVATAR_LINEAR_DOUBLE (AvatarLinearSurface.fxh): the weight blends Material
// and Material2, and its Shadow cuts wherever the cut mask is below 0.753, whatever
// DecalClip, as the shipped Shadow stage does. It
// matches the shipped effect's BRDF, its cube reflection and every shipped material input
// (AvatarMaterial.fxh, AvatarCutoutGlow.fxh, AvatarLinearSurface.fxh) and changes only the light source and the output:
// a pixel is lit as the shipped quad v5 space objects are
// (res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth),
// by the scene's ambient, environment map and SH, the sun and the tile's
// opaque local lights, and it writes what they write, fogged sRGB colour and
// the velocity map.
//
// Techniques: Main; Depth, the space depth pass, which writes the shading
// normal; Picking, as the shipped space V5 Picking; Shadow, the sun cascades' caster; DynamicLightShadow, the local lights' caster. The shipped
// vertex stages are byte-identical to the skins', so SkinVertex.fxh serves this effect too.
// Picking's vertex stage is the skins' (SkinVertex.fxh) and its pixel stage the shipped space
// V5 Picking's (SkinPicking.fxh).
//
// Main writes alpha 1 (AvatarSpaceEntry.fxh), which Tr2SSSSS reads. No transparent entry yet.

// Not in the shipped effect: a garment's cloth area takes CLOTH_JOINTS_RING, which reads its joints from the bone ring (SkinVertex.fxh).
#pragma permutation(CLOTH_JOINTS, values=(CLOTH_JOINTS_CONSTANTS, CLOTH_JOINTS_RING))
// Not in the shipped effect: the view modes, thermal and night vision (AvatarViewMode.fxh), at clothing's heat.
#pragma permutation(VIEW_MODE, values=(VIEW_MODE_NORMAL, VIEW_MODE_THERMAL, VIEW_MODE_NIGHT))

#define AVATAR_LINEAR_DXT5N

#define AVATAR_LINEAR_DOUBLE

#include "AvatarLinearEntry.fxh"
