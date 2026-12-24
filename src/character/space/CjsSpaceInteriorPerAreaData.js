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
 * vertex block of the V5 character entries; the object adds the world transforms and the pixel block.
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
   * held, as Carbon's do.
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
