// CarbonEngineJS extension (no Carbon counterpart): a headless audio backend.
// It keeps the state Wwise would - banks, game objects and their placement,
// switches, RTPCs, states, playing IDs - and makes no sound, the way the
// trinityal stub keeps AL state without a device. Node hosts and tests use it.
// The name is provisional.
import { meta } from "#schema";
import { ICjsWwiseSoundEngine } from "./ICjsWwiseSoundEngine.js";

/** A headless `ICjsWwiseSoundEngine`: coherent state, no sound. */
export class CjsWwiseSoundEngineStub extends ICjsWwiseSoundEngine
{
    /** Whether Init has run. */
    _initialized = false;

    /** Loaded bank names. */
    _banks = new Set();

    /** Game object -> { position, scalingFactor, switches, rtpcs, obstruction, occlusion }. */
    _gameObjects = new Map();

    /** Global RTPC name -> value. */
    _globalRtpcs = new Map();

    /** Global state group -> state. */
    _globalStates = new Map();

    /** Playing ID -> { eventID, eventName, gameObjID, emitter, callbacksCancelled, positionMs, paused }. */
    _playing = new Map();

    /** The next playing ID PostEvent hands out. */
    _nextPlayingID = 1;

    /** The listener's last pose, or null. */
    _listener = null;

    /** How many times RenderAudio has run. */
    _renderCount = 0;

    /**
     * Initializes; the stub is always usable.
     *
     * @returns {boolean} Always true.
     */
    Init()
    {
        this._initialized = true;
        return true;
    }

    /**
     * Reports the silent engine's initialization state.
     * @returns {boolean} Whether the silent engine is initialized.
     */
    IsInitialized()
    {
        return this._initialized;
    }

    /**
     * Ends silent engine state without touching host services.
     * @returns {void}
     */
    Term()
    {
        for (const playingID of Array.from(this._playing.keys())) this._End(playingID);
        this._banks.clear();
        this._gameObjects.clear();
        this._globalRtpcs.clear();
        this._globalStates.clear();
        this._listener = null;
        this._initialized = false;
    }

    /**
     * Marks the bank loaded and reports success.
     *
     * @param {string} name Bank name.
     * @param {Function} [callback] Called with true.
     */
    LoadBank(name, callback)
    {
        this._banks.add(String(name));
        if (callback) callback(true);
    }

    /**
     * Marks the bank unloaded.
     *
     * @param {string} name Bank name.
     * @param {Function} [callback] Called with no arguments once the bank is removed.
     */
    UnloadBank(name, callback)
    {
        this._banks.delete(String(name));
        if (callback) callback();
    }

    /**
     * Unloads every bank.
     */
    ClearBanks()
    {
        this._banks.clear();
    }

    /**
     * Registers a game object once.
     *
     * @param {number} gameObjID Game object.
     */
    RegisterGameObj(gameObjID)
    {
        if (this._gameObjects.has(gameObjID)) return;
        this._gameObjects.set(gameObjID, {
            position: null,
            scalingFactor: 1,
            switches: new Map(),
            rtpcs: new Map(),
            obstruction: 0,
            occlusion: 0
        });
    }

    /**
     * Unregisters a game object; like Wwise, its playing events end.
     *
     * @param {number} gameObjID Game object.
     */
    UnregisterGameObj(gameObjID)
    {
        for (const [ playingID, entry ] of [ ...this._playing ])
        {
            if (entry.gameObjID === gameObjID) this._End(playingID);
        }
        this._gameObjects.delete(gameObjID);
    }

    /**
     * Cancels only external completion callbacks on this object's current records.
     * Playback and control state are unchanged; later posts deliver normally.
     * Already delivered callbacks and caller-queued work cannot be retracted.
     *
     * @param {number} gameObjID - Game object whose current callbacks are cancelled.
     * @returns {void}
     */
    CancelEventCallbackGameObject(gameObjID)
    {
        for (const entry of this._playing.values())
        {
            if (entry.gameObjID === gameObjID) entry.callbacksCancelled = true;
        }
    }

    /**
     * The headless backend executes no authored Stop programs.
     *
     * @param {string} _eventName - Event name.
     * @returns {boolean} Always false.
     */
    HandlesEventStops(_eventName)
    {
        return false;
    }

    /**
     * Starts a playing ID on a registered game object; 0 when it is not registered.
     *
     * @param {number} eventID Event.
     * @param {number} gameObjID Game object.
     * @param {number} [_additionalFlags] AkCallbackType flags; unused.
     * @param {object} [emitter] Receives `EventFinishedCallback(playingID)` when the playing ID ends.
     * @param {string} [eventName] Event name.
     * @returns {number} The new playing ID, or 0 when the game object is not registered.
     */
    PostEvent(eventID, gameObjID, _additionalFlags, emitter, eventName)
    {
        if (!this._gameObjects.has(gameObjID)) return 0;
        const playingID = this._nextPlayingID++;
        this._playing.set(playingID, {
            eventID,
            eventName: eventName ?? null,
            gameObjID,
            emitter: emitter ?? null,
            callbacksCancelled: false,
            positionMs: 0,
            paused: false
        });
        return playingID;
    }

