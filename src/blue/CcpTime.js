import { CjsSchema } from "#schema/CjsSchema";
import { meta } from "#schema";

// Source: core/include/CcpTime.h:38-46
// Source: core/CcpTime.cpp:219-246 (TimeAsDouble), :255-264 (TimeFromDouble),
//         :271-286 (TimeIsUTC),
//         :149-186 (TimeAsDateTime, TimeFromDateTime - the !_WIN32 branch)
//
// Carbon's clock is an integer count of 100ns ticks, and nearly every consumer
// that wants seconds goes through `TimeAsDouble`. It was missing here, which is
// how `Tr2DistanceTracker` ended up sampling its curves at time 0 forever.
//
// NOTE ON DECORATORS: this folder cannot use `@` syntax. `package.json` maps
// both `#blue` and the public `./blue` export to `src`, so a decorator here is
// a SyntaxError for importers. Plain statics only, no decorators.

/** Ticks per second: Carbon's clock is 100-nanosecond units. */
const TICKS_PER_SECOND = 10000000;

/** Ticks per millisecond, the resolution `TimeAsDouble` truncates UTC to. */
const TICKS_PER_MILLISECOND = 10000;

/**
 * Milliseconds between the Blue epoch (1601) and the Unix epoch (1970).
 * `core/CcpTime.cpp:145` - `11644473600LL * 1000L`.
 */
const MS_TO_UNIX_EPOCH = 11644473600000;

/** Carbon's CcpTime.h free functions as statics, with the runtime's Blue epoch. */
export class CcpTime
{
  /**
   * The runtime's Blue time epoch: 2026-01-01T00:00:00Z, in Unix milliseconds.
   *
   * Ours (decided 2026-10-04): every Be::Time in JavaScript - blue.os, scene and
   * driver time, curves, Destiny - counts Carbon's 100ns ticks from here, not from
   * 1601. Absolute FILETIME (about 1.3e17 today) is past Number.MAX_SAFE_INTEGER;
   * ticks from 2026 stay exact until mid-2054, and one fixed epoch lets pages,
   * workers and the server exchange times without offsets. TimeIsUTC reads these
   * values as stopwatch time, so TimeAsDouble keeps their full precision.
   * TimeAsDateTime and TimeFromDateTime keep Carbon's absolute FILETIME: convert
   * at that boundary with TimeToFileTime / TimeFromFileTime.
   */
  static BLUE_EPOCH_UNIX_MS = Date.UTC(2026, 0, 1);

  /**
   * A runtime-epoch Blue time as absolute FILETIME (100ns ticks since 1601), as a
   * BigInt, because FILETIME is past Number's exact range. Ours: see
   * `BLUE_EPOCH_UNIX_MS`.
   *
   * @param {number} time Blue ticks since the runtime epoch.
   * @returns {bigint} Absolute Blue UTC (FILETIME).
   */
  static timeToFileTime(time)
  {
    return (BigInt(CcpTime.BLUE_EPOCH_UNIX_MS + MS_TO_UNIX_EPOCH) * BigInt(TICKS_PER_MILLISECOND)) + BigInt(time);
  }

  /**
   * Absolute FILETIME (BigInt, or a Number for a value already rounded) as a
   * runtime-epoch Blue time. Ours: see `BLUE_EPOCH_UNIX_MS`.
   *
   * @param {bigint|number} fileTime Absolute Blue UTC (FILETIME).
   * @returns {number} Blue ticks since the runtime epoch.
   */
  static timeFromFileTime(fileTime)
  {
    return Number(BigInt(fileTime) - (BigInt(CcpTime.BLUE_EPOCH_UNIX_MS + MS_TO_UNIX_EPOCH) * BigInt(TICKS_PER_MILLISECOND)));
  }

