import { meta } from "#schema";

import { coerceNonNegativeInteger } from "#utils/validation";
import { evaluateWwiseInterpolation } from "./wwiseCurve.js";

const MIN_GAIN_DB = -200;

/**
 * Validates and indexes one portable Wwise Audio Bus ducking catalog.
 *
 * A TypeError is thrown at the first rule the catalog breaks.
 *
 * @param {object|null|undefined} value Version-1 ducking catalog with `sources`; null or undefined gives an empty index.
 * @returns {Map<string, {sourceBusId: string, recoveryMs: number, maxDuckVolumeDb: number, targets: Array<object>}>} Ducking sources by source bus id; each target has `targetBusId`, `volumeDb`, `fadeOutMs`, `fadeInMs`, `curve` and `targetProperty`.
 */
export function indexBusDuckingCatalog(value)
{
    if (value === null || value === undefined)
    {
        return new Map();
    }
    if (!value || typeof value !== "object" || Array.isArray(value))
    {
        throw new TypeError("Audio Bus ducking catalog must be an object");
    }
    if (value.schemaVersion !== 1)
    {
        throw new TypeError(
            `Unsupported audio bus ducking schema version: ${value.schemaVersion}`,
        );
    }
    const sources = RequireRecord(
        value.sources,
        "Audio Bus ducking sources",
    );
    const result = new Map();

    for (const [ rawSourceBusId, rawSource ] of Object.entries(sources))
    {
        const sourceBusId = CanonicalPositiveId(
            rawSourceBusId,
            `Audio Bus ducking source ${rawSourceBusId}`,
        );
        const source = RequireRecord(
            rawSource,
            `Audio Bus ducking source ${sourceBusId}`,
        );
        const recoveryMs = coerceNonNegativeInteger(
            source.recoveryMs,
            `Audio Bus ducking source ${sourceBusId} recoveryMs`,
        );
        const maxDuckVolumeDb = FiniteDb(
            source.maxDuckVolumeDb,
            `Audio Bus ducking source ${sourceBusId} maxDuckVolumeDb`,
        );

        if (maxDuckVolumeDb > 0)
        {
            throw new TypeError(
                `Audio Bus ducking source ${sourceBusId} maxDuckVolumeDb must be nonpositive`,
            );
        }
        if (!Array.isArray(source.targets) || !source.targets.length)
        {
            throw new TypeError(
                `Audio Bus ducking source ${sourceBusId} must have targets`,
            );
        }
        const targetKeys = new Set();
        const targets = source.targets.map((rawTarget, index) =>
        {
            const label = `Audio Bus ducking source ${sourceBusId} target ${index}`;
            const target = RequireRecord(rawTarget, label);
            const targetBusId = CanonicalPositiveId(
                target.targetBusId,
                `${label} bus id`,
            );
            const volumeDb = FiniteDb(target.volumeDb, `${label} volumeDb`);
            const fadeOutMs = coerceNonNegativeInteger(
                target.fadeOutMs,
                `${label} fadeOutMs`,
            );
            const fadeInMs = coerceNonNegativeInteger(
                target.fadeInMs,
                `${label} fadeInMs`,
            );
            const curve = Number(target.curve);
            const targetProperty = String(target.targetProperty ?? "");
            const key = targetBusId;

            if (targetBusId === sourceBusId)
            {
                throw new TypeError(`${label} cannot target its source bus`);
            }
            if (targetKeys.has(key))
            {
                throw new TypeError(`${label} duplicates ${key}`);
            }
            targetKeys.add(key);
            if (volumeDb > 0 || volumeDb < maxDuckVolumeDb)
            {
                throw new TypeError(
                    `${label} volumeDb must be from ${maxDuckVolumeDb} to 0`,
                );
            }
            if (!Number.isSafeInteger(curve) || curve < 0 || curve > 9)
            {
                throw new TypeError(`${label} curve must be from 0 to 9`);
            }
            if (targetProperty !== "voice-volume"
                && targetProperty !== "bus-volume")
            {
                throw new TypeError(
                    `${label} targetProperty must be voice-volume or bus-volume`,
                );
            }
            return {
                targetBusId,
                volumeDb,
                fadeOutMs,
                fadeInMs,
                curve,
                targetProperty,
            };
        });

        result.set(sourceBusId, {
            sourceBusId,
            recoveryMs,
            maxDuckVolumeDb,
            targets: targets,
        });
    }
    return result;
}

