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
   */
  @be.abstract
  LogPostEvent(emitterID, playID, eventID, name) {}

  /**
   * Records an action applied to a playing event.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  LogExecuteActionOnPlayingID(emitterID, playID, action) {}

  /**
   * Records an emitter switch change.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  LogSetSwitch(emitterID, group, state) {}

  /**
   * Records a global state change.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  LogSetState(group, state) {}

  /**
   * Records a real-time parameter change.
   *
   * @abstract
   * @carbon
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
