// Not in Carbon: the environment reflection of the two V5 skin entries, which the
// shipped skins do not have: the space scene's environment map along the
// reflected view (GetAvatarSpaceReflection, AvatarSpaceEntry.fxh), at a roughness
// from the gloss, times the specular colour and a Schlick Fresnel, times the gain.
//
// MaterialSpaceReflection is the material's response, which the avatar's build
// sets from its catalogue's rows by consumer group on the V5 entries
// (CjsAvatarBuildLayer.addConsumers): x the garment weight, 0 for skin and 1 for
// the garment material; y and z the roughness at full and at zero gloss; w the
// reflectance at normal incidence. Zero, the default, adds nothing.
// The interior's tints and gains for skin and garments are its character lighting
// settings' SkinReflection and GarmentReflection, tint in rgb and gain in w
// (CharacterSpaceObjectData.fxh); at gain 0 nothing is added. The tint applies
// only while the settings do (Debug.x).
//
// The including effect includes CharacterSpaceSceneData.fxh and
// AvatarSpaceEntry.fxh before this file.

#ifndef SKIN_REFLECTION_FXH
#define SKIN_REFLECTION_FXH

float4 MaterialSpaceReflection = float4( 0.0, 0.0, 0.0, 0.0 );

// The reflected light a surface adds, given its shading normal, the unit
// direction to the eye, its specular colour and its gloss.
float3 GetSkinReflection( float3 normal, float3 view, float3 specular, float gloss )
{
    float4 skin = PerObjectPS.LightingSettings.SkinReflection;
    float4 garment = PerObjectPS.LightingSettings.GarmentReflection;
    float gain = lerp( skin.w, garment.w, MaterialSpaceReflection.x );
    if( gain <= 0.0 || MaterialSpaceReflection.w <= 0.0 )
    {
        return float3( 0.0, 0.0, 0.0 );
    }

    float roughness = lerp( MaterialSpaceReflection.z, MaterialSpaceReflection.y, saturate( gloss ) );
    float grazing = 1.0 - saturate( dot( normal, view ) );
    float fresnel = lerp( MaterialSpaceReflection.w, 1.0, grazing * grazing * grazing * grazing * grazing );
    float3 tint = PerObjectPS.LightingSettings.Debug.x > 0.5 ? lerp( skin.rgb, garment.rgb, MaterialSpaceReflection.x ) : float3( 1.0, 1.0, 1.0 );
    return GetAvatarSpaceReflection( normal, view, roughness ) * saturate( specular ) * ( fresnel * gain ) * tint;
}

#endif // SKIN_REFLECTION_FXH
