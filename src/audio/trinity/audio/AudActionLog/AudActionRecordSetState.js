import { meta } from "#schema";
// Source: audio/src/AudActionLog.h + AudActionLog.cpp
// Hand-owned behavior port. Verify against audio/AudActionLogCB.json and the
// AudActionRecord*.json schema documents.

import { AudActionRecord } from "./AudActionRecord.js";

/**
 * Records one global audio state-group change.
 *
 * @carbon
 */
export class AudActionRecordSetState extends AudActionRecord
{

  /**
   * Carbon's `m_time` (AudActionLog.h:54); the constructor's default argument (AudActionLog.h:58).
   *
   * @carbon
   */
  time = 0;

  /**
   * Carbon's `m_group` (AudActionLog.h:55); the constructor's default argument (AudActionLog.h:58).
   *
   * @carbon
   */
  group = "";

  /**
   * Carbon's `m_state` (AudActionLog.h:56); the constructor's default argument (AudActionLog.h:58).
   *
   * @carbon
   */
  state = "";

  /** Creates one global state record. */
  constructor(time = 0, group = "", state = "")
  {
    super();
    this.time = time;
    this.group = String(group);
    this.state = String(state);
  }

  /**
   * Returns Carbon's Python-bridge tuple as a JavaScript array.
   *
   * @adapted
   * @carbon
   */
  ToPyObject()
  {
    return [ "AudActionRecordSetState", this.time, this.group, this.state ];
  }

}

meta.define({
  name: "AudActionRecordSetState",
  chainTo: AudActionRecord
})(AudActionRecordSetState);
// Carbon gives AudActionRecordSetState no ClassInfo, so this chain is ours.
