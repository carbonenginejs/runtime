import { IRoot } from "../exposure/IRoot.js";
// Source: blue/include/IBlueCallbackMan.h
//
// A queue of callbacks run on the callback manager's own threads, or one at a
// time by whoever calls Update. Carbon keeps one global background instance,
// `BeCallbackMan` (ResourceLoading.cpp:24, :81-91), and resMan keeps a second,
// ticked on the main thread (BlueResMan.cpp:108-110).
//
// The implementation is `BlueCallbackMan`; the browser differences it carries
// (workers instead of threads, async entries, a cancel that cannot block) are
// marked there.
import { CjsSchema, meta } from "#schema";
import { exposure as be } from "#be";

/** `IBlueCallbackMan` - a callback queue, per blue/include/IBlueCallbackMan.h. */
export class IBlueCallbackMan extends IRoot
{
  /**
   * `BCBF_NONE` - no flags (IBlueCallbackMan.h:16).
   *
   * @carbon
   */
  static BCBF_NONE = 0;

  /**
   * `BCBF_URGENT` - queue ahead of every regular entry (IBlueCallbackMan.h:17).
   *
   * @carbon
   */
  static BCBF_URGENT = 1;

  /**
   * `BCBF_FENCE` - run only after every thread has drained what was queued before it (IBlueCallbackMan.h:18).
   *
   * @carbon
   */
  static BCBF_FENCE = 2;

  /**
   * `Add` - queues a callback with its context; urgent entries run before
   * regular ones.
   *
   * @abstract
   * @param {Function|string} _callback The callback, or its registered name on worker threads.
   * @param {*} _context Passed to the callback.
   * @param {number} _flags `BCBF_*` flags.
   * @param {{value: number}|null} _id Receives the entry's id, for `Cancel`.
   * @returns {boolean} Whether the entry was queued.
   * @carbon
   */
  Add(_callback, _context, _flags, _id) {}

  /**
   * `Cancel` - removes a queued entry; for one in progress, waits for it to
   * finish and discards its outcome.
   *
   * @abstract
   * @param {number} _id Entry id from `Add`.
   * @returns {Promise<void>} Settles once the entry is no longer running.
   * @carbon
   */
  Cancel(_id) {}

  /**
   * `Run` - starts the manager's own threads, which process entries until stopped.
   *
   * @abstract
   * @carbon
   */
  Run() {}

  /**
   * `Pause` - stops the own threads taking new entries until resumed.
   *
   * @abstract
   * @carbon
   */
  Pause() {}

  /**
   * `Resume` - undoes one `Pause`.
   *
   * @abstract
   * @carbon
   */
  Resume() {}

  /**
   * `IsPaused` - whether a pause is in effect.
   *
   * @abstract
   * @carbon
   */
  IsPaused() {}

  /**
   * `Throttle` - called in the run loop; a subclass overrides it to pause when needed.
   *
   * @abstract
   * @carbon
   */
  Throttle() {}

  /**
   * `Unthrottle` - called regularly to resume a manager paused by `Throttle`.
   *
   * @abstract
   * @carbon
   */
  Unthrottle() {}

  /**
   * `Stop` - stops the own threads started by `Run`.
   *
   * @abstract
   * @carbon
   */
  Stop() {}

  /**
   * `Update` - processes the next entry on the calling thread.
   *
   * @abstract
   * @returns {boolean} Whether an entry was processed.
   * @carbon
   */
  Update() {}

  /**
   * `IsEmpty` - whether no entry is queued or in progress.
   *
   * @abstract
   * @carbon
   */
  IsEmpty() {}

  /**
   * `GetNextId` - the id the next `Add` will hand out.
   *
   * @abstract
   * @carbon
   */
  GetNextId() {}

  /**
   * `GetSize` - entries queued or in progress.
   *
   * @abstract
   * @carbon
   */
  GetSize() {}

  /**
   * `GetTimeInQueueMax` - the longest any entry waited, in seconds, since the last reset.
   *
   * @abstract
   * @carbon
   */
  GetTimeInQueueMax() {}

  /**
   * `GetTimeInQueueAverage` - the average wait, in seconds, since the last reset.
   *
   * @abstract
   * @carbon
   */
  GetTimeInQueueAverage() {}

  /**
   * `ResetQueueStats` - resets the wait statistics.
   *
   * @abstract
   * @carbon
   */
  ResetQueueStats() {}

  /**
   * `SetPriority` - the priority of the own threads.
   *
   * @abstract
   * @param {number} _priority `CCP_THREAD_PRIORITY_*`, -2 to 2.
   * @carbon
   */
  SetPriority(_priority) {}

  /**
   * `SetThreadCount` - how many threads `Run` creates.
   *
   * @abstract
   * @param {number} _count Thread count.
   * @carbon
   */
  SetThreadCount(_count) {}

  /**
   * `SetName` - the manager's name, for debugging and profiling.
   *
   * @abstract
   * @param {string} _name Name.
   * @carbon
   */
  SetName(_name) {}
}

for (const method of [
  "Add", "Cancel", "Run", "Pause", "Resume", "IsPaused", "Throttle", "Unthrottle", "Stop", "Update",
  "IsEmpty", "GetNextId", "GetSize", "GetTimeInQueueMax", "GetTimeInQueueAverage", "ResetQueueStats",
  "SetPriority", "SetThreadCount", "SetName"
])
{
  CjsSchema.decorateMethod(IBlueCallbackMan, method, meta.abstract);
}

be.interface("IBlueCallbackMan")(IBlueCallbackMan);
