import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: audio/src/AudActionLog.h

/** Required logging contract consumed by AudManager. */
@be.interface({
  name: "IAudActionLog",
  inherit: [ IRoot ]
})
export class IAudActionLog extends IRoot
{
  /**
   * Records an event post.
   *
   * @abstract
   * @carbon
   * @param {number} emitterID Emitter identifier.
   * @param {number} playID Playing identifier.
   * @param {number} eventID Event identifier.
   * @param {string} name Event name.
   */
  @be.abstract
  LogPostEvent(emitterID, playID, eventID, name) {}

  /**
   * Records an action applied to a playing event.
   *
   * @abstract
   * @carbon
   * @param {number} emitterID Emitter identifier.
   * @param {number} playID Playing identifier.
   * @param {string} action Action name.
   */
  @be.abstract
  LogExecuteActionOnPlayingID(emitterID, playID, action) {}

  /**
   * Records an emitter switch change.
   *
   * @abstract
   * @carbon
   * @param {number} emitterID Emitter identifier.
   * @param {string} group Switch group.
   * @param {string} state Selected state.
   */
  @be.abstract
  LogSetSwitch(emitterID, group, state) {}

  /**
   * Records a global state change.
   *
   * @abstract
   * @carbon
   * @param {string} group State group.
   * @param {string} state Selected state.
   */
  @be.abstract
  LogSetState(group, state) {}

  /**
   * Records a real-time parameter change.
   *
   * @abstract
   * @carbon
   * @param {number} emitterID Emitter identifier.
   * @param {string} name Parameter name.
   * @param {number} value Parameter value.
   * @param {number} [playID=0] Playing identifier.
   */
  @be.abstract
  LogSetRTPC(emitterID, name, value, playID = 0) {}

  /**
   * Delivers pending records.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  Flush() {}
}