    /**
     * "stop" and "break" end the playing ID. "pause" and "resume", which the interface does not declare, hold or
     * release it, so a test can hold a voice.
     *
     * @param {string} action "stop" or "break", or the stub's own "pause" and "resume".
     * @param {number} playingID Playing ID.
     * @param {number} [_fadeOutDuration] Fade in milliseconds; unused.
     */
    ExecuteActionOnPlayingID(action, playingID, _fadeOutDuration)
    {
        const entry = this._playing.get(playingID);
        if (!entry) return;
        if (action === "stop" || action === "break") this._End(playingID);
        else if (action === "pause") entry.paused = true;
        else if (action === "resume") entry.paused = false;
    }

    /**
     * Moves a playing ID's position.
     *
     * @param {number} playingID Playing ID.
     * @param {number} msToSeek Position in milliseconds; negative or non-numeric values become 0.
     * @returns {boolean} Whether the playing ID exists.
     */
    SeekOnEventMs(playingID, msToSeek)
    {
        const entry = this._playing.get(playingID);
        if (!entry) return false;
        entry.positionMs = Math.max(0, Number(msToSeek) || 0);
        return true;
    }

    /**
     * Accepts a fractional seek; with no media there is no duration to scale it by.
     *
     * @param {number} playingID Playing ID.
     * @param {number} _percentToSeek Position as a fraction of the duration; unused.
     * @returns {boolean} Whether the playing ID exists.
     */
    SeekOnEventPercent(playingID, _percentToSeek)
    {
        return this._playing.has(playingID);
    }

    /**
     * Records a registered game object's placement.
     *
     * @param {number} gameObjID Game object.
     * @param {vec3} front Forward direction.
     * @param {vec3} top Up direction.
     * @param {vec3} position Position.
     */
    SetPosition(gameObjID, front, top, position)
    {
        const object = this._gameObjects.get(gameObjID);
        if (!object) return;
        object.position = { front: Array.from(front), top: Array.from(top), position: Array.from(position) };
    }

    /**
     * Records the listener's pose.
     *
     * @param {number} gameObjID Listener game object.
     * @param {vec3} front Forward direction.
     * @param {vec3} top Up direction.
     * @param {vec3} position Position.
     * @returns {boolean} Always true.
     */
    SetListenerPosition(gameObjID, front, top, position)
    {
        this._listener = { gameObjID, front: Array.from(front), top: Array.from(top), position: Array.from(position) };
        return true;
    }

    /**
     * Records a registered game object's attenuation scaling.
     *
     * @param {number} gameObjID Game object.
     * @param {number} value Attenuation scaling factor.
     * @returns {boolean} Whether the game object is registered.
     */
    SetScalingFactor(gameObjID, value)
    {
        const object = this._gameObjects.get(gameObjID);
        if (!object) return false;
        object.scalingFactor = Number(value);
        return true;
    }

    /**
     * Records a registered game object's switch.
     *
     * @param {string} switchGroup Switch group name.
     * @param {string} switchState Switch state name.
     * @param {number} gameObjID Game object.
     */
    SetSwitch(switchGroup, switchState, gameObjID)
    {
        const object = this._gameObjects.get(gameObjID);
        if (object) object.switches.set(String(switchGroup), String(switchState));
    }

    /**
     * Records a registered game object's RTPC.
     *
     * @param {string} rtpcName RTPC name.
     * @param {number} value Value.
     * @param {number} gameObjID Game object.
     * @returns {boolean} Whether the game object is registered.
     */
    SetRTPCValue(rtpcName, value, gameObjID)
    {
        const object = this._gameObjects.get(gameObjID);
        if (!object) return false;
        object.rtpcs.set(String(rtpcName), Number(value));
        return true;
    }

    /**
     * Records a global RTPC.
     *
     * @param {string} rtpcName RTPC name.
     * @param {number} value Value.
     * @returns {boolean} Always true.
     */
    SetGlobalRTPCValue(rtpcName, value)
    {
        this._globalRtpcs.set(String(rtpcName), Number(value));
        return true;
    }

    /**
     * Returns a global RTPC's last value, or undefined.
     *
     * @param {string} rtpcName RTPC name.
     * @param {number} [_at] Context time to read at; unused.
     * @returns {number|undefined} The last value set, or undefined when never set.
     */
    GetGlobalRTPCValue(rtpcName, _at)
    {
        return this._globalRtpcs.get(String(rtpcName));
    }

