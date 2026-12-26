// Not in Carbon: the pixel stage and parameters of the shipped avatar sculpting
// overlays, res:/graphics/effect.dx11/managed/interior/avatar/sculptingoverlay and
// sculptingoverlay_noz, for their V5 space entries.
//
// Written independently, not from CCP's source. Parameter names, types, defaults
// and annotations follow the shipped effects' interface, as it requires; the
// output is checked against the shipped effect.
//
// The overlay marks the sculpting zone SculptingZoneColor.w names in ZoneMap (its
// x is the zone, its y the strength) with SculptingZoneColor over a hex grid,
// and pulses a ring around SculptingMousePos (xyz, radius in w) in
// SculptingMouseColor as Time passes. It is cut below a world height of -0.025
// and faded in up to 0; it writes nothing where SculptingZoneColor.w is 0. It
// reads no light, and writes its colour with alpha 0.1.
//
// The including effect includes AvatarMaterial.fxh (TransformUV0) and
// SkinVertex.fxh (SkinVSOutput) before this file.

#ifndef SCULPTING_OVERLAY_FXH
#define SCULPTING_OVERLAY_FXH

float4 SculptingMousePos < string Component1 = "Mouse X"; string Component2 = "Mouse Y"; string Component3 = "Mouse Z"; string Component4 = "Radius"; string Group = "Sculpting"; string SasUiDescription = "( X, Y, Z, radius )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 0.0, 0.5 );
float4 SculptingMouseColor < string Group = "Sculpting"; string SasUiDescription = "Color"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.20000000298023224, 0.20000000298023224, 1.0, 1.0 );
float4 SculptingZoneColor < string Group = "Sculpting"; string SasUiDescription = "Color"; bool SasUiVisible = true; > = float4( 0.20000000298023224, 0.10000000149011612, 1.0, 0.0 );
float4 SculptingTexture < string Component1 = "Tiling"; string Component2 = "ShiftX"; string Component3 = "ShiftY"; string Component4 = "Intensity"; string Group = "Sculpting"; string SasUiDescription = "( Tiling, ShiftX, ShiftY, Intensity )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 40.0, 0.10000000149011612, 0.0, 0.0 );
float Time;
Texture2D ZoneMap;
Texture2D HexGridMap;

// The shipped containers' samplers, with their names: wrapped for the grid,
// clamped for the zone map.
SamplerState HexGridSampler
{
    MinFilter = Anisotropic;
    MagFilter = Linear;
    MipFilter = Linear;
    AddressU = Wrap;
    AddressV = Wrap;
    AddressW = Clamp;
    MaxAnisotropy = 16;
};
SamplerState ShadowCubeMap0Sampler
{
    MinFilter = Anisotropic;
    MagFilter = Linear;
    MipFilter = Linear;
    AddressU = Clamp;
    AddressV = Clamp;
    AddressW = Clamp;
    MaxAnisotropy = 16;
};

float4 SculptingPS( SkinVSOutput input ) : SV_Target0
{
    if( input.worldPosition.z < -0.025 )
    {
        return float4( 0.0, 0.0, 0.0, 0.0 );
    }
    float fade = input.worldPosition.z < 0.0 ? ( input.worldPosition.z + 0.025 ) * 40.0 : 1.0;
    if( SculptingZoneColor.w == 0.0 )
    {
        return float4( 0.0, 0.0, 0.0, 0.0 );
    }

    // The zone at the untransformed texture coordinate, over the grid.
    float2 uv = ( input.texCoord.xy - TransformUV0.xy ) / ( TransformUV0.zw - TransformUV0.xy );
    float2 zone = ZoneMap.Sample( ShadowCubeMap0Sampler, uv ).xy;
    float3 grid = HexGridMap.Sample( HexGridSampler, uv * SculptingTexture.x + SculptingTexture.yz ).xyz;
    float selected = 1.0 - min( abs( zone.x - SculptingZoneColor.w ) * 1000.0, 1.0 );
    float3 color = selected * zone.y * zone.y * SculptingZoneColor.xyz * grid;

    // The pulse around the mouse.
    float radial = 1.0 - saturate( length( input.worldPosition - SculptingMousePos.xyz ) / SculptingMousePos.w );
    float pulse = radial * ( sin( frac( radial + Time ) * 6.283180236816406 ) * 0.5 + 0.5 );
    float pulse2 = pulse * pulse;
    float pulse6 = pulse2 * pulse2 * pulse2;
    float3 mouse = ( color * 1.9 + 0.05 ) * pulse6 * 50.0 + pow( radial, 30.0 ) * 5.0;

    color = ( mouse * SculptingMouseColor.xyz + color * 2.0 ) * fade * 0.5;
    return float4( color, 0.1 );
}

#endif // SCULPTING_OVERLAY_FXH
