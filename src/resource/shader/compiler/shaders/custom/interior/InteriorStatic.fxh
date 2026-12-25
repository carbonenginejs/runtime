// Incarna static material inputs, drawn by an ordinary EveChildMesh in a space scene.
// Modelled on the static mesh passes in Carbon/SpaceScene, the space
// per-frame data and the authored IncarnaDetailed / IncarnaSimple records.
// The material inputs keep the shipped high-level shaders' names, types,
// defaults and sRGB flags (res:/graphics/shaders/compiled/dx11/incarnadetailed,
// incarnasimple, simple, incarnadetailedtransparent, incarnasimpletransparent
// .fxt, each library's first row, which is the row Carbon's Tr2EffectRes keeps).
// Their lighting is ours: the sun and the V5 local lights with a single
// specular lobe, and the avatar entries' ambient (GetSpaceAmbient:
// AmbientColor, the environment map's diffuse light and the parent's SH); the
// glass also reflects its cell's map (CellReflectionMap). Ours: no reflection
// on the opaque entries and no baked or prepass light (the shipped
// IrradianceMap and LightAccumulationMap are an interior scene's). The opaque
// entries cast for the sun (Shadow) and for local lights (DynamicLightShadow).
#include "../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"
#include "../../carbon/include/Carbon/Math.fxh"
#include "../cbuffers/EveSpaceObject.fxh"
#include "../character/CharacterSpaceSceneData.fxh"
#include "SpaceObjectLighting.fxh"
#include "SpaceObjectShadow.fxh"
#include "SpaceObjectOutput.fxh"

EveSpaceSceneDataVS PerFrameVS;
EveSpaceSceneDataPS PerFramePS;

float4 MaterialDiffuseColor < bool Tr2sRGB = true; > = float4( 0.5, 0.5, 0.5, 1.0 );
float4 MaterialSpecularColor < bool Tr2sRGB = true; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 MaterialGlowColor < bool Tr2sRGB = true; > = float4( 0.0, 0.0, 0.0, 1.0 );
float4 MaterialHighlight = float4( 1.0, 1.0, 1.0, 0.0 );
Texture2D NormalMap;
#ifdef INTERIOR_DETAIL
Texture2D OverlayMap < bool Tr2sRGB = true; >;
Texture2D DetailDiffuseMap < bool Tr2sRGB = true; >;
Texture2D DetailNormalMap;
float2 DetailDiffuseTile = float2( 1.0, 1.0 );
float MaterialDiffuseIntensity = 1.0;
float MaterialDetailNormalIntensity = 0.0;
#else
Texture2D DiffuseMap < bool Tr2sRGB = true; >;
#ifdef INTERIOR_SCREEN
Texture2D GlowMap < bool Tr2sRGB = true; >;
Texture2D GlowMap2 < bool Tr2sRGB = true; >;
Texture2D GlowAnimationMap;
float AnimatedGlowSpeed = 1.0;
float AnimatedGlowBlur = 0.0;
#else
Texture2D ReflectAlphaGlowMap < bool Tr2sRGB = true; >;
#endif
#endif

SamplerState InteriorSampler
{
    MinFilter = Anisotropic;
    MagFilter = Linear;
    MipFilter = Linear;
    AddressU = Wrap;
    AddressV = Wrap;
    AddressW = Clamp;
    MaxAnisotropy = 4;
};

#ifdef INTERIOR_GLASS
// The reflection map of the glass's cell, its own or its interior's, which the cell's variable store holds
// (CjsSpaceInteriorCell); a cube, sRGB and not autoregistered, as the shipped glass declares it
// (res:/graphics/shaders/compiled/dx11/incarnadetailedtransparent.fxt, first row).
TextureCube CellReflectionMap < bool Tr2sRGB = true; >;
SamplerState CellReflectionSampler
{
    MinFilter = Linear;
    MagFilter = Linear;
    MipFilter = Linear;
    AddressU = Wrap;
    AddressV = Wrap;
};
#endif

