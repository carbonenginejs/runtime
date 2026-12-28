// Not in Carbon: the body of the V5 space entries of the avatar eye wetness,
// res:/graphics/effect.dx11/managed/interior/avatar/eyewetnessshader and
// res:/graphics/effect.dx11/managed/interior/avatar/eyewetnessshader_dxt5n,
// whose containers are byte-identical but for their source hash (all three
// tiers of each share one body): the material, the surface, the per-light
// response, and what the lit pass takes from the space scene and writes.
// eyewetnessshader.fx and eyewetnessshader_dxt5n.fx each include it and write
// out their own techniques.
//
// Written independently, not from CCP's source. Parameter names, types, defaults
// and annotations follow the shipped effect's interface, as it requires; the
// output is checked against the shipped effect.
// The annotations' UI strings come from the shipped container's interface, as the parameter names do.
//
// The response: one white Blinn-Phong lobe from the interpolated geometric
// normal, scaled by EyeWetnessOptions.x, its exponent EyeWetnessOptions.y,
// N.H floored at 0.00001, not gated by N.L. There is no texture, normal map,
// ambient, diffuse, reflection, glow, cutout or clip.
//
// The material inputs are declared as the shipped containers list them:
// names, types, defaults and annotations. The interior inputs the shipped
// stage also lists, the spot shadow maps SpotlightShadow0-3 with their
// sampler and NoiseMap with its sampler, belong to the interior lights this
// entry replaces, and are not declared.
//
// The including effect includes SpaceObjectLighting.fxh, SpaceObjectOutput.fxh,
// SpaceObjectShadow.fxh, CharacterSpaceObjectData.fxh and
// CharacterSpaceSceneData.fxh, and declares, before it includes this file,
// EveSpaceSceneDataVS PerFrameVS, EveSpaceSceneDataPS PerFramePS and
// CharacterSkinnedObjectDataVS PerObjectVS.

#ifndef EYE_WETNESS_SHADER_FXH
#define EYE_WETNESS_SHADER_FXH

// --------------------------------------------------------------------------------------------------
// material
// --------------------------------------------------------------------------------------------------
float4 TransformUV0 < string SasUiDescription = "Transformation data of UV set #0"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 1.0, 1.0 );

// EyeWetnessOptions: x the specular strength, y the power; z and w are not read.
float4 EyeWetnessOptions < string Component1 = "Specular strength"; string Component2 = "Specular Power"; string Component3 = "-"; string Component4 = "-"; string Group = "Eye Wetness"; string SasUiDescription = "Options for the eye wetness layer"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.1, 100.0, 0.0, 0.0 );

// The vertex stages read TransformUV0, declared above.
#include "SkinVertex.fxh"
#include "SkinPicking.fxh"

// --------------------------------------------------------------------------------------------------
// vertex stage
// --------------------------------------------------------------------------------------------------

// The shipped Main vertex stage's input: the skins' without the second texture-coordinate set.
struct EyeWetnessShaderVSInput
{
    float3 position : POSITION;
    float4 blendWeights : BLENDWEIGHT;
    uint4 blendIndices : BLENDINDICES;
    float2 texCoord0 : TEXCOORD0;
    float3 normal : NORMAL;
    float3 tangent : TANGENT;
    float3 binormal : BINORMAL;
};

// The shipped Main vertex stage, byte-identical to portrait basic's and the
// glass family's: the skins' skinning, with the transformed texture coordinate
// in xy and 0 in zw. The pixel stage reads only the normal, the eye offset and
// the world position of what it writes.
SkinVSOutput EyeWetnessShaderVS( EyeWetnessShaderVSInput input )
{
    return GetSkinVSOutput( input.position, input.blendWeights, input.blendIndices, float4( SkinTransformUV( input.texCoord0, input.texCoord0 ).xy, 0.0, 0.0 ), input.normal, input.tangent, input.binormal );
}

// --------------------------------------------------------------------------------------------------
// surface
// --------------------------------------------------------------------------------------------------

// What one light needs of a pixel.
struct EyeWetnessShaderSurface
{
    // The interpolated direction to the eye, renormalized.
    float3 unitView;
    // The interpolated geometric normal, normalized: no normal map, no
    // cullDirection, and not flipped on back faces, which the two-sided pass
    // draws with the front face's normal, as shipped.
    float3 normal;
    // The lobe's scale and exponent: EyeWetnessOptions.x and .y.
    float specularStrength;
    float specularPower;
};

// The surface at a pixel. eyeOffset holds the eye minus the position and its length.
EyeWetnessShaderSurface GetEyeWetnessShaderSurface( float3 normal, float4 eyeOffset )
{
    EyeWetnessShaderSurface surface;

    surface.unitView = normalize( eyeOffset.xyz / eyeOffset.w );
    surface.normal = normalize( normal );
    surface.specularStrength = EyeWetnessOptions.x;
    surface.specularPower = EyeWetnessOptions.y;
    return surface;
}

