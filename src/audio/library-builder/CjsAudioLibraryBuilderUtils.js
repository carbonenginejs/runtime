import { meta } from "#schema";

// CarbonEngineJS original (no Carbon counterpart).
import { parseStaticParametricEqBytes } from "../internal/busEffects.js";

export const SFX_PLAY_ACTION = 0x0403;

export const SFX_PLAY_EVENT_ACTION = 0x2103;

export const SFX_STOP_ACTION_FAMILY = 0x01;

export const SFX_PAUSE_ACTION_FAMILY = 0x02;

export const SFX_RESUME_ACTION_FAMILY = 0x03;

export const SFX_SET_VOICE_PITCH_ACTION_FAMILY = 0x08;

export const SFX_RESET_VOICE_PITCH_ACTION_FAMILY = 0x09;

export const SFX_SET_VOICE_VOLUME_ACTION_FAMILY = 0x0a;

export const SFX_RESET_VOICE_VOLUME_ACTION_FAMILY = 0x0b;

export const SFX_SET_BUS_VOLUME_ACTION_FAMILY = 0x0c;

export const SFX_RESET_BUS_VOLUME_ACTION_FAMILY = 0x0d;

export const SFX_SET_VOICE_LOW_PASS_ACTION_FAMILY = 0x0e;

export const SFX_RESET_VOICE_LOW_PASS_ACTION_FAMILY = 0x0f;

export const SFX_SET_STATE_ACTION_FAMILY = 0x12;

export const SFX_SET_GAME_PARAMETER_ACTION_FAMILY = 0x13;

export const SFX_RESET_GAME_PARAMETER_ACTION_FAMILY = 0x14;

export const SFX_SET_SWITCH_ACTION_FAMILY = 0x19;

export const SFX_SET_VOICE_HIGH_PASS_ACTION_FAMILY = 0x20;

export const SFX_RESET_VOICE_HIGH_PASS_ACTION_FAMILY = 0x30;

export const SFX_VOICE_FILTER_ACTION_FORMS = new Map([
    [ 0x02, { scope: "global", mode: "element" } ],
    [ 0x03, { scope: "game-object", mode: "element" } ],
    [ 0x04, { scope: "global", mode: "all" } ],
    [ 0x05, { scope: "game-object", mode: "all" } ],
    [ 0x08, { scope: "global", mode: "all-except" } ],
    [ 0x09, { scope: "game-object", mode: "all-except" } ],
]);

export const SFX_BUS_VOLUME_ACTION_FORMS = new Map([
    [ 0x0c02, { setting: true, scope: "global", mode: "element" } ],
    [ 0x0c03, { setting: true, scope: "game-object", mode: "element" } ],
    [ 0x0d02, { setting: false, scope: "global", mode: "element" } ],
    [ 0x0d03, { setting: false, scope: "game-object", mode: "element" } ],
    [ 0x0d04, { setting: false, scope: "global", mode: "all" } ],
    [ 0x0d08, { setting: false, scope: "global", mode: "all-except" } ],
]);

export const SFX_UNSUPPORTED_PLAY_ACTIONS = new Set([ 0x0503 ]);

export const SFX_VOLUME_PROPERTY = 0;

export const SFX_PITCH_PROPERTY = 1;

export const SFX_LOW_PASS_PROPERTY = 2;

export const SFX_HIGH_PASS_PROPERTY = 3;

export const BUS_VOLUME_RTPC_PROPERTY = 4;

// Wwise v150 AkPropID::MaxNumInstances. This is scheduling policy, not DSP.
export const BUS_MAX_NUM_INSTANCES_RTPC_PROPERTY = 53;

export const BUS_RTPC_PROPERTIES = new Map([
    [ SFX_VOLUME_PROPERTY, "voice-volume" ],
    [ BUS_VOLUME_RTPC_PROPERTY, "bus-volume" ],
]);

export const SFX_INITIAL_DELAY_PROPERTY = 34;

export const WWISE_PRIORITY_PROPERTY = 0x06;

export const WWISE_OUTPUT_BUS_VOLUME_PROPERTY = 0x0d;

export const WWISE_USER_AUX_VOLUME_PROPERTY = 0x08;

export const WWISE_USER_AUX_LOW_PASS_PROPERTY = 0x10;

export const WWISE_USER_AUX_HIGH_PASS_PROPERTY = 0x14;

export const WWISE_REFLECTIONS_VOLUME_PROPERTY = 0x1a;

export const WWISE_SILENCE_SOURCE_PLUGIN_ID = 0x00650002;

export const SFX_ADDITIVE_ACCUMULATION = 2;

export const WWISE_EXCLUSIVE_ACCUMULATION = 1;

export const WWISE_FILTERING_OVER_TIME_RAMP = 2;

export const SFX_FILTER_ACCUMULATION = 6;

export const SFX_IMMEDIATE_STATE_SYNC = 0;

