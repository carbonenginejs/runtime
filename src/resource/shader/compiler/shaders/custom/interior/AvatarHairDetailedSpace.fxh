// Not in Carbon: what the V5 space entries of the detailed avatar hair,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair_detailed
// and skinnedavatarhair_detailed_dxt5n, share beyond their surface
// (AvatarHairDetailedSurface.fxh): the vertex stages (AvatarHairVertex.fxh,
// which the plain hair includes too), the lit colour both Main passes compute
// from the space scene's lights, pass 1's output, and the Shadow pixel stage.
// Each entry fetches its own normal and writes out its own techniques.
//
// The including effect includes SpaceObjectLighting.fxh, SpaceObjectOutput.fxh,
// SpaceObjectShadow.fxh, CharacterSpaceSceneData.fxh and
// AvatarHairDetailedSurface.fxh, declares EveSpaceSceneDataVS PerFrameVS,
// EveSpaceSceneDataPS PerFramePS, CharacterSkinnedObjectDataVS PerObjectVS and
// CharacterObjectDataPS PerObjectPS, and includes SkinVertex.fxh and
// AvatarSpaceEntry.fxh, before it includes this file.

#ifndef AVATAR_HAIR_DETAILED_SPACE_FXH
#define AVATAR_HAIR_DETAILED_SPACE_FXH

// --------------------------------------------------------------------------------------------------
// vertex stages
// --------------------------------------------------------------------------------------------------

#include "AvatarHairVertex.fxh"

// --------------------------------------------------------------------------------------------------
// Main
// --------------------------------------------------------------------------------------------------

