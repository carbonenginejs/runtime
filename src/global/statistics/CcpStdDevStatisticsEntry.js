// Source: core/include/CcpStatistics.h
// Source: core/CcpStatistics.cpp
import { CcpDerivedStatisticsEntry } from "./CcpDerivedStatisticsEntry.js";

/**
 * The running sample standard deviation of its source's captured value, over every calculation since it was made or
 * reset (Welford's method, as Carbon's cites it).
 *
 * Carbon: CcpStdDevStatisticsEntry (core/include/CcpStatistics.h:125-145)
 * Its body: core/CcpStatistics.cpp:329-391.
 */
export class CcpStdDevStatisticsEntry extends CcpDerivedStatisticsEntry
{
    /** @type {number} m_numSamples (h:139). */
    _numSamples = 0;

    /** @type {number} m_oldM (h:141). */
    _oldM = 0;

    /** @type {number} m_oldS (h:142). */
    _oldS = 0;

    /** @type {number} m_newM (h:143). */
    _newM = 0;

    /** @type {number} m_newS (h:144). */
    _newS = 0;

    /**
     * Makes a standard deviation, not reset per frame (cpp:329-337).
     *
     * Its sample count and running values start at 0.
     */
    constructor()
    {
        super();
        this._resetPerFrame = false;
    }

    /**
     * Calculates (h:131).
     * @returns {void}
     * @carbon
     */
    CalcDerivedStats()
    {
        this.CalcDerivedStatsImpl();
    }

    /**
     * Starts again (h:132).
     * @returns {void}
     * @carbon
     */
    Reset()
    {
        this.ResetImpl();
    }

    /**
     * Takes one more sample of the source's value and sets the standard deviation of all of them; nothing without a
     * source (cpp:339-382).
     * @returns {void}
     * @carbon
     */
    CalcDerivedStatsImpl()
    {
        if (!this._sourceStatistic) return;

        ++this._numSamples;

        const n = this._numSamples;
        const value = this._sourceStatistic.GetValue();

        if (this._numSamples === 1)
        {
            this._oldM = value;
            this._newM = value;
            this._oldS = 0.0;
            this._newS = 0.0;
        }
        else
        {
            this._newM = this._oldM + (value - this._oldM) / n;
            this._newS = this._oldS + (value - this._oldM) * (value - this._newM);

            this._oldM = this._newM;
            this._oldS = this._newS;
        }

        let variance = 0.0;
        if (n > 1.0) variance = this._newS / (n - 1.0);

        let stddev = 0.0;
        if (variance > 0.0) stddev = Math.sqrt(variance);

        this.Set__double(stddev);
    }

    /**
     * Forgets the samples (cpp:384-391).
     * @returns {void}
     * @carbon
     */
    ResetImpl()
    {
        this._numSamples = 0;
        this._oldM = 0;
        this._newM = 0;
        this._oldS = 0;
        this._newS = 0;
    }
}