/**
 * Shared activity clock for Wwise Audio Bus auto-ducking.
 *
 * Signals are scheduled transport intervals, not analyser levels. The same
 * controller is shared by SFX and music so either engine can duck the other.
 * A physical source schedules one activity on every source Bus of its dry
 * route from its scheduled start, silent samples included; pending media and
 * authored graph silence schedule nothing. Per source and target, the first
 * active signal starts the Fade Out toward `volumeDb`, overlapping signals
 * hold one duck, and the last end starts Recovery followed by Fade In. Fades
 * interpolate linear gain with the authored Wwise curve. One source's
 * matching targets sum in dB and clamp at its `maxDuckVolumeDb`; different
 * sources add in dB.
 */
export class CjsBusDuckingController
{
    /** The ducking sources by source bus id, indexed from the authored catalog. */
    _catalog = new Map();

    /** Each source bus's active ducks, by token id. */
    _activities = new Map();

    /** The ids of every bus some source ducks. */
    _targetBusIds = new Set();

    /** The functions told when a duck changes. */
    _listeners = new Set();

    /** The id the next duck token takes. */
    _nextTokenId = 1;

    /** Whether the controller has been disposed. */
    _disposed = false;

    /**
     * Installs one validated portable ducking catalog.
     *
     * @param {object|null|undefined} catalog Ducking catalog, indexed by indexBusDuckingCatalog.
     */
    constructor(catalog)
    {
        this._catalog = indexBusDuckingCatalog(catalog);
        for (const sourceBusId of this._catalog.keys())
        {
            this._activities.set(sourceBusId, new Map());
        }
        for (const source of this._catalog.values())
        {
            for (const target of source.targets)
            {
                this._targetBusIds.add(target.targetBusId);
            }
        }
    }

    /**
     * True when the installed catalog has at least one authored source.
     *
     * @returns {boolean} False once disposed.
     */
    get active()
    {
        return this._catalog.size > 0 && !this._disposed;
    }

    /**
     * Returns whether the live catalog owns one authored ducking source.
     *
     * @param {string|number} busId Bus id.
     * @returns {boolean} True when the Bus is a ducking source and the controller is not disposed.
     */
    HasSource(busId)
    {
        return !this._disposed && this._catalog.has(String(busId));
    }

    /**
     * Returns whether one Bus receives an authored ducking rule/property.
     *
     * @param {string|number} busId Bus id.
     * @param {string|null} [targetProperty=null] `voice-volume` or `bus-volume`, or null for either.
     * @returns {boolean} True when some source ducks the Bus on the property; false once disposed.
     */
    HasTarget(busId, targetProperty = null)
    {
        const id = String(busId);

        if (this._disposed || !this._targetBusIds.has(id)) return false;
        if (targetProperty === null) return true;
        const property = String(targetProperty);

        for (const source of this._catalog.values())
        {
            if (source.targets.some(target =>
                target.targetBusId === id
                && target.targetProperty === property))
            {
                return true;
            }
        }
        return false;
    }

    /**
     * Returns whether one dry ancestry receives authored ducking.
     *
     * @param {Array<string|number>|null|undefined} busPathIds Bus ids of the ancestry.
     * @param {string|null} [targetProperty=null] `voice-volume` or `bus-volume`, or null for either.
     * @returns {boolean} True when any Bus on the path is a target; false once disposed.
     */
    PathHasTarget(busPathIds, targetProperty = null)
    {
        return !this._disposed && (busPathIds ?? [])
            .some(busId => this.HasTarget(busId, targetProperty));
    }

    /**
     * Proves Voice- and Bus-target contributions can be placed on opposite
     * sides of one dry/wet split without splitting a source's collective
     * maximum-duck floor.
     *
     * @param {Array<string|number>|null|undefined} busPathIds Bus ids of the ancestry.
     * @returns {boolean} False when one source targets the path with both `bus-volume` and `voice-volume`, or once disposed; otherwise true.
     */
    CanSplitTargetProperties(busPathIds)
    {
        if (this._disposed) return false;
        const path = new Set((busPathIds ?? []).map(String));

        for (const source of this._catalog.values())
        {
            const matching = source.targets.filter(target =>
                path.has(target.targetBusId));
            const busTargets = matching.filter(target =>
                target.targetProperty === "bus-volume");

            if (busTargets.length
                && matching.some(target =>
                    target.targetProperty === "voice-volume"))
            {
                return false;
            }
        }
        return true;
    }

