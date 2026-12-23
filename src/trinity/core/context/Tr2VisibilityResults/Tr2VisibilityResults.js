import { IRoot } from "#exposure/IRoot";
import { exposure as be } from "#be";
// Source: trinity/trinity/Tr2VisibilityResults.h
//   trinity/trinity/Tr2VisibilityResults.cpp
//   trinity/trinity/Tr2VisibilityResults_Blue.cpp


/**
 * Collects the visibility events a visibility executor emits, for the interior
 * and portal consumers to read back.
 */
@be.define({
  name: "Tr2VisibilityResults",
  // Tr2VisibilityResults.h:12-13: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // Tr2VisibilityResults_Blue.cpp:10-16, in Carbon's order.
  members: [
    [ be.METHOD, "Clear", be.WRAP ],
    [ be.METHOD, "GetNumVisibilityEvents", be.WRAP ]
  ]
})
export class Tr2VisibilityResults extends IRoot
{

  // Carbon's m_events is private transient execution state, not Blue data.
  /** @carbon */
  _events = [];

  /**
   * Carbon: ~Tr2VisibilityResults (trinity/trinity/Tr2VisibilityResults.cpp:12-16): clears the event set.
   * @implemented
   */
  _Destructor()
  {
    this.Clear();
  }

  /**
   * Adds the value-like visibility event emitted by a visibility executor.
   *
   * @param {object} event The visibility event to append.
   * @adapted JavaScript has no value types: the event is stored by reference where Carbon copies it
   * @carbon
   */
  AddVisibilityEvent(event)
  {
    this._events.push(event);
  }

  /**
   * Returns a detached container view of the current visibility events.
   *
   * @returns {Array<object>} A copy of the event list.
   * @adapted JavaScript has no const references: answers a copy of the list
   * @carbon
   */
  GetEvents()
  {
    return this._events.slice();
  }

  /**
   * Clears the result set.
   *
   * @implemented
   */
  Clear()
  {
    this._events.length = 0;
  }

  /**
   * Gets the number of visibility events in the result set.
   *
   * @returns {number} The event count.
   * @implemented
   */
  GetNumVisibilityEvents()
  {
    return this._events.length;
  }

}