/** Shared conversion and validation helpers for audio-library construction. */
export class CjsAudioLibraryBuilderUtils
{
    /**
     * Validates and reads the authored delay for a scheduled setter action.
     *
     * Throws when the action carries a random range, probability, transition
     * or any property other than the delay, or when its delay fields disagree
     * with the action's type, family, target or name.
     *
     * @param {object} details Parsed action details: delay, ranges, properties and identity fields.
     * @param {object} expected Identity the details must match.
     * @param {number|string} expected.actionID Action id quoted in errors.
     * @param {number} expected.actionType Expected Wwise action type.
     * @param {number} expected.family Expected action family; SFX_SET_SWITCH_ACTION_FAMILY expects `set-switch`, any other `set-state`.
     * @param {number|string} expected.targetID Expected target id.
     * @param {string} expected.label Action description quoted in errors.
     * @returns {number|undefined} The delay in milliseconds, or undefined when none is authored.
     */
    static readExactSetterDelay(details, {
        actionID,
        actionType,
        family,
        targetID,
        label,
    })
    {
        const properties = details.properties;
        const ranges = details.ranges;
        const delayDefined = details.delayTimeMs !== undefined;
        const expectedName = family === SFX_SET_SWITCH_ACTION_FAMILY
            ? "set-switch"
            : "set-state";
        const unsupported = details.delayRangeMs !== undefined
            || details.probability !== undefined
            || details.transitionTimeMs !== undefined
            || details.transitionRangeMs !== undefined
            || (ranges !== undefined
                && (!Array.isArray(ranges) || ranges.length !== 0))
            || (properties !== undefined && !Array.isArray(properties))
            || (Array.isArray(properties)
                && properties.some(property => Number(property.id) !== 0x39));

        if (unsupported)
        {
            throw new Error(`unsupported scheduled ${label} ${actionID}`);
        }
        if (!delayDefined)
        {
            if (properties !== undefined && properties.length)
            {
                throw new Error(`incomplete scheduled ${label} ${actionID}`);
            }
            return undefined;
        }

        const delayMs = Number(details.delayTimeMs);

        if (!Number.isFinite(delayMs) || delayMs < 0
            || properties === undefined
            || properties.length !== 1
            || Number(properties[0].value) !== delayMs
            || Number(properties[0].rawValue) !== delayMs
            || (Number(details.actionType) >>> 0)
                !== (Number(actionType) >>> 0)
            || details.actionName !== expectedName
            || Number(details.actionFamily) !== family
            || details.groupId === undefined
            || details.valueId === undefined
            || details.targetId === undefined
            || targetID === undefined
            || (Number(details.targetId) >>> 0)
                !== (Number(targetID) >>> 0))
        {
            throw new Error(`invalid scheduled ${label} ${actionID}`);
        }

        return delayMs;
    }

    /**
     * Projects an authored playback-control action with its existing scope and timing.
     *
     * Throws for a Bus target or exception, an unknown mode or scope, an
     * element action without a target, or action flags other than 7 for
     * pause and 6 otherwise.
     *
     * @param {object} action Parsed action; its details are `action.action` when present, otherwise the action itself.
     * @param {string} kind `stop`, `pause` or `resume`.
     * @returns {object} Portable action with `kind`, `targetId`, `targetFlags`, `scope`, `mode`, `curve`, `actionFlags`, `exceptions` and any authored delay, transition and probability fields.
     */
    static readSfxPlaybackControlAction(action, kind)
    {
        const details = action.action ?? action;
        const actionType = Number(action.actionType) >>> 0;
        const targetFlags = Number(details.targetFlags ?? 0);
        const actionFlags = Number(
            details.actionFlags ?? (kind === "pause" ? 7 : 6),
        );
        const mode = details.actionMode ?? CjsAudioLibraryBuilderUtils.sfxActionMode(actionType & 0xff);
        const scope = details.actionScope ?? CjsAudioLibraryBuilderUtils.sfxActionScope(actionType & 0xff);
        const targetId = Number(
            details.targetId ?? action.targetId,
        ) >>> 0;
        const exceptions = Array.isArray(details.exceptions)
            ? details.exceptions
            : [];

        const label = kind === "stop"
            ? "Stop"
            : kind === "pause"
                ? "Pause"
                : "Resume";

        if (details.targetIsBus || (targetFlags & 0x01))
        {
            throw new Error(`bus ${label} action ${action.id}`);
        }
        if (mode !== "element"
            && mode !== "all"
            && mode !== "all-except")
        {
            throw new Error(`unsupported ${label} mode ${mode}`);
        }
        if (scope !== "game-object" && scope !== "global")
        {
            throw new Error(`unsupported ${label} scope ${scope}`);
        }
        if (mode === "element" && targetId === 0)
        {
            throw new Error(`empty ${label} target ${action.id}`);
        }
        const expectedActionFlags = kind === "pause" ? 7 : 6;

        if (actionFlags !== expectedActionFlags)
        {
            throw new Error(
                `unsupported ${label} action flags ${actionFlags}`,
            );
        }

        const normalizedExceptions = exceptions.map(exception =>
        {
            const exceptionFlags = Number(exception.targetFlags ?? 0);

            if (exception.targetIsBus || (exceptionFlags & 0x01))
            {
                throw new Error(`bus ${label} exception ${action.id}`);
            }

            return {
                targetId: String(Number(exception.targetId) >>> 0),
                targetFlags: exceptionFlags,
            };
        });
        const result = {
            kind,
            targetId: String(targetId),
            targetFlags,
            scope,
            mode,
            curve: Number(details.fadeCurve ?? 4),
            actionFlags,
            exceptions: normalizedExceptions,
        };

        if (details.delayTimeMs !== undefined)
        {
            result.delayMs = Number(details.delayTimeMs);
        }
        if (details.delayRangeMs !== undefined)
        {
            result.delayRangeMs = {
                min: Number(details.delayRangeMs.min),
                max: Number(details.delayRangeMs.max),
            };
        }
        if (details.transitionTimeMs !== undefined)
        {
            result.transitionMs = Number(details.transitionTimeMs);
        }
        if (details.transitionRangeMs !== undefined)
        {
            result.transitionRangeMs = {
                min: Number(details.transitionRangeMs.min),
                max: Number(details.transitionRangeMs.max),
            };
        }
        if (details.probability !== undefined)
        {
            result.probability = Number(details.probability);
        }

        return result;
    }

