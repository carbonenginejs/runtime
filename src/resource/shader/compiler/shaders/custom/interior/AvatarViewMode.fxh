// Not in Carbon: the view modes of the V5 space character entries, thermal and night vision, chosen by the VIEW_MODE
// permutation an entry declares first:
// #pragma permutation(VIEW_MODE, values=(VIEW_MODE_NORMAL, VIEW_MODE_THERMAL, VIEW_MODE_NIGHT)).
// VIEW_MODE_NORMAL is the entry as it is; in the other two, Main writes the view mode's output instead of the lit colour
// (GetAvatarViewModeOutput), and every other technique is unchanged. A view draws every character through the variant
// of its mode, so nothing is hidden or ages out.
// These view modes are also the worked example of adding a custom permutation to our shaders, and they are optional: to
// ship the entries without them, delete each entry's VIEW_MODE pragma, its THERMAL_MATERIAL_HEAT_DEFAULT define, its
// include of this file and its AVATAR_VIEW_MODE_ALTERNATE branches, and the VIEW_MODE branches of the two stages
// families share, EyeWetnessShader.fxh's pixel stage (whose entries do not include this file) and GlassShaderStages.fxh's
// tint. VIEW_MODE_NORMAL already compiles byte for byte to the entry without the axis (interior-view-mode.test.js), so
// nothing else changes.
// - Thermal writes heat, a scalar in all three channels, linear and unencoded, which the view's post palette maps:
//   the material's heat (ThermalMaterialHeat, a constant per entry family that an area may override) plus the glow
//   plus AVATAR_LIGHT_HEAT_WEIGHT times the luminance of the light the surface receives.
// - Night vision writes grey: AVATAR_NIGHT_GAIN times the luminance of the albedo in the received light plus the glow,
//   with no specular or reflection, through the entry's normal output (fog, gamma brightness, sRGB); the post tints it.
// The received light is the light each entry walks (the ambient with the SH, the sun with its shadow and the scene's
// sun scale, the tile's opaque local lights with their shadows, the ambient occlusion), each light at a Lambert
// response, so every entry family receives alike. A transparent-list entry receives its own: the transparent tile list
// and no ambient occlusion (GetAvatarViewModeTransparentOutput), and writes the value with its own alpha and blend.
//
// The including entry includes AvatarSpaceEntry.fxh first, and may define THERMAL_MATERIAL_HEAT_DEFAULT before this
// file (0.3, clothing, when it does not). An entry with the skin glow passes its glow and SkinGlowColor
// (AvatarCutoutGlow.fxh); one without passes 0 and black.

#ifndef AVATAR_VIEW_MODE_FXH
#define AVATAR_VIEW_MODE_FXH

#if defined( VIEW_MODE ) && VIEW_MODE != VIEW_MODE_NORMAL
#define AVATAR_VIEW_MODE_ALTERNATE 1
#endif

#ifdef AVATAR_VIEW_MODE_ALTERNATE

#ifndef THERMAL_MATERIAL_HEAT_DEFAULT
#define THERMAL_MATERIAL_HEAT_DEFAULT 0.3
#endif

// How far the received light warms a surface in thermal view, and how far night vision raises it.
#define AVATAR_LIGHT_HEAT_WEIGHT 0.25
#define AVATAR_NIGHT_GAIN 4.0

float ThermalMaterialHeat < string SasUiDescription = "Heat of the material in thermal view, before the light it receives"; bool SasUiVisible = true; > = THERMAL_MATERIAL_HEAT_DEFAULT;

// Rec. 709 luminance of a linear colour.
float GetAvatarViewLuminance( float3 color )
{
    return dot( color, float3( 0.2126, 0.7152, 0.0722 ) );
}

