// Source: blueexposure/include/BlueUtil.h:54-77
// Source: blueexposure/BlueUtil.cpp:86-137
import { CCP_LOG_CH, CCP_LOG_DEFINE_CHANNEL } from "#logging";

/** `s_chOS = CCP_LOG_DEFINE_CHANNEL( "OS" )` (BlueUtil.cpp:11): the channel LogTime prints on. */
const s_chOS = CCP_LOG_DEFINE_CHANNEL("OS");

/**
 * A performance timer: the time since it was made or last reset.
 *
 * Carbon: BeTimer (blueexposure/include/BlueUtil.h:54-77)
 *
 * @adapted Timed by `performance.now()`, in milliseconds, where Carbon reads `CcpGetTimestamp` over its frequency.
 *   It reads the host clock itself, not `BlueOS.monotonic()`: blue/exposure sits below the Blue services, as Carbon's
 *   core counter sits below BlueOS.
 */
export class BeTimer
{
  /** @type {number} mStart (h:75): when the timer was last reset, in `performance.now()` milliseconds. */
  mStart = 0;

  /** @type {string|null} mMsg (h:76): the label LogTime prints. */
  mMsg = null;

  /**
   * Starts the timer (cpp:89-93).
   * @param {string|null} [msg=null] The label LogTime prints.
   */
  constructor(msg = null)
  {
    this.mMsg = msg;
    this.Reset();
  }

  /**
   * Restarts the timer (cpp:96-99).
   * @returns {void}
   */
  Reset()
  {
    this.mStart = performance.now();
  }

  /**
   * Logs the time since the last reset, in seconds above one and milliseconds below (cpp:102-110).
   *
   * @implemented
   * @param {string|null} [msg=null] The label; "ticks" when there is none.
   * @returns {void}
   */
  LogTime(msg = null)
  {
    const s = this.GetSeconds();

    if (s > 1.0)
    {
      CCP_LOG_CH(s_chOS, "%s: %.3f sec.\n", msg ? msg : "ticks", s);
    }
    else
    {
      CCP_LOG_CH(s_chOS, "%s: %.3f ms.\n", msg ? msg : "ticks", s * 1000.0);
    }
  }

  /**
   * The time since the last reset, in Blue ticks of 100 ns (cpp:113-120).
   *
   * @adapted Carbon divides the counts by (frequency / 100000), a division by zero at this counter's frequency of 1000
   * @returns {number} Blue ticks.
   */
  GetTime()
  {
    return Math.trunc(this.GetSeconds() * 1e7);
  }

  /**
   * The counts since the last reset (cpp:123-127), in `performance.now()` milliseconds.
   *
   * @adapted the counter is performance.now's, in milliseconds, where Carbon's is CcpGetTimestamp's
   * @returns {number}
   */
  GetCycles()
  {
    return performance.now() - this.mStart;
  }

  /**
   * The counts a second (cpp:129-132): 1000, as GetCycles counts milliseconds.
   *
   * @adapted performance.now counts milliseconds, where Carbon reads CcpGetTimestampFrequency
   * @returns {number}
   */
  static getFreq()
  {
    return 1000;
  }

  /**
   * The seconds since the last reset (cpp:134-137).
   * @returns {number}
   */
  GetSeconds()
  {
    return (performance.now() - this.mStart) / 1000;
  }
}