    /**
     * Decodes the element, all, or all-except action mode.
     *
     * @param {number} value Low byte of the action type.
     * @returns {string} `element`, `all`, `all-except`, or `unknown`.
     */
    static sfxActionMode(value)
    {
        if (value === 0x02 || value === 0x03) return "element";
        if (value === 0x04 || value === 0x05) return "all";
        if (value === 0x08 || value === 0x09) return "all-except";
        return "unknown";
    }

    /**
     * Decodes whether an action addresses global or game-object state.
     *
     * @param {number} value Low byte of the action type.
     * @returns {string} `global`, `game-object`, or `unknown`.
     */
    static sfxActionScope(value)
    {
        if (value === 0x02 || value === 0x04 || value === 0x08)
        {
            return "global";
        }
        if (value === 0x03 || value === 0x05 || value === 0x09)
        {
            return "game-object";
        }
        return "unknown";
    }

    /**
     * Resolves inherited user and reflection auxiliary sends along NodeBase ancestry.
     *
     * Each kind of send comes from the nearest node that overrides it, or from
     * the root. A cycle met before both are resolved throws.
     *
     * @param {number|string} rawId Start node id.
     * @param {CjsAudioLibraryBuilderWwiseNodeBaseAncestry} ancestry NodeBase ancestry tracer.
     * @returns {{userAuxSends?: Array<object>, reflectionsAuxSend?: object}} The non-empty user sends and the reflections send, each only when present.
     */
    static createEffectiveNodeAuxRouting(rawId, ancestry)
    {
        let userAuxSends;
        let reflectionsAuxSend;
        let userResolved = false;
        let reflectionsResolved = false;
        const trace = ancestry.Trace(rawId);

        for (const { id, nodeBase, parentId } of trace.entries)
        {
            const root = parentId === 0;

            // wwiser's AkAuxList applies a root object's authored list even when
            // the override bit is clear: there is no parent to inherit from. Only
            // a non-root child with override=0 defers to its parent.
            if (!userResolved && (nodeBase.aux.overrideUserAux || root))
            {
                userAuxSends = CjsAudioLibraryBuilderUtils.createAuxSends(nodeBase, `Wwise NodeBase ${id}`);
                userResolved = true;
            }
            if (!reflectionsResolved
                && (nodeBase.aux.overrideReflectionsAux || root))
            {
                reflectionsAuxSend = CjsAudioLibraryBuilderUtils.createReflectionsAuxSend(
                    nodeBase,
                    `Wwise NodeBase ${id}`,
                );
                reflectionsResolved = true;
            }
            if (userResolved && reflectionsResolved) break;
        }
        if ((!userResolved || !reflectionsResolved)
            && trace.terminal === "cycle")
        {
            throw new Error(
                `Wwise NodeBase aux ancestry cycle at ${trace.terminalId}`,
            );
        }

        return {
            ...(userAuxSends !== undefined && userAuxSends.length ? { userAuxSends } : {}),
            ...(reflectionsAuxSend ? { reflectionsAuxSend } : {}),
        };
    }

