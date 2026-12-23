import { meta } from "#schema";
// Source: audio/src/AudActionLog.h + AudActionLog.cpp
// Hand-owned behavior port. Verify against audio/AudActionLogCB.json and the
// AudActionRecord*.json schema documents.



/**
 * Provides the base value contract for one queued Carbon audio action.
 *
 * @carbon
 */
export class AudActionRecord
{

  /**
   * The record as Carbon's Python tuple; JavaScript uses the equivalent array.
   * Each record type supplies it.
   *
   * @abstract
   * @carbon
   * @returns {Array<string|number>} The record's fields.
   */
  @meta.abstract
  ToPyObject() {}

}

meta.define("AudActionRecord")(AudActionRecord);
