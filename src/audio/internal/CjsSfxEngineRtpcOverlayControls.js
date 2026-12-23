import { meta } from "#schema";
import { ICjsSfxControls } from "../ICjsSfxControls.js";

/**
 * A post's controls with the RTPC values a program's own Set Game Parameter
 * actions have applied so far laid over them. Those two readers answer from
 * the overlay first; every other member is the post's.
 */
export class CjsSfxEngineRtpcOverlayControls extends ICjsSfxControls
{
    /** The post's controls the overlay lies over. */
    _controls = null;

    /** The game-object RTPC values the program has set, by name. */
    _objectRtpcs = null;

    /** The global RTPC values the program has set, by name. */
    _globalRtpcs = null;

    /**
     * Retains the post controls and object/global RTPC maps used to overlay
     * program actions.
     *
     * The maps are kept by reference, so later program writes are seen.
     *
     * @param {ICjsSfxControls} controls The post's controls.
     * @param {Map<string, number>} objectRtpcs Game-object RTPC values the program has set, by name.
     * @param {Map<string, number>} globalRtpcs Global RTPC values the program has set, by name.
     */
    constructor(controls, objectRtpcs, globalRtpcs)
    {
        super();
        this._controls = controls;
        this._objectRtpcs = objectRtpcs;
        this._globalRtpcs = globalRtpcs;
    }

    /**
     * Reads the posting game object's identifier from the wrapped controls.
     *
     * @returns {number} The posting game object.
     */
    get gameObjID()
    {
        return this._controls.gameObjID;
    }

    /**
     * Reads the post's cancellation signal from the wrapped controls.
     *
     * @returns {AbortSignal|null} The post's signal.
     */
    get signal()
    {
        return this._controls.signal;
    }

    /**
     * Reads a program-written object RTPC when present, otherwise delegates the
     * timed query.
     *
     * @param {string|number} name RTPC name or id.
     * @param {number} [at] AudioContext time; now when omitted.
     * @returns {number|null|undefined} The overlay value, or the wrapped controls' value.
     */
    getRTPC(name, at)
    {
        return this._objectRtpcs.has(String(name))
            ? this._objectRtpcs.get(String(name))
            : this._controls.getRTPC(name, at);
    }

    /**
     * Reads a program-written global RTPC when present, otherwise delegates the
     * timed query.
     *
     * @param {string|number} name RTPC name or id.
     * @param {number} [at] AudioContext time; now when omitted.
     * @returns {number|null|undefined} The overlay value, or the wrapped controls' value.
     */
    getGlobalRTPC(name, at)
    {
        return this._globalRtpcs.has(String(name))
            ? this._globalRtpcs.get(String(name))
            : this._controls.getGlobalRTPC(name, at);
    }

    /**
     * Delegates installation of a program to the wrapped post controls.
     *
     * @param {Array<object>} program Resolved program.
     * @returns {Array<object>|null} What the wrapped controls installed.
     */
    installSfxProgram(program)
    {
        return this._controls.installSfxProgram(program);
    }

    /**
     * Delegates the switch-group query to the wrapped post controls.
     *
     * @param {string|number} group Switch group name or id.
     * @returns {string|number|null|undefined} The posting game object's switch in the group.
     */
    getSwitch(group)
    {
        return this._controls.getSwitch(group);
    }

    /**
     * Delegates the state-group query to the wrapped post controls.
     *
     * @param {string|number} group State group name or id.
     * @returns {string|number|null|undefined} The current global state in the group.
     */
    getState(group)
    {
        return this._controls.getState(group);
    }

    /**
     * Delegates the timed state-property blend query to the wrapped controls.
     *
     * @param {string|number} group State group name or id.
     * @param {number} [at] AudioContext time; now when omitted.
     * @returns {Array<{state: (string|number), weight: number}>} The group's weighted states.
     */
    getStatePropertyWeights(group, at)
    {
        return this._controls.getStatePropertyWeights(group, at);
    }

    /**
     * Delegates volume evaluation for the supplied voice target identifiers.
     *
     * @param {Array<string|number>} matchIds Authored object ids the voice matches.
     * @returns {number} Voice Volume offset in dB.
     */
    getVoiceVolumeDb(matchIds)
    {
        return this._controls.getVoiceVolumeDb(matchIds);
    }

    /**
     * Delegates pitch evaluation for the supplied voice target identifiers.
     *
     * @param {Array<string|number>} matchIds Authored object ids the voice matches.
     * @returns {number} Voice Pitch offset in cents.
     */
    getVoicePitchCents(matchIds)
    {
        return this._controls.getVoicePitchCents(matchIds);
    }

    /**
     * Delegates timed low-pass evaluation for the supplied voice targets.
     *
     * @param {Array<string|number>} matchIds Authored object ids the voice matches.
     * @param {number} [at] AudioContext time; now when omitted.
     * @returns {number} Voice Low-pass offset.
     */
    getVoiceLowPass(matchIds, at)
    {
        return this._controls.getVoiceLowPass(matchIds, at);
    }

    /**
     * Delegates timed high-pass evaluation for the supplied voice targets.
     *
     * @param {Array<string|number>} matchIds Authored object ids the voice matches.
     * @param {number} [at] AudioContext time; now when omitted.
     * @returns {number} Voice High-pass offset.
     */
    getVoiceHighPass(matchIds, at)
    {
        return this._controls.getVoiceHighPass(matchIds, at);
    }

    /**
     * Forwards a switch-group assignment to the wrapped post controls.
     *
     * @param {string|number} group Switch group name or id.
     * @param {string|number} value Switch name or id.
     * @returns {undefined} The wrapped controls' setSwitch result; the interface declares no return value.
     */
    setSwitch(group, value)
    {
        return this._controls.setSwitch(group, value);
    }

    /**
     * Forwards a state-group assignment to the wrapped post controls.
     *
     * @param {string|number} group State group name or id.
     * @param {string|number} value State name or id.
     * @returns {undefined} The wrapped controls' setState result; the interface declares no return value.
     */
    setState(group, value)
    {
        return this._controls.setState(group, value);
    }

    /**
     * Delegates the cancellation-signal lookup for the specified program batch,
     * slot, action and leaf.
     *
     * @param {string|number} programSlotId Program slot id.
     * @param {number} actionIndex Action index in the program.
     * @param {number} leafIndex Leaf index in the action.
     * @param {string|number} [programBatchId] Program batch id.
     * @returns {AbortSignal|null} The signal that ends the program leaf.
     */
    getSfxProgramSignal(programSlotId, actionIndex, leafIndex, programBatchId)
    {
        return this._controls.getSfxProgramSignal(
            programSlotId,
            actionIndex,
            leafIndex,
            programBatchId,
        );
    }
}

meta.define({
  name: "CjsSfxEngineRtpcOverlayControls",
  interfaces: [ ICjsSfxControls ]
})(CjsSfxEngineRtpcOverlayControls);
