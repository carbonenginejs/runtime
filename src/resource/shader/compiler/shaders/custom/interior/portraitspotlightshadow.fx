// Not in Carbon: the avatar portrait spotlight shadow caster,
// res:/graphics/effect.dx11/managed/interior/avatar/portraitspotlightshadow,
// which draws the skin into an interior spotlight's shadow map. It keeps its
// interior inputs (AvatarInteriorData.fxh); nothing in a space scene draws it.
//
// Written independently, not from CCP's source. Parameter names, types, defaults
// and annotations follow the shipped effects' interface, as it requires; the
// output is checked against the shipped effect.
//
// It writes, in rgb, the distance to the light (the pass's eye) over the pass's
// radius less 0.015, plus a bias of twice its larger screen-space change (at
// most 0.005); in alpha, the cut mask's share taken in by CutMaskInfluence,
// discarding where that is below 0.753.
//
// Techniques: Main, with the shipped pass's state (no blending), on the skins'
// vertex stage.

#include "AvatarInteriorData.fxh"

float CutMaskInfluence < string Group = "Cutmask"; string SasUiDescription = ""; bool SasUiVisible = true; > = 0.0;
Texture2D CutMaskMap < bool SasUiVisible = true; >;

// The shipped container's sampler, with its name.
SamplerState GlowMapSampler
{
    MinFilter = Anisotropic;
    MagFilter = Linear;
    MipFilter = Linear;
    AddressU = Wrap;
    AddressV = Wrap;
    AddressW = Clamp;
    MaxAnisotropy = 4;
};

float4 PortraitShadowPS( SkinVSOutput input ) : SV_Target0
{
    float mask = CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).x;
    float alpha = CutMaskInfluence < 1.0 ? lerp( 1.0, mask, CutMaskInfluence ) : saturate( mask );
    if( alpha < 0.753 )
    {
        discard;
    }
    float depth = length( input.eyeOffset.xyz ) / ( PerFramePS.radius - 0.015 );
    float bias = min( 2.0 * max( abs( ddx_coarse( depth ) ), abs( ddy_coarse( depth ) ) ), 0.005 );
    return float4( depth + bias, depth + bias, depth + bias, alpha );
}

technique Main
{
    pass P0
    {
        AlphaBlendEnable = false;
        VertexShader = compile vs_5_0 SkinVS();
        PixelShader = compile ps_5_0 PortraitShadowPS();
    }
}
