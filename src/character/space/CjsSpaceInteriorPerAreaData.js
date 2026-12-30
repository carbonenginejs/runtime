import { meta } from "#schema";
import { ShaderType } from "#consts/render-context";
import { Tr2PerObjectData } from "../../trinity/core/rawData/perObjectData/Tr2PerObjectData.js";
import { Tr2RenderUtils } from "../../trinity/core/Tr2RenderUtils.js";
import { PER_OBJECT_VS } from "../../trinity/core/Tr2Renderer.js";
import { CjsSpaceInteriorPerObjectData } from "./CjsSpaceInteriorPerObjectData.js";
import { Tr2PerObjectDataSkinned } from "../trinity/trinityCore/Tr2PerObjectDataSkinned.js";

/**
 * One mesh area of a character drawn in a space scene: the joints the area uses, this frame's and last frame's, copied
 * through the area's joint mapping, and its object's `CjsSpaceInteriorPerObjectData`. It uploads the 475-register
 * vertex block of the V5 character entries; the object adds the world transforms and the pixel block. A cloth area also
 * carries where its joints sit in the space scene's bone ring (`SetBoneOffsets`), which the entries' `CLOTH_JOINTS_RING`
 * permutation reads in place of the joint registers, and on a backend with a bone block the joints themselves as that
 * block (`SetBoneBlock`).
 *
 * Modelled on: Tr2PerAreaDataSkinned (trinity/trinity/Tr2PerObjectData.h:152-186)
 * Modelled on: Tr2PerAreaDataSkinned::SetPerObjectDataToDevice (trinity/trinity/Tr2PerObjectData.cpp:147-182)
 */
@meta.define({
  name: "CjsSpaceInteriorPerAreaData",
  chainTo: Tr2PerObjectData
})
export class CjsSpaceInteriorPerAreaData extends Tr2PerObjectData
{
  /** The number of joints copied. */
  _jointCount = 0;

  /** The device frame whose joints the vertex block holds (`CjsEveChildInteriorAvatar._CommitAreas`); -1 for none. */
  jointFrame = -1;

  /**
   * The area's 475-register vertex block, uploaded as it stands: this frame's joints from register 0, where its joints
   * sit in the bone ring at register 235 (zeros for an area that reads its joint registers) and last frame's joints from
   * register 240, twelve floats a joint. The object writes the world transforms into it at upload.
   */
  _vertexBlock = new Float32Array(CjsSpaceInteriorPerObjectData.VERTEX_FLOATS); // alloc: one per area, kept by its renderable; Carbon allocates from the batch accumulator per commit

  /** The object's data, which holds the world transforms and the pixel block. */
  _perObjectDataPtr = null;

  /**
   * Sets how many joints the area uses.
   * @param {number} n The joint count, at most `CjsSpaceInteriorPerObjectData.MAX_JOINTS`.
   * @returns {void}
   */
  SetJointCount(n)
  {
    this._jointCount = n > CjsSpaceInteriorPerObjectData.MAX_JOINTS ? CjsSpaceInteriorPerObjectData.MAX_JOINTS : n;
  }

  /**
   * Copies joint `ix` of both frames from two palettes, twelve floats from `offset` in each, into the vertex block's
   * joint registers.
   * @adapted Carbon's area takes a pointer to the joint's packed matrix (Tr2PerObjectData.cpp:207-212); a palette and
   *   an offset stand for it, as a view per joint would allocate.
   * @param {number} ix The joint's index in the area.
   * @param {Float32Array} current This frame's palette.
   * @param {Float32Array} last Last frame's palette.
   * @param {number} offset Where the joint starts in both.
   * @returns {void}
   */
  SetJointTransform(ix, current, last, offset)
  {
    const block = this._vertexBlock, at = ix * 12, atLast = CjsSpaceInteriorPerObjectData.JOINTS_LAST + at;
    for (let i = 0; i < 12; i++)
    {
      block[at + i] = current[offset + i];
      block[atLast + i] = last[offset + i];
    }
  }

