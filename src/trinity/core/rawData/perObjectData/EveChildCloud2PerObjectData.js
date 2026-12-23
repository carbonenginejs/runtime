// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildCloud2.cpp:26-67
// Native anonymous EveChildCloudPerObjectData is qualified with its Cloud2 owner
// to distinguish it from the separate legacy cloud's anonymous class.
import { Tr2RenderUtils } from "../../Tr2RenderUtils.js";
import { PER_OBJECT_VS, PER_OBJECT_PS } from "../../Tr2Renderer.js";
import { meta } from "#schema";
import { Tr2PerObjectData } from "./Tr2PerObjectData.js";

/** Cloud2's shared constant block, bound at the native vertex and pixel registers.
 *
 * Carbon: EveChildCloudPerObjectData (trinity/trinity/Eve/SpaceObject/Children/EveChildCloud2.cpp:26)
 *
 * @carbon
 */
@meta.define({
  name: "EveChildCloud2PerObjectData",
  chainTo: Tr2PerObjectData
})
export class EveChildCloud2PerObjectData extends Tr2PerObjectData
{
  data = null;

  /**
   * Puts the fields back to the constructor's values, for the pool's next lease.
   *
   * @adapted JavaScript cannot run a constructor on pooled storage (placement new)
   * @returns {void}
   */
  Reconstruct()
  {
    super.Reconstruct();
    this.data = null;
  }

  /**
   * Leases the native struct from the frame accumulator.
   *
   * @param {ITriRenderBatchAccumulator} accumulator The frame accumulator.
   * @returns {EveChildCloud2PerObjectData|null} The record with its payload leased, or null when allocation fails.
   */
  static alloc(accumulator)
  {
    const record = accumulator.Allocate(EveChildCloud2PerObjectData);
    record.data = accumulator.Alloc("EveChildCloud2PerObjectData");
    return record;
  }

  /**
   * Exposes the shared stage payload.
   *
   * @returns {object[]} The one payload.
   */
  GetPayloads()
  {
    return [this.data];
  }

  /**
   * Uploads the payload to the vertex family and pixel stages the mask selects.
   *
   * @adapted RawData replaces the native struct; native stage masks and buffers are retained.
   * @param {Array<object>} buffers A `Tr2ConstantBufferAL` per `ShaderType`.
   * @param {number} mask The technique's shader-type mask.
   * @param {object} context The context to upload and bind against.
   * @returns {number} How many stages were uploaded.
   */
  SetPerObjectDataToDevice(buffers, mask, context)
  {
    const family = Tr2PerObjectData.VertexFamilyMask;
    const bytes = this.data.GetData();
    let uploaded = 0;
    if (mask & family)
      uploaded += Number(Tr2RenderUtils.fillAndSetConstants(buffers[0], bytes, bytes.byteLength, family, PER_OBJECT_VS, context));
    if (mask & 2)
      uploaded += Number(Tr2RenderUtils.fillAndSetConstants(buffers[1], bytes, bytes.byteLength, 2, PER_OBJECT_PS, context));
    return uploaded;
  }

  /**
   * The native indirect writer is still unported; direct draws use the method above.
   *
   * @notImplemented not yet ported: sets m_data as the vertex and pixel shader per-object data on the Tr2IndirectDrawBufferWriter
   */
  ApplyConstantBuffers()
  {
    throw new Error("EveChildCloud2PerObjectData.ApplyConstantBuffers requires Tr2IndirectDrawBufferWriter.");
  }
}
