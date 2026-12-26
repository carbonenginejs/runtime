// Not in Carbon: the local-light colour and the SH lookup of the shipped quad
// v5 pixel stage (res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth,
// technique Main), for our character shaders drawn in a space scene, so local
// lights reach them as they reach ships. The light colour is Carbon's
// GetDynamicLight with what the shipped stage adds on top: a distance falloff
// bounded by the light's radius, and a dimming by the light's fuzziness.
//
// Walking the lights. Carbon keeps one linked list of lights per 16-pixel
// screen tile in LightIndexBuffer. GetDynamicLightingListHead gives the first
// node of the pixel's tile; each node is two uints, the light's index into
// LightBuffer and then the next node, and node 0 ends the list. (Carbon's own
// description at DynamicLighting.fxh:33-36 says one uint per node; Carbon known
// defect CE-248.) GetShadowData is read once per pixel and handed to every
// light. A caller summing the diffuse light of the pixel's opaque list:
//
//     ShadowData shadowData = GetShadowData( vpos, PerFramePS );
//     float3 diffuse = 0;
//     for( uint node = GetDynamicLightingListHead( uint2( vpos ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_OPAQUE );
//          node != 0;
//          node = LightIndexBuffer[node + 1] )
//     {
//         ComputedDynamicLight light;
//         if( GetQuadV5DynamicLight( shadowData, LightIndexBuffer[node], worldPosition, PerFramePS, light ) )
//         {
//             diffuse += light.lightColor * saturate( dot( normal, light.lightDirection ) );
//         }
//     }
//
// The shipped stage walks the same opaque list of the same tile.

#ifndef SPACEOBJECTLIGHTING_FXH
#define SPACEOBJECTLIGHTING_FXH

#include "../../carbon/include/Carbon/SpaceScene/EnvironmentMap.fxh"
#include "../../carbon/include/Carbon/SpaceScene/DynamicLighting.fxh"

// Not in Carbon: the distance falloff the shipped quad v5 stage gives a local
// light, an inverse-distance curve offset by 0.001 and rescaled so it reaches 0
// at the light's radius; 1 / 0.001 where the lit point is on the light. It reads
// no inner radius. Carbon's comment at DynamicLighting.fxh:376 names a
// GetBoundedAttenuation that softens the core with the inner radius; Carbon
// defines no such function and this one does not do that, so it does not take
// the name. Differs from the shipped stage in the last bit for some inputs: it
// multiplies by 999.99994, float(1 / 0.001), where this divides by 0.001.
float GetLocalLightFalloff( float distance, float radius )
{
    const float offset = 0.001;
    float atRadius = 1.0 / ( radius + offset );
    return saturate( ( 1.0 / ( distance + offset ) - atRadius ) / ( 1.0 / offset - atRadius ) ) / offset;
}

// Not in Carbon: GetQuadV5DynamicLight's body for a light record already read,
// through Carbon's GetDynamicLight overload that takes the record
// (DynamicLighting.fxh:238-246), with the per-frame values its index overload reads
// (DynamicLighting.fxh:393-400).
bool GetQuadV5DynamicLightFromData( ShadowData shadowData, PerLightData lightData, float3 litPosition, EveSpaceSceneDataPS perFramePS, out ComputedDynamicLight computedDynamicLight )
{
    // Departure: the shipped stage gives these lights no shadow; Carbon's
    // GetDynamicLight applies the shadow atlas and the raytraced mask to a light
    // flagged as casting (Tr2LightManager clears the flag while
    // useDynamicLightsShadows is off, Tr2LightManager.cpp:451-457).
    if( !GetDynamicLight( shadowData, asfloat( perFramePS.MiscData2.z ), asuint( perFramePS.MiscData2.w ), asuint( perFramePS.ShadowMapSettings2.w ), lightData, litPosition, LIGHT_FLAG_AFFECTS_SURFACE, computedDynamicLight ) )
    {
        return false;
    }

    // Carbon's fuzziness expression, DynamicLighting.fxh:281.
    float pointLightFuzzyness = clamp( computedDynamicLight.innerRadius / computedDynamicLight.distance, 0.0, 0.8 );

    // Departure in order only: the shipped stage multiplies the falloff in
    // before Carbon's spot and profile terms; here it follows them.
    computedDynamicLight.lightColor *= GetLocalLightFalloff( computedDynamicLight.distance, computedDynamicLight.radius );
    computedDynamicLight.lightColor *= 1.0 - pointLightFuzzyness;
    return true;
}

// Not in Carbon: the colour the shipped quad v5 stage shades a surface with for
// one light of the list, Carbon's GetDynamicLight (the overload that reads
// LightBuffer[index]) for a light that affects surfaces, its colour then
// scaled by GetLocalLightFalloff and by 1 minus the light's fuzziness.
// lightDirection, distance, roughnessIncrease, radius and innerRadius are
// Carbon's. Returns false for a light out of range or not affecting surfaces.
bool GetQuadV5DynamicLight( ShadowData shadowData, uint index, float3 litPosition, EveSpaceSceneDataPS perFramePS, out ComputedDynamicLight computedDynamicLight )
{
    return GetQuadV5DynamicLightFromData( shadowData, LightBuffer[index], litPosition, perFramePS, computedDynamicLight );
}

