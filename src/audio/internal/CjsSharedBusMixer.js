import { meta } from "#schema";

import {
    createBusEffectChain,
    normalizeWwiseDynamicsMode,
    normalizeWwiseMeterFeedbackMode,
    normalizeWwiseVoiceLimitMode,
    parseGraphSharedBusEffect,
} from "./busEffects.js";
import {
    busRtpcPathUses,
    indexBusRtpcCatalog,
} from "./busRtpc.js";
import {
    busStatePathUses,
    indexBusStateCatalog,
} from "./busState.js";
import { scheduleSharedBusFilter } from "./busFilter.js";
import { scheduleSharedBusDuckGain } from "./busDuckGain.js";
import { scheduleSharedBusFader } from "./busFader.js";
import { wwiseDbRtpcValueToDb } from "./wwiseRtpc.js";

const KINDS = new Set([ "sfx", "music" ]);
const DISTRIBUTED_CONTROL_REASONS = new Set([
    "ducking",
    "rtpc",
    "state",
]);
const MIN_AUDIBLE_GAIN_DB = -96;
const SILENT_AUX_REASONS = new Set([
    "auxiliary-bus",
    "rtpc",
    "state",
]);

/**
 * Owns the shared Web Audio node topology for strictly qualified Bus routes.
 * Accepts strict dry paths, source-proven static Parametric EQ and Delay
 * stages, explicit Wwise Meter telemetry omissions, and exact post-effect
 * faders for the globally shared Bus gain contributions.
 */
export class CjsSharedBusMixer
{
    /** The AudioContext the mixer's nodes are made in. */
    _context = null;

    /** The CjsBusGraphRuntime whose route handles the mixer accepts. */
    _runtime = null;

    /** The bus graph catalog, or null once disposed. */
    _catalog = null;

    /** The node the mixed buses end at, or null once disposed. */
    _destination = null;

    /** The realized buses, by bus id. */
    _buses = new Map();

    /** Each route's entry gain node, by route key. */
    _entries = new Map();

    /** Each route handle's qualification answer, cached. */
    _qualification = new Map();

    /** Each route handle's auxiliary sends. */
    _routeAuxSends = new Map();

    /** Each bus's qualified effect stages, cached by bus id. */
    _busEffects = new Map();

    /** The buses' RTPC bindings, indexed from the catalog. */
    _busRtpcs = new Map();

    /** The buses' State bindings, indexed from the catalog. */
    _busStates = new Map();

    /** Each auxiliary bus's silent return gain, by target id. */
    _silentAuxReturnGains = new Map();

    /** Each route's auxiliary send gain nodes, by route key. */
    _auxSendGains = new Map();

    /** Each route's filter records, by route key. */
    _routeFilters = new Map();

    /** Each route's ducking gain records, by route key. */
    _routeDuckGains = new Map();

    /** The CjsBusDuckingController the routes duck through, or null. */
    _busDuckingController = null;

    /** Reads a global RTPC value, from the global readers given at construction. */
    _readGlobalRtpc = null;

    /** Reads a global RTPC's transition boundaries, from the global readers. */
    _readGlobalRtpcTransitionBoundaries = null;

    /** Reads a global State group's weights, from the global readers. */
    _readGlobalStateWeights = null;

    /** Reads a global State group's transition boundaries, from the global readers. */
    _readGlobalStateTransitionBoundaries = null;

    /** How Wwise dynamics effects are treated (a normalized mode). */
    _wwiseDynamics = "strict";

    /** How Wwise Meter feedback is treated (a normalized mode). */
    _wwiseMeterFeedback = "strict";

    /** How Wwise voice limits are treated (a normalized mode; "ignore" skips them). */
    _wwiseVoiceLimits = "strict";

    /** Each category's volume, applied to its routes' entry gains. */
    _categoryVolumes = new Map([
        [ "sfx", 1 ],
        [ "music", 1 ],
    ]);

    /** Whether the mixer has been disposed. */
    _disposed = false;

