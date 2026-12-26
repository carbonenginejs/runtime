// Not in Carbon: the V5 space version of the second avatar aura,
// res:/graphics/effect.dx11/managed/interior/avatar/auraavatar2, for a character
// drawn in a space scene. The shipped stage reads no light, so only its declarations
// change here: the space scene's per-frame and per-object data and the skins' joint
// blend (SkinVertex.fxh). It draws the skin pushed out along its normal by
// AuraSize centimetres, two-sided, and adds over what is drawn AuraTexture times
// AuraColor times BlurMask, read at the pushed-out world x and y scaled by
// AuraDensity, faded where the skin faces the eye by FresnelExp, and raised fivefold;
// it writes what the shipped stage writes, with no light, fog or sRGB encode, as the
// shipped stage has none. Technique: Main, as shipped.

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
float AuraDensity < string Group = "Aura Effect"; bool SasUiVisible = true; > = 1.0;
float FresnelExp < string Group = "Aura Effect"; bool SasUiVisible = true; > = 1.0;
float2 AuraTextureUV < string Group = "Aura Effect"; bool SasUiVisible = true; > = float2( 0.0, 0.0 );
float2 BlurMaskUV < string Group = "Aura Effect"; bool SasUiVisible = true; > = float2( 0.0, 0.0 );
Texture2D BlurMask < bool SasUiVisible = true; >;
Texture2D AuraTexture < bool SasUiVisible = true; >;

// The shipped container's sampler for both maps: wrapped in u and v, no mips.
SamplerState BlurMaskSampler
{
    MinFilter = Anisotropic;
    MagFilter = Linear;
    MipFilter = None;
    AddressU = Wrap;
    AddressV = Wrap;
    AddressW = Clamp;
    MaxAnisotropy = 16;
};

struct AuraAvatar2VSOutput
{
    float4 position : SV_Position;
    // The pushed-out world x + 0.5 and y - 0.9, where both maps are read.
    float2 auraUV : TEXCOORD0;
    // The skinned normal and the unit direction from the unpushed position to the eye, as interpolated.
    float3 normal : TEXCOORD1;
    float3 eyeDirection : TEXCOORD2;
};

AuraAvatar2VSOutput AuraAvatar2VS( SkinVSInput input )
{
    float4x3 joints = SkinBlendJoints( input.blendIndices, input.blendWeights );
    float3 worldPosition = SkinWorldPosition( input.position, joints, PerObjectVS.WorldMat );
    float3 normal = normalize( SkinWorldDirection( input.normal, joints, PerObjectVS.WorldMat ) );
    float3 extruded = worldPosition + normal * AuraSize * 0.01;

    AuraAvatar2VSOutput output;
    output.position = mul( float4( extruded, 1.0 ), PerFrameVS.ViewProjectionMat );
    output.auraUV = float2( extruded.x + 0.5, extruded.y - 0.9 );
    output.normal = normal;
    output.eyeDirection = normalize( ExtractEyePosFromViewMatrix( PerFrameVS.ViewInverseTransposeMat ) - worldPosition );
    return output;
}

float4 AuraAvatar2PS( AuraAvatar2VSOutput input ) : SV_Target0
{
    float4 color = AuraTexture.Sample( BlurMaskSampler, ( input.auraUV + AuraTextureUV ) * AuraDensity ) * AuraColor;
    color *= BlurMask.Sample( BlurMaskSampler, ( input.auraUV + BlurMaskUV ) * AuraDensity );
    float facing = max( 1.0 - abs( dot( input.eyeDirection, input.normal ) ), 0.00001 );
    color *= 1.0 - pow( facing, FresnelExp );
    if( !( color.a > 0.0 ) )
    {
        discard;
    }
    return color * 5.0;
}

technique Main
{
    pass P0
    {
        ZWriteEnable = false;
        SrcBlend = ONE;
        DestBlend = ONE;
        CullMode = NONE;
        ZFunc = LESSEQUAL;
        AlphaBlendEnable = true;
        BlendOp = ADD;
        VertexShader = compile vs_5_0 AuraAvatar2VS();
        PixelShader = compile ps_5_0 AuraAvatar2PS();
    }
}
