// Not in Carbon: the lit pass of the V5 space entries of the full glass body
// (GlassShaderSurface.fxh): the colour of the shipped
// res:/graphics/effect.dx11/managed/interior/avatar/glassshader's Main pass 1
// with the light source changed to V5, and what that pass writes in a space
// scene's transparent list. An entry fetches the surface's normal map and its
// reflection, which the dxt5n and cellcube effects fetch otherwise, and hands
// both here.
//
// The including effect includes SpaceObjectLighting.fxh, SpaceObjectOutput.fxh,
// SpaceObjectShadow.fxh, CharacterSpaceSceneData.fxh, AvatarSpaceEntry.fxh and
// GlassShaderSurface.fxh, and declares EveSpaceSceneDataPS PerFramePS.

#ifndef GLASS_SHADER_SPACE_FXH
#define GLASS_SHADER_SPACE_FXH

// The surface's colour before output: the ambient, the sun, the tile's
// transparent-list lights, the specular map's Fresnel term and the cube
// reflection, times the ambient occlusion; then the glow. With AVATAR_GLASS_FAST, for the
// shipped glassshader_fast and _fast_dxt5n, there is no Fresnel term, and the reflection,
// read as it is, is weighted by GlassOptions.x and the lights' N.L summed, as those stages
// weigh it, the way the eye's is (eyeshader.fx).
float3 GetGlassShaderSpaceColor( GlassShaderSurface surface, float3 reflection, float3 worldPosition, float2 vpos )
{
    // The shipped multiplier: DiffuseMap times MaterialDiffuseColor, without GlassOptions.y, which only the lights take.
    // Departure: ambient from V5, in place of the interior scene's ambient colour, which the shipped stage raises to 2.2.
    float3 color = GetAvatarSpaceAmbient( surface.normal ) * surface.ambientColor;

    // The interior's highlight gain while its settings apply (CharacterSpaceObjectData.fxh), else 1.
    float highlightGain = PerObjectPS.LightingSettings.Debug.x > 0.5 ? PerObjectPS.LightingSettings.Glass.y : 1.0;

    // The sun is one more light, scaled by the interior's sun scale.
    // Departure: the sun added, with its shadow.
    // Not taken: the quad v5 stage's horizon factor on its sun; characters keep their BRDF.
    float sunShadow = GetSunShadow( vpos );
    float3 sunColor = GetCharacterSunColor( PerFramePS.SunDiffuseColor.rgb, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.Sun, PerObjectPS.LightingSettings.Debug, CharacterSpaceSceneData.z ) * sunShadow;
    color += GetGlassShaderLight( surface, PerFramePS.SunDirection.xyz, sunColor, highlightGain );
#ifdef AVATAR_GLASS_FAST
    // The reflection's weight: each light's N.L, the sun's times its shadow and scale, saturated after the sum.
    float reflectionWeight = sunShadow * GetCharacterSunScale( PerObjectPS.LightingSettings.Sun, PerObjectPS.LightingSettings.Debug, CharacterSpaceSceneData.z ) * saturate( dot( surface.normal, PerFramePS.SunDirection.xyz ) );
#endif

    // Glass has no Depth technique, so it is not in the depth the opaque lists
    // are built from; the transparent list is Carbon's list for that case
    // (DynamicLighting.fxh, LIGHT_LIST_TYPE_TRANSPARENT). No shipped space
    // material walks it yet.
    // Departure: local lights from the transparent tile list, with their shadows, in place of the interior's ten lights, their falloff and cone, their four spot shadow maps and noise map.
    ShadowData shadowData = GetShadowData( vpos, PerFramePS );
    for( uint node = GetDynamicLightingListHead( uint2( vpos ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_TRANSPARENT ); node != 0; node = LightIndexBuffer[node + 1] )
    {
        ComputedDynamicLight light;
        if( GetCharacterDynamicLight( shadowData, LightIndexBuffer[node], worldPosition, PerFramePS, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.LocalLights, PerObjectPS.LightingSettings.Debug, light ) )
        {
            color += GetGlassShaderLight( surface, light.lightDirection, light.lightColor, highlightGain );
#ifdef AVATAR_GLASS_FAST
            reflectionWeight += saturate( dot( surface.normal, light.lightDirection ) );
#endif
        }
    }

    // The specular map's Fresnel term and the material's own reflection, always, as shipped: not the scene's
    // environment map.
#ifdef AVATAR_GLASS_FAST
    color += saturate( reflectionWeight ) * GlassOptions.x * reflection;
#else
    color += surface.fresnelColor;
    color += GetGlassShaderReflection( surface, reflection );
#endif

    // No ambient occlusion: SSAO comes from the opaque depth, which a transparent
    // surface is not in, and the shipped space transparent shaders read none
    // (res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadglassv5).
    return color + surface.glow;
}

// What the lit pass writes: the colour saturated, as the shipped stage
// saturates it, unless the interior turns its glass clamp off while its
// settings apply (CharacterSpaceObjectData.fxh), then raised to the scene's gamma
// brightness and encoded as sRGB, as a space object writes it, with the shipped
// alpha. Its blend adds the colour to the target.
// Departure: gamma brightness and the sRGB encode, as a space object writes them, in place of the shipped stage's power of 1 / 2.2.
// No fog, as the shipped stage: a shipped additive space pass applies none
// either (res:/graphics/effect.dx11/managed/space/spaceobject/v5/fx/fxv5).
// Colour only, as the shipped stage: Carbon binds only the back buffer while
// it draws the transparent list (EveSpaceSceneRenderDriver.cpp:707; the
// velocity map is pushed for the opaque batches alone, EveSpaceScene.cpp:2666-2677),
// so a velocity target would go nowhere.
float4 GetGlassShaderSpaceOutput( float3 color, float alpha )
{
    if( PerObjectPS.LightingSettings.Debug.x < 0.5 || PerObjectPS.LightingSettings.Glass.x > 0.5 )
    {
        color = saturate( color );
    }
    return float4( LinearToSRGB( ApplyGammaBrightness( color, PerFramePS ) ), alpha );
}

#endif // GLASS_SHADER_SPACE_FXH
