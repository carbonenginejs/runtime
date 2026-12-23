// Source: core/include/CcpStatistics.h
// Source: core/CcpStatistics.cpp
import { CcpStatisticsType_t } from "../consts/ccpStatistics.js";
import { CcpStaticStatisticsEntry } from "./CcpStaticStatisticsEntry.js";

/**
 * An entry whose value is worked out from another entry's, its source, each time `CcpStatistics.Update` calculates
 * it. It takes its source's type. Made nameless, a low counter, not reset per frame; registered as an entry when made,
 * and for `Update` to calculate with `CcpStatistics.RegisterDerived`.
 *
 * Carbon: CcpDerivedStatisticsEntry (core/include/CcpStatistics.h:85-98)
 * Its body: core/CcpStatistics.cpp:267-286.
 */
export class CcpDerivedStatisticsEntry extends CcpStaticStatisticsEntry
{
    /** @type {CcpStaticStatisticsEntry|null} m_sourceStatistic (h:97): the entry this one is worked out from. */
    _sourceStatistic = null;

    /**
     * Makes a nameless low counter, registered as an entry (cpp:267-271).
     *
     * Its source starts null.
     */
    constructor()
    {
        super("", false, CcpStatisticsType_t.CST_COUNTER_LOW, "");
    }

    /**
     * Sets the source and takes its type; null decouples it and keeps the type (cpp:273-281).
     * @param {CcpStaticStatisticsEntry|null} stat The source.
     * @returns {void}
     * @carbon
     */
    SetSource(stat)
    {
        this._sourceStatistic = stat;
        if (stat) this._type = stat.GetType();
    }

    /**
     * The source (cpp:283-286).
     * @returns {CcpStaticStatisticsEntry|null}
     * @carbon
     */
    GetSource()
    {
        return this._sourceStatistic;
    }

    /**
     * Works the value out from the source (h:93, pure virtual).
     * @abstract
     * @returns {void}
     * @carbon
     */
    CalcDerivedStats()
    {
        throw new Error("CcpDerivedStatisticsEntry.CalcDerivedStats is abstract");
    }

    /**
     * Starts the calculation again (h:94, pure virtual).
     * @abstract
     * @returns {void}
     * @carbon
     */
    Reset()
    {
        throw new Error("CcpDerivedStatisticsEntry.Reset is abstract");
    }
}
