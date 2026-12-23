import { meta } from "#schema";

// CarbonEngineJS original (no Carbon counterpart).
import { CjsBnkFormat } from "#resource/formats/bnk";
import { CjsAudioLibraryBuilderWwiseNodeBaseAncestry } from "./CjsAudioLibraryBuilderWwiseNodeBaseAncestry.js";
import { CjsAudioLibraryBuilderUtils, BUS_RTPC_PROPERTIES, BUS_MAX_NUM_INSTANCES_RTPC_PROPERTY } from "./CjsAudioLibraryBuilderUtils.js";

/** Owns Wwise Bus graph qualification, route interning, and projection. */
export class CjsAudioLibraryBuilderBusGraphConstructionSession
{
    /** The bus catalog given at construction. */
    _buses = null;

    /** The routing candidates collected from the sound and music nodes. */
    _candidates = [];

    /** The parsed effects of the inspected banks, with diagnostics. */
    _effectsResult = null;

    /** The projected buses, by bus id. */
    _graphBuses = {};

    /** The projected effects, by effect id. */
    _graphEffects = {};

    /** The bank inspections given at construction. */
    _inspections = null;

    /** The music nodes' ancestry tracer. */
    _musicAncestry = null;

    /** The music bank inspections given at construction. */
    _musicInspections = null;

    /** The parsed music nodes, with diagnostics. */
    _musicResult = null;

    /** The interned routes of the music nodes. */
    _musicRoutes = {};

    /** The ids of the buses some route reaches. */
    _reachable = new Set();

    /** The interned routes, one per distinct signature. */
    _routes = [];

    /** The sound nodes' ancestry tracer. */
    _sfxAncestry = null;

    /** The parsed sound nodes, with diagnostics. */
    _sfxResult = null;

    /** The interned routes of the sound nodes. */
    _sfxRoutes = {};

    /**
     * Creates one construction session for already parsed Audio Buses.
     *
     * @param {object} options Session inputs.
     * @param {Array<object>} options.inspections Bank inspections that hold the SFX and effect nodes.
     * @param {Array<object>} options.musicInspections Music bank inspections; empty when music is not built.
     * @param {Map<number, object>} options.buses Parsed Audio Buses by id.
     */
    constructor({ inspections, musicInspections, buses })
    {
        this._inspections = inspections;
        this._musicInspections = musicInspections;
        this._buses = buses;
    }

    /**
     * Builds one deterministic plain Bus graph catalog.
     *
     * Parses the sources, collects routed SFX Sounds and Music Tracks,
     * interns their routes, and projects every reachable Bus.
     *
     * @returns {{schemaVersion: number, buses: Object<string, object>, effects: Object<string, object>, routes: Array<object>, sfxRoutes: Object<string, number>, musicRoutes: Object<string, number>}} The catalog; `sfxRoutes` and `musicRoutes` map node ids to indices in `routes`, and `effects` is sorted by id.
     */
    Build()
    {
        this._ParseSources();
        this._CollectCandidates();
        this._InternRoutes();
        this._CollectReachableBuses();
        this._ProjectBuses();

        return {
            schemaVersion: 1,
            buses: this._graphBuses,
            effects: Object.fromEntries(Object.entries(this._graphEffects)
                .sort(([ left ], [ right ]) => Number(left) - Number(right))),
            routes: this._routes,
            sfxRoutes: this._sfxRoutes,
            musicRoutes: this._musicRoutes,
        };
    }

