// Not in Carbon: the V5 space version of the avatar aura,
// res:/graphics/effect.dx11/managed/interior/avatar/auraavatar, for a character
// drawn in a space scene. The shipped stage reads no light, so only its declarations
// change here: the space scene's per-frame and per-object data and the skins' joint
// blend (SkinVertex.fxh). It draws the skin pushed out along its normal by
// AuraSize centimetres and adds over what is drawn AuraTexture and AuraColor, read at
// the mesh's bind-pose x and y and faded by BlurMask and by the distance from a point
// 1.3 above the mesh origin; it writes what the shipped stage writes, with no light,
// fog or sRGB encode, as the shipped stage has none. Technique: Main, as shipped.

#include "../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"
#include "../../carbon/include/Carbon/Math.fxh"
#include "SpaceObjectLighting.fxh"
#include "CharacterSpaceObjectData.fxh"
#include "AvatarMaterial.fxh"

EveSpaceSceneDataVS PerFrameVS;
CharacterSkinnedObjectDataVS PerObjectVS;

// The vertex stages (SkinVertex.fxh) read the per-frame and per-object data declared above.
#include "SkinVertex.fxh"

float AuraSize < string Group = "Aura Effect"; bool SasUiVisible = true; > = 1.0;
float4 AuraColor < string Group = "Aura Effect"; bool SasUiVisible = true; > = float4( 1.0, 1.0, 1.0, 1.0 );
float2 AuraTextureUV < string Group = "Aura Effect"; bool SasUiVisible = true; > = float2( 0.0, 0.0 );
float2 BlurMaskUV < string Group = "Aura Effect"; bool SasUiVisible = true; > = float2( 0.0, 0.0 );
Texture2D AuraTexture < bool SasUiVisible = true; >;
Texture2D BlurMask < bool SasUiVisible = true; >;

// The shipped container's sampler for both maps: clamped, no mips.
SamplerState BlurMaskSampler
{
    MinFilter = Anisotropic;
    MagFilter = Linear;
    MipFilter = None;
    AddressU = Clamp;
    AddressV = Clamp;
    AddressW = Clamp;
    MaxAnisotropy = 16;
};

struct AuraAvatarVSOutput
{
    float4 position : SV_Position;
    // The bind-pose x + 0.46 and 1.72 - y, where both maps are read.
    float2 auraUV : TEXCOORD0;
    // 0.5 less the bind-pose distance from ( 0, 1.3, 0 ).
    float radial : TEXCOORD1;
};

AuraAvatarVSOutput AuraAvatarVS( SkinVSInput input )
{
    float4x3 joints = SkinBlendJoints( input.blendIndices, input.blendWeights );
    float3 worldPosition = SkinWorldPosition( input.position, joints, PerObjectVS.WorldMat );
    float3 normal = normalize( SkinWorldDirection( input.normal, joints, PerObjectVS.WorldMat ) );
    worldPosition += normal * AuraSize * 0.01;

    AuraAvatarVSOutput output;
    output.position = mul( float4( worldPosition, 1.0 ), PerFrameVS.ViewProjectionMat );
    output.auraUV = float2( input.position.x + 0.46, 1.72 - input.position.y );
    output.radial = 0.5 - length( input.position + float3( 0.0, -1.3, 0.0 ) );
    return output;
}

float4 AuraAvatarPS( AuraAvatarVSOutput input ) : SV_Target0
{
    float mask = BlurMask.Sample( BlurMaskSampler, input.auraUV + BlurMaskUV ).a;
    float4 aura = AuraTexture.Sample( BlurMaskSampler, input.auraUV + AuraTextureUV );
    float alpha = mask * input.radial * ( aura.a + AuraColor.a );
    if( !( alpha > 0.0 ) )
    {
        discard;
    }
    return float4( aura.rgb * aura.a + AuraColor.rgb * AuraColor.a, alpha );
}

technique Main
{
    pass P0
    {
        ZEnable = true;
        ZWriteEnable = false;
        SrcBlend = SRCALPHA;
        DestBlend = ONE;
        ZFunc = LESSEQUAL;
        AlphaBlendEnable = true;
        BlendOp = ADD;
        DepthBias = -0.001;
        VertexShader = compile vs_5_0 AuraAvatarVS();
        PixelShader = compile ps_5_0 AuraAvatarPS();
    }
}
