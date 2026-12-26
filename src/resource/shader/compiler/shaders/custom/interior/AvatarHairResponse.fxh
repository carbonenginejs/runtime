// Not in Carbon: the per-light response of the shipped avatar hair under
// res:/graphics/effect.dx11/managed/interior/avatar/ (skinnedavatarhair and
// skinnedavatarhair_detailed, with their dxt5n variants), for their V5 space
// entries. Both effects respond alike to the sun (plain hair) and every
// interior light, so it is one function here, over a surface an entry fills
// from its own inputs; it reads no material input of its own.
//
// Written independently, not from CCP's source. Parameter names, types, defaults
// and annotations follow the shipped effect's interface, as it requires; the
// output is checked against the shipped effect.
//
// The response: a wrapped diffuse, part of it from the sine of the angle
// between the strand and the light, the rest from N.L with the light behind
// the surface let through as a fake translucency; and two strand specular
// lobes, each the sine of the angle between the strand and the half vector,
// shifted along the strand and raised to its own power, both faded out as the
// light swings behind the surface as seen from the eye. The lobes are not
// gated by N.L.
//
// With AVATAR_HAIR_FAST defined, for the shipped skinnedavatarhair_detailed_fast and
// _fast_dxt5n, the diffuse is the wrapped N.L alone, with no strand sine, and the lobes
// are not faded, as those stages compute them.
//
// @see Kajiya and Kay 1989, Rendering Fur with Three Dimensional Textures (REFERENCES.md)
// @see Scheuermann 2004, Practical Real-Time Hair Rendering and Shading (REFERENCES.md)

#ifndef AVATAR_HAIR_RESPONSE_FXH
#define AVATAR_HAIR_RESPONSE_FXH

// What one light needs of a hair pixel.
struct AvatarHairSurface
{
    // The strand direction, unit length.
    float3 strand;
    // The shading normal.
    float3 normal;
    // The direction to the eye, unit length.
    float3 view;
    // The albedo.
    float3 albedo;
    // What the diffuse is scaled by: 1 - HairDiffuseBias.
    float diffuseWeight;
    // How much light from behind the surface reaches the diffuse: HairParameters.z.
    float translucency;
    // The specular mask: SpecularMap less the cutout, times DiffuseMap.a squared.
    float3 specularMask;
    // Each lobe's shift along the strand, power and tint.
    float shift1;
    float power1;
    float3 tint1;
    float shift2;
    float power2;
    float3 tint2;
};

// One strand lobe: the sine of the angle between the strand and the half
// vector, the cosine shifted along the strand, raised to the lobe's power.
float GetAvatarHairLobe( float strandDotHalf, float shift, float power )
{
    float shifted = clamp( strandDotHalf + shift, -1.0, 1.0 );
    return pow( sqrt( 1.0 - shifted * shifted ), power );
}

// The light a hair surface returns toward the eye from one light, given the
// unit vector toward that light and the radiance arriving from it.
float3 GetAvatarHairLight( AvatarHairSurface surface, float3 lightDirection, float3 lightColor )
{
    // The diffuse: a tenth from the strand's sine to the light, the rest from
    // the light in front of the surface and the translucency's share of the light behind it.
    float strandDotLight = dot( surface.strand, lightDirection );
    float strandSine = sqrt( 1.0 - min( strandDotLight * strandDotLight, 1.0 ) );
    float NdotL = dot( surface.normal, lightDirection );
    float wrapped = saturate( NdotL ) + surface.translucency * saturate( -NdotL );
#ifdef AVATAR_HAIR_FAST
    float3 diffuse = surface.albedo * wrapped;
#else
    float3 diffuse = surface.albedo * ( 0.1 * strandSine + 0.9 * wrapped );
#endif

    // The lobes, faded out as the light goes behind the surface seen from the
    // eye: 1 - ( 1 - ( V.L * 0.5 + 0.5 ) )^4, 0 with the light straight behind.
    float strandDotHalf = dot( surface.strand, normalize( surface.view + lightDirection ) );
    float away = 1.0 - ( dot( surface.view, lightDirection ) * 0.5 + 0.5 );
    away *= away;
#ifdef AVATAR_HAIR_FAST
    float backLight = 1.0;
#else
    float backLight = 1.0 - away * away;
#endif
    float lobe1 = backLight * GetAvatarHairLobe( strandDotHalf, surface.shift1, surface.power1 );
    float lobe2 = backLight * GetAvatarHairLobe( strandDotHalf, surface.shift2, surface.power2 );
    float3 specular = surface.specularMask * ( surface.tint1 * lobe1 + surface.tint2 * lobe2 );

    return ( surface.diffuseWeight * diffuse + specular ) * lightColor;
}

#endif // AVATAR_HAIR_RESPONSE_FXH
