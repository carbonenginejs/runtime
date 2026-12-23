// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildCloud.cpp:21-60
import { meta } from "#schema";
import { Tr2PerObjectData } from "./Tr2PerObjectData.js";

/**
 * Legacy cloud constants, uploaded to the non-pixel shader stages.
 *
 * @carbon
 */
@meta.define({
  name: "EveChildCloudPerObjectData",
  chainTo: Tr2PerObjectData
})
export class EveChildCloudPerObjectData extends Tr2PerObjectData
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
   * Leases the native payload from the current frame's accumulator arena.
   *
   * @param {ITriRenderBatchAccumulator} accumulator The frame accumulator.
   * @returns {EveChildCloudPerObjectData|null} The record with its payload leased, or null when allocation fails.
   */
  static alloc(accumulator)
  {
    const record = accumulator.Allocate(EveChildCloudPerObjectData);
    record.data = accumulator.Alloc("EveChildCloudPerObjectData");
    return record;
  }

  /**
   * Exposes the one vertex-family payload to batch consumers.
   *
   * @returns {object[]} The one payload.
   */
  GetPayloads()
  {
    return [this.data];
  }

  /**
   * Uploads the payload through the shared per-object uploader.
   *
   * @adapted RawData replaces the native struct and the shared uploader gates stages by the technique mask, as documented in this family's README (CE-19).
   * @param {Array<object>} buffers A `Tr2ConstantBufferAL` per `ShaderType`.
   * @param {number} constantTypeMask The technique's shader-type mask.
   * @param {object} renderContext The context to upload and bind against.
   * @returns {number} What `Tr2PerObjectData.setPerObjectDataToDevice` returns: how many payloads were uploaded.
   */
  SetPerObjectDataToDevice(buffers, constantTypeMask, renderContext)
  {
    return Tr2PerObjectData.setPerObjectDataToDevice(this, buffers, constantTypeMask, renderContext);
  }

  /**
   * Native indirect draw requires the currently unported Tr2IndirectDrawBufferWriter.
   *
   * @notImplemented not yet ported: sets m_data as the vertex and geometry shader per-object data on the Tr2IndirectDrawBufferWriter
   */
  ApplyConstantBuffers()
  {
    throw new Error("EveChildCloudPerObjectData.ApplyConstantBuffers requires Tr2IndirectDrawBufferWriter.");
  }
}