    /**
     * Parses and qualifies every source catalog used by Bus routing.
     *
     * Any failed parse or unsupported bank version throws. Builds the SFX
     * and music NodeBase ancestry tracers.
     */
    _ParseSources()
    {
        this._effectsResult = CjsBnkFormat.wwise.effectNodesFromBanks(
            this._inspections,
        );
        this._sfxResult = CjsBnkFormat.wwise.sfxNodesFromBanks(
            this._inspections,
        );
        this._musicResult = this._musicInspections.length
            ? CjsBnkFormat.wwise.musicNodesFromBanks(this._musicInspections)
            : {
                nodes: new Map(),
                diagnostics: { failed: [] },
            };

        if (this._effectsResult.diagnostics.failed.length
            || this._effectsResult.diagnostics.unsupportedVersions.length
            || this._sfxResult.diagnostics.failed.length
            || this._sfxResult.diagnostics.unsupportedVersions.length
            || this._musicResult.diagnostics.failed.length)
        {
            throw new Error("Audio Bus graph qualification failed");
        }
        this._sfxAncestry = new CjsAudioLibraryBuilderWwiseNodeBaseAncestry(
            id => this._sfxResult.nodeBases.get(id),
        );
        this._musicAncestry = new CjsAudioLibraryBuilderWwiseNodeBaseAncestry(
            id => CjsAudioLibraryBuilderUtils.readMusicNodeBase(this._musicResult.nodes, id),
        );
    }

    /**
     * Collects every routed SFX Sound and Music Track candidate.
     *
     * A node without an authored output Bus along its ancestry is skipped.
     * Each candidate's route merges the Bus routing with its effective aux
     * sends.
     */
    _CollectCandidates()
    {
        for (const [ id, node ] of this._sfxResult.nodes)
        {
            if (node.type !== "sound") continue;
            const routing = CjsAudioLibraryBuilderUtils.createSfxBusRouting(
                this._sfxAncestry,
                id,
                this._buses,
            );

            if (!routing) continue;
            this._candidates.push({
                kind: "sfx",
                nodeId: String(id),
                route: {
                    ...routing,
                    ...CjsAudioLibraryBuilderUtils.createEffectiveNodeAuxRouting(id, this._sfxAncestry),
                },
            });
        }
        for (const [ id, node ] of this._musicResult.nodes)
        {
            if (node.type !== "music-track") continue;
            const routing = CjsAudioLibraryBuilderUtils.createMusicBusRouting(
                this._musicAncestry,
                id,
                this._buses,
            );

            if (!routing) continue;
            this._candidates.push({
                kind: "music",
                nodeId: String(id),
                route: {
                    ...routing,
                    ...CjsAudioLibraryBuilderUtils.createEffectiveNodeAuxRouting(id, this._musicAncestry),
                },
            });
        }
    }

    /**
     * Interns identical routes and assigns stable indices by signature.
     *
     * A route's signature is its JSON text; routes are indexed in sorted
     * signature order, and each node id maps to its route index.
     */
    _InternRoutes()
    {
        const routesBySignature = new Map();

        for (const candidate of this._candidates)
        {
            const signature = JSON.stringify(candidate.route);

            if (!routesBySignature.has(signature))
            {
                routesBySignature.set(signature, candidate.route);
            }
            candidate.signature = signature;
        }
        const signatures = [ ...routesBySignature.keys() ].sort();
        const routeIndices = new Map(signatures.map((signature, index) => [
            signature,
            index,
        ]));

        this._routes = signatures.map(signature =>
            routesBySignature.get(signature));
        for (const candidate of this._candidates.sort((left, right) =>
            Number(left.nodeId) - Number(right.nodeId)))
        {
            const target = candidate.kind === "sfx"
                ? this._sfxRoutes
                : this._musicRoutes;

            target[candidate.nodeId] = routeIndices.get(candidate.signature);
        }
    }

