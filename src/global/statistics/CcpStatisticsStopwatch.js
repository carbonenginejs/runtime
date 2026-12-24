// Source: core/include/CcpStatistics.h

/**
 * @typedef {import("./CcpStaticStatisticsEntry.js").CcpStaticStatisticsEntry} CcpStaticStatisticsEntry
 */

/**
 * Times a span into an entry: it adds the seconds from the span's start to its end. A hot path times one with
 * `CcpStatisticsStopwatch.begin` and `end`, which make no object; the instance form keeps Carbon's shape.
 *
 * Carbon: CcpStatisticsStopwatch (core/include/CcpStatistics.h:171-191)
 *
 * @adapted Carbon's stopwatch is a stack object, free to make and ended at scope end; JavaScript has neither, so a site
 *   keeps the start as a number from `begin` and ends the span with `end` (or the instance's `End()`), in a
 *   `finally` where it returns early or throws between the two. Timed by `performance.now()`, in milliseconds, where
 *   Carbon reads `CcpGetTimestamp` over its frequency; global/statistics sits below Blue, as core does, so it does not
 *   read `BlueOS.monotonic()`.
 */
export class CcpStatisticsStopwatch
{
    /** @type {CcpStaticStatisticsEntry|null} m_stat (h:189): the entry the span is added to. */
    _stat = null;

    /** @type {number} m_timestamp (h:190): the span's start, in `performance.now()` milliseconds. */
    _timestamp = 0;

    /**
     * Starts the span (h:175-178).
     * @param {CcpStaticStatisticsEntry} s The entry the span is added to.
     */
    constructor(s)
    {
        this._stat = s;
        this._timestamp = performance.now();
    }

    /**
     * Ends the span: adds its seconds to the entry, Carbon's destructor (h:180-186).
     * @returns {void}
     */
    End()
    {
        const deltaInSeconds = (performance.now() - this._timestamp) / 1000;
        this._stat.Add__double(deltaInSeconds);
    }

    /**
     * Starts a span without an object: its start, for `end` (h:175-178).
     * @returns {number} The start, in `performance.now()` milliseconds.
     */
    static begin()
    {
        return performance.now();
    }

    /**
     * Ends a span `begin` started: adds its seconds to the entry (h:180-186).
     * @param {CcpStaticStatisticsEntry} stat The entry the span is added to.
     * @param {number} start What `begin` returned.
     * @returns {void}
     */
    static end(stat, start)
    {
        stat.Add__double((performance.now() - start) / 1000);
    }
}
