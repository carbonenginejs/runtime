import { meta } from "#schema";
import { ShaderType } from "#consts/render-context";
import { Tr2PerObjectData } from "../../trinity/core/rawData/perObjectData/Tr2PerObjectData.js";
import { Tr2RenderUtils } from "../../trinity/core/Tr2RenderUtils.js";
import { PER_OBJECT_VS } from "../../trinity/core/Tr2Renderer.js";
import { TR2_MAX_BONES_PER_MESHAREA } from "../trinity/trinityCore/Tr2PerObjectDataSkinned.js";
import { CjsSpaceInteriorPerObjectData } from "./CjsSpaceInteriorPerObjectData.js";

/**
 * One mesh area of a character drawn in a space scene: the joints the area uses, this frame's and last frame's, copied
 * through the area's joint mapping, and its object's `CjsSpaceInteriorPerObjectData`. It uploads the 427-register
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

  /** This frame's joints, twelve floats each. */
  _jointTransforms = new Float32Array(TR2_MAX_BONES_PER_MESHAREA * 12); // alloc: one per area, kept by its renderable; Carbon allocates from the batch accumulator per commit

  /** Last frame's joints, twelve floats each. */
  _jointTransformsLast = new Float32Array(TR2_MAX_BONES_PER_MESHAREA * 12); // alloc: one per area, kept by its renderable; Carbon allocates from the batch accumulator per commit

  /** Where the area's joints sit in the bone ring: this frame's offset, last frame's and the joint count; zeros for an area that reads its joint registers. */
  _boneOffsets = new Float32Array(3); // alloc: one per area, kept by its renderable

  /** The object's data, which holds the world transforms and the pixel block. */
  _perObjectDataPtr = null;

  /**
   * Sets how many joints the area uses.
   * @param {number} n The joint count, at most `TR2_MAX_BONES_PER_MESHAREA`.
   * @returns {void}
   */
  SetJointCount(n)
  {
    this._jointCount = n;
  }

  /**
   * Copies joint `ix` of both frames from two palettes, twelve floats from `offset` in each.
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
    const at = ix * 12, joints = this._jointTransforms, jointsLast = this._jointTransformsLast;
    for (let i = 0; i < 12; i++)
    {
      joints[at + i] = current[offset + i];
      jointsLast[at + i] = last[offset + i];
    }
  }

  /**
   * Sets where the area's joints sit in the bone ring, this frame's and last frame's, and how many there are, written
   * into the vertex block's register 211 (`_reserved[0]`) at upload, as `EveChildMesh` writes its `boneOffsets` into its
   * vertex data.
   * Modelled on: EveChildMesh::GetPerObjectData (trinity/trinity/Eve/SpaceObject/Children/EveChildMesh.cpp:896-900)
   * @param {number} current This frame's offset, in joints.
   * @param {number} previous Last frame's offset, in joints.
   * @param {number} count The joint count.
   * @returns {void}
   */
  SetBoneOffsets(current, previous, count)
  {
    this._boneOffsets[0] = current;
    this._boneOffsets[1] = previous;
    this._boneOffsets[2] = count;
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
   * Carbon's skinned area does (Tr2PerObjectData.cpp:147-182). Registers past the joint count keep what the block
   * held, as Carbon's do. Register 211 takes the bone ring offsets (`SetBoneOffsets`).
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
      const scratch = CjsSpaceInteriorPerAreaData.scratch, float32_0 = scratch.float32_0;
      const floats = this._jointCount * 12, last = CjsSpaceInteriorPerObjectData.JOINTS_LAST;
      const joints = this._jointTransforms, jointsLast = this._jointTransformsLast;
      for (let i = 0; i < floats; i++)
      {
        float32_0[i] = joints[i];
        float32_0[last + i] = jointsLast[i];
      }
      float32_0.set(this._boneOffsets, CjsSpaceInteriorPerObjectData.BONE_OFFSETS);
      this._perObjectDataPtr.UpdateVertexShaderCBMirror(float32_0);
      if (Tr2RenderUtils.fillAndSetConstants(buffers[ShaderType.VERTEX_SHADER], float32_0, float32_0.byteLength, mask, PER_OBJECT_VS, renderContext)) uploaded++;
    }
    const remaining = constantTypeMask & ~Tr2PerObjectData.VertexFamilyMask;
    if (remaining) uploaded += this._perObjectDataPtr.SetPerObjectDataToDevice(buffers, remaining, renderContext);
    return uploaded;
  }

  /** Filled and copied into the AL within one upload. */
  static scratch = {
    float32_0: new Float32Array(CjsSpaceInteriorPerObjectData.VERTEX_FLOATS) // alloc: one 427-register vertex block
  };
}
