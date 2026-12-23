// Not in Carbon: the Shadow pixel stage of the V5 space entries of the
// two-material single-pass skin, shipped as
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double:
// the opaque entry, skinnedavatarbrdfsinglepassskin_double.fx, and the
// transparent one, skinnedavatarbrdfsinglepassskin_double_transparent.fx.
//
// The including effect includes SkinDoubleSurface.fxh and SkinVertex.fxh.

#ifndef SKIN_DOUBLE_SHADOW_FXH
#define SKIN_DOUBLE_SHADOW_FXH

// The sun cascades' caster: depth only. Its alpha is the shipped Shadow
// stage's, DiffuseMap.a times MaterialDiffuseColor.a combined with the cut
// mask, discarded below 0.753 where DecalClip is above 0.5, as Main and Depth
// discard, and it writes 0 as the quad v5 caster does.
// Departure: the cut only where DecalClip is above 0.5, in place of the shipped stage's cut whatever DecalClip is, which was for interior spot maps: a garment Main draws whole, whose DiffuseMap.a is not coverage, cast nothing.
// Departure: no caster distance and slope in the colour, which the shipped stage wrote for interior shadow maps.
float4 SkinDoubleShadowPS( SkinShadowVSOutput input ) : SV_Target0
{
    float baseAlpha = DiffuseMap.Sample( DiffuseMapSampler, input.texCoord.xy ).a * MaterialDiffuseColor.w;
    float alpha = CombineCutMaskAlpha( baseAlpha, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r );
    ClipCutMask( alpha, DecalClip > 0.5 );
    return float4( 0.0, 0.0, 0.0, 0.0 );
}

#endif // SKIN_DOUBLE_SHADOW_FXH