// Not in Carbon: a colour coming in from the space scene as a character's
// lighting settings take it (CharacterLightingSettings.IncomingLight,
// CharacterSpaceObjectData.fxh). In the sRGB colour space (lighting.x) it is
// decoded relative to its largest channel, max * pow( color / max, lighting.y ),
// which keeps the colour's strength and leaves white as it is; a black colour
// stays black. In the linear one it is as it comes.
// Departure: the decode, set by the interior.
float3 DecodeCharacterIncomingColor( float3 color, float4 lighting )
{
    if( lighting.x > 0.5 )
    {
        float largest = max( max( color.r, color.g ), color.b );
        if( largest > 0.0 )
        {
            return largest * pow( color / largest, lighting.y );
        }
    }
    return color;
}

// Not in Carbon: GetQuadV5DynamicLight for a character, with its interior's
// lighting settings (CharacterLightingSettings): while they apply ( debug.x ),
// the light's colour as it comes from LightBuffer is decoded
// (DecodeCharacterIncomingColor) and multiplied by the local lights' tint
// ( localLights.rgb ) and gain ( localLights.w ), before any term scales it;
// else it is as GetQuadV5DynamicLight takes it.
// Departure: the decode, tint and gain, set by the interior.
bool GetCharacterDynamicLight( ShadowData shadowData, uint index, float3 litPosition, EveSpaceSceneDataPS perFramePS, float4 lighting, float4 localLights, float4 debug, out ComputedDynamicLight computedDynamicLight )
{
    PerLightData lightData = LightBuffer[index];
    if( debug.x > 0.5 )
    {
        lightData.color.xyz = DecodeCharacterIncomingColor( lightData.color.xyz, lighting ) * localLights.rgb * localLights.w;
    }
    return GetQuadV5DynamicLightFromData( shadowData, lightData, litPosition, perFramePS, computedDynamicLight );
}

// Not in Carbon: evaluates an object's SH lighting in a direction, as the
// shipped quad v5 stage does. shLighting is EveSpaceObjectDataPS.ShLighting
// (include/Carbon/SpaceScene/PerObjectData.fxh:52), packed by
// Tr2ShLightingManager::GetLighting (Tr2ShLightingManager.cpp:148-168 for L2,
// :64-73 for L1, which leaves rows 3-6 as EveSpaceObject2.cpp:1396 zeroed
// them): rows 0-2 hold each channel's linear band in xyz and its constant in
// w, rows 3-5 each channel's xy, yz, zz and zx terms, row 6 the x*x - y*y term
// of all three. direction.w weights the constant band: the shipped stage
// passes 1 for its diffuse lookup along the world normal and 0 for its lookup
// along the reflection, which it first rotates by EnvMapRotationMat (as it
// does for its environment-map sample; the diffuse lookups are not rotated).
// The caller applies the shipped scales: 1 / pi on the diffuse lookup, and on
// the reflection lookup r / ( 5 - 4 * r ), r a material value.
float3 EvaluateShLighting( float4 shLighting[7], float4 direction )
{
    float3 result;
    result.x = dot( shLighting[0], direction );
    result.y = dot( shLighting[1], direction );
    result.z = dot( shLighting[2], direction );

    float4 quadratic = direction.yzzx * direction.xyzz;
    result.x += dot( shLighting[3], quadratic );
    result.y += dot( shLighting[4], quadratic );
    result.z += dot( shLighting[5], quadratic );

    result += shLighting[6].xyz * ( direction.x * direction.x - direction.y * direction.y );
    return max( result, 0.0 );
}

// Not in Carbon: the environment map's diffuse light along a direction, as the
// shipped quad v5 Main stage takes it for its ambient: EveSpaceSceneEnvMap,
// unrotated, at the mip Carbon's RoughnessToMip gives the scene's diffuse
// roughness SunDiffuseColor.a (EnvironmentMap.fxh, PerSceneData.fxh), except
// that the shipped stage counts eight mips where RoughnessToMip asks the map.
float3 GetEnvironmentDiffuse( float3 direction, EveSpaceSceneDataPS perFramePS )
{
    float envMip = ( 1.0 - RoughnessToGloss( perFramePS.SunDiffuseColor.a ) ) * 7.0;
    return EveSpaceSceneEnvMap.SampleLevel( EveSpaceSceneEnvMapSampler, direction, envMip ).rgb;
}

// Not in Carbon: the ambient light our space entries take along the shading
// normal: an ambient colour, the space scene's AmbientColor.rgb or its
// interior's, plus the environment map's diffuse light (weighted by
// AmbientColor.a) plus the SH the parent space object hands its children, over
// pi. The last two are the quad v5 stage's diffuse ambient; AmbientColor.rgb it
// does not read. The caller multiplies it by what its surface takes ambient by.
// Departure: the environment map and SH ambient are V5's; the ambient colour is
// the space scene's, or for a character in an interior that interior's,
// decoded as the shipped interior skins decode the interior scene's.
float3 GetSpaceAmbient( float3 normal, float3 ambientColor, float4 shLighting[7], EveSpaceSceneDataPS perFramePS )
{
    return ambientColor + GetEnvironmentDiffuse( normal, perFramePS ) * perFramePS.AmbientColor.a + EvaluateShLighting( shLighting, float4( normal, 1.0 ) ) * ( 1.0 / PI );
}

#endif // SPACEOBJECTLIGHTING_FXH
