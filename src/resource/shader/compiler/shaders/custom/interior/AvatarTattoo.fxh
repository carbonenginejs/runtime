// Not in Carbon: the tattoo projection of the shipped avatar tattoo effects under
// res:/graphics/effect.dx11/managed/interior/avatar/ (skinnedavatartattoobrdf and
// the tattoo baking and picking passes), for their V5 space entries.
//
// Written independently, not from CCP's source. Parameter names, types, defaults
// and annotations follow the shipped effects' interface, as it requires; the
// output is checked against the shipped effect.
//
// A tattoo is projected onto the skin from TattooPosition, in one of two shapes:
// cylindrical (TattooYawPitchRoll.w is 1), wrapped around an axis turned by the
// yaw, pitch and roll in xyz, within TattooDimensions.x of it and half
// TattooDimensions.y along it; or planar (any other w of 0 or more), along the
// normal TattooYawPitchRoll.xyz, faded where the skin turns away from it. A w
// below 0 projects nothing. TattooOptions.x turns the image by degrees, its y
// mirrors it, its zw offset it; TattooPosition.w scales it. Where
// TattooDimensions.z is 1 or more, TattooTextureMask's alpha at the first
// texture coordinate cuts the result.
//
// The including effect declares, before it includes this file, GlowMapSampler
// (AvatarMaterial.fxh) and the vertex output it reads, SkinVSOutput (SkinVertex.fxh).

#ifndef AVATAR_TATTOO_FXH
#define AVATAR_TATTOO_FXH

float4 TattooPosition < string Group = "Tattoo driven"; bool SasUiVisible = true; > = float4( 0.0, 0.0, 0.0, 0.0 );
float4 TattooOptions < string Group = "Tattoo driven"; bool SasUiVisible = true; > = float4( 180.0, 0.0, 0.0, 0.0 );
float3 TattooDimensions < string Group = "Tattoo driven"; bool SasUiVisible = true; > = float3( 0.0, 0.0, 0.0 );
float4 TattooYawPitchRoll < string Group = "Tattoo driven"; bool SasUiVisible = true; > = float4( 0.0, 0.0, 0.0, -1.0 );
float TattooAspectRatio < string Group = "Tattoo driven"; bool SasUiVisible = true; > = 1.0;
Texture2D TattooTextureMask < bool SasUiVisible = true; >;
Texture2D TattooTextureMap < bool SasUiVisible = true; >;

// The shipped containers' sampler for both tattoo maps: clamped, no mips.
SamplerState TattooTextureMaskSampler
{
    MinFilter = Anisotropic;
    MagFilter = Linear;
    MipFilter = None;
    AddressU = Clamp;
    AddressV = Clamp;
    AddressW = Clamp;
    MaxAnisotropy = 16;
};

// The image coordinate mirrored as TattooOptions.y says (x where y is in ( 0, 10 ) or
// 11 or more; y where it is below 10), then turned by TattooOptions.x degrees.
float2 RotateTattoo( float2 value )
{
    bool flipX = ( TattooOptions.y > 0.0 && TattooOptions.y < 10.0 ) || TattooOptions.y >= 11.0;
    value.x = flipX ? -value.x : value.x;
    value.y = TattooOptions.y >= 10.0 ? value.y : -value.y;
    float angle = radians( TattooOptions.x );
    float s = sin( angle );
    float c = cos( angle );
    return float2( c * value.x + s * value.y, -s * value.x + c * value.y );
}

// The tattoo at a pixel: its colour, and the image coordinate it was read at.
struct AvatarTattooProjection
{
    float4 color;
    float2 coordinate;
};

// The tattoo at a skin position and normal, for a projection whose
// TattooYawPitchRoll.w is 0 or more; transparent black outside a cylinder.
AvatarTattooProjection ProjectTattoo( float3 worldPosition, float3 normal, float2 texCoord )
{
    AvatarTattooProjection output;
    output.color = float4( 0.0, 0.0, 0.0, 0.0 );
    output.coordinate = float2( 0.0, 0.0 );
    float3 delta = worldPosition - TattooPosition.xyz;
    if( TattooYawPitchRoll.w == 1.0 )
    {
        // The cylinder's frame from the yaw, pitch and roll.
        float3 s = sin( TattooYawPitchRoll.zxy );
        float3 c = cos( TattooYawPitchRoll.zxy );
        float3 axisX = float3( c.y * c.z + s.x * s.z * s.y, s.z * c.x, s.x * s.z * c.y - s.y * c.z );
        float3 axisHeight = float3( s.x * c.z * s.y - s.z * c.y, c.x * c.z, s.x * c.z * c.y + s.y * s.z );
        float3 axisZ = float3( s.y * c.x, -s.x, c.y * c.x );
        float x = dot( axisX, delta );
        float height = dot( axisHeight, delta );
        float z = dot( axisZ, delta );
        if( TattooDimensions.x >= sqrt( x * x + z * z ) && TattooDimensions.y * 0.5 >= abs( height ) )
        {
            // Around the axis by angle, along it by height.
            float angle = atan2( z, x );
            float2 value = float2( frac( ( angle + 3.1415927410125732 ) * 0.15915493667125702 + TattooOptions.w - 0.25 ) - 0.5, TattooOptions.z - height / TattooDimensions.y );
            value = RotateTattoo( value );
            value.y *= TattooAspectRatio;
            output.coordinate = value / ( TattooPosition.w + 1.0 ) + 0.5;
            output.color = TattooTextureMap.Sample( TattooTextureMaskSampler, output.coordinate );
        }
    }
    else
    {
        // A plane across the normal, faded by how far the skin turns from it.
        float3 axis = normalize( TattooYawPitchRoll.xyz );
        float3 u = float3( axis.z, 0.0, -axis.x );
        float3 v = float3( -axis.x * axis.y, axis.x * axis.x + axis.z * axis.z, -axis.y * axis.z );
        float2 value = float2( dot( delta, u ), dot( delta, v ) ) / ( TattooPosition.w + 1.0 ) - TattooOptions.wz;
        output.coordinate = RotateTattoo( value ) + 0.5;
        float facing = saturate( TattooDimensions.y * dot( normal, axis ) + cos( TattooDimensions.x ) );
        output.color = TattooTextureMap.Sample( TattooTextureMaskSampler, saturate( 1.0 - output.coordinate ) );
        output.color.a *= facing;
    }
    if( TattooDimensions.z >= 1.0 )
    {
        output.color.a = saturate( output.color.a ) * saturate( TattooTextureMask.Sample( TattooTextureMaskSampler, texCoord ).a );
    }
    return output;
}

#endif // AVATAR_TATTOO_FXH