    /**
     * Projects authored auxiliary slots and their dynamic-control flags.
     *
     * @param {object} value Parsed NodeBase with `aux`, `properties`, `ranges`, `rtpcs` and `state`.
     * @param {string} label Owner description quoted in property errors.
     * @returns {Array<{slotIndex: number, targetBusId: string, gainDb: number, lowPass: number, highPass: number, dynamic: boolean}>} One entry per slot (0 to 3) with a target Bus; empty when the node has no aux.
     */
    static createAuxSends(value, label)
    {
        if (!value.aux.hasAux) return [];
        const result = [];

        for (let slotIndex = 0; slotIndex < 4; slotIndex++)
        {
            const targetBusId = Number(value.aux.auxIds[slotIndex]) >>> 0;

            if (!targetBusId) continue;
            result.push({
                slotIndex,
                targetBusId: String(targetBusId),
                gainDb: CjsAudioLibraryBuilderUtils.readAuxProperty(
                    value.properties,
                    WWISE_USER_AUX_VOLUME_PROPERTY + slotIndex,
                    0,
                    `${label} User Aux Send ${slotIndex} Volume`,
                ),
                lowPass: CjsAudioLibraryBuilderUtils.readAuxProperty(
                    value.properties,
                    WWISE_USER_AUX_LOW_PASS_PROPERTY + slotIndex,
                    0,
                    `${label} User Aux Send ${slotIndex} LPF`,
                    0,
                    100,
                ),
                highPass: CjsAudioLibraryBuilderUtils.readAuxProperty(
                    value.properties,
                    WWISE_USER_AUX_HIGH_PASS_PROPERTY + slotIndex,
                    0,
                    `${label} User Aux Send ${slotIndex} HPF`,
                    0,
                    100,
                ),
                dynamic: CjsAudioLibraryBuilderUtils.auxSlotHasDynamicControls(value, slotIndex),
            });
        }
        return result;
    }

    /**
     * Projects one authored reflections auxiliary send when it has a target.
     *
     * @param {object} value Parsed NodeBase with `aux`, `properties`, `ranges`, `rtpcs` and `state`.
     * @param {string} label Owner description quoted in property errors.
     * @returns {{targetBusId: string, gainDb: number, dynamic: boolean}|undefined} The send, or undefined when no reflections Bus is set.
     */
    static createReflectionsAuxSend(value, label)
    {
        const targetBusId = Number(value.aux.reflectionsAuxBusId) >>> 0;

        if (!targetBusId) return undefined;
        return {
            targetBusId: String(targetBusId),
            gainDb: CjsAudioLibraryBuilderUtils.readAuxProperty(
                value.properties,
                WWISE_REFLECTIONS_VOLUME_PROPERTY,
                0,
                `${label} Reflections Volume`,
            ),
            dynamic: CjsAudioLibraryBuilderUtils.reflectionsHaveDynamicControls(value),
        };
    }

    /**
     * Reports range, RTPC, or state controls affecting one auxiliary slot.
     *
     * @param {object} value Parsed NodeBase with `ranges`, `rtpcs` and `state.properties`.
     * @param {number} slotIndex Aux slot, 0 to 3.
     * @returns {boolean} True when any control targets the slot's volume, low-pass or high-pass.
     */
    static auxSlotHasDynamicControls(value, slotIndex)
    {
        const propertyIds = new Set([
            0x08 + slotIndex,
            0x10 + slotIndex,
            0x14 + slotIndex,
        ]);
        const parameterIds = new Set([
            0x27 + slotIndex,
            0x30 + slotIndex,
            0x34 + slotIndex,
        ]);

        return (value.ranges ?? []).some(range => propertyIds.has(Number(range.id)))
            || value.rtpcs.some(control =>
                parameterIds.has(Number(control.parameterId)))
            || value.state.properties.some(property =>
                propertyIds.has(Number(property.propertyId)));
    }

    /**
     * Reports range, RTPC, or state controls affecting reflection volume.
     *
     * @param {object} value Parsed NodeBase with `ranges`, `rtpcs` and `state.properties`.
     * @returns {boolean} True when any control targets the reflections volume.
     */
    static reflectionsHaveDynamicControls(value)
    {
        return (value.ranges ?? []).some(range => Number(range.id) === 0x1a)
            || value.rtpcs.some(control =>
                Number(control.parameterId) === 0x2f)
            || value.state.properties.some(property =>
                Number(property.propertyId) === 0x1a);
    }

    /**
     * Reads one bounded auxiliary property, rejecting duplicate or invalid values.
     *
     * @param {Array<{id: number, floatValue: number}>|undefined} properties Parsed NodeBase properties.
     * @param {number} propertyId Property id to read.
     * @param {number} fallback Value returned when the property is absent.
     * @param {string} label Property description quoted in errors.
     * @param {number} [minimum=-200] Lowest accepted value.
     * @param {number} [maximum=200] Highest accepted value.
     * @returns {number} The property's float value, or `fallback`.
     */
    static readAuxProperty(
        properties,
        propertyId,
        fallback,
        label,
        minimum = -200,
        maximum = 200,
    )
    {
        const matches = (properties ?? []).filter(property =>
            Number(property.id) === propertyId);

        if (matches.length > 1) throw new Error(`${label} is duplicated`);
        if (!matches.length) return fallback;
        const value = Number(matches[0].floatValue);

        if (!Number.isFinite(value) || value < minimum || value > maximum)
        {
            throw new Error(`${label} is invalid`);
        }
        return value;
    }