    /**
     * Creates a generation-scoped mixer for one validated Bus graph.
     *
     * A missing runtime, a runtime without a live version-1 catalog, or a
     * missing destination throws a TypeError. Without global readers, routes
     * that need a global RTPC or State value are not realized.
     *
     * @param {object} [options={}] Mixer inputs.
     * @param {BaseAudioContext} options.context Audio context the nodes are made in.
     * @param {CjsBusGraphRuntime} options.runtime Bus graph runtime whose route handles the mixer accepts.
     * @param {AudioNode} options.destination Node the root Buses feed.
     * @param {object|null|undefined} options.busRtpcs Bus RTPC catalog.
     * @param {object|null|undefined} options.busStates Bus State catalog.
     * @param {CjsBusDuckingController|null|undefined} options.busDuckingController Shared ducking controller, or none.
     * @param {ICjsAudioGlobalReaders|null} [options.globalReaders=null] Global RTPC and State readers.
     * @param {string} [options.wwiseDynamics="strict"] Compressor and Peak Limiter policy.
     * @param {string} [options.wwiseMeterFeedback="strict"] Meter telemetry policy.
     * @param {string} [options.wwiseVoiceLimits="strict"] Dynamic voice-limit policy.
     */
    constructor({
        context,
        runtime,
        destination,
        busRtpcs,
        busStates,
        busDuckingController,
        globalReaders = null,
        wwiseDynamics = "strict",
        wwiseMeterFeedback = "strict",
        wwiseVoiceLimits = "strict",
    } = {})
    {
        if (!runtime)
        {
            throw new TypeError("Shared Audio Bus mixer requires one Bus graph runtime");
        }
        const catalog = runtime.GetCatalog();

        if (!catalog || catalog.schemaVersion !== 1)
        {
            throw new TypeError("Shared Audio Bus mixer requires one live version-1 catalog");
        }
        if (!destination || typeof destination !== "object")
        {
            throw new TypeError("Shared Audio Bus mixer requires a destination node");
        }
        this._context = context;
        this._runtime = runtime;
        this._catalog = catalog;
        this._destination = destination;
        this._wwiseDynamics = normalizeWwiseDynamicsMode(wwiseDynamics);
        this._wwiseMeterFeedback = normalizeWwiseMeterFeedbackMode(
            wwiseMeterFeedback,
        );
        this._wwiseVoiceLimits = normalizeWwiseVoiceLimitMode(
            wwiseVoiceLimits,
        );
        this._busRtpcs = indexBusRtpcCatalog(busRtpcs);
        this._busStates = indexBusStateCatalog(busStates);
        this._busDuckingController = busDuckingController ?? null;
        // Null readers leave all four null: routes that need a global value are
        // then not realized. The bus helpers take the readers as functions.
        this._readGlobalRtpc = globalReaders
            ? (name, at) => globalReaders.getGlobalRTPC(name, at)
            : null;
        this._readGlobalRtpcTransitionBoundaries = globalReaders
            ? from => globalReaders.getGlobalRTPCTransitionBoundaries(from)
            : null;
        this._readGlobalStateWeights = globalReaders
            ? (group, at) => globalReaders.getGlobalStatePropertyWeights(group, at)
            : null;
        this._readGlobalStateTransitionBoundaries = globalReaders
            ? from => globalReaders.getGlobalStateTransitionBoundaries(from)
            : null;
    }

    /**
     * Gets a stable category entry for a qualified route, or null when any
     * authored processing barrier remains on its dry ancestry.
     *
     * The first call for a route and category builds the entry gain, its dry
     * leg and any aux send legs into the shared Bus inputs; later calls
     * return the same entry. Music routes with Voice Volume RTPCs or aux
     * sends get null.
     *
     * @param {object} handle Route handle from the Bus graph runtime.
     * @param {string} kind `sfx` or `music`; anything else throws a TypeError.
     * @param {object} [options={}] Entry options.
     * @param {boolean} [options.allowAudibleAux=true] False gives null for a route with an audible aux send.
     * @returns {GainNode|null} The route's category entry, or null.
     */
    GetInput(handle, kind, { allowAudibleAux = true } = {})
    {
        if (this._disposed || !this._runtime.OwnsRouteHandle(handle))
        {
            return null;
        }
        const category = String(kind);

        if (!KINDS.has(category))
        {
            throw new TypeError(`Unsupported shared Audio Bus category ${category}`);
        }
        // Audio Bus Voice Volume is a per-voice stage. The SFX backend owns
        // that placement; built-in music must not silently treat it as Bus
        // Volume merely because a future bank routes music through the Bus.
        if (category === "music"
            && busRtpcPathUses(
                this._busRtpcs,
                handle.route.busPathIds,
                "voice-volume",
            ))
        {
            return null;
        }
        if (!this._IsRouteQualified(handle))
        {
            return null;
        }
        const auxSends = this._routeAuxSends.get(handle) ?? [];

        // The first exact wet-path slice is SFX-only. Music remains
        // fail-closed until its lifetime and transport tests cover fan-out.
        if (category === "music" && auxSends.length)
        {
            return null;
        }
        if (!allowAudibleAux && auxSends.length)
        {
            return null;
        }
        const key = `${handle.index}:${category}`;
        let entry = this._entries.get(key);

        if (!entry)
        {
            entry = this._context.createGain();
            SetParam(entry.gain, this._categoryVolumes.get(category));
            const dryFilters = this._CreateRouteFilters(
                auxSends.length ? auxSends[0].dryPathIds : [],
            );
            const dryDuck = this._CreateRouteDuckGain(
                auxSends.length ? auxSends[0].dryPathIds : [],
            );
            const dryInput = this._GetBusInput(handle.route.outputBusId);

            ConnectRouteLeg(entry, dryFilters, dryDuck, dryInput);
            const sendGains = [];
            const filterRecords = dryFilters === null ? [] : [ ...dryFilters.records ];
            const duckRecords = dryDuck === null ? [] : [ dryDuck ];

            for (const send of auxSends)
            {
                const sendGain = this._context.createGain();
                const wetFilters = this._CreateRouteFilters(send.wetPathIds);
                const wetDuck = this._CreateRouteDuckGain(send.wetPathIds);
                const wetInput = this._GetBusInput(send.targetBusId);

                SetParam(sendGain.gain, 10 ** (send.gainDb / 20));
                entry.connect(sendGain);
                ConnectRouteLeg(sendGain, wetFilters, wetDuck, wetInput);
                sendGains.push(sendGain);
                if (wetFilters !== null) filterRecords.push(...wetFilters.records);
                if (wetDuck !== null) duckRecords.push(wetDuck);
            }
            if (sendGains.length) this._auxSendGains.set(key, sendGains);
            if (filterRecords.length) this._routeFilters.set(key, filterRecords);
            if (duckRecords.length) this._routeDuckGains.set(key, duckRecords);
            this._entries.set(key, entry);
        }
        return entry;
    }

