// Not in Carbon: what the V5 space entries of the shipped avatar effects under
// res:/graphics/effect.dx11/managed/interior/avatar/ (the single-pass skins, the
// linear and gamma BRDFs, portrait basic, the eye and glass) take alike from the space scene: the ambient,
// the ambient occlusion, and the output a space object writes, as the shipped
// quad v5 Main stage
// (res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth)
// writes it. Each entry walks its own lights with its own light response.
//
// The including effect includes SpaceObjectLighting.fxh, SpaceObjectOutput.fxh
// and SpaceObjectShadow.fxh, and declares, before it includes this file,
// EveSpaceSceneDataPS PerFramePS and the per-object PerObjectPS, which holds
// float4 ShLighting[7].

#ifndef AVATAR_SPACE_ENTRY_FXH
#define AVATAR_SPACE_ENTRY_FXH

// Ambient light: the space ambient (GetSpaceAmbient, SpaceObjectLighting.fxh)
// with the interior's ambient as the character lighting settings take it
// (GetCharacterAmbient, CharacterSpaceObjectData.fxh) and the character's SH.
// The caller multiplies it by what its shipped stage multiplies its ambient by.
float3 GetAvatarSpaceAmbient( float3 normal )
{
    float3 ambient = GetCharacterAmbient( PerObjectPS.AmbientColor.rgb, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.Debug );
    return GetSpaceAmbient( normal, ambient, PerObjectPS.ShLighting, PerFramePS );
}

// Not in Carbon: the space scene's environment light along the view reflected
// about a normal, rotated into the scene's probe (EnvMapRotationMat), at the mip a
// roughness gives over the eight levels GetEnvironmentDiffuse counts. Main already
// binds the map, so it adds no texture.
float3 GetAvatarSpaceReflection( float3 normal, float3 view, float roughness )
{
    float3 reflected = reflect( -view, normal );
    float3 direction = mul( float4( reflected, 0.0 ), PerFramePS.EnvMapRotationMat ).xyz;
    float mip = 7.0 * ( 1.0 - RoughnessToGloss( roughness ) );
    return EveSpaceSceneEnvMap.SampleLevel( EveSpaceSceneEnvMapSampler, direction, mip ).rgb;
}

// The whole lit colour times the ambient occlusion, as the quad v5 stage
// takes it; any glow is added after.
// Departure: SSAO added.
float3 ApplyAvatarSpaceOcclusion( float3 color, float2 vpos )
{
    return color * GetAmbientOcclusion( vpos );
}

struct AvatarSpaceOutput
{
    float4 color : SV_Target0;
    // Departure: the velocity target added, as a space object writes it.
    float4 velocity : SV_Target1;
};

// The output of a lit colour: fog by the distance to the eye, gamma
// brightness and the sRGB encode, as a space object writes them, alpha 1, and
// the velocity from the pixel and its position last frame.
// Departure: fog, gamma brightness and the sRGB encode, as a space object writes them.
// Departure: none of the shipped stage's own output: its filmic curve or saturate, and its power of 1 / 2.2 where it has one.
// Departure: alpha 1, in place of the shipped alpha (the cut-mask alpha, where the effect has one), because Tr2SSSSS's blur reads the opaque alpha; a transparent-list area takes its effect's transparent entry, which writes the shipped alpha (GetAvatarSpaceTransparentOutput).
AvatarSpaceOutput GetAvatarSpaceOutput( float3 color, float eyeDistance, float2 vpos, float4 lastClipPosition )
{
    color = ApplyFog( color, GetFogFactor( eyeDistance, PerFramePS ), PerFramePS );
    AvatarSpaceOutput output;
    output.color = float4( LinearToSRGB( ApplyGammaBrightness( color, PerFramePS ) ), 1.0 );
    output.velocity = float4( GetVelocity( vpos, lastClipPosition, PerFramePS ), 0.0, 1.0 );
    return output;
}

// The output of a lit colour in a character's transparent list: fog by the
// distance to the eye, gamma brightness and the sRGB encode, as a space object
// writes them, and the shipped alpha, the cut-mask alpha, which the
// transparent list blends the colour by (RM_ALPHA: SRCALPHA, INVSRCALPHA;
// Tr2EffectStateManager.cpp:113-140).
// Colour only: Carbon binds only the back buffer while it draws the transparent
// list (EveSpaceSceneRenderDriver.cpp:707; the velocity map is pushed for the
// opaque batches alone, EveSpaceScene.cpp:2666-2677), so a velocity target would go nowhere.
// Departure: fog, gamma brightness and the sRGB encode, as a space object writes them.
// Departure: none of the shipped stage's own output: its filmic curve or saturate, and its power of 1 / 2.2 where it has one.
float4 GetAvatarSpaceTransparentOutput( float3 color, float eyeDistance, float alpha )
{
    color = ApplyFog( color, GetFogFactor( eyeDistance, PerFramePS ), PerFramePS );
    return float4( LinearToSRGB( ApplyGammaBrightness( color, PerFramePS ) ), alpha );
}

#endif // AVATAR_SPACE_ENTRY_FXH
