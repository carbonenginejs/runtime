// Not in Carbon: the V5 space version of the detailed gamma avatar BRDF,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdf_detailed,
// for a character drawn in a space scene. It is skinnedavatarbrdf.fx's entry with
// the three defines its shipped stage takes (AvatarBrdfSurface.fxh):
// AVATAR_BRDF_UNTINTED, white in place of MaterialDiffuseColor and the ( 0.0175, 0.01 ) normal bias;
// AVATAR_BRDF_DETAIL, NormalDetailMap tiled by NormalDetailTiling and scaled by
// NormalDetailStrength, added to the normal; AVATAR_BRDF_NO_CLIP, so Main, Depth and
// Shadow never discard. The shipped Main vertex stage takes no second texture-coordinate
// set, so AVATAR_BRDF_UV0 gives Main and Depth one that takes the first only.
// It matches the shipped effect's BRDF, its cube reflection and every shipped material
// input (AvatarMaterial.fxh, AvatarCutoutGlow.fxh, AvatarBrdfSurface.fxh) and changes
// the light source, the colour space and the output as skinnedavatarbrdf.fx does: a
// pixel is lit as the shipped quad v5 space objects are
// (res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth),
// by the scene's ambient, environment map and SH, the sun and the tile's
// opaque local lights, and it writes what they write, fogged sRGB colour and
// the velocity map.
// Departure: the shipped gamma-space lighting, under linear light colours, not reproduced.
//
// Techniques: Main; Depth, the space depth pass, which writes the shading
// normal; Picking, as the shipped space V5 Picking; Shadow, the sun cascades' caster;
// DynamicLightShadow, the local lights' caster. Shadow and Picking take the skins'
// vertex stages (SkinVertex.fxh), as the shipped Shadow and Picking take the skinned
// avatar's.
//
// Main writes alpha 1 (AvatarSpaceEntry.fxh), which Tr2SSSSS reads. No transparent entry.

// Not in the shipped effect: a garment's cloth area takes CLOTH_JOINTS_RING, which reads its joints from the bone ring (SkinVertex.fxh).
#pragma permutation(CLOTH_JOINTS, values=(CLOTH_JOINTS_CONSTANTS, CLOTH_JOINTS_RING))
// Not in the shipped effect: the view modes, thermal and night vision (AvatarViewMode.fxh), at clothing's heat.
#pragma permutation(VIEW_MODE, values=(VIEW_MODE_NORMAL, VIEW_MODE_THERMAL, VIEW_MODE_NIGHT))

#define AVATAR_BRDF_UNTINTED
#define AVATAR_BRDF_NO_CLIP
#define AVATAR_BRDF_DETAIL
#define AVATAR_BRDF_UV0

#include "AvatarBrdfEntry.fxh"