  /**
   * Fills the area's joints of both frames from its object's palettes through the area's joint mapping, as
   * `Tr2IntSkinnedObject::GetBatches` copies each area's joints (Tr2IntSkinnedObject.cpp:287-292); with no mapping every
   * joint is the identity. An unbound joint takes the identity, where Carbon reads outside the palette
   * (Tr2PerObjectData.cpp:141-144).
   * @param {?Uint32Array} mapping Each area joint's index in the palettes, or null for an unskinned area.
   * @param {number} count The area's joint count.
   * @param {CjsSpaceInteriorPerObjectData} perObjectData The object's data, holding both frames' palettes.
   * @returns {void}
   */
  FillJoints(mapping, count, perObjectData)
  {
    const unbound = Tr2PerObjectDataSkinned.unboundJoint;
    if (mapping === null)
    {
      this.SetJointCount(CjsSpaceInteriorPerObjectData.MAX_JOINTS);
      for (let joint = 0; joint < CjsSpaceInteriorPerObjectData.MAX_JOINTS; joint++) this.SetJointTransform(joint, unbound, unbound, 0);
      return;
    }

    const current = perObjectData.jointTransforms, last = perObjectData.jointTransformsLast;
    this.SetJointCount(count);
    for (let joint = 0; joint < count; joint++)
    {
      const rig = mapping[joint];
      this.SetJointTransform(joint, Tr2PerObjectDataSkinned.skinningMatrixSource(current, rig), Tr2PerObjectDataSkinned.skinningMatrixSource(last, rig), Tr2PerObjectDataSkinned.skinningMatrixOffset(rig));
    }
  }

  /**
   * Sets where the area's joints sit in the bone ring, this frame's and last frame's, and how many there are, in the
   * vertex block's register 235 (`_reserved[0]`), as `EveChildMesh` writes its `boneOffsets` into its vertex data.
   * Modelled on: EveChildMesh::GetPerObjectData (trinity/trinity/Eve/SpaceObject/Children/EveChildMesh.cpp:896-900)
   * @param {number} current This frame's offset, in joints.
   * @param {number} previous Last frame's offset, in joints.
   * @param {number} count The joint count.
   * @returns {void}
   */
  SetBoneOffsets(current, previous, count)
  {
    const block = this._vertexBlock, at = CjsSpaceInteriorPerObjectData.BONE_OFFSETS;
    block[at] = current;
    block[at + 1] = previous;
    block[at + 2] = count;
  }

  /**
   * Borrows the object's data.
   * @param {CjsSpaceInteriorPerObjectData} perObjectData The object's data.
   * @returns {void}
   */
  SetPerObjectData(perObjectData)
  {
    this._perObjectDataPtr = perObjectData;
  }

  /**
   * Uploads the vertex block for a technique with a vertex-family stage, then hands the rest to the object, as
   * Carbon's skinned area does (Tr2PerObjectData.cpp:147-182): the object writes its world transforms into the area's
   * block, and the block goes to the device as it stands. Registers past the joint count keep what the block held, as
   * Carbon's do.
   * @param {Tr2ConstantBufferAL[]} buffers The render context's per-object buffers.
   * @param {number} constantTypeMask The technique's shader-stage bits.
   * @param {Tr2RenderContext} renderContext The destination context.
   * @returns {number} The number of buffers uploaded.
   */
  SetPerObjectDataToDevice(buffers, constantTypeMask, renderContext)
  {
    let uploaded = 0;
    const mask = constantTypeMask & Tr2PerObjectData.VertexFamilyMask;
    if (mask)
    {
      const block = this._vertexBlock;
      this._perObjectDataPtr.UpdateVertexShaderCBMirror(block);
      if (Tr2RenderUtils.fillAndSetConstants(buffers[ShaderType.VERTEX_SHADER], block, block.byteLength, mask, PER_OBJECT_VS, renderContext)) uploaded++;
    }
    const remaining = constantTypeMask & ~Tr2PerObjectData.VertexFamilyMask;
    if (remaining) uploaded += this._perObjectDataPtr.SetPerObjectDataToDevice(buffers, remaining, renderContext);
    return uploaded;
  }
}