    /**
     * Finds the complete parent and auxiliary Bus closure for every route.
     *
     * Follows each Bus's parent and aux targets; a reference to a Bus that
     * is not in the catalog throws.
     */
    _CollectReachableBuses()
    {
        const pending = this._routes.flatMap(route => [
            ...route.busPathIds,
            ...(route.userAuxSends ?? []).map(send => send.targetBusId),
            route.reflectionsAuxSend ? route.reflectionsAuxSend.targetBusId : 0,
        ].filter(Boolean).map(Number));

        while (pending.length)
        {
            const busId = Number(pending.pop()) >>> 0;

            if (!busId || this._reachable.has(busId)) continue;
            const bus = this._buses.get(busId);

            if (!bus)
            {
                throw new Error(
                    `Audio Bus graph references missing bus ${busId}`,
                );
            }
            this._reachable.add(busId);
            const busAux = CreateAuthoredAuxRouting(
                bus,
                `Audio Bus ${busId}`,
            );

            pending.push(
                Number(bus.overrideBusId) >>> 0,
                ...(busAux.userAuxSends ?? [])
                    .map(send => Number(send.targetBusId)),
                busAux.reflectionsAuxSend ? Number(busAux.reflectionsAuxSend.targetBusId) : 0,
            );
        }
    }

    /**
     * Projects every reachable Bus and its qualified effect slots.
     *
     * Buses are written in ascending id order, each with its parent, channel
     * config, sorted properties, positioning, HDR, gains, aux sends, effect
     * slots and processing reasons.
     */
    _ProjectBuses()
    {
        for (const busId of [ ...this._reachable ]
            .sort((left, right) => left - right))
        {
            const bus = this._buses.get(busId);
            const aux = CreateAuthoredAuxRouting(
                bus,
                `Audio Bus ${busId}`,
            );
            const slots = this._ProjectEffectSlots(busId, bus);

            this._graphBuses[String(busId)] = {
                type: bus.type,
                ...(Number(bus.overrideBusId) >>> 0
                    ? {
                        parentBusId: String(
                            Number(bus.overrideBusId) >>> 0,
                        ),
                    }
                    : {}),
                channelConfig: { ...bus.channelConfig },
                properties: bus.properties
                    .map(property => ({
                        id: Number(property.id),
                        rawValue: Number(property.rawValue) >>> 0,
                    }))
                    .sort((left, right) => left.id - right.id),
                positioning: {
                    flags: bus.positioning.flags,
                    overrideParent: bus.positioning.overrideParent,
                    listenerRelative: bus.positioning.listenerRelative,
                    pannerType: bus.positioning.pannerType,
                    positionType: bus.positioning.positionType,
                },
                hdr: {
                    flags: bus.hdr.flags,
                    enabled: bus.hdr.enabled,
                    exponentialRelease: bus.hdr.exponentialRelease,
                },
                auxFlags: bus.aux.flags,
                bypassAllEffects: Boolean(bus.fx.bypassAll),
                ...(bus.busVolume === null || bus.busVolume === undefined
                    ? {}
                    : { busVolumeDb: Number(bus.busVolume) }),
                ...(bus.makeUpGain === null || bus.makeUpGain === undefined
                    ? {}
                    : { makeUpGainDb: Number(bus.makeUpGain) }),
                ...(bus.outputBusVolume === null
                    || bus.outputBusVolume === undefined
                    ? {}
                    : { outputBusVolumeDb: Number(bus.outputBusVolume) }),
                ...aux,
                effects: slots,
                requiresProcessing: this._CreateProcessingReasons(
                    bus,
                    aux,
                    slots,
                ),
            };
        }
    }