    /**
     * Subscribes a route scheduler to activity/timing changes.
     *
     * @param {function(): void} listener Called with no arguments whenever duck timing changes.
     * @returns {function(): *} Removes the listener; after disposal the listener is not added and the remover does nothing.
     */
    Subscribe(listener)
    {
        if (this._disposed)
        {
            return () => {};
        }
        this._listeners.add(listener);
        return () => this._listeners.delete(listener);
    }

    /**
     * Schedules one physical SFX/music signal across its complete dry route.
     *
     * The activity is recorded on every ducking source Bus in the path. A
     * non-finite start, or an end before the start, throws a TypeError.
     *
     * @param {Array<string|number>|null|undefined} busPathIds Bus ids of the dry route.
     * @param {number} startContextTime Context time the signal starts.
     * @param {number} [endContextTime=Infinity] Context time the signal ends; Infinity until ended.
     * @returns {{End: function(number): boolean, Cancel: function(number): boolean}} Token that ends or cancels the activity; a token that does nothing when no source Bus is on the path, the interval is empty, or the controller is disposed.
     */
    ScheduleActivity(busPathIds, startContextTime, endContextTime = Infinity)
    {
        if (this._disposed)
        {
            return NullToken();
        }
        const start = Number(startContextTime);
        let end = Number(endContextTime);

        if (!Number.isFinite(start))
        {
            throw new TypeError("Audio Bus ducking activity start must be finite");
        }
        if (endContextTime === Infinity)
        {
            end = Infinity;
        }
        else if (!Number.isFinite(end) || end < start)
        {
            throw new TypeError(
                "Audio Bus ducking activity end must be at or after its start",
            );
        }
        const sourceBusIds = [ ...new Set(
            (busPathIds ?? []).map(String),
        ) ].filter(busId => this._catalog.has(busId));

        if (!sourceBusIds.length || end === start)
        {
            return NullToken();
        }
        const id = this._nextTokenId++;
        const record = { id, start, end, sourceBusIds, cancelled: false };

        for (const sourceBusId of sourceBusIds)
        {
            this._activities.get(sourceBusId).set(id, record);
        }
        this._Notify();

        return {
            End: at => this._Settle(record, at, false),
            Cancel: at => this._Settle(record, at, true),
        };
    }

    /**
     * Evaluates the combined authored attenuation for one collapsed route.
     *
     * One source's matching targets sum in dB and clamp at its
     * `maxDuckVolumeDb`; different sources add.
     *
     * @param {Array<string|number>|null|undefined} busPathIds Bus ids of the route.
     * @param {number} at Context time.
     * @param {string|null} [targetProperty=null] `voice-volume` or `bus-volume`, or null for either.
     * @returns {number} Attenuation in dB, 0 or below; 0 once disposed or without sources.
     */
    EvaluateGainDb(busPathIds, at, targetProperty = null)
    {
        if (this._disposed || !this._catalog.size)
        {
            return 0;
        }
        const path = new Set((busPathIds ?? []).map(String));
        let totalDb = 0;

        for (const source of this._catalog.values())
        {
            const matching = source.targets.filter(target =>
                path.has(target.targetBusId)
                && (targetProperty === null
                    || target.targetProperty === targetProperty));

            if (!matching.length) continue;
            let sourceDb = 0;

            for (const target of matching)
            {
                sourceDb += this._EvaluateTarget(source, target, at);
            }
            totalDb += Math.max(source.maxDuckVolumeDb, sourceDb);
        }
        return totalDb;
    }