    /**
     * Returns whether this mixer owns whole-path State filters for a route.
     *
     * @param {object} handle Route handle from the Bus graph runtime.
     * @returns {boolean} True for a live, qualified route with an aux send.
     */
    OwnsRouteStateFilters(handle)
    {
        return !this._disposed
            && this._runtime.OwnsRouteHandle(handle)
            && this._IsRouteQualified(handle)
            && this._routeAuxSends.get(handle).length > 0;
    }

    /**
     * Updates existing and future category entries without merging routes.
     *
     * @param {string} kind `sfx` or `music`; anything else throws a TypeError.
     * @param {number} value Volume, clamped to 0..1; a non-number gives 0.
     */
    SetCategoryVolume(kind, value)
    {
        const category = String(kind);

        if (!KINDS.has(category))
        {
            throw new TypeError(`Unsupported shared Audio Bus category ${category}`);
        }
        const volume = Math.max(0, Math.min(1, Number(value) || 0));

        this._categoryVolumes.set(category, volume);
        for (const [ key, entry ] of this._entries)
        {
            if (key.endsWith(`:${category}`))
            {
                SetParam(entry.gain, volume);
            }
        }
    }

    /**
     * Re-evaluates every allocated physical Bus fader and State filter.
     *
     * Also reschedules every route duck gain. Does nothing once disposed.
     */
    RefreshBusControls()
    {
        if (this._disposed) return;
        for (const [ busId, realized ] of this._buses)
        {
            if (realized.busGain)
            {
                this._ScheduleBusFader(busId, realized.busGain.gain);
            }
        }
        for (const records of this._routeFilters.values())
        {
            for (const record of records) this._ScheduleRouteFilter(record);
        }
        for (const records of this._routeDuckGains.values())
        {
            for (const record of records) this._ScheduleRouteDuckGain(record);
        }
    }

    /**
     * Calls RefreshBusControls.
     *
     * @deprecated Use RefreshBusControls.
     */
    RefreshBusFaders()
    {
        this.RefreshBusControls();
    }

    /**
     * Disconnects every entry and shared Bus node. Safe to call repeatedly.
     *
     * Also clears every cache and drops the catalog, runtime, readers,
     * destination and context.
     */
    Dispose()
    {
        if (this._disposed) return;
        this._disposed = true;
        for (const entry of this._entries.values()) entry.disconnect();
        for (const gains of this._auxSendGains.values())
        {
            for (const gain of gains) gain.disconnect();
        }
        for (const records of this._routeFilters.values())
        {
            for (const record of records) record.node.disconnect();
        }
        for (const records of this._routeDuckGains.values())
        {
            for (const record of records) record.node.disconnect();
        }
        for (const bus of this._buses.values())
        {
            bus.input.disconnect();
            if (bus.busGain !== null) bus.busGain.disconnect();
            for (const node of bus.effectNodes) node.disconnect();
        }
        this._entries.clear();
        this._buses.clear();
        this._qualification.clear();
        this._routeAuxSends.clear();
        this._busEffects.clear();
        this._busRtpcs.clear();
        this._busStates.clear();
        this._silentAuxReturnGains.clear();
        this._auxSendGains.clear();
        this._routeFilters.clear();
        this._routeDuckGains.clear();
        this._busDuckingController = null;
        this._readGlobalRtpc = null;
        this._readGlobalRtpcTransitionBoundaries = null;
        this._readGlobalStateWeights = null;
        this._readGlobalStateTransitionBoundaries = null;
        this._categoryVolumes.clear();
        this._catalog = null;
        this._runtime = null;
        this._destination = null;
        this._context = null;
    }

