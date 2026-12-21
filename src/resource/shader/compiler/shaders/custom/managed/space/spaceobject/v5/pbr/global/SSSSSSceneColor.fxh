// Not in Carbon or Frontier: the scene colour's space for Tr2SSSSS's screen passes (sssssblur.fx, sssssrecombine.fx),
// chosen by their SCENE_COLOR_SPACE option. Frontier's scenes hold linear light, which its passes read and write as
// they are (SCENE_COLOR_SPACE_LINEAR). EVE's shipped quad v5 writes fogged light raised to the scene's gamma brightness
// and sRGB encoded, on every backend (../../../../../../interior/SpaceObjectOutput.fxh), so with
// SCENE_COLOR_SPACE_SRGB, the default, a pass decodes the colour it reads and encodes the colour it writes.
//
// The including effect declares the option and PerFramePS first.

#ifndef SSSSS_SCENE_COLOR_FXH
#define SSSSS_SCENE_COLOR_FXH

#include "../../../../../../interior/SpaceObjectOutput.fxh"

// The light a scene colour holds.
float3 DecodeSSSSSSceneColor( float3 color )
{
#if SCENE_COLOR_SPACE == SCENE_COLOR_SPACE_SRGB
    // Carbon's SRGBToLinear (Utility/TextureViewer.fx:124-132), then the gamma brightness undone.
    float3 result;
    result.r = color.r < 0.040449936 ? color.r / 12.92 : pow( abs( ( color.r + 0.055 ) / 1.055 ), 2.4 );
    result.g = color.g < 0.040449936 ? color.g / 12.92 : pow( abs( ( color.g + 0.055 ) / 1.055 ), 2.4 );
    result.b = color.b < 0.040449936 ? color.b / 12.92 : pow( abs( ( color.b + 0.055 ) / 1.055 ), 2.4 );
    return pow( max( result, 0.0 ), 1.0 / PerFramePS.MiscData.w );
#else
    return color;
#endif
}

// The scene colour of some light, as the scene writes it.
float3 EncodeSSSSSSceneColor( float3 light )
{
#if SCENE_COLOR_SPACE == SCENE_COLOR_SPACE_SRGB
    return LinearToSRGB( ApplyGammaBrightness( light, PerFramePS ) );
#else
    return light;
#endif
}

#endif // SSSSS_SCENE_COLOR_FXH
