// Not in Carbon: the per-frame values a character effect reads in a space
// scene that Carbon's space per-frame buffers do not hold
// (include/Carbon/SpaceScene/PerSceneData.fxh). The interior scene gives x in its
// own per-frame buffer (Tr2PerFramePSData, Tr2ConstantBufferFormats.h:84); z,
// the sun scale, is ours, so an interior scene can keep the space
// scene's sun from its characters; y, the hair shadow dither, is ours.
//
// An AutoRegister variable, as Carbon's scene values outside the per-frame
// buffers are (OcclusionBufferOffset, include/Carbon/SpaceScene/EveOccluder.fxh:11,
// registered by EveOccluder.cpp:158; PickingComponents, registered by
// Tr2InteriorScene.cpp:169). CjsSpaceInterior registers it on the global store.
// Where no store holds it, the default is an unmirrored view, the shipped hair
// shadow and the full sun.

#ifndef CHARACTERSPACESCENEDATA_FXH
#define CHARACTERSPACESCENEDATA_FXH

// x - cullDirection: 1, or -1 where the view is mirrored (Tr2InteriorScene.cpp:1331 fills 1)
// y - hair shadow dither: 1 where hair casts by its map's alpha (CjsSpaceInterior's characterHairShadowDither), 0 for
//     the shipped checkerboard
// z - sun scale: what the sun's radiance is multiplied by, 1, or 0 where the interior keeps the sun from its characters
float4 CharacterSpaceSceneData <bool AutoRegister = true;> = float4( 1.0, 0.0, 1.0, 0.0 );

// Ours: the environment reflection's gain (SkinReflection.fxh), which CjsSpaceInterior registers on the global
// store from its reflectionScale: x skin, y garments; z and w unused. At 0 nothing is added.
float4 CharacterSpaceReflection <bool AutoRegister = true;> = float4( 1.0, 1.0, 1.0, 0.0 );

#endif // CHARACTERSPACESCENEDATA_FXH
