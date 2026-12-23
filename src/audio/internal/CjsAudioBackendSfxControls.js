import { meta } from "#schema";
import { ICjsSfxControls } from "../ICjsSfxControls.js";

/**
 * Live SFX controls for one emitter's post, reading the backend's switch,
 * state, RTPC and voice-property state for that game object.
 */
export class CjsAudioBackendSfxControls extends ICjsSfxControls
{
    /** The game object the post belongs to. */
    gameObjID = 0;

    /** The abort signal of the post. */
    signal = null;

    /** The CjsWebAudioSoundEngine the controls read and install through. */
    _backend = null;

    /** The playing id of the post. */
    _playingID = 0;

    /** The post's program record. */
    _record = null;

    /**
     * @param {import("../CjsWebAudioSoundEngine.js").CjsWebAudioSoundEngine} backend - Owning backend.
     * @param {number} gameObjID - Posting game object.
     * @param {AbortSignal|null} signal - The post's signal.
     * @param {number} playingID - The post's playing id.
     * @param {object|null} record - The backend's playing record.
     */
    constructor(backend, gameObjID, signal, playingID, record)
    {
        super();
        this._backend = backend;
        this.gameObjID = gameObjID;
        this.signal = signal;
        this._playingID = playingID;
        this._record = record;
    }

    /**
     * The backend's AudioContext time, or `at` when given.
     *
     * @param {number|null} [at] AudioContext time.
     * @returns {number} `at`, or the context's current time when it is null or undefined.
     */
    _Now(at)
    {
        return at ?? this._backend._context.currentTime;
    }

    /**
     * Installs a program against this post's playing identifier and backend
     * record.
     *
     * @param {Array<object>} program Resolved program.
     * @returns {Array<object>} The operations the backend installed.
     */
    installSfxProgram(program)
    {
        return this._backend._InstallSfxProgram(
            this._playingID,
            this._record,
            program,
        );
    }

    /**
     * Reads the backend switch value for this posting game object.
     *
     * @param {string|number} group Switch group name or id.
     * @returns {string|undefined} The switch state, or undefined when never set.
     */
    getSwitch(group)
    {
        return this._backend.GetSwitchValue(group, this.gameObjID);
    }

    /**
     * Reads the backend's global state for the requested group.
     *
     * @param {string|number} group State group name or id.
     * @returns {string|null|undefined} The state, or undefined when never set.
     */
    getState(group)
    {
        return this._backend.GetGlobalState(group);
    }

    /**
     * Evaluates backend state-property weights at the supplied or current audio
     * time.
     *
     * @param {string|number} group State group name or id.
     * @param {number} [at=undefined] AudioContext time; now when omitted.
     * @returns {Array<{state: string, weight: number}>} The states and their weights.
     */
    getStatePropertyWeights(group, at = undefined)
    {
        return this._backend._ReadStatePropertyWeights(group, this._Now(at));
    }

    /**
     * Reads an object RTPC using the post record and game-object identifier at
     * audio time.
     *
     * @param {string|number} name RTPC name or id.
     * @param {number} [at=undefined] AudioContext time; now when omitted.
     * @returns {number|undefined} The value, or undefined when never set.
     */
    getRTPC(name, at = undefined)
    {
        return this._backend._ReadSfxObjectRtpc(
            this._record,
            this.gameObjID,
            name,
            this._Now(at),
        );
    }

    /**
     * Reads a named global RTPC at the supplied or current audio time.
     *
     * @param {string|number} name RTPC name or id.
     * @param {number} [at=undefined] AudioContext time; now when omitted.
     * @returns {number|undefined} The value, or undefined when never set.
     */
    getGlobalRTPC(name, at = undefined)
    {
        return this._backend._ReadRtpcValue(
            "global",
            String(name),
            undefined,
            this._Now(at),
        );
    }

    /**
     * Evaluates the post's matching volume targets at current audio time.
     *
     * @param {Array<string|number>} matchIds Authored object ids the voice matches.
     * @returns {number} Voice Volume offset in dB.
     */
    getVoiceVolumeDb(matchIds)
    {
        return this._backend._EvaluateSfxVoiceTargets("volume", this._record, matchIds, this._Now());
    }

    /**
     * Evaluates the post's matching pitch targets at current audio time.
     *
     * @param {Array<string|number>} matchIds Authored object ids the voice matches.
     * @returns {number} Voice Pitch offset in cents.
     */
    getVoicePitchCents(matchIds)
    {
        return this._backend._EvaluateSfxVoiceTargets("pitch", this._record, matchIds, this._Now());
    }

    /**
     * Evaluates the post's matching low-pass targets at the supplied or current
     * audio time.
     *
     * @param {Array<string|number>} matchIds Authored object ids the voice matches.
     * @param {number} [at=undefined] AudioContext time; now when omitted.
     * @returns {number} Voice Low-pass offset.
     */
    getVoiceLowPass(matchIds, at = undefined)
    {
        return this._backend._EvaluateSfxVoiceTargets("lowPass", this._record, matchIds, this._Now(at));
    }

    /**
     * Evaluates the post's matching high-pass targets at the supplied or current
     * audio time.
     *
     * @param {Array<string|number>} matchIds Authored object ids the voice matches.
     * @param {number} [at=undefined] AudioContext time; now when omitted.
     * @returns {number} Voice High-pass offset.
     */
    getVoiceHighPass(matchIds, at = undefined)
    {
        return this._backend._EvaluateSfxVoiceTargets("highPass", this._record, matchIds, this._Now(at));
    }

    /**
     * Assigns a backend switch value for this posting game object.
     *
     * @param {string|number} group Switch group name or id.
     * @param {string|number} value Switch name or id.
     * @returns {undefined} The backend's SetSwitch result, which is always undefined.
     */
    setSwitch(group, value)
    {
        return this._backend.SetSwitch(group, value, this.gameObjID);
    }

    /**
     * Assigns the backend's global state for the requested group.
     *
     * @param {string|number} group State group name or id.
     * @param {string|number} value State name or id.
     * @returns {undefined} The backend's SetGlobalState result, which is always undefined.
     */
    setState(group, value)
    {
        return this._backend.SetGlobalState(group, value);
    }

    /**
     * Reads a program signal using this post's record, cancellation signal and
     * program identifiers.
     *
     * @param {string|number} programSlotId Program slot id.
     * @param {number} actionIndex Action index in the program.
     * @param {number} leafIndex Leaf index in the action.
     * @param {string|number} [programBatchId] Program batch id, for an overlapping slot.
     * @returns {AbortSignal} The signal that ends the program leaf.
     */
    getSfxProgramSignal(programSlotId, actionIndex, leafIndex, programBatchId)
    {
        return this._backend._ReadSfxProgramSignal(
            this._record,
            this.signal,
            programSlotId,
            actionIndex,
            leafIndex,
            programBatchId,
        );
    }
}

meta.define({
  name: "CjsAudioBackendSfxControls",
  interfaces: [ ICjsSfxControls ]
})(CjsAudioBackendSfxControls);
