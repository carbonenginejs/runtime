// Not in Carbon: the V5 space version of the gamma avatar BRDF,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdf,
// for a character drawn in a space scene. It
// matches the shipped effect's BRDF, its cube reflection and every shipped material input
// (AvatarMaterial.fxh, AvatarCutoutGlow.fxh, AvatarBrdfSurface.fxh) and changes
// the light source, the colour space and the output: a pixel is lit as the
// shipped quad v5 space objects are
// (res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth),
// by the scene's ambient, environment map and SH, the sun and the tile's
// opaque local lights, and it writes what they write, fogged sRGB colour and
// the velocity map.
//
// The shipped stage lights gamma-space surface terms with linear light
// colours. This family instead decodes its maps and colour
// constants as sRGB and lights in linear, so this entry computes what the
// space linear BRDF (skinnedavatarbrdflinear.fx) computes.
// Departure: the shipped gamma-space lighting, under linear light colours, not reproduced.
//
// Techniques: Main; Depth, the space depth pass, which writes the shading
// normal; Picking, as the shipped space V5 Picking; Shadow, the sun cascades' caster; DynamicLightShadow, the local lights' caster. The shipped
// vertex stages are byte-identical to the linear BRDF's, so SkinVertex.fxh serves this effect
// too. Picking's vertex stage is the skins' (SkinVertex.fxh) and its pixel stage the shipped
// space V5 Picking's (SkinPicking.fxh).
//
// For the effect's areas outside a character's transparent list: Main writes alpha 1 (AvatarSpaceEntry.fxh),
// which Tr2SSSSS reads. Its transparent-list areas take skinnedavatarbrdf_transparent.fx, which writes the shipped alpha.

// Not in the shipped effect: a garment's cloth area takes CLOTH_JOINTS_RING, which reads its joints from the bone ring (SkinVertex.fxh).
#pragma permutation(CLOTH_JOINTS, values=(CLOTH_JOINTS_CONSTANTS, CLOTH_JOINTS_RING))

#include "../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"
#include "../../carbon/include/Carbon/Math.fxh"
#include "SpaceObjectLighting.fxh"
#include "SpaceObjectOutput.fxh"
#include "SpaceObjectShadow.fxh"
#include "CharacterSpaceObjectData.fxh"
#include "../character/CharacterSpaceSceneData.fxh"
#include "AvatarBrdfSurface.fxh"

EveSpaceSceneDataVS PerFrameVS;
EveSpaceSceneDataPS PerFramePS;
CharacterSkinnedObjectDataVS PerObjectVS;
CharacterObjectDataPS PerObjectPS;

// The vertex stages (SkinVertex.fxh) and AvatarSpaceEntry.fxh read the per-frame and per-object data declared above.
#include "SkinVertex.fxh"
#include "DynamicLightShadowCaster.fxh"
#include "SkinPicking.fxh"
#include "AvatarSpaceEntry.fxh"
#include "AvatarBrdfShadow.fxh"

// --------------------------------------------------------------------------------------------------
// Main
// --------------------------------------------------------------------------------------------------