// The light a surface with this normal receives, before its albedo: the ambient, the sun and the tile list's local
// lights (lightList, a LIGHT_LIST_TYPE), each at a Lambert response.
float3 GetAvatarSpaceListReceivedLight( float3 normal, float3 worldPosition, float2 vpos, uint lightList )
{
    float3 received = GetAvatarSpaceAmbient( normal );

    float3 sunColor = GetCharacterSunColor( PerFramePS.SunDiffuseColor.rgb, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.Sun, PerObjectPS.LightingSettings.Debug, CharacterSpaceSceneData.z ) * GetSunShadow( vpos );
    received += sunColor * saturate( dot( normal, PerFramePS.SunDirection.xyz ) );

    ShadowData shadowData = GetShadowData( vpos, PerFramePS );
    for( uint node = GetDynamicLightingListHead( uint2( vpos ), uint( PerFramePS.RenderTargetData.x ), lightList ); node != 0; node = LightIndexBuffer[node + 1] )
    {
        ComputedDynamicLight light;
        if( GetCharacterDynamicLight( shadowData, LightIndexBuffer[node], worldPosition, PerFramePS, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.LocalLights, PerObjectPS.LightingSettings.Debug, light ) )
        {
            received += light.lightColor * saturate( dot( normal, light.lightDirection ) );
        }
    }
    return received;
}

// The light an opaque-list surface receives: the tile's opaque lights, times the ambient occlusion.
float3 GetAvatarSpaceReceivedLight( float3 normal, float3 worldPosition, float2 vpos )
{
    return ApplyAvatarSpaceOcclusion( GetAvatarSpaceListReceivedLight( normal, worldPosition, vpos, LIGHT_LIST_TYPE_OPAQUE ), vpos );
}

// The view mode's value for a surface in the light it receives: its heat in thermal view, its grey in night vision.
float GetAvatarViewModeValue( float3 albedo, float3 received, float glow, float3 glowColor )
{
#if VIEW_MODE == VIEW_MODE_THERMAL
    return ThermalMaterialHeat + glow + AVATAR_LIGHT_HEAT_WEIGHT * GetAvatarViewLuminance( received );
#else
    return AVATAR_NIGHT_GAIN * GetAvatarViewLuminance( albedo * received + glowColor * glow );
#endif
}

// An opaque-list Main's output for a view mode's value: heat unencoded with the velocity, grey through the entry's
// normal output (GetAvatarSpaceOutput).
AvatarSpaceOutput GetAvatarViewModeValueOutput( float value, float eyeDistance, float2 vpos, float4 lastClipPosition )
{
#if VIEW_MODE == VIEW_MODE_THERMAL
    AvatarSpaceOutput output;
    output.color = float4( value, value, value, 1.0 );
    output.velocity = float4( GetVelocity( vpos, lastClipPosition, PerFramePS ), 0.0, 1.0 );
    return output;
#else
    return GetAvatarSpaceOutput( float3( value, value, value ), eyeDistance, vpos, lastClipPosition );
#endif
}

// Main's output in a view mode, for a surface's albedo, shading normal, glow and glow colour.
AvatarSpaceOutput GetAvatarViewModeOutput( float3 albedo, float3 normal, float glow, float3 glowColor, float3 worldPosition, float eyeDistance, float2 vpos, float4 lastClipPosition )
{
    float value = GetAvatarViewModeValue( albedo, GetAvatarSpaceReceivedLight( normal, worldPosition, vpos ), glow, glowColor );
    return GetAvatarViewModeValueOutput( value, eyeDistance, vpos, lastClipPosition );
}

// A transparent-list Main's output in a view mode: the value in the light of the tile's transparent list, which
// chains into the opaque one, with no ambient occlusion, as a transparent entry lights itself, written with the
// entry's own alpha: heat unencoded, grey through the transparent output (GetAvatarSpaceTransparentOutput).
float4 GetAvatarViewModeTransparentOutput( float3 albedo, float3 normal, float glow, float3 glowColor, float3 worldPosition, float eyeDistance, float2 vpos, float alpha )
{
    float value = GetAvatarViewModeValue( albedo, GetAvatarSpaceListReceivedLight( normal, worldPosition, vpos, LIGHT_LIST_TYPE_TRANSPARENT ), glow, glowColor );
#if VIEW_MODE == VIEW_MODE_THERMAL
    return float4( value, value, value, alpha );
#else
    return GetAvatarSpaceTransparentOutput( float3( value, value, value ), eyeDistance, alpha );
#endif
}

#endif // AVATAR_VIEW_MODE_ALTERNATE

#endif // AVATAR_VIEW_MODE_FXH
