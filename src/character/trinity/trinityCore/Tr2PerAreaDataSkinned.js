// Source: trinity/trinity/Tr2PerObjectData.h:152-190
// Source: trinity/trinity/Tr2PerObjectData.cpp:147-214
import { meta } from "#schema";
import { ShaderType } from "#consts/render-context";
import { Failed } from "../../../trinityal/ALResult.js";
import { Tr2PerObjectData } from "../../../trinity/core/rawData/perObjectData/Tr2PerObjectData.js";
import { Tr2RenderUtils } from "../../../trinity/core/Tr2RenderUtils.js";
import { PER_OBJECT_VS } from "../../../trinity/core/Tr2Renderer.js";
import { Tr2PerObjectDataSkinned, TR2_MAX_BONES_PER_MESHAREA } from "./Tr2PerObjectDataSkinned.js";

/**
 * A mesh area's copied joint palette and reference to its object's shared data.
 *
 * @carbon
 */
@meta.define({
  name: "Tr2PerAreaDataSkinned",
  chainTo: Tr2PerObjectData
})
export class Tr2PerAreaDataSkinned extends Tr2PerObjectData
{
  /**
   * m_jointCount.
   *
   * @carbon
   */
  _jointCount = 0;

  /**
   * m_jointTransforms: native zeroed f32 shader buffer, not a logical matrix value.
   *
   * @carbon
   */
  _jointTransforms = new Float32Array(TR2_MAX_BONES_PER_MESHAREA * 12); // alloc: retained native palette buffer

  /**
   * Ours: the bytes of the palette's set joints, which `SetPerObjectDataToDevice` copies; taken again only when the
   * joint count changes, as the palette itself never moves.
   */
  _jointBytes = new Uint8Array(0); // alloc: no joints yet

  /**
   * m_perObjectDataPtr: the object owns world, mirror and PS data.
   *
   * @carbon
   */
  _perObjectDataPtr = null;

  /**
   * Native release behavior clamps the per-area count (cpp:196-206).
   *
   * @implemented
   * @param {number} n The number of joints the area uses.
   * @carbon
   */
  SetJointCount(n)
  {
    this._jointCount = Math.min(n, TR2_MAX_BONES_PER_MESHAREA);
  }

  /**
   * Copies one packed matrix into the area's palette (cpp:207-212).
   *
   * @adapted Carbon's pointer to the twelve floats (cpp:211) is an array and an offset, as a view per joint would
   *   allocate; Carbon's CCP_ASSERT on the slot (cpp:209) throws a RangeError here.
   * @param {number} ix The joint's slot in the area's palette.
   * @param {Float32Array} data The array holding the joint's packed 3x4 matrix.
   * @param {number} offset Where the twelve floats start in `data`.
   * @throws {RangeError} When `ix` is outside the per-area palette.
   * @carbon
   */
  SetJointTransform(ix, data, offset)
  {
    if (ix < 0 || ix >= TR2_MAX_BONES_PER_MESHAREA) throw new RangeError("Skinned joint index exceeds the per-area palette.");
    const at = ix * 12, joints = this._jointTransforms;
    for (let i = 0; i < 12; i++) joints[at + i] = data[offset + i];
  }

  /**
   * Borrows the shared object, matching the native reference (h:173).
   *
   * @implemented
   * @param {Tr2PerObjectDataSkinned} perObjectData The object's shared skinned data.
   * @carbon
   */
  SetPerObjectData(perObjectData)
  {
    this._perObjectDataPtr = perObjectData;
  }

  /**
   * Returns the remapped joint count (h:178).
   *
   * @implemented
   * @returns {number} The number of joints the area uses.
   * @carbon
   */
  GetJointCount()
  {
    return this._jointCount;
  }

  /**
   * Returns the retained packed matrix buffer (h:182).
   *
   * @implemented
   * @returns {Float32Array} The area's palette: twelve floats per joint.
   * @carbon
   */
  GetMatrices()
  {
    return this._jointTransforms;
  }

  /**
   * Uploads the area's joints and the object's transforms, then delegates PS.
   *
   * @adapted the AL returns a mapped Uint8Array instead of void* (cpp:147-182), and the upload count is returned
   *   where Carbon returns void. Unused joints and the reserved register remain untouched, as in Carbon.
   * @param {object[]} buffers A `Tr2ConstantBufferAL` per `ShaderType`.
   * @param {number} constantTypeMask A bit per `ShaderType`.
   * @param {object} renderContext The context to upload and bind against.
   * @returns {number} How many payloads were uploaded, the object's included.
   * @carbon
   */
  SetPerObjectDataToDevice(buffers, constantTypeMask, renderContext)
  {
    let uploaded = 0;
    const mask = constantTypeMask & Tr2PerObjectData.VertexFamilyMask;
    if (mask)
    {
      const buffer = buffers[ShaderType.VERTEX_SHADER];
      const size = Tr2PerObjectDataSkinned.vertexBufferSize;
      if (!buffer.IsValid() || buffer.GetSize() < size) buffer.Create__Size(size, renderContext);
      const mapped = buffer.Lock(renderContext);
      if (!Failed(mapped.result) && mapped.data)
      {
        this._perObjectDataPtr.UpdateVertexShaderCBMirror(mapped.data, renderContext);
        let bytes = this._jointBytes;
        if (bytes.length !== this._jointCount * 48)
        {
          bytes = this._jointBytes = new Uint8Array(this._jointTransforms.buffer, this._jointTransforms.byteOffset, this._jointCount * 48); // alloc: byte view of the retained palette, kept while the count holds
        }
        mapped.data.set(bytes);
        buffer.Unlock(renderContext);
        uploaded += 1;
      }
      Tr2RenderUtils.setConstants(buffer, mask, PER_OBJECT_VS, renderContext);
    }
    const remainingMask = constantTypeMask & ~Tr2PerObjectData.VertexFamilyMask;
    if (remainingMask) uploaded += this._perObjectDataPtr.SetPerObjectDataToDevice(buffers, remainingMask, renderContext);
    return uploaded;
  }

  /**
   * Native indirect writer (cpp:184-194).
   *
   * @notImplemented not yet ported: indirect draw; Tr2IndirectDrawBufferWriter is unported.
   * @param {object} _writer The indirect draw buffer writer; unused.
   * @param {object} _renderContext The render context; unused.
   * @throws {Error} Always: indirect draw is not ported.
   * @carbon
   */
  ApplyConstantBuffers(_writer, _renderContext)
  {
    throw new Error("Tr2PerAreaDataSkinned.ApplyConstantBuffers: indirect draw is unported.");
  }
}
