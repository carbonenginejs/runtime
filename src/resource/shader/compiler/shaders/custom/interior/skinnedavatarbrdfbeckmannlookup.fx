// Not in Carbon: the avatar Beckmann lookup pass,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfbeckmannlookup,
// which fills a table of the Beckmann distribution by cosine (u) and roughness
// (v). It reads no scene data, so it is the shipped stage as it stands: half the
// tenth root of exp( -tan²θ / m² ) / ( cos⁴θ m² ), in grey, alpha 1.
//
// Written independently, not from CCP's source; the output is checked against the
// shipped effect.
//
// Techniques: Main, drawing a quad already in clip space (AvatarBlit.fxh).

#include "AvatarBlit.fxh"

float4 BeckmannLookupPS( AvatarBlitVSOutput input ) : SV_Target0
{
    float cosine = input.texCoord.x;
    float roughness = input.texCoord.y;
    float tangent = tan( acos( cosine ) );
    float roughness2 = roughness * roughness;
    float cosine2 = cosine * cosine;
    float distribution = exp( -tangent * tangent / roughness2 ) / ( cosine2 * cosine2 * roughness2 );
    float value = 0.5 * pow( distribution, 0.1 );
    return float4( value, value, value, 1.0 );
}

technique Main
{
    pass P0
    {
        VertexShader = compile vs_5_0 AvatarBlitVS();
        PixelShader = compile ps_5_0 BeckmannLookupPS();
    }
}
