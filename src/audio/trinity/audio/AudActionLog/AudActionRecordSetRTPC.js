import { meta } from "#schema";
// Source: audio/src/AudActionLog.h + AudActionLog.cpp
// Hand-owned behavior port. Verify against audio/AudActionLogCB.json and the
// AudActionRecord*.json schema documents.

import { AudActionRecord } from "./AudActionRecord.js";

/**
 * Records one global or emitter-local real-time parameter change.
 *
 * @carbon
 */
export class AudActionRecordSetRTPC extends AudActionRecord
{

  /**
   * Carbon's `m_time` (AudActionLog.h:64); the constructor's default argument (AudActionLog.h:70).
   *
   * @carbon
   */
  time = 0;

  /**
   * Carbon's `m_emitterID` (AudActionLog.h:65); the constructor's default argument (AudActionLog.h:70).
   *
   * @carbon
   */
  emitterID = 0;

  /**
   * Carbon's `m_name` (AudActionLog.h:66); the constructor's default argument (AudActionLog.h:70).
   *
   * @carbon
   */
  name = "";

  /**
   * Carbon's `m_value` (AudActionLog.h:67); the constructor's default argument (AudActionLog.h:70).
   *
   * @carbon
   */
  value = 0;

  /**
   * Carbon's `m_playID` (AudActionLog.h:68); the constructor's default argument (AudActionLog.h:70).
   *
   * @carbon
   */
  playID = 0;

  /**
   * Creates one global or emitter-local RTPC record.
   *
   * @param {number} [time=0] The record's time stamp.
   * @param {number} [emitterID=0] The game object's ID; 0 for a global parameter.
   * @param {string} [name=""] The parameter's name.
   * @param {number} [value=0] The new value.
   * @param {number} [playID=0] The playing ID.
   */
  constructor(time = 0, emitterID = 0, name = "", value = 0, playID = 0)
  {
    super();
    this.time = time;
    this.emitterID = emitterID;
    this.name = String(name);
    this.value = Number(value);
    this.playID = playID;
  }

  /**
   * Returns the record as Carbon's Python-bridge tuple.
   *
   * @adapted a JavaScript array stands in for the Python tuple Carbon builds with Py_BuildValue.
   * @carbon
   * @returns {Array<string|number>} The record type's name, then the time, emitter ID, parameter name, value and
   *   playing ID.
   */
  ToPyObject()
  {
    return [ "AudActionRecordSetRTPC", this.time, this.emitterID, this.name, this.value, this.playID ];
  }

}

meta.define({
  name: "AudActionRecordSetRTPC",
  chainTo: AudActionRecord
})(AudActionRecordSetRTPC);
// Carbon gives AudActionRecordSetRTPC no ClassInfo, so this chain is ours.