    /**
     * Projects portable effect metadata and its encoded parameter bytes.
     *
     * @param {object} effect Parsed Wwise effect.
     * @returns {object} Plugin identity, Base64 parameter block and its byte length, media sorted by index, control counts and bank version.
     */
    static createPortableEffect(effect)
    {
        const parameterBlock = effect.parameterBlock ?? new Uint8Array();

        return {
            type: effect.type,
            pluginId: Number(effect.pluginId) >>> 0,
            pluginType: Number(effect.pluginType),
            companyId: Number(effect.companyId),
            pluginClassId: Number(effect.pluginClassId),
            parameterByteLength: parameterBlock.byteLength,
            parametersBase64: CjsAudioLibraryBuilderUtils.bytesToBase64(parameterBlock),
            media: [ ...effect.media ]
                .map(media => ({
                    index: Number(media.index),
                    sourceId: String(Number(media.sourceId) >>> 0),
                }))
                .sort((left, right) => left.index - right.index),
            controls: {
                rtpcCount: effect.rtpcs.length,
                statePropertyCount: effect.state.properties.length,
                stateGroupCount: effect.state.groups.length,
                propertyValueCount: effect.propertyValues.length,
            },
            bankVersion: effect.bankVersion,
        };
    }

    /**
     * Encodes the supplied bytes with the standard Base64 alphabet and padding.
     *
     * @param {Uint8Array} bytes Bytes to encode.
     * @returns {string} Base64 text.
     */
    static bytesToBase64(bytes)
    {
        const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        let result = "";

        for (let at = 0; at < bytes.byteLength; at += 3)
        {
            const first = bytes[at];
            const hasSecond = at + 1 < bytes.byteLength;
            const hasThird = at + 2 < bytes.byteLength;
            const second = hasSecond ? bytes[at + 1] : 0;
            const third = hasThird ? bytes[at + 2] : 0;
            const value = (first << 16) | (second << 8) | third;

            result += alphabet[(value >>> 18) & 0x3f];
            result += alphabet[(value >>> 12) & 0x3f];
            result += hasSecond ? alphabet[(value >>> 6) & 0x3f] : "=";
            result += hasThird ? alphabet[value & 0x3f] : "=";
        }
        return result;
    }

    /**
     * Returns whether an effect's parameter block alone decides how it sounds:
     * it has no media, and no RTPC, State or property value changes a parameter.
     *
     * @param {object} effect Parsed Wwise effect.
     * @returns {boolean} True when the effect is static.
     */
    static isStaticEffect(effect)
    {
        return effect.media.length === 0
            && effect.rtpcs.length === 0
            && effect.state.properties.length === 0
            && effect.state.groups.length === 0
            && effect.propertyValues.length === 0;
    }

    /**
     * Rejects dynamic EQ controls and parses the authored static parameter block.
     *
     * @param {string} ownerLabel Owner description quoted in errors.
     * @param {{index: number}} slot Effect slot.
     * @param {object} effect Parsed Wwise Parametric EQ effect.
     * @param {object} [options={}] Parse options.
     * @param {boolean} [options.allowIndependentLfe=false] Accept a block whose process-LFE flag is 0.
     * @returns {object} Decoded EQ from parseStaticParametricEqBytes: `effectId`, `slotIndex`, `type`, enabled `bands`, `outputGainDb` and `processLfe`.
     */
    static parseStaticParametricEq(
        ownerLabel,
        slot,
        effect,
        { allowIndependentLfe = false } = {},
    )
    {
        if (!CjsAudioLibraryBuilderUtils.isStaticEffect(effect))
        {
            throw new Error(
                `Wwise Parametric EQ ${effect.id} on ${ownerLabel} is not static`,
            );
        }
        return parseStaticParametricEqBytes(effect.parameterBlock, {
            effectId: effect.id,
            slotIndex: slot.index,
            label: `Wwise Parametric EQ ${effect.id} on ${ownerLabel}`,
            allowIndependentLfe,
        });
    }

    /**
     * Resolves the first authored output bus along SFX ancestry.
     *
     * @param {CjsAudioLibraryBuilderWwiseNodeBaseAncestry} ancestry NodeBase ancestry tracer.
     * @param {number|string} rawID Start node id.
     * @param {Map<number, object>|*} buses Parsed Buses by id; anything that is not a Map gives a one-Bus path.
     * @returns {object|null} Routing from createBusRouting for the nearest node with an override Bus, or null when none has one.
     */
    static createSfxBusRouting(ancestry, rawID, buses)
    {
        for (const { id, nodeBase } of ancestry.Trace(rawID).entries)
        {
            const outputBusId = Number(nodeBase.overrideBusId) >>> 0;

            if (outputBusId)
            {
                return CjsAudioLibraryBuilderUtils.createBusRouting(
                    outputBusId,
                    buses,
                    CjsAudioLibraryBuilderUtils.readOutputBusVolume(nodeBase, id),
                );
            }
        }
        return null;
    }