struct InteriorInput
{
    float3 position : POSITION;
    float2 uv : TEXCOORD0;
    float3 normal : NORMAL;
    float3 tangent : TANGENT;
    float3 binormal : BINORMAL;
};

struct InteriorVertex
{
    float4 position : SV_Position;
    float2 uv : TEXCOORD0;
    float3 normal : TEXCOORD1;
    float3 tangent : TEXCOORD2;
    float3 binormal : TEXCOORD3;
    float3 world : TEXCOORD4;
    float4 previous : TEXCOORD5;
};

InteriorVertex InteriorVS( InteriorInput input )
{
    InteriorVertex output;
    float4 position = float4( input.position, 1.0 );
    float4 world = mul( position, PerObjectVS.worldTransform );
    output.position = mul( world, PerFrameVS.ViewProjectionMat );
    output.world = world.xyz;
    output.uv = input.uv;
    output.normal = normalize( mul( (float3x3)PerObjectVS.invWorldTransform, input.normal ) );
    output.tangent = normalize( mul( input.tangent, (float3x3)PerObjectVS.worldTransform ) );
    output.binormal = normalize( mul( input.binormal, (float3x3)PerObjectVS.worldTransform ) );
    output.previous = mul( mul( position, PerObjectVS.worldTransformLast ), PerFrameVS.ViewProjectionLast );
    return output;
}

#ifdef INTERIOR_DETAIL
float2 DetailUV( float2 uv )
{
    return uv * DetailDiffuseTile.x * float2( 1.0, DetailDiffuseTile.y );
}
#endif

// Main and Depth agree on shading normals. The GR2 supplies both tangent
// axes, including mirrored islands. FlatNormal is authored for the glass.
float3 InteriorNormal( InteriorVertex input, float4 packedNormal )
{
#ifdef INTERIOR_GLASS
    return normalize( input.normal );
#else
    float2 xy = ( packedNormal.wy - 0.00196 ) * 2.0 - 1.0;
    float z = sqrt( saturate( 1.0 - dot( xy, xy ) ) );
#ifdef INTERIOR_DETAIL
    // WebGPU has no sampler bias field. Apply the detail mip bias at the lookup.
    float2 detail = DetailNormalMap.SampleBias( InteriorSampler, DetailUV( input.uv ), -1.0 ).rg;
    xy += ( ( detail - 0.00196 ) * 2.0 - 1.0 ) * MaterialDetailNormalIntensity;
#endif
    return normalize( input.normal * z + input.tangent * xy.x + input.binormal * xy.y );
#endif
}

struct InteriorSurface
{
    float3 normal;
    float3 diffuse;
    float3 specular;
    float3 emission;
    float alpha;
};

