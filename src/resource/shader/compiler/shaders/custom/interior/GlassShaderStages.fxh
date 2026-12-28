// Not in Carbon: the stages the five shipped glass effects under
// res:/graphics/effect.dx11/managed/interior/avatar/ (glassshader,
// glassshader_dxt5n, glassshadercellcube, glassshader_fast and
// glassshader_fast_dxt5n) share byte for byte: the Main vertex stage of both
// Main passes, the transmission tint of Main pass 0, and the Shadow pixel
// stage, for their V5 space entries. Their Picking stages are the skins'
// (SkinVertex.fxh, SkinPicking.fxh), and their Shadow vertex stage is
// SkinVertex.fxh's SkinShadowVS.
// The annotations' UI strings come from the shipped container's interface, as the parameter names do.
//
// The including effect declares, before it includes this file, what
// SkinVertex.fxh asks, and MaterialCutoutColor, GlassTransparencyColor and
// GlassTransparencyOptions, which pass 0's stage reads alike in all five
// effects though their containers flag them differently (the fast effects flag
// no input sRGB), and DiffuseMap with DiffuseMapSampler (AvatarMaterial.fxh).

#ifndef GLASS_SHADER_STAGES_FXH
#define GLASS_SHADER_STAGES_FXH

// --------------------------------------------------------------------------------------------------
// material
// --------------------------------------------------------------------------------------------------

// The Shadow stage's inputs, declared alike by all five containers; it samples
// the cut mask with GlowMapSampler (AvatarMaterial.fxh).
float CutMaskInfluence < string Group = "Cutmask"; string SasUiDescription = ""; bool SasUiVisible = true; > = 0.0;

Texture2D CutMaskMap <bool SasUiVisible = true;>;

// --------------------------------------------------------------------------------------------------
// vertex stage
// --------------------------------------------------------------------------------------------------

// The shipped Main vertex stage's input: the skins' without the second texture-coordinate set.
struct GlassShaderVSInput
{
    float3 position : POSITION;
    float4 blendWeights : BLENDWEIGHT;
    uint4 blendIndices : BLENDINDICES;
    float2 texCoord0 : TEXCOORD0;
    float3 normal : NORMAL;
    float3 tangent : TANGENT;
    float3 binormal : BINORMAL;
};

// The shipped Main vertex stage of both passes: the skins' skinning, with the
// transformed texture coordinate in xy and 0 in zw.
SkinVSOutput GlassShaderVS( GlassShaderVSInput input )
{
    return GetSkinVSOutput( input.position, input.blendWeights, input.blendIndices, float4( SkinTransformUV( input.texCoord0, input.texCoord0 ).xy, 0.0, 0.0 ), input.normal, input.tangent, input.binormal );
}

// --------------------------------------------------------------------------------------------------
// transmission tint
// --------------------------------------------------------------------------------------------------

// What the glass lets through, per channel: DiffuseMap painted over by
// MaterialCutoutColor where its alpha reaches it, mixed in from white by
// GlassTransparencyOptions.x, times GlassTransparencyColor. Pass 0 multiplies
// the target by it, and pass 1's alpha reads it.
float3 GetGlassShaderTint( float4 diffuse )
{
    float cutout = saturate( diffuse.a * MaterialCutoutColor.a );
    float3 base = lerp( diffuse.rgb, MaterialCutoutColor.rgb, cutout );
    return lerp( float3( 1.0, 1.0, 1.0 ), base, GlassTransparencyOptions.x ) * GlassTransparencyColor.rgb;
}

// The lit pass's alpha, in both glass bodies: what the tint holds back, at
// least 0.4, times DiffuseMap's alpha.
float GetGlassShaderAlpha( float4 diffuse )
{
    float3 tint = GetGlassShaderTint( diffuse );
    return max( 1.0 - max( tint.r, max( tint.g, tint.b ) ), 0.4 ) * diffuse.a;
}

// Main pass 0, as shipped: unlit, the tint in colour and 1 in alpha. Carbon
// draws a batch's passes in order (Tr2RenderContext.cpp:418-431), so this pass
// runs first: its blend multiplies the scene behind the glass by the tint, and
// pass 1 then adds the lit glass. No fog or encode is applied here.
// The effect's two-pass design, reproduced as shipped: the target holds
// encoded colour, as the space scene's materials write it, and this pass
// multiplies it by a linear tint.
//
// In thermal view (AvatarViewMode.fxh) glass blocks heat: this pass holds back what is behind by the glass's coverage,
// DiffuseMap's alpha, and the lit pass adds the glass's own heat at that coverage. In night vision it tints as shipped.
float4 GlassShaderTintPS( SkinVSOutput input ) : SV_Target0
{
#if defined( VIEW_MODE ) && VIEW_MODE == VIEW_MODE_THERMAL
    float coverage = DiffuseMap.Sample( DiffuseMapSampler, input.texCoord.xy ).a;
    return float4( 1.0 - coverage, 1.0 - coverage, 1.0 - coverage, 1.0 );
#else
    return float4( GetGlassShaderTint( DiffuseMap.Sample( DiffuseMapSampler, input.texCoord.xy ) ), 1.0 );
#endif
}

// --------------------------------------------------------------------------------------------------
// Shadow
// --------------------------------------------------------------------------------------------------

// The sun cascades' caster: depth only. It cuts as the shipped Shadow stage
// does: half the pixels in a 2x2-pixel checkerboard, so the glass casts a
// partial shadow, and every pixel whose cut mask, combined by CutMaskInfluence
// (a blend from 1 below 1, the mask itself at 1 and above), is under 0.753,
// with no DecalClip; it writes 0 as the quad v5 caster does.
// Departure: no caster distance and slope in the colour, which the shipped stage wrote for interior shadow maps.
float4 GlassShaderShadowPS( SkinShadowVSOutput input ) : SV_Target0
{
    float2 dither = frac( ( input.position.xy - 0.5 ) * 0.5 ) - 0.25;
    if( dither.x * dither.y < 0.0 )
    {
        discard;
    }

    float cutMask = CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r;
    float alpha = CutMaskInfluence < 1.0 ? lerp( 1.0, cutMask, CutMaskInfluence ) : saturate( cutMask );
    if( alpha < 0.753 )
    {
        discard;
    }
    return float4( 0.0, 0.0, 0.0, 0.0 );
}

#endif // GLASS_SHADER_STAGES_FXH