    /**
     * Qualifies a complete dry route before allocating any audio nodes.
     *
     * The answer is cached per handle; a qualified route's aux sends are
     * stored for GetInput.
     *
     * @param {object} handle Route handle from the Bus graph runtime.
     * @returns {boolean} True when every Bus on the path can be realized and its controls and effects keep their order.
     */
    _IsRouteQualified(handle)
    {
        if (this._qualification.has(handle))
        {
            return this._qualification.get(handle);
        }
        const route = handle.route;
        let qualified = Array.isArray(route.busPathIds)
            && route.busPathIds.length > 0
            && route.outputBusId === route.busPathIds[0];
        const pathIds = new Set();
        const hasIncomingDuckTarget = this._busDuckingController !== null
            && this._busDuckingController.PathHasTarget(route.busPathIds);
        const routeControlIndexes = [];
        let hasAudibleEffect = false;
        let firstAudibleEffectIndex = Infinity;
        let hasOnlyCrossableEffects = true;
        let authoredBusVolumeDb = 0;

        for (let index = 0; qualified && index < route.busPathIds.length; index++)
        {
            const busId = route.busPathIds[index];
            const bus = this._catalog.buses[busId];
            const parentBusId = index + 1 < route.busPathIds.length
                ? route.busPathIds[index + 1]
                : undefined;
            const effects = this._GetQualifiedBusEffects(busId, bus);

            if (pathIds.has(busId)
                || !bus
                || bus.parentBusId !== parentBusId
                || bus.type !== "audio-bus"
                || bus.channelConfig.raw !== 0
                || !IsNeutralPositioning(bus.positioning)
                || !IsDisabledHdr(bus.hdr)
                || !this._HasOnlySilentUserAuxSends(bus)
                || !this._CanRealizeBusFader(busId, bus)
                || effects === null)
            {
                qualified = false;
                break;
            }
            pathIds.add(busId);
            authoredBusVolumeDb += Number(bus.busVolumeDb ?? 0);
            const busPath = [ String(busId) ];

            const hasRouteControl = busRtpcPathUses(
                this._busRtpcs,
                busPath,
                "voice-volume",
            )
                || busStatePathUses(this._busStates, busPath, "pitchCents")
                || busStatePathUses(this._busStates, busPath, "lowPass")
                || busStatePathUses(this._busStates, busPath, "highPass")
                || bus.busVolumeActionControlled === true
                || bus.requiresProcessing.includes("ducking");
            const audibleEffects = effects.filter(effect =>
                effect.type !== "meter-omission");

            if (hasRouteControl) routeControlIndexes.push(index);
            if (audibleEffects.length)
            {
                hasAudibleEffect = true;
                firstAudibleEffectIndex = Math.min(
                    firstAudibleEffectIndex,
                    index,
                );
                hasOnlyCrossableEffects &&= audibleEffects.every(effect =>
                    effect.type === "peak-limiter-approximation");
            }
        }
        if (qualified
            && authoredBusVolumeDb !== Number(route.authoredBusVolumeDb ?? 0))
        {
            qualified = false;
        }
        // Existing dry-route controllers sit before the shared topology. A
        // source-proven Peak Limiter remains ordered only when every such
        // control belongs to a strict descendant of the first audible effect.
        // Incoming duck targets and other effect kinds retain the atomic
        // fallback until their exact stage/tail behavior is proven.
        const controlsCrossEffects = hasIncomingDuckTarget
            || !hasOnlyCrossableEffects
            || routeControlIndexes.some(index =>
                index >= firstAudibleEffectIndex);
        const hasRouteControls = hasIncomingDuckTarget
            || routeControlIndexes.length > 0;

        if (qualified
            && hasAudibleEffect
            && hasRouteControls
            && controlsCrossEffects)
        {
            qualified = false;
        }
        const auxSends = qualified
            ? this._GetRouteAuxSends(route, pathIds)
            : null;

        if (auxSends === null)
        {
            qualified = false;
        }
        else if (qualified)
        {
            this._routeAuxSends.set(handle, auxSends);
        }
        this._qualification.set(handle, qualified);
        return qualified;
    }

    /**
     * Returns whether one physical Bus fader has every required live reader.
     *
     * @param {string} busId Bus id.
     * @param {object} bus Catalog Bus.
     * @returns {boolean|null} True when the Bus Volume RTPC and State readers it needs exist and its static Bus Volume is finite; otherwise false or null.
     */
    _CanRealizeBusFader(busId, bus)
    {
        const path = [ String(busId) ];
        const usesRtpc = busRtpcPathUses(
            this._busRtpcs,
            path,
            "bus-volume",
        );
        const usesState = busStatePathUses(
            this._busStates,
            path,
            "gainDb",
        );

        return (!usesRtpc
                || (this._readGlobalRtpc
                    && this._readGlobalRtpcTransitionBoundaries))
            && (!usesState
                || (this._readGlobalStateWeights
                    && this._readGlobalStateTransitionBoundaries))
            && Number.isFinite(Number(bus.busVolumeDb ?? 0));
    }

