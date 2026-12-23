// Source: core/include/CcpStatistics.h
// Source: core/CcpStatistics.cpp
import { CcpDerivedStatisticsEntry } from "./CcpDerivedStatisticsEntry.js";

/**
 * The running mean of its source's captured value, over every calculation since it was made or reset.
 *
 * Carbon: CcpMeanStatisticsEntry (core/include/CcpStatistics.h:105-123)
 * Its body: core/CcpStatistics.cpp:288-327.
 */
export class CcpMeanStatisticsEntry extends CcpDerivedStatisticsEntry
{
    /** @type {number} m_numSamples (h:119). */
    _numSamples = 0;

    /** @type {number} m_oldM (h:121). */
    _oldM = 0;

    /** @type {number} m_newM (h:122). */
    _newM = 0;

    /**
     * Makes a mean, not reset per frame (cpp:288-294).
     *
     * Its sample count and running values start at 0.
     */
    constructor()
    {
        super();
        this._resetPerFrame = false;
    }

    /**
     * Calculates (h:111).
     * @returns {void}
     * @carbon
     */
    CalcDerivedStats()
    {
        this.CalcDerivedStatsImpl();
    }

    /**
     * Starts again (h:112).
     * @returns {void}
     * @carbon
     */
    Reset()
    {
        this.ResetImpl();
    }

    /**
     * Takes one more sample of the source's value into the running mean, and sets it; nothing without a source
     * (cpp:296-320).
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
        }
        else
        {
            this._newM = this._oldM + (value - this._oldM) / n;
            this._oldM = this._newM;
        }

        this.Set__double(this._newM);
    }

    /**
     * Forgets the samples (cpp:322-327).
     * @returns {void}
     * @carbon
     */
    ResetImpl()
    {
        this._numSamples = 0;
        this._oldM = 0;
        this._newM = 0;
    }
}