InteriorSurface GetInteriorSurface( InteriorVertex input )
{
    InteriorSurface surface;
    float4 packedNormal = NormalMap.Sample( InteriorSampler, input.uv );
    surface.normal = InteriorNormal( input, packedNormal );
    surface.alpha = 1.0;
    surface.emission = 0.0;
#ifdef INTERIOR_DETAIL
    float4 overlay = OverlayMap.Sample( InteriorSampler, input.uv );
    float4 detail = DetailDiffuseMap.SampleBias( InteriorSampler, DetailUV( input.uv ), -1.0 );
    surface.diffuse = detail.rgb * ( 1.0 + MaterialDiffuseIntensity * ( overlay.r - 1.0 ) ) * MaterialDiffuseColor.rgb;
    surface.specular = MaterialSpecularColor.rgb;
#ifdef INTERIOR_GLASS
    surface.alpha = overlay.a;
#else
    surface.emission = overlay.a * MaterialGlowColor.rgb;
#endif
#else
    float4 base = DiffuseMap.Sample( InteriorSampler, input.uv );
    surface.diffuse = base.rgb * MaterialDiffuseColor.rgb;
    surface.specular = base.a * MaterialSpecularColor.rgb;
#ifdef INTERIOR_SCREEN
    float3 screen = GlowMap.Sample( InteriorSampler, input.uv ).rgb;
    float3 second = GlowMap2.Sample( InteriorSampler, input.uv ).rgb;
    float mask = GlowAnimationMap.Sample( InteriorSampler, input.uv ).r;
    // Ours: the screen's animated glow, a sine over the scene time between its two glow maps.
    float phase = 0.5 + 0.5 * sin( PerFramePS.MiscData.x * AnimatedGlowSpeed );
    surface.emission = lerp( screen, second, smoothstep( phase - AnimatedGlowBlur, phase + AnimatedGlowBlur, mask ) ) * MaterialGlowColor.rgb;
#else
    float alpha = ReflectAlphaGlowMap.Sample( InteriorSampler, input.uv ).a;
#ifdef INTERIOR_GLASS
    surface.alpha = alpha;
#else
    surface.emission = alpha * MaterialGlowColor.rgb;
#endif
#endif
#endif
    return surface;
}

// Ours: a single normalized specular lobe. The Incarna library IDs and
// reflection mip bias do not encode a V5 roughness.
float3 InteriorLight( InteriorSurface surface, float3 view, float3 direction, float3 radiance )
{
    float nL = saturate( dot( surface.normal, direction ) );
    float nH = saturate( dot( surface.normal, normalize( view + direction ) ) );
    float specular = 0.04 * ( 34.0 / ( 8.0 * PI ) ) * pow( nH, 32.0 );
    return radiance * nL * ( surface.diffuse / PI + surface.specular * specular );
}

struct InteriorOutput
{
    float4 color : SV_Target0;
#ifndef INTERIOR_GLASS
    float4 velocity : SV_Target1;
#endif
};

InteriorOutput InteriorPS( InteriorVertex input )
{
    InteriorSurface surface = GetInteriorSurface( input );
    float3 toEye = ExtractEyePosFromViewMatrix( PerFramePS.ViewInverseTransposeMat ) - input.world;
    float3 view = normalize( toEye );
    float2 pixel = input.position.xy;
    float3 sun = PerFramePS.SunDiffuseColor.rgb * CharacterSpaceSceneData.z;
#ifdef INTERIOR_GLASS
    uint list = LIGHT_LIST_TYPE_TRANSPARENT;
    if( dot( surface.normal, view ) < 0.0 ) surface.normal = -surface.normal;
    // Ours: a Schlick Fresnel on the glass's alpha.
    surface.alpha = lerp( surface.alpha, 1.0, pow( 1.0 - saturate( dot( surface.normal, view ) ), 5.0 ) );
#else
    uint list = LIGHT_LIST_TYPE_OPAQUE;
    sun *= GetSunShadow( pixel );
#endif
    float3 color = InteriorLight( surface, view, PerFramePS.SunDirection.xyz, sun );
    // The ambient the avatar entries take, with the SH the parent space object hands its children.
    color += surface.diffuse * GetSpaceAmbient( surface.normal, PerFramePS.AmbientColor.rgb, PerObjectPS.shLightingCoefficients, PerFramePS );
    ShadowData shadows = GetShadowData( pixel, PerFramePS );
    for( uint node = GetDynamicLightingListHead( uint2( pixel ), uint( PerFramePS.RenderTargetData.x ), list ); node != 0; node = LightIndexBuffer[node + 1] )
    {
        ComputedDynamicLight light;
        if( GetQuadV5DynamicLight( shadows, LightIndexBuffer[node], input.world, PerFramePS, light ) )
        {
            color += InteriorLight( surface, view, light.lightDirection, light.lightColor );
        }
    }
#ifdef INTERIOR_GLASS
    // Ours: the cell's reflection along the view reflected about the normal, weighted by the specular colour and the
    // Schlick term of the specular lobe's 0.04.
    float fresnel = lerp( 0.04, 1.0, pow( 1.0 - saturate( dot( surface.normal, view ) ), 5.0 ) );
    color += CellReflectionMap.SampleLevel( CellReflectionSampler, reflect( -view, surface.normal ), 0.0 ).rgb * surface.specular * fresnel;
#endif
    color = lerp( color + surface.emission, MaterialHighlight.rgb, MaterialHighlight.a );
    color = ApplyFog( color, GetFogFactor( length( toEye ), PerFramePS ), PerFramePS );
    InteriorOutput output;
    output.color = float4( LinearToSRGB( ApplyGammaBrightness( color, PerFramePS ) ) * surface.alpha, surface.alpha );
#ifndef INTERIOR_GLASS
    output.velocity = float4( GetVelocity( pixel, input.previous, PerFramePS ), 0.0, 1.0 );
#endif
    return output;
}