    /**
     * Returns a parsed music node's NodeBase, or undefined for an id outside the music banks.
     *
     * @param {Map<number, object>} nodes Parsed music nodes by id.
     * @param {number} id Node id.
     * @returns {object|undefined} The node's `nodeBase`, or undefined.
     */
    static readMusicNodeBase(nodes, id)
    {
        const node = nodes.get(id);

        return node === undefined ? undefined : node.nodeBase;
    }

    /**
     * Resolves the first authored output bus along music ancestry.
     *
     * @param {CjsAudioLibraryBuilderWwiseNodeBaseAncestry} ancestry NodeBase ancestry tracer.
     * @param {number|string} rawID Start node id.
     * @param {Map<number, object>|*} buses Parsed Buses by id; anything that is not a Map gives a one-Bus path.
     * @returns {object|null} Routing from createBusRouting for the nearest node with an override Bus, or null when none has one.
     */
    static createMusicBusRouting(ancestry, rawID, buses)
    {
        for (const { id, nodeBase } of ancestry.Trace(rawID).entries)
        {
            const outputBusId = Number(nodeBase.overrideBusId) >>> 0;

            if (outputBusId)
            {
                return CjsAudioLibraryBuilderUtils.createBusRouting(
                    outputBusId,
                    buses,
                    CjsAudioLibraryBuilderUtils.readOutputBusVolume(nodeBase, id),
                );
            }
        }
        return null;
    }

    /**
     * Reads a unique finite authored Output Bus Volume property.
     *
     * @param {object} nodeBase Parsed NodeBase with `properties`.
     * @param {number} nodeID Node id quoted in errors.
     * @returns {number|undefined} The volume in dB, or undefined when it is not authored.
     */
    static readOutputBusVolume(nodeBase, nodeID)
    {
        const properties = (nodeBase.properties ?? []).filter(property =>
            Number(property.id) === WWISE_OUTPUT_BUS_VOLUME_PROPERTY);

        if (properties.length > 1)
        {
            throw new Error(
                `Wwise NodeBase ${nodeID} has duplicate Output Bus Volume properties`,
            );
        }
        if (!properties.length)
        {
            return undefined;
        }

        const value = Number(properties[0].floatValue);

        if (!Number.isFinite(value))
        {
            throw new Error(
                `Wwise NodeBase ${nodeID} has invalid Output Bus Volume`,
            );
        }
        return value;
    }

    /**
     * Builds the retained output-bus routing projection and authored gain fields.
     *
     * With a Bus Map, the path walks each Bus's `overrideBusId` to the root,
     * summing Bus Volume and Make-Up Gain; a cycle or missing Bus throws.
     * Zero gains are left out of the result.
     *
     * @param {number|string} rawOutputBusId Output Bus id.
     * @param {Map<number, object>|*} buses Parsed Buses by id; anything that is not a Map gives a one-Bus path.
     * @param {number} [authoredOutputBusVolumeDb=undefined] Authored Output Bus Volume in dB; must be finite when given.
     * @returns {{outputBusId: string, busPathIds: Array<string>, authoredBusVolumeDb?: number, authoredBusMakeUpGainDb?: number, authoredOutputBusVolumeDb?: number}} The routing.
     */
    static createBusRouting(
        rawOutputBusId,
        buses,
        authoredOutputBusVolumeDb = undefined,
    )
    {
        const outputBusId = String(Number(rawOutputBusId) >>> 0);

        if (authoredOutputBusVolumeDb !== undefined
            && !Number.isFinite(Number(authoredOutputBusVolumeDb)))
        {
            throw new Error("Wwise Output Bus Volume must be finite");
        }
        const outputBusVolumeDb = Number(authoredOutputBusVolumeDb) || 0;

        if (!(buses instanceof Map))
        {
            return {
                outputBusId,
                busPathIds: [ outputBusId ],
                ...(outputBusVolumeDb === 0
                    ? {}
                    : { authoredOutputBusVolumeDb: outputBusVolumeDb }),
            };
        }

        const busPathIds = [];
        const active = new Set();
        let current = Number(rawOutputBusId) >>> 0;
        let authoredBusVolumeDb = 0;
        let authoredBusMakeUpGainDb = 0;

        while (current)
        {
            if (active.has(current))
            {
                throw new Error(`Audio bus ancestry cycle at ${current}`);
            }
            active.add(current);

            const bus = buses.get(current);

            if (!bus)
            {
                throw new Error(`Audio bus ancestry is missing ${current}`);
            }

            busPathIds.push(String(current));
            if (bus.busVolume !== null && bus.busVolume !== undefined)
            {
                const value = Number(bus.busVolume);

                if (!Number.isFinite(value))
                {
                    throw new Error(`Audio bus ${current} has invalid Bus Volume`);
                }
                authoredBusVolumeDb += value;
            }
            if (bus.makeUpGain !== null && bus.makeUpGain !== undefined)
            {
                const value = Number(bus.makeUpGain);

                if (!Number.isFinite(value))
                {
                    throw new Error(`Audio bus ${current} has invalid Make-Up Gain`);
                }
                authoredBusMakeUpGainDb += value;
            }
            current = Number(bus.overrideBusId) >>> 0;
        }

        return {
            outputBusId,
            busPathIds,
            ...(authoredBusVolumeDb === 0
                ? {}
                : { authoredBusVolumeDb }),
            ...(authoredBusMakeUpGainDb === 0
                ? {}
                : { authoredBusMakeUpGainDb }),
            ...(outputBusVolumeDb === 0
                ? {}
                : { authoredOutputBusVolumeDb: outputBusVolumeDb }),
        };
    }