    /**
     * Returns every future point at which one route's duck envelope changes.
     *
     * @param {Array<string|number>|null|undefined} busPathIds Bus ids of the route.
     * @param {number} [from=0] Context time; only later points are returned.
     * @param {string|null} [targetProperty=null] `voice-volume` or `bus-volume`, or null for either.
     * @returns {Array<number>} Activity starts, Fade Out ends, Recovery ends and Fade In ends after `from`, unique and ascending.
     */
    TransitionBoundaries(busPathIds, from = 0, targetProperty = null)
    {
        if (this._disposed || !this._catalog.size)
        {
            return [];
        }
        const path = new Set((busPathIds ?? []).map(String));
        const after = Number(from) || 0;
        const result = [];

        for (const source of this._catalog.values())
        {
            const targets = source.targets.filter(target =>
                path.has(target.targetBusId)
                && (targetProperty === null
                    || target.targetProperty === targetProperty));

            if (!targets.length) continue;
            const records = [ ...this._activities.get(source.sourceBusId).values() ];

            for (const record of records)
            {
                if (record.start > after) result.push(record.start);
                for (const target of targets)
                {
                    const fadeOutEnd = record.start + target.fadeOutMs / 1000;

                    if (fadeOutEnd > after) result.push(fadeOutEnd);
                    if (!Number.isFinite(record.end)) continue;
                    const release = record.end + source.recoveryMs / 1000;
                    const fadeInEnd = release + target.fadeInMs / 1000;

                    if (release > after) result.push(release);
                    if (fadeInEnd > after) result.push(fadeInEnd);
                }
            }
        }
        return [ ...new Set(result.filter(Number.isFinite)) ]
            .sort((left, right) => left - right);
    }

    /**
     * Drops quiescent source histories after their last release is complete.
     *
     * A source with an open-ended activity is kept.
     *
     * @param {number} at Context time; a non-finite time prunes nothing.
     * @returns {number} Number of activity records removed.
     */
    Prune(at)
    {
        if (this._disposed) return 0;
        const now = Number(at);

        if (!Number.isFinite(now)) return 0;
        let removed = 0;

        for (const source of this._catalog.values())
        {
            const records = this._activities.get(source.sourceBusId);

            if (!records.size) continue;
            const values = [ ...records.values() ];

            if (values.some(record => !Number.isFinite(record.end))) continue;
            const fadeInSeconds = Math.max(
                0,
                ...source.targets.map(target => target.fadeInMs / 1000),
            );
            const complete = Math.max(...values.map(record => record.end))
                + source.recoveryMs / 1000
                + fadeInSeconds;

            if (complete <= now)
            {
                removed += records.size;
                records.clear();
            }
        }
        return removed;
    }

    /**
     * Clears activity and subscribers.
     *
     * Listeners are notified once before they are removed. Later calls do
     * nothing.
     */
    Dispose()
    {
        if (this._disposed) return;
        this._disposed = true;
        for (const records of this._activities.values()) records.clear();
        this._Notify();
        this._targetBusIds.clear();
        this._listeners.clear();
    }

    /**
     * Evaluates one source-to-target duck envelope at a context time.
     *
     * A start during Recovery cancels the pending release and keeps the
     * current duck. A start during Fade In begins a new Fade Out from the
     * current gain.
     *
     * @param {object} source Indexed ducking source.
     * @param {object} target One of the source's targets.
     * @param {number} at Context time.
     * @returns {number} The target's duck in dB; 0 without activity.
     */
    _EvaluateTarget(source, target, at)
    {
        const events = [];

        for (const record of this._activities.get(source.sourceBusId).values())
        {
            events.push({ time: record.start, starts: 1, ends: 0, release: false });
            if (Number.isFinite(record.end))
            {
                events.push({ time: record.end, starts: 0, ends: 1, release: false });
                events.push({
                    time: record.end + source.recoveryMs / 1000,
                    starts: 0,
                    ends: 0,
                    release: true,
                });
            }
        }
        if (!events.length) return 0;
        events.sort((left, right) => left.time - right.time);

        let count = 0;
        let releaseAt = null;
        let segment = ConstantSegment(1);
        let index = 0;
        const time = Number(at) || 0;

        while (index < events.length && events[index].time <= time)
        {
            const eventTime = events[index].time;
            let starts = 0;
            let ends = 0;
            let release = false;

            while (index < events.length && events[index].time === eventTime)
            {
                starts += events[index].starts;
                ends += events[index].ends;
                release ||= events[index].release;
                index++;
            }
            const current = EvaluateSegment(segment, eventTime);
            const wasInactive = count === 0;

            if (starts > 0)
            {
                if (wasInactive && releaseAt === null)
                {
                    segment = TransitionSegment(
                        current,
                        DbToGain(target.volumeDb),
                        eventTime,
                        target.fadeOutMs / 1000,
                        target.curve,
                    );
                }
                releaseAt = null;
            }
            count = Math.max(0, count + starts - ends);
            if (count === 0 && ends > 0)
            {
                releaseAt = eventTime + source.recoveryMs / 1000;
            }
            if (release && starts === 0 && count === 0
                && releaseAt === eventTime)
            {
                segment = TransitionSegment(
                    EvaluateSegment(segment, eventTime),
                    1,
                    eventTime,
                    target.fadeInMs / 1000,
                    target.curve,
                );
                releaseAt = null;
            }
        }
        return GainToDb(EvaluateSegment(segment, time));
    }

