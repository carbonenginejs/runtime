// Not in Carbon: the V5 space version of the two-material single-pass skin,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double,
// for its areas in a character's transparent list, drawn in a space scene's
// transparent list: the lashes, brows and eye shadow, which the cut-mask alpha
// blends over what is behind them. Its opaque-list areas take
// skinnedavatarbrdfsinglepassskin_double.fx, which writes alpha 1 for the scene's
// subsurface scattering to read.
//
// It matches the shipped effect's skin BRDF and every shipped material input
// (AvatarMaterial.fxh, AvatarCutoutGlow.fxh, SkinSurface.fxh, SkinDoubleSurface.fxh),
// its Main's alpha and its Main's states, and changes only the light source and
// the colour: a pixel is lit as the shipped quad v5 space objects are
// (res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth),
// by the scene's ambient, environment map and SH, the sun and the tile's
// transparent-list local lights, and writes fogged sRGB colour.
//
// Techniques: Main, with the shipped Main's alpha and states; Picking, as the
// shipped space V5 Picking; Shadow, the sun cascades' caster, as the opaque
// entry's. No Depth technique: Carbon's space depth pass draws only the opaque,
// decal and depth lists (EveSpaceScene.cpp:2196-2201). No SSSSS technique:
// Tr2SSSSS draws the opaque batches alone.

#include "../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"
#include "../../carbon/include/Carbon/Math.fxh"
#include "SpaceObjectLighting.fxh"
#include "SpaceObjectOutput.fxh"
#include "SpaceObjectShadow.fxh"
#include "CharacterSpaceObjectData.fxh"
#include "../character/CharacterSpaceSceneData.fxh"
#include "SkinDoubleSurface.fxh"

EveSpaceSceneDataVS PerFrameVS;
EveSpaceSceneDataPS PerFramePS;
CharacterSkinnedObjectDataVS PerObjectVS;
CharacterObjectDataPS PerObjectPS;

// The vertex stages (SkinVertex.fxh) and AvatarSpaceEntry.fxh read the per-frame and per-object data declared above.
#include "SkinVertex.fxh"
#include "SkinPicking.fxh"
#include "AvatarSpaceEntry.fxh"
#include "SkinDoubleShadow.fxh"

// --------------------------------------------------------------------------------------------------
// Main
// --------------------------------------------------------------------------------------------------

// The surface's light before fog and output: the ambient, and the diffuse and
// specular of the sun and the tile's transparent-list local lights; then the
// glow. It is the light the shipped skin returns.
float3 GetSkinDoubleTransparentSpaceColor( SkinDoubleSurface surface, float3 worldPosition, float2 vpos )
{
    // Skin gets no environment reflection.
    float3 ambient = GetAvatarSpaceAmbient( surface.normal );
    float3 color = surface.albedo * ambient;

    // The sun is one more light, scaled by the interior's sun scale.
    // Departure: the sun added, with its shadow.
    // Not taken: the quad v5 stage's horizon factor on its sun; characters keep their BRDF.
    float3 sunColor = PerFramePS.SunDiffuseColor.rgb * GetSunShadow( vpos ) * CharacterSpaceSceneData.z;
    color += GetSkinDoubleDiffuseLight( surface, PerFramePS.SunDirection.xyz, sunColor ) + GetSkinDoubleSpecularLight( surface, PerFramePS.SunDirection.xyz, sunColor );

    // A transparent-list area is not in the depth the opaque lists are built
    // from; the transparent list is Carbon's list for that case, and it chains
    // into the opaque one (ComputeLightLists.fx:324-329), so it holds every
    // light of the tile's opaque list too (DynamicLighting.fxh, LIGHT_LIST_TYPE_TRANSPARENT).
    // Departure: local lights from the transparent tile list, unshadowed, in place of the interior's ten lights, their falloff and cone, their four spot shadow maps and noise map.
    ShadowData shadowData = GetShadowData( vpos, PerFramePS );
    for( uint node = GetDynamicLightingListHead( uint2( vpos ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_TRANSPARENT ); node != 0; node = LightIndexBuffer[node + 1] )
    {
        ComputedDynamicLight light;
        if( GetQuadV5DynamicLight( shadowData, LightIndexBuffer[node], worldPosition, PerFramePS, light ) )
        {
            color += GetSkinDoubleDiffuseLight( surface, light.lightDirection, light.lightColor ) + GetSkinDoubleSpecularLight( surface, light.lightDirection, light.lightColor );
        }
    }

    // No ambient occlusion: SSAO comes from the opaque depth, which a transparent
    // surface is not in, and the shipped space transparent shaders read none
    // (res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadglassv5).
    return ApplyMaterialGlow( color, surface.glow );
}

// The colour fogged by the distance to the eye, raised to the scene's gamma
// brightness and encoded as sRGB, as a space object writes it, and the shipped
// alpha, the cut-mask alpha, which the transparent list blends the colour by
// (RM_ALPHA: SRCALPHA, INVSRCALPHA; Tr2EffectStateManager.cpp:113-140).
// Departure: fog, gamma brightness and the sRGB encode, as a space object writes them.
// Departure: none of the shipped stage's own output: its filmic curve, saturate and power of 1 / 2.2.
// Colour only: Carbon binds only the back buffer while it draws the transparent
// list (EveSpaceSceneRenderDriver.cpp:707; the velocity map is pushed for the
// opaque batches alone, EveSpaceScene.cpp:2666-2677), so a velocity target would go nowhere.
float4 SkinDoubleTransparentMainPS( SkinVSOutput input ) : SV_Target0
{
    SkinDoubleSurface surface = GetSkinDoubleSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    float3 color = GetSkinDoubleTransparentSpaceColor( surface, input.worldPosition, input.position.xy );

    float alpha = CombineCutMaskAlpha( surface.baseAlpha, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r );
    ClipCutMask( alpha, DecalClip > 0.5 );

    color = ApplyFog( color, GetFogFactor( input.eyeOffset.w, PerFramePS ), PerFramePS );
    return float4( LinearToSRGB( ApplyGammaBrightness( color, PerFramePS ) ), alpha );
}

// --------------------------------------------------------------------------------------------------
// techniques
// --------------------------------------------------------------------------------------------------
technique Main
{
    // The shipped pass's states: a separate additive alpha blend, ONE/ONE; the
    // colour blends as the list's standard states say.
    pass P0
    {
        SeparateAlphaBlendEnable = true;
        SrcBlendAlpha = ONE;
        DestBlendAlpha = ONE;
        VertexShader = compile vs_5_0 SkinVS();
        PixelShader = compile ps_5_0 SkinDoubleTransparentMainPS();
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

// Departure: the quad v5 Shadow pass's states, in place of the shipped pass's blend off.
technique Shadow
{
    pass P0
    {
        CullMode = CW;
        ColorWriteEnable = 0;
        DepthBias = 1.0;
        SlopeScaleDepthBias = 1.0;
        VertexShader = compile vs_5_0 SkinShadowVS();
        PixelShader = compile ps_5_0 SkinDoubleShadowPS();
    }
}
