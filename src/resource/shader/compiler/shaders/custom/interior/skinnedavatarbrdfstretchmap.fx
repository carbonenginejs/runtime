// Not in Carbon: the avatar stretch map pass,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfstretchmap,
// which measures in texture space how far the skinned skin stretches, for the
// light map scatter (lightmapscatter.fx). It belongs to the interior's light map
// bake and keeps its interior inputs (AvatarInteriorData.fxh); nothing in a
// space scene draws it.
//
// Written independently, not from CCP's source; the output is checked against the
// shipped effect.
//
// Its vertex stage places each vertex at its untransformed first texture
// coordinate and passes on its skinned world position; its pixel stage writes
// 0.0001 over the length of that position's screen-space change, across in x and
// down in y, with 0 and 1 in z and w.
//
// Techniques: Main, with the shipped pass's states (no culling, no blending).

#include "AvatarInteriorData.fxh"

struct StretchMapVSOutput
{
    float4 position : SV_Position;
    float3 worldPosition : TEXCOORD5;
};

StretchMapVSOutput StretchMapVS( SkinUV0VSInput input )
{
    StretchMapVSOutput output;
    output.position = float4( input.texCoord0 * float2( 2.0, -2.0 ) + float2( -1.0, 1.0 ), 0.0, 1.0 );
    float4x3 joints = SkinBlendJoints( input.blendIndices, input.blendWeights );
    output.worldPosition = SkinWorldPosition( input.position, joints, PerObjectVS.WorldMat );
    return output;
}

float4 StretchMapPS( StretchMapVSOutput input ) : SV_Target0
{
    float2 stretch = 1.0 / float2( length( ddx_coarse( input.worldPosition ) ), length( ddy_coarse( input.worldPosition ) ) );
    return float4( stretch * 0.0001, 0.0, 1.0 );
}

technique Main
{
    pass P0
    {
        CullMode = NONE;
        AlphaBlendEnable = false;
        VertexShader = compile vs_5_0 StretchMapVS();
        PixelShader = compile ps_5_0 StretchMapPS();
    }
}