// The light a surface returns toward the eye from one light, given the unit
// vector toward that light and the radiance arriving from it: the white lobe.
// As shipped, it is not gated by N.L: a light behind the surface adds wherever
// N.H is above 0, and at an exponent of 0 it adds the strength from any
// direction.
float3 GetEyeWetnessShaderLight( EyeWetnessShaderSurface surface, float3 lightDirection, float3 lightColor )
{
    float NdotH = max( saturate( dot( surface.normal, normalize( surface.unitView + lightDirection ) ) ), 0.00001 );
    return surface.specularStrength * pow( NdotH, surface.specularPower ) * lightColor;
}

// --------------------------------------------------------------------------------------------------
// Main
// --------------------------------------------------------------------------------------------------

// The surface's colour before output: the sun and the tile's transparent-list
// lights through the response. No ambient, as shipped: the stage has none.
// No ambient occlusion: SSAO comes from the opaque depth, which a transparent
// surface is not in, and the shipped space transparent shaders read none
// (res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadglassv5).
float3 GetEyeWetnessShaderSpaceColor( EyeWetnessShaderSurface surface, float3 worldPosition, float2 vpos )
{
    // The sun is one more light, scaled by the interior's sun scale.
    // Departure: the sun added, with its shadow.
    // Not taken: the quad v5 stage's horizon factor on its sun; characters keep their BRDF.
    float3 sunColor = GetCharacterSunColor( PerFramePS.SunDiffuseColor.rgb, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.Sun, PerObjectPS.LightingSettings.Debug, CharacterSpaceSceneData.z ) * GetSunShadow( vpos );
    float3 color = GetEyeWetnessShaderLight( surface, PerFramePS.SunDirection.xyz, sunColor );

    // The effect has no Depth technique, so it is not in the depth the opaque
    // lists are built from; the transparent list is Carbon's list for that case
    // (DynamicLighting.fxh, LIGHT_LIST_TYPE_TRANSPARENT). No shipped space
    // material walks it yet.
    // Departure: local lights from the transparent tile list, with their shadows, in place of the interior's ten lights, their falloff and cone, their four spot shadow maps and noise map.
    ShadowData shadowData = GetShadowData( vpos, PerFramePS );
    for( uint node = GetDynamicLightingListHead( uint2( vpos ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_TRANSPARENT ); node != 0; node = LightIndexBuffer[node + 1] )
    {
        ComputedDynamicLight light;
        if( GetCharacterDynamicLight( shadowData, LightIndexBuffer[node], worldPosition, PerFramePS, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.LocalLights, PerObjectPS.LightingSettings.Debug, light ) )
        {
            color += GetEyeWetnessShaderLight( surface, light.lightDirection, light.lightColor );
        }
    }
    return color;
}

// What the pass writes: the colour raised to the scene's gamma brightness and
// encoded as sRGB, as a space object's lit pass writes it, with the shipped
// alpha of 1. Its blend adds both to the target. Glass's lit pass writes the
// same (GlassShaderSpace.fxh), but its header needs glass's surface and
// material, so this is written from the same helpers.
// Departure: gamma brightness and the sRGB encode, as a space object writes them.
// Departure: none of the shipped stage's saturate and power of 1 / 2.2.
// No fog, as the shipped stage: a shipped additive space pass applies none
// either (res:/graphics/effect.dx11/managed/space/spaceobject/v5/fx/fxv5).
// Colour only, as the shipped stage: Carbon binds only the back buffer while
// it draws the transparent list (EveSpaceSceneRenderDriver.cpp:707; the
// velocity map is pushed for the opaque batches alone, EveSpaceScene.cpp:2666-2677),
// so a velocity target would go nowhere.
float4 GetEyeWetnessShaderSpaceOutput( float3 color )
{
    return float4( LinearToSRGB( ApplyGammaBrightness( color, PerFramePS ) ), 1.0 );
}

// Main's pixel stage. In a view mode (AvatarViewMode.fxh) the layer adds nothing: it is a reflection, which night
// vision leaves out, and the heat is the eye's below it.
float4 EyeWetnessShaderPS( SkinVSOutput input ) : SV_Target0
{
#if defined( VIEW_MODE ) && VIEW_MODE != VIEW_MODE_NORMAL
    return float4( 0.0, 0.0, 0.0, 1.0 );
#else
    EyeWetnessShaderSurface surface = GetEyeWetnessShaderSurface( input.normal, input.eyeOffset );
    return GetEyeWetnessShaderSpaceOutput( GetEyeWetnessShaderSpaceColor( surface, input.worldPosition, input.position.xy ) );
#endif
}

#endif // EYE_WETNESS_SHADER_FXH
