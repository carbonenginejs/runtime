// Not in Carbon: the V5 space version of the avatar sculpting overlay,
// res:/graphics/effect.dx11/managed/interior/avatar/sculptingoverlay, and, with
// SCULPTING_OVERLAY_NO_Z defined, of sculptingoverlay_noz. The shipped stage
// reads no light (SculptingOverlay.fxh), so only its declarations change here:
// the space scene's per-frame and per-object data and the skins' vertex stage.
//
// Techniques: Main, with the shipped pass's states: added over what is drawn,
// no culling, no depth write, depth test always passing; depth enabled, or with
// SCULPTING_OVERLAY_NO_Z disabled. The shipped vertex stage takes no second
// texture-coordinate set, so Main takes SkinUV0VS.

#include "../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"
#include "../../carbon/include/Carbon/Math.fxh"
#include "SpaceObjectLighting.fxh"
#include "CharacterSpaceObjectData.fxh"
#include "AvatarMaterial.fxh"

EveSpaceSceneDataVS PerFrameVS;
CharacterSkinnedObjectDataVS PerObjectVS;

// The vertex stage (SkinVertex.fxh) reads the per-frame and per-object data declared above.
#include "SkinVertex.fxh"
#include "SculptingOverlay.fxh"

technique Main
{
    pass P0
    {
#ifdef SCULPTING_OVERLAY_NO_Z
        ZEnable = false;
#else
        ZEnable = true;
#endif
        ZWriteEnable = false;
        SrcBlend = ONE;
        DestBlend = ONE;
        CullMode = NONE;
        ZFunc = ALWAYS;
        AlphaBlendEnable = true;
        BlendOp = ADD;
        VertexShader = compile vs_5_0 SkinUV0VS();
        PixelShader = compile ps_5_0 SculptingPS();
    }
}
