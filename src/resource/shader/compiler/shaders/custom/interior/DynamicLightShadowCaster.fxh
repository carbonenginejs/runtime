// Not in Carbon: the depth a character writes into the local lights' shadow
// atlas, by the shipped interior skin Shadow technique's method
// (res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double,
// technique Shadow): its pixel stage writes the distance from the light over
// the light's radius less 0.015, pushed back by min(2 * max(|ddx|, |ddy|), 0.005)
// of it, and the shipped receiver divides its own distance by the radius
// itself, so the 0.015 pushes the caster back too. Here the distance goes into
// the local lights' reversed depth, z = -b + radius * b / depth with
// b = 1 / 999 (Carbon/SpaceScene/DynamicLighting.fxh:351-354), from which
// the pixel's z and depth give the radius back. The derivatives are taken
// before the caller's cut.

#ifndef DYNAMICLIGHTSHADOWCASTER_FXH
#define DYNAMICLIGHTSHADOWCASTER_FXH

struct DynamicLightShadowOutput
{
    float4 color : SV_Target0;
    float depth : SV_Depth;
};

// z is the pixel's reversed depth (SV_Position.z), lightDepth its depth along
// the light's axis (the projected position's w).
DynamicLightShadowOutput GetDynamicLightShadowOutput( float z, float lightDepth )
{
    const float b = 1.0 / 999.0;
    float radius = ( z + b ) * lightDepth / b;
    float distance = lightDepth / ( radius - 0.015 );
    float slopeBias = min( 2.0 * max( abs( ddx( distance ) ), abs( ddy( distance ) ) ), 0.005 );

    DynamicLightShadowOutput output;
    output.color = float4( 0.0, 0.0, 0.0, 0.0 );
    output.depth = -b + b / ( distance + slopeBias );
    return output;
}

#endif // DYNAMICLIGHTSHADOWCASTER_FXH
