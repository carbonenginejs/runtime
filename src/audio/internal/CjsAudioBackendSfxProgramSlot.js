import { meta } from "#schema";

// CarbonEngineJS original (no Carbon counterpart). Internal state owners for
// CjsWebAudioSoundEngine's realized authored-SFX continuation slots and batches.

import { CjsAudioBackendSfxProgramBatch } from "./CjsAudioBackendSfxProgramBatch.js";

/** Owns one backend SFX program slot and its cancellation state. */
export class CjsAudioBackendSfxProgramSlot
{
    /**
     * Creates one ordinary or continuing program slot with stable defaults.
     *
     * Every key is stored on the field of the same name.
     *
     * @param {object} [options={}] Slot state.
     * @param {string} options.id Slot id.
     * @param {number} options.playingID Playing id of the posted event.
     * @param {number} options.actionIndex Index of the program action.
     * @param {number} options.leafIndex Index of the leaf within the action.
     * @param {number} options.actionTime Context time of the action.
     * @param {Array<string>} [options.continuousMatchIds=[]] Match ids of the Continuous container.
     * @param {Array<string>} [options.matchIds=[]] Match ids of the slot.
     * @param {Array<object>} [options.selections=[]] Selection metadata.
     * @param {Set<string>} [options.cancelledSelectionKeys=new Set()] Keys of cancelled selections.
     * @param {Map<string, number>} [options.pauseDepths=new Map()] Pause depth by selection key.
     * @param {Map<string, AbortController>} [options.selectionControllers=new Map()] Abort controller per selection.
     * @param {string} [options.state="pending"] Slot state.
     * @param {object|null} [options.voice=null] Current voice.
     * @param {Set<object>} [options.voices=new Set()] Voices the slot owns.
     * @param {AbortController} [options.controller=new AbortController()] Slot abort controller.
     * @param {*} [options.continuation=null] Continuation token.
     * @param {string} [options.continuousNodeId=""] Continuous container id.
     * @param {string} [options.advanceMode="completion"] `completion`, `trigger-rate`, `crossfade` or `switch`.
     * @param {Array<object>} [options.switchGroups=[]] Switch groups a `switch` slot follows.
     * @param {number} [options.switchGeneration=0] Switch generation counter.
     * @param {string|null} [options.crossfadeMode=null] Crossfade transition, or null.
     * @param {boolean} [options.completionBarrier=false] Wait for completion before advancing.
     * @param {number} [options.transitionDelayMs=0] Delay between items in milliseconds.
     * @param {number} [options.generation=0] Generation counter.
     * @param {boolean} [options.broken=false] Broken flag.
     * @param {boolean} [options.exhausted=false] Exhausted flag.
     * @param {number|null} [options.nextTriggerContextTime=null] Context time of the next trigger, or null.
     * @param {Map<string, CjsAudioBackendSfxProgramBatch>} [options.batches=new Map()] Overlapping batches by id.
     * @param {CjsAudioBackendSfxProgramBatch|null} [options.currentBatch=null] Current batch.
     * @param {CjsAudioBackendSfxProgramBatch|null} [options.preparedBatch=null] Prepared next batch.
     * @param {boolean} [options.preparingCrossfade=false] A crossfade batch is being prepared.
     * @param {number} [options.batchSerial=0] Serial of the next batch.
     */
    constructor({
        id,
        playingID,
        actionIndex,
        leafIndex,
        actionTime,
        continuousMatchIds = [],
        matchIds = [],
        selections = [],
        cancelledSelectionKeys = new Set(),
        pauseDepths = new Map(),
        selectionControllers = new Map(),
        state = "pending",
        voice = null,
        voices = new Set(),
        controller = new AbortController(),
        continuation = null,
        continuousNodeId = "",
        advanceMode = "completion",
        switchGroups = [],
        switchGeneration = 0,
        crossfadeMode = null,
        completionBarrier = false,
        transitionDelayMs = 0,
        generation = 0,
        broken = false,
        exhausted = false,
        nextTriggerContextTime = null,
        batches = new Map(),
        currentBatch = null,
        preparedBatch = null,
        preparingCrossfade = false,
        batchSerial = 0,
    } = {})
    {
        this.id = id;
        this.playingID = playingID;
        this.actionIndex = actionIndex;
        this.leafIndex = leafIndex;
        this.actionTime = actionTime;
        this.continuousMatchIds = continuousMatchIds;
        this.matchIds = matchIds;
        this.selections = selections;
        this.cancelledSelectionKeys = cancelledSelectionKeys;
        this.pauseDepths = pauseDepths;
        this.selectionControllers = selectionControllers;
        this.state = state;
        this.voice = voice;
        this.voices = voices;
        this.controller = controller;
        this.continuation = continuation;
        this.continuousNodeId = continuousNodeId;
        this.advanceMode = advanceMode;
        this.switchGroups = switchGroups;
        this.switchGeneration = switchGeneration;
        this.crossfadeMode = crossfadeMode;
        this.completionBarrier = completionBarrier;
        this.transitionDelayMs = transitionDelayMs;
        this.generation = generation;
        this.broken = broken;
        this.exhausted = exhausted;
        this.nextTriggerContextTime = nextTriggerContextTime;
        this.batches = batches;
        this.currentBatch = currentBatch;
        this.preparedBatch = preparedBatch;
        this.preparingCrossfade = preparingCrossfade;
        this.batchSerial = batchSerial;
    }

    /**
     * Allocates the next overlapping batch under this slot's identity.
     *
     * @param {object} [overrides={}] Batch fields that replace the slot's values.
     * @returns {CjsAudioBackendSfxProgramBatch} The new batch.
     */
    CreateBatch(overrides = {})
    {
        return new CjsAudioBackendSfxProgramBatch(this, overrides);
    }

    /**
     * Aborts this slot and all per-selection controllers idempotently.
     *
     * Calls `abort()` on the slot controller and on every selection
     * controller.
     */
    Abort()
    {
        this.controller.abort();
        for (const controller of this.selectionControllers.values())
        {
            controller.abort();
        }
    }
}

meta.define("CjsAudioBackendSfxProgramSlot")(CjsAudioBackendSfxProgramSlot);
