import { IRoot } from "#exposure/IRoot";
import { exposure as be } from "#be";
import { Tr2VisibilityEvent } from "./Tr2VisibilityEvent.js";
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
  /**
   * m_events: the event records, the first `_eventCount` of them in the set. Clear keeps them, as the vector's clear
   * keeps its storage, and the next adds copy into them.
   * @carbon
   */
  _events = [];

  /** Ours: how many of `_events` are in the set (the vector's size). */
  _eventCount = 0;

  /**
   * Carbon: ~Tr2VisibilityResults (trinity/trinity/Tr2VisibilityResults.cpp:12-16): clears the event set.
   * @implemented
   */
  _Destructor()
  {
    this.Clear();
  }

  /**
   * Adds a copy of a visibility event a visibility executor emits (`m_events.push_back( event )`), into the next kept
   * record or a new one.
   *
   * @implemented
   * @param {Tr2VisibilityEvent} event The visibility event to append.
   * @carbon
   */
  AddVisibilityEvent(event)
  {
    let record = this._events[this._eventCount];
    if (record === undefined) this._events.push(record = new Tr2VisibilityEvent()); // alloc: a record the set keeps
    record.Assign(event);
    this._eventCount++;
  }

  /**
   * Returns the event list itself, as Carbon returns a const reference to m_events (Tr2VisibilityResults.h:31-34).
   * A caller reads its first GetNumVisibilityEvents() records and changes none.
   *
   * @returns {Array<Tr2VisibilityEvent>} The kept event records.
   * @adapted the list keeps the records Clear left behind for reuse, so it can be longer than the set: the count
   *   is GetNumVisibilityEvents(), the vector's size.
   * @carbon
   */
  GetEvents()
  {
    return this._events;
  }

  /**
   * Clears the result set.
   *
   * @implemented
   */
  Clear()
  {
    this._eventCount = 0;
  }

  /**
   * Gets the number of visibility events in the result set.
   *
   * @returns {number} The event count.
   * @implemented
   */
  GetNumVisibilityEvents()
  {
    return this._eventCount;
  }

}
