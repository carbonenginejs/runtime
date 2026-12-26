// Not in Carbon: the declarations the interior-pipeline avatar passes (the light
// pre-pass, light map bake and interior shadow passes under
// res:/graphics/effect.dx11/managed/interior/avatar/) share in their entries
// here. They keep the inputs their shipped stages read, which only an interior
// scene's renderer fills: the interior per-frame data (Tr2PerFrame.fxh, from
// Carbon's Tr2PerFrame structs), or, for the shadow casters, which define
// AVATAR_INTERIOR_SHADOW, Carbon's InteriorSceneDataVS and the shadow pass's
// Tr2PerFrameShadow.fxh; Carbon's InteriorSkinnedObjectDataVS as PerObjectVS; and
// their textures as their shipped stages declare them, without the sRGB decode
// the V5 material entries take (AvatarMaterial.fxh). The skins' vertex stages
// (SkinVertex.fxh) read them with SKIN_VERTEX_INTERIOR defined. Nothing in a space
// scene draws these passes.

#ifndef AVATAR_INTERIOR_DATA_FXH
#define AVATAR_INTERIOR_DATA_FXH

#ifdef AVATAR_INTERIOR_SHADOW
#include "../../carbon/include/Carbon/InteriorScene/PerSceneData.fxh"
#include "../cbuffers/Tr2PerFrameShadow.fxh"
InteriorSceneDataVS PerFrameVS;
#else
#include "../cbuffers/Tr2PerFrame.fxh"
#endif
#include "../../carbon/include/Carbon/InteriorScene/PerObjectData.fxh"
#include "../../carbon/include/Carbon/Math.fxh"

// The texture-coordinate transform the vertex stages read, as the shipped effects declare it,
// unless AvatarMaterial.fxh, included first, has declared it (the light map unwraps take the
// skins' surface).
#ifndef AVATAR_MATERIAL_FXH
float4 TransformUV0 < string SasUiDescription = "Transformation data of UV set #0"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 1.0, 1.0 );
#endif

InteriorSkinnedObjectDataVS PerObjectVS;

#define SKIN_VERTEX_INTERIOR
#include "SkinVertex.fxh"

#endif // AVATAR_INTERIOR_DATA_FXH