    /**
     * Adds each supplied value to the target set.
     *
     * @param {Set<*>} target Set to add to.
     * @param {Iterable<*>|null|undefined} source Values to add; null or undefined adds nothing.
     */
    static addSet(target, source)
    {
        for (const value of source ?? [])
        {
            target.add(value);
        }
    }

    /**
     * Projects a supported SFX RTPC curve with its property and scaling rules.
     *
     * Supported properties are volume, pitch, low-pass, high-pass and initial
     * delay driven by a game parameter. An empty, unsorted or non-finite curve,
     * an unexpected accumulation or scaling, or an unnamed parameter throws.
     *
     * @param {object} rtpc Parsed RTPC entry with `parameterId`, `controlType`, `controlId`, `accumulation`, `scaling`, `curveId` and `points`.
     * @param {{parameters: Map<number, string>, parameterDefaults: Map<number, number>}} names Game-parameter names and defaults by id.
     * @returns {object|null} Curve with `rtpc`, `scope`, `property`, `scaling`, optional `defaultValue` and `points`, or null for an unsupported property or control type.
     */
    static createSfxRtpcCurve(rtpc, names)
    {
        const propertyID = Number(rtpc.parameterId);
        const definitions = {
            [SFX_VOLUME_PROPERTY]: {
                property: "volume",
                accumulation: SFX_ADDITIVE_ACCUMULATION,
                scaling: 2,
            },
            [SFX_PITCH_PROPERTY]: {
                property: "pitch",
                accumulation: SFX_ADDITIVE_ACCUMULATION,
                scaling: 0,
            },
            [SFX_LOW_PASS_PROPERTY]: {
                property: "lowPass",
                accumulation: SFX_FILTER_ACCUMULATION,
                scaling: 0,
            },
            [SFX_HIGH_PASS_PROPERTY]: {
                property: "highPass",
                accumulation: SFX_FILTER_ACCUMULATION,
                scaling: 0,
            },
            [SFX_INITIAL_DELAY_PROPERTY]: {
                property: "initialDelay",
                accumulation: SFX_ADDITIVE_ACCUMULATION,
                scaling: 0,
            },
        };
        const definition = definitions[propertyID];

        if (Number(rtpc.controlType) !== 0 || !definition)
        {
            return null;
        }

        const controlID = Number(rtpc.controlId) >>> 0;
        const parameter = names.parameters.get(controlID);
        const defaultValue = names.parameterDefaults.get(controlID);

        if (!rtpc.points.length)
        {
            throw new Error(
                `empty ${definition.property} RTPC curve ${rtpc.curveId}`,
            );
        }
        if (Number(rtpc.accumulation) !== definition.accumulation)
        {
            throw new Error(
                `unsupported RTPC accumulation ${rtpc.accumulation}`,
            );
        }
        if (Number(rtpc.scaling) !== definition.scaling)
        {
            throw new Error(
                `unsupported ${definition.property} RTPC scaling ${rtpc.scaling}`,
            );
        }
        if (!parameter)
        {
            throw new Error(
                `unnamed game parameter ${rtpc.controlId}`,
            );
        }

        let previous = -Infinity;
        const points = rtpc.points.map(point =>
        {
            const x = Number(point.from);
            const value = Number(point.to);
            const interpolation = Number(point.interpolation);

            if (!Number.isFinite(x) || !Number.isFinite(value))
            {
                throw new Error(
                    `non-finite RTPC curve ${rtpc.curveId}`,
                );
            }
            if (!Number.isSafeInteger(interpolation)
                || interpolation < 0
                || interpolation > 9)
            {
                throw new Error(
                    `invalid RTPC interpolation ${rtpc.curveId}`,
                );
            }
            if (x < previous)
            {
                throw new Error(
                    `unsorted RTPC curve ${rtpc.curveId}`,
                );
            }
            previous = x;
            return {
                x,
                value,
                interpolation,
            };
        });

        return {
            rtpc: parameter,
            scope: "object",
            property: definition.property,
            scaling: definition.scaling,
            ...(defaultValue === undefined
                ? {}
                : { defaultValue }),
            points,
        };
    }

    /**
     * Validates the Wwise unsigned integer spelling and returns its numeric value.
     *
     * @param {*} value Value whose string form must be a canonical decimal integer up to 0xffffffff.
     * @param {string} label Name quoted in the TypeError.
     * @returns {number} The unsigned 32-bit value.
     */
    static normalizeWwiseUint32(value, label)
    {
        const text = String(value);
        const number = Number(text);

        if (!/^(?:0|[1-9]\d*)$/u.test(text)
            || !Number.isSafeInteger(number)
            || number < 0
            || number > 0xffffffff)
        {
            throw new TypeError(`${label} must be uint32`);
        }
        return number >>> 0;
    }