    /**
     * Records a global state.
     *
     * @param {string} stateGroup State group name.
     * @param {string} stateName State name.
     */
    SetGlobalState(stateGroup, stateName)
    {
        this._globalStates.set(String(stateGroup), String(stateName));
    }

    /**
     * Records a registered game object's obstruction and occlusion.
     *
     * @param {number} gameObjID Game object.
     * @param {number} _listenerID Listener game object; unused.
     * @param {number} obstruction Obstruction level.
     * @param {number} occlusion Occlusion level.
     * @returns {boolean} Whether the game object is registered.
     */
    SetObjectObstructionAndOcclusion(gameObjID, _listenerID, obstruction, occlusion)
    {
        const object = this._gameObjects.get(gameObjID);
        if (!object) return false;
        object.obstruction = Number(obstruction);
        object.occlusion = Number(occlusion);
        return true;
    }

    /**
     * Returns a playing ID's position, or -1 when it is not playing.
     *
     * @param {number} playingID Playing ID.
     * @returns {number} The recorded position in milliseconds, or -1.
     */
    GetSourcePlayPosition(playingID)
    {
        const entry = this._playing.get(playingID);
        return entry ? entry.positionMs : -1;
    }

    /**
     * Counts the tick; the stub renders nothing.
     */
    RenderAudio()
    {
        this._renderCount++;
    }

    /**
     * Not implemented, as on the Web Audio backend: Carbon added spatial-audio
     * geometry after the backend was ported. Reports failure.
     *
     * @notImplemented not yet ported: spatial-audio geometry, as on the Web Audio backend
     * @param {object} _settings AkSpatialAudioInitSettings values.
     * @returns {boolean} Always false.
     */
    InitSpatialAudioGeometry(_settings)
    {
        return false;
    }

    /**
     * Not implemented (spatial-audio geometry, not ported).
     *
     * @notImplemented not yet ported: spatial-audio geometry, as on the Web Audio backend
     * @param {number} _geometrySetId AkGeometrySetID.
     * @param {object} _params AkGeometryParams values.
     * @returns {boolean} Always false: the set is not registered.
     */
    SetGeometry(_geometrySetId, _params)
    {
        return false;
    }

    /**
     * Not implemented (spatial-audio geometry, not ported).
     *
     * @notImplemented not yet ported: spatial-audio geometry, as on the Web Audio backend
     * @param {number} _geometryInstanceId AkGeometryInstanceID.
     * @param {object} _params AkGeometryInstanceParams values.
     * @returns {boolean} Always false: the instance is not placed.
     */
    SetGeometryInstance(_geometryInstanceId, _params)
    {
        return false;
    }

    /**
     * Not implemented (spatial-audio geometry, not ported).
     *
     * @notImplemented not yet ported: spatial-audio geometry, as on the Web Audio backend
     * @param {number} _geometrySetId AkGeometrySetID.
     */
    RemoveGeometry(_geometrySetId)
    {
    }

    /**
     * Not implemented (spatial-audio geometry, not ported).
     *
     * @notImplemented not yet ported: spatial-audio geometry, as on the Web Audio backend
     * @param {number} _geometryInstanceId AkGeometryInstanceID.
     */
    RemoveGeometryInstance(_geometryInstanceId)
    {
    }

    /**
     * Whether a bank is loaded.
     *
     * @param {string} name Bank name.
     * @returns {boolean} Whether the bank is loaded.
     */
    IsBankLoaded(name)
    {
        return this._banks.has(String(name));
    }

    /**
     * Returns a registered game object's recorded state, or null.
     *
     * @param {number} gameObjID Game object.
     * @returns {object|null} The recorded `{ position, scalingFactor, switches, rtpcs, obstruction, occlusion }`, or
     *   null.
     */
    GetGameObject(gameObjID)
    {
        return this._gameObjects.get(gameObjID) ?? null;
    }

    /**
     * Returns a global state group's current state, or null.
     *
     * @param {string} stateGroup State group name.
     * @returns {string|null} The state name, or null when never set.
     */
    GetGlobalState(stateGroup)
    {
        return this._globalStates.get(String(stateGroup)) ?? null;
    }

    /**
     * Returns the playing IDs still playing.
     *
     * @returns {number[]} The playing IDs.
     */
    GetPlayingIDs()
    {
        return [ ...this._playing.keys() ];
    }

    /**
     * Ends a playing ID and delivers its emitter callback unless cancelled.
     *
     * @param {number} playingID Playing ID.
     */
    _End(playingID)
    {
        const entry = this._playing.get(playingID);
        if (!entry) return;
        this._playing.delete(playingID);
        if (!entry.callbacksCancelled && entry.emitter !== null)
        {
            entry.emitter.EventFinishedCallback(playingID);
        }
    }
}

meta.define({
    name: "CjsWwiseSoundEngineStub",
    interfaces: [ ICjsWwiseSoundEngine ]
})(CjsWwiseSoundEngineStub);