    /**
     * Decodes one Bus's complete active effect sequence, or returns null.
     *
     * The result is cached per Bus. Unsupported processing reasons, slots or
     * effects, or a missing distributed control catalog give null.
     *
     * @param {string} busId Bus id.
     * @param {object} bus Catalog Bus.
     * @returns {Array<object>|null} Decoded effects of the non-bypassed slots in slot order, or null.
     */
    _GetQualifiedBusEffects(busId, bus)
    {
        const id = String(busId);

        if (this._busEffects.has(id))
        {
            return this._busEffects.get(id);
        }
        let effects = null;

        try
        {
            const activeSlots = bus.bypassAllEffects
                ? []
                : bus.effects
                    .filter(slot => !slot.bypass)
                    .sort((left, right) => left.slotIndex - right.slotIndex);
            const reasons = bus.requiresProcessing;
            const slotIndices = new Set();
            const reasonSet = new Set(reasons);
            const allowedReasons = new Set(DISTRIBUTED_CONTROL_REASONS);

            if (this._wwiseVoiceLimits === "ignore")
            {
                allowedReasons.add("voice-limits");
            }

            if (activeSlots.length) allowedReasons.add("effects");
            if (bus.type === "auxiliary-bus")
            {
                allowedReasons.add("auxiliary-bus");
            }
            if (bus.userAuxSends.length
                && this._HasOnlySilentUserAuxSends(bus))
            {
                allowedReasons.add("aux-sends");
            }

            if (reasonSet.size !== reasons.length
                || reasonSet.has("effects") !== Boolean(activeSlots.length)
                || reasons.some(reason => !allowedReasons.has(reason)))
            {
                throw new TypeError("Audio Bus has unsupported processing");
            }
            effects = activeSlots.map(slot =>
            {
                if (!Number.isSafeInteger(slot.slotIndex)
                    || slot.slotIndex < 0
                    || slot.slotIndex > 3
                    || slotIndices.has(slot.slotIndex)
                    || slot.rendered !== false)
                {
                    throw new TypeError("Audio Bus effect slot is unsupported");
                }
                slotIndices.add(slot.slotIndex);
                const graphEffect = this._catalog.effects[slot.effectId];
                const shareSet = graphEffect.type === "effect-share-set";

                if (slot.shareSet !== shareSet)
                {
                    throw new TypeError("Audio Bus effect ShareSet identity disagrees");
                }
                return parseGraphSharedBusEffect(
                    graphEffect,
                    slot.effectId,
                    slot.slotIndex,
                    {
                        wwiseDynamics: this._wwiseDynamics,
                        wwiseMeterFeedback: this._wwiseMeterFeedback,
                    },
                );
            });
            if ((reasonSet.has("rtpc") && !this._busRtpcs.has(id))
                || (reasonSet.has("state") && !this._busStates.has(id))
                || (reasonSet.has("ducking")
                    && (this._busDuckingController === null
                        || !this._busDuckingController.HasSource(id))))
            {
                throw new TypeError(
                    "Audio Bus distributed control catalog is incomplete",
                );
            }
            effects = effects;
        }
        catch
        {
            effects = null;
        }
        this._busEffects.set(id, effects);
        return effects;
    }

    /**
     * Qualifies one exact route-level static user send, or proves all sends
     * silent. The wet branch must rejoin the dry ancestry before any
     * branch-exclusive pitch, action, or gain-placement ambiguity.
     *
     * @param {object} route Catalog route.
     * @param {Set<string>} dryPathIds Bus ids of the dry path, in order.
     * @returns {Array<{targetBusId: string, gainDb: number, dryPathIds: Array<string>, wetPathIds: Array<string>}>|null} No sends when all are silent, the one realizable send, or null when the sends cannot be realized.
     */
    _GetRouteAuxSends(route, dryPathIds)
    {
        if (!route
            || !Array.isArray(route.userAuxSends)
            || route.reflectionsAuxSend !== undefined)
        {
            return null;
        }
        if (this._HasOnlySilentUserAuxSends(route)) return [];
        if (route.userAuxSends.length !== 1
            || Number(route.authoredBusMakeUpGainDb ?? 0) !== 0
            || Number(route.authoredOutputBusVolumeDb ?? 0) !== 0)
        {
            return null;
        }
        const send = route.userAuxSends[0];

        if (!send
            || send.dynamic !== false
            || Number(send.lowPass) !== 0
            || Number(send.highPass) !== 0
            || !Number.isFinite(Number(send.gainDb)))
        {
            return null;
        }
        const wetExclusive = [];
        const active = new Set();
        let current = String(send.targetBusId ?? "");
        let joinBusId = "";

        while (current)
        {
            if (dryPathIds.has(current))
            {
                joinBusId = current;
                break;
            }
            if (active.has(current)) return null;
            active.add(current);
            wetExclusive.push(current);
            current = String(this._catalog.buses[current].parentBusId ?? "");
        }
        if (!joinBusId || !wetExclusive.length) return null;
        const dryPath = [ ...dryPathIds ];
        const joinIndex = dryPath.indexOf(joinBusId);
        const dryExclusive = dryPath.slice(0, joinIndex);
        const wetPath = [
            ...wetExclusive,
            ...dryPath.slice(joinIndex),
        ];
        const combined = [ ...wetExclusive, ...dryPath ];

        if (!this._CanSplitDuckingProperties(combined)
            || !this._CanRealizeRouteFilters(dryPath)
            || !this._CanRealizeRouteFilters(wetPath)
            || (this._busDuckingController !== null
                && this._busDuckingController.PathHasTarget(
                    wetExclusive,
                    "voice-volume",
                )))
        {
            return null;
        }

        for (let index = 0; index < combined.length; index++)
        {
            const busId = combined[index];
            const bus = this._catalog.buses[busId];
            const effects = this._GetQualifiedBusEffects(busId, bus);
            const wetIndex = wetExclusive.indexOf(busId);
            const expectedType = wetIndex === 0
                ? "auxiliary-bus"
                : "audio-bus";

            if (!bus
                || (wetIndex >= 0 && bus.type !== expectedType)
                || (wetIndex < 0 && bus.type !== "audio-bus")
                || bus.channelConfig.raw !== 0
                || !IsNeutralPositioning(bus.positioning)
                || !IsDisabledHdr(bus.hdr)
                || bus.userAuxSends.length !== 0
                || bus.reflectionsAuxSend !== undefined
                || bus.busVolumeActionControlled === true
                || bus.busVolumeMayIncrease === true
                || (Number(bus.makeUpGainDb) || 0) !== 0
                || (Number(bus.outputBusVolumeDb) || 0) !== 0
                || !this._CanRealizeBusFader(busId, bus)
                || effects === null
                || effects.some(effect => effect.type !== "meter-omission"))
            {
                return null;
            }
        }
        for (const busId of [ ...dryExclusive, ...wetExclusive ])
        {
            const wetOnly = wetExclusive.includes(busId);

            if (busStatePathUses(this._busStates, [ busId ], "pitchCents")
                || (wetOnly
                    && this._busDuckingController !== null
                    && this._busDuckingController.HasSource(busId))
                || (wetExclusive.includes(busId)
                    && busRtpcPathUses(
                        this._busRtpcs,
                        [ busId ],
                        "voice-volume",
                    ))
                )
            {
                return null;
            }
        }
        return [ {
            targetBusId: String(send.targetBusId),
            gainDb: Number(send.gainDb),
            dryPathIds: dryPath,
            wetPathIds: wetPath,
        } ];
    }