  /**
   * `TimeIsUTC` - whether this stamp is absolute Blue UTC or a stopwatch reading.
   *
   * Carbon's own reasoning, kept because the constant is otherwise unreadable:
   * "if time is later than the 18th century, let's rule it UTC". Blue UTC counts
   * from 1600, so anything past 63072000000000000 ticks cannot be a stopwatch.
   *
   * @param {number} time Blue time, in 100ns ticks.
   * @returns {boolean} True for absolute UTC, false for a stopwatch reading.
   */
  static timeIsUTC(time)
  {
    return time > 63072000000000000;
  }

  /**
   * `TimeAsDouble` - Blue ticks as seconds.
   *
   * The two branches are not the same calculation, and the difference is
   * deliberate in the donor: a UTC stamp is truncated to MILLISECOND resolution
   * (`(time / 10000) / 1000.0`, integer division first), while a stopwatch
   * reading keeps the full 100ns precision. Carbon does this because a UTC value
   * is large enough that the low digits are noise.
   *
   * Adapted: C++ divides `CcpTime` as an integer; JavaScript's `/` is
   * floating point, so each of the donor's integer divisions is written as an
   * explicit `Math.trunc`. Without that the UTC branch would silently keep the
   * sub-millisecond digits the donor drops.
   *
   * A caveat the donor does not have: a present-day UTC tick count is about
   * 1.3e17, past `Number.MAX_SAFE_INTEGER` (9.007e15), so the input itself
   * carries roughly 1.6 microseconds of quantisation before this function sees
   * it. Immaterial against a branch that truncates to milliseconds anyway, and
   * noted so it is not rediscovered as a bug.
   *
   * @param {number} time Blue time, in 100ns ticks.
   * @returns {number} Seconds.
   */
  static timeAsDouble(time)
  {
    const seconds = Math.trunc(time / TICKS_PER_SECOND);
    const remainder = time - (seconds * TICKS_PER_SECOND);

    if (CcpTime.timeIsUTC(time))
    {
      return seconds + (Math.trunc(remainder / TICKS_PER_MILLISECOND) / 1000);
    }

    return seconds + (remainder / TICKS_PER_SECOND);
  }

  /**
   * `TimeAsFloat` - Blue ticks as single-precision seconds
   * (`core/CcpTime.cpp:250-253`): TimeAsDouble narrowed to float, which is how
   * Carbon converts a tick DIFFERENCE, such as a controller's elapsed state time.
   *
   * @param {number} time Blue time, in 100ns ticks.
   * @returns {number} Seconds, rounded to float32.
   */
  static timeAsFloat(time)
  {
    return Math.fround(CcpTime.timeAsDouble(time));
  }

  /**
   * `TimeFromDouble` - seconds as Blue ticks (`core/CcpTime.cpp:255-264`):
   * the whole and fractional parts are scaled separately and each truncated,
   * as the donor's `modf` and two integer casts do.
   *
   * @param {number} time Seconds.
   * @returns {number} Blue time, in 100ns ticks.
   */
  static timeFromDouble(time)
  {
    const intpart = Math.trunc(time);
    const fracpart = time - intpart;

    return Math.trunc(fracpart * TICKS_PER_SECOND) + (intpart * TICKS_PER_SECOND);
  }

  /**
   * `TimeFromMS` - whole milliseconds as Blue ticks (`core/CcpTime.cpp:265-269`):
   * `time * 10000`. The donor takes a `long`, so a fractional input is truncated
   * first, as the C++ conversion to that parameter would.
   *
   * @param {number} time Milliseconds.
   * @returns {number} Blue time, in 100ns ticks.
   */
  static timeFromMS(time)
  {
    return Math.trunc(time) * TICKS_PER_MILLISECOND;
  }