    /**
     * Validates an unsigned integer and returns its canonical decimal identifier.
     *
     * @param {*} value Value that must convert to a safe integer from 0 to 0xffffffff.
     * @param {string} label Name quoted in the TypeError.
     * @returns {string} Decimal identifier.
     */
    static normalizeUnsignedID(value, label)
    {
        const numeric = Number(value);

        if (!Number.isSafeInteger(numeric) || numeric < 0 || numeric > 0xffffffff)
        {
            throw new TypeError(`${label} must be an unsigned 32-bit integer`);
        }

        return String(numeric >>> 0);
    }

    /**
     * Retains one or multiple source records under the supplied key.
     *
     * The first record is stored as is; a second turns the entry into an
     * array, and later records are appended to it.
     *
     * @param {Object<string, object|Array<object>>} table Table to add to.
     * @param {string} key Entry key.
     * @param {object} record Source record.
     */
    static addSourceRecord(table, key, record)
    {
        const current = table[key];

        if (current === undefined)
        {
            table[key] = record;
        }
        else if (Array.isArray(current))
        {
            current.push(record);
        }
        else
        {
            table[key] = [ current, record ];
        }
    }

    /**
     * Returns a byte view for supported buffers and views, rejecting other values.
     *
     * @param {Uint8Array|ArrayBuffer|ArrayBufferView} value Bytes; anything else throws a TypeError.
     * @returns {Uint8Array} The value itself when it is a Uint8Array, otherwise a view over the same memory.
     */
    static toUint8Array(value)
    {
        if (value instanceof Uint8Array)
        {
            return value;
        }

        if (value instanceof ArrayBuffer)
        {
            return new Uint8Array(value);
        }

        if (ArrayBuffer.isView(value))
        {
            return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
        }

        throw new TypeError("Audio media classification requires bytes");
    }

    /**
     * Normalizes a bank path to its lowercase basename.
     *
     * @param {string|null|undefined} value Bank path, with forward or back slashes.
     * @returns {string} Lower-cased file name.
     */
    static bankSourceName(value)
    {
        const normalized = String(value ?? "").trim().replaceAll("\\", "/");

        return normalized.split("/").pop().toLowerCase();
    }

    /**
     * Reads setter identifiers and rejects mismatches between typed fields and payload.
     *
     * The payload's last eight bytes hold the group and value ids as
     * little-endian uint32. Typed `groupId`/`valueId` fields win when present
     * and must match the payload when it is long enough.
     *
     * @param {object} action Parsed setter action with optional `groupId` and `valueId`.
     * @param {Uint8Array|*} rawPayload Raw action payload; anything that is not a Uint8Array is ignored.
     * @param {string} label Action description quoted in errors.
     * @returns {{groupID: number, valueID: number}} The group and value ids.
     */
    static readSetterActionIDs(action, rawPayload, label)
    {
        const hasTypedGroup = action.groupId !== undefined;
        const hasTypedValue = action.valueId !== undefined;

        if (hasTypedGroup !== hasTypedValue)
        {
            throw new Error(`${label} has incomplete typed fields`);
        }

        const payload = rawPayload instanceof Uint8Array
            ? rawPayload
            : null;
        let raw = null;

        if (payload !== null && payload.byteLength >= 8)
        {
            const view = new DataView(
                payload.buffer,
                payload.byteOffset,
                payload.byteLength,
            );

            raw = {
                groupID: view.getUint32(payload.byteLength - 8, true),
                valueID: view.getUint32(payload.byteLength - 4, true),
            };
        }

        if (hasTypedGroup)
        {
            const typed = {
                groupID: Number(action.groupId) >>> 0,
                valueID: Number(action.valueId) >>> 0,
            };

            if (raw
                && (raw.groupID !== typed.groupID
                    || raw.valueID !== typed.valueID))
            {
                throw new Error(`${label} typed fields disagree with payload`);
            }
            return typed;
        }
        if (!raw)
        {
            throw new Error(`${label} has a truncated payload`);
        }
        return raw;
    }

    /**
     * Returns entries from a metadata Map or plain object.
     *
     * @param {Map<*, *>|object} value Metadata table; anything else throws a TypeError.
     * @param {string} label Name quoted in the TypeError.
     * @returns {Iterable<Array<*>>} Key/value pairs.
     */
    static metadataEntries(value, label)
    {
        if (value instanceof Map)
        {
            return value.entries();
        }
        if (value && typeof value === "object" && !Array.isArray(value))
        {
            return Object.entries(value);
        }

        throw new TypeError(`${label} must be an object or Map`);
    }
}

meta.define("CjsAudioLibraryBuilderUtils")(CjsAudioLibraryBuilderUtils);
