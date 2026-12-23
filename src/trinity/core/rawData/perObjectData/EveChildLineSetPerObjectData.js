// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildLineSet.cpp:12-40
import { meta } from "#schema";
import { Tr2PerObjectData } from "./Tr2PerObjectData.js";

/**
 * Borrows the line-set owner's persistent vertex and pixel constant records.
 *
 * @carbon
 */
@meta.define({
  name: "EveChildLineSetPerObjectData",
  chainTo: Tr2PerObjectData
})
export class EveChildLineSetPerObjectData extends Tr2PerObjectData
{
  vsData = null;

  psData = null;

  /**
   * Declares the borrowed payloads for the shared JS constant upload boundary.
   *
   * @returns {object[]} The vertex and pixel payloads.
   */
  GetPayloads()
  {
    return [this.vsData, this.psData];
  }

  /**
   * Uses the family's declared-stage gate in place of Carbon's unconditional
   * VS/PS uploads; see this folder's README and documented adaptation CE-19.
   *
   * @param {Array<object>} buffers A `Tr2ConstantBufferAL` per `ShaderType`.
   * @param {number} constantTypeMask The technique's shader-type mask.
   * @param {object} renderContext The context to upload and bind against.
   * @returns {number} What `Tr2PerObjectData.setPerObjectDataToDevice` returns: how many payloads were uploaded.
   * @adapted Carbon uploads the vertex and pixel payloads unconditionally; ours uploads only the stages the technique's
   *   mask declares, through the shared static setPerObjectDataToDevice, and answers its upload count where Carbon
   *   returns nothing
   */
  SetPerObjectDataToDevice(buffers, constantTypeMask, renderContext)
  {
    return Tr2PerObjectData.setPerObjectDataToDevice(this, buffers, constantTypeMask, renderContext);
  }
}