    /**
     * Proves one combined dry/wet ancestry can separate duck properties.
     *
     * @param {Array<string>} busPathIds Bus ids of the combined ancestry.
     * @returns {boolean} True without a ducking controller, or when the controller can split the path's target properties.
     */
    _CanSplitDuckingProperties(busPathIds)
    {
        return !this._busDuckingController
            || this._busDuckingController.CanSplitTargetProperties(
                busPathIds,
            ) === true;
    }

    /**
     * Returns whether one whole-route State filter has every required seam.
     *
     * @param {Array<string>} busPathIds Bus ids of the route leg.
     * @returns {boolean|Function|null} Truthy when the path authors no State filter, or when both global State readers exist; otherwise falsy.
     */
    _CanRealizeRouteFilters(busPathIds)
    {
        const usesFilters = busStatePathUses(
            this._busStates,
            busPathIds,
            "lowPass",
        ) || busStatePathUses(
            this._busStates,
            busPathIds,
            "highPass",
        );

        return !usesFilters
            || (this._readGlobalStateWeights
                && this._readGlobalStateTransitionBoundaries);
    }

    /**
     * Returns whether every authored user send is provably below Wwise silence.
     *
     * @param {object} owner Catalog Bus or route with `userAuxSends`.
     * @returns {boolean} True when no reflections send exists and every user send is static, unfiltered and at most -96 dB including its silent return.
     */
    _HasOnlySilentUserAuxSends(owner)
    {
        if (!owner
            || !Array.isArray(owner.userAuxSends)
            || owner.reflectionsAuxSend !== undefined)
        {
            return false;
        }
        return owner.userAuxSends.every(send =>
            send
            && send.dynamic === false
            && Number(send.lowPass) === 0
            && Number(send.highPass) === 0
            && Number.isFinite(Number(send.gainDb))
            && this._SilentAuxReturnGainDb(send.targetBusId) !== null
            && Number(send.gainDb)
                + this._SilentAuxReturnGainDb(send.targetBusId)
                <= MIN_AUDIBLE_GAIN_DB);
    }

    /**
     * Proves one static Auxiliary Bus return cannot rise above Wwise's
     * -96 dB silence threshold. Audible, dynamic, or signal-escaping wet paths
     * remain barriers; this is an omission proof rather than aux realization.
     *
     * @param {string|number} targetBusId Auxiliary Bus the send targets.
     * @returns {number|null} The upper bound of the return's gain in dB when it is at most -96 dB, otherwise null; cached per target.
     */
    _SilentAuxReturnGainDb(targetBusId)
    {
        const targetId = String(targetBusId ?? "");

        if (this._silentAuxReturnGains.has(targetId))
        {
            return this._silentAuxReturnGains.get(targetId);
        }
        let gainDb = 0;
        let current = targetId;
        const path = [];
        const active = new Set();
        let valid = Boolean(current);

        while (valid && current)
        {
            if (active.has(current))
            {
                valid = false;
                break;
            }
            active.add(current);
            path.push(current);
            const bus = this._catalog.buses[current];
            const reasons = bus.requiresProcessing;
            const first = path.length === 1;

            if (!bus
                || (first && bus.type !== "auxiliary-bus")
                || (bus.type !== "audio-bus" && bus.type !== "auxiliary-bus")
                || bus.channelConfig.raw !== 0
                || !IsNeutralPositioning(bus.positioning)
                || !IsDisabledHdr(bus.hdr)
                || !Array.isArray(bus.userAuxSends)
                || bus.userAuxSends.length !== 0
                || bus.reflectionsAuxSend !== undefined
                || !Array.isArray(bus.effects)
                || !Array.isArray(reasons)
                || reasons.some(reason => !SILENT_AUX_REASONS.has(reason))
                || bus.busVolumeMayIncrease === true
                || !this._HasOnlyInertBypassedEffects(bus)
                || !this._AccumulateSilentControlUpperBound(
                    current,
                    reasons,
                    value => { gainDb += value; },
                ))
            {
                valid = false;
                break;
            }
            for (const field of [
                "busVolumeDb",
                "makeUpGainDb",
                "outputBusVolumeDb",
            ])
            {
                if (bus[field] === undefined) continue;
                const value = Number(bus[field]);

                if (!Number.isFinite(value))
                {
                    valid = false;
                    break;
                }
                gainDb += value;
            }
            current = bus.parentBusId === undefined
                ? ""
                : String(bus.parentBusId);
        }
        if (valid
            && this._busDuckingController !== null
            && this._busDuckingController.PathHasTarget(path))
        {
            valid = false;
        }
        const result = valid && gainDb <= MIN_AUDIBLE_GAIN_DB
            ? gainDb
            : null;

        this._silentAuxReturnGains.set(targetId, result);
        return result;
    }