// The surface's colour before fog and output: the ambient, the sun, the
// tile's local lights and the cube reflection, times the ambient occlusion;
// then the glow.
float3 GetAvatarBrdfSpaceColor( AvatarBrdfSurface surface, float3 worldPosition, float2 vpos )
{
    // The shipped stage multiplies its ambient by the albedo alone, without
    // FresnelLookupMap's blue, and so does this.
    // Departure: ambient from V5, in place of the interior scene's ambient colour, which the shipped stage takes as given.
    float3 ambient = GetAvatarSpaceAmbient( surface.normal );
    float3 color = surface.albedo * ambient;

    // The sun is one more light, scaled by the interior's sun scale.
    // Departure: the sun added, with its shadow.
    // Not taken: the quad v5 stage's horizon factor on its sun; characters keep their BRDF.
    float3 sunColor = GetCharacterSunColor( PerFramePS.SunDiffuseColor.rgb, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.Sun, PerObjectPS.LightingSettings.Debug, CharacterSpaceSceneData.z ) * GetSunShadow( vpos );
    color += GetAvatarBrdfLight( surface, PerFramePS.SunDirection.xyz, sunColor );

    // Departure: local lights from the opaque tile list only, with their shadows, in place of the interior's ten lights, their falloff and cone, and the sm_hi tier's two cube shadows.
    ShadowData shadowData = GetShadowData( vpos, PerFramePS );
    for( uint node = GetDynamicLightingListHead( uint2( vpos ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_OPAQUE ); node != 0; node = LightIndexBuffer[node + 1] )
    {
        ComputedDynamicLight light;
        if( GetCharacterDynamicLight( shadowData, LightIndexBuffer[node], worldPosition, PerFramePS, PerObjectPS.LightingSettings.IncomingLight, PerObjectPS.LightingSettings.LocalLights, PerObjectPS.LightingSettings.Debug, light ) )
        {
            color += GetAvatarBrdfLight( surface, light.lightDirection, light.lightColor );
        }
    }

    // The material's own reflection, as shipped: not the scene's environment map.
    if( MaterialCubeReflection.x > 0.0 )
    {
        color += GetAvatarBrdfReflection( surface );
    }

    color = ApplyAvatarSpaceOcclusion( color, vpos );
    return ApplyMaterialGlow( color, surface.glow );
}

AvatarSpaceOutput AvatarBrdfMainPS( SkinVSOutput input )
{
    AvatarBrdfSurface surface = GetAvatarBrdfSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    float3 color = GetAvatarBrdfSpaceColor( surface, input.worldPosition, input.position.xy );

    float alpha = CombineCutMaskAlpha( surface.baseAlpha, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r );
    ClipCutMask( alpha, DecalClip > 0.5 );

    return GetAvatarSpaceOutput( color, input.eyeOffset.w, input.position.xy, input.lastClipPosition );
}

// --------------------------------------------------------------------------------------------------
// Depth
// --------------------------------------------------------------------------------------------------

// The space depth pass draws Depth (EveSpaceScene.cpp:2189-2190) into a normal
// map read as SpaceSceneNormalMap when SSAO needs one
// (EveSpaceSceneRenderDriver.cpp:973-987), so it clips where Main clips and
// writes Main's shading normal as the quad v5 Depth stage writes its
// normal-mapped one: n * 0.5 + 0.5, alpha 1.
// Departure: a Depth technique, which the shipped effect does not have.
float4 AvatarBrdfDepthPS( SkinDepthVSOutput input ) : SV_Target0
{
    float3 texNormal = DecodeAvatarNormal( NormalMap.Sample( GlowMapSampler, input.texCoord.xy ).xy, float2( -0.002, -0.002 ) );
    float3 normal = normalize( GetBumpedNormal( texNormal, input.normal, input.tangent, input.binormal, CharacterSpaceSceneData.x ) );

    float alpha = CombineCutMaskAlpha( DiffuseMap.Sample( DiffuseMapSampler, input.texCoord.xy ).a, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r );
    ClipCutMask( alpha, DecalClip > 0.5 );
    return float4( normal * 0.5 + 0.5, 1.0 );
}

// --------------------------------------------------------------------------------------------------
// techniques
// --------------------------------------------------------------------------------------------------
technique Main
{
    pass P0
    {
        // Departure: the interior Main pass's blend states (a separate additive alpha blend, ONE/ONE) dropped.
        VertexShader = compile vs_5_0 SkinVS();
        PixelShader = compile ps_5_0 AvatarBrdfMainPS();
    }
}

technique Depth
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinDepthVS();
        PixelShader = compile ps_5_0 AvatarBrdfDepthPS();
    }
}

technique Picking
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinPickingVS();
        PixelShader = compile ps_5_0 SkinPickingPS();
    }
}

// Departure: the quad v5 Shadow pass's states, where the shipped pass sets none.
technique Shadow
{
    pass P0
    {
        CullMode = CW;
        ColorWriteEnable = 0;
        DepthBias = 1.0;
        SlopeScaleDepthBias = 1.0;
        VertexShader = compile vs_5_0 SkinShadowVS();
        PixelShader = compile ps_5_0 AvatarBrdfShadowPS();
    }
}

// The local lights' caster pixel stage: Shadow's, for its cut, and the depth of DynamicLightShadowCaster.fxh.
DynamicLightShadowOutput AvatarBrdfDynamicLightShadowPS( SkinDynamicLightShadowVSOutput input )
{
    DynamicLightShadowOutput output = GetDynamicLightShadowOutput( input.position.z, input.lightDepth );
    output.color = AvatarBrdfShadowPS( GetSkinShadowVSOutput( input ) );
    return output;
}

// The local lights' caster: Shadow's cut, by the shipped interior Shadow technique's method
// (DynamicLightShadowCaster.fxh), with no cull or bias of its own, so it draws with the RM_OPAQUE
// standard states the space scene's local light pass applies (EveSpaceScene.cpp:2473-2474), as the
// interior Shadow draws with the interior scene's (Tr2InteriorScene.cpp:816-818).
// Departure: a DynamicLightShadow technique, which the shipped effect does not have.
technique DynamicLightShadow
{
    pass P0
    {
        ColorWriteEnable = 0;
        VertexShader = compile vs_5_0 SkinDynamicLightShadowVS();
        PixelShader = compile ps_5_0 AvatarBrdfDynamicLightShadowPS();
    }
}
