// Not in Carbon: the Shadow pixel stage of the V5 space entries of the gamma
// avatar BRDF, shipped as
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdf:
// the opaque entry, skinnedavatarbrdf.fx, and the transparent one,
// skinnedavatarbrdf_transparent.fx.
//
// The including effect includes AvatarBrdfSurface.fxh and SkinVertex.fxh.

#ifndef AVATAR_BRDF_SHADOW_FXH
#define AVATAR_BRDF_SHADOW_FXH

// The sun cascades' caster: depth only. It cuts as the shipped Shadow stage
// does, the cut mask alone combined with an alpha of 1 (no DiffuseMap),
// discarded below 0.753 where DecalClip is above 0.5 (everywhere for the
// two-material variant, AVATAR_BRDF_DOUBLE, as its shipped Shadow stage; nowhere
// with AVATAR_BRDF_NO_CLIP), and writes 0 as the quad v5 caster does.
// Departure: no caster distance and slope in the colour, which the shipped stage wrote for interior shadow maps.
float4 AvatarBrdfShadowPS( SkinShadowVSOutput input ) : SV_Target0
{
#ifndef AVATAR_BRDF_NO_CLIP
    float alpha = CombineCutMaskAlpha( 1.0, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r );
#ifdef AVATAR_BRDF_DOUBLE
    ClipCutMask( alpha, true );
#else
    ClipCutMask( alpha, DecalClip > 0.5 );
#endif
#endif
    return float4( 0.0, 0.0, 0.0, 0.0 );
}

#endif // AVATAR_BRDF_SHADOW_FXH
