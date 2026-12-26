// Not in Carbon: the vertex stage and screen helpers of the shipped avatar light
// pre-pass effects under res:/graphics/effect.dx11/managed/interior/avatar/: the
// writers (lightprepass, lightprepassdouble, lightprepassdecal), which store the
// skin's normals for the interior's light pass, and the consumers
// (skinnedavatar_prepass, skinnedavatarbrdf_prepass,
// skinnedavatarbrdfdouble_prepass), which read the light it accumulated. They
// keep their interior inputs (AvatarInteriorData.fxh).
//
// Written independently, not from CCP's source; the output is checked against the
// shipped effect.
//
// The vertex stage is the skins' skinning (SkinVertex.fxh) with the clip position
// passed on for the screen coordinate. The first texture coordinate takes
// TransformUV0 and the second, in zw, is passed as given; LightPrepassUV0VS, for
// the entries whose shipped stage takes no second set, writes 0 there.
//
// The including effect includes AvatarInteriorData.fxh before this file.

#ifndef AVATAR_LIGHT_PREPASS_FXH
#define AVATAR_LIGHT_PREPASS_FXH

struct LightPrepassVSOutput
{
    float4 position : SV_Position;
    float4 texCoord : TEXCOORD0;
    float3 normal : TEXCOORD1;
    float3 tangent : TEXCOORD2;
    float3 binormal : TEXCOORD3;
    float4 eyeDirection : TEXCOORD4;
    float3 worldPosition : TEXCOORD5;
    float4 clipPosition : TEXCOORD6;
};

// The vertex stage's body for a vertex whose texture coordinates the caller has set.
LightPrepassVSOutput GetLightPrepassVSOutput( float3 position, float4 blendWeights, uint4 blendIndices, float4 texCoord, float3 normal, float3 tangent, float3 binormal )
{
    LightPrepassVSOutput output;

    float4x3 joints = SkinBlendJoints( blendIndices, blendWeights );
    float3 worldPosition = SkinWorldPosition( position, joints, PerObjectVS.WorldMat );

    output.position = mul( float4( worldPosition, 1.0 ), PerFrameVS.ViewProjectionMat );
    output.clipPosition = output.position;
    output.texCoord = texCoord;
    output.normal = SkinWorldDirection( normal, joints, PerObjectVS.WorldMat );
    output.tangent = SkinWorldDirection( tangent, joints, PerObjectVS.WorldMat );
    output.binormal = SkinWorldDirection( binormal, joints, PerObjectVS.WorldMat );
    output.worldPosition = worldPosition;

    float3 eyeDirection = ExtractEyePosFromViewMatrix( PerFrameVS.ViewInverseTransposeMat ) - worldPosition;
    output.eyeDirection = float4( eyeDirection, length( eyeDirection ) );

    return output;
}

LightPrepassVSOutput LightPrepassVS( SkinVSInput input )
{
    return GetLightPrepassVSOutput( input.position, input.blendWeights, input.blendIndices, float4( SkinTransformUV( input.texCoord0, input.texCoord0 ).xy, input.texCoord1 ), input.normal, input.tangent, input.binormal );
}

LightPrepassVSOutput LightPrepassUV0VS( SkinUV0VSInput input )
{
    return GetLightPrepassVSOutput( input.position, input.blendWeights, input.blendIndices, float4( SkinTransformUV( input.texCoord0, input.texCoord0 ).xy, 0.0, 0.0 ), input.normal, input.tangent, input.binormal );
}

// The pixel's coordinate in the interior's screen-sized maps, from its clip position and the viewport.
float2 GetLightPrepassScreenUV( float4 clipPosition )
{
    return ( clipPosition.xy / clipPosition.w * float2( 0.5, -0.5 ) + 0.5 ) * PerFramePS.viewPort.xy + PerFramePS.viewPort.zw;
}

// The interior's fog at a world position: maxFogAmount's share by distance from
// the eye between minFogDistance and maxFogDistance.
float GetLightPrepassFog( float3 worldPosition )
{
    float distance = length( worldPosition - ExtractEyePosFromViewMatrix( PerFramePS.ViewInverseTransposeMat ) );
    return PerFramePS.maxFogAmount * saturate( ( distance - PerFramePS.minFogDistance ) / ( PerFramePS.maxFogDistance - PerFramePS.minFogDistance ) );
}

// The world normal from a normal map sample, biased by ( 0.0175, 0.01 ), over the
// interpolated frame, x mirrored by cullDirection.
float3 GetLightPrepassNormal( float4 normalMap, float3 normal, float3 tangent, float3 binormal )
{
    float2 xy = ( normalMap.xy + float2( 0.0175, 0.01 ) ) * 2.0 - 1.0;
    float z = sqrt( max( 1.0 - dot( xy, xy ), 0.0 ) );
    return normalize( -xy.x * PerFramePS.cullDirection * normalize( tangent ) + xy.y * normalize( binormal ) + z * normalize( normal ) );
}

#endif // AVATAR_LIGHT_PREPASS_FXH
