// Not in Carbon: the V5 space entry of the avatar fur shells, shipped as
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarfurshells
// (five passes) and skinnedavatarfurshells_fast and _fast_dxt5n (the first pass
// alone, with no output curve), shared by skinnedavatarfurshells.fx and
// skinnedavatarfurshells_fast.fx, which defines AVATAR_FUR_FAST.
//
// Written independently, not from CCP's source. Parameter names, types, defaults
// and annotations follow the shipped effects' interface, as it requires; the
// output is checked against the shipped effect.
//
// Each pass draws the skin again as a shell pushed out along the normal and down
// by gravityOffset; the passes after the first comb their coordinate by
// CombTexture. The pixel walks the coordinate four steps along the view
// (FurParallax) toward the longest LengthTexture sample, turns it by
// FurGrainRotation (mirrored across u = 0.5 where MirrorGrain is 0 or more), reads
// FurTexture at UVScale, and lights it with one Lambert line per light along the
// interpolated geometry normal, as it is, times MaterialDiffuseColor, the fur and
// the length colour, doubled. There is no ambient. A pixel whose alpha is 0.02 or
// less is discarded.
//
// It changes the light source and the output, as the other avatar V5 entries do:
// the sun and the tile's transparent-list local lights, and the transparent list's fogged
// sRGB colour (GetAvatarSpaceTransparentOutput).

#ifndef AVATAR_FUR_SHELLS_FXH
#define AVATAR_FUR_SHELLS_FXH

// Not in the shipped effect: the view modes, thermal and night vision (AvatarViewMode.fxh), at clothing's heat.
#pragma permutation(VIEW_MODE, values=(VIEW_MODE_NORMAL, VIEW_MODE_THERMAL, VIEW_MODE_NIGHT))

#include "../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"
#include "../../carbon/include/Carbon/Math.fxh"
#include "SpaceObjectLighting.fxh"
#include "SpaceObjectOutput.fxh"
#include "SpaceObjectShadow.fxh"
#include "CharacterSpaceObjectData.fxh"
#include "../character/CharacterSpaceSceneData.fxh"
#include "AvatarMaterial.fxh"

EveSpaceSceneDataVS PerFrameVS;
EveSpaceSceneDataPS PerFramePS;
CharacterSkinnedObjectDataVS PerObjectVS;
CharacterObjectDataPS PerObjectPS;

// The vertex stages (SkinVertex.fxh) and AvatarSpaceEntry.fxh read the per-frame and per-object data declared above.
#include "SkinVertex.fxh"
#include "AvatarSpaceEntry.fxh"
#include "AvatarViewMode.fxh"

// --------------------------------------------------------------------------------------------------
// material
// --------------------------------------------------------------------------------------------------
float4 gravityOffset < bool SasUiVisible = true; > = float4( 0.0, 0.0, 0.0, 0.0 );
float4 MaterialDiffuseColor < string Group = "Material"; string SasUiDescription = "The material diffuse color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float UVScale < bool SasUiVisible = true; > = 8.0;
float AlphaMultiplier < bool SasUiVisible = true; > = 1.0;
float CombStrength < bool SasUiVisible = true; > = 0.0;
float FurGrainRotation < bool SasUiVisible = true; > = 0.0;
float MirrorGrain < bool SasUiVisible = true; > = 0.0;
float FurParallax < bool SasUiVisible = true; > = -0.0006000000284984708;
Texture2D FurTexture < string SasUiDescription = ""; bool SasUiVisible = true; string TextureType = "2D"; >;
Texture2D LengthTexture < bool SasUiVisible = true; >;
Texture2D CombTexture < bool SasUiVisible = true; string TextureType = "2D"; >;

// The shipped container's samplers: CombSampler for the comb and length maps, TextureSampler for the fur.
SamplerState CombSampler
{
    MinFilter = Linear;
    MagFilter = Linear;
    MipFilter = Linear;
    AddressU = Wrap;
    AddressV = Wrap;
    AddressW = Wrap;
};

SamplerState TextureSampler
{
    MinFilter = Linear;
    MagFilter = Linear;
    MipFilter = None;
    AddressU = Wrap;
    AddressV = Wrap;
    AddressW = Wrap;
};

// --------------------------------------------------------------------------------------------------
// vertex stages
// --------------------------------------------------------------------------------------------------

// A shell: the skins' Main vertex stage with the position pushed out along the
// normal by displacement and along gravityOffset by gravity. The eye offset stays
// the undisplaced surface's.
SkinVSOutput GetFurShellVSOutput( SkinUV0VSInput input, float displacement, float gravity )
{
    SkinVSOutput output = SkinUV0VS( input );
    // In the shipped stage's order: the push along the normal first, then gravity.
    output.worldPosition = output.normal * displacement + output.worldPosition;
    output.worldPosition += gravityOffset.xyz * gravity;
    output.position = mul( float4( output.worldPosition, 1.0 ), PerFrameVS.ViewProjectionMat );
    return output;
}