    /**
     * Ends or cancels one scheduled activity record exactly once.
     *
     * An end at or before the record's start cancels it; a later end can
     * only shorten the record. A non-finite time throws a TypeError.
     *
     * @param {object} record Activity record.
     * @param {number} rawAt Context time of the end or cancellation.
     * @param {boolean} cancel True to remove the record instead of ending it.
     * @returns {boolean} True when the record changed; false once cancelled, after disposal, or when the end does not move.
     */
    _Settle(record, rawAt, cancel)
    {
        if (record.cancelled || this._disposed) return false;
        const at = Number(rawAt);

        if (!Number.isFinite(at))
        {
            throw new TypeError("Audio Bus ducking activity end must be finite");
        }
        if (cancel)
        {
            for (const sourceBusId of record.sourceBusIds)
            {
                this._activities.get(sourceBusId).delete(record.id);
            }
            record.cancelled = true;
        }
        else
        {
            const requestedEnd = Math.max(record.start, at);

            if (requestedEnd === record.start)
            {
                for (const sourceBusId of record.sourceBusIds)
                {
                    this._activities.get(sourceBusId).delete(record.id);
                }
                record.cancelled = true;
                this._Notify();
                return true;
            }
            const nextEnd = Number.isFinite(record.end)
                ? Math.min(record.end, requestedEnd)
                : requestedEnd;

            if (nextEnd === record.end) return false;
            record.end = nextEnd;
        }
        this._Notify();
        return true;
    }

    /**
     * Notifies every live route scheduler that duck timing changed.
     *
     * Calls each listener in subscription order over a copy of the set.
     */
    _Notify()
    {
        for (const listener of [ ...this._listeners ]) listener();
    }
}

function TransitionSegment(from, to, start, duration, curve)
{
    return { from, to, start, duration, curve };
}

function ConstantSegment(value)
{
    return TransitionSegment(value, value, 0, 0, 4);
}

function EvaluateSegment(segment, at)
{
    if (!(segment.duration > 0) || at >= segment.start + segment.duration)
    {
        return segment.to;
    }
    if (at <= segment.start) return segment.from;
    const progress = (at - segment.start) / segment.duration;

    return segment.from + (segment.to - segment.from)
        * evaluateWwiseInterpolation(segment.curve, progress);
}

function DbToGain(value)
{
    return 10 ** (Number(value) / 20);
}

function GainToDb(value)
{
    return 20 * Math.log10(Math.max(1e-10, Number(value) || 0));
}

function NullToken()
{
    return { End: () => false, Cancel: () => false };
}

function RequireRecord(value, label)
{
    if (!value || typeof value !== "object" || Array.isArray(value))
    {
        throw new TypeError(`${label} must be an object`);
    }
    return value;
}

function CanonicalPositiveId(value, label)
{
    const text = String(value);
    const number = Number(text);

    if (!Number.isSafeInteger(number)
        || number <= 0
        || number > 0xffffffff
        || String(number) !== text)
    {
        throw new TypeError(`${label} must be a canonical positive id`);
    }
    return text;
}
function FiniteDb(value, label)
{
    const number = Number(value);

    if (!Number.isFinite(number) || number < MIN_GAIN_DB || number > 0)
    {
        throw new TypeError(`${label} must be from ${MIN_GAIN_DB} to 0 dB`);
    }
    return number;
}

meta.define("CjsBusDuckingController")(CjsBusDuckingController);