// The surface's colour before output, in both Main passes: the ambient, the
// sun and the tile's transparent-list lights, times the head darkening.
float3 GetAvatarHairDetailedSpaceColor( AvatarHairSurface surface, float3 worldPosition, float3 objectPosition, float2 vpos )
{
    // The shipped multiplier: HairParameters.x and the albedo.
    // Departure: ambient from V5, in place of the interior scene's ambient colour, which the shipped stage raises to 2.2.
    float3 color = GetAvatarSpaceAmbient( surface.normal ) * HairParameters.x * surface.albedo;

    // The sun is one more light, scaled by the interior's sun scale.
    // Departure: the sun added, with its shadow.
    // Not taken: the quad v5 stage's horizon factor on its sun; characters keep their BRDF.
    float3 sunColor = GetCharacterSunColor( PerFramePS.SunDiffuseColor.rgb, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.Sun, PerObjectPS.LightingSettings.Debug, CharacterSpaceSceneData.z ) * GetSunShadow( vpos );
    color += GetAvatarHairLight( surface, PerFramePS.SunDirection.xyz, sunColor );

    // The transparent list in both passes: the effect cannot know which batch
    // it is drawn in, and a pixel of the transparent batch is not in the depth
    // the opaque lists are bounded by. The transparent list chains into the
    // opaque one (ComputeLightLists.fx:324-329), so it holds every light of the
    // tile's opaque list too (DynamicLighting.fxh, LIGHT_LIST_TYPE_TRANSPARENT).
    // Departure: local lights from the transparent tile list, with their shadows, in place of the interior's ten lights, their falloff and cone.
    ShadowData shadowData = GetShadowData( vpos, PerFramePS );
    for( uint node = GetDynamicLightingListHead( uint2( vpos ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_TRANSPARENT ); node != 0; node = LightIndexBuffer[node + 1] )
    {
        ComputedDynamicLight light;
        if( GetCharacterDynamicLight( shadowData, LightIndexBuffer[node], worldPosition, PerFramePS, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.LocalLights, PerObjectPS.LightingSettings.Debug, light ) )
        {
            color += GetAvatarHairLight( surface, light.lightDirection, light.lightColor );
        }
    }

    // No ambient occlusion, in either pass: most detailed hair areas draw in
    // the transparent batch, whose pixels are not in the opaque depth SSAO
    // comes from, and the effect cannot tell which batch it is in.
    // The head darkening takes the whole lit colour, after every light, as shipped; the fast stages have none.
#ifdef AVATAR_HAIR_FAST
    return color;
#else
    return color * GetAvatarHairDarkening( objectPosition );
#endif
}

// What Main pass 1 writes: the colour fogged by the distance to the eye,
// raised to the scene's gamma brightness and encoded as sRGB, as the shipped
// alpha-blended space objects write theirs
// (res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadglassv5,
// res:/graphics/effect.dx11/managed/space/spaceobject/v5/fx/impact/fxarmorimpactv5),
// with the shipped alpha. Colour only: Carbon binds only the back buffer while
// it draws the transparent list (EveSpaceSceneRenderDriver.cpp:707; the
// velocity map is pushed for the opaque batches alone, EveSpaceScene.cpp:2666-2677).
// Departure: fog, gamma brightness and the sRGB encode, as a blended space object writes them.
// Departure: none of the shipped stage's filmic curve, saturate and power of 1 / 2.2.
float4 GetAvatarHairDetailedBlendedOutput( float3 color, float alpha, float eyeDistance )
{
    color = ApplyFog( color, GetFogFactor( eyeDistance, PerFramePS ), PerFramePS );
    return float4( LinearToSRGB( ApplyGammaBrightness( color, PerFramePS ) ), alpha );
}

// --------------------------------------------------------------------------------------------------
// Shadow
// --------------------------------------------------------------------------------------------------

// The sun cascades' caster: depth only. It cuts as the shipped Shadow stage
// does: half the pixels in a 2x2-pixel checkerboard, so the hair casts a
// partial shadow (with the hair shadow dither on, a 4x4 threshold on the map's
// alpha instead, below), and, where DecalClip is above 0.5, every pixel whose alpha,
// DiffuseMap.a times MaterialDiffuseColor.a combined with the cut mask by
// CutMaskInfluence (a blend below 1, their overlap at 1 and above), is under
// 0.98; it writes 0 as the quad v5 caster does.
// Departure: no caster distance and slope in the colour, which the shipped stage wrote for interior shadow maps.
// Ours: one 2x2 Bayer rank, 0 to 3, of a pixel's low or high position bits.
// @see Bayer 1973, An Optimum Method for Two-Level Rendition of Continuous-Tone Pictures (REFERENCES.md)
float HairBayerRank( float2 bits )
{
    return 2.0 * abs( bits.x - bits.y ) + bits.y;
}

float4 AvatarHairDetailedShadowPS( SkinShadowVSOutput input ) : SV_Target0
{
    float textureAlpha = DiffuseMap.Sample( DiffuseMapSampler, input.texCoord.xy ).a;
    // Ours: with the hair shadow dither on (CharacterSpaceSceneData.y, CjsSpaceInterior's characterHairShadowDither
    // setting), a pixel casts where the map's alpha passes its 4x4 Bayer threshold in shadow-map pixels, so a card casts
    // as much as it covers; off, the shipped 2x2 checkerboard.
    if( CharacterSpaceSceneData.y > 0.5 )
    {
        float2 pixel = floor( input.position.xy );
        float rank = 4.0 * HairBayerRank( 2.0 * frac( pixel * 0.5 ) ) + HairBayerRank( floor( 2.0 * frac( pixel * 0.25 ) ) );
        if( textureAlpha < ( rank + 0.5 ) / 16.0 )
        {
            discard;
        }
    }
    else
    {
        float2 dither = frac( ( input.position.xy - 0.5 ) * 0.5 ) - 0.25;
        if( dither.x * dither.y < 0.0 )
        {
            discard;
        }
    }

    float baseAlpha = textureAlpha * MaterialDiffuseColor.a;
    // As shipped (res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair_detailed):
    // the vertex stage writes 0 in TEXCOORD0.zw, so the cut-mask read samples a
    // corner of the map; no content sets the influence.
    float cutMask = CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r;
    float alpha = CutMaskInfluence < 1.0 ? lerp( baseAlpha, cutMask, CutMaskInfluence ) : saturate( baseAlpha + cutMask - 1.0 );
    if( DecalClip > 0.5 && alpha < 0.98 )
    {
        discard;
    }
    return float4( 0.0, 0.0, 0.0, 0.0 );
}

#endif // AVATAR_HAIR_DETAILED_SPACE_FXH