// --------------------------------------------------------------------------------------------------
// pixel stages
// --------------------------------------------------------------------------------------------------

// The untransformed first texture coordinate.
float2 GetFurUV( float4 texCoord )
{
    return ( texCoord.xy - TransformUV0.xy ) / ( TransformUV0.zw - TransformUV0.xy );
}

// A shell's coordinate: the first combed by CombTexture, by CombStrength times combOffset.
float2 GetFurShellUV( float4 texCoord, float combOffset )
{
    float2 uv = GetFurUV( texCoord );
    return uv + ( CombTexture.Sample( CombSampler, uv ).xy * 2.0 - 1.0 ) * CombStrength * combOffset;
}

// The light the fur returns from one light, before the fur and length colours:
// N.L along the geometry normal as interpolated, times MaterialDiffuseColor.
float3 GetFurLight( float3 normal, float3 lightDirection, float3 lightColor )
{
    return saturate( dot( normal, lightDirection ) ) * MaterialDiffuseColor.rgb * lightColor;
}

// A shell's pixel at coordinate uv, its alpha scaled by alphaScale.
float4 FurShellPS( SkinVSOutput input, float2 uv, float alphaScale ) : SV_Target0
{
    // The coordinate walked along the view toward the longest fur, at a mip bias that rises at grazing angles.
    float2 originalUV = GetFurUV( input.texCoord );
    float3 eye = normalize( input.eyeOffset.xyz );
    float bias = saturate( 1.0 - dot( eye, normalize( input.normal ) ) );
    float4 lengthSample = LengthTexture.SampleBias( CombSampler, uv, bias );
    float2 parallax = FurParallax * float2( dot( eye, normalize( input.tangent ) ), dot( eye, normalize( input.binormal ) ) );
    for( int i = 0; i < 4; ++i )
    {
        float2 candidateUV = uv + parallax;
        float4 candidate = LengthTexture.SampleBias( CombSampler, candidateUV, bias );
        if( candidate.x > lengthSample.x )
        {
            uv = candidateUV;
            lengthSample = candidate;
        }
    }

    // The fur, its grain turned and mirrored.
    float angle = FurGrainRotation * ( MirrorGrain >= 0.0 && originalUV.x >= 0.5 ? 1.0 : -1.0 );
    float s = sin( angle );
    float c = cos( angle );
    float2 furUV = float2( uv.x * c - uv.y * s, uv.y * c + uv.x * s ) * UVScale;
    float4 fur = FurTexture.SampleBias( TextureSampler, furUV, bias );
    float alpha = saturate( fur.a * lengthSample.a * AlphaMultiplier * alphaScale );

#ifdef AVATAR_VIEW_MODE_ALTERNATE
    if( !( alpha > 0.02 ) )
    {
        discard;
    }
    // The fur's colour as its lights take it: the material colour, the fur and the length, doubled; no skin glow.
    return GetAvatarViewModeTransparentOutput( MaterialDiffuseColor.rgb * fur.rgb * lengthSample.rgb * 2.0, input.normal, 0.0, float3( 0.0, 0.0, 0.0 ), input.worldPosition, input.eyeOffset.w, input.position.xy, alpha );
#else
    float3 color = float3( 0.0, 0.0, 0.0 );
    if( alpha > 0.001 )
    {
        // The shells are blended, not in the depth the opaque lists are built from, so the local lights come from the
        // tile's transparent list, which chains into the opaque one (ComputeLightLists.fx:324-329).
        // Departure: the space sun and the tile's transparent-list local lights, with their shadows, in place of the interior's lights and their falloff.
        float2 vpos = input.position.xy;
        float3 sunColor = GetCharacterSunColor( PerFramePS.SunDiffuseColor.rgb, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.Sun, PerObjectPS.LightingSettings.Debug, CharacterSpaceSceneData.z ) * GetSunShadow( vpos );
        color = GetFurLight( input.normal, PerFramePS.SunDirection.xyz, sunColor );
        ShadowData shadowData = GetShadowData( vpos, PerFramePS );
        for( uint node = GetDynamicLightingListHead( uint2( vpos ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_TRANSPARENT ); node != 0; node = LightIndexBuffer[node + 1] )
        {
            ComputedDynamicLight light;
            if( GetCharacterDynamicLight( shadowData, LightIndexBuffer[node], input.worldPosition, PerFramePS, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.LocalLights, PerObjectPS.LightingSettings.Debug, light ) )
            {
                color += GetFurLight( input.normal, light.lightDirection, light.lightColor );
            }
        }
        color *= fur.rgb * lengthSample.rgb * 2.0;
    }
    if( !( alpha > 0.02 ) )
    {
        discard;
    }

    // Departure: V5's fog and output, in place of the shipped filmic curve and power of 1 / 2.2 (none in the fast variants).
    return GetAvatarSpaceTransparentOutput( color, input.eyeOffset.w, alpha );
#endif
}

// --------------------------------------------------------------------------------------------------
// passes
// --------------------------------------------------------------------------------------------------

// The first pass: the skin itself, its coordinate uncombed.
SkinVSOutput FurVS0( SkinUV0VSInput input )
{
    return SkinUV0VS( input );
}

float4 FurPS0( SkinVSOutput input ) : SV_Target0
{
    return FurShellPS( input, GetFurUV( input.texCoord ), 1.0 );
}

#ifndef AVATAR_FUR_FAST
// The four shells: displacement, gravity, comb and alpha as shipped.
SkinVSOutput FurVS1( SkinUV0VSInput input )
{
    return GetFurShellVSOutput( input, 0.0003925, 0.25 );
}

float4 FurPS1( SkinVSOutput input ) : SV_Target0
{
    return FurShellPS( input, GetFurShellUV( input.texCoord, 0.0075 ), 0.75 );
}

SkinVSOutput FurVS2( SkinUV0VSInput input )
{
    return GetFurShellVSOutput( input, 0.000785, 0.5 );
}

float4 FurPS2( SkinVSOutput input ) : SV_Target0
{
    return FurShellPS( input, GetFurShellUV( input.texCoord, 0.015 ), 0.5 );
}

SkinVSOutput FurVS3( SkinUV0VSInput input )
{
    return GetFurShellVSOutput( input, 0.0011775, 0.75 );
}

float4 FurPS3( SkinVSOutput input ) : SV_Target0
{
    return FurShellPS( input, GetFurShellUV( input.texCoord, 0.0225 ), 0.25 );
}

SkinVSOutput FurVS4( SkinUV0VSInput input )
{
    return GetFurShellVSOutput( input, 0.00157, 1.0 );
}

float4 FurPS4( SkinVSOutput input ) : SV_Target0
{
    return FurShellPS( input, GetFurShellUV( input.texCoord, 0.027 ), 0.1 );
}
#endif

// Each pass's states, as shipped: alpha blended, a separate additive alpha blend, no depth write.
// Departure: the shipped passes' alpha test (AlphaRef 17, Greater), a state D3D11 does not apply, dropped.
technique Main
{
    pass P0
    {
        ZWriteEnable = false;
        SrcBlend = SrcAlpha;
        DestBlend = InvSrcAlpha;
        CullMode = CCW;
        AlphaBlendEnable = true;
        BlendOp = Add;
        SeparateAlphaBlendEnable = true;
        SrcBlendAlpha = One;
        DestBlendAlpha = One;
        VertexShader = compile vs_5_0 FurVS0();
        PixelShader = compile ps_5_0 FurPS0();
    }
#ifndef AVATAR_FUR_FAST
    pass P1
    {
        ZWriteEnable = false;
        SrcBlend = SrcAlpha;
        DestBlend = InvSrcAlpha;
        CullMode = CCW;
        AlphaBlendEnable = true;
        BlendOp = Add;
        SeparateAlphaBlendEnable = true;
        SrcBlendAlpha = One;
        DestBlendAlpha = One;
        VertexShader = compile vs_5_0 FurVS1();
        PixelShader = compile ps_5_0 FurPS1();
    }
    pass P2
    {
        ZWriteEnable = false;
        SrcBlend = SrcAlpha;
        DestBlend = InvSrcAlpha;
        CullMode = CCW;
        AlphaBlendEnable = true;
        BlendOp = Add;
        SeparateAlphaBlendEnable = true;
        SrcBlendAlpha = One;
        DestBlendAlpha = One;
        VertexShader = compile vs_5_0 FurVS2();
        PixelShader = compile ps_5_0 FurPS2();
    }
    pass P3
    {
        ZWriteEnable = false;
        SrcBlend = SrcAlpha;
        DestBlend = InvSrcAlpha;
        CullMode = CCW;
        AlphaBlendEnable = true;
        BlendOp = Add;
        SeparateAlphaBlendEnable = true;
        SrcBlendAlpha = One;
        DestBlendAlpha = One;
        VertexShader = compile vs_5_0 FurVS3();
        PixelShader = compile ps_5_0 FurPS3();
    }
    pass P4
    {
        ZWriteEnable = false;
        SrcBlend = SrcAlpha;
        DestBlend = InvSrcAlpha;
        CullMode = CCW;
        AlphaBlendEnable = true;
        BlendOp = Add;
        SeparateAlphaBlendEnable = true;
        SrcBlendAlpha = One;
        DestBlendAlpha = One;
        VertexShader = compile vs_5_0 FurVS4();
        PixelShader = compile ps_5_0 FurPS4();
    }
#endif
}

#endif // AVATAR_FUR_SHELLS_FXH
