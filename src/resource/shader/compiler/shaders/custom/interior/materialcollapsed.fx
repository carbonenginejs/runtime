// Not in Carbon: the V5 space version of the collapsed-material pass,
// res:/graphics/effect.dx11/managed/interior/avatar/materialcollapsed, for a character
// drawn in a space scene. The shipped stage reads no light, so only its declarations
// change here: the space scene's per-frame and per-object data and the skins' joint
// blend (SkinVertex.fxh). Each vertex carries the index of its material in its third
// texture-coordinate set; the pixel writes that material's cut-mask influence and its
// two library IDs from the per-material arrays, as the shipped stage writes them.
// Techniques: Main and Picking, as shipped; Picking is the shipped space V5 Picking
// (SkinPicking.fxh).

#include "../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"
#include "../../carbon/include/Carbon/Math.fxh"
#include "SpaceObjectLighting.fxh"
#include "CharacterSpaceObjectData.fxh"
#include "AvatarMaterial.fxh"

EveSpaceSceneDataVS PerFrameVS;
EveSpaceSceneDataPS PerFramePS;
CharacterSkinnedObjectDataVS PerObjectVS;
CharacterObjectDataPS PerObjectPS;

// The vertex stages (SkinVertex.fxh) read the per-frame and per-object data declared above.
#include "SkinVertex.fxh"
#include "SkinPicking.fxh"

float4 ArrayOfCutMaskInfluence[32] < string Group = "Multimaterial"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; >;
float4 ArrayOfMaterialLibraryID[32] < string Group = "Multimaterial"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; >;
float4 ArrayOfMaterial2LibraryID[32] < string Group = "Multimaterial"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; >;

struct MaterialCollapsedVSInput
{
    float3 position : POSITION;
    float4 blendWeights : BLENDWEIGHT;
    uint4 blendIndices : BLENDINDICES;
    float2 material : TEXCOORD2;
};

struct MaterialCollapsedVSOutput
{
    float4 position : SV_Position;
    // The vertex's material index in x, as given.
    float2 material : TEXCOORD0;
};

MaterialCollapsedVSOutput MaterialCollapsedVS( MaterialCollapsedVSInput input )
{
    float4x3 joints = SkinBlendJoints( input.blendIndices, input.blendWeights );
    float3 worldPosition = SkinWorldPosition( input.position, joints, PerObjectVS.WorldMat );

    MaterialCollapsedVSOutput output;
    output.position = mul( float4( worldPosition, 1.0 ), PerFrameVS.ViewProjectionMat );
    output.material = input.material;
    return output;
}

float4 MaterialCollapsedPS( MaterialCollapsedVSOutput input ) : SV_Target0
{
    int material = int( input.material.x );
    return float4( ArrayOfCutMaskInfluence[material].x, ArrayOfMaterialLibraryID[material].x, ArrayOfMaterial2LibraryID[material].x, 0.0 );
}

technique Main
{
    pass P0
    {
        VertexShader = compile vs_5_0 MaterialCollapsedVS();
        PixelShader = compile ps_5_0 MaterialCollapsedPS();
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
