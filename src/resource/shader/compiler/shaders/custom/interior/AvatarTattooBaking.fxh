// Not in Carbon: the vertex stage of the shipped avatar tattoo baking passes,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatartattoobaking and
// skinnedavatartattoomaskbaking, for their V5 space entries.
//
// Written independently, not from CCP's source. Parameter names, types, defaults
// and annotations follow the shipped effects' interface, as it requires; the
// output is checked against the shipped effect.
//
// A baking pass draws the skin into its texture: each vertex is placed at its
// transformed first texture coordinate, moved by TattooVSUVTransform.xy and
// scaled by its zw, in place of its screen position; the rest of the output is
// SkinUV0VS's.
//
// The including effect includes SkinVertex.fxh before this file.

#ifndef AVATAR_TATTOO_BAKING_FXH
#define AVATAR_TATTOO_BAKING_FXH

float4 TattooVSUVTransform < string Group = "Tattoo driven"; bool SasUiVisible = true; > = float4( 0.0, 0.0, 1.0, 1.0 );

// SkinUV0VS's output, drawn at the texture coordinate: u across, v down.
SkinVSOutput AvatarTattooBakingVS( SkinUV0VSInput input )
{
    SkinVSOutput output = SkinUV0VS( input );
    float2 uv = output.texCoord.xy;
    output.position = float4( 2.0 * TattooVSUVTransform.z * ( uv.x + TattooVSUVTransform.x ) - 1.0,
        1.0 + 2.0 * TattooVSUVTransform.w * ( TattooVSUVTransform.y - uv.y ), 0.0, 1.0 );
    return output;
}

#endif // AVATAR_TATTOO_BAKING_FXH
