// Not in Carbon: the V5 space version of the avatar eye wetness's _dxt5n
// effect, res:/graphics/effect.dx11/managed/interior/avatar/eyewetnessshader_dxt5n,
// for a character drawn in a space scene. Its
// shipped container is byte-identical to eyewetnessshader's but for its source
// hash: the effect reads no normal map, so the name changes nothing. Content
// names each by its own path, so both ship; this entry is eyewetnessshader.fx
// over the same body (EyeWetnessShader.fxh), which says what it keeps and
// what it changes.
//
// Techniques: Main, one pass as shipped, with the shipped render states;
// Picking, as the shipped space V5 Picking. No Shadow, as shipped: the effect has no caster. No
// Depth technique: the wetness is a transparent area, and Carbon's space depth
// pass draws only the opaque, decal and depth lists
// (EveSpaceScene.cpp:2196-2201).

// Not in the shipped effect: the view modes, thermal and night vision (AvatarViewMode.fxh), in which the layer adds nothing.
#pragma permutation(VIEW_MODE, values=(VIEW_MODE_NORMAL, VIEW_MODE_THERMAL, VIEW_MODE_NIGHT))

#include "../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"
#include "../../carbon/include/Carbon/Math.fxh"
#include "SpaceObjectLighting.fxh"
#include "SpaceObjectOutput.fxh"
#include "SpaceObjectShadow.fxh"
#include "CharacterSpaceObjectData.fxh"
#include "../character/CharacterSpaceSceneData.fxh"

EveSpaceSceneDataVS PerFrameVS;
EveSpaceSceneDataPS PerFramePS;
CharacterSkinnedObjectDataVS PerObjectVS;
// Ours: only its character lighting settings are read (EyeWetnessShader.fxh), as eye wetness has no ambient.
CharacterObjectDataPS PerObjectPS;

// EyeWetnessShader.fxh reads the per-frame and per-object data declared above.
#include "EyeWetnessShader.fxh"

// --------------------------------------------------------------------------------------------------
// techniques
// --------------------------------------------------------------------------------------------------

// The shipped states: added to the target, two-sided. The pass sets no depth
// write, so in the space scene's transparent list RM_ALPHA leaves it off
// (Tr2EffectStateManager.cpp:113-142), and with separate alpha off the alpha
// is added as the colour is.
technique Main
{
    pass P0
    {
        SrcBlend = ONE;
        DestBlend = ONE;
        CullMode = NONE;
        AlphaBlendEnable = true;
        VertexShader = compile vs_5_0 EyeWetnessShaderVS();
        PixelShader = compile ps_5_0 EyeWetnessShaderPS();
    }
}

technique Picking
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinPickingVS();
        PixelShader = compile ps_5_0 SkinPickingPS();
    }
}