    /**
     * Rejects bypassed slots that still carry media, controls, or rendering.
     *
     * @param {object} bus Catalog Bus.
     * @returns {boolean} True when every slot is bypassed, unrendered, and its effect has no media or controls.
     */
    _HasOnlyInertBypassedEffects(bus)
    {
        for (const slot of bus.effects)
        {
            if ((!bus.bypassAllEffects && slot.bypass !== true)
                || slot.rendered !== false)
            {
                return false;
            }
            const effect = this._catalog.effects[slot.effectId];
            const controls = effect.controls;

            if (!Array.isArray(effect.media)
                || effect.media.length !== 0
                || !controls
                || controls.rtpcCount !== 0
                || controls.statePropertyCount !== 0
                || controls.stateGroupCount !== 0
                || controls.propertyValueCount !== 0)
            {
                return false;
            }
        }
        return true;
    }

    /**
     * Adds maximum installed RTPC gain and rejects any control that can amplify.
     *
     * @param {string} busId Bus id.
     * @param {Array<string>} reasons The Bus's processing reasons; `rtpc` and `state` must match the installed catalogs.
     * @param {function(number): void} add Receives each non-Voice-Volume curve's maximum gain in dB.
     * @returns {boolean} False when the reasons disagree with the catalogs or any curve or State can raise the gain.
     */
    _AccumulateSilentControlUpperBound(busId, reasons, add)
    {
        const id = String(busId);
        const curves = this._busRtpcs.get(id) ?? [];
        const groups = this._busStates.get(id) ?? [];
        const hasRtpcs = curves.length > 0;
        const hasStates = groups.length > 0;

        if (reasons.includes("rtpc") !== hasRtpcs
            || reasons.includes("state") !== hasStates)
        {
            return false;
        }
        for (const curve of curves)
        {
            if (!Array.isArray(curve.points) || curve.points.length === 0)
            {
                return false;
            }
            let maximum = -Infinity;

            for (const point of curve.points)
            {
                const raw = Number(point.value);

                if (!Number.isFinite(raw) || raw < -1 || raw > 1)
                {
                    return false;
                }
                maximum = Math.max(maximum, wwiseDbRtpcValueToDb(raw));
            }
            if (!Number.isFinite(maximum) || maximum > 0)
            {
                return false;
            }
            // Voice Volume belongs before the voice's dry/wet split. It may
            // prove non-amplifying here, but it cannot be credited as
            // attenuation on the already-mixed Auxiliary Bus return.
            if (curve.property !== "voice-volume") add(maximum);
        }
        for (const group of groups)
        {
            if (!(group.states instanceof Map)) return false;
            for (const state of new Set(group.states.values()))
            {
                const value = state.gainDb === undefined
                    ? 0
                    : Number(state.gainDb);

                if (!Number.isFinite(value) || value > 0)
                {
                    return false;
                }
            }
        }
        return true;
    }

    /**
     * Lazily realizes and returns one shared physical Bus input.
     *
     * The first call builds the Bus's input gain, effect chain and fader and
     * connects them to its parent Bus input, or to the destination for a
     * root Bus.
     *
     * @param {string|number} busId Bus id.
     * @returns {GainNode} The Bus input.
     */
    _GetBusInput(busId)
    {
        const id = String(busId);
        let realized = this._buses.get(id);

        if (realized)
        {
            return realized.input;
        }
        const bus = this._catalog.buses[id];
        const input = this._context.createGain();
        const effectChain = createBusEffectChain(
            this._context,
            this._busEffects,
            [ id ],
        );
        const busGain = this._BusNeedsFader(id, bus)
            ? this._context.createGain()
            : null;

        realized = {
            input,
            effectNodes: effectChain === null ? [] : effectChain.nodes,
            busGain,
        };
        this._buses.set(id, realized);
        const destination = bus.parentBusId
            ? this._GetBusInput(bus.parentBusId)
            : this._destination;

        const afterEffects = busGain ?? destination;

        input.connect(effectChain === null ? afterEffects : effectChain.input);
        if (effectChain !== null) effectChain.output.connect(afterEffects);
        if (busGain !== null)
        {
            busGain.connect(destination);
            this._ScheduleBusFader(id, busGain.gain);
        }
        return input;
    }

    /**
     * Returns whether one physical Bus needs a non-neutral shared fader.
     *
     * @param {string} busId Bus id.
     * @param {object} bus Catalog Bus.
     * @returns {boolean} True for a non-zero static Bus Volume, a Bus Volume RTPC or a State gain.
     */
    _BusNeedsFader(busId, bus)
    {
        const path = [ String(busId) ];

        return (Number(bus.busVolumeDb) || 0) !== 0
            || busRtpcPathUses(this._busRtpcs, path, "bus-volume")
            || busStatePathUses(this._busStates, path, "gainDb");
    }

