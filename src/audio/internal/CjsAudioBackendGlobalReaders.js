import { meta } from "#schema";
import { ICjsAudioGlobalReaders } from "../ICjsAudioGlobalReaders.js";

/** Reads global RTPC and State values from one `CjsWebAudioSoundEngine`. */
export class CjsAudioBackendGlobalReaders extends ICjsAudioGlobalReaders
{
    /** The CjsWebAudioSoundEngine the global RTPC and State values are read from. */
    _backend = null;

    /**
     * Creates readers over one sound-engine backend.
     *
     * @param {import("../CjsWebAudioSoundEngine.js").CjsWebAudioSoundEngine} backend Backend the global values are read from.
     */
    constructor(backend)
    {
        super();
        this._backend = backend;
    }

    /**
     * Delegates a timed global RTPC value query to the sound-engine backend.
     *
     * @param {string|number} name RTPC name or id.
     * @param {number} [at] AudioContext time; now when omitted.
     * @returns {number|null} The backend's GetGlobalRTPCValue result.
     */
    getGlobalRTPC(name, at)
    {
        return this._backend.GetGlobalRTPCValue(name, at);
    }

    /**
     * Delegates collection of global RTPC transition boundaries from the
     * supplied time.
     *
     * @param {number} from AudioContext time.
     * @returns {Array<number>} The backend's GetGlobalRTPCTransitionBoundaries result.
     */
    getGlobalRTPCTransitionBoundaries(from)
    {
        return this._backend.GetGlobalRTPCTransitionBoundaries(from);
    }

    /**
     * Delegates a timed global state-property weight query to the sound-engine
     * backend.
     *
     * @param {string|number} group State group name or id.
     * @param {number} [at] AudioContext time; now when omitted.
     * @returns {Array<{state: (string|number), weight: number}>} The backend's GetGlobalStatePropertyWeights result.
     */
    getGlobalStatePropertyWeights(group, at)
    {
        return this._backend.GetGlobalStatePropertyWeights(group, at);
    }

    /**
     * Delegates collection of global state transition boundaries from the
     * supplied time.
     *
     * @param {number} from AudioContext time.
     * @returns {Array<number>} The backend's GetGlobalStateTransitionBoundaries result.
     */
    getGlobalStateTransitionBoundaries(from)
    {
        return this._backend.GetGlobalStateTransitionBoundaries(from);
    }
}

meta.define({
    name: "CjsAudioBackendGlobalReaders",
    interfaces: [ ICjsAudioGlobalReaders ]
})(CjsAudioBackendGlobalReaders);
