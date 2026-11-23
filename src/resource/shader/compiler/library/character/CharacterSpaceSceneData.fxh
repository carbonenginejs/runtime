// Not in Carbon: the per-frame values a character effect reads in a space
// scene that Carbon's space per-frame buffers do not hold
// (include/Carbon/SpaceScene/PerSceneData.fxh). The interior scene gives both
// in its own per-frame buffer (Tr2PerFramePSData, Tr2ConstantBufferFormats.h:84
// and :89).
//
// An AutoRegister variable, as Carbon's scene values outside the per-frame
// buffers are (OcclusionBufferOffset, include/Carbon/SpaceScene/EveOccluder.fxh:11,
// registered by EveOccluder.cpp:158): whatever draws the characters of an
// interior scene inside a space scene registers it in the global variable
// store under this name. Nothing registers it yet; the default is an
// unmirrored view.

#ifndef CHARACTERSPACESCENEDATA_FXH
#define CHARACTERSPACESCENEDATA_FXH

// x - cullDirection: 1, or -1 where the view is mirrored (Tr2InteriorScene.cpp:1331 fills 1)
// y - radius: the radius of the light a Shadow technique casts for (Tr2InteriorScene.cpp:795)
float4 CharacterSpaceSceneData <bool AutoRegister = true;> = float4( 1.0, 1.0, 0.0, 0.0 );

#endif // CHARACTERSPACESCENEDATA_FXH