  /**
   * `TimeAsDateTime` - a Blue timestamp broken into UTC calendar fields.
   *
   * Adapted: Carbon has two implementations. On Windows it is one
   * `FileTimeToSystemTime` reinterpret_cast (`CcpTime.cpp:50-53`), because
   * `CcpDateTime` is laid out as SYSTEMTIME; there is no such call here, so this
   * ports the `!_WIN32` branch (`:149-161`) which does the arithmetic explicitly.
   * `gmtime` becomes the `getUTC*` accessors, which are the same calendar.
   *
   * The donor fills an out-parameter and returns a bool. This one can keep BOTH,
   * because the out-parameter is an object and JavaScript passes the reference -
   * so the struct is filled in place exactly as the donor does. Its partner
   * cannot: a number has no reference to fill, which is why `TimeFromDateTime`
   * returns `{ok, time}` instead. The pair is deliberately asymmetric for that
   * reason alone, following `ITriReroutable.GetDestination`, which returns
   * `{dest, size}` for the same platform limit.
   *
   * @param {import("./CcpDateTime.js").CcpDateTime} dateTime Filled in place.
   * @param {number} time Blue time, in 100ns ticks.
   * @returns {boolean} False when the timestamp is not a representable date.
   */
  static timeAsDateTime(dateTime, time)
  {
    const ms = Math.trunc(time / TICKS_PER_MILLISECOND) - MS_TO_UNIX_EPOCH;
    // CcpTime.cpp:151 divides signed integer milliseconds into whole seconds.
    const date = new Date(Math.trunc(ms / 1000) * 1000);

    if (Number.isNaN(date.getTime())) return false;

    dateTime.year = date.getUTCFullYear();
    dateTime.month = date.getUTCMonth() + 1;
    dateTime.dayOfWeek = date.getUTCDay();
    dateTime.day = date.getUTCDate();
    dateTime.hour = date.getUTCHours();
    dateTime.minute = date.getUTCMinutes();
    dateTime.second = date.getUTCSeconds();

    // The donor takes this from the tick count rather than from the calendar
    // conversion: `( time / TICKS_PER_MS ) % 1000`.
    dateTime.milliseconds = Math.trunc(time / TICKS_PER_MILLISECOND) % 1000;

    return true;
  }

  /**
   * `TimeFromDateTime` - UTC calendar fields back to a Blue timestamp.
   *
   * `dayOfWeek` is ignored, as it is in the donor: `timegm` derives the weekday
   * from the date, so the field is output-only in practice.
   *
   * Adapted: `timegm` becomes `Date.UTC`. The donor's failure test is
   * `timestamp < 0`, which rejects any date before 1970 - NOT before 1601, even
   * though the Blue epoch reaches back that far. That asymmetry is the donor's
   * and is reproduced rather than corrected, because a timestamp this function
   * refuses is one `TimeAsDateTime` will happily produce, and code on either side
   * may depend on the existing boundary.
   *
   * @param {import("./CcpDateTime.js").CcpDateTime} dateTime The calendar fields.
   * @returns {{ok: boolean, time: number}} The Blue timestamp, in 100ns ticks.
   */
  static timeFromDateTime(dateTime)
  {
    // `Date.UTC` remaps years 0-99 onto 1900-1999, which `timegm` does not do -
    // the donor assigns `tm_year = year - 1900` and lets year 50 become 1950 BC-
    // adjacent nonsense that its `timestamp < 0` test then rejects. Without this
    // the two would disagree on exactly the inputs the donor refuses, so the year
    // is set explicitly to defeat the remap.
    const utc = new Date(0);
    utc.setUTCFullYear(dateTime.year, dateTime.month - 1, dateTime.day);
    utc.setUTCHours(dateTime.hour, dateTime.minute, dateTime.second, 0);

    const seconds = utc.getTime() / 1000;

    if (!Number.isFinite(seconds) || seconds < 0) return { ok: false, time: 0 };

    const ms = (seconds * 1000) + dateTime.milliseconds + MS_TO_UNIX_EPOCH;
    return { ok: true, time: ms * TICKS_PER_MILLISECOND };
  }
}

meta.define("CcpTime")(CcpTime);