    /**
     * Schedules all globally shared gain contributions for one Bus fader.
     *
     * @param {string} busId Bus id.
     * @param {AudioParam} param The fader's gain parameter.
     */
    _ScheduleBusFader(busId, param)
    {
        scheduleSharedBusFader({
            param,
            busId,
            staticGainDb: this._catalog.buses[busId].busVolumeDb,
            context: this._context,
            busRtpcs: this._busRtpcs,
            readGlobalRtpc: this._readGlobalRtpc,
            readGlobalRtpcTransitionBoundaries:
                this._readGlobalRtpcTransitionBoundaries,
            busStates: this._busStates,
            readGlobalStateWeights: this._readGlobalStateWeights,
            readGlobalStateTransitionBoundaries:
                this._readGlobalStateTransitionBoundaries,
        });
    }

    /**
     * Creates the additive LPF/HPF pair for one complete dry or wet leg.
     *
     * Only the filters the path's States author are created; each is
     * scheduled at once.
     *
     * @param {Array<string|number>|null|undefined} busPathIds Bus ids of the leg.
     * @returns {{input: BiquadFilterNode, output: BiquadFilterNode, records: Array<object>}|null} The connected filters and their schedule records, or null when the path authors neither.
     */
    _CreateRouteFilters(busPathIds)
    {
        const path = (busPathIds ?? []).map(String);
        const lowPassFilter = busStatePathUses(
            this._busStates,
            path,
            "lowPass",
        ) ? this._context.createBiquadFilter() : null;
        const highPassFilter = busStatePathUses(
            this._busStates,
            path,
            "highPass",
        ) ? this._context.createBiquadFilter() : null;

        if (!lowPassFilter && !highPassFilter) return null;
        if (lowPassFilter)
        {
            lowPassFilter.type = "lowpass";
            SetParam(lowPassFilter.Q, Math.SQRT1_2);
        }
        if (highPassFilter)
        {
            highPassFilter.type = "highpass";
            SetParam(highPassFilter.Q, Math.SQRT1_2);
        }
        if (lowPassFilter && highPassFilter)
        {
            lowPassFilter.connect(highPassFilter);
        }
        const records = [
            ...(lowPassFilter ? [ {
                node: lowPassFilter,
                busPathIds: path,
                property: "lowPass",
                highPass: false,
            } ] : []),
            ...(highPassFilter ? [ {
                node: highPassFilter,
                busPathIds: path,
                property: "highPass",
                highPass: true,
            } ] : []),
        ];

        for (const record of records) this._ScheduleRouteFilter(record);
        return {
            input: lowPassFilter ?? highPassFilter,
            output: highPassFilter ?? lowPassFilter,
            records,
        };
    }

    /**
     * Schedules one whole-route State LPF or HPF record.
     *
     * @param {{node: BiquadFilterNode, busPathIds: Array<string>, property: string, highPass: boolean}} record Filter record from _CreateRouteFilters.
     */
    _ScheduleRouteFilter(record)
    {
        scheduleSharedBusFilter({
            ...record,
            context: this._context,
            busStates: this._busStates,
            readGlobalStateWeights: this._readGlobalStateWeights,
            readGlobalStateTransitionBoundaries:
                this._readGlobalStateTransitionBoundaries,
        });
    }

    /**
     * Creates one whole-route Bus-target duck gain when the path needs it.
     *
     * @param {Array<string|number>} busPathIds Bus ids of the leg.
     * @returns {{node: GainNode, busPathIds: Array<string>}|null} The scheduled duck gain record, or null without a `bus-volume` duck target on the path.
     */
    _CreateRouteDuckGain(busPathIds)
    {
        if (this._busDuckingController === null
            || !this._busDuckingController.PathHasTarget(busPathIds, "bus-volume"))
        {
            return null;
        }
        const record = {
            node: this._context.createGain(),
            busPathIds: busPathIds.map(String),
        };

        this._ScheduleRouteDuckGain(record);
        return record;
    }

    /**
     * Schedules one whole-route Bus-target duck gain record.
     *
     * @param {{node: GainNode, busPathIds: Array<string>}} record Duck gain record from _CreateRouteDuckGain.
     */
    _ScheduleRouteDuckGain(record)
    {
        scheduleSharedBusDuckGain({
            param: record.node.gain,
            busPathIds: record.busPathIds,
            context: this._context,
            busDuckingController: this._busDuckingController,
        });
    }
}

/** Connects one dry or wet leg of a route: its State filters, then its duck gain, then the Bus input. */
function ConnectRouteLeg(source, filters, duck, busInput)
{
    const afterFilters = duck === null ? busInput : duck.node;

    source.connect(filters === null ? afterFilters : filters.input);
    if (filters !== null) filters.output.connect(afterFilters);
    if (duck !== null) duck.node.connect(busInput);
}

function SetParam(param, value)
{
    if (param && typeof param === "object" && "value" in param)
    {
        param.value = value;
    }
}

function IsNeutralPositioning(value)
{
    return value.flags === (value.overrideParent ? 1 : 0)
        && value.listenerRelative === false
        && value.pannerType === 0
        && value.positionType === 0;
}

function IsDisabledHdr(value)
{
    return value.flags === (value.exponentialRelease ? 2 : 0)
        && value.enabled === false;
}

meta.define("CjsSharedBusMixer")(CjsSharedBusMixer);