    /**
     * Projects and registers one Bus's ordered effect slots.
     *
     * Each slot's effect is added to the graph's effect table. Unknown slot
     * flags, a missing effect or a mismatched ShareSet flag throws.
     *
     * @param {number} busId Bus id quoted in errors.
     * @param {object} bus Parsed Bus with `fx.slots`.
     * @returns {Array<{slotIndex: number, effectId: string, bypass: boolean, shareSet: boolean, rendered: boolean}>} The slots in index order.
     */
    _ProjectEffectSlots(busId, bus)
    {
        return [ ...bus.fx.slots ]
            .sort((left, right) => left.index - right.index)
            .map(slot =>
            {
                if ((Number(slot.flags) & ~0x07) !== 0)
                {
                    throw new Error(
                        `Audio Bus ${busId} effect ${slot.fxId}`
                        + " has unsupported slot flags",
                    );
                }
                const effect = this._effectsResult.effects.get(slot.fxId);

                if (!effect)
                {
                    throw new Error(
                        `Audio Bus ${busId} effect ${slot.fxId} is missing`,
                    );
                }
                const expectsShareSet = effect.type === "effect-share-set";

                if (slot.shareSet !== expectsShareSet)
                {
                    throw new Error(
                        `Audio Bus ${busId} effect ${slot.fxId}`
                        + " has a mismatched ShareSet flag",
                    );
                }
                this._graphEffects[String(effect.id)] =
                    CjsAudioLibraryBuilderUtils.createPortableEffect(effect);
                return {
                    slotIndex: Number(slot.index),
                    effectId: String(effect.id),
                    bypass: Boolean(slot.bypass),
                    shareSet: Boolean(slot.shareSet),
                    rendered: Boolean(slot.rendered),
                };
            });
    }

    /**
     * Classifies which authored Bus features require runtime processing.
     *
     * @param {object} bus Parsed Bus.
     * @param {{userAuxSends?: Array<object>, reflectionsAuxSend?: object}} aux The Bus's authored aux routing.
     * @param {Array<{bypass: boolean}>} slots The Bus's projected effect slots.
     * @returns {Array<string>} Sorted reasons, drawn from `auxiliary-bus`, `aux-sends`, `dynamic-aux`, `effects`, `positioning`, `hdr`, `rtpc`, `voice-limits`, `unsupported-rtpc`, `state` and `ducking`.
     */
    _CreateProcessingReasons(bus, aux, slots)
    {
        const reasons = [];

        if (bus.type === "auxiliary-bus") reasons.push("auxiliary-bus");
        const userAuxSends = aux.userAuxSends ?? [];

        if (userAuxSends.length || aux.reflectionsAuxSend)
        {
            reasons.push("aux-sends");
        }
        if (userAuxSends.some(send => send.dynamic)
            || (aux.reflectionsAuxSend && aux.reflectionsAuxSend.dynamic))
        {
            reasons.push("dynamic-aux");
        }
        if (!bus.fx.bypassAll && slots.some(slot => !slot.bypass))
        {
            reasons.push("effects");
        }
        if (bus.positioning.listenerRelative) reasons.push("positioning");
        if (bus.hdr.enabled) reasons.push("hdr");
        if (bus.rtpcs.length)
        {
            const parameterIds = bus.rtpcs.map(rtpc =>
                Number(rtpc.parameterId));

            if (parameterIds.some(id => BUS_RTPC_PROPERTIES.has(id)))
            {
                reasons.push("rtpc");
            }
            if (parameterIds.includes(BUS_MAX_NUM_INSTANCES_RTPC_PROPERTY))
            {
                reasons.push("voice-limits");
            }
            if (parameterIds.some(id =>
                !BUS_RTPC_PROPERTIES.has(id)
                    && id !== BUS_MAX_NUM_INSTANCES_RTPC_PROPERTY))
            {
                reasons.push("unsupported-rtpc");
            }
        }
        if (bus.state.properties.length || bus.state.groups.length)
        {
            reasons.push("state");
        }
        if (bus.ducks.length) reasons.push("ducking");

        return reasons.sort();
    }
}

function CreateAuthoredAuxRouting(value, label)
{
    const root = (Number(value.overrideBusId) >>> 0) === 0;
    const result = {
        ...(value.aux.overrideUserAux || root
            ? { userAuxSends: CjsAudioLibraryBuilderUtils.createAuxSends(value, label) }
            : {}),
        ...(value.aux.overrideReflectionsAux || root
            ? {
                reflectionsAuxSend: CjsAudioLibraryBuilderUtils.createReflectionsAuxSend(value, label),
            }
            : {}),
    };

    return result;
}

meta.define("CjsAudioLibraryBuilderBusGraphConstructionSession")(CjsAudioLibraryBuilderBusGraphConstructionSession);
