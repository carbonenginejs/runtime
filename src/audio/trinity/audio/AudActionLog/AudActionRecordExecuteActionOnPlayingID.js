import { meta } from "#schema";
// Source: audio/src/AudActionLog.h + AudActionLog.cpp
// Hand-owned behavior port. Verify against audio/AudActionLogCB.json and the
// AudActionRecord*.json schema documents.

import { AudActionRecord } from "./AudActionRecord.js";

/**
 * Records one stop or break action applied to a playing identity.
 *
 * @carbon
 */
export class AudActionRecordExecuteActionOnPlayingID extends AudActionRecord
{

  /**
   * Carbon's `m_time` (AudActionLog.h:32); the constructor's default argument (AudActionLog.h:37).
   *
   * @carbon
   */
  time = 0;

  /**
   * Carbon's `m_emitterID` (AudActionLog.h:33); the constructor's default argument (AudActionLog.h:37).
   *
   * @carbon
   */
  emitterID = 0;

  /**
   * Carbon's `m_playID` (AudActionLog.h:34); the constructor's default argument (AudActionLog.h:37).
   *
   * @carbon
   */
  playID = 0;

  /**
   * Carbon's `m_action` (AudActionLog.h:35); the constructor's default argument (AudActionLog.h:37).
   *
   * @carbon
   */
  action = "";

  /**
   * Creates one playing-id action record.
   *
   * @param {number} [time=0] The record's time stamp.
   * @param {number} [emitterID=0] The game object's ID.
   * @param {number} [playID=0] The playing ID.
   * @param {string} [action=""] The action's name.
   */
  constructor(time = 0, emitterID = 0, playID = 0, action = "")
  {
    super();
    this.time = time;
    this.emitterID = emitterID;
    this.playID = playID;
    this.action = String(action);
  }

  /**
   * Returns the record as Carbon's Python-bridge tuple.
   *
   * @adapted a JavaScript array stands in for the Python tuple Carbon builds with Py_BuildValue.
   * @carbon
   * @returns {Array<string|number>} The record type's name, then the time, emitter ID, playing ID and action.
   */
  ToPyObject()
  {
    return [ "AudActionRecordExecuteActionOnPlayingID", this.time, this.emitterID, this.playID, this.action ];
  }

}

meta.define({
  name: "AudActionRecordExecuteActionOnPlayingID",
  chainTo: AudActionRecord
})(AudActionRecordExecuteActionOnPlayingID);
// Carbon gives AudActionRecordExecuteActionOnPlayingID no ClassInfo, so this chain is ours.
