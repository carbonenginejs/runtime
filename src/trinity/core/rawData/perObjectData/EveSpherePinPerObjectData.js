// Source: trinity/Eve/UI/EveSpherePin.h:25
//
// A sphere pin's transform, position, rotation and colour, bound to both registers.
//
// ONE PAYLOAD, BOUND TO BOTH per-object registers. Carbon calls
// FillAndSetConstants TWICE over the same bytes to do that; the layout declares
// `stages: [ "vs", "ps" ]`, so the payload is uploaded once and bound to both.
// See README.md, The divergence.
//
// Carbon holds its payload as members and uploads them with hand-written
// FillAndSetConstants calls.
//
// Here the payload is a RawData leased in a named layout and the upload is the
// family's shared one, so this class carries the donor's identity and its payload
// shape - which is all that distinguishes it from its siblings in Carbon either.

import { Tr2PerObjectData } from "./Tr2PerObjectData.js";
import { meta } from "#schema";
import { TelemetryZone } from "../../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../../global/statistics/trinityTelemetryCategory.js";


/**
 * A sphere pin's transform, position, rotation and colour, bound to both registers.
 *
 * @carbon
 */
@meta.define({
  name: "EveSpherePinPerObjectData",
  chainTo: Tr2PerObjectData
})
export class EveSpherePinPerObjectData extends Tr2PerObjectData
{
  /** The payload, bound to both per-object registers. */
  data = null;

  /**
   * The constant payloads this object uploads.
   *
   * @returns {object[]} The payload records.
   */
  GetPayloads()
  {
    return [ this.data ];
  }

  /**
   * Leases the object and its payload.
   *
   * The layout name is fixed rather than a parameter: Carbon's class is bound to
   * its struct type by the member's declaration, so there is nothing for a caller
   * to choose.
   *
   * @param {object} accumulator An `ITriRenderBatchAccumulator`.
   * @returns {EveSpherePinPerObjectData} The leased object.
   */
  static alloc(accumulator)
  {
    const record = new this();

    record.data = accumulator.Alloc("EveSpherePinPerObjectData");

    return record;
  }

  /**
   * Uploads this object's payload and binds it.
   *
   * Carbon binds without consulting the technique's shader mask; we gate on it.
   * The reason is the family's, stated once in README.md and docketed as CE-19.
   *
   * @adapted Carbon binds this payload without consulting the technique mask, a form
   *   distinguished from the gated one only by C++ overload resolution on an argument type.
   *   Our layouts declare the stages they serve, so the gate is per declaration; see the
   *   family README and CE-19.
   * @param {object[]} buffers A `Tr2ConstantBufferAL` per `ShaderType`.
   * @param {number} constantTypeMask A bit per `ShaderType`.
   * @param {object} renderContext The context to upload and bind against.
   * @returns {number} How many payloads were uploaded.
   * @carbon
   */
  SetPerObjectDataToDevice(buffers, constantTypeMask, renderContext)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSpherePinPerObjectData::SetPerObjectDataToDevice");
    const count = Tr2PerObjectData.setPerObjectDataToDevice(this, buffers, constantTypeMask, renderContext);
    TelemetryZone.end(zone);
    return count;
  }
}
