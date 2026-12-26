// Not in Carbon: the Depth pixel stage of the V5 space versions of the shipped
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double
// and ..._single, which have no Depth technique. It reads only what the two
// share (AvatarMaterial.fxh, AvatarCutoutGlow.fxh, SkinSurface.fxh). Its vertex stage, SkinDepthVS, is in SkinVertex.fxh.
//
// The space depth pass draws Depth (EveSpaceScene.cpp:2189-2190) into a normal
// map read as SpaceSceneNormalMap when SSAO needs one
// (EveSpaceSceneRenderDriver.cpp:973-987), so it clips where Main clips and
// writes Main's shading normal as the quad v5 Depth stage writes its
// normal-mapped one: n * 0.5 + 0.5, alpha 1. NaN where Main's is (the CE-284
// case, GetSkinTangentNormal).

#ifndef SKIN_DEPTH_FXH
#define SKIN_DEPTH_FXH

// Departure: a Depth technique, which the shipped effects do not have.
float4 SkinDepthPS( SkinDepthVSOutput input ) : SV_Target0
{
    float2 normalMap = GetAvatarNormalMapXY( NormalMap.Sample( GlowMapSampler, input.texCoord.xy ) );
    float baseAlpha = DiffuseMap.Sample( DiffuseMapSampler, input.texCoord.xy ).a;
    float3 texNormal = GetSkinTangentNormal( normalMap, GetSkinWrinkles( input.texCoord.xy ), GetMaterialCutout( baseAlpha ) );
    float3 normal = normalize( GetBumpedNormal( texNormal, input.normal, input.tangent, input.binormal, CharacterSpaceSceneData.x ) );

    float alpha = CombineCutMaskAlpha( baseAlpha, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r );
    ClipCutMask( alpha, DecalClip > 0.5 );
    return float4( normal * 0.5 + 0.5, 1.0 );
}

#endif // SKIN_DEPTH_FXH