technique Main
{
    pass P0
    {
#ifdef INTERIOR_GLASS
        CullMode = NONE;
        ZWriteEnable = false;
        SrcBlend = ONE;
        DestBlend = INVSRCALPHA;
        AlphaBlendEnable = true;
#endif
        VertexShader = compile vs_5_0 InteriorVS();
        PixelShader = compile ps_5_0 InteriorPS();
    }
}

#ifndef INTERIOR_GLASS
float4 InteriorDepthPS( InteriorVertex input ) : SV_Target0
{
    return float4( InteriorNormal( input, NormalMap.Sample( InteriorSampler, input.uv ) ) * 0.5 + 0.5, 1.0 );
}

technique Depth
{
    pass P0
    {
        VertexShader = compile vs_5_0 InteriorVS();
        PixelShader = compile ps_5_0 InteriorDepthPS();
    }
}

float4 InteriorShadowVS( float3 position : POSITION ) : SV_Position
{
    return mul( mul( float4( position, 1.0 ), PerObjectVS.worldTransform ), PerFrameVS.ViewProjectionMat );
}

float4 InteriorShadowPS() : SV_Target0
{
    return float4( 0.0, 0.0, 0.0, 0.0 );
}

technique Shadow
{
    pass P0
    {
        CullMode = CW;
        ColorWriteEnable = 0;
        DepthBias = 1.0;
        SlopeScaleDepthBias = 1.0;
        VertexShader = compile vs_5_0 InteriorShadowVS();
        PixelShader = compile ps_5_0 InteriorShadowPS();
    }
}

// The local lights' caster, which EveSpaceScene draws for each shadowed local light (EveSpaceScene.cpp:2412-2479):
// Shadow's stages, with the shipped quad v5 DynamicLightShadow pass's states, which take the local lights' reversed
// depth (res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5). The glass, like Carbon's, casts nothing.
// Departure: a DynamicLightShadow technique, which the shipped Incarna effects do not have.
technique DynamicLightShadow
{
    pass P0
    {
        CullMode = CW;
        ColorWriteEnable = 0;
        DepthBias = -1.0;
        SlopeScaleDepthBias = -6.0;
        VertexShader = compile vs_5_0 InteriorShadowVS();
        PixelShader = compile ps_5_0 InteriorShadowPS();
    }
}
#endif

struct SkinPickingVSOutput
{
    float4 position : SV_Position;
};
#include "SkinPicking.fxh"

SkinPickingVSOutput InteriorPickingVS( float3 position : POSITION )
{
    SkinPickingVSOutput output;
    output.position = mul( mul( float4( position, 1.0 ), PerObjectVS.worldTransform ), PerFrameVS.ViewProjectionMat );
    return output;
}

technique Picking
{
    pass P0
    {
        VertexShader = compile vs_5_0 InteriorPickingVS();
        PixelShader = compile ps_5_0 SkinPickingPS();
    }
}
