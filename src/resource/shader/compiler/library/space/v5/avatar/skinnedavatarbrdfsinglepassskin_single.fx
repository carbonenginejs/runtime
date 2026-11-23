// Not in Carbon: the avatar skin effect lit by a space scene. The entry for
// EveSpaceScene: Carbon's space per-frame buffers, declared as Carbon's space
// effects declare them (Managed/Space/SpecialFX/Volumetric/BlurVolumetric.fx:6,
// Managed/Space/SpecialFX/Particles/Gpu/Update.fx:115), then the effect's body
// (character/avatar/skinnedavatarbrdfsinglepassskin_single.fxh), which gives
// the surface and the light one light leaves on it. This file owns what the
// space scene decides: the ambient colour, the sun, the local lights of the
// pixel's tile (character/CharacterDynamicLighting.fxh) and the techniques.
//
// The output is linear and unbounded: the space scene's post chain applies
// the tone curve and gamma, where the interior entry applies its own.
//
// It holds no shadow code. A local light takes Carbon's shadow atlas inside
// GetDynamicLight, which samples it only for a light flagged as casting, and
// Tr2LightManager clears that flag unless useDynamicLightsShadows is set
// (Tr2LightManager.cpp:21, :452-458). The sun is not shadowed.
//
// Its place in the library, space/v5/avatar, is provisional.

#include "../../../include/Carbon/SpaceScene/PerSceneData.fxh"

EveSpaceSceneDataVS PerFrameVS : register( PERFRAME_VS_STARTREGISTER );
EveSpaceSceneDataPS PerFramePS : register( PERFRAME_PS_STARTREGISTER );

#include "../../../character/avatar/skinnedavatarbrdfsinglepassskin_single.fxh"
#include "../../../character/CharacterDynamicLighting.fxh"
#include "../../../character/CharacterSpaceSceneData.fxh"

float4 SkinPS( SkinnedAvatarVSOutput input ) : SV_Target
{
    float3 worldPosition = input.worldPosition.xyz;
    SkinSurface surface = GetSkinSurface( input, CharacterSpaceSceneData.x );
    float3 view = GetSkinView( input );

    // Differs from the interior entry, which raises its ambient colour to the power 2.2: the space scene's colours are linear.
    float3 color = surface.albedo * PerFramePS.AmbientColor.xyz;

    // The sun, as one more light. SunDirection points to the sun (EveSpaceScene.cpp:3066-3067).
    color += GetSkinLight( surface, view, PerFramePS.SunDirection.xyz, PerFramePS.SunDiffuseColor.xyz );

    // The local lights. roughnessIncrease is not read: the skin specular has no term for the size of a light.
    ShadowData shadowData = GetShadowData( input.position.xy, PerFramePS );
    uint node = GetDynamicLightingListHead( uint2( input.position.xy ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_OPAQUE );
    while( node != 0 )
    {
        ComputedDynamicLight light;
        if( GetCharacterDynamicLight( shadowData, LightIndexBuffer[node], worldPosition, PerFramePS, light ) )
        {
            color += GetSkinLight( surface, view, light.lightDirection, light.lightColor );
        }
        node = LightIndexBuffer[node + 1];
    }

    color += surface.glow;

    // The cut mask always reaches the alpha; it clips only as a decal.
    if( DecalClip > 0.5 && surface.alpha < ALPHA_TEST_REFERENCE )
    {
        discard;
    }
    return float4( color, surface.alpha );
}

float4 SkinShadowPS( SkinnedAvatarVSOutput input ) : SV_Target
{
    return GetSkinShadowCaster( input, CharacterSpaceSceneData.y );
}

technique Main
{
    pass P0
    {
        SeparateAlphaBlendEnable = true;
        SrcBlendAlpha = ONE;
        DestBlendAlpha = ONE;
        VertexShader = compile vs_5_0 SkinnedAvatarVS();
        PixelShader = compile ps_5_0 SkinPS();
    }
}

// Not in the shipped effect: the space scene's depth pass draws its opaque
// batches with this technique (EveSpaceScene.cpp:2187-2192), and the tile light
// lists are culled against the depth it leaves.
technique Depth
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinnedAvatarDepthVS();
        PixelShader = compile ps_5_0 SkinnedAvatarDepthPS();
    }
}

technique Picking
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinnedAvatarPickingVS();
        PixelShader = compile ps_5_0 SkinnedAvatarPickingPS();
    }
}

// The interior entry's caster, kept until the space scene has a pass that
// draws character casters; the light's radius comes from
// CharacterSpaceSceneData.y.
technique Shadow
{
    pass P0
    {
        AlphaBlendEnable = false;
        VertexShader = compile vs_5_0 SkinnedAvatarVS();
        PixelShader = compile ps_5_0 SkinShadowPS();
    }
}
