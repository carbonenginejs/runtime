// Not in Carbon: the Shadow pixel stage of the V5 space entries of the
// two-material single-pass skin, shipped as
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double:
// the opaque entry, skinnedavatarbrdfsinglepassskin_double.fx, and the
// transparent one, skinnedavatarbrdfsinglepassskin_double_transparent.fx.
//
// The including effect includes SkinDoubleSurface.fxh and SkinVertex.fxh.

#ifndef SKIN_DOUBLE_SHADOW_FXH
#define SKIN_DOUBLE_SHADOW_FXH

// The sun cascades' caster: depth only. It cuts as the shipped Shadow stage
// does, DiffuseMap.a times MaterialDiffuseColor.a combined with the cut mask,
// discarded below 0.753 whatever DecalClip is, and writes 0 as the quad v5
// caster does.
// Departure: no caster distance and slope in the colour, which the shipped stage wrote for interior shadow maps.
float4 SkinDoubleShadowPS( SkinShadowVSOutput input ) : SV_Target0
{
    float baseAlpha = DiffuseMap.Sample( DiffuseMapSampler, input.texCoord.xy ).a * MaterialDiffuseColor.w;
    float alpha = CombineCutMaskAlpha( baseAlpha, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r );
    ClipCutMask( alpha, true );
    return float4( 0.0, 0.0, 0.0, 0.0 );
}

#endif // SKIN_DOUBLE_SHADOW_FXH
