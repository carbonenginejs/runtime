// Not in Carbon: the view modes of the V5 space character entries, thermal and night vision, chosen by the VIEW_MODE
// permutation an entry declares first:
// #pragma permutation(VIEW_MODE, values=(VIEW_MODE_NORMAL, VIEW_MODE_THERMAL, VIEW_MODE_NIGHT)).
// VIEW_MODE_NORMAL is the entry as it is; in the other two, Main writes the view mode's output instead of the lit colour
// (GetAvatarViewModeOutput), and every other technique is unchanged. A view draws every character through the variant
// of its mode, so nothing is hidden or ages out.
// - Thermal writes heat, a scalar in all three channels, linear and unencoded, which the view's post palette maps:
//   the material's heat (ThermalMaterialHeat, a constant per entry family that an area may override) plus the glow
//   plus AVATAR_LIGHT_HEAT_WEIGHT times the luminance of the light the surface receives.
// - Night vision writes grey: AVATAR_NIGHT_GAIN times the luminance of the albedo in the received light plus the glow,
//   with no specular or reflection, through the entry's normal output (fog, gamma brightness, sRGB); the post tints it.
// The received light is the light each entry walks (the ambient with the SH, the sun with its shadow and the scene's
// sun scale, the tile's opaque local lights with their shadows, the ambient occlusion), each light at a Lambert
// response, so every entry family receives alike.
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

// The light a surface with this normal receives, before its albedo: the ambient, the sun and the tile's opaque local
// lights, each at a Lambert response, times the ambient occlusion.
float3 GetAvatarSpaceReceivedLight( float3 normal, float3 worldPosition, float2 vpos )
{
    float3 received = GetAvatarSpaceAmbient( normal );

    float3 sunColor = GetCharacterSunColor( PerFramePS.SunDiffuseColor.rgb, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.Sun, PerObjectPS.LightingSettings.Debug, CharacterSpaceSceneData.z ) * GetSunShadow( vpos );
    received += sunColor * saturate( dot( normal, PerFramePS.SunDirection.xyz ) );

    ShadowData shadowData = GetShadowData( vpos, PerFramePS );
    for( uint node = GetDynamicLightingListHead( uint2( vpos ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_OPAQUE ); node != 0; node = LightIndexBuffer[node + 1] )
    {
        ComputedDynamicLight light;
        if( GetCharacterDynamicLight( shadowData, LightIndexBuffer[node], worldPosition, PerFramePS, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.LocalLights, PerObjectPS.LightingSettings.Debug, light ) )
        {
            received += light.lightColor * saturate( dot( normal, light.lightDirection ) );
        }
    }

    return ApplyAvatarSpaceOcclusion( received, vpos );
}

// Main's output in a view mode, for a surface's albedo, shading normal, glow and glow colour.
AvatarSpaceOutput GetAvatarViewModeOutput( float3 albedo, float3 normal, float glow, float3 glowColor, float3 worldPosition, float eyeDistance, float2 vpos, float4 lastClipPosition )
{
    float3 received = GetAvatarSpaceReceivedLight( normal, worldPosition, vpos );
#if VIEW_MODE == VIEW_MODE_THERMAL
    float heat = ThermalMaterialHeat + glow + AVATAR_LIGHT_HEAT_WEIGHT * GetAvatarViewLuminance( received );
    AvatarSpaceOutput output;
    output.color = float4( heat, heat, heat, 1.0 );
    output.velocity = float4( GetVelocity( vpos, lastClipPosition, PerFramePS ), 0.0, 1.0 );
    return output;
#else
    float grey = AVATAR_NIGHT_GAIN * GetAvatarViewLuminance( albedo * received + glowColor * glow );
    return GetAvatarSpaceOutput( float3( grey, grey, grey ), eyeDistance, vpos, lastClipPosition );
#endif
}

#endif // AVATAR_VIEW_MODE_ALTERNATE

#endif // AVATAR_VIEW_MODE_FXH
